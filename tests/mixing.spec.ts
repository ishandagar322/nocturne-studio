import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/harness.html");
});

test("live insert and bus edits preserve sustained sources and unrelated automation", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { AudioEngine, audioAssets, createProject, makeTrack } = await import(
      "/tests/harness.ts" as string
    );
    const engine = new AudioEngine(),
      p = createProject(5),
      sr = 22050;
    const tone = new AudioBuffer({
      numberOfChannels: 1,
      length: sr * 3,
      sampleRate: sr,
    });
    const data = tone.getChannelData(0);
    for (let i = 0; i < data.length; i++)
      data[i] = 0.05 * Math.sin((2 * Math.PI * 110 * i) / sr);
    audioAssets.set("sustained", tone);
    p.tracks.push(makeTrack());
    p.master = 0.3;
    p.buses = [0, 1, 1, 1];
    p.tracks.forEach((t: any, i: number) => {
      t.volume = 0.5;
      t.pan = i ? 1 : -1;
      t.send = 0;
      t.effects = i ? [] : [{ id: "eq", type: "EQ", amount: 0, enabled: true }];
      t.clips[0].audio = "sustained";
    });
    p.tracks[1].automation = {
      parameter: "volume",
      points: [
        { beat: 0, value: 0.4 },
        { beat: 8, value: 0.4 },
      ],
    };
    const ctx = new OfflineAudioContext(2, sr * 2.5, sr);
    const graph = engine.build(ctx, p, true);
    engine.ctx = ctx;
    engine.master = graph.master;
    engine.channels = graph.channels;
    engine.schedule(ctx, p, graph.channels, 0, 8, (beat: number) => beat * 0.5);
    const actions: [number, () => void][] = [
      [
        0.4,
        () => {
          p.tracks[0].effects[0].amount = 1;
        },
      ],
      [
        0.8,
        () => {
          p.tracks[0].effects[0].enabled = false;
        },
      ],
      [
        1.2,
        () => {
          p.tracks[0].bus = 1;
        },
      ],
      [
        1.6,
        () => {
          p.tracks[0].bus = 0;
        },
      ],
      [
        2,
        () => {
          p.tracks[1].mute = true;
        },
      ],
    ];
    const pauses = actions.map(([time]) => ctx.suspend(time));
    const rendering = ctx.startRendering();
    for (let i = 0; i < actions.length; i++) {
      await pauses[i];
      actions[i][1]();
      engine.sync(p);
      await ctx.resume();
    }
    const buffer = await rendering;
    const rms = (ch: number, start: number, end: number) => {
      const samples = buffer
        .getChannelData(ch)
        .slice(Math.floor(start * sr), Math.floor(end * sr));
      return Math.sqrt(
        samples.reduce((sum: number, x: number) => sum + x * x, 0) /
          samples.length,
      );
    };
    engine.disposeGraph();
    return {
      before: rms(0, 0.2, 0.3),
      boosted: rms(0, 0.65, 0.75),
      bypassed: rms(0, 1, 1.1),
      busCut: rms(0, 1.4, 1.5),
      restored: rms(0, 1.8, 1.9),
      unrelatedBefore: rms(1, 0.2, 0.3),
      unrelatedAfter: rms(1, 1.8, 1.9),
      muted: rms(1, 2.3, 2.4),
    };
  });
  expect(result.before).toBeGreaterThan(0.0001);
  expect(result.boosted).toBeGreaterThan(result.before * 8);
  expect(result.bypassed).toBeGreaterThan(result.before * 2);
  expect(result.boosted).toBeGreaterThan(result.bypassed * 2);
  expect(result.busCut).toBeLessThan(0.000001);
  expect(result.restored / result.bypassed).toBeCloseTo(1, 2);
  expect(result.unrelatedAfter / result.unrelatedBefore).toBeCloseTo(1, 2);
  expect(result.muted).toBeLessThan(0.000001);
});

test("shared ambience send contains reverb but no delayed dry impulse", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { AudioEngine, audioAssets, createProject } = await import(
      "/tests/harness.ts" as string
    );
    const p = createProject(5),
      sr = 22050;
    const impulse = new AudioBuffer({
      numberOfChannels: 1,
      length: sr,
      sampleRate: sr,
    });
    impulse.getChannelData(0)[Math.floor(sr * 0.01)] = 1;
    audioAssets.set("impulse", impulse);
    const t = p.tracks[0];
    t.clips[0].audio = "impulse";
    t.clips[0].fade = 0;
    t.effects = [];
    t.volume = 1;
    t.send = 1;
    t.bus = 1;
    p.master = 1;
    p.buses = [0, 1, 1, 1]; // Isolate the send return from the dry bus.
    const b = await new AudioEngine().render(p, 0, 2, sr);
    const d = b.getChannelData(0);
    return {
      peak: d.reduce((max: number, x: number) => Math.max(max, Math.abs(x)), 0),
      tail: d
        .slice(sr * 0.2, sr * 0.4)
        .reduce((sum: number, x: number) => sum + x * x, 0),
    };
  });
  expect(result.peak).toBeGreaterThan(0.0001);
  expect(result.peak).toBeLessThan(0.05);
  expect(result.tail).toBeGreaterThan(0.000001);
});

test("hot masters gain headroom without hard clipping or changing stereo balance", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { AudioEngine, createProject, n, protectMaster, wav } = await import(
      "/tests/harness.ts" as string
    );
    const p = createProject(5),
      engine = new AudioEngine();
    p.master = 1;
    const t = p.tracks[0];
    t.volume = 1.2;
    t.pan = 0.35;
    t.effects = [];
    t.instrument = "analog";
    t.patterns[0].notes = Array.from({ length: 32 }, (_, i) =>
      n(36 + i, 0, 2, 1),
    );
    const raw = await engine.render(p, 0, 4, 22050, t.id);
    const master = await engine.render(p, 0, 4, 22050);
    const peak = (b: AudioBuffer) =>
      Array.from({ length: b.numberOfChannels }, (_, ch) =>
        b.getChannelData(ch).reduce((m, x) => Math.max(m, Math.abs(x)), 0),
      ).reduce((a, b) => Math.max(a, b), 0);
    const rawPeak = peak(raw),
      masterPeak = peak(master),
      gain = masterPeak / rawPeak;
    let error = 0;
    for (let ch = 0; ch < 2; ch++) {
      const before = raw.getChannelData(ch),
        after = master.getChannelData(ch);
      for (let i = 0; i < before.length; i++)
        error = Math.max(error, Math.abs(after[i] - before[i] * gain));
    }
    const ctx = new OfflineAudioContext(2, 1, 22050);
    const encoded = await ctx.decodeAudioData(
      await wav(master, 24).arrayBuffer(),
    );
    const quiet = ctx.createBuffer(2, 4, 22050);
    quiet.copyToChannel(new Float32Array([0.1, -0.2, 0.3, 0]), 0);
    const beforeQuiet = Array.from(quiet.getChannelData(0));
    protectMaster(quiet);
    return {
      rawPeak,
      masterPeak,
      encodedPeak: peak(encoded),
      error,
      beforeQuiet,
      afterQuiet: Array.from(quiet.getChannelData(0)),
    };
  });
  expect(result.rawPeak).toBeGreaterThan(1);
  expect(result.masterPeak).toBeCloseTo(10 ** (-1 / 20), 5);
  expect(result.encodedPeak).toBeLessThan(0.892);
  // Separate native compressor renders can differ by a few float ULPs.
  expect(result.error).toBeLessThan(0.00001);
  expect(result.afterQuiet).toEqual(result.beforeQuiet);
});
