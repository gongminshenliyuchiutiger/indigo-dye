// 攝影與錄影：比例／尺寸選擇、可拖曳縮放的裁切預覽框、高解析拍照、WebM / MP4 錄影
export class Capture {
  constructor({ stage, canvas, renderer, renderFn, audio, onPhoto, toast }) {
    Object.assign(this, { stage, canvas, renderer, renderFn, audio, onPhoto, toast });
    this.active = false;
    this.ratio = '16:9';
    this.frame = { x: 0, y: 0, w: 100, h: 100 };
    this.recording = false;
    this.layer = document.getElementById('crop-layer');
    this.box = document.getElementById('crop-box');
    this.label = document.getElementById('crop-label');
    this.bar = document.getElementById('capture-bar');
    this.inW = document.getElementById('out-w');
    this.inH = document.getElementById('out-h');
    this.fmt = document.getElementById('rec-format');
    this.btnRec = document.getElementById('btn-rec');
    this.recTime = document.getElementById('rec-time');
    this._bind();
    this._initFormats();
  }

  _initFormats() {
    const opts = [];
    const MR = window.MediaRecorder;
    if (MR) {
      const mp4 = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4'].find(t => MR.isTypeSupported(t));
      const webm = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(t => MR.isTypeSupported(t));
      if (webm) opts.push({ id: 'webm', label: 'WebM', mime: webm });
      if (mp4) opts.push({ id: 'mp4', label: 'MP4', mime: mp4 });
    }
    this.formats = opts;
    this.fmt.innerHTML = opts.length ? opts.map(o => `<option value="${o.id}">${o.label}</option>`).join('') : '<option>不支援錄影</option>';
    if (!opts.length) { this.btnRec.disabled = true; this.fmt.disabled = true; }
  }

  _bind() {
    document.querySelectorAll('#ratio-group .chip').forEach(b => b.addEventListener('click', () => {
      if (this.recording) return;
      document.querySelectorAll('#ratio-group .chip').forEach(c => c.classList.toggle('active', c === b));
      this.ratio = b.dataset.ratio;
      this.inH.readOnly = this.ratio !== 'custom';
      this.fitFrame();
    }));
    this.inW.addEventListener('input', () => { if (this.ratio === 'custom') this.fitFrame(); else this._updateLabel(); });
    this.inH.addEventListener('input', () => { if (this.ratio === 'custom') this.fitFrame(); });
    document.getElementById('btn-shot').addEventListener('click', () => this.shoot());
    this.btnRec.addEventListener('click', () => this.recording ? this.stopRec() : this.startRec());
    document.getElementById('btn-cap-close').addEventListener('click', () => this.close());

    // 拖曳移動 / 縮放裁切框
    const handle = document.getElementById('crop-handle');
    let drag = null;
    const down = (e, mode) => {
      if (this.recording) return;
      e.preventDefault(); e.stopPropagation();
      drag = { mode, sx: e.clientX, sy: e.clientY, f: { ...this.frame } };
      (e.target).setPointerCapture?.(e.pointerId);
    };
    this.box.addEventListener('pointerdown', e => { if (e.target.closest('#crop-handle')) return; down(e, 'move'); });
    handle.addEventListener('pointerdown', e => down(e, 'resize'));
    window.addEventListener('pointermove', e => {
      if (!drag) return;
      const W = this.stage.clientWidth, Hh = this.stage.clientHeight;
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      const f = this.frame;
      if (drag.mode === 'move') {
        f.x = Math.min(Math.max(0, drag.f.x + dx), W - f.w);
        f.y = Math.min(Math.max(0, drag.f.y + dy), Hh - f.h);
      } else {
        const r = this.ratioValue();
        let w = Math.max(60, drag.f.w + dx);
        let h = r ? w / r : Math.max(60, drag.f.h + dy);
        if (drag.f.x + w > W) { w = W - drag.f.x; if (r) h = w / r; }
        if (drag.f.y + h > Hh) { h = Hh - drag.f.y; if (r) w = h * r; }
        f.w = w; f.h = h;
      }
      this._apply();
    });
    window.addEventListener('pointerup', () => { drag = null; });
    window.addEventListener('resize', () => { if (this.active) this.fitFrame(); });
  }

  ratioValue() {
    if (this.ratio === 'free') return null;
    if (this.ratio === 'custom') {
      const w = +this.inW.value || 1920, h = +this.inH.value || 1080;
      return w / h;
    }
    const [a, b] = this.ratio.split(':').map(Number);
    return a / b;
  }

  open() {
    this.active = true;
    this.layer.hidden = false;
    this.bar.hidden = false;
    this.fitFrame();
  }

  close() {
    if (this.recording) this.stopRec();
    this.active = false;
    this.layer.hidden = true;
    this.bar.hidden = true;
    this.onClose && this.onClose();
  }

