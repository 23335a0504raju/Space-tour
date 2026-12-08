/** The lift's measurements and the doors' motion (LiftDoor.tsx), as plain functions for the tests. */
// 2.1 m: the bridge model's ceiling is just above, and it hid the header over a taller door
export const DOOR = { width: 1.1, height: 2.1 } as const;
/** The cab behind the doors: shallow enough to hide the rail at the back of the model's lift. */
export const CAB = { width: 1.18, height: 2.16, depth: 0.98 } as const;

/**
 * One pocket door at `open` (0 shut, 1 gone into the jamb), side -1 left or 1 right: the visible
 * width and its centre, and the part of the doors' shared picture it shows. The leaf is cut at the
 * jamb rather than moved past it, so it never hangs in the air beside the portal.
 */
export function leafAt(open: number, side: -1 | 1) {
  const o = Math.min(1, Math.max(0, open));
  const half = DOOR.width / 2;
  const width = half * (1 - o);
  return {
    width,
    centre: side * (half - width / 2),
    repeat: 0.5 * (1 - o),
    offset: side < 0 ? 0.5 * o : 0.5,
  };
}
