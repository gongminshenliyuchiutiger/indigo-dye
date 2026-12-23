// 浸染計算：依摺疊狀態、層序、摺線與工具防染，計算每次浸泡吸收的新鮮（未氧化）染料量
import { RES, H, CLOTHS } from './config.js';
import { makeFolder } from './fold.js';
import { prepareTools, toolResist } from './tools.js';
import { fbm, vnoise } from './noise.js';

let fields = null;
// 布面固定雜訊場（纖維不均、暈染偏移），只需計算一次
function getFields() {
  if (fields) return fields;
  const n = RES * RES;
  const bx = new Float32Array(n), by = new Float32Array(n), fib = new Float32Array(n);
  for (let j = 0; j < RES; j++) {
    const cv = ((j + 0.5) / RES * 2 - 1) * H;
    for (let i = 0; i < RES; i++) {
      const cu = ((i + 0.5) / RES * 2 - 1) * H;
      const k = j * RES + i;
      bx[k] = fbm(cu * 3.1, cv * 3.1, 3, 101) - 0.5 + (vnoise(cu * 22, cv * 22, 7) - 0.5) * 0.5;
      by[k] = fbm(cu * 3.1 + 9, cv * 3.1 - 4, 3, 202) - 0.5 + (vnoise(cu * 22 + 3, cv * 22, 8) - 0.5) * 0.5;
      fib[k] = fbm(cu * 5, cv * 5, 4, 303) * 0.65 + vnoise(cu * 60, cv * 9, 404) * 0.2 + vnoise(cu * 9, cv * 60, 505) * 0.15;
    }
  }
  fields = { bx, by, fib };
  return fields;
}

export function warmup() { getFields(); }

// state: { cloth, fold, tools, D }；opts: { soak(分), conc(0..1) }
export function computeDip(state, opts) {
  const { fold, tools, cloth, D } = state;
  const f = getFields();
  const folder = makeFolder(fold);
  const absorb = (CLOTHS[cloth] || CLOTHS.cotton).absorb;
  const soakF = 1 - Math.exp(-opts.soak / 3);
  const strength = 1.05 * opts.conc * soakF * absorb;
  const press = (fold.press ?? 70) / 100;
  const ptools = prepareTools(tools);
  const lrange = folder.lmax - folder.lmin;
  const isFold = fold.type !== 'none' && fold.type !== 'crumple';
  const isCrumple = fold.type === 'crumple';
  const edgeW = 0.035 + 0.11 * (1 - press) + 0.03 * soakF;
  const F = new Float32Array(RES * RES);

  for (let j = 0; j < RES; j++) {
    const cv = ((j + 0.5) / RES * 2 - 1) * H;
    for (let i = 0; i < RES; i++) {
      const idx = j * RES + i;
      const cu = ((i + 0.5) / RES * 2 - 1) * H;
      const o = folder.map(cu, cv);
      let e = 1;
      if (isFold) {
        // 內層布面互相貼合 → 吃色較少；摺線處染液滲入 → 深色線
        const depth = lrange > 0 ? Math.min(o.layer - folder.lmin, folder.lmax - o.layer) : 0;
        const inner = Math.min(1, depth / 2.5);
        const face = 1 - press * (0.32 + 0.48 * inner) * (1 - 0.25 * soakF);
        const ew = Math.max(0.012, edgeW * (0.55 + 0.9 * f.fib[idx] + f.bx[idx] * 0.8));
        const edgeF = Math.exp(-o.edge / ew);
        e = face + (1 - face) * edgeF;
      } else if (isCrumple) {
        const ridge = Math.pow(o.crease, 2.2 + 2.5 * press);
        const face = 1 - press * 0.88;
        e = face + (1 - face) * ridge;
      }
      if (ptools.length) {
        let keep = 1;
        const nx = f.bx[idx], ny = f.by[idx];
        for (let t = 0; t < ptools.length; t++) {
          const R = toolResist(ptools[t], o.x, o.y, nx, ny, soakF);
          if (R > 0) keep *= 1 - R;
        }
        e *= keep;
      }
      e *= 0.8 + 0.4 * f.fib[idx];
      const cur = D[idx];
      F[idx] = Math.max(0, strength * e * (1 - cur / 4.3));
    }
  }
  return F;
}

export function averageDepth(D) {
  let s = 0;
  for (let i = 0; i < D.length; i += 7) s += D[i];
  return s / Math.ceil(D.length / 7);
}
