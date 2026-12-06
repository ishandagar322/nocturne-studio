import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/harness.html");
});

test("computer piano is chromatic, octave-shifted, and ignores typing controls", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { keyboardPitch, pianoKeys, isTypingTarget } = await import(
      "/src/pianoKeyboard.ts" as string
    );
    const controls = ["input", "textarea", "select"].map((tag) =>
      document.createElement(tag),
    );
    const editable = document.createElement("div");
    editable.contentEditable = "true";
    const child = document.createElement("span");
    editable.append(child);
    document.body.append(editable);
    return {
      pitches: pianoKeys.map(([code]: [string, string]) =>
        keyboardPitch(code, 4),
      ),
      range: [keyboardPitch("KeyA", 0), keyboardPitch("Semicolon", 8)],
      nonPiano: ["Space", "Delete", "KeyZ", "KeyX"].map((code) =>
        keyboardPitch(code, 4),
      ),
      typing: [...controls, editable, child].map(isTypingTarget),
      ordinary: isTypingTarget(document.body),
    };
  });
  expect(result.pitches).toEqual(Array.from({ length: 17 }, (_, i) => 60 + i));
  expect(result.range).toEqual([12, 124]);
  expect(result.nonPiano).toEqual([null, null, null, null]);
  expect(result.typing.every(Boolean)).toBe(true);
  expect(result.ordinary).toBe(false);
});

test("held voices release independently without stopping the other chord notes", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { pianoVoice, makeTrack } = await import(
      "/tests/harness.ts" as string
    );
    const ctx = new OfflineAudioContext(2, 44100, 44100);
    const track = {
      ...makeTrack("strings"),
      attack: 0.005,
      release: 0.02,
      pan: -1,
    };
    const first = pianoVoice(ctx, track, 60, ctx.destination);
    const other = pianoVoice(ctx, { ...track, pan: 1 }, 67, ctx.destination);
    const released = ctx.suspend(0.25).then(async () => {
      first.release();
      first.release(); // Duplicate keyup/cleanup is harmless.
      await ctx.resume();
    });
    const rendering = ctx.startRendering();
    await released;
    const buffer = await rendering;
    const rms = (channel: number, start: number, end: number) => {
      const samples = buffer
        .getChannelData(channel)
        .slice(start * 44100, end * 44100);
      return Math.sqrt(
        samples.reduce((sum, sample) => sum + sample * sample, 0) /
          samples.length,
      );
    };
    other.release();
    return {
      leftBefore: rms(0, 0.1, 0.2),
      leftAfter: rms(0, 0.4, 0.6),
      rightAfter: rms(1, 0.4, 0.6),
    };
  });
  expect(result.leftBefore).toBeGreaterThan(0.005);
  expect(result.leftAfter).toBeLessThan(0.000001);
  expect(result.rightAfter).toBeGreaterThan(0.005);
});

test("computer piano auditions the selected sample region at its tuned pitch", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { pianoVoice, audioAssets, makeTrack } = await import(
      "/tests/harness.ts" as string
    );
    const ctx = new OfflineAudioContext(1, 44100, 44100);
    const sample = ctx.createBuffer(1, 44100, 44100);
    sample
      .getChannelData(0)
      .forEach((_: number, i: number, data: Float32Array) => {
        data[i] = Math.sin((i / 44100) * 220 * Math.PI * 2) * 0.5;
      });
    audioAssets.set("keyboard-sample", sample);
    const track = {
      ...makeTrack("grand"),
      detune: 50,
      sample: {
        audio: "keyboard-sample",
        root: 60,
        start: 0.2,
        end: 0.8,
        reverse: true,
      },
    };
    const voice = pianoVoice(ctx, track, 72, ctx.destination);
    const rate = voice.source.playbackRate.value;
    const length = voice.source.buffer!.duration;
    const rendered = await ctx.startRendering();
    return {
      rate,
      length,
      audible: rendered
        .getChannelData(0)
        .some((value: number) => Math.abs(value) > 0.01),
    };
  });
  expect(result.rate).toBeCloseTo(2 ** (12.5 / 12), 5);
  expect(result.length).toBeCloseTo(0.6, 3);
  expect(result.audible).toBe(true);
});

test("cold melodic, 808, and FX keys start without rendering long PCM buffers", async ({
  page,
}) => {
  const results = await page.evaluate(async () => {
    const { pianoVoice, makeTrack, instruments } = await import(
      "/tests/harness.ts" as string
    );
    const results = [];
    for (const [family, instrument] of instruments.filter(
      ([family]) => family !== "Drums",
    )) {
      const ctx = new OfflineAudioContext(1, 11025, 44100);
      // A fresh pitch/preset must not generate seconds of PCM on keydown.
      const createBuffer = ctx.createBuffer.bind(ctx);
      ctx.createBuffer = (channels: number, frames: number, rate: number) => {
        if (frames > rate * 0.3)
          throw new Error("Blocking PCM synthesis on keydown");
        return createBuffer(channels, frames, rate);
      };
      pianoVoice(
        ctx,
        { ...makeTrack(instrument), attack: 0.003, variant: 3 },
        63,
        ctx.destination,
      );
      const buffer = await ctx.startRendering();
      const data = buffer.getChannelData(0);
      results.push({
        instrument: `${family}: ${instrument}`,
        finite: data.every(Number.isFinite),
        audible: data.some((value: number) => Math.abs(value) > 0.001),
      });
    }
    return results;
  });
  for (const result of results) {
    expect(result.finite, result.instrument).toBe(true);
    expect(result.audible, result.instrument).toBe(true);
  }
});

