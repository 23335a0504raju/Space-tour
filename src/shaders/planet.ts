import * as THREE from 'three';

/**
 * One renderer for every planet of the tour (docs/REALISM_PLAN.md step 3). Lit by the Sun alone, like
 * a photograph from a spacecraft:
 * - the map (NASA-based, A065–A074) with relief read from the map itself (bump from its brightness),
 *   so craters and canyons catch the low sun near the terminator;
 * - airless bodies (Moon, Mercury, Pluto) scatter like regolith: a flatter, brighter full disc
 *   (Lommel–Seeliger) instead of a plastic Lambert ball;
 * - planets with air get a soft terminator and a limb of their own colour that brightens toward the
 *   Sun (the halo beyond the limb is a separate shell: createHaloMaterial);
 * - Saturn: the rings' shadow falls on the cloud tops (a ray from the surface to the Sun, through the
 *   ring plane, reads the ring texture's alpha).
 * The night side is black but for a trace of ambient light, so a silhouette still reads.
 * Low tier: no relief taps.
 */

/** The most stack bands a ring can light (SC09's five groups). */
export const MAX_BANDS = 5;

export interface PlanetLook {
  /** Relief strength from the map (0 = none: gas giants). */
  relief: number;
  /** 1 = regolith scattering (airless), 0 = Lambert. */
  regolith: number;
  /** Atmosphere limb colour (linear) and strength (0 = none). */
  atmosphere: readonly [number, number, number];
  atmosphereStrength: number;
  /** How far the light wraps past the terminator (0 = hard, ~0.25 = thick atmosphere). */
  wrap: number;
}

export interface RingShadow {
  map: THREE.Texture;
  /** Inner and outer ring radius, in planet radii. */
  inner: number;
  outer: number;
}

const vertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vObjN;
  varying vec3 vWorldN;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vObjN = normalize(position);
    vWorldN = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

function fragment(lowCost: boolean, ring: boolean) {
  return /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uTexel;
  uniform vec3 uSun;
  uniform float uRelief;
  uniform float uRegolith;
  uniform vec3 uAtmo;
  uniform float uAtmoStrength;
  uniform float uWrap;
  uniform float uAmbient;
  uniform float uExposure;
  ${ring ? 'uniform sampler2D uRing; uniform vec2 uRingRadii; uniform mat3 uWorldToObj;' : ''}
  varying vec2 vUv;
  varying vec3 vObjN;
  varying vec3 vWorldN;
  varying vec3 vWorld;

  float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

  void main() {
    vec3 albedo = texture2D(uMap, vUv).rgb;
    vec3 N = normalize(vWorldN);
    ${
      lowCost
        ? ''
        : /* glsl */ `
    // relief: the map's brightness as a height field, its slope tilts the normal (east / north)
    if (uRelief > 0.0) {
      // taps from a blurrier mip: brightness is only a rough stand-in for height, and texel-level
      // slopes turned every albedo speck into a bump (an embossed, bubbly surface)
      float hE = lum(texture2D(uMap, vUv + vec2(uTexel.x, 0.0), 1.5).rgb);
      float hW = lum(texture2D(uMap, vUv - vec2(uTexel.x, 0.0), 1.5).rgb);
      float hN = lum(texture2D(uMap, vUv + vec2(0.0, uTexel.y), 1.5).rgb);
      float hS = lum(texture2D(uMap, vUv - vec2(0.0, uTexel.y), 1.5).rgb);
      vec3 up = abs(N.y) > 0.999 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
      vec3 east = normalize(cross(up, N));
      vec3 north = cross(N, east);
      N = normalize(N - uRelief * ((hE - hW) * east + (hN - hS) * north) * 3.0);
    }`
    }
    vec3 L = normalize(uSun);
    vec3 V = normalize(cameraPosition - vWorld);
    float mu0 = dot(N, L);
    float mu = max(dot(N, V), 0.0);

    // Lambert with a soft wrap past the terminator (thick air), or regolith scattering (airless)
    float lambert = clamp((mu0 + uWrap) / (1.0 + uWrap), 0.0, 1.0);
    float ls = mu0 > 0.0 ? 2.0 * mu0 / (mu0 + mu + 1e-3) : 0.0;
    float light = mix(lambert, min(ls, 1.6) * 0.62, uRegolith);
    // relief only shades the day side: past the true terminator a tilted bump must not catch light
    // (it sparkled across the night side)
    light *= smoothstep(-uWrap - 0.02, 0.06, dot(normalize(vWorldN), L));
    ${
      ring
        ? /* glsl */ `
    // the rings' shadow: from this point toward the Sun, where does the ray cross the ring plane?
    vec3 P = vObjN;
    vec3 Lo = normalize(uWorldToObj * L);
    if (abs(Lo.y) > 1e-4) {
      float t = -P.y / Lo.y;
      if (t > 0.0) {
        float r = length((P + t * Lo).xz);
        float u = (r - uRingRadii.x) / (uRingRadii.y - uRingRadii.x);
        if (u > 0.0 && u < 1.0) light *= 1.0 - 0.85 * texture2D(uRing, vec2(u, 0.5)).a;
      }
    }`
        : ''
    }
    vec3 col = albedo * (light + uAmbient);

    // atmosphere: the limb glows in the planet's own colour, mostly on the day side
    float rim = pow(1.0 - mu, 3.0);
    float day = smoothstep(-0.25, 0.4, dot(normalize(vWorldN), L));
    col += uAtmo * uAtmoStrength * rim * day;

    gl_FragColor = vec4(col * uExposure, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
}

export function createPlanetMaterial(
  map: THREE.Texture,
  look: PlanetLook,
  lowCost: boolean,
  ring?: RingShadow,
): THREE.ShaderMaterial {
  const img = map.image as { width?: number; height?: number } | undefined;
  const w = img?.width ?? 2048;
  const h = img?.height ?? 1024;
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      // relief taps a little wider than a texel: single-texel slopes are mostly compression noise
      uTexel: { value: new THREE.Vector2(2.5 / w, 2.5 / h) },
      uSun: { value: new THREE.Vector3(1, 0, 0) },
      uRelief: { value: look.relief },
      uRegolith: { value: look.regolith },
      uAtmo: { value: new THREE.Vector3(...look.atmosphere) },
      uAtmoStrength: { value: look.atmosphereStrength },
      uWrap: { value: look.wrap },
      uAmbient: { value: 0.004 },
      uExposure: { value: 1 },
      ...(ring
        ? {
            uRing: { value: ring.map },
            uRingRadii: { value: new THREE.Vector2(ring.inner, ring.outer) },
            uWorldToObj: { value: new THREE.Matrix3() },
          }
        : {}),
    },
    vertexShader: vertex,
    fragmentShader: fragment(lowCost, Boolean(ring)),
  });
}

