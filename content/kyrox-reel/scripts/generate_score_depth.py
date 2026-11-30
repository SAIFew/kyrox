"""Generate an 8-second cinematic score for the KYROX depth reel (stdlib only)."""

import math
import random
import wave
from pathlib import Path

RATE = 48_000
DURATION = 8.0
OUT = Path(__file__).resolve().parents[1] / "public" / "score-depth.wav"

random.seed(23)


def smooth(value: float) -> float:
    value = max(0.0, min(1.0, value))
    return value * value * (3.0 - 2.0 * value)


def decay(dt: float, rate: float) -> float:
    return 0.0 if dt < 0 else math.exp(-dt * rate)


DRONE = (36.71, 55.0, 73.42, 110.0)
TICKS = tuple(0.6 * step for step in range(13))
HITS = (2.40, 5.60)

samples = []
peak = 0.0

for n in range(int(RATE * DURATION)):
    t = n / RATE
    value = 0.0

    # Slow, wide drone with a gentle swell into the statement.
    swell = 0.72 + 0.28 * smooth(t / 2.4) - 0.22 * smooth((t - 6.6) / 1.4)
    drone = 0.0
    for index, hz in enumerate(DRONE):
        beat = 1.0 + 0.0016 * math.sin(2 * math.pi * (0.07 + index * 0.011) * t)
        drone += math.sin(2 * math.pi * hz * beat * t) / (3.6 + index * 1.1)
        drone += 0.12 * math.sin(2 * math.pi * hz * 2.01 * t) / (5.0 + index)
    value += drone * swell * 0.34

    # Quiet data ticks.
    for tick in TICKS:
        dt = t - tick
        if 0 <= dt < 0.06:
            value += math.sin(2 * math.pi * 1180 * dt) * decay(dt, 70.0) * 0.022

    # Riser into the statement.
    if t < 2.40:
        progress = smooth(t / 2.40)
        value += (random.random() * 2 - 1) * (progress**3) * 0.035
        value += math.sin(2 * math.pi * (60 + 190 * progress) * t) * (progress**4) * 0.02

    # Impacts.
    for hit in HITS:
        dt = t - hit
        if 0 <= dt < 2.2:
            value += math.sin(2 * math.pi * 55.0 * dt) * decay(dt, 4.6) * 0.30
            value += math.sin(2 * math.pi * 36.7 * dt) * decay(dt, 3.2) * 0.22
            value += (
                math.sin(2 * math.pi * 440.0 * dt) + 0.5 * math.sin(2 * math.pi * 660.0 * dt)
            ) * decay(dt, 6.0) * 0.02

    # Lockup chord bloom.
    dt = t - 5.60
    if dt >= 0:
        bloom = 0.0
        for index, hz in enumerate((146.83, 220.0, 293.66, 369.99)):
            bloom += math.sin(2 * math.pi * hz * dt) / (4.4 + index * 1.1)
        value += bloom * decay(dt, 1.1) * 0.12

    value *= smooth(t / 0.08) * smooth((DURATION - t) / 0.5)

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
        right_scale = 0.985 + 0.015 * math.sin(2 * math.pi * 0.09 * index / RATE)
        right = int(max(-1.0, min(1.0, value * scale * right_scale)) * 32767)
        frames.extend((left & 255, (left >> 8) & 255, right & 255, (right >> 8) & 255))
    wav.writeframes(bytes(frames))

print(f"Wrote {OUT}")
