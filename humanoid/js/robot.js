/* آریا (ARIA) — مدل سه‌بعدی پارامتریک ربات انسان‌نما
   هر واحد = ۱ متر | مقیاس ۱:۱ | رو به +Z */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';

const RAD = Math.PI / 180;
const ROOT_Y = 0.058;   // ارتفاع پایه‌ای ریشهٔ ربات (کف پا روی سکو)

/* ── مواد ── */
const MAT = {
  body:   new THREE.MeshStandardMaterial({ color: 0x3a4254, metalness: 0.82, roughness: 0.34, envMapIntensity: 0.9 }),
  panel:  new THREE.MeshStandardMaterial({ color: 0xa8b4c6, metalness: 0.92, roughness: 0.22, envMapIntensity: 1.1 }),
  dark:   new THREE.MeshStandardMaterial({ color: 0x171c26, metalness: 0.65, roughness: 0.55 }),
  joint:  new THREE.MeshStandardMaterial({ color: 0x232a38, metalness: 0.78, roughness: 0.38 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x0c0e12, metalness: 0.05, roughness: 0.92 }),
  glow:   new THREE.MeshStandardMaterial({ color: 0x06222b, emissive: 0x00e5ff, emissiveIntensity: 2.6, roughness: 0.4 }),
  glowSoft: new THREE.MeshStandardMaterial({ color: 0x06222b, emissive: 0x00b8d9, emissiveIntensity: 1.35, roughness: 0.4 }),
  warn:   new THREE.MeshStandardMaterial({ color: 0x1c1408, emissive: 0xffa726, emissiveIntensity: 1.4 }),
};
const ALL_MATS = Object.values(MAT);

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
/* استوانهٔ مخروطی که از مبدأ به سمت پایین (−Y) امتداد می‌یابد */
function limb(rTop, rBottom, len, mat) {
  const g = new THREE.CylinderGeometry(rTop, rBottom, len, 26, 1, false);
  const m = mesh(g, mat);
  m.position.y = -len / 2;
  return m;
}
function ball(r, mat, w = 1, h = 1, d = 1) {
  const m = mesh(new THREE.SphereGeometry(r, 26, 20), mat);
  m.scale.set(w, h, d);
  return m;
}
function ring(r, tube, mat) {
  const m = mesh(new THREE.TorusGeometry(r, tube, 12, 40), mat);
  m.rotation.x = Math.PI / 2;
  return m;
}

