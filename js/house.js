// Hero: a 3D brick ranch house at dusk. The roof goes on row by row by itself, then the scene idles
// (slow camera drift, porch lights breathing). Time-driven only: nothing here reads scroll.
// Cost control: the loop stops when the hero is off screen or the tab is hidden, idles at 30 fps,
// and stops updating shadows once the roof is done. Phones get smaller shadows.
import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/jsm/libs/meshopt_decoder.module.js';
import { GroundedSkybox } from '../vendor/jsm/objects/GroundedSkybox.js';
import { EffectComposer } from '../vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/jsm/postprocessing/OutputPass.js';

const SKY_ROT = 1.2;      // turns the street photo so hedges and houses sit behind the model
const NORMAL_RES = 512;   // derived normal/roughness maps are built at this size
const ROOF_START = 0.04;  // timeline position where the first row lands
const ROOF_END = 0.8;     // timeline position where the ridge caps go on
const BUILD_SECONDS = 6.5; // whole intro: roof rows plus the camera move
const IDLE_FPS = 30;
const FIT_W = 19;         // metres of house and yard kept in frame

const yieldMain = () => new Promise((ok) => setTimeout(ok, 0));
const img = (src) => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });

/** Sobel on luminance gives a tangent-space normal map; luminance also drives roughness. */
const lumaCache = new Map();
function luma(image, w, h) {
  if (lumaCache.has(image)) return lumaCache.get(image);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(image, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) L[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
  lumaCache.set(image, L); return L;
}
function derivedMaps(image, strength, rough, ramp) {
  const w = NORMAL_RES, h = NORMAL_RES, L = luma(image, w, h);
  const g = (i, j) => L[((j + h) % h) * w + ((i + w) % w)];
  const nCv = document.createElement('canvas'), rCv = document.createElement('canvas'); nCv.width = rCv.width = w; nCv.height = rCv.height = h;
  const nCtx = nCv.getContext('2d'), rCtx = rCv.getContext('2d'); const n = nCtx.createImageData(w, h), r = rCtx.createImageData(w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const dx = (g(i + 1, j - 1) + 2 * g(i + 1, j) + g(i + 1, j + 1)) - (g(i - 1, j - 1) + 2 * g(i - 1, j) + g(i - 1, j + 1));
    const dy = (g(i - 1, j + 1) + 2 * g(i, j + 1) + g(i + 1, j + 1)) - (g(i - 1, j - 1) + 2 * g(i, j - 1) + g(i + 1, j - 1));
    const nx = -dx * strength, ny = -dy * strength, l = Math.hypot(nx, ny, 1), k = (j * w + i) * 4;
    n.data[k] = (nx / l * 0.5 + 0.5) * 255; n.data[k + 1] = (ny / l * 0.5 + 0.5) * 255; n.data[k + 2] = (1 / l * 0.5 + 0.5) * 255; n.data[k + 3] = 255;
    const v = Math.min(1, Math.max(0, rough + (0.5 - L[j * w + i]) * ramp)) * 255; r.data[k] = r.data[k + 1] = r.data[k + 2] = v; r.data[k + 3] = 255;
  }
  nCtx.putImageData(n, 0, 0); rCtx.putImageData(r, 0, 0);
  return [new THREE.CanvasTexture(nCv), new THREE.CanvasTexture(rCv)];
}

/** A tiling PBR material in world metres (scale = metres per texture tile). */
function pbr(image, { scale = 1, nstr = 4, rough = 0.85, ramp = 0.3, color = 0xffffff, nscale = 1 } = {}) {
  const map = new THREE.Texture(image); map.colorSpace = THREE.SRGBColorSpace; map.needsUpdate = true;
  const [normalMap, roughnessMap] = derivedMaps(image, nstr, rough, ramp);
  for (const t of [map, normalMap, roughnessMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.repeat.set(1 / scale, 1 / scale); }
  return new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap, roughness: 1, color, normalScale: new THREE.Vector2(nscale, nscale) });
}

