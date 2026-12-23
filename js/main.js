// 主程式：串聯 3D 場景、布料物理、工具互動、藍染工藝流程、歷史紀錄、攝影後製、音樂與存檔
import * as THREE from 'three';
import { RES, CLOTHS, depthName, dyeToCss } from './config.js';
import { FOLD_TYPES, defaultFold } from './fold.js';
import { TOOL_DEFS, buildToolMesh, disposeGroup, setToolEnv } from './tools.js';
import { computeDip, averageDepth, warmup } from './dye.js';
import { Cloth } from './cloth.js';
import { createScene, CLOTH_HOME, VAT_POS, VAT, SCENE_CENTER } from './scene.js';
import { History } from './history.js';
import { AudioEngine, TRACKS } from './audio.js';
import { Capture, stamp } from './capture.js';
import { Editor } from './editor.js';
import { serialize, deserialize } from './project.js';
import { initMascot } from './mascot.js';

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

// ---------- Toast ----------
let toastTimer = null;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

// ---------- 初始化核心 ----------
const canvas = $('gl');
const stage = $('stage');
const { renderer, scene, camera, controls, vat, drips, envTex } = createScene(canvas);
setToolEnv(envTex);

const cloth = new Cloth();
cloth.group.position.copy(CLOTH_HOME);
scene.add(cloth.group);

const toolsGroup = new THREE.Group();
toolsGroup.name = 'toolsGroup';
cloth.group.add(toolsGroup);

const audio = new AudioEngine();
const history = new History(80);
const editor = new Editor($('editor-modal'), { toast, audio });
const capture = new Capture({
  stage, canvas, renderer,
  renderFn: () => renderer.render(scene, camera),
  audio,
  onPhoto: img => editor.open(img),
  toast,
});
capture.onClose = () => $('btn-capture').classList.remove('active');

initMascot($('mascot'));

// ---------- 應用程式狀態 ----------
const state = {
  cloth: 'cotton',
  fold: defaultFold(),
  tools: [],
  dips: [],
  D: new Float32Array(RES * RES),
};

let activeTool = 'select';
let selectedId = null;
let nextToolId = 1;
let busy = false;
let liftEarly = false;
const meshMap = new Map();

// 預熱雜訊場
setTimeout(() => warmup(), 100);

// ---------- 歷史快照 ----------
function makeSnap(label) {
  return {
    label,
    cloth: state.cloth,
    fold: { ...state.fold },
    tools: state.tools.map(t => ({ ...t })),
    dips: state.dips.map(d => ({ ...d })),
    D: state.D,
  };
}

function pushHistory(label) {
  history.push(makeSnap(label));
  syncHistoryButtons();
}

function applySnap(snap) {
  state.cloth = snap.cloth;
  state.fold = { ...snap.fold };
  state.tools = snap.tools.map(t => ({ ...t }));
  state.dips = snap.dips.map(d => ({ ...d }));
  state.D = snap.D;
  if (selectedId && !state.tools.some(t => t.id === selectedId)) selectedId = null;
  cloth.setCloth(state.cloth);
  cloth.setFold(state.fold, 500);
  cloth.setDye(state.D);
  rebuildTools();
  syncUI();
}

function syncHistoryButtons() {
  $('btn-undo').disabled = busy || !history.canUndo();
  $('btn-redo').disabled = busy || !history.canRedo();
}

// ---------- 工具 3D 模型同步 ----------
function rebuildTools() {
  for (const [, g] of meshMap) { toolsGroup.remove(g); disposeGroup(g); }
  meshMap.clear();
  for (const t of state.tools) {
    const g = buildToolMesh(t);
    g.userData.toolId = t.id;
    toolsGroup.add(g);
    meshMap.set(t.id, g);
  }
  layoutTools();
  updateSelectionRing();
}

function updateToolMesh(t) {
  const old = meshMap.get(t.id);
  if (old) { toolsGroup.remove(old); disposeGroup(old); }
  const g = buildToolMesh(t);
  g.userData.toolId = t.id;
  toolsGroup.add(g);
  meshMap.set(t.id, g);
  layoutTool(t, g);
  updateSelectionRing();
}

