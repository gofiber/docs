---
version: 1
slug: "src-pages-home-tsx"
primary_target: "src/pages/home.tsx"
related_targets: []
---

## Scope

gofiber.io home page (`src/pages/home.tsx`, `BUILD_TARGET=home`). Mode: Persuade. Replacement world; docs.gofiber.io is unchanged for now but must be able to adopt the system later.

## Audience, action, proof

- Visitor: a Go developer, often coming from Express, deciding whether to build a production service on Fiber.
- Primary action: Get started (docs.gofiber.io) with `go get github.com/gofiber/fiber/v3` copyable in place; then browse middleware, Ask AI, GitHub.
- Proof: real v3 code, real middleware in mount order, catalog counts from `src/data/catalogs.json`, live stars and latest release, official sponsors, Discord. No benchmark chart (unsourced), no superlatives, no testimonials.
- Constraints: Fiber wordmark and `#00acd7` unchanged; light and dark; landing-only config changes inside `isHome`; P1 fixes stay.

## Direction contract

THESIS: A Fiber app is a route. A request passes the middleware you mount, in mount order, and reaches its handler; the page draws that route with real code. It refuses the category's centred headline over a code window and a row of icon cards.

OWN-WORLD: A transit authority's diagram system on white, a night map in dark. Fiber cyan `#00acd7` is the core line; storage is orange; each middleware and ecosystem line has one colour used only as its identity. Lines run at 0, 45 and 90 degrees; stations are white-filled with ink outlines; interchanges are rings; a map key explains every mark. Overpass and Overpass Mono throughout, pill-shaped controls, no cards, no emoji.

STORY: The visitor sees the API shape at once, then that the middleware, storage drivers, template engines and contrib packages are official and connected, then that the project is maintained (release line, sponsors, community), and installs Fiber or opens the docs.

FIRST VIEWPORT: Real announcement bar and navbar (no search box, GitHub dropdown kept, labels without emoji). Headline top left on two lines, Overpass 800; a short lede. A full-width route band: Request `GET /api/users/42`, logger, cors, limiter (ring interchange with an orange Redis branch: `cfg := limiter.Config{Storage: redis.New()}`, `app.Use(limiter.New(cfg))`), handler `app.Get("/api/users/:id", getUser)` with a 200 OK plate; the map key under it. Actions bottom left: install command with Copy, Get started (the one filled pill), "See all N middleware". Composition matches the approved sketch `transit-line-first-screen.html`. Signature interaction: hovering or focusing a station highlights its mark and its code; on load, one request token runs the always-visible line from Request to handler, lighting each station as it passes, and reduced motion skips it.

FORM: Transit network diagram, first on my ordered list of seven (the roll assigned the fifth, the user chose this pick). seed:b7bdb59fa7d70fab

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Memorable moment

The request line in the first screen, and below it the network map where every one of the middleware is a station that opens its docs.

## Unresolved

Middleware line groupings are derived from each package's doc description (Security, Traffic, Delivery, Observability, App); the user may regroup. Benchmark stays off until a sourced, dated rerun exists. Media list dropped. Inkeep on-demand loading is a separate open item.
