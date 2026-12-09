import * as THREE from 'three';

/**
 * The black hole of REALISM_PLAN step 6, ray-traced per pixel (Raju's Interstellar-style references:
 * a screen-filling, bright disc lensed over and under the dark shadow, warm, one side brighter).
 *
 * Drawn as the sky: a full-screen pass at the far plane, behind every subject, so the ship and the
 * planets are never warped (the old screen-space lens bent the ship too). Each pixel's light path is
 * traced backwards through the hole's field (Schwarzschild, units of the horizon radius Rs = 1):
 * a ray that reaches the horizon is black, a ray that crosses the disc plane picks up its light
 * (several times near the shadow: that is the photon ring and the lensed far side over the top and
 * under the bottom), and a ray that escapes reads the baked Milky Way in its final direction, so the
 * sky round the hole is lensed too. Where a ray is bent by less than a fraction of a degree the pass
 * is transparent and the ordinary sky shows, so it has no edge.
 *
 * The hole is a sky object: it sits in a fixed world direction at a distance (in Rs) the chapter
 * sets as a pure function of scroll (uCamPos), so scrolling back is exact. Only the disc's
 * rotation uses the clock (ambient).
 *   uCamPos camera position in the hole's frame (world axes, Rs): -(hole direction) * distance on the
 *           approach; off that line for the skim over the disc (2026-12-09)
 *   uDetail 0..1 the disc's fine turbulence, for shots close over it (0 keeps the far look)
 *   uPix    radians per pixel, so the fine turbulence stops where a pixel covers it
 *   uLensSky 0..1 whether the bent sky round the hole is drawn (0 over SC12's painted sky: the
 *           painted world is not lensed, only the hole and its disc are drawn over it)
 * The pass writes its coverage into the depth buffer just short of the far plane (1 - 2e-6 * cover;
 * cleared space is 1): the style pass reads it to keep the hole's real colours in a painted world.
 *   uOpen   0..1 disc brightness (ignition)
 *   uFade   0..1 the whole pass (alpha and colour)
 */
/**
 * Disc radii in Rs. The inner edge sits inside the non-spinning limit (3 Rs), as a fast-spinning
 * hole's does, so the lensed far side hugs the shadow (Gargantua's look).
 */
export const DISC = { inner: 2.3, outer: 15 } as const;

const vertex = /* glsl */ `
  varying vec2 vNdc;
  void main() {
    vNdc = position.xy;
    // at the far plane: everything nearer (the ship, planets) is drawn over it by the depth test
    gl_Position = vec4(position.xy, 0.999999, 1.0);
  }
`;

