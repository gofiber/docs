# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: Go developers, often coming from Node.js and Express, deciding whether to build a production service on Fiber. They compare Fiber with other Go frameworks, read code before copy, and check whether the project is maintained and complete before committing a team to it. (Reading confirmed on 2026-12-05: offered to the user, not corrected.)

## Product Purpose

Fiber is an Express-inspired web framework for Go, built on Fasthttp. It exists so that developers can build HTTP services in Go with an API they already know from Express, with performance in mind. It succeeds when developers choose it for production services and can get from `go get` to a running app quickly.

## Positioning

Express's routing and middleware model, written in Go on Fasthttp instead of net/http. One organization (gofiber) maintains the core framework together with the middleware, storage drivers, template engines and contrib integrations, so those pieces share one interface and one release discipline.

## Operating Context

- gofiber.io (the landing page, `BUILD_TARGET=home`) and docs.gofiber.io are built from this repository with Docusaurus and share `docusaurus.config.ts`, including the navbar and the code-highlighting themes.
- Docs content is synced from the gofiber/fiber, contrib, storage and template repositories. The ecosystem catalog counts and package names on the landing page are generated from those docs at build time (`scripts/generate-catalogs.mjs`).
- gofiber.io sends visitors to the docs (Get Started, Recipes, FAQ), GitHub, Discord, GitHub Sponsors and the Inkeep "Ask AI" assistant.
- Hosting: GitHub Pages behind Cloudflare.

## Capabilities and Constraints

- Current major version: Fiber v3 (`github.com/gofiber/fiber/v3`); v2 and v1 docs remain versioned.
- Light and dark color modes, with the toggle, must remain (user, 2026-12-05).
- A new look for gofiber.io must be able to carry over to docs.gofiber.io later; for now only gofiber.io changes (user, 2026-12-05).
- Open decision: whether the landing page stays a Docusaurus page. The user did not mark Docusaurus as fixed; today's build is Docusaurus 3 with React 19.
- The landing page keeps today's examples and data: real code examples, catalog counts with package names, live stars and latest release, the release line, sponsors and tool sponsors shown with their logos, and community links (user, 2026-12-05). The full map of every package is not required; families with counts and named highlights link to the docs (user, 2026-12-05).

## Brand Commitments

- Name: Fiber. The Fiber wordmark (`static/img/logo.svg`, `static/img/logo-dark.svg`) and its `#00acd7` cyan stay unchanged (user, 2026-12-05).
- "Professional" is the user's word for the site. On 2026-12-05 they said it rules out all four of:
  - looking like a toy: it must read as production-grade to a team choosing a framework, not as a hobby project;
  - hype: superlatives and speed claims the page can't back with a source and a date;
  - anything unfamiliar: stay close to what the best framework sites already do, with no unusual direction;
  - template sameness: it must not look like any other framework or SaaS landing page, and must be recognisably Fiber's.
- Finish: a polished product page with bold, confident visuals. Apple's product pages and Stripe set the finish bar; they are references for craft, not looks to copy (user, 2026-12-05).
- Identity comes from Fiber itself: the wordmark, its cyan and real Fiber code carry the page. No borrowed object stands in for the product, such as a shipping label, a circuit board or a book (user, 2026-12-05, after turning down directions built on each).
- Scrolling never pins: motion follows the scroll while the page keeps moving, and no section holds the page still (user, 2026-12-05).
- No exploded views or other diagram-style visuals of layers and code as the page's centrepiece: they read as too technical and abstract. The page tells a clear product story with real code and data instead (user, 2026-12-08, after turning down three exploded-view mockups).

## Evidence on Hand

- Real Fiber v3 code samples: hello world, routing, middleware, JSON APIs, static files, templates (`src/components/home/`).
- Ecosystem catalog: middleware, storage drivers, template engines and contrib packages, with counts and names generated from the docs (`src/data/catalogs.json`, built by `scripts/generate-catalogs.mjs`).
- GitHub star count and latest release, fetched live from the GitHub API (about 40k stars on 2026-12-05).
- Official sponsors: CodeRabbit, Blacksmith, JetBrains, OpenAI, Anthropic (`src/components/home/Operators.tsx`; the logos load from each sponsor's own URL).
- Discord community (gofiber.io/discord) and the Inkeep "Ask AI" assistant.
- Benchmark chart (`static/img/benchmark-pipeline.png`): no source, date or method could be found. Do not headline it or quote figures from it until it is sourced; numbers read off the image are estimates, not claims.
- No current media list: the old one (articles and talks from 2020 and 2021, mostly about Fiber v1 and v2, with one dead link) was removed in the December 2026 redesign.
- Absent: testimonials, customer or adopter logos, case studies, and usage numbers other than GitHub stars. Future work must not invent them.

## Product Principles

1. Every claim carries its source. A number without a source and a date does not ship.
2. Production-grade first. Visitors are choosing a framework for real services; nothing on the page should read as a toy.
3. Familiar conventions, Fiber's own identity. Work the way the best framework sites do, and still be unmistakably Fiber.
4. One system across gofiber.io and docs.gofiber.io. Decisions made for the landing page have to survive the move to the docs.
