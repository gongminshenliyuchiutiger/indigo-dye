import {
  renderIndigoPattern,
  TECHNIQUE_META,
  INDIGO_STAGES,
} from "./patternGenerator.js";
import { IndigoScene3D } from "./scene3d.js";
import { initDraggableMascot } from "./mascot.js";
import { DIYWorkbench } from "./diyWorkbench.js";

// 系統狀態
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
  folds: ["v", "h"], // DIY 預設示範摺法：十字對摺（4 層）
  crumple: 0,
  twist: 0,
  bindings: [
    { type: "marble", x: 0.32, y: 0.32, size: 0.12, angle: 0 },
    { type: "chopstick", x: 0.72, y: 0.68, size: 0.1, angle: Math.PI / 4, length: 0.22 },
  ],
};

// 3D 貼圖專用離屏高解析畫布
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
const btnDownload = document.getElementById("btnDownload");
const btnRandomSeed = document.getElementById("btnRandomSeed");
const btnSimulateDip = document.getElementById("btnSimulateDip");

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

// 初始化 3D 舞台、吉祥物與自由手作工坊
const scene3D = new IndigoScene3D(canvasContainer);
initDraggableMascot(document.getElementById("mascotWidget"));

const presetSection = document.getElementById("presetSection");
const diySection = document.getElementById("diySection");
const foldBadge = document.getElementById("foldBadge");
const foldHistory = document.getElementById("foldHistory");
const diyBoardCanvas = document.getElementById("diyBoardCanvas");
const rangeToolSize = document.getElementById("rangeToolSize");
const rangeToolAngle = document.getElementById("rangeToolAngle");
const valToolSize = document.getElementById("valToolSize");
const valToolAngle = document.getElementById("valToolAngle");
const rangeCrumple = document.getElementById("rangeCrumple");
const rangeTwist = document.getElementById("rangeTwist");
const valCrumple = document.getElementById("valCrumple");
const valTwist = document.getElementById("valTwist");
const btnToggleCraftStage = document.getElementById("btnToggleCraftStage");

let updateTimer = null;
let oxidationAnimId = null;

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

    // 同步繪製 2D 展開圖預覽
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

const diyWorkbench = new DIYWorkbench(diyBoardCanvas, state, () => {
  refreshPattern(true);
});