/** Box-projected UVs in world metres, plus flat normals (the model ships without either). */
function prepGeometry(mesh) {
  let g = mesh.geometry; if (g.index) g = g.toNonIndexed(); g.computeVertexNormals();
  const p = g.attributes.position, nrm = g.attributes.normal, uv = new Float32Array(p.count * 2);
  mesh.updateWorldMatrix(true, false); const v = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld); nn.fromBufferAttribute(nrm, i).transformDirection(mesh.matrixWorld);
    const ax = Math.abs(nn.x), ay = Math.abs(nn.y), az = Math.abs(nn.z);
    let a, b; if (ay >= ax && ay >= az) { a = v.x; b = v.z; } else if (ax >= az) { a = v.z; b = v.y; } else { a = v.x; b = v.y; }
    uv[i * 2] = a; uv[i * 2 + 1] = b;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); mesh.geometry = g;
}

async function loadModel(url) {
  const res = await fetch(url); if (!res.ok) throw new Error(`house model ${res.status}`);
  const buf = await res.arrayBuffer();
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); await MeshoptDecoder.ready;
  return new Promise((ok, fail) => loader.parse(buf, '', (g) => ok(g.scene), fail));
}

const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

/**
 * canvas: the hero canvas. watch: the element whose visibility gates rendering.
 * onRow(row, total): called when the visible row count changes. Resolves once the first frame is drawn;
 * call .play() to start the intro.
 */
