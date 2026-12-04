/**
 * سرویس رندر متن فارسی/عربی با کیفیت چاپی
 * پروتکل: هر خط یک شیء JSON روی stdin؛ پاسخ: یک خط JSON روی stdout
 *
 * عملیات‌ها:
 *   measure        -> اندازه‌گیری عرض متن
 *   line_break     -> شکستن و جاستیفای خطوط
 *   render_lines   -> تولید تصویر PNG (base64) از خطوط
 */

const { createCanvas, GlobalFonts } = require("@napi-rs/canvas");
const path = require("path");
const fs = require("fs");

const FONT_DIR = path.join(__dirname, "..", "fonts");

const FONTS = {
  "Amiri": ["Amiri-Regular.ttf"],
  "AmiriB": ["Amiri-Bold.ttf"],
  "Vazir": ["Vazirmatn-Regular.ttf"],
  "VazirB": ["Vazirmatn-Bold.ttf"],
  "VazirM": ["Vazirmatn-Medium.ttf"],
};

const LOADED = {};
for (const [alias, files] of Object.entries(FONTS)) {
  for (const f of files) {
    const p = path.join(FONT_DIR, f);
    if (fs.existsSync(p)) {
      GlobalFonts.registerFromPath(p, alias);
      LOADED[alias] = true;
    }
  }
}

