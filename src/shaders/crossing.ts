import * as THREE from 'three';

/** SC10 shaders: the gate's anomaly (a swirling lens disc) and the tunnel walls. Ambient motion only. */

export function createAnomalyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpen: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uOpen; varying vec2 vUv;
      void main(){
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float a = atan(p.y, p.x);
        // spiral arms pulled toward the centre: reads as lensing
        float arms = sin(a * 5.0 + log(max(r, 0.02)) * 9.0 - uTime * 0.8) * 0.5 + 0.5;
        float core = smoothstep(0.55, 0.0, r);
        float rim = smoothstep(0.7, 1.0, r) * (1.0 - smoothstep(0.96, 1.0, r));
        vec3 cold = vec3(0.35, 0.6, 1.0);
        vec3 warm = vec3(1.0, 0.62, 0.3);
        vec3 col = mix(cold, warm, core) * (0.25 + 0.9 * arms * (1.0 - r * 0.5)) + warm * rim * 0.8;
        float alpha = (0.2 + 0.7 * core + 0.5 * rim) * uOpen;
        gl_FragColor = vec4(col, alpha);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

export function createTunnelMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec2 vUv;
      void main(){
        // u = around the tunnel, v = along it
        float lanes = abs(sin(vUv.x * 3.14159 * 18.0));
        float bands = fract(vUv.y * 22.0 - uTime * 0.6);
        float line = smoothstep(0.08, 0.0, abs(bands - 0.5) - 0.38) * 0.0 + smoothstep(0.5, 0.46, abs(bands - 0.5));
        float laneLine = smoothstep(0.93, 1.0, lanes);
        vec3 a = vec3(0.12, 0.25, 0.6);
        vec3 b = vec3(0.7, 0.28, 0.6);
        vec3 col = mix(a, b, vUv.y) * (0.25 + 0.6 * line) + vec3(0.6, 0.85, 1.0) * laneLine * 0.5;
        gl_FragColor = vec4(col, 1.0);
      }`,
    side: THREE.BackSide,
  });
}

/**
 * The fall (REALISM_PLAN step 7, redrawn 2026-12-09), used by SC10 and, reversed in story, SC12.
 * Inside the horizon, as a full-screen pass (per-pixel view direction, nothing faceted): a dark
 * void with fine streaks of shifted starlight (blue-white ahead, red behind), and the way out, the
 * tunnel's mouth, as an exact round opening with a gold rim of light. The void is placed at the
 * depth of the tunnel wall its ray meets, so the ship inside stays in front of it and the world
 * beyond the mouth (SC12's Earth) is hidden by it and seen only through the opening. As the ship
 * reaches the mouth the opening widens past the frame and the void falls behind.
 *   uCamPos  camera (world); the tunnel runs along -z from uStartZ to uEndZ, radius uRadius
 *   uReveal  0..1 the void's light and the opening fade in after the black of the horizon
 */
export function createFallMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uInvProj: { value: new THREE.Matrix4() },
      uProj: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix4() },
      uCamPos: { value: new THREE.Vector3() },
      uStartZ: { value: -110 },
      uEndZ: { value: -150 },
      uRadius: { value: 11 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vNdc;
      void main() {
        vNdc = position.xy;
        gl_Position = vec4(position.xy, 0.999999, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vNdc;
      uniform float uTime;
      uniform float uReveal;
      uniform mat4 uInvProj;
      uniform mat4 uProj;
      uniform mat4 uCamWorld;
      uniform vec3 uCamPos;
      uniform float uStartZ;
      uniform float uEndZ;
      uniform float uRadius;
      float hash(float n) { return fract(sin(n * 91.345) * 43758.5453); }
      void main() {
        vec4 vp = uInvProj * vec4(vNdc, 1.0, 1.0);
        vec3 d = normalize(mat3(uCamWorld) * (vp.xyz / vp.w));
        vec3 c = uCamPos;
        float dz = abs(d.z) < 1e-5 ? -1e-5 : d.z;
        // where the ray crosses the mouth's plane, and how far outside (+) or inside (-) the rim,
        // as an angle: the void is where it is positive
        float sEnd = (uEndZ - c.z) / dz;
        float rhoE = length(c.xy + d.xy * sEnd);
        bool past = c.z < uEndZ;
        float e;
        if (!past) e = sEnd > 0.0 ? (rhoE - uRadius) / sEnd : 1.0;
        else e = sEnd > 0.0 ? (uRadius - rhoE) / sEnd : -1.0;
        float aa = max(fwidth(e), 1e-4);
        float inside = 1.0 - smoothstep(-aa, aa, e);

        // depth: the wall (or an end of the tube) the ray meets, so the ship stays in front and
        // the world beyond is hidden; the opening is at the far plane
        float a2 = dot(d.xy, d.xy);
        float b = dot(c.xy, d.xy);
        float cc = dot(c.xy, c.xy) - uRadius * uRadius;
        float disc = b * b - a2 * cc;
        float sWall = (cc < 0.0 && a2 > 1e-8) ? (-b + sqrt(max(disc, 0.0))) / a2 : 1e6;
        float sPlane = dz < 0.0 ? sEnd : (uStartZ - c.z) / dz;
        float sv = past ? max(sEnd, 0.01) : min(sWall, sPlane > 0.0 ? sPlane : 1e6);
        vec4 clip = uProj * viewMatrix * vec4(c + d * sv, 1.0);
        float voidDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 0.999999);
        gl_FragDepth = inside > 0.5 ? 0.999999 : voidDepth;

        // streaks: thin lines at scattered angles round the axis, flowing outward (we fall forward)
        float th = acos(clamp(-d.z, -1.0, 1.0));
        float psi = atan(d.y, d.x + 1e-5) / 6.2831853 + 0.5;
        float lanes = 140.0;
        float lane = floor(psi * lanes);
        float h = hash(lane);
        float across = abs(fract(psi * lanes) - 0.5);
        float w = max(fwidth(psi * lanes), 1e-4);
        float line = 1.0 - smoothstep(0.0, w * 1.2, across - 0.02);
        float s = log(max(tan(th * 0.5), 1e-3));
        float along = fract(s * (0.7 + h) - uTime * (0.25 + h * 0.45) + hash(lane + 7.0));
        float streak = step(0.72, h) * line * smoothstep(0.0, 0.06, along) * (1.0 - smoothstep(0.12, 0.55, along));
        // fainter by the opening's rim (its light swamps them), where the lanes meet ahead, and behind
        streak *= smoothstep(0.02, 0.2, e) * smoothstep(0.04, 0.3, th) * (1.0 - smoothstep(2.4, 3.0, th));
        vec3 shift = mix(vec3(0.72, 0.86, 1.0), vec3(1.0, 0.45, 0.18), smoothstep(0.6, 2.2, th));
        vec3 voidc = shift * streak * (0.35 + 0.65 * h);
        // light from the way out: a bright rim, spilling a little onto the void and into the opening
        float rim = exp(-pow(e / 0.012, 2.0));
        float spill = exp(-max(e, 0.0) / 0.05) * 0.14;
        float glow = exp(-max(-e, 0.0) / 0.05) * 0.3;
        vec3 light = vec3(1.0, 0.84, 0.62) * (rim * 2.4 + mix(spill, glow, inside));
        vec3 rgb = (voidc * (1.0 - inside) + light) * uReveal;
        float alpha = mix(1.0, 1.0 - uReveal, inside);
        vec4 o = vec4(rgb, alpha);
        if (any(isnan(o)) || any(isinf(o))) o = vec4(0.0, 0.0, 0.0, 1.0);
        gl_FragColor = o;
      }`,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}
