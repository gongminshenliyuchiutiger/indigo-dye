// 摺疊數學：把布料上每一點映射到「摺疊後」的位置、層序與距摺線距離。
// 採用封閉式／反射群方式，可同時用於 3D 幾何與防染遮罩計算，
// 因此夾在摺疊布疊上的工具會在攤開後產生對稱重複的花紋（如真實板締絞）。
import { H } from './config.js';
import { fbm } from './noise.js';

export const FOLD_TYPES = {
  none:      { name: '攤平' },
  accordion: { name: '平摺', countLabel: '摺數' },
  grid:      { name: '方形摺', countLabel: '第一向摺數' },
  triangle:  { name: '三角摺', countLabel: '列數' },
  fan:       { name: '扇形摺', countLabel: '扇褶數' },
  crumple:   { name: '揉捏' },
};

export function defaultFold() {
  return { type: 'none', count: 4, count2: 4, angle: 0, press: 70, seed: 7 };
}

const SQ3 = Math.sqrt(3);
const TAU = Math.PI * 2;
const C30 = 0.8660254037844386;

export function makeFolder(fold) {
  const type = fold.type || 'none';
  const n = Math.max(1, Math.round(fold.count || 4));
  const ang = (fold.angle || 0) * Math.PI / 180;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const seed = (fold.seed | 0) || 1;
  const o = { x: 0, y: 0, layer: 0, edge: 9, crease: 0, h: 0 };
  let raw;

  switch (type) {
    case 'accordion': {
      const w = 2 * H / n;
      raw = (u, v) => {
        const qx = u * ca + v * sa, qy = -u * sa + v * ca;
        const xx = qx + H;
        const k = Math.floor(xx / w);
        let f = xx - k * w;
        if (k & 1) f = w - f;
        const fx = f - w / 2;
        o.x = fx * ca - qy * sa; o.y = fx * sa + qy * ca;
        o.layer = k; o.edge = Math.min(f, w - f);
      };
      break;
    }
    case 'grid': {
      const m = Math.max(1, Math.round(fold.count2 || n));
      const wx = 2 * H / n, wy = 2 * H / m;
      raw = (u, v) => {
        const qx = u * ca + v * sa + H, qy = -u * sa + v * ca + H;
        const kx = Math.floor(qx / wx); let fx = qx - kx * wx; if (kx & 1) fx = wx - fx;
        const ky = Math.floor(qy / wy); let fy = qy - ky * wy; if (ky & 1) fy = wy - fy;
        const X = fx - wx / 2, Y = fy - wy / 2;
        o.x = X * ca - Y * sa; o.y = X * sa + Y * ca;
        o.layer = ky * n + ((ky & 1) ? (n - 1 - kx) : kx);
        o.edge = Math.min(fx, wx - fx, fy, wy - fy);
      };
      break;
    }
    case 'triangle': {
      const rows = n;
      const h = 2 * H / rows;
      const a = 2 * h / SQ3;
      raw = (u, v) => {
        let px = u * ca + v * sa + H, py = -u * sa + v * ca + H;
        // 三角格點編號（決定層序）
        const s = py / h, r = (px - py / SQ3) / a;
        const j = Math.floor(s), i = Math.floor(r);
        const up = ((r - i) + (s - j)) > 1 ? 1 : 0;
        // 以三條邊反覆反射，摺入基本三角形（萬花筒摺）
        for (let it = 0; it < 96; it++) {
          let moved = false;
          if (py < 0) { py = -py; moved = true; }
          let d = px * C30 - py * 0.5;
          if (d < 0) { px -= 2 * d * C30; py += d; moved = true; }
          d = -(px - a) * C30 - py * 0.5;
          if (d < 0) { px += 2 * d * C30; py += d; moved = true; }
          if (!moved) break;
        }
        const e1 = py, e2 = px * C30 - py * 0.5, e3 = -(px - a) * C30 - py * 0.5;
        const X = px - a / 2, Y = py - h / 3;
        o.x = X * ca - Y * sa; o.y = X * sa + Y * ca;
        const t = 2 * i + up + 64;
        o.layer = t * rows + ((t & 1) ? (rows - 1 - j) : j);
        o.edge = Math.max(0, Math.min(e1, e2, e3));
      };
      break;
    }
    case 'fan': {
      const sectors = Math.max(4, 2 * n);
      const D = TAU / sectors;
      raw = (u, v) => {
        const r = Math.hypot(u, v);
        let th = Math.atan2(v, u) - ang;
        th = ((th % TAU) + TAU) % TAU;
        const k = Math.floor(th / D);
        let f = th - k * D;
        if (k & 1) f = D - f;
        const fin = f - D / 2 - Math.PI / 2;
        o.x = r * Math.cos(fin); o.y = r * Math.sin(fin);
        o.layer = k;
        o.edge = r * Math.sin(Math.min(f, D - f));
      };
      break;
    }
    case 'crumple': {
      raw = (u, v) => {
        const nx = fbm(u * 0.9 + 3.1, v * 0.9 - 1.7, 3, seed) - 0.5;
        const ny = fbm(u * 0.9 - 5.3, v * 0.9 + 2.9, 3, seed + 5) - 0.5;
        o.x = u * 0.58 + nx * 0.95;
        o.y = v * 0.58 + ny * 0.95;
        const c = fbm(u * 2.3 + 7.7, v * 2.3 - 3.3, 4, seed + 11);
        o.crease = 1 - Math.abs(c * 2 - 1);
        o.h = c;
        o.layer = 0; o.edge = 9;
      };
      break;
    }
    default: {
      raw = (u, v) => { o.x = u; o.y = v; o.layer = 0; o.edge = 9; o.crease = 0; o.h = 0; };
    }
  }

  // 取樣求邊界以置中、層序範圍
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity, lmin = Infinity, lmax = -Infinity;
  const S = 64;
  for (let j = 0; j <= S; j++) {
    for (let i = 0; i <= S; i++) {
      raw(-H + 2 * H * i / S, -H + 2 * H * j / S);
      if (o.x < minx) minx = o.x; if (o.x > maxx) maxx = o.x;
      if (o.y < miny) miny = o.y; if (o.y > maxy) maxy = o.y;
      if (o.layer < lmin) lmin = o.layer; if (o.layer > lmax) lmax = o.layer;
    }
  }
  const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2;

  return {
    type, o, lmin, lmax,
    halfW: (maxx - minx) / 2, halfD: (maxy - miny) / 2,
    map(u, v) { raw(u, v); o.x -= cx; o.y -= cy; return o; },
  };
}
