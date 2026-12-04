export type Note = {
  id: string;
  pitch: number;
  start: number;
  length: number;
  velocity: number;
  probability: number;
  // Optional destination MIDI pitch for an 808 glide; old projects stay unchanged.
  slide?: number;
};
export type Effect = {
  id: string;
  type: string;
  amount: number;
  enabled: boolean;
};
export type Clip = {
  id: string;
  name: string;
  start: number;
  length: number;
  offset: number;
  pattern: string;
  audio?: string;
  // Optional upper source bound in beats (same units as offset), retained on reverse splits.
  sourceEnd?: number;
  reverse?: boolean;
  pitch: number;
  speed: number;
  fade: number;
};
export type Pattern = {
  id: string;
  name: string;
  length: number;
  notes: Note[];
};
export function audioClipRegion(clip: Clip, bpm: number, duration: number) {
  const spb = 60 / bpm,
    rate = clip.speed * 2 ** (clip.pitch / 12),
    start = Math.min(duration, Math.max(0, clip.offset * spb)),
    end = Math.max(
      start,
      Math.min(
        duration,
        clip.sourceEnd === undefined ? Infinity : clip.sourceEnd * spb,
        start + clip.length * spb * rate,
      ),
    );
  return { start, end, rate };
}

export function splitClip(
  clip: Clip,
  at: number,
  bpm: number,
  sourceDuration = Infinity,
): [Clip, Clip] {
  const left = { ...clip, length: at - clip.start },
    right = {
      ...clip,
      id: uid(),
      start: at,
      length: clip.start + clip.length - at,
    };
  if (clip.audio) {
    const { start, end, rate } = audioClipRegion(clip, bpm, sourceDuration),
      spb = 60 / bpm;
    if (clip.reverse) {
      const boundary = Math.max(start, end - left.length * spb * rate);
      left.offset = boundary / spb;
      left.sourceEnd = end / spb;
      right.offset = start / spb;
      right.sourceEnd = boundary / spb;
    } else right.offset = clip.offset + left.length * rate;
  } else right.offset = clip.offset + left.length;
  return [left, right];
}
export type Track = {
  id: string;
  name: string;
  color: string;
  instrument: string;
  variant?: number;
  sample?: {
    audio: string;
    name: string;
    root: number;
    start: number;
    end: number;
    reverse: boolean;
  };
  volume: number;
  pan: number;
  mute: boolean;
  solo: boolean;
  attack: number;
  release: number;
  cutoff: number;
  detune: number;
  effects: Effect[];
  patterns: Pattern[];
  clips: Clip[];
  takes?: Clip[];
  group: string;
  bus: number;
  send?: number;
  decay?: number;
  sustain?: number;
  automation?: {
    parameter: "volume" | "pan" | "cutoff";
    points: { beat: number; value: number }[];
  };
};
export type Project = {
  id?: string;
  version: 1;
  name: string;
  bpm: number;
  key: number;
  scale: string;
  beatsPerBar: number;
  bars: number;
  loopStart: number;
  loopEnd: number;
  loop: boolean;
  swing: number;
  master: number;
  tracks: Track[];
  buses?: number[];
  markers: { beat: number; name: string }[];
};
export type Sound = {
  id: string;
  name: string;
  category: string;
  instrument: string;
  variant: number;
  bpm: number;
  key: number;
  loop: boolean;
  favorite?: boolean;
};
export const uid = () => crypto.randomUUID().slice(0, 12);
export const colors = [
  "#bc9af7",
  "#69c5af",
  "#e7b479",
  "#7ca8ef",
  "#e995ad",
  "#a9c975",
  "#c6a17b",
  "#7dc5d6",
];
export const keys = [
  "C",
  "C♯",
  "D",
  "D♯",
  "E",
  "F",
  "F♯",
  "G",
  "G♯",
  "A",
  "A♯",
  "B",
];
export const scales: Record<string, number[]> = {
  Minor: [0, 2, 3, 5, 7, 8, 10],
  Major: [0, 2, 4, 5, 7, 9, 11],
  "Harmonic minor": [0, 2, 3, 5, 7, 8, 11],
  Dorian: [0, 2, 3, 5, 7, 9, 10],
  Pentatonic: [0, 3, 5, 7, 10],
  Chromatic: Array.from({ length: 12 }, (_, i) => i),
};
export const noteName = (n: number) =>
  keys[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);
