// One WebGL renderer for the whole page. Each [data-view] element gets its own scene and camera,
// drawn into that element's box with the scissor test, so the page holds a single GL context.
import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';

const MAX_DPR_DESKTOP = 2;
const MAX_DPR_PHONE = 1.5;
const PHONE_MAX_WIDTH = 760;

export { THREE };

/** @returns {{renderer:THREE.WebGLRenderer, env:THREE.Texture, addView:Function, start:Function, load:Function, makeScene:Function}} */
export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.autoClear = false;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const views = [];
  const loader = new GLTFLoader();

  const resize = () => {
    const cap = innerWidth < PHONE_MAX_WIDTH ? MAX_DPR_PHONE : MAX_DPR_DESKTOP;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, cap));
    renderer.setSize(innerWidth, innerHeight, false);
  };

  /** Loads a model module (base64 GLB, see tools/embed-models.mjs) and resolves with its scene. */
  const load = async (url) => {
    const { default: b64 } = await import(url);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const buf = bytes.buffer;
    const gltf = await new Promise((ok, fail) => loader.parse(buf, '', ok, fail));
    gltf.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return gltf.scene;
  };

  /** A lit scene: studio environment, warm work light with a soft shadow, cool rim, shadow catcher. */
  const makeScene = ({ shadowSize = 4 } = {}) => {
    const scene = new THREE.Scene();
    scene.environment = env;
    scene.environmentIntensity = 0.55;
    const key = new THREE.DirectionalLight(0xffcf9e, 2.6);
    key.position.set(3, 6, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -shadowSize, right: shadowSize, top: shadowSize, bottom: -shadowSize, near: 0.5, far: 30 });
    key.shadow.radius = 4;
    const rim = new THREE.DirectionalLight(0x9cc0ff, 1.4);
    rim.position.set(-4, 3, -5);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.38 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(key, rim, ground);
    return scene;
  };

  /** el: the box to draw into; update(t, rect) poses the scene each frame it is visible. */
  const addView = (el, scene, camera, update) => views.push({ el, scene, camera, update });

  const frame = (t) => {
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);
    for (const v of views) {
      const r = v.el.getBoundingClientRect();
      if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth || r.width < 2) continue;
      const y = innerHeight - r.bottom;
      renderer.setViewport(r.left, y, r.width, r.height);
      renderer.setScissor(r.left, y, r.width, r.height);
      v.camera.aspect = r.width / r.height;
      v.update(t / 1000, r);
      v.camera.updateProjectionMatrix();
      renderer.render(v.scene, v.camera);
    }
  };

  const start = () => {
    resize();
    addEventListener('resize', resize);
    renderer.setAnimationLoop(frame);
  };

  return { renderer, env, addView, start, load, makeScene };
}

/** Puts a model's base on y=0, centred on x/z, and returns its size. */
export function seat(obj) {
  const box = new THREE.Box3().setFromObject(obj);
  const c = box.getCenter(new THREE.Vector3());
  obj.position.x -= c.x;
  obj.position.z -= c.z;
  obj.position.y -= box.min.y;
  return box.getSize(new THREE.Vector3());
}
