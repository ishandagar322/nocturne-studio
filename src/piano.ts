import { n, scales } from "./model";
import type { Note } from "./model";

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

// Keep note onsets on the chosen grid without ever putting one at the
// pattern's exclusive end. Shorten its tail only when the new onset needs it.
export function quantizeNotes(notes: Note[], grid: number, length: number) {
  for (const note of notes) {
    const last = Math.max(0, (Math.ceil(length / grid) - 1) * grid);
    note.start = clamp(Math.round(note.start / grid) * grid, 0, last);
    note.length = clamp(note.length, 0.001, length - note.start);
  }
}

export function chordPitches(
  root: number,
  scale: string,
  degree: number,
  seventh = false,
  inversion = 0,
) {
  const steps = scales[scale] || scales.Minor;
  const pitches = (seventh ? [0, 2, 4, 6] : [0, 2, 4]).map((offset) => {
    const index = degree + offset;
    return (
      48 +
      root +
      steps[index % steps.length] +
      12 * Math.floor(index / steps.length)
    );
  });
  for (let i = 0; i < inversion; i++) pitches.push(pitches.shift()! + 12);
  return pitches;
}

export function chordNotes(pitches: number[], start: number, length: number) {
  return pitches.map((pitch) => n(pitch, start, length, 0.65));
}

export function chordPlacement(
  beat: number,
  duration: number,
  grid: number,
  length: number,
) {
  // Snap forward: after changing resolution, rounding backward would overlap
  // the previous chord. At the exclusive end require an explicit earlier beat.
  const start = Math.max(0, Math.ceil((beat - 1) / grid) * grid);
  if (start >= length) return null;
  const clipped = Math.min(duration, length - start);
  return {
    start,
    length: clipped,
    nextBeat: Math.min(length, Math.ceil((start + clipped) / grid) * grid) + 1,
  };
}

// Clip offsets matter for trimmed clips; the playhead must disappear outside
// the selected clip, rather than falsely looping over an inactive pattern.
export function patternPosition(
  position: number,
  length: number,
  clip?: { start: number; length: number; offset: number },
) {
  if (clip && (position < clip.start || position >= clip.start + clip.length))
    return null;
  const local = position - (clip?.start ?? 0) + (clip?.offset ?? 0);
  return ((local % length) + length) % length;
}
