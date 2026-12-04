import { expect, test } from "@playwright/test";

// These are browser-audio integration tests, not mocked DSP or UI assertions.
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".studio");
});

test("every instrument synthesizes finite, audible PCM and the library has substantial variety", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { instruments, library } = await import("/src/model.ts" as string),
      { synthBuffer } = await import("/src/audio.ts" as string);
    const ctx = new OfflineAudioContext(1, 1, 22050);
    return {
      count: library.length,
      sounds: instruments.map(([, id]: string[]) => {
        const b = synthBuffer(
            ctx,
            id,
            id === "808" || id === "sub" ? 33 : 60,
            0.4,
          ),
          data = b.getChannelData(0);
        return {
          id,
          finite: data.every(Number.isFinite),
          energy:
            data.reduce((a: number, b: number) => a + b * b, 0) / data.length,
        };
      }),
    };
  });
  expect(result.count).toBe(272);
  expect(result.sounds).toHaveLength(34);
  for (const sound of result.sounds) {
    expect(sound.finite, sound.id).toBe(true);
    expect(sound.energy, sound.id).toBeGreaterThan(0.000001);
  }
});

test("all insert processors alter rendered audio rather than just visual state", async ({
  page,
}) => {
  const changes = await page.evaluate(async () => {
    const { createProject, n, effects } = await import(
        "/src/model.ts" as string
      ),
      { engine } = await import("/src/audio.ts" as string);
    const p = createProject(5);
    p.tracks[0].patterns[0].notes = [n(60, 0, 2, 1)];
    p.tracks[0].volume = 1;
    p.tracks[0].instrument = "analog";
    const baseline = (await engine.render(p, 0, 4, 22050)).getChannelData(0);
    const changes = [];
    for (const type of effects) {
      p.tracks[0].effects = [{ id: "fx", type, amount: 0.9, enabled: true }];
      const data = (await engine.render(p, 0, 4, 22050)).getChannelData(0);
      let delta = 0;
      for (let i = 0; i < data.length; i++)
        delta += Math.abs(data[i] - baseline[i]);
      changes.push({
        type,
        delta: delta / data.length,
        finite: data.every(Number.isFinite),
      });
    }
    return changes;
  });
  for (const c of changes) {
    expect(c.finite, c.type).toBe(true);
    expect(c.delta, c.type).toBeGreaterThan(0.000001);
  }
});

test("mute, bus gain, and volume automation actually silence a rendered signal", async ({
  page,
}) => {
  const levels = await page.evaluate(async () => {
    const { createProject, n } = await import("/src/model.ts" as string),
      { engine } = await import("/src/audio.ts" as string);
    const p = createProject(5);
    p.tracks[0].patterns[0].notes = [n(60, 0, 1, 0.8)];
    const render = async () => {
      const data = (await engine.render(p, 0, 4, 22050)).getChannelData(0);
      return (
        data.reduce((a: number, b: number) => a + Math.abs(b), 0) / data.length
      );
    };
    const dry = await render();
    p.tracks[0].mute = true;
    const muted = await render();
    p.tracks[0].mute = false;
    p.tracks[0].bus = 1;
    p.buses = [0, 1, 1, 1];
    const bus = await render();
    p.buses[0] = 1;
    p.tracks[0].automation = {
      parameter: "volume",
      points: [
        { beat: 0, value: 0 },
        { beat: 4, value: 0 },
      ],
    };
    const automated = await render();
    return { dry, muted, bus, automated };
  });
  expect(levels.dry).toBeGreaterThan(0.001);
  expect(levels.muted).toBeLessThan(0.000001);
  expect(levels.bus).toBeLessThan(0.000001);
  expect(levels.automated).toBeLessThan(0.000001);
});

test("WAV headers and MP3 output are valid and decoded exports contain audible audio", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { createProject, n } = await import("/src/model.ts" as string),
      { engine, wav } = await import("/src/audio.ts" as string),
      { mp3 } = await import("/src/export.ts" as string);
    const p = createProject(5);
    p.tracks[0].patterns[0].notes = [n(60, 0, 1, 0.8)];
    const buffer = await engine.render(p, 0, 2, 44100),
      a = await wav(buffer, 16).arrayBuffer(),
      b = await wav(buffer, 24).arrayBuffer(),
      encoded = await mp3(buffer, 192).arrayBuffer();
    const ctx = new OfflineAudioContext(2, 1, 44100),
      decoded = await ctx.decodeAudioData(encoded.slice(0));
    return {
      riff: new TextDecoder().decode(a.slice(0, 4)),
      bits16: new DataView(a).getUint16(34, true),
      bits24: new DataView(b).getUint16(34, true),
      rate: new DataView(b).getUint32(24, true),
      bytes: encoded.byteLength,
      duration: decoded.duration,
      audible: decoded
        .getChannelData(0)
        .some((v: number) => Math.abs(v) > 0.001),
    };
  });
  expect(result).toMatchObject({
    riff: "RIFF",
    bits16: 16,
    bits24: 24,
    rate: 44100,
    audible: true,
  });
  expect(result.bytes).toBeGreaterThan(1000);
  expect(result.duration).toBeGreaterThan(2);
});