function layoutTool(t, g) {
  const y = cloth.heightAt(t.x, t.z);
  g.position.set(t.x, y, t.z);
  g.rotation.y = t.rot;
}

function layoutTools() {
  for (const t of state.tools) {
    const g = meshMap.get(t.id);
    if (g) layoutTool(t, g);
  }
}

cloth.onSettled = () => {
  if (!cloth.preview && cloth.poseT === 0) layoutTools();
};

function updateSelectionRing() {
  for (const [id, g] of meshMap) {
    const sel = g.getObjectByName('sel');
    if (sel) sel.visible = id === selectedId;
  }
  syncPropPanel();
  renderPlacedTools();
}

function renderPlacedTools() {
  const box = $('placed-box');
  const ul = $('placed-tools');
  const cnt = $('placed-count');
  if (!box || !ul) return;
  cnt.textContent = state.tools.length;
  box.hidden = state.tools.length === 0;
  ul.innerHTML = '';
  state.tools.forEach((t, idx) => {
    const def = TOOL_DEFS[t.type];
    const li = document.createElement('li');
    li.className = t.id === selectedId ? 'active' : '';
    li.innerHTML = `<i class="${def.icon}"></i><span>#${idx + 1} ${def.name}</span><button type="button" aria-label="刪除 ${def.name}" title="刪除"><i class="fa-solid fa-trash-can"></i></button>`;
    li.addEventListener('click', e => {
      if (busy) return;
      if (e.target.closest('button')) {
        removeToolById(t.id);
        return;
      }
      setActiveTool('select');
      selectTool(t.id);
    });
    ul.appendChild(li);
  });
}

function selectTool(id) {
  selectedId = id;
  updateSelectionRing();
}

function setActiveTool(mode) {
  activeTool = mode;
  document.querySelectorAll('#tool-group .tool-btn').forEach(b => b.classList.toggle('active', b.dataset.tool === mode));
  document.body.classList.toggle('placing', mode !== 'select');
  if (mode === 'select') {
    $('hint-text').textContent = '拖曳旋轉視角，滾輪縮放；點擊工具可選取移動。';
  } else {
    $('hint-text').textContent = `點擊布面放置「${TOOL_DEFS[mode].name}」（按 Esc 返回選取）。`;
  }
}

// ---------- 生成工具列 ----------
const toolGrid = $('tool-group');
for (const [key, def] of Object.entries(TOOL_DEFS)) {
  const btn = document.createElement('button');
  btn.className = 'tool-btn';
  btn.dataset.tool = key;
  btn.dataset.lock = '';
  btn.innerHTML = `<i class="${def.icon}"></i><span>${def.name}</span>`;
  toolGrid.appendChild(btn);
}

// ---------- 射線偵測與 3D 互動 ----------
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitPt = new THREE.Vector3();

function updateNDC(e) {
  const r = canvas.getBoundingClientRect();
  ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
  ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);
}

function pickToolFromRay() {
  const list = [...meshMap.values()];
  if (!list.length) return null;
  const hits = raycaster.intersectObjects(list, true);
  if (!hits.length) return null;
  let obj = hits[0].object;
  while (obj && !obj.userData.toolId) obj = obj.parent;
  return obj ? obj.userData.toolId : null;
}

let pointerOp = null;

