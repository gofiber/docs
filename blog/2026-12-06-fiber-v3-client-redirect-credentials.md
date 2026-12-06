---
slug: fiber-v3-client-redirect-credentials
title: "Which Headers Survive a Redirect in the Fiber Client"
authors: [renewerner87]
tags: [fiber, v3, client, redirects, security, proxy, go]
description: "Fiber's client drops Authorization when a redirect leaves the host but forwards X-Api-Key; one setting keeps your own credential header at home."
---

A partner API key in `X-Api-Key` follows a redirect to any host the partner
names. The Fiber client removes six credential headers when a redirect leaves
the original host, and a custom header is not one of them.

I wrote a small program that sends both `Authorization` and `X-Api-Key`
through a set of redirects and prints what arrives at the end. It also showed
two rules that are easy to miss: a different port counts as the same host, and
Fiber's proxy draws the line somewhere else than its client.

For your own header the fix is one call, `SetRedirectSensitiveHeaders`.

<!-- truncate -->

Everything below ran on Fiber v3.7.0 with Go 1.26.0; the setting arrived in
[v3.7.0](https://github.com/gofiber/fiber/releases/tag/v3.7.0)
([#4800](https://github.com/gofiber/fiber/pull/4800)), which needs Go 1.26.

## A Partner on Two Host Names

The program starts two Fiber apps in one process: a partner API on
`127.0.0.1:4000` and a gateway on `127.0.0.1:3000`. Both have an `/echo` route
that answers with the `Host` it was called under and the values of
`Authorization` and `X-Api-Key` it received.

The partner is reachable as `127.0.0.1:4000` and as `localhost:4000`. Both
reach the same socket, but the client compares host names, not addresses, so
`localhost` stands in for a foreign host without any DNS setup. Four partner
routes redirect:

```go
    // Each of these answers with a 303 to a different place.
    app.Get("/moved", func(c fiber.Ctx) error {
        return c.Redirect().To(foreignURL + "/echo")
    })
    app.Get("/other-port", func(c fiber.Ctx) error {
        return c.Redirect().To("http://127.0.0.1:3000/echo")
    })
    app.Get("/two-hops", func(c fiber.Ctx) error {
        return c.Redirect().To(foreignURL + "/next")
    })
    app.Get("/next", func(c fiber.Ctx) error {
        return c.Redirect().To(foreignURL + "/echo")
    })
```

`foreignURL` is `http://localhost:4000` and `partnerURL` is
`http://127.0.0.1:4000`. `c.Redirect().To` answers `303 See Other` unless you
pick another status. `/moved` sends the client to the other host name,
`/other-port` to the same address on the gateway's port, and `/two-hops` makes
two redirects in a row on the foreign host. Each request the client sends along
such a chain is a hop.

## The Client Follows Nothing by Default

The client carries both credentials on every request:

```go
    cc := client.New()
    cc.SetHeader(fiber.HeaderAuthorization, "Bearer t0k3n")
    cc.SetHeader("X-Api-Key", "k3y")

    fmt.Println("== no MaxRedirects")
    probe(cc, partnerURL, "/moved", client.Config{})
```

`probe` sends a `GET` and prints the path, the status and the body:

```text
== no MaxRedirects
/moved          303
```

The redirect limit of a request defaults to `0`, so the `303` comes back to
your code and the `Location` is yours to judge. The client has no limit of its
own; you set one per request with `Config.MaxRedirects` or
[`Request.SetMaxRedirects`](/client/request#setmaxredirects), and even then
only `GET`, `HEAD` and `QUERY` requests follow (the method check is in
`client/core.go`).

Two calls follow redirects without that limit. `Client.DoRedirects`, the
fasthttp-level call, takes its own count, and a negative one means 16.
`proxy.DoRedirects` in a gateway follows whatever the upstream answers, as
shown further down.

## Authorization Stays, X-Api-Key Travels

With a limit of three:

```go
    fmt.Println("== MaxRedirects: 3")
    follow := client.Config{MaxRedirects: 3}
    probe(cc, partnerURL, "/moved", follow)
    probe(cc, partnerURL, "/other-port", follow)
    probe(cc, partnerURL, "/two-hops", follow)
```

```text
== MaxRedirects: 3
/moved          200 host=localhost:4000 auth="" key="k3y"
/other-port     200 host=127.0.0.1:3000 auth="Bearer t0k3n" key="k3y"
/two-hops       200 host=localhost:4000 auth="" key="k3y"
```

The hop to `localhost` lost `Authorization` and kept `X-Api-Key`. When a
redirect leaves the host, the client strips a fixed set: `Authorization`,
`Proxy-Authorization`, `Proxy-Authenticate`, `WWW-Authenticate`, `Cookie` and
`Cookie2`, in any letter case. Every other header is forwarded, as `net/http`
does too. No client can know that a header named `X-Api-Key` holds a secret.

The key goes to whoever controls the partner's `Location` header. That can be
a compromised partner, or an attacker who found an open redirect on the
partner's domain: an endpoint that redirects to any URL taken from the request,
such as `/logout?next=https://evil.example`. The key identifies your account to
the partner, so whatever is done with it is done as you.

## A Different Port Is the Same Host

The second line kept both headers on the hop from port 4000 to port 3000.
`trustedRedirectTarget` in
[`client/transport.go`](https://github.com/gofiber/fiber/blob/v3.7.0/client/transport.go)
compares the host name without its port against the host of the first request,
and it also trusts every subdomain. A chain that starts at `api.example.com`
keeps its credentials on `api.example.com:8443` and on `files.api.example.com`.
This is the boundary `net/http` uses.

Another scheme on the same host is trusted as well, but a redirect from
`https` to `http` fails with `client.ErrRedirectDowngrade` before anything is
sent. The port rule matters when two services that do not trust each other
share a host name on different ports, or when a parent domain hands out
subdomains to customers.

## Gone for the Rest of the Chain

The third line is the case Go got wrong until 1.22.11 and 1.23.5. In
[CVE-2024-45336](https://pkg.go.dev/vuln/GO-2025-3420), `net/http` dropped
`Authorization` on a redirect from `a.com` to `b.com`, and then sent it again on
a second redirect within `b.com`. `/two-hops` is that chain: one hop to
`localhost`, then one more on `localhost`. The second hop arrived without
`Authorization`. The Fiber client deletes the headers from the request it
reuses for every hop, so there is nothing left to restore.

## The Proxy Draws Its Line at the Origin

The gateway forwards `/gw/*` to the partner with
[`proxy.DoRedirects`](/middleware/proxy#headers-on-a-cross-origin-redirect),
which follows the upstream's redirects itself:

```go
    // A pass-through route that follows upstream redirects itself.
    app.Get("/gw/*", func(c fiber.Ctx) error {
        return proxy.DoRedirects(c, partnerURL+"/"+c.Params("*"), 3)
    })
```

The same client calls it, without a redirect limit:

```go
    fmt.Println("== through proxy.DoRedirects")
    policy := proxy.DefaultSecurityPolicy()
    policy.AllowPrivateIPs = true // local demo only: upstreams are on 127.0.0.1
    proxy.WithSecurityPolicy(policy)
    probe(cc, gatewayURL, "/gw/other-port", client.Config{})
```

`AllowPrivateIPs` is only there because both apps listen on loopback, which the
default policy refuses as an upstream. Leave it out of any gateway that takes
URLs from users.

```text
== through proxy.DoRedirects
/gw/other-port  200 host=127.0.0.1:3000 auth="" key="k3y"
```

The client did not follow anything here; the proxy did. The hop from port 4000
to port 3000 that kept `Authorization` in the client lost it in the proxy.
`DoRedirects` compares origins, meaning scheme, host and port together, and it
compares each hop with the one before it rather than with the first request
([`middleware/proxy/redirect.go`](https://github.com/gofiber/fiber/blob/v3.7.0/middleware/proxy/redirect.go)).
That is the browser's rule, and it fits a gateway, whose headers belong to the
end user.

`X-Api-Key` passed through the proxy as well.
`SecurityPolicy.RedirectSensitiveHeaders` names extra headers for the proxy the
way the client setting below does, and only `DoRedirects` reads it, since
`Do`, `Forward` and `Balancer` never follow a redirect. If your service both
calls a partner with the client and proxies to it, a port change on the
partner's side keeps the credentials on one path and drops them on the other,
and the path that drops them gets a `401` from a partner that requires them.

## Naming Your Own Header

The client takes extra names per request or for every request:

```go
    fmt.Println("== X-Api-Key sensitive for one request")
    probe(cc, partnerURL, "/moved", client.Config{
        MaxRedirects:             3,
        RedirectSensitiveHeaders: []string{"X-Api-Key"},
    })

    fmt.Println("== X-Api-Key sensitive for the client")
    cc.SetRedirectSensitiveHeaders("X-Api-Key")
    probe(cc, partnerURL, "/moved", follow)
    probe(cc, partnerURL, "/other-port", follow)
```

```text
== X-Api-Key sensitive for one request
/moved          200 host=localhost:4000 auth="" key=""
== X-Api-Key sensitive for the client
/moved          200 host=localhost:4000 auth="" key=""
/other-port     200 host=127.0.0.1:3000 auth="Bearer t0k3n" key="k3y"
```

`Config.RedirectSensitiveHeaders`, or
[`Request.SetRedirectSensitiveHeaders`](/client/request#setredirectsensitiveheaders),
adds names for one request on top of the client's list.
[`Client.SetRedirectSensitiveHeaders`](/client/rest#setredirectsensitiveheaders)
replaces the client's list and also applies to `Client.DoRedirects`. Both add
to the built-in six, which stay. The last line kept the key, because port 3000
is still the same host to the client.

Put the client-wide call on the line after the `SetHeader` for the key. Then a
redirect limit added to that client later cannot carry the key beyond the
original host name, its other ports and its subdomains.

My rule from this run: every header you set that holds a secret and is not one
of the six gets its name in `SetRedirectSensitiveHeaders` on the same client.

## Running the Probe Yourself

Put the file into an empty directory:

```bash
go mod init example.com/redirects
go get github.com/gofiber/fiber/v3@v3.7.0
go run .
```

It needs ports 3000 and 4000 free on `127.0.0.1`, and `localhost` must resolve
to `127.0.0.1`.

<!-- markdownlint-disable MD033 -->

<details>
<summary>main.go (118 lines)</summary>

```go
package main

import (
    "fmt"
    "log"
    "net"

    "github.com/gofiber/fiber/v3"
    "github.com/gofiber/fiber/v3/client"
    "github.com/gofiber/fiber/v3/middleware/proxy"
)

// The partner API lives on port 4000. The same process answers on
// 127.0.0.1 and on localhost, which gives two host names on one port.
const (
    gatewayURL = "http://127.0.0.1:3000"
    partnerURL = "http://127.0.0.1:4000"
    foreignURL = "http://localhost:4000"
)

func partnerApp() *fiber.App {
    app := fiber.New()

    // /echo reports which credentials arrived.
    app.Get("/echo", func(c fiber.Ctx) error {
        return c.SendString(fmt.Sprintf("host=%s auth=%q key=%q",
            c.Host(), c.Get(fiber.HeaderAuthorization), c.Get("X-Api-Key")))
    })

    // Each of these answers with a 303 to a different place.
    app.Get("/moved", func(c fiber.Ctx) error {
        return c.Redirect().To(foreignURL + "/echo")
    })
    app.Get("/other-port", func(c fiber.Ctx) error {
        return c.Redirect().To("http://127.0.0.1:3000/echo")
    })
    app.Get("/two-hops", func(c fiber.Ctx) error {
        return c.Redirect().To(foreignURL + "/next")
    })
    app.Get("/next", func(c fiber.Ctx) error {
        return c.Redirect().To(foreignURL + "/echo")
    })
    return app
}

func gatewayApp() *fiber.App {
    app := fiber.New()

    // The same /echo as on the partner, so a redirect can land here.
    app.Get("/echo", func(c fiber.Ctx) error {
        return c.SendString(fmt.Sprintf("host=%s auth=%q key=%q",
            c.Host(), c.Get(fiber.HeaderAuthorization), c.Get("X-Api-Key")))
    })

    // A pass-through route that follows upstream redirects itself.
    app.Get("/gw/*", func(c fiber.Ctx) error {
        return proxy.DoRedirects(c, partnerURL+"/"+c.Params("*"), 3)
    })
    return app
}

func serve(app *fiber.App, addr string) {
    ln, err := net.Listen("tcp4", addr)
    if err != nil {
        log.Fatal(err)
    }
    go func() {
        err := app.Listener(ln, fiber.ListenConfig{DisableStartupMessage: true})
        if err != nil {
            log.Println(err)
        }
    }()
}

func probe(cc *client.Client, base, path string, cfg client.Config) {
    resp, err := cc.Get(base+path, cfg)
    if err != nil {
        fmt.Printf("%-15s error: %v\n", path, err)
        return
    }
    defer resp.Close()
    fmt.Printf("%-15s %d %s\n", path, resp.StatusCode(), resp.String())
}

func main() {
    serve(partnerApp(), "127.0.0.1:4000")
    serve(gatewayApp(), "127.0.0.1:3000")

    cc := client.New()
    cc.SetHeader(fiber.HeaderAuthorization, "Bearer t0k3n")
    cc.SetHeader("X-Api-Key", "k3y")

    fmt.Println("== no MaxRedirects")
    probe(cc, partnerURL, "/moved", client.Config{})

    fmt.Println("== MaxRedirects: 3")
    follow := client.Config{MaxRedirects: 3}
    probe(cc, partnerURL, "/moved", follow)
    probe(cc, partnerURL, "/other-port", follow)
    probe(cc, partnerURL, "/two-hops", follow)

    fmt.Println("== through proxy.DoRedirects")
    policy := proxy.DefaultSecurityPolicy()
    policy.AllowPrivateIPs = true // local demo only: upstreams are on 127.0.0.1
    proxy.WithSecurityPolicy(policy)
    probe(cc, gatewayURL, "/gw/other-port", client.Config{})

    fmt.Println("== X-Api-Key sensitive for one request")
    probe(cc, partnerURL, "/moved", client.Config{
        MaxRedirects:             3,
        RedirectSensitiveHeaders: []string{"X-Api-Key"},
    })

    fmt.Println("== X-Api-Key sensitive for the client")
    cc.SetRedirectSensitiveHeaders("X-Api-Key")
    probe(cc, partnerURL, "/moved", follow)
    probe(cc, partnerURL, "/other-port", follow)
}
```

</details>

<!-- markdownlint-enable MD033 -->

## Internal References

- [Client: SetRedirectSensitiveHeaders](/client/rest#setredirectsensitiveheaders)
- [Request: SetMaxRedirects](/client/request#setmaxredirects) and
  [SetRedirectSensitiveHeaders](/client/request#setredirectsensitiveheaders)
- [Proxy: Headers on a cross-origin redirect](/middleware/proxy#headers-on-a-cross-origin-redirect)
- [New Client Deep Dive](/blog/fiber-v3-client-deep-dive)
- [Upstream Host Blocked? Fixing a Gateway Under the Proxy's SSRF Policy](/blog/fiber-v3-proxy-ssrf-policy)
- [Fiber v3.7.0 release](https://github.com/gofiber/fiber/releases/tag/v3.7.0)
- [Drop extra sensitive headers on a redirect (#4800)](https://github.com/gofiber/fiber/pull/4800)
- [Go vulnerability GO-2025-3420 (CVE-2024-45336)](https://pkg.go.dev/vuln/GO-2025-3420)
