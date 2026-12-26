#!/usr/bin/env python3
"""Make the card and chip sounds in public/cards/sounds/ from nothing but numpy.

    python3 scripts/card-sounds.py            # writes the ten files, prints their numbers
    python3 scripts/card-sounds.py --check    # writes nothing, fails if a file would differ

Every sound has its own seed, so the same files come out each time and changing one leaves the
others alone. draw, place, deck_redraw and win are older recordings and are not made here; the
levels below are set beside theirs (loudest 50 ms: draw -41, place -35, win -28 dB).
Mono, 16 bit, 32 kHz: card noise ends near 10 kHz, and ten files stay under 400 kB.
"""
import argparse
import io
import sys
import wave
import zlib
from pathlib import Path

import numpy as np

SR = 32000
OUT = Path(__file__).resolve().parent.parent / 'public' / 'cards' / 'sounds'


def empty(seconds):
    return np.zeros(int(SR * seconds))


def add(x, at, y, level=1.0):
    """Lay y into x at a time in seconds; what does not fit is left out."""
    i = int(at * SR)
    n = min(len(y), len(x) - i)
    if n > 0:
        x[i:i + n] += y[:n] * level


def noise(rng, seconds, centre, octaves):
    """Noise as a soft hill of octaves width around centre Hz, at an even level."""
    n = int(SR * seconds)
    f = np.fft.rfftfreq(n, 1 / SR)
    f[0] = 1
    s = np.fft.rfft(rng.standard_normal(n)) * np.exp(-0.5 * (np.log2(f / centre) / octaves) ** 2)
    x = np.fft.irfft(s, n)
    return x / np.sqrt(np.mean(x * x))


def hump(n, top, sharp=1.0):
    """0 up to 1 at the part `top` of the way, and down to 0."""
    t = np.linspace(0, 1, n)
    return np.where(t < top, np.sin(np.pi / 2 * t / top), np.cos(np.pi / 2 * (t - top) / (1 - top))) ** (2 * sharp)


def ring(seconds, modes, soft=0.0008):
    """A struck thing: (Hz, level, seconds to fade to a third) for each tone. soft: the attack."""
    t = np.arange(int(SR * seconds)) / SR
    x = sum(a * np.sin(2 * np.pi * f * t) * np.exp(-t / d) for f, a, d in modes)
    return x * (1 - np.exp(-t / soft)) * np.minimum(1, (seconds - t) / 0.01)


def tick(rng, centre, seconds=0.012, octaves=0.7):
    """The edge of one card letting go."""
    n = int(SR * seconds)
    return noise(rng, seconds, centre, octaves) * hump(n, 0.08, 1.5)


def thud(rng, hz=170, seconds=0.09):
    """Something light landing on felt over wood."""
    x = ring(seconds, [(hz, 1, 0.018), (hz * 1.7, 0.4, 0.011)], 0.002)
    add(x, 0, noise(rng, 0.02, 900, 1.0) * hump(int(SR * 0.02), 0.1), 0.16)
    return x


def clay(rng, size=1.0):
    """One chip on another: high, short tones that do not fit together, and a little body."""
    j = lambda: rng.uniform(0.97, 1.03) / size
    x = ring(0.12, [(1480 * j(), 0.55, 0.013), (2630 * j(), 1, 0.016), (3890 * j(), 0.6, 0.010),
                    (5470 * j(), 0.3, 0.006), (430 * j(), 0.35, 0.012)], 0.0004)
    add(x, 0, tick(rng, 4200, 0.006), 0.18)
    return x


def bar(hz, seconds, level=1.0):
    """A wooden bar with a soft mallet, the warm cousin of the bells in win.wav."""
    x = ring(seconds, [(hz, level, 0.24), (hz * 2, level * 0.22, 0.13), (hz * 3.98, level * 0.13, 0.045)], 0.003)
    return x * np.minimum(1, np.linspace(2, 0, len(x))) ** 2        # a hand on it, never cut off


# ---------- the sounds ----------

