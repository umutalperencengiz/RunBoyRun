"""Compose the original, royalty-free soundtrack for the browser remaster.

Usage (from the repository root):

    python tools/make_music.py

The track is synthesised from scratch with numpy and encoded to MP3 with
ffmpeg. Nothing sampled or licensed is used, so the result can ship with the
site without attribution. Re-run this file after changing the arrangement.
"""

from __future__ import annotations

import math
import os
import shutil
import subprocess
import tempfile

import numpy as np
from scipy import signal

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "docs", "assets", "game", "audio", "forest-run.mp3")

SR = 44100
BPM = 122
BEAT = 60.0 / BPM
BAR = BEAT * 4
BARS = 32
LOOP = BAR * BARS
TAIL = 2.0
TOTAL = LOOP + TAIL
LOOP_SAMPLES = int(LOOP * SR)
TOTAL_SAMPLES = int(TOTAL * SR)

rng = np.random.default_rng(20261209)
LEFT = np.zeros(TOTAL_SAMPLES)
RIGHT = np.zeros(TOTAL_SAMPLES)

CHORDS = [
    {"root": 38, "pad": [50, 53, 57, 62]},  # D minor
    {"root": 34, "pad": [46, 53, 57, 58]},  # B flat major
    {"root": 41, "pad": [41, 45, 48, 53]},  # F major
    {"root": 36, "pad": [48, 52, 55, 60]},  # C major
]

# Eighth-note grid. (start step, midi note, length in steps)
MOTIF_A = [
    [(0, 74, 2), (2, 69, 1), (3, 65, 1), (4, 67, 2), (6, 69, 2)],
    [(0, 72, 2), (2, 70, 1), (3, 67, 1), (4, 65, 2), (6, 62, 2)],
    [(0, 72, 2), (2, 69, 1), (3, 65, 1), (4, 67, 2), (6, 69, 2)],
    [(0, 76, 2), (2, 74, 1), (3, 72, 1), (4, 69, 2), (6, 67, 2)],
]

MOTIF_B = [
    [(0, 74, 4), (4, 69, 4)],
    [(0, 70, 4), (4, 65, 4)],
    [(0, 72, 4), (4, 67, 4)],
    [(0, 76, 4), (4, 72, 4)],
]


def hz(note: int) -> float:
    return 440.0 * 2 ** ((note - 69) / 12)


def place(sig: np.ndarray, at: float, gain: float = 1.0, pan: float = 0.0) -> None:
    start = int(at * SR)
    if start >= TOTAL_SAMPLES:
        return
    end = min(TOTAL_SAMPLES, start + len(sig))
    if end <= start:
        return
    pan = max(-1.0, min(1.0, pan))
    left = math.cos((pan + 1) * math.pi / 4)
    right = math.sin((pan + 1) * math.pi / 4)
    LEFT[start:end] += sig[: end - start] * gain * left
    RIGHT[start:end] += sig[: end - start] * gain * right


def lowpass(sig: np.ndarray, cutoff: float, order: int = 2) -> np.ndarray:
    sos = signal.butter(order, cutoff, btype="lowpass", fs=SR, output="sos")
    return signal.sosfilt(sos, sig)


def highpass(sig: np.ndarray, cutoff: float, order: int = 2) -> np.ndarray:
    sos = signal.butter(order, cutoff, btype="highpass", fs=SR, output="sos")
    return signal.sosfilt(sos, sig)


def bandpass(sig: np.ndarray, low: float, high: float, order: int = 2) -> np.ndarray:
    sos = signal.butter(order, [low, high], btype="bandpass", fs=SR, output="sos")
    return signal.sosfilt(sos, sig)


def kick() -> np.ndarray:
    length = int(0.55 * SR)
    t = np.arange(length) / SR
    freq = 46 + 116 * np.exp(-t * 36)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    body = np.sin(phase) * np.exp(-t * 8.2)
    click = rng.normal(0, 1, length) * np.exp(-t * 190) * 0.22
    return (body + click) * 0.92


def snare() -> np.ndarray:
    length = int(0.32 * SR)
    t = np.arange(length) / SR
    noise = bandpass(rng.normal(0, 1, length), 900, 6200)
    noise *= np.exp(-t * 18)
    body = np.sin(2 * np.pi * 176 * t) * np.exp(-t * 30) * 0.35
    return (noise * 0.42 + body) * 0.9


def hat(open_hat: bool = False) -> np.ndarray:
    length = int((0.28 if open_hat else 0.09) * SR)
    t = np.arange(length) / SR
    noise = highpass(rng.normal(0, 1, length), 6800, order=3)
    return noise * np.exp(-t * (14 if open_hat else 88)) * 0.13


