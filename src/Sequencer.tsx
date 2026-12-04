import { useState } from "react";
import { Play, Plus, Shuffle } from "lucide-react";
import type { EditorProps } from "./editor-types";
import { engine } from "./audio";
import {
  arrangePatternStep,
  isDrum,
  library,
  makeTrack,
  n,
  noteName,
  rackContext,
  uid,
} from "./model";
import { IconButton } from "./ui";
export default function Sequencer({
  project,
  track,
  pattern,
  clip,
  edit,
  position,
  notify,
  selectedNote,
  setSelectedNote,
  select,
}: EditorProps) {
  const [steps, setSteps] = useState(16),
    [page, setPage] = useState(0),
    [resolution, setResolution] = useState(0.25);
  const drums = project.tracks.filter(
    (t) => isDrum(t.instrument) || t.instrument === "808",
  );
  const selectedTrack = drums.find((t) =>
      rackContext(t, track.id, clip?.id, position).pattern.notes.some(
        (n) => n.id === selectedNote,
      ),
    ),
    selectedPattern =
      selectedTrack &&
      rackContext(selectedTrack, track.id, clip?.id, position).pattern,
    selected = selectedPattern?.notes.find((n) => n.id === selectedNote);
  const patchNote = (fn: (note: typeof selected & {}) => void) =>
    edit((p) => {
      const note = p.tracks
        .find((t) => t.id === selectedTrack?.id)
        ?.patterns.find((pat) => pat.id === selectedPattern?.id)
        ?.notes.find((n) => n.id === selectedNote);
      if (note) fn(note);
    });
  return (
    <div
      className="sequencer"
      style={{ "--steps": steps } as React.CSSProperties}
    >
      <div className="editor-toolbar">
        <div className="tool-cluster">
          <span>CHANNEL RACK</span>
          <select
            aria-label="Step count"
            value={steps}
            onChange={(e) => setSteps(+e.target.value)}
          >
            <option value="16">16 steps</option>
            <option value="32">32 steps</option>
          </select>
          <select
            aria-label="Step resolution"
            value={resolution}
            onChange={(e) => setResolution(+e.target.value)}
          >
            <option value={0.5}>1/8</option>
            <option value={0.25}>1/16</option>
            <option value={0.125}>1/32</option>
          </select>
          <select
            aria-label="Sequencer page"
            value={page}
            onChange={(e) => setPage(+e.target.value)}
          >
            {[0, 1, 2, 3].map((i) => (
              <option key={i} value={i}>
                Page {i + 1}
              </option>
            ))}
          </select>
        </div>
        <label className="inline-range">
          <Shuffle size={13} />
          Swing{" "}
          <input
            aria-label="Swing"
            type="range"
            min="0"
            max=".65"
            step=".01"
            value={project.swing}
            onChange={(e) =>
              edit((p) => {
                p.swing = +e.target.value;
              })
            }
          />
          <span>{Math.round(project.swing * 100)}%</span>
        </label>
      </div>
      <div className="sequencer-rows">
        <div className="step-numbers">
          <span>INSTRUMENT</span>
          {Array.from({ length: steps }, (_, i) => (
            <b key={i}>{i % 4 === 0 ? i / 4 + 1 : "·"}</b>
          ))}
        </div>
        {drums.map((t) => {
          const { pattern: p, clip: rowClip } = rackContext(
            t,
            track.id,
            clip?.id,
            position,
          );
          const localBeat = rowClip
              ? (((position - rowClip.start + rowClip.offset) % p.length) +
                  p.length) %
                p.length
              : position % p.length,
            currentStep = Math.floor(localBeat / resolution),
            inClip =
              !rowClip ||
              (position >= rowClip.start &&
                position < rowClip.start + rowClip.length);
          return (
            <div
              className="step-row"
              key={t.id}
              style={{ "--track": t.color } as React.CSSProperties}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const sound = library.find(
                  (s) =>
                    s.id ===
                    e.dataTransfer.getData("application/nocturne-sound"),
                );
                if (sound) {
                  edit((proj) => {
                    const target = proj.tracks.find((x) => x.id === t.id)!;
                    target.instrument = sound.instrument;
                    target.variant = sound.variant;
                    target.sample = undefined;
                    target.name = sound.name;
                  });
                  notify(`Assigned ${sound.name}`);
                }
              }}
            >
              <div className="step-track">
                <IconButton
                  label={`Preview ${t.name}`}
                  onClick={() =>
                    void engine.previewTrack(
                      t,
                      t.instrument === "808" ? 33 : 42,
                      0.3,
                    )
                  }
                >
                  <Play size={12} />
                </IconButton>
                <button
                  className="step-channel"
                  title={`${t.name} · ${p.name}`}
                  onClick={() => select(t.id, rowClip?.id)}
                >
                  {t.name}
                </button>
                <small title={p.name}>{p.name}</small>
              </div>
              {Array.from({ length: steps }, (_, i) => {
                const at = page * steps * resolution + i * resolution,
                  note = p.notes.find((n) => Math.abs(n.start - at) < 0.04);
                return (
                  <button
                    key={i}
                    aria-label={`${t.name} step ${page * steps + i + 1}`}
                    aria-pressed={!!note}
                    title={
                      note
                        ? `${noteName(note.pitch)} · Velocity ${Math.round(note.velocity * 100)}% · Chance ${Math.round(note.probability * 100)}%${note.slide === undefined ? "" : ` · Slide to ${noteName(note.slide)}`} · Right-click or Shift-click to edit`
                        : "Click to add a step"
                    }
                    className={`step ${note ? "on" : ""} ${note?.id === selectedNote ? "selected" : ""} ${Math.floor(i / 4) % 2 ? "alt" : ""} ${inClip && currentStep === page * steps + i ? "current" : ""}`}
                    style={note ? { opacity: 0.35 + note.velocity * 0.65 } : {}}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (note) {
                        select(t.id, rowClip?.id);
                        setSelectedNote(note.id);
                      }
                    }}
                    onClick={(e) => {
                      select(t.id, rowClip?.id);
                      if (e.shiftKey && note) {
                        setSelectedNote(note.id);
                        return;
                      }
                      edit((proj) => {
                        const targetTrack = proj.tracks.find(
                          (x) => x.id === t.id,
                        )!;
                        const pat = targetTrack.patterns.find(
                          (x) => x.id === p.id,
                        )!;
                        if (note)
                          pat.notes = pat.notes.filter((n) => n.id !== note.id);
                        else {
                          if (
                            !arrangePatternStep(
                              proj,
                              targetTrack,
                              pat,
                              at,
                              resolution,
                              rowClip?.id,
                            )
                          ) {
                            notify(
                              "No room for this step within the arranged clips. Move or extend a clip first (maximum 256 bars).",
                            );
                            return;
                          }
                          const no = n(
                            t.instrument === "808" ? 33 + project.key : 42,
                            at,
                            resolution * 0.8,
                            0.8,
                          );
                          pat.notes.push(no);
                          setSelectedNote(no.id);
                        }
                      });
                      if (!note)
                        void engine.previewTrack(
                          t,
                          t.instrument === "808" ? 33 + project.key : 42,
                          0.18,
                        );
                    }}
                  />
                );
              })}
            </div>
          );
        })}
        {!drums.length && (
          <div className="empty-small">
            Your rhythm starts here. Add a drum kit below.
          </div>
        )}
        <button
          className="add-drum"
          onClick={() =>
            edit((p) => {
              for (const ins of [
                "kick",
                "snare",
                "clap",
                "hat",
                "openhat",
                "perc",
                "cymbal",
                "808",
              ])
                if (!p.tracks.some((t) => t.instrument === ins))
                  p.tracks.push(makeTrack(ins, p.tracks.length));
            })
          }
        >
          <Plus size={14} />
          Add {drums.length ? "missing drum channels" : "drum kit"}
        </button>
      </div>
      {selected && selectedTrack && (
        <div className="step-properties">
          <strong>
            {selectedTrack.name} · {noteName(selected.pitch)}
          </strong>
          <label>
            Velocity{" "}
            <StepNumber
              key={`${selected.id}-velocity-${selected.velocity}`}
              aria-label="Step velocity"
              min={1}
              max={100}
              value={Math.round(selected.velocity * 100)}
              onCommit={(value) =>
                patchNote((n) => {
                  n.velocity = value / 100;
                })
              }
            />
            %
          </label>
          <label>
            Chance{" "}
            <StepNumber
              key={`${selected.id}-chance-${selected.probability}`}
              aria-label="Step probability"
              min={0}
              max={100}
              value={Math.round(selected.probability * 100)}
              onCommit={(value) =>
                patchNote((n) => {
                  n.probability = value / 100;
                })
              }
            />
            %
          </label>
          {selectedTrack.instrument === "808" && (
            <>
              <label>
                Pitch{" "}
                <StepNumber
                  key={`${selected.id}-pitch-${selected.pitch}`}
                  aria-label="Step pitch"
                  min={12}
                  max={96}
                  value={selected.pitch}
                  onCommit={(value) =>
                    patchNote((n) => {
                      n.pitch = Math.round(value);
                    })
                  }
                />
              </label>
              <label>
                Beats{" "}
                <StepNumber
                  key={`${selected.id}-length-${selected.length}`}
                  aria-label="Step length"
                  min={0.125}
                  max={16}
                  step={0.125}
                  value={selected.length}
                  onCommit={(value) =>
                    patchNote((n) => {
                      n.length = value;
                    })
                  }
                />
              </label>
              <label>
                Slide to{" "}
                <select
                  aria-label="808 slide target"
                  value={selected.slide ?? ""}
                  onChange={(e) =>
                    patchNote((n) => {
                      n.slide =
                        e.target.value === "" ? undefined : +e.target.value;
                    })
                  }
                >
                  <option value="">Off</option>
                  {Array.from({ length: 61 }, (_, i) => i + 24).map((pitch) => (
                    <option key={pitch} value={pitch}>
                      {noteName(pitch)}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
        </div>
      )}
      <div className="sequencer-footer">
        <span>
          Click to toggle · Right-click or Shift-click for velocity, chance &
          808 slides · Drop a sound to replace it
        </span>
        <button
          className="small-button"
          onClick={() => {
            const id = uid();
            edit((p) => {
              const t = p.tracks.find((x) => x.id === track.id)!;
              t.patterns.push({
                ...structuredClone(pattern),
                notes: pattern.notes.map((note) => ({ ...note, id: uid() })),
                id,
                name: `${pattern.name} copy`,
              });
              const c = t.clips.find((x) => x.id === clip?.id);
              if (c) c.pattern = id;
            });
            notify("Pattern duplicated. The selected clip now uses the copy.");
          }}
        >
          Duplicate pattern
        </button>
      </div>
    </div>
  );
}

function StepNumber({
  value,
  min,
  max,
  step = 1,
  onCommit,
  "aria-label": label,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onCommit: (value: number) => void;
  "aria-label": string;
}) {
  const [draft, setDraft] = useState(String(value));
  return (
    <input
      aria-label={label}
      type="number"
      min={min}
      max={max}
      step={step}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (!draft.trim() || !Number.isFinite(Number(draft))) {
          setDraft(String(value));
          return;
        }
        const next = Math.max(min, Math.min(max, Number(draft)));
        setDraft(String(next));
        if (next !== value) onCommit(next);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(String(value));
      }}
    />
  );
}
