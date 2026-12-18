# In-world text and the story loop: brief for the next session (written 2026-12-12)

> Paste the prompt at the bottom into a new chat. Everything above it is the context that prompt
> points to. Read `CLAUDE.md`, `docs/NEXT_SESSION.md` and this file before starting.

## What Raju wants (his words, 2026-12-12)

> "take this site as a reference (https://sebastien-lempens.com/), check the complete site, how the
> information and text blend into the world. The information which is showing is not any external
> or something like cards, it is blending into the world and form of the world, like about me,
> starting bio with very smooth animation and in continuous loop.
> 1. I need the loop at the end again sync to start, like some story theme.
> 2. The information must blend into the world, not like separate cards or information.
> Check the actual idea to build it properly. Let's start with bio at start of the page, then move
> to next."

Two goals:

1. **Information lives in the world.** No card, panel or box laid over the scene. Each piece of
   information is part of the 3D world it appears in: lit by that scene's light, seen in
   perspective, passed by the camera, hidden by things in front of it.
2. **The story loops.** After the last scene, scrolling on flows back into the first one as one
   continuous story, with no reload, fade or jump. The ending and the opening share a frame.

## What the reference does (from Raju's two screenshots)

The site is a Paris street at sunset; a man on a scooter is the guide.

- **Opening words in the sky:** "Welcome to my World". "Welcome" is large in the sky. "to", "World"
  and "my" are smaller, each at its own depth and height among the rooftops, so the camera's
  movement separates them (parallax). Thin, warm off-white type that takes on the sky's colour.
  Placed in the scene, not on the screen.
- **The bio is part of the ground:** the "about me" text is written on the road in front of the
  character, in perspective, like road markings. It recedes toward the horizon and fades with
  distance, and the camera glides forward over it as the visitor scrolls. Two type sizes: a small
  upright paragraph, then a larger italic one.
- **A road-marking graphic** (bars and dashes) sits above the text, as part of the street.
- **The scene keeps living:** the character idles and the sky moves, so the frame is never frozen
  even while the visitor reads.
- **One art direction:** text, buildings and sky share one colour grade (pink and lavender), so
  nothing looks pasted on.

The automated browser could not get past the site's START screen on 2026-12-12 (the frames are in
the session's scratchpad, not the repo). Before building, open the site in a real browser, scroll
the whole journey and note every way it presents information: on surfaces, in the sky, on signs,
held by the character, on vehicles. Also note how each piece enters (reveal, scroll speed, camera
path) and how the site ends and loops.

## Our journey today

One continuous spaceship flight, 13 chapters (`src/chapters/registry.ts`). All information is
currently shown as DOM cards at rest points (`src/chapters/overlays.tsx`, `OutpostCard.tsx`,
`WorkCard.tsx`, styles in `overlays.module.css`). Every card and where it would have to move:

| Chapter | Rest | Card today | Information |
|---|---|---|---|
| sc02-room (the bridge: hologram, lift door) | 0.6 | `title`: Introduction | name, role, tagline, summary |
| sc04-crew-record | 0.35 / 0.525 / 0.7 | experience, work at the company, education | `experience.ts`, `education.ts` |
| sc06-sunrise (orbit, Earth below) | 0.7 | strengths | `skills.ts` |
| sc07-outbound (craft, Moon, Mars, belt) | 5 craft stops + 0.952 | outposts (one site each), more projects | `projects.ts` |
| sc08-jupiter (stations round Jupiter) | 0.25 / 0.5 / 0.75 | three flagship projects | `projects.ts` |
| sc09-saturn | 0.75 | technology stack (bands on the rings already exist) | `skills.ts` |
| sc11a-discipline | 0.48 / 0.66 | certifications, courses | `credentials.ts` |
| sc11b-proof | 0.55 | achievements | `credentials.ts` |
| sc11c-horizon | 0.55 | what comes next | `identity.ts` |
| sc13-transmission (Moon, contact) | `CARD_REST` | contact card | `contact.ts` |

