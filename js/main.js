// Boot: scroll progress for pinned sections, then the 3D stage if the device can run it.
// Without WebGL, or with reduced motion, every view keeps its pre-rendered still.
import { createStage } from './stage.js';
import { ladderRig, heroView, rungsView } from './ladder.js';
import { EXHIBITS, exhibitView } from './trades.js';

const NARROW = 860;
const d = document;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const state = { pointerX: 0, heroP: 0, rungsP: 0, tradesP: 0, narrow: innerWidth <= NARROW };

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const progress = (el) => { const r = el.getBoundingClientRect(); const span = r.height - innerHeight; return span > 0 ? clamp01(-r.top / span) : clamp01(-r.top / innerHeight); };

const hero = d.querySelector('.hero');
const rungs = d.querySelector('.rungs');
const trades = d.querySelector('.trades');
const yard = d.querySelector('.yard');

function sizeRail() {
  const extra = Math.max(0, yard.scrollWidth - yard.clientWidth);
  trades.style.setProperty('--extra', `${extra}px`);
}

function onScroll() {
  state.heroP = clamp01(-hero.getBoundingClientRect().top / innerHeight);
  state.rungsP = progress(rungs);
  state.tradesP = progress(trades);
  hero.style.setProperty('--hp', state.heroP.toFixed(4));
  trades.style.setProperty('--p', state.tradesP.toFixed(4));
}

function watchSteps() {
  const io = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle('on', e.isIntersecting)), { rootMargin: state.narrow ? '-62% 0px -14% 0px' : '-40% 0px -40% 0px' });
  d.querySelectorAll('.step').forEach((s) => io.observe(s));
}

function hasWebGL() {
  try { const c = d.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

const markReady = (el) => el.classList.add('ready');

async function boot3d() {
  const stage = createStage(d.getElementById('stage'));
  const get = () => state;
  const ladderEl = { hero: d.querySelector('[data-view="hero"]'), rungs: d.querySelector('[data-view="rungs"]') };
  const ladder = await stage.load('../models/ladder.glb.js');
  const rig = ladderRig(ladder);
  heroView(stage, rig, ladderEl.hero, get);
  rungsView(stage, rig, ladderEl.rungs, get);
  stage.start();
  requestAnimationFrame(() => { markReady(ladderEl.hero); markReady(ladderEl.rungs); d.documentElement.classList.add('gl'); });
  for (const [name, cfg] of Object.entries(EXHIBITS)) {
    const el = d.querySelector(`[data-view="${name}"]`);
    stage.load(cfg.file)
      .then((m) => { exhibitView(stage, m, el, cfg, get); requestAnimationFrame(() => markReady(el)); })
      .catch((err) => console.error(err));
  }
}

function main() {
  if (!reduce) {
    trades.classList.add('live');
    sizeRail();
    watchSteps();
  } else {
    d.querySelectorAll('.step').forEach((s) => s.classList.add('on'));
  }
  addEventListener('resize', () => { state.narrow = innerWidth <= NARROW; if (!reduce) sizeRail(); onScroll(); });
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('pointermove', (e) => { state.pointerX = (e.clientX / innerWidth) * 2 - 1; }, { passive: true });
  onScroll();
  if (reduce || !hasWebGL()) return;
  boot3d().catch((err) => console.error('3D stage failed; stills stay up.', err));
}

main();
