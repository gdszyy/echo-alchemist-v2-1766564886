"""Rebuild the eight registered suits from the recovered historical candidate archive and the game's inks.

Separate each material region before collapsing it to ink ramps. Large connected shadow clusters
and hand-drawn anatomical edges survive a 6-fps idle cycle at the board's actual art resolution.
"""
import argparse
import io
import re
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
IDS=['ignis','glacies','mikro','devourer','viridis','tesla','chimera','ouroboros']
# Local ink families: dark shell, structural wirework, emissive organ.
MATERIALS={
    'ignis':('stone','brass','fire'), 'glacies':('slate','cyan','ice'),
    'mikro':('slate','brass','mint'), 'devourer':('stone','brass','arcane'),
    'viridis':('stone','brass','venom'), 'tesla':('slate','brass','ice'),
    'chimera':('stone','brass','fire'), 'ouroboros':('stone','brass','arcane')
}
TILE=(112,86)

def palette():
    src=(ROOT/'src/pixel/palette.js').read_text(encoding='utf8')
    ramps={k:re.findall(r"'(#[a-f0-9]{6})'",v) for k,v in re.findall(r"^\s*(\w+): \[([^\]]+)\]",src,re.M)}
    return {k:np.array([tuple(bytes.fromhex(c[1:])) for c in seq],dtype=np.uint8) for k,seq in ramps.items()}

def relief(image,boss,ramps):
    # Frames share a registration box. Mask geometry retains cavities between limbs and the wheel's open center.
    w,h=image.size; rgb=np.asarray(image)[:,:,:3].astype(np.float32);a=np.asarray(image)[:,:,3]
    rgb=.35*rgb+.65*ndimage.median_filter(rgb,size=(3,3,1));r,g,b=rgb.transpose(2,0,1); y,x=np.indices((h,w));u=x/max(1,w-1);v=y/max(1,h-1)
    bright=np.maximum.reduce((r,g,b));sat=bright-np.minimum.reduce((r,g,b));mask=(a>95)|((a>36)&(sat>35)&(bright>62))
    mask=ndimage.binary_closing(mask,structure=np.ones((2,2))) | ((a>150)&(bright>50))
    family,trim,core=MATERIALS[boss];zones=np.full((h,w),family,dtype='<U9')
    gold=(r>1.11*g)&(g>1.04*b)&(sat>15)
    if boss in ['glacies','tesla']:
        zones[gold]='brass'; zones[(b>r*1.13)&(b>g*.99)&(sat>16)]='ice'
        zones[(g>1.12*r)&(g>=b*.96)&(sat>16)]='cyan'
    elif boss=='ignis':
        zones[gold]='brass'
        furnace=(u>.39)&(u<.61)&(v>.38)&(v<.77)
        zones[(r>1.45*g)&(r>50)&(furnace | (v<.24))]='fire'
    elif boss in ['mikro','viridis']:
        zones[gold]='brass';zones[(g>r*1.10)&(g>b*1.09)&(sat>14)]=core
        if boss=='viridis': zones[(g>b*1.28)&(g>=r*.95)&(sat>30)]='venom'
    elif boss=='chimera':
        zones[gold]=trim;zones[(b>g*1.22)&(b>r*.9)&(u<.54)&(sat>15)]='arcane'
        zones[(b>r*1.2)&(g>r*1.12)&(sat>24)]='ice'
        zones[(u>.51)&(r>g*1.35)&(sat>25)]='fire'
    else:
        zones[gold]='brass';zones[(b>g*1.08)&(r>g*1.06)&(sat>11)]='arcane'
    # Model the planar relief with broad values; very small neutral noise does not acquire a new material.
    lum=.26*r+.50*g+.24*b
    lum=.62*lum+.38*ndimage.median_filter(lum,size=3)
    local=ndimage.gaussian_filter(lum,1.25)
    ink=np.zeros((h,w,4),np.uint8)
    for material in np.unique(zones):
        wgt=mask&(zones==material)
        if not np.any(wgt):continue
        colors=ramps[material]
        L=lum if material in ['stone','slate','brass'] else .34*lum+.66*bright
        # Non-linear cell shading recovers dark steel without making dim copper or spores neon.
        ii=np.digitize(L,np.array([13,30,54,86,125,175,224]))
        if material=='slate': ii=np.minimum(ii,7)
        elif material=='brass':ii=np.maximum(0,ii-1)
        if material in ['ice','mint','venom','arcane','fire','cyan']:
            ii=np.digitize(L,[20,50,86,134,196])
            if material=='ice':colors=np.array([ramps['slate'][1],ramps['slate'][3],ramps['ice'][2],ramps['ice'][3],ramps['ice'][4],ramps['ice'][5]])
            if material=='mint':colors=np.array([ramps['stone'][0],ramps['mint'][0],ramps['mint'][1],ramps['venom'][2],ramps['mint'][3],ramps['mint'][5]])
        ii=np.clip(ii + ((lum-local)>26),0,len(colors)-1)
        ink[wgt,:3]=colors[ii[wgt]]
    edge=mask ^ ndimage.binary_erosion(mask)
    top=mask & ~np.roll(mask,1,axis=0)
    ink[edge&~top,:3]=np.array([22,19,28])
    ink[:,:,3]=mask*255
    return Image.fromarray(ink)

