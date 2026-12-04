import { useEffect, useRef, useState } from "react";
import {
  Copy,
  Eraser,
  Magnet,
  WandSparkles,
  Shuffle,
  LockKeyhole,
  Plus,
  Trash2,
} from "lucide-react";
import { engine, nearestScale } from "./audio";
import type { EditorProps } from "./editor-types";
import { n, noteName, scales, uid } from "./model";
import type { Note } from "./model";
import { IconButton } from "./ui";
export default function PianoRoll({
  project,
  track,
  pattern,
  edit,
  selectedNote,
  setSelectedNote,
  position,
  clip,
}: EditorProps) {
  const [grid, setGrid] = useState(0.25),
    [locked, setLocked] = useState(true),
    [tool, setTool] = useState("draw"),
    [scrollX, setScrollX] = useState(0),
    [octave, setOctave] = useState(0);
  const scroll = useRef<HTMLDivElement>(null),
    px = 50,
    row = 18;
  const maxPitch = Math.max(60, ...pattern.notes.map((n) => n.pitch)),
    top = Math.min(108, Math.ceil(maxPitch / 12) * 12 + 6) + octave * 12,
    pitches = Array.from({ length: 30 }, (_, i) => top - i),
    width = Math.max(16, pattern.length) * px;
  const selected = pattern.notes.find((n) => n.id === selectedNote);
  const change = (fn: (notes: Note[]) => void) =>
    edit((p) => {
      const pat = p.tracks
        .find((t) => t.id === track.id)
        ?.patterns.find((x) => x.id === pattern.id);
      if (pat) fn(pat.notes);
    });
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 80;
  }, [track.id]);
  const patchNote = (fn: (note: Note) => void) =>
    change((notes) => {
      const no = notes.find((x) => x.id === selectedNote);
      if (no) fn(no);
    });
  const draw = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || tool === "erase") return;
    const r = e.currentTarget.getBoundingClientRect(),
      start = Math.max(0, Math.floor((e.clientX - r.left) / px / grid) * grid),
      raw = top - Math.floor((e.clientY - r.top) / row),
      pitch = locked ? nearestScale(raw, project.key, project.scale) : raw;
    const no = n(pitch, start, grid === 0.25 ? 0.5 : grid, 0.75);
    change((notes) => notes.push(no));
    setSelectedNote(no.id);
    void engine.preview(track.instrument, pitch, 0.22);
  };
  const drag = (e: React.PointerEvent, note: Note, resize = false) => {
    e.stopPropagation();
    if (tool === "erase") {
      change((notes) => {
        const index = notes.findIndex((x) => x.id === note.id);
        notes.splice(index, 1);
      });
      return;
    }
    if (e.button !== 0) return;
    setSelectedNote(note.id);
    const x = e.clientX,
      y = e.clientY;
    let dx = 0,
      dy = 0;
    const el = (
      resize ? e.currentTarget.parentElement : e.currentTarget
    ) as HTMLElement;
    const move = (event: PointerEvent) => {
      dx = Math.round((event.clientX - x) / px / grid) * grid;
      dy = Math.round((event.clientY - y) / row);
      if (resize)
        el.style.width = `${Math.max(grid, note.length + dx) * px - 2}px`;
      else el.style.transform = `translate(${dx * px}px,${dy * row}px)`;
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      el.style.transform = "";
      el.style.width = `${note.length * px - 2}px`;
      if (dx || dy)
        change((notes) => {
          const no = notes.find((z) => z.id === note.id)!;
          if (resize)
            no.length = Math.max(
              grid,
              Math.min(pattern.length - no.start, no.length + dx),
            );
          else {
            no.start = Math.max(
              0,
              Math.min(pattern.length - no.length, no.start + dx),
            );
            no.pitch = Math.max(
              0,
              Math.min(
                127,
                locked
                  ? nearestScale(no.pitch - dy, project.key, project.scale)
                  : no.pitch - dy,
              ),
            );
          }
        });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end, { once: true });
  };
  return (
    <div className="piano-editor">
      <div className="editor-toolbar">
        <div className="tool-cluster">
          <button
            className={`tool-button ${tool === "draw" ? "selected" : ""}`}
            onClick={() => setTool("draw")}
          >
            ✎ Draw
          </button>
          <IconButton
            label="Erase notes"
            active={tool === "erase"}
            onClick={() => setTool("erase")}
          >
            <Eraser size={14} />
          </IconButton>
          <span className="divider" />
          <Magnet size={13} />
          <select
            aria-label="Piano roll grid"
            value={grid}
            onChange={(e) => setGrid(+e.target.value)}
          >
            <option value="1">1/4 beat</option>
            <option value={0.5}>1/8 note</option>
            <option value={0.25}>1/16 note</option>
            <option value={0.125}>1/32 note</option>
          </select>
          <IconButton
            label="Lock notes to musical scale"
            active={locked}
            onClick={() => setLocked(!locked)}
          >
            <LockKeyhole size={13} />
          </IconButton>
        </div>
        <div className="tool-cluster">
          <button
            className="text-tool"
            onClick={() =>
              change((notes) =>
                notes.forEach((n) => {
                  n.start = Math.round(n.start / grid) * grid;
                }),
              )
            }
          >
            <WandSparkles size={12} />
            Quantize
          </button>
          <button
            className="text-tool"
            onClick={() =>
              change((notes) =>
                notes.forEach((n) => {
                  n.start = Math.max(
                    0,
                    Math.min(
                      pattern.length - n.length,
                      n.start + (Math.random() - 0.5) * 0.09,
                    ),
                  );
                  n.velocity = Math.max(
                    0.2,
                    Math.min(1, n.velocity + (Math.random() - 0.5) * 0.18),
                  );
                }),
              )
            }
          >
            <Shuffle size={12} />
            Humanize
          </button>
          <select
            aria-label="Piano octave offset"
            value={octave}
            onChange={(e) => setOctave(+e.target.value)}
          >
            {[-2, -1, 0, 1, 2].map((o) => (
              <option key={o} value={o}>
                {o > 0 ? "+" : ""}
                {o} oct
              </option>
            ))}
          </select>
          <button
            className="text-tool"
            title="Add a root-position chord at the playhead"
            onClick={() => {
              const start = Math.max(
                0,
                Math.floor((position - (clip?.start || 0)) % pattern.length),
              );
              change((notes) =>
                [0, 2, 4].forEach((d) =>
                  notes.push(
                    n(
                      48 +
                        project.key +
                        (scales[project.scale] || scales.Minor)[d],
                      start,
                      2,
                      0.65,
                    ),
                  ),
                ),
              );
            }}
          >
            <Plus size={12} />
            Chord
          </button>
        </div>
      </div>
      <div
        className="piano-scroll"
        ref={scroll}
        onScroll={(e) => setScrollX(e.currentTarget.scrollLeft)}
      >
        <div
          className="piano-surface"
          style={{ width: width + 56, height: row * pitches.length + 22 }}
        >
          <div className="piano-ruler">
            <span>PITCH</span>
            {Array.from({ length: Math.ceil(pattern.length / 4) }, (_, i) => (
              <b key={i} style={{ left: 56 + i * 4 * px }}>
                {i + 1}
              </b>
            ))}
          </div>
          <div className="piano-keyboard">
            {pitches.map((pitch) => (
              <button
                key={pitch}
                className={
                  [1, 3, 6, 8, 10].includes(pitch % 12) ? "black" : "white"
                }
                style={{ height: row }}
                onPointerDown={() =>
                  void engine.preview(track.instrument, pitch, 0.35)
                }
                title={`Play ${noteName(pitch)}`}
              >
                {noteName(pitch)}
              </button>
            ))}
          </div>
          <div
            className="note-grid"
            style={{
              width,
              height: pitches.length * row,
              backgroundSize: `${px * grid}px ${row}px, ${px * 4}px 100%`,
            }}
            onClick={draw}
          >
            {pitches.map((pitch, i) => (
              <div
                key={pitch}
                className={`scale-row ${(scales[project.scale] || scales.Minor).includes((((pitch - project.key) % 12) + 12) % 12) ? "in-scale" : ""} ${pitch % 12 === project.key ? "root-note" : ""}`}
                style={{ top: i * row, height: row }}
              />
            ))}
            {pattern.notes
              .filter(
                (no) => no.pitch <= top && no.pitch > top - pitches.length,
              )
              .map((no) => (
                <div
                  key={no.id}
                  className={`midi-note ${selectedNote === no.id ? "selected" : ""}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${noteName(no.pitch)} note at beat ${no.start + 1}`}
                  style={
                    {
                      left: no.start * px,
                      top: (top - no.pitch) * row + 1,
                      width: Math.max(5, no.length * px - 2),
                      height: row - 2,
                      "--track": track.color,
                      opacity: 0.55 + no.velocity * 0.45,
                    } as React.CSSProperties
                  }
                  onPointerDown={(e) => drag(e, no)}
                  onClick={(e) => e.stopPropagation()}
                  onFocus={() => setSelectedNote(no.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    change((notes) => {
                      const i = notes.findIndex((n) => n.id === no.id);
                      notes.splice(i, 1);
                    });
                  }}
                >
                  <span>{no.length > 0.45 ? noteName(no.pitch) : ""}</span>
                  <i onPointerDown={(e) => drag(e, no, true)} />
                </div>
              ))}
            <div
              className="piano-playhead"
              style={{
                left:
                  Math.max(
                    0,
                    (position - (clip?.start || 0)) % pattern.length,
                  ) * px,
              }}
            />
          </div>
        </div>
      </div>
      <div className="velocity-editor">
        <label>VELOCITY</label>
        <div className="velocity-viewport">
          <div
            className="velocity-bars"
            style={{ width, transform: `translateX(-${scrollX}px)` }}
          >
            {pattern.notes.map((no) => (
              <div
                key={no.id}
                className={selectedNote === no.id ? "selected" : ""}
                style={
                  {
                    left: no.start * px,
                    height: no.velocity * 38,
                    "--track": track.color,
                  } as React.CSSProperties
                }
                onPointerDown={(e) => {
                  setSelectedNote(no.id);
                  const y = e.clientY;
                  let velocity = no.velocity;
                  const move = (event: PointerEvent) => {
                    velocity = Math.max(
                      0.05,
                      Math.min(1, no.velocity + (y - event.clientY) / 45),
                    );
                    (e.target as HTMLElement).style.height =
                      `${velocity * 38}px`;
                  };
                  const end = () => {
                    window.removeEventListener("pointermove", move);
                    change((notes) => {
                      notes.find((n) => n.id === no.id)!.velocity = velocity;
                    });
                  };
                  window.addEventListener("pointermove", move);
                  window.addEventListener("pointerup", end, { once: true });
                }}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="note-properties">
        {selected ? (
          <>
            <strong>{noteName(selected.pitch)}</strong>
            <label>
              Length{" "}
              <input
                aria-label="Selected note length"
                type="number"
                min=".125"
                max="16"
                step=".125"
                value={+selected.length.toFixed(3)}
                onChange={(e) =>
                  patchNote((n) => {
                    n.length = Math.max(0.125, +e.target.value);
                  })
                }
              />
            </label>
            <label>
              Velocity{" "}
              <input
                aria-label="Selected note velocity"
                type="number"
                min="1"
                max="100"
                value={Math.round(selected.velocity * 100)}
                onChange={(e) =>
                  patchNote((n) => {
                    n.velocity = Math.max(
                      0.01,
                      Math.min(1, +e.target.value / 100),
                    );
                  })
                }
              />
            </label>
            <label>
              Chance{" "}
              <input
                aria-label="Selected note probability"
                type="number"
                min="0"
                max="100"
                value={Math.round(selected.probability * 100)}
                onChange={(e) =>
                  patchNote((n) => {
                    n.probability = Math.max(
                      0,
                      Math.min(1, +e.target.value / 100),
                    );
                  })
                }
              />
              %
            </label>
            <IconButton
              label="Duplicate selected note"
              onClick={() =>
                change((notes) =>
                  notes.push({
                    ...selected,
                    id: uid(),
                    start: Math.min(
                      pattern.length - selected.length,
                      selected.start + selected.length,
                    ),
                  }),
                )
              }
            >
              <Copy size={13} />
            </IconButton>
            <IconButton
              label="Delete selected note"
              onClick={() =>
                change((notes) =>
                  notes.splice(
                    notes.findIndex((n) => n.id === selected.id),
                    1,
                  ),
                )
              }
            >
              <Trash2 size={13} />
            </IconButton>
          </>
        ) : (
          <span>
            Click the grid to draw notes · Drag to move · Drag the right edge to
            resize · Right-click to delete
          </span>
        )}
        <span className="note-count">{pattern.notes.length} notes</span>
      </div>
    </div>
  );
}
