import {
  renderIndigoPattern,
  TECHNIQUE_META,
  INDIGO_STAGES,
} from "./patternGenerator.js";
import { IndigoScene3D } from "./scene3d.js";
import { initDraggableMascot } from "./mascot.js";
import { DIYWorkbench } from "./diyWorkbench.js";
import { HealingAudioEngine } from "./healingAudio.js";
import { MediaStudio } from "./mediaStudio.js";

// 系統核心狀態
const state = {
  mode: "preset", // "preset" | "diy"
  technique: "kumo",
  dips: 3,
  oxidation: 100,
  resist: 58,
  bleed: 45,
  density: 5,
  material: "linen",
  shape: "square",
  wind: 35,
  seed: 42,
  folds: ["v", "h"],
  crumple: 0,
  twist: 0,
  bindings: [
    { type: "marble", x: 0.32, y: 0.32, size: 0.12, angle: 0 },
    { type: "chopstick", x: 0.72, y: 0.68, size: 0.1, angle: Math.PI / 4, length: 0.22 },
  ],
  vatPasses: [],
};

// Undo / Redo 歷史堆疊
const undoStack = [];
const redoStack = [];
const MAX_HISTORY = 40;

const textureCanvas = document.createElement("canvas");
textureCanvas.width = 512;
textureCanvas.height = 512;

// DOM 元件
const canvasContainer = document.getElementById("canvasContainer");
const previewCanvas = document.getElementById("patternPreviewCanvas");
const preview2dCard = document.getElementById("preview2dCard");
const btnToggle2D = document.getElementById("btnToggle2D");
const btnClose2D = document.getElementById("btnClose2D");
const btnResetCamera = document.getElementById("btnResetCamera");
const btnRandomSeed = document.getElementById("btnRandomSeed");
const btnSimulateDip = document.getElementById("btnSimulateDip");
const btnToggleCraftStage = document.getElementById("btnToggleCraftStage");

const btnUndo = document.getElementById("btnUndo");
const btnRedo = document.getElementById("btnRedo");
const btnMusicToggle = document.getElementById("btnMusicToggle");
const musicLabel = document.getElementById("musicLabel");
const btnImportJson = document.getElementById("btnImportJson");
const btnExportJson = document.getElementById("btnExportJson");
const jsonFileInput = document.getElementById("jsonFileInput");
const btnRecordVideo = document.getElementById("btnRecordVideo");
const recordLabel = document.getElementById("recordLabel");
const btnOpenStudio = document.getElementById("btnOpenStudio");

const colorSwatch = document.getElementById("colorSwatch");
const colorName = document.getElementById("colorName");
const colorDesc = document.getElementById("colorDesc");
const techniquePoetic = document.getElementById("techniquePoetic");

const rangeDips = document.getElementById("rangeDips");
const rangeOxidation = document.getElementById("rangeOxidation");
const rangeResist = document.getElementById("rangeResist");
const rangeBleed = document.getElementById("rangeBleed");
const rangeDensity = document.getElementById("rangeDensity");
const rangeWind = document.getElementById("rangeWind");

const valDips = document.getElementById("valDips");
const valOxidation = document.getElementById("valOxidation");
const valResist = document.getElementById("valResist");
const valBleed = document.getElementById("valBleed");
const valDensity = document.getElementById("valDensity");
const valWind = document.getElementById("valWind");

const presetSection = document.getElementById("presetSection");
const diySection = document.getElementById("diySection");
const foldBadge = document.getElementById("foldBadge");
const foldHistory = document.getElementById("foldHistory");
const diyBoardCanvas = document.getElementById("diyBoardCanvas");
const selectedToolBar = document.getElementById("selectedToolBar");
const selectedToolLabel = document.getElementById("selectedToolLabel");
const btnDeleteSelected = document.getElementById("btnDeleteSelected");

const rangeToolSize = document.getElementById("rangeToolSize");
const rangeToolAngle = document.getElementById("rangeToolAngle");
const valToolSize = document.getElementById("valToolSize");
const valToolAngle = document.getElementById("valToolAngle");
const rangeCrumple = document.getElementById("rangeCrumple");
const rangeTwist = document.getElementById("rangeTwist");
const valCrumple = document.getElementById("valCrumple");
const valTwist = document.getElementById("valTwist");

const vatPassBadge = document.getElementById("vatPassBadge");
const vatHistoryLog = document.getElementById("vatHistoryLog");

