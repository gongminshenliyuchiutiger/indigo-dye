/**
 * 藍染花紋與織紋法線程序化生成引擎
 * 支援六種傳統絞染技法、毛細滲透模擬、浸染次數與氧化顯色計算
 */

export const TECHNIQUE_META = {
  kumo: {
    name: "雲染",
    poetic: "「如蜘蛛結網，又似天邊流雲，放射狀的防染留白蘊含呼吸般的層次。」",
  },
  itajime: {
    name: "夾染",
    poetic: "「以木板夾持反覆摺疊，幾何對稱中帶著染液滲透的柔和邊界，秩序而詩意。」",
  },
  kanoko: {
    name: "鹿子絞",
    poetic: "「千百道細線手工紮結，展開如小鹿背上的星點斑紋，繁複而溫潤。」",
  },
  arashi: {
    name: "嵐絞",
    poetic: "「斜纏於圓柱之上推擠成褶，如驟雨斜風拂過水面，充滿流動的韻律。」",
  },
  mokume: {
    name: "木目絞",
    poetic: "「以細針平縫抽皺，染出如千年古木年輪與溪流般靜謐的有機波紋。」",
  },
  sujishibori: {
    name: "筋絞",
    poetic: "「順著經緯摺疊綑綁，留下細緻如雨絲般的直線肌理，展現極簡東方美學。」",
  },
};

export const INDIGO_STAGES = [
  { dips: 1, name: "甕覗（Kamenozoki）", desc: "初次入缸・如晨霧初曉的淡青", rgb: [168, 198, 218] },
  { dips: 2, name: "淺縹（Asahanada）", desc: "二次浸染・清澈透明的水藍", rgb: [115, 160, 196] },
  { dips: 3, name: "縹色（Hanada）", desc: "三次浸染・清朗典雅的天青", rgb: [66, 114, 158] },
  { dips: 4, name: "藍（Ai）", desc: "四次浸染・飽滿沉靜的正靛藍", rgb: [40, 79, 126] },
  { dips: 5, name: "濃藍（Koiai）", desc: "五次浸染・深邃如夜海的藍", rgb: [27, 54, 93] },
  { dips: 6, name: "留紺（Tomekon）", desc: "六次浸染・帶有紫韻的幽深紺藍", rgb: [20, 39, 71] },
  { dips: 7, name: "褐色（Kachi）", desc: "七次浸染・沉穩厚重的深靛", rgb: [15, 29, 54] },
  { dips: 8, name: "勝色（Kachiiro）", desc: "八次極染・近墨之極致藍靛", rgb: [11, 20, 38] },
];

// 快速偽隨機雜訊（Value Noise + FBM）
function hash2D(ix, iy, seed) {
  let n = ix * 374761393 + iy * 668265263 + seed * 1442695041;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, seed, octaves = 3) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * smoothNoise(x * freq, y * freq, seed + i * 31);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 0.0001));
  return t * t * (3 - 2 * t);
}

/**
 * 將展開布面座標 (u, v) 依序通過使用者的摺疊堆疊，映射回摺疊後的布面座標 (fu, fv)
 * 並回傳靠近摺痕的程度（模擬真實摺痕壓迫防染）
 */
export function applyFoldStack(u, v, folds = []) {
  let fu = u;
  let fv = v;
  let creaseProximity = 0;

  for (const fold of folds) {
    if (fold === "v") {
      // 縱向對摺（左右對摺）
      const d = Math.abs(fu - 0.5);
      creaseProximity = Math.max(creaseProximity, 1 - smoothstep(0, 0.025, d));
      fu = fu > 0.5 ? (1 - fu) * 2 : fu * 2;
    } else if (fold === "h") {
      // 橫向對摺（上下對摺）
      const d = Math.abs(fv - 0.5);
      creaseProximity = Math.max(creaseProximity, 1 - smoothstep(0, 0.025, d));
      fv = fv > 0.5 ? (1 - fv) * 2 : fv * 2;
    } else if (fold === "diag") {
      // 對角三角摺疊
      const d = Math.abs(fu - fv) * 0.707;
      creaseProximity = Math.max(creaseProximity, 1 - smoothstep(0, 0.025, d));
      if (fu > fv) {
        const tmp = fu;
        fu = fv;
        fv = tmp;
      }
    } else if (fold === "accordionV") {
      // 縱向三摺風琴摺
      const t = fu * 3;
      const seg = Math.floor(t);
      const frac = t - seg;
      const dEdge = Math.min(frac, 1 - frac) / 3;
      creaseProximity = Math.max(creaseProximity, 1 - smoothstep(0, 0.02, dEdge));
      fu = seg % 2 === 1 ? 1 - frac : frac;
    } else if (fold === "accordionH") {
      // 橫向三摺風琴摺
      const t = fv * 3;
      const seg = Math.floor(t);
      const frac = t - seg;
      const dEdge = Math.min(frac, 1 - frac) / 3;
      creaseProximity = Math.max(creaseProximity, 1 - smoothstep(0, 0.02, dEdge));
      fv = seg % 2 === 1 ? 1 - frac : frac;
    }
  }

  return { fu, fv, creaseProximity };
}

