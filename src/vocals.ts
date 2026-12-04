import { audioClipRegion, uid } from "./model";
import type { Clip, Track, Project } from "./model";
import { transformAudio } from "./pitch";

export const clipRate = (clip: Clip) => clip.speed * 2 ** (clip.pitch / 12);

export function recordingMix(
  project: Project,
  targetId: string,
  bpm = project.bpm,
): Project {
  return {
    ...project,
    bpm,
    loop: false,
    tracks: project.tracks.map((t) =>
      t.id === targetId ? { ...t, mute: true, solo: false } : t,
    ),
  };
}

// Offsets are source beats; lengths and placement are arrangement beats.
export function sliceAudioClip(clip: Clip, start: number, end: number): Clip {
  const rate = clipRate(clip),
    sourceEnd = Math.max(
      clip.offset,
      clip.sourceEnd ?? clip.offset + clip.length * rate,
    );
  return {
    ...clip,
    id: uid(),
    start,
    length: end - start,
    offset: clip.reverse
      ? Math.max(clip.offset, sourceEnd - (end - clip.start) * rate)
      : clip.offset + (start - clip.start) * rate,
    ...(clip.reverse
      ? {
          sourceEnd: Math.max(
            clip.offset,
            sourceEnd - (start - clip.start) * rate,
          ),
        }
      : {}),
  };
}

// Keep the original recordings separate from the audible comp. Replacing a
// phrase never layers two takes or destroys the remainder of an existing edit.
export function compTake(track: Track, take: Clip, start: number, end: number) {
  start = Math.max(start, take.start);
  end = Math.min(end, take.start + take.length);
  if (!Number.isFinite(start + end) || end <= start) return undefined;
  const phrase = sliceAudioClip(take, start, end);
  const selected = track.clips.find(
    (c) =>
      !!c.audio &&
      Math.abs(c.start - start) < 0.00001 &&
      Math.abs(c.start + c.length - end) < 0.00001,
  );
  if (selected) phrase.id = selected.id;
  track.clips = track.clips.flatMap((clip) => {
    if (!clip.audio) return [clip];
    const clipEnd = clip.start + clip.length;
    if (clipEnd <= start || clip.start >= end) return [clip];
    return [
      ...(clip.start < start ? [sliceAudioClip(clip, clip.start, start)] : []),
      ...(clipEnd > end ? [sliceAudioClip(clip, end, clipEnd)] : []),
    ];
  });
  track.clips.push(phrase);
  track.clips.sort((a, b) => a.start - b.start);
  return phrase;
}

// Materialize only what the selected clip plays, including trim, tape speed,
// transpose and reverse. Pitch analysis and destructive renders share this view.
export function vocalRegion(buffer: AudioBuffer, clip: Clip, bpm: number) {
  const { rate, start, end } = audioClipRegion(clip, bpm, buffer.duration),
    sr = buffer.sampleRate,
    sourceStart = start * sr,
    sourceEnd = end * sr,
    available = Math.max(0, (sourceEnd - sourceStart) / rate),
    length = Math.max(
      1,
      Math.min(Math.round((clip.length * 60 * sr) / bpm), Math.ceil(available)),
    ),
    out = new AudioBuffer({
      numberOfChannels: buffer.numberOfChannels,
      length,
      sampleRate: sr,
    });
  if (available <= 0) return out;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const input = buffer.getChannelData(channel),
      output = out.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      const pos = clip.reverse
          ? sourceEnd - 1 - i * rate
          : sourceStart + i * rate,
        index = Math.floor(pos),
        fraction = pos - index;
      output[i] =
        (input[index] || 0) * (1 - fraction) +
        (input[index + 1] || 0) * fraction;
    }
  }
  return out;
}

export function stretchVocalRegion(
  buffer: AudioBuffer,
  clip: Clip,
  bpm: number,
) {
  // Freeze playback's source window before clearing tape rate or transpose.
  // Read at native speed so the stretch removes tape pitch, not source bounds.
  const { start, end, rate } = audioClipRegion(clip, bpm, buffer.duration),
    spb = 60 / bpm;
  if (end <= start) return vocalRegion(buffer, clip, bpm);
  const source = vocalRegion(
    buffer,
    {
      ...clip,
      offset: start / spb,
      sourceEnd: end / spb,
      length: (end - start) / spb,
      speed: 1,
      pitch: 0,
    },
    bpm,
  );
  return transformAudio(source, rate, clip.pitch);
}