// 初始化 3D 舞台、吉祥物、療癒音景、攝影棚
const scene3D = new IndigoScene3D(canvasContainer);
initDraggableMascot(document.getElementById("mascotWidget"));
const healingAudio = new HealingAudioEngine();
const mediaStudio = new MediaStudio(scene3D, () => textureCanvas);

let updateTimer = null;
let oxidationAnimId = null;

function cloneStateSnapshot() {
  return JSON.parse(
    JSON.stringify({
      mode: state.mode,
      technique: state.technique,
      dips: state.dips,
      oxidation: state.oxidation,
      resist: state.resist,
      bleed: state.bleed,
      density: state.density,
      material: state.material,
      shape: state.shape,
      wind: state.wind,
      seed: state.seed,
      folds: state.folds,
      crumple: state.crumple,
      twist: state.twist,
      bindings: state.bindings,
      vatPasses: state.vatPasses,
    })
  );
}

function pushUndoSnapshot() {
  undoStack.push(cloneStateSnapshot());
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  redoStack.length = 0;
  updateHistoryButtons();
}

function restoreSnapshot(snap) {
  Object.assign(state, snap);
  syncAllUIWithState();
  refreshPattern(true);
}

function updateHistoryButtons() {
  btnUndo.disabled = undoStack.length === 0;
  btnRedo.disabled = redoStack.length === 0;
}

btnUndo.addEventListener("click", () => {
  if (undoStack.length === 0) return;
  redoStack.push(cloneStateSnapshot());
  const prev = undoStack.pop();
  restoreSnapshot(prev);
  updateHistoryButtons();
});

btnRedo.addEventListener("click", () => {
  if (redoStack.length === 0) return;
  undoStack.push(cloneStateSnapshot());
  const next = redoStack.pop();
  restoreSnapshot(next);
  updateHistoryButtons();
});

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
    if (document.activeElement?.tagName === "INPUT") return;
    e.preventDefault();
    btnUndo.click();
  } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))) {
    if (document.activeElement?.tagName === "INPUT") return;
    e.preventDefault();
    btnRedo.click();
  }
});

function updateColorBadge() {
  const stage = INDIGO_STAGES[Math.min(INDIGO_STAGES.length - 1, Math.max(0, state.dips - 1))];
  const ox = state.oxidation / 100;
  const leuco = [
    Math.min(255, stage.rgb[0] + 42),
    Math.min(255, stage.rgb[1] + 72),
    Math.max(40, stage.rgb[2] - 28),
  ];
  const r = Math.round(leuco[0] + (stage.rgb[0] - leuco[0]) * ox);
  const g = Math.round(leuco[1] + (stage.rgb[1] - leuco[1]) * ox);
  const b = Math.round(leuco[2] + (stage.rgb[2] - leuco[2]) * ox);

  colorSwatch.style.background = `rgb(${r}, ${g}, ${b})`;
  colorName.textContent = stage.name;
  colorDesc.textContent =
    state.oxidation < 50 ? "還原顯色中・剛離染缸的青綠微光" : stage.desc;
}

function updateStageToggleBtn() {
  if (state.mode !== "diy") {
    btnToggleCraftStage.classList.add("is-hidden");
    return;
  }
  btnToggleCraftStage.classList.remove("is-hidden");
  if (scene3D.stageMode === "craft") {
    btnToggleCraftStage.innerHTML = '<i class="fa-solid fa-shirt"></i><span>拆線展開預覽</span>';
  } else {
    btnToggleCraftStage.innerHTML = '<i class="fa-solid fa-table"></i><span>回到桌案綁紮</span>';
  }
}

function refreshPattern(immediate = false) {
  const run = () => {
    renderIndigoPattern(textureCanvas, state, 512);
    scene3D.updatePatternCanvas(textureCanvas);
    scene3D.updateCraftState(state);

    const pCtx = previewCanvas.getContext("2d");
    pCtx.drawImage(textureCanvas, 0, 0, previewCanvas.width, previewCanvas.height);
    updateColorBadge();
  };

  if (immediate) {
    run();
  } else {
    clearTimeout(updateTimer);
    updateTimer = setTimeout(run, 25);
  }
}

const TOOL_NAMES = {
  marble: "彈珠",
  chopstick: "筷子",
  clamp: "木夾子",
  thread: "棉線結",
};

