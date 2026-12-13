---
slug: fiber-v3-bind-all-field-merge
title: "Bind().All() Lets the Query String Overrule a false in the Body"
authors: [renewerner87]
tags: [fiber, v3, binding, api, security, go]
description: "Bind().All() fills each field from the first source with a non-zero value, so ?email=true beats a false in the JSON body unless you narrow the sources."
---

`c.Bind().All()` does not choose one source for a request. It fills each field
on its own, from the first source that holds a non-zero value for that field.
A client that sends `{"email": false}` in the body and `?email=true` in the URL
ends up with `true`, because `false` is the zero value and the query string is
next in line.

`All` also pulls in values you never wrote a tag for. A field tagged only
`json:"plan"` still binds from a `Plan` header or a `plan` cookie, by its Go
field name.

Two changes make `All` predictable: a `binding_source` tag that names the
sources a struct may come from, and pointers for every field where `false` or
`0` is a real answer.

<!-- truncate -->

The requests below ran against Fiber v3.7.0 with Go 1.26.0. The
`binding_source` tag needs at least
[v3.5.0](https://github.com/gofiber/fiber/releases/tag/v3.5.0); the per-field
merge looks the same in the v3.0.0 source.

## How All Merges Its Sources

[`All` in bind.go](https://github.com/gofiber/fiber/blob/v3.7.0/bind.go) builds
a list of sources, by default URI params, body, query string, headers and
cookies, in that order. The body joins the list only when the request has a
`Content-Type` and a non-empty body. For each source, `All` binds into a fresh,
empty value of your struct type, then walks the top-level fields and copies a
value across only where your struct still holds the zero value. Validation runs
once, on the merged result.

So a later source never overwrites an earlier one, and a zero value from an
earlier source is not an answer: `false`, `0`, `""` and a nil slice or map
leave the field open. The check is shallow, too. A nested struct that the body
filled in part counts as set, and no later source fills its other fields.

The diagram follows one request through the sources:

![Each row is a struct field. Sources run left to right, and the first green
cell in a row is the value that ends up in the struct.](./2026-12-13-fiber-v3-bind-all-field-merge.svg)

## Zero Values Fall Through to the Query String

Say an app keeps its notification settings behind
`PATCH /v1/accounts/:account/settings`. An internal admin tool flips settings
with query parameters and no body, so the struct accepts the query string for
two fields:

```go
type Settings struct {
    Account string `uri:"account" json:"account"`
    Email   bool   `json:"email" query:"email"`
    Digest  int    `json:"digest" query:"digest"`
    Plan    string `json:"plan"`
}
```

The handler binds and echoes the struct:

```go
    app.Patch("/v1/accounts/:account/settings", func(c fiber.Ctx) error {
        s := new(Settings)
        if err := c.Bind().All(s); err != nil {
            return err
        }
        return c.JSON(s)
    })
```

Now a client turns emails off and asks for no digest, on a URL that still
carries the admin tool's parameters:

```console
$ curl -s -X PATCH -H 'Content-Type: application/json' \
    -d '{"email":false,"digest":0}' -H 'Plan: enterprise' \
    'localhost:3000/v1/accounts/acme/settings?email=true&digest=24'
{"account":"acme","email":true,"digest":24,"plan":"enterprise"}
```

The client asked for `false` and `0` and got `true` and `24`, with no error and
no log line. The body did bind; its values were zero, so the query string
filled the fields one step later. A non-zero value such as `{"digest":12}`
would have won. The trap is limited to zero values, and those are often the
ones that switch something off.

## Fields Without a Tag Match by Go Name

The same response has `"plan":"enterprise"`, taken from the header. `Plan` has
nothing but a `json` tag. The URI, query, header and cookie binders each read
their own tag, and when a field does not have it they match the Go field name
instead, ignoring case. `-b 'plan=enterprise'` and `?plan=enterprise` give the
same result. I had assumed the `json` tag kept the field to the body, and
tried each of the four sources before I believed it. If `Plan` decides what an
account may do, any client can set it, as long as the body leaves it out.

A per-source `-` tag shuts one door: `query:"-" header:"-" cookie:"-"
uri:"-"` on `Plan` keeps it body-only. That is four tags to remember on every
sensitive field, and the next field someone adds starts open again.

## Pointers Stop the Search at false

The merge asks `reflect.Value.IsZero` whether a field is still open. For a
pointer that only asks whether it is nil. A body that sends `"email": false`
leaves a non-nil `*bool` pointing at `false`, and the search for that field
ends there.

Pointers also give a `PATCH` handler something it needs anyway: `nil` means
the client did not mention the field, and a pointer to `false` means turn it
off. With a plain `bool` those two cases look the same. The cost lands on the
handler, which now checks for `nil` before every dereference, and on the JSON
output, where an unsent field becomes `null`.

## binding_source Closes the Other Doors

```go
// SettingsStrict takes the account from the path and everything else
// from the body. Pointers keep false and 0 apart from "not sent".
type SettingsStrict struct {
    Account string `uri:"account" json:"-" binding_source:"uri,body"`
    Email   *bool  `json:"email"`
    Digest  *int   `json:"digest"`
}
```

`binding_source:"uri,body"` sits on `Account`, but it sets the order for every
field in the struct. Sources missing from the list are not bound at all, so the
query string, headers and cookies are out. `json:"-"` keeps the body from
naming a different account than the path. `Plan` is gone, because a client was
never supposed to send it. The tag came from
[#4544](https://github.com/gofiber/fiber/pull/4544) by aryan262.

A request that tries every source at once, against the `/v2` route:

```console
$ curl -s -X PATCH -H 'Content-Type: application/json' \
    -d '{"email":false,"digest":0,"account":"rival"}' \
    -H 'Plan: enterprise' \
    'localhost:3000/v2/accounts/acme/settings?email=true&digest=24&account=rival'
{"account":"acme","digest":0,"email":false}
```

The keys are sorted because the `/v2` handler answers with a `fiber.Map`.

- A struct may carry only one `binding_source` tag, on a top-level field, and
  tags inside embedded structs are ignored. A second tag or an unknown source
  name makes `All` return a plain error, which the default error handler turns
  into a `500`, even after `c.Bind().WithAutoHandling()`. The first test that
  hits the route catches it.
- A body without a `Content-Type` is skipped without a word. With the default
  order the query string then fills the fields; with `"uri,body"` only
  `Account` arrives, from the path, and `Email` and `Digest` stay nil. A
  `Content-Type: text/plain` body fails with `422`.
- The admin tool from the start no longer reaches this route. Its parameters
  are ignored, so it has to send a body or get a route of its own that binds
  the query string.

## A Middleware That Reads Another Copy

Precedence also decides which copy of a parameter wins when two pieces of code
read it. OWASP's testing guide files this under
[HTTP parameter pollution](https://owasp.org/www-project-web-security-testing-guide/latest/4-Web_Application_Security_Testing/07-Input_Validation_Testing/04-Testing_for_HTTP_Parameter_Pollution).
Here a middleware checks the account in the query string, and the handler
behind it binds an `Invoice` whose `Account` has both a `json` and a `query`
tag:

```go
// requireAccount checks the account in the query string.
func requireAccount(c fiber.Ctx) error {
    if !slices.Contains(callerAccounts(c), c.Query("account")) {
        return fiber.ErrForbidden
    }
    return c.Next()
}
```

The body comes before the query string, so the middleware approves `acme` and
the handler books the invoice for another account:

```console
$ curl -s -i -X POST -H 'Content-Type: application/json' \
    -d '{"account":"rival","amount":900}' \
    'localhost:3000/v1/invoices?account=acme'
HTTP/1.1 201 Created
...
{"account":"rival","amount":900}
```

I cut the response headers. The `/v2/invoices` handler in the full program
binds first and checks `inv.Account`, the value it is about to use. The same
request gets `403 Forbidden` there.

## When a Field Has One Home, Bind That Home

If you can say where a field comes from, bind that source directly with
`c.Bind().URI`, `c.Bind().Body` or `c.Bind().Query`, and keep `All` for structs
whose fields really do arrive from several places.

## main.go for the Four Routes

All four routes run on port `3000`.

<!-- markdownlint-disable MD033 -->

<details>
<summary>main.go (89 lines)</summary>

```go
package main

import (
    "log"
    "slices"

    "github.com/gofiber/fiber/v3"
)

// Settings is the struct as it was first written: JSON for the app,
// and two query parameters so an admin tool can flip a setting.
type Settings struct {
    Account string `uri:"account" json:"account"`
    Email   bool   `json:"email" query:"email"`
    Digest  int    `json:"digest" query:"digest"`
    Plan    string `json:"plan"`
}

// SettingsStrict takes the account from the path and everything else
// from the body. Pointers keep false and 0 apart from "not sent".
type SettingsStrict struct {
    Account string `uri:"account" json:"-" binding_source:"uri,body"`
    Email   *bool  `json:"email"`
    Digest  *int   `json:"digest"`
}

type Invoice struct {
    Account string `json:"account" query:"account"`
    Amount  int    `json:"amount"`
}

// callerAccounts stands in for a lookup of the accounts a caller may
// use. Every caller in this example belongs to acme only.
func callerAccounts(fiber.Ctx) []string {
    return []string{"acme"}
}

// requireAccount checks the account in the query string.
func requireAccount(c fiber.Ctx) error {
    if !slices.Contains(callerAccounts(c), c.Query("account")) {
        return fiber.ErrForbidden
    }
    return c.Next()
}

func main() {
    app := fiber.New()

    app.Patch("/v1/accounts/:account/settings", func(c fiber.Ctx) error {
        s := new(Settings)
        if err := c.Bind().All(s); err != nil {
            return err
        }
        return c.JSON(s)
    })

    app.Patch("/v2/accounts/:account/settings", func(c fiber.Ctx) error {
        s := new(SettingsStrict)
        if err := c.Bind().All(s); err != nil {
            return err
        }
        return c.JSON(fiber.Map{
            "account": s.Account,
            "email":   s.Email,
            "digest":  s.Digest,
        })
    })

    app.Post("/v1/invoices", requireAccount, func(c fiber.Ctx) error {
        inv := new(Invoice)
        if err := c.Bind().All(inv); err != nil {
            return err
        }
        return c.Status(fiber.StatusCreated).JSON(inv)
    })

    app.Post("/v2/invoices", func(c fiber.Ctx) error {
        inv := new(Invoice)
        if err := c.Bind().All(inv); err != nil {
            return err
        }
        if !slices.Contains(callerAccounts(c), inv.Account) {
            return fiber.ErrForbidden
        }
        return c.Status(fiber.StatusCreated).JSON(inv)
    })

    log.Fatal(app.Listen(":3000"))
}
```

</details>

<!-- markdownlint-enable MD033 -->

## Internal References

- [Bind: All](/api/bind#all) and
  [Custom Precedence](/api/bind#custom-precedence)
- [Binding in Practice](/blog/fiber-v3-binding-in-practice)
- [Filters Nobody Planned For: Binding attr[color]=red Into Go Maps](/blog/fiber-v3-map-fields-filter-apis)
- [Deny by Default: Route-Aware Authorization With c.Endpoint()](/blog/fiber-v3-route-aware-authorization)
- [Fiber v3.5.0 release](https://github.com/gofiber/fiber/releases/tag/v3.5.0)
- [Add support for custom binding precedence (#4544)](https://github.com/gofiber/fiber/pull/4544)
