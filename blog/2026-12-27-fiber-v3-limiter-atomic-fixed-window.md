---
slug: fiber-v3-limiter-atomic-fixed-window
title: "One Rate Limit Across Every Replica, Counted in Redis"
authors: [renewerner87]
tags: [fiber, v3, rate-limiting, limiter, redis, storage, middleware, go]
description: "Fiber replicas sharing one Redis let over three times their rate limit through in a burst; AtomicFixedWindow counts each request once across all of them."
---

In April this blog said that pointing every limiter at the same Redis makes a
Fiber rate limit shared across instances. I ran that setup with two replicas
and a limit of 20 requests per key, sent 200 requests at once, and in ten
runs between 24 and 37 got through. With four replicas it was up to 68.

The limit is shared, but it is not counted exactly. A newer limiter strategy,
`AtomicFixedWindow`, admitted exactly 20 in every run. Two things undo it
without an error: a storage wrapper that quietly brings back the old
strategy, and the rollout itself, which admits the limit twice.

<!-- truncate -->

Everything below ran on
[Fiber v3.8.0](https://github.com/gofiber/fiber/releases/tag/v3.8.0), the
first release with `AtomicFixedWindow` (it needs Go 1.26), with the Redis
driver [v3.7.0](https://github.com/gofiber/storage/releases/tag/redis/v3.7.0),
the first with atomic counters, on Redis 7.0.15 and Go 1.27.5.

## Two Replicas and a Burst of 200

The test program starts each replica as its own Fiber app on its own port,
with its own Redis client, all against one Redis on `127.0.0.1:6379`. The
limiter keys on the caller's client ID and allows 20 requests per 30 seconds:

```go
    app := fiber.New()
    app.Use(limiter.New(limiter.Config{
        Max:        maxPerWindow,
        Expiration: 30 * time.Second,
        Storage:    store,
        KeyGenerator: func(c fiber.Ctx) string {
            return c.Get("X-Client-ID")
        },
        LimiterMiddleware: strategy,
    }))
```

`strategy` is `limiter.FixedWindow{}`, the default, unless the program runs
with `-atomic`. A burst function opens 200 requests with the same
`X-Client-ID`, spreads them round-robin over the replicas the way a load
balancer would, releases them together and counts the status codes. Before
each run I emptied a throwaway Redis with `redis-cli flushall`, so every run
starts with a fresh window.

```console
$ go run .
127.0.0.1:3001 limiter.FixedWindow
127.0.0.1:3002 limiter.FixedWindow
Max 20: 33 admitted, 167 refused
```

That run is the one I took the Redis statistics below from. Ten more runs of
each setup, admitted requests per run:

| Replicas | FixedWindow                   | AtomicFixedWindow |
| -------- | ----------------------------- | ----------------- |
| 1        | 20 in all 10 runs             | 20 in all 10 runs |
| 2        | 37 24 33 24 31 36 30 27 30 28 | 20 in all 10 runs |
| 4        | 41 52 68 47 56 59 51 60 59 46 | 20 in all 10 runs |

Two replicas averaged 300 / 10 = 30.0 admitted requests, 50% over the limit.
Four averaged 539 / 10 = 53.9, 170% over. The spread is wide: 20 more
two-replica runs during my final check gave 21 to 47, and one `go run .` before
them let 59 through, almost three times the limit. One replica was exact with
either strategy. All of it ran on one machine with four cores, where a round
trip to Redis takes microseconds; across a network the gap between reading and
writing a count is wider, and my guess is that more requests slip through.

## FixedWindow Locks Only Its Own Requests

`FixedWindow` reads the entry for a key from the storage, adds one hit, and
writes the entry back. It holds a lock while it does that, so two requests on
the same replica never read the same count. That lock lives in the memory of
one limiter, and the
[limiter documentation](/middleware/limiter#concurrency-and-storage-access)
warns that limiters sharing a storage overwrite each other's counts.

With two replicas, a lost update looks like this. Replica A reads 7 hits,
replica B reads 7 hits, A writes 8, B writes 8. Two requests passed and the
count went up by one. `fiber.Storage` has no increment and no
compare-and-set, so nothing inside the limiter can close that gap; the
storage has to do the counting.

Redis keeps statistics per command, which shows the two round trips. After
`redis-cli config resetstat` and one run with `FixedWindow`:

```console
$ redis-cli info commandstats | grep cmdstat | cut -d, -f1
cmdstat_get:calls=200
cmdstat_set:calls=200
cmdstat_hello:calls=2
```

Here and below I cut the lines for `ping` and the `config` call. One `GET` and
one `SET` per request, refused requests included. `hello` counts new
connections: each replica got through the whole burst on a single connection,
because the per-key lock let only one of its requests talk to Redis at a time.
That is also the cost of `FixedWindow` with an external storage: requests for
one key wait for each other's round trips.

## One Increment Decides

`AtomicFixedWindow` gives the counting to the storage. Each request sends one
increment and gets back the new count and the time left in the window. The
request passes when the count is at most `Max`. No replica reads a count and
writes it back later, so there is nothing to overwrite. Kong's Redis rate
limiting removed the same race the same way, by taking the count from the
return value of the increment
([Kong #8227](https://github.com/Kong/kong/pull/8227)).

The program picks the strategy per replica and passes it to
`LimiterMiddleware` in the config above:

```go
    for i := range *replicas {
        var strategy limiter.Handler = limiter.FixedWindow{}
        if *atomic && !(*rollout && i == 0) {
            strategy = limiter.AtomicFixedWindow{}
        }
```

The same burst, with `-atomic`:

```console
$ go run . -atomic
127.0.0.1:3001 limiter.AtomicFixedWindow
127.0.0.1:3002 limiter.AtomicFixedWindow
Max 20: 20 admitted, 180 refused
```

```console
$ redis-cli info commandstats | grep cmdstat | cut -d, -f1
cmdstat_get:calls=200
cmdstat_evalsha:calls=200
cmdstat_incrby:calls=200
cmdstat_pexpire:calls=1
cmdstat_hello:calls=80
cmdstat_pttl:calls=200
```

Each request is one `EVALSHA`, a call of a Lua script that Redis runs without
interleaving another client's commands. Inside it, `PTTL`, `INCRBY` and `GET`
run once per request, and `PEXPIRE` ran once, for the request that opened the
window. The script is `incrementScript` in the driver's
[redis.go](https://github.com/gofiber/storage/blob/redis/v3.7.0/redis/redis.go).
The 80 new connections show the other change: without the per-key lock, the
requests of one replica run in parallel.

After the burst, the counter under `limiter-count:client-42` held 200, not
twenty. Every request counts, refused ones included, and the window does not
grow longer with them: it opens with the first hit and ends `Expiration`
later, a time Redis keeps, so the replicas' clocks do not have to agree.

Rony-ZenAlden wrote the strategy
([#5019](https://github.com/gofiber/fiber/pull/5019)) and the counters in the
redis and memory drivers
([storage #3980](https://github.com/gofiber/storage/pull/3980)); valkey v0.6.0
and rueidis v1.7.0 have them too.

## A Storage Wrapper Turns It Back Into FixedWindow

The limiter finds the counter with a type assertion on the storage, against
the optional interface `fiber.IncrementStorage`. When the assertion fails,
`AtomicFixedWindow` builds a `FixedWindow` instead and logs nothing. The
built-in in-memory store has no counters, so a limiter without a `Storage`
takes that path, which is harmless on one instance.

The quiet case is a wrapper. A type that adds metrics or tracing around the
Redis storage by embedding the interface looks like this:

```go
// timedStorage stands for a wrapper that adds metrics or tracing. Embedding
// fiber.Storage promotes only the methods of that interface.
type timedStorage struct {
    fiber.Storage
}
```

Embedding `fiber.Storage` gives `timedStorage` the methods of that
interface and nothing else, so `IncrementWithContext` is gone. Without the
check below, `-atomic -wrap` admitted 27 to 36 requests in five runs, and
Redis held `limiter:client-42`, the key `FixedWindow` uses.

So the program checks the storage when it builds an atomic limiter:

```go
    // AtomicFixedWindow falls back to FixedWindow without a word when the
    // storage cannot count. Refuse to start instead.
    _, wantsAtomic := strategy.(limiter.AtomicFixedWindow)
    if _, ok := store.(fiber.IncrementStorage); wantsAtomic && !ok {
        log.Fatalf("limiter storage %T cannot count atomically", store)
    }
```

```console
$ go run . -atomic -wrap
2026/12/27 12:15:06 limiter storage main.timedStorage cannot count atomically
exit status 1
```

A wrapper that should keep the exact count needs its own
`IncrementWithContext` that calls the wrapped storage. If the storage comes
from configuration, the check is also what catches a driver older than the
counters, such as redis v3.6.6.

## The Rollout Admits Max Twice

`AtomicFixedWindow` keeps its counters under `limiter-count:` plus the key.
`FixedWindow` and `SlidingWindow` keep their entries under `limiter:`. The
docs say a window starts over when you switch, unless the namespace you switch
to still holds a live entry for the key. During a rolling deploy there is a
second effect: until the last old replica is gone, two namespaces count the
same client side by side, each up to `Max`.

`-rollout` keeps replica 0 on `FixedWindow` and moves the other to the atomic
strategy:

```console
$ go run . -atomic -rollout
127.0.0.1:3001 limiter.FixedWindow
127.0.0.1:3002 limiter.AtomicFixedWindow
Max 20: 40 admitted, 160 refused
```

It was 40 in all 10 runs. Each namespace had one counting limiter, and one
limiter alone is exact, so each admitted exactly `Max`. With more old
replicas still running, the `FixedWindow` share also races as before.

A rollback takes the live-entry exception the other way. Within one
30-second window, I ran a `FixedWindow` burst, then an atomic one, then
`FixedWindow` again. The first admitted 30, the atomic burst got its 20 from a
fresh counter, and the last admitted 0: the old `limiter:` entry was still
alive with its 30 hits, and the old strategy picked it up. Rolling back gives
nobody a fresh window, and a client that spent its budget before the switch
stays refused until that entry expires.

For a limit that protects a backend, a window or two at twice the rate is
usually fine. For a limit that stops password guessing on a login route, it
doubles the guesses per window for as long as the deploy runs. If that
matters, stop the old replicas before the new ones take traffic, and accept
the short outage that costs.

## What You Give Up Against SlidingWindow

There is no atomic sliding window. A sliding window counts part of the
previous window into the current one, so the count, the old window and the
expiry would have to move together, which one increment cannot do. If you
run `SlidingWindow` today, `AtomicFixedWindow` changes the algorithm, not
just the counting.

A fixed window resets all at once. A client that spends its 20 requests in
the last second of one window and 20 more in the first second of the next
gets 40 through in two seconds. The sliding window smooths that edge, but
on several replicas it reads and writes its entries the same way as
`FixedWindow`, so it races too. The choice there is an exact fixed window or
a sliding one that counts loosely. I did not measure the sliding window in
the burst.

## The April Sentence, Corrected

Pointing every limiter at the same Redis shares a Fiber rate limit across
instances. `LimiterMiddleware: limiter.AtomicFixedWindow{}`, on a storage
that passes the `fiber.IncrementStorage` check, makes it exact, as long as
`SkipSuccessfulRequests` and `SkipFailedRequests` stay unset: a hit either one
gives back no longer counts, so more than `Max` can pass in that window.

## The Program Behind Every Number

The program needs a Redis on `127.0.0.1:6379` and ports 3001 to 3004 free.
Delete its two limiter keys between runs, so each starts with a new window.
That touches nothing else on the server, unlike `flushall`, which I only ran
on a throwaway instance:

```bash
go mod init example.com/burst
go get github.com/gofiber/fiber/v3@v3.8.0
go get github.com/gofiber/storage/redis/v3@v3.7.0
redis-cli del limiter:client-42 limiter-count:client-42
go run . -replicas 4 -atomic
```

<!-- markdownlint-disable MD033 -->

<details>
<summary>main.go (132 lines)</summary>

```go
package main

import (
    "flag"
    "fmt"
    "log"
    "net"
    "net/http"
    "sync"
    "time"

    "github.com/gofiber/fiber/v3"
    "github.com/gofiber/fiber/v3/middleware/limiter"
    "github.com/gofiber/storage/redis/v3"
)

const maxPerWindow = 20

// newStorage opens the shared limiter storage. Every replica gets its own
// Redis client, as separate processes would, and all use the same Redis.
func newStorage() fiber.Storage {
    return redis.New(redis.Config{Host: "127.0.0.1", Port: 6379})
}

// timedStorage stands for a wrapper that adds metrics or tracing. Embedding
// fiber.Storage promotes only the methods of that interface.
type timedStorage struct {
    fiber.Storage
}

// newInstance is one replica of the API.
func newInstance(store fiber.Storage, strategy limiter.Handler) *fiber.App {
    // AtomicFixedWindow falls back to FixedWindow without a word when the
    // storage cannot count. Refuse to start instead.
    _, wantsAtomic := strategy.(limiter.AtomicFixedWindow)
    if _, ok := store.(fiber.IncrementStorage); wantsAtomic && !ok {
        log.Fatalf("limiter storage %T cannot count atomically", store)
    }

    app := fiber.New()
    app.Use(limiter.New(limiter.Config{
        Max:        maxPerWindow,
        Expiration: 30 * time.Second,
        Storage:    store,
        KeyGenerator: func(c fiber.Ctx) string {
            return c.Get("X-Client-ID")
        },
        LimiterMiddleware: strategy,
    }))
    app.Get("/quote", func(c fiber.Ctx) error {
        return c.SendString("ok")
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

// burst sends n requests at once, spread round-robin over the replicas
// like a load balancer would, and counts the status codes.
func burst(addrs []string, n int) map[int]int {
    hc := &http.Client{Transport: &http.Transport{MaxIdleConnsPerHost: n}}
    var (
        mu    sync.Mutex
        codes = map[int]int{}
        wg    sync.WaitGroup
        start = make(chan struct{})
    )
    for i := range n {
        wg.Go(func() {
            url := "http://" + addrs[i%len(addrs)] + "/quote"
            req, err := http.NewRequest(http.MethodGet, url, nil)
            if err != nil {
                log.Fatal(err)
            }
            req.Header.Set("X-Client-ID", "client-42")
            <-start
            resp, err := hc.Do(req)
            if err != nil {
                log.Println(err)
                return
            }
            resp.Body.Close()
            mu.Lock()
            codes[resp.StatusCode]++
            mu.Unlock()
        })
    }
    close(start)
    wg.Wait()
    return codes
}

func main() {
    atomic := flag.Bool("atomic", false, "use limiter.AtomicFixedWindow")
    replicas := flag.Int("replicas", 2, "number of instances")
    rollout := flag.Bool("rollout", false, "replica 0 still runs FixedWindow")
    wrap := flag.Bool("wrap", false, "wrap the storage in timedStorage")
    n := flag.Int("n", 200, "requests in the burst")
    flag.Parse()

    var addrs []string
    for i := range *replicas {
        var strategy limiter.Handler = limiter.FixedWindow{}
        if *atomic && !(*rollout && i == 0) {
            strategy = limiter.AtomicFixedWindow{}
        }
        addr := fmt.Sprintf("127.0.0.1:%d", 3001+i)
        store := newStorage()
        if *wrap {
            store = timedStorage{store}
        }
        serve(newInstance(store, strategy), addr)
        addrs = append(addrs, addr)
        fmt.Printf("%s %T\n", addr, strategy)
    }
    time.Sleep(200 * time.Millisecond) // let the listeners come up

    codes := burst(addrs, *n)
    fmt.Printf("Max %d: %d admitted, %d refused\n",
        maxPerWindow, codes[200], codes[429])
}
```

</details>

<!-- markdownlint-enable MD033 -->

## Internal References

- [Limiter: Several instances, atomic fixed window](/middleware/limiter#several-instances-atomic-fixed-window)
- [Limiter: Concurrency and storage access](/middleware/limiter#concurrency-and-storage-access)
- [Redis storage](/storage/redis/)
- [Rate Limiting: Protecting Your API Without Punishing Your Users](/blog/fiber-v3-rate-limiting-guide)
- [Fiber v3.8.0 release](https://github.com/gofiber/fiber/releases/tag/v3.8.0)
- [storage redis/v3.7.0 release](https://github.com/gofiber/storage/releases/tag/redis/v3.7.0)
- [Add AtomicFixedWindow (#5019)](https://github.com/gofiber/fiber/pull/5019)
- [Add IncrementWithContext to redis and memory (storage #3980)](https://github.com/gofiber/storage/pull/3980)
