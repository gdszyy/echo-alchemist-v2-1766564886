"""Serve the exact shop candidates over the integrated source while preserving each original test's CLI."""
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import subprocess
import sys
from urllib.parse import urlsplit
from playwright.sync_api import Browser, BrowserContext
import gpu_chrome

here=Path(__file__).resolve().parent
source=Path(sys.argv[1]).resolve()
entry=Path(sys.argv[2]).resolve()
receipt=Path(os.environ["ECHO_GPU_RECEIPT"])
evidence=receipt.with_name(receipt.stem+"-input.json")
root=Path(sys.argv[sys.argv.index("--root")+1]).resolve()
observed_files=["src/ui/shop.js","src/ui_system.js","index.html","src/styles/bitmap_ui.css",
    "src/game_system.js","src/ui/game_over.js","tests/gpu_chrome.py","tests/chrome_gpu_probe.js",
    "docs/design/player-experience/features/commerce/evidence/review/browser_probes.py",
    "docs/design/player-experience/features/commerce/evidence/browser/commerce_browser.py"]
def report_inputs():
    git=lambda *cmd:subprocess.check_output(["git","-C",str(root),*cmd],encoding="utf-8").strip()
    return {"head":git("rev-parse","HEAD"),"status":git("status","--short","--",*observed_files),
        "files":{p:hashlib.sha256((root/p).read_bytes()).hexdigest() for p in observed_files}}
start=report_inputs()
overlay_reads=[]
seeds=[]
sources={"/src/ui/shop.js":source}
payment_overlay=os.environ.get("ECHO_REVIEW_PURCHASE_CANDIDATE")
if payment_overlay:
    sources["/src/ui_system.js"]=Path(payment_overlay).resolve()
visibility_inputs=json.loads(os.environ.get("ECHO_REVIEW_VISIBILITY_INPUTS","{}"))
for url,filename in visibility_inputs.items():
    assert url in {"/","/index.html"} or url.startswith("/src/"),url
    candidate=Path(filename).resolve()
    assert candidate.suffix.lower() in {".html",".css",".js"}
    sources[url]=candidate
original_route=BrowserContext.route
new_context=Browser.new_context
def offline_context(self,**options):
    storage=options.pop("storage_state",None)
    context=new_context(self,**options)
    if not storage:return context
    assert storage["cookies"]==[] and len(storage["origins"])==1,storage.keys()
    origin=storage["origins"][0]
    assert origin["origin"]=="http://localhost:3002" and set(origin)=={"origin","localStorage"}
    url=origin["origin"]+"/__commerce_review_fixture__"
    seed=context.new_page()
    try:
        seed.route(url,lambda route:route.fulfill(status=200,content_type="text/html",body="<title>Fixture storage</title>"))
        seed.goto(url,wait_until="domcontentloaded",timeout=15000)
        pairs=origin["localStorage"]
        got=seed.evaluate("""rows=>{for(const {name,value} of rows)localStorage.setItem(name,value);
            return Object.keys(localStorage).sort().map(name=>({name,value:localStorage.getItem(name)}));}""",pairs)
        assert got==sorted(pairs,key=lambda row:row["name"])
        seeds.append({"origin":origin["origin"],"keys":[row["name"] for row in got],"exactMatch":True})
    finally:seed.close()
    return context
gated_launch=gpu_chrome.launch_gpu_chrome
def enforce_device(browser_type,**options):
    browser=gated_launch(browser_type,**options)
    try:
        g=json.loads(receipt.read_text(encoding="utf-8"))
        for key in ["renderer","browserRenderer"]:
            s=g[key].lower()
            assert all(t in s for t in ("angle","nvidia","rtx 4070")) and ("direct3d11" in s or "d3d11" in s),g
        assert g["compositing"].startswith("enabled"),g
    except BaseException:
        browser.close()
        raise
    return browser
def layered_route(self,url,handler,**options):
    result=original_route(self,url,handler,**options)
    if url=="**/*":
        def serve(route):
            parsed=urlsplit(route.request.url)
            assert parsed.hostname=="localhost" and parsed.path in sources,parsed
            data=sources[parsed.path].read_bytes()
            overlay_reads.append({"url":route.request.url,"path":parsed.path,"sha256":hashlib.sha256(data).hexdigest()})
            mime={".js":"text/javascript",".html":"text/html",".css":"text/css"}[sources[parsed.path].suffix.lower()]
            route.fulfill(body=data,headers={"Content-Type":mime+"; charset=utf-8","Cache-Control":"no-store"})
        for path in sources:
            original_route(self,re.compile(r"^http://localhost:3002"+re.escape(path)+r"(?:\?.*)?$"),serve)
    return result
BrowserContext.route=layered_route
Browser.new_context=offline_context
gpu_chrome.launch_gpu_chrome=enforce_device
sys.argv=[str(entry),*sys.argv[3:]]
try:
    runpy.run_path(str(entry),run_name="__main__")
finally:
    evidence.parent.mkdir(parents=True,exist_ok=True)
    evidence.write_text(json.dumps({"target":str(entry),"overrides":{k:str(v) for k,v in sources.items()},"requests":overlay_reads,"exactOfflineStorageFixture":seeds,"start":start,"end":report_inputs()},indent=2),encoding="utf-8")
    if {r["path"] for r in overlay_reads}!=set(sources):raise RuntimeError("a candidate overlay was never loaded")
