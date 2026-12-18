# Next session: full context and tasks (updated 2026-12-09)

> **Current work: `docs/REALISM_PLAN.md`** (the real solar-system tour, then the black hole and the
> Milky Way). One step at a time; show Raju frames and **stay on a step until he approves it**.
>
> **State at 2026-12-09 (evening):** steps 0-7 approved. Step 8 (performance) built and waiting for
> Raju's approval: entry hitches (both tiers, cold: no frame over 67 ms, 0.1 s in hitches), texture
> memory freed when a chapter cools (Balanced peak 254.7 MB of 256, Low 90.4 of 96). Details and
> numbers in the step 8 row. Pushed through `92e7ad8`; the memory fix and the contact-card clip are
> committed with the step 8 approval.
> **Next: Phase 1, gallery submissions** (Land-book, FindYourPortfolio, DevFolio): Batch 2
> performance (load only a window of chapters, per tier), 3 SEO and sharing, 4 WebGL fallback, 5 links
> (Raju decides), 6 viewports, 7 report. Raju's Batch 1 findings are in his message of 2026-12-09.
> Before each batch: list the files and wait for his OK.
> **Measuring:** check nothing else is using the GPU first (a game at 97 % made every run look
> 60 % slower: loads 10 s instead of 6.4 s). Scratch probes for memory and back-scrolls were not
> committed.

> **Decided and rejected (2026-12-08):** comets drawn as flat billboards (read as a searchlight
> beam: removed); bright glowing points for distant planets (now small solid points); letterbox
> bars ("no need"); a calmer, soft-edged start-gate opening (he wants the original burn opening,
> kept as it is). Approved: the story menu, the photo sky with an asinh stretch, the SDO Sun, the
> realistic launch clouds, the planet maps and shader, the tour, the softer scroll glide.

## How to work with Raju (rules he has set)
- Read `CLAUDE.md` first. Load the matching `.claude/skills/` skill (r3f-scenes, cinematic-ui, scroll-cinematics,
  asset-pipeline, webgl-performance) before 3D, UI, timeline, asset or performance work.
- One fix at a time; after each, capture frames (`node scripts/capture-shots.ts <chapter>:<t,...> [--size=WxH]`
  against `npm run build` + `npx vite preview --port 4173 --strictPort`) and look at them. Run `npm run verify` and
  `npm run build` (and `npx playwright test`) before saying anything is done.
- Do the remaining tasks in order without asking for approval. Commit only when he says so. Push the feature branch
  as the repo owner: `GH_TOKEN=$(gh auth token --user 23335a0504raju) git push` (the active gh account differs).
- **Mobile is deferred** ("leave about mobile"). No phone-layout work.
- **Content is parked until the end** ("leave them, last we work on them"). Don't chase content questions now.
- The journey must feel like **one continuous spaceship flight**: no fades, flashes, torn paper or dissolves.
- He compares against dark, detailed, cinematic references (often sends an image) and is frustrated by plain results.
- **Decisions this session:** no mission emblem anywhere ("worst, don't want"; `public/emblem.svg` stays the plain
  favicon). No paper-white style stage (the style ramp inks the real scene, `src/shaders/styleBlend.ts`).
- Delete regenerable output when done (screenshots in `spike-results/`, `test-results/`); keep
  `spike-results/s4-baseline-*.json`. Do not touch his editor or other processes: stop only servers you started.
- Two Claude sessions may work here at once: agree on file ownership (SendMessage), build into your own scratchpad
  (not `dist/`), and commit only your own hunks unless he says "commit all".

## State of the repo
- Branch **`main`**: `feat/anime-worlds-voyage` merged and pushed on Raju's word (2026-11-27).
- Latest checks (2026-11-27, after the cards, phone and stand-up work): `npm run verify` 147/147, `npm run build` OK,
  Playwright 28 passed, 2 skipped (one desktop-only, one phone-only). `measure-freezes` Balanced: 0.1 s in hitches
  over the whole journey (was 0.8 s), worst 67 ms.
- Git Bash notes: no backticks or `\n` escapes inside heredoc-written scripts (write scripts with the Write tool).
  Prettier reflows long lines, so string replacements written before formatting often miss: check every edit applied.
  `active` is a reserved word in GLSL.

## Done (2026-11-25)
- **Start gate:** loader ring in a Web Worker (`src/ui/ringWorker.ts`, `ringLoop.ts`, `ringHost.ts`; StrictMode-safe),
  critical-first preload (`CRITICAL_ASSETS`), title waits for the first smooth frames. No freezes after the title.
