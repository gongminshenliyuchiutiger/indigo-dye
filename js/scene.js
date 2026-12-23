// 3D 場景：工作桌、靛藍染缸（含水面波紋與藍花泡沫）、燈光、攝影機、滴落粒子
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { fbm, vnoise } from './noise.js';

export const CLOTH_HOME = new THREE.Vector3(-1.4, 0, 0.3);
export const VAT_POS = new THREE.Vector3(4.7, 0, -0.4);
export const VAT = { rim: 1.66, liquidY: 1.42, liquidR: 2.06 };
export const SCENE_CENTER = new THREE.Vector3(1.6, 0.4, 0);

function woodTexture() {
  const W = 1024, Hh = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = Hh;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, Hh);
  for (let y = 0; y < Hh; y++) {
    for (let x = 0; x < W; x++) {
      const n = fbm(x / 260, y / 26, 4, 9);
      const ring = 0.5 + 0.5 * Math.sin((y / Hh * 34 + n * 7) * Math.PI);
      const fine = vnoise(x / 2.5, y / 1.3, 5);
      const plank = Math.floor(y / (Hh / 4));
      const pv = [0.0, 0.05, -0.04, 0.03][plank];
      const t = 0.78 + 0.12 * ring + 0.07 * fine + pv;
      const gap = (y % (Hh / 4)) < 2 ? 0.55 : 1;
      const i = (y * W + x) * 4;
      img.data[i] = 150 * t * gap; img.data[i + 1] = 106 * t * gap; img.data[i + 2] = 70 * t * gap; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

const liquidVert = /* glsl */`
varying vec2 vP;
varying vec3 vW;
void main(){
  vP = position.xy;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const liquidFrag = /* glsl */`
uniform float uTime;
uniform vec4 uDrops[8];
uniform float uR;
uniform vec3 uSun;
uniform vec3 uSky;
varying vec2 vP;
varying vec3 vW;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fb(vec2 p){ float s = 0.0, a = 0.5; for(int i=0;i<4;i++){ s += a*vn(p); p *= 2.03; a *= 0.5; } return s; }
float height(vec2 p){
  float h = (fb(p*1.3 + vec2(uTime*0.05, -uTime*0.04)) - 0.5) * 0.05;
  for(int i=0;i<8;i++){
    vec4 d = uDrops[i];
    float age = uTime - d.z;
    if(age > 0.0 && age < 7.0){
      float r = length(p - d.xy);
      float front = age * 0.85;
      float env = exp(-abs(r - front) * 2.6) * exp(-age * 0.55) * d.w;
      h += sin((r - front) * 17.0) * env * 0.05;
    }
  }
  return h;
}
void main(){
  vec2 p = vP;
  float e = 0.012;
  float h0 = height(p);
  float hx = height(p + vec2(e, 0.0));
  float hy = height(p + vec2(0.0, e));
  vec3 n = normalize(vec3(-(hx - h0) / e, 1.0, (hy - h0) / e));
  vec3 V = normalize(cameraPosition - vW);
  float fres = pow(1.0 - max(dot(n, V), 0.0), 4.0) * 0.92 + 0.04;
  vec3 col = vec3(0.010, 0.020, 0.058);
  col += vec3(0.006, 0.016, 0.045) * fb(p * 2.5 + uTime * 0.03);
  vec3 R = reflect(-V, n);
  float spec = pow(max(dot(R, normalize(uSun)), 0.0), 220.0) * 3.0;
  float spec2 = pow(max(dot(R, normalize(uSun)), 0.0), 18.0) * 0.12;
  col = mix(col, uSky, fres * 0.5) + vec3(1.0, 0.95, 0.85) * (spec + spec2);
  // 藍の華：靛藍發酵泡沫，帶紫銅色金屬光澤
  float r = length(p) / uR;
  float fm = fb(p * 4.5 + vec2(uTime * 0.02, 0.0));
  float foam = smoothstep(0.5, 0.66, fm) * (1.0 - smoothstep(0.06, 0.42, r));
  float bub = smoothstep(0.86, 0.95, vn(p * 36.0 + 3.0)) * (1.0 - smoothstep(0.0, 0.5, r));
  vec3 foamCol = mix(vec3(0.13, 0.09, 0.22), vec3(0.42, 0.29, 0.2), clamp(pow(fres, 0.5) + 0.35 * fm, 0.0, 1.0));
  col = mix(col, foamCol, clamp(foam * 0.9 + bub * 0.55, 0.0, 1.0));
  col *= 1.0 - smoothstep(0.86, 1.0, r) * 0.55;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const bg = new THREE.Color('#e6dfd1');
  scene.background = bg;
  scene.fog = new THREE.Fog(bg, 24, 52);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 120);
  camera.position.set(1.6, 9.5, 11);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(SCENE_CENTER);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.minDistance = 2.5;
  controls.maxDistance = 26;
  controls.screenSpacePanning = true;

  // 燈光：溫暖的工作室側光
  scene.add(new THREE.HemisphereLight('#fff6e8', '#7a6a58', 0.85));
  const sun = new THREE.DirectionalLight('#fff0d8', 2.3);
  sun.position.set(-6, 11, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -9; sun.shadow.camera.right = 10;
  sun.shadow.camera.top = 8; sun.shadow.camera.bottom = -8;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 30;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 4;
  scene.add(sun);
  const fill = new THREE.DirectionalLight('#dfe8ff', 0.45);
  fill.position.set(8, 6, -6);
  scene.add(fill);

  // 工作桌
  const woodTex = woodTexture();
  woodTex.repeat.set(1.4, 1);
  const tableMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.72, metalness: 0 });
  const table = new THREE.Mesh(new THREE.BoxGeometry(14, 0.36, 8.6), tableMat);
  table.position.set(1.7, -0.18, 0);
  table.receiveShadow = true; table.castShadow = true;
  scene.add(table);
  const legMat = new THREE.MeshStandardMaterial({ color: '#6b4a30', roughness: 0.8 });
  for (const [x, z] of [[-5, -3.8], [8.4, -3.8], [-5, 3.8], [8.4, 3.8]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.2, 0.4), legMat);
    leg.position.set(x, -1.96, z); leg.castShadow = true;
    scene.add(leg);
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: '#cfc5b3', roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -3.56; floor.receiveShadow = true;
  scene.add(floor);

  // 靛藍染缸（陶甕）
  const vatGroup = new THREE.Group();
  vatGroup.position.copy(VAT_POS);
  const prof = [
    [0.01, 0.0], [1.45, 0.0], [1.62, 0.1], [2.05, 0.5], [2.36, 0.95], [2.32, 1.3], [2.14, 1.52], [2.2, 1.6],
    [2.27, 1.66], [2.2, 1.71], [2.08, 1.68], [2.02, 1.58], [2.06, 1.3], [2.1, 0.95], [1.84, 0.52], [1.35, 0.24], [0.01, 0.24],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const glaze = new THREE.MeshStandardMaterial({ color: '#3a2a22', roughness: 0.32, metalness: 0.05, envMap: envTex, envMapIntensity: 0.55, side: THREE.DoubleSide });
  const jar = new THREE.Mesh(new THREE.LatheGeometry(prof, 96), glaze);
  jar.castShadow = true; jar.receiveShadow = true;
  vatGroup.add(jar);
  // 釉色腰帶
  const band = new THREE.Mesh(new THREE.TorusGeometry(2.33, 0.03, 8, 96), new THREE.MeshStandardMaterial({ color: '#7a5a3a', roughness: 0.4, envMap: envTex }));
  band.rotation.x = Math.PI / 2; band.position.y = 1.08;
  vatGroup.add(band);

  const drops = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -99, 0));
  const liquidMat = new THREE.ShaderMaterial({
    vertexShader: liquidVert, fragmentShader: liquidFrag,
    uniforms: {
      uTime: { value: 0 }, uDrops: { value: drops }, uR: { value: VAT.liquidR },
      uSun: { value: new THREE.Vector3(-0.4, 1, 0.5).normalize() }, uSky: { value: new THREE.Color('#9aa3ad') },
    },
  });
  const liquid = new THREE.Mesh(new THREE.CircleGeometry(VAT.liquidR, 96), liquidMat);
  liquid.rotation.x = -Math.PI / 2;
  liquid.position.y = VAT.liquidY;
  liquid.receiveShadow = false;
  vatGroup.add(liquid);
  scene.add(vatGroup);

  let dropIdx = 0;
  const vat = {
    group: vatGroup,
    // 世界座標 → 水面波紋
    addDrop(wx, wz, strength = 1) {
      const lx = wx - VAT_POS.x, ly = -(wz - VAT_POS.z);
      drops[dropIdx].set(lx, ly, liquidMat.uniforms.uTime.value, strength);
      dropIdx = (dropIdx + 1) % drops.length;
    },
    update(t) { liquidMat.uniforms.uTime.value = t; },
  };

  // 擺飾：疊好的藍染布、裝彈珠的木碗
  const props = new THREE.Group();
  const clothCols = ['#16294a', '#3b6491', '#9bb7d2', '#efe9dc'];
  clothCols.forEach((c, i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.11, 1.15), new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }));
    m.position.set(-4.3 + (i % 2) * 0.05, 0.055 + i * 0.115, -3.2 + i * 0.03);
    m.rotation.y = 0.12 - i * 0.05;
    m.castShadow = m.receiveShadow = true;
    props.add(m);
  });
  const bowl = new THREE.Mesh(
    new THREE.LatheGeometry([[0.01, 0], [0.4, 0], [0.62, 0.12], [0.72, 0.3], [0.68, 0.32], [0.58, 0.16], [0.01, 0.06]].map(([x, y]) => new THREE.Vector2(x, y)), 48),
    new THREE.MeshStandardMaterial({ color: '#9b6b42', roughness: 0.5 }));
  bowl.position.set(1.4, 0, -3.3); bowl.castShadow = bowl.receiveShadow = true;
  props.add(bowl);
  const marbleMat = new THREE.MeshPhysicalMaterial({ color: '#a9d6dc', roughness: 0.05, transparent: true, opacity: 0.7, clearcoat: 1, envMap: envTex, envMapIntensity: 2 });
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9, r = 0.18 + (i % 3) * 0.1;
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 14), marbleMat);
    m.position.set(1.4 + Math.cos(a) * r, 0.16 + (i > 4 ? 0.1 : 0), -3.3 + Math.sin(a) * r);
    props.add(m);
  }
  scene.add(props);

  // 滴落粒子
  const DROPS = 70;
  const dripMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.022, 8, 6),
    new THREE.MeshStandardMaterial({ color: '#203a5a', roughness: 0.15, metalness: 0.1, envMap: envTex }), DROPS);
  dripMesh.frustumCulled = false;
  const dripState = Array.from({ length: DROPS }, () => ({ alive: false, p: new THREE.Vector3(), v: 0 }));
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < DROPS; i++) dripMesh.setMatrixAt(i, hidden);
  scene.add(dripMesh);
  const tmpM = new THREE.Matrix4();
  const drips = {
    spawn(pos) {
      const d = dripState.find(s => !s.alive);
      if (!d) return;
      d.alive = true; d.p.copy(pos); d.v = 0;
    },
    update(dt, onSplash) {
      for (let i = 0; i < DROPS; i++) {
        const d = dripState[i];
        if (!d.alive) { dripMesh.setMatrixAt(i, hidden); continue; }
        d.v += 9.8 * dt; d.p.y -= d.v * dt;
        if (d.p.y < VAT.liquidY) { d.alive = false; onSplash && onSplash(d.p); dripMesh.setMatrixAt(i, hidden); continue; }
        tmpM.makeScale(1, 1.6, 1); tmpM.setPosition(d.p);
        dripMesh.setMatrixAt(i, tmpM);
      }
      dripMesh.instanceMatrix.needsUpdate = true;
    },
  };

  return { renderer, scene, camera, controls, vat, drips, envTex, sun };
}
