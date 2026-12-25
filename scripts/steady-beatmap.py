#!/usr/bin/env python3
"""Beat map for a dance (LOBBY_SHOWS with `dance`) in a song that keeps a steady tempo.

    python3 scripts/steady-beatmap.py music/lobby/LGTM-remix.mp3 --title "LGTM remix" --bpm 112.1 \
        --round 16.94:17.34:16 --round 94.34:94.34:8 > public/shows/lgtm-remix.json

Needs numpy and ffmpeg only (song-beatmap.py, for songs that drift, needs librosa).

--round JUMP:FIRST:BARS is one round of the dance: the hit they jump on, the first beat of the first
bar, and how many bars of four they dance. Rough times will do (within 60 ms). The jump is moved to
the bass hit nearest to it. The beats of a round are a straight line through its kicks, so one
early or late kick does not move them; how far the kicks are from it is printed on stderr.
Between the rounds the beats are spread evenly, for the lights only.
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
    ap.add_argument('--round', action='append', required=True, metavar='JUMP:FIRST:BARS')
    ap.add_argument('--title', default='')
    args = ap.parse_args()

    # Decoded the way browsers do it: ffmpeg trims the encoder delay from the LAME header.
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', args.audio, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], check=True, capture_output=True).stdout
    x = np.frombuffer(raw, 'f4').astype(float)
    spec, freqs = np.fft.rfft(x), np.fft.rfftfreq(len(x), 1 / SR)
    low = envelope(band(spec, freqs, len(x), 30, 130), 160)
    at = np.arange(len(low)) * HOP / SR
    rise = np.r_[np.zeros(8), np.maximum(0, low[8:] - low[:-8])]

    def kick(t, reach=0.06):
        m = np.where((at > t - reach) & (at < t + reach))[0]
        j = m[np.argmax(rise[m])]
        return at[j], rise[j]

    period, rounds, lines = 60 / args.bpm, [], []
    for spec_ in args.round:
        jump, first, bars = spec_.split(':')
        first, bars = float(first), int(bars)
        k = np.arange(bars * 4)
        line = np.array([period, first])
        for _ in range(4):
            hits = np.array([kick(t) for t in np.polyval(line, k)])
            good = hits[:, 1] > 0.35 * np.median(hits[:, 1])
            off = hits[:, 0] - np.polyval(line, k)
            good &= np.abs(off - np.median(off[good])) < 0.03
            line = np.polyfit(k[good], hits[good, 0], 1)
        off = (hits[good, 0] - np.polyval(line, k[good])) * 1000
        jump = kick(float(jump))[0]
        print(f'round at {jump:.3f}: {good.sum()} of {len(k)} kicks used, {60 / line[0]:.2f} bpm, kicks off the line by {np.abs(off).mean():.1f} ms on average, {np.abs(off).max():.1f} at most', file=sys.stderr)
        lines.append(line)
        rounds.append({'jump': round(float(jump), 3), 'bars': bars})

    # The rounds on one row of beats, counted from the first round's first bar.
    duration, beats, start = len(x) / SR, [], lines[0][1]
    before = int(start / lines[0][0])
    before -= before % 4
    beats += [start - (before - i) * lines[0][0] for i in range(before)]
    for r, (line, spot) in enumerate(zip(lines, rounds)):
        spot['beat'] = len(beats)
        beats += [float(np.polyval(line, i)) for i in range(spot['bars'] * 4)]
        end = lines[r + 1][1] if r + 1 < len(lines) else duration
        gap = end - (beats[-1] + line[0])
        n = max(1, round(gap / line[0] / 4)) * 4 if r + 1 < len(lines) else int(gap / line[0])
        step = gap / n if r + 1 < len(lines) else line[0]
        beats += [beats[-1] + line[0] + i * step for i in range(n)]

    bars, energy, loud = '', '', []
    for i in range(0, len(beats), 4):
        a, b = beats[i], beats[i + 4] if i + 4 < len(beats) else duration
        loud.append(low[(at >= a) & (at < b)].mean())
        bars += 'd' if any(r['beat'] <= i < r['beat'] + r['bars'] * 4 for r in rounds) else 'b'
    top = np.percentile(loud, 90)
    energy = ''.join(str(int(min(9, 9 * v / top))) for v in loud)
    json.dump({
        'title': args.title, 'duration': round(duration, 3), 'bpm': round(60 / lines[0][0], 2),
        'dropBeat': rounds[0]['beat'], 'dropTime': round(beats[rounds[0]['beat']], 3), 'firstBar': 0,
        'rounds': rounds, 'bars': bars, 'energy': energy, 'beats': [round(b, 3) for b in beats],
    }, sys.stdout, separators=(',', ':'))
    print()


if __name__ == '__main__':
    main()
