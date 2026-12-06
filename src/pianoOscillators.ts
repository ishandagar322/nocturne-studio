import { frequency } from "./audio";
import type { Track } from "./model";

// Native oscillators express the melodic presets without synthesizing seconds
// of PCM on keydown. Harmonics, FM, decay, and detuning follow their preset
// families; the voice's outer envelope handles sustain and key release.
export function pianoOscillators(
  ctx: BaseAudioContext,
  track: Track,
  pitch: number,
  destination: AudioNode,
) {
  const instrument = track.instrument,
    variant = track.variant ?? 0,
    f =
      frequency(pitch + track.detune / 100) *
      (instrument === "sub" ? 1 : 1 + variant * 0.002),
    at = ctx.currentTime,
    sources: OscillatorNode[] = [],
    nodes: AudioNode[] = [];
  const sine = (
    hz: number,
    level: number,
    decay = 0,
    target: AudioNode | AudioParam = destination,
  ) => {
    const oscillator = ctx.createOscillator(),
      gain = ctx.createGain();
    oscillator.frequency.value = hz;
    gain.gain.setValueAtTime(level, at);
    if (decay) gain.gain.setTargetAtTime(0, at, 1 / decay);
    oscillator.connect(gain);
    if (target instanceof AudioParam) gain.connect(target);
    else gain.connect(target);
    sources.push(oscillator);
    nodes.push(oscillator, gain);
    return oscillator;
  };
  const fm = (
    carrier: OscillatorNode,
    ratio: number,
    depth: number,
    decay = 0,
  ) => sine(f * ratio, depth * f * ratio, decay, carrier.frequency);
  const harmonic = (partials: number[], level: number, detune = 1) => {
    const oscillator = ctx.createOscillator(),
      gain = ctx.createGain();
    oscillator.frequency.value = f * detune;
    oscillator.setPeriodicWave(
      ctx.createPeriodicWave(
        new Float32Array(partials.length),
        new Float32Array(partials),
        { disableNormalization: true },
      ),
    );
    gain.gain.value = level;
    oscillator.connect(gain).connect(destination);
    sources.push(oscillator);
    nodes.push(oscillator, gain);
  };
  if (
    ["grand", "electric", "rhodes", "vintage", "synthpiano"].includes(
      instrument,
    )
  ) {
    const carrier = sine(f, 0.65, 1.3);
    fm(
      carrier,
      2,
      instrument === "rhodes" ? 1.4 : instrument === "electric" ? 0.8 : 0.08,
      instrument === "rhodes" ? 5 : 0,
    );
    sine(f * 2.002, 0.65 * 0.3, 3.3);
    sine(f * 3.001, 0.65 * 0.12, 5);
    sine(f * 7, 0.65 * 0.07, 12);
  } else if (["bells", "digital", "mallet"].includes(instrument)) {
    const carrier = sine(f, 0.65, instrument === "mallet" ? 6 : 1.5);
    fm(carrier, instrument === "mallet" ? 3 : 2.76, 2.3, 3);
  } else if (["pluck", "acoustic", "guitar"].includes(instrument)) {
    for (let h = 1; h < 10 && f * h < ctx.sampleRate / 2; h++)
      sine(
        f * h,
        (0.65 * 0.6) / h ** 1.3,
        h * (instrument === "guitar" ? 1.1 : 2.6),
      );
  } else if (["choir", "vocal"].includes(instrument)) {
    harmonic(
      Array.from({ length: 22 }, (_, h) => {
        if (!h || f * h > ctx.sampleRate / 2) return 0;
        const hz = f * h;
        return (
          (Math.exp(
            -(((hz - (instrument === "vocal" ? 800 : 550)) / 220) ** 2),
          ) +
            0.5 * Math.exp(-(((hz - 1300) / 330) ** 2))) /
          Math.sqrt(h)
        );
      }),
      0.65 * 0.25,
    );
  } else if (instrument === "sub") {
    harmonic(
      [0, 1, 0.05 + (variant % 4) * 0.09, variant > 7 ? 0.08 : 0],
      0.65 * 0.8,
    );
  } else {
    const soft = ["ambient", "pad", "strings", "orchestra"].includes(
      instrument,
    );
    const partials = Array.from({ length: soft ? 9 : 15 }, (_, h) =>
      h && f * h < ctx.sampleRate / 2 ? 1 / h ** (soft ? 2 : 1.5) : 0,
    );
    harmonic(partials, 0.65 * 0.45);
    harmonic(partials, 0.65 * 0.45 * 0.5, 1.004);
    if (instrument === "wavetable") fm(sources[0], 3, 0.5);
    if (instrument === "reese") sine(f * 0.997, 0.65 * 0.3);
  }
  return { sources, nodes };
}
