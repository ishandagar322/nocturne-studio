import { n, scales, uid } from "./model";
import type { Note } from "./model";
export type GenerationOptions = {
  genre: string;
  mood: string;
  kind: string;
  complexity: number;
  energy: number;
  root: number;
  scale: string;
  seed: number;
};
export function generate(o: GenerationOptions): Note[] {
  let seed = o.seed >>> 0;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const tones = scales[o.scale] || scales.Minor,
    root = 48 + o.root;
  const degree = (d: number) =>
    root +
    tones[((d % tones.length) + tones.length) % tones.length] +
    Math.floor(d / tones.length) * 12;
  const progressions =
    o.mood === "Uplifting"
      ? [0, 3, 4, 0]
      : o.mood === "Dreamy"
        ? [0, 5, 2, 6]
        : [0, 5, 2, 4];
  const notes: Note[] = [];
  if (o.kind === "Chords")
    progressions.forEach((d, i) =>
      [0, 2, 4, ...(o.complexity > 0.5 ? [6] : [])].forEach((x, j) =>
        notes.push(
          n(degree(d + x), i * 4 + j * 0.025, 3.7, 0.45 + o.energy * 0.25),
        ),
      ),
    );
  else if (o.kind === "Bass" || o.kind === "808")
    progressions.forEach((d, i) => {
      notes.push(
        n(
          degree(d) - 24,
          i * 4,
          o.kind === "808" ? 2.7 : 1.7,
          0.6 + o.energy * 0.25,
        ),
      );
      if (rand() < o.complexity)
        notes.push(
          n(degree(d) - (rand() > 0.7 ? 12 : 24), i * 4 + 3, 0.7, 0.65),
        );
    });
  else if (o.kind === "Drums") {
    const kick = o.genre === "Electronic" ? [0, 1, 2, 3] : [0, 1.75, 3.5];
    for (let b = 0; b < 16; b += 4) {
      kick.forEach((x) => notes.push(n(36, b + x, 0.15, 0.75 + rand() * 0.2)));
      notes.push(n(38, b + 2, 0.15, 0.8));
      for (let s = 0; s < 8; s++)
        if (rand() < 0.6 + o.complexity * 0.4)
          notes.push(n(42, b + s * 0.5, 0.1, s % 2 ? 0.35 : 0.6));
    }
  } else if (o.kind === "Texture")
    [0, 8].forEach((x, i) =>
      [0, 4, 8].forEach((d) =>
        notes.push(n(degree(d + progressions[i]) + 12, x, 7.5, 0.3)),
      ),
    );
  else {
    let last = 7;
    const step = o.genre === "Drill" ? 0.5 : o.complexity > 0.7 ? 0.5 : 1;
    for (let t = 0; t < 16; t += step) {
      if (
        rand() > 0.45 + o.complexity * 0.45 ||
        (t > 6 && t < 8 && o.mood === "Dreamy")
      )
        continue;
      last = Math.max(3, Math.min(14, last + Math.floor(rand() * 5) - 2));
      notes.push(
        n(
          degree(last),
          t,
          step * (rand() > 0.7 ? 1.8 : 0.8),
          0.45 + o.energy * 0.3 + rand() * 0.1,
        ),
      );
    }
  }
  return notes.map((note) => ({ ...note, id: uid() }));
}
