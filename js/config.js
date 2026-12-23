// 全域設定：布料規格、染色貼圖解析度
export const RES = 512;      // 染色貼圖解析度（每邊像素）
export const H = 2;          // 布料半邊長（世界座標），布料為 4 x 4

export const CLOTHS = {
  cotton: { name: '棉布', color: '#f3efe6', rough: 0.92, sheen: 0.55, sheenColor: '#ffffff', absorb: 1.0, weave: 'cotton', repeat: 22, normal: 0.55 },
  linen:  { name: '麻布', color: '#e7dcc6', rough: 0.96, sheen: 0.35, sheenColor: '#f3ead6', absorb: 0.85, weave: 'linen', repeat: 14, normal: 0.9 },
  silk:   { name: '絲綢', color: '#f8f5ef', rough: 0.48, sheen: 1.0, sheenColor: '#ffffff', absorb: 1.15, weave: 'silk', repeat: 34, normal: 0.22 },
  gauze:  { name: '紗布', color: '#f6f3ec', rough: 0.9, sheen: 0.3, sheenColor: '#ffffff', absorb: 1.1, weave: 'gauze', repeat: 16, normal: 0.8 },
};

// 色深名稱（依平均染色深度）
export function depthName(d) {
  if (d < 0.05) return '生成';
  if (d < 0.25) return '甕覗';
  if (d < 0.5) return '水淺蔥';
  if (d < 0.85) return '淺蔥';
  if (d < 1.25) return '縹色';
  if (d < 1.8) return '藍色';
  if (d < 2.4) return '紺色';
  if (d < 3.0) return '褐色';
  return '留紺';
}

// 與著色器一致的靛藍吸收模型（線性空間）→ sRGB 十六進位
export function dyeToCss(d, base = '#f3efe6') {
  const hex = base.replace('#', '');
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const srgb = c => { const v = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; return Math.round(Math.min(1, Math.max(0, v)) * 255); };
  const r = lin(parseInt(hex.slice(0, 2), 16)), g = lin(parseInt(hex.slice(2, 4), 16)), b = lin(parseInt(hex.slice(4, 6), 16));
  const abs = [2.6, 1.55, 0.85];
  const out = [r * Math.exp(-d * abs[0]), g * Math.exp(-d * abs[1]), b * Math.exp(-d * abs[2])].map(srgb);
  return `rgb(${out[0]},${out[1]},${out[2]})`;
}