/**
 * 計算點到線段的最短距離（用於筷子夾持模擬）
 */
function distToSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const lenSq = bax * bax + bay * bay || 0.00001;
  const h = clamp01((pax * bax + pay * bay) / lenSq);
  const dx = pax - bax * h;
  const dy = pay - bay * h;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * 計算點到旋轉矩形的有向距離（用於木夾子模擬）
 */
function distToBox(px, py, cx, cy, halfW, halfH, angleRad) {
  const dx = px - cx;
  const dy = py - cy;
  const cos = Math.cos(-angleRad);
  const sin = Math.sin(-angleRad);
  const lx = Math.abs(dx * cos - dy * sin) - halfW;
  const ly = Math.abs(dx * sin + dy * cos) - halfH;
  const outDist = Math.sqrt(Math.max(lx, 0) ** 2 + Math.max(ly, 0) ** 2);
  const inDist = Math.min(Math.max(lx, ly), 0);
  return outDist + inDist;
}

/**
 * 自由手作工坊模式：依據摺疊、揉捏、絞擰與使用者綁上的彈珠、筷子、木夾、棉線計算受染程度
 */
function evaluateDIYCraft(u, v, params) {
  const {
    folds = [],
    bindings = [],
    crumple = 0,
    twist = 0,
    bleed = 45,
    resist = 58,
    seed = 42,
  } = params;

  // 若有螺旋絞擰，先對原座標施加渦流扭轉
  let tu = u;
  let tv = v;
  if (twist > 0) {
    const cx = u - 0.5;
    const cy = v - 0.5;
    const dist = Math.sqrt(cx * cx + cy * cy);
    const angle = twist * Math.PI * 1.6 * (1 - dist * 0.9);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    tu = 0.5 + (cx * cos - cy * sin);
    tv = 0.5 + (cx * sin + cy * cos);
  }

  const { fu, fv, creaseProximity } = applyFoldStack(tu, tv, folds);

  // 毛細滲透羽化與手作纖維有機雜訊
  const feather = 0.015 + (bleed / 100) * 0.095;
  const tightFactor = 0.65 + (resist / 100) * 0.7;
  const organic = (fbm(u * 11, v * 11, seed, 3) - 0.5) * (0.025 + (bleed / 100) * 0.045);

  let dyeAmount = 1.0;

  // 揉捏成團（Crumple）：模擬隨機擠壓產生的天然大理石皺摺紋
  if (crumple > 0) {
    const cStrength = crumple / 100;
    const ridge1 = Math.abs(fbm(fu * 9, fv * 9, seed + 101, 3) - 0.5) * 2;
    const ridge2 = Math.abs(fbm(fu * 18 + 3.1, fv * 18 + 1.7, seed + 202, 2) - 0.5) * 2;
    const marble = Math.min(ridge1, ridge2 * 1.15);
    const crumpleMask = smoothstep(0.06, 0.36 + feather, marble);
    dyeAmount = Math.min(dyeAmount, 1 - (1 - crumpleMask) * cStrength * 0.92);
  }

  // 螺旋絞擰產生的放射狀束褶條紋
  if (twist > 0) {
    const cx = u - 0.5;
    const cy = v - 0.5;
    const ang = Math.atan2(cy, cx) + Math.sqrt(cx * cx + cy * cy) * twist * 5;
    const twistFold = Math.abs(Math.sin(ang * (5 + twist * 2)));
    const twistMask = smoothstep(0.15, 0.55 + feather, twistFold);
    dyeAmount = Math.min(dyeAmount, 1 - (1 - twistMask) * Math.min(1, twist * 0.45));
  }

  // 若摺疊很多層，摺痕處本身會有微弱的壓迫防染
  if (folds.length > 0 && creaseProximity > 0) {
    const creaseResist = creaseProximity * (0.15 + folds.length * 0.06);
    dyeAmount = Math.min(dyeAmount, 1 - clamp01(creaseResist));
  }

  for (const item of bindings) {
    const r = (item.size || 0.1) * tightFactor;

    if (item.type === "marble") {
      // 彈珠：核心圓球防染 + 橡皮筋紮結同心環
      const dx = fu - item.x;
      const dy = fv - item.y;
      const angle = Math.atan2(dy, dx);
      const crinkle = Math.sin(angle * 10 + fbm(fu * 16, fv * 16, seed) * 4) * 0.008;
      const dist = Math.sqrt(dx * dx + dy * dy) + crinkle + organic * 0.45;
      const core = smoothstep(r * 0.55 - feather * 0.5, r * 0.55 + feather * 0.8, dist);
      // 橡皮筋勒緊環
      const ring = 1 - Math.exp(-Math.pow((dist - r * 0.92) / (feather * 0.45 + 0.01), 2)) * 0.75;
      dyeAmount = Math.min(dyeAmount, core * ring);
    } else if (item.type === "chopstick") {
      // 筷子：長條線段壓迫留白
      const halfLen = item.length || 0.24;
      const ang = item.angle || 0;
      const ax = item.x - Math.cos(ang) * halfLen;
      const ay = item.y - Math.sin(ang) * halfLen;
      const bx = item.x + Math.cos(ang) * halfLen;
      const by = item.y + Math.sin(ang) * halfLen;
      const dist = distToSegment(fu, fv, ax, ay, bx, by) + organic * 0.55;
      const stickW = r * 0.35;
      const mask = smoothstep(stickW - feather * 0.4, stickW + feather * 1.1, dist);
      dyeAmount = Math.min(dyeAmount, mask);
    } else if (item.type === "clamp") {
      // 木夾子：幾何塊狀高對比留白
      const ang = item.angle || 0;
      const halfW = r * 0.85;
      const halfH = r * 0.52;
      const dist = distToBox(fu, fv, item.x, item.y, halfW, halfH, ang) + organic * 0.4;
      const mask = smoothstep(-feather * 0.25, feather * 0.85, dist);
      dyeAmount = Math.min(dyeAmount, mask);
    } else if (item.type === "thread") {
      // 棉線抓皺紮結：放射狀星芒褶皺留白
      const dx = fu - item.x;
      const dy = fv - item.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const angle = Math.atan2(dy, dx);
      const rays = Math.abs(Math.sin(angle * 7 + fbm(fu * 12, fv * 12, seed) * 3)) * 0.04;
      const field = dist + rays + organic * 0.6;
      const mask = smoothstep(r * 0.42 - feather * 0.4, r * 0.88 + feather, field);
      dyeAmount = Math.min(dyeAmount, mask);
    }
  }

  return clamp01(dyeAmount);
}