# Short hand-inked read edges. Coordinates are inside the trimmed subject as a fraction of its dimensions.
# Each line is clipped to subject alpha, so the entrance, damage and idle poses share the same registration.
ACCENTS={
 'ignis':[('fire',3,[(.464,.56),(.464,.7)]),('fire',4,[(.505,.56),(.505,.71)]),('brass',3,[(.08,.52),(.115,.39),(.154,.36)]),('brass',3,[(.86,.42),(.90,.48),(.92,.56)])],
 'glacies':[('ice',4,[(.40,.21),(.42,.15),(.46,.14)]),('ice',4,[(.66,.13),(.68,.055)]),('cyan',3,[(.50,.50),(.46,.54),(.49,.58)])],
 'mikro':[('mint',3,[(.36,.50),(.41,.41),(.50,.37),(.59,.42)]),('brass',2,[(.29,.24),(.37,.34),(.4,.39)]),('mint',3,[(.61,.59),(.66,.65),(.73,.71)])],
 'devourer':[('arcane',4,[(.22,.50),(.29,.55),(.33,.51)]),('arcane',3,[(.52,.60),(.57,.64),(.64,.57)]),('brass',2,[(.65,.22),(.71,.26),(.80,.25)])],
 'viridis':[('venom',4,[(.40,.50),(.46,.55),(.50,.60)]),('brass',3,[(.27,.30),(.38,.20),(.46,.17)]),('venom',4,[(.71,.63),(.73,.68),(.74,.71)])],
 'tesla':[('ice',4,[(.51,.24),(.48,.38),(.53,.48),(.47,.57),(.49,.68)]),('brass',3,[(.26,.41),(.19,.55),(.33,.72)]),('cyan',3,[(.75,.60),(.68,.68)])],
 'chimera':[('arcane',4,[(.17,.48),(.23,.51),(.26,.55)]),('fire',4,[(.70,.45),(.76,.43),(.80,.47)]),('brass',4,[(.40,.18),(.48,.28),(.51,.42)])],
 'ouroboros':[('arcane',4,[(.46,.14),(.49,.13),(.51,.15)]),('brass',3,[(.16,.69),(.22,.75),(.28,.78)])]
}

