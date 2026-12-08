# Realism plan: the real solar system tour (started 2026-12-08)

Raju's brief (2026-12-08): the site looks like a fictional 3D site. Planets sit too close together and
pass one after another too quickly; they don't read as real planets. Make the flight realistic:
NASA-based planet maps, real order, real size relations, long distances, long-lens camera shots, the
ship small beside huge planets. After Pluto comes a black hole big enough to fill the screen (look of
his reference stills), the ship shrinking to a speck as it falls in, then the Milky Way.

Reference for camera and smoothness: sebastien-lempens.com (studied 2026-12-08: soft virtual scroll,
eased 1.2 % per frame; cinematic black bars; almost no UI during the story; text placed in the 3D scene).

## Decisions (Raju, 2026-12-08)
- The planet tour **replaces SC07–SC10** (Outbound, Jupiter, Saturn, Crossing). Cards stay on their
  planets. After the Milky Way, SC11 (anime worlds), SC12 and SC13 (Moon contact card) stay as they are.
- Mercury and Venus are a **look-back at launch**: small, near the Sun, behind the ship as it leaves Earth.
- The black hole and galaxy **match the look** of his references with our own shader. The film stills and
  the Andromeda photo are references only; they are not shipped (not free to use). The TikTok Pluto and
  Venus images are processed photos of a disc, not maps: references for colour only.

## Order of the flight
Earth (launch) · look back: Sun, Mercury, Venus · Moon · Mars · asteroid belt (five outposts) ·
Jupiter (project cards) · Saturn (skills) · Uranus · Neptune · Pluto · black hole · Milky Way · SC11a.

## Shot grammar (every planet)
1. **Approach:** the next planet small ahead, on a long lens (narrow field of view); it grows slowly.
2. **Pass:** the planet fills most of the frame beside the ship; the ship is small in the foreground.
   This is where a card can be read.
3. **Leave:** the planet stays huge behind (look-back framing) while the next one appears small ahead.
Only one planet dominates the screen at a time. Sizes keep their real ratios (Jupiter 11× Earth, Pluto
0.19× Earth); distances are compressed for scroll but long enough that planets never crowd together.

## How we work (Raju, 2026-12-08)
One step at a time, in order. Finish a step, show Raju the frames, and **stay on that step until he
approves it**. Never start the next step, or mix work from several steps, before his go-ahead.
Reference for camera movement, colour blending, travel and visual effects: sebastien-lempens.com
(three.js / React Three Fiber). Use the full three.js toolset for a real 3D space experience.

