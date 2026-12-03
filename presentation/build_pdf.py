"""Build the presentation PDF and speaker notes from deck.html.

Usage (from the repository root):
    python presentation/build_pdf.py

Writes:
    presentation/CIB-Rank.pdf        one 1920×1080 page per slide
    presentation/speaker-notes.md    the <aside> notes of each slide

Needs Google Chrome or Chromium on the PATH. Fonts load from Google Fonts,
so build with a network connection (offline, Chrome falls back to Arial).
"""

from __future__ import annotations

import html.parser
import pathlib
import shutil
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
DECK = HERE / "deck.html"
PDF = HERE / "CIB-Rank.pdf"
NOTES = HERE / "speaker-notes.md"
BROWSERS = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]


class _NotesParser(html.parser.HTMLParser):
    """Collects (slide title, notes) pairs from <section>, <h1>/<h2> and <aside>."""

    def __init__(self) -> None:
        super().__init__()
        self.slides: list[dict] = []
        self._in = None

    def handle_starttag(self, tag, attrs):
        if tag == "section":
            self.slides.append({"title": "", "notes": ""})
        elif tag in ("h1", "h2", "aside") and self.slides:
            self._in = tag

    def handle_endtag(self, tag):
        if tag == self._in:
            self._in = None

    def handle_data(self, data):
        if not self._in:
            return
        slide = self.slides[-1]
        if self._in == "aside":
            slide["notes"] += data
        elif not slide["title"] or self._in == "h2":
            slide["title"] = (slide["title"] + data) if self._in == "h1" else data


def write_notes() -> int:
    parser = _NotesParser()
    parser.feed(DECK.read_text(encoding="utf-8"))
    lines = ["# CIB-Rank: speaker notes", "",
             "Generated from `presentation/deck.html` by `build_pdf.py`.", ""]
    for number, slide in enumerate(parser.slides, start=1):
        lines += [f"## {number}. {slide['title'].strip()}", "", " ".join(slide["notes"].split()), ""]
    NOTES.write_text("\n".join(lines), encoding="utf-8")
    return len(parser.slides)


def build_pdf() -> None:
    browser = next((b for b in BROWSERS if shutil.which(b)), None)
    if browser is None:
        sys.exit("Chrome or Chromium not found on PATH.")
    subprocess.run([
        browser, "--headless=new", "--disable-gpu", "--no-sandbox",
        "--no-pdf-header-footer", "--print-to-pdf-no-header",
        "--virtual-time-budget=10000",
        f"--print-to-pdf={PDF}", DECK.as_uri(),
    ], check=True, capture_output=True)


if __name__ == "__main__":
    slides = write_notes()
    build_pdf()
    print(f"Wrote {PDF.relative_to(HERE.parent)} ({slides} slides) "
          f"and {NOTES.relative_to(HERE.parent)}")
