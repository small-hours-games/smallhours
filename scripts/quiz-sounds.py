#!/usr/bin/env python3
"""Make the quiz show sounds in public/quiz/sounds/ from nothing but numpy.

    python3 scripts/quiz-sounds.py            # writes the thirteen files, prints their numbers
    python3 scripts/quiz-sounds.py --check    # writes nothing, fails if a file would differ

The tools (bars, noise, chips, levels, files) are those of card-sounds.py, so both sets sound like
one room: a change there changes these files too. Everything with a tune is in C major, as the
card wins are. Mono, 16 bit, 32 kHz, under 500 kB together.
"""
import importlib.util
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('card_sounds', HERE / 'card-sounds.py')
kit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(kit)
SR, empty, add, noise, hump, ring, tick, thud, bar = (
    kit.SR, kit.empty, kit.add, kit.noise, kit.hump, kit.ring, kit.tick, kit.thud, kit.bar)

C4, G4, C5, D5, E5, G5, A5, C6, D6, E6, G6 = (
    261.63, 392.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5, 1567.98)


def lock(rng):
    """A soft button going down: somebody has answered."""
    x = empty(0.09)
    add(x, 0, thud(rng, 330, 0.07), 1)
    add(x, 0, tick(rng, 2400, 0.008), 0.35)
    add(x, 0.028, tick(rng, 3300, 0.006), 0.15)
    return x


def clock_tick(rng):
    """A small wooden clock, for the last seconds."""
    x = empty(0.08)
    add(x, 0, ring(0.07, [(1180, 1, 0.010), (1910, 0.45, 0.007), (590, 0.4, 0.012)], 0.0006), 1)
    add(x, 0, tick(rng, 3600, 0.005), 0.12)
    return x


def drum(rng):
    """A soft roll of 0.6 s that grows and ends on one beat."""
    x = empty(0.75)
    t = 0.0
    while t < 0.58:
        hit = ring(0.09, [(196 * rng.uniform(0.98, 1.02), 1, 0.022), (311, 0.45, 0.014)], 0.0015)
        add(hit, 0, noise(rng, 0.05, 1900, 0.9) * hump(int(SR * 0.05), 0.06, 1.4), 0.22)
        add(x, t, hit, (0.25 + 0.75 * (t / 0.58) ** 1.5) * rng.uniform(0.85, 1))
        t += 0.036 * rng.uniform(0.92, 1.08)
    add(x, 0.6, thud(rng, 120, 0.15), 1.7)
    return x


def wrong(rng):
    """Two low, round notes going down. Nobody should feel laughed at."""
    x = empty(0.5)
    add(x, 0, bar(329.63, 0.3), 0.8)
    add(x, 0.13, bar(C4, 0.36), 1)
    return x


def right(rng):
    x = empty(0.7)
    add(x, 0, bar(G5, 0.4), 0.7)
    add(x, 0.09, bar(C6, 0.6), 1)
    add(x, 0.09, bar(E6, 0.55), 0.55)
    add(x, 0.09, bar(C5, 0.6), 0.4)
    return x


def points(rng):
    """Numbers counting up: quick small steps, each a little higher."""
    x = empty(0.38)
    for i, hz in enumerate((C5, D5, E5, G5, A5, C6)):
        add(x, i * 0.042, bar(hz, 0.16), 0.45 + 0.09 * i)
    return x


def climb(rng):
    """A row moving up the standings."""
    x = empty(0.42)
    n = int(SR * 0.3)
    rise = np.linspace(0, 1, n)
    air = noise(rng, 0.3, 900, 0.7) * (1 - rise) + noise(rng, 0.3, 2600, 0.7) * rise
    add(x, 0, air * hump(n, 0.75), 0.14)
    for i, hz in enumerate((G4, C5, G5)):
        add(x, 0.07 + i * 0.08, bar(hz, 0.19), 0.7)
    return x


