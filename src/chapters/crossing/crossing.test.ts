import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createShotState } from '../../engine/camera/shots.ts';
import {
  BEYOND_DZ,
  FALL_AHEAD,
  GALAXY_DIR,
  GALAXY_DIST,
  HOLE_DIR,
  HOLE_N,
  SHIP_GONE,
  T_SKIM,
  T_SKIM_END,
  diveShip,
  holePosAt,
  SCREENS,
  SHIP_END_Z,
  T_GAL,
  T_MOUTH,
  T_TURN,
  beyondShownAt,
  galaxyAt,
  shipY,
  T_HOLD,
  T_IN,
  T_LOOK,
  T_OUT,
  T_SPECK,
  TRAVEL,
  TUNNEL,
  backdropAt,
  crossingShot,
  emptySkyAt,
  holeDistAt,
  holeFadeAt,
  shipShownAt,
  shipZ,
  spaceSkyAt,
  starPointsAt,
  styleAt,
  tunnelU,
  T_HORIZON,
  HORIZON_OUT,
  H_SHIP_IN,
  H_SHIP_OUT,
  horizonH,
  horizonRadiusAt,
  horizonRevealAt,
  horizonShip,
  horizonShownAt,
  deepSkyAt,
} from './crossing.ts';
import { chapters } from '../registry.ts';

