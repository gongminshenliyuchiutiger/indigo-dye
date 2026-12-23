// 藝術後製：題字（多字體、直書）、傳統印章落款（方／圓、陰刻／陽刻），可拖曳排版並匯出
import { stamp } from './capture.js';
import { vnoise } from './noise.js';

export const FONTS = [
  { id: 'serif', name: '明體', family: 'Noto Serif TC', weight: 600 },
  { id: 'kai', name: '楷書', family: 'LXGW WenKai TC', weight: 400 },
  { id: 'hand', name: '手寫體', family: 'Iansui', weight: 400 },
  { id: 'round', name: '圓體', family: 'Huninn', weight: 400 },
  { id: 'sans', name: '無襯線體', family: 'Noto Sans TC', weight: 500 },
];

let uid = 1;

export class Editor {
  constructor(root, { toast, audio }) {
    this.root = root; this.toast = toast; this.audio = audio;
    this.cv = root.querySelector('#ed-canvas');
    this.ctx = this.cv.getContext('2d');
    this.layers = [];
    this.sel = null;
    this.seal = { shape: 'square', style: 'yin', color: '#b8322a' };
    const $ = s => root.querySelector(s);
    this.el = {
      text: $('#ed-text'), font: $('#ed-font'), size: $('#ed-size'), sizeOut: $('#ed-size-out'),
      color: $('#ed-color'), vertical: $('#ed-vertical'),
      sealText: $('#ed-seal-text'), sealSize: $('#ed-seal-size'), sealSizeOut: $('#ed-seal-size-out'),
      list: $('#ed-layers'),
    };
    this.el.font.innerHTML = FONTS.map(f => `<option value="${f.id}" style="font-family:'${f.family}'">${f.name}（${f.family}）</option>`).join('');
    this.el.font.value = 'kai';
    this._bind();
  }

