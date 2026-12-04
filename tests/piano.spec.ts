import { expect, test } from "@playwright/test";

test("scale lock at MIDI boundaries never invalidates a project or leaves its scale", async ({
  page,
}) => {
  await page.goto("/tests/harness.html");
  const result = await page.evaluate(async () => {
    const { nearestScale } = await import("/src/audio.ts" as string);
    const { scales } = await import("/src/model.ts" as string);
    return Object.entries(scales).flatMap(([scale, tones]) =>
      Array.from({ length: 12 }, (_, root) =>
        [-20, 0, 127, 150].map((raw) => {
          const pitch = nearestScale(raw, root, scale);
          return (
            pitch >= 0 &&
            pitch <= 127 &&
            (tones as number[]).includes((((pitch - root) % 12) + 12) % 12)
          );
        }),
      ).flat(),
    );
  });
  expect(result.every(Boolean)).toBe(true);
});

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/harness.html");
});

test("quantize keeps final notes audible and on-grid, clipping only overflowing tails", async ({
  page,
}) => {
  const notes = await page.evaluate(async () => {
    const { quantizeNotes } = await import("/src/piano.ts" as string);
    const { n } = await import("/src/model.ts" as string);
    const notes = [n(60, 15.75, 0.25), n(67, 1.25, 0.5), n(63, 14.9, 1.1)];
    quantizeNotes(notes, 0.5, 16);
    return notes;
  });
  expect(notes.map((n) => n.start)).toEqual([15.5, 1.5, 15]);
  expect(notes.map((n) => n.length)).toEqual([0.25, 0.5, 1]);
  for (const note of notes)
    expect(note.start + note.length).toBeLessThanOrEqual(16);
});

test("chord help builds a minor progression, extensions and inversions across the octave", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { chordPitches, chordNotes } = await import(
      "/src/piano.ts" as string
    );
    const tonic = chordPitches(0, "Minor", 0);
    return {
      progression: [0, 5, 2, 6].map((degree) =>
        chordPitches(0, "Minor", degree),
      ),
      seventh: chordPitches(0, "Minor", 0, true),
      inversion: chordPitches(0, "Minor", 0, false, 1),
      dominant: chordPitches(9, "Harmonic minor", 4),
      notes: chordNotes(tonic, 15.5, 0.5),
    };
  });
  expect(result.progression).toEqual([
    [48, 51, 55],
    [56, 60, 63],
    [51, 55, 58],
    [58, 62, 65],
  ]);
  expect(result.seventh).toEqual([48, 51, 55, 58]);
  expect(result.inversion).toEqual([51, 55, 60]);
  expect(result.dominant).toEqual([64, 68, 71]);
  expect(new Set(result.notes.map((n) => n.id)).size).toBe(3);
  expect(result.notes.every((n) => n.start === 15.5 && n.length === 0.5)).toBe(
    true,
  );
});

test("piano playhead respects trimmed clips and vanishes outside their arrangement range", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { patternPosition } = await import("/src/piano.ts" as string);
    const clip = { start: 8, length: 24, offset: 4 };
    return [7, 8, 20, 31, 32, 40].map((beat) =>
      patternPosition(beat, 16, clip),
    );
  });
  expect(result).toEqual([null, 4, 0, 11, null, null]);
});

test("chord advance never overlaps after a grid change or silently repeats the final chord", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { chordPlacement } = await import("/src/piano.ts" as string);
    const first = chordPlacement(1, 1.125, 0.125, 16)!;
    const next = chordPlacement(first.nextBeat, 1.125, 0.5, 16)!;
    const final = chordPlacement(16.875, 4, 0.125, 16)!;
    return {
      first,
      next,
      final,
      full: chordPlacement(final.nextBeat, 4, 0.125, 16),
      coarserEnd: chordPlacement(16.875, 4, 1, 16),
    };
  });
  expect(result.next.start).toBe(1.5);
  expect(result.next.start).toBeGreaterThanOrEqual(
    result.first.start + result.first.length,
  );
  expect(result.final.length).toBe(0.125);
  expect(result.final.nextBeat).toBe(17);
  expect(result.full).toBeNull();
  expect(result.coarserEnd).toBeNull();
});
