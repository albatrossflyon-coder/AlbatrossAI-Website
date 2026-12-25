"""The checkup request form: hidden from search, asks for permission, never for a key."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HTML = (ROOT / "security-checkup-request.html").read_text(encoding="utf-8")


def test_not_public_yet():
    assert 'name="robots" content="noindex"' in HTML
    for page in ("index.html", "tools.html"):
        assert "security-checkup" not in (ROOT / page).read_text(encoding="utf-8")


def test_permission_is_a_must_and_no_secret_is_asked_for():
    assert re.search(r'<input id="mine" type="checkbox" required', HTML)
    assert "Never send a password or a key" in HTML
    assert 'type="password"' not in HTML


def test_every_field_has_a_label():
    for name in re.findall(r'<(?:input|textarea) id="([a-z]+)"(?! type="checkbox")', HTML):
        assert f'<label for="{name}"' in HTML, name


def test_the_text_is_safe_in_the_mail_link():
    assert "encodeURIComponent(text)" in HTML
    assert ".innerHTML" not in HTML
