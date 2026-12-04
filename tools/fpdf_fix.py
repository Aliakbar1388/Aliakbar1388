"""
اصلاح باگ fpdf2 در رسم متن دارای اعراب (Arabic diacritics).

در fpdf2 (نسخهٔ 2.9.0) تابع TextFragment.render_with_text_shaping پس از رسم گلیفی
که x/y_offset دارد (مثل حرکات)، ماتریس متن را به مکان اصلی برنمی‌گرداند؛ در نتیجه
حروف بعدی به اندازهٔ همان جابه‌جایی منحرف می‌شوند و اعراب روی متن پراکنده می‌شود.

این ماژول نسخهٔ اصلاح‌شده را جایگزین می‌کند. کافی است یک بار import شود.
"""

from fpdf.line_break import Fragment as TextFragment
from fpdf.fonts import TTFFont


def _render_with_text_shaping(self, pos_x, pos_y, h, word_spacing):
    assert isinstance(self.font, TTFFont)
    ret = ""
    text = ""
    space_mapped_code = self.font.subset.pick(ord(" "))

    def adjust_pos(pos: float) -> float:
        return (
            pos
            * self.font.scale
            * self.font_size_pt
            * (self.font_stretching / 100)
            / 1000
            / self.k
        )

    char_spacing = self.char_spacing * (self.font_stretching / 100) / self.k

    def flush():
        nonlocal ret, text
        if text:
            ret += f"({text}) Tj "
            text = ""

    def move_to(x, y):
        nonlocal ret
        ret += f"1 0 0 1 {x * self.k:.2f} {(h - y) * self.k:.2f} Tm "

    for ti in self.font.shape_text(
        self.string, self.font_size_pt, self.text_shaping_parameters
    ):
        if ti["mapped_char"] is None:
            continue
        char = self.font.escape_text(chr(ti["mapped_char"]))
        has_offset = ti["x_offset"] != 0 or ti["y_offset"] != 0

        if has_offset:
            flush()
            move_to(pos_x + adjust_pos(ti["x_offset"]),
                    pos_y - adjust_pos(ti["y_offset"]))
            text = char
            flush()
            pos_x += adjust_pos(ti["x_advance"]) + char_spacing
            pos_y += adjust_pos(ti["y_advance"])
            # بازگرداندن ماتریس به مکان مبنا (رفع باگ)
            move_to(pos_x, pos_y)
            continue

        text += char
        pos_x += adjust_pos(ti["x_advance"]) + char_spacing
        pos_y += adjust_pos(ti["y_advance"])

        if word_spacing and ti["mapped_char"] == space_mapped_code:
            pos_x += word_spacing

        if ti["force_positioning"] or (
            word_spacing and ti["mapped_char"] == space_mapped_code
        ):
            flush()
            move_to(pos_x, pos_y)

    flush()
    return ret


def apply_patch():
    TextFragment.render_with_text_shaping = _render_with_text_shaping


apply_patch()
