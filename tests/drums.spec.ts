import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/harness.html");
});

test("selected drum variation wins over a different pattern at the playhead", async ({
  page,
}) => {
  const actual = await page.evaluate(async () => {
    const { makeTrack, rackContext } = await import(
      "/tests/harness.ts" as string
    );
    const track = makeTrack("kick"),
      first = track.patterns[0];
    track.patterns.push({ ...first, id: "variation", notes: [] });
    track.clips.push({
      ...track.clips[0],
      id: "later",
      start: 16,
      pattern: "variation",
    });
    return {
      selected: rackContext(track, track.id, "later", 0).pattern.id,
      otherRow: rackContext(track, "different-track", "later", 0).pattern.id,
      first: first.id,
    };
  });
  expect(actual.selected).toBe("variation");
  expect(actual.otherRow).toBe(actual.first);
});

test("drum voices differ in envelope and tone and 808s glide to a tuned octave", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { synthBuffer } = await import("/tests/harness.ts" as string),
      ctx = new OfflineAudioContext(1, 1, 22050);
    const voices = ["kick", "snare", "clap", "hat", "rim", "808"].map((id) => {
      const a = synthBuffer(ctx, id, 36, 0.9, 0).getChannelData(0),
        b = synthBuffer(ctx, id, 36, 0.9, 8).getChannelData(0);
      let delta = 0;
      for (let i = 0; i < Math.min(a.length, b.length); i++)
        delta += Math.abs(a[i] - b[i]);
      return {
        id,
        delta: delta / Math.min(a.length, b.length),
        finite: b.every(Number.isFinite),
      };
    });
    const hz = (data: Float32Array) => {
      let crossings = 0;
      for (
        let i = Math.floor(0.4 * ctx.sampleRate);
        i < Math.floor(0.8 * ctx.sampleRate);
        i++
      )
        if (data[i] <= 0 && data[i + 1] > 0) crossings++;
      return crossings / 0.4;
    };
    return {
      voices,
      plain: hz(synthBuffer(ctx, "808", 36, 0.9, 0).getChannelData(0)),
      glide: hz(synthBuffer(ctx, "808", 36, 0.9, 0, 12).getChannelData(0)),
      variant: hz(synthBuffer(ctx, "808", 36, 0.9, 8).getChannelData(0)),
    };
  });
  for (const v of result.voices) {
    expect(v.finite, v.id).toBe(true);
    expect(v.delta, v.id).toBeGreaterThan(0.005);
  }
  expect(result.plain).toBeGreaterThan(60);
  expect(result.plain).toBeLessThan(70);
  expect(result.variant).toBeGreaterThan(60);
  expect(result.variant).toBeLessThan(70);
  expect(result.glide).toBeGreaterThan(125);
  expect(result.glide).toBeLessThan(137);
});

test("sampler chops reverse only their region and audio survives recovery and portable import", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const {
        createProject,
        audioAssets,
        samplerBuffer,
        saveProject,
        restoreProject,
        projectFile,
        openProject,
        engine,
        n,
      } = await import("/tests/harness.ts" as string),
      ctx = new OfflineAudioContext(1, 1, 22050),
      raw = ctx.createBuffer(1, 22050, 22050),
      data = raw.getChannelData(0);
    for (let i = 0; i < data.length; i++)
      data[i] = (i / data.length) * 0.4 + 0.1 * Math.sin(i * 0.1);
    audioAssets.set("sampler-original", raw);
    const p = createProject(5),
      t = p.tracks[0];
    t.sample = {
      audio: "sampler-original",
      name: "Chop",
      root: 60,
      start: 0.2,
      end: 0.6,
      reverse: true,
    };
    t.patterns[0].notes = [n(60, 0, 1, 0.8)];
    const chop = samplerBuffer(ctx, t)!.getChannelData(0),
      expected = data.slice(4410, 13230).reverse();
    const delta = chop.reduce(
      (sum: number, value: number, i: number) =>
        sum + Math.abs(value - expected[i]),
      0,
    );
    await saveProject(p);
    const backup = await projectFile(p);
    audioAssets.clear();
    const restored = await restoreProject(p),
      recovered = !!audioAssets.get(restored!.tracks[0].sample!.audio);
    const imported = await openProject(new File([backup], "sample.nocturne")),
      importedSample = imported.tracks[0].sample!;
    const rendered = (
      await engine.render(imported, 0, 2, 22050)
    ).getChannelData(0);
    return {
      delta,
      recovered,
      isolated: importedSample.audio !== "sampler-original",
      frames: audioAssets.get(importedSample.audio)!.length,
      audible: rendered.some((v: number) => Math.abs(v) > 0.001),
      region: [
        importedSample.start,
        importedSample.end,
        importedSample.reverse,
      ],
    };
  });
  expect(result.delta).toBe(0);
  expect(result.recovered).toBe(true);
  expect(result.isolated).toBe(true);
  expect(result.frames).toBe(22050);
  expect(result.audible).toBe(true);
  expect(result.region).toEqual([0.2, 0.6, true]);
});

