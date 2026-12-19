// Boot: the page scrolls natively and does no work per scroll.
// The only script is the hero house. It loads after the page is idle, fades in over the poster,
// and the roof goes on by itself. Without WebGL, with data saver or with reduced motion, the poster stays.
const root = document.documentElement;
const hero = document.querySelector('.hero-pin');

async function bootHouse() {
  const { createHouse } = await import('./house.js');
  const house = await createHouse(document.getElementById('house'), {
    phone: innerWidth <= 860 || matchMedia('(pointer: coarse)').matches,
    watch: hero,
    onRow: (row, total) => root.classList.toggle('roof-done', row === total),
  });
  window.__house = house;
  requestAnimationFrame(() => { root.classList.add('house-ready'); house.play(); });
}

function start() {
  bootHouse().catch((err) => { console.error('3D house failed; poster stays up.', err); root.classList.remove('anim'); });
}

if (root.classList.contains('anim')) {
  const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 1200 }) : setTimeout(start, 300));
  if (document.readyState === 'complete') idle(); else addEventListener('load', idle, { once: true });
}