## Steps (in order; each ends with frames, verify, build, Playwright, then waits for approval)
| # | Step | Status |
|---|------|--------|
| 0 | **Clean story screen:** once the mission starts, no icons or bars; one menu icon top-right opens a side drawer (section links, flight plan, autopilot, graphics, Resume, Mission Brief). `src/ui/StoryMenu.tsx`. | **approved 2026-12-08** |
| 1 | **Space set-up:** the sky is a photograph (Solar System Scope 8K Milky Way, CC BY 4.0, A064, UASTC) re-projected onto the flight's galaxy frame (`DeepSky.tsx`); small pale stars; the Sun recoloured after NASA SDO (bright orange, gold limb and halo) and twice as big in SC06; launch clouds with billows and moonlit relief (`atmosphere.ts`); the tour's scale table (`src/chapters/space/scale.ts`, tested). Raju added the Sun size and realistic sky and clouds on 2026-12-08. | **approved 2026-12-08** |
| 2 | **Planet maps:** `public/assets/textures/planet_*.ktx2` (A065–A074, `npm run assets:nasa`): Moon, Mars, Jupiter, Saturn at 4K (top-quality ETC1S, 0.5–1.8 MB; UASTC was 9 MB and looked the same) + 2K for Low; Mercury, Venus 2K; Uranus, Neptune 2K UASTC (smooth gradients); Saturn's ring strip RGBA; Pluto from NASA's New Horizons map (PIA20658), its unimaged south filled and the map coloured (`preparePluto`). Step 4 orders them in the preload. | **approved 2026-12-08** |
| 3 | **One planet renderer:** `src/shaders/planet.ts` (map + relief from its brightness taken from a blurred mip, regolith scattering for airless bodies, soft terminator for thick air, limb in the planet's colour, Saturn's ring shadow on the clouds), `createHaloMaterial` (glow beyond the limb; Pluto's blue haze), `createRingMaterial` (lit / unlit face, the planet's shadow; Saturn tinted tan, Uranus's faint drawn rings); per-planet look and real axial tilt in `src/chapters/space/planets.ts` (`createPlanet`). Review: `node scripts/preview-planets.ts [--low] [planet …]` → `spike-results/planets/sheet.png` (dev page `tools/planet-preview.html`). | **approved 2026-12-08** |
| 3b | **Smooth start and flight:** the scroll glides (pacing.ts: ease 0.04, ~50 % in 0.28 s, ~90 % in 0.95 s; lead 0.7 vh, top speed ~1.7 screens/s). Tried and reverted on Raju's word (2026-12-08): a calmer, soft-edged start-gate opening (he wants the original burn opening kept) and letterbox bars ("no need"). | built, awaiting approval |
| 4a | **Tour, Earth → Moon → Mars → belt (SC07):** the tour in space (`src/chapters/space/tour.ts`, tested): bodies at tour distances, a little off the flight line on the sunlit (port) side, drawn in scaled space (true on-screen size at any distance); the ship's tour distance a monotone cubic in log distance that slows right down around each pass; `TourPlanets.tsx` draws them (planet shader, Earth's own). SC07: 7 screens, the cruise 45 % of it; camera arcs per planet: approach on a long lens, the ship small in front of the planet abeam, the look back at its crescent; the belt and outposts drawn only once the ship is there. | **approved 2026-12-08** |
| 4b | **Tour, Jupiter and Saturn (SC08, SC09):** the tour's Jupiter (SC07's end and SC08: the ship parks with it ahead-left behind the stations; their orbits recentred on it) and Saturn (SC09: in its own ring plane, so the rings are a line as the ship arrives, then open as the ship climbs 1.6 R; the five stack bands light on the real rings, muted). Raju's notes on 4a, applied to the whole tour: planets bigger (passes at 1.7–1.75 R: ~35° across) and the gaps filled (`between.ts`): dust streaming past with the tour distance, distant planets as points in their colour, two comets with tails away from the Sun; only the next destination (and the last two left) drawn as a disc, so no far planet shows beside a near one. Pushed as d327913 on Raju's word. Then (his note on the cruise frame: "what are these lights, not nice, still looks blank"): the sky stretched like an astrophotograph (asinh, black point kept) so the Milky Way's star clouds show; the planets moved to the starboard side, in front of the galactic core, with the Sun behind-left (LIGHT_07) so they stay lit on the side facing the ship (cameras and Saturn mirrored); comets redrawn (soft green coma, curved dust fan, thin blue ion tail) and drawn only when near; distant planets as small solid points. Then the comets read as a searchlight beam and were removed; Mars comes sooner after the Moon (pass at 0.42). Pushed as f01b0b7. | **approved 2026-12-08** |
| 4c | **Tour, the outer planets:** a new chapter `sc09b-outer` (The Outer Planets, 4.2 screens, no card) between SC09 and SC10: Uranus (on its side, faint dark rings), Neptune, Pluto (its imaged hemisphere with the heart turned to the ship, north tipped away) each pass huge on the starboard side; it opens on SC09's last picture and ends on SC10's first, the black hole a small ring ahead. SC10's old look back (the whole system with orbit lines) and everything only it used are gone: `SolarSystem.tsx`, `solarSystem.ts`, `shaders/saturn.ts`, the old Venus/Uranus/Neptune/Jupiter/Mars maps (A051–A053, A026 and the Viking Mars, marked removed). Pushed as d4d5608. | **approved 2026-12-08** |
| 4d | **Craft on the legs Earth → Moon → Mars (SC07):** NASA-3D-Resources models (A075–A082, public domain, approved by Raju 2026-12-08) placed in tour space (`src/chapters/space/craft.ts`, `TourCraft.tsx`, tested): the ISS; Hubble with Landsat 8; GOES and TDRS at geostationary distance; the Apollo Lunar Module before the Moon; LRO after it; Mars Odyssey before Mars; MRO after it. The ship slows beside each (a stall in `SC07_ANCHORS`) and the camera follows the craft past; SC07 is 9.5 screens (cruise 5.65). MAVEN was approved but dropped: its 1.7M-triangle model loses its wings at any shippable size. Pipeline fixes in `optimize-nasa-models.ts`: palette UVs were being stripped (every palette part one colour), animated nodes never joined (Lunar Module 142 draw calls → 4). | built, awaiting approval |
| 4e | **One notch leaves a card** (Raju, 2026-12-08: "sticky, takes 2-3 scrolls to move on"): leaving a card, one wheel gesture carries the page past the edge of the card's readable band (`pacing.ts` `CardExit`, `Journey.tsx` `leaveCard`), never past the next card; the card stop on arrival is unchanged. Measured (1440×900, 100 px notches): Introduction 3 → 1, Education 2 → 1, More projects 2 → 1, Experience and Spotmies 1 → 1. | built, awaiting approval |
| 4f | **Orbits and the belt's arrival** (Raju, 2026-12-08): each craft has a faint one-pixel orbit ring round its host through it, at its real inclination (`shaders/orbitLine.ts`, `craft.ts` `ORBIT`); the belt flies in from 1.6 km ahead instead of appearing round the ship (`outbound.ts` `beltApproach`). | built, awaiting approval |
| 4g | **Shorter end of the tour, the look back restored** (Raju, 2026-12-08: "distance between planets is a bit large", "last planets feel empty", "the solar planet view before the black hole is missing"): `sc09b-outer` shows only Neptune (Uranus and Pluto removed), 4.2 → 1.8 screens; SC10's look back at the Sun, the eight planets and their orbit lines is back (`crossing/SolarSystem.tsx`, `solarSystem.ts`), drawn with the tour's planet maps (`space/planets.ts`). | built, awaiting approval |
| 4h | **The Spotmies sites move to the craft** (Raju, 2026-12-08: "at start during satellites show the works that are showing in asteroids; remove them from there"): each site's hologram rides beside one of the first five craft (ISS, Hubble, GOES/TDRS, Lunar Module, LRO), the card on the left, the camera aimed so craft and hologram share the right (`outbound/outposts.ts`, `Outposts.tsx`); the belt is a 1.22-screen fly-through with no outposts; SC07 9.5 → 7.85 screens. | built, awaiting approval |
| 5 | **Cards back on their planets:** the Spotmies sites ride beside the first five craft (4h). Jupiter (SC08): kept as it was (Raju, 2026-12-09: "at Jupiter the previous project show is fine"; a reframing against the planet's disc with thin orbit lines was tried and reverted); Landsat 8, Voyager and Juno re-run through the fixed pipeline came out byte-identical (they never had the palette bug; Landsat only reads grey in SC08's light). Saturn (SC09): the rest shot widened and aimed left, so the planet and its rings sit right of the card. 2026-12-09 (Raju: "moving from planet to planet takes a little more distance"; "mention properly they are projects worked on at Spotmies"): SC07 7.85 → 6.75 screens (cruise 5.2, belt 0.85, run out 0.7), SC08 3 → 2.6, SC09 1.4 → 1.2, the outer planets 1.8 → 1.3; the first site card opens with "Projects I worked on at Spotmies LLP" and every site card's kicker names the company. | built, awaiting approval |
| 6 | **Black hole:** screen-filling, bright disc lensed over and under the dark shadow, warm palette, one side brighter; the camera pulls back as the ship falls so it shrinks to a speck before it reaches the disc. | todo |
| 7 | **Milky Way:** emerge from the black hole to see the galaxy whole (shader or ESA/ESO imagery, free licence), then hand off to SC11a. | todo |
| 8 | **Performance and warm-up:** (found 2026-12-08: 0.9 s of hitches over the journey, was 0.1 s; six 67–100 ms frames in SC04 as a large texture arrives through the KTX2 worker, most likely the 4K sky source: try it without mipmaps, or load it earlier) Low tier, entry freezes (`measure-freezes`), texture memory with the new 4K maps. | todo |
| 9 | **Cinematic extras** (proposed): scroll hint by the cursor. Letterbox bars: declined by Raju (2026-12-08). | not started |

## Notes
- Removed by step 4: the SC07 cruise path, SC08/SC09 set pieces and the SC10 look-back are replaced.
  Keep their useful parts (Sun shader `src/shaders/sun.ts`, lens `src/shaders/lens.ts`, outposts, rocks).
- The uncommitted batch from 2026-12-08 (autopilot, loading counter, SC10/SC12 fixes) is still waiting for
  "push it"; the autopilot and card stops must keep working on the new tour.