canvas.addEventListener('pointerdown', e => {
  if (busy || e.button !== 0 || cloth.preview) return;
  updateNDC(e);

  // 放置新工具模式
  if (activeTool !== 'select') {
    const hits = raycaster.intersectObject(cloth.mesh, false);
    if (!hits.length) return;
    const local = cloth.group.worldToLocal(hits[0].point.clone());
    const t = {
      id: nextToolId++,
      type: activeTool,
      x: local.x,
      z: local.z,
      rot: 0,
      size: +$('sl-defsize').value,
      tight: +$('sl-deftight').value / 100,
    };
    state.tools.push(t);
    updateToolMesh(t);
    selectTool(t.id);
    audio.sfx('place');
    pushHistory(`放置 ${TOOL_DEFS[t.type].name}`);
    return;
  }

  // 選取或拖曳既有工具
  const tid = pickToolFromRay();
  if (tid) {
    selectTool(tid);
    const t = state.tools.find(x => x.id === tid);
    const g = meshMap.get(tid);
    if (t && g) {
      dragPlane.constant = -(cloth.group.position.y + g.position.y);
      if (raycaster.ray.intersectPlane(dragPlane, hitPt)) {
        const local = cloth.group.worldToLocal(hitPt.clone());
        pointerOp = { id: tid, offX: t.x - local.x, offZ: t.z - local.z, moved: false };
        controls.enabled = false;
        document.body.classList.add('dragging');
        canvas.setPointerCapture(e.pointerId);
      }
    }
  } else {
    selectTool(null);
  }
});

canvas.addEventListener('pointermove', e => {
  if (!pointerOp) return;
  updateNDC(e);
  if (raycaster.ray.intersectPlane(dragPlane, hitPt)) {
    const local = cloth.group.worldToLocal(hitPt.clone());
    const t = state.tools.find(x => x.id === pointerOp.id);
    if (t) {
      t.x = Math.min(2.2, Math.max(-2.2, local.x + pointerOp.offX));
      t.z = Math.min(2.2, Math.max(-2.2, local.z + pointerOp.offZ));
      const g = meshMap.get(t.id);
      if (g) layoutTool(t, g);
      pointerOp.moved = true;
    }
  }
});

const endPointerOp = () => {
  if (!pointerOp) return;
  if (pointerOp.moved) {
    audio.sfx('place');
    pushHistory('移動工具');
  }
  pointerOp = null;
  controls.enabled = true;
  document.body.classList.remove('dragging');
};
canvas.addEventListener('pointerup', endPointerOp);
canvas.addEventListener('pointercancel', endPointerOp);

// 滑鼠右鍵點擊 3D 工具可快速刪除
canvas.addEventListener('contextmenu', e => {
  if (busy || cloth.preview) return;
  updateNDC(e);
  const tid = pickToolFromRay();
  if (tid) {
    e.preventDefault();
    removeToolById(tid);
  }
});

// ---------- 藍染工藝流程 ----------
function setBusy(v) {
  busy = v;
  document.body.classList.toggle('busy', v);
  syncHistoryButtons();
}

function showProcess(text, ox = false) {
  const el = $('process');
  el.hidden = false;
  el.classList.toggle('ox', ox);
  $('process-text').textContent = text;
  $('process-fill').style.width = '0%';
}

function setProcessProgress(p) {
  $('process-fill').style.width = `${Math.min(100, Math.max(0, p * 100))}%`;
}

function hideProcess() {
  $('process').hidden = true;
}

async function tween(dur, fn, shouldStop) {
  const start = performance.now();
  while (true) {
    const now = performance.now();
    const t = Math.min(1, (now - start) / dur);
    fn(t);
    if (t >= 1 || (shouldStop && shouldStop())) break;
    await new Promise(r => requestAnimationFrame(r));
  }
}

