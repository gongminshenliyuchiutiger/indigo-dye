// 專案存檔：匯出 / 匯入 JSON（布料、摺疊、工具座標角度、浸染紀錄、染色深度圖）
import { RES } from './config.js';

const MAXD = 4;

function toBase64(bytes) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}
function fromBase64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function serialize(state) {
  const D = state.D;
  const u16 = new Uint16Array(D.length);
  for (let i = 0; i < D.length; i++) u16[i] = Math.round(Math.min(MAXD, Math.max(0, D[i])) / MAXD * 65535);
  const bytes = new Uint8Array(u16.buffer);
  // 統一小端序
  const le = new Uint8Array(bytes.length);
  const dv = new DataView(le.buffer);
  for (let i = 0; i < u16.length; i++) dv.setUint16(i * 2, u16[i], true);
  return {
    app: 'indigo-dye',
    title: '藍染｜indigo dye',
    version: 1,
    savedAt: new Date().toISOString(),
    cloth: state.cloth,
    fold: { ...state.fold },
    tools: state.tools.map(t => ({ id: t.id, type: t.type, x: +t.x.toFixed(4), z: +t.z.toFixed(4), rot: +t.rot.toFixed(4), rotDeg: Math.round(t.rot * 180 / Math.PI), size: t.size, tight: t.tight })),
    dips: state.dips,
    dye: { res: RES, encoding: 'uint16-le-base64', max: MAXD, data: toBase64(le) },
  };
}

export function deserialize(obj, toolTypes) {
  if (!obj || obj.app !== 'indigo-dye') throw new Error('不是藍染專案檔');
  const res = obj.dye?.res;
  if (!res || !obj.dye.data) throw new Error('缺少染色資料');
  const bytes = fromBase64(obj.dye.data);
  const dv = new DataView(bytes.buffer);
  const max = obj.dye.max || MAXD;
  const src = new Float32Array(res * res);
  for (let i = 0; i < res * res; i++) src[i] = dv.getUint16(i * 2, true) / 65535 * max;
  let D = src;
  if (res !== RES) {
    D = new Float32Array(RES * RES);
    for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
      D[j * RES + i] = src[Math.floor(j * res / RES) * res + Math.floor(i * res / RES)];
    }
  }
  const tools = (obj.tools || []).filter(t => toolTypes.includes(t.type)).map((t, k) => ({
    id: k + 1, type: t.type, x: +t.x || 0, z: +t.z || 0, rot: +t.rot || 0,
    size: Math.min(2, Math.max(0.5, +t.size || 1)), tight: Math.min(1, Math.max(0.2, +t.tight || 0.8)),
  }));
  return {
    cloth: obj.cloth || 'cotton',
    fold: obj.fold || { type: 'none' },
    tools,
    dips: Array.isArray(obj.dips) ? obj.dips : [],
    D,
  };
}
