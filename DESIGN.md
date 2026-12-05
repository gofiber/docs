---
name: Fiber
description: Express-style routing and middleware, written in Go, drawn as a transit diagram.
colors:
  core-line: "#00acd7"
  ground: "#ffffff"
  ink: "#121619"
  ink-2: "#4a545b"
  ink-3: "#5f6a72"
  hair: "#dfe4e7"
  panel: "#f2f5f7"
  station: "#ffffff"
  on-ink: "#ffffff"
  security-line: "#e03131"
  traffic-line: "#7048e8"
  delivery-line: "#2f9e44"
  observability-line: "#3b6fe0"
  app-line: "#5c6770"
  storage-line: "#e8590c"
  template-line: "#c2255c"
  contrib-line: "#5d4037"
  night-ground: "#0d1216"
  night-ink: "#e8eef1"
  night-ink-2: "#a3b0b7"
  night-ink-3: "#93a0a8"
  night-hair: "#243038"
  night-panel: "#151e24"
  night-security-line: "#ff6b6b"
  night-traffic-line: "#9775fa"
  night-delivery-line: "#51cf66"
  night-app-line: "#adb5bd"
  night-storage-line: "#ff8a3d"
  night-template-line: "#f06595"
  night-contrib-line: "#a1887f"
typography:
  display:
    fontFamily: "Overpass, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "clamp(1.9rem, 1.05rem + 3.1vw, 3.5rem)"
    fontWeight: 800
    lineHeight: 1.04
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Overpass, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "clamp(2rem, 1.3rem + 2vw, 2.75rem)"
    fontWeight: 800
    lineHeight: 1.08
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Overpass, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "1.3rem"
    fontWeight: 700
    lineHeight: 1.25
  body-lede:
    fontFamily: "Overpass, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 400
    lineHeight: 1.5
  body:
    fontFamily: "Overpass, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "1.15rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Overpass, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.85rem"
    fontWeight: 600
  mono:
    fontFamily: "Overpass Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "0.9rem"
    fontWeight: 400
    lineHeight: "22px"
rounded:
  bar: "4px"
  plate: "10px"
  panel: "12px"
  pill-sm: "20px"
  pill: "28px"
  full: "50%"
spacing:
  page-inset: "clamp(20px, 5vw, 72px)"
  page-max: "1440px"
  section: "clamp(64px, 8vw, 112px)"
  section-open: "clamp(72px, 9vw, 128px)"
  track: "8px"
  track-hero: "12px"
  control: "56px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-ink}"
    rounded: "{rounded.pill}"
    height: "{spacing.control}"
    padding: "0 26px"
  link-action:
    textColor: "{colors.ink}"
  nav-link:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
  map-key:
    textColor: "{colors.ink-3}"
    typography: "{typography.label}"
  install-command:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    typography: "{typography.mono}"
    rounded: "{rounded.pill}"
    height: "{spacing.control}"
    padding: "6px 8px 6px 20px"
  button-copy:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill-sm}"
    height: "40px"
    padding: "0 14px"
  station-mark:
    backgroundColor: "{colors.station}"
    rounded: "{rounded.full}"
    size: "18px"
  station-mark-active:
    backgroundColor: "{colors.ink}"
    rounded: "{rounded.full}"
    size: "18px"
  response-plate:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink-2}"
    typography: "{typography.mono}"
    rounded: "{rounded.plate}"
    padding: "12px 18px"
  code-block:
    typography: "{typography.mono}"
    rounded: "{rounded.panel}"
---

# Design System: Fiber

## Overview

**Creative North Star: "The Transit Authority"**

Fiber is drawn as a transit authority's diagram system: white paper by day, a night map in dark mode. A Fiber app is a route. A request enters at a bar, passes the middleware stations in mount order, and arrives at a terminus disc; the code for each stop sits directly under its station. Everything that ships with Fiber (middleware, storage drivers, template engines, contrib packages) is a line on one network map, each line with exactly one colour, and every station is a link to its docs.

