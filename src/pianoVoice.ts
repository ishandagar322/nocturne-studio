import { samplerBuffer, synthBuffer } from "./audio";
import type { Track } from "./model";

// Separate audition voices from the transport and library preview. Releasing a
// key must never stop a playing song or another key in a held chord.
export function pianoVoice(
  ctx: BaseAudioContext,
  track: Track,
  pitch: number,
  destination: AudioNode,
  master = 1,
) {
  const sample = track.sample ? samplerBuffer(ctx, track) : undefined;
  if (track.sample && !sample)
    throw new Error("This track's sample is unavailable.");
  const source = ctx.createBufferSource(),
    gain = ctx.createGain(),
    filter = ctx.createBiquadFilter(),
    pan = ctx.createStereoPanner();
  source.buffer =
    sample ||
    synthBuffer(
      ctx,
      track.instrument,
      pitch + track.detune / 100,
      8,
      track.variant ?? 0,
    );
  source.playbackRate.value = track.sample
    ? 2 ** ((pitch - track.sample.root + track.detune / 100) / 12)
    : 1;
  const at = ctx.currentTime,
    peak = 0.35 * track.volume * master,
    attack = Math.max(0.003, track.attack),
    decay = Math.max(0.01, track.decay ?? 0.15),
    sustain = track.sustain ?? 1;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(peak, at + attack);
  gain.gain.linearRampToValueAtTime(peak * sustain, at + attack + decay);
  filter.frequency.value = track.cutoff;
  filter.Q.value = 0.6;
  pan.pan.value = track.pan;
  source.connect(gain).connect(filter).connect(pan).connect(destination);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    const now = ctx.currentTime;
    gain.gain.cancelAndHoldAtTime(now);
    gain.gain.linearRampToValueAtTime(0, now + Math.max(0.01, track.release));
    source.stop(now + Math.max(0.01, track.release));
  };
  source.onended = () => {
    released = true;
    source.disconnect();
    gain.disconnect();
    filter.disconnect();
    pan.disconnect();
  };
  source.start(at);
  return { source, release };
}
