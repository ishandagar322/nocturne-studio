import { useState } from "react";
import { Play, Plus, Shuffle } from "lucide-react";
import type { EditorProps } from "./editor-types";
import { engine } from "./audio";
import { isDrum, library, makeTrack, n, uid } from "./model";
import { IconButton } from "./ui";
export default function Sequencer({
  project,
  track,
  pattern,
  clip,
  edit,
  position,
  notify,
  setSelectedNote,
}: EditorProps) {
  const [steps, setSteps] = useState(16),
    [page, setPage] = useState(0),
    [resolution, setResolution] = useState(0.25);
  const drums = project.tracks.filter(
    (t) => isDrum(t.instrument) || t.instrument === "808",
  );
  const step = Math.floor((position % (steps * resolution)) / resolution);
  return (
    <div className="sequencer">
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
            <option value=".5">1/8</option>
            <option value=".25">1/16</option>
            <option value=".125">1/32</option>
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
          const p =
            t.patterns.find(
              (p) =>
                p.id ===
                t.clips.find(
                  (c) => c.start <= position && c.start + c.length > position,
                )?.pattern,
            ) || t.patterns[0];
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
                    proj.tracks.find((x) => x.id === t.id)!.instrument =
                      sound.instrument;
                  });
                  notify(`Assigned ${sound.name}`);
                }
              }}
            >
              <div className="step-track">
                <IconButton
                  label={`Preview ${t.name}`}
                  onClick={() =>
                    void engine.preview(
                      t.instrument,
                      t.instrument === "808" ? 33 : 42,
                      0.3,
                    )
                  }
                >
                  <Play size={12} />
                </IconButton>
                <span>{t.name}</span>
                <small>{t.instrument}</small>
              </div>
              {Array.from({ length: steps }, (_, i) => {
                const at = page * steps * resolution + i * resolution,
                  note = p.notes.find((n) => Math.abs(n.start - at) < 0.04);
                return (
                  <button
                    key={i}
                    aria-label={`${t.name} step ${page * steps + i + 1}`}
                    aria-pressed={!!note}
                    className={`step ${note ? "on" : ""} ${Math.floor(i / 4) % 2 ? "alt" : ""} ${step === i && Math.floor(position / (steps * resolution)) % 4 === page ? "current" : ""}`}
                    style={note ? { opacity: 0.35 + note.velocity * 0.65 } : {}}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (note) {
                        const vel = prompt(
                          "Step velocity (1–100)",
                          String(Math.round(note.velocity * 100)),
                        );
                        if (vel?.trim() && Number.isFinite(Number(vel)))
                          edit((proj) => {
                            const no = proj.tracks
                              .find((x) => x.id === t.id)!
                              .patterns.find((x) => x.id === p.id)!
                              .notes.find((x) => x.id === note.id)!;
                            no.velocity = Math.max(
                              0.01,
                              Math.min(1, +vel / 100),
                            );
                          });
                      }
                    }}
                    onClick={() => {
                      edit((proj) => {
                        const targetTrack = proj.tracks.find(
                          (x) => x.id === t.id,
                        )!;
                        const pat = targetTrack.patterns.find(
                          (x) => x.id === p.id,
                        )!;
                        pat.length = Math.max(
                          pat.length,
                          (page + 1) * steps * resolution,
                        );
                        if (note)
                          pat.notes = pat.notes.filter((n) => n.id !== note.id);
                        else {
                          const no = n(
                            t.instrument === "808" ? 33 + project.key : 42,
                            at,
                            resolution * 0.8,
                            0.8,
                          );
                          pat.notes.push(no);
                          const arranged =
                            targetTrack.clips.find(
                              (c) =>
                                c.id === clip?.id &&
                                !c.audio &&
                                c.pattern === pat.id,
                            ) ||
                            targetTrack.clips.find(
                              (c) => !c.audio && c.pattern === pat.id,
                            );
                          if (arranged)
                            arranged.length = Math.max(
                              arranged.length,
                              at + resolution - arranged.offset,
                            );
                          proj.bars = Math.max(
                            proj.bars,
                            Math.ceil(
                              Math.max(
                                ...targetTrack.clips.map(
                                  (c) => c.start + c.length,
                                ),
                              ) / proj.beatsPerBar,
                            ),
                          );
                          setSelectedNote(no.id);
                        }
                      });
                      if (!note)
                        void engine.preview(
                          t.instrument,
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
      <div className="sequencer-footer">
        <span>
          Click steps to build a rhythm · Right-click a step for velocity · Drop
          a sound to replace it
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
