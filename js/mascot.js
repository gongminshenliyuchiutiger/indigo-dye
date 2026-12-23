/**
 * 吉祥物自由拖曳模組
 * 支援滑鼠與觸控（Pointer Events），可移動至視窗任何地方
 */
export function initDraggableMascot(element) {
  if (!element) return;

  let isDragging = false;
  let startX = 0;
  let startY = 0;
  let initialLeft = 0;
  let initialTop = 0;

  const clampToViewport = (left, top) => {
    const rect = element.getBoundingClientRect();
    const maxLeft = Math.max(0, window.innerWidth - rect.width);
    const maxTop = Math.max(0, window.innerHeight - rect.height);
    return {
      left: Math.min(Math.max(0, left), maxLeft),
      top: Math.min(Math.max(0, top), maxTop),
    };
  };

  element.addEventListener("pointerdown", (e) => {
    isDragging = true;
    element.classList.add("is-dragging");
    element.setPointerCapture(e.pointerId);

    const rect = element.getBoundingClientRect();
    // 切換為以 left/top 定位，方便任意移動
    element.style.bottom = "auto";
    element.style.right = "auto";
    element.style.left = `${rect.left}px`;
    element.style.top = `${rect.top}px`;

    startX = e.clientX;
    startY = e.clientY;
    initialLeft = rect.left;
    initialTop = rect.top;
  });

  element.addEventListener("pointermove", (e) => {
    if (!isDragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    const pos = clampToViewport(initialLeft + dx, initialTop + dy);
    element.style.left = `${pos.left}px`;
    element.style.top = `${pos.top}px`;
  });

  const endDrag = (e) => {
    if (!isDragging) return;
    isDragging = false;
    element.classList.remove("is-dragging");
    if (element.hasPointerCapture(e.pointerId)) {
      element.releasePointerCapture(e.pointerId);
    }
  };

  element.addEventListener("pointerup", endDrag);
  element.addEventListener("pointercancel", endDrag);

  window.addEventListener("resize", () => {
    if (element.style.left && element.style.top) {
      const pos = clampToViewport(parseFloat(element.style.left), parseFloat(element.style.top));
      element.style.left = `${pos.left}px`;
      element.style.top = `${pos.top}px`;
    }
  });
}
