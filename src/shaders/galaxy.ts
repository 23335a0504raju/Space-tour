import * as THREE from 'three';

/**
 * The galaxy seen whole (REALISM_PLAN step 7): a barred spiral like the Milky Way, our own shader
 * (the film and agency pictures Raju sent are references only). Drawn as the sky, like the black
 * hole (gargantua.ts): a full-screen pass at the far plane, the galaxy a sky object at a fixed
 * direction and distance, so it never parallaxes and costs one pass.
 *
 * Each view ray meets the galaxy's disc plane (units: disc radius 1). There the disc is a pure
 * function of position: an exponential disc of old yellow stars; a bar; two main arms and two
 * fainter spurs on an 18° logarithmic spiral, broken up by noise; blue young stars and pink
 * star-forming knots along the arms; brown dust lanes on the arms' inner edges that dim and redden
 * what is behind them (the bulge too, where the near disc crosses in front of it). The bulge and a
 * faint halo are 3D glows, integrated along the ray in closed form. Output is premultiplied: rgb
 * is light, alpha how much the dust hides the stars behind.
 *   uFade 0..1 the whole galaxy. No clock: it does not move.
 */
const vertex = /* glsl */ `
  varying vec2 vNdc;
  void main() {
    vNdc = position.xy;
    gl_Position = vec4(position.xy, 0.999999, 1.0);
  }
`;

const fragment = (low: boolean) => /* glsl */ `
  precision highp float;
  varying vec2 vNdc;
  uniform mat4 uInvProj;
  uniform mat4 uCamWorld;
  uniform vec3 uDir;
  uniform vec3 uN;
  uniform vec3 uE1;
  uniform float uDist;
  uniform float uFade;

  #define OCTAVES ${low ? 3 : 5}

  float hash2(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 x) {
    vec2 i = floor(x);
    vec2 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
               mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 x) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < OCTAVES; i++) {
      s += a * vnoise(x);
      x = mat2(1.6, 1.2, -1.2, 1.6) * x + 7.1;
      a *= 0.5;
    }
    return s;
  }

  const float PITCH_K = 3.08; // 1 / tan(18°): about one turn per arm, like the Milky Way's

  void main() {
    vec4 vp = uInvProj * vec4(vNdc, 1.0, 1.0);
    vec3 d = normalize(mat3(uCamWorld) * (vp.xyz / vp.w));
    vec3 C = -uDir * uDist;
    vec3 e2 = cross(uN, uE1);

    // closest approach of the ray to the centre (in front of the camera only)
    float tc = max(dot(-C, d), 0.0);
    // bulge and bar glow: an oblate 3D Gaussian (flattened along the axis), integrated along the
    // ray: brightness falls with the ray's distance from the centre in the squashed frame
    vec3 Cs = C + uN * dot(C, uN) * 0.8;
    vec3 ds = normalize(d + uN * dot(d, uN) * 0.8);
    float bs = length(cross(Cs, ds));
    float front = step(0.0, dot(-C, d));
    float bulge = front * (exp(-bs * bs / 0.006) * 2.4 + exp(-bs / 0.09) * 0.55);
    float halo = front * exp(-bs / 0.55) * 0.045;

    vec3 col = vec3(0.0);
    vec3 att = vec3(1.0);
    float denom = dot(d, uN);
    float tp = abs(denom) > 1e-4 ? -dot(C, uN) / denom : -1.0;
    if (tp > 0.0) {
      vec3 p = C + d * tp;
      vec2 q = vec2(dot(p, uE1), dot(p, e2));
      float r = length(q);
      if (r < 1.25) {
        float th = atan(q.y, q.x + 1e-5);
        float rim = 1.0 - smoothstep(0.45, 1.2, r);
        float disc = exp(-r / 0.3) * rim;

        // the bar: an elongated glow, rotated to the arms' roots
        vec2 qb = mat2(0.84, -0.54, 0.54, 0.84) * q;
        float bar = exp(-(qb.x * qb.x) / 0.032 - (qb.y * qb.y) / 0.0042);

        // arms: phase along a log spiral, wobbled by noise so they break into spurs and clumps
        float warp = fbm(q * 2.6) * 1.2 - 0.6;
        float psi = 2.0 * (th - PITCH_K * log(max(r, 0.02))) + warp;
        float arm = pow(0.5 + 0.5 * cos(psi), 4.0);
        // spurs: short feathers off the arms, not whole arms between them
        float minor = pow(0.5 + 0.5 * cos(psi * 1.0 + 2.2), 8.0) * smoothstep(0.5, 0.8, fbm(q * 6.0)) * 0.35;
        float arms = (arm + minor) * smoothstep(0.16, 0.32, r) * rim;
        float clump = 0.45 + 0.9 * fbm(q * 9.0 + 3.0);

        // dust: lanes on the inner (leading) edge of each arm, and mottled dust through the disc
        float lane = pow(0.5 + 0.5 * cos(psi + 0.75), 9.0) + pow(0.5 + 0.5 * cos(psi + 3.89), 12.0) * 0.5;
        float mott = smoothstep(0.35, 0.75, fbm(q * 14.0 + 11.0));
        float dust = (lane * (0.55 + 0.6 * mott) + mott * 0.25) * smoothstep(0.08, 0.22, r) * rim;
        // seen slanted, a slab of dust is thicker along the ray
        dust *= 1.4 / max(abs(denom), 0.35);
        att = exp(-dust * vec3(0.9, 1.15, 1.5));

        // young stars: knots of light along the arms (each a few pixels at this distance)
        // star-forming regions: soft clumps on the arm crests (fine noise aliases into pink specks)
        float knots = smoothstep(0.62, 0.85, fbm(q * 24.0 + 5.0)) * pow(arm, 3.0) * rim;
        float sparkle = pow(hash2(floor(q * 700.0)), 60.0) * arms * rim;

        vec3 old = vec3(1.0, 0.8, 0.58) * (disc * 0.55 + bar * 1.1);
        vec3 young = vec3(0.55, 0.7, 1.0) * arms * clump * exp(-r / 0.4) * 0.9;
        vec3 hii = vec3(1.0, 0.42, 0.58) * knots * 0.55;
        vec3 starsLit = vec3(0.85, 0.9, 1.0) * sparkle * 0.8;
        // a thin disc seen slanted is brighter (more stars along each sight line)
        float slant = 1.0 / max(sqrt(abs(denom)), 0.5);
        col = (old + young + hii + starsLit) * slant * att;
      }
    }
    // the near disc crosses in front of the bulge: its dust dims and reddens it
    vec3 bulgeCol = vec3(1.0, 0.82, 0.55) * bulge;
    col += (tp > 0.0 && tp < tc) ? bulgeCol * att : bulgeCol;
    col += vec3(0.75, 0.78, 0.9) * halo;

    float hide = clamp(1.0 - (att.r + att.g + att.b) / 3.0, 0.0, 0.9);
    vec4 o = vec4(col, hide) * uFade;
    if (any(isnan(o)) || any(isinf(o))) o = vec4(0.0);
    gl_FragColor = o;
    #include <colorspace_fragment>
  }
`;

export function createGalaxyMaterial(low: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInvProj: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix4() },
      uDir: { value: new THREE.Vector3(0, 0, -1) },
      uN: { value: new THREE.Vector3(0, 1, 0) },
      uE1: { value: new THREE.Vector3(1, 0, 0) },
      uDist: { value: 1.5 },
      uFade: { value: 1 },
    },
    vertexShader: vertex,
    fragmentShader: fragment(low),
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}