There is no 3D text yet. `@react-three/drei` 10.7.9 is installed, so its `Text` (troika SDF text)
is available; the brand fonts are CSS variables (`--font-display`, `--font-mono`).

## How to build it (proposal; Raju approves each step)

**Step 1, the bio at the start (sc02-room), first and alone:**
- Opening words ("welcome"-style line; exact words come from `identity.tagline` or are approved
  by Raju as copy) placed in the room at different depths, so the camera passes between them.
- The bio (`identity.name`, `role`, `summary`) written on the bridge floor ahead of the camera, in
  perspective, lit and graded like the room, revealed and passed as the camera moves forward.
- The SC02 `title` card goes away. Keep the same text in the DOM, visually hidden, for screen
  readers and the reduced-motion photo-story path (accessibility rules still apply).
- Show frames (`node scripts/capture-shots.ts sc02-room:…`), then **stop and wait for approval**.

**Then, one chapter at a time:** for each card, choose the surface the information belongs on in
that scene (a hull, a station panel, Saturn's rings, the Moon's dust ring, a craft's side) and move
it there. Same steps: frames, approval, next.

**Last, the loop:** the end (Moon and contact, SC13) flows into the start (the room, SC02). This
touches the scroll engine (wrapping the scroll position and the master progress at the end, the
chapter warm-up and preloading across the seam, the "Contact" and "Origin" jumps). Plan it
separately and get Raju's OK before changing the engine.

## Rules that still apply

- **Content:** all text comes from `src/content/` as `Fact` values with a source. Never invent
  experience, metrics or links. Use `FactText`/`shouldShow` logic so unconfirmed facts stay hidden.
- **Animation law:** one clock, one progress value, GSAP only. Text reveals are pure functions of
  scroll progress, so reverse scrolling is exact. No `setState` in frame or scroll loops.
- **One continuous flight:** no fades, flashes or dissolves between chapters.
- **Readable:** text must still be readable at its rest point (size, contrast against the scene,
  not crossing busy geometry). Check on 1366×768 and 1920×1080.
- **Performance:** Radeon 780M budgets (`docs/PERFORMANCE_AND_ACCESSIBILITY_PLAN.md`). SDF text is
  cheap, but warm its font and shaders with the chapter (`src/engine/assets/warm.ts`), and register
  any new font in `assets/ASSET_REGISTER.md`.
- Load the `r3f-scenes`, `cinematic-ui` and `scroll-cinematics` skills before starting.
- Mobile layouts stay parked until last.
- Run `npm run verify`, `npm run build` and `npx playwright test` before reporting; commit and
  push only when Raju says so.

## State at hand-off (2026-12-12)

- Pushed to `main`: `19be2ca` (whole journey downloads from the start screen), `ffe8eca` (slower
  Moon and Mars passes), `7c67311` (preloader map), `eb21d5d` (even cruise speed between cards).
- Frame-rate numbers need the laptop on AC power (battery caps the browser at 30 fps).

---

## Prompt for the next chat

```
Read CLAUDE.md, docs/NEXT_SESSION.md and docs/IN_WORLD_TEXT_PLAN.md first.

I want the information about me to be part of the 3D world, the way https://sebastien-lempens.com/
does it: no cards or panels over the scene. Text sits in the scene itself (in the sky at different
depths, written on the floor in perspective, on surfaces), lit and coloured like the scene, and the
camera passes it as I scroll. Later, the journey's end must flow back into its start as one
continuous story loop.

Start with step 1 only: the bio at the start of the page (sc02-room). Open the reference site and
study how it presents text first, then show me your plan for the room, then build it, capture
frames and wait for my approval before moving to any other chapter. Keep every rule in CLAUDE.md
(content only from src/content, one GSAP clock, reversible, no fades, accessibility, budgets).
```
