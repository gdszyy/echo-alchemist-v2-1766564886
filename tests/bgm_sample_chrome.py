import os, sys, threading, json
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
import numpy as np
from scipy import signal
sys.path.insert(0,'tests')
from gpu_chrome import launch_gpu_chrome
import re

DATA = {}
class Handler(SimpleHTTPRequestHandler):
    def log_request(self,*args): pass

    def do_POST(self):
        if not re.fullmatch(r'/pcm/[a-zA-Z0-9_]+',self.path):
            self.send_error(400)
            return
        size = int(self.headers['Content-Length'])
        DATA[self.path[5:]] = np.frombuffer(self.rfile.read(size),dtype='<f4').reshape(-1,2)
        self.send_response(204)
        self.end_headers()

class Server(ThreadingHTTPServer):
    request_queue_size = 32

# Chromium net::kRestrictedPorts, https://chromium.googlesource.com/chromium/src/+/main/net/base/port_util.cc
CHROMIUM_RESTRICTED_PORTS = frozenset({
    0, 1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77,
    79, 87, 95, 101, 102, 103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135,
    137, 139, 143, 161, 179, 389, 427, 465, 512, 513, 514, 515, 526, 530, 531,
    532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993, 995, 1719, 1720,
    1723, 2049, 3659, 4045, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668,
    6669, 6697, 10080,
})
# Additional exclusions requested for this project's loopback harness.
EXCLUDED_PORTS = CHROMIUM_RESTRICTED_PORTS | {138, 445, 547, 873, 992, 994, 999}

def bind_safe_server():
    preferred = int(os.environ.get('BGM_BROWSER_PORT', '0'))
    rejected = []
    for attempt in range(20):
        port = preferred if attempt == 0 else 0
        try:
            candidate = Server(('127.0.0.1', port), Handler)
        except OSError:
            if attempt == 0 and preferred:
                continue
            raise
        if candidate.server_port not in EXCLUDED_PORTS:
            return candidate, rejected
        rejected.append(candidate.server_port)
        candidate.server_close()
    raise RuntimeError(f'No safe Chrome loopback port after 20 attempts: {rejected}')

server, rejected = bind_safe_server()
with server, sync_playwright() as pw:
    thread = threading.Thread(target=server.serve_forever,daemon=True)
    thread.start()
    try:
        browser = launch_gpu_chrome(pw.chromium,headless=True,executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe',
                                   args=['--autoplay-policy=no-user-gesture-required'])
        try:
            page = browser.new_page(viewport={'width':1360,'height':900})
            errors = dict(console=[],pageerror=[],unhandled=[],http=[],network=[])
            page.on('console',lambda msg: print(msg.text,flush=True) if msg.type=='info' and msg.text.startswith('SM13 ') else None)
            page.on('console',lambda msg: errors['console'].append(msg.text) if msg.type=='error' else None)
            page.on('pageerror',lambda e: errors['pageerror'].append(str(e)))
            page.on('response',lambda r: errors['http'].append([r.status,r.url]) if r.status>=400 else None)
            page.on('requestfailed',lambda r: errors['network'].append(r.url))
            page.add_init_script("window.rejections=[]; addEventListener('unhandledrejection',e=>rejections.push(String(e.reason)))")
            prefix = f'http://127.0.0.1:{server.server_port}'
            mode = sys.argv[1]
            target = '/docs/architecture/music_processing/dark_alchemy_music_layer_demo.html'
            if mode == 'dsp':
                target = '/assets/audio/manifest.json'
            page.goto(prefix+target)
            result = page.evaluate(sys.stdin.read())
            page.wait_for_timeout(100)
            errors['unhandled'] = page.evaluate('rejections')
            print('Chrome',browser.version,'port',server.server_port,'errors',errors, flush=True)
            if any(errors.values()): raise RuntimeError(str(errors))
            if mode == 'browser':
                print(json.dumps(result,ensure_ascii=False))
                page.screenshot(path='scratch/bgm_sample_audit/preview.png',full_page=True)
        finally:
            browser.close()
    finally:
        server.shutdown()
        thread.join()
if mode == 'dsp':
    from bgm_sample_metrics import verify
    verify(result, DATA)
