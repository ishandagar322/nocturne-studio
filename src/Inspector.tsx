import {
  ChevronDown,
  Copy,
  Plus,
  Trash2,
  RotateCcw,
  AudioLines,
} from "lucide-react";
import type { Edit } from "./editor-types";
import { colors, effects, instrumentName, uid } from "./model";
import type { Clip, Project, Track } from "./model";
import { audioAssets } from "./audio";
import { transformAudio } from "./pitch";
import { IconButton, Slider, Waveform } from "./ui";
import { compTake, vocalRegion } from "./vocals";
export default function Inspector({
  project,
  track,
  clip,
  edit,
  action,
  notify,
  showInstrument,
}: {
  project: Project;
  track: Track;
  clip?: Clip;
  edit: Edit;
  action: (s: string) => void;
  notify: (s: string) => void;
  showInstrument: () => void;
}) {
  const patch = (fn: (t: Track) => void) =>
    edit((p) => {
      const t = p.tracks.find((x) => x.id === track.id);
      if (t) fn(t);
    });
  const patchClip = (fn: (c: Clip) => void) =>
    patch((t) => {
      const c = t.clips.find((c) => c.id === clip?.id);
      if (c) fn(c);
    });
  return (
    <aside className="inspector">
      <div className="inspector-heading">
        INSPECTOR
        <ChevronDown size={14} />
      </div>
      <div className="inspector-track-title">
        <span style={{ background: track.color }} />
        <input
          aria-label="Track name"
          value={track.name}
          onChange={(e) =>
            patch((t) => {
              t.name = e.target.value;
            })
          }
        />
      </div>
      <div className="color-choices">
        {colors.map((c) => (
          <button
            key={c}
            aria-label={`Set track color ${c}`}
            style={{ background: c }}
            className={track.color === c ? "selected" : ""}
            onClick={() =>
              patch((t) => {
                t.color = c;
              })
            }
          />
        ))}
      </div>
      <button className="instrument-selector" onClick={showInstrument}>
        <AudioLines size={17} />
        <div>
          <span>INSTRUMENT</span>
          <strong>{instrumentName(track.instrument)}</strong>
        </div>
        <ChevronDown size={13} />
      </button>
      <div className="inspector-section">
        <Slider
          label="Track volume"
          value={track.volume}
          max={1.2}
          display={`${track.volume > 0 ? (20 * Math.log10(track.volume)).toFixed(1) : "−∞"} dB`}
          onChange={(v) =>
            patch((t) => {
              t.volume = v;
            })
          }
        />
        <Slider
          label="Track pan"
          value={track.pan}
          min={-1}
          max={1}
          display={
            Math.abs(track.pan) < 0.02
              ? "Center"
              : `${Math.abs(Math.round(track.pan * 100))}${track.pan < 0 ? "L" : "R"}`
          }
          onChange={(v) =>
            patch((t) => {
              t.pan = v;
            })
          }
        />
        <label className="field-label">
          Track group
          <input
            aria-label="Track group"
            value={track.group}
            placeholder="Ungrouped"
            onChange={(e) =>
              patch((t) => {
                t.group = e.target.value;
              })
            }
          />
        </label>
      </div>
      <div className="inspector-section">
        <div className="section-label">
          INSERT EFFECTS{" "}
          <IconButton
            label="Add reverb insert"
            onClick={() =>
              patch((t) => {
                if (t.effects.length < 16)
                  t.effects.push({
                    id: uid(),
                    type: "Reverb",
                    amount: 0.25,
                    enabled: true,
                  });
              })
            }
          >
            <Plus size={13} />
          </IconButton>
        </div>
        {track.effects.map((e, i) => (
          <div className="compact-effect" key={e.id}>
            <button
              className={`effect-led ${e.enabled ? "on" : ""}`}
              aria-label={`Bypass ${e.type}`}
              onClick={() =>
                patch((t) => {
                  t.effects[i].enabled = !e.enabled;
                })
              }
            />
            <select
              aria-label={`Insert ${i + 1} type`}
              value={e.type}
              onChange={(ev) =>
                patch((t) => {
                  t.effects[i].type = ev.target.value;
                })
              }
            >
              {effects.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
            <input
              aria-label={`${e.type} mix`}
              type="range"
              min="0"
              max="1"
              step=".01"
              value={e.amount}
              onChange={(ev) =>
                patch((t) => {
                  t.effects[i].amount = +ev.target.value;
                })
              }
            />
          </div>
        ))}
        {!track.effects.length && (
          <div className="inspector-hint">
            No effects. Keep it clean, or add color.
          </div>
        )}
      </div>
      {clip && (
        <div className="inspector-section clip-inspector">
          <div className="section-label">
            SELECTED CLIP <span>{clip.audio ? "AUDIO" : "MIDI"}</span>
          </div>
          <input
            aria-label="Clip name"
            className="clip-name-input"
            value={clip.name}
            onChange={(e) =>
              patchClip((c) => {
                c.name = e.target.value;
              })
            }
          />
          {clip.audio && (
            <Waveform
              values={audioAssets.get(clip.audio)?.getChannelData(0)}
              color={track.color}
            />
          )}
          <div className="two-fields">
            <label>
              Start beat
              <input
                aria-label="Clip start beat"
                type="number"
                min="0"
                max="1024"
                step=".25"
                value={clip.start}
                onChange={(e) =>
                  patchClip((c) => {
                    c.start = Math.max(0, +e.target.value);
                  })
                }
              />
            </label>
            <label>
              Length
              <input
                aria-label="Clip length"
                type="number"
                min=".25"
                max="1024"
                step=".25"
                value={clip.length}
                onChange={(e) =>
                  patchClip((c) => {
                    c.length = Math.max(0.25, +e.target.value);
                  })
                }
              />
            </label>
          </div>
          <Slider
            label="Clip transpose"
            value={clip.pitch}
            min={-24}
            max={24}
            step={1}
            display={`${clip.pitch > 0 ? "+" : ""}${clip.pitch} st`}
            onChange={(v) =>
              patchClip((c) => {
                c.pitch = v;
              })
            }
          />
          {clip.audio && (
            <>
              <Slider
                label="Speed / tape pitch"
                value={clip.speed}
                min={0.25}
                max={2}
                step={0.05}
                display={`${clip.speed.toFixed(2)}×`}
                onChange={(v) =>
                  patchClip((c) => {
                    c.speed = v;
                  })
                }
              />
              <Slider
                label="Audio fade in / out"
                value={clip.fade}
                min={0}
                max={1}
                step={0.01}
                display={`${Math.round(clip.fade * 1000)} ms`}
                onChange={(v) =>
                  patchClip((c) => {
                    c.fade = v;
                  })
                }
              />
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={clip.reverse || false}
                  onChange={(e) =>
                    patchClip((c) => {
                      c.reverse = e.target.checked;
                    })
                  }
                />
                Reverse audio
              </label>
              <button
                className="small-button full"
                onClick={() => {
                  const buf = audioAssets.get(clip.audio!);
                  if (buf) {
                    const region = vocalRegion(
                        buf,
                        { ...clip, pitch: 0 },
                        project.bpm,
                      ),
                      result = transformAudio(region, 1, clip.pitch),
                      id = uid();
                    audioAssets.set(id, result);
                    patchClip((c) => {
                      c.audio = id;
                      c.speed = 1;
                      c.pitch = 0;
                      c.offset = 0;
                      c.reverse = false;
                      c.name += " · stretched";
                    });
                    notify(
                      "Speed baked without tape-pitch change. Original preserved via Undo.",
                    );
                  }
                }}
              >
                Time-stretch at current speed
              </button>
            </>
          )}
          <div className="clip-actions">
            <button onClick={() => action("duplicate")}>
              <Copy size={12} />
              Duplicate
            </button>
            <IconButton
              label="Reset clip pitch and speed"
              onClick={() =>
                patchClip((c) => {
                  c.pitch = 0;
                  c.speed = 1;
                  c.reverse = false;
                })
              }
            >
              <RotateCcw size={12} />
            </IconButton>
            <IconButton label="Delete clip" onClick={() => action("delete")}>
              <Trash2 size={12} />
            </IconButton>
          </div>
        </div>
      )}
      {!!track.takes?.length && (
        <div className="inspector-section vocal-takes">
          <div className="section-label">
            VOCAL TAKES <span>{track.takes.length}</span>
          </div>
          <p className="inspector-hint">
            Split or trim a phrase, select it, then choose its take. Originals
            stay saved.
          </p>
          {track.takes.map((take) => {
            const start = clip?.start ?? take.start,
              end = clip ? clip.start + clip.length : take.start + take.length,
              covers =
                start >= take.start - 0.001 &&
                end <= take.start + take.length + 0.001;
            return (
              <div key={take.id} className="take-choice">
                <strong>{take.name}</strong>
                <button
                  className="small-button full"
                  disabled={!covers}
                  onClick={() => {
                    patch((t) => {
                      compTake(t, take, start, end);
                    });
                    notify(
                      `${take.name} used for the selected phrase. Undo restores the comp.`,
                    );
                  }}
                >
                  Use {take.name} for selected phrase
                </button>
                <button
                  className="small-button full"
                  onClick={() => {
                    patch((t) => {
                      compTake(t, take, take.start, take.start + take.length);
                    });
                    notify(`${take.name} restored to the comp.`);
                  }}
                >
                  Use full {take.name}
                </button>
              </div>
            );
          })}
        </div>
      )}
      <div className="inspector-section">
        <div className="section-label">AUTOMATION</div>
        <select
          className="full"
          aria-label="Automation parameter"
          value={track.automation?.parameter || "volume"}
          onChange={(e) =>
            patch((t) => {
              t.automation = {
                parameter: e.target.value as "volume" | "pan" | "cutoff",
                points: t.automation?.points || [],
              };
            })
          }
        >
          <option value="volume">Volume</option>
          <option value="pan">Pan</option>
          <option value="cutoff">Filter cutoff</option>
        </select>
        <span className="inspector-hint">
          Enable automation above the timeline. Click to add breakpoints.
        </span>
      </div>
      <div className="inspector-section">
        <div className="section-label">LOOP REGION</div>
        <div className="two-fields">
          <label>
            From bar
            <input
              aria-label="Loop start bar"
              type="number"
              min="1"
              max={Math.floor(project.loopEnd / project.beatsPerBar)}
              value={project.loopStart / project.beatsPerBar + 1}
              onChange={(e) =>
                edit((p) => {
                  p.loopStart = Math.max(
                    0,
                    Math.min(
                      p.loopEnd - 1,
                      (+e.target.value - 1) * p.beatsPerBar,
                    ),
                  );
                })
              }
            />
          </label>
          <label>
            To bar
            <input
              aria-label="Loop end bar"
              type="number"
              min={Math.floor(project.loopStart / project.beatsPerBar) + 2}
              max={project.bars + 1}
              value={project.loopEnd / project.beatsPerBar + 1}
              onChange={(e) =>
                edit((p) => {
                  p.loopEnd = Math.min(
                    p.bars * p.beatsPerBar,
                    Math.max(
                      p.loopStart + 1,
                      (+e.target.value - 1) * p.beatsPerBar,
                    ),
                  );
                })
              }
            />
          </label>
        </div>
      </div>
      <div className="inspector-section">
        <button
          className="small-button full"
          disabled={project.tracks.length <= 1}
          onClick={() =>
            edit((p) => {
              p.tracks = p.tracks.filter((t) => t.id !== track.id);
            })
          }
        >
          <Trash2 size={11} /> Delete track
        </button>
      </div>
    </aside>
  );
}
