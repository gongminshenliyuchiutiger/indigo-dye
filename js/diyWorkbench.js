/**
 * 自由手作工坊：布料摺疊與防染工具（彈珠、筷子、木夾子、棉線結）互動工作台
 * 支援點擊新增、拖曳拉筷子、選取並位移/旋轉/調整尺寸/單獨刪除
 */
export class DIYWorkbench {
  constructor(canvas, state, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.state = state;
    this.onChange = typeof callbacks === "function" ? callbacks : callbacks.onChange || (() => {});
    this.onSelectChange = typeof callbacks === "object" ? callbacks.onSelectChange || (() => {}) : () => {};
    this.onBeforeMutate = typeof callbacks === "object" ? callbacks.onBeforeMutate || (() => {}) : () => {};

    this.activeTool = "marble";
    this.toolSize = 0.11;
    this.toolAngle = 0;
    this.selectedIndex = -1;

    this.isDragging = false;
    this.dragMode = null; // "chopstick" | "move"
    this.dragStart = null;
    this.dragCurrent = null;
    this.moveOffset = { x: 0, y: 0 };

    this._bindEvents();
    this.renderBoard();
  }

  setTool(tool) {
    this.activeTool = tool;
    if (tool !== "select") {
      this.selectedIndex = -1;
      this.onSelectChange(null, -1);
      this.renderBoard();
    }
  }

  setToolSize(val) {
    this.toolSize = val / 100;
    if (this.selectedIndex >= 0 && this.state.bindings[this.selectedIndex]) {
      this.state.bindings[this.selectedIndex].size = this.toolSize;
      this.renderBoard();
      this.onChange();
    }
  }

  setToolAngle(deg) {
    this.toolAngle = (deg * Math.PI) / 180;
    if (this.selectedIndex >= 0 && this.state.bindings[this.selectedIndex]) {
      this.state.bindings[this.selectedIndex].angle = this.toolAngle;
      this.renderBoard();
      this.onChange();
    }
  }

  deleteSelected() {
    if (this.selectedIndex >= 0 && this.state.bindings[this.selectedIndex]) {
      this.onBeforeMutate();
      this.state.bindings.splice(this.selectedIndex, 1);
      this.selectedIndex = -1;
      this.onSelectChange(null, -1);
      this.renderBoard();
      this.onChange();
    }
  }

  clearSelection() {
    this.selectedIndex = -1;
    this.onSelectChange(null, -1);
    this.renderBoard();
  }

  _getNormCoords(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    return { x, y };
  }