const RTL_RE = /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const DIACRITIC_RE = /[\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/;

function fontStr(font, size, weight) {
  const w = weight === "bold" ? "bold " : "";
  return `${w}${size}px ${font}`;
}

function visible(text) {
  return text.replace(/[\u200c\u200f\u200e]/g, " ");
}

function measure(ctx, text) {
  return ctx.measureText(text.replace(/[\u200c\u200f\u200e]/g, "")).width;
}

/** تقسیم به واژه با نگه‌داشتن نیم‌فاصله */
function words(text) {
  return text.split(/\s+/).filter((x) => x.length);
}

function shapeWords(ctx, text) {
  const ws = words(text);
  return ws.map((w) => ({ text: w, width: ctx.measureText(w).width }));
}

const JOINERS = new Set(["ب","پ","ت","ث","ج","چ","ح","خ","س","ش","ص","ض","ط","ظ","ع","غ","ف","ق","ک","گ","ل","م","ن","ه","ی","ئ","ك","ي","ى"]);

/** شکستن متن به خطوط با عرض حداکثر */
function breakLines(ctx, text, maxWidth, firstIndent) {
  const ws = words(text);
  maxWidth = maxWidth - 4;
  const lines = [];
  let cur = [];
  let curW = 0;
  let avail = maxWidth - (firstIndent || 0);
  const spaceW = ctx.measureText(" ").width;

  for (const w of ws) {
    const ww = ctx.measureText(w).width;
    const add = cur.length === 0 ? ww : spaceW + ww;
    if (curW + add <= avail || cur.length === 0) {
      cur.push({ text: w, width: ww });
      curW += add;
    } else {
      lines.push({ words: cur, width: curW });
      cur = [{ text: w, width: ww }];
      curW = ww;
      avail = maxWidth;
    }
  }
  if (cur.length) lines.push({ words: cur, width: curW });
  return lines;
}

/** جاستیفای با کشیده + فاصله‌گذاری نهایی */
function justifyWords(ctx, line, target) {
  const ws = line.words;
  if (ws.length < 2) return ws;
  const spaceW = ctx.measureText(" ").width;
  let natural = line.width;
  let deficit = target - natural;
  if (deficit <= 0.6) return ws;

  const kashaW = ctx.measureText("\u0640").width;
  const out = ws.map((w) => ({ ...w }));
  const candidates = out
    .map((w, i) => i)
    .filter((i) => i < out.length - 1)
    .filter((i) => JOINERS.has(out[i].text.slice(-1)));

  let guard = 0;
  while (deficit > kashaW * 0.5 && guard < 40 && candidates.length) {
    guard += 1;
    let progressed = false;
    for (const i of candidates) {
      if (deficit <= kashaW * 0.5) break;
      out[i].text = out[i].text + "\u0640";
      out[i].width = ctx.measureText(out[i].text).width;
      deficit -= kashaW;
      progressed = true;
    }
    if (!progressed) break;
  }
  // باقی‌مانده با فاصله‌ها (به‌صورت gap اضافی در زمان رسم اعمال می‌شود)
  line.extraGap = Math.max(0, (target - out.reduce((s, w) => s + w.width, 0)) / (out.length - 1)) - spaceW;
  return out;
}

function drawLineWords(ctx, ws, xRight, y, spaceW, extraGap) {
  let x = xRight;
  for (let i = 0; i < ws.length; i++) {
    x -= ws[i].width;
    ctx.textAlign = "right";
    ctx.fillText(ws[i].text, x, y);
    if (i < ws.length - 1) x -= spaceW + (extraGap || 0);
  }
  return xRight - x;
}

function handle(req) {
  const {
    op = "render_lines",
    text = "",
    font = "Vazir",
    size = 40,
    weight = "normal",
    color = "#1e222a",
    maxWidth = 800,
    align = "right",
    justify = false,
    indent = 0,
    lineHeight = 1.9,
    pad = 10,
    direction = "rtl",
  } = req;

  const dir = direction;

  // بوم موقت برای اندازه‌گیری
  const probe = createCanvas(4, 4).getContext("2d");
  probe.direction = dir;
  probe.font = fontStr(font, size, weight);
  probe.textBaseline = "alphabetic";

  if (op === "measure") {
    return { width: probe.measureText(text).width };
  }

  let lines;
  if (req.lines) {
    lines = req.lines.map((t) => {
      const ws = shapeWords(probe, t);
      const width = ws.reduce((s, w) => s + w.width, 0) + (ws.length - 1) * probe.measureText(" ").width;
      return { words: ws, width };
    });
  } else {
    lines = breakLines(probe, text, maxWidth, indent);
  }

  if (op === "line_break") {
    return {
      lines: lines.map((l) => ({ text: l.words.map((w) => w.text).join(" "), width: l.width })),
    };
  }

  // ---- رسم ----
  const lh = size * lineHeight;
  // حاشیهٔ امن افقی برای سرکشیدگی حروف و اعراب کناری
  const padX = Math.max(pad, Math.ceil(size * 0.55));
  const padTop = Math.max(pad, Math.ceil(size * 0.95));
  const padBottom = Math.max(pad, Math.ceil(size * 0.45));
  const contentW = Math.max(maxWidth, ...lines.map((l) => l.width));
  const W = Math.ceil(contentW + 2 * padX);
  const H = Math.ceil(lh * (lines.length - 1) + size + padTop + padBottom);

  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  ctx.direction = dir;
  ctx.font = fontStr(font, size, weight);
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  const spaceW = ctx.measureText(" ").width;

  let y = padTop + size * 0.82;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const isLast = i === lines.length - 1;
    const ind = i === 0 ? indent : 0;
    const target = maxWidth - ind;
    let ws = line.words;
    let extraGap = 0;

    if (justify && !isLast && ws.length > 1) {
      ws = justifyWords(ctx, line, target);
      extraGap = line.extraGap || 0;
      const total = ws.reduce((s, w) => s + w.width, 0) + (ws.length - 1) * (spaceW + extraGap);
      line.finalWidth = total;
    } else {
      line.finalWidth = line.width;
    }

    if (align === "center") {
      const xRight = (W + line.finalWidth) / 2;
      drawLineWords(ctx, ws, xRight, y, spaceW, extraGap);
    } else if (align === "left") {
      let x = padX;
      ctx.textAlign = "left";
      for (let k = 0; k < ws.length; k++) {
        ctx.fillText(ws[k].text, x, y);
        x += ws[k].width + spaceW + extraGap;
      }
    } else {
      drawLineWords(ctx, ws, W - padX - ind, y, spaceW, extraGap);
    }
    y += lh;
  }

  const png = canvas.toBuffer("image/png");
  return {
    png: png.toString("base64"),
    width: W,
    height: H,
    size,
    padTop,
    textWidth: contentW,
    lines: lines.length,
    lineHeightPt: lh,
  };
}

// ---- حلقهٔ پروتکل ----
let buf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buf += chunk;
  let idx;
  while ((idx = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (!line) continue;
    try {
      const req = JSON.parse(line);
      const res = handle(req);
      process.stdout.write(JSON.stringify({ ok: true, ...res }) + "\n");
    } catch (e) {
      process.stdout.write(JSON.stringify({ ok: false, error: String(e && e.stack || e) }) + "\n");
    }
  }
});

process.stdout.write(JSON.stringify({ ok: true, ready: true, fonts: Object.keys(LOADED) }) + "\n");
