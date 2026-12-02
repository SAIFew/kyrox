"""Generate an 8-second, 120 BPM score for the KYROX math reel (stdlib only)."""

import math
import random
import wave
from pathlib import Path

RATE = 48_000
DURATION = 8.0
OUT = Path(__file__).resolve().parents[1] / "public" / "score-math.wav"

random.seed(11)


def smooth(value: float) -> float:
    value = max(0.0, min(1.0, value))
    return value * value * (3.0 - 2.0 * value)


def decay(dt: float, rate: float) -> float:
    return 0.0 if dt < 0 else math.exp(-dt * rate)


HITS = (0.20, 1.30, 2.20, 4.90, 5.90)
PULSES = tuple(0.5 * step for step in range(16))
RISERS = ((1.60, 2.20), (4.30, 4.90))

PAD = (73.42, 110.00, 146.83, 174.61)
CHIME_A = 880.0
CHIME_B = 1318.51

samples = []
peak = 0.0

for n in range(int(RATE * DURATION)):
    t = n / RATE
    value = 0.0

    tremolo = 0.82 + 0.18 * math.sin(2 * math.pi * 0.18 * t)
    pad = 0.0
    for index, hz in enumerate(PAD):
        detune = 1.0 + 0.0009 * math.sin(2 * math.pi * (0.05 + index * 0.013) * t)
        pad += math.sin(2 * math.pi * hz * detune * t) / (4.6 + index * 1.4)
        pad += 0.18 * math.sin(2 * math.pi * hz * 2 * detune * t) / (6.0 + index * 1.6)
    value += pad * tremolo * 0.55

    for beat in PULSES:
        dt = t - beat
        if 0 <= dt < 0.8:
            value += math.sin(2 * math.pi * 55.0 * dt) * decay(dt, 15.0) * 0.28
            value += math.sin(2 * math.pi * 36.7 * dt) * decay(dt, 23.0) * 0.15

    for hit in HITS:
        dt = t - hit
        if 0 <= dt < 1.2:
            value += math.sin(2 * math.pi * 110.0 * dt) * decay(dt, 9.5) * 0.19
            value += (
                math.sin(2 * math.pi * CHIME_A * dt) + 0.4 * math.sin(2 * math.pi * CHIME_B * dt)
            ) * decay(dt, 8.0) * 0.032

    for start, end in RISERS:
        if start <= t < end:
            progress = (t - start) / (end - start)
            value += (random.random() * 2 - 1) * (progress**3) * 0.045
        elif 0 <= t - end < 0.1:
            value += (random.random() * 2 - 1) * decay(t - end, 45.0) * 0.09

    dt = t - 4.90
    if dt >= 0:
        bloom = 0.0
        for index, hz in enumerate((146.83, 220.0, 293.66, 440.0)):
            bloom += math.sin(2 * math.pi * hz * dt) / (5.0 + index * 1.2)
        value += bloom * decay(dt, 1.7) * 0.15

    value *= smooth(t / 0.06) * smooth((DURATION - t) / 0.4)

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