test("zero probability remains silent even for a note whose deterministic hash is zero", async ({
  page,
}) => {
  const silent = await page.evaluate(async () => {
    const { createProject, engine, n } = await import(
        "/tests/harness.ts" as string
      ),
      p = createProject(5),
      t = p.tracks[0];
    t.instrument = "808";
    const note = n(0, 0, 1, 1);
    note.probability = 0;
    t.patterns[0].notes = [note];
    return (await engine.render(p, 0, 2, 22050))
      .getChannelData(0)
      .every((v: number) => v === 0);
  });
  expect(silent).toBe(true);
});

test("trimming a long stereo sample evicts old PCM regions while reusing the current chop", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { makeTrack, samplerBuffer, audioAssets } = await import(
        "/tests/harness.ts" as string
      ),
      ctx = new OfflineAudioContext(1, 1, 22050),
      raw = ctx.createBuffer(2, 90 * 22050, 22050),
      track = makeTrack("piano");
    audioAssets.set("long-trim", raw);
    track.sample = {
      audio: "long-trim",
      name: "Long",
      root: 60,
      start: 0,
      end: 89,
      reverse: false,
    };
    const first = samplerBuffer(ctx, track);
    for (let i = 1; i <= 4; i++) {
      track.sample.start = i;
      samplerBuffer(ctx, track);
    }
    const last = samplerBuffer(ctx, track),
      reused = last === samplerBuffer(ctx, track);
    track.sample.start = 0;
    const evicted = first !== samplerBuffer(ctx, track);
    const beforeReplacement = samplerBuffer(ctx, track);
    audioAssets.set("long-trim", ctx.createBuffer(2, 90 * 22050, 22050));
    const invalidated = beforeReplacement !== samplerBuffer(ctx, track);
    return { reused, evicted, invalidated };
  });
  expect(result).toEqual({ reused: true, evicted: true, invalidated: true });
});

for (const reverse of [false, true]) {
  for (const pitch of [0, 12]) {
    test(`splitting ${reverse ? "reversed" : "forward"} audio at pitch ${pitch} preserves source order and silent tails`, async ({
      page,
    }) => {
      const errors = await page.evaluate(
        async ({ reverse, pitch }) => {
          const { createProject, engine, audioAssets, splitClip } =
              await import("/tests/harness.ts" as string),
            ctx = new OfflineAudioContext(1, 1, 22050),
            raw = ctx.createBuffer(1, 22050, 22050);
          for (let i = 0; i < raw.length; i++)
            raw.getChannelData(0)[i] = 0.2 * Math.sin(i * (0.03 + i / 500000));
          audioAssets.set("split-source", raw);
          const errors: number[] = [];
          for (const length of [0.5, 2]) {
            const p = createProject(5),
              t = p.tracks[0],
              clip = t.clips[0];
            p.bpm = 120;
            Object.assign(clip, {
              audio: "split-source",
              offset: 1,
              length,
              reverse,
              pitch,
              speed: 1,
              fade: 0,
            });
            const original = (await engine.render(p, 0, 4, 22050))
              .getChannelData(0)
              .slice();
            for (const fraction of [0.25, 0.75]) {
              t.clips = splitClip(
                clip,
                clip.start + length * fraction,
                p.bpm,
                raw.duration,
              );
              const actual = (
                await engine.render(p, 0, 4, 22050)
              ).getChannelData(0);
              errors.push(
                actual.reduce(
                  (sum: number, x: number, i: number) =>
                    sum + Math.abs(x - original[i]),
                  0,
                ) / actual.length,
              );
            }
          }
          return errors;
        },
        { reverse, pitch },
      );
      for (const error of errors) expect(error).toBeLessThan(0.001);
    });
  }
}