- **Chapter-entry freezes:** warm compile in an empty stage scene with the chapter's environment, for every output the
  tier may draw to (`src/engine/assets/warm.ts`); probe `node scripts/measure-freezes.ts [--low] [--why]`.
- **SC13 ending:** the camera lifts to the Moon; the contact card ("Lunar Gravity" reference) with the Moon, dust ring
  and rocks (`src/chapters/homecoming/LunarMoon.tsx`, `src/shaders/lunarRing.ts`); fits any window without a
  scrollbar (container queries). Header Contact flies there.
- **Mission Brief** redesigned in the journey's visual language (`src/brief/`).
- **Earth close-ups** (SC12/SC13): clouds, limb-only haze, 4K map (`createEarthMaterial(…, { closeup: true })`).
- **SC10 look back:** Venus/Uranus/Neptune textured (A051–A053, CC BY 4.0, credited); Uranus tilted with rings; the
  Sun rebuilt after Raju's reference (`src/shaders/sun.ts`); orbit lines fade over the Sun.
- **Anime worlds** (other session): painted cumulus clouds (`PaintedPuffs`, `Clouds`), painted sky domes and
  mountain ranges (`PaintedRange`), clustered painted trees, Japanese facades and tiled roofs on the village houses
  (`paintVillage` in `anime/world.tsx`), flat vermilion gates, painted motes, cloud-deck fade, `PaintedSun`
  (no halo in SC10), smooth ringed planet. All in `src/chapters/anime/`. Painted surfaces mark themselves in the
  alpha channel (`PAINTED_BLEND`, constant 0.5) and the style pass skips ink and posterising for them.
- Performance sweep, every chapter at its rest points: 60 fps both tiers; draw calls ≤122 Balanced / ≤74 Low;
  triangles ≤416k / ≤236k (all within budget).

## Done (2026-11-27)
- **Purple-pink anime worlds (root cause):** the style pass swapped every dark pixel for its painted sky and
  crushed anything under 0.125 luminance to black. Chapters now say when dark means open space (`backdrop(t)`,
  default 0; only SC10 uses it) and drawn darks keep their colour on a violet shadow floor. SC10 leaves its
  background empty once painted (`emptyBackground(t)`), so the sky no longer depends on that rule at the join.
- **West Street (SC11b) repainted:** frontier palette per material (`recolor` in `scripts/optimize-anime.ts`) and a
  self-lit painted material (`src/chapters/anime/painted.ts`): cel light, planks, shingle rows, dirt street with ruts.
- SC10→SC11a leftovers (star dots at t≈0.95, tunnel wall) were fixed in `caa6f8e`; checked in frames.
- **World titles:** each anime world opens with its series name floating in the sky, in flight order
  (`src/chapters/anime/titles.tsx`, an overlay at local t 0.22). Our own SVG lettering with the site's and system
  fonts: Raju sent the official logos as the reference; they are not shipped (not free to use).
- **Cards fit the window:** desktop cards scale down (`--fit`, `src/ui/fitCards.ts`) instead of scrolling inside
  themselves, and stay between the header and the bottom bar. Checked 1180x620, 1280x720, 1536x730, 1920x950.

## Done (2026-11-27, anime worlds)
- **SC11a is the whole Hidden Leaf village** (A054, `anime_village.glb`, one draw call): turned 45° and scaled 160 so
  the main street runs down the flight line to the Hokage tower and the stone faces (`layout.ts` `VILLAGE`),
  painted from its own atlas (`painted.ts` `paintedAtlas`), forest round the island. The procedural houses, torii,
  tower, Ichiraku Ramen (A041) and the old Naruto (A040) are gone.
- **Cast** (A055–A060): Naruto (sage), Jiraiya, Itachi, Pain, Obito on the village street; Tanjiro, Nezuko, Inosuke on
  the farm road; Ryuk and the notebook in the town street. **Raju: nobody floats** — everyone stands on solid ground,
  in a natural pose (tested in `layout.test.ts`). A-pose / T-pose rigs are posed by `optimize-anime.ts`.
- **World-to-world travel** (`voyage.ts` pure and tested, `Voyage.tsx`): each world sinks under its planet's clouds,
  the planet falls away as a globe, stars and streaks, the next planet grows ahead, the next world rises out of it.
  Replaces the cloud sea and the sky blend. SC11 chapters are 1.65 screens.