/**
 * 依據技法與座標計算局部「受染程度」(0 = 純白防染留白, 1 = 完全吃色)
 */
function evaluateTechnique(u, v, params) {
  if (params.mode === "diy") {
    const passes = params.vatPasses || [];
    if (passes.length === 0) {
      return evaluateDIYCraft(u, v, params);
    }
    // 多回合真實套染疊加：每一輪入缸依該輪的摺疊與綁紮工具累積染料
    let accumulated = 0;
    const stepWeight = 1 / Math.max(1.5, passes.length * 0.72);
    for (const pass of passes) {
      const passDye = evaluateDIYCraft(u, v, pass);
      accumulated = clamp01(accumulated + passDye * stepWeight * (1 - accumulated * 0.35));
    }
    return accumulated;
  }
  const { technique, resist, bleed, density, seed } = params;
  // 綁紮緊度影響防染留白比例；毛細滲透影響邊界羽化寬度
  const resistThreshold = 0.18 + (resist / 100) * 0.62;
  const feather = 0.04 + (bleed / 100) * 0.28;

  // 加入微量手作有機擾動
  const organic = (fbm(u * 6, v * 6, seed, 3) - 0.5) * (0.08 + (bleed / 100) * 0.12);

  if (technique === "kumo") {
    // 雲染：多點蜘蛛網放射 + 同心圓防染環
    const centers = [];
    const count = Math.max(2, Math.round(density * 0.9));
    for (let i = 0; i < count; i++) {
      const cx = 0.15 + hash2D(i, 1, seed) * 0.7;
      const cy = 0.15 + hash2D(i, 2, seed) * 0.7;
      const rScale = 0.65 + hash2D(i, 3, seed) * 0.55;
      centers.push({ cx, cy, rScale });
    }

    let minField = 1.0;
    for (const c of centers) {
      const dx = u - c.cx;
      const dy = v - c.cy;
      const dist = Math.sqrt(dx * dx + dy * dy) / c.rScale;
      const angle = Math.atan2(dy, dx);
      const web = Math.sin(angle * (8 + (density % 5)) + fbm(u * 10, v * 10, seed) * 3) * 0.03;
      const rings = Math.abs(Math.sin((dist + web) * (12 + density * 1.4))) * 0.65 + dist * 0.55;
      if (rings < minField) minField = rings;
    }

    const field = minField + organic;
    return smoothstep(resistThreshold - feather, resistThreshold + feather, field);
  }

  if (technique === "itajime") {
    // 夾染：對稱反覆摺疊幾何留白
    const folds = Math.max(2, density);
    let fu = Math.abs(((u * folds) % 2) - 1);
    let fv = Math.abs(((v * folds) % 2) - 1);
    // 三角形摺疊對映
    if (fu + fv > 1) {
      const tmp = 1 - fu;
      fu = 1 - fv;
      fv = tmp;
    }
    // 中心點到邊緣的夾板壓痕
    const dCenter = Math.sqrt(fu * fu + fv * fv);
    const dEdge = Math.min(fu, fv, (1 - fu - fv) * 0.707);
    const field = dEdge * 1.45 + dCenter * 0.25 + organic * 0.85;
    return smoothstep(resistThreshold * 0.65 - feather, resistThreshold * 0.65 + feather, field);
  }

  if (technique === "kanoko") {
    // 鹿子絞：細密綁結圓點陣列
    const grid = 4 + density * 1.6;
    const gx = u * grid;
    const gy = v * grid + (Math.floor(gx) % 2) * 0.5;
    const cellX = Math.floor(gx);
    const cellY = Math.floor(gy);
    const jx = (hash2D(cellX, cellY, seed) - 0.5) * 0.22;
    const jy = (hash2D(cellX + 17, cellY + 31, seed) - 0.5) * 0.22;
    const fx = gx - cellX - 0.5 + jx;
    const fy = gy - cellY - 0.5 + jy;
    const dist = Math.sqrt(fx * fx + fy * fy) * 1.45;
    const field = dist + organic * 0.7;
    return smoothstep(resistThreshold * 0.82 - feather, resistThreshold * 0.82 + feather, field);
  }

  if (technique === "arashi") {
    // 嵐絞：斜向風雨波浪褶皺
    const freq = 6 + density * 2.2;
    const diag = u * 0.75 + v * 0.65;
    const wave = Math.sin(u * 9 + v * 5 + fbm(u * 5, v * 5, seed) * 3.5) * 0.08;
    const stripe = Math.abs(Math.sin((diag + wave) * Math.PI * freq));
    const field = stripe * 0.85 + organic * 1.1;
    return smoothstep(resistThreshold * 0.85 - feather, resistThreshold * 0.85 + feather, field);
  }

  if (technique === "mokume") {
    // 木目絞：年輪與流水紋
    const warp = fbm(u * 4.5, v * 4.5, seed, 3) * 0.45;
    const rings = Math.abs(Math.sin((u * 3.2 + warp * (1.2 + density * 0.25)) * Math.PI * (2 + density * 0.7)));
    const field = rings * 0.9 + organic * 0.6;
    return smoothstep(resistThreshold * 0.78 - feather, resistThreshold * 0.78 + feather, field);
  }

  // sujishibori 筋絞：極簡直條褶皺
  const freq = 8 + density * 2.8;
  const lineNoise = (fbm(u * 14, v * 3, seed, 2) - 0.5) * 0.18;
  const fold = Math.abs(Math.sin((u + lineNoise * 0.35) * Math.PI * freq));
  const field = fold + organic * 0.7;
  return smoothstep(resistThreshold * 0.75 - feather, resistThreshold * 0.75 + feather, field);
}

