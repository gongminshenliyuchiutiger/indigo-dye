// 防染工具：定義、3D 模型與防染遮罩（Resist Mask）計算
import * as THREE from 'three';

export const TOOL_DEFS = {
  marble:      { name: '彈珠',     icon: 'fa-solid fa-circle-dot',          bound: 0.42 },
  chopsticks:  { name: '冰棒棍',   icon: 'fa-solid fa-grip-lines',          bound: 0.92, long: true },
  clamp:       { name: '木夾',     icon: 'fa-solid fa-paperclip',           bound: 0.24 },
  binder:      { name: '燕尾夾',   icon: 'fa-solid fa-bookmark',            bound: 0.28 },
  string:      { name: '棉繩綁結', icon: 'fa-solid fa-ribbon',              bound: 1.36, long: true },
  boardCircle: { name: '圓形木板', icon: 'fa-regular fa-circle',            bound: 0.36 },
  boardSquare: { name: '方形木板', icon: 'fa-regular fa-square',            bound: 0.44 },
};

let envTex = null;
let M = null;
export function setToolEnv(env) { envTex = env; }

function mats() {
  if (M) return M;
  M = {
    wood: new THREE.MeshStandardMaterial({ color: '#c9a274', roughness: 0.62 }),
    woodDark: new THREE.MeshStandardMaterial({ color: '#8a5a36', roughness: 0.55 }),
    bamboo: new THREE.MeshStandardMaterial({ color: '#d9ba7c', roughness: 0.45 }),
    metal: new THREE.MeshStandardMaterial({ color: '#dfe3e8', metalness: 1, roughness: 0.22, envMap: envTex }),
    black: new THREE.MeshStandardMaterial({ color: '#1b1c20', metalness: 0.5, roughness: 0.3, envMap: envTex }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#a9d6dc', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.62, clearcoat: 1, clearcoatRoughness: 0.05, envMap: envTex, envMapIntensity: 2.2 }),
    glassCore: new THREE.MeshStandardMaterial({ color: '#2f6f8f', roughness: 0.3, emissive: '#0b2a3a', emissiveIntensity: 0.4 }),
    rope: new THREE.MeshStandardMaterial({ color: '#efe5cf', roughness: 1 }),
    sel: new THREE.MeshBasicMaterial({ color: '#3b6ea5', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
  };
  return M;
}

function cast(o) { o.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } }); return o; }

