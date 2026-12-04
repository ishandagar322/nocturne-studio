import { uid } from "./model";
import type { Clip, Project } from "./model";

export type SectionRepeat = {
  from: number;
  through: number;
  copies: number;
  name: string;
};

export function sectionSummary(project: Project, options: SectionRepeat) {
  const { from, through, copies } = options;
  if (
    ![from, through, copies].every(Number.isInteger) ||
    from < 1 ||
    through < from ||
    through > project.bars ||
    copies < 1 ||
    copies > 16
  )
    throw new Error("Choose a valid bar range and 1–16 extra copies.");
  const bars = through - from + 1;
  if (project.bars + bars * copies > 256)
    throw new Error(
      "This would exceed 256 bars. Choose fewer copies or a shorter section.",
    );
  const start = (from - 1) * project.beatsPerBar;
  const end = through * project.beatsPerBar;
  const intersects = (clip: Clip) =>
    clip.start < end && clip.start + clip.length > start;
  const tracks = project.tracks.filter((track) => track.clips.some(intersects));
  if (
    tracks.some(
      (track) =>
        track.clips.length + track.clips.filter(intersects).length * copies >
        2048,
    )
  )
    throw new Error(
      "A track would exceed 2,048 clips. Choose fewer copies or a shorter section.",
    );
  const clips = tracks.reduce(
    (sum, track) =>
      sum +
      track.clips.filter(
        (clip) => clip.start < end && clip.start + clip.length > start,
      ).length,
    0,
  );
  if (
    !tracks.some((track) =>
      track.clips.some(
        (clip) =>
          intersects(clip) &&
          (clip.audio ||
            track.patterns.find((p) => p.id === clip.pattern)?.notes.length),
      ),
    )
  )
    throw new Error("Add some notes, drums, or audio in these bars first.");
  return { start, end, bars, clips, tracks: tracks.length };
}

// Insert time, rather than overwriting a later verse or stacking duplicate audio.
// Patterns stay linked just like ordinary clip copies; audio assets are shared.
export function repeatSection(project: Project, options: SectionRepeat) {
  const summary = sectionSummary(project, options);
  const { start, end } = summary;
  const length = end - start;
  const added = length * options.copies;
  const fragment = (clip: Clip, from: number, to: number): Clip => ({
    ...clip,
    id: uid(),
    start: from,
    length: to - from,
    offset: clip.offset + (from - clip.start) * (clip.audio ? clip.speed : 1),
  });

  for (const track of project.tracks) {
    const source = track.clips
      .filter((c) => c.start < end && c.start + c.length > start)
      .map((c) =>
        fragment(
          c,
          Math.max(c.start, start),
          Math.min(c.start + c.length, end),
        ),
      );
    const existing = track.clips.flatMap((clip) => {
      if (clip.start >= end) return [{ ...clip, start: clip.start + added }];
      if (clip.start + clip.length <= end) return [clip];
      const tail = fragment(clip, end, clip.start + clip.length);
      tail.start += added;
      return [{ ...clip, length: end - clip.start }, tail];
    });
    for (let copy = 0; copy < options.copies; copy++)
      for (const clip of source)
        existing.push({
          ...clip,
          id: uid(),
          start: end + copy * length + clip.start - start,
        });
    track.clips = existing.sort((a, b) => a.start - b.start);

    // Copy the section's envelope, including values interpolated at its edges.
    const points = track.automation?.points;
    if (points?.length) {
      const valueAt = (beat: number) => {
        if (beat <= points[0].beat) return points[0].value;
        for (let i = 1; i < points.length; i++) {
          if (beat < points[i].beat) {
            const a = points[i - 1],
              b = points[i];
            return (
              a.value +
              ((b.value - a.value) * (beat - a.beat)) / (b.beat - a.beat)
            );
          }
        }
        return points[points.length - 1].value;
      };
      const before = points.filter((p) => p.beat < end);
      const after = points
        .filter((p) => p.beat > end)
        .map((p) => ({ ...p, beat: p.beat + added }));
      // A tiny boundary ramp represents a reset without duplicate-time points.
      const epsilon = 0.000001;
      const repeated = [{ beat: end - epsilon, value: valueAt(end) }];
      for (let copy = 0; copy < options.copies; copy++) {
        const at = end + copy * length;
        repeated.push({ beat: at, value: valueAt(start) });
        repeated.push(
          ...points
            .filter((p) => p.beat > start && p.beat < end - epsilon)
            .map((p) => ({ ...p, beat: at + p.beat - start })),
        );
        repeated.push({ beat: at + length - epsilon, value: valueAt(end) });
      }
      repeated.push({ beat: end + added, value: valueAt(end) });
      track.automation!.points = [
        ...before.filter((p) => p.beat < end - epsilon),
        ...repeated,
        ...after,
      ];
    }
  }
  project.markers = project.markers.map((marker) => ({
    ...marker,
    beat: marker.beat >= end ? marker.beat + added : marker.beat,
  }));
  project.markers.push({
    beat: end,
    name: options.name.trim().slice(0, 64) || "Repeated section",
  });
  project.markers.sort((a, b) => a.beat - b.beat);
  project.bars += summary.bars * options.copies;
  if (project.loopStart >= end) project.loopStart += added;
  if (project.loopEnd >= end) project.loopEnd += added;
  project.loop = false;
  return summary;
}
