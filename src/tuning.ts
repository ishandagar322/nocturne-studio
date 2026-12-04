import stretchModuleUrl from "signalsmith-stretch?url";
import { nearestScale } from "./audio";
import { detectPitch } from "./pitch";
import type { PitchFrame } from "./pitch";

export type TuningMode = "natural" | "hard";
export type TuningOptions = {
  mode: TuningMode;
  strength: number;
  retuneMs: number;
  transpose: number;
  key: number;
  scale: string;
};
export type TuningPoint = { time: number; shift: number; voiced: number };

// Build a continuous correction envelope, not a different resampling ratio
// for each grain. Natural follows the note centre and keeps vibrato; hard tune
// follows the instantaneous pitch to flatten it onto the selected scale.
export function tuningCurve(
  frames: PitchFrame[],
  duration: number,
  options: TuningOptions,
): TuningPoint[] {
  const step = 0.01,
    points: TuningPoint[] = [];
  let index = 0,
    centre = 0,
    shift = options.transpose,
    voiced = 0,
    target = 0,
    lastVoiced = -1;
  for (let time = 0; time <= duration + step / 2; time += step) {
    while (index + 1 < frames.length && frames[index + 1].time <= time) index++;
    const left = frames[index],
      right = frames[index + 1];
    const frame =
      right &&
      Math.abs(right.time - time) < Math.abs((left?.time ?? Infinity) - time)
        ? right
        : left;
    const active =
      frame && Math.abs(frame.time - time) <= 0.025 && frame.confidence >= 0.8;
    let desired = options.transpose;
    if (active) {
      let pitch = frame.midi;
      if (
        left &&
        right &&
        right.time - left.time < 0.025 &&
        time >= left.time
      ) {
        const f = (time - left.time) / (right.time - left.time);
        pitch =
          left.midi + (right.midi - left.midi) * Math.max(0, Math.min(1, f));
      }
      if (lastVoiced < 0 || time - lastVoiced > 0.04) {
        centre = pitch;
        target = nearestScale(pitch, options.key, options.scale);
      }
      // A 120 ms note-centre tracker leaves fast vibrato intact in Natural.
      centre += (pitch - centre) * (1 - Math.exp(-step / 0.12));
      const candidate = nearestScale(pitch, options.key, options.scale);
      // Hysteresis avoids chattering between two notes at a scale boundary.
      if (Math.abs(pitch - candidate) + 0.15 < Math.abs(pitch - target)) {
        target = candidate;
        centre = pitch;
      }
      const tracked = options.mode === "natural" ? centre : pitch;
      let error = target - tracked;
      if (options.mode === "natural" && Math.abs(error) < 0.12) error = 0;
      desired += error * options.strength;
      lastVoiced = time;
    }
    const smoothing = Math.max(0.004, options.retuneMs / 1000);
    shift += (desired - shift) * (1 - Math.exp(-step / smoothing));
    voiced += ((active ? 1 : 0) - voiced) * (1 - Math.exp(-step / 0.015));
    points.push({ time, shift, voiced });
  }
  return points;
}

export async function correctVocal(
  buffer: AudioBuffer,
  options: TuningOptions,
) {
  const frames = detectPitch(buffer);
  if (frames.length < 3 && options.strength > 0 && options.transpose === 0)
    throw new Error("No reliable sung pitch found. Try a clean solo vocal.");
  return renderPitch(
    buffer,
    tuningCurve(frames, buffer.duration, options),
    options.mode,
    frames.length > 0 && options.transpose === 0,
    frames.length
      ? 440 *
          2 **
            ((frames.map((f) => f.midi).sort((a, b) => a - b)[
              Math.floor(frames.length / 2)
            ] -
              69) /
              12)
      : 0,
  );
}

