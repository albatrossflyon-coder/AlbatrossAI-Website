"""Every page leads to the free tools, and nothing empty or dead is left behind."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGES = sorted(ROOT.glob("*.html"))


def test_every_page_links_to_the_tools_once_per_list():
    for page in PAGES:
        html = page.read_text(encoding="utf-8")
        if page.name != "tools.html":
            assert 'href="tools.html"' in html, page.name
        for block in re.findall(r"<ul.*?</ul>", html, re.S):
            assert block.count('href="tools.html"') == ("nav-links" in block and page.name != "tools.html"), page.name


def test_no_empty_ad_boxes_and_no_dead_form_code():
    for f in [*PAGES, ROOT / "css/style.css"]:
        assert "ad-slot" not in f.read_text(encoding="utf-8"), f.name
    assert "contact-form" not in (ROOT / "js/main.js").read_text(encoding="utf-8")
