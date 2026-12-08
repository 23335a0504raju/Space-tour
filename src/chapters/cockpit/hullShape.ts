/** The cockpit hull's measurements (Hull.tsx) (plain numbers). */
export const HULL = {
  radius: 1.9,
  /** height of the barrel's axis above the deck */
  axis: 1.0,
  /** centre and length along the ship */
  z: -0.1,
  length: 3.4,
  /** structural ribs (z) */
  ribs: [1.05, -0.95, -1.66],
  /** light rails: angles from +x, in the cross-section */
  rails: [Math.PI * 0.2, Math.PI * 0.8],
} as const;

/**
 * The arc of the cross-section, counterclockwise from +x: over the top, down both sides to just
 * below the deck. (It once covered the bottom half, which left the cabin with no walls at all.)
 */
export function hullArc() {
  const below = Math.asin(HULL.axis / HULL.radius) + 0.06;
  return { start: -below, length: Math.PI + 2 * below };
}
