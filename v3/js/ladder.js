// The sectioned ladder: one model, two views. Hero shows it collapsed and leaning;
// the rungs view extends one section per step while the camera climbs with the top.
import { THREE, seat } from './stage.js';

const SECTION_RISE = 1.78; // metres each section slides up (section height 2.13 minus overlap)
const HERO_FOV = 28;
const RUNGS_FOV = 32;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/** Wraps the loaded ladder so both views can pose it. */
export function ladderRig(model) {
  const holder = new THREE.Group();
  const lean = new THREE.Group();
  lean.add(model);
  holder.add(lean);
  seat(model);
  const part = (name) => model.getObjectByName(name);
  const s2 = part('ladder_section_02'), s3 = part('ladder_section_03');
  const base2 = s2?.position.y ?? 0, base3 = s3?.position.y ?? 0;
  const extend = (e2, e3) => {
    if (s2) s2.position.y = base2 + SECTION_RISE * e2;
    if (s3) s3.position.y = base3 + SECTION_RISE * (e2 + e3);
  };
  return { holder, lean, extend, top: (e2, e3) => 2.13 + SECTION_RISE * (e2 + e3) };
}

/** Hero: collapsed, leaning toward the headline, idling and following the pointer a little. */
export function heroView(stage, rig, el, getState) {
  const scene = stage.makeScene({ shadowSize: 3 });
  const cam = new THREE.PerspectiveCamera(HERO_FOV, 1, 0.1, 60);
  stage.addView(el, scene, cam, (t) => {
    const { pointerX, heroP, narrow } = getState();
    scene.add(rig.holder);
    rig.extend(0, 0);
    rig.lean.rotation.set(0, 0, narrow ? 0.1 : 0.16);
    rig.holder.position.set(narrow ? 0.1 : 0.2, 0, 0);
    rig.holder.rotation.y = 0.55 + Math.sin(t * 0.35) * 0.06 + pointerX * 0.18 + heroP * 0.5;
    const d = narrow ? 4.6 : 3.9;
    cam.position.set(0.5, 0.95 + heroP * 0.5, d);
    cam.lookAt(0, 1.2 + heroP * 0.35, 0);
  });
}

/** Rungs: the peak. Progress p (0..1) across the section drives extension and the climb. */
export function rungsView(stage, rig, el, getState) {
  const scene = stage.makeScene({ shadowSize: 4 });
  const cam = new THREE.PerspectiveCamera(RUNGS_FOV, 1, 0.1, 80);
  const halfTan = Math.tan(THREE.MathUtils.degToRad(RUNGS_FOV / 2));
  stage.addView(el, scene, cam, (t) => {
    const p = getState().rungsP;
    const e2 = smooth((p - 0.14) / 0.24), e3 = smooth((p - 0.46) / 0.24);
    scene.add(rig.holder);
    rig.extend(e2, e3);
    rig.lean.rotation.set(0, 0, 0.04);
    rig.holder.position.set(0, 0, 0);
    rig.holder.rotation.y = lerp(-0.95, 0.45, smooth(p)) + Math.sin(t * 0.4) * 0.03;
    const top = rig.top(e2, e3);
    const out = smooth((p - 0.8) / 0.18);
    const ty = lerp(Math.max(1.05, top - 1.0), top / 2, out);
    const dist = lerp(3.7, (top / (2 * halfTan)) * 1.18, out);
    cam.position.set(lerp(1.3, 2.2, out), ty + lerp(0.45, 0.3, out), dist);
    cam.lookAt(0, ty, 0);
  });
}
