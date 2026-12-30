"""Proof for the free universe offer page (card 5768)."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "free-universe.html"

FORBIDDEN = ["locally", "upload", "guarantee"]

def read_page():
    assert PAGE.is_file(), "free-universe.html is missing"
    return PAGE.read_text(encoding="utf-8")

def test_page_exists_and_is_noindex():
    html = read_page()
    assert re.search(r'<meta\s+name=["\']robots["\']\s+content=["\'][^"\']*noindex', html, re.I), 'must carry noindex'

def test_page_is_not_linked_from_another_page():
    for path in ROOT.glob("*.html"):
        if path.name == "free-universe.html":
            continue
        text = path.read_text(encoding="utf-8", errors="replace")
        assert "free-universe.html" not in text

def test_page_is_not_in_sitemap():
    sitemap = (ROOT / "sitemap.xml").read_text(encoding="utf-8")
    assert "free-universe.html" not in sitemap

def test_forbidden_words_are_absent():
    html = read_page().lower()
    for word in FORBIDDEN:
        assert word not in html, f"must not contain: {word}"

def test_plain_headline_and_two_sentences():
    html = read_page()
    assert re.search(r'<h1[^>]*>Free Universe</h1>', html), "missing headline"
    m = re.search(r'<p[^>]*>.*?</p>', html, re.S)
    assert m, "missing paragraph in hero"
    sentences = re.findall(r'[A-Z][^.!?]*[.!?]', m.group(0))
    assert len(sentences) >= 2, f"expected at least 2 sentences in hero paragraph, got {len(sentences)}"

def test_what_you_get_has_three_parts():
    html = read_page()
    for step in ["We set it up with you", "We show you how to use it", "We leave you the written steps"]:
        assert step in html, f"missing: {step}"

def test_what_it_is_not():
    html = read_page()
    assert "no unlimited use" in html.lower()
    assert "best" not in html.lower(), "must not contain best"
    assert "guaranteed" not in html.lower(), "must not contain guaranteed"

def test_what_you_need():
    html = read_page()
    assert "computer" in html.lower()
    assert "email" in html.lower() or "address" in html.lower()
    assert "hour" in html.lower()

def test_five_questions():
    html = read_page()
    q = [
        "It puts free AI models behind one address on your own computer",
        "You make your own free accounts and choose the providers yourself",
        "Your keys stay on your computer",
        "When one provider is used up for the day, the next one you picked answers",
        "Python 3.10 or newer",
    ]
    for qq in q:
        assert qq in html, f"missing: {qq}"

def test_provider_sentence():
    html = read_page()
    expected = 'It knows Cloudflare Workers AI, Cohere, Google Gemini, Groq, Kilo, OpenRouter and Z.ai.'
    assert expected in html
    assert "we do not belong to any of them" in html.lower()

def test_button_opens_email():
    html = read_page()
    assert "albatrossaionline@gmail.com" in html
    assert "subject=Free%20Universe%20setup" in html
    assert re.search(r'href=["\']mailto:', html, re.I)

def test_no_dollar_sign():
    assert "$" not in read_page()

def test_no_em_dash():
    assert "\u2014" not in read_page()

def test_ask_for_price():
    html = read_page()
    assert "Ask for the price" in html
    # nav-cta is hidden on phones, the button must not be
    assert 'class="btn-primary" href="mailto:' in html
    assert "nav-cta" not in html
