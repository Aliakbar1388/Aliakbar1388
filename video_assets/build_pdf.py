#!/usr/bin/env python3
"""Render dars3-misal-haye-tahlili.md to a styled Persian PDF.

Fonts (downloaded from GitHub):
  - Vazirmatn (rastikerdar/vazirmatn) for body text
  - IranNastaliq (font-store/font-IranNastaliq) for title/headings
Text shaping via fpdf2 + uharfbuzz (set_text_shaping).
"""
import re

from fpdf import FPDF

import sys
MD_PATH = sys.argv[1] if len(sys.argv) > 1 else "dars3-misal-haye-tahlili.md"
OUT_PATH = sys.argv[2] if len(sys.argv) > 2 else "dars3-misal-haye-tahlili.pdf"
FONTS = "video_assets/fonts"

LEFT = 20.0
TOP = 15.0
TEXT_W = 170.0
PAGE_H = 297.0
BREAK_Y = PAGE_H - 18.0

FA_DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")
TEAL = (27, 95, 85)
GOLD = (201, 162, 39)
INK = (33, 37, 41)
GRAY = (110, 110, 110)


def fa_num(n):
    return str(n).translate(FA_DIGITS)


class Doc(FPDF):
    def footer(self):
        self.set_y(-16)
        self.set_font("Vazir", "", 10)
        self.set_text_color(*GRAY)
        self.cell(0, 8, fa_num(self.page_no()), align="C")
        self.set_text_color(0, 0, 0)


def make_pdf():
    pdf = Doc(unit="mm", format="A4")
    pdf.set_auto_page_break(True, 18)
    pdf.set_margins(LEFT, TOP, LEFT)
    pdf.add_font("Vazir", "", f"{FONTS}/Vazirmatn-Regular.ttf")
    pdf.add_font("Vazir", "B", f"{FONTS}/Vazirmatn-Bold.ttf")
    pdf.add_font("VazirM", "", f"{FONTS}/Vazirmatn-Medium.ttf")
    pdf.add_font("VazirM", "B", f"{FONTS}/Vazirmatn-Bold.ttf")
    pdf.add_font("VazirM", "I", f"{FONTS}/Vazirmatn-Medium.ttf")
    pdf.add_font("VazirM", "BI", f"{FONTS}/Vazirmatn-Bold.ttf")
    pdf.add_font("Vazir", "I", f"{FONTS}/Vazirmatn-Regular.ttf")
    pdf.add_font("Vazir", "BI", f"{FONTS}/Vazirmatn-Bold.ttf")
    pdf.add_font("Nastaliq", "", f"{FONTS}/fs-IranNastaliq.ttf")
    pdf.add_font("Nastaliq", "B", f"{FONTS}/fs-IranNastaliq.ttf")
    pdf.add_font("Nastaliq", "I", f"{FONTS}/fs-IranNastaliq.ttf")
    pdf.add_font("Nastaliq", "BI", f"{FONTS}/fs-IranNastaliq.ttf")
    pdf.set_text_shaping(True)
    pdf.add_page()
    return pdf


def reset_x(pdf):
    pdf.set_x(LEFT)


def height_of(pdf, w, lh, txt, markdown=False):
    try:
        return pdf.multi_cell(w, lh, txt, markdown=markdown, dry_run=True, output="HEIGHT")
    except Exception:
        return lh


def ensure_space(pdf, needed):
    if pdf.get_y() + needed > BREAK_Y:
        pdf.add_page()


def para(pdf, txt, size=12.5, lh=8.0, align="J", markdown=True, after=3.0,
         font="Vazir", style="", color=INK):
    pdf.set_font(font, style, size)
    pdf.set_text_color(*color)
    reset_x(pdf)
    pdf.multi_cell(TEXT_W, lh, txt, align=align, markdown=markdown)
    reset_x(pdf)
    pdf.ln(after)


def bullet(pdf, txt):
    # RTL list: bullet sits in a right-hand gutter, text indented from the right
    ensure_space(pdf, 10)
    y0 = pdf.get_y()
    pdf.set_font("Vazir", "", 12.5)
    pdf.set_text_color(*INK)
    pdf.set_xy(LEFT, y0)
    pdf.multi_cell(TEXT_W - 6, 8.0, txt, align="R", markdown=True)
    bottom_y = pdf.get_y()
    pdf.set_xy(LEFT + TEXT_W - 6, y0)
    pdf.set_font("Vazir", "", 12.5)
    pdf.cell(6, 8.0, "•", align="C")
    pdf.set_xy(LEFT, bottom_y)
    pdf.ln(1.5)


def h1_title(pdf, txt):
    pdf.ln(14)
    pdf.set_font("Nastaliq", "", 30)
    pdf.set_text_color(*TEAL)
    reset_x(pdf)
    pdf.multi_cell(TEXT_W, 17, txt, align="C")
    # gold ornament line
    y = pdf.get_y() + 4
    pdf.set_fill_color(*GOLD)
    pdf.rect(LEFT + 50, y, 70, 0.9, style="F")
    pdf.set_xy(LEFT, y + 5)
    pdf.set_font("Vazir", "B", 14)
    pdf.set_text_color(*TEAL)
    pdf.multi_cell(TEXT_W, 9, "فلسفه دوازدهم • مثال‌های تحلیلی همه درس‌ها", align="C")
    reset_x(pdf)
    pdf.ln(6)


def h2(pdf, txt):
    ensure_space(pdf, 30)
    pdf.ln(5)
    pdf.set_font("Nastaliq", "", 21)
    pdf.set_text_color(*TEAL)
    reset_x(pdf)
    pdf.multi_cell(TEXT_W, 12.5, txt, align="R")
    y = pdf.get_y() + 2.5
    pdf.set_draw_color(*GOLD)
    pdf.set_line_width(0.5)
    pdf.line(LEFT, y, LEFT + TEXT_W, y)
    pdf.set_xy(LEFT, y)
    pdf.ln(4)


