import { frequency } from "./audio";
import type { Track } from "./model";

const airBuffers = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();
function airBuffer(ctx: BaseAudioContext, variant: number, texture = "air") {
  let buffers = airBuffers.get(ctx);
  if (!buffers) {
    buffers = new Map();
    airBuffers.set(ctx, buffers);
  }
  const key = `${variant}-${texture}`;
  if (buffers.has(key)) return buffers.get(key)!;
  // A short filtered-noise loop, not a seconds-long pitched PCM render.
  const buffer = ctx.createBuffer(
    1,
    Math.ceil(ctx.sampleRate * 0.25),
    ctx.sampleRate,
  );
  const data = buffer.getChannelData(0);
  let seed = 3719 + variant * 7919,
    filtered = 0,
    previous = 0;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    const random = (seed >>> 0) / 2147483648 - 1;
    filtered += 0.045 * (random - filtered);
    data[i] =
      texture === "high"
        ? random - previous
        : texture === "vinyl"
          ? filtered * 0.45 + (Math.abs(random) > 0.999 ? random * 0.12 : 0)
          : filtered;
    previous = random;
  }
  for (let i = 0; i < 128; i++)
    data[data.length - 128 + i] =
      data[data.length - 128 + i] * (1 - i / 127) + (data[i] * i) / 127;
  buffers.set(key, buffer);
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
      (["sub", "808"].includes(instrument) ? 1 : 1 + variant * 0.002),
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
  const noise = (level: number, decay = 0, texture = "air") => {
    const source = ctx.createBufferSource(),
      gain = ctx.createGain();
    source.buffer = airBuffer(ctx, variant, texture);
    source.loop = true;
    source.loopStart = 128 / ctx.sampleRate;
    gain.gain.setValueAtTime(level, at);
    if (decay) gain.gain.setTargetAtTime(0, at, 1 / decay);
    source.connect(gain).connect(destination);
    sources.push(source);
    nodes.push(source, gain);
    return gain.gain;
  };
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
  if (instrument === "808") {
    const voice = variant % 16,
      tail = [
        1, 1.4, 0.55, 1.8, 0.8, 0.65, 0.42, 1.6, 0.7, 0.35, 1.2, 1.9, 0.5, 0.6,
        1.5, 2.2,
      ][voice],
      drive = [
        1, 1.5, 1, 1.1, 0.8, 3.2, 5, 1.5, 3.8, 1.8, 1, 2.5, 3, 0.7, 6, 2,
      ][voice],
      shape = ctx.createWaveShaper(),
      envelope = ctx.createGain();
    shape.curve = Float32Array.from(
      { length: 4096 },
      (_, i) =>
        Math.tanh((((i / 4095) * 2 - 1) / 0.65) * 1.3 * drive) * 0.8 * 0.65,
    );
    envelope.gain.setValueAtTime(1, at);
    envelope.gain.setTargetAtTime(
      0,
      at,
      1 / (voice === 2 || voice === 9 ? 6 : 0.12 / tail),
    );
    shape.connect(envelope).connect(destination);
    nodes.push(shape, envelope);
    // The original phase transient is a decaying frequency offset on the
    // fundamental only. Keep it and each variant's drive/tail on native nodes.
    const bass = sine(f + (0.9 * 30) / (2 * Math.PI), 0.65, 0, shape);
    bass.frequency.setTargetAtTime(f, at, 1 / 30);
    sine(f * 2, 0.65 * (0.05 + (voice % 4) * 0.09), 0, shape);
    if (voice > 7) sine(f * 3, 0.65 * 0.08, 0, shape);
  } else if (instrument === "vinyl") {
    noise(0.65, 0, "vinyl");
  } else if (instrument === "riser") {
    const level = noise(0, 0, "high");
    level.linearRampToValueAtTime(0.65 * 0.3, at + 8.5);
  } else if (instrument === "impact") {
    const voice = variant % 16,
      tone = [
        1, 1.22, 0.82, 1.5, 0.65, 0.92, 1.8, 0.72, 1.12, 1.6, 0.55, 1.35, 2,
        0.76, 0.9, 1.7,
      ][voice],
      impact = sine(43 * tone + 70 + voice * 8, 0.65, 3);
    impact.frequency.setTargetAtTime(43 * tone, at, 0.018);
    noise(0.65 * 0.2, 170, "high");
  } else if (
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
      noise(0.65 * 0.45 * 0.12);
    }
  }
  return { sources, nodes };
}
