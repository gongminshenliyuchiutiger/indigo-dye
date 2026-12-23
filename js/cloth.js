// 3D 布料：網格、織紋材質、靛藍著色器、摺疊動畫、提起垂墜與入缸收攏姿態
import * as THREE from 'three';
import { H, RES, CLOTHS } from './config.js';
import { makeFolder } from './fold.js';
import { fbm, vnoise, mulberry32 } from './noise.js';

const weaveCache = {};

// 程序化生成平紋織布的顏色貼圖與法線貼圖
function makeWeave(kind) {
  if (weaveCache[kind]) return weaveCache[kind];
  const N = 256;
  const threads = { cotton: 32, linen: 16, silk: 64, gauze: 16 }[kind] || 32;
  const cell = N / threads;
  const rnd = mulberry32(kind.length * 977 + 13);
  const warpVar = Array.from({ length: threads }, () => 0.8 + 0.35 * rnd());
  const weftVar = Array.from({ length: threads }, () => 0.8 + 0.35 * rnd());
  const hgt = new Float32Array(N * N);
  const tone = new Float32Array(N * N);
  const gauze = kind === 'gauze';
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const tx = x / cell, ty = y / cell;
      const ix = Math.floor(tx), iy = Math.floor(ty);
      const fx = tx - ix, fy = ty - iy;
      const over = ((ix + iy) & 1) === 0;
      const wv = warpVar[ix % threads], fv = weftVar[iy % threads];
      let wW = (gauze ? 0.55 : 0.92) * wv, fW = (gauze ? 0.55 : 0.92) * fv;
      if (kind === 'linen') { wW *= 0.8 + 0.4 * vnoise(ix * 3.1, y / 18, 5); fW *= 0.8 + 0.4 * vnoise(x / 18, iy * 3.1, 6); }
      const warpProf = Math.max(0, 1 - Math.pow((fx - 0.5) * 2 / wW, 2));
      const weftProf = Math.max(0, 1 - Math.pow((fy - 0.5) * 2 / fW, 2));
      const warpH = Math.sqrt(warpProf) * (over ? 0.72 + 0.28 * Math.sin(Math.PI * fy) : 0.38);
      const weftH = Math.sqrt(weftProf) * (!over ? 0.72 + 0.28 * Math.sin(Math.PI * fx) : 0.38);
      const h = Math.max(warpH, weftH);
      const k = y * N + x;
      hgt[k] = h;
      let t = 0.84 + 0.16 * h + (vnoise(x / 7, y / 7, 9) - 0.5) * 0.05;
      if (gauze && h < 0.04) t = 0.72;
      if (kind === 'linen') t += (vnoise(x / 30, y / 3, 11) - 0.5) * 0.08;
      tone[k] = t;
    }
  }
  const cMap = document.createElement('canvas'); cMap.width = cMap.height = N;
  const cNor = document.createElement('canvas'); cNor.width = cNor.height = N;
  const im = cMap.getContext('2d').createImageData(N, N);
  const nm = cNor.getContext('2d').createImageData(N, N);
  const str = 2.2;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const k = y * N + x;
      const v = Math.max(0, Math.min(255, tone[k] * 255));
      im.data[k * 4] = v; im.data[k * 4 + 1] = v; im.data[k * 4 + 2] = v; im.data[k * 4 + 3] = 255;
      const hl = hgt[y * N + ((x - 1 + N) % N)], hr = hgt[y * N + ((x + 1) % N)];
      const hu = hgt[((y - 1 + N) % N) * N + x], hd = hgt[((y + 1) % N) * N + x];
      let nx = (hl - hr) * str, ny = (hu - hd) * str, nz = 1;
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      nm.data[k * 4] = (nx * 0.5 + 0.5) * 255;
      nm.data[k * 4 + 1] = (ny * 0.5 + 0.5) * 255;
      nm.data[k * 4 + 2] = (nz * 0.5 + 0.5) * 255;
      nm.data[k * 4 + 3] = 255;
    }
  }
  cMap.getContext('2d').putImageData(im, 0, 0);
  cNor.getContext('2d').putImageData(nm, 0, 0);
  const map = new THREE.CanvasTexture(cMap);
  map.colorSpace = THREE.SRGBColorSpace;
  const normal = new THREE.CanvasTexture(cNor);
  for (const t of [map, normal]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  weaveCache[kind] = { map, normal };
  return weaveCache[kind];
}