const diyWorkbench = new DIYWorkbench(diyBoardCanvas, state, {
  onBeforeMutate: () => pushUndoSnapshot(),
  onChange: () => refreshPattern(true),
  onSelectChange: (item) => {
    if (!item) {
      selectedToolBar.classList.add("is-hidden");
      return;
    }
    selectedToolBar.classList.remove("is-hidden");
    selectedToolLabel.innerHTML = `<i class="fa-solid fa-check-double"></i> 已選取：${TOOL_NAMES[item.type] || "工具"}`;
    const sz = Math.round((item.size || 0.11) * 100);
    rangeToolSize.value = sz;
    valToolSize.textContent = sz <= 8 ? "小" : sz <= 14 ? "中" : "大";
    const deg = Math.round(((item.angle || 0) * 180) / Math.PI) % 180;
    rangeToolAngle.value = deg < 0 ? deg + 180 : deg;
    valToolAngle.textContent = `${rangeToolAngle.value}°`;
  },
});

btnDeleteSelected.addEventListener("click", () => {
  diyWorkbench.deleteSelected();
});

// 3D 桌案上直接點擊綁紮或移除
scene3D.onClothClick = (nx, ny) => {
  if (diyWorkbench.activeTool === "eraser") {
    diyWorkbench._eraseNearest(nx, ny);
    return;
  }
  pushUndoSnapshot();
  state.bindings.push({
    type: diyWorkbench.activeTool === "select" ? "marble" : diyWorkbench.activeTool,
    x: nx,
    y: ny,
    size: diyWorkbench.toolSize,
    angle: diyWorkbench.toolAngle,
    length: 0.24,
  });
  diyWorkbench.renderBoard();
  refreshPattern(true);
};

const FOLD_LABELS = {
  h: "橫對摺",
  v: "縱對摺",
  diag: "三角摺",
  accordionH: "橫風琴摺",
  accordionV: "縱風琴摺",
};

function updateFoldStatusUI() {
  let layers = 1;
  for (const f of state.folds) {
    layers *= f === "accordionH" || f === "accordionV" ? 3 : 2;
  }
  foldBadge.textContent = state.folds.length === 0 ? "未摺疊 (1 層)" : `已摺 ${state.folds.length} 次 (${layers} 層)`;
  foldHistory.textContent =
    state.folds.length === 0
      ? "目前為平攤原胚布，點擊上方按鈕即可開始摺疊。"
      : `摺疊順序：${state.folds.map((f) => FOLD_LABELS[f] || f).join(" → ")}`;
  diyWorkbench.renderBoard();
}

function updateVatStatusUI() {
  const count = state.vatPasses.length;
  vatPassBadge.textContent = count === 0 ? "尚未入缸" : `已套染 ${count} 回合`;
  if (count === 0) {
    vatHistoryLog.textContent = "提示：綁好工具後點「投入染缸浸染」→「取出空氣氧化」→ 可改綁或加夾再投入！";
  } else {
    const summary = state.vatPasses
      .map((p, i) => `第${i + 1}輪(${p.bindings.length}件工具)`)
      .join(" → ");
    vatHistoryLog.textContent = `染缸歷程：${summary}`;
  }
}

function syncAllUIWithState() {
  // 模式分頁
  document.querySelectorAll(".mode-tab").forEach((el) => {
    const active = el.dataset.mode === state.mode;
    el.classList.toggle("active", active);
    el.setAttribute("aria-selected", active ? "true" : "false");
  });
  presetSection.classList.toggle("is-hidden", state.mode === "diy");
  diySection.classList.toggle("is-hidden", state.mode !== "diy");
  scene3D.setStageMode(state.mode === "diy" ? "craft" : "hang");

  // 滑桿
  rangeDips.value = state.dips;
  valDips.textContent = `${state.dips} 次`;
  rangeOxidation.value = state.oxidation;
  valOxidation.textContent = `${state.oxidation}%`;
  rangeResist.value = state.resist;
  valResist.textContent = `${state.resist}%`;
  rangeBleed.value = state.bleed;
  valBleed.textContent = `${state.bleed}%`;
  rangeDensity.value = state.density;
  valDensity.textContent = `${state.density}`;
  rangeWind.value = state.wind;
  valWind.textContent = `${state.wind}%`;
  scene3D.setWindStrength(state.wind / 100);

  rangeCrumple.value = state.crumple;
  valCrumple.textContent = `${state.crumple}%`;
  rangeTwist.value = state.twist;
  valTwist.textContent = `${state.twist} 圈`;

  // 材質與形狀
  document.querySelectorAll("#fabricMaterialGroup .pill-btn").forEach((el) => {
    el.classList.toggle("active", el.dataset.mat === state.material);
  });
  scene3D.setMaterial(state.material);

  document.querySelectorAll("#fabricShapeGroup .pill-btn").forEach((el) => {
    el.classList.toggle("active", el.dataset.shape === state.shape);
  });
  scene3D.setShape(state.shape);

  updateFoldStatusUI();
  updateVatStatusUI();
  updateStageToggleBtn();
}