const fragment = (low: boolean) => /* glsl */ `
  precision highp float;
  varying vec2 vNdc;
  uniform mat4 uInvProj;
  uniform mat4 uCamWorld;
  uniform vec3 uN;
  uniform vec3 uE1;
  uniform vec3 uCamPos;
  uniform float uDetail;
  uniform float uPix;
  uniform float uLensSky;
  uniform float uOpen;
  uniform float uFade;
  uniform float uTime;
  uniform mat3 uSkyRot;
  uniform sampler2D uSky;

  // velocity-Verlet march; step length a fraction of r, longer where the field is weak. Checked
  // against a fine reference: every ray resolves within the budget, directions within ~0.2°
  #define STEPS ${low ? 80 : 140}
  #define STEP_K ${low ? '0.16' : '0.1'}
  #define STEP_FAR ${low ? '0.3' : '0.25'}
  const float RIN = ${DISC.inner.toFixed(1)};
  const float ROUT = ${DISC.outer.toFixed(1)};
  #define DETAIL ${low ? 3 : 6}

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float vnoise(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }

  // blackbody-ish ramp, kept warm (Raju's references): deep red-orange → orange → gold → warm white
  vec3 heat(float k) {
    k = clamp(k, 0.0, 1.6);
    vec3 c = mix(vec3(0.55, 0.12, 0.02), vec3(1.0, 0.42, 0.1), smoothstep(0.0, 0.45, k));
    c = mix(c, vec3(1.0, 0.72, 0.36), smoothstep(0.4, 0.85, k));
    c = mix(c, vec3(1.0, 0.92, 0.78), smoothstep(0.85, 1.35, k));
    return c;
  }

  // the disc at plane point q (radius rr), seen along the backward ray v: (rgb emission, opacity)
  vec4 disc(vec3 q, float rr, vec3 v, float s) {
    float edge = smoothstep(RIN * 0.92, RIN * 1.15, rr) * (1.0 - smoothstep(ROUT * 0.45, ROUT, rr));
    if (edge <= 0.0) return vec4(0.0);
    vec3 e2 = cross(uN, uE1);
    float a = atan(dot(q, e2), dot(q, uE1));
    // Keplerian shear: the inside turns faster (ambient, no story meaning)
    float ang = a - uTime * 0.5 * pow(rr / RIN, -1.5);
    vec3 c = vec3(cos(ang) * 1.6, sin(ang) * 1.6, rr * 2.1);
    float n = vnoise(c) * 0.55;
    ${low ? 'n += 0.22;' : 'n += vnoise(c * vec3(2.3, 2.3, 3.7)) * 0.3 + vnoise(c * vec3(5.0, 5.0, 9.0)) * 0.15;'}
    float dens = edge * (0.35 + 1.05 * n);
    float body = dens;
    float nd = 0.0;
    // close over the disc: streaky turbulence along the flow (radially fine, azimuthally long),
    // warped so it billows, each octave dropped where a pixel's footprint on the disc covers it
    if (uDetail > 0.001) {
      // a pixel's footprint on the disc, across the flow (radial) and along it: stretched by
      // 1/cos(incidence) only in the direction the view runs over the plane
      vec3 vd = normalize(v);
      float ci = max(abs(dot(vd, uN)), 0.02);
      vec3 rh = q / rr;
      float w0 = s * uPix;
      float footR = w0 * sqrt(1.0 + pow(dot(rh, vd) / ci, 2.0));
      float footA = w0 * sqrt(1.0 + pow(dot(cross(uN, rh), vd) / ci, 2.0));
      float warp = vnoise(vec3(cos(ang) * rr * 0.9, sin(ang) * rr * 0.9, rr * 2.6 + 3.0)) - 0.5;
      float aw = ang + warp * 0.55 * pow(RIN / rr, 0.5);
      vec2 ring = vec2(cos(aw), sin(aw)) * rr;
      float f = 2.6;
      float amp = 0.55;
      for (int k = 0; k < DETAIL; k++) {
        float keep = (1.0 - smoothstep(0.18, 0.45, footR * f * 3.6)) *
                     (1.0 - smoothstep(0.18, 0.45, footA * f * 0.8));
        vec3 ck = vec3(ring * f * 0.8, rr * f * 3.6 + float(k) * 5.3 + warp * 1.7);
        nd += amp * keep * (vnoise(ck) - 0.5);
        f *= 2.07;
        amp *= 0.62;
      }
      dens *= exp(uDetail * 4.6 * nd);
    }
    // close in, the disc is the whole picture: its light comes up (hot gold-white crests) and its
    // colour is held (the tone curve would grey it)
    float gain = 1.0 + 0.9 * uDetail;
    // relativistic beaming: the side turning toward us is brighter and hotter
    vec3 vel = normalize(cross(uN, q));
    float beta = clamp(sqrt(0.5 / max(rr - 1.0, 0.5)), 0.0, 0.6);
    float gam = inversesqrt(1.0 - beta * beta);
    float dop = 1.0 / (gam * (1.0 - beta * dot(vel, -normalize(v))));
    float grav = sqrt(max(1.0 - 1.0 / rr, 0.0));
    float g = dop * grav;
    // (the turbulence's crests run hotter: white over orange, close in)
    float temp = pow(RIN / rr, 0.95) * mix(1.0, g, 0.75) * 1.1 * (1.0 + uDetail * 1.4 * nd);
    float lum = pow(RIN / rr, 1.9) * mix(1.0, pow(g, 3.0), 0.65);
    vec3 hc = heat(temp);
    hc = mix(hc, hc * hc * 1.25, 0.9 * uDetail);
    vec3 em = hc * lum * dens * 3.8 * gain;
    // opacity follows the smooth body: the turbulence's dark gaps are dark gas, not holes to the sky
    float op = clamp(body * (1.15 - 0.6 * smoothstep(RIN, ROUT, rr)) * (1.0 + 0.6 * uDetail), 0.0, 0.97);
    return vec4(em, op);
  }

  // the baked Milky Way in the ray's final direction. No extra star points: a star drawn with any
  // size in the sky behind is drawn out by the lens into a dash (tried 2026-12-09), and screen
  // derivatives are too coarse to undo it. The photograph's own stars lens smoothly.
  vec3 skyAt(vec3 d) {
    vec3 l = uSkyRot * d;
    float phi = atan(l.z, -l.x);
    float u = fract(phi / 6.2831853);
    float vv = 1.0 - acos(clamp(l.y, -1.0, 1.0)) / 3.1415927;
    return pow(textureLod(uSky, vec2(u, vv), 0.0).rgb, vec3(2.2));
  }

  void main() {
    vec4 vp = uInvProj * vec4(vNdc, 1.0, 1.0);
    vec3 d = normalize(mat3(uCamWorld) * (vp.xyz / vp.w));

    vec3 x = uCamPos;
    vec3 v = d;
    vec3 hv = cross(x, v);
    float h2 = dot(hv, hv);

    vec3 col = vec3(0.0);
    float trans = 1.0;
    bool hole = false;
    // beyond this, outward, the bending still to come is under ~0.3°
    float rmax = max(60.0, length(uCamPos) * 1.2);
    float path = 0.0;
    float r2 = dot(x, x);
    vec3 acc = -1.5 * h2 * x / (r2 * r2 * sqrt(r2));
    for (int i = 0; i < STEPS; i++) {
      float r = sqrt(r2);
      if (r < 1.0) { hole = true; break; }
      if (r > rmax && dot(x, v) > 0.0) break;
      if (trans < 0.01) break;
      float weak = smoothstep(4.0, 20.0, r);
      float dt = r * mix(STEP_K * clamp(r / 4.0, 0.35, 1.0), STEP_FAR, weak);
      vec3 xn = x + v * dt + 0.5 * acc * dt * dt;
      float rn2 = dot(xn, xn);
      vec3 accn = -1.5 * h2 * xn / (rn2 * rn2 * sqrt(rn2));
      vec3 vn = v + 0.5 * (acc + accn) * dt;
      float s0 = dot(x, uN);
      float s1 = dot(xn, uN);
      if (s0 * s1 < 0.0) {
        vec3 q = mix(x, xn, s0 / (s0 - s1));
        float rr = length(q);
        if (rr < ROUT && rr > RIN * 0.9) {
          vec4 e = disc(q, rr, vn, path + dt * s0 / (s0 - s1));
          col += trans * e.rgb * e.a;
          trans *= 1.0 - e.a;
        }
      }
      path += dt;
      x = xn;
      v = vn;
      acc = accn;
      r2 = rn2;
    }
    col *= uOpen;

    // where the light was barely bent, let the ordinary sky (photo and star points) show instead
    vec3 vf = normalize(v);
    float dev = acos(clamp(dot(vf, d), -1.0, 1.0));
    float bent = hole ? 1.0 : smoothstep(0.0015, 0.006, dev) * uLensSky;
    float alpha = max(bent, 1.0 - trans);
    vec3 sky = hole ? vec3(0.0) : skyAt(vf);
    vec3 rgb = col + trans * sky * bent;
    vec4 o = vec4(rgb, alpha) * uFade;
    if (any(isnan(o)) || any(isinf(o))) o = vec4(0.0, 0.0, 0.0, uFade);
    gl_FragColor = o;
    // coverage for the style pass (see above); behind anything nearer the depth test drops it
    gl_FragDepth = 1.0 - 2e-6 * clamp(o.a, 0.0, 1.0);
    #include <colorspace_fragment>
  }
`;

export function createGargantuaMaterial(low: boolean, sky: THREE.Texture) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInvProj: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix4() },
      uN: { value: new THREE.Vector3(0, 1, 0) },
      uE1: { value: new THREE.Vector3(1, 0, 0) },
      uCamPos: { value: new THREE.Vector3(0, 0, 40) },
      uDetail: { value: 0 },
      uPix: { value: 0.001 },
      uLensSky: { value: 1 },
      uOpen: { value: 1 },
      uFade: { value: 1 },
      uTime: { value: 0 },
      uSkyRot: { value: new THREE.Matrix3() },
      uSky: { value: sky },
    },
    vertexShader: vertex,
    fragmentShader: fragment(low),
    transparent: true,
    depthWrite: true,
    depthTest: true,
    // premultiplied: rgb is light, alpha how much of the ordinary sky it replaces
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}