async function runDipProcess() {
  if (busy) return;
  if (cloth.preview) {
    cloth.setPreview(false, 350);
    $('btn-preview').classList.remove('active');
    await sleep(360);
  }
  setBusy(true);
  selectTool(null);
  liftEarly = false;
  $('btn-lift').disabled = false;

  const soakMin = +$('sl-soak').value;
  const conc = +$('sl-conc').value / 100;
  const F = computeDip(state, { soak: soakMin, conc });
  const rFoot = cloth.footprintRadius();
  const fitScale = rFoot > 1.5 ? Math.min(1, 1.45 / rFoot) : 1;

  // 1. 提起並移至染缸上方
  showProcess('提起布料，準備入缸…');
  await tween(900, t => {
    const e = ease(t);
    cloth.group.position.lerpVectors(CLOTH_HOME, new THREE.Vector3(VAT_POS.x, VAT.rim + 1.3, VAT_POS.z), e);
    cloth.group.position.y += Math.sin(Math.PI * e) * 0.9;
    cloth.group.scale.setScalar(1 - (1 - fitScale) * e);
    setProcessProgress(t);
  });

  // 2. 浸入染缸
  showProcess(`浸染中（${soakMin} 分鐘 · 濃度 ${Math.round(conc * 100)}%）`);
  audio.sfx('splash');
  vat.addDrop(VAT_POS.x, VAT_POS.z, 1.3);
  cloth.setDye(state.D, F);
  cloth.uniforms.uOx.value = 0;

  await tween(650, t => {
    const e = ease(t);
    cloth.group.position.y = (VAT.rim + 1.3) - e * 1.45;
    cloth.uniforms.uWet.value = e;
  });

  const soakMs = Math.max(1800, soakMin * 900);
  let lastRipple = 0;
  await tween(soakMs, t => {
    cloth.group.position.y = (VAT.rim - 0.15) + Math.sin(t * Math.PI * 4) * 0.08;
    cloth.group.rotation.y = Math.sin(t * Math.PI * 2) * 0.25;
    setProcessProgress(t);
    const now = performance.now();
    if (now - lastRipple > 750) {
      lastRipple = now;
      vat.addDrop(VAT_POS.x + (Math.random() - 0.5) * 0.6, VAT_POS.z + (Math.random() - 0.5) * 0.6, 0.55);
    }
  }, () => liftEarly);

  $('btn-lift').disabled = true;

  // 3. 拉出並滴水
  showProcess('取出布料，瀝乾染液…');
  audio.sfx('splashOut');
  vat.addDrop(VAT_POS.x, VAT_POS.z, 1.1);
  const dripTmp = new THREE.Vector3();
  let lastDrip = 0;
  await tween(900, t => {
    const e = ease(t);
    cloth.group.position.y = (VAT.rim - 0.15) + e * 1.65;
    cloth.group.rotation.y *= (1 - e);
    cloth.poseT = e * 0.65;
    cloth.poseMix = 1;
    const now = performance.now();
    if (now - lastDrip > 95) {
      lastDrip = now;
      drips.spawn(cloth.randomDripPoint(dripTmp));
    }
    setProcessProgress(t * 0.5);
  });

  // 4. 空氣氧化：黃綠 → 淺藍 → 深靛藍
  showProcess('接觸空氣氧化中（黃綠 → 淺藍 → 深靛藍）', true);
  await tween(3400, t => {
    const e = ease(t);
    cloth.uniforms.uOx.value = e;
    cloth.uniforms.uWet.value = 1 - e * 0.65;
    setProcessProgress(t);
    const now = performance.now();
    if (t < 0.7 && now - lastDrip > 160) {
      lastDrip = now;
      drips.spawn(cloth.randomDripPoint(dripTmp));
      if (Math.random() < 0.35) audio.sfx('drip');
    }
  });

  // 併入累積染料深度
  const nextD = new Float32Array(state.D.length);
  for (let i = 0; i < nextD.length; i++) nextD[i] = Math.min(4, state.D[i] + F[i]);
  state.D = nextD;
  cloth.setDye(state.D);
  cloth.uniforms.uOx.value = 1;

  // 5. 放回工作桌
  showProcess('放回工作桌…');
  await tween(950, t => {
    const e = ease(t);
    cloth.group.position.lerpVectors(new THREE.Vector3(VAT_POS.x, VAT.rim + 1.5, VAT_POS.z), CLOTH_HOME, e);
    cloth.group.position.y += Math.sin(Math.PI * e) * 0.8;
    cloth.group.scale.setScalar(fitScale + (1 - fitScale) * e);
    cloth.poseT = (1 - e) * 0.65;
    cloth.uniforms.uWet.value = 0.35 * (1 - e);
    setProcessProgress(t);
  });

  cloth.group.position.copy(CLOTH_HOME);
  cloth.group.rotation.set(0, 0, 0);
  cloth.group.scale.setScalar(1);
  cloth.poseT = 0;
  cloth.uniforms.uWet.value = 0;
  cloth.dirty = true;

  state.dips.push({
    soak: soakMin,
    conc: Math.round(conc * 100),
    fold: FOLD_TYPES[state.fold.type]?.name || '攤平',
    tools: state.tools.length,
    early: liftEarly,
  });

  hideProcess();
  audio.sfx('chime');
  syncUI();
  pushHistory(`第 ${state.dips.length} 次浸染`);
  toast(`第 ${state.dips.length} 次浸染完成，目前色深：${depthName(averageDepth(state.D))}`);
  setBusy(false);
}

