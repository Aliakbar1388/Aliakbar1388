"""
موتور صفحه‌آرایی فارسی برای تحقیق‌های درسی — نسخهٔ لوکس

ویژگی‌ها:
    - راست‌به‌چپ کامل با شکل‌دهی HarfBuzz و اصلاح اعراب عربی
    - پنج خانوار فونت: وزیرمتن (متن)، گلزار (نستعلیق کتیبه‌ای)،
      شهِرزاده/امیری (آیات)، ریم‌کوفی (سرفصل)، نسخ‌قلم (روایات)
    - تزئینات: شمسه، ستارهٔ هشت‌پر، خط جداکنندهٔ اسلیمی، قاب صفحات
    - جلد تشریفاتی، صفحهٔ عنوان، فهرست خودکار، صفحات IMAM
    - جدول، شعر دوستونی، روایت/آیه، جعبهٔ نکته
"""

from __future__ import annotations

import os
import re
import base64
import subprocess
import json
from dataclasses import dataclass, field
from typing import Iterable, Sequence

from fpdf import FPDF
from fontTools.ttLib import TTFont

import tools.fpdf_fix  # noqa: F401  (اصلاح اعراب عربی در fpdf2)

# --------------------------------------------------------------------------
# ثابت‌ها
# --------------------------------------------------------------------------

ARABIC_INDIC = "۰۱۲۳۴۵۶۷۸۹"
ZWNJ = "\u200c"
KASHIDA = "\u0640"

FONT_DIR = "tools/fonts"
ORN = "assets/orn"

# رنگ‌های اصلی
INK = (18, 40, 52)
INK_SOFT = (52, 74, 88)
GOLD = (150, 116, 66)
GOLD_SOFT = (198, 172, 128)
PAPER = (252, 250, 246)
CREAM = (245, 240, 230)
MUTED = (118, 126, 134)
RULE = (206, 200, 188)


def fa_digits(text: str) -> str:
    """تبدیل ارقام لاتین به فارسی"""
    return text.translate(str.maketrans("0123456789", ARABIC_INDIC))


ARABIC_LETTERS = re.compile(r"[\u0620-\u064A\u066E-\u06D3\u06FA-\u06FF]")


# --------------------------------------------------------------------------
# مدل محتوا
# --------------------------------------------------------------------------


@dataclass
class Block:
    """یک بلوک محتوا:
    h1,h2,h3, p, ayah, hadith, note, quote, list, olist, poem, table,
    image, karamat (جعبهٔ کرامت), imam_title, spacer, pagebreak, divider
    """

    kind: str
    text: str = ""
    items: list[str] = field(default_factory=list)
    meta: str = ""
    title: str = ""
    rows: list[list[str]] = field(default_factory=list)
    width: float = 0.0
    path: str = ""
    num: int = 0
    col_ratio: list[float] = field(default_factory=list)
    body: str = ""


# --------------------------------------------------------------------------
# کلاس اصلی
# --------------------------------------------------------------------------


