"""sitemap.xml <-> robots.txt <-> pages consistency test."""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOMAIN = "https://albatrossai.online"


def parse_sitemap():
    sitemap_path = ROOT / "sitemap.xml"
    text = sitemap_path.read_text()
    # Extract <loc> values using regex (no XML parser needed)
    urls = re.findall(r"<loc>\s*(.*?)\s*</loc>", text)
    seen = set(urls)
    return urls, seen


NOINDEX_RE = re.compile(
    r'<meta\s+name=["\']robots["\']\s+content=["\'][^"\']*noindex',
    re.IGNORECASE,
)


def is_noindex(path):
    text = path.read_text(encoding="utf-8", errors="replace")
    return bool(NOINDEX_RE.search(text))


def html_page_paths():
    """Pages a search engine may index. noindex pages must stay out of the sitemap."""
    return {p.name for p in ROOT.glob("*.html") if not is_noindex(p)}


def sitemap_to_page_paths(locs):
    paths = set()
    for loc in locs:
        if not loc.startswith(DOMAIN + "/"):
            raise AssertionError(
                f"unexpected URL outside {DOMAIN}: {loc}"
            )
        rel = loc[len(DOMAIN + "/"):]
        paths.add(rel or "index.html")
    return paths


def test_html_pages_in_sitemap():
    urls, _ = parse_sitemap()
    pages = html_page_paths()
    listed = sitemap_to_page_paths(urls)
    missing = pages - listed
    assert not missing, f"html pages missing from sitemap.xml: {sorted(missing)}"


def test_sitemap_lists_only_existing_pages():
    urls, _ = parse_sitemap()
    pages = html_page_paths()
    listed = sitemap_to_page_paths(urls)
    ghosts = listed - pages
    assert not ghosts, f"sitemap lists nonexistent pages: {sorted(ghosts)}"


def test_no_duplicate_entries():
    urls, seen = parse_sitemap()
    assert len(urls) == len(seen), "sitemap.xml lists the same URL more than once"


def test_noindex_pages_not_in_sitemap():
    urls, _ = parse_sitemap()
    listed = sitemap_to_page_paths(urls)
    hidden = {p.name for p in ROOT.glob("*.html") if is_noindex(p)}
    overlap = listed & hidden
    assert not overlap, f"noindex pages listed in sitemap.xml: {sorted(overlap)}"


def test_robots_points_at_sitemap():
    robots = (ROOT / "robots.txt").read_text()
    m = re.search(r"^Sitemap:\s*(\S+)$", robots, re.MULTILINE)
    assert m, "robots.txt has no Sitemap: line"
    assert m.group(1) == f"{DOMAIN}/sitemap.xml", (
        f"robots.txt Sitemap is {m.group(1)}"
    )


def main():
    tests = [
        test_html_pages_in_sitemap,
        test_sitemap_lists_only_existing_pages,
        test_no_duplicate_entries,
        test_noindex_pages_not_in_sitemap,
        test_robots_points_at_sitemap,
    ]
    failed = 0
    for t in tests:
        try:
            t()
            print(f"PASS {t.__name__}")
        except AssertionError as e:
            failed += 1
            print(f"FAIL {t.__name__}: {e}")
    print(f"{len(tests) - failed}/{len(tests)} passed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
