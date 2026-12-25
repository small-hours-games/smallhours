#!/usr/bin/env python3
"""Beat map for a dance (LOBBY_SHOWS with `drops`) in a song that keeps a nearly steady tempo.

    python3 scripts/steady-beatmap.py music/lobby/LGTM-remix.mp3 --title "LGTM remix" --bpm 112.1 \
        --drop 16.94:17.34 --drop 94.34:94.34 > public/shows/lgtm-remix.json

Needs numpy and ffmpeg only (song-beatmap.py, for songs that drift a lot, needs librosa).

--drop JUMP:FIRST is a drop: the bass hit they jump on, and the first beat of its first bar. Rough
times will do (within 60 ms). From the first drop the beat is followed through the song by its kicks
and hi-hats, sixteen beats at a time, then every beat is put on a line through the clear kicks
around it. Before the first drop the tempo is carried back. How well it fits goes to stderr.
"""
import argparse
import json
import subprocess
import sys

import numpy as np

SR, HOP = 16000, 16


def band(spec, freqs, n, lo, hi):
    part = spec.copy()
    part[(freqs < lo) | (freqs > hi)] = 0
    return np.fft.irfft(part, n)


def envelope(x, width):
    return np.sqrt(np.maximum(0, np.convolve(x ** 2, np.ones(width) / width, 'same')))[::HOP]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('audio')
    ap.add_argument('--bpm', type=float, required=True)
    ap.add_argument('--drop', action='append', required=True, metavar='JUMP:FIRST')
    ap.add_argument('--title', default='')
    args = ap.parse_args()

    # Decoded the way browsers do it: ffmpeg trims the encoder delay from the LAME header.
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', args.audio, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], check=True, capture_output=True).stdout
    x = np.frombuffer(raw, 'f4').astype(float)
    spec, freqs = np.fft.rfft(x), np.fft.rfftfreq(len(x), 1 / SR)
    low = envelope(band(spec, freqs, len(x), 30, 130), 160)
    at = np.arange(len(low)) * HOP / SR
    rise = np.r_[np.zeros(8), np.maximum(0, low[8:] - low[:-8])]

    high = envelope(band(spec, freqs, len(x), 2000, 7900), 80)
    tick = np.r_[np.zeros(3), np.maximum(0, high[3:] - high[:-3])]
    both = rise / rise.std() + 0.7 * tick / tick.std()

    def kick(t, reach=0.06):
        m = np.where((at > t - reach) & (at < t + reach))[0]
        if not len(m):
            return t, 0.0
        j = m[np.argmax(rise[m])]
        return at[j], rise[j]

    def fits(t, period):
        """How well sixteen beats around t sit on what is heard, half-beats counting less."""
        total = 0
        for k in range(-8, 8):
            for c, weight in ((t + k * period, 1), (t + (k + 0.5) * period, 0.4)):
                m = both[max(0, int((c - 0.02) * SR / HOP)):max(0, int((c + 0.02) * SR / HOP))]
                total += weight * (m.max() if len(m) else 0)
        return total

    duration, period = len(x) / SR, 60 / args.bpm
    drops = [[float(v) for v in d.split(':')] for d in args.drop]
    start = drops[0][1]
    k = np.arange(32)
    first = np.array([kick(t)[0] for t in start + k * period])
    period, start = np.polyfit(k, first, 1)
    # Follow the song, four beats at a time.
    marks, t, n = [(0, start), (8, start + 8 * period)], start + 8 * period, 8
    while t + 12 * period < duration:
        d = max(np.arange(-0.03, 0.0301, 0.005), key=lambda d: max(fits(t + 4 * period + d, period * q) for q in (0.996, 1, 1.002)))
        t, n = t + 4 * period + d, n + 4
        marks.append((n, t))
    count = n + int((duration - t) / period) + 1
    idx = np.arange(count)
    beats = np.interp(idx, *zip(*marks))
    beats[n:] = t + (idx[n:] - n) * period
    # Onto the kicks: a straight line through the clear ones within twelve beats.
    hits = np.array([kick(b, 0.045) for b in beats])
    clear = hits[:, 1] > 0.35 * np.median(hits[:32, 1])
    off = hits[:, 0] - beats
    out = beats.copy()
    for b in idx:
        near = np.where(clear & (np.abs(idx - b) <= 12))[0]
        near = near[np.abs(off[near] - np.median(off[near])) < 0.02] if len(near) else near
        out[b] = np.polyval(np.polyfit(near, hits[near, 0], 1), b) if len(near) >= 8 and near.min() <= b <= near.max() else np.nan
    known = ~np.isnan(out)
    beats += np.interp(idx, idx[known], (out - beats)[known])
    beats = np.convolve(np.pad(beats, 4, 'reflect', reflect_type='odd'), np.ones(9) / 9, 'valid')
    miss = np.abs(hits[clear, 0] - beats[clear]) * 1000
    print(f'{count} beats from the drop, {clear.sum()} with a clear kick: half of those within {np.median(miss):.1f} ms, nine in ten within {np.percentile(miss, 90):.1f} ms', file=sys.stderr)

    before = int(beats[0] / period)
    before -= before % 4
    beats = np.r_[beats[0] - (before - np.arange(before)) * period, beats]
    beats = beats[beats < duration - 0.05]
    spots = []
    for jump, bar in drops:
        beat = int(np.argmin(np.abs(beats - bar)))
        spots.append({'jump': round(float(kick(jump)[0]), 3), 'beat': beat})
        print(f"drop: jump at {spots[-1]['jump']}, beat {beat} at {beats[beat]:.3f}, {beat % 4} beats into its bar", file=sys.stderr)

    # Each bar: d with the bass in, b without it (before the first drop, and in breaks of two bars or more).
    level = []
    for i in range(0, len(beats), 4):
        a, b = beats[i], beats[i + 4] if i + 4 < len(beats) else duration
        level.append(low[(at >= a) & (at < b)].mean())
    top = np.percentile(level, 90)
    first_bar = spots[0]['beat'] // 4
    quiet = [i < first_bar or v < 0.3 * np.median(level[first_bar:]) for i, v in enumerate(level)]
    bars = ''.join('b' if q and (i < first_bar or quiet[i - 1] or (i + 1 < len(quiet) and quiet[i + 1])) else 'd' for i, q in enumerate(quiet))
    json.dump({
        'title': args.title, 'duration': round(duration, 3), 'bpm': round(60 / period, 2),
        'dropBeat': spots[0]['beat'], 'dropTime': round(float(beats[spots[0]['beat']]), 3), 'firstBar': 0,
        'drops': spots, 'bars': bars, 'energy': ''.join(str(int(min(9, 9 * v / top))) for v in level), 'beats': [round(float(b), 3) for b in beats],
    }, sys.stdout, separators=(',', ':'))
    print()


if __name__ == '__main__':
    main()