def inking(image,boss,ramps):
    ret=relief(image,boss,ramps);a=ret.getchannel('A'); draw=ImageDraw.Draw(ret)
    w,h=ret.size
    for material,rank,points in ACCENTS[boss]:
        coords=[(round(u*(w-1)),round(v*(h-1))) for u,v in points]
        draw.line(coords,fill=tuple(int(c) for c in ramps[material][rank])+(255,))
    def line(col,pts,width=1):
        draw.line([(round(x*(w-1)),round(y*(h-1))) for x,y in pts],fill=col,width=width)
    def face(col,pts):
        draw.polygon([(round(x*(w-1)),round(y*(h-1))) for x,y in pts],fill=col)
    def shade(mat,rank):
        return tuple(int(c) for c in ramps[mat][rank])+(255,)
    def mirrored(pts):
        return [(1-x,y) for x,y in pts]
    def pair(mat,rank,pts):
        line(shade(mat,rank),pts);line(shade(mat,max(1,rank-1)),mirrored(pts))
    if boss=='ignis':
        pair('slate',5,[(.025,.60),(.055,.43),(.103,.32),(.17,.28),(.19,.34)])
        pair('brass',3,[(.035,.71),(.105,.76),(.17,.68),(.19,.54)])
        pair('slate',4,[(.32,.52),(.34,.32),(.38,.28)])
        pair('brass',3,[(.39,.72),(.40,.62),(.43,.52),(.47,.48)])
        pair('slate',4,[(.23,.94),(.35,.94),(.36,.91)])
        for u in [.455,.487,.52,.552]:
            line(shade('stone',2),[(u,.58),(u,.70)])
        line(shade('brass',3),[(.425,.73),(.56,.73)])
    elif boss=='glacies':
        pair('ice',3,[(.09,.61),(.14,.54),(.20,.54)])
        pair('slate',4,[(.2,.40),(.25,.34),(.31,.35)])
        face(shade('slate',2),[(.41,.46),(.46,.47),(.49,.52),(.47,.55),(.42,.51)])
        face(shade('slate',2),[(.52,.52),(.57,.46),(.61,.46),(.58,.51),(.54,.55)])
        line(shade('cyan',4),[(.42,.48),(.46,.50)]);line(shade('cyan',4),[(.54,.50),(.58,.48)])
    elif boss=='mikro':
        for size,rank in [(.16,1),(.135,3)]:
            pts=[(.5+size*np.cos(np.pi/6+j*np.pi/3),.5+.96*size*np.sin(np.pi/6+j*np.pi/3)) for j in range(7)]
            line(shade('brass' if rank==1 else 'mint',rank),pts)
        for cx,cy in [(.26,.29),(.74,.29),(.26,.74),(.74,.74)]:
            line(shade('brass',3),[(cx-.065,cy+.012),(cx-.061,cy-.026),(cx-.022,cy-.073),(cx+.04,cy-.063)])
    elif boss=='devourer':
        jaw=[(.18,.43),(.24,.45),(.29,.5),(.34,.49),(.40,.55),(.46,.55),(.55,.60),(.62,.56),(.71,.51),(.78,.45),(.83,.47),(.77,.59),(.68,.65),(.62,.69),(.52,.74),(.42,.69),(.38,.63),(.29,.61),(.24,.54)]
        face(shade('arcane',0),jaw)
        line(shade('arcane',3),jaw[:10]);line(shade('stone',5),jaw[11:16])
        for j in range(2,9):
            x,y=jaw[j];face(shade('arcane',3 if j%2 else 2),[(x-.017,y),(x+.016,y),(x+.012,y+.067)])
        line(shade('brass',3),[(.56,.28),(.58,.20),(.63,.17),(.68,.21)])
    elif boss=='viridis':
        pair('brass',3,[(.28,.31),(.32,.28),(.40,.25),(.48,.16)])
        pair('venom',3,[(.36,.42),(.38,.55),(.46,.61),(.49,.65)])
        pair('slate',4,[(.11,.63),(.16,.55),(.20,.53)])
        pair('brass',2,[(.26,.72),(.30,.75),(.35,.74)])
    elif boss=='tesla':
        pair('brass',4,[(.48,.16),(.37,.25),(.26,.46),(.16,.56),(.24,.65),(.42,.81)])
        pair('slate',4,[(.34,.30),(.30,.39),(.25,.45)])
        pair('ice',3,[(.47,.26),(.40,.43),(.41,.58),(.48,.71)])
        line(shade('ice',5),[(.52,.28),(.48,.40),(.51,.48),(.47,.59)])
    elif boss=='chimera':
        face(shade('stone',5),[(.25,.15),(.35,.22),(.43,.31),(.49,.35),(.48,.49),(.42,.37),(.34,.32)])
        line(shade('slate',8),[(.26,.15),(.33,.22),(.39,.23),(.44,.31),(.50,.35)])
        line(shade('brass',4),[(.56,.11),(.59,.22),(.54,.30),(.5,.39),(.5,.52)])
        line(shade('arcane',4),[(.13,.45),(.17,.39),(.22,.38),(.26,.40)])
        line(shade('fire',3),[(.65,.43),(.67,.39),(.76,.37),(.81,.4)])
    elif boss=='ouroboros':
        for j in range(6):
            ang=-np.pi/2+j*np.pi/3
            cx=.50+.384*np.cos(ang);cy=.50+.382*np.sin(ang)
            pts=[(cx+.057*np.cos(k*np.pi/4),cy+.054*np.sin(k*np.pi/4)) for k in range(9)]
            line(shade('brass',3),pts);line(shade('arcane',4),[(cx-.017,cy-.006),(cx+.007,cy-.030)])
    ret.putalpha(a);return ret

def build(archive):
    w,h=TILE; atlas=Image.new('RGBA',(6*w,len(IDS)*h));ramps=palette()
    with zipfile.ZipFile(archive) as z:
        for row,boss in enumerate(IDS):
            path=next(id for id in z.namelist() if '/redraw_drafts/boss_'+boss+'_redraw_idle_' in id and id.endswith('.png'))
            sheet=Image.open(io.BytesIO(z.read(path))).convert('RGBA');sw=sheet.width//6
            frames=[sheet.crop((i*sw,0,(i+1)*sw,sheet.height)) for i in range(6)]
            boxes=[f.getchannel('A').point(lambda n:255 if n>90 else 0).getbbox() for f in frames]
            box=(min(e[0] for e in boxes),min(e[1] for e in boxes),max(e[2] for e in boxes),max(e[3] for e in boxes))
            for i,frame in enumerate(frames):
                part=frame.crop(box);part.thumbnail((w-2,h-2),Image.Resampling.BOX)
                tile=inking(part,boss,ramps)
                atlas.paste(tile,(i*w+(w-tile.width)//2,row*h+(h-tile.height)//2))
    # Lossless indexed PNG, sharing the game palette across the six idle poses of each boss.
    colors=atlas.getcolors(maxcolors=256)
    assert colors is not None and len(colors)<256
    vals=[(0,0,0,0)]+[c for _,c in colors if c[3]]
    idx=Image.new('P',atlas.size);lut={color:i for i,color in enumerate(vals)}
    idx.putpalette([n for color in vals for n in color[:3]]+[0]*(768-3*len(vals)))
    idx.putdata([lut.get(c,0) for c in atlas.get_flattened_data()])
    idx.save(ROOT/'src/pixel/enemy_boss_plates.png',transparency=0,optimize=True)

if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path, nargs='?', default=HERE.parent / 'history' / 'june29-original-art.zip')
    build(parser.parse_args().archive)