The system is ink on ground. Colour lives almost entirely in the lines, which are graphics and never carry text. Type is Overpass, a signage face, at heavy weights for headings and station names; Overpass Mono sets every piece of code, counts and version numbers. Controls are pills, surfaces are flat, sections are divided by hairlines and one tinted band, and there are no cards. A map key explains every mark that appears.

The current scope is gofiber.io only (`BUILD_TARGET=home`, tokens in `src/css/home.css`). The system is meant to carry over to docs.gofiber.io: the line colours, Overpass and Overpass Mono, the code theme, and the station and line components travel; the page compositions (route band, network map layout, terminus) stay with the landing page.

**Key Characteristics:**
- Ink-on-white diagram, night map in dark; colour is reserved for line identities.
- Lines run at 0, 45 and 90 degrees, with rounded returns where a long line folds.
- Stations are ground-filled discs with heavy ink outlines; interchanges are larger rings; termini are a bar (start) and a ringed disc (end).
- Overpass 800 headlines, Overpass Mono for all code.
- Pill controls, one filled pill per view, no cards, no emoji, no decorative shadow.

## Colors

A neutral ink-and-paper base with a fixed set of saturated line identities; Fiber cyan is the core line and the brand.

### Primary
- **Fiber Cyan** (core-line): the core line, Fiber's unchanged brand colour. It draws the route band, the timetable strip, the release line and the terminus line, and it is the underline colour on ink links and the active navbar link. It is the same value in both modes.

### Secondary
- **Storage Orange** (storage-line / night-storage-line): the storage-driver line and the interchange dot. Wherever a middleware takes a `Storage` driver, orange marks the branch.

### Tertiary
Line identities. Each is one line's identity and nothing else: **Signal Red** (security-line), **Traffic Violet** (traffic-line), **Delivery Green** (delivery-line), **Observability Blue** (observability-line), **Depot Grey** (app-line, also the fallback "More" line), **Template Magenta** (template-line), **Contrib Umber** (contrib-line), a brown kept clear of Delivery green. Dark mode lifts each to its `night-*` value so it holds on the night ground, with one deliberate exception: Observability Blue keeps a single value in both modes (see The One Blue Rule).

### Neutral
- **Signal Ink** (ink / night-ink): all headings, station names, station outlines, the filled pill, focus rings.
- **Slate** (ink-2 / night-ink-2): body copy, ledes, code under stations.
- **Mist Slate** (ink-3 / night-ink-3): map-key labels, counts, hints, the `$` prompt.
- **Paper** (ground / night-ground): page ground; station fill (station) matches it so marks read as holes in the line.
- **Hairline** (hair / night-hair): section rules, dividers between lines, navbar rule.
- **Platform Tint** (panel / night-panel): the response plate, copy button, inline code, star count and the sponsors band.

### Named Rules
**The One Identity Rule.** A line colour means one line. It is never reused as a status, a button fill or decoration, and two lines never share a colour.

**The Ink Label Rule.** Text never sits on a line colour. Labels sit beside the line in ink; the line colour reaches text only as an underline decoration.

**The Cyan Stays Rule.** `#00acd7` is the brand and does not shift between light and dark.

**The One Blue Rule.** Observability Blue is one hue in both modes and has no `night-*` value. It holds about 4.5:1 on white and about 4:1 on the night ground, enough for a graphic line. This is a chosen exception to the night lift, not a missing token.

**The Selection Tint Rule.** Selected text stays ink, on a 32% tint of the core line mixed into the ground, in both modes. Selection follows the Ink Label Rule like every other text.

## Typography

**Display Font:** Overpass (with system-ui, -apple-system, Segoe UI)
**Body Font:** Overpass
**Label/Mono Font:** Overpass Mono (with ui-monospace, SFMono-Regular, Menlo)

**Character:** Overpass descends from highway signage, so it reads as wayfinding at heavy weights and stays plain at 400. The mono cut shares its skeleton, so code under a station looks like part of the same sign. Both are self-hosted from `static/fonts/overpass/` (OFL), weights 400/600/700/800 and mono 400/600, declared in the page head (`homeFontTags` in `docusaurus.config.ts`) with every face preloaded and `font-display: optional`, so a font never swaps in after the page has painted. A face that misses the first paint (a slow first visit) leaves its text in a local fallback sized to Overpass for that view: Arial or a metric twin for the sans, and Courier New at Overpass Mono's exact advance for code. Mono ligatures are off, so code keeps one character per cell.