// 建立工具 3D 模型（底部位於 y = 0，即布面）
export function buildToolMesh(t) {
  const m = mats();
  const s = t.size;
  const g = new THREE.Group();
  switch (t.type) {
    case 'marble': {
      const r = 0.15 * s;
      const sp = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), m.glass);
      sp.position.y = r * 0.8;
      const core = new THREE.Mesh(new THREE.SphereGeometry(r * 0.35, 16, 12), m.glassCore);
      core.scale.set(1, 0.4, 1.6); core.rotation.y = 0.6; core.position.y = r * 0.8;
      g.add(core, sp);
      for (let k = 0; k < 3; k++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r * (1.05 - k * 0.06), 0.012 * s, 8, 40), m.rope);
        ring.rotation.x = Math.PI / 2; ring.position.y = 0.02 + k * 0.022 * s;
        g.add(ring);
      }
      break;
    }
    case 'chopsticks': {
      // 冰棒棍：上下兩片圓角扁木片，兩端以棉繩綁緊
      const L = 1.68 * s, W = 0.14 * s, R = W / 2, half = L / 2 - R;
      const shape = new THREE.Shape();
      shape.absarc(-half, 0, R, Math.PI / 2, Math.PI * 1.5, false);
      shape.lineTo(half, -R);
      shape.absarc(half, 0, R, -Math.PI / 2, Math.PI / 2, false);
      shape.closePath();
      const stickGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.018 * s, bevelEnabled: true, bevelSize: 0.003 * s, bevelThickness: 0.003 * s, bevelSegments: 2 });
      const topStick = new THREE.Mesh(stickGeo, m.bamboo);
      topStick.rotation.x = Math.PI / 2;
      topStick.position.set(0, 0.036 * s, 0);
      const botStick = new THREE.Mesh(stickGeo, m.wood);
      botStick.rotation.x = Math.PI / 2;
      botStick.position.set(0, 0.016 * s, 0);
      g.add(botStick, topStick);
      for (const dx of [-half * 0.86, half * 0.86]) {
        for (let k = 0; k < 3; k++) {
          const tie = new THREE.Mesh(new THREE.TorusGeometry(0.08 * s, 0.009 * s, 6, 24), m.rope);
          tie.rotation.y = Math.PI / 2; tie.scale.set(1, 0.36, 1);
          tie.position.set(dx + (k - 1) * 0.02 * s, 0.022 * s, 0);
          g.add(tie);
        }
      }
      break;
    }
    case 'clamp': {
      const len = 0.42 * s;
      const jawGeo = new THREE.BoxGeometry(0.075 * s, 0.035 * s, len);
      const j1 = new THREE.Mesh(jawGeo, m.wood); j1.position.set(0, 0.02 * s, 0); j1.rotation.x = 0.04;
      const j2 = new THREE.Mesh(jawGeo, m.wood); j2.position.set(0, 0.062 * s, 0.01 * s); j2.rotation.x = -0.1;
      const spring = new THREE.Mesh(new THREE.TorusGeometry(0.04 * s, 0.008 * s, 8, 20), m.metal);
      spring.rotation.y = Math.PI / 2; spring.position.set(0, 0.042 * s, 0.05 * s);
      g.add(j1, j2, spring);
      break;
    }
    case 'binder': {
      const w = 0.44 * s;
      const shape = new THREE.Shape();
      shape.moveTo(-0.08 * s, 0); shape.lineTo(0.08 * s, 0); shape.lineTo(0.02 * s, 0.1 * s); shape.lineTo(-0.02 * s, 0.1 * s); shape.closePath();
      const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: true, bevelSize: 0.006 * s, bevelThickness: 0.006 * s, bevelSegments: 2 }), m.black);
      body.rotation.y = Math.PI / 2; body.position.set(-w / 2, 0, 0);
      g.add(body);
      for (const dx of [-w * 0.32, w * 0.32]) {
        const arc = new THREE.Mesh(new THREE.TorusGeometry(0.09 * s, 0.007 * s, 8, 24, Math.PI), m.metal);
        arc.rotation.y = Math.PI / 2; arc.rotation.z = -0.25;
        arc.position.set(dx, 0.1 * s, -0.08 * s);
        g.add(arc);
      }
      break;
    }
    case 'string': {
      const L = 2.6 * s;
      for (let k = -1; k <= 1; k++) {
        const pts = [];
        for (let i = 0; i <= 24; i++) {
          const x = -L / 2 + L * i / 24;
          pts.push(new THREE.Vector3(x, 0.018 * s + Math.sin(i * 1.7 + k) * 0.004, k * 0.03 * s + Math.sin(i * 0.9 + k * 2) * 0.006 * s));
        }
        const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.014 * s, 8), m.rope);
        g.add(tube);
      }
      const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.045 * s, 0.014 * s, 64, 8, 2, 3), m.rope);
      knot.position.y = 0.05 * s; knot.rotation.x = Math.PI / 2;
      g.add(knot);
      break;
    }
    case 'boardCircle': {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * s, 0.32 * s, 0.05, 56), m.wood);
      b.position.y = 0.025;
      const grain = new THREE.Mesh(new THREE.TorusGeometry(0.2 * s, 0.004, 4, 48), m.woodDark);
      grain.rotation.x = Math.PI / 2; grain.position.y = 0.051;
      g.add(b, grain);
      break;
    }
    case 'boardSquare': {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.6 * s, 0.05, 0.6 * s), m.wood);
      b.position.y = 0.025;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.6 * s, 0.003, 0.02), m.woodDark);
      strip.position.set(0, 0.051, 0.12 * s);
      const strip2 = strip.clone(); strip2.position.z = -0.1 * s;
      g.add(b, strip, strip2);
      break;
    }
  }
  cast(g);
  // 選取指示環
  const def = TOOL_DEFS[t.type];
  const br = def.bound * s;
  const ring = new THREE.Mesh(new THREE.RingGeometry(br * 0.92, br, 64), m.sel);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.008;
  if (def.long) ring.scale.set(1, 0.16, 1);
  ring.name = 'sel'; ring.visible = false; ring.renderOrder = 2;
  g.add(ring);
  return g;
}

