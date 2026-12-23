import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { generateWeaveNormalMap } from "./patternGenerator.js";

/**
 * 3D 藍染布料舞台管理器
 * 支援兩種狀態：
 * 1. "hang"（懸掛展示）：竹木掛桿 + 微風物理飄動
 * 2. "craft"（桌案手作）：原木工作桌 + 3D 摺疊/揉捏/絞擰形變 + 實體 3D 彈珠/筷子/木夾 + 3D 布面直接點擊綁紮
 */
export class IndigoScene3D {
  constructor(container) {
    this.container = container;
    this.windStrength = 0.35;
    this.shape = "square";
    this.materialType = "linen";
    this.stageMode = "hang"; // "hang" | "craft"
    this.clock = new THREE.Clock();

    this.basePositions = null;
    this.clothMesh = null;
    this.rodMesh = null;
    this.tableMesh = null;
    this.clothGeo = null;
    this.toolsGroup = new THREE.Group();
    this.hoverRing = null;

    this.craftState = {
      folds: [],
      bindings: [],
      crumple: 0,
      twist: 0,
    };
    this.onClothClick = null;

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this._pointerDownPos = null;

    this._initScene();
    this._initLights();
    this._initFloorAndTable();
    this._initHoverRing();
    this._buildCloth("square");
    this._bindEvents();
    this._animate();
  }

  _initScene() {
    const width = this.container.clientWidth || 800;
    const height = this.container.clientHeight || 600;

    this.scene = new THREE.Scene();
    this.scene.background = null;

    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    this.camera.position.set(0.3, 0.25, 4.6);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.container.appendChild(this.renderer.domElement);
    this.scene.add(this.toolsGroup);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 8.5;
    this.controls.maxPolarAngle = Math.PI * 0.62;
    this.controls.target.set(0, -0.05, 0);
  }