### Hierarchy
- **Display** (800, clamp 1.9rem to 3.5rem, 1.04): the hero headline, set on two lines top left. The terminus headline uses the same voice slightly smaller (clamp 2.25rem to 3.25rem).
- **Headline** (800, clamp 2rem to 2.75rem, 1.08): section titles.
- **Title** (700, 1.3rem, 1.25): hero station names; line names (800, 1.1rem), group headings (800, 1.35rem) and timetable stops (700, 1.15rem) sit around it.
- **Body** (400, 1.15rem, 1.55): section intros, measure 38 to 46rem; longer descriptions step to 1.05rem at 1.6. The hero lede is 1.25rem at 1.5 within 42rem.
- **Label** (600, 0.85rem): map keys, branch kinds, hints. Sentence case; no uppercase tracking.
- **Mono** (400, 0.9rem, 22px line): code under stations, response plates, answers; 600 for the emphasised part of a call and for counts. Steps to 0.78rem below 360px so no token breaks.

### Named Rules
**The Signage Weight Rule.** Headings and station names are 700 to 800. Nothing on the page is set in a light weight.

**The Code Is Mono Rule.** Code, commands, line counts and release-line version labels are Overpass Mono; prose is never mono. Station names are signage, not code: a package name on a map (`logger`, `basicauth`) is set in Overpass 600 to 700.

## Layout

A single 1440px column with a fluid side inset (clamp 20px to 72px), shared by the navbar so the logo aligns with the headline. Sections open with generous vertical padding (clamp 64px to 128px) and are separated by hairlines or the one tinted band, never by boxes.

The hero route is a five-column subgrid (names, line, code, branch rows), with the interchange column widened for its branch; it needs about 1220px of content width to keep every code label clear of its neighbours. Below 1240px it becomes a vertical strip map: stations stacked on a 10px vertical line, the storage branch leaving at 45 degrees. Network lines are a two-column strip (name and job left, stations right) that stacks below 997px; their stations fold as a snake: left to right, a rounded 90-degree return through a 24px gutter, then right to left, so every second row runs backwards. Container queries on the line's own width choose 2 to 7 columns so each cell keeps at least 136px, and a short ink-stopped bar marks both ends of every line. Below 480px the hero actions stack: the install pill spans the column, with the primary pill and the text link under it, so no row depends on which font has loaded. Breakpoints in use: 1240px (hero band), 997px, 640px, 480px, 360px.

## Elevation & Depth

Flat. Depth comes from the diagram's own layering: stations sit on top of lines, rings on top of branches, and the tinted band behind sponsors. Code blocks drop their theme shadow for a hairline border.

### Shadow Vocabulary
- **Dropdown** (`box-shadow: 0 12px 28px -14px rgba(18, 22, 25, 0.35)`): the navbar dropdown menu only, because it floats over content.

### Named Rules
**The Flat Map Rule.** A map has no shadows. Only a menu that genuinely floats gets one.

## Shapes

Two geometries carry the system: perfect circles for stations, discs and rings, and full pills for every control. Lines are square-ended bars of fixed thickness (8px on maps, 12px on the hero and terminus, 10px on the mobile strip) and end in a short bar with an ink stop. Plates and code blocks take small radii (10px and 12px); the request terminus bar and inline code take 4px. A few local radii (sponsor badges, the request token) follow their content and are not part of the scale.

## Components

### Buttons
- **Shape:** full pill (28px radius), 56px tall.
- **Primary:** ink fill with on-ink text, 700 weight at 1.05rem, trailing arrow. It is the one filled pill in a view ("Get started"), and it is one shared component (`Cta.module.scss`) used by the hero and the terminus; new surfaces reuse it, never restyle a copy.
- **Hover / Focus:** fill mixes 14% cyan into ink; the arrow nudges 3px right (200ms, ease-out-expo). Focus is a 2px ink outline at 3px offset site-wide.
- **Text link action:** ink text with a 2px cyan underline at 5px offset; hover thickens it to 3px ("See all N middleware", "Routing guide").

