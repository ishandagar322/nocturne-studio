import { nearestScale } from "./audio";
export type PitchFrame = { time: number; midi: number; confidence: number };
export function detectPitch(buffer: AudioBuffer): PitchFrame[] {
  const data = buffer.getChannelData(0),
    sr = buffer.sampleRate,
    frames: PitchFrame[] = [],
    size = 2048,
    hop = Math.round(sr * 0.09);
  for (let offset = 0; offset + size < data.length; offset += hop) {
    let energy = 0;
    for (let i = 0; i < size; i += 2) energy += data[offset + i] ** 2;
    if (energy / (size / 2) < 0.00015) continue;
    let best = 0,
      bestLag = 0;
    const scores = new Float64Array(size / 2 + 1);
    for (
      let lag = Math.floor(sr / 1100);
      lag < Math.min(size / 2, sr / 70);
      lag++
    ) {
      let diff = 0,
        total = 0;
      for (let i = 0; i < size - lag; i += 4) {
        diff += (data[offset + i] - data[offset + i + lag]) ** 2;
        total += data[offset + i] ** 2 + data[offset + i + lag] ** 2;
      }
      const confidence = 1 - diff / (total + 1e-9);
      scores[lag] = confidence;
      // Find the first full autocorrelation peak, not its rising shoulder.
      if (best > 0.85 && confidence < best && lag > bestLag) break;
      if (confidence > best) {
        best = confidence;
        bestLag = lag;
      }
    }
    const left = scores[bestLag - 1],
      right = scores[bestLag + 1],
      denominator = left - 2 * best + right;
    const refinedLag =
      bestLag +
      (Number.isFinite(denominator) && Math.abs(denominator) > 1e-9
        ? Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / denominator))
        : 0);
    if (best > 0.7)
      frames.push({
        time: offset / sr,
        midi: 69 + 12 * Math.log2(sr / refinedLag / 440),
        confidence: best,
      });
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
    hop = 512;
  // One shared alignment reference preserves stereo phase, including recordings
  // whose first channel is silent. Pick the channel with the most signal.
  let reference = buffer.getChannelData(0),
    referenceEnergy = -1;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    let energy = 0;
    for (let i = 0; i < data.length; i++) energy += data[i] * data[i];
    if (energy > referenceEnergy) {
      reference = data;
      referenceEnergy = energy;
    }
  }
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
              aIndex >= reference.length ||
              bIndex < 0 ||
              bIndex >= reference.length
            )
              continue;
            const a = reference[aIndex],
              b = reference[bIndex];
            dot += a * b;
            aEnergy += a * a;
            bEnergy += b * b;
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
