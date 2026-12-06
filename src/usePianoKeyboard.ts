import { useLayoutEffect, useEffectEvent, useState } from "react";
import { engine, nearestScale } from "./audio";
import type { Track } from "./model";
import { isTypingTarget, keyboardPitch } from "./pianoKeyboard";
import { pianoVoice } from "./pianoVoice";

const outputs = new WeakMap<BaseAudioContext, DynamicsCompressorNode>();
function output(ctx: AudioContext) {
  let limiter = outputs.get(ctx);
  if (!limiter) {
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.08;
    limiter.connect(ctx.destination);
    outputs.set(ctx, limiter);
  }
  return limiter;
}

export function usePianoKeyboard({
  track,
  root,
  scale,
  locked,
  enabled,
  master,
  notify,
}: {
  track: Track;
  root: number;
  scale: string;
  locked: boolean;
  enabled: boolean;
  master: number;
  notify: (message: string) => void;
}) {
  const [octave, setOctave] = useState(4);
  const [heldKeys, setHeldKeys] = useState<{ code: string; pitch: number }[]>(
    [],
  );
  // Editing notes or moving the playing octave changes future notes, not the
  // already-held voices. Keep listener lifetime separate from these settings.
  const settings = useEffectEvent(() => ({
    track,
    root,
    scale,
    locked,
    master,
    octave,
    notify,
  }));
  useLayoutEffect(() => {
    if (!enabled) return;
    const held = new Map<
      string,
      { pitch: number; cancelled: boolean; release?: () => void }
    >();
    const refresh = () =>
      setHeldKeys(
        Array.from(held, ([code, voice]) => ({ code, pitch: voice.pitch })),
      );
    const stopAll = () => {
      for (const voice of held.values()) {
        voice.cancelled = true;
        voice.release?.();
      }
      held.clear();
      refresh();
    };
    const keydown = (event: KeyboardEvent) => {
      const { track, root, scale, locked, master, octave, notify } = settings();
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        isTypingTarget(event.target)
      )
        return;
      if (event.code === "KeyZ" || event.code === "KeyX") {
        event.preventDefault();
        if (!event.repeat)
          setOctave((o) =>
            Math.max(0, Math.min(8, o + (event.code === "KeyZ" ? -1 : 1))),
          );
        return;
      }
      const raw = keyboardPitch(event.code, octave);
      if (raw === null) return;
      event.preventDefault();
      if (event.repeat || held.has(event.code)) return;
      const voice = {
        pitch: locked ? nearestScale(raw, root, scale) : raw,
        cancelled: false,
        release: undefined as (() => void) | undefined,
      };
      held.set(event.code, voice);
      refresh();
      void engine
        .init()
        .then((ctx) => {
          // Keyup, switching tabs, or blur can happen while audio is resuming.
          if (voice.cancelled) return;
          voice.release = pianoVoice(
            ctx,
            track,
            voice.pitch,
            output(ctx),
            master,
          ).release;
        })
        .catch((error: unknown) => {
          if (voice.cancelled) return;
          voice.cancelled = true;
          held.delete(event.code);
          refresh();
          notify(
            error instanceof Error
              ? error.message
              : "Could not play this note.",
          );
        });
    };
    const keyup = (event: KeyboardEvent) => {
      const voice = held.get(event.code);
      if (!voice) return;
      voice.cancelled = true;
      voice.release?.();
      held.delete(event.code);
      refresh();
    };
    const focus = (event: FocusEvent) => {
      if (isTypingTarget(event.target)) stopAll();
    };
    const visibility = () => {
      if (document.hidden) stopAll();
    };
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    window.addEventListener("blur", stopAll);
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("focusin", focus);
    return () => {
      stopAll();
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", stopAll);
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("focusin", focus);
    };
  }, [enabled, track.id]);
  return {
    octave,
    setOctave,
    pressed: heldKeys.map((key) => key.pitch),
    pressedCodes: heldKeys.map((key) => key.code),
  };
}
