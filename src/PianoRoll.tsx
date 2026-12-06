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
import {
  chordNotes,
  chordPitches,
  chordPlacement,
  patternPosition,
  quantizeNotes,
} from "./piano";
import "./PianoRoll.css";
import { keyboardPitch, pianoKeys } from "./pianoKeyboard";
import { usePianoKeyboard } from "./usePianoKeyboard";

type PianoProps = EditorProps & { keyboardEnabled?: boolean };

export default function PianoRoll(props: PianoProps) {
  return (
    <PatternEditor key={`${props.track.id}-${props.pattern.id}`} {...props} />
  );
}

function PatternEditor({
  project,
  track,
  pattern,
  edit,
  selectedNote,
  setSelectedNote,
  position,
  clip,
  notify,
  keyboardEnabled = true,
}: PianoProps) {
  const [grid, setGrid] = useState(0.25),
    [locked, setLocked] = useState(true),
    [tool, setTool] = useState("draw"),
    [scrollX, setScrollX] = useState(0),
    [octave, setOctave] = useState(0),
    [degree, setDegree] = useState(0),
    [seventh, setSeventh] = useState(false),
    [inversion, setInversion] = useState(0),
    [chordBeat, setChordBeat] = useState(1),
    [chordLength, setChordLength] = useState(4),
    [anchor] = useState(() =>
      Math.min(
        114,
        Math.ceil(
          Math.max(60, ...pattern.notes.map((note) => note.pitch)) / 12,
        ) *
          12 +
          6,
      ),
    );
  const keyboard = usePianoKeyboard({
    track,
    root: project.key,
    scale: project.scale,
    locked,
    enabled: keyboardEnabled,
    master: project.master,
    notify,
  });
  const keyLabels = new Map<number, string[]>();
  for (const [code, label] of pianoKeys) {
    const raw = keyboardPitch(code, keyboard.octave)!;
    const pitch = locked ? nearestScale(raw, project.key, project.scale) : raw;
    keyLabels.set(pitch, [...(keyLabels.get(pitch) || []), label]);
  }
  const scroll = useRef<HTMLDivElement>(null),
    px = 50,
    row = 18;
  const top = Math.max(47, Math.min(127, anchor + octave * 12)),
    pitches = Array.from({ length: 48 }, (_, i) => top - i),
    width = Math.max(16, pattern.length) * px;
  const playhead = patternPosition(position, pattern.length, clip);
  const placement = chordPlacement(
    chordBeat,
    chordLength,
    grid,
    pattern.length,
  );
  const chord = chordPitches(
    project.key,
    project.scale,
    degree % (scales[project.scale] || scales.Minor).length,
    seventh,
    inversion,
  );
  const velocityGroups = new Map<number, Note[]>();
  for (const note of pattern.notes) {
    const group = velocityGroups.get(note.start) || [];
    group.push(note);
    velocityGroups.set(note.start, group);
  }
  for (const group of velocityGroups.values())
    group.sort((a, b) => a.pitch - b.pitch);
  // A stacked chord at the last tick needs enough scrollable tail for every
  // voice's handle. Share this extent with the pitch/velocity scroll views.
  const contentWidth = Math.max(
    width,
    ...Array.from(
      velocityGroups,
      ([start, notes]) => start * px + notes.length * 7,
    ),
  );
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
    if (start >= pattern.length) return;
    const no = n(
      pitch,
      start,
      Math.min(pattern.length - start, grid === 0.25 ? 0.5 : grid),
      0.75,
    );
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
            no.length = Math.min(
              pattern.length - no.start,
              Math.max(grid, no.length + dx),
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
            <option value="1">1/4 note</option>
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
              change((notes) => quantizeNotes(notes, grid, pattern.length))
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
            {[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((o) => (
              <option key={o} value={o}>
                {o > 0 ? "+" : ""}
                {o} oct
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="keyboard-toolbar" aria-label="Computer piano keyboard">
        <strong>Computer keys</strong>
        <span className="keyboard-legend" aria-label="Piano key mapping">
          {pianoKeys.map(([code, label]) => {
            const raw = keyboardPitch(code, keyboard.octave)!;
            const pitch = locked
              ? nearestScale(raw, project.key, project.scale)
              : raw;
            return (
              <kbd
                key={code}
                className={
                  keyboard.pressedCodes.includes(code) ? "pressed" : ""
                }
                title={`${label}: ${noteName(pitch)}`}
              >
                {label}
              </kbd>
            );
          })}
        </span>
        <span className="keyboard-octave">
          <button
            aria-label="Lower computer keyboard octave"
            disabled={keyboard.octave === 0}
            onClick={() => keyboard.setOctave((o) => Math.max(0, o - 1))}
          >
            −
          </button>
          <span>Octave {keyboard.octave}</span>
          <button
            aria-label="Raise computer keyboard octave"
            disabled={keyboard.octave === 8}
            onClick={() => keyboard.setOctave((o) => Math.min(8, o + 1))}
          >
            +
          </button>
        </span>
        <span>
          Z / X octave · Hold to play · Audition only
          {locked ? " · Scale lock on" : ""}
        </span>
      </div>
      <div className="chord-toolbar">
        <strong>Chord help</strong>
        <select
          aria-label="Chord degree"
          value={degree % (scales[project.scale] || scales.Minor).length}
          onChange={(e) => setDegree(+e.target.value)}
        >
          {(scales[project.scale] || scales.Minor).map((_, i) => (
            <option key={i} value={i}>
              {i + 1} ·{" "}
              {noteName(chordPitches(project.key, project.scale, i)[0]).replace(
                /\d+$/,
                "",
              )}
            </option>
          ))}
        </select>
        <select
          aria-label="Chord voicing"
          value={inversion}
          onChange={(e) => setInversion(+e.target.value)}
        >
          <option value={0}>Root position</option>
          <option value={1}>1st inversion</option>
          <option value={2}>2nd inversion</option>
        </select>
        <label>
          <input
            type="checkbox"
            checked={seventh}
            onChange={(e) => setSeventh(e.target.checked)}
          />
          7th
        </label>
        <label>
          Beat{" "}
          <input
            aria-label="Chord start beat"
            type="number"
            min={1}
            max={pattern.length + 1}
            step={grid}
            value={chordBeat}
            onChange={(e) => {
              const value = e.target.valueAsNumber;
              if (Number.isFinite(value))
                setChordBeat(Math.max(1, Math.min(pattern.length + 1, value)));
            }}
          />
        </label>
        <label>
          Length{" "}
          <input
            aria-label="Chord length in beats"
            type="number"
            min={grid}
            max={pattern.length}
            step={grid}
            value={chordLength}
            onChange={(e) => {
              const value = e.target.valueAsNumber;
              if (Number.isFinite(value))
                setChordLength(Math.max(grid, Math.min(pattern.length, value)));
            }}
          />
        </label>
        <button
          className="text-tool"
          disabled={!placement}
          title={
            placement
              ? chord.map(noteName).join(" · ")
              : "Pattern full — choose an earlier beat"
          }
          onClick={() => {
            if (!placement) return;
            const added = chordNotes(chord, placement.start, placement.length);
            change((notes) => notes.push(...added));
            setSelectedNote(added[0].id);
            setChordBeat(placement.nextBeat);
          }}
        >
          <Plus size={12} />
          Chord
        </button>
      </div>
      <div
        className="piano-scroll"
        ref={scroll}
        onScroll={(e) => setScrollX(e.currentTarget.scrollLeft)}
      >
        <div
          className="piano-surface"
          style={{
            width: contentWidth + 56,
            height: row * pitches.length + 22,
          }}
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
                className={`${[1, 3, 6, 8, 10].includes(pitch % 12) ? "black" : "white"} ${keyboard.pressed.includes(pitch) ? "key-pressed" : ""}`}
                style={{ height: row }}
                onPointerDown={() =>
                  void engine.preview(track.instrument, pitch, 0.35)
                }
                title={`Play ${noteName(pitch)}${keyLabels.has(pitch) ? ` (${keyLabels.get(pitch)!.join(" / ")})` : ""}`}
              >
                {noteName(pitch)}
                {keyLabels.has(pitch) && (
                  <small>{keyLabels.get(pitch)!.join("/")}</small>
                )}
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
            {playhead !== null && (
              <div
                className="piano-playhead"
                style={{
                  left: playhead * px,
                }}
              />
            )}
          </div>
        </div>
      </div>
      <div className="velocity-editor">
        <label>VELOCITY</label>
        <div className="velocity-viewport">
          <div
            className="velocity-bars"
            style={{
              width: contentWidth,
              transform: `translateX(-${scrollX}px)`,
            }}
          >
            {pattern.notes.map((no) => (
              <div
                key={no.id}
                role="slider"
                tabIndex={0}
                aria-label={`${noteName(no.pitch)} velocity at beat ${no.start + 1}`}
                aria-valuemin={1}
                aria-valuemax={100}
                aria-valuenow={Math.round(no.velocity * 100)}
                title={`${noteName(no.pitch)} · ${Math.round(no.velocity * 100)}%`}
                className={selectedNote === no.id ? "selected" : ""}
                style={
                  {
                    left:
                      no.start * px +
                      velocityGroups.get(no.start)!.indexOf(no) * 7,
                    height: no.velocity * 38,
                    zIndex: selectedNote === no.id ? 2 : 1,
                    "--track": track.color,
                  } as React.CSSProperties
                }
                onFocus={() => setSelectedNote(no.id)}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                  e.preventDefault();
                  change((notes) => {
                    const note = notes.find((n) => n.id === no.id);
                    if (note)
                      note.velocity = Math.max(
                        0.01,
                        Math.min(
                          1,
                          note.velocity + (e.key === "ArrowUp" ? 0.01 : -0.01),
                        ),
                      );
                  });
                }}
                onPointerDown={(e) => {
                  setSelectedNote(no.id);
                  const bar = e.currentTarget;
                  const y = e.clientY;
                  let velocity = no.velocity;
                  const move = (event: PointerEvent) => {
                    velocity = Math.max(
                      0.05,
                      Math.min(1, no.velocity + (y - event.clientY) / 45),
                    );
                    bar.style.height = `${velocity * 38}px`;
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
                max={pattern.length - selected.start}
                step=".125"
                value={+selected.length.toFixed(3)}
                onChange={(e) =>
                  Number.isFinite(e.target.valueAsNumber) &&
                  patchNote((n) => {
                    n.length = Math.max(
                      0.001,
                      Math.min(
                        pattern.length - n.start,
                        Math.max(0.125, e.target.valueAsNumber),
                      ),
                    );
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
                  Number.isFinite(e.target.valueAsNumber) &&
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
                  Number.isFinite(e.target.valueAsNumber) &&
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
