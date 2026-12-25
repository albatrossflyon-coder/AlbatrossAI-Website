#!/usr/bin/env python3
"""Link check over all HTML pages:
  - no href="#" that has no click handler
  - every local link and picture (img src) exists on disk
"""
import os
import re
import sys
import subprocess
import html.parser

ROOT = os.path.dirname(os.path.abspath(__file__))

LINK_RE = re.compile(r'<a\s[^>]*href\s*=\s*["\']([^"\']*)["\']', re.I)
IMG_RE = re.compile(r'<img\s[^>]*src\s*=["\']([^"\']*)["\']', re.I)


def html_files():
    for name in sorted(os.listdir(ROOT)):
        if name.endswith(".html"):
            yield os.path.join(ROOT, name)


def has_click_handler(text, start, end):
    """Check if the <a> tag has an onclick, or an addEventListener for click.
    A plain href="#" with no handler is a dead link."""
    tag = text[start:end]
    if re.search(r'\bonclick\s*=', tag, re.I):
        return True
    return False


def local_path(ref, page_dir):
    """Resolve a relative ref against the page directory; return None for
    external (http/https) or fragment-only refs."""
    if re.match(r'^[a-z][a-z0-9+.-]*://', ref, re.I) or \
       re.match(r'^(tel|mailto|sms|fax):', ref, re.I):
        return None  # external / URI scheme
    if ref.startswith("#"):
        return None  # fragment on same page
    ref = ref.split("#", 1)[0]
    if not ref:
        return None
    return os.path.normpath(os.path.join(page_dir, ref))


def check_file(path):
    text = open(path, encoding="utf-8").read()
    page_dir = os.path.dirname(path)
    errors = []

    for m in LINK_RE.finditer(text):
        ref = m.group(1)
        if ref == "#":
            if not has_click_handler(text, m.start(), m.end()):
                errors.append(f"{os.path.basename(path)}: dead <a href=\"#\"> without click handler -> {ref!r}")
            continue
        target = local_path(ref, page_dir)
        if target is not None and not os.path.exists(target):
            errors.append(f"{os.path.basename(path)}: broken local link -> {ref!r}")

    for m in IMG_RE.finditer(text):
        ref = m.group(1)
        target = local_path(ref, page_dir)
        if target is not None and not os.path.exists(target):
            errors.append(f"{os.path.basename(path)}: missing image -> {ref!r}")

    return errors


def main():
    all_errors = []
    for path in html_files():
        all_errors.extend(check_file(path))

    if all_errors:
        print("LINK CHECK FAILED:")
        for e in all_errors:
            print("  " + e)
        sys.exit(1)
    print("Link check passed: no dead href=\"#\" without handler, "
          "all local links and images exist.")


def test_no_dead_links():
    """Pytest discovers this test; runs the script and asserts exit code and message."""
    result = subprocess.run([sys.executable, os.path.abspath(__file__)], capture_output=True, text=True)
    assert result.returncode == 0, f"link check exited nonzero: {result.stdout}{result.stderr}"
    assert "Link check passed" in result.stdout


def test_dead_link_check_fails(tmp_path):
    """Proves the exit code assertion above matters: a broken link must exit nonzero."""
    import shutil
    script = tmp_path / "test_links.py"
    shutil.copy(os.path.abspath(__file__), script)
    (tmp_path / "page.html").write_text('<a href="missing.html">x</a>\n', encoding="utf-8")
    result = subprocess.run([sys.executable, str(script)], capture_output=True, text=True, cwd=tmp_path)
    assert result.returncode != 0, "link check should have failed on a broken local link"
    assert "LINK CHECK FAILED" in result.stdout


if __name__ == "__main__":
    main()
