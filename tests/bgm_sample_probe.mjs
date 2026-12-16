import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function runProbe(mode, probe) {
    const result = spawnSync('python',['-B','-X','utf8','-u','tests/bgm_sample_chrome.py',mode],{
        cwd:fileURLToPath(new URL('../',import.meta.url)),
        input:'('+probe.toString()+'\n)',encoding:'utf8',stdio:['pipe','inherit','inherit'],
        env:{...process.env,OPENBLAS_NUM_THREADS:'1'},
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
}