// 模式切換
document.querySelector(".mode-tabs").addEventListener("click", (e) => {
  const tab = e.target.closest(".mode-tab");
  if (!tab || tab.dataset.mode === state.mode) return;
  pushUndoSnapshot();
  state.mode = tab.dataset.mode;
  syncAllUIWithState();
  refreshPattern(true);
});

btnToggleCraftStage.addEventListener("click", () => {
  const next = scene3D.stageMode === "craft" ? "hang" : "craft";
  scene3D.setStageMode(next);
  updateStageToggleBtn();
});

// 摺疊操作
document.getElementById("foldActions").addEventListener("click", (e) => {
  const btn = e.target.closest(".fold-btn");
  if (!btn) return;
  if (btn.id === "btnUndoFold") {
    if (state.folds.length > 0) {
      pushUndoSnapshot();
      state.folds.pop();
      updateFoldStatusUI();
      refreshPattern(true);
    }
    return;
  }
  const foldType = btn.dataset.fold;
  if (foldType && state.folds.length < 6) {
    pushUndoSnapshot();
    state.folds.push(foldType);
    updateFoldStatusUI();
    refreshPattern(true);
  }
});

// 工具選擇
document.getElementById("toolGrid").addEventListener("click", (e) => {
  const btn = e.target.closest(".tool-btn");
  if (!btn) return;
  document.querySelectorAll(".tool-btn").forEach((el) => el.classList.remove("active"));
  btn.classList.add("active");
  diyWorkbench.setTool(btn.dataset.tool);
});

document.getElementById("btnUndoBinding").addEventListener("click", () => {
  if (state.bindings.length > 0) {
    pushUndoSnapshot();
    state.bindings.pop();
    diyWorkbench.clearSelection();
    refreshPattern(true);
  }
});

document.getElementById("btnClearBindings").addEventListener("click", () => {
  if (state.bindings.length === 0) return;
  pushUndoSnapshot();
  state.bindings = [];
  diyWorkbench.clearSelection();
  refreshPattern(true);
});

rangeToolSize.addEventListener("input", () => {
  const v = parseInt(rangeToolSize.value, 10);
  diyWorkbench.setToolSize(v);
  valToolSize.textContent = v <= 8 ? "小" : v <= 14 ? "中" : "大";
});

rangeToolAngle.addEventListener("input", () => {
  const deg = parseInt(rangeToolAngle.value, 10);
  diyWorkbench.setToolAngle(deg);
  valToolAngle.textContent = `${deg}°`;
});

rangeCrumple.addEventListener("input", () => {
  state.crumple = parseInt(rangeCrumple.value, 10);
  valCrumple.textContent = `${state.crumple}%`;
  refreshPattern();
});

rangeTwist.addEventListener("input", () => {
  state.twist = parseFloat(rangeTwist.value);
  valTwist.textContent = `${state.twist} 圈`;
  refreshPattern();
});

// 步驟三：真實染缸流程（投入染缸 -> 取出空氣氧化 -> 洗淨重染）
function runOxidationAnimation() {
  if (oxidationAnimId) {
    cancelAnimationFrame(oxidationAnimId);
    oxidationAnimId = null;
  }
  btnSimulateDip.classList.add("is-running");
  let progress = state.oxidation;

  const step = () => {
    progress += 1.8;
    const ox = Math.min(100, Math.round(progress));
    state.oxidation = ox;
    rangeOxidation.value = ox;
    valOxidation.textContent = `${ox}%`;
    refreshPattern(true);

    if (ox < 100) {
      oxidationAnimId = requestAnimationFrame(step);
    } else {
      btnSimulateDip.classList.remove("is-running");
      oxidationAnimId = null;
    }
  };
  step();
}