  _findNearestIndex(x, y, maxRadius = 0.14) {
    let bestIdx = -1;
    let bestDist = maxRadius;
    this.state.bindings.forEach((b, idx) => {
      const d = Math.hypot(b.x - x, b.y - y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    return bestIdx;
  }

  _bindEvents() {
    this.canvas.addEventListener("pointerdown", (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      const pt = this._getNormCoords(e);

      if (this.activeTool === "eraser") {
        this._eraseNearest(pt.x, pt.y);
        return;
      }

      if (this.activeTool === "select") {
        const hitIdx = this._findNearestIndex(pt.x, pt.y, 0.16);
        this.selectedIndex = hitIdx;
        if (hitIdx !== -1) {
          this.onBeforeMutate();
          const target = this.state.bindings[hitIdx];
          this.isDragging = true;
          this.dragMode = "move";
          this.moveOffset = { x: target.x - pt.x, y: target.y - pt.y };
          this.onSelectChange(target, hitIdx);
        } else {
          this.onSelectChange(null, -1);
        }
        this.renderBoard();
        return;
      }

      if (this.activeTool === "chopstick") {
        this.isDragging = true;
        this.dragMode = "chopstick";
        this.dragStart = pt;
        this.dragCurrent = pt;
        this.renderBoard();
        return;
      }

      // 彈珠、木夾子、棉線結：單擊放置
      this.onBeforeMutate();
      this.state.bindings.push({
        type: this.activeTool,
        x: pt.x,
        y: pt.y,
        size: this.toolSize,
        angle: this.toolAngle,
      });
      this.renderBoard();
      this.onChange();
    });

    this.canvas.addEventListener("pointermove", (e) => {
      if (!this.isDragging) return;
      const pt = this._getNormCoords(e);

      if (this.dragMode === "move" && this.selectedIndex >= 0) {
        const target = this.state.bindings[this.selectedIndex];
        if (target) {
          target.x = Math.min(1, Math.max(0, pt.x + this.moveOffset.x));
          target.y = Math.min(1, Math.max(0, pt.y + this.moveOffset.y));
          this.renderBoard();
          this.onChange();
        }
        return;
      }

      if (this.dragMode === "chopstick") {
        this.dragCurrent = pt;
        this.renderBoard();
      }
    });

    const finishDrag = (e) => {
      if (!this.isDragging) return;
      const mode = this.dragMode;
      this.isDragging = false;
      this.dragMode = null;

      if (this.canvas.hasPointerCapture(e.pointerId)) {
        this.canvas.releasePointerCapture(e.pointerId);
      }

      if (mode === "move") {
        this.renderBoard();
        this.onChange();
        return;
      }

      if (mode === "chopstick") {
        this.onBeforeMutate();
        const dx = this.dragCurrent.x - this.dragStart.x;
        const dy = this.dragCurrent.y - this.dragStart.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < 0.03) {
          this.state.bindings.push({
            type: "chopstick",
            x: this.dragStart.x,
            y: this.dragStart.y,
            size: this.toolSize,
            angle: this.toolAngle,
            length: 0.24,
          });
        } else {
          this.state.bindings.push({
            type: "chopstick",
            x: (this.dragStart.x + this.dragCurrent.x) / 2,
            y: (this.dragStart.y + this.dragCurrent.y) / 2,
            size: this.toolSize,
            angle: Math.atan2(dy, dx),
            length: Math.min(0.45, Math.max(0.08, dist / 2)),
          });
        }

        this.dragStart = null;
        this.dragCurrent = null;
        this.renderBoard();
        this.onChange();
      }
    };

    this.canvas.addEventListener("pointerup", finishDrag);
    this.canvas.addEventListener("pointercancel", finishDrag);
  }

  _eraseNearest(x, y) {
    const bestIdx = this._findNearestIndex(x, y, 0.14);
    if (bestIdx !== -1) {
      this.onBeforeMutate();
      this.state.bindings.splice(bestIdx, 1);
      if (this.selectedIndex === bestIdx) {
        this.selectedIndex = -1;
        this.onSelectChange(null, -1);
      }
      this.renderBoard();
      this.onChange();
    }
  }

  renderBoard() {
    const { width: w, height: h } = this.canvas;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    // 1. 原胚布底色
    ctx.fillStyle = "#f7f3ea";
    ctx.fillRect(0, 0, w, h);

    // 2. 細微摺布織紋格線
    ctx.strokeStyle = "rgba(35, 66, 107, 0.06)";
    ctx.lineWidth = 1;
    for (let i = 16; i < w; i += 16) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(w, i);
      ctx.stroke();
    }

    // 3. 若有摺疊，顯示摺邊與摺疊提示線
    if (this.state.folds.length > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(35, 66, 107, 0.25)";
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(4, 4, w - 8, h - 8);

      if (this.state.folds.includes("diag")) {
        ctx.fillStyle = "rgba(228, 223, 211, 0.72)";
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(w, 0);
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(w, h);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. 繪製已綁紮的防染工具
    this.state.bindings.forEach((item, idx) => {
      this._drawItem(ctx, item, w, h, idx === this.selectedIndex);
    });

    // 5. 正在拖曳拉筷子時的即時預覽線
    if (this.isDragging && this.dragMode === "chopstick" && this.dragStart && this.dragCurrent) {
      ctx.save();
      ctx.strokeStyle = "rgba(139, 90, 43, 0.7)";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(this.dragStart.x * w, this.dragStart.y * h);
      ctx.lineTo(this.dragCurrent.x * w, this.dragCurrent.y * h);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawItem(ctx, item, w, h, isSelected = false) {
    const px = item.x * w;
    const py = item.y * h;
    const r = (item.size || 0.11) * w;

    ctx.save();
    ctx.translate(px, py);

    if (isSelected) {
      ctx.save();
      ctx.strokeStyle = "#d97706";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(18, r * 1.15), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (item.type === "marble") {
      ctx.fillStyle = "rgba(35, 66, 107, 0.12)";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
      ctx.fill();

      const grad = ctx.createRadialGradient(-r * 0.18, -r * 0.18, r * 0.08, 0, 0, r * 0.52);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.55, "#87b0d6");
      grad.addColorStop(1, "#2a4e7a");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#b35c37";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.stroke();
    } else if (item.type === "chopstick") {
      ctx.rotate(item.angle || 0);
      const halfLen = (item.length || 0.24) * w;
      const stickW = Math.max(4, r * 0.28);

      ctx.fillStyle = "rgba(35, 66, 107, 0.1)";
      ctx.fillRect(-halfLen, -stickW * 1.1, halfLen * 2, stickW * 2.2);

      ctx.fillStyle = "#b98b56";
      ctx.strokeStyle = "#7a542c";
      ctx.lineWidth = 1;
      ctx.fillRect(-halfLen, -stickW * 0.65, halfLen * 2, stickW * 0.5);
      ctx.strokeRect(-halfLen, -stickW * 0.65, halfLen * 2, stickW * 0.5);
      ctx.fillRect(-halfLen, stickW * 0.15, halfLen * 2, stickW * 0.5);
      ctx.strokeRect(-halfLen, stickW * 0.15, halfLen * 2, stickW * 0.5);
    } else if (item.type === "clamp") {
      ctx.rotate(item.angle || 0);
      const hw = r * 0.85;
      const hh = r * 0.52;

      ctx.fillStyle = "rgba(166, 118, 72, 0.85)";
      ctx.strokeStyle = "#5c3d21";
      ctx.lineWidth = 1.5;
      ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
      ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);

      ctx.strokeStyle = "#3a4552";
      ctx.beginPath();
      ctx.moveTo(0, -hh);
      ctx.lineTo(0, hh);
      ctx.stroke();
    } else if (item.type === "thread") {
      ctx.strokeStyle = "rgba(35, 66, 107, 0.35)";
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8);
        ctx.stroke();
      }
      ctx.fillStyle = "#c95b42";
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(4, r * 0.2), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
