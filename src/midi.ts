import { makeTrack, uid } from "./model";
import type { Project, Track } from "./model";
const vlq = (n: number) => {
  const a = [n & 127];
  while ((n >>= 7)) a.unshift((n & 127) | 128);
  return a;
};
const chunk = (type: string, bytes: number[]) => [
  ...Array.from(type, (x) => x.charCodeAt(0)),
  ...[
    (bytes.length >>> 24) & 255,
    (bytes.length >>> 16) & 255,
    (bytes.length >>> 8) & 255,
    bytes.length & 255,
  ],
  ...bytes,
];
export function exportMidi(project: Project) {
  const tempo = Math.round(60_000_000 / project.bpm);
  const tracks = project.tracks.map((track, index) => {
    const events: { tick: number; bytes: number[] }[] = [
      {
        tick: 0,
        bytes: [
          255,
          81,
          3,
          (tempo >> 16) & 255,
          (tempo >> 8) & 255,
          tempo & 255,
        ],
      },
    ];
    for (const clip of track.clips.filter((c) => !c.audio)) {
      const pat = track.patterns.find((p) => p.id === clip.pattern);
      if (!pat) continue;
      for (
        let r = 0;
        r < Math.ceil((clip.length + clip.offset) / pat.length);
        r++
      )
        for (const note of pat.notes) {
          const beat = clip.start + r * pat.length + note.start - clip.offset;
          if (beat < clip.start || beat >= clip.start + clip.length) continue;
          const pitch = Math.min(
              127,
              Math.max(0, Math.round(note.pitch + clip.pitch)),
            ),
            channel = index % 16;
          events.push(
            {
              tick: Math.round(beat * 480),
              bytes: [
                0x90 + channel,
                pitch,
                Math.max(1, Math.round(note.velocity * 127)),
              ],
            },
            {
              tick: Math.round(
                Math.min(beat + note.length, clip.start + clip.length) * 480,
              ),
              bytes: [0x80 + channel, pitch, 0],
            },
          );
        }
    }
    events.sort((a, b) => a.tick - b.tick || a.bytes[0] - b.bytes[0]);
    let prev = 0;
    const data = events.flatMap((e) => {
      const out = [...vlq(e.tick - prev), ...e.bytes];
      prev = e.tick;
      return out;
    });
    data.push(0, 255, 47, 0);
    return chunk("MTrk", data);
  });
  return new Blob(
    [
      new Uint8Array([
        ...chunk("MThd", [
          0,
          1,
          (tracks.length >> 8) & 255,
          tracks.length & 255,
          1,
          224,
        ]),
        ...tracks.flat(),
      ]),
    ],
    { type: "audio/midi" },
  );
}
export async function importMidi(file: File): Promise<Track[]> {
  const data = new Uint8Array(await file.arrayBuffer());
  if (data.length > 10_000_000)
    throw new Error("MIDI files must be smaller than 10 MB.");
  const view = new DataView(data.buffer);
  if (String.fromCharCode(...data.slice(0, 4)) !== "MThd")
    throw new Error("Not a MIDI file.");
  const division = view.getUint16(12);
  if (division & 0x8000) throw new Error("SMPTE MIDI timing is not supported.");
  const tracks: Track[] = [];
  let pos = 8 + view.getUint32(4);
  const variable = () => {
    let result = 0;
    for (let i = 0; i < 4; i++) {
      const b = data[pos++];
      result = (result << 7) | (b & 127);
      if (!(b & 128)) break;
    }
    return result;
  };
  while (pos + 8 <= data.length) {
    const end = pos + 8 + view.getUint32(pos + 4);
    pos += 8;
    let tick = 0,
      running = 0;
    const t = makeTrack("grand", tracks.length);
    t.name = file.name.replace(/\.midi?$/i, "") + ` ${tracks.length + 1}`;
    const active = new Map<
      string,
      { tick: number; pitch: number; velocity: number }[]
    >();
    while (pos < end && pos < data.length) {
      tick += variable();
      let status = data[pos];
      if (status & 128) {
        pos++;
        if (status < 240) running = status;
      } else status = running;
      if (status === 255) {
        pos++;
        const length = variable();
        pos += length;
        continue;
      }
      if (status === 240 || status === 247) {
        const length = variable();
        pos += length;
        continue;
      }
      if (status < 128) throw new Error("Invalid MIDI event.");
      const kind = status & 240,
        channel = status & 15,
        a = data[pos++],
        b = kind === 192 || kind === 208 ? 0 : data[pos++];
      const key = `${channel}:${a}`;
      if (kind === 144 && b) {
        const pending = active.get(key) || [];
        pending.push({ tick, pitch: a, velocity: b / 127 });
        active.set(key, pending);
      }
      else if (kind === 128 || (kind === 144 && !b)) {
        const on = active.get(key)?.shift();
        if (on) {
          t.patterns[0].notes.push({
            id: uid(),
            pitch: on.pitch,
            start: on.tick / division,
            length: Math.max(0.0625, (tick - on.tick) / division),
            velocity: on.velocity,
            probability: 1,
          });
          if (!active.get(key)?.length) active.delete(key);
        }
      }
    }
    if (t.patterns[0].notes.length) {
      const length =
        Math.ceil(
          Math.max(...t.patterns[0].notes.map((n) => n.start + n.length)) / 4,
        ) * 4;
      t.patterns[0].length = length;
      t.clips[0].length = length;
      tracks.push(t);
    }
    pos = end;
  }
  if (!tracks.length) throw new Error("No MIDI notes found in this file.");
  return tracks;
}
