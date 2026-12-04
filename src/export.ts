import { Mp3Encoder } from "@breezystack/lamejs";
import { zipSync } from "fflate";
import { engine, wav } from "./audio";
import type { Project } from "./model";
export function mp3(buffer: AudioBuffer, bitrate = 320) {
  const encoder = new Mp3Encoder(2, buffer.sampleRate, bitrate),
    left = buffer.getChannelData(0),
    right = buffer.getChannelData(1),
    chunks: Uint8Array[] = [];
  for (let pos = 0; pos < buffer.length; pos += 1152) {
    const l = new Int16Array(Math.min(1152, buffer.length - pos)),
      r = new Int16Array(l.length);
    for (let i = 0; i < l.length; i++) {
      l[i] = Math.round(Math.max(-1, Math.min(1, left[pos + i])) * 32767);
      r[i] = Math.round(Math.max(-1, Math.min(1, right[pos + i])) * 32767);
    }
    const chunk = encoder.encodeBuffer(l, r);
    if (chunk.length) chunks.push(new Uint8Array(chunk));
  }
  chunks.push(new Uint8Array(encoder.flush()));
  return new Blob(chunks as BlobPart[], { type: "audio/mpeg" });
}
export async function exportStems(
  p: Project,
  start: number,
  end: number,
  sampleRate: number,
  bits: number,
  progress: (s: string) => void,
) {
  const files: Record<string, Uint8Array> = {};
  for (let i = 0; i < p.tracks.length; i++) {
    const t = p.tracks[i];
    progress(`Rendering ${i + 1} / ${p.tracks.length}: ${t.name}`);
    const audio = await engine.render(p, start, end, sampleRate, t.id);
    files[
      `${String(i + 1).padStart(2, "0")}-${t.name.replace(/[^a-z0-9 -]/gi, "")}.wav`
    ] = new Uint8Array(await wav(audio, bits).arrayBuffer());
  }
  return new Blob([new Uint8Array(zipSync(files, { level: 0 }))], {
    type: "application/zip",
  });
}
