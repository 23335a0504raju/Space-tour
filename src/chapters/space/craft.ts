import type { ShotKey } from '../../engine/camera/shots.ts';

/**
 * The spacecraft the ship passes on the legs Earth → Moon → Mars (Raju, 2026-12-08: "nothing in
 * between, the screen looks blank"; he approved NASA-3D-Resources models, A075–A082, plus Landsat 8,
 * A031). Pure data and maths (unit-tested in craft.test.ts).
 *
 * Each craft sits at a tour distance (`at`, tour units) a little off the flight line (`x`, `y`, local
 * units: + starboard, + up). Its local position follows from the ship's tour distance s exactly as a
 * planet's does (tour.ts): z = -(at - s) × LOCAL_PER_TOUR, so it drifts past the ship at the ship's
 * own speed. At each stop the ship slows right down (`stall`), so the craft come by at a walking pace
 * for about half a screen, and the camera turns to follow them (`stopKeys`). Sizes are real (the
 * HelVela is 60 m long): the ISS 109 m across, Hubble 13 m, the Apollo Lunar Module 9 m.
 */

/** Local units per tour unit (tour.ts LOCAL_PER_TOUR; repeated to keep this module import-free). */
const LOCAL = 100;

/** The NASA models drawn on the legs (keys of nasa/NasaModel.tsx NASA_MODELS). */
export type CraftModel =
  'iss' | 'hubble' | 'landsat8' | 'goes' | 'tdrs' | 'lunarModule' | 'lro' | 'mro' | 'odyssey';

/**
 * The body each craft orbits and its real orbital inclination (degrees): the thin orbit line drawn
 * through each craft (Raju, 2026-12-08: "show orbits around the satellites, very thin lines").
 * Drawn at the craft's tour distance from its host (the tour's compressed scale), tilted by the
 * inclination about the line from the host to the craft.
 */
export const ORBIT: Readonly<
  Record<CraftModel, { host: 'earth' | 'moon' | 'mars'; tilt: number }>
> = {
  iss: { host: 'earth', tilt: 51.6 },
  hubble: { host: 'earth', tilt: 28.5 },
  landsat8: { host: 'earth', tilt: 98.2 },
  goes: { host: 'earth', tilt: 0.1 },
  tdrs: { host: 'earth', tilt: 7 },
  lunarModule: { host: 'moon', tilt: 12 },
  lro: { host: 'moon', tilt: 90 },
  odyssey: { host: 'mars', tilt: 93.2 },
  mro: { host: 'mars', tilt: 92.6 },
};

export interface Craft {
  readonly model: CraftModel;
  /** Longest side, local units (metres beside the 60 m ship). */
  readonly size: number;
  /** Tour distance at which it is abeam of the ship. */
  readonly at: number;
  /** Off the flight line, local units: x + starboard, y + up. */
  readonly x: number;
  readonly y: number;
  /** Its attitude (radians, XYZ). */
  readonly rotation: readonly [number, number, number];
  /** Ambient slow turn about its own y axis (radians per clock second; 0 holds attitude). */
  readonly spin: number;
}

export interface CraftStop {
  /** What it is (for tests and the comments in outbound.ts). */
  readonly name: string;
  /** SC07 route time u at the middle of the stop. */
  readonly u: number;
  /** Half its length in route time. */
  readonly half: number;
  readonly craft: readonly Craft[];
  /** The camera relative to the ship during the stop, and its field of view. */
  readonly eye: readonly [number, number, number];
  readonly fov: number;
}

/**
 * The slow-down at a stop: the ship's tour distance relative to the lead craft at the stop's start,
 * middle and end. In the middle the craft is 30 m ahead of the ship; it comes from 180 m ahead and
 * ends 90 m behind.
 */
export const STALL = [-1.8, -0.3, 0.9] as const;

/** Earth → Moon: the ISS, then Hubble with Landsat 8, then the geostationary ring (GOES, TDRS). */
const ISS_AT = 380;
const LEO_AT = 520;
/** Geostationary orbit: 6.6 Earth radii from Earth's centre (EARTH_UNITS 100). */
const GEO_AT = 660;

/**
 * SC07 route time u at the middle of each stop, in order (the ISS, Hubble, the geostationary pair,
 * the Lunar Module, LRO, Odyssey, MRO). Kept here, import-free, so the chapter's time map
 * (outboundTime.ts) can stop on them: the first five carry the Spotmies sites (outposts.ts).
 */
export const STOP_U = [0.071, 0.146, 0.22, 0.304, 0.415, 0.518, 0.633] as const;