- Checks: verify 145/145, build OK, Playwright 27 passed, 1 skipped; 60 fps both tiers (Balanced ≤104 draw calls,
  ≤368k triangles; Low ≤74 / ≤236k). Entry hitches (`measure-freezes`): SC11a ~83 ms (was ~33 before this work),
  SC11b ~50–67 ms, SC11c ~100–117 ms (was ~167); none over 250 ms.
- **Ink lines from scene depth** (`styleBlend.ts`, `lens.ts`; a chapter may ask for colour ink with `colourInk(t)`,
  SC12's tunnel does): outlines and raised corners instead of texture noise. The checks and frames above include it.

## Done (2026-11-27, after the first push)
- SC10: the space stars fade out before the colour comes in (`spaceSkyAt`), no dark dots on the painted sky.
- SC11c farm: it looked broken, not only dull. Simplifying had eaten the pine crowns, roof ridges and windmill
  blades, and ETC1S blended its tiny colour swatches (green came out straw). Now repainted (`FARM_SWATCHES`),
  UASTC, painted from its own colours (`AnimeModel` `finish="own"`), full detail on Balanced and the 25k copy
  (`anime_farm_lo.glb`) on Low. Brighter farmland round it.
- SC11b within the plan's Low budget: 58 draw calls, 194k triangles (was 74 / 236k): lighter Kinnaird House and 10
  rural buildings on Low; the notebook prop is 1.2k triangles on both tiers.

## Done (2026-11-27, cards and Spotmies)
- Raju: cards were huge and the site showed little. Cards are narrower with compact type (`overlays.module.css`) and
  see-through (Balanced: 44% tint over dimmed, blurred scene; Low: 76% tint).
- New Crew Record card "Work at Spotmies LLP" (`src/chapters/WorkCard.tsx`, SC04 rest 0.525, SC04 2.5 screens): the
  four projects and three results already in `src/content/experience.ts`.
- LinkedIn was not re-read (needs his login); the content is from the 2026-11-24 read. Ask him to paste the Experience
  and About text for anything newer.

## Done (2026-11-27, cards, phone and stand-up)
- **Cards animate in again** (Raju: they popped in). The scroll still decides whether a card shows; the entrance then
  takes `CARD_IN_S` 0.9 s and the exit 0.35 s (`overlayMath.ts` `easeVisibility`, unit-tested).
- **Stand-up stutter:** dressing each astronaut raycast the skinned mesh for ~90 ms per chapter (results now cached per
  geometry, `suit.ts`); three's shader error checks are off in production (`Journey.tsx` `onCreated`); SC03 has no
  dwell (it slowed time mid stand-up and has no card). Left: ~60-150 ms hitches while the cockpit and ascent mount and
  compile in the background.
- Loose parts of the removed bridge seat no longer hang round the astronaut's legs (`scripts/optimize-bridge.ts`).
- **Phones** (Raju asked): cards are bottom sheets at most 52% tall, never scroll containers, so a swipe on a card moves
  the page; compact type, fitted by `fitCards.ts`. Playwright covers it (`journey.spec.ts`).

- **Cards more see-through on every screen** (Raju): Balanced 24% tint over a dimmed, lightly blurred scene; Low 58%.
  Over the brightest skies the small grey text is the weakest: keep an eye on contrast before lightening further.
- **One Sun** (Raju): SC06's sunrise now shows the same star as SC10's look back (`src/chapters/space/SunStar.tsx`).

## Done (2026-11-28, Raju's photo and courses)
- Raju asked for his picture in the portfolio and supplied the photo (A061, A062, `scripts/prepare-portraits.ts`, raw
  file in `raw-assets/me/`). Shown on: the desk (SC02/SC03) as a hologram, the Experience crew record (SC04) and the
  Mission Brief header (`identity.portrait`, `ui/Portrait.tsx`).
- **Not on the final contact card** (Raju: "don't show the image of me" there, after trying a round portrait and a
  waist-up figure). The surname on that card was nearly invisible (inherited text shadow under the gradient): fixed.
- The hologram (`room/Hologram.tsx`, `shaders/faceHologram.ts`, `shaders/projector.ts`), after Raju's written brief:
  cyan projected light with silhouette glow, scan lines and a scan bar, faint flicker, a projector with ring, pulses,
  beam and motes. Rejected before it: a bust facing the camera, the rectangular photo ("like a screen"), a plain
  see-through figure, and a photo frame on the desk. It faces the astronaut, at most 41 degrees off the camera.
  Keep the picture **flat**: a relief that pushed the face forward made it look swollen (Raju, 2026-11-28).
- Courses now have their own card in SC11a (rest 0.66, after Certifications at 0.48; SC11a is 2.25 screens).
- Cost at SC02's busiest frame: 127 draw calls Balanced (budget 150), 78 Low (plan 70; about 73 before this work).

## Done (2026-11-28, floating screens and the ignition button)
- Raju asked for science-fiction air screens (Tony Stark style) at the desk, then in the cockpit. Shared parts in
  `src/chapters/holo/` (panes, geometry, atlas drawing, `HoloPanes.tsx`) with `shaders/holoScreen.ts`; one mesh, one
  draw call per set.
  - Desk (SC02/SC03, `room/holo*.ts`): code, scroll engine, flight-plan radar, two dials, keys of light, a beam.
  - Cockpit (SC04, `cockpit/holoLayout.ts`, `screens.ts`): the crew record and flight plan float over the dash, unfold
    as the astronaut sits and fold away before the close-up (`arrival.ts` `screensOpen`).
- Raju: the move to the ignition button looked bad. New control (`cockpit/Ignition.tsx`, `shaders/ignition.ts`):
  recessed plate, domed button, hinged safety cover, arming rings, IGNITION → LAUNCH label, all from `ignitionAt(t)`;
  angled camera approach, then out through the windscreen.
- **Restyled after Raju's film references** (clear glass, layered HUD, globe): fine-edged glass panes, far and near
  layers (`holo/hud.ts`: rings, hex field, node network, ship blueprint, data window; no words or figures), a globe of
  light over the flight plan (`holo/HoloGlobe.tsx`, from `earth_day_2k`), atlases shared between copies and half size
  on Low (`holo/atlasCache.ts`; far layers are left out on Low).
- **Depth order** (Raju: "the starting screens dominating... blend everything"): each pane has `gain` and `soft`
  (blur). Desk screens are dim and slightly soft; cockpit records stay sharp; everything else steps back. The windscreen
  sill is dimmed so it does not cross the record text.
- **No photo on the Experience card** (Raju, "my image is no need here"). The desk hologram and the Mission Brief still
  show it.
- Draw calls: SC02 t 0.6 113 Balanced / 66 Low; SC04 ≤111 / 64. GPU textures stable over SC02↔SC05 round trips; worst
  entry hitch in SC02–SC04 67 ms (`measure-freezes`).
- Checks: verify 159/159, build OK, Playwright 28 passed, 2 skipped.

## Done (2026-12-08, chair, lift, cabin, loading; not committed yet)
- Raju: body blending into the chair; lift not modern; cockpit floor and sides not high-tech; load properly before.
- Chair: the walk goes wider round the pilot couch, whose leg rest is folded down (`cockpit/arrival.ts`, tested).
- Cabin: the hull arc covered the bottom half and drew only outer faces, so there were no side walls. Now a plated
  barrel vault with ribs and light rails (`cockpit/Hull.tsx`), new wall and deck textures (`room/surfaces.ts`).
- Lift: portal, pocket doors and cab (`room/LiftDoor.tsx`, `liftShape.ts`), centred on the model's doorway; the
  model's rail across the lift car removed (`scripts/optimize-bridge.ts`).
- Loading: SC04 is mounted, compiled and drawn once behind the gate (`primeChapter`, `openingWarm`); the freeze at
  the lift (180-300 ms) is gone. `engine/MergedStatic.tsx` merges static furniture.
- Draw calls in SC04: 116-121 at the cards; 151 Balanced / 104 Low as he steps out of the lift (budget 150, plan 70).
- Checks: verify 164/164, build OK, Playwright 28 passed, 2 skipped.

## Done (2026-12-08, the Spotmies survey outposts in the belt)

- Raju rejected the first version (a grid of six cards on squashed rocks): "worst", "like my projects showcase at another planet, but different and creative".
- Now: in the belt the ship slows to a crawl (`outbound/outboundTime.ts` maps chapter time to the old route) and the camera visits six survey outposts (`outposts.ts`, `Outposts.tsx`): an asteroid with a projector mast and beacon, throwing the site's home page up as a hologram (`shaders/outpostScreen.ts`, atlas `outposts.ktx2`). The card (`OutpostCard.tsx`) sits on the other half of the frame. SC07 is 4.2 screens with seven rest points and a narrow per-chapter dwell (`ChapterMeta.dwell`). Belt rocks are kept out of each outpost and its line of sight.
- Content: `src/content/experience.ts`. Descriptions are the sites' own words; "Worked on and developed it" is all Raju has said about MutinyX, Chamillion, Referral Bazaar and ScaleUp Stories.
- Smoothness (Raju: "no smooth transition"): holds narrowed to 0.04 and SC07 lengthened to 5.4 screens, so each flight between outposts gets ~0.3 screens of scroll; between holds the camera rises and looks down the belt toward the next outpost.
- Launch pad (Raju: "change the structure"): the downloaded hangar (A037) is gone; `ascent/LaunchPad.tsx` builds a plated apron, ribbed pit wall with light bands, grated floor with flame trenches and a deflector cone. Same pit size, so cradles, tower and smoke are unchanged.
- Open: what Raju built on each of those four, and the stack; portrait layout of the outposts (mobile is parked).

## Done (2026-12-08, wheel card stops and the asteroids)
- Raju: "the scroll skips the card before it appears". The wheel now stops on every rest point until the card
  there has fully appeared (the Director marks cards still entering; `pacing.ts` `detent`, `releaseQueued`).
  Scrolls made meanwhile are kept and carry the page on once it is shown; momentum cannot carry it past; one
  gesture passes one card at most; a card under 0.65 screens away is reached in one glide. Keyboard, scrollbar,
  touch and jumps are untouched. The follower now moves at least a whole pixel (sub-pixel steps pinned the page
  a few px short of a stop). Checked in Chrome with simulated wheels: 24/24 cards fully shown.
- ScaleUp Stories left out of the belt (Raju): five outposts, SC07 4.8 screens. It is still in
  `src/content/experience.ts` and the Mission Brief; its page stays unused in the `outposts.ktx2` atlas.
- Asteroids (Raju: "not proper"): the rock shader put a crater in every cell and the shapes had 30-54 dug craters,
  so the rocks read as pale sponges, and a height step at every crater rim aliased into dotted dark rings. Now
  lumps and ridges with scattered, smooth craters, mottled and partly warmer stone, shadowed hollows
  (`Belt.tsx` `createRockMaterial`). Outpost asteroids are larger (r 3.8-4.3) and squashed differently, with the
  projector standing on top; thicker mast.

## Done (2026-12-08, autopilot, scrollbar, SC10/SC12 faults)
- **Autopilot** (Raju: "auto scroll button to move properly at start"): `engine/scroll/autopilot.ts` (pure,
  tested) and `useAutopilot.ts`. It writes the page's scroll on the GSAP ticker: cruise 0.42 vh/s, eased out of
  and into each card, waits until the card has fully appeared, 4 s to read, then on; stops at the end. Any
  wheel, touch, key or click elsewhere hands control back. Buttons: "Autopilot" on the start gate (enters and
  flies; the Begin hand-off tween is skipped) and in the bottom bar (toggle, accent while on). Hidden for reduced
  motion.
- **Eased travel between cards** (Raju: "taking long to move ... ease in/out, not linear"): one flight
  (`engine/scroll/flight.ts`, cubic ease in-out, 0.9 s + 0.55 s per square root of screens, at most 3 s) for
  the autopilot's legs, the bottom bar's ← → and a **Next** button on every card (not the contact card, not
  the world titles; inside `.fit`, so it scales with the card). The autopilot is now ~6 s per card (4 s read).
- **Loading counter 000-100 %** in the gate's bottom-left (`shardRing.ts` `drawCounter`): it is the ring's own
  shown assembly, drawn in the worker in the same frame, so it moves with the ring (bytes of the first scenes'
  files, then the build, then the first smooth frames) and keeps counting while the page is busy. Holds at 100
  for 0.35 s and fades before the title's buttons rise.
- **No scrollbar** on the journey (`html.no-scrollbar`, set by Journey; the Mission Brief keeps its own).
- **SC10 corner fold:** the fall's tunnel wall, inked grey, was still drawn as the camera left the tunnel; it
  now fades with the space sky (`BlackHole` `wallAt`, `spaceSkyAt`).
- **SC12 black blob:** inside the Einstein ring the lens blackened the colour but kept the sample's alpha, so a
  lensed painted cloud was drawn as black paint. Masked pixels now read as the horizon (alpha 1, `lens.ts`).
- `measure-freezes` pauses every 8 notches (an unbroken stream spends its fling budget and stalls) and waits for
  the opening's warm-up. Clean Balanced run: 0.1 s in hitches, Low 0.2 s; other runs 0.7-1.1 s of scattered
  100-150 ms GPU-side hitches, none over 250 ms.

## Done (2026-12-18, scroll sync; not committed yet)
Raju: "one scroll moves several times", "it gets stuck between layers". Measured with a real wheel
(Playwright, steady 8 notches/s and isolated notches) before changing anything:
- Card stops braked every notch near a card (34% of notches moved under 30 px, 33 page stalls of
  150-270 ms) and auto-glided 230-500 px off it. Now the stop only catches a fling (`pacing.ts`
  `noteWheel`, > 0.6 vh in 250 ms); a steady wheel moves 100 px per notch everywhere, cards
  included, and the auto-glide is gone. Spring 0.32 → 0.24 s (settles in 0.9 s, was 1.1-1.3 s).
  Card bands capped at 0.16 screens (`overlays.tsx`).
- Camera whips: `sampleKeys` interpolated the look-at point, which swung past the camera (up to
  700°/notch). It now interpolates yaw, pitch and look distance, and keeps its speed through the
  first and last key (chapter joins no longer brake to a stop).
- Even pace (`src/engine/scroll/pace.ts`): each chapter's scroll is warped so fast camera turns get
  more scroll (cards and chapter ends stay exactly where they were; calm stretches at most 1.3×
  faster). Warps are built in idle time (2-11 ms each).
- SC07's look back over the stern (t 0.03) removed: with the first craft stop it made two half
  turns in a third of a screen.
- After: 0 stalls, p50 96 px/notch, 1 frame over 25 ms (was 10, worst 117 ms); measure-freezes
  Balanced has no hitch over 50 ms. Low: one 50-84 ms frame in SC04 at t 0.48, no shader or upload
  behind it (not the warp; unexplained).
- Left for Raju: SC05's two authored hard cuts (t 0.6, 0.8) still jump in one notch; removing them
  means redesigning the launch shots.
- Same day, second round (Raju, phone too: "it needs to settle and then allows me to scroll", "it
  needs 3 scrolls while the sun comes up", "disturbing me while the cards are placing"). Four
  things made every move wait, none of them new:
  - the fling limit dropped all wheel input after ~1.3 screens of one swipe until a 150 ms pause
    (`burstBudget` now unlimited; a fling still stops on the next card);
  - a card stop held the page until the glide had settled to 3 px, then 450 ms more (now: arrived
    within 40 px, held 120 ms);
  - dwell slowed the picture to a quarter near every card: 6.8 of 35.9 screens ran at under half
    speed (flatness 0.25/0.3 → 0.5 everywhere: half speed at a card, 4.3 screens under half);
  - cards took 0.9 s to assemble after the page stopped (`CARD_IN_S` 0.35, out 0.2), and the
    wheel spring 0.24 → 0.16 s (a notch settles in 0.6 s; ±21 % speed swing at 6 notches/s).
  Long touchpad swipes: 25 stalls (4.5 s) before today → 0, all input arrives.
- Third round (Raju: "it moves like a bike: start, stop, start, stop", from the room on). A fixed
  spring short enough to follow a quick wheel let the page nearly stop between the notches of a
  relaxed one (0.4 s between notches: 19-200 % of the mean speed, 13 near-stops in 12 s). The
  spring's time now follows the gap between notches (`pacing.ts` `RHYTHM`: 1.1 × gap, 0.16-0.55 s;
  0.2 s for a single notch), so the page cruises at the hand's pace: 72-120 % at every pace from
  2 to 5 notches a second, no near-stops; touchpad streams keep the short spring.
- Fourth round (Raju, screenshot of the room: "stuck to move forward, then loading, then moving").
  The page now scrolled evenly, but the camera did not: keyed paths ease into each key and the
  dwell slows the story at cards, so the room's camera stopped dead for ~3 notches round its card
  and the walk to the lift swung 15× in speed. `pace.ts` now evens out camera motion (move and turn,
  each against the chapter's own average) per stretch between cards: the story runs at most 1.5×
  faster where the camera crawls and up to 3× slower through surges and whips. SC10 and SC13 play
  their story on a held camera and allow only 1.2× (`ChapterImpl.paceFastest`). Room: an even
  camera before and after the card (one notch of slowing at the card itself); lift walk 15× → ~4×.
  Raju tests on the dev server (localhost:5173); judge smoothness on `npm run preview`.
- Fifth round (Raju: "stopping and moving, a fraction of a second, milliseconds"). Frame-level
  stutter. Recorder added: `?scrolllog` saves 20 s of wheel events and frames to
  `scroll-log.json` (`src/tools/scrollLog.ts`; analyser was a scratch script). Same wheel, same
  machine: production 0 stalled frames, max frame 34 ms; dev server 3-7 stalled frames, 67-117 ms,
  each at a chapter join (React dev build + StrictMode double mount, and the shader log checks).
  The shader checks are now opt-in in dev (`?shadercheck`); the rest is dev mode itself.
- Sixth round (Raju: "I get the scenes like photos, one appears, it stops, then the next; it
  should flow like a video, like sebastien-lempens.com"). One notch moved a tenth of a screen of
  a 36-screen journey and settled in ~0.6 s. Three wheel feels (`pacing.ts` `FEELS`, `?feel=1|2|3`):
  1 quick (100 px a notch, ~1 s glide), 2 flowing (150 px, ~2.4 s; the default), 3 cinematic
  (200 px, ~3.2 s). Waiting for Raju's pick; then drop the other two or keep the switch.
- **The real cause (from Raju's own `?scrolllog` recording, touchpad, 30 s):** a Windows
  precision touchpad sends wheel events with deltaY 0 (40 in 30 s, mostly where a swipe hands over
  to its momentum). The wheel hook's reversal check (`Math.sign(step) !== Math.sign(lead)`) took
  a 0 for a reversal and stopped the page dead each time. Also, a card stop was set whole, beyond
  the lead, so a swipe raced at up to 240 px a frame and slammed onto the card. Fixed: 0 events are
  ignored, `isReversal` needs a real opposite step, card targets stay within the lead. Replaying
  his recording: 38 speed collapses → 0 (only his own 3 reversals), page travel 2069 → 10743 px.
  Simulated mouse wheels never send 0, which is why every earlier probe looked smooth. Replay
  script: scratch `replay.ts` (dispatches the logged events at their times).

## Remaining tasks, in order
1. Review the line art (ink from depth) in SC10-SC12 with Raju (frames shown 2026-12-08; he asked only for the
   corner fold and the black blob, both fixed).
2. The farm on Low still uses the simplified copy (thin trees and ridges): a better low variant if it matters.
3. Dev-only console warning `glGetProgramiv: Program object expected` after a cold jump into SC11: no JS-side query
   of a deleted program exists, and adding synchronous `getError` probes makes it vanish, so it is a timing quirk
   inside the browser's GL layer. Not seen to affect anything; left as is.
4. Entry hitches: re-measured 2026-12-09 (step 8 row); re-measure after adding models.
5. Texture headroom on Balanced is ~1 MB at SC02-SC04 (253 MB): a 4096×2048 uncompressed RGBA8 texture (32 MB)
   is resident in every chapter. Find its owner before adding any map to the opening chapters.

## Parked until the end (content, mobile)
- Content: Spotmies end date (LinkedIn "Present" vs resume "Jun 2026"); Sports Paramount spelling; Spotmies project
  details (stack, links, what each does); approve availability/learning wording; resume PDF shows his phone number;
  emblem/initials question U13 is closed (no emblem).
- Credits still missing: HelVela II (A024) page and author, launch pad (A037), EVA suit (A039).
- Mobile layouts.
- **In-world text (information in the 3D scenes instead of cards) and the end-to-start story loop**
  (`docs/IN_WORLD_TEXT_PLAN.md`). Tried for SC02 on 2026-12-12 and reverted on Raju's word ("leave
  it, add it to later; if we find a better way we can work on that"). What was tried: (1) a copy
  of the reference (words floating at depths, bio on the floor): rejected as "exact copy"; the
  reference is for the idea, not its layout. (2) The bio as orbit bands of light round the
  hologram Earth, readable from the first frame, plus the tagline stencilled on the lift doors:
  built and checked, then parked. Technical notes for next time: troika-three-text cannot read
  WOFF2, so it needs static WOFF 1 copies of the fonts (`@fontsource/space-grotesk`,
  `@fontsource/inter`); a BatchedText keeps each scene's text to one draw call.