/**
 * 計算在指定浸染次數與氧化程度下，單一像素的最終 RGB
 * @param {number} dyeAmount 0..1
 * @param {number} dips 1..8
 * @param {number} oxidation 0..100
 * @param {number[]} baseFabricRGB 原胚布底色
 */
function computeIndigoColor(dyeAmount, dips, oxidation, baseFabricRGB) {
  const stage = INDIGO_STAGES[Math.min(INDIGO_STAGES.length - 1, Math.max(0, dips - 1))];
  const ox = clamp01(oxidation / 100);

  // 剛出染缸的還原色（帶草木青綠黃調）
  const leucoRGB = [
    Math.min(255, stage.rgb[0] + 42),
    Math.min(255, stage.rgb[1] + 72),
    Math.max(40, stage.rgb[2] - 28),
  ];

  // 依氧化程度內插為深邃靛藍
  const targetRGB = [
    leucoRGB[0] + (stage.rgb[0] - leucoRGB[0]) * ox,
    leucoRGB[1] + (stage.rgb[1] - leucoRGB[1]) * ox,
    leucoRGB[2] + (stage.rgb[2] - leucoRGB[2]) * ox,
  ];

  // 使用非線性吃色曲線，讓中間漸層更接近天然染液滲透
  const absorb = Math.pow(dyeAmount, 0.85);
  return [
    Math.round(baseFabricRGB[0] + (targetRGB[0] - baseFabricRGB[0]) * absorb),
    Math.round(baseFabricRGB[1] + (targetRGB[1] - baseFabricRGB[1]) * absorb),
    Math.round(baseFabricRGB[2] + (targetRGB[2] - baseFabricRGB[2]) * absorb),
  ];
}

