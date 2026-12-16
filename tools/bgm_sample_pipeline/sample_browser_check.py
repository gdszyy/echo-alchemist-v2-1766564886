"""Local readback of the actual Vorbis payload with two Chrome sample rates."""
import argparse
import functools
import http.server
import json
import secrets
from pathlib import Path
import sys
import threading

sys.dont_write_bytecode = True

from scipy import signal
from sample_integrity import ENTRY, LOGS, PREFIX, ROOT, STORE, read, require

PROBE = r"""async ({url, rate, loopStart, loopEnd, sos}) => {
    const request = await fetch(url);
    if (![200,206].includes(request.status)) throw Error(url+' HTTP '+request.status);
    const bytes=await request.arrayBuffer();
    const decoder=new OfflineAudioContext(2,128,rate);
    const pcm=await decoder.decodeAudioData(bytes);
    if (!loopEnd) return {rate, frames:pcm.length};
    const channels=pcm.numberOfChannels;
    const ctx=new OfflineAudioContext(channels+1,Math.ceil((loopEnd+32*(loopEnd-loopStart))*rate),rate);
    const source=ctx.createBufferSource();
    // An independent ramp channel identifies the actual instant Chrome wraps.
    // Multiplying an integer rounded period accumulates a timing error at 48 kHz.
    const marked=ctx.createBuffer(channels+1,pcm.length,rate);
    for(let c=0;c<channels;c++) marked.copyToChannel(pcm.getChannelData(c),c);
    const ramp=marked.getChannelData(channels);
    for(let j=0;j<ramp.length;j++) ramp[j]=j/ramp.length;
    source.buffer=marked;
    source.loop=true;
    source.loopStart=loopStart;
    source.loopEnd=loopEnd;
    source.connect(ctx.destination);
    source.start(0);
    const audio=await ctx.startRendering();
    const timeline=audio.getChannelData(channels);
    const wraps=[];
    const center=(loopStart+loopEnd)*rate/(2*pcm.length);
    for(let j=1;j<timeline.length;j++)
        if(timeline[j-1]>=center && timeline[j]<center && j+rate*.05<timeline.length) wraps.push(j);
    if(wraps.length!==32) throw Error(url+' expected 32 wraps, got '+wraps.length);
    const win=Math.round(rate*.05);
    const inner=Math.round(rate*.005);
    const highPower=new Float64Array(32);
    const surroundingPower=new Float64Array(32);
    let maxStep=0, maxSlope=0, rmsDelta=0, margin=Infinity;
    for (let c=0;c<pcm.numberOfChannels;c++) {
        const data=audio.getChannelData(c);
        const channel=pcm.getChannelData(c);
        const start=Math.round(loopStart*rate);
        const end=Math.round(loopEnd*rate);
        const differences=[];
        for (let j=1;j<win;j++) {
            differences.push(Math.abs(channel[start+j]-channel[start+j-1]));
            differences.push(Math.abs(channel[end-j]-channel[end-j-1]));
        }
        differences.sort((a,b)=>a-b);
        const threshold=2*differences[Math.floor(.99*(differences.length-1))]+.001;
        for (let i=0;i<32;i++) {
            const b=wraps[i];
            const step=data[b]-data[b-1];
            maxStep=Math.max(maxStep,Math.abs(step));
            maxSlope=Math.max(maxSlope,Math.abs(step-data[b-1]+data[b-2]),Math.abs(data[b+1]-data[b]-step));
            margin=Math.min(margin,threshold-Math.abs(step));
            let left=0, right=0;
            for(let j=0;j<win;j++) {
                left+=data[b-j-1]**2;
                right+=data[b+j]**2;
            }
            rmsDelta=Math.max(rmsDelta, Math.abs(10*Math.log10(left/right)));
            const filtered=new Float64Array(data.subarray(b-win,b+win));
            for (const [b0,b1,b2,a0,a1,a2] of sos) {
                let s1=0,s2=0;
                for(let j=0;j<filtered.length;j++) {
                    const x=filtered[j], y=b0*x+s1;
                    s1=b1*x-a1*y+s2;
                    s2=b2*x-a2*y;
                    filtered[j]=y;
                }
            }
            for(let j=inner;j<2*win;j++) {
                const target=j>=win-inner && j<win+inner ? highPower : surroundingPower;
                target[i]+=filtered[j]**2;
            }
        }
    }
    const hfDb=Math.max(...highPower.map((v,i)=>
        10*Math.log10((v/(2*inner))/(surroundingPower[i]/(2*win-3*inner)))));
    return {rate, frames:pcm.length, maxStep, maxSlope, rmsDelta, margin,hfDb};
}"""


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_GET(self):
        if self.path=='/':
            self.send_response(200)
            self.send_header('Content-Type','text/html')
            self.end_headers()
            self.wfile.write(b'<link rel="icon" href="data:,">')
            return
        if self.path not in self.server.allowed:
            self.send_error(404)
            return
        super().do_GET()


