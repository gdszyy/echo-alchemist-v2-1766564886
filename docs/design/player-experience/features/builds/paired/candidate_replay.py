"""Replay the archived 176 Chromium cases on the local worktree, with no server."""
import argparse
from collections import Counter, defaultdict
import gzip
import hashlib
import json
import mimetypes
from pathlib import Path
import statistics
import subprocess
from urllib.parse import unquote, urlparse

from playwright.sync_api import sync_playwright

ARCHIVE = Path(__file__).resolve().parent
OUT = ARCHIVE / "candidate"
OUT.mkdir(exist_ok=True)
ROOT = Path(r"C:/Users/Administrator/.codex/worktrees/feature-builds/echo-alchemist-v2-1766564886")
BASELINE = "290bb04"
SUITES = ("base", "runewords", "counterplay")
FIELDS = ("initial", "final", "damage", "netHpRemoved", "healing", "hits",
          "enemyTurns", "freezeTurns", "fired", "kills", "breached", "gameOver",
          "playerShield", "budget", "runeActivation", "recipe", "shotRows")


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def write(name, payload):
    (OUT / name).write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
                            encoding="utf8")


def key(row):
    return tuple(row[field] for field in ("suite", "scenario", "seed", "build"))


def route_local(route):
    path = unquote(urlparse(route.request.url).path).lstrip("/") or "index.html"
    target = (ROOT / path).resolve()
    if not target.is_relative_to(ROOT) or not target.is_file():
        route.fulfill(status=404, body="")
        return
    content_type = ("text/javascript" if target.suffix in (".js", ".mjs")
                    else mimetypes.guess_type(str(target))[0] or "application/octet-stream")
    route.fulfill(path=str(target), content_type=content_type)


def validate(rows):
    pairs = defaultdict(list)
    assert len(rows) == len({key(row) for row in rows}) == 176
    for row in rows:
        assert row["fired"] > 0 and row["hits"] > 0 and row["damage"] > 0
        assert row["ticks"] > 0 and row["enemyTurns"] <= row["budget"]["turnCap"]
        assert all(s["ammoAfter"] < s["ammoBefore"] for s in row["shotRows"])
        pairs[key(row)[:3]].append(row)
    for (suite, *_), pair in pairs.items():
        assert len(pair) == (3 if suite == "base" else 2)
        assert all(r["initial"] == pair[0]["initial"] and r["budget"] == pair[0]["budget"]
                   for r in pair)
        if suite == "runewords":
            for row in pair:
                activation = row["runeActivation"]
                assert len(activation["words"]) == 1 and activation["words"][0]["level"] == 1
                assert activation["slots"] == 3 and activation["runeShopCost"] == 116
    return len(pairs)


def summarize(rows):
    groups = defaultdict(list)
    for row in rows:
        groups[(row["suite"], row["scenario"], row["build"])].append(row)
    return [
        {"suite": suite, "scenario": scenario, "build": build, "n": len(samples),
         **{field + "Mean": round(statistics.mean(r[field] for r in samples), 3)
            for field in ("damage", "netHpRemoved", "healing", "kills", "enemyTurns")},
         **{field + "Count": sum(r[field] for r in samples)
            for field in ("breached", "gameOver", "freezeTurns")}}
        for (suite, scenario, build), samples in groups.items()
    ]


def source_hashes():
    return {str(p.relative_to(ROOT)): hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted((ROOT / "src").rglob("*")) if p.is_file()}


def main():
    global ROOT, OUT
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--chrome", help="Path to an installed Chrome binary. Defaults to Playwright Chromium.")
    args = parser.parse_args()
    ROOT = args.root.resolve()
    OUT = args.out.resolve()
    OUT.mkdir(parents=True, exist_ok=True)
    before = git("rev-parse", "HEAD")
    hashes = source_hashes()
    assert subprocess.run(["git", "merge-base", "--is-ancestor", BASELINE, before], cwd=ROOT).returncode == 0
    source_status = git("status", "--short", "--", "src", "index.html")
    old_path = ARCHIVE / "balance" / "valid_samples.json.gz"
    original = json.loads(gzip.decompress(old_path.read_bytes()))
    probe_path = ARCHIVE / "balance" / "probe.js"
    rows = []
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, executable_path=args.chrome)
        browser_version = browser.version
        for suite in SUITES:
            context = browser.new_context(viewport={"width": 1280, "height": 900},
                                          service_workers="block")
            page = context.new_page()
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.route("http://balance.test/**", route_local)
            page.route("https://**/*", lambda route: route.abort())
            page.goto("http://balance.test/?art=pixel&nosw", wait_until="domcontentloaded")
            page.wait_for_function("window.game?.enemyWidth>0")
            page.evaluate("requestAnimationFrame=()=>0")
            page.wait_for_timeout(100)
            page.evaluate(probe_path.read_text("utf8"))
            for old in original:
                if old["suite"] != suite:
                    continue
                params = {field: old[field] for field in ("scenario", "seed", "build")}
                row = page.evaluate("params=>window.runBalance(params)", params)
                row["suite"] = suite
                row["netHpRemoved"] = round(sum(e["hp"] for e in row["initial"]) -
                                            sum(max(0, e["hp"]) for e in row["final"]), 6)
                rows.append(row)
            print(f"{suite}: {sum(row['suite'] == suite for row in rows)}", flush=True)
            if suite == "counterplay":
                write("replay-supply.json", page.evaluate("()=>window.sampleSupply()"))
            context.close()
        browser.close()
    write("replay-176.json", rows)
    pair_count = validate(rows)
    assert before == git("rev-parse", "HEAD")
    assert hashes == source_hashes(), "candidate source changed during run"
    source_status = git("status", "--short", "--", "src", "index.html")
    prior = {key(row): row for row in original}
    differences = [{"case": key(row),
                    "fields": [field for field in FIELDS if prior[key(row)].get(field) != row.get(field)]}
                   for row in rows]
    differences = [row for row in differences if row["fields"]]
    write("replay-summary.json", {
        "head": before, "sourceSHA256": hashes, "candidateSourceStatus": source_status, "browser": browser_version, "pageErrors": errors,
        "releaseToReplayChangedFiles": git("diff", "--name-only", "17b5956", before,
                                           "--", "src", "index.html").splitlines(),
        "sampleCount": len(rows), "pairCount": pair_count, "summaries": summarize(rows),
        "historicalFieldDifferences": differences,
        "historicalFieldDifferenceCounts": dict(Counter(field for row in differences
                                                         for field in row["fields"])),
    })
    print(f"{len(rows)} samples, {pair_count} matched groups, {len(differences)} historic differences, "
          f"{len(errors)} page errors", flush=True)


if __name__ == "__main__":
    main()