// ---------- UI 同步 ----------
function syncFoldSliders() {
  const f = state.fold;
  $('sl-count').value = f.count; $('out-count').textContent = f.count;
  $('sl-count2').value = f.count2; $('out-count2').textContent = f.count2;
  $('sl-angle').value = f.angle; $('out-angle').textContent = `${f.angle}°`;
  $('sl-seed').value = f.seed; $('out-seed').textContent = f.seed;
  $('sl-press').value = f.press; $('out-press').textContent = `${f.press}%`;
  const lbl = FOLD_TYPES[f.type]?.countLabel;
  if (lbl) $('lbl-count').textContent = lbl;
  document.querySelectorAll('#panel-left .slider-row[data-for]').forEach(row => {
    const types = row.dataset.for.split(' ');
    row.hidden = !types.includes(f.type);
  });
}

function syncPropPanel() {
  const sec = $('sec-props');
  const t = selectedId ? state.tools.find(x => x.id === selectedId) : null;
  if (!t) { sec.hidden = true; return; }
  sec.hidden = false;
  $('prop-name').textContent = TOOL_DEFS[t.type].name;
  const deg = Math.round((t.rot * 180 / Math.PI) % 360);
  $('sl-rot').value = deg; $('out-rot').textContent = `${deg}°`;
  $('sl-size').value = t.size; $('out-size').textContent = t.size.toFixed(2);
  const tight = Math.round(t.tight * 100);
  $('sl-tight').value = tight; $('out-tight').textContent = `${tight}%`;
}

function syncUI() {
  document.querySelectorAll('#cloth-group .chip').forEach(b => b.classList.toggle('active', b.dataset.cloth === state.cloth));
  document.querySelectorAll('#fold-group .fold-btn').forEach(b => b.classList.toggle('active', b.dataset.fold === state.fold.type));
  syncFoldSliders();
  syncPropPanel();
  syncHistoryButtons();

  const avg = averageDepth(state.D);
  const cObj = CLOTHS[state.cloth] || CLOTHS.cotton;
  $('dip-swatch').style.background = dyeToCss(avg, cObj.color);
  $('dip-count').textContent = state.dips.length;
  $('depth-name').textContent = depthName(avg);

  const log = $('dip-log');
  log.innerHTML = '';
  state.dips.forEach((d, idx) => {
    const li = document.createElement('li');
    li.innerHTML = `<b>#${idx + 1}</b><span>${d.fold} · ${d.soak}分 · ${d.conc}% · ${d.tools}具${d.early ? '（提早取出）' : ''}</span>`;
    log.appendChild(li);
  });
}

// ---------- 綁定面板事件 ----------
document.querySelectorAll('#cloth-group .chip').forEach(b => b.addEventListener('click', () => {
  if (busy || b.dataset.cloth === state.cloth) return;
  state.cloth = b.dataset.cloth;
  cloth.setCloth(state.cloth);
  syncUI();
  pushHistory(`切換布料：${CLOTHS[state.cloth].name}`);
}));

document.querySelectorAll('#fold-group .fold-btn').forEach(b => b.addEventListener('click', () => {
  if (busy) return;
  const type = b.dataset.fold;
  if (type === state.fold.type) return;
  state.fold.type = type;
  cloth.setFold(state.fold, 850);
  syncUI();
  pushHistory(`摺法：${FOLD_TYPES[type].name}`);
}));

