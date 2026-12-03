"""Verify a fresh install with off-site requests denied, and upgrade a controlled client."""
import argparse
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    args = parser.parse_args()
    origin = urlsplit(args.url).netloc
    with sync_playwright() as p:
        browser = launch_gpu_chrome(p.chromium)
        ctx = browser.new_context(ignore_https_errors=True)
        page = ctx.new_page()
        external, bad, requested = [], [], []
        def route(request):
            url = urlsplit(request.request.url)
            if url.scheme in ('http','https') and url.netloc != origin:
                external.append(url.netloc)
                request.abort()
            else:
                request.continue_()
        ctx.route('**/*',route)
        page.on('requestfailed',lambda req: print('request failed',req.url,req.failure,flush=True))
        page.on('console', lambda msg: print(msg.type,msg.text[:250],flush=True) if msg.type == 'error' else None)
        page.on('response',lambda resp: bad.append((resp.status,resp.url)) if resp.status>=400 else None)
        page.on('pageerror',lambda error: bad.append(str(error)))
        def observe_request(req):
            url = urlsplit(req.url)
            requested.append(url.path)
            if url.scheme in ('http', 'https') and url.netloc != origin:
                external.append(url.netloc)
        page.on('request', observe_request)
        page.goto(args.url,wait_until='networkidle')
        page.wait_for_function("window.game?.phase === 'meta' && document.documentElement.classList.contains('px-kit-ready')")
        assert page.evaluate("getComputedStyle(document.querySelector('.hidden')).display === 'none'"), 'utility styles missing'
        assert not any('pixi-7.4.2' in u for u in requested), requested
        assert not external and not bad, (external,bad)
        # Exercise takeover on normal navigations after the isolated off-site-denial check.
        ctx.unroute('**/*', route)
        page.evaluate("""async () => { await navigator.serviceWorker.ready;
            await caches.open('other-app-pixel-test');
            await caches.open('echo-alchemist-assets-obsolete-test');
            await (await navigator.serviceWorker.getRegistration()).unregister(); }""")
        # Let the unregistered worker release its last document before installing again.
        page.goto('about:blank')
        page.goto(args.url, wait_until='networkidle', timeout=65000)
        page.wait_for_function("""async () => navigator.serviceWorker.controller?.state === 'activated'
            && !(await caches.keys()).includes('echo-alchemist-assets-obsolete-test')""")
        assert page.evaluate("caches.has('other-app-pixel-test')")
        assert not bad, bad
        page.reload(wait_until='networkidle',timeout=65000)
        page.wait_for_function("window.game?.phase === 'meta'")
        page.wait_for_function("navigator.serviceWorker.controller?.state === 'activated'")
        assert not external and not bad, (external,bad)
        print('Pixel boot, styles, service worker update and other-app cache retention passed.')
        browser.close()

if __name__ == '__main__':
    main()