test("MIDI export/import preserves arranged pitches and timing", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { createProject, n } = await import("/src/model.ts" as string),
      { exportMidi, importMidi } = await import("/src/midi.ts" as string);
    const p = createProject(5);
    p.tracks[0].patterns[0].notes = [n(60, 0, 1), n(67, 2, 0.5)];
    p.tracks[0].clips[0].length = 4;
    p.tracks[0].clips[0].start = 4;
    const tracks = await importMidi(
      new File([exportMidi(p)], "round-trip.mid"),
    );
    return tracks[0].patterns[0].notes.map(
      ({
        pitch,
        start,
        length,
      }: {
        pitch: number;
        start: number;
        length: number;
      }) => ({ pitch, start, length }),
    );
  });
  expect(result).toEqual([
    { pitch: 60, start: 4, length: 1 },
    { pitch: 67, start: 6, length: 0.5 },
  ]);
});

test("IndexedDB and portable project backups recover actual audio plus mixer and automation settings", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { createProject, validateProject } = await import(
        "/src/model.ts" as string
      ),
      { audioAssets } = await import("/src/audio.ts" as string),
      { saveProject, restoreProject, projectFile, openProject } = await import(
        "/src/storage.ts" as string
      );
    const p = createProject(5),
      b = new AudioBuffer({
        numberOfChannels: 1,
        length: 4410,
        sampleRate: 44100,
      });
    b.getChannelData(0).fill(0.125);
    audioAssets.set("test-asset", b);
    p.tracks[0].clips[0].audio = "test-asset";
    p.tracks[0].pan = -0.3;
    p.tracks[0].automation = {
      parameter: "pan",
      points: [{ beat: 0, value: 0.4 }],
    };
    await saveProject(p);
    audioAssets.clear();
    const recovered = await restoreProject(p),
      hasAudio = audioAssets.get("test-asset")?.getChannelData(0)[100];
    const file = await projectFile(p);
    audioAssets.clear();
    const portable = await openProject(new File([file], "backup.nocturne"));
    const valid = validateProject(portable);
    return {
      hasAudio,
      pan: recovered.tracks[0].pan,
      automation: portable.tracks[0].automation.parameter,
      valid,
      fileAudio: audioAssets.get(portable.tracks[0].clips[0].audio)?.getChannelData(0)[100],
    };
  });
  expect(result).toMatchObject({
    hasAudio: 0.125,
    pan: -0.3,
    automation: "pan",
    valid: true,
  });
  expect(result.fileAudio).toBeCloseTo(0.125, 4);
});

test("pitch analysis detects a sine and granular retuning preserves clip duration", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { detectPitch, transformAudio } = await import(
      "/src/pitch.ts" as string
    );
    const b = new AudioBuffer({
      numberOfChannels: 1,
      length: 22050,
      sampleRate: 22050,
    });
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++)
      d[i] = Math.sin((2 * Math.PI * 440 * i) / 22050) * 0.5;
    const frames = detectPitch(b),
      pitched = transformAudio(b, 1, 12),
      stretched = transformAudio(b, 0.5, 0);
    const detected = detectPitch(pitched);
    return {
      pitch: frames[0]?.midi,
      corrected: detected[1]?.midi,
      sameLength: pitched.length === b.length,
      stretched: stretched.length / b.length,
    };
  });
  expect(result.pitch).toBeCloseTo(69, 0);
  expect(result.corrected).toBeCloseTo(81, 0);
  expect(result.sameLength).toBe(true);
  expect(result.stretched).toBe(2);
});

test("generation respects the scale, creates usable notes, and unsafe projects are rejected", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { generate } = await import("/src/generate.ts" as string),
      { createProject, validateProject, scales } = await import(
        "/src/model.ts" as string
      );
    const options = {
      genre: "Drill",
      mood: "Dark",
      kind: "Melody",
      complexity: 0.9,
      energy: 0.8,
      root: 2,
      scale: "Minor",
      seed: 123,
    };
    const notes = generate(options),
      p = createProject(0),
      valid = validateProject(p);
    p.tracks[0].pan = 99;
    return {
      count: notes.length,
      scale: notes.every((n: { pitch: number }) =>
        scales.Minor.includes((((n.pitch - 2) % 12) + 12) % 12),
      ),
      variation:
        JSON.stringify(notes.map((n: { pitch: number }) => n.pitch)) !==
        JSON.stringify(
          generate({ ...options, seed: 321 }).map(
            (n: { pitch: number }) => n.pitch,
          ),
        ),
      valid,
      invalid: validateProject(p),
    };
  });
  expect(result.count).toBeGreaterThan(8);
  expect(result).toMatchObject({
    scale: true,
    variation: true,
    valid: true,
    invalid: false,
  });
});
