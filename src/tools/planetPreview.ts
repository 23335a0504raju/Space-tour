import * as THREE from 'three';
import { getKTX2Loader } from '../engine/assets/loaders.ts';
import { createPlanet, planetTextures } from '../chapters/space/planets.ts';
import type { PlanetObject, TourPlanet } from '../chapters/space/planets.ts';

/**
 * Dev-only planet preview (docs/REALISM_PLAN.md step 3): one tour planet against the Milky Way, lit by
 * the Sun from a given direction, framed from a given camera. AgX, as in the journey. Driven by
 * scripts/preview-planets.ts.
 */
const W = 1280;
const H = 720;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H);
renderer.toneMapping = THREE.AgXToneMapping;
document.body.style.margin = '0';
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#000000');
const camera = new THREE.PerspectiveCamera(35, W / H, 0.001, 1000);
const loader = getKTX2Loader(renderer);
const sun = new THREE.Vector3();
let planet: PlanetObject | null = null;

async function load(name: TourPlanet, low = false) {
  if (planet) {
    scene.remove(planet.root);
    planet.dispose();
  }
  const maps = await Promise.all(planetTextures(name, low).map((u) => loader.loadAsync(u)));
  planet = createPlanet(name, maps, low);
  scene.add(planet.root);
  return { name, maps: maps.map((m) => `${m.image?.width}x${m.image?.height}`) };
}

/**
 * Sun from azimuth `sunAz` (degrees about the world y axis, 0 = +z) and elevation `sunEl`; camera at
 * `dist` planet radii from the centre, at azimuth `camAz` / elevation `camEl`, looking at a point
 * `aim` radii off-centre toward the camera's right (a pass beside the planet frames its limb).
 */
function view(
  sunAz: number,
  sunEl: number,
  camAz: number,
  camEl: number,
  dist: number,
  fov = 35,
  aim = 0,
) {
  if (!planet) return;
  const r = THREE.MathUtils.degToRad;
  sun.set(
    Math.sin(r(sunAz)) * Math.cos(r(sunEl)),
    Math.sin(r(sunEl)),
    Math.cos(r(sunAz)) * Math.cos(r(sunEl)),
  );
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.position.set(
    Math.sin(r(camAz)) * Math.cos(r(camEl)) * dist,
    Math.sin(r(camEl)) * dist,
    Math.cos(r(camAz)) * Math.cos(r(camEl)) * dist,
  );
  camera.lookAt(0, 0, 0);
  if (aim !== 0) {
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    camera.lookAt(right.multiplyScalar(aim));
  }
  planet.setSun(sun);
  renderer.render(scene, camera);
}

declare global {
  interface Window {
    planetLoad?: typeof load;
    planetView?: typeof view;
  }
}
window.planetLoad = load;
window.planetView = view;