export const instruments = [
  ["Keys", "grand", "Felt grand"],
  ["Keys", "electric", "Velvet electric"],
  ["Keys", "rhodes", "Midnight Rhodes"],
  ["Keys", "vintage", "Tape keys"],
  ["Keys", "synthpiano", "Glass piano"],
  ["Synths", "analog", "Analog poly"],
  ["Synths", "digital", "FM crystal"],
  ["Synths", "wavetable", "Prism wavetable"],
  ["Synths", "sub", "Pure sub"],
  ["Synths", "ambient", "Air texture"],
  ["Synths", "pluck", "Silk pluck"],
  ["Synths", "lead", "Neon lead"],
  ["Synths", "pad", "Slow bloom"],
  ["Strings", "guitar", "Electric dusk"],
  ["Strings", "acoustic", "Nylon guitar"],
  ["Strings", "strings", "Chamber strings"],
  ["Strings", "orchestra", "Orchestral cloud"],
  ["Textures", "bells", "Celestial bell"],
  ["Textures", "mallet", "Wooden mallet"],
  ["Textures", "choir", "Synthetic choir"],
  ["Textures", "vocal", "Vowel texture"],
  ["Drums", "kick", "808 kick"],
  ["Drums", "snare", "Dust snare"],
  ["Drums", "clap", "Wide clap"],
  ["Drums", "hat", "Closed hat"],
  ["Drums", "openhat", "Open hat"],
  ["Drums", "perc", "Wood percussion"],
  ["Drums", "cymbal", "Crash cymbal"],
  ["Drums", "rim", "Rimshot"],
  ["Bass", "808", "Long 808"],
  ["Bass", "reese", "Reese bass"],
  ["FX", "riser", "Noise riser"],
  ["FX", "impact", "Deep impact"],
  ["FX", "vinyl", "Vinyl air"],
] as const;
export const instrumentName = (id: string) =>
  instruments.find((x) => x[1] === id)?.[2] || id;
export const isDrum = (id: string) =>
  ["kick", "snare", "clap", "hat", "openhat", "perc", "cymbal", "rim"].includes(
    id,
  );
