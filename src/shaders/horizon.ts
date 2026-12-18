import * as THREE from 'three';

/**
 * Inside the horizon (SC10, the first beat after the black hole; Raju, 2026-12-18: "after getting
 * into the black hole the next clips are missing"). A full-screen sky pass, like the hole and the
 * galaxy: per-pixel view direction, nothing faceted, drawn at the far plane so the ship is in front.
 *
 * What an infalling observer sees, drawn for the screen rather than computed: the whole outside
 * universe crowded into one bright circle behind (uOut, angular radius uRadius), the Milky Way
 * squeezed and shifted blue-white inside it, the disc's light a gold ring hugging its rim, the
 * shadow a thin dark band at the edge. Everywhere else is dark, crossed by streamers of the disc's
 * gas spiralling in toward the singularity ahead (-uOut): gold by the opening, red and fading deeper.
 * As the circle shrinks its light concentrates, so it brightens toward a single point.
 *
 *   uOut     world direction to the circle's centre (back out the way the ship came in)
 *   uRadius  the circle's angular radius (radians), a pure function of scroll
 *   uBoost   brightness of the squeezed sky (rises as the circle shrinks)
 *   uGas     0..1 the streamers (they fade in from the black of the crossing and out at the end)
 *   uReveal  0..1 the whole pass (black at 0: it is opaque, the void is black)
 *   uSpin    story turn of the streamers (pure function of scroll; uTime adds the ambient flow)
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
  uniform vec3 uOut;
  uniform vec3 uSide;
  uniform float uRadius;
  uniform float uBoost;
  uniform float uGas;
  uniform float uReveal;
  uniform float uSpin;
  uniform float uTime;
  uniform mat3 uSkyRot;
  uniform sampler2D uSky;

  #define LANES ${low ? '36.0' : '64.0'}
  #define OCT ${low ? 2 : 4}
  const float PI = 3.1415927;

  float hash1(float n) { return fract(sin(n * 91.345) * 43758.5453); }
  float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
               mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float s = 0.0; float a = 0.5;
    for (int i = 0; i < OCT; i++) { s += a * vnoise(p); p = p * 2.03 + 7.1; a *= 0.5; }
    return s;
  }
  vec3 skyAt(vec3 d) {
    vec3 l = uSkyRot * d;
    float phi = atan(l.z, -l.x);
    float u = fract(phi / 6.2831853);
    float vv = 1.0 - acos(clamp(l.y, -1.0, 1.0)) / PI;
    return pow(textureLod(uSky, vec2(u, vv), 0.0).rgb, vec3(2.2));
  }

  void main() {
    vec4 vp = uInvProj * vec4(vNdc, 1.0, 1.0);
    vec3 d = normalize(mat3(uCamWorld) * (vp.xyz / vp.w));

    float c = clamp(dot(d, uOut), -1.0, 1.0);
    float th = acos(c);
    vec3 up2 = cross(uOut, uSide);
    float psi = atan(dot(d, up2), dot(d, uSide));
    // the angle wraps at -uSide: noise is read on the circle (cos, sin), never on psi itself
    vec2 cs = vec2(cos(psi), sin(psi));
    float R = uRadius;
    float e = th - R; // > 0 outside the circle
    float aa = max(fwidth(th), 1e-5);
    float inside = 1.0 - smoothstep(-aa, aa, e);

    // ── the circle: the outside universe, squeezed ───────────────────────────────────────────
    float q = clamp(th / R, 0.0, 1.0);
    vec3 perp = d - uOut * c;
    float pl = length(perp);
    perp = pl > 1e-5 ? perp / pl : uSide;
    float a = q * PI * 0.9;
    vec3 src = uOut * cos(a) + perp * sin(a);
    // the photo's faint floor would turn grey when boosted: keep only its stars and clouds
    vec3 sky = max(skyAt(src) - vec3(0.006), vec3(0.0));
    // blueshift: whiter and bluer, brighter as the circle shrinks
    float lum = dot(sky, vec3(0.2126, 0.7152, 0.0722));
    vec3 inner = mix(sky, vec3(lum) * vec3(0.7, 0.88, 1.25), 0.6) * uBoost;
    // the light of everything behind piles up at the centre as the circle closes
    float pt = th / 0.012;
    inner += vec3(0.8, 0.9, 1.0) * exp(-pt * pt) * 1.2 * smoothstep(2.6, 3.8, uBoost);
    // the disc, crowded to a gold ring near the rim; the side turning toward us brighter
    float ringQ = (q - 0.885) / 0.013;
    float beam = 0.45 + 0.55 * (0.5 + 0.5 * cos(psi - 0.9));
    float grain = 0.65 + 0.35 * vnoise(cs * 3.0 + vec2(q * 40.0 - uSpin * 3.0, 0.0));
    vec3 ring = vec3(1.0, 0.6, 0.24) * (exp(-ringQ * ringQ) * 1.3 + exp(-abs(ringQ) * 0.35) * 0.08) * beam * grain;
    // the shadow, a thin dark band at the very edge
    float shadow = smoothstep(0.92, 0.95, q);
    vec3 circle = (inner * (1.0 - smoothstep(0.85, 0.9, q)) + ring) * (1.0 - shadow);

    // ── the dark: gas streaming in toward the singularity ahead ──────────────────────────────
    float x = clamp(e / max(PI - R, 0.2), 0.0, 1.0); // 0 at the rim, 1 straight ahead
    float s = log(max(e, 1e-3));
    float spiral = psi / 6.2831853 + 0.5 + 0.35 * s + uSpin;
    float lane = floor(fract(spiral) * LANES);
    float h = hash1(lane);
    float across = abs(fract(fract(spiral) * LANES) - 0.5);
    // (fwidth jumps where psi wraps: capped, so the wrap leaves no line)
    float w = clamp(fwidth(spiral * LANES), 1e-4, 0.15);
    float core = 1.0 - smoothstep(0.06, 0.06 + w * 1.5 + 0.05 * (1.0 - x), across);
    float flow = s * (1.4 + h) - uTime * (0.12 + 0.18 * h) - uSpin * 2.0;
    float knots = smoothstep(0.35, 0.85, fbm(vec2(flow * 2.2, lane * 3.7)));
    float lit = step(0.62, h) * core * knots;
    float depthFade = (1.0 - smoothstep(0.25, 0.85, x)) * smoothstep(0.0, 0.03, e);
    // saturated and under ~1, or the tone mapping turns it white
    vec3 hot = mix(vec3(1.0, 0.55, 0.2), vec3(0.7, 0.14, 0.03), smoothstep(0.02, 0.45, x));
    vec3 gas = hot * lit * depthFade * (0.35 + 0.55 * h) * uGas;
    // a faint haze of the same gas, and the circle's light spilling onto the dark
    gas += hot * 0.03 * fbm(cs * 1.5 + vec2(s * 2.0 - uTime * 0.05, 0.0)) * depthFade * uGas;
    vec3 spill = vec3(1.0, 0.62, 0.3) * (exp(-max(e, 0.0) / 0.01) * 0.7 + exp(-max(e, 0.0) / 0.1) * 0.035);

    vec3 rgb = mix(gas, circle, inside) + spill * (1.0 - inside);
    rgb *= uReveal;
    vec4 o = vec4(rgb, 1.0);
    if (any(isnan(o)) || any(isinf(o))) o = vec4(0.0, 0.0, 0.0, 1.0);
    gl_FragColor = o;
    #include <colorspace_fragment>
  }
`;

export function createHorizonMaterial(low: boolean, sky: THREE.Texture) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInvProj: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix4() },
      uOut: { value: new THREE.Vector3(0, 0, 1) },
      uSide: { value: new THREE.Vector3(1, 0, 0) },
      uRadius: { value: 1 },
      uBoost: { value: 1 },
      uGas: { value: 0 },
      uReveal: { value: 0 },
      uSpin: { value: 0 },
      uTime: { value: 0 },
      uSkyRot: { value: new THREE.Matrix3() },
      uSky: { value: sky },
    },
    vertexShader: vertex,
    fragmentShader: fragment(low),
    depthWrite: false,
    depthTest: true,
  });
}
