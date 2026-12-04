import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/harness.html");
  await page.waitForLoadState("networkidle");
});

test("spectral pitch processing changes pitch without latency, duration drift or stereo damage", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { renderPitch, detectPitch } = await import(
      "/tests/harness.ts" as string
    );
    const b = new AudioBuffer({
      length: 44100 * 2,
      sampleRate: 44100,
      numberOfChannels: 2,
    });
    for (let i = 0; i < b.length; i++) {
      const value =
        i > 13230 && i < 74970
          ? 0.3 * Math.sin((i * 2 * Math.PI * 220) / 44100)
          : 0;
      b.getChannelData(0)[i] = value;
      b.getChannelData(1)[i] = value * 0.5;
    }
    const out = await renderPitch(b, [{ time: 0, shift: 2, voiced: 1 }]);
    return {
      length: out.length,
      onset: out.getChannelData(0).findIndex((v) => Math.abs(v) > 0.1) / 44100,
      midi: detectPitch(out)
        .filter((f: { time: number }) => f.time > 0.5 && f.time < 1.5)
        .map((f: { midi: number }) => f.midi),
      rms: Math.sqrt(
        out.getChannelData(0).reduce((sum, v) => sum + v * v, 0) / out.length,
      ),
      stereoError: Math.max(
        ...out
          .getChannelData(0)
          .slice(10000, 20000)
          .map((v, i) => Math.abs(v * 0.5 - out.getChannelData(1)[i + 10000])),
      ),
    };
  });
  expect(result.length).toBe(88200);
  expect(result.rms).toBeGreaterThan(0.1);
  expect(Math.abs(result.onset - 0.3)).toBeLessThan(0.03);
  expect(result.midi.length).toBeGreaterThan(5);
  for (const midi of result.midi) expect(Math.abs(midi - 59)).toBeLessThan(0.2);
  // Formant-envelope estimation can differ slightly at the onset; no audible
  // stereo level/phase change (error is below -60 dBFS) is acceptable.
  expect(result.stereoError).toBeLessThan(0.001);
});

test("natural keeps vibrato while hard tune locks pitch, without tuning silence", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { detectPitch, correctVocal } = await import(
      "/tests/harness.ts" as string
    );
    const sr = 22050,
      b = new AudioBuffer({
        length: sr * 3,
        sampleRate: sr,
        numberOfChannels: 1,
      });
    const data = b.getChannelData(0);
    let phase = 0;
    for (let i = 0; i < data.length; i++) {
      const time = i / sr,
        midi = 60.35 + 0.24 * Math.sin(2 * Math.PI * 5 * time),
        hz = 440 * 2 ** ((midi - 69) / 12);
      phase += (2 * Math.PI * hz) / sr;
      // Harmonic, voice-like source with a weak fundamental.
      data[i] =
        0.12 * Math.sin(phase) +
        0.18 * Math.sin(phase * 2) +
        0.1 * Math.sin(phase * 3);
    }
    const opts = { strength: 1, transpose: 0, key: 0, scale: "Major" };
    const natural = await correctVocal(b, {
        ...opts,
        mode: "natural",
        retuneMs: 80,
      }),
      hard = await correctVocal(b, { ...opts, mode: "hard", retuneMs: 5 });
    const stats = (audio: AudioBuffer) => {
      const pitches = detectPitch(audio)
          .filter((f: { time: number }) => f.time > 0.5 && f.time < 2.5)
          .map((f: { midi: number }) => f.midi),
        mean =
          pitches.reduce((a: number, b: number) => a + b, 0) / pitches.length;
      return {
        mean,
        std: Math.sqrt(
          pitches.reduce((s: number, p: number) => s + (p - mean) ** 2, 0) /
            pitches.length,
        ),
      };
    };
    const silent = new AudioBuffer({
      length: sr,
      sampleRate: sr,
      numberOfChannels: 1,
    });
    return {
      input: stats(b),
      natural: stats(natural),
      hard: stats(hard),
      silence: detectPitch(silent).length,
    };
  });
  console.log("Vibrato/intonation:", result);
  expect(result.input.mean).toBeGreaterThan(60.25);
  expect(Math.abs(result.natural.mean - 60)).toBeLessThan(0.15);
  expect(result.natural.std).toBeGreaterThan(result.input.std * 0.55);
  expect(result.hard.std).toBeLessThan(result.natural.std * 0.6);
  expect(Math.abs(result.hard.mean - 60)).toBeLessThan(0.12);
  expect(result.silence).toBe(0);
});

