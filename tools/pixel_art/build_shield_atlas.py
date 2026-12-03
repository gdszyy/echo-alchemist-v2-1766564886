"""Derive small indexed shield textures directly from the player's June 29 shape-mask artwork."""
import argparse
import base64
import hashlib
import io
import json
import re
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'docs/design/workshop-emplacement/history/june29-shield-source.zip'
OUTPUT = ROOT / 'src/pixel/shield_membrane_atlas.js'
KINDS = {
    'shield': 'energy', 'phaseShield': 'phase', 'radiantAegis': 'radiant',
    'ward': 'deflection', 'energyArmor': 'metal', 'livingArmor': 'living',
    'lowDamageImmune': 'hardshell',
}
# Independent alpha and material colour are preserved in each byte. Index zero is transparent.
ALPHA = np.array([0, 8, 18, 32, 54, 81, 115, 153, 202, 255], dtype=np.uint8)


def pack(indices):
    """A control byte stores up to 128 literal indices, or up to 128 zero-alpha pixels."""
    data = indices.ravel().tobytes()
    result = bytearray()
    start = 0
    while start < len(data):
        clear = data[start] == 0
        end = start + 1
        while end < min(start + 128, len(data)) and (data[end] == 0) == clear:
            end += 1
        result.append((128 if clear else 0) + end - start - 1)
        if not clear:
            result.extend(data[start:end])
        start = end
    return base64.b64encode(result).decode('ascii')


def retain_small_edge_details(trimmed, kind, tile_size):
    # Sample from the registered pigment, expanding its inward folds around the *measured* outer contour.
    # Three working samples per board pixel keep splits between mirror plates and thin organic veins.
    stretch = {'shield':1.30, 'phaseShield':1.65, 'radiantAegis':1.55, 'ward':1.85,
               'energyArmor':1.72, 'livingArmor':1.95, 'lowDamageImmune':1.73}[kind]
    w, h = trimmed.size
    rows, cols = np.indices((h,w))
    dx = (cols+.5)/w-.5
    dy = (rows+.5)/h-.5
    angle = np.rint(np.arctan2(dy,dx)*360/np.pi).astype(int) % 720
    radial = np.hypot(dx,dy)
    visible = np.asarray(trimmed.getchannel('A'))>32
    edge = np.zeros(720)
    np.maximum.at(edge,angle[visible],radial[visible])
    # Neighbouring bins bridge subpixel sampling gaps, without connecting separate plates.
    edge = np.maximum.reduce([np.roll(edge,j) for j in [-1,0,1]])
    uw,uh = (3*n for n in tile_size)
    yy, xx = np.indices((uh,uw))
    ux = (xx+.5)/uw-.5
    uy = (yy+.5)/uh-.5
    radii = np.hypot(ux,uy)
    rim = edge[np.rint(np.arctan2(uy,ux)*360/np.pi).astype(int)%720]
    offset = np.clip(rim-radii,0,.20)*(1-1/stretch)
    fade = np.clip((radii-.42*rim)/(.28*rim+.001),0,1)
    scale = 1+fade*offset/np.maximum(radii,1e-5)
    ix=np.clip(np.rint((ux*scale+.5)*w-.5).astype(int),0,w-1)
    iy=np.clip(np.rint((uy*scale+.5)*h-.5).astype(int),0,h-1)
    return Image.fromarray(np.asarray(trimmed)[iy,ix]).resize(tile_size,Image.Resampling.LANCZOS)


