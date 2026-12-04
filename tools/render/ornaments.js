/**
 * تولید تزئینات وکتوری (PNG با شفافیت) برای صفحه‌آرایی
 * شامل: کتیبهٔ هشت‌پر، ترنج، حاشیهٔ اسلیمی، ستارهٔ پنج‌پر، خط جداکننده
 */

const { createCanvas, GlobalFonts } = require("@napi-rs/canvas");
const fs = require("fs");
const path = require("path");

const OUT = path.join(__dirname, "..", "..", "assets", "orn");
fs.mkdirSync(OUT, { recursive: true });

const FONT_DIR = path.join(__dirname, "..", "fonts");
GlobalFonts.registerFromPath(path.join(FONT_DIR, "Gulzar-Regular.ttf"), "Gulzar");
GlobalFonts.registerFromPath(path.join(FONT_DIR, "Amiri-Regular.ttf"), "Amiri");
GlobalFonts.registerFromPath(path.join(FONT_DIR, "Vazirmatn-Bold.ttf"), "VazirB");
GlobalFonts.registerFromPath(path.join(FONT_DIR, "ReemKufi-Bold.ttf"), "ReemKufi");

const INK = "#123440";
const GOLD = "#B08D57";

function save(canvas, name) {
  fs.writeFileSync(path.join(OUT, name), canvas.toBuffer("image/png"));
  console.log("wrote", name);
}

/* ---------- چندضلعی منتظم ---------- */
function polygon(ctx, cx, cy, r, n, rot = 0) {
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = rot + (i * 2 * Math.PI) / n;
    const x = cx + r * Math.cos(a);
    const y = cy + r * Math.sin(a);
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/* ---------- ستارهٔ هشت‌پر (دو مربع) ---------- */
function eightStar(ctx, cx, cy, r) {
  polygon(ctx, cx, cy, r, 4, -Math.PI / 2);
  ctx.stroke();
  polygon(ctx, cx, cy, r, 4, -Math.PI / 4);
  ctx.stroke();
}

/* ---------- ترنج / شمسه ---------- */
function drawMedallion(ctx, cx, cy, R, colors) {
  ctx.lineWidth = R * 0.012;
  ctx.strokeStyle = colors.ink;

  // حلقهٔ بیرونی نقطه‌چین
  ctx.save();
  ctx.setLineDash([R * 0.02, R * 0.022]);
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.98, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // ستارهٔ ۱۶ پر (دو هشت‌پر)
  ctx.save();
  ctx.lineWidth = R * 0.008;
  ctx.strokeStyle = colors.gold;
  polygon(ctx, cx, cy, R * 0.86, 8, -Math.PI / 2);
  ctx.stroke();
  polygon(ctx, cx, cy, R * 0.72, 8, -Math.PI / 2 + Math.PI / 8);
  ctx.stroke();
  ctx.restore();

  // شمسهٔ درونی
  ctx.strokeStyle = colors.ink;
  ctx.lineWidth = R * 0.014;
  polygon(ctx, cx, cy, R * 0.56, 16, -Math.PI / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.46, 0, Math.PI * 2);
  ctx.stroke();

  // گلبرگ‌ها
  ctx.save();
  ctx.strokeStyle = colors.gold;
  ctx.lineWidth = R * 0.007;
  for (let i = 0; i < 16; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 16;
    const r1 = R * 0.46;
    const r2 = R * 0.62;
    ctx.beginPath();
    ctx.moveTo(cx + r1 * Math.cos(a), cy + r1 * Math.sin(a));
    ctx.quadraticCurveTo(
      cx + (r1 + r2) * 0.5 * Math.cos(a + 0.08),
      cy + (r1 + r2) * 0.5 * Math.sin(a + 0.08),
      cx + r2 * Math.cos(a),
      cy + r2 * Math.sin(a)
    );
    ctx.stroke();
  }
  ctx.restore();
}

/* ---------- ۱) شمسهٔ بزرگ برای جلد ---------- */
{
  const S = 1400;
  const c = createCanvas(S, S);
  const ctx = c.getContext("2d");
  drawMedallion(ctx, S / 2, S / 2, S * 0.46, { ink: INK, gold: GOLD });
  save(c, "medallion.png");
}

/* ---------- ۲) خط جداکنندهٔ افقی با ستارهٔ وسط ---------- */
{
  const W = 1600, H = 120;
  const c = createCanvas(W, H);
  const ctx = c.getContext("2d");
  ctx.strokeStyle = INK;
  const cy = H / 2;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, cy);
  ctx.lineTo(W / 2 - 70, cy);
  ctx.moveTo(W / 2 + 70, cy);
  ctx.lineTo(W, cy);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, cy - 9);
  ctx.lineTo(W / 2 - 90, cy - 9);
  ctx.moveTo(W / 2 + 90, cy - 9);
  ctx.lineTo(W, cy - 9);
  ctx.moveTo(0, cy + 9);
  ctx.lineTo(W / 2 - 90, cy + 9);
  ctx.moveTo(W / 2 + 90, cy + 9);
  ctx.lineTo(W, cy + 9);
  ctx.stroke();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.2;
  eightStar(ctx, W / 2, cy, 40);
  ctx.lineWidth = 1.2;
  polygon(ctx, W / 2, cy, 22, 8, 0);
  ctx.stroke();
  save(c, "divider.png");
}