function bindFoldSlider(id, key, fmt) {
  const sl = $(id);
  sl.addEventListener('input', () => {
    state.fold[key] = +sl.value;
    syncFoldSliders();
    cloth.setFold(state.fold, 180);
  });
  sl.addEventListener('change', () => pushHistory(`調整${fmt}`));
}
bindFoldSlider('sl-count', 'count', '摺數');
bindFoldSlider('sl-count2', 'count2', '第二向摺數');
bindFoldSlider('sl-angle', 'angle', '摺線角度');
bindFoldSlider('sl-seed', 'seed', '揉捏形態');
bindFoldSlider('sl-press', 'press', '壓緊程度');

$('sl-defsize').addEventListener('input', e => { $('out-defsize').textContent = (+e.target.value).toFixed(2); });
$('sl-deftight').addEventListener('input', e => { $('out-deftight').textContent = `${e.target.value}%`; });

toolGrid.addEventListener('click', e => {
  const btn = e.target.closest('.tool-btn');
  if (!btn || busy) return;
  setActiveTool(btn.dataset.tool);
});

// 選取工具屬性
$('sl-rot').addEventListener('input', e => {
  const t = state.tools.find(x => x.id === selectedId);
  if (!t) return;
  t.rot = (+e.target.value) * Math.PI / 180;
  $('out-rot').textContent = `${e.target.value}°`;
  const g = meshMap.get(t.id);
  if (g) layoutTool(t, g);
});
$('sl-rot').addEventListener('change', () => pushHistory('旋轉工具'));

$('sl-size').addEventListener('input', e => {
  const t = state.tools.find(x => x.id === selectedId);
  if (!t) return;
  t.size = +e.target.value;
  $('out-size').textContent = t.size.toFixed(2);
  updateToolMesh(t);
});
$('sl-size').addEventListener('change', () => pushHistory('調整工具尺寸'));

$('sl-tight').addEventListener('input', e => {
  const t = state.tools.find(x => x.id === selectedId);
  if (!t) return;
  t.tight = +e.target.value / 100;
  $('out-tight').textContent = `${e.target.value}%`;
});
$('sl-tight').addEventListener('change', () => pushHistory('調整綁夾鬆緊'));

function rotateSelected(deg) {
  const t = state.tools.find(x => x.id === selectedId);
  if (!t || busy) return;
  t.rot += deg * Math.PI / 180;
  const g = meshMap.get(t.id);
  if (g) layoutTool(t, g);
  syncPropPanel();
  pushHistory('旋轉工具');
}

function removeToolById(id) {
  if (!id || busy) return;
  const idx = state.tools.findIndex(x => x.id === id);
  if (idx < 0) return;
  const [removed] = state.tools.splice(idx, 1);
  const g = meshMap.get(removed.id);
  if (g) { toolsGroup.remove(g); disposeGroup(g); meshMap.delete(removed.id); }
  if (selectedId === id) selectedId = null;
  updateSelectionRing();
  audio.sfx('pop');
  pushHistory(`移除 ${TOOL_DEFS[removed.type].name}`);
  toast(`已刪除 ${TOOL_DEFS[removed.type].name}`);
}

function deleteSelected() {
  removeToolById(selectedId);
}

$('btn-rot-l').addEventListener('click', () => rotateSelected(-15));
$('btn-rot-r').addEventListener('click', () => rotateSelected(15));
$('btn-del').addEventListener('click', deleteSelected);
$('btn-clear-tools').addEventListener('click', () => {
  if (busy || !state.tools.length) return;
  state.tools = [];
  selectTool(null);
  rebuildTools();
  audio.sfx('pop');
  pushHistory('清空所有防染工具');
  toast('已清空所有防染工具');
});

// 染缸與拆解
$('sl-soak').addEventListener('input', e => { $('out-soak').textContent = `${e.target.value} 分`; });
$('sl-conc').addEventListener('input', e => { $('out-conc').textContent = `${e.target.value}%`; });
$('btn-dip').addEventListener('click', runDipProcess);
$('btn-lift').addEventListener('click', () => { liftEarly = true; $('btn-lift').disabled = true; });

