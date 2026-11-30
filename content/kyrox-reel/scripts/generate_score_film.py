"""Generate an 8-second brand-film score for the KYROX hero cut (stdlib only)."""

import math
import random
import wave
from pathlib import Path

RATE = 48_000
DURATION = 8.0
OUT = Path(__file__).resolve().parents[1] / "public" / "score-film.wav"

random.seed(41)


def smooth(value: float) -> float:
    value = max(0.0, min(1.0, value))
    return value * value * (3.0 - 2.0 * value)


def decay(dt: float, rate: float) -> float:
    return 0.0 if dt < 0 else math.exp(-dt * rate)


HITS = (0.28, 3.05, 3.60, 5.65)
DRONE = (36.71, 55.0, 73.42, 146.83)

samples = []
peak = 0.0

for n in range(int(RATE * DURATION)):
    t = n / RATE
    value = 0.0

    # Deep, slowly breathing bed.
    swell = 0.55 + 0.45 * smooth(t / 3.2) - 0.30 * smooth((t - 6.6) / 1.4)
    drone = 0.0
    for index, hz in enumerate(DRONE):
        beat = 1.0 + 0.0012 * math.sin(2 * math.pi * (0.05 + index * 0.009) * t)
        drone += math.sin(2 * math.pi * hz * beat * t) / (3.4 + index * 1.2)
    value += drone * swell * 0.36

    # Air / tape hiss that rises into each cut.
    air = 0.012
    for start in (0.0, 2.55, 5.45):
        progress = (t - start) / 0.45
        if 0 <= progress < 1:
            air += (random.random() * 2 - 1) * (progress**3) * 0.05
    value += (random.random() * 2 - 1) * air

    # Metallic shimmer after the second shot opens.
    if 2.95 <= t < 5.9:
        shimmer = 0.0
        for hz in (1760.0, 2349.32, 3135.96):
            shimmer += math.sin(2 * math.pi * hz * t + math.sin(t * 3.1) * 0.6)
        value += shimmer * 0.006 * smooth((t - 2.95) / 0.6) * smooth((5.9 - t) / 1.1)

    # Impacts.
    for index, hit in enumerate(HITS):
        dt = t - hit
        if 0 <= dt < 2.4:
            strength = 1.0 if index == 2 else 0.7
            value += math.sin(2 * math.pi * 48.0 * dt) * decay(dt, 3.4) * 0.30 * strength
            value += math.sin(2 * math.pi * 32.7 * dt) * decay(dt, 2.6) * 0.22 * strength
            value += (
                math.sin(2 * math.pi * 880.0 * dt) + 0.4 * math.sin(2 * math.pi * 1318.5 * dt)
            ) * decay(dt, 9.0) * 0.014

    # Final chord bloom on the lockup.
    dt = t - 5.65
    if dt >= 0:
        bloom = 0.0
        for index, hz in enumerate((73.42, 110.0, 146.83, 220.0, 293.66)):
            bloom += math.sin(2 * math.pi * hz * dt) / (4.2 + index * 1.0)
        value += bloom * decay(dt, 0.95) * 0.13

    value *= smooth(t / 0.05) * smooth((DURATION - t) / 0.45)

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