### Install command
- A 2px ink-outlined pill on ground holding the mono command, a muted `$` prompt and a tinted Copy pill (40px, 20px radius). Hover darkens the Copy pill by 12% ink. Below 480px the prompt hides, the Copy label goes screen-reader only, and the command steps to 13px, which keeps it on one line from 387px. Where it still does not fit, it breaks after a slash and keeps `fiber/v3` whole.

### Stations and lines (travel to docs)
- **Station:** ground-filled disc (station token: white by day, night ground in dark) with a heavy ink outline (18px with 4px stroke on maps; 28px with 5px on the hero). Hover or focus fills it with ink and lights its code to ink.
- **Interchange:** a larger ring (24px, 5px stroke) with an orange storage dot at its centre on the map; on the hero, a 34px ring with the orange branch hanging below.
- **Termini:** request start is an ink bar; the handler end is an ink disc with a paper centre. The terminus section reuses that disc at 56px.
- **Station label:** the package name in Overpass 600 at 0.95rem, ink. Labels wrap only at a space or a soft hyphen placed at a compound boundary (host-authorization, encrypt-cookie, circuit-breaker), never inside a word (`overflow-wrap: normal`, `hyphens: manual`).
- **Line:** a solid bar in the line's identity colour, passed to the component as `--line`. A line strip carries a 30px swatch, the line name in ink, a mono count and a one-line job description.
- **Map key:** a row of 0.85rem labels beside sample marks; every mark used on a map appears in its key.

### Response plate
- Platform-tint plate, 10px radius, 12px 18px padding, mono lines with the status in 600 ink. Used for the handler's `200 OK`.

### Timetable (vertical strip tabs)
- A vertical cyan strip of 20px stations acting as a tab list; the active stop fills ink and scales to 1.15, its name goes to 800. Beside it, the code block (hairline border, 12px radius, no shadow) and mono request/answer pairs joined by a short ink-3 rule.

### Navigation
- Docusaurus navbar on ground with a hairline bottom rule and no shadow. Links are Overpass 600 in ink; hover and active add a 2px cyan underline at 7px offset. The star count draws an SVG star (no emoji) on a tinted count pill. The announcement bar is platform tint with an ink link underlined in cyan.

### Code theme (travels to docs)
- Light: Prism GitHub theme with five token colours darkened to pass 4.5:1 on its background. Dark: Prism Dracula. Both are set in the shared `docusaurus.config.ts`, so docs.gofiber.io already uses them.

## Do's and Don'ts

### Do:
- **Do** give every new line exactly one colour from the line set, add its `night-*` value, and name it in the map key.
- **Do** break compound package names in station labels only with a soft hyphen at the compound boundary; never let a label break inside a word.
- **Do** keep labels in ink beside the line; use the line colour only for the bar, the swatch and the link underline.
- **Do** draw lines at 0, 45 or 90 degrees, ending in an ink-stopped bar, with rounded returns where a long line folds.
- **Do** set every station as a ground-filled disc with a heavy ink outline that fills ink on hover and focus.
- **Do** set code, commands and counts in Overpass Mono, station names in Overpass 600 to 700, and headings in Overpass 800 at -0.02em.
- **Do** keep one filled ink pill per view; secondary actions are cyan-underlined ink links.
- **Do** honour reduced motion: the request run and station visits are skipped.

### Don't:
- **Don't** put text on a line colour or use a line colour as a button fill, badge or status.
- **Don't** change `#00acd7` between modes or substitute another cyan.
- **Don't** wrap content in cards or tiles; separate with hairlines, the tinted band and whitespace.
- **Don't** add decorative shadows; only floating menus get one.
- **Don't** use emoji or glyph characters as icons; interface icons are 24px-grid SVG at a 2px stroke, and only brand marks (GitHub, Discord) are filled.
- **Don't** introduce a second display face or a light heading weight.
