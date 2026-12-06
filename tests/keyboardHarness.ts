import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { engine } from "../src/audio";
import { makeTrack } from "../src/model";
import { usePianoKeyboard } from "../src/usePianoKeyboard";

export function keyboardHarness() {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host),
    ctx = new AudioContext();
  let options = {
    track: makeTrack("grand"),
    root: 0,
    scale: "Minor",
    locked: false,
    enabled: true,
    master: 1,
    notify: () => {},
  };
  let state: ReturnType<typeof usePianoKeyboard>;
  let starts = 0,
    stops = 0,
    pending = false;
  let resume: (() => void) | undefined;
  const original = engine.init;
  engine.init = () =>
    pending
      ? new Promise((resolve) => {
          resume = () => resolve(ctx);
        })
      : Promise.resolve(ctx);
  const createOscillator = ctx.createOscillator.bind(ctx);
  ctx.createOscillator = () => {
    const source = createOscillator(),
      start = source.start.bind(source),
      stop = source.stop.bind(source);
    source.start = (...args) => {
      starts++;
      start(...args);
    };
    source.stop = (...args) => {
      stops++;
      stop(...args);
    };
    return source;
  };
  function Harness() {
    state = usePianoKeyboard(options);
    return null;
  }
  const render = () => flushSync(() => root.render(createElement(Harness)));
  const event = (type: string, code: string, extra = {}) =>
    flushSync(() =>
      window.dispatchEvent(
        new KeyboardEvent(type, { code, cancelable: true, ...extra }),
      ),
    );
  render();
  return {
    down: (code: string, extra = {}) => event("keydown", code, extra),
    up: (code: string) => event("keyup", code),
    changeOctave: () => flushSync(() => state.setOctave((o) => o + 1)),
    editNotes: () => {
      options = {
        ...options,
        track: {
          ...options.track,
          patterns: structuredClone(options.track.patterns),
        },
      };
      render();
    },
    enabled: (enabled: boolean) => {
      options = { ...options, enabled };
      render();
    },
    pauseInit: () => {
      pending = true;
    },
    resumeInit: () => {
      pending = false;
      resume?.();
    },
    snapshot: () => ({
      pressed: state.pressed,
      codes: state.pressedCodes,
      octave: state.octave,
      starts,
      stops,
    }),
    dispose: async () => {
      flushSync(() => root.unmount());
      engine.init = original;
      await ctx.close();
      host.remove();
    },
  };
}