test("octave shifts and note edits preserve held voices, with no late notes after disable", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { keyboardHarness } = await import(
      "/tests/keyboardHarness.ts" as string
    );
    const harness = keyboardHarness();
    harness.down("KeyA");
    await Promise.resolve();
    const before = harness.snapshot();
    harness.down("KeyX");
    harness.editNotes();
    const after = harness.snapshot();
    harness.down("KeyG");
    await Promise.resolve();
    const chord = harness.snapshot();
    harness.up("KeyA");
    const released = harness.snapshot();
    harness.up("KeyG");
    harness.pauseInit();
    harness.down("KeyJ");
    const starts = harness.snapshot().starts;
    harness.enabled(false);
    harness.resumeInit();
    await Promise.resolve();
    const disabled = harness.snapshot();
    await harness.dispose();
    return { before, after, chord, released, starts, disabled };
  });
  expect(result.before.pressed).toEqual([60]);
  expect(result.after.pressed).toEqual([60]);
  expect(result.after.stops).toBe(result.before.stops);
  expect(result.after.octave).toBe(5);
  expect(result.chord.pressed).toEqual([60, 79]);
  expect(result.released.pressed).toEqual([79]);
  expect(result.disabled.pressed).toEqual([]);
  expect(result.disabled.starts).toBe(result.starts);
});

test("selected note controls remain reachable in a compact piano roll", async ({
  page,
}) => {
  await page.goto("/");
  const panel = page.locator(".bottom-panel");
  await panel.evaluate((element) => {
    (element as HTMLElement).style.height = "250px";
  });
  await page.locator(".midi-note").first().click();
  const velocity = page.getByRole("spinbutton", {
    name: "Selected note velocity",
  });
  await velocity.scrollIntoViewIfNeeded();
  await velocity.fill("63");
  await expect(velocity).toHaveValue("63");
  const inputBox = (await velocity.boundingBox())!,
    panelBox = (await panel.boundingBox())!;
  expect(inputBox.y).toBeGreaterThanOrEqual(panelBox.y);
  expect(inputBox.y + inputBox.height).toBeLessThanOrEqual(
    panelBox.y + panelBox.height,
  );
});

test("held Long 808 auditions do not fade at the old short preview boundary", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { pianoVoice, makeTrack } = await import(
      "/tests/harness.ts" as string
    );
    const ctx = new OfflineAudioContext(1, 3 * 22050, 22050);
    const voice = pianoVoice(
      ctx,
      { ...makeTrack("808"), release: 0.02 },
      36,
      ctx.destination,
    );
    const release = ctx.suspend(2.2).then(async () => {
      voice.release();
      await ctx.resume();
    });
    const rendering = ctx.startRendering();
    await release;
    const buffer = await rendering;
    const rms = (start: number, end: number) => {
      const data = buffer.getChannelData(0).slice(start * 22050, end * 22050);
      return Math.sqrt(
        data.reduce((sum: number, value: number) => sum + value * value, 0) /
          data.length,
      );
    };
    return { held: rms(1.8, 2), released: rms(2.5, 2.7) };
  });
  expect(result.held).toBeGreaterThan(0.01);
  expect(result.released).toBeLessThan(0.000001);
});

test("live Tape keys and Air texture preserve their distinguishing sound layers", async ({
  page,
}) => {
  const difference = await page.evaluate(async () => {
    const { pianoVoice, makeTrack } = await import(
      "/tests/harness.ts" as string
    );
    const render = async (instrument: string) => {
      const ctx = new OfflineAudioContext(1, 22050, 22050);
      pianoVoice(
        ctx,
        { ...makeTrack("grand"), instrument },
        60,
        ctx.destination,
      );
      return (await ctx.startRendering()).getChannelData(0);
    };
    const compare = async (a: string, b: string) => {
      const first = await render(a),
        second = await render(b);
      return Math.sqrt(
        first.reduce(
          (sum: number, value: number, i: number) =>
            sum + (value - second[i]) ** 2,
          0,
        ) / first.length,
      );
    };
    return {
      tape: await compare("grand", "vintage"),
      air: await compare("pad", "ambient"),
    };
  });
  expect(difference.tape).toBeGreaterThan(0.001);
  expect(difference.air).toBeGreaterThan(0.00001);
});
