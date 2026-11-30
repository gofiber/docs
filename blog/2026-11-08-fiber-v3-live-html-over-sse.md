---
slug: fiber-v3-live-html-over-sse
title: "Live HTML Over SSE With app.Render and htmx"
authors: [renewerner87]
tags: [fiber, v3, sse, htmx, templates, streaming, go]
description: "Render each change once with app.Render, push the same HTML to every tab over SSE with htmx, and avoid what broke a live support queue."
---

A support team works from a shared queue page that polls the server every five
seconds. The queue is never quite current, so two agents regularly claim the
same ticket within those five seconds, and one of them finds out later that the
work was wasted. Meanwhile thirty open tabs ask the server 360 times a minute
whether anything happened. Nearly always, nothing did.

Server-Sent Events fix both, and pushing HTML instead of JSON keeps one
rendering layer: the fragment comes from the same Go template as the page, and
htmx swaps it in with no JavaScript of your own. But `c.Render` writes only
into the response at hand, while one agent's claim has to reach thirty other
streams. [`app.Render`](/api/app#render) writes a template through the
configured view engine into any `io.Writer`.

I built the live queue on it: each update rendered once, numbered, replayed
after a reconnect. On the way, an htmx settle delay lost every claim in a
headless browser and a later request overwrote a stored form value. `app.Render`
wraps fragments in the page layout unless you pass `""`, and one reconnect path
arrives without `Last-Event-ID`. Each comes with its fix.

<!-- truncate -->

`app.Render` arrived in
[Fiber v3.6.0](https://github.com/gofiber/fiber/releases/tag/v3.6.0), which
requires Go 1.26 (the [SSE middleware](/middleware/sse) has been there since
v3.3.0), and I tested the example on
[Fiber v3.6.1](https://github.com/gofiber/fiber/releases/tag/v3.6.1) with
[html/v3.1.0](https://github.com/gofiber/template/releases/tag/html/v3.1.0) of
the template engine, htmx 2.0.11 and htmx-ext-sse 2.2.4.

## Render Once, Where the Ticket Changes

Rendering in each stream handler would turn one claim into thirty identical
template executions, and each stream would render whatever state it finds when
it gets around to it, which may already include the next change. Here the code
that changes a ticket renders the fragment once, in whatever goroutine changed
the data and without a `fiber.Ctx`, and stores it as a numbered update that
streams only copy.

The numbers buy recovery: a reconnecting `EventSource` sends the last `id` it
saw in the `Last-Event-ID` header, and the stream replays what came after it,
or starts with a `reset` event carrying the whole list when the id is too old
or comes from a process that no longer exists.

## Every Ticket Listens for Its Own Event

The [html engine](/template/html/) renders the page with a layout that loads
htmx and the SSE extension from `./public`. I copied both files out of the npm
packages `htmx.org@2.0.11` and `htmx-ext-sse@2.2.4`:

<!-- prettier-ignore -->
```html title="views/layouts/main.html"
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Support queue</title>
  <script src="/public/htmx.min.js"></script>
  <script src="/public/sse.js"></script>
  <style>.empty:not(:only-child) { display: none; }</style>
</head>
<body>
  {{embed}}
</body>
</html>
```

The index page holds the agent's name, the ticket form and the stream:

<!-- prettier-ignore -->
```html title="views/index.html"
<h1>Support queue</h1>

<input id="agent" name="agent" placeholder="Your name">

<form hx-post="/tickets" hx-swap="none"
      hx-on::after-request="if (event.detail.successful) this.reset()">
  <input name="title" placeholder="What is broken?" required>
  <button>Open ticket</button>
</form>

<div hx-ext="sse" sse-connect="/events">
  <div hidden sse-swap="reset" hx-target="#tickets"
       hx-swap="innerHTML settle:0ms"></div>
  <ul id="tickets" sse-swap="ticket" hx-swap="afterbegin settle:0ms">
    {{template "partials/tickets" .}}
  </ul>
</div>
```

`sse-connect` opens one `EventSource` for the `div`, and each `sse-swap`
element swaps events of that name in by its own `hx-swap` rule. The list
inserts `ticket` events at the top. An element has only one rule, so `reset`
events go through the hidden `div`, which targets the list with `hx-target`;
the extension resolves that target like a normal htmx request.

A ticket is a partial, and the list ranges over it:

<!-- prettier-ignore -->
```html title="views/partials/ticket.html"
<li id="ticket-{{.ID}}" sse-swap="ticket-{{.ID}}"
    hx-swap="outerHTML settle:0ms">
  <strong>#{{.ID}}</strong> {{.Title}}
  {{- if .Agent}}
  <em>claimed by {{.Agent}}</em>
  {{- else}}
  <button hx-post="/tickets/{{.ID}}/claim" hx-include="#agent"
          hx-swap="none">Claim</button>
  {{- end}}
</li>
```

<!-- prettier-ignore -->
```html title="views/partials/tickets.html"
{{range .Tickets -}}
{{template "partials/ticket" .}}
{{else -}}
<li class="empty">No open tickets.</li>
{{end -}}
```

Each ticket listens for an event named after itself: a claim on ticket 7 sends
`ticket-7`, and that `li` replaces itself. Names must match exactly. `sse-swap`
takes a comma-separated list with no wildcard, an unnamed event arrives as
`message`, and a mismatch fails silently, so compare the `event:` line in curl
with the attribute first.

The engine gets one option:

```go title="main.go"
    engine := html.New("./views", ".html").Option("missingkey=error")

    app := fiber.New(fiber.Config{
        Views:       engine,
        ViewsLayout: "layouts/main",
    })
    board := NewBoard(app.Render)
```

`.Option("missingkey=error")`, added in html/v3.1.0, passes options through to
`html/template`. A typo in a `fiber.Map` key then fails the render instead of
printing `<no value>` into a fragment that thirty browsers display. It only
affects map lookups; a misspelled struct field was always an error.

## Four Claims Lost to a 20 ms Settle Delay

All three swaps end in `settle:0ms`, and the queue loses claims without it. I
opened four tickets in headless Chromium and claimed each of them right away.
With htmx's default settle delay, all four claims were lost. With
`settle:0ms`, all four arrived.

htmx processes new content, which is when a fresh `li` registers its
`sse-swap` listener, only after the settle delay, 20 milliseconds by default.
Events that arrive together, such as a replay or a claim right after an open,
fall into that gap: the claim for ticket 1 arrives before the `li` of ticket 1
listens for it, and nothing handles it. The browser's last event id has
already moved past the lost claim, so the next reconnect does not bring it
back either. With a delay of zero, htmx processes the new content before the
next event is dispatched.

## One Mutex Around Tickets, History and Streams

The `Board` holds the tickets, the recent updates and the subscribed streams
under one mutex. `Open` and `Claim` change a ticket, render it and hand the
result to `publishLocked`:

```go title="board.go"
// publishLocked records an update and hands it to every subscriber.
// A subscriber whose buffer is full is dropped instead of blocking
// everyone else; its browser reconnects and catches up by replay.
func (b *Board) publishLocked(name, html string) {
    b.seq++
    u := update{seq: b.seq, name: name, html: html}
    b.history = append(b.history, u)
    if len(b.history) > historySize {
        b.history = b.history[len(b.history)-historySize:]
    }
    for ch := range b.watchers {
        select {
        case ch <- u:
        default:
            delete(b.watchers, ch)
            close(ch)
        }
    }
}
```

`publishLocked` never blocks, because a blocking send would let the slowest
client hold the mutex, and with it every `Open` and `Claim`. A subscriber that
falls 16 updates behind is dropped instead: its stream ends, and the browser
reconnects with its last id and catches up from the history. A single slow
reader rarely falls that far behind, but a burst does: a bulk import of 50
tickets drops every subscriber at once, and a long replay while live updates
keep arriving can drop a stream the same way. Expect a wave of reconnects after
a burst, and size the buffer for the bursts you know about. A tab that vanishes
without closing its connection stays subscribed until a write fails, which with
nothing published is the middleware's heartbeat comment, every 15 seconds by
default.

A new stream subscribes like this:

```go title="board.go"
func (b *Board) Subscribe(lastEventID string) *subscription {
    b.mu.Lock()
    defer b.mu.Unlock()

    sub := &subscription{updates: make(chan update, subscriberSize), cursor: b.seq}
    b.watchers[sub.updates] = struct{}{}

    if seq, ok := b.parseID(lastEventID); ok && b.canReplayLocked(seq) {
        for _, u := range b.history {
            if u.seq > seq {
                sub.replay = append(sub.replay, u)
            }
        }
        return sub
    }

    sub.resync = true
    sub.snapshot = append([]Ticket(nil), b.tickets...)
    return sub
}
```

`Subscribe` registers the channel and takes the replay or snapshot in the same
critical section in which `publishLocked` hands out updates, so no update falls
between the two and none arrives twice. Otherwise the client would need
deduplication, and htmx cannot tell that an `li` it inserts is already on the
page.

The event id is `<boot>-<seq>`, where `boot` is the process start time in Unix
milliseconds. A plain counter would restart at 1 after a deploy, so
`Last-Event-ID: 57` would replay whatever the new process numbered 58 and up. An
id from an earlier process does not parse, and its client gets a reset.

Rendering under the lock keeps update order and sequence numbers in agreement.
The ticket partial took about 7 microseconds per render in a `go test -bench`
run on a 4-core 2.1 GHz Xeon VM. A large template or a slow template function
would serialize every board write behind it; if a profile shows that, render
outside the lock from a copy of the ticket. A version check before publishing
does not keep a claim behind the creation of its ticket: if the claim renders
faster, it reaches the browsers before the `li` it replaces, and the check then
discards the creation render. Add a new ticket to the list only in the critical
section that publishes its creation render, so no claim can overtake it, and
keep the version check for later changes to the same ticket.

## app.Render Wraps Fragments in ViewsLayout

Every partial goes through one helper:

```go title="board.go"
// fragment renders a partial without a layout. The explicit "" matters:
// without it, app.Render wraps the partial in ViewsLayout.
func (b *Board) fragment(name string, data any) (string, error) {
    var buf bytes.Buffer
    if err := b.render(&buf, name, data, ""); err != nil {
        return "", err
    }
    return buf.String(), nil
}
```

The `""` looks redundant, and that is the trap. With no layout argument,
`app.Render` applies `ViewsLayout`, just like `c.Render`, and every SSE event
would carry a complete HTML document with `<head>` and script tags for htmx to
insert into the list. The html engine treats an empty layout name as "no
layout". The first test pins both halves down. I would keep it even in a
codebase without SSE, so that removing the `""` fails a test, not a page:

```go title="board_test.go"
func TestFragmentSkipsLayout(t *testing.T) {
    app, board := newApp()

    var page bytes.Buffer
    ticket := Ticket{ID: 1, Title: "x"}
    if err := app.Render(&page, "partials/ticket", ticket); err != nil {
        t.Fatal(err)
    }
    if !strings.Contains(page.String(), "<!DOCTYPE html>") {
        t.Fatal("expected app.Render without a layout argument to apply ViewsLayout")
    }

    html, err := board.fragment("partials/ticket", ticket)
    if err != nil {
        t.Fatal(err)
    }
    if strings.Contains(html, "<!DOCTYPE html>") {
        t.Fatalf("fragment contains the layout:\n%s", html)
    }
}
```

`app.Render` also skips what `c.Render` adds to a `fiber.Map`: values set with
[`c.ViewBind`](/api/ctx#viewbind), and the request's locals when
[`PassLocalsToViews`](/api/fiber#passlocalstoviews) is on. A partial that
reads the current user or a CSRF token from those renders differently, or with
`missingkey=error` not at all. Per-user content does not belong in a broadcast
fragment anyway: send a neutral one and let a per-user request fill in the
rest. And where `c.Render` picks the engine of a mounted sub-app
for paths under its mount point, `app.Render` uses the engine of the app you
call it on, so call it on the app that owns the templates.

## The Stream Handler Captures the App, Not the Request

Each `/events` request runs this handler:

```go title="main.go"
func streamUpdates(app *fiber.App, board *Board) sse.Handler {
    return func(_ fiber.Ctx, stream *sse.Stream) error {
        sub := board.Subscribe(stream.LastEventID())
        defer board.Unsubscribe(sub)

        if sub.resync {
            var buf strings.Builder
            data := fiber.Map{"Tickets": sub.snapshot}
            err := app.Render(&buf, "partials/tickets", data, "")
            if err != nil {
                return err
            }
            if err := stream.Event(sse.Event{
                ID:   board.eventID(sub.cursor),
                Name: "reset",
                Data: buf.String(),
            }); err != nil {
                return err
            }
        }

        for _, u := range sub.replay {
            if err := send(stream, board, u); err != nil {
                return err
            }
        }
```

The handler ignores its `fiber.Ctx` on purpose. The SSE middleware calls
`c.Abandon()` and runs it inside `c.SendStreamWriter` after the request
handler has returned, and the [`app.Render`](/api/app#render) documentation
says to capture the app, not the request context, in an asynchronous stream
writer. A reset carries the id of the newest update in its snapshot: an event
without an `id` field leaves the browser's last event id unchanged, and the
client would ask for another reset on its next reconnect.

SSE ends a field at the line break, so the middleware splits `Data` into one
`data:` line per line, and `EventSource` joins them back. A hand-written
`fmt.Fprintf(w, "data: %s\n\n", html)` skips that, and the browser keeps only
the first line.

## The Stream in curl

Open a stream in one terminal, and create and claim tickets in another:

```bash
curl -N localhost:3000/events

curl -X POST -d 'title=Checkout returns 500' localhost:3000/tickets
curl -X POST -d 'title=<img src=x onerror=alert(1)>' localhost:3000/tickets
curl -X POST -d 'agent=Mia' localhost:3000/tickets/1/claim
curl -X POST -d 'agent=Ben' localhost:3000/tickets/1/claim
# ticket already claimed  (409)
```

The stream shows the reset with the empty list, then one event per change:

```text
id: 1794141181250-0
event: reset
data: <li class="empty">No open tickets.</li>
data:

id: 1794141181250-1
event: ticket
data: <li id="ticket-1" sse-swap="ticket-1"
data:     hx-swap="outerHTML settle:0ms">
data:   <strong>#1</strong> Checkout returns 500
data:   <button hx-post="/tickets/1/claim" hx-include="#agent"
data:           hx-swap="none">Claim</button>
data: </li>
data:

id: 1794141181250-2
event: ticket
data: <li id="ticket-2" sse-swap="ticket-2"
data:     hx-swap="outerHTML settle:0ms">
data:   <strong>#2</strong> &lt;img src=x onerror=alert(1)&gt;
data:   <button hx-post="/tickets/2/claim" hx-include="#agent"
data:           hx-swap="none">Claim</button>
data: </li>
data:

id: 1794141181250-3
event: ticket-1
data: <li id="ticket-1" sse-swap="ticket-1"
data:     hx-swap="outerHTML settle:0ms">
data:   <strong>#1</strong> Checkout returns 500
data:   <em>claimed by Mia</em>
data: </li>
data:
```

The empty `data:` line at the end of each event comes from the final line break
of the template file and is harmless. The image tag arrives escaped:
`html/template` escapes the fragment once, and every client receives exactly
those bytes. The flip side: a title passed as `template.HTML` to get formatting
through can run script in every agent's browser at once.

Reconnecting with the id of the second event replays only what came after it:

```bash
curl -N -H 'Last-Event-ID: 1794141181250-2' localhost:3000/events
```

```text
id: 1794141181250-3
event: ticket-1
data: <li id="ticket-1" sse-swap="ticket-1"
data:     hx-swap="outerHTML settle:0ms">
data:   <strong>#1</strong> Checkout returns 500
data:   <em>claimed by Mia</em>
data: </li>
data:
```

## FormValue Strings Overwritten by the Next Request

The first version of this app stored `c.FormValue("title")` in the ticket
directly. The event for a new ticket looked fine, because it was rendered
while the request was still running; fragments rendered later from the stored
ticket did not. In one run I created "Checkout returns 500", then "Password
reset mail never arrives", then claimed the first ticket, and the list showed
this for ticket 1:

```text
<strong>#1</strong> Password reset mail
```

The string returned by `FormValue` points into a buffer that Fiber reuses for
later requests, and the second request wrote its title over the first. Other
runs with the same steps showed other pieces of later request bodies, and some
the correct title. That is Fiber's [zero allocation](/#zero-allocation) rule.
`strings.Clone` in both handlers fixes it:

```go title="main.go"
    app.Post("/tickets", func(c fiber.Ctx) error {
        // FormValue points into a buffer Fiber reuses. The title outlives
        // this request, so it needs its own copy.
        title := strings.Clone(strings.TrimSpace(c.FormValue("title")))
        if title == "" || utf8.RuneCountInString(title) > 200 {
            return fiber.NewError(fiber.StatusUnprocessableEntity,
                "title must be 1 to 200 characters")
        }
        if _, err := board.Open(title); err != nil {
            return err
        }
        return c.SendStatus(fiber.StatusNoContent)
    })
```

The alternative is [`Immutable: true`](/api/fiber#immutable) in the config,
which copies every value at some cost per request.

## Two Ways a Browser Reconnects

Replay depends on the browser sending `Last-Event-ID`, so I checked when it
does. I ran the app with two debug switches, one that dropped every subscriber
and one that made `/events` answer `503`, drove it with headless Chromium and
logged the header on the server.

When the server simply ends the stream, as it does for a dropped slow client,
`EventSource` reconnects on its own after a few seconds and sends the id of
the last event it received. The log showed `Last-Event-ID="<boot>-1"`, the
replay delivered the ticket created in between, and the page was complete.
After I killed the server process and started a new one, the browser kept
retrying while the port was closed, reconnected with the old id and, because
the boot prefix no longer matched, received a reset with the new, empty state.

An error response is different. After a `503` from a server that is starting up
or a `502` from a proxy, `EventSource` gives up for good and its `readyState`
becomes `CLOSED`. The htmx extension then opens a brand new `EventSource` with
exponential backoff, starting at half a second. A new `EventSource` has no last
event id, and the log showed the next stream starting with an empty
`Last-Event-ID`. Without a reset path, an outage that answers with errors loses
every update made during it, and the page looks current while it is not.

A fresh page load is the same case, since its first stream has no id. The
reset costs one extra render of the list per page view and closes the gap
between the server rendering the page and the browser opening the stream.

## What a Real Queue Adds

The two `POST` routes change state and need CSRF protection like any other
form; [CSRF Protection Without Tokens in Fiber](/blog/fiber-v3-csrf-without-tokens)
shows the header-based check that fits an htmx app well. `/events` sends every
ticket to whoever connects, so it needs the page's authentication, and
probably a cap on streams per user.

A lost race on "Claim" answers `409`, and with `hx-swap="none"` the agent who
lost sees no message, although the SSE update with the other name usually
arrives at the same moment. htmx does not swap error responses by default, so
a message takes an `hx-on::after-request` handler or a `409` entry in htmx's
`responseHandling` configuration. The same default is why the form checks
`event.detail.successful`: without it, a rejected title would clear the field.

A proxy must not buffer `/events`, and its read timeout has to be longer than
the heartbeat interval. The middleware sets `X-Accel-Buffering: no` for
nginx. Behind Fiber's own compress middleware, events still arrived as they
were written in my run, since each one is flushed.

Browsers limit HTTP/1.1 to six connections per host across all tabs, and every
`EventSource` keeps one busy while its page is open; [MDN's EventSource
page](https://developer.mozilla.org/Web/API/EventSource) notes that Chrome and
Firefox will not change this. A seventh queue tab never connects, and the
"Claim" and "Open ticket" posts from the six open tabs wait for a free
connection. Over HTTP/2 the limit is the number of concurrent streams,
usually 100. Fiber speaks HTTP/1.1, so put a proxy that terminates HTTP/2 in
front of it if your users keep many tabs open.

The htmx extension removes the listener of a ticket replaced by a claim or a
reset only when an event with its name arrives, which never happens for a
claimed one. On a page open all day the leftovers add up slowly: unlikely to
matter for a support queue, but thousands of per-row event names would be
better served by one event name and out-of-band swaps.

A stream does not end because the server wants to stop, so
`ShutdownWithTimeout` will wait for it.
[Nobody Cancels Your Handler: Timeouts and Client Disconnects in Fiber](/blog/fiber-v3-cancellation-timeouts-disconnects)
shows how to pass a shutdown context into the stream handler. With replay in
place, a stream cut off during a deploy costs the client only the reconnect.

## Where One Process and One-Way Streams Stop

The board lives in one process. With [prefork](/blog/fiber-v3-prefork-mode)
or more than one replica, each process has its own tickets, history and
subscribers, and a claim handled by one never reaches browsers connected to
another. A real deployment keeps the tickets in a database and shares updates
through a broker such as Redis pub/sub or Postgres `LISTEN`/`NOTIFY`. The
rendering and streaming stay, but the sequence number has to come from the
shared side, or replay across processes is meaningless.

SSE only goes from server to client, which suits the queue because its writes
are ordinary form posts. A collaborative editor that sends small changes in
both directions is better served by a WebSocket. And for data that changes
many times a second, like a price ticker, a rendered fragment per change
wastes bandwidth on markup the next update replaces anyway. Send the numbers
then, or batch the changes and render one fragment per interval.

## The Complete Support Queue

Run `board_test.go` with `go test -race`, since everything in the board happens
across goroutines.

<!-- markdownlint-disable MD033 -->

<details>
<summary>board.go (202 lines)</summary>

```go title="board.go"
package main

import (
    "bytes"
    "errors"
    "fmt"
    "io"
    "strconv"
    "strings"
    "sync"
    "time"
)

// Ticket is one entry in the support queue.
type Ticket struct {
    ID    int
    Title string
    Agent string
}

// update is one rendered SSE event, kept for fan-out and replay.
type update struct {
    seq  uint64
    name string
    html string
}

// renderFunc matches (*fiber.App).Render.
type renderFunc func(out io.Writer, name string, data any, layouts ...string) error

var (
    errNotFound = errors.New("ticket not found")
    errClaimed  = errors.New("ticket already claimed")
)

const (
    historySize    = 256 // updates kept for Last-Event-ID replay
    subscriberSize = 16  // updates a slow client may fall behind
)

// Board owns the tickets, the update history and the subscribers.
// One mutex guards all three, so a subscriber never misses an update
// between its snapshot and its first live event.
type Board struct {
    mu       sync.Mutex
    render   renderFunc
    boot     string
    seq      uint64
    nextID   int
    tickets  []Ticket // newest first
    history  []update // oldest first, at most historySize
    watchers map[chan update]struct{}
}

func NewBoard(render renderFunc) *Board {
    return &Board{
        render:   render,
        boot:     strconv.FormatInt(time.Now().UnixMilli(), 10),
        watchers: make(map[chan update]struct{}),
    }
}

// fragment renders a partial without a layout. The explicit "" matters:
// without it, app.Render wraps the partial in ViewsLayout.
func (b *Board) fragment(name string, data any) (string, error) {
    var buf bytes.Buffer
    if err := b.render(&buf, name, data, ""); err != nil {
        return "", err
    }
    return buf.String(), nil
}

// eventID turns a sequence number into an SSE id that is only valid
// for this process: after a restart, old ids no longer match.
func (b *Board) eventID(seq uint64) string {
    return b.boot + "-" + strconv.FormatUint(seq, 10)
}

func (b *Board) Snapshot() []Ticket {
    b.mu.Lock()
    defer b.mu.Unlock()
    return append([]Ticket(nil), b.tickets...)
}

func (b *Board) Open(title string) (Ticket, error) {
    b.mu.Lock()
    defer b.mu.Unlock()

    t := Ticket{ID: b.nextID + 1, Title: title}
    html, err := b.fragment("partials/ticket", t)
    if err != nil {
        return Ticket{}, err
    }
    b.nextID = t.ID
    b.tickets = append([]Ticket{t}, b.tickets...)
    b.publishLocked("ticket", html)
    return t, nil
}

func (b *Board) Claim(id int, agent string) (Ticket, error) {
    b.mu.Lock()
    defer b.mu.Unlock()

    for i := range b.tickets {
        if b.tickets[i].ID != id {
            continue
        }
        if b.tickets[i].Agent != "" {
            return b.tickets[i], errClaimed
        }
        t := b.tickets[i]
        t.Agent = agent
        html, err := b.fragment("partials/ticket", t)
        if err != nil {
            return Ticket{}, err
        }
        b.tickets[i] = t
        b.publishLocked(fmt.Sprintf("ticket-%d", id), html)
        return t, nil
    }
    return Ticket{}, errNotFound
}

// publishLocked records an update and hands it to every subscriber.
// A subscriber whose buffer is full is dropped instead of blocking
// everyone else; its browser reconnects and catches up by replay.
func (b *Board) publishLocked(name, html string) {
    b.seq++
    u := update{seq: b.seq, name: name, html: html}
    b.history = append(b.history, u)
    if len(b.history) > historySize {
        b.history = b.history[len(b.history)-historySize:]
    }
    for ch := range b.watchers {
        select {
        case ch <- u:
        default:
            delete(b.watchers, ch)
            close(ch)
        }
    }
}

// subscription is what a new stream starts from: either the updates it
// missed (replay) or, when that is not possible, a full snapshot.
type subscription struct {
    updates  chan update
    replay   []update
    snapshot []Ticket
    resync   bool
    cursor   uint64
}

func (b *Board) Subscribe(lastEventID string) *subscription {
    b.mu.Lock()
    defer b.mu.Unlock()

    sub := &subscription{updates: make(chan update, subscriberSize), cursor: b.seq}
    b.watchers[sub.updates] = struct{}{}

    if seq, ok := b.parseID(lastEventID); ok && b.canReplayLocked(seq) {
        for _, u := range b.history {
            if u.seq > seq {
                sub.replay = append(sub.replay, u)
            }
        }
        return sub
    }

    sub.resync = true
    sub.snapshot = append([]Ticket(nil), b.tickets...)
    return sub
}

func (b *Board) Unsubscribe(sub *subscription) {
    b.mu.Lock()
    defer b.mu.Unlock()
    if _, ok := b.watchers[sub.updates]; ok {
        delete(b.watchers, sub.updates)
        close(sub.updates)
    }
}

func (b *Board) parseID(id string) (uint64, bool) {
    boot, seq, ok := strings.Cut(id, "-")
    if !ok || boot != b.boot {
        return 0, false
    }
    n, err := strconv.ParseUint(seq, 10, 64)
    if err != nil || n > b.seq {
        return 0, false
    }
    return n, true
}

// canReplayLocked reports whether every update after seq is still in history.
func (b *Board) canReplayLocked(seq uint64) bool {
    if seq == b.seq {
        return true
    }
    return len(b.history) > 0 && b.history[0].seq <= seq+1
}
```

</details>

<details>
<summary>main.go (124 lines)</summary>

```go title="main.go"
package main

import (
    "errors"
    "log"
    "strings"
    "unicode/utf8"

    "github.com/gofiber/fiber/v3"
    "github.com/gofiber/fiber/v3/middleware/sse"
    "github.com/gofiber/fiber/v3/middleware/static"
    "github.com/gofiber/template/html/v3"
)

func newApp() (*fiber.App, *Board) {
    engine := html.New("./views", ".html").Option("missingkey=error")

    app := fiber.New(fiber.Config{
        Views:       engine,
        ViewsLayout: "layouts/main",
    })
    board := NewBoard(app.Render)

    app.Use("/public", static.New("./public"))

    app.Get("/", func(c fiber.Ctx) error {
        return c.Render("index", fiber.Map{"Tickets": board.Snapshot()})
    })

    app.Post("/tickets", func(c fiber.Ctx) error {
        // FormValue points into a buffer Fiber reuses. The title outlives
        // this request, so it needs its own copy.
        title := strings.Clone(strings.TrimSpace(c.FormValue("title")))
        if title == "" || utf8.RuneCountInString(title) > 200 {
            return fiber.NewError(fiber.StatusUnprocessableEntity,
                "title must be 1 to 200 characters")
        }
        if _, err := board.Open(title); err != nil {
            return err
        }
        return c.SendStatus(fiber.StatusNoContent)
    })

    app.Post("/tickets/:id<int>/claim", func(c fiber.Ctx) error {
        agent := strings.Clone(strings.TrimSpace(c.FormValue("agent")))
        if agent == "" || utf8.RuneCountInString(agent) > 100 {
            return fiber.NewError(fiber.StatusUnprocessableEntity,
                "agent must be 1 to 100 characters")
        }
        id := fiber.Params[int](c, "id")
        _, err := board.Claim(id, agent)
        switch {
        case errors.Is(err, errNotFound):
            return fiber.ErrNotFound
        case errors.Is(err, errClaimed):
            return fiber.NewError(fiber.StatusConflict, err.Error())
        case err != nil:
            return err
        }
        return c.SendStatus(fiber.StatusNoContent)
    })

    app.Get("/events", sse.New(sse.Config{
        Handler: streamUpdates(app, board),
    }))

    return app, board
}

func streamUpdates(app *fiber.App, board *Board) sse.Handler {
    return func(_ fiber.Ctx, stream *sse.Stream) error {
        sub := board.Subscribe(stream.LastEventID())
        defer board.Unsubscribe(sub)

        if sub.resync {
            var buf strings.Builder
            data := fiber.Map{"Tickets": sub.snapshot}
            err := app.Render(&buf, "partials/tickets", data, "")
            if err != nil {
                return err
            }
            if err := stream.Event(sse.Event{
                ID:   board.eventID(sub.cursor),
                Name: "reset",
                Data: buf.String(),
            }); err != nil {
                return err
            }
        }

        for _, u := range sub.replay {
            if err := send(stream, board, u); err != nil {
                return err
            }
        }

        for {
            select {
            case <-stream.Done():
                return stream.Err()
            case u, ok := <-sub.updates:
                if !ok {
                    return nil // dropped as too slow; the browser reconnects
                }
                if err := send(stream, board, u); err != nil {
                    return err
                }
            }
        }
    }
}

func send(stream *sse.Stream, board *Board, u update) error {
    return stream.Event(sse.Event{
        ID:   board.eventID(u.seq),
        Name: u.name,
        Data: u.html,
    })
}

func main() {
    app, _ := newApp()
    log.Fatal(app.Listen(":3000"))
}
```

</details>

<details>
<summary>board_test.go (78 lines)</summary>

```go title="board_test.go"
package main

import (
    "bytes"
    "strings"
    "testing"
)

func TestFragmentSkipsLayout(t *testing.T) {
    app, board := newApp()

    var page bytes.Buffer
    ticket := Ticket{ID: 1, Title: "x"}
    if err := app.Render(&page, "partials/ticket", ticket); err != nil {
        t.Fatal(err)
    }
    if !strings.Contains(page.String(), "<!DOCTYPE html>") {
        t.Fatal("expected app.Render without a layout argument to apply ViewsLayout")
    }

    html, err := board.fragment("partials/ticket", ticket)
    if err != nil {
        t.Fatal(err)
    }
    if strings.Contains(html, "<!DOCTYPE html>") {
        t.Fatalf("fragment contains the layout:\n%s", html)
    }
}

func TestSubscribeReplaysMissedUpdates(t *testing.T) {
    _, board := newApp()

    first := board.Subscribe("")
    board.Unsubscribe(first)
    if !first.resync {
        t.Fatal("a stream without Last-Event-ID must start with a reset")
    }

    for _, title := range []string{"one", "two", "three"} {
        if _, err := board.Open(title); err != nil {
            t.Fatal(err)
        }
    }

    sub := board.Subscribe(board.eventID(1))
    defer board.Unsubscribe(sub)
    if sub.resync || len(sub.replay) != 2 || sub.replay[0].seq != 2 {
        t.Fatalf("want replay of updates 2 and 3, got resync=%v replay=%v",
            sub.resync, sub.replay)
    }

    stale := board.Subscribe("0-1")
    defer board.Unsubscribe(stale)
    if !stale.resync || len(stale.snapshot) != 3 {
        t.Fatalf("an id from another process must resync, got %+v", stale)
    }
}

func TestSlowSubscriberIsDropped(t *testing.T) {
    _, board := newApp()
    sub := board.Subscribe("")

    for i := 0; i <= subscriberSize; i++ {
        if _, err := board.Open("ticket"); err != nil {
            t.Fatal(err)
        }
    }

    n := 0
    for range sub.updates { // ends because the board closed the channel
        n++
    }
    if n != subscriberSize {
        t.Fatalf("want %d buffered updates before the drop, got %d",
            subscriberSize, n)
    }
    board.Unsubscribe(sub) // safe after a drop
}
```

</details>

<!-- markdownlint-enable MD033 -->

## Internal References

- [App: Render](/api/app#render) and [Ctx: Render](/api/ctx#render)
- [SSE Middleware](/middleware/sse)
- [Fiber config: ViewsLayout](/api/fiber#viewslayout),
  [PassLocalsToViews](/api/fiber#passlocalstoviews) and
  [Immutable](/api/fiber#immutable)
- [Zero Allocation](/#zero-allocation)
- [HTML template engine](/template/html/)
- [Fiber + HTMX: Interactive Apps Without the Build Step](/blog/fiber-v3-htmx)
- [Nobody Cancels Your Handler: Timeouts and Client Disconnects in Fiber](/blog/fiber-v3-cancellation-timeouts-disconnects)
- [Fiber v3.6.0 release (app.Render, Go 1.26)](https://github.com/gofiber/fiber/releases/tag/v3.6.0)
- [Fiber v3.6.1 release](https://github.com/gofiber/fiber/releases/tag/v3.6.1)
- [Render configured templates to a writer (#4594)](https://github.com/gofiber/fiber/pull/4594)
- [template html/v3.1.0 release (Option)](https://github.com/gofiber/template/releases/tag/html/v3.1.0)
- [htmx SSE extension](https://htmx.org/extensions/sse)
- [MDN: EventSource](https://developer.mozilla.org/Web/API/EventSource)