test("unvoiced consonant noise is preserved instead of being retuned", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { correctVocal, detectPitch } = await import(
      "/tests/harness.ts" as string
    );
    const sr = 22050,
      b = new AudioBuffer({
        length: sr * 2,
        sampleRate: sr,
        numberOfChannels: 1,
      }),
      data = b.getChannelData(0);
    let seed = 1;
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] =
        i > sr * 0.3 && i < sr * 1.3
          ? 0.3 * Math.sin((i * 2 * Math.PI * 266) / sr)
          : (seed / 2 ** 32 - 0.5) * 0.1;
    }
    const out = await correctVocal(b, {
      mode: "natural",
      strength: 1,
      transpose: 0,
      key: 0,
      scale: "Major",
      retuneMs: 80,
    });
    let error = 0;
    for (let i = 0; i < data.length; i++)
      if (i < sr * 0.2 || i > sr * 1.8)
        error = Math.max(error, Math.abs(out.getChannelData(0)[i] - data[i]));
    return { error, frames: detectPitch(b).length };
  });
  expect(result.frames).toBeGreaterThan(50);
  expect(result.error).toBeLessThan(1e-6);
});

test("a fixed transpose is immediate and constant through voiced and unvoiced regions", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { tuningCurve } = await import("/tests/harness.ts" as string);
    const frames = Array.from({ length: 50 }, (_, i) => ({
      time: 0.2 + i * 0.01,
      midi: 60.3,
      confidence: 0.99,
    }));
    return tuningCurve(frames, 1, {
      mode: "natural",
      strength: 0,
      retuneMs: 200,
      transpose: 12,
      key: 0,
      scale: "Major",
    }).map((p: { shift: number }) => p.shift);
  });
  expect(result.length).toBeGreaterThan(100);
  expect(result.every((shift: number) => shift === 12)).toBe(true);
});

test("real CC0 singing renders both correction styles with intact consonants and duration", async ({
  page,
}, testInfo) => {
  const result = await page.evaluate(async () => {
    const { correctVocal, detectPitch, wav } = await import(
      "/tests/harness.ts" as string
    );
    const ctx = new AudioContext(),
      response = await fetch("/tests/fixtures/singing-cc0.wav"),
      input = await ctx.decodeAudioData(await response.arrayBuffer());
    const options = { strength: 1, transpose: 0, key: 0, scale: "Major" };
    const dryFrames = detectPitch(input);
    const results = [];
    for (const mode of ["natural", "hard"] as const) {
      const output = await correctVocal(input, {
          ...options,
          mode,
          retuneMs: mode === "natural" ? 80 : 5,
        }),
        data = output.getChannelData(0),
        pitches = detectPitch(output);
      results.push({
        mode,
        length: output.length,
        frames: pitches.length,
        peak: data.reduce((p, x) => Math.max(p, Math.abs(x)), 0),
        rms: Math.sqrt(data.reduce((sum, x) => sum + x * x, 0) / data.length),
        wav: Array.from(new Uint8Array(await wav(output, 24).arrayBuffer())),
      });
    }
    await ctx.close();
    return {
      duration: input.duration,
      length: input.length,
      frames: dryFrames.length,
      results,
    };
  });
  expect(result.frames).toBeGreaterThan(100);
  for (const r of result.results) {
    expect(r.length).toBe(result.length);
    expect(r.frames).toBeGreaterThan(result.frames * 0.75);
    expect(r.peak).toBeGreaterThan(0.05);
    expect(r.peak).toBeLessThanOrEqual(1);
    expect(r.rms).toBeGreaterThan(0.02);
    const path = testInfo.outputPath(`real-singing-${r.mode}.wav`);
    await writeFile(path, new Uint8Array(r.wav));
    await testInfo.attach(`Real singing: ${r.mode}`, {
      path,
      contentType: "audio/wav",
    });
    console.log(
      "Real singing:",
      r.mode,
      "frames",
      r.frames,
      "rms",
      r.rms,
      "peak",
      r.peak,
    );
  }
});
