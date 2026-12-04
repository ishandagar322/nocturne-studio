import { uid } from "./model";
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
  return {
    ...clip,
    id: uid(),
    start,
    length: end - start,
    offset: clip.offset + (start - clip.start) * clipRate(clip),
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
  const rate = clipRate(clip),
    sr = buffer.sampleRate,
    sourceStart = (clip.offset * 60 * sr) / bpm,
    available = Math.max(0, (buffer.length - sourceStart) / rate),
    length = Math.max(
      1,
      Math.min(Math.round((clip.length * 60 * sr) / bpm), Math.ceil(available)),
    ),
    out = new AudioBuffer({
      numberOfChannels: buffer.numberOfChannels,
      length,
      sampleRate: sr,
    });
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const input = buffer.getChannelData(channel),
      output = out.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      const pos = sourceStart + i * rate,
        index = Math.floor(pos),
        fraction = pos - index,
        a = clip.reverse ? input.length - 1 - index : index,
        b = clip.reverse ? a - 1 : a + 1;
      output[i] = (input[a] || 0) * (1 - fraction) + (input[b] || 0) * fraction;
    }
  }
  return out;
}

export function stretchVocalRegion(
  buffer: AudioBuffer,
  clip: Clip,
  bpm: number,
) {
  // Read source-speed material first. Resampling at tape speed here would bake
  // its pitch shift into the supposedly pitch-independent stretch.
  const source = vocalRegion(
    buffer,
    { ...clip, length: clip.length * clip.speed, speed: 1, pitch: 0 },
    bpm,
  );
  return transformAudio(source, clip.speed, clip.pitch);
}