const easeInOut = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export class Cloth {
  constructor() {
    const seg = this.seg = 160;
    const n = this.n = (seg + 1) * (seg + 1);
    this.group = new THREE.Group();
    this.group.name = 'clothGroup';

    const pos = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    this.cu = new Float32Array(n);
    this.cv = new Float32Array(n);
    this.wr = new Float32Array(n);
    for (let j = 0; j <= seg; j++) {
      for (let i = 0; i <= seg; i++) {
        const k = j * (seg + 1) + i;
        const s = i / seg, t = j / seg;
        uv[k * 2] = s; uv[k * 2 + 1] = t;
        const cu = (s * 2 - 1) * H, cv = (t * 2 - 1) * H;
        this.cu[k] = cu; this.cv[k] = cv;
        this.wr[k] = (fbm(cu * 1.1 + 4, cv * 1.1 - 2, 4, 77) - 0.5) * 0.05 + (vnoise(cu * 6, cv * 6, 78) - 0.5) * 0.006;
      }
    }
    const idx = [];
    for (let j = 0; j < seg; j++) {
      for (let i = 0; i < seg; i++) {
        const a = j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.geo = geo;

    // 各姿態頂點陣列
    this.base = new Float32Array(n * 3);   // 目前顯示的平放／摺疊狀態
    this.from = new Float32Array(n * 3);
    this.to = new Float32Array(n * 3);
    this.flatTarget = new Float32Array(n * 3);
    this.foldTarget = new Float32Array(n * 3);
    this.bunch = new Float32Array(n * 3);  // 入缸收攏
    this.poseT = 0;                        // 0 = base，1 = 姿態
    this.poseMix = 1;                      // 0 = 收攏，1 = 垂掛
    this.anim = null;
    this.preview = false;
    this.dirty = true;
    this.time = 0;
    this.onSettled = null;

    for (let k = 0; k < n; k++) {
      const cu = this.cu[k], cv = this.cv[k];
      this.flatTarget[k * 3] = cu; this.flatTarget[k * 3 + 1] = 0.006 + this.wr[k] * 0.5 + 0.012; this.flatTarget[k * 3 + 2] = cv;
      const nx = fbm(cu * 0.8 + 11, cv * 0.8, 3, 21) - 0.5, nz = fbm(cu * 0.8, cv * 0.8 - 9, 3, 22) - 0.5;
      const rr = (cu * cu + cv * cv) / (2 * H * H);
      this.bunch[k * 3] = cu * 0.26 + nx * 0.75;
      this.bunch[k * 3 + 1] = 0.08 + fbm(cu * 1.7, cv * 1.7, 3, 31) * 0.7 + (1 - rr) * 0.45;
      this.bunch[k * 3 + 2] = cv * 0.26 + nz * 0.75;
    }
    this.base.set(this.flatTarget);
    this.foldTarget.set(this.flatTarget);
    pos.set(this.flatTarget);

    // 染色資料貼圖：R = 已氧化深度 / 4，G = 新鮮染料 / 4
    this.dyeData = new Uint8Array(RES * RES * 4);
    for (let i = 0; i < RES * RES; i++) this.dyeData[i * 4 + 3] = 255;
    this.dyeTex = new THREE.DataTexture(this.dyeData, RES, RES, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.dyeTex.magFilter = THREE.LinearFilter;
    this.dyeTex.minFilter = THREE.LinearFilter;
    this.dyeTex.needsUpdate = true;

    this.uniforms = {
      dyeMap: { value: this.dyeTex },
      uOx: { value: 1 },
      uWet: { value: 0 },
    };

    const mat = new THREE.MeshPhysicalMaterial({
      color: '#f3efe6', roughness: 0.92, metalness: 0, side: THREE.DoubleSide,
      sheen: 0.6, sheenRoughness: 0.75, sheenColor: new THREE.Color('#ffffff'),
    });
    mat.defines = { USE_UV: '' };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform sampler2D dyeMap;
uniform float uOx;
uniform float uWet;`)
        .replace('#include <map_fragment>', `#include <map_fragment>
{
  vec4 dz = texture2D(dyeMap, vUv);
  float Dd = dz.r * 4.0;
  float Ff = dz.g * 4.0;
  vec3 absI = vec3(2.6, 1.55, 0.85);          // 靛藍（氧化後）
  vec3 absL = vec3(0.5, 0.16, 1.45);          // 隱色靛藍（黃綠）
  float ox = smoothstep(0.0, 1.0, uOx);
  vec3 dens = Dd * absI + Ff * mix(absL, absI, ox);
  diffuseColor.rgb *= exp(-dens);
  diffuseColor.rgb *= mix(1.0, 0.6, uWet);
}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.38, uWet);`);
    };
    this.material = mat;

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.name = 'cloth';
    this.group.add(this.mesh);

    this.folder = makeFolder({ type: 'none' });
    this.heightGrid = null;
    this._updateGeometry(true);
    this.setCloth('cotton');
  }

  setCloth(type) {
    const c = CLOTHS[type] || CLOTHS.cotton;
    const w = makeWeave(c.weave);
    const m = this.material;
    m.map = w.map; m.normalMap = w.normal;
    m.map.repeat.set(c.repeat, c.repeat);
    m.normalMap.repeat.set(c.repeat, c.repeat);
    m.normalScale.set(c.normal, c.normal);
    m.color.set(c.color);
    m.roughness = c.rough;
    m.sheen = c.sheen;
    m.sheenColor.set(c.sheenColor);
    m.needsUpdate = true;
    this.clothType = type;
  }

  _computeFoldTarget(fold) {
    const f = makeFolder(fold);
    this.folder = f;
    const arr = this.foldTarget;
    const n = this.n;
    if (fold.type === 'none') { arr.set(this.flatTarget); return; }
    const range = f.lmax - f.lmin + 1;
    const T = Math.min(0.016, 0.3 / range);
    for (let k = 0; k < n; k++) {
      const o = f.map(this.cu[k], this.cv[k]);
      let y;
      if (fold.type === 'crumple') {
        y = 0.04 + o.h * 0.6 + o.crease * 0.06 + this.wr[k] * 0.6;
      } else {
        y = 0.012 + (o.layer - f.lmin) * T + this.wr[k] * 0.12;
      }
      arr[k * 3] = o.x; arr[k * 3 + 1] = y; arr[k * 3 + 2] = o.y;
    }
  }

  // 設定摺疊（含動畫）
  setFold(fold, dur = 900) {
    this._computeFoldTarget(fold);
    this.foldType = fold.type;
    if (!this.preview) this._animateTo(this.foldTarget, dur);
  }

  setPreview(on, dur = 900) {
    this.preview = on;
    this._animateTo(on ? this.flatTarget : this.foldTarget, dur);
  }

  _animateTo(target, dur) {
    this.from.set(this.base);
    this.to.set(target);
    this.anim = { t: 0, dur: Math.max(1, dur) };
    if (dur <= 1) { this.base.set(target); this.anim = null; this._settle(); }
    this.dirty = true;
  }

  get animating() { return !!this.anim; }

  // 目前姿態在水平面上的最大半徑（用於入缸縮放）
  footprintRadius() {
    let r = 0;
    const b = this.base;
    for (let k = 0; k < this.n; k += 3) {
      const d = Math.hypot(b[k * 3], b[k * 3 + 2]);
      if (d > r) r = d;
    }
    return r;
  }

  setDye(D, F = null) {
    const d = this.dyeData;
    for (let i = 0, n = RES * RES; i < n; i++) {
      d[i * 4] = Math.min(255, Math.round(D[i] * 63.75));
      d[i * 4 + 1] = F ? Math.min(255, Math.round(F[i] * 63.75)) : 0;
    }
    this.dyeTex.needsUpdate = true;
  }

  update(dt) {
    this.time += dt;
    let changed = this.dirty;
    if (this.anim) {
      const a = this.anim;
      a.t = Math.min(1, a.t + dt * 1000 / a.dur);
      const e = easeInOut(a.t);
      const lift = Math.sin(Math.PI * e);
      const f = this.from, to = this.to, b = this.base;
      for (let k = 0; k < this.n; k++) {
        const i = k * 3;
        const dx = to[i] - f[i], dz = to[i + 2] - f[i + 2];
        b[i] = f[i] + dx * e;
        b[i + 2] = f[i + 2] + dz * e;
        b[i + 1] = f[i + 1] + (to[i + 1] - f[i + 1]) * e + lift * Math.min(0.7, Math.hypot(dx, dz) * 0.22);
      }
      changed = true;
      if (a.t >= 1) { this.anim = null; this.base.set(this.to); this._pendingSettle = true; }
    }
    if (this.poseT > 0.0001) changed = true;
    if (changed) {
      this._updateGeometry(false);
      this.dirty = false;
      if (this._pendingSettle) { this._pendingSettle = false; this._settle(); }
    }
  }

  _updateGeometry(final) {
    const p = this.geo.attributes.position.array;
    const b = this.base;
    const pt = this.poseT;
    if (pt <= 0.0001) {
      p.set(b);
    } else {
      const e = easeInOut(Math.min(1, pt));
      const mix = this.poseMix;
      const tm = this.time;
      const bu = this.bunch;
      for (let k = 0; k < this.n; k++) {
        const i = k * 3;
        const cu = this.cu[k], cv = this.cv[k];
        const down = (cv + H) / (2 * H);       // 0 = 提起的上緣，1 = 下緣
        // 垂掛：抓住一邊提起，產生自然縱向皺褶與擺動
        const hx = cu * 0.9 + Math.sin(cv * 1.3 + tm * 0.8) * 0.04 * down;
        const hy = -(cv + H) * 0.97 - 0.05;
        const hz = Math.sin(cu * 2.9 + 0.6) * 0.12 * (0.3 + down) + Math.sin(tm * 1.2 + cv * 0.8) * 0.06 * down + Math.sin(cu * 7.3) * 0.02 * down;
        const px = bu[i] + (hx - bu[i]) * mix;
        const py = bu[i + 1] + (hy - bu[i + 1]) * mix;
        const pz = bu[i + 2] + (hz - bu[i + 2]) * mix;
        p[i] = b[i] + (px - b[i]) * e;
        p[i + 1] = b[i + 1] + (py - b[i + 1]) * e;
        p[i + 2] = b[i + 2] + (pz - b[i + 2]) * e;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
    if (final) { this.geo.computeBoundingSphere(); this.geo.computeBoundingBox(); }
  }

  _settle() {
    this._updateGeometry(true);
    this._buildHeightGrid();
    if (this.onSettled) this.onSettled();
  }

  // 布面頂部高度網格（供工具擺放高度查詢）
  _buildHeightGrid() {
    const G = 160, R = 3.4;
    const grid = new Float32Array(G * G).fill(-1);
    const b = this.base;
    const toCell = v => Math.floor((v + R) / (2 * R) * G);
    for (let k = 0; k < this.n; k++) {
      const gx = toCell(b[k * 3]), gz = toCell(b[k * 3 + 2]);
      if (gx < 0 || gz < 0 || gx >= G || gz >= G) continue;
      const c = gz * G + gx;
      if (b[k * 3 + 1] > grid[c]) grid[c] = b[k * 3 + 1];
    }
    // 膨脹一格以填補空隙
    const out = new Float32Array(grid);
    for (let z = 1; z < G - 1; z++) {
      for (let x = 1; x < G - 1; x++) {
        let m = grid[z * G + x];
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) m = Math.max(m, grid[(z + dz) * G + x + dx]);
        out[z * G + x] = m;
      }
    }
    this.heightGrid = { grid: out, G, R };
  }

  heightAt(x, z) {
    const hg = this.heightGrid;
    if (!hg) return 0.02;
    const { grid, G, R } = hg;
    const gx = Math.floor((x + R) / (2 * R) * G), gz = Math.floor((z + R) / (2 * R) * G);
    if (gx < 0 || gz < 0 || gx >= G || gz >= G) return 0;
    const v = grid[gz * G + gx];
    return v < 0 ? 0 : v;
  }

  // 取得布料下緣（垂掛時）或隨機頂點的世界座標，用於滴落效果
  randomDripPoint(out) {
    const seg = this.seg;
    let k;
    if (this.poseT > 0.5 && this.poseMix > 0.5) {
      k = seg * (seg + 1) + Math.floor(Math.random() * (seg + 1));
    } else {
      k = Math.floor(Math.random() * this.n);
    }
    const p = this.geo.attributes.position.array;
    out.set(p[k * 3], p[k * 3 + 1] - 0.03, p[k * 3 + 2]);
    return this.group.localToWorld(out);
  }
}