export function disposeGroup(g) {
  g.traverse(c => { if (c.isMesh) c.geometry.dispose(); });
}

// ---------- 防染遮罩 ----------
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const band = (sdf, sf) => 1 - ss(-sf, sf, sdf);
function sdBox(x, z, hx, hz) {
  const dx = Math.abs(x) - hx, dz = Math.abs(z) - hz;
  const ox = Math.max(dx, 0), oz = Math.max(dz, 0);
  return Math.hypot(ox, oz) + Math.min(Math.max(dx, dz), 0);
}

export function prepareTools(tools) {
  return tools.map(t => {
    const b = TOOL_DEFS[t.type].bound * t.size + 0.18;
    return { type: t.type, x: t.x, z: t.z, cs: Math.cos(t.rot), sn: Math.sin(t.rot), size: t.size, tight: t.tight, b2: b * b };
  });
}

// 回傳 0..1 的防染強度（1 = 完全不吃色）
// nx, ny：-0.5..0.5 的布面雜訊，用於邊緣暈染；soakF：浸泡程度 0..1
export function toolResist(p, x, z, nx, ny, soakF) {
  let dx = x - p.x, dz = z - p.z;
  if (dx * dx + dz * dz > p.b2) return 0;
  const tt = p.tight;
  const bleed = 0.012 + 0.055 * (1 - tt) + 0.025 * soakF;
  dx += nx * bleed * 2; dz += ny * bleed * 2;
  const lx = dx * p.cs - dz * p.sn;
  const lz = dx * p.sn + dz * p.cs;
  const sf = 0.008 + 0.05 * (1 - tt) + 0.014 * soakF;   // 越鬆邊緣越柔
  const core = 0.45 + 0.55 * tt;                          // 越緊越白
  const s = p.size;
  switch (p.type) {
    case 'marble': {
      const r0 = 0.17 * s;
      const d = Math.hypot(lx, lz);
      const inner = band(d - r0, sf) * core;
      // 彈珠頂部布面仍會吃色，形成中央藍點＋白環
      const dot = band(d - r0 * 0.5, sf * 1.6) * (0.75 - 0.35 * tt);
      const a = Math.atan2(lz, lx);
      const streak = d > r0 * 0.85
        ? Math.pow(0.5 + 0.5 * Math.cos(a * 11 + Math.sin(a * 4) * 1.2), 8) * (1 - ss(r0, r0 * 2.4, d)) * 0.7 * tt
        : 0;
      return Math.max(inner * (1 - dot), streak);
    }
    case 'chopsticks': {
      // 冰棒棍膠囊形防染壓痕
      const d = sdBox(lx, lz, 0.76 * s, 0) - 0.075 * s;
      const v = band(d, sf);
      return v * core * (0.93 + 0.07 * Math.sin(lx * 32));
    }
    case 'clamp': {
      return band(sdBox(lx, lz, 0.045 * s, 0.2 * s), sf) * core * 0.97;
    }
    case 'binder': {
      return band(sdBox(lx, lz, 0.22 * s, 0.08 * s), sf * 0.8) * Math.min(1, core + 0.1);
    }
    case 'string': {
      const v = band(sdBox(lx, lz, 1.3 * s, 0.055 * s), sf);
      const wraps = 0.62 + 0.38 * Math.pow(Math.abs(Math.sin(lz / (0.055 * s) * Math.PI * 1.5)), 0.45);
      return v * core * wraps * (0.9 + 0.1 * Math.sin(lx * 90));
    }
    case 'boardCircle':
      return band(Math.hypot(lx, lz) - 0.32 * s, sf) * core;
    case 'boardSquare':
      return band(sdBox(lx, lz, 0.3 * s, 0.3 * s), sf) * core;
  }
  return 0;
}