$('btn-untie').addEventListener('click', () => {
  if (busy) return;
  if (!state.tools.length && state.fold.type === 'none') {
    toast('布料已經攤平且無綁夾');
    return;
  }
  state.tools = [];
  state.fold = defaultFold();
  selectTool(null);
  rebuildTools();
  cloth.setPreview(false, 1);
  $('btn-preview').classList.remove('active');
  cloth.setFold(state.fold, 950);
  audio.sfx('pop');
  syncUI();
  pushHistory('拆解攤平');
  toast('已拆除所有綁夾並攤平布料');
});

$('btn-reset').addEventListener('click', () => {
  if (busy) return;
  state.fold = defaultFold();
  state.tools = [];
  state.dips = [];
  state.D = new Float32Array(RES * RES);
  selectTool(null);
  rebuildTools();
  cloth.setPreview(false, 1);
  $('btn-preview').classList.remove('active');
  toolsGroup.visible = true;
  cloth.setFold(state.fold, 700);
  cloth.setDye(state.D);
  syncUI();
  pushHistory('換一塊新布');
  toast('已換上全新素布');
});

function clearAllSettings() {
  if (busy) return;
  state.cloth = 'cotton';
  state.fold = defaultFold();
  state.tools = [];
  state.dips = [];
  state.D = new Float32Array(RES * RES);

  setActiveTool('select');
  selectTool(null);
  rebuildTools();

  $('sl-defsize').value = 1; $('out-defsize').textContent = '1.00';
  $('sl-deftight').value = 80; $('out-deftight').textContent = '80%';
  $('sl-soak').value = 4; $('out-soak').textContent = '4 分';
  $('sl-conc').value = 80; $('out-conc').textContent = '80%';

  if (capture.active) capture.close();
  cloth.setPreview(false, 1);
  $('btn-preview').classList.remove('active');
  toolsGroup.visible = true;
  cloth.setCloth(state.cloth);
  cloth.setFold(state.fold, 700);
  cloth.setDye(state.D);

  camera.position.set(1.6, 9.5, 11);
  controls.target.copy(SCENE_CENTER);
  controls.update();

  audio.sfx('pop');
  syncUI();
  pushHistory('清除全部設定');
  toast('已一鍵清除全部設定並還原初始狀態');
}

$('btn-clear-all').addEventListener('click', clearAllSettings);
$('btn-clear-all-panel').addEventListener('click', clearAllSettings);

// ---------- 頂部工具列 ----------
$('btn-undo').addEventListener('click', () => {
  if (busy) return;
  const res = history.undo();
  if (res) { applySnap(res.snap); toast(`復原：${res.label}`); }
});

$('btn-redo').addEventListener('click', () => {
  if (busy) return;
  const res = history.redo();
  if (res) { applySnap(res.snap); toast(`重做：${res.label}`); }
});

$('btn-preview').addEventListener('click', () => {
  if (busy) return;
  const next = !cloth.preview;
  cloth.setPreview(next, 750);
  $('btn-preview').classList.toggle('active', next);
  toolsGroup.visible = !next;
  toast(next ? '展開檢視花紋中（再次點擊恢復）' : '已恢復原本摺疊狀態');
});

$('btn-capture').addEventListener('click', () => {
  if (capture.active) {
    capture.close();
    $('btn-capture').classList.remove('active');
  } else {
    capture.open();
    $('btn-capture').classList.add('active');
  }
});

