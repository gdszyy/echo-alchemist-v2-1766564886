import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { rig } from './bgm_node_rig.mjs';
import { createBgmSampler } from '../src/audio/bgm_sampler.js';

const read = url => readFileSync(fileURLToPath(new URL('../'+url,import.meta.url)));
export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export const pack = JSON.parse(read('assets/audio/manifest.json'));
export const entry = JSON.parse(read(pack.instruments.entry));
export const index = JSON.parse(read(entry.manifest));
export const roles = Object.keys(pack.instruments.roles);
const files = new Map(index.zones.map(z => [z.url,read(z.url)]));
const metadata = new Map(index.zones.map(z => [z.sha256,z]));
export const turn = () => new Promise(resolve => setImmediate(resolve));

function fixtureIO({mutate, mutateEntry, badFetch, badDecode, waitDecode} = {}) {
    const version = structuredClone(index);
    mutate?.(version.zones,version);
    const body = Buffer.from(JSON.stringify(version));
    const reference = structuredClone(entry);
    mutateEntry?.(reference);
    const pointer = Buffer.from(JSON.stringify({...reference,manifestSha256:sha(body)}));
    const manifest = {instruments:{...pack.instruments,manifestSha256:sha(pointer)}};
    const calls = [];
    const peak = {fetch:0,decode:0};
    let fetching = 0, decoding = 0;
    const fetchImpl = async url => {
        calls.push(url);
        peak.fetch = Math.max(peak.fetch,++fetching);
        await turn();
        fetching--;
        if (badFetch?.(url)) return {ok:false,status:404};
        return new Response(url === pack.instruments.entry ? pointer : url === entry.manifest ? body : files.get(url));
    };
    const ctx = {
        async decodeAudioData(data) {
            const z = metadata.get(sha(new Uint8Array(data)));
            peak.decode = Math.max(peak.decode,++decoding);
            await turn();
            await waitDecode?.(z);
            decoding--;
            if (!z || badDecode?.(z)) throw Error('injected decode error');
            return {numberOfChannels:z.channels,length:z.frames,duration:z.frames/44100,sampleRate:44100,
                getChannelData:() => new Float32Array(z.frames)};
        },
        createBuffer(numberOfChannels,length,sampleRate) {
            const data = new Float32Array(length);
            return {numberOfChannels,length,sampleRate,duration:length/sampleRate,getChannelData:() => data};
        },
    };
    return {ctx,fetchImpl,manifest,calls,peak};
}

export function fixture(options = {}) {
    const {ctx,fetchImpl,manifest,calls,peak} = fixtureIO(options);
    const bank = createBgmSampler(ctx,{fetchImpl,maxDecodedBytes:options.maxDecodedBytes});
    return {bank,manifest,calls,peak};
}

export async function boundRig(quality, {maxDecodedBytes,badFetch} = {}) {
    const r = rig(quality);
    const {ctx,fetchImpl,manifest} = fixtureIO({badFetch});
    const bank = r.synth.sampler;
    bank.fetchImpl = fetchImpl;
    r.ctx.decodeAudioData = ctx.decodeAudioData;
    if (maxDecodedBytes !== undefined) bank.maxBytes = maxDecodedBytes;
    await r.music.loadSamples(manifest);
    return r;
}