def h3(pdf, txt):
    ensure_space(pdf, 18)
    pdf.ln(3)
    pdf.set_font("Vazir", "B", 14.5)
    pdf.set_text_color(*TEAL)
    reset_x(pdf)
    pdf.multi_cell(TEXT_W, 9, txt, align="R")
    reset_x(pdf)
    pdf.ln(2)


def blockquote(pdf, txt):
    w = TEXT_W - 6
    x = LEFT
    pdf.set_font("VazirM", "", 11.5)
    h = height_of(pdf, w - 6, 7.5, txt, markdown=True) + 11
    ensure_space(pdf, h + 4)
    y = pdf.get_y()
    pdf.set_fill_color(247, 244, 237)
    pdf.set_draw_color(219, 212, 194)
    pdf.rect(x, y, w, h, style="DF")
    pdf.set_xy(x + 3, y + 3)
    pdf.set_text_color(80, 72, 58)
    pdf.multi_cell(w - 6, 7.5, txt.replace("**", ""), align="R")
    pdf.set_xy(LEFT, y + h)
    pdf.ln(4)


def hr(pdf):
    ensure_space(pdf, 12)
    pdf.ln(2)
    y = pdf.get_y()
    pdf.set_fill_color(*GOLD)
    pdf.rect(LEFT + 60, y, 50, 0.7, style="F")
    pdf.set_xy(LEFT, y)
    pdf.ln(5)


def draw_row(pdf, row, widths, is_header, alt):
    lh = 6.2
    heights = []
    for txt, w in zip(row, widths):
        pdf.set_font("Vazir", "B" if is_header else "", 10.5)
        heights.append(height_of(pdf, w - 3, lh, txt, markdown=False))
    rh = max(heights) + 3
    if pdf.get_y() + rh > BREAK_Y:
        pdf.add_page()
    y0 = pdf.get_y()
    x0 = LEFT
    if is_header:
        fill = TEAL
    elif alt:
        fill = (238, 244, 243)
    else:
        fill = None
    pdf.set_draw_color(175, 188, 185)
    for txt, w in zip(row, widths):
        if fill:
            pdf.set_fill_color(*fill)
            pdf.rect(x0, y0, w, rh, style="DF")
        else:
            pdf.rect(x0, y0, w, rh, style="D")
        pdf.set_xy(x0 + 1.5, y0 + 1.5)
        pdf.set_font("Vazir", "B" if is_header else "", 10.5)
        pdf.set_text_color(255, 255, 255) if is_header else pdf.set_text_color(*INK)
        pdf.multi_cell(w - 3, lh, txt, align="R", markdown=False)
        x0 += w
    pdf.set_xy(LEFT, y0 + rh)


def table(pdf, rows):
    ncol = len(rows[0])
    if ncol == 4:
        widths = [24, 48, 58, 40]
    elif ncol == 3:
        widths = [44, 64, 62]
    else:
        widths = [TEXT_W / ncol] * ncol
    ensure_space(pdf, 35)
    header = rows[0]
    for i, row in enumerate(rows):
        if pdf.get_y() + 12 > BREAK_Y and i > 0:
            pdf.add_page()
            draw_row(pdf, header, widths, True, False)
        draw_row(pdf, row, widths, i == 0, i % 2 == 0)
    pdf.ln(3)


def is_table_sep(cells):
    return all(re.fullmatch(r":?-{3,}:?", c.strip()) for c in cells if c.strip())


def build():
    pdf = make_pdf()
    lines = open(MD_PATH, encoding="utf-8").read().splitlines()
    i = 0
    first_title = True
    n = len(lines)
    while i < n:
        line = lines[i].rstrip()
        stripped = line.strip()
        if not stripped:
            i += 1
            continue
        if stripped.startswith("|"):
            rows = []
            while i < n and lines[i].strip().startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not is_table_sep(cells):
                    rows.append(cells)
                i += 1
            if rows:
                table(pdf, rows)
            continue
        if line.startswith("# "):
            txt = line[2:].strip()
            if first_title:
                h1_title(pdf, txt)
                first_title = False
            else:
                h2(pdf, txt)
            i += 1
            continue
        if line.startswith("## "):
            h2(pdf, line[3:].strip())
            i += 1
            continue
        if line.startswith("### "):
            h3(pdf, line[4:].strip())
            i += 1
            continue
        if stripped == "---":
            hr(pdf)
            i += 1
            continue
        if stripped.startswith(">"):
            buf = []
            while i < n and lines[i].strip().startswith(">"):
                buf.append(lines[i].strip().lstrip(">").strip())
                i += 1
            blockquote(pdf, " ".join(buf))
            continue
        if stripped.startswith("- "):
            items = []
            while i < n and lines[i].strip().startswith("- "):
                items.append(lines[i].strip()[2:].strip())
                i += 1
            for it in items:
                ensure_space(pdf, 12)
                bullet(pdf, it)
            pdf.ln(1.5)
            continue
        # paragraph: collect until blank or special line
        buf = [stripped]
        i += 1
        while i < n:
            nxt = lines[i].strip()
            if not nxt or nxt.startswith(("#", "|", ">", "- ")) or nxt == "---":
                break
            buf.append(nxt)
            i += 1
        para(pdf, " ".join(buf))

    pdf.output(OUT_PATH)
    print(f"PDF written: {OUT_PATH} pages={pdf.pages_count}")


if __name__ == "__main__":
    build()
