import { DARK_ALCHEMY_SFX_SLOTS, SFX_PRELOAD } from './audio_pack_manifest.js';

// Fetch and decode have separate budgets. A new manifest does not reset the
// number of in-flight jobs (decodeAudioData itself cannot be cancelled).
function pool(limit) {
    const queue = [];
    let active = 0;
    function pump() {
        while (active < limit && queue.length) {
            const { job, resolve, reject } = queue.shift();
            active++;
            Promise.resolve().then(job).then(resolve, reject).finally(() => {
                active--;
                pump();
            });
        }
    }
    return {
        run(job) {
            return new Promise((resolve, reject) => {
                queue.push({ job, resolve, reject });
                pump();
            });
        },
        cancel() {
            for (const pending of queue.splice(0)) pending.resolve(null);
        },
    };
}

export class SfxPackLoader {
    constructor(ctx, fetchImpl) {
        this.ctx = ctx;
        this.fetchImpl = fetchImpl;
        this.buffers = new Map();
        this.pending = new Map();
        this.failed = new Set();
        this.network = pool(SFX_PRELOAD.fetchLimit);
        this.decoding = pool(SFX_PRELOAD.decodeLimit);
    }

    reset() {
        this.controller?.abort();
        this.controller = null;
        this.network.cancel();
        this.decoding.cancel();
        this.pending.clear();
        this.buffers.clear();
        this.failed.clear();
    }

    async prepare(pack, preload) {
        const key = JSON.stringify([pack.packName, pack.version, pack.sfx]);
        if (this.key !== key) {
            this.reset();
            this.key = key;
            this.controller = new AbortController();
        }
        const { signal } = this.controller;
        const batch = urls => Promise.all([...new Set(urls)].map(url => this.load(url)));
        if (preload !== 'critical') {
            await batch(Object.values(pack.sfx).flatMap(slot => slot.urls));
            return;
        }
        await batch(Object.keys(DARK_ALCHEMY_SFX_SLOTS).flatMap(id =>
            pack.sfx[id].urls.slice(0, SFX_PRELOAD.baseVariants)));
        if (!signal.aborted) {
            await batch(SFX_PRELOAD.firstUse.flatMap(id => pack.sfx[id]?.urls.slice(0, 1) ?? []));
        }
    }

    load(url) {
        if (!url || !this.controller || !this.fetchImpl || !this.ctx.decodeAudioData || this.failed.has(url)) {
            return Promise.resolve(null);
        }
        if (this.buffers.has(url)) return Promise.resolve(this.buffers.get(url));
        if (this.pending.has(url)) return this.pending.get(url);
        const { signal } = this.controller;
        const task = this.network.run(async () => {
            if (signal.aborted) return null;
            const response = await this.fetchImpl(url, { signal });
            if (!response?.ok) throw new Error('HTTP ' + response?.status);
            return response.arrayBuffer();
        }).then(data => {
            if (signal.aborted) return null;
            return this.decoding.run(() => signal.aborted ? null : this.ctx.decodeAudioData(data));
        }).then(buffer => {
            if (signal.aborted) return null;
            if (!buffer) throw new Error('Empty audio buffer');
            this.buffers.set(url, buffer);
            return buffer;
        }).catch(() => {
            if (!signal.aborted) this.failed.add(url);
            return null;
        }).finally(() => {
            if (this.pending.get(url) === task) this.pending.delete(url);
        });
        this.pending.set(url, task);
        return task;
    }
}