def shaker() -> np.ndarray:
    length = int(0.09 * SR)
    t = np.arange(length) / SR
    noise = bandpass(rng.normal(0, 1, length), 3800, 9800, order=3)
    return noise * np.exp(-t * 55) * 0.085


def tom(note: int) -> np.ndarray:
    length = int(0.36 * SR)
    t = np.arange(length) / SR
    base = hz(note)
    freq = base * (1 + 0.75 * np.exp(-t * 26))
    phase = 2 * np.pi * np.cumsum(freq) / SR
    return np.sin(phase) * np.exp(-t * 11) * 0.5


def bass(note: int, length: float, amp: float = 0.62) -> np.ndarray:
    n = int(length * SR)
    t = np.arange(n) / SR
    f = hz(note)
    sig = (
        np.sin(2 * np.pi * f * t)
        + 0.34 * np.sin(2 * np.pi * f * 2 * t)
        + 0.12 * np.sin(2 * np.pi * f * 3 * t)
    )
    sig = lowpass(sig, 900)
    env = (1 - np.exp(-t * 280)) * np.exp(-t * 3.2)
    return sig * env * amp


def pluck(note: int, length: float, amp: float = 0.38) -> np.ndarray:
    n = int(length * SR)
    t = np.arange(n) / SR
    f = hz(note)
    sig = np.zeros(n)
    for harmonic, weight in enumerate((1, 0.55, 0.3, 0.18, 0.1, 0.06, 0.03), 1):
        sig += weight * np.sin(2 * np.pi * f * harmonic * t + 0.35 * harmonic)
    sig += 0.4 * np.sin(2 * np.pi * f * 1.003 * t)
    sig += 0.2 * np.sin(2 * np.pi * f * 0.997 * t)
    env = (1 - np.exp(-t * 220)) * np.exp(-t * 3.8)
    pick = rng.normal(0, 1, n) * np.exp(-t * 90) * 0.1
    return (sig * env + pick) * amp


def flute(note: int, length: float, amp: float = 0.3) -> np.ndarray:
    n = int(length * SR)
    t = np.arange(n) / SR
    f = hz(note)
    vibrato = 2.4 * np.sin(2 * np.pi * 5.1 * t)
    phase = 2 * np.pi * f * t + vibrato
    sig = (
        np.sin(phase)
        + 0.28 * np.sin(2 * phase)
        + 0.09 * np.sin(3 * phase)
    )
    breath = bandpass(rng.normal(0, 1, n), 1400, 5200) * 0.035
    attack = np.clip(t / 0.09, 0, 1)
    release = np.clip((length - t) / 0.3, 0, 1)
    return (sig + breath) * attack * release * amp


def pad(notes: list[int], length: float, amp: float = 0.16) -> np.ndarray:
    n = int(length * SR)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    for note in notes:
        f = hz(note)
        for detune in (-0.004, 0.0, 0.004):
            for harmonic in range(1, 9):
                sig += (1 / harmonic) * np.sin(
                    2 * np.pi * f * (1 + detune) * harmonic * t + harmonic * 0.6
                )
    sig = lowpass(sig, 1350)
    attack = np.clip(t / 0.55, 0, 1)
    release = np.clip((length - t) / 0.5, 0, 1)
    return sig * attack * release * amp


def wind(length: float) -> np.ndarray:
    n = int(length * SR)
    t = np.arange(n) / SR
    noise = lowpass(rng.normal(0, 1, n), 420, order=3)
    swell = 0.55 + 0.45 * np.sin(2 * np.pi * 0.055 * t + 0.8)
    return noise * swell * 0.05


def reverb(sig: np.ndarray, amount: float = 0.2, time: float = 1.5) -> np.ndarray:
    n = int(time * SR)
    decay = np.exp(-np.arange(n) / SR * 3.4)
    impulse = rng.normal(0, 1, n) * decay
    impulse[0] = 1.0
    impulse /= np.sqrt(np.sum(impulse**2)) or 1.0
    wet = signal.fftconvolve(sig, impulse)[: len(sig)]
    return sig + amount * wet


