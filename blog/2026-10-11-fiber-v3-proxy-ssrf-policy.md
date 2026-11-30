---
slug: fiber-v3-proxy-ssrf-policy
title: "Upstream Host Blocked? Fixing a Gateway Under the Proxy's SSRF Policy"
authors: [renewerner87]
tags: [fiber, v3, proxy, ssrf, security, gateway, middleware, go]
description: "Fiber's proxy now refuses private upstreams by default; give each internal Balancer its own SecurityPolicy and keep the strict default for user URLs."
---

After a Fiber upgrade, every request to `/api/users` comes back as a `500` whose
body tells anyone who asks what went wrong:

```text
proxy: upstream host resolves to a blocked address: localhost -> 127.0.0.1
```

In Docker Compose or Kubernetes the hostname is `users` or `users.default.svc`
and the IP starts with `10.` or `172.`, but the message is the same. With an IP
literal in the `proxy.Balancer` config, the process panics at startup instead:
`proxy: upstream host resolves to a blocked address: 127.0.0.1`.

This is not a regression. The [proxy middleware](/middleware/proxy) now rejects
upstreams on loopback, private, link-local and similar addresses by default. The
fix is a `SecurityPolicy` on each internal `Balancer`, not the package-level
one.

<!-- truncate -->

[Fiber v3.5.0](https://github.com/gofiber/fiber/releases/tag/v3.5.0) brought
this policy with [#4405](https://github.com/gofiber/fiber/pull/4405), so it
shows up on the upgrade from v3.4.0. I tested the gateway in this post against
v3.5.0, which needs Go 1.25 or newer.

## What the Default Policy Refuses

In server-side request forgery (SSRF), an attacker gets your server to send
requests to targets only it can reach: the AWS instance metadata service on the
link-local address `169.254.169.254`, which can hand out the instance role's
credentials, an admin panel bound to `127.0.0.1`, an internal service that
trusts every request from inside the VPC. A proxy becomes that tool when part of
the upstream address comes from the request: an image proxy that loads
`?url=...`, a webhook tester, a link preview, a per-tenant upstream a customer
can edit.

`proxy.DefaultSecurityPolicy()` returns four strict settings:

- `AllowedSchemes` is `["http", "https"]`, so `file`, `gopher` and every other
  scheme are rejected.
- `AllowPrivateIPs` is `false`. Upstreams that resolve to loopback, RFC 1918
  private, link-local, multicast, unspecified or CGNAT addresses are rejected,
  as are IPv6 unique local addresses and the IPv6 transition ranges that can
  carry an embedded IPv4 address.
- `AllowHTTPSDowngrade` is `false`: `DoRedirects` refuses to follow a redirect
  from `https` to plain `http`.
- `KeepHopByHopHeaders` is `false`: `Connection`, `Transfer-Encoding`, `Upgrade`
  and the other hop-by-hop headers are stripped in both directions.

The check looks at what a hostname resolves to, not how it is spelled:
`localhost`, a Docker service name and an IPv4-mapped IPv6 literal like
`[::ffff:127.0.0.1]` all end up as the same blocked loopback address. It also
fails closed: a failed DNS lookup counts as blocked, as `ErrUpstreamHostBlocked`
wrapping the lookup error.

## Startup Panic or 500: Where Each Helper Checks

`proxy.Balancer` checks IP literals at construction and panics on a blocked one,
but does not resolve hostnames at startup. Instead, it installs a dialer on each
upstream client that resolves the name and checks every returned address on each
new connection. That defeats DNS rebinding, where a hostname resolves to a
public address when it is validated and to a private one when it is used. It is
also why `Servers: []string{"http://localhost:8081"}` starts without complaint
and fails on the first request.

The runtime helpers `Do`, `Forward`, `DoRedirects`, `DoTimeout` and `DoDeadline`
check the target on every call, with a DNS lookup for hostnames, and
`DoRedirects` checks every redirect target before following it. So
`Forward("http://127.0.0.1:8081")` constructs fine and returns a `500` per
request. In the v3.5.0 source, the clients these helpers send through also get
the dial-time check, installed through fasthttp's `ConfigureClient` hook. The
proxy documentation describes this guard as well.

`DomainForward` and `BalancerForward` do both: they check their upstream at
construction, resolving hostnames, panic if it is blocked, and check again per
request. If a Compose file starts the gateway before the `users` container,
`BalancerForward([]string{"http://users:8081"})` panics with
`users lookup failed`, because the name does not resolve yet.

Go does not cache DNS answers in the process, so under the strict policy every
call to `Do`, `Forward`, `DomainForward` or `BalancerForward` with a hostname
upstream and every new connection to one costs your resolver a lookup. An IP
literal needs none. With `AllowPrivateIPs` set, the validation skips it.

A `Balancer` takes `Config.SecurityPolicy` if set, and otherwise copies the
package-level policy at construction. Every other helper has no config struct
and reads the package-level policy, set with `proxy.WithSecurityPolicy`, on each
request: one setting for the whole process.

## The One-Line Fix and What It Opened

The quickest way to make the `500`s go away is one line in `main`:

```go
// Don't do this in a process that also proxies user-supplied URLs.
proxy.WithSecurityPolicy(proxy.SecurityPolicy{AllowPrivateIPs: true})
```

After that call, every `Balancer` constructed without a policy of its own
accepts private upstreams again, and so does every runtime helper in the
process, including any handler that forwards to a URL from the request. I tried
it against the gateway in this post, which also runs an image proxy on `/img`: a
request to `/img?url=http://localhost:8081/api/users/7` went straight through to
the internal users service, and only the content-type check further down kept
the JSON away from the caller. A plain `proxy.Forward` to the same address
returned the user record outright.

The [proxy docs](/middleware/proxy#examples) use `WithSecurityPolicy` this way
for local development: fine for a throwaway dev server or a process whose only
proxy use is one internal `Forward`, wrong for anything that also fetches what a
user names.

## A Relaxed Policy for One Balancer

A `Balancer` only talks to the addresses in `Config.Servers`, which nothing in
the request can change, so when they come from your own configuration, allowing
private IPs for that one balancer costs nothing. The gateway in this post (full
source and test at the end) forwards `/api/users/*` to an internal users service
and serves `/img`, an image proxy that loads a picture from a URL in the query
string. The internal route gets its own policy:

```go
// internalPolicy relaxes the SSRF check for one balancer whose upstreams come
// from our own configuration. Everything else keeps the package default.
func internalPolicy() *proxy.SecurityPolicy {
    p := proxy.DefaultSecurityPolicy()
    p.AllowPrivateIPs = true
    return &p
}
```

`internalPolicy` changes only `AllowPrivateIPs`, so the scheme allowlist and the
hop-by-hop stripping stay on. Because it builds on
`proxy.DefaultSecurityPolicy()` instead of a `SecurityPolicy` literal, a field
added in a later release also starts with its safe value. `/img` keeps the
strict package-level policy, and the balancer takes the relaxed one through its
config:

```go
    users := proxy.Balancer(proxy.Config{
        Servers:        []string{usersUpstream},
        SecurityPolicy: internalPolicy(),
        Timeout:        2 * time.Second,
        // Balancer does not set X-Real-IP like Forward does. Overwrite it so
        // clients cannot spoof the address the users service sees.
        ModifyRequest: func(c fiber.Ctx) error {
            ip := c.IP()
            c.Request().Header.Del("X-Real-IP")
            c.Request().Header.Add("X-Real-IP", ip)
            return nil
        },
    })
```

Only a `Balancer` takes its own policy, so internal routes on `Forward`,
`BalancerForward` or `DomainForward` have to move, and the move changes three
things. `Balancer` does not overwrite `X-Real-IP` the way those helpers do,
hence the `ModifyRequest`; without it, a client could tell the users service any
address it likes. `Balancer` uses only the host and port of each entry in
`Servers`, so `http://users:8081/v1` no longer adds the `/v1` prefix. And its
`Timeout` defaults to one second, which may be shorter than what you had. With
your own `*fasthttp.LBClient` as `Config.Client`, the balancer installs no check
at all, since it does not build the connections.

## Keep the Network Out of the Error Body

Fiber's default error handler writes `err.Error()` into the response, which is
how the `500` at the top of this post published the upstream hostname and IP
address. The wrapper around the balancer is the other half of the fix:

```go
    app.Use("/api/users", func(c fiber.Ctx) error {
        err := users(c)
        switch {
        case err == nil:
            return nil
        case errors.Is(err, fasthttp.ErrTimeout),
            errors.Is(err, fasthttp.ErrDialTimeout):
            log.Printf("users upstream: %v", err)
            return fiber.ErrGatewayTimeout
        default:
            log.Printf("users upstream: %v", err)
            return fiber.ErrBadGateway
        }
    })
```

It logs the error and answers `502 Bad Gateway`, or `504 Gateway Timeout` when
fasthttp reports a response or connect timeout. With the users service stalled
past the two-second `Timeout`, a request to `/api/users/slow` returns after two
seconds with `{"error":"Gateway Timeout"}` and nothing about the network behind
it. With a users service on `127.0.0.1:8081`, the internal route works as it did
on v3.4.0:

```bash
curl -i http://localhost:3000/api/users/42
```

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Content-Length: 24

{"id":"42","name":"Ada"}
```

## The Image Proxy Still Refuses Inward URLs

`/img` keeps the default policy and refuses everything that points inward:

```bash
curl -i "http://localhost:3000/img?url=http://169.254.169.254/latest/meta-data/"
```

```text
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8
Content-Length: 27

{"error":"url not allowed"}
```

`http://localhost:8081/api/users/1` and `http://[::ffff:127.0.0.1]:8081/` get
the same answer. `http://0x7f000001:8081/`, a hex spelling of `127.0.0.1` that
browsers accept, gets `{"error":"url host does not resolve"}`, because Go's
resolver on Linux finds no host by that name, not because it is recognized as
loopback. On platforms where the system resolver returns `127.0.0.1` for it, the
loopback check rejects it. From the server log:

<!-- markdownlint-disable MD013 -->

```text
img: refused "http://169.254.169.254": proxy: upstream host resolves to a blocked address: 169.254.169.254
img: refused "http://localhost:8081": proxy: upstream host resolves to a blocked address: localhost -> 127.0.0.1
img: refused "http://[::ffff:127.0.0.1]:8081": proxy: upstream host resolves to a blocked address: 127.0.0.1
img: resolve "http://0x7f000001:8081": proxy: upstream host resolves to a blocked address: 0x7f000001 lookup failed: lookup 0x7f000001 on 8.8.8.8:53: no such host
```

<!-- markdownlint-enable MD013 -->

Since a failed lookup is reported as `ErrUpstreamHostBlocked`, the handler asks
`errors.As` for a `*net.DNSError` first:

```go
        err = proxy.DoRedirects(c, target, 3, client)
        if err != nil {
            c.Response().Reset()
            var dnsErr *net.DNSError
            switch {
            case errors.As(err, &dnsErr):
                log.Printf("img: resolve %q: %v", logTarget, err)
                if dnsErr.IsNotFound {
                    return fiber.NewError(fiber.StatusBadRequest,
                        "url host does not resolve")
                }
                return fiber.ErrBadGateway // resolver timeout or failure
            case isPolicyError(err):
                log.Printf("img: refused %q: %v", logTarget, err)
                return fiber.NewError(fiber.StatusBadRequest, "url not allowed")
            }
            log.Printf("img: fetch %q: %v", logTarget, err)
            return fiber.ErrBadGateway
        }
```

A name that does not exist (`IsNotFound`) is the user's mistake and gets a `400`
they can act on. A resolver timeout or any other DNS failure is the gateway's
problem and becomes a `502`, so clients know a retry may work. The four policy
errors become `400`, since the gateway will not fetch that URL. Everything else,
from connection refused to an oversized body, is the remote side's fault and
becomes a `502`.

Before fetching, the handler refuses URLs with credentials, such as
`https://alice:secret@example.com/a.png`: no image URL needs them, and refusing
them keeps them out of every log line. Signed image URLs carry their token in
the query string or in a path segment, so the logs print only scheme and host.
Plain `http` stays allowed because putting old `http` images on `https` pages is
a main reason image proxies exist. If you can do without that, accept only
`https`, and no signed URL travels to the image host in clear text.

## What the Policy Leaves Open for User-Supplied URLs

The SSRF check decides which hosts the proxy may talk to, not what it sends
there or passes back.

### Request and Response Headers

`proxy.Do` and its siblings reuse the incoming request, pointed at the upstream
URL and stripped of hop-by-hop headers, so everything else the browser sent to
your domain goes along: the session cookie, an `Authorization` header, whatever
your frontend adds. `DoRedirects` removes `Cookie` and `Authorization` when a
redirect crosses to another host, but the first request carries all of it. That
suits an internal service. For `http://203.0.113.10/cat.png`, it hands your
user's session to whoever runs that host. The remote headers come back as if
your domain had sent them, so a `Set-Cookie` from the image host lands in your
domain's cookie jar.

`keepOnly` puts both directions through an allowlist:

```go
// keepOnly deletes every header except the allowed ones. It collects the
// names first because deleting while iterating the header store is not safe.
func keepOnly(h interface {
    All() iter.Seq2[[]byte, []byte]
    Del(key string)
}, allowed ...string,
) {
    var drop []string
    for k := range h.All() {
        name := string(k)
        keep := false
        for _, a := range allowed {
            if strings.EqualFold(name, a) {
                keep = true
                break
            }
        }
        if !keep {
            drop = append(drop, name)
        }
    }
    for _, name := range drop {
        h.Del(name)
    }
}
```

`Accept` and the two conditional headers go out, and seven headers come back,
`Vary` among them: an upstream that picks the image format from the forwarded
`Accept` says so in `Vary`, and without it a cache in front of the gateway could
hand an AVIF to a client that asked for PNG. I prefer an allowlist over deleting
`Cookie` and `Authorization` by name, because the next custom header your
frontend adds should not leak just because nobody updated a list. Dropping
`User-Agent` has a cost: some image hosts answer requests without one with a
`403`. If yours do, send a fixed one of your own, not the browser's.

### Untrusted Content on Your Origin

Whatever `/img` returns is served from your domain, so a user who can make it
return `text/html` gets a page on your origin. The handler passes only the
raster formats in `imageTypes`, `nosniff` stops browsers from guessing a
different type, and the `sandbox` content security policy limits the damage if
something slips through.

Once a fetch got as far as a response, say on a redirect hop or a body that was
too large, `c.Response()` already holds the remote status, headers and body.
Returning an error does not clear them: the error handler sets a new status and
body, and the remote headers stay. So every error path in `imageProxy` calls
`Reset()` on the response first.

### Size and Time

A user who can name a URL can name a 10 GB file or a server that sends one byte
per minute. The image proxy's own client limits both:

```go
// newImageClient returns the dedicated client for fetching user-supplied URLs.
// Use it only here, so that no connection pool predates the SSRF guard.
func newImageClient() *fasthttp.Client {
    return &fasthttp.Client{
        NoDefaultUserAgentHeader: true,
        DisablePathNormalizing:   true,
        ReadTimeout:              5 * time.Second,
        WriteTimeout:             5 * time.Second,
        MaxResponseBodySize:      5 << 20, // 5 MiB
        MaxConnsPerHost:          64,
    }
}
```

`MaxResponseBodySize` caps the body at 5 MiB, still up to 5 MiB in memory per
request, and `ReadTimeout` bounds each response including its body.
`DoRedirects` gets three hops, each through the same check, which stops the old
trick of a public URL that redirects to `169.254.169.254`.

There is no overall deadline, though. `DoRedirects` has no timeout variant, the
policy allows up to five seconds for each DNS lookup, and every hop gets its own
read timeout, so one request can take well over the five seconds the client
config suggests. In production, I would put a concurrency limit and a [rate
limiter](/middleware/limiter) in front of `/img`, and cache the results, so slow
or abusive URLs cannot tie up the gateway.

### Clients and Dialers

A client passed to a helper as the optional argument gets the dial-time check on
first use. fasthttp keeps one connection pool per host inside each client, and a
pool created before the check was installed keeps its unchecked dialer. A client
made for this one handler has no such pools, so all its connections are checked.
The alternative, `proxy.WithClient`, replaces the client for every helper in the
process.

The dial check validates the address, then calls your client's `Dial`, if set,
with it, so a custom `Dial` that connects somewhere else, such as through an
egress proxy, makes the check meaningless. Every resolved address, IPv4 or IPv6,
has to pass, but unless `DialDualStack` is set, the dialer only tries the IPv4
addresses that passed and skips the IPv6 ones, so an IPv6-only host is
unreachable. Both behaviors come straight from `security.go` in v3.5.0.

A check in application code protects only the code paths that go through it. If
you proxy user-supplied URLs at any scale, an egress firewall that blocks the
metadata address and your private ranges still matters, as does IMDSv2 on AWS.

## Faking a Public Upstream in a Test

A test keeps a refactor from quietly undoing this, say a `WithSecurityPolicy`
call to fix a local setup or a shared image client. It needs a "public"
upstream, though, and everything a test can start listens on loopback. So the
test points the image proxy at `203.0.113.10`, an address reserved for
documentation that the policy treats as public, and gives the client a `Dial`
that connects to the local test server instead:

```go
// pretendPublic returns an image client whose connections all land on addr.
// The SSRF guard still validates the IP from the URL (203.0.113.10 is a
// public documentation address) before it calls this Dial.
func pretendPublic(addr string) *fasthttp.Client {
    c := newImageClient()
    c.Dial = func(string) (net.Conn, error) { return net.Dial("tcp", addr) }
    return c
}
```

Save the test from the end of this post as `main_test.go` next to `main.go` and
run `go test -race`. It checks that the internal route reaches a loopback
upstream and overwrites a spoofed `X-Real-IP`, that a real image passes and an
HTML page does not, that a redirect to the metadata address is refused, and that
no cookie crosses in either direction. To see whether it catches regressions, I
commented out the two `keepOnly` calls, and it failed on the cookie checks.
Without the `X-Real-IP` lines in `ModifyRequest`, it failed on the spoofed
address.

## Checklist for the Gateway Upgrade

- Give each internal `Balancer` a `Config.SecurityPolicy` from
  `proxy.DefaultSecurityPolicy()` with `AllowPrivateIPs` set; keep the
  package-level policy strict.
- On routes moved to `Balancer`, set `X-Real-IP` in `ModifyRequest` and check
  for paths in `Servers` and the one-second `Timeout`.
- Map balancer errors to `502` and `504` so the error body stops naming your
  network.
- Fetch user-supplied URLs with a dedicated `*fasthttp.Client` that sets
  `MaxResponseBodySize` and timeouts, and allow few `DoRedirects` hops.
- Allowlist headers both ways, serve only expected image types with `nosniff`
  and a `sandbox` content security policy, and `Reset()` the response on errors.
- Keep a test that reaches a fake public host through a custom `Dial` and fails
  on a leaked cookie or a redirect to `169.254.169.254`.
- Block the metadata address and private ranges in an egress firewall; use
  IMDSv2 on AWS.

## The Complete Gateway and Its Test

<!-- markdownlint-disable MD033 -->

<details>
<summary>main.go (213 lines)</summary>

```go
package main

import (
    "errors"
    "iter"
    "log"
    "mime"
    "net"
    "net/url"
    "os"
    "strings"
    "time"

    "github.com/gofiber/fiber/v3"
    "github.com/gofiber/fiber/v3/middleware/proxy"
    "github.com/valyala/fasthttp"
)

// Response types the image proxy passes through. SVG is missing on purpose:
// it can carry scripts.
var imageTypes = map[string]bool{
    "image/avif": true,
    "image/gif":  true,
    "image/jpeg": true,
    "image/png":  true,
    "image/webp": true,
}

// internalPolicy relaxes the SSRF check for one balancer whose upstreams come
// from our own configuration. Everything else keeps the package default.
func internalPolicy() *proxy.SecurityPolicy {
    p := proxy.DefaultSecurityPolicy()
    p.AllowPrivateIPs = true
    return &p
}

// newImageClient returns the dedicated client for fetching user-supplied URLs.
// Use it only here, so that no connection pool predates the SSRF guard.
func newImageClient() *fasthttp.Client {
    return &fasthttp.Client{
        NoDefaultUserAgentHeader: true,
        DisablePathNormalizing:   true,
        ReadTimeout:              5 * time.Second,
        WriteTimeout:             5 * time.Second,
        MaxResponseBodySize:      5 << 20, // 5 MiB
        MaxConnsPerHost:          64,
    }
}

func newGateway(usersUpstream string, imageClient *fasthttp.Client) *fiber.App {
    app := fiber.New(fiber.Config{ErrorHandler: errorHandler})

    users := proxy.Balancer(proxy.Config{
        Servers:        []string{usersUpstream},
        SecurityPolicy: internalPolicy(),
        Timeout:        2 * time.Second,
        // Balancer does not set X-Real-IP like Forward does. Overwrite it so
        // clients cannot spoof the address the users service sees.
        ModifyRequest: func(c fiber.Ctx) error {
            ip := c.IP()
            c.Request().Header.Del("X-Real-IP")
            c.Request().Header.Add("X-Real-IP", ip)
            return nil
        },
    })
    app.Use("/api/users", func(c fiber.Ctx) error {
        err := users(c)
        switch {
        case err == nil:
            return nil
        case errors.Is(err, fasthttp.ErrTimeout),
            errors.Is(err, fasthttp.ErrDialTimeout):
            log.Printf("users upstream: %v", err)
            return fiber.ErrGatewayTimeout
        default:
            log.Printf("users upstream: %v", err)
            return fiber.ErrBadGateway
        }
    })

    app.Get("/img", imageProxy(imageClient))

    return app
}

func imageProxy(client *fasthttp.Client) fiber.Handler {
    return func(c fiber.Ctx) error {
        target := c.Query("url")
        u, err := url.Parse(target)
        if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
            return fiber.NewError(fiber.StatusBadRequest,
                "url must be an absolute http(s) URL")
        }
        // An image URL has no business carrying credentials, and refusing
        // them here keeps them out of the logs below.
        if u.User != nil {
            return fiber.NewError(fiber.StatusBadRequest,
                "url must not contain credentials")
        }
        // Log scheme and host only: signed URLs carry their token in the
        // query string or in the path.
        logTarget := u.Scheme + "://" + u.Host

        // The incoming request is reused as the outgoing one, so drop
        // everything the third party has no business seeing: cookies,
        // Authorization, forwarding headers.
        keepOnly(&c.Request().Header, fiber.HeaderAccept,
            fiber.HeaderIfNoneMatch, fiber.HeaderIfModifiedSince)

        err = proxy.DoRedirects(c, target, 3, client)
        if err != nil {
            c.Response().Reset()
            var dnsErr *net.DNSError
            switch {
            case errors.As(err, &dnsErr):
                log.Printf("img: resolve %q: %v", logTarget, err)
                if dnsErr.IsNotFound {
                    return fiber.NewError(fiber.StatusBadRequest,
                        "url host does not resolve")
                }
                return fiber.ErrBadGateway // resolver timeout or failure
            case isPolicyError(err):
                log.Printf("img: refused %q: %v", logTarget, err)
                return fiber.NewError(fiber.StatusBadRequest, "url not allowed")
            }
            log.Printf("img: fetch %q: %v", logTarget, err)
            return fiber.ErrBadGateway
        }

        res := c.Response()
        keepOnly(&res.Header,
            fiber.HeaderContentType, fiber.HeaderContentLength,
            fiber.HeaderContentEncoding, fiber.HeaderETag,
            fiber.HeaderLastModified, fiber.HeaderCacheControl,
            fiber.HeaderVary)

        switch res.StatusCode() {
        case fiber.StatusOK:
        case fiber.StatusNotModified:
            return nil
        default:
            log.Printf("img: %q answered %d", logTarget, res.StatusCode())
            res.Reset()
            return fiber.ErrBadGateway
        }

        contentType := string(res.Header.ContentType())
        mediaType, _, err := mime.ParseMediaType(contentType)
        if err != nil || !imageTypes[mediaType] {
            log.Printf("img: %q is %q, not an image", logTarget, contentType)
            res.Reset()
            return fiber.NewError(fiber.StatusBadGateway,
                "upstream did not return a supported image")
        }

        c.Set(fiber.HeaderXContentTypeOptions, "nosniff")
        c.Set(fiber.HeaderContentSecurityPolicy, "default-src 'none'; sandbox")
        return nil
    }
}

func isPolicyError(err error) bool {
    return errors.Is(err, proxy.ErrUpstreamHostBlocked) ||
        errors.Is(err, proxy.ErrUpstreamSchemeNotAllowed) ||
        errors.Is(err, proxy.ErrUpstreamHostInvalid) ||
        errors.Is(err, proxy.ErrRedirectDowngrade)
}

// keepOnly deletes every header except the allowed ones. It collects the
// names first because deleting while iterating the header store is not safe.
func keepOnly(h interface {
    All() iter.Seq2[[]byte, []byte]
    Del(key string)
}, allowed ...string,
) {
    var drop []string
    for k := range h.All() {
        name := string(k)
        keep := false
        for _, a := range allowed {
            if strings.EqualFold(name, a) {
                keep = true
                break
            }
        }
        if !keep {
            drop = append(drop, name)
        }
    }
    for _, name := range drop {
        h.Del(name)
    }
}

func errorHandler(c fiber.Ctx, err error) error {
    var fe *fiber.Error
    if errors.As(err, &fe) {
        return c.Status(fe.Code).JSON(fiber.Map{"error": fe.Message})
    }
    log.Printf("%s %s: %v", c.Method(), c.Path(), err)
    return c.Status(fiber.StatusInternalServerError).
        JSON(fiber.Map{"error": "internal error"})
}

func main() {
    usersUpstream := os.Getenv("USERS_UPSTREAM")
    if usersUpstream == "" {
        usersUpstream = "http://127.0.0.1:8081"
    }

    app := newGateway(usersUpstream, newImageClient())
    log.Fatal(app.Listen(":3000"))
}
```

</details>

<details>
<summary>main_test.go (99 lines)</summary>

```go
package main

import (
    "io"
    "net"
    "net/http/httptest"
    "sync/atomic"
    "testing"

    "github.com/gofiber/fiber/v3"
    "github.com/valyala/fasthttp"
)

// startUpstream runs app on a loopback listener and returns its address.
func startUpstream(t *testing.T, app *fiber.App) string {
    t.Helper()
    ln, err := net.Listen("tcp", "127.0.0.1:0")
    if err != nil {
        t.Fatal(err)
    }
    go func() {
        _ = app.Listener(ln, fiber.ListenConfig{DisableStartupMessage: true})
    }()
    t.Cleanup(func() { _ = app.Shutdown() })
    return ln.Addr().String()
}

// pretendPublic returns an image client whose connections all land on addr.
// The SSRF guard still validates the IP from the URL (203.0.113.10 is a
// public documentation address) before it calls this Dial.
func pretendPublic(addr string) *fasthttp.Client {
    c := newImageClient()
    c.Dial = func(string) (net.Conn, error) { return net.Dial("tcp", addr) }
    return c
}

func TestGateway(t *testing.T) {
    var seenCookie atomic.Value // written by the remote server's goroutine
    seenCookie.Store("")
    remote := fiber.New()
    remote.Get("/cat.png", func(c fiber.Ctx) error {
        seenCookie.Store(c.Get(fiber.HeaderCookie))
        c.Cookie(&fiber.Cookie{Name: "tracker", Value: "1"})
        c.Set(fiber.HeaderContentType, "image/png")
        return c.Send([]byte("\x89PNG fake"))
    })
    remote.Get("/page", func(c fiber.Ctx) error {
        return c.Type("html").SendString("<script>alert(1)</script>")
    })
    remote.Get("/bounce", func(c fiber.Ctx) error {
        return c.Redirect().To("http://169.254.169.254/latest/meta-data/")
    })

    users := fiber.New()
    users.Get("/api/users/:id", func(c fiber.Ctx) error {
        if ip := c.Get("X-Real-IP"); ip == "198.51.100.7" {
            t.Errorf("users service saw spoofed X-Real-IP %q", ip)
        }
        return c.JSON(fiber.Map{"id": c.Params("id")})
    })

    usersAddr := startUpstream(t, users)
    remoteAddr := startUpstream(t, remote)
    app := newGateway("http://"+usersAddr, pretendPublic(remoteAddr))

    tests := []struct {
        path string
        want int
    }{
        {"/api/users/42", fiber.StatusOK},
        {"/img?url=http://203.0.113.10/cat.png", fiber.StatusOK},
        {"/img?url=http://203.0.113.10/page", fiber.StatusBadGateway},
        {"/img?url=http://203.0.113.10/bounce", fiber.StatusBadRequest},
        {"/img?url=http://169.254.169.254/latest/", fiber.StatusBadRequest},
        {"/img?url=http://localhost:8081/", fiber.StatusBadRequest},
        {"/img?url=http://user@203.0.113.10/cat.png", fiber.StatusBadRequest},
    }
    for _, tt := range tests {
        req := httptest.NewRequest(fiber.MethodGet, tt.path, nil)
        req.Header.Set(fiber.HeaderCookie, "session=secret")
        req.Header.Set("X-Real-IP", "198.51.100.7")
        resp, err := app.Test(req)
        if err != nil {
            t.Fatalf("%s: %v", tt.path, err)
        }
        body, _ := io.ReadAll(resp.Body)
        if resp.StatusCode != tt.want {
            t.Errorf("%s: status %d, want %d (%s)",
                tt.path, resp.StatusCode, tt.want, body)
        }
        leaked := resp.Header.Get(fiber.HeaderSetCookie)
        if tt.want == fiber.StatusOK && leaked != "" {
            t.Errorf("%s: leaked Set-Cookie %q", tt.path, leaked)
        }
    }
    if got := seenCookie.Load().(string); got != "" {
        t.Errorf("remote host received Cookie %q", got)
    }
}
```

</details>

<!-- markdownlint-enable MD033 -->

## Internal References

- [Proxy Middleware: Security](/middleware/proxy#security)
- [Proxy Middleware: Default
  SecurityPolicy](/middleware/proxy#default-securitypolicy)
- [Limiter Middleware](/middleware/limiter)
- [Error Handling](/guide/error-handling)
- [Reverse Proxy Setup (Fiber behind Nginx or
  Traefik)](/blog/fiber-v3-reverse-proxy-config)
- [Security Middleware Stack](/blog/fiber-v3-security-middleware-stack)
- [Fiber v3.5.0 release](https://github.com/gofiber/fiber/releases/tag/v3.5.0)
- [Harden proxy middleware (#4405)](https://github.com/gofiber/fiber/pull/4405)
