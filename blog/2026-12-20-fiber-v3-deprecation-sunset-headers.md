---
slug: fiber-v3-deprecation-sunset-headers
title: "How to Shut Down an API Endpoint Without Surprising Its Clients"
authors: [renewerner87]
tags: [fiber, v3, api, deprecation, sunset, http, middleware, go]
description: "Mark an old Fiber endpoint with Deprecation and Sunset headers, make its clients notice, and answer 410 Gone once the sunset date has passed."
---

Fiber's newest release ships a deprecation middleware. One line on a route
group puts an endpoint's shutdown date into every response, in the
`Deprecation` and `Sunset` headers, where the code of a client can read it.
Nobody's code reads a changelog.

The line is the easy part. On the sunset date the route still answers `200`,
because the middleware only describes a schedule. And a cache registered in
front of it answers its hits without the headers.

I took one deprecated `GET /v1/plans` route from its first header to the
`410 Gone` that replaces it, with a Go client hook that logs the notice on the
way.

<!-- truncate -->

Everything below ran on
[Fiber v3.8.0](https://github.com/gofiber/fiber/releases/tag/v3.8.0) and Go
1.26.0. v3.8.0 is the first release with the middleware, contributed by
anqorithm in [#4858](https://github.com/gofiber/fiber/pull/4858), and it needs
Go 1.26.

## Three Header Lines on Every v1 Response

The example app replaces `/v1/plans` with `/v2/plans`. The schedule of the old
version lives in two variables:

```go
// The schedule of the old version, in one place.
var (
    v1Deprecated = time.Date(2026, time.December, 1, 0, 0, 0, 0, time.UTC)
    v1Sunset     = time.Date(2027, time.June, 30, 23, 59, 59, 0, time.UTC)
)
```

The middleware goes on the `/v1` group, so every route in it gets the headers:

```go
    v1 := app.Group("/v1", deprecation.New(deprecation.Config{
        Deprecation: v1Deprecated,
        Sunset:      v1Sunset,
        Link:        migrationGuide,
    }))
```

A plain request to the running app returns this (body cut):

```text
$ curl -si localhost:3000/v1/plans
HTTP/1.1 200 OK
Date: Sun, 20 Dec 2026 12:01:38 GMT
Content-Type: application/json; charset=utf-8
Content-Length: 66
Vary: Origin
Deprecation: @1796083200
Sunset: Wed, 30 Jun 2027 23:59:59 GMT
Link: </docs/v2-migration>; rel="deprecation"
Age: 0
X-Cache: miss
```

The middleware wrote three of those lines.

`Deprecation` comes from [RFC 9745](https://www.rfc-editor.org/rfc/rfc9745),
published in March 2025 by Sanjay Dalal and Erik Wilde. Its value is a
Structured Field Date: an `@` followed by Unix seconds. 2027-01-01 is
1798761600, and December has 31 days, so 1 December 2026 is
1798761600 - 31 × 86400 = 1796083200. Deprecated means "still works, stop
building on it". A date in the future announces a deprecation that has not
happened yet.

`Sunset` comes from the older
[RFC 8594](https://www.rfc-editor.org/rfc/rfc8594) by Erik Wilde and uses the
HTTP-date format of `Date` and `Expires`. It names the moment the endpoint is
expected to stop responding. A client that reads both headers needs two
parsers. RFC 9745 forbids a sunset earlier than the deprecation, and Fiber
checks that when the app starts. I swapped the two dates in a test, and
`deprecation.New` panicked before any route was registered:

```text
deprecation: Sunset must not be earlier than Deprecation
```

`Link` with `rel="deprecation"` points at what a developer reads to migrate.
The middleware accepts a relative reference, which the client resolves against
the request URL, so `/docs/v2-migration` here means a page on the same host.
`SunsetLink` would add a second link with `rel="sunset"` for a sunset policy;
I left it out. The guide has to cover more than the new URL: `/v1/plans`
returns a bare array, `/v2/plans` an object with a `plans` field, so a client
that only swaps the URL fails to decode the answer. The example's guide page
says both.

## Exposing the Headers to a Browser

A single-page app on `https://app.example.com` that calls this API sees the
`200` and the JSON, and `response.headers.get("Deprecation")` returns `null`.
For a cross-origin response, the Fetch standard shows JavaScript only a small
safelist of response headers, such as `Content-Type` and `Cache-Control`. Any
other header has to be named in `Access-Control-Expose-Headers`. The
deprecation middleware does not know about the CORS middleware in the same
app, so that part is yours:

```go
    app.Use(cors.New(cors.Config{
        AllowOrigins:  []string{"https://app.example.com"},
        ExposeHeaders: []string{"Deprecation", "Sunset", "Link"},
    }))
```

`ExposeHeaders` defaults to an empty list in Fiber's
[CORS middleware](/middleware/cors#config). With the list set, a request that
carries an `Origin` gets two more lines, and the frontend can read the dates:

```text
$ curl -si -H 'Origin: https://app.example.com' localhost:3000/v1/plans
Access-Control-Allow-Origin: https://app.example.com
Access-Control-Expose-Headers: Deprecation, Sunset, Link
```

I cut the output to the two new lines. A server-to-server client never needs
this, because only browsers enforce CORS.

## One Warning per Notice in a Go Client

If the consumer of the old route is your own Go service, give its client a
response hook. The Fiber client runs
[response hooks](/client/hooks#response-hooks) after every response, so one
function covers every call:

```go
// warnOnDeprecation logs each deprecation notice once per API origin, with
// the first endpoint that sent it.
func warnOnDeprecation(logger *slog.Logger) client.ResponseHook {
    var seen sync.Map
    return func(
        _ *client.Client, resp *client.Response, req *client.Request,
    ) error {
        dep := resp.Header(fiber.HeaderDeprecation)
        if dep == "" {
            return nil
        }
        // The URI the client sent, after the base URL was applied.
        uri := req.RawRequest.URI()
        origin := string(uri.Scheme()) + "://" + string(uri.Host())
        sunsetHeader := resp.Header(fiber.HeaderSunset)
        link := resp.Header(fiber.HeaderLink)
        notice := origin + "|" + dep + "|" + sunsetHeader + "|" + link
        if _, loaded := seen.LoadOrStore(notice, struct{}{}); loaded {
            return nil
        }

        // Path only: a query string can carry a token.
        endpoint := req.Method() + " " + origin + string(uri.Path())
        attrs := []any{"endpoint", endpoint, "status", resp.StatusCode()}
        unix := strings.TrimPrefix(dep, "@")
        if sec, err := strconv.ParseInt(unix, 10, 64); err == nil {
            attrs = append(attrs, "deprecated", time.Unix(sec, 0).UTC())
        }
        if sunset, err := http.ParseTime(sunsetHeader); err == nil {
            attrs = append(attrs, "sunset", sunset, "days_left",
                int(time.Until(sunset).Hours()/24))
        }
        if link != "" {
            attrs = append(attrs, "link", link)
        }
        logger.Warn("API endpoint is deprecated", attrs...)
        return nil
    }
}
```

My first version keyed `seen` by the request path. That logs once per path,
and a deprecated `/v1/plans/{id}` has a path per ID, so the map grows with
every ID the service ever fetches. The key is now the notice itself, the three
header values, together with the origin the request went to. A whole
deprecated group sends one notice, so it gets one warning, and the map holds
one entry per schedule and API. Two services that announce the same dates with
the same relative link still get a warning each.

The origin and path come from `req.RawRequest.URI()`, the URI the client
actually sent after applying its base URL. `req.URL()` would return the string
passed to `Get`, with no host and with any query string a caller wrote into
it. The warning logs the path only, because a query can carry a token.

The hook goes onto the client next to the base URL:

```go
    cc := client.New().
        SetBaseURL(base).
        AddResponseHook(warnOnDeprecation(logger))
```

Three calls to `/v1/plans` gave one warning and three normal log lines:

```text
$ go run . -client
level=WARN msg="API endpoint is deprecated"
  endpoint="GET http://127.0.0.1:3000/v1/plans" status=200
  deprecated=2026-12-01T00:00:00.000Z sunset=2027-06-30T23:59:59.000Z days_left=192
  link="</docs/v2-migration>; rel=\"deprecation\""
level=INFO msg="fetched plans" status=200 bytes=66
level=INFO msg="fetched plans" status=200 bytes=66
level=INFO msg="fetched plans" status=200 bytes=66
```

I removed the `time=` field from each line and wrapped the warning. The hook
returns `nil` in every branch: a header it cannot parse must not turn a
working call into an error.

## A Cache in Front Strips the Schedule

In a test, I first registered the cache at the top of the app with
`app.Use(cache.New(...))` and `Expiration: time.Minute`, and the deprecation
middleware on the group. The first request had all three headers. The second
came from the cache:

```text
0 X-Cache=miss Deprecation="@1796083200" Sunset="Wed, 30 Jun 2027 ..."
1 X-Cache=hit Deprecation="" Sunset=""
```

That is a test run with `app.Test`, shortened. A cache hit returns before
anything behind the cache runs, and the deprecation middleware was behind it.
By default the cache stores only a fixed set of response headers, so the hit
came back without the schedule. Every client served from the cache misses the
notice, for as long as an entry lives: one minute here, five minutes with the
cache's default `Expiration`.

The fix is the order: the cache now sits on the group, after the deprecation
middleware:

```go
    v1.Use(cache.New(cache.Config{Expiration: time.Minute}))
```

Then the headers are set on every request before the cache decides anything,
and a hit carries the same `Deprecation`, `Sunset` and `Link` as the miss. I
checked that in the final app.

`StoreResponseHeaders: true` on the cache also kept the headers on a hit in my
test, but from storage, not from the middleware. The
[middleware's documentation](/middleware/deprecation#ordering) names the cost:
after you move a date, entries stored earlier keep serving the old one until
they expire, and an external storage can outlive a deploy. Ordering avoids the
question.

## The Route Still Answers 200 After Its Sunset

On 1 July 2027, the route above still answers `200`. The middleware describes
a schedule and enforces none of it; its documentation calls the headers a
hint, and says that RFC 8594 reads a sunset in the past as "now". A client that
reads the header after the date is told the endpoint should be gone, while it
keeps working.

`goneAfter` is the part of the app that acts on the date:

```go
// goneAfter answers 410 Gone once sunset has passed. The deprecation
// middleware only sets headers; it never stops a route by itself.
func goneAfter(sunset time.Time, now func() time.Time) fiber.Handler {
    return func(c fiber.Ctx) error {
        if now().Before(sunset) {
            return c.Next()
        }
        return c.Status(fiber.StatusGone).JSON(fiber.Map{
            "error":   "this API version was shut down",
            "migrate": migrationGuide,
        })
    }
}
```

It reads the same `v1Sunset` as the headers, so the date the clients were told
and the date the server acts on cannot drift apart. It goes between the
deprecation middleware and the cache:

```go
    v1.Use(goneAfter(v1Sunset, now))
    v1.Use(cache.New(cache.Config{Expiration: time.Minute}))
```

`410 Gone` tells a client that the resource was removed on purpose and that
the removal is likely permanent, which a `404` does not. The `now` parameter
lets the switch be tested without waiting until July; `main` reads a fixed time
from `FAKE_NOW` for the same reason. Started with
`FAKE_NOW=2027-07-01T00:00:00Z`:

```text
$ curl -si localhost:3000/v1/plans
HTTP/1.1 410 Gone
Deprecation: @1796083200
Sunset: Wed, 30 Jun 2027 23:59:59 GMT
Link: </docs/v2-migration>; rel="deprecation"

{"error":"this API version was shut down","migrate":"/docs/v2-migration"}
```

I cut `Date`, `Content-Type`, `Content-Length` and `Vary`. The `410` still
carries the migration link, because the deprecation middleware sets its headers
before the rest of the chain runs, and that includes a response that a later
handler writes instead of calling `c.Next()`.

The order against the cache matters a second time here. With the cache in
front of `goneAfter`, I filled the cache one second before the sunset and asked
again one second after it: the second answer was a cached `200`. Behind the
gate, the same pair of requests gave `200` and then `410`.

Who pays for the `410` is a question for the weeks before the date. For a
public API, the sunset is a promise to clients you do not know, and they pay
if they missed the headers. For an internal API, the warning from the client
hook tells you which services still call the route, and the date can move if
the last caller needs another month. Move it before it passes: a route that
answered `410` and then comes back contradicts the status code it sent.

## main.go With the Gate and the Hook

`go run .` serves the API on `127.0.0.1:3000`, and `go run . -client` runs the
client against it. `FAKE_NOW` takes an RFC 3339 time and stands in for the
clock in `goneAfter`.

<!-- markdownlint-disable MD033 -->
<details>
<summary>main.go (160 lines)</summary>

```go
package main

import (
    "flag"
    "log"
    "log/slog"
    "net/http"
    "os"
    "strconv"
    "strings"
    "sync"
    "time"

    "github.com/gofiber/fiber/v3"
    "github.com/gofiber/fiber/v3/client"
    "github.com/gofiber/fiber/v3/middleware/cache"
    "github.com/gofiber/fiber/v3/middleware/cors"
    "github.com/gofiber/fiber/v3/middleware/deprecation"
)

const migrationGuide = "/docs/v2-migration"

// The schedule of the old version, in one place.
var (
    v1Deprecated = time.Date(2026, time.December, 1, 0, 0, 0, 0, time.UTC)
    v1Sunset     = time.Date(2027, time.June, 30, 23, 59, 59, 0, time.UTC)
)

type plan struct {
    ID    string `json:"id"`
    Price int    `json:"price_cents"`
}

var plans = []plan{{ID: "basic", Price: 900}, {ID: "pro", Price: 2900}}

// goneAfter answers 410 Gone once sunset has passed. The deprecation
// middleware only sets headers; it never stops a route by itself.
func goneAfter(sunset time.Time, now func() time.Time) fiber.Handler {
    return func(c fiber.Ctx) error {
        if now().Before(sunset) {
            return c.Next()
        }
        return c.Status(fiber.StatusGone).JSON(fiber.Map{
            "error":   "this API version was shut down",
            "migrate": migrationGuide,
        })
    }
}

func newApp(now func() time.Time) *fiber.App {
    app := fiber.New()

    app.Use(cors.New(cors.Config{
        AllowOrigins:  []string{"https://app.example.com"},
        ExposeHeaders: []string{"Deprecation", "Sunset", "Link"},
    }))

    app.Get(migrationGuide, func(c fiber.Ctx) error {
        return c.SendString("Replace /v1/plans with /v2/plans. " +
            "The list moves from the top-level array into the plans field.\n")
    })

    v1 := app.Group("/v1", deprecation.New(deprecation.Config{
        Deprecation: v1Deprecated,
        Sunset:      v1Sunset,
        Link:        migrationGuide,
    }))
    v1.Use(goneAfter(v1Sunset, now))
    v1.Use(cache.New(cache.Config{Expiration: time.Minute}))
    v1.Get("/plans", func(c fiber.Ctx) error {
        return c.JSON(plans)
    })

    app.Get("/v2/plans", func(c fiber.Ctx) error {
        return c.JSON(fiber.Map{"plans": plans})
    })

    return app
}

// warnOnDeprecation logs each deprecation notice once per API origin, with
// the first endpoint that sent it.
func warnOnDeprecation(logger *slog.Logger) client.ResponseHook {
    var seen sync.Map
    return func(
        _ *client.Client, resp *client.Response, req *client.Request,
    ) error {
        dep := resp.Header(fiber.HeaderDeprecation)
        if dep == "" {
            return nil
        }
        // The URI the client sent, after the base URL was applied.
        uri := req.RawRequest.URI()
        origin := string(uri.Scheme()) + "://" + string(uri.Host())
        sunsetHeader := resp.Header(fiber.HeaderSunset)
        link := resp.Header(fiber.HeaderLink)
        notice := origin + "|" + dep + "|" + sunsetHeader + "|" + link
        if _, loaded := seen.LoadOrStore(notice, struct{}{}); loaded {
            return nil
        }

        // Path only: a query string can carry a token.
        endpoint := req.Method() + " " + origin + string(uri.Path())
        attrs := []any{"endpoint", endpoint, "status", resp.StatusCode()}
        unix := strings.TrimPrefix(dep, "@")
        if sec, err := strconv.ParseInt(unix, 10, 64); err == nil {
            attrs = append(attrs, "deprecated", time.Unix(sec, 0).UTC())
        }
        if sunset, err := http.ParseTime(sunsetHeader); err == nil {
            attrs = append(attrs, "sunset", sunset, "days_left",
                int(time.Until(sunset).Hours()/24))
        }
        if link != "" {
            attrs = append(attrs, "link", link)
        }
        logger.Warn("API endpoint is deprecated", attrs...)
        return nil
    }
}

func runClient(base string) error {
    logger := slog.New(slog.NewTextHandler(os.Stderr, nil))
    cc := client.New().
        SetBaseURL(base).
        AddResponseHook(warnOnDeprecation(logger))

    for range 3 {
        resp, err := cc.Get("/v1/plans")
        if err != nil {
            return err
        }
        logger.Info("fetched plans", "status", resp.StatusCode(),
            "bytes", len(resp.Body()))
        resp.Close()
    }
    return nil
}

func main() {
    asClient := flag.Bool("client", false, "call the API instead of serving it")
    flag.Parse()

    if *asClient {
        if err := runClient("http://127.0.0.1:3000"); err != nil {
            log.Fatal(err)
        }
        return
    }

    now := time.Now
    if v := os.Getenv("FAKE_NOW"); v != "" {
        t, err := time.Parse(time.RFC3339, v)
        if err != nil {
            log.Fatalf("FAKE_NOW: %v", err)
        }
        now = func() time.Time { return t }
    }

    log.Fatal(newApp(now).Listen("127.0.0.1:3000"))
}
```

</details>
<!-- markdownlint-enable MD033 -->

## Internal References

- [Deprecation Middleware](/middleware/deprecation) and its
  [notes on ordering](/middleware/deprecation#ordering)
- [CORS Middleware: Config](/middleware/cors#config)
- [Cache Middleware: Config](/middleware/cache#config)
- [Client Hooks: Response Hooks](/client/hooks#response-hooks)
- [Fiber v3.8.0 release](https://github.com/gofiber/fiber/releases/tag/v3.8.0)
- [Add the deprecation middleware (#4858) by anqorithm](https://github.com/gofiber/fiber/pull/4858)
- [RFC 9745: The Deprecation HTTP Response Header Field](https://www.rfc-editor.org/rfc/rfc9745)
- [RFC 8594: The Sunset HTTP Header Field](https://www.rfc-editor.org/rfc/rfc8594)