def read_sprite(archive, manifest, path, key, kind):
    raw = archive.read(path)
    ident = hashlib.sha1(f'blob {len(raw)}\0'.encode() + raw).hexdigest()
    if manifest[path]['gitBlob'] != ident:
        raise ValueError(f'Wrong source object: {path}')
    source = Image.open(io.BytesIO(raw)).convert('RGBA')
    # Original Enemy._measureImageAlphaBounds used >8 and preserved a one-source-pixel gutter.
    box = source.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox()
    x, y, r, b = box
    box = (max(0, x-1), max(0, y-1), min(source.width, r+1), min(source.height, b+1))
    trimmed = source.crop(box)
    cols, rows = map(int, re.search(r'(\d)x(\d)$', key).groups())
    # World-grid shape images have their own geometry, even for the same footprint.
    size = (cols*48,rows*48)
    tile = retain_small_edge_details(trimmed,kind,size) if max(cols,rows)==1 else trimmed.resize(size,Image.Resampling.LANCZOS)
    rgb = tile.convert('RGB').filter(ImageFilter.UnsharpMask(radius=.8, percent=58, threshold=5))
    alpha = np.asarray(tile.getchannel('A'))
    full_scale = [round(source.width / trimmed.width,4), round(source.height / trimmed.height,4)]
    return rgb, alpha, full_scale


def build(archive_path):
    palettes, records = {}, {}
    all_keys = None
    with ZipFile(archive_path) as z:
        manifest = json.loads(z.read('source-manifest.json'))['files']
        for kind, stem in KINDS.items():
            prefix = f'assets/effects/shields/shield_{stem}_membrane'
            pieces = {}
            for path in sorted(k for k in manifest if k.startswith(prefix) and k.endswith('.png')):
                key = path[len(prefix):-4].lstrip('_') or '1x1'
                pieces[key] = read_sprite(z, manifest, path, key, kind)
            if len(pieces) != 40 or (all_keys and set(pieces) != set(all_keys)):
                raise ValueError('Incomplete shape family '+kind)
            all_keys = list(pieces)
            # Sample visible material from every outline. Do not let transparent black dominate the pigment ramp.
            samples = np.concatenate([np.array(rgb)[alpha>35][::3] for rgb,alpha,_ in pieces.values()])
            pool = Image.fromarray(samples.reshape(-1,1,3))
            ref = pool.quantize(colors=24,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE)
            inks = np.array(ref.getpalette()[:72],dtype=np.uint8).reshape(24,3)
            palettes[kind] = inks.ravel().tobytes().hex()
            entries = {}
            for key,(rgb,alpha,full_scale) in pieces.items():
                # Nearest true colour / alpha, with no dithering across shell grooves or organic fibres.
                arr = np.asarray(rgb).astype(np.int32)
                delta = arr[:,:,None,:]-inks[None,None,:,:]
                tint = np.argmin(np.sum(delta*delta,axis=3),axis=2)
                level = np.argmin(np.abs(alpha.astype(np.int16)[:,:,None]-ALPHA),axis=2)
                indices = np.where(level,1+tint*9+level-1,0).astype(np.uint8)
                entries[key] = [*full_scale,pack(indices)]
            records[kind] = entries
    lines = ['// Generated with tools/pixel_art/build_shield_atlas.py from the June 29 shape-mask originals.',
             'export const SHIELD_ALPHA = '+json.dumps(ALPHA.tolist())+';',
             'export const SHIELD_INKS = '+json.dumps(palettes,separators=(',',':'))+';',
             'export const SHIELD_TILES = {']
    for kind,items in records.items():
        lines.append(f'    {kind}: {{')
        for key,entry in items.items():
            lines.append('        '+json.dumps(key)+': '+json.dumps(entry,separators=(',',':'))+',')
        lines.append('    },')
    lines.append('};')
    return '\n'.join(lines)+'\n'


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source',type=Path,default=SOURCE)
    parser.add_argument('--check',action='store_true')
    args=parser.parse_args()
    output=build(args.source)
    if args.check:
        if OUTPUT.read_bytes() != output.encode('utf8'):
            raise SystemExit('Shield atlas differs from the registered source')
    else:
        OUTPUT.write_bytes(output.encode('utf8'))
    print(f'7 materials x 40 shapes, {len(output):,} bytes')
