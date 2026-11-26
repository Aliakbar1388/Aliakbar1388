/* آریا — کنترل‌کنندهٔ رابط کاربری (بدون فریم‌ورک، ماژول ES) */
import { createRobotScene } from './robot.js';

const faNum = n => Number(n).toLocaleString('fa-IR');
const $ = sel => document.querySelector(sel);
const $$ = sel => [...document.querySelectorAll(sel)];

/* ════════ ساخت صحنهٔ سه‌بعدی ════════ */
const stage = document.getElementById('stage');
const robot = createRobotScene(stage);

/* ════════ تب‌ها ════════ */
const TABS = { 'tab-viewer': 'panel-viewer', 'tab-doc': 'panel-doc', 'tab-about': 'panel-about' };
let docLoaded = false;

function activateTab(tabId) {
  for (const [t, panelId] of Object.entries(TABS)) {
    const tab = document.getElementById(t);
    const panel = document.getElementById(panelId);
    const on = t === tabId;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', String(on));
    panel.classList.toggle('active', on);
    panel.hidden = !on;
  }
  if (tabId === 'tab-doc') loadDoc();
}
for (const tabId of Object.keys(TABS)) {
  document.getElementById(tabId).addEventListener('click', () => activateTab(tabId));
}
$('#openDocFromViewer').addEventListener('click', e => { e.preventDefault(); activateTab('tab-doc'); });

/* ════════ رندر سند Markdown ════════ */
async function loadDoc() {
  if (docLoaded) return;
  const target = $('#docContent');
  try {
    const res = await fetch('docs/design-fa.md');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const md = await res.text();
    target.innerHTML = window.marked ? window.marked.parse(md) : `<pre dir="rtl">${md}</pre>`;
    docLoaded = true;
  } catch (err) {
    target.innerHTML = `<div class="doc-loading"><p><b>بارگذاری سند ناموفق بود.</b></p>
      <p>برای مشاهده/دانلود مستقیم: <a href="docs/design-fa.md" download>دریافت فایل سند (design-fa.md)</a></p>
      <p style="opacity:.6">${err && err.message ? err.message : ''}</p></div>`;
  }
}

/* ════════ دوربین ════════ */
$$('#cameraButtons .chip').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('#cameraButtons .chip').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    robot.setCamera(btn.dataset.cam);
  });
});

/* ════════ سوییچ‌ها و نمای انفجاری ════════ */
$('#autoRotate').addEventListener('change', e => robot.setAutoRotate(e.target.checked));
$('#wireframe').addEventListener('change', e => robot.setWireframe(e.target.checked));
const explode = $('#explode'), explodeVal = $('#explodeVal');
explode.addEventListener('input', () => {
  robot.setExplode(Number(explode.value) / 100);
  explodeVal.textContent = faNum(explode.value) + '٪';
});

/* ════════ اسلایدرهای مفصل ════════ */
const JOINTS = [
  ['neck',       'گردن — خم و کشش',     -25,  35,   0],
  ['headYaw',    'سر — چرخش',           -40,  40,   0],
  ['waistYaw',   'کمر — چرخش',          -40,  40,   0],
  ['waistPitch', 'کمر — خم شدن به جلو', -10,  40,   0],
  ['shR',        'شانهٔ راست — جلو/بالا', -10, 150,  2],
  ['shL',        'شانهٔ چپ — جلو/بالا',  -10, 150,  2],
  ['elR',        'آرنج راست',             0,  135,   8],
  ['elL',        'آرنج چپ',               0,  135,   8],
  ['hipR',       'لگن راست — جلو/عقب',  -20,   95,   0],
  ['hipL',       'لگن چپ — جلو/عقب',    -20,   95,   0],
  ['kneeR',      'زانوی راست',            0,  120,   2],
  ['kneeL',      'زانوی چپ',              0,  120,   2],
  ['ankR',       'مچ پای راست',         -25,   35,   0],
  ['ankL',       'مچ پای چپ',           -25,   35,   0],
];

const slidersWrap = $('#jointSliders');
const sliderRefs = {};
for (const [id, label, min, max, def] of JOINTS) {
  const row = document.createElement('div');
  row.className = 'slider-row';
  row.innerHTML = `<label for="j-${id}">${label}</label><output id="o-${id}" for="j-${id}">${faNum(def)}°</output>
    <input type="range" id="j-${id}" min="${min}" max="${max}" step="1" value="${def}" aria-label="${label}">`;
  slidersWrap.appendChild(row);
  const input = row.querySelector('input');
  const out = row.querySelector('output');
  input.addEventListener('input', () => {
    robot.setJoint(id, Number(input.value));
    out.textContent = faNum(input.value) + '°';
    if (robot.isWalking()) robot.setWalk(false);   // حرکت دستی ⇒ خروج از حالت راه رفتن
    setWalkUI(false);
    markPoseChip(null);
  });
  sliderRefs[id] = { input, out };
}

function syncSliders(state) {
  for (const [id, v] of Object.entries(state)) {
    const ref = sliderRefs[id]; if (!ref) continue;
    ref.input.value = String(Math.round(v));
    ref.out.textContent = faNum(Math.round(v)) + '°';
  }
}
function setSlidersEnabled(on) {
  for (const ref of Object.values(sliderRefs)) ref.input.disabled = !on;
  slidersWrap.style.opacity = on ? '1' : '.45';
}

/* ════════ حالت‌های آماده ════════ */
const walkBtn = $('#walkToggle');
function markPoseChip(activePose) {
  $$('#poseButtons .chip[data-pose]').forEach(b => {
    if (b.dataset.pose === 'walk') return;
    b.classList.toggle('active', b.dataset.pose === activePose);
  });
}
function setWalkUI(on) {
  walkBtn.classList.toggle('active', on);
  walkBtn.textContent = on ? '⏸ توقف راه رفتن' : '▶ راه رفتن';
  setSlidersEnabled(!on);
}
$$('#poseButtons .chip[data-pose]').forEach(btn => {
  btn.addEventListener('click', () => {
    const pose = btn.dataset.pose;
    if (pose === 'walk') {
      const now = robot.setWalk(!robot.isWalking());
      setWalkUI(now);
      if (now) markPoseChip('walk'); else markPoseChip('stand');
      return;
    }
    const state = robot.setPose(pose);
    if (state) syncSliders(state);
    setWalkUI(false);
    markPoseChip(pose);
  });
});

/* حالت پایهٔ اولیه */
robot.setPose('stand');
markPoseChip('stand');
