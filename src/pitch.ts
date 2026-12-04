import { nearestScale } from "./audio";
export type PitchFrame = { time: number; midi: number; confidence: number };
export function detectPitch(buffer: AudioBuffer): PitchFrame[] {
  // YIN cumulative-normalized difference, with 10 ms tracking. Downsample
  // before analysis, but never downsample the audio used for the actual render.
  const factor = Math.max(1, Math.floor(buffer.sampleRate / 16000)),
    sr = buffer.sampleRate / factor,
    data = Array.from({ length: buffer.numberOfChannels }, (_, ch) => {
      const source = buffer.getChannelData(ch),
        out = new Float32Array(Math.floor(buffer.length / factor));
      for (let i = 0; i < out.length; i++) {
        let value = 0;
        for (let j = 0; j < factor; j++) value += source[i * factor + j];
        out[i] = value / factor;
      }
      return out;
    }),
    frames: PitchFrame[] = [],
    size = Math.ceil(sr * 0.046),
    hop = Math.round(sr * 0.01),
    minLag = Math.max(2, Math.floor(sr / 1100)),
    maxLag = Math.ceil(sr / 65),
    window = size - maxLag,
    scores = new Float64Array(maxLag + 1);
  for (let offset = 0; offset + size <= data[0].length; offset += hop) {
    let energy = 0,
      source = data[0];
    // Don't average stereo: opposite-polarity or right-only vocals must work.
    for (const channel of data) {
      let level = 0;
      for (let i = 0; i < size; i += 2) level += channel[offset + i] ** 2;
      if (level > energy) {
        energy = level;
        source = channel;
      }
    }
    if (energy / (size / 2) < 0.000016) continue;
    let sum = 0;
    scores[0] = 1;
    for (let lag = 1; lag <= maxLag; lag++) {
      let difference = 0;
      for (let i = 0; i < window; i += 2) {
        const d = source[offset + i] - source[offset + i + lag];
        difference += d * d;
      }
      sum += difference;
      scores[lag] = sum > 0 ? (difference * lag) / sum : 1;
    }
    let lag = minLag;
    while (lag < maxLag && scores[lag] > 0.15) lag++;
    if (lag === maxLag) continue;
    while (lag + 1 < maxLag && scores[lag + 1] < scores[lag]) lag++;
    const a = scores[lag - 1],
      b = scores[lag],
      c = scores[lag + 1],
      denominator = a - 2 * b + c,
      refined =
        lag +
        (Math.abs(denominator) > 1e-9
          ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denominator))
          : 0);
    frames.push({
      time: (offset + size / 2) / sr,
      midi: 69 + 12 * Math.log2(sr / refined / 440),
      confidence: 1 - b,
    });
  }
  // Suppress isolated octave mistakes, not genuine note changes or vibrato.
  for (let i = 1; i + 1 < frames.length; i++) {
    const a = frames[i - 1],
      b = frames[i],
      c = frames[i + 1];
    if (
      c.time - a.time < 0.025 &&
      Math.abs(a.midi - c.midi) < 1 &&
      Math.abs(b.midi - a.midi) > 8
    )
      b.midi = (a.midi + c.midi) / 2;
  }
  return frames;
}
// Windowed overlap/add granular resampling: pitch changes without changing duration.
// A lightweight creative tool for monophonic material, not transparent formant correction.
export function transformAudio(
  buffer: AudioBuffer,
  rate: number,
  semitones: number,
  frames?: PitchFrame[],
  key = 0,
  scale = "Minor",
  correction = 1,
) {
  const sr = buffer.sampleRate,
    outputLength = Math.round(buffer.length / rate),
    out = new AudioBuffer({
      numberOfChannels: buffer.numberOfChannels,
      length: outputLength,
      sampleRate: sr,
    }),
    grain = 2048,
    hop = 512,
    references = Array.from({ length: buffer.numberOfChannels }, (_, ch) =>
      buffer.getChannelData(ch),
    );
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const source = buffer.getChannelData(ch),
      dest = out.getChannelData(ch),
      weights = new Float32Array(outputLength);
    let frameIndex = 0,
      previousCenter = 0,
      previousRatio = 1;
    for (let center = 0; center < outputLength + grain; center += hop) {
      const sourceCenter = center * rate,
        time = sourceCenter / sr;
      while (
        frames &&
        frameIndex + 1 < frames.length &&
        frames[frameIndex + 1].time < time
      )
        frameIndex++;
      const frame = frames?.[frameIndex],
        shift =
          semitones +
          (frame && Math.abs(frame.time - time) < 0.2
            ? (nearestScale(frame.midi, key, scale) - frame.midi) * correction
            : 0),
        ratio = 2 ** (shift / 12);
      let alignedCenter = sourceCenter;
      if (rate !== 1 && center > 0) {
        // Waveform-similarity alignment prevents adjacent time-stretch grains
        // from cancelling voiced material when their source phases differ.
        let bestScore = -Infinity;
        for (
          let candidate = Math.max(0, Math.round(sourceCenter - hop));
          candidate <= Math.min(source.length - 1, sourceCenter + hop);
          candidate += 4
        ) {
          let dot = 0,
            aEnergy = 0,
            bEnergy = 0;
          for (let j = grain / 4; j < grain - hop; j += 32) {
            const aIndex = Math.round(
                previousCenter + (j + hop - grain / 2) * previousRatio,
              ),
              bIndex = Math.round(candidate + (j - grain / 2) * ratio);
            // Align the valid overlap even near the source boundary, rather
            // than dropping alignment for the final grains of a long stretch.
            if (
              aIndex < 0 ||
              aIndex >= buffer.length ||
              bIndex < 0 ||
              bIndex >= buffer.length
            )
              continue;
            // Correlate all channels jointly, not one whole-file reference:
            // signal can move between channels within a recording. Sharing
            // the alignment across channels preserves their stereo phase.
            for (const reference of references) {
              const a = reference[aIndex],
                b = reference[bIndex];
              dot += a * b;
              aEnergy += a * a;
              bEnergy += b * b;
            }
          }
          const score =
            dot / Math.sqrt(aEnergy * bEnergy + 1e-12) -
            (Math.abs(candidate - sourceCenter) / hop) * 0.001;
          if (score > bestScore) {
            bestScore = score;
            alignedCenter = candidate;
          }
        }
      }
      previousCenter = alignedCenter;
      previousRatio = ratio;
      for (let j = 0; j < grain; j++) {
        const target = center + j - grain / 2,
          position = alignedCenter + (j - grain / 2) * ratio;
        if (
          target < 0 ||
          target >= outputLength ||
          position < 0 ||
          position >= source.length - 1
        )
          continue;
        const a = Math.floor(position),
          frac = position - a,
          w = 0.5 - 0.5 * Math.cos((2 * Math.PI * j) / grain);
        dest[target] += (source[a] * (1 - frac) + source[a + 1] * frac) * w;
        weights[target] += w;
      }
    }
    for (let i = 0; i < outputLength; i++)
      if (weights[i] > 0.001) dest[i] /= weights[i];
  }
  return out;
}
