import { samplerBuffer, synthBuffer } from "./audio";
import type { Track } from "./model";
import { isDrum } from "./model";
import { pianoOscillators } from "./pianoOscillators";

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
  const gain = ctx.createGain(),
    filter = ctx.createBiquadFilter(),
    pan = ctx.createStereoPanner();
  let sources: AudioScheduledSourceNode[], nodes: AudioNode[];
  if (
    sample ||
    isDrum(track.instrument) ||
    ["808", "riser", "impact", "vinyl"].includes(track.instrument)
  ) {
    const source = ctx.createBufferSource();
    source.buffer =
      sample ||
      synthBuffer(
        ctx,
        track.instrument,
        pitch + track.detune / 100,
        isDrum(track.instrument) ? 0.7 : 8,
        track.variant ?? 0,
      );
    source.playbackRate.value = track.sample
      ? 2 ** ((pitch - track.sample.root + track.detune / 100) / 12)
      : 1;
    source.connect(gain);
    sources = [source];
    nodes = [source];
  } else ({ sources, nodes } = pianoOscillators(ctx, track, pitch, gain));
  const at = ctx.currentTime,
    peak = 0.35 * track.volume * master,
    attack = Math.max(0.003, track.attack),
    decay = Math.max(0.01, track.decay ?? 0.15),
    sustain = track.sustain ?? 1;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(peak, at + attack);
  gain.gain.linearRampToValueAtTime(peak * sustain, at + attack + decay);
  if (!sample) {
    gain.gain.setValueAtTime(peak * sustain, at + 8);
    gain.gain.linearRampToValueAtTime(
      0,
      at + 8 + Math.max(0.01, track.release),
    );
  }
  filter.frequency.value = track.cutoff;
  filter.Q.value = 0.6;
  pan.pan.value = track.pan;
  gain.connect(filter).connect(pan).connect(destination);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    const now = ctx.currentTime;
    gain.gain.cancelAndHoldAtTime(now);
    gain.gain.linearRampToValueAtTime(0, now + Math.max(0.01, track.release));
    for (const source of sources)
      source.stop(now + Math.max(0.01, track.release));
  };
  let ended = 0;
  const cleanup = () => {
    if (++ended < sources.length) return;
    released = true;
    for (const node of nodes) node.disconnect();
    gain.disconnect();
    filter.disconnect();
    pan.disconnect();
  };
  for (const source of sources) {
    source.onended = cleanup;
    source.start(at);
    if (!sample) source.stop(at + 8 + Math.max(0.01, track.release));
  }
  return { source: sources[0], release };
}
