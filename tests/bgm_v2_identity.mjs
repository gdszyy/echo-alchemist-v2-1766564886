import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {entry, index, pack, sha} from './bgm_sample_fixture.mjs';

const raw = path => readFileSync(resolve(import.meta.dirname,'..',path));
const json = path => JSON.parse(raw(path).toString().replace(/^\uFEFF/,''));
const byId = rows => new Map(rows.map(row=>[row.assetId,row]));

export function verifyV2Identity() {
    const baseline = json('scratch/bgm_sample_audit/t12b1_ogg_sha_baseline.json');
    const verified = byId(json('scratch/bgm_cc0_sources/verified_sources_v2.json').files);
    const probes = byId(json('scratch/bgm_sample_audit/v2_probe_report.json').files);
    const pointer = pack.instruments;
    const text = raw(entry.provenance).toString();
    const ledger = JSON.parse(text);
    const rows = byId(ledger.files);
    const drums = [];
    const plucks = [];

    assert.equal(pointer.version,2);
    assert.equal(pointer.roles.perc,36);
    assert.equal(sha(raw(pointer.entry)),pointer.manifestSha256);
    assert.equal(sha(raw(entry.manifest)),entry.manifestSha256);
    assert.equal(sha(text),entry.provenanceSha256);
    for (const part of [pointer,entry,index,ledger]) {
        assert.equal(part.fileCount,144);
        assert.equal(part.packHash,entry.packHash);
        assert.deepEqual(part.roles,pointer.roles);
        assert.equal(part.audioBytes,entry.audioBytes);
    }
    // Use the exact canonical decimal text (Python writes 0.0 and 1e-05).
    const records = text.slice(text.indexOf('"files":')+8,text.lastIndexOf(',"packHash":'));
    assert.deepEqual(JSON.parse(records),ledger.files);
    assert.equal(sha(records),ledger.signature);
    const unsigned = records.replace(/,"outputPath":"[^"]+"/g,'');
    assert.equal(sha('{"recipe":"'+ledger.recipeSha256+'","records":'+unsigned+
        ',"selection":"'+ledger.selectionSha256+'"}'),entry.packHash);
    assert.equal(rows.size,144);
    assert.equal(new Set(index.zones.map(z=>z.id)).size,144);
    assert.equal(index.zones.length,144);
    assert.equal(verified.size,35);
    assert.equal(probes.size,35);
    assert.equal(Object.keys(baseline.oggs).length,124);
    let oldBytes = 0;
    for (const [file,expected] of Object.entries(baseline.oggs)) {
        const bytes = raw(file);
        assert.deepEqual({sha256:sha(bytes),bytes:bytes.length},expected);
        oldBytes += bytes.length;
    }
    assert.equal(oldBytes,4305564);
    let audioBytes = 0, inherited = 0;
    const evidence = new Set();
    for (const zone of index.zones) {
        const row = rows.get(zone.id);
        const file = raw(zone.url);
        audioBytes += file.length;
        assert.equal(row.outputPath,zone.url);
        assert.equal(row.outputBytes,zone.bytes);
        assert.equal(row.outputSha256,zone.sha256);
        assert.equal(file.length,zone.bytes);
        assert.equal(sha(file),zone.sha256);
        assert.equal(row.license.spdx,'CC0-1.0');
        assert.equal(sha(raw(row.license.evidencePath)),row.license.evidenceSha256);
        evidence.add(row.license.evidencePath);
        assert.equal(row.measurements.clipCount,0);
        assert(row.measurements.truePeakDbtp<=-1.5);
        if (row.inheritedFrom) {
            assert.equal(row.inheritedFrom,baseline.packHash);
            assert.equal(baseline.oggs[zone.url.replace(entry.packHash,baseline.packHash)].sha256,zone.sha256);
            inherited++;
            continue;
        }
        const source = verified.get(zone.id);
        const wav = raw('scratch/bgm_cc0_sources/'+source.localPath);
        assert.equal(sha(wav),source.sha256);
        assert.equal(wav.length,source.bytes);
        assert.equal(row.source.sha256,source.sha256);
        assert.equal(probes.get(zone.id).sha256,source.sha256);
        if (zone.role==='pluck') plucks.push(zone);
        else {
            assert.equal(zone.role,'perc');
            assert.equal(zone.playbackMode,'oneShot');
            drums.push(zone);
        }
    }
    assert.deepEqual([inherited,drums.length,plucks.length,evidence.size],[109,24,11,4]);
    assert.equal(audioBytes,entry.audioBytes);
    const total = audioBytes + raw(pointer.entry).length + raw(entry.manifest).length + raw(entry.provenance).length;
    assert.equal(total,pointer.totalBytes);
    assert.equal(total,entry.totalBytes);
    assert(total<=6500000);
    console.log('v2',entry.packHash,'OGG',audioBytes,'total',total,'v1 unchanged 124/124 inherited 109 new CC0 35 licenses 4');
    return {drums,plucks,rows,probes};
}
