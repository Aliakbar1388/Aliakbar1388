"""
سازندهٔ تحقیق با فهرست مطالبِ دقیق (دو‌مرحله‌ای).

روش کار:
    مرحلهٔ ۱ (آزمایشی): جلد + صفحات خالیِ فهرست + متن اصلی  → شمارهٔ صفحهٔ سرفصل‌ها ثبت می‌شود
    مرحلهٔ ۲ (نهایی):   همان ساختار، ولی فهرست واقعی در صفحات رزروشده رسم می‌شود

چون در هر دو مرحله تعداد صفحات فهرست یکسان است، شماره‌های صفحه دقیقاً منطبق می‌مانند.
"""

from __future__ import annotations

from typing import Callable

from tools.fa_pdf import FarsiReport


def _make_doc(title: str, subtitle: str, cover_info: dict | None) -> FarsiReport:
    doc = FarsiReport(title, subtitle)
    doc.cover(**(cover_info or {}))
    return doc


def _write_body(doc: FarsiReport, write_body: Callable[[FarsiReport], None],
                sources: list[str] | None, sources_intro: str) -> None:
    doc.add_page()
    write_body(doc)
    if sources:
        doc.sources(sources, sources_intro)


def _toc_pages_needed(entries: list, per_page: float = 17.0) -> int:
    """
    برآورد تعداد صفحات فهرست.
    صفحهٔ اول فهرست، عنوان و ستون تزئینی دارد و ظرفیت کمتری می‌گیرد؛
    بنابراین برای صفحهٔ اول ۱۴ سطر و برای صفحات بعد ۱۹ سطر در نظر گرفته می‌شود.
    """
    if not entries:
        return 0
    total = len(entries)
    if total <= 14:
        return 1
    rest = total - 14
    return 1 + int(-(-rest // 19))


def build_report(
    *,
    out_path: str,
    title: str,
    subtitle: str = "",
    cover_info: dict | None = None,
    write_body: Callable[[FarsiReport], None],
    sources: list[str] | None = None,
    sources_intro: str = "",
    toc: bool = True,
) -> FarsiReport:
    """ساخت تحقیق و ذخیرهٔ PDF"""

    n_toc = 1 if toc else 0
    entries: list[tuple[int, str, int]] = []

    # ---------- مرحلهٔ ۱ ----------
    for _ in range(4):
        probe = _make_doc(title, subtitle, cover_info)
        for _ in range(n_toc):
            probe.add_page()
            probe._skip_footer.add(probe.page_no())
        probe.toc_entries = []
        _write_body(probe, write_body, sources, sources_intro)
        entries = list(probe.toc_entries)
        need = _toc_pages_needed(entries) if toc else 0
        if need <= n_toc:
            break
        n_toc = need

    # ---------- مرحلهٔ ۲ (نهایی) ----------
    doc = _make_doc(title, subtitle, cover_info)
    # صفحات فهرست بدون سرصفحه و پاصفحه رزرو می‌شوند
    doc.suppress_running_heads = True
    for _ in range(n_toc):
        doc.add_page()
        doc._skip_footer.add(doc.page_no())
    doc.suppress_running_heads = False

    if toc and entries:
        doc.toc_entries = entries
        # ثبت بازهٔ صفحات فهرست تا سرصفحه و پاصفحه در آن‌ها نمایش داده نشود
        first_toc = doc.page_no() - n_toc + 1
        last_reserved = doc.page_no()
        doc.toc_page_range = (first_toc, last_reserved)
        # فهرست را روی همان صفحات رزروشده رسم می‌کنیم
        doc._render_toc_on_reserved_pages(n_toc)

    doc.toc_entries = []
    doc._section_no = 0
    _write_body(doc, write_body, sources, sources_intro)

    doc.output(out_path)
    return doc