const adjectives = [
  "Afterhours",
  "Moonlit",
  "Velvet",
  "Obsidian",
  "Daydream",
  "Hollow",
  "Ember",
  "Solstice",
];
const drumNames: Record<string, string[]> = {
  kick: [
    "Tight punch",
    "Deep tunnel",
    "Hard knock",
    "Short thump",
    "Soft pillow",
    "Dirty stomp",
    "Click attack",
    "Round boom",
    "Dry drill",
    "Low rumble",
    "Saturated",
    "Body blow",
    "Bright snap",
    "Muted knock",
    "Heavy floor",
    "Air punch",
  ],
  snare: [
    "Dust",
    "Crack",
    "Paper",
    "Metal",
    "Soft brush",
    "Crunch",
    "Dry snap",
    "Wide noise",
    "Drill slap",
    "Thin snap",
    "Low body",
    "Rattle",
    "Bright crack",
    "Muted",
    "Grain",
    "Air tail",
  ],
  clap: [
    "Close",
    "Wide",
    "Dry",
    "Bright",
    "Soft",
    "Crunch",
    "Triple",
    "Room",
    "Drill",
    "Short",
    "Low",
    "Scatter",
    "Sharp",
    "Muted",
    "Layered",
    "Air",
  ],
  hat: [
    "Tight",
    "Metal",
    "Dust",
    "Bright",
    "Soft",
    "Crunch",
    "Tick",
    "Air",
    "Drill",
    "Short",
    "Dark",
    "Shaker",
    "Sharp",
    "Muted",
    "Sizzle",
    "Glass",
  ],
  openhat: [
    "Tight",
    "Metal",
    "Dust",
    "Bright",
    "Soft",
    "Crunch",
    "Tick",
    "Air",
    "Drill",
    "Short",
    "Dark",
    "Shaker",
    "Sharp",
    "Muted",
    "Sizzle",
    "Glass",
  ],
  perc: [
    "Wood",
    "Metal",
    "Hollow",
    "Bright",
    "Soft",
    "Crunch",
    "Clave",
    "Air",
    "Drill",
    "Short",
    "Low",
    "Bell",
    "Sharp",
    "Muted",
    "Knock",
    "Glass",
  ],
  cymbal: [
    "Tight",
    "Metal",
    "Dust",
    "Bright",
    "Soft",
    "Crunch",
    "Splash",
    "Air",
    "Drill",
    "Short",
    "Dark",
    "Shimmer",
    "Sharp",
    "Muted",
    "Sizzle",
    "Glass",
  ],
  rim: [
    "Wood",
    "Metal",
    "Hollow",
    "Bright",
    "Soft",
    "Crunch",
    "Clave",
    "Air",
    "Drill",
    "Short",
    "Low",
    "Bell",
    "Sharp",
    "Muted",
    "Knock",
    "Glass",
  ],
  "808": [
    "Clean sine",
    "Warm tube",
    "Short pluck",
    "Deep sustain",
    "Soft sub",
    "Fuzz",
    "Hard clip",
    "Hollow",
    "Drill growl",
    "Short punch",
    "Dark round",
    "Reese edge",
    "Bright buzz",
    "Muted sub",
    "Heavy drive",
    "Air grit",
  ],
  reese: [
    "Clean",
    "Warm",
    "Short",
    "Deep",
    "Soft",
    "Fuzz",
    "Hard",
    "Hollow",
    "Drill",
    "Punch",
    "Dark",
    "Wide",
    "Bright",
    "Muted",
    "Heavy",
    "Grit",
  ],
};
export const library: Sound[] = instruments.flatMap(
  ([family, instrument, title], index) =>
    Array.from({ length: drumNames[instrument] ? 16 : 8 }, (_, v) => ({
      id: `sound-${index}-${v}`,
      name: drumNames[instrument]
        ? `${drumNames[instrument][v]} ${title}`
        : `${adjectives[v]} ${title}`,
      category:
        family === "Keys" || family === "Strings" || family === "Synths"
          ? "Melodic"
          : family === "Textures"
            ? "Textures"
            : family,
      instrument,
      variant: v,
      bpm: [140, 120, 90, 150, 100, 128, 160, 110][v % 8],
      key: [9, 0, 5, 2, 7, 4, 10, 6][v % 8],
      loop: !["Drums", "Bass", "FX"].includes(family),
    })),
);
export const effects = [
  "EQ",
  "Compressor",
  "Limiter",
  "Reverb",
  "Delay",
  "Chorus",
  "Flanger",
  "Phaser",
  "Distortion",
  "Saturation",
  "Stereo width",
  "Noise gate",
  "De-esser",
  "Filter",
  "Transient",
  "Bitcrusher",
];
export function makeTrack(instrument = "grand", index = 0): Track {
  const pid = uid();
  return {
    id: uid(),
    name: instrumentName(instrument),
    color: colors[index % colors.length],
    instrument,
    volume: 0.68,
    pan: 0,
    mute: false,
    solo: false,
    attack:
      instrument.includes("pad") || instrument === "ambient" ? 0.25 : 0.008,
    release: 0.35,
    cutoff: 14000,
    detune: 0,
    effects: [],
    patterns: [{ id: pid, name: "Pattern 1", length: 16, notes: [] }],
    clips: [
      {
        id: uid(),
        name: instrumentName(instrument),
        start: 0,
        length: 16,
        offset: 0,
        pattern: pid,
        pitch: 0,
        speed: 1,
        fade: 0.01,
      },
    ],
    group: "",
    bus: 0,
  };
}
export const n = (
  pitch: number,
  start: number,
  length = 0.5,
  velocity = 0.75,
): Note => ({ id: uid(), pitch, start, length, velocity, probability: 1 });