test("an overlong reversed chop cannot play audio before its source start", async ({
  page,
}) => {
  const peak = await page.evaluate(async () => {
    const { createProject, engine, audioAssets } = await import(
        "/tests/harness.ts" as string
      ),
      ctx = new OfflineAudioContext(1, 1, 22050),
      raw = ctx.createBuffer(1, 22050, 22050);
    raw.getChannelData(0).fill(0.25, 0, 11025);
    audioAssets.set("excluded-prefix", raw);
    const p = createProject(5),
      c = p.tracks[0].clips[0];
    p.bpm = 120;
    Object.assign(c, {
      audio: "excluded-prefix",
      offset: 1,
      length: 2,
      reverse: true,
    });
    return (await engine.render(p, 0, 3, 22050))
      .getChannelData(0)
      .reduce((max: number, x: number) => Math.max(max, Math.abs(x)), 0);
  });
  expect(peak).toBe(0);
});

test("sampler and timeline share the transposed clip's source bounds", async ({
  page,
}) => {
  const bounds = await page.evaluate(async () => {
    const { createProject, audioClipRegion } = await import(
        "/tests/harness.ts" as string
      ),
      c = createProject(5).tracks[0].clips[0];
    Object.assign(c, { offset: 1, length: 1, pitch: 12, speed: 1.5 });
    return audioClipRegion(c, 120, 10);
  });
  expect(bounds).toEqual({ start: 0.5, end: 2, rate: 3 });
});

test("reverse split source bounds stay aligned after a tempo change", async ({
  page,
}) => {
  const regions = await page.evaluate(async () => {
    const { createProject, splitClip, audioClipRegion } = await import(
        "/tests/harness.ts" as string
      ),
      c = createProject(5).tracks[0].clips[0];
    Object.assign(c, { audio: "source", offset: 2, length: 2, reverse: true });
    return splitClip(c, 1, 120, 10).map((part) =>
      audioClipRegion(part, 60, 10),
    );
  });
  expect(regions).toEqual([
    { start: 3, end: 4, rate: 1 },
    { start: 2, end: 3, rate: 1 },
  ]);
});

test("offline sampler notes share an oversized chop rather than multiplying PCM", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { createProject, audioAssets, engine, n } = await import(
        "/tests/harness.ts" as string
      ),
      raw = new AudioBuffer({
        numberOfChannels: 2,
        length: 240 * 22050,
        sampleRate: 22050,
      }),
      p = createProject(5),
      track = p.tracks[0],
      buffers = new Set<AudioBuffer>();
    audioAssets.set("oversized-sampler", raw);
    track.sample = {
      audio: "oversized-sampler",
      name: "Long",
      root: 60,
      start: 0,
      end: 240,
      reverse: false,
    };
    track.patterns[0].notes = Array.from({ length: 16 }, (_, i) =>
      n(60, i / 4, 0.2, 0.5),
    );
    const source = engine.source;
    let calls = 0;
    engine.source = function (...args: Parameters<typeof source>) {
      calls++;
      buffers.add(args[1]);
      return source.apply(this, args);
    };
    try {
      await engine.render(p, 0, 4, 22050);
      return { calls, copies: buffers.size };
    } finally {
      engine.source = source;
    }
  });
  expect(result).toEqual({ calls: 16, copies: 1 });
});

test("reversing a nonzero-offset arrangement chop plays only that chop backward", async ({
  page,
}) => {
  const delta = await page.evaluate(async () => {
    const { createProject, engine, audioAssets } = await import(
        "/tests/harness.ts" as string
      ),
      ctx = new OfflineAudioContext(1, 1, 22050),
      raw = ctx.createBuffer(1, 22050, 22050),
      original = raw.getChannelData(0);
    for (let i = 0; i < original.length; i++)
      original[i] = 0.3 * Math.sin(i * (0.03 + i / 500000));
    audioAssets.set("asymmetric", raw);
    const p = createProject(5),
      clip = p.tracks[0].clips[0];
    p.bpm = 120;
    clip.audio = "asymmetric";
    clip.offset = 0.5;
    clip.length = 0.5;
    clip.reverse = true;
    clip.fade = 0.01;
    const actual = (await engine.render(p, 0, 1, 22050))
      .getChannelData(0)
      .slice();
    const expectedBuffer = ctx.createBuffer(1, 5513, 22050);
    expectedBuffer.copyToChannel(original.slice(5512, 11025).reverse(), 0);
    audioAssets.set("expected-chop", expectedBuffer);
    clip.audio = "expected-chop";
    clip.offset = 0;
    clip.reverse = false;
    const expected = (await engine.render(p, 0, 1, 22050)).getChannelData(0);
    return (
      actual.reduce(
        (sum: number, value: number, i: number) =>
          sum + Math.abs(value - expected[i]),
        0,
      ) / actual.length
    );
  });
  expect(delta).toBeLessThan(0.001);
});
