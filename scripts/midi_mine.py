#!/usr/bin/env python3
"""
scripts/midi_mine.py — Zero-dependency Python 3 SMF Format-0/1 truncation-safe parser & music feature miner.

Aligned with:
  - docs/architecture/music_processing/boss_midi_deep_mining_INDEX.md
  - docs/architecture/music_processing/clip_library_arranger_spec.md
  - docs/architecture/music_processing/music_asset_delivery_spec_v0.1.md (SHA1 duplicate guard MUS-VALID-02)

Capabilities:
  - Parses a single .mid file, multiple .mid files, or an entire directory of .mid stem files.
  - Strict SMF Format-0 / Format-1 truncation protection & integrity validation (MThd/MTrk bounds, VLQ bounds,
    event payload bounds, track count verification, End-of-Track verification).
  - SHA1 hash deduplication (duplicates preserved for provenance, excluded from aggregate weighting).
  - Extracts BPM / tempo map, time signature(s), total duration & bar count, root pitch & relative scale
    histogram (semitone offsets 0..11), pitch register, velocity min/med/max, median note duration,
    16th-note grid onset density vector (step 0..15), bar repetition metrics, CC summary,
    arranger clip hints, and first-half (calm) vs second-half (rage) energy/density comparison.

Usage:
  python scripts/midi_mine.py path/to/file.mid --json
  python scripts/midi_mine.py path/to/stems_dir --root D --out report.json
  python scripts/midi_mine.py file1.mid file2.mid --strict --json
"""

from __future__ import annotations

import argparse
import bisect
import hashlib
import json
import math
import os
import statistics
import struct
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

NOTE_NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")
DEGREE_NAMES = ("1", "b2", "2", "b3", "3", "4", "b5", "5", "b6", "6", "b7", "7")

NOTE_NAME_TO_PC: Dict[str, int] = {
    "C": 0, "B#": 0,
    "C#": 1, "CS": 1, "DB": 1,
    "D": 2,
    "D#": 3, "DS": 3, "EB": 3,
    "E": 4, "FB": 4,
    "F": 5, "E#": 5,
    "F#": 6, "FS": 6, "GB": 6,
    "G": 7,
    "G#": 8, "GS": 8, "AB": 8,
    "A": 9,
    "A#": 10, "AS": 10, "BB": 10,
    "B": 11, "CB": 11,
}

# Scale templates (relative semitones from root)
SCALE_TEMPLATES: Dict[str, Tuple[int, ...]] = {
    "harmonic_minor": (0, 2, 3, 5, 7, 8, 11),
    "phrygian_dominant": (0, 1, 4, 5, 7, 8, 10),
    "phrygian": (0, 1, 3, 5, 7, 8, 10),
    "natural_minor": (0, 2, 3, 5, 7, 8, 10),
    "dorian": (0, 2, 3, 5, 7, 9, 10),
    "locrian_tritone": (0, 1, 3, 5, 6, 8, 10),
    "minor_pentatonic": (0, 3, 5, 7, 10),
    "major": (0, 2, 4, 5, 7, 9, 11),
}

SPARK_CHARS = "·▁▂▃▄▅▆▇█"


