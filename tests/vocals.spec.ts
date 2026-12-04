import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/harness.html");
});

test("phrase comp keeps original takes, surrounding edits and source offsets", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { createProject, compTake, validateProject } = await import(
      "/tests/harness.ts" as string
    );
    const p = createProject(5),
      t = p.tracks[0];
    const a = {
      ...t.clips[0],
      audio: "first",
      start: 4,
      length: 12,
      offset: 2,
      speed: 1.5,
      pitch: 12,
    };
    const b = {
      ...a,
      id: "take-two",
      audio: "second",
      offset: 0,
      speed: 1,
      pitch: 0,
    };
    const midi = {
      ...a,
      id: "keep-midi",
      audio: undefined,
      start: 8,
      length: 4,
    };
    t.clips = [structuredClone(a), midi];
    t.takes = [a, b];
    compTake(t, b, 8, 12);
    const first = t.clips
      .filter((c: typeof a) => c.audio)
      .map((c: typeof a) => ({
        start: c.start,
        length: c.length,
        offset: c.offset,
        audio: c.audio,
      }));
    const id = t.clips.find((c: typeof a) => c.audio === "second").id;
    compTake(t, a, 8, 12);
    return {
      first,
      second: t.clips.find((c: typeof a) => c.id === id),
      midi: t.clips.find((c: typeof a) => c.id === "keep-midi"),
      id,
      takes: t.takes,
      valid: validateProject(p),
    };
  });
  expect(result.first).toEqual([
    { start: 4, length: 4, offset: 2, audio: "first" },
    { start: 8, length: 4, offset: 0 + 4, audio: "second" },
    { start: 12, length: 4, offset: 26, audio: "first" },
  ]);
  expect(result.second.offset).toBe(14);
  expect(result.second.id).toBe(result.id);
  expect(result.takes).toHaveLength(2);
  expect(result.takes[0].length).toBe(12);
  expect(result.midi).toMatchObject({ start: 8, length: 4 });
  expect(result.valid).toBe(true);
});

test("pitch region follows trimmed, sped-up and reversed phrase, not the full source", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { createProject, vocalRegion, transformAudio } = await import(
      "/tests/harness.ts" as string
    );
    const p = createProject(5),
      clip = {
        ...p.tracks[0].clips[0],
        start: 8,
        length: 2,
        offset: 2,
        speed: 2,
        pitch: 0,
      };
    const b = new AudioBuffer({
      length: 44100 * 6,
      sampleRate: 44100,
      numberOfChannels: 1,
    });
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = i / d.length;
    const region = vocalRegion(b, clip, 120),
      reverse = vocalRegion(b, { ...clip, reverse: true }, 120),
      rendered = transformAudio(region, 1, 0);
    return {
      duration: region.duration,
      first: region.getChannelData(0)[0],
      last: region.getChannelData(0).at(-1),
      reverse: reverse.getChannelData(0)[0],
      renderedDuration: rendered.duration,
    };
  });
  expect(result.duration).toBe(1);
  expect(result.first).toBeCloseTo(1 / 6, 4);
  expect(result.last).toBeCloseTo(3 / 6, 3);
  expect(result.reverse).toBeCloseTo(3 / 6, 3);
  expect(result.renderedDuration).toBe(1);
});

test("stretching a trimmed phrase changes duration without baking tape pitch", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { createProject, stretchVocalRegion, detectPitch } = await import(
      "/tests/harness.ts" as string
    );
    const p = createProject(5),
      c = { ...p.tracks[0].clips[0], offset: 1, length: 2, speed: 2, pitch: 0 };
    const b = new AudioBuffer({
      length: 44100 * 4,
      sampleRate: 44100,
      numberOfChannels: 1,
    });
    for (let i = 0; i < b.length; i++)
      b.getChannelData(0)[i] = 0.3 * Math.sin((2 * Math.PI * 220 * i) / 44100);
    const out = stretchVocalRegion(b, c, 120);
    const peak = Math.max(
      ...out.getChannelData(0).slice(10000, 20000).map(Math.abs),
    );
    for (let i = 0; i < out.length; i++)
      out.getChannelData(0)[i] /= Math.max(peak, 0.000001);
    const frames = detectPitch(out);
    return {
      duration: out.duration,
      peak,
      pitch:
        frames.reduce((sum: number, f: { midi: number }) => sum + f.midi, 0) /
        frames.length,
    };
  });
  expect(result.duration).toBe(1);
  expect(result.peak).toBeGreaterThan(0.000001);
  expect(result.pitch).toBeCloseTo(57, 0);
});

