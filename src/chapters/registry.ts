import { BEACONS_STOP, OUTPOST_STOPS, SC07_DWELL, SC07_SCREENS } from './outbound/outboundTime.ts';
import { RESTS } from './jupiter/jupiter.ts';
import type { ChapterMeta } from './types.ts';

/**
 * Ordered journey (FINAL_STORYLINE.md + SCROLL_EXPERIENCE_MAP.md).
 * SC01 "Signal" is the pre-scroll HTML shell, so it is not a scroll chapter.
 * Lengths are tuned for pace: about 25 screens in all (was 33.5; UI_SCROLL_AUDIT.md step 1; SC06 +1 on review).
 */
export const chapters: readonly ChapterMeta[] = [
  {
    id: 'sc02-room',
    scene: 'SC02',
    title: 'The Room',
    act: 'origin',
    artStyle: 'realistic',
    screens: 1.2,
    restPoints: [0.6],
    navLabel: 'Origin',
  },
  {
    id: 'sc03-departure',
    scene: 'SC03',
    title: 'Departure',
    seamlessFromPrevious: true, // same room, same camera: the astronaut simply stands up
    act: 'origin',
    artStyle: 'realistic',
    screens: 1.6,
    // no pause: no card here, and time slowing to a quarter read as stuck mid stand-up
    restPoints: [],
  },
  {
    id: 'sc04-crew-record',
    scene: 'SC04',
    title: 'Crew Record',
    act: 'launch',
    artStyle: 'realistic',
    screens: 2.5, // three cards: experience, the work there, education
    restPoints: [0.35, 0.525, 0.7],
    navLabel: 'Crew Record',
    briefAnchor: 'experience',
  },
  {
    id: 'sc05-ascent',
    scene: 'SC05',
    title: 'Ignition & Ascent',
    act: 'launch',
    artStyle: 'realistic',
    screens: 1,
    restPoints: [],
  },
  {
    id: 'sc06-sunrise',
    scene: 'SC06',
    title: 'Orbital Sunrise',
    act: 'launch',
    artStyle: 'realistic',
    screens: 2.6, // the sunrise needs room to breathe (review: it passed in about a second)
    restPoints: [0.7],
    navLabel: 'Strengths',
    briefAnchor: 'strengths',
  },
  {
    id: 'sc07-outbound',
    scene: 'SC07',
    title: 'Outbound',
    act: 'transit',
    artStyle: 'realistic',
    // the cruise past the craft, the Moon and Mars (5.2 screens: the ship slows beside each craft,
    // the first five carrying the Spotmies sites; each planet passes huge beside the ship, one at a
    // time), a short crawl through the belt, the other projects. outboundTime.ts SECTION is laid
    // out on this length.
    screens: SC07_SCREENS,
    restPoints: [...OUTPOST_STOPS, BEACONS_STOP],
    dwell: SC07_DWELL,
    briefAnchor: 'projects',
  },
  {
    id: 'sc08-jupiter',
    scene: 'SC08',
    title: 'Project Installations',
    act: 'transit',
    artStyle: 'realistic',
    screens: 3.4, // four installations, each flight about as long as with three at 2.6
    restPoints: [...RESTS],
    // short holds, as in SC07 (0.28 screens): with the default 0.42-screen holds the flight from
    // one station to the next ran at up to 3× (Raju, 2026-12-12: "moving through planets the scroll
    // is very fast")
    dwell: { width: 0.28 / 3.4, flatness: 0.5 },
    navLabel: 'Projects',
    briefAnchor: 'projects',
  },
  {
    id: 'sc09-saturn',
    scene: 'SC09',
    title: 'Stack Rings',
    act: 'transit',
    artStyle: 'realistic',
    screens: 1.2, // was 1.4 (2026-12-09)
    restPoints: [0.75],
    navLabel: 'Stack',
    briefAnchor: 'stack',
  },
  {
    id: 'sc09b-outer',
    scene: 'SC09-B',
    title: 'The Outer Planets',
    act: 'transit',
    artStyle: 'realistic',
    // Neptune passing beside the ship (REALISM_PLAN step 4c; Uranus and Pluto removed); no card
    screens: 1.3, // was 1.8 (2026-12-09)
    restPoints: [],
  },
  {
    id: 'sc10-crossing',
    scene: 'SC10',
    title: 'The Crossing',
    act: 'beyond',
    artStyle: 'realistic',
    // the black hole (REALISM_PLAN step 6) and the galaxy seen whole beyond it (step 7)
    // was 1.3, then 2.2, then 3.2; +0.4 for the skim over the disc (2026-12-09); +0.7 inside the
    // horizon (2026-12-18). Must equal crossing.ts SCREENS (crossing.test.ts)
    screens: 4.3,
    restPoints: [],
  },
  {
    id: 'sc11a-discipline',
    scene: 'SC11-A',
    title: 'Discipline',
    seamlessFromPrevious: true, // SC10 emerges into this very sky
    act: 'beyond',
    artStyle: 'anime',
    screens: 2.25,
    restPoints: [0.48, 0.66],
    navLabel: 'Beyond',
    briefAnchor: 'certifications',
  },
  {
    id: 'sc11b-proof',
    scene: 'SC11-B',
    title: 'Proof',
    act: 'beyond',
    artStyle: 'anime',
    screens: 1.65,
    restPoints: [0.55],
    briefAnchor: 'achievements',
    optional: true,
  },
  {
    id: 'sc11c-horizon',
    scene: 'SC11-C',
    title: 'Horizon',
    act: 'beyond',
    artStyle: 'anime',
    screens: 1.65,
    restPoints: [0.55],
    briefAnchor: 'direction',
  },
  {
    id: 'sc12-return',
    scene: 'SC12',
    title: 'The Return',
    act: 'beyond',
    artStyle: 'realistic',
    screens: 1,
    restPoints: [],
  },
  {
    id: 'sc13-transmission',
    scene: 'SC13',
    title: 'Final Transmission',
    act: 'homecoming',
    artStyle: 'realistic',
    // the astronaut on the deck, then the lift into open sky to the Moon and the contact card
    screens: 3.2,
    restPoints: [0.9],
    navLabel: 'Contact',
    briefAnchor: 'contact',
  },
];