def check(root,report=None):
    sys.path.insert(0,str(ROOT/'tests'))
    from gpu_chrome import launch_gpu_chrome,sync_playwright
    entry = read(root/ENTRY)
    rows = read(root/entry['manifest'].removeprefix(PREFIX))['zones']
    manifests = [ENTRY,entry['manifest'].removeprefix(PREFIX),entry['provenance'].removeprefix(PREFIX)]
    for _ in range(20):
        try:
            port = 49152+secrets.randbelow(16384)
            server = http.server.ThreadingHTTPServer(('127.0.0.1',port),functools.partial(Handler,directory=str(root)))
            break
        except OSError:
            continue
    else:
        raise OSError('could not reserve a high loopback port')
    server.allowed = {'/'+k for k in manifests+[r['url'].removeprefix(PREFIX) for r in rows]}
    thread = threading.Thread(target=server.serve_forever,daemon=True)
    thread.start()
    LOGS.mkdir(exist_ok=True,parents=True)
    errors = []
    evidence = {}
    try:
        with sync_playwright() as pw:
            browser = launch_gpu_chrome(pw.chromium,headless=True)
            try:
                page = browser.new_page()
                page.on('pageerror',lambda e:errors.append(str(e)))
                page.goto(f'http://127.0.0.1:{server.server_port}/')
                for key in manifests:
                    require(page.evaluate("async k=>(await fetch(k)).ok",key),'HTTP '+key)
                for rate in (44100,48000):
                    data = {}
                    sos = signal.butter(3,[4000,16000],btype='bandpass',fs=rate,output='sos').tolist()
                    for z in rows:
                        result = page.evaluate(PROBE,dict(url=z['url'].removeprefix(PREFIX),rate=rate,
                                                          loopStart=z['loopStart'],loopEnd=z['loopEnd'],sos=sos))
                        data[z['id']]=result
                        if abs(result['frames']-z['frames']*rate/44100)>2:
                            errors.append(f"{z['id']} frames {result['frames']} versus {z['frames']} @ {rate}")
                        if z['loop'] and not (result['maxStep']<=.015 and result['maxSlope']<=.02 and
                                              result['margin']>=0 and result['rmsDelta']<=.75 and result['hfDb']<3):
                            errors.append(f"{z['id']} {result}")
                    evidence[rate] = data
                    loops = [v for v in data.values() if 'maxStep' in v]
                    print(f"Chrome {browser.version} {rate} Hz HTTP + decode {len(data)} loops={len(loops)} x32",
                          {k:round(max(v[k] for v in loops),7) for k in ['maxStep','maxSlope','rmsDelta','hfDb']} if loops else {})
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join()
        print(f'Loopback {server.server_port} closed')
    if report:
        report.write_text(json.dumps(dict(packHash=entry['packHash'],rates=evidence,errors=errors),indent=2),encoding='utf8')
    require(not errors,f'Chrome readback errors={len(errors)}\n'+'\n'.join(errors[:20]))
    print(f'HTTP PASS manifests=3 OGG={len(rows)} Chrome PASS')


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--audio-dir',type=Path,default=STORE)
    parser.add_argument('--report',type=Path,default=LOGS/'chrome.json')
    opts = parser.parse_args()
    check(opts.audio_dir,opts.report)
