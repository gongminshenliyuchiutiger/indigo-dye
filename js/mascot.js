// 吉祥物：滑鼠／觸控拖曳至畫面任意位置（懸停霓虹與抖動由 CSS 負責）
export function initMascot(el) {
  let drag = null;
  el.addEventListener('pointerdown', e => {
    e.preventDefault();
    const r = el.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false };
    el.setPointerCapture(e.pointerId);
    el.classList.add('dragging');
  });
  el.addEventListener('pointermove', e => {
    if (!drag) return;
    drag.moved = true;
    place(e.clientX - drag.dx, e.clientY - drag.dy);
  });
  const end = () => { drag = null; el.classList.remove('dragging'); };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  function place(x, y) {
    const w = el.offsetWidth, h = el.offsetHeight;
    x = Math.min(Math.max(0, x), window.innerWidth - w);
    y = Math.min(Math.max(0, y), window.innerHeight - h);
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.bottom = 'auto';
    el.style.right = 'auto';
  }
  window.addEventListener('resize', () => {
    if (el.style.top) { const r = el.getBoundingClientRect(); place(r.left, r.top); }
  });
}