/**
 * 繪製藍染花紋至目標 Canvas
 */
export function renderIndigoPattern(canvas, params, size = 512) {
  if (canvas.width !== size || canvas.height !== size) {
    canvas.width = size;
    canvas.height = size;
  }
  const ctx = canvas.getContext("2d");
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  // 依據布料材質決定原胚布米白底色
  const fabricBaseMap = {
    linen: [242, 237, 224],
    cotton: [248, 246, 240],
    silk: [251, 249, 244],
  };
  const baseRGB = fabricBaseMap[params.material] || fabricBaseMap.linen;
  const weaveFreq = params.material === "silk" ? 160 : params.material === "cotton" ? 110 : 76;
  const weaveStrength = params.material === "silk" ? 0.025 : params.material === "cotton" ? 0.045 : 0.075;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      const dyeAmount = evaluateTechnique(u, v, params);

      // 微細經緯織紋與天然紗線粗糙感
      const warp = Math.sin(u * Math.PI * weaveFreq);
      const weft = Math.sin(v * Math.PI * weaveFreq);
      const weave = (warp * weft) * weaveStrength;
      const grain = (hash2D(x, y, params.seed) - 0.5) * 0.03;

      const adjustedDye = clamp01(dyeAmount + weave * 0.4 + grain);
      const [r, g, b] = computeIndigoColor(adjustedDye, params.dips, params.oxidation, baseRGB);

      const shade = 1 + weave * 0.65;
      data[idx] = Math.min(255, Math.max(0, Math.round(r * shade)));
      data[idx + 1] = Math.min(255, Math.max(0, Math.round(g * shade)));
      data[idx + 2] = Math.min(255, Math.max(0, Math.round(b * shade)));
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * 產生織物專屬法線貼圖（Normal Map），增強 3D 光影布紋真實度
 */
export function generateWeaveNormalMap(material = "linen", size = 256) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  const freq = material === "silk" ? 80 : material === "cotton" ? 56 : 36;
  const amp = material === "silk" ? 0.25 : material === "cotton" ? 0.55 : 0.9;

  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * freq;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * freq;
      const idx = (y * size + x) * 4;

      // 經緯交錯高度導數
      const dx = Math.cos(u) * Math.sin(v) * amp;
      const dy = Math.sin(u) * Math.cos(v) * amp;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);

      data[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}