export const CRAFT_STOPS = (moon: number, moonR: number, mars: number, marsR: number) =>
  [
    {
      name: 'International Space Station',
      u: STOP_U[0],
      half: 0.028,
      craft: [
        {
          model: 'iss',
          size: 109,
          at: ISS_AT,
          x: 135,
          y: -36,
          rotation: [0.25, 0.6, 0.1],
          spin: 0,
        },
      ],
      eye: [-38, 22, 70],
      fov: 52,
    },
    {
      name: 'Hubble and Landsat 8',
      u: STOP_U[1],
      half: 0.028,
      craft: [
        {
          model: 'hubble',
          size: 13.2,
          at: LEO_AT,
          x: 30,
          y: 12,
          rotation: [0.2, 0.5, 1.35],
          spin: 0.03,
        },
        {
          model: 'landsat8',
          size: 9,
          at: LEO_AT + 0.8,
          x: 16,
          y: -4,
          rotation: [0.4, 1.9, 0.2],
          spin: 0.02,
        },
      ],
      eye: [14, 22, 40],
      fov: 46,
    },
    {
      name: 'GOES and TDRS (geostationary)',
      u: STOP_U[2],
      half: 0.028,
      craft: [
        { model: 'goes', size: 26, at: GEO_AT, x: 48, y: 6, rotation: [0.1, 2.4, 0.15], spin: 0 },
        {
          model: 'tdrs',
          size: 17.4,
          at: GEO_AT + 0.8,
          x: 38,
          y: -12,
          rotation: [0.3, 0.8, -0.2],
          spin: 0,
        },
      ],
      eye: [-6, 20, 48],
      fov: 48,
    },
    {
      // on the approach, the Moon 13° across behind it
      name: 'Apollo Lunar Module',
      u: STOP_U[3],
      half: 0.025,
      craft: [
        {
          model: 'lunarModule',
          size: 9,
          at: moon - 9 * moonR,
          x: 26,
          y: 6,
          rotation: [0.15, 0.7, -0.1],
          spin: 0.025,
        },
      ],
      eye: [10, 14, 26],
      fov: 44,
    },
    {
      // leaving the Moon, which stays big behind
      name: 'Lunar Reconnaissance Orbiter',
      u: STOP_U[4],
      half: 0.025,
      craft: [
        {
          model: 'lro',
          size: 7,
          at: moon + 9 * moonR,
          x: 24,
          y: 8,
          rotation: [0.2, 2.2, 0.1],
          spin: 0.02,
        },
      ],
      eye: [8, 14, 22],
      fov: 44,
    },
    {
      // on the approach to Mars, Mars 12° across beyond it (MAVEN was approved too, but its model
      // does not survive simplification: 1.7M triangles of loose pieces lost their wings)
      name: 'Mars Odyssey',
      u: STOP_U[5],
      half: 0.025,
      craft: [
        {
          model: 'odyssey',
          size: 7.7,
          at: mars - 9 * marsR,
          x: 18,
          y: 6,
          rotation: [0.2, 2.6, 0.3],
          spin: 0.02,
        },
      ],
      eye: [6, 14, 22],
      fov: 44,
    },
    {
      // past Mars, Mars big behind it
      name: 'Mars Reconnaissance Orbiter',
      u: STOP_U[6],
      half: 0.025,
      craft: [
        {
          model: 'mro',
          size: 13.6,
          at: mars + 9 * marsR,
          x: 30,
          y: 10,
          rotation: [0.2, 1.1, 0.2],
          spin: 0.02,
        },
      ],
      eye: [10, 18, 30],
      fov: 46,
    },
  ] as const satisfies readonly CraftStop[];

/** The tour-distance anchors of one stop (the lead craft's `at` plus STALL). */
export function stall(stop: CraftStop): Array<readonly [number, number]> {
  const at = stop.craft[0]?.at ?? 0;
  return [
    [stop.u - stop.half, at + STALL[0]],
    [stop.u, at + STALL[1]],
    [stop.u + stop.half, at + STALL[2]],
  ];
}

/** A craft's position relative to the ship at tour distance s, local units. */
export function craftFromShip(
  c: Craft,
  s: number,
  out: { set(x: number, y: number, z: number): unknown },
): void {
  out.set(c.x, c.y, -(c.at - s) * LOCAL);
}

/**
 * The camera keys of one stop (relative to the ship): the eye holds still beside the ship while the
 * view follows the lead craft from ahead to abeam; with a pair, it hands over to the second craft
 * halfway (it comes by 80 m after the first). `s` is the ship's tour distance at route time u
 * (tour.ts sc07S). `aim`: the view this far to starboard of the craft (a site's hologram rides
 * beside it, outbound/outposts.ts).
 */
export function stopKeys(stop: CraftStop, s: (u: number) => number, aim = 0): ShotKey[] {
  const lead = stop.craft[0];
  if (!lead) return [];
  const second = stop.craft[1];
  return [-1, -0.5, 0, 0.5, 1].map((k) => {
    const u = stop.u + k * stop.half;
    const c = second && k > 0 ? second : lead;
    const z = -(c.at - s(u)) * LOCAL;
    // past the ship the view stops turning (no looking straight back into the Sun)
    return {
      t: u,
      position: [stop.eye[0], stop.eye[1], stop.eye[2]],
      target: [c.x + aim, c.y, Math.min(z, stop.eye[2] - 30)],
      fov: stop.fov,
    };
  });
}
