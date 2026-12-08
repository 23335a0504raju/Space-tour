import * as THREE from 'three';

/**
 * The outposts' holograms (outbound/Outposts.tsx): each site's home page thrown up from a projector
 * mast as a pane of lit glass, in the family of the cockpit's floating screens (holoScreen.ts) but
 * made to show a real page clearly. One geometry and one material for all six: kind 0 is a page,
 * kind 1 the projector's beam. `uOpen[i]` (story, from scroll) unfolds pane i: first a bright line
 * across, then it opens up and down. `uTime` is ambient (seconds).
 */
const vertexShader = /* glsl */ `
  attribute vec4 aRect;  // the page in the atlas: x, y, width, height (0..1, top-left origin)
  attribute vec3 aPane;  // width, height (metres), kind
  attribute float aIndex;
  uniform float uOpen[6];
  uniform float uTime;
  varying vec2 vUv;
  varying vec4 vRect;
  varying vec3 vPane;
  varying float vOpen;
  varying float vIndex;
  void main() {
    vUv = uv;
    vRect = aRect;
    vPane = aPane;
    vIndex = aIndex;
    int i = int(aIndex + 0.5);
    float o = 0.0;
    for (int k = 0; k < 6; k++) if (k == i) o = uOpen[k];
    vOpen = o;
    vec3 p = position;
    // a slow float, the beam's foot stays on the mast
    p.y += 0.06 * sin(uTime * 0.9 + aIndex * 1.7) * (aPane.z < 0.5 ? 1.0 : uv.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  varying vec2 vUv;
  varying vec4 vRect;
  varying vec3 vPane;
  varying float vOpen;
  varying float vIndex;

  const vec3 CYAN = vec3(0.05, 0.62, 1.0);

  float stroke(float d, float w) {
    float soft = max(fwidth(d), 1e-5);
    return (1.0 - smoothstep(w - soft, w + soft, abs(d))) * min(1.0, 2.0 * w / soft);
  }

  void main() {
    float t = uTime;
    vec3 light = vec3(0.0);
    float cover = 0.0;
    if (vPane.z < 0.5) {
      vec2 size = vPane.xy;
      vec2 q = (vUv - 0.5) * size;
      vec2 opened = vec2(smoothstep(0.0, 0.4, vOpen), max(0.01, smoothstep(0.3, 1.0, vOpen)));
      vec2 d = size * 0.5 * opened - abs(q);
      float cut = 0.22;
      float corner = (d.x + d.y - cut) * 0.7071;
      float edge = min(min(d.x, d.y), corner);
      if (edge < 0.0) discard;

      vec2 at = vRect.xy + vec2(vUv.x, 1.0 - vUv.y) * vRect.zw;
      vec3 page = texture2D(uMap, at).rgb;
      // fine scan lines, kept faint over text meant to be read; a band travels down now and then
      float phase = q.y * 42.0 - t * 1.6;
      float sharp = 1.0 - smoothstep(0.25, 0.5, fwidth(phase));
      float scan = mix(1.0, 0.93 + 0.07 * cos(phase * 6.2832), sharp);
      float sweepAt = 1.3 - fract(t * 0.12 + vIndex * 0.17) * 1.6;
      float sweep = exp(-pow((vUv.y - sweepAt) / 0.025, 2.0));
      float slant = q.x * 0.5 + q.y - (fract(t * 0.05 + vIndex * 0.23) - 0.5) * 12.0;
      float glint = exp(-pow(slant / 0.35, 2.0));

      light = page * scan * 1.08;
      // the frame: a fine line, heavier brackets at the corners, the projector's glow at the foot
      float hair = stroke(edge - 0.02, 0.012);
      float reach = 0.6;
      float bracket = stroke(edge - 0.06, 0.03) * step(d.x, reach) * step(d.y, reach);
      float foot = exp(-(q.y + size.y * 0.5) / 0.12) * (1.0 - smoothstep(0.2, 0.5, abs(vUv.x - 0.5)));
      light += CYAN * (hair * 1.1 + bracket * 1.6 + glint * 0.05 + sweep * 0.07 + foot * 0.35);
      // the bright line it unfolds from
      light += CYAN * (1.0 - opened.y) * 1.4;
      cover = 0.9;
    } else {
      // the beam: from the projector's head up to the pane's foot, widening as it rises
      float half_ = mix(0.06, 0.5, vUv.y);
      float across = abs(vUv.x - 0.5) / half_;
      float body = 1.0 - smoothstep(0.4, 1.0, across);
      float rays = 0.7 + 0.3 * sin(vUv.x * 60.0 + t * 0.8) * sin(vUv.x * 23.0 - t * 1.3);
      float rise = smoothstep(0.85, 1.0, fract(vUv.y * 2.0 - t * 0.5));
      float reached = step(vUv.y, smoothstep(0.0, 0.35, vOpen) * 1.001);
      light = CYAN * body * reached * (0.35 + 0.65 * (1.0 - vUv.y)) * (rays * 0.16 + rise * 0.08);
    }
    float shown = smoothstep(0.0, 0.08, vOpen);
    light *= shown;
    cover *= shown;
    // faint flicker, far below anything that reads as flashing
    light *= 0.98 + 0.02 * sin(t * 11.0 + vIndex * 2.0) * sin(t * 4.3);

    gl_FragColor = vec4(light, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #ifdef LITE
      gl_FragColor.rgb *= 0.85;
    #endif
    // premultiplied: the page covers what is behind it, the beam only adds light
    gl_FragColor = vec4(gl_FragColor.rgb, cover);
  }
`;

export function createOutpostScreenMaterial(map: THREE.Texture, lite: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uTime: { value: 0 },
      uOpen: { value: [0, 0, 0, 0, 0, 0] },
    },
    defines: lite ? { LITE: '' } : {},
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}
