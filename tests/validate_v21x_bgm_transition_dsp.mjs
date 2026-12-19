// PF09: reuse the pinned v19 render and safety detectors. Fail on source drift.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { verifyV2Identity } from './bgm_v2_identity.mjs';

verifyV2Identity();
const source=readFileSync(new URL('./validate_v19x_bgm_transition_dsp.mjs',import.meta.url),'utf8').replaceAll('\r\n','\n');
function replaceOnce(body,before,after) {
    if (body.split(before).length!==2) throw Error('Update PF09 pack adapter: '+before);
    return body.replace(before,after);
}
const [browser,python]=source.split('const verify = String.raw`');
const render=replaceOnce(browser.slice(browser.indexOf('async function render()')).trim(),
    'status.loaded!==124','status.packVersion!==2 || status.loaded!==144 || !status.fullScanVerified');
let verify=python.slice(0,python.indexOf('\n`;'));
verify=replaceOnce(verify,"Path('assets/audio/bgm_samples/packs').glob('*/perc/perc_*.ogg')",
    "Path(json.loads(Path('assets/audio/bgm_samples/bgm_samples_manifest.json').read_text('utf8'))['manifest']).parent.glob('perc/perc_*.ogg')");
verify=replaceOnce(verify,'len(paths)!=16','len(paths)!=36');
verify=replaceOnce(verify,'{len(shares)}/16','{len(shares)}/36');

// Phase 8 Erratum E2 (#183). Keep the full-window safety checks and the
// original detector controls. Only the four movement metrics are relative.
const motion='LU=jumps(power(k,400,100)),oct=centroid(bus),backing=jumps(power(bed,100,50)),low=jumps(power(lf,400,100))';
verify=replaceOnce(verify,motion,'**motion_stats(bus,k,bed,lf,row["landing"] if seam else None)');
verify=replaceOnce(verify,'return float(np.max(np.abs(np.diff(np.log2(centers)))))',
    'return np.abs(np.diff(np.log2(centers)))');
verify=replaceOnce(verify,'def analyze(row,pcm):',String.raw`
EXCESS_LIMITS = {'oct':.25, 'backing':2.5, 'low':3., 'LU':2.}

def motion_stats(bus,k,bed,lf,landing):
    # One uninterrupted analysis grid. Attribute the entire support of
    # BOTH adjacent windows, never just their centres or their start times.
    result={}
    for name,x,width,hop in [('LU',k,400,100),('oct',bus,200,50),
                             ('backing',bed,100,50),('low',lf,400,100)]:
        steps=centroid(x) if name=='oct' else np.abs(np.diff(dsp.loudness_db(power(x,width,hop))))
        if not len(steps) or not np.isfinite(steps).all():
            raise ValueError('TR03 invalid motion '+name)
        result[name]=float(steps.max())
        if landing is None:
            continue
        starts=np.arange(len(steps))*(hop*rate//1000)
        ends=starts+(width+hop)*rate//1000
        src=ends<=max(0,round((landing-1.5)*rate))
        dst=starts>=min(len(bus),round((landing+2)*rate))
        for label,mask in [('src',src),('seam',~(src|dst)),('dst',dst)]:
            if not mask.any():
                raise ValueError('TR03 insufficient windows in '+label+' '+name)
            result[label+'_'+name]=float(steps[mask].max())
        baseline=max(result['src_'+name],result['dst_'+name])
        result['excess_'+name]=result['seam_'+name]-baseline
    if not all(math.isfinite(value) for value in result.values()):
        raise ValueError('TR03 non-finite motion')
    return result

def seam_violations(row,run):
    bad=violations({k:row[k] for k in limits if k not in EXCESS_LIMITS},run)
    for name,limit in EXCESS_LIMITS.items():
        key='excess_'+name
        if not math.isfinite(row[key]) or row[key]>limit:
            bad.append(key)
    return bad

def seam_controls():
    t=np.arange(8*rate)/rate
    wave=.07*np.sin(2*np.pi*60*t)+.05*np.sin(2*np.pi*480*t)
    clean=np.column_stack((wave,wave))
    run=dict(key='control',frames=len(t),landing=4.,starts=[0.],markerError=0)
    pcm={'control_'+str(i):clean for i in range(4)}
    if seam_violations(analyze(run,pcm,seam=True),run):
        raise ValueError('E2 rejected stationary control')
    for at in (2.500,5.990,6.000,4.000):
        bed=pcm['control_3']=clean.copy()
        bed[round(at*rate):]*=.1
        row=analyze(run,pcm,seam=True)
        bad=seam_violations(row,run)
        if bad!=['excess_backing']:
            raise ValueError(f'E2 missed drop@{at:.3f}s: {bad}')
        print(f"Phase 8 Erratum E2 drop@{at:.3f}s -20 dB excess_backing={row['excess_backing']:.3f} FAIL (expected)")
    # The same passage already in the destination is not an extra seam step.
    bed[7*rate:]=clean[7*rate:]
    row=analyze(run,pcm,seam=True)
    if (row['backing']<=limits['backing'] or abs(row['dst_backing']-row['seam_backing'])>1e-5
            or seam_violations(row,run)):
        raise ValueError('E2 failed to use destination baseline')
    print(f"E2 matched baseline raw={row['backing']:.3f} excess_backing={row['excess_backing']:.3f} PASS")

def analyze(row,pcm,*,seam=False):`);
verify=replaceOnce(verify,'row=stats[key]=analyze(run,data)\n        bad=violations(row,run)',
    'row=stats[key]=analyze(run,data,seam=True)\n        bad=seam_violations(row,run)');
verify=replaceOnce(verify,'    detector_controls()','    detector_controls()\n    seam_controls()');
if (!render.endsWith('}') || !verify.includes('if failed: sys.exit(1)')) throw Error('Incomplete TR03');
const controlsOnly=process.argv.includes('--self-test');
if (controlsOnly) {
    const main=verify.indexOf("if __name__=='__main__':");
    if (main<0) throw Error('Missing TR03 control entry');
    verify=verify.slice(0,main)+'\ndetector_controls()\nseam_controls()';
}
const result=spawnSync('python',['-B','-X','utf8','-u','-c',verify],{
    cwd:fileURLToPath(new URL('../',import.meta.url)),
    input:'('+render+'\n)()',stdio:['pipe','inherit','inherit'],env:{...process.env,OPENBLAS_NUM_THREADS:'1'}
});
if (result.error) throw result.error;
if (result.status!==0) process.exitCode=result.status ?? 1;
else if (!controlsOnly) await import('./validate_v19x_bgm_leitmotif_dsp.mjs');