describe('SC10 crossing', () => {
  it('runs its phases in order, the tunnel time monotone, the ship ending where SC11a starts', () => {
    expect(
      0 < T_LOOK &&
        T_LOOK < T_HOLD &&
        T_HOLD < T_SPECK &&
        T_SPECK < T_IN &&
        T_IN < T_MOUTH &&
        T_MOUTH < T_GAL &&
        T_GAL < T_TURN &&
        T_TURN < T_OUT,
    ).toBe(true);
    let prev = -1;
    for (let t = 0; t <= 1.0001; t += 0.002) {
      const u = tunnelU(t);
      expect(u).toBeGreaterThanOrEqual(prev);
      prev = u;
    }
    expect(tunnelU(0)).toBe(0);
    expect(shipZ(1)).toBeCloseTo(SHIP_END_Z, 6);
    expect(shipY(1)).toBe(0);
    // the painted world moved down the line with the ship: the end picture is the old one
    expect(SHIP_END_Z - BEYOND_DZ).toBeCloseTo(-TRAVEL, 6);
  });

  it('the ship never jumps after the fall and ends at the speed of SC11a (98 units a screen)', () => {
    // (inside the fall the camera first catches up with the ship: from then on it flies forward)
    const from = T_IN + 0.06;
    let prevZ = shipZ(from);
    let prevY = shipY(from);
    for (let t = from; t <= 1; t += 0.001) {
      expect(Math.abs(shipZ(t) - prevZ)).toBeLessThan(5);
      expect(Math.abs(shipY(t) - prevY)).toBeLessThan(1);
      expect(shipZ(t)).toBeLessThanOrEqual(prevZ + 1e-9);
      prevZ = shipZ(t);
      prevY = shipY(t);
    }
    const perT = (shipZ(0.995) - shipZ(1)) / 0.005;
    expect(perT / SCREENS).toBeGreaterThan(60);
    expect(perT / SCREENS).toBeLessThan(140);
  });

  it('the galaxy and the painted world come and go only out of shot', () => {
    const s = createShotState();
    const look = new THREE.Vector3();
    const toward = (dir: THREE.Vector3) =>
      (Math.acos(look.copy(s.target).sub(s.position).normalize().dot(dir)) * 180) / Math.PI;
    // the galaxy's whole disc is within ~42° of its centre; the camera's half view is under 34°
    // vertically, so the galaxy is out of shot while the camera looks more than ~76° away
    // it comes in while the camera is inside the fall, whose walls hide all but the mouth
    crossingShot(T_IN, s);
    expect(s.position.z).toBeLessThan(TUNNEL.start);
    expect(s.position.z).toBeGreaterThan(TUNNEL.end);
    // it goes while out of shot: it lies above the view, ~33° from its centre to its rim, so the
    // frame's top edge (half the vertical view above the centre) must be further than that
    const rim = (Math.asin(1 / GALAXY_DIST) * 180) / Math.PI;
    for (let t = 0.8; t <= 1; t += 0.002) {
      const g = galaxyAt(t);
      if (g > 0 && g < 1) {
        crossingShot(t, s);
        expect(toward(GALAXY_DIR) - s.fov / 2).toBeGreaterThan(rim);
      }
    }
    expect(galaxyAt(1)).toBe(0);
    // the hold looks up at it whole: its centre high in a 64° view, its lower rim in shot
    crossingShot((T_GAL + T_TURN) / 2, s);
    expect(toward(GALAXY_DIR)).toBeLessThan(16);
    // while the painted world appears, the camera looks up, well above the cloud tops
    crossingShot(T_GAL - 0.02, s);
    const pitch = Math.asin(look.copy(s.target).sub(s.position).normalize().y);
    expect((pitch * 180) / Math.PI).toBeGreaterThan(40);
    expect(beyondShownAt(T_GAL - 0.021)).toBe(false);
  });

  it('the hole closes in monotonically and is all black by the time the horizon beat takes over', () => {
    let prev = Infinity;
    for (let t = 0; t < T_IN; t += 0.002) {
      const d = holeDistAt(t);
      expect(d).toBeLessThanOrEqual(prev + 1e-9);
      prev = d;
    }
    // the camera reaches the horizon (every ray falls in) before the pass hands over
    expect(holeDistAt(T_HORIZON - 0.005)).toBeLessThanOrEqual(1.0001);
    expect(holeFadeAt(T_HORIZON - 0.001)).toBe(1);
    expect(holeFadeAt(T_HORIZON)).toBe(0);
    expect(deepSkyAt(T_HORIZON)).toBe(0);
    // screen-filling for the ship's fall: the disc (15 Rs) spans most of a 40° view at ~20 Rs
    expect(holeDistAt(T_HOLD)).toBeGreaterThan(15);
    expect(holeDistAt(T_HOLD)).toBeLessThan(24);
  });

  it('the ship falls away from the holding camera and is a speck when it is lost', () => {
    const cam = createShotState();
    crossingShot(T_HOLD, cam);
    const near = cam.position.z - shipZ(T_HOLD);
    crossingShot(T_SPECK, cam);
    const far = cam.position.z - shipZ(T_SPECK);
    expect(near).toBeGreaterThan(30);
    expect(near).toBeLessThan(80);
    expect(far).toBeGreaterThan(FALL_AHEAD);
    // within the far plane (2 km)
    expect(far).toBeLessThan(1900);
    // seen from behind (12.6 m across) at a 40° field on a 900 px tall view: about 15 px or less
    const px = (12.6 / far) * (900 / 2 / Math.tan((cam.fov * Math.PI) / 360));
    expect(px).toBeLessThan(16);
    // falling ever faster: monotone, accelerating away
    let prev = shipZ(T_HOLD);
    for (let t = T_HOLD; t <= T_SPECK; t += 0.005) {
      expect(shipZ(t)).toBeLessThanOrEqual(prev);
      prev = shipZ(t);
    }
    expect(shipShownAt(T_SPECK + 0.01)).toBe(true);
    expect(shipShownAt(SHIP_GONE + 0.005)).toBe(false);
    expect(shipShownAt(T_IN)).toBe(true);
  });

  it('the dive leaves the line to the hole only after the hold, and skims low over the disc', () => {
    const p = new THREE.Vector3();
    for (let t = 0; t <= T_SPECK; t += 0.005) {
      holePosAt(t, p);
      expect(p.clone().normalize().dot(HOLE_DIR)).toBeCloseTo(-1, 9);
    }
    for (let t = T_SKIM; t <= T_SKIM_END; t += 0.002) {
      holePosAt(t, p);
      const h = p.dot(HOLE_N);
      // above the disc, below a third of a horizon radius, outside the inner edge's glare
      expect(h).toBeGreaterThan(0.1);
      expect(h).toBeLessThan(0.4);
      expect(p.length()).toBeGreaterThan(4.5);
      expect(p.length()).toBeLessThan(7);
    }
  });

  it('in the dive the ship leads: a speck in the middle of the frame, never jumping', () => {
    const cam = createShotState();
    const pos = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const prev = new THREE.Vector3(0, 0, shipZ(T_SPECK));
    for (let t = T_SPECK + 0.0005; t < SHIP_GONE; t += 0.0005) {
      expect(diveShip(t, pos, q)).toBe(true);
      crossingShot(t, cam);
      const to = pos.clone().sub(cam.position);
      const look = cam.target.clone().sub(cam.position).normalize();
      expect((to.angleTo(look) * 180) / Math.PI).toBeLessThan(1);
      expect(to.length()).toBeGreaterThan(900);
      expect(pos.distanceTo(prev)).toBeLessThan(40);
      prev.copy(pos);
    }
    expect(diveShip(T_IN, pos, q)).toBe(false);
  });

  it('the star points (unlensed) are out while the hole fills the view', () => {
    expect(starPointsAt(0)).toBe(1);
    for (let t = 0.24; t < T_IN; t += 0.01) expect(starPointsAt(t)).toBe(0);
  });

  it('the art style is realistic until the fall and cel colour after the tunnel', () => {
    expect(styleAt(0)).toBe(0);
    expect(styleAt(T_IN)).toBe(0);
    expect(styleAt(1)).toBeCloseTo(2, 6);
    expect(styleAt(T_OUT)).toBeCloseTo(2, 6);
  });

  it('the camera leaves the tunnel through its mouth, never through the wall', () => {
    const s = createShotState();
    for (let t = T_IN; t <= T_MOUTH; t += 0.002) {
      crossingShot(t, s);
      const inside = s.position.z < TUNNEL.start && s.position.z > TUNNEL.end;
      if (inside) expect(Math.hypot(s.position.x, s.position.y)).toBeLessThan(TUNNEL.radius * 0.9);
    }
    crossingShot(T_OUT, s);
    expect(s.position.z).toBeLessThan(TUNNEL.end);
  });

  it('the camera never jumps between the phases', () => {
    const a = createShotState();
    const b = createShotState();
    for (const t of [T_LOOK, T_SPECK, T_IN]) {
      crossingShot(t - 1e-6, a);
      crossingShot(t + 1e-6, b);
      expect(a.position.distanceTo(b.position)).toBeLessThan(0.01);
      expect(Math.abs(a.fov - b.fov)).toBeLessThan(0.01);
    }
  });

  it('the stars are gone before the sky is painted', () => {
    expect(spaceSkyAt(T_IN)).toBe(1);
    expect(spaceSkyAt(T_OUT)).toBe(0);
  });

  it('dark pixels stay open space until the sky is left empty, then become drawn things', () => {
    expect(backdropAt(0)).toBe(1);
    expect(backdropAt(T_OUT)).toBe(1);
    expect(backdropAt(1)).toBe(0);
    for (let t = 0; t <= 1; t += 0.005) if (backdropAt(t) < 1) expect(emptySkyAt(t)).toBe(true);
    expect(emptySkyAt(T_OUT - 0.01)).toBe(false);
  });

  it('the blend is monotonic and passes through line art (1) on the way', () => {
    let prev = -1;
    let sawLine = false;
    for (let t = 0; t <= 1; t += 0.005) {
      const s = styleAt(t);
      expect(s).toBeGreaterThanOrEqual(prev);
      prev = s;
      if (Math.abs(s - 1) < 0.02) sawLine = true;
    }
    expect(sawLine).toBe(true);
  });

  it('inside the horizon: black at both ends, the circle shrinking, the camera continuous', () => {
    expect(chapters.find((c) => c.id === 'sc10-crossing')?.screens).toBe(SCREENS);
    expect(T_SPECK < T_HORIZON && T_HORIZON < T_IN).toBe(true);
    expect(horizonShownAt(T_HORIZON - 1e-4)).toBe(false);
    expect(horizonShownAt(T_HORIZON)).toBe(true);
    expect(horizonShownAt(T_IN)).toBe(false);
    // it opens from the crossing's black (the camera faces the singularity: nothing lit) and goes
    // back to black before the fall reveals its own light
    expect(horizonRevealAt(T_IN - 1e-6)).toBeLessThan(0.001);
    let prev = Infinity;
    for (let t = T_HORIZON; t < T_IN; t += 0.001) {
      const r = horizonRadiusAt(t);
      expect(r).toBeLessThanOrEqual(prev + 1e-9);
      prev = r;
    }
    // the camera does not jump into or out of the beat
    const a = createShotState();
    const b = createShotState();
    for (const edge of [T_HORIZON, T_IN]) {
      crossingShot(edge - 1e-6, a);
      crossingShot(edge + 1e-6, b);
      expect(a.position.distanceTo(b.position)).toBeLessThan(0.05);
      const da = a.target.clone().sub(a.position).normalize();
      const db = b.target.clone().sub(b.position).normalize();
      expect(da.dot(db)).toBeGreaterThan(0.9999);
      expect(Math.abs(a.fov - b.fov)).toBeLessThan(0.1);
    }
    // at the crossing it looks straight at the singularity, away from the circle
    crossingShot(T_HORIZON, a);
    expect(a.target.clone().sub(a.position).normalize().dot(HORIZON_OUT)).toBeLessThan(-0.999);
  });

  it('inside the horizon the ship appears and goes only out of shot, and is in shot in the hold', () => {
    const s = createShotState();
    const pos = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const offAxis = (t: number) => {
      crossingShot(t, s);
      horizonShip(t, pos, q);
      const look = s.target.clone().sub(s.position).normalize();
      return (Math.acos(look.dot(pos.clone().sub(s.position).normalize())) * 180) / Math.PI;
    };
    const tOf = (h: number) => T_HORIZON + h * (T_IN - T_HORIZON);
    // a 16:10 frame's half diagonal is under 46° at these fields of view
    expect(offAxis(tOf(H_SHIP_IN))).toBeGreaterThan(55);
    expect(offAxis(tOf(H_SHIP_OUT))).toBeGreaterThan(55);
    expect(shipShownAt(tOf(H_SHIP_IN) - 1e-4)).toBe(false);
    expect(shipShownAt(tOf(0.6))).toBe(true);
    expect(shipShownAt(tOf(H_SHIP_OUT) + 1e-4)).toBe(false);
    // low in the frame (under the circle, crossing its ring), well inside a 48° view
    expect(offAxis(tOf(0.6))).toBeLessThan(18);
    // and it is the horizon's ship, not the dive's speck on the look axis
    expect(diveShip(tOf(0.6), pos, q)).toBe(false);
    expect(horizonH(tOf(0.6))).toBeCloseTo(0.6, 6);
  });

  it('is path independent (reverse scrolling is exact)', () => {
    const a = createShotState();
    const b = createShotState();
    crossingShot(0.5, a);
    crossingShot(0.9, b);
    crossingShot(0.5, b);
    expect(b.position.toArray()).toEqual(a.position.toArray());
    expect(holeDistAt(0.6)).toBe(holeDistAt(0.6));
  });
});
