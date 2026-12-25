#!/usr/bin/env python3
"""How far the singer's mouth is open, and how wide, for every moment of a lobby song.

Reads the separated vocals (demucs) and adds a "mouth" track to the song's lyrics file:
  python3 scripts/song-mouth.py vocals.wav public/shows/<song>.lyrics.json      (needs numpy and ffmpeg)

mouth.open: one digit per step, 0 shut to 9 wide open, from the loudness of the voice.
mouth.wide: one digit per step, 0 round lips (oo) to 9 stretched (ee), from the pitch of its colour.
"""
import json, re, subprocess, sys
import numpy as np

SR, RATE, FINE, N = 16000, 30, 100, 512
vocals, lyrics = sys.argv[1:3]
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', vocals, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
x = np.frombuffer(raw, np.float32)
hop = SR // FINE
pad = np.pad(x, (N // 2, N))
frames = np.stack([pad[i * hop:i * hop + N] * np.hanning(N) for i in range(len(x) // hop)])
power, freq = np.abs(np.fft.rfft(frames)) ** 2, np.fft.rfftfreq(N, 1 / SR)
# Vowels live in this band. S and T sounds are above it: the teeth are together then.
voice = (freq > 250) & (freq < 3200)
loud = np.sqrt(power[:, voice].sum(1))
loud = np.convolve(loud, np.hanning(7) / np.hanning(7).sum(), 'same')
# Compared with the loudest moment nearby, so quiet verses are articulated as clearly as choruses.
near = np.array([loud[max(0, i - 70):i + 70].max() for i in range(len(loud))])
near = np.maximum(near, np.percentile(loud, 90) * 0.3)
opened = np.clip((loud / near - 0.1) / 0.75, 0, 1) ** 0.8
colour = (power[:, voice] * freq[voice]).sum(1) / (power[:, voice].sum(1) + 1e-9)
sung = opened > 0.3
low, high = np.percentile(colour[sung], [10, 90])
wide = np.convolve(np.clip((colour - low) / (high - low), 0, 1), np.ones(7) / 7, 'same')
at = lambda v: ''.join(str(int(round(9 * v[min(len(v) - 1, round(i * FINE / RATE))]))) for i in range(int(len(v) * RATE / FINE)))
text = open(lyrics).read()
text = re.sub(r'"mouth":\{[^}]*\},\n', '', text)
track = '"mouth":' + json.dumps({'rate': RATE, 'open': at(opened), 'wide': at(wide)}, separators=(',', ':')) + ',\n'
open(lyrics, 'w').write(text.replace('"lines":[', track + '"lines":[', 1))
json.load(open(lyrics))
