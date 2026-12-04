import { useState } from "react";
import {
  Plus,
  SlidersHorizontal,
  Volume2,
  Piano,
  AudioLines,
  ChevronDown,
  Magnet,
  ZoomIn,
  ZoomOut,
  Copy,
  Scissors,
  Trash2,
  CircleDot,
} from "lucide-react";
import { audioAssets, engine } from "./audio";
import type { Edit } from "./editor-types";
import type { Clip, Project, Track } from "./model";
import { instrumentName, uid } from "./model";
import { IconButton, Meter, Waveform } from "./ui";
import { clipRate } from "./vocals";
export default function Arrangement({
  project,
  edit,
  selectedTrack,
  selectedClip,
  select,
  position,
  seek,
  addTrack,
  addSound,
  onClipAction,
  auto,
  setAuto,
  repeatSection,
}: {
  project: Project;
  edit: Edit;
  selectedTrack: string;
  selectedClip: string;
  select: (t: string, c?: string) => void;
  position: number;
  seek: (beat: number) => void;
  addTrack: () => void;
  addSound: (sound: string, beat?: number, track?: string) => void;
  onClipAction: (action: string) => void;
  auto: boolean;
  setAuto: (b: boolean) => void;
  repeatSection: () => void;
}) {
  const [zoom, setZoom] = useState(16),
    [snap, setSnap] = useState(true),
    [height, setHeight] = useState(70);
  const grid = snap ? 1 : 0.125,
    width = project.bars * project.beatsPerBar * zoom;
  const snapBeat = (b: number) => Math.max(0, Math.round(b / grid) * grid);
  const patchTrack = (t: Track, fn: (track: Track) => void) =>
    edit((p) => {
      const tr = p.tracks.find((x) => x.id === t.id);
      if (tr) fn(tr);
    });
  const dragClip = (
    event: React.PointerEvent,
    track: Track,
    clip: Clip,
    resize: false | "left" | "right" = false,
  ) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    select(track.id, clip.id);
    const startX = event.clientX,
      element = (
        resize ? event.currentTarget.parentElement : event.currentTarget
      ) as HTMLElement;
    const originalLeft = clip.start * zoom,
      originalWidth = clip.length * zoom;
    let dx = 0;
    const leftTrim = () =>
      Math.max(
        -clip.offset / (clip.audio ? clipRate(clip) : 1),
        -clip.start,
        Math.min(clip.length - grid, snapBeat(clip.start + dx) - clip.start),
      );
    const move = (e: PointerEvent) => {
      dx = (e.clientX - startX) / zoom;
      if (resize === "left") {
        const delta = leftTrim();
        element.style.left = `${(clip.start + delta) * zoom}px`;
        element.style.width = `${(clip.length - delta) * zoom - 3}px`;
      } else if (resize)
        element.style.width = `${Math.max(grid, snapBeat(clip.length + dx)) * zoom - 3}px`;
      else element.style.left = `${snapBeat(clip.start + dx) * zoom}px`;
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      element.style.left = `${originalLeft}px`;
      element.style.width = `${originalWidth - 3}px`;
      if (Math.abs(dx) > 0.1)
        patchTrack(track, (t) => {
          const c = t.clips.find((x) => x.id === clip.id)!;
          if (resize === "left") {
            const delta = leftTrim();
            c.start += delta;
            c.length -= delta;
            c.offset += delta * (c.audio ? clipRate(c) : 1);
          } else if (resize)
            c.length = Math.max(grid, snapBeat(clip.length + dx));
          else
            c.start = Math.min(
              project.bars * project.beatsPerBar - c.length,
              snapBeat(clip.start + dx),
            );
        });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end, { once: true });
  };
  const automationClick = (
    e: React.MouseEvent<HTMLDivElement>,
    track: Track,
  ) => {
    if (e.target instanceof SVGCircleElement) return;
    const r = e.currentTarget.getBoundingClientRect(),
      beat = snapBeat((e.clientX - r.left) / zoom),
      value = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / height));
    patchTrack(track, (t) => {
      t.automation ||= { parameter: "volume", points: [] };
      t.automation.points = [
        ...t.automation.points.filter((p) => p.beat !== beat),
        { beat, value },
      ].sort((a, b) => a.beat - b.beat);
    });
  };
  return (
    <section className="arrangement">
      <div className="workspace-toolbar">
        <div className="workspace-title">
          <span className="tiny-label">01</span>
          <h2>Arrangement</h2>
          <span className="muted">{project.tracks.length} tracks</span>
        </div>
        <div className="toolbar-actions">
          <button
            className="small-button repeat-section-button"
            onClick={repeatSection}
          >
            <Copy size={14} /> Repeat section
          </button>
          <IconButton
            label="Duplicate selected clip (Ctrl+D)"
            onClick={() => onClipAction("duplicate")}
          >
            <Copy size={14} />
          </IconButton>
          <IconButton
            label="Split selected clip at playhead"
            onClick={() => onClipAction("split")}
          >
            <Scissors size={14} />
          </IconButton>
          <IconButton
            label="Delete selected clip"
            onClick={() => onClipAction("delete")}
          >
            <Trash2 size={14} />
          </IconButton>
          <span className="divider" />
          <IconButton
            label="Show automation lanes"
            active={auto}
            onClick={() => setAuto(!auto)}
          >
            <SlidersHorizontal size={14} />
          </IconButton>
          <IconButton
            label="Snap to beat"
            active={snap}
            onClick={() => setSnap(!snap)}
          >
            <Magnet size={14} />
          </IconButton>
          <span className="divider" />
          <IconButton
            label="Zoom out"
            onClick={() => setZoom(Math.max(5, zoom - 3))}
          >
            <ZoomOut size={15} />
          </IconButton>
          <input
            className="zoom-slider"
            aria-label="Timeline zoom"
            type="range"
            min="5"
            max="60"
            value={zoom}
            onChange={(e) => setZoom(+e.target.value)}
          />
          <IconButton
            label="Zoom in"
            onClick={() => setZoom(Math.min(60, zoom + 3))}
          >
            <ZoomIn size={15} />
          </IconButton>
          <button
            className="small-button track-height"
            title="Change track height"
            onClick={() =>
              setHeight(height === 70 ? 100 : height === 100 ? 52 : 70)
            }
          >
            ↕
          </button>
        </div>
      </div>
      <div className="arrangement-scroll">
        <div className="timeline-content" style={{ width: width + 207 }}>
          <div className="timeline-ruler">
            <div className="track-ruler-label">
              <span>TRACKS</span>
              <button title="Add track" onClick={addTrack}>
                <Plus size={14} />
              </button>
            </div>
            <div
              className="ruler-lane"
              style={{ width }}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                seek(snapBeat((e.clientX - r.left) / zoom));
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                const name = prompt("Section marker name");
                if (name) {
                  const r = e.currentTarget.getBoundingClientRect();
                  edit((p) => {
                    p.markers.push({
                      beat: snapBeat((e.clientX - r.left) / zoom),
                      name,
                    });
                  });
                }
              }}
            >
              <div
                className="loop-region"
                style={{
                  left: project.loopStart * zoom,
                  width: (project.loopEnd - project.loopStart) * zoom,
                }}
              />
              <div className="section-markers">
                {project.markers.map((m, i) => (
                  <span
                    key={i}
                    style={{ left: m.beat * zoom }}
                    title="Right-click timeline to add a section"
                  >
                    {m.name}
                  </span>
                ))}
              </div>
              <div className="bar-numbers">
                {Array.from({ length: project.bars }, (_, i) => (
                  <span
                    key={i}
                    style={{ left: i * project.beatsPerBar * zoom }}
                  >
                    {i + 1}
                    <i />
                  </span>
                ))}
              </div>
            </div>
          </div>
          {project.tracks.map((track, index) => (
            <div
              key={track.id}
              className={`track-row ${selectedTrack === track.id ? "selected" : ""}`}
              style={{ height, "--track": track.color } as React.CSSProperties}
            >
              <div className="track-header" onClick={() => select(track.id)}>
                <span className="track-number">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="track-icon">
                  {track.clips.some((c) => c.audio) ? (
                    <AudioLines size={17} />
                  ) : (
                    <Piano size={17} />
                  )}
                </div>
                <div className="track-info">
                  <strong>{track.name}</strong>
                  <span>
                    {track.group ? `${track.group} / ` : ""}
                    {instrumentName(track.instrument)}
                  </span>
                  <div className="track-buttons">
                    <button
                      title={`Mute ${track.name}`}
                      aria-label={`Mute ${track.name}`}
                      className={track.mute ? "mute-on" : ""}
                      onClick={(e) => {
                        e.stopPropagation();
                        patchTrack(track, (t) => {
                          t.mute = !t.mute;
                        });
                      }}
                    >
                      M
                    </button>
                    <button
                      title={`Solo ${track.name}`}
                      aria-label={`Solo ${track.name}`}
                      className={track.solo ? "solo-on" : ""}
                      onClick={(e) => {
                        e.stopPropagation();
                        patchTrack(track, (t) => {
                          t.solo = !t.solo;
                        });
                      }}
                    >
                      S
                    </button>
                    <Volume2 size={11} />
                    <input
                      title={`${track.name} volume`}
                      aria-label={`${track.name} volume`}
                      type="range"
                      min="0"
                      max="1"
                      step=".01"
                      value={track.volume}
                      onChange={(e) =>
                        patchTrack(track, (t) => {
                          t.volume = +e.target.value;
                        })
                      }
                    />
                  </div>
                </div>
                <Meter analyser={engine.channels.get(track.id)?.analyser} />
              </div>
              <div
                className={`clip-lane ${auto ? "automation-mode" : ""}`}
                style={{
                  width,
                  backgroundSize: `${zoom}px 100%, ${zoom * project.beatsPerBar}px 100%`,
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "copy";
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const sound = e.dataTransfer.getData(
                      "application/nocturne-sound",
                    ),
                    ins = e.dataTransfer.getData(
                      "application/nocturne-instrument",
                    );
                  const r = e.currentTarget.getBoundingClientRect();
                  if (sound)
                    addSound(
                      sound,
                      snapBeat((e.clientX - r.left) / zoom),
                      track.id,
                    );
                  if (ins)
                    patchTrack(track, (t) => {
                      t.instrument = ins;
                    });
                }}
                onClick={(e) => {
                  if (auto) automationClick(e, track);
                  else select(track.id);
                }}
                onDoubleClick={(e) => {
                  if (auto || e.target !== e.currentTarget) return;
                  const r = e.currentTarget.getBoundingClientRect(),
                    id = uid();
                  patchTrack(track, (t) =>
                    t.clips.push({
                      id,
                      name: t.patterns[0].name,
                      start: snapBeat((e.clientX - r.left) / zoom),
                      length: t.patterns[0].length,
                      offset: 0,
                      pattern: t.patterns[0].id,
                      pitch: 0,
                      speed: 1,
                      fade: 0.01,
                    }),
                  );
                  select(track.id, id);
                }}
              >
                {track.clips.map((clip) => {
                  const pat = track.patterns.find((p) => p.id === clip.pattern),
                    pitches = pat?.notes.map((n) => n.pitch) || [],
                    lo = Math.min(...pitches, 48),
                    hi = Math.max(...pitches, 72);
                  return (
                    <div
                      key={clip.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`${clip.name} clip at bar ${Math.floor(clip.start / project.beatsPerBar) + 1}`}
                      className={`clip ${selectedClip === clip.id ? "selected" : ""} ${clip.audio ? "audio-clip" : ""}`}
                      style={{
                        left: clip.start * zoom,
                        width: clip.length * zoom - 3,
                        opacity: track.mute ? 0.35 : auto ? 0.2 : 1,
                      }}
                      onPointerDown={(e) => !auto && dragClip(e, track, clip)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") select(track.id, clip.id);
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        select(track.id, clip.id);
                      }}
                    >
                      <div className="clip-title">
                        {clip.audio ? (
                          <AudioLines size={10} />
                        ) : (
                          <Piano size={10} />
                        )}
                        <span>{clip.name}</span>
                      </div>
                      {clip.audio ? (
                        <Waveform
                          values={audioAssets
                            .get(clip.audio)
                            ?.getChannelData(0)}
                        />
                      ) : (
                        <div className="clip-midi">
                          {pat &&
                            Array.from(
                              {
                                length: Math.min(
                                  32,
                                  Math.ceil(
                                    (clip.offset + clip.length) / pat.length,
                                  ),
                                ),
                              },
                              (_, repeat) =>
                                pat.notes.map((no) => ({
                                  ...no,
                                  start:
                                    no.start +
                                    repeat * pat.length -
                                    clip.offset,
                                  id: `${repeat}-${no.id}`,
                                })),
                            )
                              .flat()
                              .filter(
                                (no) => no.start >= 0 && no.start < clip.length,
                              )
                              .slice(0, 200)
                              .map((no) => (
                                <i
                                  key={no.id}
                                  style={{
                                    left: `${(no.start / clip.length) * 100}%`,
                                    width: `${Math.max(1, (Math.min(no.length, clip.length - no.start) / clip.length) * 100)}%`,
                                    top: `${(1 - (no.pitch - lo) / (hi - lo || 1)) * 75}%`,
                                    height: isFinite(hi) ? 2.2 : 2,
                                  }}
                                />
                              ))}
                        </div>
                      )}
                      <div
                        className="clip-trim-start"
                        title="Drag to trim clip start"
                        onPointerDown={(e) => dragClip(e, track, clip, "left")}
                      />
                      <div
                        className="clip-resize"
                        title="Drag to resize clip"
                        onPointerDown={(e) => dragClip(e, track, clip, "right")}
                      />
                    </div>
                  );
                })}
                {auto && (
                  <svg
                    className="automation-svg"
                    width={width}
                    height={height}
                    aria-label={`${track.name} automation`}
                  >
                    <polyline
                      fill="none"
                      stroke={track.color}
                      strokeWidth="2"
                      points={(track.automation?.points || [])
                        .map(
                          (p) => `${p.beat * zoom},${(1 - p.value) * height}`,
                        )
                        .join(" ")}
                    />
                    {track.automation?.points.map((p, i) => (
                      <circle
                        key={i}
                        cx={p.beat * zoom}
                        cy={(1 - p.value) * height}
                        r="5"
                        fill={track.color}
                        style={{ pointerEvents: "auto", cursor: "grab" }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          patchTrack(track, (t) => {
                            t.automation!.points.splice(i, 1);
                          });
                        }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const y = e.clientY,
                            x = e.clientX,
                            pointElement = e.currentTarget;
                          let beat = p.beat,
                            value = p.value;
                          const move = (event: PointerEvent) => {
                            beat = snapBeat(
                              p.beat + (event.clientX - x) / zoom,
                            );
                            value = Math.max(
                              0,
                              Math.min(
                                1,
                                p.value - (event.clientY - y) / height,
                              ),
                            );
                            pointElement.setAttribute("cx", `${beat * zoom}`);
                            pointElement.setAttribute(
                              "cy",
                              `${(1 - value) * height}`,
                            );
                          };
                          const end = () => {
                            window.removeEventListener("pointermove", move);
                            patchTrack(track, (t) => {
                              t.automation!.points[i] = { beat, value };
                              t.automation!.points.sort(
                                (a, b) => a.beat - b.beat,
                              );
                            });
                          };
                          window.addEventListener("pointermove", move);
                          window.addEventListener("pointerup", end, {
                            once: true,
                          });
                        }}
                      />
                    ))}
                  </svg>
                )}
              </div>
            </div>
          ))}
          <div className="empty-track-row">
            <button onClick={addTrack}>
              <Plus size={15} /> Add track <ChevronDown size={12} />
            </button>
            <span>
              Double-click a lane to add a pattern. Drag sounds from the
              library.
            </span>
          </div>
          <div className="playhead" style={{ left: 207 + position * zoom }}>
            <CircleDot size={10} />
            <i />
          </div>
        </div>
      </div>
      <div className="arrangement-status">
        <span>
          <span className="status-dot" /> {project.bars} bars <b>·</b>{" "}
          {project.beatsPerBar}/4 <b>·</b> {snap ? "Snap: 1 beat" : "Snap off"}
        </span>
        <span>
          {auto
            ? "Click to draw automation · Right-click a point to remove"
            : "Drag clips to move · Drag right edge to resize"}
        </span>
        <button
          onClick={() =>
            edit((p) => {
              p.bars = Math.min(256, p.bars + 16);
            })
          }
        >
          Extend song +16 bars
        </button>
      </div>
    </section>
  );
}