test("stretched sustains retain their level through the ending and on right-only stereo", async ({
  page,
}) => {
  const results = await page.evaluate(async () => {
    const { transformAudio } = await import("/tests/harness.ts" as string);
    return [1, 2].map((channels) => {
      const b = new AudioBuffer({
        length: 44100,
        sampleRate: 44100,
        numberOfChannels: channels,
      });
      const input = b.getChannelData(channels - 1);
      for (let i = 0; i < b.length; i++)
        input[i] = 0.3 * Math.sin((2 * Math.PI * 287.109375 * i) / 44100);
      const out = transformAudio(b, 0.25, 0),
        data = out.getChannelData(channels - 1),
        rms = (start: number, end: number) => {
          const part = data.slice(
            Math.round(start * 44100),
            Math.round(end * 44100),
          );
          return Math.sqrt(
            part.reduce((sum, value) => sum + value * value, 0) / part.length,
          );
        };
      return {
        duration: out.duration,
        middle: rms(1, 2),
        ending: rms(3.82, 3.98),
      };
    });
  });
  for (const result of results) {
    expect(result.duration).toBe(4);
    expect(result.middle).toBeGreaterThan(0.15);
    expect(result.ending).toBeGreaterThan(0.15);
  }
});

test("stretch alignment follows signal when the active stereo channel changes", async ({
  page,
}) => {
  const level = await page.evaluate(async () => {
    const { transformAudio } = await import("/tests/harness.ts" as string);
    const b = new AudioBuffer({
      length: 88200,
      sampleRate: 44100,
      numberOfChannels: 2,
    });
    for (let i = 0; i < b.length; i++)
      b.getChannelData(i < 44100 ? 0 : 1)[i] =
        (i < 44100 ? 0.6 : 0.3) *
        Math.sin((2 * Math.PI * 287.109375 * i) / 44100);
    const out = transformAudio(b, 0.25, 0)
      .getChannelData(1)
      .slice(44100 * 6, 44100 * 7);
    return Math.sqrt(
      out.reduce((sum, value) => sum + value * value, 0) / out.length,
    );
  });
  expect(level).toBeGreaterThan(0.15);
});

test("recording playback overrides survive mix rebuilds without mutating the project", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { createProject, recordingMix } = await import(
      "/tests/harness.ts" as string
    );
    const p = createProject(0),
      target = p.tracks[0];
    target.mute = false;
    target.solo = true;
    p.loop = true;
    const initial = recordingMix(p, target.id, 140);
    p.tracks[1].bus = 2;
    p.bpm = 90;
    const rebuilt = recordingMix(p, target.id, 140);
    return {
      initial: initial.tracks[0],
      rebuilt: rebuilt.tracks[0],
      loop: rebuilt.loop,
      bpm: rebuilt.bpm,
      original: p.tracks[0],
    };
  });
  expect(result.initial).toMatchObject({ mute: true, solo: false });
  expect(result.rebuilt).toMatchObject({ mute: true, solo: false });
  expect(result.original).toMatchObject({ mute: false, solo: true });
  expect(result.loop).toBe(false);
  expect(result.bpm).toBe(140);
});

test("sampler chops and archived takes survive backup and recovery without playing together", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const {
      createProject,
      audioAssets,
      projectFile,
      openProject,
      saveProject,
      restoreProject,
      engine,
    } = await import("/tests/harness.ts" as string);
    const p = createProject(5),
      t = p.tracks[0];
    t.clips = [{ ...t.clips[0], audio: "active", length: 2, fade: 0 }];
    t.takes = [{ ...t.clips[0], id: "archived", audio: "inactive" }];
    t.sample = {
      audio: "sampler",
      name: "Chop",
      root: 60,
      start: 0,
      end: 1,
      reverse: true,
    };
    for (const [id, level] of [
      ["active", 0.1],
      ["inactive", 0.8],
      ["sampler", 0.3],
    ] as const) {
      const b = new AudioBuffer({
        length: 44100,
        sampleRate: 44100,
        numberOfChannels: 1,
      });
      for (let i = 0; i < b.length; i++)
        b.getChannelData(0)[i] =
          level * Math.sin((i * 440 * 2 * Math.PI) / 44100);
      audioAssets.set(id, b);
    }
    await saveProject(p);
    audioAssets.delete("inactive");
    audioAssets.delete("sampler");
    const restored = await restoreProject(p),
      local = audioAssets.has("inactive") && audioAssets.has("sampler");
    const backup = await projectFile(restored),
      imported = await openProject(new File([backup], "takes.nocturne"));
    const original = await engine.render(imported, 0, 2, 22050);
    imported.tracks[0].takes = [];
    const withoutTakes = await engine.render(imported, 0, 2, 22050);
    return {
      local,
      stored: !!audioAssets.get(
        JSON.parse(await backup.text()).tracks[0].takes[0].audio,
      ),
      imported: !!audioAssets.get(imported.tracks[0].clips[0].audio),
      samplerRemapped: imported.tracks[0].sample.audio !== "sampler",
      samplerPCM: audioAssets
        .get(imported.tracks[0].sample.audio)
        ?.getChannelData(0)[1000],
      difference: original
        .getChannelData(0)
        .reduce(
          (sum: number, value: number, i: number) =>
            sum + Math.abs(value - withoutTakes.getChannelData(0)[i]),
          0,
        ),
    };
  });
  expect(result.local).toBe(true);
  expect(result.stored).toBe(true);
  expect(result.imported).toBe(true);
  expect(result.samplerRemapped).toBe(true);
  expect(result.samplerPCM).toBeCloseTo(
    0.3 * Math.sin((1000 * 440 * 2 * Math.PI) / 44100),
    5,
  );
  expect(result.difference).toBeLessThan(0.0001);
});