  _bind() {
    const r = this.root, el = this.el;
    r.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => this.close()));
    r.addEventListener('pointerdown', e => { if (e.target === r) this.close(); });
    r.querySelectorAll('#ed-tabs .tab').forEach(t => t.addEventListener('click', () => this._tab(t.dataset.tab)));

    const onText = () => {
      el.sizeOut.textContent = el.size.value;
      if (this.sel && this.sel.type === 'text') {
        Object.assign(this.sel, { text: el.text.value, font: el.font.value, size: +el.size.value, color: el.color.value, vertical: el.vertical.checked });
        this.render(); this._list();
      }
    };
    [el.text, el.font, el.size, el.color, el.vertical].forEach(i => i.addEventListener('input', onText));
    el.font.addEventListener('change', () => this._loadFonts().then(() => this.render()));
    r.querySelectorAll('.swatches[data-for="ed-color"] button').forEach(b => b.addEventListener('click', () => { el.color.value = b.dataset.c; onText(); }));
    r.querySelector('#ed-add-text').addEventListener('click', () => this.addText());

    const chipPick = (sel, key) => r.querySelectorAll(sel + ' .chip').forEach(b => b.addEventListener('click', () => {
      r.querySelectorAll(sel + ' .chip').forEach(c => c.classList.toggle('active', c === b));
      this.seal[key] = b.dataset.v; onSeal();
    }));
    const onSeal = () => {
      el.sealSizeOut.textContent = el.sealSize.value + '%';
      if (this.sel && this.sel.type === 'seal') {
        Object.assign(this.sel, { text: el.sealText.value || '印', size: +el.sealSize.value, shape: this.seal.shape, style: this.seal.style, color: this.seal.color });
        this.sel.img = null; this.render(); this._list();
      }
    };
    chipPick('#ed-seal-shape', 'shape');
    chipPick('#ed-seal-style', 'style');
    r.querySelectorAll('#ed-seal-colors button').forEach(b => b.addEventListener('click', () => {
      r.querySelectorAll('#ed-seal-colors button').forEach(c => c.classList.toggle('active', c === b));
      this.seal.color = b.dataset.c; onSeal();
    }));
    [el.sealText, el.sealSize].forEach(i => i.addEventListener('input', onSeal));
    r.querySelector('#ed-add-seal').addEventListener('click', () => this.addSeal());
    r.querySelector('#ed-dl-png').addEventListener('click', () => this.download('png'));
    r.querySelector('#ed-dl-jpg').addEventListener('click', () => this.download('jpg'));

    // 畫布拖曳
    let drag = null;
    const toImg = e => {
      const rc = this.cv.getBoundingClientRect();
      return { x: (e.clientX - rc.left) * this.cv.width / rc.width, y: (e.clientY - rc.top) * this.cv.height / rc.height };
    };
    this.cv.addEventListener('pointerdown', e => {
      const p = toImg(e);
      const hit = [...this.layers].reverse().find(L => L._bb && p.x >= L._bb.x && p.x <= L._bb.x + L._bb.w && p.y >= L._bb.y && p.y <= L._bb.y + L._bb.h);
      this.select(hit || null);
      if (hit) {
        drag = { L: hit, sx: p.x, sy: p.y, ox: hit.x, oy: hit.y };
        this.cv.setPointerCapture(e.pointerId);
        this.cv.style.cursor = 'grabbing';
      }
    });
    this.cv.addEventListener('pointermove', e => {
      const p = toImg(e);
      if (drag) {
        drag.L.x = Math.min(1, Math.max(0, drag.ox + (p.x - drag.sx) / this.cv.width));
        drag.L.y = Math.min(1, Math.max(0, drag.oy + (p.y - drag.sy) / this.cv.height));
        this.render();
      } else {
        const over = this.layers.some(L => L._bb && p.x >= L._bb.x && p.x <= L._bb.x + L._bb.w && p.y >= L._bb.y && p.y <= L._bb.y + L._bb.h);
        this.cv.style.cursor = over ? 'grab' : 'default';
      }
    });
    this.cv.addEventListener('pointerup', () => { drag = null; this.cv.style.cursor = 'default'; });
    window.addEventListener('keydown', e => {
      if (this.root.hidden) return;
      if (e.key === 'Escape') this.close();
      if ((e.key === 'Delete') && this.sel && document.activeElement.tagName !== 'TEXTAREA' && document.activeElement.tagName !== 'INPUT') this.remove(this.sel);
    });
  }

  _tab(name) {
    this.root.querySelectorAll('#ed-tabs .tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
    this.root.querySelectorAll('.tab-pane').forEach(p => p.classList.toggle('active', p.dataset.pane === name));
  }

  _loadFonts() {
    if (!document.fonts) return Promise.resolve();
    const sample = '藍染靛青一期一會' + (this.el.text.value || '') + (this.el.sealText.value || '') + this.layers.map(l => l.text).join('');
    return Promise.all(FONTS.map(f => document.fonts.load(`${f.weight} 40px "${f.family}"`, sample).catch(() => null)))
      .then(() => document.fonts.load(`900 40px "Noto Serif TC"`, sample).catch(() => null));
  }

  open(img) {
    this.base = img;
    this.cv.width = img.width; this.cv.height = img.height;
    this.layers = []; this.sel = null;
    this.root.hidden = false;
    this._tab('text');
    this.render(); this._list();
    this._loadFonts().then(() => this.render());
  }

  close() { this.root.hidden = true; }

  addText() {
    const el = this.el;
    if (!el.text.value.trim()) { this.toast('請先輸入題字內容'); return; }
    const L = { id: uid++, type: 'text', text: el.text.value, font: el.font.value, size: +el.size.value, color: el.color.value, vertical: el.vertical.checked, x: el.vertical.checked ? 0.14 : 0.5, y: el.vertical.checked ? 0.3 : 0.12 };
    this.layers.push(L);
    this._loadFonts().then(() => { this.select(L); this.render(); });
  }

  addSeal() {
    const L = { id: uid++, type: 'seal', text: (this.el.sealText.value || '藍染').slice(0, 4), size: +this.el.sealSize.value, shape: this.seal.shape, style: this.seal.style, color: this.seal.color, x: 0.86, y: 0.82 };
    this.layers.push(L);
    this.audio && this.audio.sfx('place');
    this._loadFonts().then(() => { L.img = null; this.select(L); this.render(); });
  }

  remove(L) {
    this.layers = this.layers.filter(x => x !== L);
    if (this.sel === L) this.sel = null;
    this.render(); this._list();
  }

  select(L) {
    this.sel = L;
    const el = this.el;
    if (L && L.type === 'text') {
      el.text.value = L.text; el.font.value = L.font; el.size.value = L.size; el.sizeOut.textContent = L.size;
      el.color.value = L.color; el.vertical.checked = L.vertical;
      this._tab('text');
    } else if (L && L.type === 'seal') {
      el.sealText.value = L.text; el.sealSize.value = L.size; el.sealSizeOut.textContent = L.size + '%';
      Object.assign(this.seal, { shape: L.shape, style: L.style, color: L.color });
      this.root.querySelectorAll('#ed-seal-shape .chip').forEach(c => c.classList.toggle('active', c.dataset.v === L.shape));
      this.root.querySelectorAll('#ed-seal-style .chip').forEach(c => c.classList.toggle('active', c.dataset.v === L.style));
      this.root.querySelectorAll('#ed-seal-colors button').forEach(c => c.classList.toggle('active', c.dataset.c === L.color));
      this._tab('seal');
    }
    this.render(); this._list();
  }

  _list() {
    const ul = this.el.list;
    if (!this.layers.length) { ul.innerHTML = '<li class="empty">尚未新增題字或印章</li>'; return; }
    ul.innerHTML = '';
    this.layers.slice().reverse().forEach(L => {
      const li = document.createElement('li');
      li.className = L === this.sel ? 'active' : '';
      li.innerHTML = `<i class="fa-solid ${L.type === 'text' ? 'fa-font' : 'fa-stamp'}"></i><span></span><button aria-label="刪除"><i class="fa-solid fa-trash-can"></i></button>`;
      li.querySelector('span').textContent = (L.type === 'seal' ? '印章：' : '') + L.text.replace(/\n/g, ' ');
      li.addEventListener('click', e => { if (e.target.closest('button')) { this.remove(L); return; } this.select(L); });
      ul.appendChild(li);
    });
  }

  render(final = false) {
    const c = this.ctx, W = this.cv.width, Hh = this.cv.height;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, W, Hh);
    if (this.base) c.drawImage(this.base, 0, 0);
    for (const L of this.layers) {
      if (L.type === 'text') this._drawText(L);
      else this._drawSeal(L);
    }
    if (!final && this.sel && this.sel._bb) {
      const b = this.sel._bb, pad = Math.max(4, W * 0.006);
      c.save();
      c.setLineDash([W * 0.008, W * 0.006]);
      c.lineWidth = Math.max(1.5, W * 0.0015);
      c.strokeStyle = 'rgba(255,255,255,.95)';
      c.strokeRect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2);
      c.strokeStyle = 'rgba(30,58,95,.9)';
      c.lineDashOffset = W * 0.007;
      c.strokeRect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2);
      c.restore();
    }
  }

  _drawText(L) {
    const c = this.ctx, W = this.cv.width, Hh = this.cv.height;
    const f = FONTS.find(x => x.id === L.font) || FONTS[0];
    const px = L.size * W / 1080;
    c.save();
    c.font = `${f.weight} ${px}px "${f.family}", "Noto Serif TC", serif`;
    c.fillStyle = L.color;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const lines = L.text.split('\n');
    const cx = L.x * W, cy = L.y * Hh;
    let bw, bh;
    if (L.vertical) {
      const colW = px * 1.45, chH = px * 1.12;
      const maxLen = Math.max(...lines.map(l => [...l].length), 1);
      bw = colW * lines.length; bh = chH * maxLen;
      const x0 = cx + bw / 2, y0 = cy - bh / 2;
      lines.forEach((line, ci) => {
        [...line].forEach((ch, ri) => c.fillText(ch, x0 - colW * (ci + 0.5), y0 + chH * (ri + 0.5)));
      });
    } else {
      const lh = px * 1.4;
      bw = Math.max(...lines.map(l => c.measureText(l).width), px);
      bh = lh * lines.length;
      lines.forEach((line, i) => c.fillText(line, cx, cy - bh / 2 + lh * (i + 0.5)));
    }
    c.restore();
    L._bb = { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
  }

  _drawSeal(L) {
    const c = this.ctx, W = this.cv.width, Hh = this.cv.height;
    const S = Math.round(L.size / 100 * Math.min(W, Hh) * 1.6);
    if (!L.img || L.img.width !== S) L.img = makeSeal(L, S);
    const x = L.x * W - S / 2, y = L.y * Hh - S / 2;
    c.save();
    c.globalAlpha = 0.94;
    c.globalCompositeOperation = 'multiply';
    c.drawImage(L.img, x, y);
    c.restore();
    L._bb = { x, y, w: S, h: S };
  }

  download(type) {
    this.render(true);
    const mime = type === 'png' ? 'image/png' : 'image/jpeg';
    this.cv.toBlob(blob => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `indigo-dye-${stamp()}.${type}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      this.toast(`已下載 ${type.toUpperCase()}（${this.cv.width}×${this.cv.height}）`);
      this.render(false);
    }, mime, 0.93);
  }
}

// ---------- 印章生成 ----------
function makeSeal(L, S) {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const chars = [...(L.text || '印').trim()].slice(0, 4);
  const round = L.shape === 'round';
  g.fillStyle = L.color; g.strokeStyle = L.color;
  const m = S * 0.04;
  const path = () => {
    g.beginPath();
    if (round) g.arc(S / 2, S / 2, S / 2 - m, 0, Math.PI * 2);
    else roundRect(g, m, m, S - 2 * m, S - 2 * m, S * 0.035);
  };
  const inset = round ? S * 0.22 : S * 0.13;
  if (L.style === 'yin') {
    // 陰刻（白文）：朱底白字
    path(); g.fill();
    g.globalCompositeOperation = 'destination-out';
    drawChars(g, chars, S, inset, round);
    g.globalCompositeOperation = 'source-over';
  } else {
    // 陽刻（朱文）：朱字朱框
    path(); g.lineWidth = S * 0.055; g.stroke();
    if (round) { g.beginPath(); g.arc(S / 2, S / 2, S / 2 - m - S * 0.07, 0, Math.PI * 2); g.lineWidth = S * 0.012; g.stroke(); }
    drawChars(g, chars, S, inset + S * 0.02, round);
  }
  distress(g, S);
  return c;
}

function drawChars(g, chars, S, inset, round) {
  const x0 = inset, y0 = inset, w = S - inset * 2;
  let cells;
  switch (chars.length) {
    case 1: cells = [[x0, y0, w, w]]; break;
    case 2: cells = [[x0 + w / 2, y0, w / 2, w], [x0, y0, w / 2, w]]; break;
    case 3: cells = [[x0 + w / 2, y0, w / 2, w], [x0, y0, w / 2, w / 2], [x0, y0 + w / 2, w / 2, w / 2]]; break;
    default: cells = [[x0 + w / 2, y0, w / 2, w / 2], [x0 + w / 2, y0 + w / 2, w / 2, w / 2], [x0, y0, w / 2, w / 2], [x0, y0 + w / 2, w / 2, w / 2]];
  }
  chars.forEach((ch, i) => {
    const [cx, cy, cw, chh] = cells[i];
    const fs = cw * 0.98;
    g.save();
    g.font = `900 ${fs}px "Noto Serif TC", "LXGW WenKai TC", serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.translate(cx + cw / 2, cy + chh / 2);
    g.scale(1, chh / cw);
    g.fillText(ch, 0, fs * 0.05);
    g.restore();
  });
}

// 斑駁的鈐印質感
function distress(g, S) {
  const img = g.getImageData(0, 0, S, S);
  const d = img.data;
  const seed = Math.floor(Math.random() * 1000);
  const sc = S / 160;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4 + 3;
      if (!d[i]) continue;
      let a = d[i] / 255;
      const n = vnoise(x / (6 * sc), y / (6 * sc), seed);
      const n2 = vnoise(x / (1.6 * sc), y / (1.6 * sc), seed + 3);
      a *= 0.72 + 0.28 * n;
      if (n2 > 0.86 && n < 0.45) a *= 0.15;
      if (Math.random() < 0.01) a *= 0.2;
      d[i] = a * 255;
    }
  }
  g.putImageData(img, 0, 0);
}

function roundRect(g, x, y, w, h, r) {
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
}
