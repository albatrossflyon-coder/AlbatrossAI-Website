"""Proof for the security checkup offer page (card 1603).

The page must stay hidden, must not promise a delivery we do not have,
and must send the visitor to the request page.
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "security-checkup.html"
REQUEST_PAGE = ROOT / "security-checkup-request.html"
FORBIDDEN = ["locally", "upload", "guarantee", "free"]


def read_page():
    assert PAGE.is_file(), "security-checkup.html is missing"
    return PAGE.read_text(encoding="utf-8")


def test_page_exists_and_is_noindex():
    html = read_page()
    assert re.search(
        r'<meta\s+name=["\']robots["\']\s+content=["\'][^"\']*noindex',
        html,
        re.I,
    ), 'security-checkup.html must carry <meta name="robots" content="noindex">'


def test_page_is_not_linked_from_another_page():
    for path in ROOT.glob("*.html"):
        if path.name == "security-checkup.html":
            continue
        text = path.read_text(encoding="utf-8", errors="replace")
        assert "security-checkup.html" not in text, (
            f"{path.name} links to security-checkup.html"
        )


def test_page_is_not_in_sitemap():
    sitemap = (ROOT / "sitemap.xml").read_text(encoding="utf-8")
    assert "security-checkup.html" not in sitemap, (
        "security-checkup.html must stay out of sitemap.xml"
    )


def test_forbidden_words_are_absent():
    html = read_page().lower()
    for word in FORBIDDEN:
        assert word not in html, f"security-checkup.html must not contain: {word}"


def test_four_steps_are_the_approved_copy():
    html = read_page()
    steps = [
        "You send a link to the code or the files and say it is yours.",
        "We run the checkup and a person reads every finding.",
        "You get the report in plain words within the time we agree.",
        "You fix the findings, and we check once more.",
    ]
    for step in steps:
        assert step in html, f"missing approved step: {step}"


def test_permission_line_and_not_covered():
    html = read_page()
    assert "We only check code you own" in html, "missing permission line"
    assert re.search(r"not covered", html, re.I), "missing Not Covered section"
    assert re.search(r"running site", html, re.I), "Not Covered must mention a live site"
    assert re.search(r"cloud", html, re.I), "Not Covered must mention cloud setup"


def test_price_and_cta():
    html = read_page()
    assert "PRICE NOT SET" not in html
    assert "Ask for a price" in html
    cta = re.search(
        r'<a\b[^>]*class=["\'][^"\']*nav-cta[^"\']*["\'][^>]*>', html, re.I
    )
    assert cta, "missing nav CTA"
    href = re.search(r'href=["\']([^"\']+)["\']', cta.group(0), re.I)
    assert href and href.group(1) == "security-checkup-request.html", (
        "CTA must go to security-checkup-request.html"
    )
    assert REQUEST_PAGE.is_file(), "security-checkup-request.html is missing"


def test_no_inline_style_and_clean_social_urls():
    html = read_page()
    assert not re.search(r"\bstyle\s*=", html, re.I), (
        "inline style should live in css/style.css"
    )
    for url in re.findall(
        r'(?:og:image|twitter:image)["\']\s+content=["\']([^"\']+)', html, re.I
    ):
        assert " " not in url, f"social image URL has spaces: {url}"


def test_mobile_width():
    html = read_page()
    assert re.search(r'<meta\s+name=["\']viewport["\']', html, re.I), (
        "missing viewport meta"
    )
    for value in re.findall(r"(?:min-)?width\s*:\s*(\d+)px", html, re.I):
        assert int(value) <= 375, f"fixed width over 375: {value}px"
    for value in re.findall(r'\bwidth=["\']?(\d+)', html, re.I):
        assert int(value) <= 375, f"fixed width over 375: {value}"


def test_no_em_dash():
    for name in ("security-checkup.html", "security-checkup-request.html"):
        path = ROOT / name
        assert path.is_file(), f"{name} is missing"
        assert "\u2014" not in path.read_text(encoding="utf-8"), (
            f"{name} contains an em-dash"
        )
