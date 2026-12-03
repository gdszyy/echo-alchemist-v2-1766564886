"""Decode each semantic icon and CSS replacement in the running pixel renderer."""
import argparse
import base64
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome

SCRIPT = """async () => {
    const [icons, art, styles, plans, config, objects, skillGlyphs] = await Promise.all([
        '/src/bitmap_icons.js','/src/pixel/art_registry.js','/src/data/pixel_css_art_paths.js',
        '/src/data/pixel_module_plans.js','/src/config.js','/src/pixel/art_objects.js',
        '/src/pixel/art_registry_data.js'].map(u => import(u)));
    const computed = getComputedStyle(document.documentElement);
    const issues = [], counts = {}, seen = new Map();
    async function decode(url, key) {
        if (!(url?.startsWith('data:image/png;') || (url && new URL(url, location.href).pathname.startsWith('/assets/pixel-production/')))) {
            issues.push(key + ' still uses ' + String(url).slice(0,100));
            return;
        }
        if (!seen.has(url)) {
            const image = new Image();
            image.src = url;
            seen.set(url, image.decode().then(() => {
                const c = document.createElement('canvas');
                c.width = image.naturalWidth; c.height = image.naturalHeight;
                const g = c.getContext('2d'); g.drawImage(image,0,0);
                const rgba = g.getImageData(0,0,c.width,c.height).data;
                return rgba.some((v,i) => i%4===3 && v);
            }).catch(() => false));
        }
        if (!await seen.get(url)) issues.push(key + ' has no visible pixels');
    }
    function leaves(obj) {
        return typeof obj === 'string' ? [obj] : Object.values(obj).flatMap(leaves);
    }
    for (const [name, map] of Object.entries(icons).filter(([k]) => k.endsWith('_MAP'))) {
        const paths = leaves(map);
        counts[name] = paths.length;
        for (const p of paths) await decode(p.startsWith('data:') ? p : art.artUrlForPath(p),name + ' ' + p.slice(0,90));
    }
    counts.css = styles.PIXEL_CSS_ART_PATHS.length;
    for (const path of styles.PIXEL_CSS_ART_PATHS) {
        const value = computed.getPropertyValue(styles.pixelCssVarName(path)).trim();
        const url = /^url\\(["']?(.*?)["']?\\)$/.exec(value)?.[1];
        await decode(url, path);
    }
    for (const [key, fn, db, has] of [
        ['relics', art.relicArt, config.RELIC_DB, objects.hasRelicSpec],
        ['skills', art.skillArt, config.SKILL_DB, id => Object.hasOwn(skillGlyphs.SKILL_GLYPH,id)]
    ]) {
        counts[key] = db.length;
        for (const object of db) {
            if (!has(object.id)) issues.push(key+' uses generic art: '+object.id);
            await decode(fn(object.id)?.url, object.id);
        }
    }
    const ids = Object.keys(plans.MODULE_PLANS);
    const sheet = document.createElement('canvas');
    sheet.width = 7*72; sheet.height = Math.ceil(ids.length/7)*68;
    const g = sheet.getContext('2d'); g.fillStyle='#111929'; g.fillRect(0,0,sheet.width,sheet.height);
    g.imageSmoothingEnabled = false;
    const portraits = new Set();
    for (const [i,id] of ids.entries()) {
        const entry = art.moduleArt(id,'common');
        await decode(entry?.url,id);
        if (entry) { g.drawImage(entry.art,i%7*72+4,Math.floor(i/7)*68+2,64,64); portraits.add(entry.url); }
    }
    counts.modules = ids.length; counts.distinctModulePortraits = portraits.size;
    if (!counts.modules || portraits.size < ids.length/2) issues.push('module layouts collapsed into generic icons');
    if (!counts.ENEMY_AFFIX_ICON_MAP || !counts.BOSS_PREVIEW_ICON_MAP || !counts.css || !counts.skills || !counts.relics) issues.push('empty catalogue');
    if (art.artUrlForPath('/assets/ui/icons/enemy_affixes/affix_never_existed.svg')) issues.push('unknown affix resolved');
    return {counts, uniqueDecodedUrls:seen.size, issues, sheet:sheet.toDataURL('image/png').split(',')[1]};
}"""

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    args.output.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as p:
        browser = launch_gpu_chrome(p.chromium)
        page = browser.new_page(ignore_https_errors=True)
        page.goto(args.url, wait_until='domcontentloaded', timeout=90000)
        page.wait_for_function("window.game && document.documentElement.classList.contains('px-kit-ready')", timeout=90000)
        result = page.evaluate(SCRIPT)
        browser.close()
    (args.output/'modules.png').write_bytes(base64.b64decode(result.pop('sheet')))
    (args.output/'surfaces.json').write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding='utf8')
    print(json.dumps(result,ensure_ascii=False))
    if result['issues']:
        raise SystemExit(1)

if __name__ == '__main__':
    main()