// 讓使用者可以直接在 3D 桌案的布料上點擊綁紮工具或移除
scene3D.onClothClick = (nx, ny) => {
  if (diyWorkbench.activeTool === "eraser") {
    diyWorkbench._eraseNearest(nx, ny);
    return;
  }
  state.bindings.push({
    type: diyWorkbench.activeTool,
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
  if (state.folds.length === 0) {
    foldHistory.textContent = "目前為平攤原胚布，點擊上方按鈕即可開始摺疊。";
  } else {
    foldHistory.textContent = `摺疊順序：${state.folds.map((f) => FOLD_LABELS[f] || f).join(" → ")}`;
  }
  diyWorkbench.renderBoard();
}

// 模式切換分頁（經典絞染技法 vs 自由手作工坊）
document.querySelector(".mode-tabs").addEventListener("click", (e) => {
  const tab = e.target.closest(".mode-tab");
  if (!tab) return;
  document.querySelectorAll(".mode-tab").forEach((el) => {
    el.classList.remove("active");
    el.setAttribute("aria-selected", "false");
  });
  tab.classList.add("active");
  tab.setAttribute("aria-selected", "true");

  state.mode = tab.dataset.mode;
  if (state.mode === "diy") {
    presetSection.classList.add("is-hidden");
    diySection.classList.remove("is-hidden");
    scene3D.setStageMode("craft");
    updateFoldStatusUI();
  } else {
    diySection.classList.add("is-hidden");
    presetSection.classList.remove("is-hidden");
    scene3D.setStageMode("hang");
  }
  updateStageToggleBtn();
  refreshPattern(true);
});

// 切換「桌案綁紮」與「拆線展開預覽」視角
btnToggleCraftStage.addEventListener("click", () => {
  const next = scene3D.stageMode === "craft" ? "hang" : "craft";
  scene3D.setStageMode(next);
  updateStageToggleBtn();
});

// 摺疊操作按鈕
document.getElementById("foldActions").addEventListener("click", (e) => {
  const btn = e.target.closest(".fold-btn");
  if (!btn) return;
  if (btn.id === "btnUndoFold") {
    if (state.folds.length > 0) {
      state.folds.pop();
      updateFoldStatusUI();
      refreshPattern(true);
    }
    return;
  }
  const foldType = btn.dataset.fold;
  if (foldType && state.folds.length < 6) {
    state.folds.push(foldType);
    updateFoldStatusUI();
    refreshPattern(true);
  }
});

// 防染工具選擇（彈珠 / 筷子 / 木夾子 / 棉線結 / 移除）
document.getElementById("toolGrid").addEventListener("click", (e) => {
  const btn = e.target.closest(".tool-btn");
  if (!btn) return;
  document.querySelectorAll(".tool-btn").forEach((el) => el.classList.remove("active"));
  btn.classList.add("active");
  diyWorkbench.setTool(btn.dataset.tool);
});

document.getElementById("btnUndoBinding").addEventListener("click", () => {
  if (state.bindings.length > 0) {
    state.bindings.pop();
    diyWorkbench.renderBoard();
    refreshPattern(true);
  }
});

document.getElementById("btnClearBindings").addEventListener("click", () => {
  state.bindings = [];
  diyWorkbench.renderBoard();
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

// 技法按鈕切換
document.getElementById("techniqueGrid").addEventListener("click", (e) => {
  const btn = e.target.closest(".tech-card");
  if (!btn) return;
  document.querySelectorAll(".tech-card").forEach((el) => el.classList.remove("active"));
  btn.classList.add("active");
  state.technique = btn.dataset.tech;
  techniquePoetic.textContent = TECHNIQUE_META[state.technique]?.poetic || "";
  refreshPattern(true);
});

// 織物材質切換
document.getElementById("fabricMaterialGroup").addEventListener("click", (e) => {
  const btn = e.target.closest(".pill-btn");
  if (!btn) return;
  document.querySelectorAll("#fabricMaterialGroup .pill-btn").forEach((el) => el.classList.remove("active"));
  btn.classList.add("active");
  state.material = btn.dataset.mat;
  scene3D.setMaterial(state.material);
  refreshPattern(true);
});

// 布料形態切換
document.getElementById("fabricShapeGroup").addEventListener("click", (e) => {
  const btn = e.target.closest(".pill-btn");
  if (!btn) return;
  document.querySelectorAll("#fabricShapeGroup .pill-btn").forEach((el) => el.classList.remove("active"));
  btn.classList.add("active");
  state.shape = btn.dataset.shape;
  scene3D.setShape(state.shape);
});

// 滑桿綁定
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

// 隨機手作感種子
btnRandomSeed.addEventListener("click", () => {
  state.seed = Math.floor(Math.random() * 99999) + 1;
  refreshPattern(true);
});

// 2D 展開圖開關
btnToggle2D.addEventListener("click", () => {
  preview2dCard.classList.toggle("is-hidden");
});
btnClose2D.addEventListener("click", () => {
  preview2dCard.classList.add("is-hidden");
});

// 重設 3D 視角
btnResetCamera.addEventListener("click", () => {
  scene3D.resetCamera();
});

// 模擬浸染、拆線展開與空氣氧化過程（從 0% 青綠逐步氧化到 100% 靛藍）
btnSimulateDip.addEventListener("click", () => {
  if (oxidationAnimId) {
    cancelAnimationFrame(oxidationAnimId);
    oxidationAnimId = null;
  }

  // 若在桌案綁紮視角，按下去即「浸染並拆線展開」
  if (scene3D.stageMode === "craft") {
    scene3D.setStageMode("hang");
    updateStageToggleBtn();
  }

  btnSimulateDip.classList.add("is-running");
  let progress = 0;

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
});

// 典藏花紋下載（1024x1024 高解析 PNG）
btnDownload.addEventListener("click", () => {
  const exportCanvas = document.createElement("canvas");
  renderIndigoPattern(exportCanvas, state, 1024);
  const link = document.createElement("a");
  link.download = `indigo-dye-${state.technique}-dips${state.dips}.png`;
  link.href = exportCanvas.toDataURL("image/png");
  link.click();
});

// 初始渲染
refreshPattern(true);