/**
 * The glow beyond a planet's limb: a slightly larger shell, back faces only, additive. Brightest
 * just outside the limb on the sunlit side, gone a short way out; thin air (Mars, Pluto) gives a
 * thin, faint line, thick air (Venus, the giants) a broader one.
 */
export function createHaloMaterial(
  color: readonly [number, number, number],
  strength: number,
  /** Shell radius ÷ planet radius (the halo's reach). */
  shell: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Vector3(...color) },
      uStrength: { value: strength },
      uSun: { value: new THREE.Vector3(1, 0, 0) },
      uShell: { value: shell },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld; varying vec3 vCentre; varying float vRadius;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vCentre = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vRadius = length(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uStrength; uniform vec3 uSun; uniform float uShell;
      varying vec3 vWorld; varying vec3 vCentre; varying float vRadius;
      void main() {
        // closest approach of the view ray to the centre: the impact parameter, in planet radii
        vec3 ro = cameraPosition;
        vec3 rd = normalize(vWorld - ro);
        vec3 oc = vCentre - ro;
        float tc = dot(oc, rd);
        float b = length(oc - rd * tc) / (vRadius / uShell);
        if (b < 1.0) discard; // in front of the disc: the surface shader draws the limb there
        float h = (b - 1.0) / (uShell - 1.0);
        float glow = exp(-h * 5.0) * (1.0 - h);
        // which side of the planet: lit limb glows, the night limb barely
        vec3 toPoint = normalize((ro + rd * tc) - vCentre);
        float day = smoothstep(-0.35, 0.5, dot(toPoint, normalize(uSun)));
        vec3 col = uColor * uStrength * glow * day;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * Saturn's rings (Uranus's too, faint): the RGBA strip across the ring (inner edge u = 0), lit on
 * the sunlit face and dimmer from the unlit one (light comes through the thinner parts), and in the
 * planet's shadow where the ray to the Sun hits the planet.
 */
export function createRingMaterial(
  map: THREE.Texture,
  inner: number,
  outer: number,
  /** Colour multiplier (linear): Saturn's ring strip is greyer than the rings look in Cassini colour. */
  tint: readonly [number, number, number] = [1, 1, 1],
  /**
   * SC09's stack bands: up to five radial ranges (0 = inner edge, 1 = outer) that light up in their
   * own colour as the card's groups are read (levels in `uniforms.uBand`, written each frame).
   */
  bands: ReadonlyArray<readonly [number, number]> = [],
): THREE.ShaderMaterial {
  const ranges = new Array<number>(MAX_BANDS * 2).fill(-1);
  bands.slice(0, MAX_BANDS).forEach(([a, b], i) => {
    ranges[i * 2] = a;
    ranges[i * 2 + 1] = b;
  });
  return new THREE.ShaderMaterial({
    uniforms: {
      uBand: { value: new Array<number>(MAX_BANDS).fill(0) },
      uBandRange: { value: ranges },
      uTint: { value: new THREE.Vector3(...tint) },
      uRing: { value: map },
      uRadii: { value: new THREE.Vector2(inner, outer) },
      uSun: { value: new THREE.Vector3(1, 0, 0) },
      uExposure: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocal; varying vec3 vWorld; varying vec3 vCentre; varying vec3 vNormal;
      varying float vRadius;
      void main() {
        vLocal = position;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vCentre = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vNormal = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
        // the planet's radius in world units (the ring mesh is built in planet radii)
        vRadius = length(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uRing; uniform vec2 uRadii; uniform vec3 uSun; uniform float uExposure;
      uniform vec3 uTint;
      uniform float uBand[${MAX_BANDS}]; uniform float uBandRange[${MAX_BANDS * 2}];
      const vec3 BAND_TINT[5] = vec3[5](vec3(0.45, 0.8, 1.0), vec3(1.0, 0.78, 0.35),
        vec3(0.78, 0.58, 1.0), vec3(0.45, 1.0, 0.7), vec3(1.0, 0.5, 0.55));
      varying vec3 vLocal; varying vec3 vWorld; varying vec3 vCentre; varying vec3 vNormal;
      varying float vRadius;
      void main() {
        float r = length(vLocal.xy);
        float u = (r - uRadii.x) / (uRadii.y - uRadii.x);
        if (u < 0.0 || u > 1.0) discard;
        vec4 tex = texture2D(uRing, vec2(u, 0.5));
        if (tex.a < 0.01) discard;
        vec3 L = normalize(uSun);
        vec3 V = normalize(cameraPosition - vWorld);
        // seen from the sunlit face: full colour; from the dark face: light leaking through
        float sameSide = step(0.0, dot(vNormal, L) * dot(vNormal, V));
        float lit = mix(0.18 * (1.0 - tex.a) + 0.05, 1.0, sameSide);
        // the planet's shadow: does the ray toward the Sun pass through the planet?
        vec3 oc = vWorld - vCentre;
        float b = dot(oc, L);
        float c = dot(oc, oc) - vRadius * vRadius;
        float disc = b * b - c;
        if (disc > 0.0 && -b - sqrt(disc) > 0.0) lit *= 0.04;
        vec3 col = tex.rgb * uTint * lit;
        // stack bands: a lit band takes its colour, with fine lines at its edges
        float glow = 0.0; float edge = 0.0; vec3 tc = vec3(0.0);
        for (int i = 0; i < ${MAX_BANDS}; i++) {
          float lo = uBandRange[i * 2]; float hi = uBandRange[i * 2 + 1];
          if (lo < 0.0) continue;
          float inBand = step(lo, u) * step(u, hi);
          glow += inBand * uBand[i];
          tc += inBand * uBand[i] * BAND_TINT[i];
          edge += uBand[i] * (smoothstep(0.004, 0.0, abs(u - lo)) + smoothstep(0.004, 0.0, abs(u - hi)));
        }
        // a muted tint: the ring stays a ring (a strong one read as a cartoon rainbow)
        if (glow > 0.001) col = mix(col, (tc / glow) * (0.35 + 0.65 * lit) * 0.85, glow * 0.38);
        col += vec3(0.8, 0.9, 1.0) * edge * 0.35 * tex.a;
        gl_FragColor = vec4(col * uExposure, min(1.0, tex.a + glow * 0.15 * tex.a));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