// The selected clip wins over the transport position while editing a variation.
export function rackContext(
  t: Track,
  selectedTrack: string,
  selectedClip: string | undefined,
  position: number,
) {
  const clip =
    (t.id === selectedTrack
      ? t.clips.find((c) => c.id === selectedClip && !c.audio)
      : undefined) ||
    t.clips.find(
      (c) => !c.audio && c.start <= position && c.start + c.length > position,
    ) ||
    t.clips.find((c) => !c.audio);
  return {
    clip,
    pattern: t.patterns.find((p) => p.id === clip?.pattern) || t.patterns[0],
  };
}
export const templates = [
  {
    name: "Midnight in motion",
    genre: "Melodic trap",
    bpm: 140,
    key: 9,
    instruments: ["rhodes", "pluck", "808", "kick", "clap", "hat", "ambient"],
  },
  {
    name: "Blue hour",
    genre: "Late-night R&B",
    bpm: 90,
    key: 5,
    instruments: ["electric", "guitar", "sub", "kick", "snare", "hat", "choir"],
  },
  {
    name: "Concrete echoes",
    genre: "Drill",
    bpm: 144,
    key: 2,
    instruments: ["grand", "strings", "808", "kick", "rim", "hat", "vocal"],
  },
  {
    name: "Golden cassette",
    genre: "Lo-fi hip-hop",
    bpm: 82,
    key: 0,
    instruments: ["vintage", "mallet", "sub", "kick", "snare", "hat", "vinyl"],
  },
  {
    name: "Neon horizons",
    genre: "Electronic",
    bpm: 124,
    key: 7,
    instruments: ["analog", "lead", "reese", "kick", "clap", "openhat", "pad"],
  },
  {
    name: "Empty canvas",
    genre: "Start from scratch",
    bpm: 120,
    key: 0,
    instruments: ["grand"],
  },
];
export function createProject(which = 0): Project {
  const template = templates[which];
  const root = 48 + template.key;
  const tracks = template.instruments.map((ins, i) => {
    const t = makeTrack(ins, i);
    const notes: Note[] = [];
    if (which !== 5) {
      if (i === 0)
        [0, -4, 3, -2].forEach((step, chord) =>
          [0, 3, 7, 10].forEach((x, j) =>
            notes.push(
              n(root + step + x, chord * 4 + j * 0.035, 3.5, 0.47 + j * 0.04),
            ),
          ),
        );
      else if (i === 1)
        [12, 7, 10, 7, 3, 7, 5, 3, 12, 15, 14, 10].forEach((x, j) =>
          notes.push(
            n(
              root + x,
              [0, 1.5, 2.5, 3.25, 4, 5.5, 7, 7.5, 8, 10, 12, 14][j],
              0.7,
              0.62,
            ),
          ),
        );
      else if (i === 2)
        [0, -4, 3, -2].forEach((x, j) => {
          notes.push(n(root - 24 + x, j * 4, 2.6, 0.8));
          notes.push(n(root - 24 + x, j * 4 + 3, 0.65, 0.65));
        });
      else if (i === 3)
        [0, 2.75, 4, 6.5, 8, 9.75, 12, 14.5].forEach((x) =>
          notes.push(n(36, x, 0.2, 0.85)),
        );
      else if (i === 4)
        [2, 6, 10, 14].forEach((x) => notes.push(n(38, x, 0.3, 0.8)));
      else if (i === 5)
        Array.from({ length: 32 }, (_, j) =>
          notes.push(n(42, j * 0.5, 0.1, j % 2 ? 0.35 : 0.6)),
        );
      else [0, 8].forEach((x) => notes.push(n(root + 7, x, 7, 0.27)));
    }
    t.patterns[0].notes = notes;
    t.name =
      [
        "Velvet chords",
        "Moonlight melody",
        "Low end",
        "Kick",
        "Backbeat",
        "Hi-hats",
        "Atmosphere",
      ][i] || t.name;
    t.volume = [0.57, 0.42, 0.66, 0.78, 0.56, 0.36, 0.33][i] || 0.6;
    if (i < 2 || i === 6)
      t.effects = [{ id: uid(), type: "Reverb", amount: 0.22, enabled: true }];
    t.clips =
      which === 5
        ? t.clips
        : Array.from({ length: i === 3 || i === 4 ? 5 : 6 }, (_, j) => ({
            id: uid(),
            name:
              i < 2
                ? `${instrumentName(ins)} · ${j % 2 ? "B" : "A"}`
                : instrumentName(ins),
            start: j * 16 + (i === 3 || i === 4 ? 16 : 0),
            length: 16,
            offset: 0,
            pattern: t.patterns[0].id,
            pitch: 0,
            speed: 1,
            fade: 0.01,
          }));
    return t;
  });
  return {
    id: uid(),
    version: 1,
    name: template.name,
    bpm: template.bpm,
    key: template.key,
    scale: "Minor",
    beatsPerBar: 4,
    bars: 32,
    loopStart: 0,
    loopEnd: 16,
    loop: true,
    swing: which === 3 ? 0.16 : 0.05,
    master: 0.8,
    tracks,
    markers: [
      { beat: 0, name: "Intro" },
      { beat: 16, name: "Verse" },
      { beat: 48, name: "Hook" },
      { beat: 80, name: "Outro" },
    ],
  };
}
export function validateProject(value: unknown): value is Project {
  if (!value || typeof value !== "object") return false;
  const p = value as Project;
  return (
    p.version === 1 &&
    typeof p.name === "string" &&
    Number.isFinite(p.bpm) &&
    p.bpm >= 40 &&
    p.bpm <= 240 &&
    Number.isFinite(p.bars) &&
    p.bars >= 1 &&
    p.bars <= 256 &&
    Object.hasOwn(scales, p.scale) &&
    Number.isInteger(p.key) &&
    p.key >= 0 &&
    p.key <= 11 &&
    p.master >= 0 &&
    p.master <= 1 &&
    p.swing >= 0 &&
    p.swing <= 0.65 &&
    Number.isInteger(p.beatsPerBar) &&
    p.beatsPerBar >= 3 &&
    p.beatsPerBar <= 7 &&
    Array.isArray(p.tracks) &&
    p.tracks.length > 0 &&
    p.tracks.length <= 128 &&
    p.tracks.every(
      (t) =>
        typeof t.id === "string" &&
        instruments.some((i) => i[1] === t.instrument) &&
        (t.variant === undefined ||
          (Number.isInteger(t.variant) && t.variant >= 0 && t.variant <= 15)) &&
        (!t.sample ||
          (typeof t.sample.audio === "string" &&
            typeof t.sample.name === "string" &&
            [t.sample.root, t.sample.start, t.sample.end].every(
              Number.isFinite,
            ) &&
            t.sample.root >= 0 &&
            t.sample.root <= 127 &&
            t.sample.start >= 0 &&
            t.sample.end > t.sample.start &&
            typeof t.sample.reverse === "boolean")) &&
        Number.isFinite(t.volume) &&
        Number.isFinite(t.pan) &&
        t.pan >= -1 &&
        t.pan <= 1 &&
        t.volume >= 0 &&
        t.volume <= 1.2 &&
        Number.isFinite(t.attack) &&
        t.attack >= 0 &&
        t.attack <= 3 &&
        Number.isFinite(t.release) &&
        t.release >= 0 &&
        t.release <= 5 &&
        Number.isFinite(t.cutoff) &&
        t.cutoff >= 0 &&
        t.cutoff <= 24000 &&
        Number.isInteger(t.bus) &&
        t.bus >= 0 &&
        t.bus <= 4 &&
        (!t.automation ||
          (["volume", "pan", "cutoff"].includes(t.automation.parameter) &&
            Array.isArray(t.automation.points) &&
            t.automation.points.every(
              (pt) =>
                Number.isFinite(pt.beat) &&
                Number.isFinite(pt.value) &&
                pt.beat >= 0 &&
                pt.value >= 0 &&
                pt.value <= 1,
            ))) &&
        Array.isArray(t.effects) &&
        t.effects.length <= 16 &&
        t.effects.every(
          (e) =>
            effects.includes(e.type) &&
            Number.isFinite(e.amount) &&
            e.amount >= 0 &&
            e.amount <= 1,
        ) &&
        Array.isArray(t.patterns) &&
        t.patterns.length <= 128 &&
        t.patterns.every(
          (pat) =>
            Number.isFinite(pat.length) &&
            pat.length > 0 &&
            pat.length <= 1024 &&
            Array.isArray(pat.notes) &&
            pat.notes.length <= 10000 &&
            pat.notes.every(
              (no) =>
                [
                  no.start,
                  no.length,
                  no.pitch,
                  no.velocity,
                  no.probability,
                ].every(Number.isFinite) &&
                no.start >= 0 &&
                no.length > 0 &&
                no.pitch >= 0 &&
                no.pitch <= 127 &&
                (no.slide === undefined ||
                  (Number.isFinite(no.slide) &&
                    no.slide >= 0 &&
                    no.slide <= 127)),
            ),
        ) &&
        Array.isArray(t.clips) &&
        (t.takes === undefined ||
          (Array.isArray(t.takes) &&
            t.takes.length <= 2048 &&
            t.takes.every(
              (c) =>
                typeof c.audio === "string" &&
                [c.start, c.length, c.offset, c.pitch, c.speed].every(
                  Number.isFinite,
                ) &&
                c.start >= 0 &&
                c.length > 0 &&
                c.offset >= 0 &&
                c.speed > 0 &&
                c.speed <= 4,
            ))) &&
        t.clips.length <= 2048 &&
        t.clips.every(
          (c) =>
            [c.start, c.length, c.offset, c.pitch, c.speed].every(
              Number.isFinite,
            ) &&
            c.start >= 0 &&
            c.length > 0 &&
            (c.sourceEnd === undefined ||
              (Number.isFinite(c.sourceEnd) && c.sourceEnd >= 0)) &&
            c.speed > 0 &&
            c.speed <= 4,
        ),
    ) &&
    Array.isArray(p.markers) &&
    [p.master, p.key, p.swing, p.loopStart, p.loopEnd, p.beatsPerBar].every(
      Number.isFinite,
    ) &&
    p.loopEnd > p.loopStart
  );
}
// Pattern edits may grow arrangement coverage, but never overlap a neighboring clip
// or move the project outside its supported 256-bar range.
export function arrangePatternStep(
  project: Project,
  track: Track,
  pattern: Pattern,
  at: number,
  resolution: number,
  selectedClip?: string,
) {
  const length = Math.max(
    pattern.length,
    Math.ceil((at + resolution) / (resolution * 16)) * resolution * 16,
  );
  const clips = track.clips.filter((c) => !c.audio && c.pattern === pattern.id);
  if (!clips.length) {
    pattern.length = length;
    return true;
  }
  const relative = (c: Clip) => (((at - c.offset) % length) + length) % length;
  const covered = clips.filter(
    (c) =>
      relative(c) < c.length &&
      c.start + relative(c) + resolution <= project.beatsPerBar * 256,
  );
  if (covered.length) {
    pattern.length = length;
    project.bars = Math.min(
      256,
      Math.max(
        project.bars,
        Math.max(
          ...covered.map((c) =>
            Math.ceil(
              (c.start + relative(c) + resolution) / project.beatsPerBar,
            ),
          ),
        ),
      ),
    );
    return true;
  }
  const candidates = clips.toSorted(
    (a, b) =>
      Number(b.id === selectedClip) - Number(a.id === selectedClip) ||
      b.start - a.start,
  );
  for (const c of candidates) {
    const required = relative(c) + resolution;
    const nextStart = Math.min(
      project.beatsPerBar * 256,
      ...track.clips
        .filter(
          (other) => other.id !== c.id && other.start >= c.start + c.length,
        )
        .map((other) => other.start),
    );
    if (c.start + required > nextStart) continue;
    c.length = Math.max(c.length, required);
    pattern.length = length;
    project.bars = Math.min(
      256,
      Math.max(
        project.bars,
        Math.ceil((c.start + c.length) / project.beatsPerBar),
      ),
    );
    return true;
  }
  return false;
}