document.getElementById("btnDipIntoVat").addEventListener("click", () => {
  pushUndoSnapshot();
  state.vatPasses.push(
    JSON.parse(
      JSON.stringify({
        folds: state.folds,
        bindings: state.bindings,
        crumple: state.crumple,
        twist: state.twist,
        bleed: state.bleed,
        resist: state.resist,
        seed: state.seed,
      })
    )
  );
  // 剛投入染缸時，呈現青綠還原色
  state.oxidation = 0;
  state.dips = Math.min(8, Math.max(state.dips, state.vatPasses.length + 1));
  rangeOxidation.value = 0;
  valOxidation.textContent = "0%";
  rangeDips.value = state.dips;
  valDips.textContent = `${state.dips} 次`;
  updateVatStatusUI();
  refreshPattern(true);
});

document.getElementById("btnLiftAndOxidize").addEventListener("click", () => {
  state.oxidation = 0;
  runOxidationAnimation();
});

document.getElementById("btnResetVat").addEventListener("click", () => {
  pushUndoSnapshot();
  state.vatPasses = [];
  state.oxidation = 100;
  rangeOxidation.value = 100;
  valOxidation.textContent = "100%";
  updateVatStatusUI();
  refreshPattern(true);
});

// 經典技法切換
document.getElementById("techniqueGrid").addEventListener("click", (e) => {
  const btn = e.target.closest(".tech-card");
  if (!btn) return;
  pushUndoSnapshot();
  document.querySelectorAll(".tech-card").forEach((el) => el.classList.remove("active"));
  btn.classList.add("active");
  state.technique = btn.dataset.tech;
  techniquePoetic.textContent = TECHNIQUE_META[state.technique]?.poetic || "";
  refreshPattern(true);
});

// 織物材質與形狀
document.getElementById("fabricMaterialGroup").addEventListener("click", (e) => {
  const btn = e.target.closest(".pill-btn");
  if (!btn) return;
  pushUndoSnapshot();
  document.querySelectorAll("#fabricMaterialGroup .pill-btn").forEach((el) => el.classList.remove("active"));
  btn.classList.add("active");
  state.material = btn.dataset.mat;
  scene3D.setMaterial(state.material);
  refreshPattern(true);
});

document.getElementById("fabricShapeGroup").addEventListener("click", (e) => {
  const btn = e.target.closest(".pill-btn");
  if (!btn) return;
  pushUndoSnapshot();
  document.querySelectorAll("#fabricShapeGroup .pill-btn").forEach((el) => el.classList.remove("active"));
  btn.classList.add("active");
  state.shape = btn.dataset.shape;
  scene3D.setShape(state.shape);
});

// 染缸工藝參數滑桿
rangeDips.addEventListener("input", () => {
  state.dips = parseInt(rangeDips.value, 10);
  valDips.textContent = `${state.dips} 次`;
  refreshPattern();
});

rangeOxidation.addEventListener("input", () => {
  state.oxidation = parseInt(rangeOxidation.value, 10);
  valOxidation.textContent = `${state.oxidation}%`;
  refreshPattern();
});

rangeResist.addEventListener("input", () => {
  state.resist = parseInt(rangeResist.value, 10);
  valResist.textContent = `${state.resist}%`;
  refreshPattern();
});

rangeBleed.addEventListener("input", () => {
  state.bleed = parseInt(rangeBleed.value, 10);
  valBleed.textContent = `${state.bleed}%`;
  refreshPattern();
});

rangeDensity.addEventListener("input", () => {
  state.density = parseInt(rangeDensity.value, 10);
  valDensity.textContent = `${state.density}`;
  refreshPattern();
});

rangeWind.addEventListener("input", () => {
  state.wind = parseInt(rangeWind.value, 10);
  valWind.textContent = `${state.wind}%`;
  scene3D.setWindStrength(state.wind / 100);
});

btnRandomSeed.addEventListener("click", () => {
  pushUndoSnapshot();
  state.seed = Math.floor(Math.random() * 99999) + 1;
  refreshPattern(true);
});

btnToggle2D.addEventListener("click", () => preview2dCard.classList.toggle("is-hidden"));
btnClose2D.addEventListener("click", () => preview2dCard.classList.add("is-hidden"));
btnResetCamera.addEventListener("click", () => scene3D.resetCamera());

btnSimulateDip.addEventListener("click", () => {
  if (scene3D.stageMode === "craft") {
    scene3D.setStageMode("hang");
    updateStageToggleBtn();
  }
  state.oxidation = 0;
  runOxidationAnimation();
});

// 療癒音樂開關
btnMusicToggle.addEventListener("click", () => {
  const playing = healingAudio.toggle();
  btnMusicToggle.classList.toggle("is-playing", playing);
  musicLabel.textContent = playing ? "音景播放中" : "療癒音樂";
});

