import { frequency } from "./audio";
import type { Track } from "./model";

const airBuffers = new WeakMap<BaseAudioContext, Map<number, AudioBuffer>>();
function airBuffer(ctx: BaseAudioContext, variant: number) {
  let buffers = airBuffers.get(ctx);
  if (!buffers) {
    buffers = new Map();
    airBuffers.set(ctx, buffers);
  }
  if (buffers.has(variant)) return buffers.get(variant)!;
  // A short filtered-noise loop, not a seconds-long pitched PCM render.
  const buffer = ctx.createBuffer(
    1,
    Math.ceil(ctx.sampleRate * 0.25),
    ctx.sampleRate,
  );
  const data = buffer.getChannelData(0);
  let seed = 3719 + variant * 7919,
    filtered = 0;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    filtered += 0.045 * ((seed >>> 0) / 2147483648 - 1 - filtered);
    data[i] = filtered;
  }
  for (let i = 0; i < 128; i++)
    data[data.length - 128 + i] =
      data[data.length - 128 + i] * (1 - i / 127) + (data[i] * i) / 127;
  buffers.set(variant, buffer);
  return buffer;
}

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
    sources: AudioScheduledSourceNode[] = [],
    nodes: AudioNode[] = [];
  if (instrument === "vintage") {
    const saturation = ctx.createWaveShaper();
    saturation.curve = Float32Array.from(
      { length: 4096 },
      (_, i) => Math.tanh((((i / 4095) * 2 - 1) * 1.6) / 0.65) * 0.7 * 0.65,
    );
    saturation.connect(destination);
    destination = saturation;
    nodes.push(saturation);
  }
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
    return oscillator;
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
    const carrier = harmonic(partials, 0.65 * 0.45);
    harmonic(partials, 0.65 * 0.45 * 0.5, 1.004);
    if (instrument === "wavetable") fm(carrier, 3, 0.5);
    if (instrument === "reese") sine(f * 0.997, 0.65 * 0.3);
    if (instrument === "ambient") {
      const air = ctx.createBufferSource(),
        gain = ctx.createGain();
      air.buffer = airBuffer(ctx, variant);
      air.loop = true;
      air.loopStart = 128 / ctx.sampleRate;
      gain.gain.value = 0.65 * 0.45 * 0.12;
      air.connect(gain).connect(destination);
      sources.push(air);
      nodes.push(air, gain);
    }
  }
  return { sources, nodes };
}
