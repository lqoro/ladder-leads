(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  // reveal on view
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
  $$('.reveal').forEach(el => io.observe(el));

  // flight: 72 frames of an AI drone clip (Google Flow), one WebP each, drawn on a canvas as you scroll.
  // Load order is coarse to fine (every 8th, 4th, 2nd, then the rest) so the whole flight is scrubbable early.
  const NF = 72, FW = 960, FH = 540;
  const fly = $('.fly'), cv = $('#fly-canvas'), cx = cv.getContext('2d'), bar = $('#fly-bar'), still = $('.fly-still');
  const b1 = $('.b1'), b2 = $('.b2'), b3 = $('.b3'), cue = $('.cue');
  cv.width = FW; cv.height = FH;
  const imgs = new Array(NF); let lastKey = -1;
  const ok = i => { const im = imgs[i]; return im && im.complete && im.naturalWidth > 0; };
  // Coarse pass (every 8th frame, ~0.3 MB) loads now; finer passes wait until the page is idle or the visitor scrolls.
  // With Save-Data on, stop after every 4th frame.
  const saveData = !!(navigator.connection && navigator.connection.saveData);
  function queue(steps) {
    const order = [];
    for (const step of steps) for (let i = 0; i < NF; i += step) if (!imgs[i] && !order.includes(i)) order.push(i);
    return order;
  }
  function run(order, par) {
    let n = 0; const next = () => {
      while (n < order.length && imgs[order[n]]) n++;
      if (n >= order.length) return; const i = order[n++], im = new Image(); im.decoding = 'async';
      im.onload = im.onerror = () => { lastKey = -1; requestAnimationFrame(paint); next(); };
      im.src = `assets/fly/f${String(i).padStart(3, '0')}.webp`; imgs[i] = im;
    };
    for (let k = 0; k < par; k++) next();
  }
  let fineStarted = false;
  function fine() {
    if (fineStarted) return; fineStarted = true;
    run(queue(saveData ? [4] : [4, 2, 1]), 4);
  }
  function load() {
    run(queue([8]), 4);
    const idle = window.requestIdleCallback || (f => setTimeout(f, 1200));
    addEventListener('load', () => idle(fine, { timeout: 3000 }), { once: true });
    addEventListener('scroll', fine, { once: true, passive: true });
  }
  function nearest(i) { for (let d = 0; d < NF; d++) { if (i - d >= 0 && ok(i - d)) return i - d; if (i + d < NF && ok(i + d)) return i + d; } return -1; }
  function frame(i, alpha) {
    const j = nearest(i); if (j < 0) return false;
    cx.globalAlpha = alpha; cx.drawImage(imgs[j], 0, 0, cv.width, cv.height); return j === i;
  }
  function beat(el, p, a, b) { // fade in at a, out at b
    const o = reduce.matches ? (p >= a && p < b ? 1 : 0) : smooth(a, a + .08, p) * (1 - smooth(b - .08, b, p));
    el.style.opacity = o.toFixed(3); el.style.transform = `translateY(${((1 - o) * 24).toFixed(1)}px)`;
    el.style.visibility = o < .01 ? 'hidden' : 'visible';
  }
  function paint() {
    const r = fly.getBoundingClientRect(); if (r.bottom < -innerHeight || r.top > innerHeight * 2) return;
    const p = clamp(-r.top / Math.max(1, fly.offsetHeight - innerHeight));
    bar.style.width = (p * 100).toFixed(1) + '%';
    // hero copy holds, then the street lines take over
    const o1 = reduce.matches ? (p < .22 ? 1 : 0) : 1 - smooth(.14, .24, p);
    b1.style.opacity = o1.toFixed(3); b1.style.transform = `translateY(${((1 - o1) * -30).toFixed(1)}px)`; b1.style.visibility = o1 < .01 ? 'hidden' : 'visible';
    beat(b2, p, .25, .52); beat(b3, p, .64, 1.08);
    cue.style.opacity = (1 - smooth(.02, .08, p)).toFixed(3);
    const f = p * (NF - 1), a = Math.floor(f), t = f - a;
    const key = reduce.matches ? Math.round(f) : Math.round(f * 20) / 20;
    if (key === lastKey) return;
    const base = reduce.matches ? Math.round(f) : a;
    if (nearest(base) < 0) return;
    let exact = frame(base, 1);
    const tt = clamp((t - .5) / .5);
    if (!reduce.matches && tt > .02 && a + 1 < NF) exact = frame(a + 1, tt) && exact;
    cx.globalAlpha = 1; still.style.opacity = 0;
    if (exact) lastKey = key;
  }
  load();

  // pinned photos push in while their section scrolls by
  const pins = $$('.trade, .moment');
  function pinPaint() {
    for (const el of pins) {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) continue;
      const p = el.classList.contains('moment')
        ? clamp((innerHeight - r.top) / (innerHeight + r.height))
        : clamp(-r.top / Math.max(1, r.height - innerHeight));
      el.style.setProperty('--p', reduce.matches ? 1 : p.toFixed(4));
    }
  }

  let ticking = false;
  function tick() { ticking = false; paint(); pinPaint(); }
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(tick); } }, { passive: true });
  addEventListener('resize', () => { lastKey = -1; tick(); });
  reduce.addEventListener('change', () => { lastKey = -1; tick(); });
  tick();
})();