def build() -> None:
    print("Composing forest-run.mp3")
    place(wind(LOOP), 0, gain=0.7, pan=-0.25)
    place(wind(LOOP), 0.35, gain=0.5, pan=0.35)

    lead_bus = np.zeros(TOTAL_SAMPLES)
    flute_bus = np.zeros(TOTAL_SAMPLES)

    for bar in range(BARS):
        start = bar * BAR
        chord = CHORDS[bar % 4]
        intro = bar < 2
        breakdown = 16 <= bar < 24
        final = bar >= 24

        pad_gain = 1.05 if intro else 0.8 if breakdown else 0.7
        place(pad(chord["pad"], BAR * 0.98, amp=0.16), start, gain=pad_gain, pan=0.0)

        if intro:
            for step in (0, 8):
                place(
                    bass(chord["root"], BEAT * 2.2, 0.62),
                    start + step * BEAT / 4,
                    gain=0.82,
                    pan=0.0,
                )
        else:
            pattern = (0, 0, 12, 0, 7, 0, 12, 7)
            for index, semi in enumerate(pattern):
                at = start + index * BEAT / 2
                place(
                    bass(chord["root"] + semi, BEAT * 0.46, 0.6),
                    at,
                    gain=0.88 if not breakdown else 0.62,
                    pan=0.0,
                )

        if intro:
            kicks = (0, 8)
        elif breakdown:
            kicks = (0, 10)
        else:
            kicks = (0, 3, 8, 11)
            if bar % 8 == 7:
                kicks = (0, 3, 6, 8, 11, 14)
        for step in kicks:
            place(kick(), start + step * BEAT / 4, gain=0.82, pan=0.0)

        snares = (12,) if breakdown else (4, 12)
        for step in snares:
            place(snare(), start + step * BEAT / 4, gain=0.62 if breakdown else 0.5, pan=0.08)

        if not intro:
            for step in range(0, 16, 2):
                place(hat(), start + step * BEAT / 4, gain=0.55 if step % 4 == 0 else 0.34, pan=-0.35)
            if bar % 4 == 3:
                place(hat(open_hat=True), start + 14 * BEAT / 4, gain=0.5, pan=-0.35)
        if intro or final:
            for step in range(0, 16, 2):
                place(shaker(), start + step * BEAT / 4, gain=0.5 if intro else 0.38, pan=0.4)

        if bar % 8 == 7:
            for offset, note in enumerate((110, 92, 78)):
                place(tom(note), start + (13 + offset) * BEAT / 4, gain=0.5, pan=0.2)

        if 4 <= bar < 16 or final:
            motif = MOTIF_A[(bar - (4 if bar < 16 else 24)) % 4]
            for step, note, length in motif:
                at = start + step * BEAT / 2
                duration = length * BEAT / 2 * 1.6
                pluck_sig = pluck(note, duration, 0.36)
                lead_bus[int(at * SR): int(at * SR) + len(pluck_sig)] += pluck_sig[
                    : max(0, min(len(pluck_sig), TOTAL_SAMPLES - int(at * SR)))
                ]
        elif breakdown:
            motif = MOTIF_B[(bar - 16) % 4]
            for step, note, length in motif:
                at = start + step * BEAT / 2
                duration = length * BEAT / 2 * 1.05
                flute_sig = flute(note, duration, 0.24)
                flute_bus[int(at * SR): int(at * SR) + len(flute_sig)] += flute_sig[
                    : max(0, min(len(flute_sig), TOTAL_SAMPLES - int(at * SR)))
                ]

    lead_bus = reverb(lead_bus, amount=0.26, time=1.4)
    flute_bus = reverb(flute_bus, amount=0.34, time=1.8)
    # Ping-pong echo for the plucked lead.
    delay = int(BEAT * 0.75 * SR)
    echo = np.zeros_like(lead_bus)
    echo[delay:] += lead_bus[:-delay] * 0.28
    echo[delay * 2:] += lead_bus[:-delay * 2] * 0.12

    LEFT[:] += lead_bus * 0.85 + echo * 0.5 + flute_bus * 0.8
    RIGHT[:] += lead_bus * 0.55 + echo * 0.85 + flute_bus * 0.95

    tail = int(TAIL * SR)
    LEFT[:tail] += LEFT[LOOP_SAMPLES:LOOP_SAMPLES + tail]
    RIGHT[:tail] += RIGHT[LOOP_SAMPLES:LOOP_SAMPLES + tail]
    mix = np.stack([LEFT[:LOOP_SAMPLES], RIGHT[:LOOP_SAMPLES]], axis=1)

    mix -= mix.mean(axis=0, keepdims=True)
    peak = float(np.max(np.abs(mix)))
    if peak > 0:
        mix = mix / peak * 0.9

    if not shutil.which("ffmpeg"):
        raise SystemExit("ffmpeg is required to encode the soundtrack.")

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        wav_path = os.path.join(tmp, "forest-run.wav")
        import soundfile as sf

        sf.write(wav_path, mix, SR, subtype="PCM_16")
        subprocess.run(
            [
                "ffmpeg",
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-i",
                wav_path,
                "-codec:a",
                "libmp3lame",
                "-b:a",
                "192k",
                "-ar",
                str(SR),
                OUT,
            ],
            check=True,
        )

    print(f"  wrote {OUT}")
    print(f"  {LOOP:.1f} s loop, {os.path.getsize(OUT):,} B")


if __name__ == "__main__":
    build()
