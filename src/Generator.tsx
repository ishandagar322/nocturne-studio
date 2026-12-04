import { useMemo, useState } from "react";
import { Sparkles, ArrowRight, RefreshCw, Music2 } from "lucide-react";
import { generate } from "./generate";
import type { GenerationOptions } from "./generate";
import type { EditorProps } from "./editor-types";
import { instrumentName, instruments, makeTrack, uid } from "./model";
import { Slider } from "./ui";
export default function Generator({
  project,
  track,
  pattern,
  clip,
  edit,
  notify,
}: EditorProps) {
  const [options, setOptions] = useState<GenerationOptions>(() => ({
      genre: "Melodic trap",
      mood: "Dark",
      kind: "Melody",
      complexity: 0.6,
      energy: 0.65,
      root: project.key,
      scale: project.scale,
      seed: Date.now(),
    })),
    [instrument, setInstrument] = useState(track.instrument);
  const notes = useMemo(
    () => generate({ ...options, root: project.key, scale: project.scale }),
    [options, project.key, project.scale],
  );
  const regenerate = () => setOptions({ ...options, seed: Date.now() });
  const apply = (newTrack: boolean) => {
    edit((p) => {
      if (options.kind === "Drums") {
        for (const [pitch, ins] of [
          [36, "kick"],
          [38, "snare"],
          [42, "hat"],
        ] as const) {
          const t = makeTrack(ins, p.tracks.length);
          t.patterns[0].notes = notes
            .filter((n) => n.pitch === pitch)
            .map((n) => ({ ...n, id: uid() }));
          t.clips[0].start = clip?.start || 0;
          p.tracks.push(t);
        }
      } else if (newTrack) {
        const t = makeTrack(instrument, p.tracks.length);
        t.name = `Generated ${options.kind.toLowerCase()}`;
        t.patterns[0].notes = structuredClone(notes);
        t.clips[0].start = clip?.start || 0;
        p.tracks.push(t);
      } else {
        const t = p.tracks.find((t) => t.id === track.id)!;
        const previousName = instrumentName(t.instrument);
        const nextName = instrumentName(instrument);
        // Audio imports use filenames, which may match a preset by coincidence.
        if (t.name === previousName && !t.clips.some((c) => c.audio))
          t.name = nextName;
        for (const c of t.clips)
          if (!c.audio && c.name === previousName) c.name = nextName;
        t.instrument = instrument;
        const pat = t.patterns.find((x) => x.id === pattern.id)!;
        pat.notes = structuredClone(notes);
        pat.length = 16;
      }
    });
    notify(
      `${options.kind} created as editable MIDI. Open Piano roll to make it yours.`,
    );
  };
  return (
    <div className="generator">
      <div className="generator-controls">
        <div className="generator-label">
          <Sparkles size={15} />
          IDEA LAB
        </div>
        <h3>Find your next idea.</h3>
        <p>
          Original, editable MIDI. No prompt writing,
          <br />
          no waiting, no external AI service.
        </p>
        <div className="two-fields">
          <label>
            Make
            <select
              value={options.kind}
              onChange={(e) => {
                const kind = e.target.value;
                setOptions({ ...options, kind });
                if (kind === "808") setInstrument("808");
              }}
            >
              {["Melody", "Chords", "Bass", "808", "Drums", "Texture"].map(
                (x) => (
                  <option key={x}>{x}</option>
                ),
              )}
            </select>
          </label>
          <label>
            Genre
            <select
              value={options.genre}
              onChange={(e) =>
                setOptions({ ...options, genre: e.target.value })
              }
            >
              {[
                "Melodic trap",
                "R&B",
                "Drill",
                "Lo-fi",
                "Pop",
                "Electronic",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="two-fields">
          <label>
            Mood
            <select
              value={options.mood}
              onChange={(e) => setOptions({ ...options, mood: e.target.value })}
            >
              {["Dark", "Dreamy", "Uplifting"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Instrument
            <select
              value={instrument}
              onChange={(e) => setInstrument(e.target.value)}
            >
              {instruments
                .filter((i) => i[0] !== "Drums")
                .map(([, id]) => (
                  <option key={id} value={id}>
                    {instrumentName(id)}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <div className="two-fields">
          <Slider
            label="Complexity"
            value={options.complexity}
            onChange={(v) => setOptions({ ...options, complexity: v })}
          />
          <Slider
            label="Energy"
            value={options.energy}
            onChange={(v) => setOptions({ ...options, energy: v })}
          />
        </div>
        <button className="primary-button" onClick={regenerate}>
          <RefreshCw size={14} />
          Generate idea
        </button>
      </div>
      <div className="generator-preview">
        <header>
          <div>
            <Music2 size={15} />
            <strong>{options.kind} sketch</strong>
            <span>{notes.length} notes · 4 bars</span>
          </div>
          <span>{project.bpm} BPM</span>
        </header>
        <div className="generated-notes">
          <svg viewBox="0 0 700 160" preserveAspectRatio="none">
            {Array.from({ length: 17 }, (_, i) => (
              <line
                key={i}
                x1={(i * 700) / 16}
                x2={(i * 700) / 16}
                y1="0"
                y2="160"
                stroke="currentColor"
                strokeOpacity=".1"
              />
            ))}
            {notes.map((note) => (
              <rect
                key={note.id}
                x={(note.start / 16) * 700}
                y={
                  140 -
                  ((note.pitch - Math.min(...notes.map((n) => n.pitch))) /
                    Math.max(
                      12,
                      Math.max(...notes.map((n) => n.pitch)) -
                        Math.min(...notes.map((n) => n.pitch)),
                    )) *
                    110
                }
                width={Math.max(3, (note.length / 16) * 700 - 2)}
                height="6"
                rx="2"
                fill={track.color}
              />
            ))}
          </svg>
        </div>
        <div className="generated-actions">
          <span>
            Built from your project’s key & scale.
            <br />
            Changes remain fully editable.
          </span>
          <button className="secondary-button" onClick={() => apply(false)}>
            Replace pattern
          </button>
          <button className="primary-button" onClick={() => apply(true)}>
            Add as new track
            <ArrowRight size={14} />
          </button>
        </div>
        <p className="generator-disclosure">
          A local, theory-based generator—not an AI model. Always audition and
          make it your own.
        </p>
      </div>
    </div>
  );
}
