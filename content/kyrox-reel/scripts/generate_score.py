"""Generate a 10-second, 120 BPM score for the KYROX reel (stdlib only)."""

import math
import random
import wave
from pathlib import Path

RATE = 48_000
DURATION = 10.0
OUT = Path(__file__).resolve().parents[1] / "public" / "score.wav"

random.seed(7)


def smooth(value: float) -> float:
    value = max(0.0, min(1.0, value))
    return value * value * (3.0 - 2.0 * value)


def decay(dt: float, rate: float) -> float:
    return 0.0 if dt < 0 else math.exp(-dt * rate)


# Scene accents (seconds): headline lines, cards, chart, lockup.
HITS = (0.20, 0.55, 0.90, 2.60, 5.00, 7.20, 8.50)
# Sub pulses on the beat grid.
PULSES = (0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0, 5.5, 6.0, 6.5, 7.0, 7.2, 8.0, 8.5)
# Noise risers: (start, end).
RISERS = ((1.95, 2.60), (4.35, 5.00), (6.55, 7.20))

PAD = (73.42, 110.00, 146.83, 174.61)  # D2, A2, D3, F3
CHIME_A = 880.0
CHIME_B = 1318.51

samples = []
peak = 0.0

for n in range(int(RATE * DURATION)):
    t = n / RATE
    value = 0.0

    # Warm pad with slow tremolo and filter-ish overtone shaping.
    tremolo = 0.82 + 0.18 * math.sin(2 * math.pi * 0.18 * t)
    pad = 0.0
    for index, hz in enumerate(PAD):
        detune = 1.0 + 0.0009 * math.sin(2 * math.pi * (0.05 + index * 0.013) * t)
        pad += math.sin(2 * math.pi * hz * detune * t) / (4.6 + index * 1.4)
        pad += 0.18 * math.sin(2 * math.pi * hz * 2 * detune * t) / (6.0 + index * 1.6)
    value += pad * tremolo * 0.55

    # Sub pulses.
    for beat in PULSES:
        dt = t - beat
        if 0 <= dt < 0.9:
            value += math.sin(2 * math.pi * 55.0 * dt) * decay(dt, 14.0) * 0.30
            value += math.sin(2 * math.pi * 36.7 * dt) * decay(dt, 22.0) * 0.16

    # Scene accents: low thump plus a soft bell.
    for hit in HITS:
        dt = t - hit
        if 0 <= dt < 1.4:
            value += math.sin(2 * math.pi * 110.0 * dt) * decay(dt, 9.0) * 0.20
            value += (
                math.sin(2 * math.pi * CHIME_A * dt) + 0.4 * math.sin(2 * math.pi * CHIME_B * dt)
            ) * decay(dt, 7.5) * 0.035

    # Noise risers into the card and chart reveals.
    for start, end in RISERS:
        if start <= t < end:
            progress = (t - start) / (end - start)
            value += (random.random() * 2 - 1) * (progress**3) * 0.05
        elif 0 <= t - end < 0.12:
            value += (random.random() * 2 - 1) * decay(t - end, 40.0) * 0.10

    # Final bloom on the lockup.
    dt = t - 7.20
    if dt >= 0:
        bloom = 0.0
        for index, hz in enumerate((146.83, 220.0, 293.66, 440.0)):
            bloom += math.sin(2 * math.pi * hz * dt) / (5.0 + index * 1.2)
        value += bloom * decay(dt, 1.35) * 0.16

    # Global fades.
    value *= smooth(t / 0.06) * smooth((DURATION - t) / 0.45)

    peak = max(peak, abs(value))
    samples.append(value)

scale = 0.92 / peak if peak > 0 else 1.0
with wave.open(str(OUT), "wb") as wav:
    wav.setnchannels(2)
    wav.setsampwidth(2)
    wav.setframerate(RATE)
    frames = bytearray()
    for index, value in enumerate(samples):
        left = int(max(-1.0, min(1.0, value * scale)) * 32767)
        right_scale = 0.985 + 0.015 * math.sin(2 * math.pi * 0.11 * index / RATE)
        right = int(max(-1.0, min(1.0, value * scale * right_scale)) * 32767)
        frames.extend((left & 255, (left >> 8) & 255, right & 255, (right >> 8) & 255))
    wav.writeframes(bytes(frames))

print(f"Wrote {OUT}")