def deal(rng):
    x = empty(0.17)
    n = int(SR * 0.10)
    paper = 1 + 0.3 * np.interp(np.arange(n), np.linspace(0, n, 14), rng.uniform(-1, 1, 14))
    add(x, 0, noise(rng, 0.10, 4300, 0.6) * hump(n, 0.45) * paper, 0.5)
    add(x, 0.075, thud(rng, 190), 0.9)
    add(x, 0.077, tick(rng, 2600), 0.5)
    return x


def flip(rng):
    x = empty(0.19)
    n = int(SR * 0.09)
    low, high = noise(rng, 0.09, 2200, 0.6), noise(rng, 0.09, 5200, 0.5)
    rise = np.linspace(0, 1, n)
    add(x, 0, (low * (1 - rise) + high * rise) * hump(n, 0.7), 0.4)
    add(x, 0.082, tick(rng, 3400, 0.016), 1.1)
    add(x, 0.086, thud(rng, 230, 0.08), 0.8)
    return x


def shuffle(rng):
    x = empty(1.0)
    t = 0.0
    for i in range(30):                         # two halves falling into each other, faster and faster
        add(x, t, tick(rng, rng.uniform(2300, 4200)), rng.uniform(0.45, 0.9) * (0.6 + 0.4 * i / 30))
        t += (0.026 - 0.014 * i / 30) * rng.uniform(0.75, 1.25)
    t += 0.05
    for i in range(26):                         # the bridge: the arch lets go
        add(x, t, tick(rng, rng.uniform(3000, 5200), 0.010), rng.uniform(0.3, 0.6) * (1 - 0.5 * i / 26))
        t += 0.0075 * rng.uniform(0.8, 1.2)
    add(x, 0.87, thud(rng, 160, 0.12), 1.3)     # squared up on the table
    add(x, 0.87, tick(rng, 2400, 0.02), 0.7)
    return x


def chip(rng):
    x = empty(0.2)
    add(x, 0, clay(rng), 1)
    add(x, 0.052, clay(rng, 1.05), 0.5)
    add(x, 0.083, clay(rng, 1.02), 0.2)
    add(x, 0.002, thud(rng, 210), 0.35)
    return x


def chips(rng):
    x = empty(0.62)
    t = 0.0
    for i in range(13):
        add(x, t, clay(rng, rng.uniform(0.93, 1.1)), rng.uniform(0.5, 1) * (1 - 0.045 * i))
        t += rng.uniform(0.018, 0.05) * (1 + 0.05 * i)
    add(x, 0.01, thud(rng, 180, 0.12), 0.4)
    return x


def burn(rng):
    x = empty(0.85)
    n = len(x)
    flutter = 1 + 0.35 * np.interp(np.arange(n), np.linspace(0, n, 26), rng.uniform(-1, 1, 26))
    add(x, 0, noise(rng, 0.85, 420, 0.9) * hump(n, 0.22, 1.2) * flutter, 0.8)
    add(x, 0, noise(rng, 0.85, 1900, 0.8) * hump(n, 0.14, 1.8) * flutter, 0.3)
    for _ in range(16):                         # embers
        at = 0.1 + 0.62 * rng.random() ** 1.3
        add(x, at, tick(rng, rng.uniform(2200, 4600), 0.007), rng.uniform(0.4, 1.3) * (1 - at))
    return x


def knock(rng):
    x = empty(0.42)
    for at, level in ((0, 1.0), (0.17, 0.85)):
        j = rng.uniform(0.98, 1.02)
        add(x, at, ring(0.24, [(180 * j, 1, 0.042), (318 * j, 0.9, 0.032), (525 * j, 0.6, 0.020),
                               (860 * j, 0.35, 0.012), (1490 * j, 0.16, 0.006)], 0.0012), level)
        add(x, at, tick(rng, 1500, 0.01, 0.9), 0.16 * level)
    return x