// 專案匯出／匯入
$('btn-export').addEventListener('click', () => {
  const data = serialize(state);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `indigo-dye-${stamp()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('已匯出專案 JSON');
});

$('btn-import').addEventListener('click', () => $('file-import').click());
$('file-import').addEventListener('change', async e => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const obj = JSON.parse(await file.text());
    const loaded = deserialize(obj, Object.keys(TOOL_DEFS));
    state.cloth = loaded.cloth;
    state.fold = { ...defaultFold(), ...loaded.fold };
    state.tools = loaded.tools;
    nextToolId = state.tools.reduce((m, t) => Math.max(m, t.id), 0) + 1;
    state.dips = loaded.dips;
    state.D = loaded.D;
    selectTool(null);
    cloth.setCloth(state.cloth);
    cloth.setFold(state.fold, 600);
    cloth.setDye(state.D);
    rebuildTools();
    syncUI();
    history.reset(makeSnap('匯入專案'));
    syncHistoryButtons();
    toast('已還原藍染專案');
  } catch (err) {
    toast('匯入失敗：' + err.message);
  }
});

// 說明視窗
$('btn-help').addEventListener('click', () => { $('help-modal').hidden = false; });
$('help-modal').querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { $('help-modal').hidden = true; }));
$('help-modal').addEventListener('pointerdown', e => { if (e.target === $('help-modal')) $('help-modal').hidden = true; });

// ---------- 音樂播放器 ----------
const playerEl = $('player');
function syncPlayer() {
  playerEl.classList.toggle('playing', audio.playing);
  $('mp-track').textContent = TRACKS[audio.idx].name;
  $('mp-play').querySelector('i').className = audio.playing ? 'fa-solid fa-pause' : 'fa-solid fa-play';
  const v = +$('mp-vol').value;
  $('mp-vol-icon').className = v === 0 ? 'fa-solid fa-volume-xmark mp-vol-icon' : v < 50 ? 'fa-solid fa-volume-low mp-vol-icon' : 'fa-solid fa-volume-high mp-vol-icon';
}

$('mp-mini').addEventListener('click', () => {
  if (window.innerWidth <= 820) playerEl.classList.toggle('expanded');
  else { audio.toggle(); syncPlayer(); }
});
$('mp-play').addEventListener('click', () => { audio.toggle(); syncPlayer(); });
$('mp-prev').addEventListener('click', () => { audio.prev(); syncPlayer(); });
$('mp-next').addEventListener('click', () => { audio.next(); syncPlayer(); });
$('mp-vol').addEventListener('input', e => { audio.setVolume(+e.target.value / 100); syncPlayer(); });

// ---------- 手機面板切換 ----------
document.querySelectorAll('#mobile-dock button').forEach(btn => btn.addEventListener('click', () => {
  const target = $(btn.dataset.target);
  const willOpen = !target.classList.contains('open');
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('open'));
  document.querySelectorAll('#mobile-dock button').forEach(b => b.classList.remove('active'));
  if (willOpen) {
    target.classList.add('open');
    btn.classList.add('active');
  }
}));

// ---------- 鍵盤快捷鍵 ----------
window.addEventListener('keydown', e => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  if (!$('editor-modal').hidden || !$('help-modal').hidden) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) $('btn-redo').click();
    else $('btn-undo').click();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    $('btn-redo').click();
  } else if (e.key === 'Escape') {
    setActiveTool('select');
    selectTool(null);
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    deleteSelected();
  } else if (e.key.toLowerCase() === 'q') {
    rotateSelected(-15);
  } else if (e.key.toLowerCase() === 'e') {
    rotateSelected(15);
  }
});

// ---------- 視窗縮放與主迴圈 ----------
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}
window.addEventListener('resize', resize);
resize();

// 初始快照與載入完成
syncUI();
syncPlayer();
history.reset(makeSnap('初始素布'));
syncHistoryButtons();

const clock = new THREE.Clock();
let firstFrame = true;
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  const elapsed = clock.elapsedTime;
  controls.update();
  cloth.update(dt);
  vat.update(elapsed);
  drips.update(dt, p => vat.addDrop(p.x, p.z, 0.28));
  renderer.render(scene, camera);
  capture.afterRender();
  if (firstFrame) {
    firstFrame = false;
    const ld = $('loading');
    ld.classList.add('done');
    setTimeout(() => ld.remove(), 900);
  }
}
animate();