class FarsiReport(FPDF):
    def __init__(self, title: str, subtitle: str = "", author: str = ""):
        super().__init__(unit="pt", format="A4")
        self.report_title = title
        self.report_subtitle = subtitle
        self.report_author = author

        # ---------------- فونت‌ها ----------------
        F = {
            ("Vazir", ""): "Vazirmatn-Regular.ttf",
            ("Vazir", "B"): "Vazirmatn-Bold.ttf",
            ("Vazir", "I"): "Vazirmatn-Medium.ttf",
            ("Amiri", ""): "Amiri-Regular.ttf",
            ("Amiri", "B"): "Amiri-Bold.ttf",
            ("Scheh", ""): "Scheherazade-Regular.ttf",
            ("AmiriQ", ""): "AmiriQuran-Regular.ttf",
            ("Gulzar", ""): "Gulzar-Regular.ttf",
            ("Nast", ""): "Nastaliq-Regular.ttf",
            ("Reem", ""): "ReemKufi-Bold.ttf",
            ("Aref", ""): "ArefRuqaa-Regular.ttf",
            ("Aref", "B"): "ArefRuqaa-Bold.ttf",
            ("Markazi", "B"): "MarkaziText-Bold.ttf",
        }
        for (family, style), fname in F.items():
            p = f"{FONT_DIR}/{fname}"
            if os.path.exists(p):
                self.add_font(family, style=style, fname=p)

        self.set_text_shaping(True, direction="rtl", script="arab", language="fas")

        # ---------------- حاشیه‌ها ----------------
        self.set_margins(70, 74, 70)
        self.set_auto_page_break(True, margin=76)

        # ---------------- وضعیت ----------------
        self.page_numbers_shown = True
        self.toc_entries: list[tuple[int, str, int]] = []
        self._skip_footer: set[int] = set()
        self.toc_page_range: tuple[int, int] = (0, 0)   # (اولین صفحهٔ فهرست, آخرین صفحهٔ فهرست)
        self.suppress_running_heads = False
        self._section_no = 0
        self._part_no = 0
        self._imam_no = 0
        self.show_frame = True

        # رنگ پیش‌فرض متن
        self.ink = INK
        self.muted = MUTED
        self.accent = INK
        self.rule = RULE

    # ==================================================================
    # اندازه‌گیری
    # ==================================================================

    def tw(self, text: str, size: float, font: str = "Vazir", style: str = "") -> float:
        if not text:
            return 0.0
        self.set_font(font, style, size)
        return self.get_string_width(text)

    def usable(self) -> float:
        return self.w - self.l_margin - self.r_margin

    def usable_h(self) -> float:
        return self.page_break_trigger - self.t_margin

    # ==================================================================
    # تزئینات
    # ==================================================================

    def _asset(self, name: str) -> str | None:
        p = os.path.join(ORN, name)
        return p if os.path.exists(p) else None

    def draw_frame(self, tone: bool = True) -> None:
        """قاب تزئینی صفحه (روی کل صفحه)"""
        p = self._asset("frame.png")
        if p:
            try:
                self.image(p, x=0, y=0, w=self.w, h=self.h)
                return
            except Exception:
                pass
        # جایگزین وکتوری
        self.set_draw_color(*GOLD_SOFT)
        self.set_line_width(1.2)
        self.rect(28, 28, self.w - 56, self.h - 56)
        self.set_line_width(0.5)
        self.rect(34, 34, self.w - 68, self.h - 68)

    def divider(self, width: float | None = None, y: float | None = None) -> None:
        w = width or self.usable() * 0.8
        y = self.get_y() if y is None else y
        p = self._asset("divider.png")
        if p:
            h = w * 120 / 1600
            self.image(p, x=(self.w - w) / 2, y=y, w=w, h=h)
            self.set_y(y + h + 6)
        else:
            self.set_draw_color(*GOLD)
            self.set_line_width(0.7)
            self.line(self.w / 2 - w / 2, y + 6, self.w / 2 + w / 2, y + 6)
            self.set_y(y + 16)

    def star(self, cx: float, cy: float, size: float) -> None:
        p = self._asset("star.png")
        if p:
            self.image(p, x=cx - size / 2, y=cy - size / 2, w=size, h=size)
        else:
            self.set_draw_color(*GOLD)
            self.set_line_width(0.6)
            self.rect(cx - size / 2, cy - size / 2, size, size)

    def bismillah(self, width: float | None = None) -> None:
        w = width or self.usable() * 0.72
        p = self._asset("bismillah.png")
        y = self.get_y()
        if p:
            h = w * 260 / 1600
            self.image(p, x=(self.w - w) / 2, y=y, w=w, h=h)
            self.set_y(y + h + 8)
        else:
            self.set_font("Gulzar", "", 22)
            self.set_text_color(*self.accent)
            self.set_xy(0, y)
            self.cell(self.w, 30, "بِسْمِ اللهِ الرَّحْمٰنِ الرَّحِیم", align="C")
            self.set_y(y + 36)

    def medallion(self, cx: float, cy: float, size: float, opacity: float = 1.0) -> None:
        p = self._asset("medallion.png")
        if p:
            with self.local_context(fill_opacity=opacity, stroke_opacity=opacity):
                self.image(p, x=cx - size / 2, y=cy - size / 2, w=size, h=size)

    # ==================================================================
    # پاصفحه
    # ==================================================================

    def _in_toc(self) -> bool:
        a, b = self.toc_page_range
        return a <= self.page_no() <= b

    def footer(self):
        if self.suppress_running_heads or self.page_no() in self._skip_footer or self.page_no() == 1 or self._in_toc():
            return
        y = self.h - 46
        self.set_draw_color(*RULE)
        self.set_line_width(0.5)
        self.line(self.l_margin + 56, y - 13, self.w - self.r_margin - 56, y - 13)

        num_txt = fa_digits(str(self.page_no()))
        num_w = self.tw(num_txt, 9)
        self.set_font("Vazir", "", 9)
        self.set_text_color(*GOLD)
        self.set_xy((self.w - num_w) / 2, y - 5)
        self.cell(num_w, 12, num_txt, align="C")

        # ستاره‌های دو طرف شمارهٔ صفحه
        self.star((self.w - num_w) / 2 - 12, y + 1, 8)
        self.star((self.w + num_w) / 2 + 12, y + 1, 8)

        # عنوان در سمت راست (راست‌چین از حاشیهٔ راست)
        short = self.report_title if len(self.report_title) <= 40 else self.report_title[:38] + "…"
        self.set_font("Vazir", "", 8.6)
        self.set_text_color(*MUTED)
        tw_ = self.tw(short, 8.6)
        self.set_xy(self.w - self.r_margin - tw_, y - 5)
        self.cell(tw_ + 1, 12, short, align="R")

        # «صفحه» در سمت چپ
        self.set_xy(self.l_margin, y - 5)
        self.cell(50, 12, "صفحه", align="L")

    def header(self):
        if self.suppress_running_heads or self.page_no() <= 1 or self.page_no() in self._skip_footer or self._in_toc():
            return
        y = 34
        txt = "کرامات و معجزات انبیا و ائمهٔ معصومین علیهم‌السلام"
        self.set_font("Vazir", "", 7.6)
        self.set_text_color(*GOLD_SOFT)
        tw_ = self.tw(txt, 7.6)
        self.set_xy(self.w - self.r_margin - tw_, y)
        self.cell(tw_ + 1, 10, txt, align="R")
        self.star(self.w - self.r_margin + 16, y + 5, 9)
        self.set_draw_color(*GOLD_SOFT)
        self.set_line_width(0.4)
        self.line(self.l_margin, y + 14, self.w - self.r_margin, y + 14)

    # ==================================================================
    # متن
    # ==================================================================

    def _word_units(self, text: str) -> list[str]:
        return [u for u in text.split(" ") if u]

    STRETCHABLE = {
        "از", "به", "با", "بر", "در", "که", "را", "و", "تا", "یا", "این", "آن",
        "هم", "نه", "بس", "چه", "کی", "چون", "ز", "بی", "پر", "سر", "ور",
    }

    def _justify_line(self, words: Sequence[str], size: float, width: float) -> str:
        if len(words) < 2:
            return " ".join(words)
        natural = sum(self.tw(x, size) for x in words) + self.tw(" ", size) * (len(words) - 1)
        deficit = width - natural
        if deficit <= 0.5:
            return " ".join(words)

        NON_JOIN = set("ادذرزوؤإأآءةى")
        primary = [
            i for i, wd in enumerate(words[:-1])
            if wd in self.STRETCHABLE and ARABIC_LETTERS.match(wd[-1]) and wd[-1] not in NON_JOIN
        ]
        secondary = [
            i for i, wd in enumerate(words[:-1])
            if i not in primary and len(wd) <= 4
            and ARABIC_LETTERS.match(wd[-1]) and wd[-1] not in NON_JOIN
        ]
        order = primary + secondary
        if not order:
            return " ".join(words)

        kasha_w = self.tw(KASHIDA, size)
        out = list(words)
        remaining = deficit
        guard = 0
        while remaining > kasha_w * 0.55 and guard < 400:
            guard += 1
            progressed = False
            for i in order:
                if remaining <= kasha_w * 0.55:
                    break
                out[i] = out[i] + KASHIDA
                remaining -= kasha_w
                progressed = True
            if not progressed:
                break
        return " ".join(out)

    def _break_lines(self, text: str, size: float, width: float,
                     first_indent: float = 0.0, font: str = "Vazir",
                     style: str = "") -> list[tuple[str, float]]:
        words = self._word_units(text)
        lines: list[list[str]] = []
        current: list[str] = []
        avail = width - first_indent

        for wd in words:
            trial = current + [wd]
            if self.tw(" ".join(trial), size, font, style) <= avail or not current:
                current = trial
            else:
                lines.append(current)
                current = [wd]
                avail = width
        if current:
            lines.append(current)

        if len(lines) >= 2 and len(lines[-1]) == 1 and len(lines[-2]) > 2:
            lines[-1] = [lines[-2].pop()] + lines[-1]

        rich: list[tuple[str, float]] = []
        for idx, ln in enumerate(lines):
            indent = first_indent if idx == 0 else 0.0
            if idx == len(lines) - 1:
                rich.append((" ".join(ln), indent))
            else:
                rich.append((self._justify_line(ln, size, width - indent), indent))
        return rich

    def put_line(self, text: str, size: float, y: float, align: str = "R",
                 indent: float = 0.0, color=None, font: str = "Vazir",
                 style: str = "") -> None:
        self.set_font(font, style, size)
        self.set_text_color(*(color or self.ink))
        width = self.tw(text, size, font, style)
        if align == "R":
            self.set_xy(self.w - self.r_margin - width - indent, y)
        elif align == "C":
            self.set_x((self.w - width) / 2)
        else:
            self.set_x(self.l_margin + indent)
        self.cell(width + 1, size, text)

    def paragraph(self, text: str, size: float = 12.4, leading: float = 2.0,
                  indent: float = 16.0, align: str = "J", color=None,
                  space_after: float = 8.0, font: str = "Vazir",
                  style: str = "") -> None:
        lh = size * leading
        y = self.get_y()

        if align != "J":
            self.set_font(font, style, size)
            self.set_text_color(*(color or self.ink))
            self.set_x(self.l_margin)
            self.multi_cell(self.usable(), lh, text,
                            align="R" if align == "R" else "C",
                            new_x="LMARGIN", new_y="NEXT")
            self.set_y(self.get_y() + space_after)
            return

        for line, ind in self._break_lines(text, size, self.usable(), indent):
            if y + lh > self.page_break_trigger:
                self.add_page()
                y = self.get_y()
            self.put_line(line, size, y + size * 0.76, "R", indent=ind,
                          color=color, font=font, style=style)
            y += lh
        self.set_y(y + space_after)

    # ==================================================================
    # اجزای ویژه
    # ==================================================================

    def karamat(self, title: str, body: str, meta: str = "", size: float = 11.9) -> None:
        """جعبهٔ کرامت"""
        pad = 17
        lh = size * 1.95
        inner = self.usable() - 2 * pad
        lines = self._break_lines(body, size, inner, 0)
        meta_h = 18 if meta else 0
        box_h = pad * 2 + 22 + lh * len(lines) + meta_h

        if self.get_y() + box_h > self.page_break_trigger:
            self.add_page()

        y0 = self.get_y() + 5
        self.set_fill_color(*CREAM)
        self.set_draw_color(*GOLD_SOFT)
        self.set_line_width(0.8)
        self.rect(self.l_margin, y0, self.usable(), box_h, style="DF",
                  round_corners=True, corner_radius=3)
        self.set_fill_color(*GOLD)
        self.rect(self.w - self.r_margin - 4, y0 + 1, 4, box_h - 2, style="F")

        # عنوان
        self.set_font("Vazir", "B", 11.6)
        self.set_text_color(*INK)
        self.set_xy(self.l_margin + pad, y0 + pad - 2)
        self.cell(inner, 16, title, align="R")

        # متن
        y = y0 + pad + 24
        for line, _ in lines:
            self.set_font("Vazir", "", size)
            self.set_text_color(*INK_SOFT)
            self.set_xy(self.l_margin + pad, y + size * 0.26)
            self.cell(inner, lh, line, align="R")
            y += lh

        # منبع
        if meta:
            self.set_font("Vazir", "", 8.6)
            self.set_text_color(*MUTED)
            self.set_xy(self.l_margin + pad, y + 1)
            self.cell(inner, 12, "منبع: " + fa_digits(meta), align="R")

        self.set_y(y0 + box_h + 12)

    def ayah(self, text: str, meta: str = "", size: float = 16.0,
             font: str = "Scheh") -> None:
        """آیهٔ قرآن در قاب"""

        pad_x = 26
        pad_y = 20
        w_text = self.usable() - 2 * pad_x
        lh = size * 1.9

        self.set_font(font, "", size)
        lines: list[str] = []
        cur: list[str] = []
        for wd in text.split():
            trial = cur + [wd]
            if self.get_string_width(" ".join(trial)) <= w_text or not cur:
                cur = trial
            else:
                lines.append(" ".join(cur))
                cur = [wd]
        if cur:
            lines.append(" ".join(cur))

        box_h = lh * len(lines) + 2 * pad_y + (18 if meta else 0)
        if self.get_y() + box_h > self.page_break_trigger:
            self.add_page()

        y0 = self.get_y() + 6

        # قاب با گوشه‌های ظریف
        self.set_fill_color(250, 248, 242)
        self.set_draw_color(*GOLD)
        self.set_line_width(0.9)
        self.rect(self.l_margin, y0, self.usable(), box_h, style="DF",
                  round_corners=True, corner_radius=2)
        self.set_draw_color(*GOLD_SOFT)
        self.set_line_width(0.4)
        self.rect(self.l_margin + 5, y0 + 5, self.usable() - 10, box_h - 10,
                  style="D", round_corners=True, corner_radius=1)

        y = y0 + pad_y
        for line in lines:
            self.set_font(font, "", size)
            self.set_text_color(*INK)
            self.set_xy(self.l_margin + pad_x, y + size * 0.78)
            self.cell(w_text, lh, line, align="C")
            y += lh
        if meta:
            self.set_font("Vazir", "", 9.2)
            self.set_text_color(*GOLD)
            self.set_xy(self.l_margin + pad_x, y + 4)
            self.cell(w_text, 12, fa_digits(meta), align="C")
        self.set_y(y0 + box_h + 14)

    def hadith(self, text: str, meta: str = "") -> None:
        """روایت با فونت نسخ‌قلم"""
        size = 13.4
        self.set_font("Amiri", "", size)
        self.set_text_color(*INK_SOFT)

        # گیومهٔ تزئینی
        lines = self._break_lines(text, size, self.usable() - 34, 0, font="Amiri")
        y = self.get_y() + 4
        for line, _ in lines:
            if y + size * 1.9 > self.page_break_trigger:
                self.add_page()
                y = self.get_y()
            self.put_line(line, size, y + size * 0.75, "R", indent=16,
                          color=INK_SOFT, font="Amiri")
            y += size * 1.9
        if meta:
            self.set_font("Vazir", "", 9)
            self.set_text_color(*MUTED)
            self.set_xy(self.l_margin, y + 2)
            self.cell(self.usable(), 12, "— " + fa_digits(meta), align="R")
            y += 16
        self.set_y(y + 10)

    def note_box(self, title: str, body: str) -> None:
        size = 11.8
        lh = size * 1.9
        pad = 14
        inner = self.usable() - 2 * pad
        lines = self._break_lines(body, size, inner, 0)
        box_h = pad * 2 + lh * len(lines) + 22
        if self.get_y() + box_h > self.page_break_trigger:
            self.add_page()
        y0 = self.get_y() + 4
        self.set_fill_color(240, 243, 242)
        self.set_draw_color(*RULE)
        self.set_line_width(0.5)
        self.rect(self.l_margin, y0, self.usable(), box_h, style="DF",
                  round_corners=True, corner_radius=2)
        self.set_fill_color(*INK)
        self.rect(self.w - self.r_margin - 3.5, y0 + 1, 3.5, box_h - 2, style="F")

        self.set_font("Vazir", "B", 11)
        self.set_text_color(*INK)
        self.set_xy(self.l_margin + pad, y0 + pad)
        self.cell(inner, 14, title, align="R")

        y = y0 + pad + 20
        for line, _ in lines:
            self.set_font("Vazir", "", size)
            self.set_text_color(*INK_SOFT)
            self.set_xy(self.l_margin + pad, y + size * 0.3)
            self.cell(inner, lh, line, align="R")
            y += lh
        self.set_y(y0 + box_h + 12)

    def quote(self, text: str, meta: str = "") -> None:
        size = 12.4
        lh = size * 1.95
        indent = 24
        lines = self._break_lines(text, size, self.usable() - indent, 0)
        h = lh * len(lines) + (14 if meta else 0)
        if self.get_y() + h > self.page_break_trigger:
            self.add_page()
        y = self.get_y() + 4
        self.set_fill_color(*GOLD_SOFT)
        self.rect(self.w - self.r_margin - indent + 6, y + 2, 2.2, h - 4, style="F")
        for line, _ in lines:
            self.put_line(line, size, y + size * 0.8, "R", indent=indent, color=INK_SOFT)
            y += lh
        if meta:
            self.set_font("Vazir", "", 8.8)
            self.set_text_color(*MUTED)
            self.set_x(self.l_margin + indent)
            self.cell(self.usable() - indent, 12, fa_digits(meta), align="R")
            y += 12
        self.set_y(y + 12)

    def bullets(self, items: Iterable[str], numbered: bool = False, size: float = 12.2) -> None:
        lh = size * 2.0
        for i, item in enumerate(items, 1):
            marker = fa_digits(f"{i}.") if numbered else "◆"
            if not numbered:
                marker = "●"
            if numbered:
                marker = fa_digits(f"{i}.")
            m_w = self.tw(marker, size)
            indent = m_w + 8
            if numbered:
                indent = self.tw("۲۲.", size) + 8
            lines = self._break_lines(item, size, self.usable() - indent, 0)
            y = self.get_y()
            for j, (line, _) in enumerate(lines):
                if y + lh > self.page_break_trigger:
                    self.add_page()
                    y = self.get_y()
                self.put_line(line, size, y + size * 0.76, "R", indent=indent)
                if j == 0:
                    self.put_line(marker, size, y + size * 0.76, "R", indent=0, color=GOLD)
                y += lh
            self.set_y(y + 2)
        self.set_y(self.get_y() + 10)

    def poem(self, verses: Sequence[str], meta: str = "") -> None:
        size = 12.2
        lh = size * 2.1
        for verse in verses:
            parts = [p.strip() for p in re.split(r"\s*[*|/]\s*", verse, maxsplit=1)]
            left, right = (parts[0], parts[1]) if len(parts) == 2 else ("", verse)
            y = self.get_y()
            if y + lh > self.page_break_trigger:
                self.add_page()
                y = self.get_y()
            col_w = self.usable() / 2 - 16
            self.set_font("Vazir", "", size)
            self.set_text_color(*INK)
            self.set_xy(self.l_margin + col_w + 12, y + size * 0.5)
            self.cell(col_w, lh, left, align="R")
            self.set_xy(self.l_margin, y + size * 0.5)
            self.cell(col_w, lh, right, align="R")
            self.set_y(y + lh)
        if meta:
            self.set_y(self.get_y() + 4)
            self.set_font("Vazir", "", 9)
            self.set_text_color(*MUTED)
            self.set_x(self.l_margin + self.usable() / 2)
            self.cell(self.usable() / 2, 14, fa_digits(meta), align="C")
            self.set_y(self.get_y() + 16)
        self.set_y(self.get_y() + 12)

    def table(self, header: Sequence[str], rows: Sequence[Sequence[str]],
              caption: str = "", col_ratio: Sequence[float] | None = None) -> None:
        size = 10.8
        pad = 8
        total = self.usable()
        ratio = list(col_ratio) if col_ratio else [1.0] * len(header)
        ssum = sum(ratio)
        widths = [total * r / ssum for r in ratio]

        def measure(cells, cell_size, bold=False):
            wrapped, max_lines = [], 1
            for txt, cw in zip(cells, widths):
                ls = self._wrap_plain(txt, cell_size, cw - 2 * pad, bold) if hasattr(self, "_wrap_plain") else [txt]
                wrapped.append(ls)
                max_lines = max(max_lines, len(ls))
            return max_lines * cell_size * 1.75 + 2 * pad, wrapped

        hh, hwrap = measure(header, size + 0.4, True)
        heights = [measure(r, size) for r in rows]

        if self.get_y() + min(hh + 40, 200) > self.page_break_trigger:
            self.add_page()

        y = self.get_y() + 6
        x_right = self.w - self.r_margin

        def draw_header(y_top):
            self.set_fill_color(*INK)
            self.rect(self.l_margin, y_top, total, hh, style="F")
            xx = x_right
            for txt, cw, ls in zip(header, widths, hwrap):
                ty = y_top + pad + (size + 0.4) * 0.82
                for line in ls:
                    self.set_font("Vazir", "B", size + 0.4)
                    self.set_text_color(250, 248, 242)
                    self.set_xy(xx - cw + pad, ty)
                    self.cell(cw - 2 * pad, size + 2, line, align="C")
                    ty += (size + 0.4) * 1.75
                xx -= cw

        top_y = y
        draw_header(y)
        y += hh

        for idx, ((rh, wrap), row) in enumerate(zip(heights, rows)):
            if y + rh > self.page_break_trigger:
                self.add_page()
                y = self.get_y()
                draw_header(y)
                y += hh
            if idx % 2 == 0:
                self.set_fill_color(248, 245, 238)
                self.rect(self.l_margin, y, total, rh, style="F")
            xx = x_right
            for txt, cw, ls in zip(row, widths, wrap):
                ty = y + pad + size * 0.82
                for line in ls:
                    self.set_font("Vazir", "", size)
                    self.set_text_color(*INK_SOFT)
                    self.set_xy(xx - cw + pad, ty)
                    self.cell(cw - 2 * pad, size + 2, line, align="C")
                    ty += size * 1.75
                xx -= cw
            self.set_draw_color(*RULE)
            self.set_line_width(0.4)
            self.line(self.l_margin, y + rh, self.w - self.r_margin, y + rh)
            y += rh

        self.set_draw_color(*GOLD_SOFT)
        self.set_line_width(0.7)
        self.rect(self.l_margin, top_y, total, y - top_y, style="D")

        y += 6
        if caption:
            self.set_font("Vazir", "", 9)
            self.set_text_color(*MUTED)
            self.set_xy(self.l_margin, y)
            self.cell(total, 14, fa_digits(caption), align="C")
            y += 16
        self.set_y(y + 12)

    def _wrap_plain(self, text: str, size: float, width: float, bold: bool = False) -> list[str]:
        words = [x for x in text.split(" ") if x]
        lines, cur = [], []
        style = "B" if bold else ""
        for wd in words:
            trial = cur + [wd]
            if self.tw(" ".join(trial), size, "Vazir", style) <= width or not cur:
                cur = trial
            else:
                lines.append(" ".join(cur))
                cur = [wd]
        if cur:
            lines.append(" ".join(cur))
        return lines or [""]

    def image_block(self, path: str, width_ratio: float = 0.72, caption: str = "") -> None:
        if not os.path.exists(path):
            return
        try:
            from PIL import Image
            with Image.open(path) as im:
                iw, ih = im.size
        except Exception:
            return
        tw_ = self.usable() * width_ratio
        th_ = tw_ * ih / iw
        if self.get_y() + th_ + 20 > self.page_break_trigger:
            self.add_page()
        self.image(path, x=(self.w - tw_) / 2, y=self.get_y() + 6, w=tw_)
        y = self.get_y() + th_ + 8
        if caption:
            self.set_font("Vazir", "", 9)
            self.set_text_color(*MUTED)
            self.set_xy(self.l_margin, y)
            self.cell(self.usable(), 14, fa_digits(caption), align="C")
            y += 16
        self.set_y(y + 8)

    # ==================================================================
    # سرفصل‌ها
    # ==================================================================

    def part_title(self, text: str, subtitle: str = "") -> None:
        """عنوان بخش (بزرگ)"""
        self._part_no += 1
        if self.get_y() > self.t_margin + 40:
            self.add_page()
        self.toc_entries.append((1, text, self.page_no()))

        y = max(self.get_y() + 26, self.t_margin + 26)
        # شمارهٔ بخش در شمسه
        self.medallion(self.w / 2, y + 40, 108, opacity=0.9)
        self.set_font("Vazir", "B", 15)
        self.set_text_color(*GOLD)
        self.set_xy(0, y + 32)
        self.cell(self.w, 18, fa_digits(str(self._part_no)), align="C")

        y += 108
        self.set_font("Gulzar", "", 27)
        self.set_text_color(*INK)
        self.set_xy(0, y)
        self.cell(self.w, 44, text, align="C")

        self.divider(width=self.usable() * 0.55, y=y + 56)
        if subtitle:
            self.set_font("Vazir", "", 11.5)
            self.set_text_color(*MUTED)
            self.set_xy(0, self.get_y() + 4)
            self.cell(self.w, 18, subtitle, align="C")
            self.set_y(self.get_y() + 28)
        self.set_y(self.get_y() + 12)

    def heading(self, text: str, level: int = 1, numbered: bool = True) -> None:
        if level == 1:
            size, before, after = 16.5, 18, 12
            if numbered:
                self._section_no += 1
                title = f"{fa_digits(str(self._section_no))}. {text}"
            else:
                title = text
            self.toc_entries.append((1, text, self.page_no()))
            need = 96
            if self.get_y() + need > self.page_break_trigger:
                self.add_page()
            y = self.get_y() + before
            # نقش سرستون: نوار طلایی + عنوان
            self.set_fill_color(*CREAM)
            self.rect(self.l_margin, y, self.usable(), 38, style="F")
            self.set_fill_color(*GOLD)
            self.rect(self.w - self.r_margin - 5, y, 5, 38, style="F")
            self.set_fill_color(*GOLD_SOFT)
            self.rect(self.l_margin, y, 22, 38, style="F")
            self.set_font("Vazir", "B", 10)
            self.set_text_color(255, 255, 255)
            self.set_xy(self.l_margin, y + 11)
            self.cell(22, 14, fa_digits(str(self._section_no)) if numbered else "◆", align="C")

            self.set_font("Vazir", "B", size)
            self.set_text_color(*INK)
            self.set_xy(self.l_margin + 28, y + 8)
            self.cell(self.usable() - 42, 22, text if not numbered else text, align="R")
            self.set_y(y + 38 + after)

        elif level == 2:
            size, before, after = 13.4, 14, 8
            self.toc_entries.append((2, text, self.page_no()))
            if self.get_y() + 54 > self.page_break_trigger:
                self.add_page()
            y = self.get_y() + before
            self.set_font("Vazir", "B", size)
            self.set_text_color(*INK)
            self.set_xy(self.l_margin, y)
            self.cell(self.usable() - 16, 20, text, align="R")
            # نشانهٔ ستاره سمت راست
            self.star(self.w - self.r_margin - 7, y + 10, 11)
            self.set_draw_color(*GOLD_SOFT)
            self.set_line_width(0.6)
            self.line(self.l_margin, y + 26, self.w - self.r_margin, y + 26)
            self.set_y(y + 32 + after)

        else:
            size, before, after = 12.0, 10, 4
            if self.get_y() + 40 > self.page_break_trigger:
                self.add_page()
            y = self.get_y() + before
            self.set_font("Vazir", "B", size)
            self.set_text_color(*GOLD)
            self.set_xy(self.l_margin, y)
            self.cell(self.usable(), 18, "— " + text, align="R")
            self.set_y(y + 18 + after)

    def imam_page(self, num: int, name: str, epithet: str = "", info: dict | None = None) -> None:
        """صفحهٔ معرفی امام؛ info: {"کنیه": ..., "القاب": ..., "سال‌های حیات": ..., "دورهٔ امامت": ...}"""
        self.add_page()
        self._imam_no = num
        self.toc_entries.append((1, name, self.page_no()))

        y = self.t_margin + 20
        self.medallion(self.w / 2, y + 66, 152, opacity=0.95)
        self.set_font("Vazir", "B", 10)
        self.set_text_color(*GOLD)
        self.set_xy(0, y + 36)
        self.cell(self.w, 14, "امام شیعیان", align="C")
        self.set_font("Gulzar", "", 32)
        self.set_text_color(*INK)
        self.set_xy(0, y + 50)
        self.cell(self.w, 42, fa_digits(str(num)), align="C")

        y += 158
        self.set_font("Gulzar", "", 28)
        self.set_text_color(*INK)
        self.set_xy(0, y)
        self.cell(self.w, 46, name, align="C")

        if epithet:
            self.set_font("Vazir", "", 11.4)
            self.set_text_color(*GOLD)
            self.set_xy(0, y + 44)
            self.cell(self.w, 18, epithet, align="C")
            y += 68
        else:
            y += 54

        self.divider(width=self.usable() * 0.5, y=y + 4)
        y = self.get_y() + 4

        if info:
            rows = [(k, v) for k, v in info.items() if v]
            if rows:
                # کادر نازک اطلاعات
                box_h = len(rows) * 20 + 16
                self.set_fill_color(250, 248, 242)
                self.set_draw_color(*GOLD_SOFT)
                self.set_line_width(0.5)
                self.rect(self.l_margin + 26, y, self.usable() - 52, box_h,
                          style="DF", round_corners=True, corner_radius=2)
                yy = y + 8
                for label, val in rows:
                    self.set_font("Vazir", "", 9.4)
                    self.set_text_color(*MUTED)
                    lbl_w = 96
                    self.set_xy(self.w - self.r_margin - 26 - lbl_w, yy)
                    self.cell(lbl_w, 16, label, align="R")
                    self.set_font("Vazir", "B", 9.8)
                    self.set_text_color(*INK)
                    self.set_xy(self.l_margin + 34, yy)
                    self.cell(self.usable() - 52 - lbl_w - 12, 16, fa_digits(val), align="R")
                    yy += 20
                y = y + box_h + 12
                self.set_y(y)
        self.set_y(self.get_y() + 6)

    # ==================================================================
    # جلد، عنوان، فهرست، منابع
    # ==================================================================

    def cover(self, school: str = "", teacher: str = "", student: str = "",
              field_name: str = "علوم انسانی", date_str: str = "",
              course: str = "دین و زندگی ۳", super_title: str = "") -> None:
        self.page_numbers_shown = False
        self.add_page()
        self.set_fill_color(*PAPER)
        self.rect(0, 0, self.w, self.h, style="F")

        W, H = self.w, self.h

        # قاب دوگانه
        self.set_draw_color(*GOLD)
        self.set_line_width(2.4)
        self.rect(30, 30, W - 60, H - 60, round_corners=True, corner_radius=6)
        self.set_draw_color(*GOLD_SOFT)
        self.set_line_width(0.6)
        self.rect(40, 40, W - 80, H - 80, round_corners=True, corner_radius=4)
        for (cx, cy) in [(52, 52), (W - 52, 52), (52, H - 52), (W - 52, H - 52)]:
            self.star(cx, cy, 26)

        # سرستون: بسم الله
        self.set_y(66)
        self.bismillah(width=W * 0.52)

        # --- عنوان درس ---
        self.set_font("Vazir", "", 11)
        self.set_text_color(*MUTED)
        self.set_xy(0, 150)
        self.cell(W, 16, course, align="C")
        if super_title:
            self.set_font("Vazir", "", 9.6)
            self.set_text_color(*GOLD)
            self.set_xy(0, 170)
            self.cell(W, 14, super_title, align="C")

        # --- شمسهٔ تزئینی بالای عنوان ---
        self.medallion(W / 2, 262, 126, opacity=0.75)

        # --- عنوان اصلی ---
        title_lines = self._break_lines(self.report_title, 26, W - 200, 0, font="Gulzar")
        ty = 330
        for line, _ in title_lines:
            self.set_font("Gulzar", "", 26)
            self.set_text_color(*INK)
            self.set_xy(0, ty)
            self.cell(W, 44, line, align="C")
            ty += 47

        # --- زیرعنوان ---
        if self.report_subtitle:
            sub_lines = self._break_lines(self.report_subtitle, 11.0, W - 180, 0)
            for line, _ in sub_lines:
                self.set_font("Vazir", "", 11.0)
                self.set_text_color(*INK_SOFT)
                self.set_xy(90, ty + 8)
                self.cell(W - 180, 16, line, align="C")
                ty += 18
        self.divider(width=W * 0.4, y=ty + 16)

        # --- اطلاعات (پایین جلد) ---
        info = [
            ("نگارنده", student),
            ("رشته", field_name),
            ("دبیر راهنما", teacher),
            ("نام آموزشگاه", school),
            ("سال تحصیلی", date_str),
        ]
        info = [(a, b) for a, b in info if b]
        y2 = H - 250
        for label, value in info:
            self.set_font("Vazir", "", 10.6)
            self.set_text_color(*MUTED)
            self.set_xy(W - 300, y2)
            self.cell(140, 17, label, align="R")
            self.set_font("Vazir", "B", 11.2)
            self.set_text_color(*INK)
            self.set_xy(W - 440, y2)
            self.cell(132, 17, value, align="R")
            y2 += 24

        self.set_fill_color(*GOLD)
        self.rect(30, H - 44, W - 60, 6, style="F")
        self.page_numbers_shown = True

    def title_page(self, dedication: str = "", epigraph: str = "",
                   epigraph_meta: str = "") -> None:
        """صفحهٔ عنوان/اهداء"""
        self.page_numbers_shown = False
        self._skip_footer.add(self.page_no())
        self.add_page()

        if dedication:
            self.set_y(self.t_margin + 90)
            self.set_font("Vazir", "", 11)
            self.set_text_color(*MUTED)
            self.set_x(self.l_margin)
            self.cell(self.usable(), 16, "به یاد و نام", align="C")
            self.set_y(self.get_y() + 10)
            self.set_font("Gulzar", "", 26)
            self.set_text_color(*GOLD)
            self.set_x(self.l_margin)
            self.cell(self.usable(), 40, dedication, align="C")

        if epigraph:
            self.set_y(self.h - 330)
            self.divider(width=self.usable() * 0.4)
            self.set_y(self.get_y() + 20)
            self.set_font("Amiri", "", 14)
            self.set_text_color(*INK_SOFT)
            lines = self._break_lines(epigraph, 14, self.usable() - 60, 0, font="Amiri")
            for line, _ in lines:
                self.put_line(line, 14, self.get_y() + 12, "C", indent=0,
                              color=INK_SOFT, font="Amiri")
                self.set_y(self.get_y() + 26)
            if epigraph_meta:
                self.set_font("Vazir", "", 9)
                self.set_text_color(*MUTED)
                self.set_x(self.l_margin)
                self.cell(self.usable(), 14, fa_digits(epigraph_meta), align="C")

        # شمسهٔ محو پایین
        self.medallion(self.w / 2, self.h - 130, 190, opacity=0.35)
        self.page_numbers_shown = True

    def _draw_toc_rows(self, entries: Sequence[tuple[int, str, int]],
                       start_y: float) -> float:
        y = start_y
        for level, title, page in entries:
            size = 12.2 if level == 1 else 11.0
            indent = 0 if level == 1 else 24
            if y > self.page_break_trigger - 30:
                break
            self.set_font("Vazir", "B" if level == 1 else "", size)
            self.set_text_color(*(INK if level == 1 else INK_SOFT))
            self.set_xy(self.l_margin + indent, y)
            title_w = self.tw(title, size, "Vazir", "B" if level == 1 else "")
            self.cell(title_w + 4, 18, title, align="R")
            self.set_font("Vazir", "", 10.5)
            self.set_text_color(*GOLD)
            self.set_xy(self.w - self.r_margin - 26, y)
            self.cell(26, 18, fa_digits(str(page)), align="L")
            start = self.w - self.r_margin - 34
            endp = self.l_margin + indent + title_w + 10
            if start - endp > 8:
                self.set_draw_color(*GOLD_SOFT)
                self.set_line_width(0.45)
                self.set_dash_pattern(dash=1.0, gap=2.6)
                yy = y + 12
                self.line(endp, yy, start, yy)
                self.set_dash_pattern()
            y += 23 if level == 1 else 19
        return y

    def _render_toc_on_reserved_pages(self, n_pages: int) -> None:
        entries = list(self.toc_entries)
        if not entries:
            return
        last_page = self.page_no()
        first_page = last_page - n_pages + 1
        # تقسیم متوازن سطرها با در نظر گرفتن ظرفیت‌های متفاوت
        cap_first, cap_rest = 14, 19
        cap_total = cap_first + cap_rest * (n_pages - 1)
        if len(entries) > cap_total:
            cap_first, cap_rest = 20, 22
            cap_total = cap_first + cap_rest * (n_pages - 1)

        chunks, idx = [], 0
        remain = len(entries)
        for i in range(n_pages):
            cap = cap_first if i == 0 else cap_rest
            remaining_pages = n_pages - i - 1
            need = remain - cap_rest * remaining_pages
            take = max(0, min(cap, max(need, remain // (n_pages - i) if remaining_pages else remain)))
            take = min(take, remain, cap)
            chunks.append(entries[idx:idx + take])
            idx += take
            remain -= take

        for i, chunk in enumerate(chunks):
            self.page = first_page + i
            self.set_y(self.t_margin)
            if i == 0:
                self.toc_title()
            y = self.get_y() + 6
            self._draw_toc_rows(chunk, y)

        self.page = last_page
        self.set_y(self.page_break_trigger)

    def toc_title(self) -> None:
        y = self.get_y() + 8
        self.set_font("Gulzar", "", 26)
        self.set_text_color(*INK)
        self.set_xy(0, y)
        self.cell(self.w, 40, "فهرست مطالب", align="C")
        self.divider(width=self.usable() * 0.5, y=y + 46)

    def toc(self) -> None:
        if not self.toc_entries:
            return
        self.add_page()
        self._skip_footer.add(self.page_no())
        self.toc_title()
        y = self._draw_toc_rows(self.toc_entries, self.get_y() + 6)
        self.set_y(y + 10)

    def closing_page(self, text: str = "وَالْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ",
                     sub: str = "", meta: str = "") -> None:
        """صفحهٔ پایانی با شمسه و ذکر"""
        self.page_numbers_shown = False
        self.add_page()
        self._skip_footer.add(self.page_no())

        # شمسهٔ مرکزی
        self.medallion(self.w / 2, self.h / 2 - 130, 210, opacity=0.7)

        self.set_font("Gulzar", "", 30)
        self.set_text_color(*INK)
        lines = self._break_lines(text, 30, self.usable() - 80, 0, font="Gulzar")
        y = self.h / 2 - 40
        for line, _ in lines:
            self.set_xy(0, y)
            self.set_font("Gulzar", "", 30)
            self.set_text_color(*INK)
            self.cell(self.w, 50, line, align="C")
            y += 52

        if sub:
            self.divider(width=self.usable() * 0.4, y=y + 10)
            y = self.get_y() + 10
            self.set_font("Vazir", "", 12)
            self.set_text_color(*INK_SOFT)
            self.set_xy(0, y)
            self.cell(self.w, 20, sub, align="C")

        if meta:
            self.set_font("Vazir", "", 9.5)
            self.set_text_color(*MUTED)
            self.set_xy(0, self.h - 150)
            self.cell(self.w, 16, fa_digits(meta), align="C")
        self.page_numbers_shown = True

    def sources(self, items: Sequence[str], intro: str = "", title: str = "فهرست منابع و مآخذ") -> None:
        self.add_page()
        self.heading(title, level=1, numbered=False)
        if intro:
            self.paragraph(intro, size=10.8, color=MUTED, indent=0)
        for i, item in enumerate(items, 1):
            self._source_row(i, item)

    def _source_row(self, i: int, item: str) -> None:
        size = 10.6
        lh = size * 1.85
        num = fa_digits(f"[{i}]")
        n_w = self.tw("[۲۲]", size) + 8
        lines = self._break_lines(item, size, self.usable() - n_w, 0)
        y = self.get_y()
        for j, (line, _) in enumerate(lines):
            if y + lh > self.page_break_trigger:
                self.add_page()
                y = self.get_y()
            self.put_line(line, size, y + size * 0.72, "R", indent=n_w, color=INK_SOFT)
            if j == 0:
                self.put_line(num, size, y + size * 0.72, "R", indent=0, color=GOLD)
            y += lh
        self.set_y(y + 5)


# --------------------------------------------------------------------------
# رندر بلوک‌ها
# --------------------------------------------------------------------------


def render_blocks(doc: FarsiReport, blocks: Iterable[Block]) -> None:
    blocks = list(blocks)
    i = 0
    while i < len(blocks):
        b = blocks[i]
        # جعبهٔ نکته، متن خود را از پاراگراف بعدی می‌گیرد
        if b.kind == "note" and not b.text and i + 1 < len(blocks) and blocks[i + 1].kind == "p":
            nxt = blocks[i + 1]
            doc.note_box(b.title or "نکته", nxt.text)
            i += 2
            continue
        _render_block(doc, b)
        i += 1


def _render_block(doc: FarsiReport, b: Block) -> None:
        k = b.kind
        if k == "h1":
            doc.heading(b.text, 1)
        elif k == "h2":
            doc.heading(b.text, 2)
        elif k == "h3":
            doc.heading(b.text, 3)
        elif k == "p":
            doc.paragraph(b.text)
        elif k == "ayah":
            doc.ayah(b.text, b.meta)
        elif k == "hadith":
            doc.hadith(b.text, b.meta)
        elif k == "note":
            doc.note_box(b.title or "نکته", b.text)
        elif k == "karamat":
            # قرارداد: text = عنوان، body = متن، meta = منبع
            doc.karamat(b.text or "کرامت", b.body, b.meta)
        elif k == "quote":
            doc.quote(b.text, b.meta)
        elif k == "list":
            doc.bullets(b.items, numbered=False)
        elif k == "olist":
            doc.bullets(b.items, numbered=True)
        elif k == "poem":
            doc.poem(b.items or [b.text], b.meta)
        elif k == "table":
            doc.table(b.rows[0], b.rows[1:], b.title, b.col_ratio or None)
        elif k == "image":
            doc.image_block(b.path, b.width or 0.72, b.meta)
        elif k == "part":
            doc.part_title(b.text, b.meta)
        elif k == "imam":
            info = {}
            for it in b.items:
                if ":" in it:
                    key, val = it.split(":", 1)
                    info[key.strip()] = val.strip()
            doc.imam_page(b.num, b.text, b.meta, info)
        elif k == "divider":
            doc.divider()
        elif k == "spacer":
            doc.set_y(doc.get_y() + float(b.text or 8))
        elif k == "closing":
            # همیشه در صفحه‌ای تازه
            doc.add_page()
            doc.closing_page(b.text, b.title, b.meta)
        elif k == "pagebreak":
            doc.add_page()
        elif k == "brk":
            doc.add_page()
        else:
            raise ValueError(f"نوع بلوک ناشناخته: {k}")
