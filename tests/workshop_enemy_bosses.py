"""Compare the actual eight Boss sprites at their battle dimensions with the historical first idle poses."""
import argparse
import io
import zipfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome
from workshop_enemy_bodies import OUT, decoded

IDS=['ignis','glacies','mikro','devourer','viridis','tesla','chimera','ouroboros']
NAMES=['伊格尼斯','格拉西斯','米克罗','噬神者','维里迪斯','特斯拉','奇美拉','奥罗波罗斯']
ARCHIVE=OUT.parent/'history/june29-original-art.zip'

def source_frame(archive,boss,index=0):
    key=next(k for k in archive.namelist() if '/redraw_drafts/boss_'+boss+'_redraw_idle_' in k and k.endswith('.png'))
    sheet=Image.open(io.BytesIO(archive.read(key))).convert('RGBA')
    w=sheet.width//6
    return sheet.crop((w*index,0,w*(index+1),sheet.height))
RUN="""async ids=>{
 const {captureEnemyDeathBody}=await import('/src/pixel/enemy_render.js');
 const g=window.game;g.trainingGround.enter();g.trainingGround.loadScenario('enemy_shield');
 const s=document.querySelector('#gameCanvas').width/g.width,output={};
 for(const id of ids){
     const e=g.spawn_spawnBoss(id,false);
     e.alpha=1;e.visualSeed=.32;e.actionPhase='waiting';e.entranceTimer=0;
     const art=captureEnemyDeathBody(e,s).canvas;
     const c=document.createElement('canvas');c.width=art.width;c.height=art.height;
     c.getContext('2d').drawImage(art,0,0);output[id]=c.toDataURL();
 }
 return output;
}"""
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('--stage',choices=['before','after'],required=True);ap.add_argument('--archive',type=Path,default=ARCHIVE);args=ap.parse_args()
    with sync_playwright() as pw:
        b=launch_gpu_chrome(pw.chromium, channel='chrome',headless=True);p=b.new_page(viewport={'width':420,'height':760},device_scale_factor=2)
        p.goto('http://127.0.0.1:3002/?art=pixel&nosw',wait_until='domcontentloaded');p.wait_for_function('window.game && game.trainingGround && game.enemyWidth>0')
        if args.stage=='after':
            p.wait_for_function("""async ()=>Boolean((await import('/src/pixel/enemy_boss_plates.js')).getBossPlates({bossType:'ignis'},40,38))""")
        else:
            p.wait_for_timeout(500)
        result=p.evaluate(RUN,IDS);b.close()
    tile=(172,142);panel=Image.new('RGB',(tile[0]*4,tile[1]*2),'#16151d')
    for i,id in enumerate(IDS):
        raw=Image.open(io.BytesIO(__import__('base64').b64decode(result[id].partition(',')[2]))).convert('RGBA')
        cell=Image.new('RGB',tile,'#16151d')
        cell.paste(raw,((tile[0]-raw.width)//2,(tile[1]-raw.height)//2),raw)
        panel.paste(cell,(i%4*tile[0],i//4*tile[1]))
    panel.save(OUT/('bosses-'+args.stage+'.png'))
    if args.stage=='after':
        before=Image.open(OUT/'bosses-before.png')
        rows=4;w=1100;h=167
        image=Image.new('RGB',(w,55+h*rows),'#14141c');d=ImageDraw.Draw(image)
        font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',16)
        d.text((14,8),'历史原稿　／　改造前　／　本轮战场本体',font=font,fill='#e6d9b9')
        with zipfile.ZipFile(args.archive) as z:
            for i,(id,name) in enumerate(zip(IDS,NAMES)):
                sx=i%2*w//2;sy=54+i//2*h
                src=source_frame(z,id);src=src.crop(src.getchannel('A').getbbox());src.thumbnail((154,126),Image.Resampling.LANCZOS)
                image.paste(src,(sx+(160-src.width)//2,sy+(132-src.height)//2),src)
                bx=i%4*tile[0];by=i//4*tile[1];rect=(bx,by,bx+tile[0],by+tile[1])
                old=before.crop(rect)
                if id=='devourer':
                    # The baseline contact sheet predated per-tile clipping: exclude the four border rows from its adjacent wheel.
                    ImageDraw.Draw(old).rectangle((0,tile[1]-4,tile[0]-1,tile[1]-1),fill='#16151d')
                image.paste(old,(sx+167,sy));image.paste(panel.crop(rect),(sx+345,sy))
                d.text((sx+12,sy+140),name+'  '+id,font=font,fill='#e0d8d0')
        image.save(OUT/'bosses-historical-before-after.png')