/* ---------- ۳) ستارهٔ هشت‌پر کوچک ---------- */
{
  const S = 300;
  const c = createCanvas(S, S);
  const ctx = c.getContext("2d");
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 5;
  eightStar(ctx, S / 2, S / 2, S * 0.38);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, S * 0.2, 0, Math.PI * 2);
  ctx.stroke();
  save(c, "star.png");
}

/* ---------- ۴) کتیبهٔ سرصفحه (با بسم الله) ---------- */
{
  const W = 1600, H = 260;
  const c = createCanvas(W, H);
  const ctx = c.getContext("2d");
  const cx = W / 2, cy = H / 2;

  // قوس کتیبه
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(120, cy + 60);
  ctx.lineTo(W - 120, cy + 60);
  ctx.stroke();
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(150, cy + 74);
  ctx.lineTo(W - 150, cy + 74);
  ctx.stroke();

  // ستاره‌های دو سر
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.4;
  eightStar(ctx, 120, cy + 60, 16);
  eightStar(ctx, W - 120, cy + 60, 16);

  // متن
  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.font = "86px Gulzar";
  ctx.fillText("بِسْمِ اللهِ الرَّحْمٰنِ الرَّحِیم", cx, cy + 26);
  save(c, "bismillah.png");
}

/* ---------- ۵) قاب صفحهٔ داخلی (حاشیهٔ اسلیمی) ---------- */
{
  const W = 1240, H = 1754; // A4 @ 150dpi
  const c = createCanvas(W, H);
  const ctx = c.getContext("2d");
  const m = 46;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.strokeRect(m, m, W - 2 * m, H - 2 * m);
  ctx.lineWidth = 1.4;
  ctx.strokeRect(m + 12, m + 12, W - 2 * (m + 12), H - 2 * (m + 12));

  // ستاره‌های گوشه
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.2;
  const cs = m + 12;
  const R = 22;
  for (const [x, y] of [
    [cs, cs],
    [W - cs, cs],
    [cs, H - cs],
    [W - cs, H - cs],
  ]) {
    eightStar(ctx, x, y, R);
  }

  // گل‌های میانی حاشیه
  ctx.lineWidth = 1.2;
  for (let x = 220; x < W - 180; x += 150) {
    polygon(ctx, x, m, 7, 8, 0);
    ctx.stroke();
    polygon(ctx, x, H - m, 7, 8, 0);
    ctx.stroke();
  }
  for (let y = 240; y < H - 200; y += 150) {
    polygon(ctx, m, y, 7, 8, 0);
    ctx.stroke();
    polygon(ctx, W - m, y, 7, 8, 0);
    ctx.stroke();
  }
  save(c, "frame.png");
}

/* ---------- ۶) سرصفحهٔ کوچک (راست‌چین) ---------- */
{
  const W = 900, H = 90;
  const c = createCanvas(W, H);
  const ctx = c.getContext("2d");
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  eightStar(ctx, W - 60, H / 2, 24);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(20, H / 2);
  ctx.lineTo(W - 96, H / 2);
  ctx.stroke();
  save(c, "rule-star.png");
}

console.log("done", OUT);
