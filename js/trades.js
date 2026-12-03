// The trades rail: each exhibit is a real model on a turntable, turned by scroll and by drag.
import { THREE, seat } from './stage.js';

const FOV = 30;
const FRAME = 1.55; // how much air around each object
const DRAG_SPEED = 0.012;

// tilt: how the object is stood up for its portrait; yaw: the turn that faces its front to the camera.
const SWEEP = 0.75; // scroll swings each object this far either side of its front, never round to its back
export const EXHIBITS = {
  gutter: { file: '../models/gutter.glb.js', tilt: [0.35, 0, -0.5], yaw: 0.6 },
  fence: { file: '../models/fence.glb.js', tilt: [0, 0, 0], yaw: 0.3, zoom: 1.3 },
  aircon: { file: '../models/aircon.glb.js', tilt: [0, 0, 0], yaw: 0.45 },
  trowel: { file: '../models/trowel.glb.js', tilt: [-1.15, 0, 0.35], yaw: 0.4 },
};

/** Lets a pointer drag spin the object without blocking vertical scroll (touch-action: pan-y). */
function dragSpin(el) {
  const state = { spin: 0, last: null };
  el.addEventListener('pointerdown', (e) => { state.last = e.clientX; el.setPointerCapture?.(e.pointerId); });
  el.addEventListener('pointermove', (e) => {
    if (state.last === null) return;
    state.spin += (e.clientX - state.last) * DRAG_SPEED;
    state.last = e.clientX;
  });
  const end = () => { state.last = null; };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  return state;
}

/** Adds one exhibit view once its model has loaded. */
export function exhibitView(stage, model, el, cfg, getState) {
  const scene = stage.makeScene({ shadowSize: 3 });
  const turn = new THREE.Group();
  const stand = new THREE.Group();
  stand.add(model);
  model.rotation.set(...cfg.tilt);
  const size = seat(model);
  turn.add(stand);
  scene.add(turn);
  const radius = size.length() / 2;
  const cam = new THREE.PerspectiveCamera(FOV, 1, 0.01, 100);
  const dist = (radius / Math.sin(THREE.MathUtils.degToRad(FOV / 2))) * (FRAME / 1.6) * (cfg.zoom || 1);
  const drag = dragSpin(el);
  stage.addView(el, scene, cam, (t) => {
    const p = getState().tradesP;
    turn.rotation.y = cfg.yaw + Math.sin((p - 0.5) * Math.PI) * SWEEP + drag.spin + Math.sin(t * 0.5) * 0.04;
    cam.position.set(0, size.y * 0.5 + radius * 0.55, dist);
    cam.lookAt(0, size.y * 0.45, 0);
  });
}