def midi_to_note_name(midi_num: int) -> str:
    pc = midi_num % 12
    octave = (midi_num // 12) - 1
    return f"{NOTE_NAMES[pc]}{octave}"


def parse_root_arg(root_str: Optional[str]) -> Optional[int]:
    if not root_str:
        return None
    cleaned = root_str.strip().upper().replace("♯", "#").replace("♭", "B")
    # Strip trailing octave digit if user passed e.g. "D2" or "E1"
    while len(cleaned) > 1 and cleaned[-1].isdigit():
        cleaned = cleaned[:-1]
    if cleaned in NOTE_NAME_TO_PC:
        return NOTE_NAME_TO_PC[cleaned]
    raise ValueError(f"Unsupported root note '{root_str}'. Expected e.g. D, D#, Eb, E, F.")


def compute_sha1_bytes(data: bytes) -> str:
    return hashlib.sha1(data).hexdigest()


def _read_vlq(data: bytes, pos: int, end: int) -> Tuple[int, int, Optional[str]]:
    """Read an SMF Variable-Length Quantity with strict bounds checking."""
    value = 0
    for idx in range(4):
        if pos >= end:
            return value, pos, f"truncated VLQ at byte offset {pos} (track end {end})"
        byte = data[pos]
        pos += 1
        value = (value << 7) | (byte & 0x7F)
        if not (byte & 0x80):
            return value, pos, None
        if idx == 3:
            return value, pos, f"malformed VLQ exceeding 4 bytes at offset {pos}"
    return value, pos, "malformed VLQ"


def _decode_text(raw: bytes) -> str:
    try:
        return raw.decode("utf-8").strip("\x00 ").strip()
    except UnicodeDecodeError:
        return raw.decode("latin-1", errors="replace").strip("\x00 ").strip()


def parse_smf_bytes(data: bytes, source_name: str = "<memory>") -> Dict[str, Any]:
    """
    Parse Standard MIDI File (SMF Format-0 / Format-1) bytes with truncation protection.
    Never raises on malformed/truncated SMF input; reports all issues in `integrity`.
    """
    file_bytes = len(data)
    sha1 = compute_sha1_bytes(data)
    issues: List[str] = []
    truncated = False

    if file_bytes < 14:
        return {
            "source": source_name,
            "integrity": {
                "ok": False,
                "truncated": True,
                "issues": [f"file too small for SMF MThd header ({file_bytes} < 14 bytes)"],
                "file_bytes": file_bytes,
                "format": None,
                "declared_tracks": 0,
                "parsed_tracks": 0,
                "ppq": None,
                "sha1": sha1,
            },
            "tempo_events": [],
            "time_signatures": [],
            "key_signatures": [],
            "tracks": [],
        }

    magic = data[0:4]
    if magic != b"MThd":
        return {
            "source": source_name,
            "integrity": {
                "ok": False,
                "truncated": False,
                "issues": [f"invalid SMF magic {magic!r} (expected b'MThd')"],
                "file_bytes": file_bytes,
                "format": None,
                "declared_tracks": 0,
                "parsed_tracks": 0,
                "ppq": None,
                "sha1": sha1,
            },
            "tempo_events": [],
            "time_signatures": [],
            "key_signatures": [],
            "tracks": [],
        }

    hdr_len = struct.unpack(">I", data[4:8])[0]
    if hdr_len < 6 or 8 + hdr_len > file_bytes:
        return {
            "source": source_name,
            "integrity": {
                "ok": False,
                "truncated": True,
                "issues": [f"truncated or invalid MThd length {hdr_len} (file_bytes={file_bytes})"],
                "file_bytes": file_bytes,
                "format": None,
                "declared_tracks": 0,
                "parsed_tracks": 0,
                "ppq": None,
                "sha1": sha1,
            },
            "tempo_events": [],
            "time_signatures": [],
            "key_signatures": [],
            "tracks": [],
        }

    smf_format, declared_tracks, division = struct.unpack(">HHH", data[8:14])
    if smf_format not in (0, 1):
        issues.append(f"non-standard SMF format {smf_format} (expected 0 or 1)")

    if division & 0x8000:
        # SMPTE division fallback
        fps_byte = (division >> 8) & 0xFF
        fps = -(fps_byte - 256) if fps_byte >= 128 else fps_byte
        ticks_per_frame = division & 0xFF
        ppq = max(1, int(fps * ticks_per_frame))
        issues.append(f"SMPTE division encountered ({fps} fps x {ticks_per_frame}); approximated ppq={ppq}")
    else:
        ppq = division
        if ppq <= 0:
            ppq = 480
            issues.append("invalid division=0; defaulted ppq=480")

    pos = 8 + hdr_len
    parsed_tracks = 0
    tracks_out: List[Dict[str, Any]] = []
    tempo_events: List[Tuple[int, int]] = []  # (tick, us_per_quarter)
    time_signatures: List[Tuple[int, int, int]] = []  # (tick, num, den)
    key_signatures: List[Tuple[int, int, int]] = []  # (tick, sf, mi)

    while pos < file_bytes and parsed_tracks < declared_tracks:
        if pos + 8 > file_bytes:
            truncated = True
            issues.append(f"truncated chunk header at byte {pos} (remaining {file_bytes - pos} < 8)")
            break

        chunk_id = data[pos : pos + 4]
        chunk_len = struct.unpack(">I", data[pos + 4 : pos + 8])[0]
        chunk_start = pos + 8
        chunk_end = chunk_start + chunk_len

        if chunk_end > file_bytes:
            truncated = True
            issues.append(
                f"truncated chunk {chunk_id!r} at track #{parsed_tracks}: declared {chunk_len} bytes, "
                f"available {file_bytes - chunk_start} bytes"
            )
            # Still clamp to file_bytes so we can inspect partial diagnostics if needed
            parse_end = file_bytes
        else:
            parse_end = chunk_end

        if chunk_id != b"MTrk":
            issues.append(f"skipped non-MTrk chunk {chunk_id!r} ({chunk_len} bytes)")
            pos = parse_end
            continue

        t_pos = chunk_start
        abs_tick = 0
        running_status: Optional[int] = None
        saw_eot = False
        track_name = ""
        instrument_name = ""
        notes: List[Dict[str, Any]] = []
        open_notes: Dict[Tuple[int, int], List[Tuple[int, int]]] = defaultdict(list)
        cc_events: List[Tuple[int, int, int, int]] = []  # (tick, ch, cc, val)
        programs: List[Tuple[int, int, int]] = []  # (tick, ch, program)
        channels_seen: Counter[int] = Counter()
        track_truncated = chunk_end > file_bytes

        while t_pos < parse_end:
            delta, t_pos, vlq_err = _read_vlq(data, t_pos, parse_end)
            if vlq_err is not None:
                truncated = True
                track_truncated = True
                issues.append(f"track #{parsed_tracks}: {vlq_err}")
                break
            abs_tick += delta

            if t_pos >= parse_end:
                truncated = True
                track_truncated = True
                issues.append(f"track #{parsed_tracks}: unexpected EOF expecting status byte at {t_pos}")
                break

            b = data[t_pos]

            # Meta Event
            if b == 0xFF:
                t_pos += 1
                if t_pos >= parse_end:
                    truncated = True
                    track_truncated = True
                    issues.append(f"track #{parsed_tracks}: truncated meta event type at {t_pos}")
                    break
                meta_type = data[t_pos]
                t_pos += 1
                m_len, t_pos, m_err = _read_vlq(data, t_pos, parse_end)
                if m_err is not None:
                    truncated = True
                    track_truncated = True
                    issues.append(f"track #{parsed_tracks}: meta 0x{meta_type:02X} {m_err}")
                    break
                if t_pos + m_len > parse_end:
                    truncated = True
                    track_truncated = True
                    issues.append(
                        f"track #{parsed_tracks}: truncated meta 0x{meta_type:02X} payload "
                        f"(need {m_len}, have {parse_end - t_pos})"
                    )
                    break
                payload = data[t_pos : t_pos + m_len]
                t_pos += m_len

                if meta_type == 0x2F:
                    saw_eot = True
                    break
                elif meta_type == 0x51 and m_len == 3:
                    us_per_q = (payload[0] << 16) | (payload[1] << 8) | payload[2]
                    if us_per_q > 0:
                        tempo_events.append((abs_tick, us_per_q))
                elif meta_type == 0x58 and m_len >= 2:
                    num = payload[0]
                    den = 1 << payload[1]
                    if num > 0 and den > 0:
                        time_signatures.append((abs_tick, num, den))
                elif meta_type == 0x59 and m_len == 2:
                    sf = struct.unpack("b", payload[0:1])[0]
                    mi = payload[1]
                    key_signatures.append((abs_tick, sf, mi))
                elif meta_type == 0x03 and not track_name:
                    track_name = _decode_text(payload)
                elif meta_type == 0x04 and not instrument_name:
                    instrument_name = _decode_text(payload)
                continue

            # SysEx Event
            if b in (0xF0, 0xF7):
                running_status = None
                t_pos += 1
                s_len, t_pos, s_err = _read_vlq(data, t_pos, parse_end)
                if s_err is not None:
                    truncated = True
                    track_truncated = True
                    issues.append(f"track #{parsed_tracks}: sysex {s_err}")
                    break
                if t_pos + s_len > parse_end:
                    truncated = True
                    track_truncated = True
                    issues.append(
                        f"track #{parsed_tracks}: truncated sysex payload (need {s_len}, have {parse_end - t_pos})"
                    )
                    break
                t_pos += s_len
                continue

            # Channel Voice Event (with Running Status support)
            if b >= 0x80:
                status = b
                t_pos += 1
                if status < 0xF0:
                    running_status = status
                else:
                    running_status = None
                    issues.append(f"track #{parsed_tracks}: unsupported system status 0x{status:02X} at {t_pos - 1}")
                    break
            else:
                if running_status is None:
                    truncated = True
                    track_truncated = True
                    issues.append(
                        f"track #{parsed_tracks}: data byte 0x{b:02X} without running status at {t_pos}"
                    )
                    break
                status = running_status

            msg_type = status & 0xF0
            channel = status & 0x0F
            data_len = 1 if msg_type in (0xC0, 0xD0) else 2
            if t_pos + data_len > parse_end:
                truncated = True
                track_truncated = True
                issues.append(
                    f"track #{parsed_tracks}: truncated event 0x{status:02X} "
                    f"(need {data_len} bytes, have {parse_end - t_pos})"
                )
                break

            d1 = data[t_pos]
            d2 = data[t_pos + 1] if data_len == 2 else 0
            t_pos += data_len

            if msg_type == 0x90 and d2 > 0:
                channels_seen[channel] += 1
                open_notes[(channel, d1)].append((abs_tick, d2))
            elif msg_type == 0x80 or (msg_type == 0x90 and d2 == 0):
                stack = open_notes.get((channel, d1))
                if stack:
                    start_tick, vel = stack.pop(0)
                    notes.append({
                        "start_tick": start_tick,
                        "end_tick": max(start_tick + 1, abs_tick),
                        "pitch": d1,
                        "velocity": vel,
                        "channel": channel,
                    })
            elif msg_type == 0xB0:
                cc_events.append((abs_tick, channel, d1, d2))
            elif msg_type == 0xC0:
                programs.append((abs_tick, channel, d1))

        # Close any still-open notes at track end
        for (ch, pitch), stack in open_notes.items():
            for start_tick, vel in stack:
                notes.append({
                    "start_tick": start_tick,
                    "end_tick": max(start_tick + 1, abs_tick),
                    "pitch": pitch,
                    "velocity": vel,
                    "channel": ch,
                })

        notes.sort(key=lambda n: (n["start_tick"], n["pitch"]))

        if not saw_eot:
            issues.append(f"track #{parsed_tracks}: missing End-of-Track meta event (FF 2F 00)")
            if track_truncated:
                truncated = True

        tracks_out.append({
            "index": parsed_tracks,
            "name": track_name or instrument_name or f"Track_{parsed_tracks}",
            "instrument_name": instrument_name,
            "channels": sorted(channels_seen.keys()),
            "primary_channel": channels_seen.most_common(1)[0][0] if channels_seen else None,
            "programs": [{"tick": t, "channel": c, "program": p} for t, c, p in programs],
            "cc_count": len(cc_events),
            "cc_events": cc_events,
            "notes": notes,
            "end_tick": abs_tick,
            "saw_eot": saw_eot,
            "truncated": track_truncated,
        })

        parsed_tracks += 1
        pos = parse_end
        if track_truncated:
            break

    if parsed_tracks < declared_tracks:
        truncated = True
        issues.append(f"declared {declared_tracks} tracks, only parsed {parsed_tracks}")

    ok = (not truncated) and (parsed_tracks == declared_tracks) and all(
        not tr["truncated"] for tr in tracks_out
    )

    return {
        "source": source_name,
        "integrity": {
            "ok": ok,
            "truncated": truncated,
            "issues": issues,
            "file_bytes": file_bytes,
            "format": smf_format,
            "declared_tracks": declared_tracks,
            "parsed_tracks": parsed_tracks,
            "ppq": ppq,
            "sha1": sha1,
        },
        "tempo_events": tempo_events,
        "time_signatures": time_signatures,
        "key_signatures": key_signatures,
        "tracks": tracks_out,
    }


def _build_tempo_timeline(
    tempo_events: Sequence[Tuple[int, int]], ppq: int
) -> Tuple[List[int], List[float], List[int]]:
    """Build piecewise-linear tick -> seconds lookup table from tempo events."""
    by_tick: Dict[int, int] = {}
    for tick, us in sorted(tempo_events, key=lambda x: x[0]):
        by_tick[tick] = us
    if 0 not in by_tick:
        by_tick[0] = 500_000  # 120 BPM SMF default

    ticks = sorted(by_tick.keys())
    us_list = [by_tick[t] for t in ticks]
    sec_list = [0.0]
    for i in range(1, len(ticks)):
        dt_ticks = ticks[i] - ticks[i - 1]
        dt_sec = (dt_ticks / float(ppq)) * (us_list[i - 1] / 1_000_000.0)
        sec_list.append(sec_list[-1] + dt_sec)
    return ticks, sec_list, us_list


def _tick_to_sec(
    tick: int, ppq: int, tempo_ticks: Sequence[int], tempo_secs: Sequence[float], tempo_us: Sequence[int]
) -> float:
    idx = bisect.bisect_right(tempo_ticks, tick) - 1
    if idx < 0:
        idx = 0
    dt = tick - tempo_ticks[idx]
    return tempo_secs[idx] + (dt / float(ppq)) * (tempo_us[idx] / 1_000_000.0)


def _infer_role(track_name: str, filename: str, channels: Sequence[int], pitches: Sequence[int]) -> Tuple[str, bool]:
    """Infer musical stem role and whether track is percussion/drums."""
    combined = f"{track_name} {filename}".lower()
    if 9 in channels:
        return ("percussion" if "perc" in combined else "drums"), True
    if any(k in combined for k in ("drum", "kick", "snare", "hat", "cymbal", "kit", "taiko", "tom")):
        return "drums", True
    if any(k in combined for k in ("perc", "shaker", "anvil", "clockwork", "woodblock")):
        return "percussion", True
    if any(k in combined for k in ("bass", "sub", "cello", "contrabass")):
        return "bass", False
    if any(k in combined for k in ("harmony", "chord", "piano", "harpsichord", "keyboard", "strings", "organ")):
        return "harmony", False
    if any(k in combined for k in ("lead", "melody", "synth", "vocal", "woodwind", "guitar", "bell")):
        return "lead", False
    if any(k in combined for k in ("pad", "drone", "choir", "atmos")):
        return "pad", False
    if "fx" in combined or "riser" in combined:
        return "fx", False
    if pitches:
        med = statistics.median(pitches)
        if med <= 50:
            return "bass", False
    return "other", False


def _estimate_root_pc(notes_by_role: List[Tuple[str, bool, List[Dict[str, Any]]]]) -> Optional[int]:
    """
    Estimate musical root pitch class (0..11) from non-percussion notes.
    Prioritizes bass/low register weighted by note duration and velocity.
    """
    bass_weights: Counter[int] = Counter()
    all_weights: Counter[int] = Counter()

    for role, is_perc, notes in notes_by_role:
        if is_perc:
            continue
        for n in notes:
            pc = n["pitch"] % 12
            dur_w = max(0.05, min(4.0, n["duration_sec"]))
            vel_w = max(0.2, n["velocity"] / 127.0)
            low_bonus = 2.4 if n["pitch"] <= 52 else (1.4 if n["pitch"] <= 62 else 1.0)
            w = dur_w * vel_w * low_bonus
            all_weights[pc] += w
            if role == "bass" or n["pitch"] <= 52:
                bass_weights[pc] += w * (2.0 if role == "bass" else 1.0)

    target = bass_weights if bass_weights else all_weights
    if not target:
        return None
    # Deterministic tie-breaker: highest weight, then lowest pc
    return max(target.items(), key=lambda kv: (round(kv[1], 6), -kv[0]))[0]


def _detect_scale(rel_counts: Counter[int]) -> Dict[str, Any]:
    total = sum(rel_counts.values())
    if total == 0:
        return {"name": "unknown", "fit_ratio": 0.0, "active_degrees": []}
    best_name = "unknown"
    best_score = -1.0
    for name, degrees in SCALE_TEMPLATES.items():
        in_scale = sum(rel_counts.get(d, 0) for d in degrees)
        fit = in_scale / float(total)
        # Slight penalty for missing characteristic degrees vs huge template
        coverage = sum(1 for d in degrees if rel_counts.get(d, 0) > 0) / float(len(degrees))
        score = fit * 0.85 + coverage * 0.15
        if score > best_score:
            best_score = score
            best_name = name
    in_best = sum(rel_counts.get(d, 0) for d in SCALE_TEMPLATES.get(best_name, ()))
    active = [d for d in range(12) if rel_counts.get(d, 0) > 0]
    return {
        "name": best_name,
        "fit_ratio": round(in_best / float(total), 4),
        "active_degrees": active,
        "active_degree_labels": [DEGREE_NAMES[d] for d in active],
    }


def _render_grid_ascii(counts: Sequence[int]) -> str:
    mx = max(counts) if counts else 0
    cells: List[str] = []
    for i in range(16):
        c = counts[i]
        if c <= 0 or mx <= 0:
            ch = SPARK_CHARS[0]
        else:
            idx = 1 + int(round((c / float(mx)) * (len(SPARK_CHARS) - 2)))
            ch = SPARK_CHARS[max(1, min(len(SPARK_CHARS) - 1, idx))]
        cells.append(ch + ("|" if i % 4 == 3 and i < 15 else ""))
    return "".join(cells)


def _compute_degree_stats(notes: Sequence[Dict[str, Any]], root_pc: int) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    rel_counter: Counter[int] = Counter()
    for n in notes:
        rel_counter[(n["pitch"] - root_pc) % 12] += 1
    total = sum(rel_counter.values())
    deg_map: Dict[str, Any] = {}
    for d in range(12):
        cnt = rel_counter.get(d, 0)
        deg_map[str(d)] = {
            "semitone": d,
            "degree": DEGREE_NAMES[d],
            "count": cnt,
            "ratio": round(cnt / float(total), 4) if total else 0.0,
        }
    top = [
        {
            "semitone": d,
            "degree": DEGREE_NAMES[d],
            "count": cnt,
            "ratio": round(cnt / float(total), 4) if total else 0.0,
        }
        for d, cnt in rel_counter.most_common(6)
    ]
    return deg_map, top


def _compute_half_stats(
    notes: Sequence[Dict[str, Any]],
    half_dur_sec: float,
    half_bars: float,
    ppq: int,
    root_pc: int,
    is_percussion: bool,
) -> Dict[str, Any]:
    count = len(notes)
    tps = ppq / 4.0  # ticks per 16th note
    grid_counts = [0] * 16
    for n in notes:
        step = int(round(n["start_tick"] / tps))
        grid_counts[step % 16] += 1

    eff_bars = max(1.0, half_bars)
    eff_sec = max(0.001, half_dur_sec)
    grid_density = [round(c / eff_bars, 4) for c in grid_counts]

    if count > 0:
        vels = [n["velocity"] for n in notes]
        mean_vel = statistics.mean(vels)
        med_vel = statistics.median(vels)
        density_nps = count / eff_sec
        notes_per_bar = count / eff_bars
        # Energy score combines note density and normalized velocity
        energy_score = density_nps * (mean_vel / 127.0)
    else:
        mean_vel = 0.0
        med_vel = 0.0
        density_nps = 0.0
        notes_per_bar = 0.0
        energy_score = 0.0

    _, top_deg = _compute_degree_stats([] if is_percussion else notes, root_pc)
    return {
        "note_count": count,
        "density_nps": round(density_nps, 4),
        "notes_per_bar": round(notes_per_bar, 4),
        "mean_velocity": round(mean_vel, 2),
        "median_velocity": round(med_vel, 2),
        "energy_score": round(energy_score, 4),
        "grid_counts": grid_counts,
        "grid_density": grid_density,
        "grid_ascii": _render_grid_ascii(grid_counts),
        "top_degrees": top_deg[:5],
    }


def _analyze_note_group(
    notes: Sequence[Dict[str, Any]],
    ppq: int,
    duration_sec: float,
    total_bars: float,
    ticks_per_bar: float,
    root_pc: int,
    is_percussion: bool,
    cc_events: Sequence[Tuple[int, int, int, int]] = (),
) -> Dict[str, Any]:
    """Compute complete musical feature block for a track, file, or aggregate."""
    count = len(notes)
    eff_sec = max(0.001, duration_sec)
    eff_bars = max(1.0, total_bars)
    tps = ppq / 4.0  # 16th-note step length in ticks

    pitches = [n["pitch"] for n in notes]
    vels = [n["velocity"] for n in notes]
    durs_sec = [n["duration_sec"] for n in notes]
    durs_beats = [max(0.0, (n["end_tick"] - n["start_tick"]) / float(ppq)) for n in notes]

    # Register
    if pitches:
        p_min, p_max = min(pitches), max(pitches)
        p_med = int(round(statistics.median(pitches)))
        octs = sorted({(p // 12) - 1 for p in pitches})
        reg = {
            "min_midi": p_min,
            "max_midi": p_max,
            "median_midi": p_med,
            "min_note": midi_to_note_name(p_min),
            "max_note": midi_to_note_name(p_max),
            "median_note": midi_to_note_name(p_med),
            "span_semitones": p_max - p_min,
            "octaves": octs,
            "label": f"{midi_to_note_name(p_min)}-{midi_to_note_name(p_max)} (med {midi_to_note_name(p_med)})",
        }
    else:
        reg = {
            "min_midi": None,
            "max_midi": None,
            "median_midi": None,
            "min_note": None,
            "max_note": None,
            "median_note": None,
            "span_semitones": 0,
            "octaves": [],
            "label": "empty",
        }

    # Velocity min / med / max
    if vels:
        vmin = int(min(vels))
        vmed = round(float(statistics.median(vels)), 2)
        vmax = int(max(vels))
        vmean = round(float(statistics.mean(vels)), 2)
    else:
        vmin, vmed, vmax, vmean = 0, 0.0, 0, 0.0

    # Duration stats
    if durs_sec:
        meddur_sec = round(float(statistics.median(durs_sec)), 4)
        min_dur = round(float(min(durs_sec)), 4)
        max_dur = round(float(max(durs_sec)), 4)
        med_beats = round(float(statistics.median(durs_beats)), 4)
        med_steps = round(med_beats * 4.0, 4)
    else:
        meddur_sec, min_dur, max_dur, med_beats, med_steps = 0.0, 0.0, 0.0, 0.0, 0.0

    # Pitch-class & relative degree histograms
    pc_counts = Counter(p % 12 for p in pitches)
    pitch_class_histogram = {NOTE_NAMES[i]: pc_counts.get(i, 0) for i in range(12)}
    primary_pitch = None
    if pitches:
        top_midi, top_cnt = Counter(pitches).most_common(1)[0]
        primary_pitch = {
            "midi": top_midi,
            "note": midi_to_note_name(top_midi),
            "pitch_class": NOTE_NAMES[top_midi % 12],
            "count": top_cnt,
        }

    deg_notes = [] if is_percussion else notes
    deg_map, top_degrees = _compute_degree_stats(deg_notes, root_pc)
    rel_counter = Counter((n["pitch"] - root_pc) % 12 for n in deg_notes)
    scale_info = _detect_scale(rel_counter) if not is_percussion else {
        "name": "percussion",
        "fit_ratio": 1.0,
        "active_degrees": [],
        "active_degree_labels": [],
    }

    # 16th-note onset grid (step 0..15) + bar pattern repetition (clip_library_arranger_spec alignment)
    grid_counts = [0] * 16
    bar_patterns: Dict[int, List[Tuple[int, int]]] = defaultdict(list)
    for n in notes:
        global_step = int(round(n["start_tick"] / tps))
        bar_idx = global_step // 16
        sib = global_step % 16
        grid_counts[sib] += 1
        rel_p = n["pitch"] if is_percussion else ((n["pitch"] - root_pc) % 12)
        bar_patterns[bar_idx].append((sib, rel_p))

    grid_density = [round(c / eff_bars, 4) for c in grid_counts]
    grid_share = [round(c / float(count), 4) if count else 0.0 for c in grid_counts]
    max_g = max(grid_counts) if grid_counts else 0
    active_steps = [
        i for i in range(16)
        if grid_counts[i] > 0 and (grid_density[i] >= 0.15 or (max_g > 0 and grid_counts[i] >= max_g * 0.25))
    ]

    # Unique vs repeated bar pattern ratio
    pattern_sigs = Counter(tuple(sorted(set(evts))) for evts in bar_patterns.values() if evts)
    active_bars = len(bar_patterns)
    unique_bars = len(pattern_sigs)
    unique_bar_ratio = round(unique_bars / float(active_bars), 4) if active_bars > 0 else 0.0
    repeat_bar_ratio = round(1.0 - unique_bar_ratio, 4) if active_bars > 0 else 0.0

    # Top repeated 1-bar clip bricks (aligned with clip_library_arranger_spec.md)
    top_clips = []
    for sig, freq in pattern_sigs.most_common(4):
        top_clips.append({
            "occurrences": freq,
            "events": [{"s": s, "p": p} for s, p in sig[:16]],
        })

    # First-half (calm) vs second-half (rage) comparison
    mid_sec = duration_sec / 2.0
    mid_bar = total_bars / 2.0
    first_notes = [n for n in notes if n["start_sec"] < mid_sec]
    second_notes = [n for n in notes if n["start_sec"] >= mid_sec]
    first_half = _compute_half_stats(first_notes, mid_sec, mid_bar, ppq, root_pc, is_percussion)
    second_half = _compute_half_stats(second_notes, duration_sec - mid_sec, total_bars - mid_bar, ppq, root_pc, is_percussion)

    if first_half["density_nps"] > 0:
        density_ratio = round(second_half["density_nps"] / first_half["density_nps"], 4)
    else:
        density_ratio = None if second_half["density_nps"] == 0 else float("inf")

    if first_half["energy_score"] > 0:
        energy_ratio = round(second_half["energy_score"] / first_half["energy_score"], 4)
    else:
        energy_ratio = None if second_half["energy_score"] == 0 else float("inf")

    vel_delta = round(second_half["mean_velocity"] - first_half["mean_velocity"], 2)

    if count == 0:
        arc_type = "empty"
    elif energy_ratio is None or (isinstance(energy_ratio, float) and math.isinf(energy_ratio)):
        arc_type = "late_entry" if second_half["note_count"] > 0 else "empty"
    elif energy_ratio >= 1.2:
        arc_type = "build"
    elif energy_ratio <= 0.8:
        arc_type = "inverted_drop"
    else:
        arc_type = "steady"

    # CC summary
    cc_counter = Counter(cc for _, _, cc, _ in cc_events)
    cc_summary = {
        "total_events": len(cc_events),
        "top_controllers": [{"cc": cc, "count": cnt} for cc, cnt in cc_counter.most_common(6)],
    }

    return {
        "note_count": count,
        "density_nps": round(count / eff_sec, 4),
        "notes_per_bar": round(count / eff_bars, 4),
        "is_percussion": is_percussion,
        "primary_pitch": primary_pitch,
        "pitch_class_histogram": pitch_class_histogram,
        "deg": deg_map,
        "top_degrees": top_degrees,
        "detected_scale": scale_info,
        "reg": reg,
        "vmin": vmin,
        "vmed": vmed,
        "vmax": vmax,
        "velocity": {
            "min": vmin,
            "median": vmed,
            "max": vmax,
            "mean": vmean,
        },
        "meddur": meddur_sec,
        "duration_stats": {
            "min_sec": min_dur,
            "median_sec": meddur_sec,
            "max_sec": max_dur,
            "median_beats": med_beats,
            "median_steps_16th": med_steps,
        },
        "grid": {
            "steps_per_bar": 16,
            "counts": grid_counts,
            "density": grid_density,
            "share": grid_share,
            "ascii": _render_grid_ascii(grid_counts),
            "active_steps": active_steps,
            "active_bars": active_bars,
            "unique_bar_ratio": unique_bar_ratio,
            "repeat_bar_ratio": repeat_bar_ratio,
        },
        "halves": {
            "split_time_sec": round(mid_sec, 4),
            "split_bar": round(mid_bar, 2),
            "first_half": first_half,
            "second_half": second_half,
            "calm": first_half,
            "rage": second_half,
            "comparison": {
                "density_ratio": None if (isinstance(density_ratio, float) and math.isinf(density_ratio)) else density_ratio,
                "energy_ratio": None if (isinstance(energy_ratio, float) and math.isinf(energy_ratio)) else energy_ratio,
                "velocity_delta": vel_delta,
                "note_delta": second_half["note_count"] - first_half["note_count"],
                "arc_type": arc_type,
            },
        },
        "cc": cc_summary,
        "clip_bricks": top_clips,
    }


def mine_midi_bytes(
    data: bytes,
    source_name: str = "<memory>",
    root_override_pc: Optional[int] = None,
) -> Dict[str, Any]:
    """Parse and mine musical features from SMF bytes."""
    parsed = parse_smf_bytes(data, source_name=source_name)
    integrity = parsed["integrity"]
    ppq = integrity["ppq"] or 480

    tempo_ticks, tempo_secs, tempo_us = _build_tempo_timeline(parsed["tempo_events"], ppq)
    tempo_map = [
        {
            "tick": t,
            "time_sec": round(s, 4),
            "us_per_quarter": us,
            "bpm": round(60_000_000.0 / float(us), 2),
        }
        for t, s, us in zip(tempo_ticks, tempo_secs, tempo_us)
    ]

    bpms = [entry["bpm"] for entry in tempo_map] or [120.0]

    # Time signatures
    ts_raw = sorted(parsed["time_signatures"], key=lambda x: x[0])
    if not ts_raw:
        ts_raw = [(0, 4, 4)]
    time_signatures = [
        {
            "tick": t,
            "time_sec": round(_tick_to_sec(t, ppq, tempo_ticks, tempo_secs, tempo_us), 4),
            "numerator": num,
            "denominator": den,
            "label": f"{num}/{den}",
        }
        for t, num, den in ts_raw
    ]
    primary_ts = time_signatures[0]
    ticks_per_bar = ppq * 4.0 * (primary_ts["numerator"] / float(primary_ts["denominator"]))

    # Annotate notes with absolute seconds
    max_tick = 0
    for tr in parsed["tracks"]:
        if tr["end_tick"] > max_tick:
            max_tick = tr["end_tick"]
        for n in tr["notes"]:
            n["start_sec"] = _tick_to_sec(n["start_tick"], ppq, tempo_ticks, tempo_secs, tempo_us)
            n["end_sec"] = _tick_to_sec(n["end_tick"], ppq, tempo_ticks, tempo_secs, tempo_us)
            n["duration_sec"] = max(0.0, n["end_sec"] - n["start_sec"])
            if n["end_tick"] > max_tick:
                max_tick = n["end_tick"]

    duration_sec = _tick_to_sec(max_tick, ppq, tempo_ticks, tempo_secs, tempo_us) if max_tick > 0 else 0.0
    total_bars_float = (max_tick / ticks_per_bar) if ticks_per_bar > 0 else 0.0
    total_bars_int = int(math.ceil(total_bars_float)) if total_bars_float > 0 else 0

    # Duration-weighted BPM median (handles tempo jitter accurately)
    weighted_bpms: List[Tuple[float, float]] = []
    for idx, entry in enumerate(tempo_map):
        seg_start = entry["time_sec"]
        seg_end = tempo_map[idx + 1]["time_sec"] if idx + 1 < len(tempo_map) else duration_sec
        seg_dur = max(0.001, seg_end - seg_start)
        weighted_bpms.append((entry["bpm"], seg_dur))
    weighted_bpms.sort(key=lambda x: x[0])
    total_w = sum(w for _, w in weighted_bpms)
    acc_w = 0.0
    bpm_median = bpms[0]
    for b_val, w in weighted_bpms:
        acc_w += w
        if acc_w >= total_w * 0.5:
            bpm_median = b_val
            break

    # Classify track roles & detect root
    basename = os.path.basename(source_name)
    role_entries: List[Tuple[Dict[str, Any], str, bool]] = []
    for tr in parsed["tracks"]:
        pitches = [n["pitch"] for n in tr["notes"]]
        role, is_perc = _infer_role(tr["name"], basename, tr["channels"], pitches)
        role_entries.append((tr, role, is_perc))

    detected_root_pc = _estimate_root_pc([(role, is_perc, tr["notes"]) for tr, role, is_perc in role_entries])
    root_pc = root_override_pc if root_override_pc is not None else (detected_root_pc if detected_root_pc is not None else 2)  # fallback D

    # Analyze each non-empty track
    track_reports: List[Dict[str, Any]] = []
    all_notes: List[Dict[str, Any]] = []
    pitched_notes: List[Dict[str, Any]] = []
    all_cc: List[Tuple[int, int, int, int]] = []

    for tr, role, is_perc in role_entries:
        all_notes.extend(tr["notes"])
        if not is_perc:
            pitched_notes.extend(tr["notes"])
        all_cc.extend(tr["cc_events"])

        if not tr["notes"] and tr["index"] == 0 and len(parsed["tracks"]) > 1:
            # Conductor / tempo track metadata
            track_reports.append({
                "index": tr["index"],
                "name": tr["name"],
                "role": "conductor",
                "channels": tr["channels"],
                "programs": tr["programs"],
                "saw_eot": tr["saw_eot"],
                "truncated": tr["truncated"],
                "note_count": 0,
            })
            continue

        tr_stats = _analyze_note_group(
            tr["notes"],
            ppq=ppq,
            duration_sec=duration_sec,
            total_bars=max(1.0, total_bars_float),
            ticks_per_bar=ticks_per_bar,
            root_pc=root_pc,
            is_percussion=is_perc,
            cc_events=tr["cc_events"],
        )
        track_reports.append({
            "index": tr["index"],
            "name": tr["name"],
            "role": role,
            "channels": tr["channels"],
            "programs": tr["programs"],
            "saw_eot": tr["saw_eot"],
            "truncated": tr["truncated"],
            **tr_stats,
        })

    # File-level summary (pitched notes for harmonic metrics; all notes for rhythmic/density metrics)
    file_all_stats = _analyze_note_group(
        all_notes,
        ppq=ppq,
        duration_sec=duration_sec,
        total_bars=max(1.0, total_bars_float),
        ticks_per_bar=ticks_per_bar,
        root_pc=root_pc,
        is_percussion=(len(pitched_notes) == 0 and len(all_notes) > 0),
        cc_events=all_cc,
    )
    if pitched_notes:
        pitched_stats = _analyze_note_group(
            pitched_notes,
            ppq=ppq,
            duration_sec=duration_sec,
            total_bars=max(1.0, total_bars_float),
            ticks_per_bar=ticks_per_bar,
            root_pc=root_pc,
            is_percussion=False,
            cc_events=all_cc,
        )
        # Keep rhythmic grid & halves across all voices, harmonic scale/deg/register from pitched voices
        file_all_stats["deg"] = pitched_stats["deg"]
        file_all_stats["top_degrees"] = pitched_stats["top_degrees"]
        file_all_stats["detected_scale"] = pitched_stats["detected_scale"]
        file_all_stats["pitch_class_histogram"] = pitched_stats["pitch_class_histogram"]
        file_all_stats["primary_pitch"] = pitched_stats["primary_pitch"]
        file_all_stats["pitched_reg"] = pitched_stats["reg"]

    # Build clip_library_arranger_spec compatible hints
    bass_tracks = [t for t in track_reports if t.get("role") == "bass" and t.get("note_count", 0) > 0]
    perc_tracks = [t for t in track_reports if t.get("is_percussion") and t.get("note_count", 0) > 0]
    harm_tracks = [t for t in track_reports if t.get("role") in ("harmony", "lead", "pad") and t.get("note_count", 0) > 0]

    arranger_hints = {
        "root_note": NOTE_NAMES[root_pc],
        "root_pc": root_pc,
        "root_source": "override" if root_override_pc is not None else ("auto_detected" if detected_root_pc is not None else "fallback_D"),
        "bpm": bpm_median,
        "time_signature": primary_ts["label"],
        "scale_semitones": file_all_stats["detected_scale"]["active_degrees"],
        "bass_active_steps": bass_tracks[0]["grid"]["active_steps"] if bass_tracks else [],
        "percussion_active_steps": perc_tracks[0]["grid"]["active_steps"] if perc_tracks else [],
        "harmony_active_steps": harm_tracks[0]["grid"]["active_steps"] if harm_tracks else [],
    }

    return {
        "file": source_name,
        "basename": basename,
        "sha1": integrity["sha1"],
        "is_duplicate": False,
        "duplicate_of": None,
        "integrity": integrity,
        "tempo": {
            "bpm_initial": bpms[0],
            "bpm_min": min(bpms),
            "bpm_median": bpm_median,
            "bpm_max": max(bpms),
            "tempo_map": tempo_map,
        },
        "time_signature": primary_ts["label"],
        "time_signatures": time_signatures,
        "duration_sec": round(duration_sec, 4),
        "total_ticks": max_tick,
        "total_bars": round(total_bars_float, 2),
        "total_bars_ceil": total_bars_int,
        "root": {
            "note": NOTE_NAMES[root_pc],
            "pitch_class": root_pc,
            "detected_note": NOTE_NAMES[detected_root_pc] if detected_root_pc is not None else None,
            "source": arranger_hints["root_source"],
        },
        "overall": file_all_stats,
        "tracks": track_reports,
        "arranger_hints": arranger_hints,
    }


def mine_midi_file(filepath: str | os.PathLike[str], root_override_pc: Optional[int] = None) -> Dict[str, Any]:
    path = Path(filepath)
    data = path.read_bytes()
    return mine_midi_bytes(data, source_name=str(path), root_override_pc=root_override_pc)


def collect_midi_files(inputs: Sequence[str], recursive: bool = True) -> List[Path]:
    found: List[Path] = []
    seen_paths: set[Path] = set()
    for raw in inputs:
        p = Path(raw)
        if p.is_file():
            rp = p.resolve()
            if rp not in seen_paths:
                seen_paths.add(rp)
                found.append(p)
        elif p.is_dir():
            iterator = p.rglob("*") if recursive else p.glob("*")
            for child in sorted(iterator):
                if child.is_file() and child.suffix.lower() in (".mid", ".midi"):
                    rp = child.resolve()
                    if rp not in seen_paths:
                        seen_paths.add(rp)
                        found.append(child)
        else:
            raise FileNotFoundError(f"Input path does not exist: {raw}")
    return found


def mine_paths(
    inputs: Sequence[str],
    root_str: Optional[str] = None,
    recursive: bool = True,
) -> Dict[str, Any]:
    """Mine one or more MIDI files/directories with SHA1 deduplication and aggregate summary."""
    root_override_pc = parse_root_arg(root_str)
    midi_files = collect_midi_files(inputs, recursive=recursive)

    seen_sha1: Dict[str, str] = {}
    file_reports: List[Dict[str, Any]] = []
    duplicates: List[Dict[str, Any]] = []

    # First pass: read raw bytes and compute SHA1; if root is not overridden and multiple stems exist,
    # determine a unified root across unique non-percussion stems (like Boss stem folders).
    raw_items: List[Tuple[Path, bytes, str]] = []
    for fpath in midi_files:
        data = fpath.read_bytes()
        sha1 = compute_sha1_bytes(data)
        raw_items.append((fpath, data, sha1))

    unified_root_pc = root_override_pc
    if unified_root_pc is None and len(raw_items) > 1:
        # Estimate shared root across all unique files first
        agg_role_notes: List[Tuple[str, bool, List[Dict[str, Any]]]] = []
        temp_seen: set[str] = set()
        for fpath, data, sha1 in raw_items:
            if sha1 in temp_seen:
                continue
            temp_seen.add(sha1)
            parsed = parse_smf_bytes(data, source_name=str(fpath))
            ppq = parsed["integrity"]["ppq"] or 480
            t_ticks, t_secs, t_us = _build_tempo_timeline(parsed["tempo_events"], ppq)
            for tr in parsed["tracks"]:
                for n in tr["notes"]:
                    n["start_sec"] = _tick_to_sec(n["start_tick"], ppq, t_ticks, t_secs, t_us)
                    n["end_sec"] = _tick_to_sec(n["end_tick"], ppq, t_ticks, t_secs, t_us)
                    n["duration_sec"] = max(0.0, n["end_sec"] - n["start_sec"])
                role, is_perc = _infer_role(tr["name"], fpath.name, tr["channels"], [n["pitch"] for n in tr["notes"]])
                agg_role_notes.append((role, is_perc, tr["notes"]))
        unified_root_pc = _estimate_root_pc(agg_role_notes)

    for fpath, data, sha1 in raw_items:
        rep = mine_midi_bytes(data, source_name=str(fpath), root_override_pc=unified_root_pc)
        if sha1 in seen_sha1:
            rep["is_duplicate"] = True
            rep["duplicate_of"] = seen_sha1[sha1]
            duplicates.append({
                "file": str(fpath),
                "basename": fpath.name,
                "sha1": sha1,
                "duplicate_of": seen_sha1[sha1],
                "policy": "MUS-VALID-02: provenance kept, excluded from aggregate weighting",
            })
        else:
            seen_sha1[sha1] = str(fpath)
        file_reports.append(rep)

    unique_reports = [r for r in file_reports if not r["is_duplicate"]]
    truncated_files = [r["file"] for r in file_reports if r["integrity"]["truncated"] or not r["integrity"]["ok"]]

    # Aggregate statistics over UNIQUE valid files only
    agg_bpms = [r["tempo"]["bpm_median"] for r in unique_reports if r["integrity"]["ok"]]
    agg_durations = [r["duration_sec"] for r in unique_reports if r["integrity"]["ok"]]
    agg_bars = [r["total_bars"] for r in unique_reports if r["integrity"]["ok"]]
    agg_grid_counts = [0] * 16
    agg_deg_counts: Counter[int] = Counter()
    total_notes_unique = 0

    for r in unique_reports:
        if not r["integrity"]["ok"]:
            continue
        ov = r["overall"]
        total_notes_unique += ov["note_count"]
        for i in range(16):
            agg_grid_counts[i] += ov["grid"]["counts"][i]
        for d_str, info in ov["deg"].items():
            agg_deg_counts[int(d_str)] += info["count"]

    max_bars_agg = max(agg_bars) if agg_bars else 1.0
    agg_grid_density = [round(c / max(1.0, max_bars_agg), 4) for c in agg_grid_counts]
    agg_deg_total = sum(agg_deg_counts.values())
    agg_top_degrees = [
        {
            "semitone": d,
            "degree": DEGREE_NAMES[d],
            "count": cnt,
            "ratio": round(cnt / float(agg_deg_total), 4) if agg_deg_total else 0.0,
        }
        for d, cnt in agg_deg_counts.most_common(6)
    ]

    final_root_pc = unified_root_pc if unified_root_pc is not None else (
        unique_reports[0]["root"]["pitch_class"] if unique_reports else 2
    )

    return {
        "schemaVersion": 1,
        "tool": "scripts/midi_mine.py",
        "summary": {
            "total_files": len(file_reports),
            "unique_files_count": len(unique_reports),
            "duplicate_files_count": len(duplicates),
            "truncated_count": len(truncated_files),
            "all_integrity_ok": len(truncated_files) == 0 and len(file_reports) > 0,
            "truncated_files": truncated_files,
            "root_note": NOTE_NAMES[final_root_pc],
            "root_pitch_class": final_root_pc,
            "bpm_min": min(agg_bpms) if agg_bpms else None,
            "bpm_median": round(float(statistics.median(agg_bpms)), 2) if agg_bpms else None,
            "bpm_max": max(agg_bpms) if agg_bpms else None,
            "time_signature": unique_reports[0]["time_signature"] if unique_reports else "4/4",
            "duration_sec_max": round(max(agg_durations), 4) if agg_durations else 0.0,
            "total_bars_max": round(max(agg_bars), 2) if agg_bars else 0.0,
            "total_notes_unique": total_notes_unique,
            "detected_scale": _detect_scale(agg_deg_counts),
            "top_degrees": agg_top_degrees,
            "aggregate_grid": {
                "counts": agg_grid_counts,
                "density": agg_grid_density,
                "ascii": _render_grid_ascii(agg_grid_counts),
            },
        },
        "duplicates": duplicates,
        "files": file_reports,
    }


def _print_human_report(report: Dict[str, Any]) -> None:
    s = report["summary"]
    integrity_str = (
        "OK (0 truncated)"
        if s["all_integrity_ok"]
        else f"FAIL ({s['truncated_count']} truncated)"
    )
    print("=" * 76)
    print(
        f"[midi_mine] files={s['total_files']} (unique={s['unique_files_count']}, dup={s['duplicate_files_count']}) "
        f"| integrity={integrity_str}"
    )
    print(
        f"  Root={s['root_note']} | BPM={s['bpm_median']} ({s['bpm_min']}..{s['bpm_max']}) | "
        f"Sig={s['time_signature']} | Dur={s['duration_sec_max']}s | Bars={s['total_bars_max']} | "
        f"Scale={s['detected_scale']['name']} ({int(s['detected_scale']['fit_ratio']*100)}%)"
    )
    print(f"  Grid16: {s['aggregate_grid']['ascii']}")
    if s["top_degrees"]:
        deg_str = " ".join(f"{d['degree']}={int(d['ratio']*100)}%" for d in s["top_degrees"][:6])
        print(f"  TopDeg: {deg_str}")
    print("-" * 76)
    for f in report["files"]:
        integ = f["integrity"]
        dup_tag = f" [DUP of {os.path.basename(f['duplicate_of'])}]" if f["is_duplicate"] else ""
        status_tag = "OK" if integ["ok"] else ("TRUNCATED" if integ["truncated"] else "WARN")
        print(
            f"  * {f['basename']}{dup_tag} [{status_tag}, fmt={integ['format']}, ppq={integ['ppq']}, "
            f"bytes={integ['file_bytes']}, sha1={f['sha1'][:10]}]"
        )
        for tr in f["tracks"]:
            if tr.get("note_count", 0) == 0:
                continue
            h = tr["halves"]["comparison"]
            print(
                f"      - {tr['name']} ({tr['role']}): notes={tr['note_count']} ({tr['density_nps']}/s) "
                f"reg={tr['reg']['label']} vel={tr['vmin']}/{tr['vmed']}/{tr['vmax']} meddur={tr['meddur']}s "
                f"arc={h['arc_type']}(x{h['energy_ratio']})"
            )
            print(f"        grid16: {tr['grid']['ascii']}")
    print("=" * 76)


def main(argv: Optional[Sequence[str]] = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8", errors="replace")
            sys.stderr.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

    parser = argparse.ArgumentParser(
        description="Zero-dependency SMF Format-0/1 truncation-safe parser & music feature miner."
    )
    parser.add_argument("inputs", nargs="+", help="One or more .mid files or directories containing .mid files.")
    parser.add_argument("--root", default=None, help="Optional root note lock (e.g. D, E, F, D#, Bb).")
    parser.add_argument("--json", action="store_true", dest="as_json", help="Print structured JSON to stdout.")
    parser.add_argument("--out", default=None, help="Write structured JSON report to output file path.")
    parser.add_argument("--no-recursive", action="store_true", help="Do not scan directories recursively.")
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Exit with code 2 if any file fails truncation/integrity checks.",
    )
    args = parser.parse_args(argv)

    try:
        report = mine_paths(args.inputs, root_str=args.root, recursive=not args.no_recursive)
    except Exception as exc:
        print(f"[midi_mine] Error: {exc}", file=sys.stderr)
        return 1

    if args.out:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    if args.as_json:
        print(json.dumps(report, indent=2, ensure_ascii=False))
    else:
        _print_human_report(report)
        if args.out:
            print(f"[midi_mine] JSON written to: {args.out}")

    if args.strict and not report["summary"]["all_integrity_ok"]:
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
