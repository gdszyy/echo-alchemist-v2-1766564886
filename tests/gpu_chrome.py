"""Launch hardware-accelerated Chrome for tests, or replay a legacy Playwright script."""
import json
import os
from pathlib import Path
import runpy
import sys

from playwright.async_api import BrowserType as AsyncBrowserType
from playwright.sync_api import BrowserType, sync_playwright


PROBE = Path(__file__).with_name("chrome_gpu_probe.js").read_text(encoding="utf-8")
SOFTWARE_FLAGS = {"--disable-gpu", "--enable-unsafe-swiftshader"}


def hardware_options(options):
    options = dict(options)
    args = [arg for arg in options.get("args", ()) if arg not in SOFTWARE_FLAGS]
    if any(arg.lower().startswith(("--use-angle=swiftshader", "--use-angle=warp",
                                   "--use-gl=swiftshader")) for arg in args):
        raise ValueError("This test requested a software renderer.")
    if sys.platform == "win32":
        args += ["--use-gl=angle", "--use-angle=d3d11"]
    args += ["--enable-gpu", "--disable-software-rasterizer"]
    options["args"] = list(dict.fromkeys(args))
    if options.get("ignore_default_args") is not True:
        options["ignore_default_args"] = list(dict.fromkeys([
            *(options.get("ignore_default_args") or []), *sorted(SOFTWARE_FLAGS)
        ]))
    if not options.get("executable_path") and not options.get("channel"):
        options["channel"] = "chrome" if sys.platform == "win32" else "chromium"
    return options


def record_receipt(receipt):
    print("[Chrome GPU] " + json.dumps(receipt, ensure_ascii=True), file=sys.stderr, flush=True)
    output = os.environ.get("ECHO_GPU_RECEIPT")
    if output:
        path = Path(output)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")


def launch_gpu_chrome(chromium, **options):
    browser = _launch(chromium, **hardware_options(options))
    try:
        session = browser.new_browser_cdp_session()
        gpu = session.send("SystemInfo.getInfo")["gpu"]
        session.detach()
        context = browser.new_context()
        try:
            receipt = context.new_page().evaluate(PROBE, gpu)
        finally:
            context.close()
        record_receipt({"chrome": browser.version, **receipt})
        return browser
    except BaseException:
        browser.close()
        raise


_launch = BrowserType.launch
_async_launch = AsyncBrowserType.launch


async def launch_async_gpu_chrome(chromium, **options):
    browser = await _async_launch(chromium, **hardware_options(options))
    try:
        session = await browser.new_browser_cdp_session()
        gpu = (await session.send("SystemInfo.getInfo"))["gpu"]
        await session.detach()
        context = await browser.new_context()
        try:
            page = await context.new_page()
            receipt = await page.evaluate(PROBE, gpu)
        finally:
            await context.close()
        record_receipt({"chrome": browser.version, **receipt})
        return browser
    except BaseException:
        await browser.close()
        raise


if __name__ == "__main__":
    if len(sys.argv) == 1:
        with sync_playwright() as playwright:
            launch_gpu_chrome(playwright.chromium, headless=True).close()
    else:
        # Archived, reproducible tests can retain their original CLI and inputs.
        sys.modules["gpu_chrome"] = sys.modules[__name__]
        def checked_launch(browser_type, **options):
            if browser_type.name == "chromium":
                return launch_gpu_chrome(browser_type, **options)
            return _launch(browser_type, **options)

        async def checked_async_launch(browser_type, **options):
            if browser_type.name == "chromium":
                return await launch_async_gpu_chrome(browser_type, **options)
            return await _async_launch(browser_type, **options)

        BrowserType.launch = checked_launch
        AsyncBrowserType.launch = checked_async_launch
        target = Path(sys.argv[1]).resolve()
        sys.argv = [str(target), *sys.argv[2:]]
        sys.path.insert(0, str(target.parent))
        runpy.run_path(str(target), run_name="__main__")
