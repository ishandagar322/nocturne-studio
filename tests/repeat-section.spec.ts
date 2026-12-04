import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/harness.html");
});

test("repeating a beat copies every lane with unique clips and audible music in each section", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { createProject, makeTrack, n, validateProject, engine } =
      await import("/tests/harness.ts" as string);
    const { repeatSection } = await import("/src/repeatSection.ts" as string);
    const project = createProject(5);
    project.tracks = ["grand", "kick", "snare", "hat"].map((instrument, i) => {
      const track = makeTrack(instrument, i);
      track.patterns[0].notes = [0, 4, 8, 12].map((at) =>
        n(i ? 36 : 60, at, 0.2),
      );
      return track;
    });
    const patterns = project.tracks.map((t: { patterns: unknown }) =>
      JSON.stringify(t.patterns),
    );
    const summary = repeatSection(project, {
      from: 1,
      through: 4,
      copies: 3,
      name: "Verse",
    });
    const data = (await engine.render(project, 0, 64, 11025)).getChannelData(0);
    return {
      summary,
      starts: project.tracks.map((t: { clips: { start: number }[] }) =>
        t.clips.map((c) => c.start),
      ),
      ids: project.tracks.flatMap((t: { clips: { id: string }[] }) =>
        t.clips.map((c) => c.id),
      ),
      patternsUnchanged: project.tracks.every(
        (t: { patterns: unknown }, i: number) =>
          JSON.stringify(t.patterns) === patterns[i],
      ),
      valid: validateProject(project),
      loop: project.loop,
      energies: [0, 1, 2, 3].map((section) => {
        const chunk = data.slice(
          section * 8 * 11025,
          (section + 1) * 8 * 11025,
        );
        return (
          chunk.reduce((sum: number, v: number) => sum + v * v, 0) /
          chunk.length
        );
      }),
    };
  });
  expect(result.summary).toMatchObject({ clips: 4, tracks: 4, bars: 4 });
  expect(result.starts).toEqual(Array(4).fill([0, 16, 32, 48]));
  expect(new Set(result.ids).size).toBe(16);
  expect(result.patternsUnchanged).toBe(true);
  expect(result.valid).toBe(true);
  expect(result.loop).toBe(false);
  for (const energy of result.energies) expect(energy).toBeGreaterThan(0.00001);
});

test("inserting a section preserves later material, audio settings, markers and automation", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { createProject, validateProject } = await import(
      "/tests/harness.ts" as string
    );
    const { repeatSection } = await import("/src/repeatSection.ts" as string);
    const project = createProject(5),
      track = project.tracks[0];
    track.clips[0] = {
      ...track.clips[0],
      audio: "test-audio",
      speed: 2,
      offset: 3,
      pitch: 12,
      fade: 0.5,
      start: 4,
      length: 8,
    };
    track.clips.push({
      ...track.clips[0],
      id: "at-boundary",
      start: 12,
      length: 4,
    });
    track.clips.push({ ...track.clips[0], id: "later", start: 24, length: 4 });
    track.automation = {
      parameter: "volume",
      points: [
        { beat: 0, value: 0 },
        { beat: 8, value: 0.8 },
        { beat: 16, value: 0 },
        { beat: 24, value: 0.5 },
      ],
    };
    project.markers = [
      { beat: 0, name: "Intro" },
      { beat: 12, name: "Hook" },
    ];
    project.loopStart = 16;
    project.loopEnd = 32;
    repeatSection(project, { from: 2, through: 3, copies: 1, name: "Verse" });
    return {
      clips: track.clips.map(
        ({
          start,
          length,
          offset,
          id,
        }: {
          start: number;
          length: number;
          offset: number;
          id: string;
        }) => ({ start, length, offset, id }),
      ),
      audioUnchanged: track.clips.every(
        (c: { speed: number; pitch: number; fade: number }) =>
          c.speed === 2 && c.pitch === 12 && c.fade === 0.5,
      ),
      markers: project.markers,
      points: track.automation.points,
      loopStart: project.loopStart,
      loopEnd: project.loopEnd,
      valid: validateProject(project),
    };
  });
  expect(
    result.clips.map(({ start, length, offset }) => ({
      start,
      length,
      offset,
    })),
  ).toEqual([
    { start: 4, length: 8, offset: 3 },
    { start: 12, length: 8, offset: 3 },
    { start: 20, length: 4, offset: 3 },
    { start: 32, length: 4, offset: 3 },
  ]);
  expect(result.clips.at(-1)?.id).toBe("later");
  expect(result.audioUnchanged).toBe(true);
  expect(result.markers).toEqual([
    { beat: 0, name: "Intro" },
    { beat: 12, name: "Verse" },
    { beat: 20, name: "Hook" },
  ]);
  expect(result.points).toContainEqual({ beat: 12, value: 0.4 });
  expect(result.points).toContainEqual({ beat: 16, value: 0.8 });
  expect(result.points).toContainEqual({ beat: 32, value: 0.5 });
  expect(result.loopStart).toBe(24);
  expect(result.loopEnd).toBe(40);
  expect(result.valid).toBe(true);
});

test("section edges cannot slice sustained MIDI, transposed audio or faded recordings", async ({
  page,
}) => {
  const outcomes = await page.evaluate(async () => {
    const { createProject, n } = await import("/tests/harness.ts" as string);
    const { repeatSection } = await import("/src/repeatSection.ts" as string);
    return ["midi", "pitched", "faded"].flatMap((kind) =>
      [1, 2].map((from) => {
        const project = createProject(5),
          track = project.tracks[0];
        track.patterns[0].notes = [n(60, 0, 16)];
        if (kind !== "midi")
          Object.assign(track.clips[0], {
            audio: "asset",
            pitch: 12,
            speed: 2,
            fade: 0.5,
          });
        const before = JSON.stringify(project);
        let message = "";
        try {
          repeatSection(project, {
            from,
            through: from === 1 ? 2 : 4,
            copies: 1,
            name: "Verse",
          });
        } catch (e) {
          message = (e as Error).message;
        }
        return { kind, message, unchanged: before === JSON.stringify(project) };
      }),
    );
  });
  for (const outcome of outcomes) {
    expect(outcome.message, outcome.kind).toContain("whole clip");
    expect(outcome.unchanged).toBe(true);
  }
});

test("empty, invalid and oversized repeats fail without changing the project", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { createProject, n } = await import("/tests/harness.ts" as string);
    const { repeatSection } = await import("/src/repeatSection.ts" as string);
    const project = createProject(5);
    const check = (from: number, through: number, copies: number) => {
      const before = JSON.stringify(project);
      let error = "";
      try {
        repeatSection(project, { from, through, copies, name: "" });
      } catch (e) {
        error = (e as Error).message;
      }
      return { error, unchanged: before === JSON.stringify(project) };
    };
    const results = [
      check(1, 4, 1),
      check(0, 4, 1),
      check(1, 4, NaN),
      check(4, 1, 1),
    ];
    project.tracks[0].patterns[0].notes = [n(60, 0)];
    project.bars = 256;
    results.push(check(1, 4, 1));
    project.bars = 32;
    project.tracks[0].clips = Array.from({ length: 1100 }, (_, i) => ({
      ...project.tracks[0].clips[0],
      id: `clip-${i}`,
    }));
    results.push(check(1, 4, 1));
    return results;
  });
  for (const entry of result) {
    expect(entry.error).not.toBe("");
    expect(entry.unchanged).toBe(true);
  }
});