  fitFrame(scale = 0.84) {
    const W = this.stage.clientWidth;
    const barH = this.bar.offsetHeight || 0;
    const Hh = this.stage.clientHeight - barH - 24;
    const r = this.ratioValue() || W / Math.max(1, Hh);
    let w = W * scale, h = w / r;
    if (h > Hh * scale) { h = Hh * scale; w = h * r; }
    this.frame = { x: (W - w) / 2, y: Math.max(8, (Hh - h) / 2), w, h };
    this._apply();
  }

  _apply() {
    const f = this.frame;
    Object.assign(this.box.style, { left: f.x + 'px', top: f.y + 'px', width: f.w + 'px', height: f.h + 'px' });
    this._updateLabel();
  }

  outputSize() {
    let w = Math.round(+this.inW.value || 1920);
    w = Math.min(7680, Math.max(64, w));
    let h;
    if (this.ratio === 'custom') h = Math.min(7680, Math.max(64, Math.round(+this.inH.value || 1080)));
    else if (this.ratio === 'free') h = Math.round(w * this.frame.h / this.frame.w);
    else h = Math.round(w / this.ratioValue());
    return { w, h };
  }

  _updateLabel() {
    const { w, h } = this.outputSize();
    if (this.ratio !== 'custom') this.inH.value = h;
    this.label.textContent = `${w} × ${h} px`;
  }

  // 以提高像素比重新渲染後裁切，得到高解析照片
  shoot() {
    const { w: ow, h: oh } = this.outputSize();
    const f = this.frame, r = this.renderer;
    const oldPR = r.getPixelRatio();
    const cssW = this.canvas.clientWidth, cssH = this.canvas.clientHeight;
    const maxDim = Math.min(8192, r.capabilities.maxTextureSize || 4096);
    let pr = Math.max(oldPR, ow / f.w);
    pr = Math.min(pr, maxDim / cssW, maxDim / cssH, 6);
    r.setPixelRatio(pr); r.setSize(cssW, cssH, false);
    this.renderFn();
    const out = document.createElement('canvas');
    out.width = ow; out.height = oh;
    const c = out.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(this.canvas, f.x * pr, f.y * pr, f.w * pr, f.h * pr, 0, 0, ow, oh);
    r.setPixelRatio(oldPR); r.setSize(cssW, cssH, false);
    this.renderFn();
    const flash = document.getElementById('flash');
    flash.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => flash.classList.remove('on')));
    this.audio.sfx('shutter');
    this.onPhoto(out);
  }

  startRec() {
    const fmt = this.formats.find(o => o.id === this.fmt.value) || this.formats[0];
    if (!fmt) { this.toast('此瀏覽器不支援錄影'); return; }
    let { w, h } = this.outputSize();
    const k = Math.min(1, 1920 / Math.max(w, h));
    w = Math.round(w * k / 2) * 2; h = Math.round(h * k / 2) * 2;
    this.recCanvas = document.createElement('canvas');
    this.recCanvas.width = w; this.recCanvas.height = h;
    this.recCtx = this.recCanvas.getContext('2d');
    const stream = this.recCanvas.captureStream(30);
    if (document.getElementById('rec-audio').checked && this.audio.ensure()) {
      this.audio.streamDest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
    }
    let rec;
    try {
      rec = new MediaRecorder(stream, { mimeType: fmt.mime, videoBitsPerSecond: 8_000_000 });
    } catch (e) {
      this.toast('無法啟動錄影：' + e.message); return;
    }
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: fmt.mime.split(';')[0] });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `indigo-dye-${stamp()}.${fmt.id}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      this.toast(`影片已匯出（${fmt.label}，${w}×${h}）`);
    };
    rec.start(250);
    this.rec = rec;
    this.recording = true;
    this.recStart = performance.now();
    this.box.classList.add('rec');
    this.btnRec.classList.add('on');
    this.btnRec.querySelector('span').textContent = '停止錄影';
    this.btnRec.querySelector('i').className = 'fa-solid fa-stop';
    this.timer = setInterval(() => {
      const s = Math.floor((performance.now() - this.recStart) / 1000);
      this.recTime.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    }, 250);
  }

  stopRec() {
    if (!this.recording) return;
    this.recording = false;
    clearInterval(this.timer);
    this.recTime.textContent = '';
    try { this.rec.stop(); } catch (e) { /* 已停止 */ }
    this.box.classList.remove('rec');
    this.btnRec.classList.remove('on');
    this.btnRec.querySelector('span').textContent = '開始錄影';
    this.btnRec.querySelector('i').className = 'fa-solid fa-circle';
  }

  // 每幀渲染後呼叫：把裁切範圍畫進錄影畫布
  afterRender() {
    if (!this.recording) return;
    const pr = this.renderer.getPixelRatio();
    const f = this.frame;
    this.recCtx.drawImage(this.canvas, f.x * pr, f.y * pr, f.w * pr, f.h * pr, 0, 0, this.recCanvas.width, this.recCanvas.height);
  }
}

export function stamp() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