export function createRobotScene(container) {
  /* ══ صحنه، دوربین، رندرر ══ */
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0f16);
  scene.fog = new THREE.Fog(0x0b0f16, 8.5, 15);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 60);
  camera.position.set(2.15, 1.58, 2.85);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  container.appendChild(renderer.domElement);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.06).texture;

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.97, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 1.05;
  controls.maxDistance = 6.2;
  controls.maxPolarAngle = 1.53;
  controls.autoRotateSpeed = 1.5;

  /* ── نورها ── */
  scene.add(new THREE.HemisphereLight(0x8fb8ff, 0x141018, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 1.9);
  key.position.set(3.6, 5.6, 3.1);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -2.4; key.shadow.camera.right = 2.4;
  key.shadow.camera.top = 3.2;  key.shadow.camera.bottom = -1.2;
  key.shadow.camera.far = 14;   key.shadow.bias = -0.0004;
  key.shadow.camera.updateProjectionMatrix();
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x55e8ff, 1.5);  rim.position.set(-4.2, 3.1, -3.6); scene.add(rim);
  const fill = new THREE.DirectionalLight(0x8a6cff, 0.55); fill.position.set(-2.5, 1.6, 3.4); scene.add(fill);

  /* ── کف و سکو ── */
  const floor = mesh(new THREE.CircleGeometry(9, 64), new THREE.MeshStandardMaterial({ color: 0x080c12, roughness: 0.96, metalness: 0 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0; floor.receiveShadow = true;
  scene.add(floor);
  const grid = new THREE.GridHelper(18, 40, 0x1e4a5c, 0x121a26);
  grid.position.y = 0.002; grid.material.transparent = true; grid.material.opacity = 0.85;
  scene.add(grid);
  const platform = mesh(new THREE.CylinderGeometry(1.32, 1.42, 0.07, 56), MAT.dark, 0, 0.035, 0);
  scene.add(platform);
  const haloRing = mesh(new THREE.TorusGeometry(1.16, 0.016, 10, 80), MAT.glowSoft, 0, 0.072, 0);
  haloRing.rotation.x = Math.PI / 2; scene.add(haloRing);
  const haloRing2 = mesh(new THREE.TorusGeometry(1.32, 0.008, 8, 80), MAT.glowSoft, 0, 0.072, 0);
  haloRing2.rotation.x = Math.PI / 2; scene.add(haloRing2);

  /* ════════════════ ربات ════════════════ */
  const root = new THREE.Group();
  root.position.y = ROOT_Y;
  scene.add(root);

  const J = {};            // مفاصل قابل کنترل
  const explodeParts = []; // [{obj, base:Vector3, dir:Vector3, dist}]
  const regExplode = (obj, dir, dist) => explodeParts.push({ obj, base: obj.position.clone(), dir: new THREE.Vector3(...dir), dist });

  /* ── لگن ── */
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.925;
  root.add(pelvis);
  pelvis.add(mesh(new THREE.BoxGeometry(0.30, 0.155, 0.205), MAT.body, 0, 0, 0));
  pelvis.add(mesh(new THREE.BoxGeometry(0.315, 0.05, 0.215), MAT.panel, 0, 0.055, 0));
  pelvis.add(mesh(new THREE.BoxGeometry(0.16, 0.09, 0.02), MAT.dark, 0, 0.01, 0.108));      // روکش جلویی
  const pelvisBadge = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 20), MAT.glowSoft, 0, 0, 0.112);
  pelvisBadge.rotation.x = Math.PI / 2; pelvis.add(pelvisBadge); // نشان
  pelvis.add(mesh(new THREE.BoxGeometry(0.09, 0.06, 0.03), MAT.warn, -0.105, -0.115, 0.085)); // دکمهٔ E-Stop فنی (تم نارنجی)

  /* ── پاها ── */
  function makeLeg(s) {
    const hip = new THREE.Group();
    hip.position.set(0.105 * s, -0.01, 0);
    pelvis.add(hip);
    hip.add(ball(0.097, MAT.joint, 1.05, 0.95, 1));
    const hipRing = ring(0.07, 0.011, MAT.glowSoft); hipRing.rotation.set(0, Math.PI / 2, 0); hip.add(hipRing);

    const thigh = limb(0.078, 0.058, 0.40, MAT.body); hip.add(thigh);
    const thighPad = mesh(new THREE.BoxGeometry(0.115, 0.24, 0.03), MAT.panel, 0, -0.21, 0.062); hip.add(thighPad);

    const knee = new THREE.Group(); knee.position.y = -0.415; hip.add(knee);
    knee.add(ball(0.075, MAT.joint, 1, 1, 1));
    const kneeCap = mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 22), MAT.panel, 0, 0, 0.062);
    kneeCap.rotation.x = Math.PI / 2; knee.add(kneeCap);

    const shin = limb(0.06, 0.045, 0.385, MAT.body); knee.add(shin);
    const shinPad = mesh(new THREE.BoxGeometry(0.095, 0.22, 0.026), MAT.dark, 0, -0.20, 0.05); knee.add(shinPad);
    const calf = mesh(new THREE.CylinderGeometry(0.052, 0.04, 0.20, 18), MAT.dark, 0, -0.13, -0.055); knee.add(calf);

    const ankle = new THREE.Group(); ankle.position.y = -0.40; knee.add(ankle);
    ankle.add(ball(0.055, MAT.joint));

    const foot = new THREE.Group(); ankle.add(foot);
    const sole = mesh(new THREE.BoxGeometry(0.115, 0.045, 0.27), MAT.rubber, 0, -0.065, 0.045); foot.add(sole);
    const footShell = mesh(new THREE.BoxGeometry(0.125, 0.06, 0.24), MAT.panel, 0, -0.028, 0.038);
    footShell.geometry = new THREE.BoxGeometry(0.125, 0.06, 0.24); foot.add(footShell);
    const toe = mesh(new THREE.BoxGeometry(0.115, 0.045, 0.06), MAT.body, 0, -0.042, 0.175); foot.add(toe);
    const ankleGlow = mesh(new THREE.BoxGeometry(0.02, 0.016, 0.10), MAT.glow, 0.055 * s, -0.03, 0.05); foot.add(ankleGlow);
    const ankleGlow2 = ankleGlow.clone(); ankleGlow2.position.x = -0.055 * s; foot.add(ankleGlow2);
    return { hip, knee, ankle, foot };
  }
  const legR = makeLeg(+1);   // سمت +x
  const legL = makeLeg(-1);
  J.hipR = legR.hip; J.hipL = legL.hip;
  J.kneeR = legR.knee; J.kneeL = legL.knee;
  J.ankleR = legR.ankle; J.ankleL = legL.ankle;

  /* ── کمر و تنه ── */
  const waistYaw = new THREE.Group(); waistYaw.position.y = 1.008; root.add(waistYaw);
  J.waistYaw = waistYaw;
  const waistPitch = new THREE.Group(); waistYaw.add(waistPitch);
  J.waistPitch = waistPitch;

  waistPitch.add(mesh(new THREE.CylinderGeometry(0.128, 0.142, 0.075, 26), MAT.joint, 0, 0.025, 0)); // مفصل کمر
  waistPitch.add(mesh(new THREE.BoxGeometry(0.235, 0.075, 0.19), MAT.dark, 0, 0.075, 0));             // شکم

  const torso = new THREE.Group(); torso.position.y = 0.10; waistPitch.add(torso);

  // دو نیمهٔ قفسهٔ سینه (برای نمای انفجاری)
  const chestL = new THREE.Group(); const chestR = new THREE.Group();
  torso.add(chestL, chestR);
  const chestGeo = new THREE.BoxGeometry(0.155, 0.30, 0.235);
  const chL = mesh(chestGeo, MAT.body, -0.0775, 0.185, 0); chL.rotation.y = 0.06; chestL.add(chL);
  const chR = mesh(chestGeo, MAT.body, 0.0775, 0.185, 0);  chR.rotation.y = -0.06; chestR.add(chR);
  const pecL = mesh(new THREE.BoxGeometry(0.13, 0.09, 0.02), MAT.panel, -0.075, 0.245, 0.118); pecL.rotation.y = 0.06; chestL.add(pecL);
  const pecR = mesh(new THREE.BoxGeometry(0.13, 0.09, 0.02), MAT.panel, 0.075, 0.245, 0.118);  pecR.rotation.y = -0.06; chestR.add(pecR);
  // ستون فقرات و کوله‌پشتی باتری
  torso.add(mesh(new THREE.BoxGeometry(0.10, 0.32, 0.10), MAT.joint, 0, 0.185, -0.10));
  torso.add(mesh(new THREE.BoxGeometry(0.20, 0.24, 0.085), MAT.dark, 0, 0.175, -0.185));
  torso.add(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 12), MAT.rubber, -0.06, 0.175, -0.232)); // پره‌های خنک‌کننده
  torso.add(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 12), MAT.rubber, 0.06, 0.175, -0.232));

  // هستهٔ درخشان سینه
  const core = mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.018, 32), MAT.glow, 0, 0.21, 0.125);
  core.rotation.x = Math.PI / 2; torso.add(core);
  const coreRing = mesh(new THREE.TorusGeometry(0.068, 0.011, 12, 40), MAT.panel, 0, 0.21, 0.128);
  torso.add(coreRing);
  // نوارهای نوری شانه
  torso.add(mesh(new THREE.BoxGeometry(0.30, 0.012, 0.012), MAT.glowSoft, 0, 0.315, 0.105));

  /* ── شانه و بازو ── */
  function makeArm(s) {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.243 * s, 0.345, 0);   // نسبی به torso
    torso.add(shoulder);
    shoulder.add(ball(0.082, MAT.joint, 1.05, 1, 1));
    const cap = mesh(new THREE.SphereGeometry(0.088, 22, 16, 0, Math.PI * 2, 0, Math.PI / 2), MAT.panel, 0, 0.012, 0);
    shoulder.add(cap);
    const shRing = ring(0.062, 0.010, MAT.glowSoft); shRing.rotation.set(0, Math.PI / 2, 0); shoulder.add(shRing);

    const upper = limb(0.062, 0.050, 0.235, MAT.body); shoulder.add(upper);
    shoulder.add(mesh(new THREE.BoxGeometry(0.075, 0.13, 0.02), MAT.panel, 0, -0.135, 0.052));

    const elbow = new THREE.Group(); elbow.position.y = -0.265; shoulder.add(elbow);
    elbow.add(ball(0.058, MAT.joint));
    const elbowCap = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.018, 20), MAT.panel, 0, 0, 0);
    elbowCap.rotation.z = Math.PI / 2; elbow.add(elbowCap);

    const fore = limb(0.050, 0.040, 0.215, MAT.body); elbow.add(fore);
    elbow.add(mesh(new THREE.CylinderGeometry(0.043, 0.036, 0.10, 16), MAT.dark, 0, -0.10, -0.038)); // عضلهٔ ساعد

    const wrist = new THREE.Group(); wrist.position.y = -0.245; elbow.add(wrist);
    wrist.add(ball(0.036, MAT.joint));

    const hand = new THREE.Group(); wrist.add(hand);
    hand.add(mesh(new THREE.BoxGeometry(0.082, 0.055, 0.105), MAT.panel, 0, -0.045, 0.008)); // کف دست
    hand.add(mesh(new THREE.BoxGeometry(0.088, 0.02, 0.06), MAT.dark, 0, -0.075, 0.045));    // انگشتان جمع‌شده
    for (let i = 0; i < 4; i++) {
      hand.add(mesh(new THREE.CylinderGeometry(0.011, 0.010, 0.055, 10), MAT.body, (-0.030 + i * 0.020), -0.088, 0.052));
    }
    const thumb = mesh(new THREE.CylinderGeometry(0.012, 0.011, 0.05, 10), MAT.body, 0.048 * s, -0.055, 0.030);
    thumb.rotation.z = 0.7 * s; thumb.rotation.x = -0.4; hand.add(thumb);
    const palmGlow = mesh(new THREE.BoxGeometry(0.03, 0.008, 0.03), MAT.glowSoft, 0, -0.074, 0.075);
    hand.add(palmGlow);
    return { shoulder, elbow, wrist, hand };
  }
  const armR = makeArm(+1);
  const armL = makeArm(-1);
  J.shR = armR.shoulder; J.shL = armL.shoulder;
  J.elR = armR.elbow;    J.elL = armL.elbow;
  J.wristR = armR.wrist; J.wristL = armL.wrist;

  /* ── گردن و سر ── */
  const neck = new THREE.Group(); neck.position.y = 0.385; torso.add(neck);   // نسبت به torso
  J.neck = neck;
  neck.add(mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.075, 18), MAT.joint, 0, 0.028, 0));
  const headYaw = new THREE.Group(); headYaw.position.y = 0.085; neck.add(headYaw);
  J.headYaw = headYaw;
  headYaw.add(ball(0.088, MAT.body, 0.94, 1.12, 1.0));                                     // گنبد سر
  const visor = mesh(new THREE.BoxGeometry(0.108, 0.034, 0.03), MAT.glow, 0, 0.005, 0.070); // نمایشگر چشمان
  visor.rotation.x = -0.08; headYaw.add(visor);
  headYaw.add(mesh(new THREE.BoxGeometry(0.122, 0.012, 0.012), MAT.glowSoft, 0, 0.036, 0.062));
  const earMat = MAT.panel;
  const earR = mesh(new THREE.CylinderGeometry(0.030, 0.030, 0.014, 20), earMat, 0.083, 0, 0);
  earR.rotation.z = Math.PI / 2; headYaw.add(earR);
  const earL = earR.clone(); earL.position.x = -0.083; headYaw.add(earL);
  const earGlowR = mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.016, 14), MAT.glow, 0.083, 0, 0);
  earGlowR.rotation.z = Math.PI / 2; headYaw.add(earGlowR);
  const earGlowL = earGlowR.clone(); earGlowL.position.x = -0.083; headYaw.add(earGlowL);
  const crest = mesh(new THREE.BoxGeometry(0.016, 0.035, 0.075), MAT.dark, 0, 0.095, -0.008); // بالهٔ تاج
  headYaw.add(crest);
  const chin = mesh(new THREE.BoxGeometry(0.055, 0.03, 0.03), MAT.dark, 0, -0.075, 0.058);
  headYaw.add(chin);

  /* ── قطعات انفجاری ── */
  regExplode(headYaw, [0, 1, 0], 0.30);
  regExplode(chestL, [-1, 0.12, 0], 0.17);
  regExplode(chestR, [1, 0.12, 0], 0.17);
  regExplode(armR.shoulder, [1, 0.25, 0], 0.20);
  regExplode(armL.shoulder, [-1, 0.25, 0], 0.20);
  regExplode(armR.elbow, [1, 0, 0], 0.10);
  regExplode(armL.elbow, [-1, 0, 0], 0.10);
  regExplode(legR.hip, [1, 0, 0], 0.15);
  regExplode(legL.hip, [-1, 0, 0], 0.15);
  regExplode(legR.knee, [1, 0, 0], 0.08);
  regExplode(legL.knee, [-1, 0, 0], 0.08);
  regExplode(legR.foot, [0.35, 0, 0.15], 0.14);
  regExplode(legL.foot, [-0.35, 0, 0.15], 0.14);
  regExplode(waistPitch, [0, 1, 0], 0.10);

  /* ══════════ حالت‌ها و انیمیشن ══════════ */
  let walkOn = false, waveOn = false, phase = 0, wavePhase = 0;
  const sliderState = { neck: 0, headYaw: 0, waistYaw: 0, waistPitch: 0, shR: 0, shL: 0, elR: 0, elL: 0, hipR: 0, hipL: 0, kneeR: 0, kneeL: 0, ankR: 0, ankL: 0 };

  function applyPose() {
    if (walkOn) return;               // راه رفتن به‌جای کشویی‌ها اعمال می‌شود
    J.neck.rotation.x = sliderState.neck * RAD;
    J.headYaw.rotation.y = sliderState.headYaw * RAD;
    J.waistYaw.rotation.y = sliderState.waistYaw * RAD;
    J.waistPitch.rotation.x = sliderState.waistPitch * RAD;
    J.shR.rotation.x = -sliderState.shR * RAD;
    J.shL.rotation.x = -sliderState.shL * RAD;
    J.elR.rotation.x = -sliderState.elR * RAD;
    J.elL.rotation.x = -sliderState.elL * RAD;
    J.hipR.rotation.x = -sliderState.hipR * RAD;
    J.hipL.rotation.x = -sliderState.hipL * RAD;
    J.kneeR.rotation.x = sliderState.kneeR * RAD;
    J.kneeL.rotation.x = sliderState.kneeL * RAD;
    J.ankleR.rotation.x = sliderState.ankR * RAD;
    J.ankleL.rotation.x = sliderState.ankL * RAD;
  }

  function setJoint(name, deg) { sliderState[name] = deg; applyPose(); }
  function getJoint(name) { return sliderState[name]; }

  const POSES = {
    stand:     { neck: 0, headYaw: 0, waistYaw: 0, waistPitch: 0, shR: 2, shL: 2, elR: 8, elL: 8, hipR: 0, hipL: 0, kneeR: 2, kneeL: 2, ankR: 0, ankL: 0 },
    wave:      { neck: 0, headYaw: -10, waistYaw: -6, waistPitch: 0, shR: 130, shL: 2, elR: 50, elL: 8, hipR: 0, hipL: 0, kneeR: 2, kneeL: 2, ankR: 0, ankL: 0 },
    handshake: { neck: 6, headYaw: 14, waistYaw: -14, waistPitch: 6, shR: 72, shL: 2, elR: 14, elL: 8, hipR: 3, hipL: 3, kneeR: 4, kneeL: 4, ankR: 0, ankL: 0 },
    bow:       { neck: 22, headYaw: 0, waistYaw: 0, waistPitch: 24, shR: 14, shL: 14, elR: 6, elL: 6, hipR: 4, hipL: 4, kneeR: 6, kneeL: 6, ankR: -4, ankL: -4 },
    sit:       { neck: 4, headYaw: 0, waistYaw: 0, waistPitch: -6, shR: 18, shL: 18, elR: 30, elL: 30, hipR: 84, hipL: 84, kneeR: 86, kneeL: 86, ankR: -12, ankL: -12 },
  };

  function setPose(name) {
    walkOn = false; waveOn = (name === 'wave');
    const p = POSES[name]; if (!p) return;
    Object.assign(sliderState, p);
    applyPose();
    return { ...sliderState };
  }
  function setWalk(on) { walkOn = !!on; if (walkOn) waveOn = false; applyPose(); return walkOn; }
  function isWalking() { return walkOn; }

  function setExplode(t) {
    for (const p of explodeParts) {
      p.obj.position.copy(p.base).addScaledVector(p.dir, p.dist * t);
    }
  }
  function setWireframe(on) { for (const m of ALL_MATS) m.wireframe = !!on; }
  function setAutoRotate(on) { controls.autoRotate = !!on; }

  const CAM_VIEWS = {
    full: { pos: [2.15, 1.58, 2.85], tgt: [0, 0.95, 0] },
    face: { pos: [0.38, 1.62, 1.32], tgt: [0, 1.56, 0] },
    side: { pos: [3.05, 1.18, 0.55], tgt: [0, 1.0, 0] },
    top:  { pos: [0.18, 4.7, 0.95], tgt: [0, 0.75, 0] },
  };
  function setCamera(name) {
    const v = CAM_VIEWS[name]; if (!v) return;
    camera.position.set(...v.pos);
    controls.target.set(...v.tgt);
    controls.update();
  }

  /* ── حلقهٔ رسم ── */
  const clock = new THREE.Clock();
  let raf = 0;
  function tick() {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    // تنفس و نورِ زندهٔ هسته
    MAT.glow.emissiveIntensity = 2.3 + Math.sin(t * 2.1) * 0.5;
    MAT.glowSoft.emissiveIntensity = 1.25 + Math.sin(t * 2.1 + 0.7) * 0.3;
    haloRing.material.emissiveIntensity = 1.1 + Math.sin(t * 1.6) * 0.35;

    if (walkOn) {
      phase += dt * 4.6;
      const s1 = Math.sin(phase), s2 = Math.sin(phase + Math.PI);
      J.hipR.rotation.x = -0.52 * s1;
      J.hipL.rotation.x = -0.52 * s2;
      J.kneeR.rotation.x = 0.18 + 0.85 * Math.max(0, Math.sin(phase - 1.05));
      J.kneeL.rotation.x = 0.18 + 0.85 * Math.max(0, Math.sin(phase + Math.PI - 1.05));
      J.ankleR.rotation.x = 0.25 * Math.sin(phase + 0.6);
      J.ankleL.rotation.x = 0.25 * Math.sin(phase + Math.PI + 0.6);
      J.shR.rotation.x = -0.42 * s2 - 0.12;
      J.shL.rotation.x = -0.42 * s1 - 0.12;
      J.elR.rotation.x = -0.55; J.elL.rotation.x = -0.55;
      J.waistYaw.rotation.y = 0.09 * s1;
      J.neck.rotation.x = 0.04 * Math.sin(2 * phase);
      root.position.y = ROOT_Y + Math.abs(Math.cos(phase)) * 0.028;
      root.rotation.z = 0.028 * s1;
    } else {
      root.position.y += (ROOT_Y - root.position.y) * Math.min(1, dt * 6);
      root.rotation.z *= Math.max(0, 1 - dt * 6);
      if (waveOn) {
        wavePhase += dt * 5.4;
        J.shR.rotation.x = -(sliderState.shR + Math.sin(wavePhase) * 8) * RAD;
        J.elR.rotation.x = -(sliderState.elR + Math.cos(wavePhase * 1.15) * 12) * RAD;
        J.headYaw.rotation.y = (sliderState.headYaw + Math.sin(wavePhase * 0.5) * 4) * RAD;
      }
    }

    controls.update();
    renderer.render(scene, camera);
  }

  /* ── اندازه ── */
  function resize() {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();
  tick();

  function dispose() {
    cancelAnimationFrame(raf);
    ro.disconnect();
    controls.dispose();
    renderer.dispose();
    container.removeChild(renderer.domElement);
  }

  return { setJoint, getJoint, setPose, setWalk, isWalking, setExplode, setWireframe, setAutoRotate, setCamera, sliderState, dispose };
}