// JSON 匯出與匯入
btnExportJson.addEventListener("click", () => {
  const payload = {
    app: "藍染｜indigo dye",
    version: 2,
    exportedAt: new Date().toISOString(),
    project: cloneStateSnapshot(),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `indigo-dye-project-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

btnImportJson.addEventListener("click", () => jsonFileInput.click());
jsonFileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      const proj = parsed.project || parsed;
      if (!proj || typeof proj !== "object") throw new Error("格式不正確");
      pushUndoSnapshot();
      restoreSnapshot(proj);
    } catch (err) {
      alert(`匯入失敗：${err.message}`);
    } finally {
      jsonFileInput.value = "";
    }
  };
  reader.readAsText(file);
});

// 錄影開關
btnRecordVideo.addEventListener("click", () => {
  const recording = mediaStudio.toggleRecording(() => {
    btnRecordVideo.classList.remove("is-recording");
    recordLabel.textContent = "錄影";
  });
  btnRecordVideo.classList.toggle("is-recording", recording);
  recordLabel.textContent = recording ? "停止錄影" : "錄影";
});

// 典藏拍照與文字落款攝影棚 Modal
const exportModal = document.getElementById("exportModal");
const studioExportCanvas = document.getElementById("studioExportCanvas");
const exportSource = document.getElementById("exportSource");
const exportRatio = document.getElementById("exportRatio");
const customSizeRow = document.getElementById("customSizeRow");
const customWidth = document.getElementById("customWidth");
const customHeight = document.getElementById("customHeight");
const exportZoom = document.getElementById("exportZoom");
const exportPanX = document.getElementById("exportPanX");
const exportPanY = document.getElementById("exportPanY");
const exportText = document.getElementById("exportText");
const exportFont = document.getElementById("exportFont");
const exportTextDir = document.getElementById("exportTextDir");
const exportFontSize = document.getElementById("exportFontSize");
const exportTextColor = document.getElementById("exportTextColor");
const exportSealText = document.getElementById("exportSealText");
const exportSealStyle = document.getElementById("exportSealStyle");

function getStudioOptions() {
  return {
    source: exportSource.value,
    zoom: parseInt(exportZoom.value, 10),
    panX: parseInt(exportPanX.value, 10),
    panY: parseInt(exportPanY.value, 10),
    text: exportText.value,
    font: exportFont.value,
    dir: exportTextDir.value,
    fontSize: parseInt(exportFontSize.value, 10),
    textColor: exportTextColor.value,
    sealText: exportSealText.value,
    sealStyle: exportSealStyle.value,
  };
}

function updateStudioPreview() {
  if (exportModal.classList.contains("is-hidden")) return;
  const { w, h } = mediaStudio.getTargetDimensions(
    exportRatio.value,
    customWidth.value,
    customHeight.value
  );
  // 預覽畫布最長邊控制在 640px 保持流暢
  const maxPreview = 640;
  const ratio = Math.min(maxPreview / w, maxPreview / h, 1);
  mediaStudio.renderComposition(
    studioExportCanvas,
    getStudioOptions(),
    Math.round(w * ratio),
    Math.round(h * ratio)
  );
}

btnOpenStudio.addEventListener("click", () => {
  exportModal.classList.remove("is-hidden");
  updateStudioPreview();
});

document.getElementById("btnCloseExportModal").addEventListener("click", () => {
  exportModal.classList.add("is-hidden");
});

exportRatio.addEventListener("change", () => {
  customSizeRow.classList.toggle("is-hidden", exportRatio.value !== "custom");
  updateStudioPreview();
});

[
  exportSource,
  customWidth,
  customHeight,
  exportZoom,
  exportPanX,
  exportPanY,
  exportText,
  exportFont,
  exportTextDir,
  exportFontSize,
  exportTextColor,
  exportSealText,
  exportSealStyle,
].forEach((el) => el.addEventListener("input", updateStudioPreview));

document.getElementById("btnDownloadStudioPhoto").addEventListener("click", () => {
  const { w, h } = mediaStudio.getTargetDimensions(
    exportRatio.value,
    customWidth.value,
    customHeight.value
  );
  const fullCanvas = document.createElement("canvas");
  mediaStudio.renderComposition(fullCanvas, getStudioOptions(), w, h);
  const a = document.createElement("a");
  a.download = `indigo-dye-photo-${w}x${h}.png`;
  a.href = fullCanvas.toDataURL("image/png");
  a.click();
});

// 初始渲染
refreshPattern(true);
updateHistoryButtons();