export async function createHouse(canvas, { base = '.', onRow, phone, watch }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;
  const scene = new THREE.Scene();

  const [skyImg, shinglesImg, brickImg, grassImg, concreteImg, cedarImg, root] = await Promise.all([
    img(`${base}/img/house/sky.webp`), img(`${base}/img/house/tex-shingles.webp`), img(`${base}/img/house/tex-brick.webp`),
    img(`${base}/img/house/tex-grass.webp`), img(`${base}/img/house/tex-concrete.webp`), img(`${base}/img/house/tex-cedar.webp`),
    loadModel(new URL('../models/house.glb.js', import.meta.url).href),
  ]);

  const sky = new THREE.Texture(skyImg); sky.mapping = THREE.EquirectangularReflectionMapping; sky.colorSpace = THREE.SRGBColorSpace; sky.needsUpdate = true;
  scene.environment = sky; scene.environmentIntensity = 0.9; scene.environmentRotation.y = SKY_ROT;
  const dome = new GroundedSkybox(sky, 14, 260); dome.position.y = 14 - 0.02; dome.rotation.y = -SKY_ROT; scene.add(dome);
  scene.fog = new THREE.FogExp2(0xb9c3cf, 0.0012);

  const sun = new THREE.DirectionalLight(0xffc28a, 2.2); sun.position.set(-20, 12, 18); sun.castShadow = true;
  sun.shadow.mapSize.setScalar(phone ? 1024 : 2048); sun.shadow.radius = 6; sun.shadow.blurSamples = 12; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 70 }); scene.add(sun);
  for (const [x, z] of [[1.2, 5.7], [-6.5, 5.7]]) {
    const l = new THREE.PointLight(0xffb066, 6, 9, 2); l.position.set(x, 2.3, z); scene.add(l);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd9a0 })); bulb.position.copy(l.position); scene.add(bulb);
  }

  const M = {};
  for (const [k, im, o] of [
    ['shingles', shinglesImg, { scale: 1.6, nstr: 6, rough: 0.9, color: 0xc8c2b8 }],
    ['brick', brickImg, { scale: 1.4, nstr: 5, rough: 0.92 }],
    ['grass', grassImg, { scale: 2.2, nstr: 3, rough: 0.95, color: 0xa3b28a }],
    ['concrete', concreteImg, { scale: 2, nstr: 2.5, rough: 0.8, color: 0xc2bdb3 }],
    ['deck', cedarImg, { scale: 1.2, nstr: 3, rough: 0.8, color: 0x8f8273 }],
    ['leaf', grassImg, { scale: 0.6, nstr: 9, rough: 0.85, color: 0x5d7a45, nscale: 2.5 }],
    ['bark', cedarImg, { scale: 0.5, nstr: 6, rough: 0.95, color: 0x6b5a4a }],
  ]) { M[k] = pbr(im, o); await yieldMain(); } // one material per task keeps every task short
  M.oak = M.leaf.clone(); M.oak.color.set(0x4e6a3a);
  M.asphalt = M.concrete.clone(); M.asphalt.color.set(0x3a3a3c);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0e1620, roughness: 0.04, metalness: 0, envMapIntensity: 1.6, clearcoat: 1 });
  const lampGlass = new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffb866, emissiveIntensity: 2.2 });

  scene.add(root);
  const rows = [], caps = [];
  const setup = (o) => {
    o.castShadow = o.receiveShadow = true; prepGeometry(o);
    const nm = `${o.name} ${o.material?.name || ''}`.toLowerCase();
    if (/roof_course|ridge|porch_roof|shingle|starter/.test(nm) && !/fascia|deck/.test(nm)) o.material = M.shingles;
    else if (/(^|\s)walls|brick(?!_mortar)/.test(nm) && !/trim|sill|header|mortar/.test(nm)) o.material = M.brick;
    else if (/lawn|grass/.test(nm)) o.material = M.grass;
    else if (/roof_deck|plywood/.test(nm)) o.material = M.deck;
    else if (/trunk|bark/.test(nm)) o.material = M.bark;
    else if (/oak/.test(nm)) o.material = M.oak;
    else if (/shrub|leaves|tree_crape(?!_flowers)/.test(nm)) o.material = M.leaf;
    else if (/asphalt|street/.test(nm)) o.material = M.asphalt;
    else if (/driveway|walk|porch_slab|curb|concrete|splash/.test(nm)) o.material = M.concrete;
    else if (/light_glass/.test(nm)) o.material = lampGlass;
    else if (/glass/.test(nm)) o.material = glass;
    else if (o.material?.isMeshStandardMaterial) {
      o.material = o.material.clone(); o.material.metalness = 0; o.material.roughness = Math.max(0.45, o.material.roughness ?? 0.6);
      if (/trim|fascia|soffit|gutter|downspout|column|garage|sill|header|drip/.test(nm) && !/light|seal|handle|brick/.test(nm)) o.material.color.set(0xf2f0ea);
    }
    if (/roof_course_\d+/.test(o.name)) { o.userData.y0 = o.position.y; rows.push(o); }
    if (/ridge_cap/.test(o.name)) caps.push(o);
  };
  const meshes = []; root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (let i = 0; i < meshes.length; i++) { setup(meshes[i]); if (i % 8 === 7) await yieldMain(); } // batches keep tasks short
  rows.sort((a, b) => a.name.localeCompare(b.name));

  // A wide lawn that fades into the street photo, so the yard has no hard edge.
  const R = 34, fade = document.createElement('canvas'); fade.width = fade.height = 256;
  const fx = fade.getContext('2d'), grd = fx.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, '#fff'); grd.addColorStop(0.62, '#fff'); grd.addColorStop(1, '#000'); fx.fillStyle = grd; fx.fillRect(0, 0, 256, 256);
  const lawnMat = M.grass.clone(); lawnMat.alphaMap = new THREE.CanvasTexture(fade); lawnMat.transparent = true; lawnMat.depthWrite = false;
  for (const k of ['map', 'normalMap', 'roughnessMap']) { lawnMat[k] = M.grass[k].clone(); lawnMat[k].repeat.setScalar((2 * R) / 2.2); lawnMat[k].needsUpdate = true; }
  const lawn = new THREE.Mesh(new THREE.CircleGeometry(R, 96).rotateX(-Math.PI / 2), lawnMat); lawn.position.y = -0.015; lawn.receiveShadow = true; lawn.renderOrder = -1; scene.add(lawn);

  const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, cam));
  const bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.35, 0.5, 0.92); composer.addPass(bloom);
  composer.addPass(new OutputPass());
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;

  let fitD = 30, W = 0, H = 0, lastRow = -1;
  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h || (w === W && h === H)) return;
    W = w; H = h;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); composer.setPixelRatio(dpr); composer.setSize(W, H);
    // Frame the house off-centre so the copy has room: right of centre on wide screens, low on tall ones.
    const portrait = H > W;
    const fullW = portrait ? W : W * 1.5, fullH = portrait ? H * 1.42 : H;
    cam.aspect = fullW / fullH; cam.fov = portrait ? 50 : 36; cam.setViewOffset(fullW, fullH, 0, 0, W, H);
    // Distance that fits the yard (FIT_W metres) into the free part of the screen.
    const share = portrait ? 1.22 : Math.min(0.56, 0.56 * (W / H) / 1.6);
    fitD = FIT_W / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * (W / fullH) * share);
    needsFrame = true;
  };

  const lights = scene.children.filter((o) => o.isPointLight);
  const baseI = lights.map((l) => l.intensity);

  /** p: 0..1 timeline of the intro. t: seconds, drives the idle drift. */
  const draw = (p, t) => {
    const rp = Math.min(1, Math.max(0, (p - ROOF_START) / (ROOF_END - ROOF_START))), n = rows.length;
    let shown = 0;
    rows.forEach((o, i) => { const k = Math.min(1, Math.max(0, rp * n - i)); o.visible = k > 0; if (k > 0) shown++; o.position.y = o.userData.y0 + (1 - ease(k)) * 0.5; });
    caps.forEach((o) => { o.visible = rp >= 1; });
    const e = ease(Math.min(1, p / 0.92)), drift = p >= 1 ? Math.sin(t * 0.00021) : 0;
    const a = -0.9 + e * 1.05 + drift * 0.07, rad = fitD * (1.12 - e * 0.12), elev = 0.27 - e * 0.15 + drift * 0.012;
    cam.position.set(Math.sin(a) * rad * Math.cos(elev), rad * Math.sin(elev) + 1.2, Math.cos(a) * rad * Math.cos(elev)); cam.lookAt(0, 2.2, 0);
    if (p >= 1) lights.forEach((l, i) => { l.intensity = baseI[i] * (1 + 0.07 * Math.sin(t * 0.0031 + i * 2.1) + 0.03 * Math.sin(t * 0.011 + i)); });
    composer.render();
    if (shown !== lastRow) { lastRow = shown; onRow?.(shown, n); }
  };

  // Loop control: runs only while the hero is on screen, the tab is visible, and play() was called.
  let raf = 0, playing = false, onScreen = true, animT = 0, prev = 0, lastDraw = 0, finished = false, needsFrame = true, lastScroll = -1e9;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(now - prev, 50); prev = now;
    if (now - lastScroll < 140) return; // never compete with a finger or wheel: skip drawing while the page is scrolling
    if (!finished) {
      animT += dt;
      const p = Math.min(1, animT / (BUILD_SECONDS * 1000));
      if (p >= 1) { finished = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; }
      draw(p, now);
      return;
    }
    if (now - lastDraw < 1000 / IDLE_FPS - 2) return;
    lastDraw = now; draw(1, now);
  };
  const sync = () => {
    const run = playing && onScreen && !document.hidden && !reduce.matches;
    if (run && !raf) { prev = performance.now(); raf = requestAnimationFrame(frame); }
    else if (!run && raf) { cancelAnimationFrame(raf); raf = 0; }
  };
  if (watch && 'IntersectionObserver' in window) new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; sync(); }).observe(watch);
  addEventListener('scroll', () => { lastScroll = performance.now(); }, { passive: true }); // one timestamp, no layout reads
  document.addEventListener('visibilitychange', sync);
  reduce.addEventListener?.('change', sync);
  if ('ResizeObserver' in window) new ResizeObserver(() => { resize(); if (!raf) draw(finished ? 1 : Math.min(1, animT / (BUILD_SECONDS * 1000)), prev); }).observe(canvas);
  else addEventListener('resize', resize);

  resize();
  await renderer.compileAsync(scene, cam); // compile shaders off the main thread where the browser allows
  await yieldMain();
  draw(0, 0); // first frame: matches the poster (roof deck, no shingles yet)
  return { rows: rows.length, play: () => { playing = true; sync(); }, renderAt: (p) => draw(p, 0) };
}