type StretchSchedule = {
  output: number;
  outputTime: number;
  input?: number;
  active?: boolean;
  rate?: number;
  semitones: number;
  formantCompensation?: boolean;
  formantSemitones?: number;
  formantBaseHz?: number;
};
type StretchNode = AudioWorkletNode & {
  configure(config: { blockMs: number; intervalMs: number }): Promise<void>;
  addBuffers(buffers: Float32Array[]): Promise<number>;
  schedule(point: StretchSchedule): Promise<unknown>;
};
type StretchFactory = {
  (
    ctx: OfflineAudioContext,
    options: AudioWorkletNodeOptions,
  ): Promise<StretchNode>;
  moduleUrl: string;
};

// The official MIT Signalsmith spectral engine preserves phase and formants.
// All audio stays in the browser. Padded, latency-compensated buffer mode keeps
// the original onset and sample count, including consonants at either edge.
export async function renderPitch(
  buffer: AudioBuffer,
  points: TuningPoint[],
  mode: TuningMode = "natural",
  preserveUnvoiced = false,
  formantBaseHz = 0,
) {
  if (!points.length || points.every((p) => Math.abs(p.shift) < 0.00001))
    return buffer;
  const { default: createStretch } = (await import(
    /* @vite-ignore */ stretchModuleUrl
  )) as { default: StretchFactory };
  createStretch.moduleUrl = stretchModuleUrl;
  const sr = buffer.sampleRate,
    pad = Math.ceil(sr * 0.15),
    ctx = new OfflineAudioContext(
      buffer.numberOfChannels,
      buffer.length + pad * 2,
      sr,
    ),
    node = await createStretch(ctx, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [buffer.numberOfChannels],
    });
  try {
    await node.configure({
      blockMs: mode === "hard" ? 60 : 120,
      intervalMs: 5,
    });
    const channels = Array.from(
      { length: buffer.numberOfChannels },
      (_, ch) => {
        const data = new Float32Array(buffer.length + pad * 2);
        data.set(buffer.getChannelData(ch), pad);
        return data;
      },
    );
    await node.addBuffers(channels);
    node.connect(ctx.destination);
    // v1.3.2's scheduler uses outputTime for ordering and output for mapping.
    // Supply both, otherwise future changes overwrite the preceding ones.
    const schedules = [
      node.schedule({
        active: true,
        input: 0,
        output: 0,
        outputTime: 0,
        rate: 1,
        semitones: points[0].shift,
        formantSemitones: 0,
        formantCompensation: true,
        formantBaseHz,
      }),
    ];
    for (const p of points) {
      const time = p.time + pad / sr;
      schedules.push(
        node.schedule({ output: time, outputTime: time, semitones: p.shift }),
      );
    }
    await Promise.all(schedules);
    const rendered = await ctx.startRendering(),
      out = new AudioBuffer({
        length: buffer.length,
        sampleRate: sr,
        numberOfChannels: buffer.numberOfChannels,
      });
    let peak = 0;
    for (let ch = 0; ch < out.numberOfChannels; ch++) {
      const input = buffer.getChannelData(ch),
        wet = rendered.getChannelData(ch),
        dest = out.getChannelData(ch);
      for (let i = 0; i < dest.length; i++) {
        const position = i / sr / 0.01,
          index = Math.min(points.length - 1, Math.floor(position)),
          next = Math.min(points.length - 1, index + 1),
          f = position - Math.floor(position),
          mix = preserveUnvoiced
            ? points[index].voiced * (1 - f) + points[next].voiced * f
            : 1;
        dest[i] = input[i] * (1 - mix) + wet[i + pad] * mix;
        if (!Number.isFinite(dest[i]))
          throw new Error("Pitch processing produced invalid audio.");
        peak = Math.max(peak, Math.abs(dest[i]));
      }
    }
    // A single linked gain avoids clipping after spectral reconstruction.
    if (peak > 1)
      for (let ch = 0; ch < out.numberOfChannels; ch++) {
        const data = out.getChannelData(ch);
        for (let i = 0; i < data.length; i++) data[i] *= 0.999 / peak;
      }
    return out;
  } finally {
    node.disconnect();
    node.port.close();
  }
}