  _initLights() {
    const hemi = new THREE.HemisphereLight(0xfffdf8, 0xd8d0c2, 1.15);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff8ed, 1.55);
    keyLight.position.set(3.2, 4.5, 3.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 14;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd2e2f5, 0.65);
    rimLight.position.set(-3.5, 2.0, -3.0);
    this.scene.add(rimLight);
  }

  _initFloorAndTable() {
    // 懸掛模式的透明陰影地面
    const floorGeo = new THREE.PlaneGeometry(14, 14);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.14 });
    this.floorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.y = -1.95;
    this.floorMesh.receiveShadow = true;
    this.scene.add(this.floorMesh);

    // 桌案手作模式的溫潤原木工作桌
    const tableGeo = new THREE.BoxGeometry(5.2, 0.16, 4.2);
    const tableMat = new THREE.MeshStandardMaterial({
      color: 0xd9ccb8,
      roughness: 0.82,
      metalness: 0.02,
    });
    this.tableMesh = new THREE.Mesh(tableGeo, tableMat);
    this.tableMesh.position.set(0, -0.1, 0);
    this.tableMesh.receiveShadow = true;
    this.tableMesh.visible = false;
    this.scene.add(this.tableMesh);
  }

  _initHoverRing() {
    const ringGeo = new THREE.RingGeometry(0.055, 0.072, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x23426b,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
    });
    this.hoverRing = new THREE.Mesh(ringGeo, ringMat);
    this.hoverRing.visible = false;
    this.scene.add(this.hoverRing);
  }

  _createMaterial(colorTexture) {
    const normalCanvas = generateWeaveNormalMap(this.materialType, 256);
    const normalTex = new THREE.CanvasTexture(normalCanvas);
    normalTex.wrapS = THREE.RepeatWrapping;
    normalTex.wrapT = THREE.RepeatWrapping;
    normalTex.repeat.set(6, 6);

    const matConfig = {
      linen: { roughness: 0.88, sheen: 0.25, sheenRoughness: 0.8, normalScale: 0.55 },
      cotton: { roughness: 0.78, sheen: 0.35, sheenRoughness: 0.7, normalScale: 0.38 },
      silk: { roughness: 0.42, sheen: 0.9, sheenRoughness: 0.32, normalScale: 0.18 },
    }[this.materialType] || { roughness: 0.88, sheen: 0.25, sheenRoughness: 0.8, normalScale: 0.55 };

    return new THREE.MeshPhysicalMaterial({
      map: colorTexture || null,
      normalMap: normalTex,
      normalScale: new THREE.Vector2(matConfig.normalScale, matConfig.normalScale),
      roughness: matConfig.roughness,
      metalness: 0.0,
      sheen: matConfig.sheen,
      sheenRoughness: matConfig.sheenRoughness,
      sheenColor: new THREE.Color(0xeef3f8),
      side: THREE.DoubleSide,
    });
  }

  _buildCloth(shape) {
    this.shape = shape;
    const prevMap = this.clothMesh?.material?.map || null;

    if (this.clothMesh) {
      this.scene.remove(this.clothMesh);
      this.clothGeo.dispose();
    }
    if (this.rodMesh) {
      this.scene.remove(this.rodMesh);
      this.rodMesh.geometry.dispose();
      this.rodMesh.material.dispose();
    }

    let width = 2.4;
    let height = 2.4;
    let segW = 72;
    let segH = 72;

    if (shape === "scarf") {
      width = 1.25;
      height = 3.0;
      segW = 46;
      segH = 84;
    } else if (shape === "drape") {
      width = 2.85;
      height = 2.55;
      segW = 80;
      segH = 70;
    }

    this.clothGeo = new THREE.PlaneGeometry(width, height, segW, segH);
    const pos = this.clothGeo.attributes.position;
    this.basePositions = new Float32Array(pos.array.length);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const normY = (height / 2 - y) / height;
      let z = 0;
      if (shape === "drape") {
        z += Math.sin((x / width) * Math.PI * 6) * 0.14 * (0.2 + normY * 0.8);
      } else {
        z += Math.sin((x / width) * Math.PI * 2.5) * 0.045 * normY;
      }
      pos.setZ(i, z);
    }

    this.basePositions.set(pos.array);
    this.clothGeo.computeVertexNormals();

    const material = this._createMaterial(prevMap);
    this.clothMesh = new THREE.Mesh(this.clothGeo, material);
    this.clothMesh.castShadow = true;
    this.clothMesh.receiveShadow = true;
    this.scene.add(this.clothMesh);

    const rodWidth = width + 0.36;
    const rodGeo = new THREE.CylinderGeometry(0.032, 0.032, rodWidth, 20);
    rodGeo.rotateZ(Math.PI / 2);
    const rodMat = new THREE.MeshStandardMaterial({
      color: 0x6f533b,
      roughness: 0.65,
      metalness: 0.05,
    });
    this.rodMesh = new THREE.Mesh(rodGeo, rodMat);
    this.rodMesh.position.set(0, height / 2 + 0.07, 0);
    this.rodMesh.castShadow = true;
    this.scene.add(this.rodMesh);

    this.clothHeight = height;
    this.clothWidth = width;
    this._applyStageModeTransform();
  }

  /**
   * 切換「懸掛展示」與「桌案手作綁紮」模式
   */
  setStageMode(mode) {
    if (this.stageMode === mode) return;
    this.stageMode = mode;
    this._applyStageModeTransform();
    this.resetCamera();
  }

  _applyStageModeTransform() {
    const isCraft = this.stageMode === "craft";
    if (this.rodMesh) this.rodMesh.visible = !isCraft;
    if (this.floorMesh) this.floorMesh.visible = !isCraft;
    if (this.tableMesh) this.tableMesh.visible = isCraft;
    this.toolsGroup.visible = isCraft;
    if (!isCraft && this.hoverRing) this.hoverRing.visible = false;

    if (this.clothMesh) {
      if (isCraft) {
        this.clothMesh.rotation.set(-Math.PI / 2, 0, 0);
        this.clothMesh.position.set(0, 0.01, 0);
        this._rebuildCraftMeshAndTools();
      } else {
        this.clothMesh.rotation.set(0, 0, 0);
        this.clothMesh.position.set(0, 0.05, 0);
      }
    }
  }

  /**
   * 同步手作工坊狀態（摺疊、工具、揉捏、絞擰）到 3D 桌案幾何與實體 3D 工具
   */
  updateCraftState(craftState) {
    this.craftState = {
      folds: craftState.folds || [],
      bindings: craftState.bindings || [],
      crumple: craftState.crumple || 0,
      twist: craftState.twist || 0,
    };
    if (this.stageMode === "craft") {
      this._rebuildCraftMeshAndTools();
    }
  }

  _getFoldDisplayScale() {
    let sx = 1;
    let sy = 1;
    let layers = 1;
    for (const f of this.craftState.folds) {
      if (f === "v") {
        sx *= 0.68;
        layers *= 2;
      } else if (f === "h") {
        sy *= 0.68;
        layers *= 2;
      } else if (f === "accordionV") {
        sx *= 0.56;
        layers *= 3;
      } else if (f === "accordionH") {
        sy *= 0.56;
        layers *= 3;
      } else if (f === "diag") {
        layers *= 2;
      }
    }
    return {
      sx: Math.max(0.32, sx),
      sy: Math.max(0.32, sy),
      layers: Math.min(32, layers),
      hasDiag: this.craftState.folds.includes("diag"),
    };
  }

  /**
   * 計算桌案模式下 3D 布料每一個頂點的真實隆起/壓痕/摺疊/揉捏/絞擰形變，並建立實體 3D 工具
   */
  _rebuildCraftMeshAndTools() {
    if (!this.clothGeo || !this.basePositions) return;

    const pos = this.clothGeo.attributes.position;
    const w = this.clothWidth;
    const h = this.clothHeight;
    const { sx, sy, layers, hasDiag } = this._getFoldDisplayScale();
    const thickness = 0.008 + Math.log2(layers) * 0.012;

    const crumpleAmt = (this.craftState.crumple || 0) / 100;
    const twistAmt = this.craftState.twist || 0;

    for (let i = 0; i < pos.count; i++) {
      const bx = this.basePositions[i * 3];
      const by = this.basePositions[i * 3 + 1];

      // 歸一化座標 u, v (0..1)
      let u = bx / w + 0.5;
      let v = 0.5 - by / h;

      // 三角摺：將右上角摺疊貼合至左下三角形區域
      if (hasDiag && u > v) {
        const tmp = u;
        u = v;
        v = tmp;
      }

      let px = (u - 0.5) * w * sx;
      let py = (0.5 - v) * h * sy;
      let pz = thickness;

      // 螺旋絞擰變形
      if (twistAmt > 0) {
        const r = Math.hypot(px, py);
        const ang = twistAmt * 0.9 * (1 - Math.min(1, r / 1.5));
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        const nx = px * cos - py * sin;
        const ny = px * sin + py * cos;
        px = nx;
        py = ny;
        pz += Math.abs(Math.sin(Math.atan2(py, px) * 5 + r * 4)) * 0.045 * twistAmt;
      }

      // 揉捏成團（Crumple）立體皺摺
      if (crumpleAmt > 0) {
        const wave =
          Math.sin(px * 9.5 + py * 6.2) * 0.5 +
          Math.cos(px * 15.1 - py * 12.7) * 0.35 +
          Math.sin(px * 23 + py * 19) * 0.15;
        pz += Math.abs(wave) * 0.14 * crumpleAmt;
        // 揉皺時布面略微內縮
        px *= 1 - crumpleAmt * 0.16;
        py *= 1 - crumpleAmt * 0.16;
      }

      // 彈珠、筷子、木夾、棉線對布料頂點的真實隆起 / 壓痕
      for (const b of this.craftState.bindings) {
        const tx = (b.x - 0.5) * w * sx * (1 - crumpleAmt * 0.16);
        const ty = (0.5 - b.y) * h * sy * (1 - crumpleAmt * 0.16);
        const dx = px - tx;
        const dy = py - ty;
        const rWorld = (b.size || 0.11) * w * sx * 0.8;

        if (b.type === "marble") {
          const d = Math.hypot(dx, dy);
          if (d < rWorld * 1.4) {
            const bulge = Math.exp(-Math.pow(d / (rWorld * 0.55), 2)) * (rWorld * 0.72);
            const cinch = Math.exp(-Math.pow((d - rWorld * 0.68) / (rWorld * 0.18), 2)) * 0.025;
            pz += bulge - cinch;
          }
        } else if (b.type === "thread") {
          const d = Math.hypot(dx, dy);
          if (d < rWorld * 1.3) {
            const peak = Math.max(0, 1 - d / (rWorld * 0.9)) * 0.09;
            pz += peak;
          }
        } else if (b.type === "chopstick" || b.type === "clamp") {
          const d = Math.hypot(dx, dy);
          if (d < rWorld * 1.2) {
            pz -= 0.008;
          }
        }
      }

      pos.setXYZ(i, px, py, pz);
    }

    pos.needsUpdate = true;
    this.clothGeo.computeVertexNormals();

    // 重建實體 3D 工具模型
    this._rebuild3DTools(w * sx * (1 - crumpleAmt * 0.16), h * sy * (1 - crumpleAmt * 0.16), thickness);
  }

  _rebuild3DTools(effW, effH, baseZ) {
    while (this.toolsGroup.children.length > 0) {
      const child = this.toolsGroup.children[0];
      this.toolsGroup.remove(child);
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    }

    for (const b of this.craftState.bindings) {
      const wx = (b.x - 0.5) * effW;
      const wz = (b.y - 0.5) * effH; // 桌案平躺時，平面 Y 對應世界 Z
      const rWorld = (b.size || 0.11) * effW * 0.75;

      if (b.type === "marble") {
        // 3D 橘紅橡皮筋勒緊圈 + 隱約透出的彈珠頂端輪廓
        const torusGeo = new THREE.TorusGeometry(rWorld * 0.52, 0.012, 10, 28);
        torusGeo.rotateX(Math.PI / 2);
        const torusMat = new THREE.MeshStandardMaterial({ color: 0xc25b38, roughness: 0.65 });
        const torus = new THREE.Mesh(torusGeo, torusMat);
        torus.position.set(wx, baseZ + 0.02, wz);
        torus.castShadow = true;
        this.toolsGroup.add(torus);
      } else if (b.type === "chopstick") {
        const len = (b.length || 0.24) * effW * 2;
        const stickGeo = new THREE.CylinderGeometry(0.014, 0.01, len, 12);
        stickGeo.rotateZ(Math.PI / 2);
        const stickMat = new THREE.MeshStandardMaterial({ color: 0xb8864f, roughness: 0.7 });

        const group = new THREE.Group();
        const s1 = new THREE.Mesh(stickGeo, stickMat);
        const s2 = new THREE.Mesh(stickGeo, stickMat);
        s1.position.z = -0.02;
        s2.position.z = 0.02;
        s1.castShadow = true;
        s2.castShadow = true;
        group.add(s1, s2);
        group.position.set(wx, baseZ + 0.022, wz);
        group.rotation.y = -(b.angle || 0);
        this.toolsGroup.add(group);
      } else if (b.type === "clamp") {
        const bw = rWorld * 1.5;
        const bh = rWorld * 0.9;
        const boxGeo = new THREE.BoxGeometry(bw, 0.045, bh);
        const boxMat = new THREE.MeshStandardMaterial({ color: 0x9c6b3f, roughness: 0.78 });
        const box = new THREE.Mesh(boxGeo, boxMat);
        box.position.set(wx, baseZ + 0.025, wz);
        box.rotation.y = -(b.angle || 0);
        box.castShadow = true;
        this.toolsGroup.add(box);
      } else if (b.type === "thread") {
        const ringGeo = new THREE.TorusGeometry(rWorld * 0.35, 0.008, 8, 24);
        ringGeo.rotateX(Math.PI / 2);
        const ringMat = new THREE.MeshStandardMaterial({ color: 0xc95b42, roughness: 0.8 });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(wx, baseZ + 0.035, wz);
        ring.castShadow = true;
        this.toolsGroup.add(ring);
      }
    }
  }

  updatePatternCanvas(canvas) {
    if (!this.clothMesh) return;
    if (!this.clothMesh.material.map) {
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      this.clothMesh.material.map = tex;
      this.clothMesh.material.needsUpdate = true;
    } else {
      this.clothMesh.material.map.image = canvas;
      this.clothMesh.material.map.needsUpdate = true;
    }
  }

  setShape(shape) {
    if (this.shape === shape) return;
    this._buildCloth(shape);
  }

  setMaterial(materialType) {
    if (this.materialType === materialType) return;
    this.materialType = materialType;
    const currentMap = this.clothMesh?.material?.map || null;
    if (this.clothMesh) {
      this.clothMesh.material.dispose();
      this.clothMesh.material = this._createMaterial(currentMap);
    }
  }

  setWindStrength(val01) {
    this.windStrength = val01;
  }

  resetCamera() {
    if (this.stageMode === "craft") {
      this.camera.position.set(0, 3.1, 2.35);
      this.controls.target.set(0, 0, 0);
    } else {
      this.camera.position.set(0.3, 0.25, 4.6);
      this.controls.target.set(0, -0.05, 0);
    }
    this.controls.update();
  }

  _animate = () => {
    requestAnimationFrame(this._animate);
    const t = this.clock.getElapsedTime();

    if (this.stageMode === "hang" && this.clothGeo && this.basePositions) {
      const pos = this.clothGeo.attributes.position;
      const h = this.clothHeight;
      const wind = this.windStrength;

      for (let i = 0; i < pos.count; i++) {
        const bx = this.basePositions[i * 3];
        const by = this.basePositions[i * 3 + 1];
        const bz = this.basePositions[i * 3 + 2];

        const dropFactor = Math.max(0, (h / 2 - by) / h);
        const pinFactor = Math.pow(dropFactor, 1.35);

        const wave1 = Math.sin(bx * 2.4 + t * (1.4 + wind * 1.8) - by * 1.5);
        const wave2 = Math.cos(by * 3.1 + t * (1.1 + wind * 1.2) + bx * 1.2);
        const amp = (0.04 + wind * 0.22) * pinFactor;

        const nz = bz + (wave1 * 0.65 + wave2 * 0.35) * amp;
        const nx = bx + Math.sin(t * 1.2 + by * 1.8) * (0.01 + wind * 0.045) * pinFactor;

        pos.setXYZ(i, nx, by, nz);
      }
      pos.needsUpdate = true;
      this.clothGeo.computeVertexNormals();
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  _bindEvents() {
    const onResize = () => {
      const width = this.container.clientWidth;
      const height = this.container.clientHeight;
      if (!width || !height) return;
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height);
    };
    window.addEventListener("resize", onResize);
    this._resizeObserver = new ResizeObserver(onResize);
    this._resizeObserver.observe(this.container);

    const dom = this.renderer.domElement;

    const updatePointer = (e) => {
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    dom.addEventListener("pointermove", (e) => {
      if (this.stageMode !== "craft" || !this.clothMesh) return;
      updatePointer(e);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObject(this.clothMesh);
      if (hits.length > 0) {
        this.hoverRing.position.copy(hits[0].point);
        this.hoverRing.position.y += 0.015;
        this.hoverRing.visible = true;
      } else {
        this.hoverRing.visible = false;
      }
    });

    dom.addEventListener("pointerdown", (e) => {
      this._pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    dom.addEventListener("pointerup", (e) => {
      if (this.stageMode !== "craft" || !this._pointerDownPos || !this.clothMesh) return;
      const moveDist = Math.hypot(e.clientX - this._pointerDownPos.x, e.clientY - this._pointerDownPos.y);
      this._pointerDownPos = null;

      // 移動超過 6px 視為旋轉視角；輕點則直接綁紮於 3D 布料上
      if (moveDist > 6 || !this.onClothClick) return;

      updatePointer(e);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObject(this.clothMesh);
      if (hits.length > 0) {
        const pt = hits[0].point;
        const { sx, sy } = this._getFoldDisplayScale();
        const crumpleAmt = (this.craftState.crumple || 0) / 100;
        const effW = this.clothWidth * sx * (1 - crumpleAmt * 0.16);
        const effH = this.clothHeight * sy * (1 - crumpleAmt * 0.16);
        const normX = Math.min(1, Math.max(0, pt.x / effW + 0.5));
        const normY = Math.min(1, Math.max(0, pt.z / effH + 0.5));
        this.onClothClick(normX, normY);
      }
    });
  }
}