test("phrase materialization and stretching respect a reversed split's source bounds", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { createProject, splitClip, vocalRegion, stretchVocalRegion } =
      await import("/tests/harness.ts" as string);
    const buffer = new AudioBuffer({
      length: 44100 * 4,
      sampleRate: 44100,
      numberOfChannels: 1,
    });
    buffer.getChannelData(0).fill(0.8);
    buffer.getChannelData(0).fill(0.2, 44100, 88200);
    const clip = {
      ...createProject(5).tracks[0].clips[0],
      start: 0,
      audio: "source",
      offset: 2,
      length: 4,
      speed: 1,
      pitch: 0,
      reverse: true,
    };
    const [, right] = splitClip(clip, 2, 120, buffer.duration);
    return [
      vocalRegion(buffer, right, 120),
      stretchVocalRegion(buffer, right, 120),
    ].map((b) => ({
      duration: b.duration,
      peak: b
        .getChannelData(0)
        .reduce((max: number, v: number) => Math.max(max, Math.abs(v)), 0),
    }));
  });
  for (const region of result) {
    expect(region.duration).toBe(1);
    expect(region.peak).toBeCloseTo(0.2, 5);
  }
});

test("comping over a reversed clip's silent tail keeps recovery valid and the remainder silent", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { createProject, compTake, validateProject, vocalRegion } =
      await import("/tests/harness.ts" as string);
    const p = createProject(5),
      t = p.tracks[0],
      base = t.clips[0];
    t.clips = [
      {
        ...base,
        audio: "tail",
        start: 0,
        length: 8,
        offset: 0.5,
        sourceEnd: 1,
        reverse: true,
      },
    ];
    const take = {
      ...base,
      id: "new-take",
      audio: "take",
      start: 2,
      length: 2,
      offset: 0,
    };
    compTake(t, take, 2, 4);
    const tail = t.clips.find((c) => c.start === 4)!;
    const buffer = new AudioBuffer({
      length: 44100,
      sampleRate: 44100,
      numberOfChannels: 1,
    });
    buffer.getChannelData(0).fill(0.8);
    return {
      valid: validateProject(p),
      peak: vocalRegion(buffer, tail, 120)
        .getChannelData(0)
        .reduce((max: number, v: number) => Math.max(max, Math.abs(v)), 0),
    };
  });
  expect(result.valid).toBe(true);
  expect(result.peak).toBe(0);
});

for (const pitch of [-12, 12]) {
  for (const bounded of [false, true]) {
    test(`stretch preserves a reversed chop at pitch ${pitch}, bounded ${bounded}`, async ({
      page,
    }) => {
      const result = await page.evaluate(
        async ({ pitch, bounded }) => {
          const { createProject, audioClipRegion, stretchVocalRegion } =
            await import("/tests/harness.ts" as string);
          const clip = {
            ...createProject(5).tracks[0].clips[0],
            audio: "source",
            offset: 2,
            length: 2,
            speed: 1,
            pitch,
            reverse: true,
            ...(bounded ? { sourceEnd: 2.5 } : {}),
          };
          const buffer = new AudioBuffer({
            length: 44100 * 4,
            sampleRate: 44100,
            numberOfChannels: 1,
          });
          const { start, end, rate } = audioClipRegion(
            clip,
            120,
            buffer.duration,
          );
          buffer.getChannelData(0).fill(0.8);
          buffer.getChannelData(0).fill(0.2, start * 44100, end * 44100);
          const output = stretchVocalRegion(buffer, clip, 120);
          return {
            expectedDuration: (end - start) / rate,
            duration: output.duration,
            peak: output
              .getChannelData(0)
              .reduce(
                (max: number, v: number) => Math.max(max, Math.abs(v)),
                0,
              ),
          };
        },
        { pitch, bounded },
      );
      expect(result.duration).toBeCloseTo(result.expectedDuration, 4);
      expect(result.peak).toBeCloseTo(0.2, 5);
    });
  }
}