def streak(rng):
    """Three in a row: three bright steps, the last one held."""
    x = empty(0.68)
    for i, hz in enumerate((E5, G5)):
        add(x, i * 0.1, bar(hz, 0.25), 0.8)
    for hz, level in ((C6, 1), (E6, 0.5), (G6, 0.25)):
        add(x, 0.2, bar(hz, 0.48), level)
    for i in range(7):
        add(x, 0.24 + i * 0.045, tick(rng, rng.uniform(4200, 6000), 0.006), 0.1 * (1 - i / 8))
    return x


def final(rng):
    """The last question: two deep beats, and an open chord that waits for its answer."""
    x = empty(0.95)
    add(x, 0, thud(rng, 105, 0.2), 1.3)
    add(x, 0.2, thud(rng, 105, 0.2), 1.6)
    for hz, level in ((196.0, 0.6), (C4, 0.6), (G4, 0.6), (D5, 0.4)):
        add(x, 0.2, bar(hz, 0.74), level)
    return x


def freeze(rng):
    """Ice: thin high tones going down and a little crackle."""
    x = empty(0.68)
    for i, hz in enumerate((G6 * 1.5, G6, E6, D6)):
        add(x, i * 0.06, ring(0.45, [(hz, 1, 0.13), (hz * 2.76, 0.16, 0.05)], 0.002), 0.5)
    for _ in range(12):
        add(x, 0.3 * rng.random(), tick(rng, rng.uniform(4500, 7000), 0.005), rng.uniform(0.1, 0.3))
    return x


def pop(rng):
    """A bubble: a short tone that jumps up."""
    n = int(SR * 0.09)
    t = np.arange(n) / SR
    hz = 420 + 620 * (1 - np.exp(-t / 0.018))
    x = empty(0.1)
    add(x, 0, np.sin(2 * np.pi * np.cumsum(hz) / SR) * np.exp(-t / 0.022) * (1 - np.exp(-t / 0.002)))
    return x


def podium(rng):
    """One step of the podium: a block set down, with a chord over it."""
    x = empty(0.6)
    add(x, 0, thud(rng, 130, 0.18), 1.4)
    for hz, level in ((G4, 0.6), (C5, 0.6), (E5, 0.5)):
        add(x, 0.02, bar(hz, 0.56), level)
    return x


def winner(rng):
    """A small fanfare: G G G C, and the whole chord stays."""
    x = empty(1.45)
    for at, level in ((0, 0.6), (0.11, 0.6), (0.22, 0.75)):
        add(x, at, bar(G5, 0.22), level)
        add(x, at, bar(G4, 0.22), level * 0.6)
    for hz, level in ((C4, 0.55), (G4, 0.4), (C5, 0.6), (E5, 0.5), (G5, 0.5), (C6, 0.75), (E6, 0.35)):
        add(x, 0.36, bar(hz, 1.08), level)
        add(x, 0.36, bar(hz * 1.003, 1.08), level * 0.5)            # a slow shimmer
    add(x, 0.36, thud(rng, 120, 0.2), 1.0)
    for i in range(10):
        add(x, 0.42 + i * 0.055, tick(rng, rng.uniform(4200, 6200), 0.006), 0.14 * (1 - i / 11))
    return x


# name: (maker, loudest 50 ms in dB, the highest peak allowed in dB); beside the cards' own levels.
# The voice speaks over lock, tick and pop, so those stay low.
SOUNDS = {
    'lock': (lock, -39, -20), 'tick': (clock_tick, -40, -20), 'drum': (drum, -33, -16),
    'wrong': (wrong, -34, -20), 'right': (right, -30, -15), 'points': (points, -36, -20),
    'climb': (climb, -35, -19), 'streak': (streak, -31, -15), 'final': (final, -29, -14),
    'freeze': (freeze, -35, -19), 'pop': (pop, -38, -20), 'podium': (podium, -31, -15),
    'winner': (winner, -27, -13),
}

if __name__ == '__main__':
    kit.SOUNDS, kit.OUT, kit.__doc__ = SOUNDS, HERE.parent / 'public' / 'quiz' / 'sounds', __doc__
    kit.main()