def allin(rng):
    x = empty(0.92)
    n = int(SR * 0.5)
    add(x, 0, noise(rng, 0.5, 1100, 0.9) * hump(n, 0.7), 0.10)     # the stacks slide over the cloth
    t = 0.03
    while t < 0.55:
        add(x, t, clay(rng, rng.uniform(0.92, 1.12)), rng.uniform(0.25, 0.6) * (0.5 + t))
        t += rng.uniform(0.014, 0.04)
    add(x, 0.5, thud(rng, 110, 0.2), 1.5)
    for hz in (196.0, 261.63, 392.0):                               # G C G: open, not yet won
        add(x, 0.5, bar(hz, 0.42), 0.30)
    return x


def bigwin(rng):
    x = empty(1.4)
    for i, hz in enumerate((523.25, 659.25, 783.99, 1046.5)):       # C major, as win.wav
        add(x, i * 0.085, bar(hz, 0.7), 0.7)
    for hz, level in ((261.63, 0.55), (523.25, 0.6), (783.99, 0.5), (1046.5, 0.6), (1318.5, 0.35)):
        add(x, 0.36, bar(hz, 1.03), level)
        add(x, 0.36, bar(hz * 1.003, 1.03), level * 0.5)            # a slow shimmer
    t = 0.4
    for i in range(11):                                             # a few chips fall with it
        add(x, t, clay(rng, rng.uniform(0.95, 1.1)), 0.13 * (1 - i / 13))
        t += rng.uniform(0.03, 0.08)
    return x


def turn(rng):
    x = empty(0.3)
    add(x, 0, bar(392.0, 0.2), 0.7)
    add(x, 0.075, bar(523.25, 0.225), 1)
    return x


# name: (maker, loudest 50 ms in dB, the highest peak allowed in dB)
SOUNDS = {
    'deal': (deal, -38, -18), 'flip': (flip, -37, -18), 'shuffle': (shuffle, -36, -18),
    'chip': (chip, -36, -18), 'chips': (chips, -33, -16), 'burn': (burn, -31, -15),
    'knock': (knock, -30, -15), 'allin': (allin, -29, -14), 'bigwin': (bigwin, -27, -13),
    'turn': (turn, -37, -22),
}


def loudest(x):
    n = int(SR * 0.05)
    return 10 * np.log10(np.convolve(x * x, np.ones(n) / n, 'same').max())


def make(name):
    maker, level, top = SOUNDS[name]
    x = maker(np.random.default_rng(zlib.crc32(name.encode())))
    f = np.fft.rfftfreq(len(x), 1 / SR)                             # no rumble below the voice of a TV
    x = np.fft.irfft(np.fft.rfft(x) / (1 + (70 / np.maximum(f, 1)) ** 4), len(x))
    fade = int(SR * 0.012)
    x[-fade:] *= np.linspace(1, 0, fade) ** 2
    x[:32] *= np.linspace(0, 1, 32)
    gain = min(level - loudest(x), top - 20 * np.log10(abs(x).max()))
    x = x * 10 ** (gain / 20)
    # A little dither, or the quiet tails turn to grit in 16 bits.
    r = np.random.default_rng(1)
    d = (r.random(len(x)) - r.random(len(x))) * 0.5
    return x, np.round(x * 32767 + d).astype('<i2')


def as_wav(pcm):
    b = io.BytesIO()
    with wave.open(b, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    return b.getvalue()


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--check', action='store_true', help='write nothing, compare with the files')
    check = ap.parse_args().check
    total, wrong = 0, []
    for name in SOUNDS:
        x, pcm = make(name)
        data, path = as_wav(pcm), OUT / (name + '.wav')
        total += len(data)
        if check:
            if not path.exists() or path.read_bytes() != data:
                wrong.append(name)
        else:
            path.write_bytes(data)
        print(f'{name:8} {len(x) / SR:.2f} s  peak {20 * np.log10(abs(x).max()):6.1f} dB  loudest {loudest(x):6.1f} dB')
    print(f'{total / 1000:.0f} kB')
    if wrong:
        sys.exit('differs: ' + ', '.join(wrong))


if __name__ == '__main__':
    main()
