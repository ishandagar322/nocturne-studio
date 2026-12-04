import { useMemo, useState } from "react";
import { AudioLines, Plus, Power, Trash2 } from "lucide-react";
import { engine, synthBuffer } from "./audio";
import type { EditorProps } from "./editor-types";
import { effects, instrumentName, instruments, uid } from "./model";
import { IconButton, Slider } from "./ui";
import Sampler from "./Sampler";
export default function Instrument(props: EditorProps) {
  const { track, edit } = props;
  const [effectType, setEffectType] = useState("Reverb");
  const waveform = useMemo(() => {
    const ctx = new OfflineAudioContext(1, 1, 8000);
    const data = synthBuffer(
      ctx,
      track.instrument,
      60 + track.detune / 100,
      0.5,
      track.variant ?? 0,
    ).getChannelData(0);
    return Array.from(
      { length: 700 },
      (_, i) => `${i},${35 + (data[i + 200] || 0) * 60}`,
    ).join(" L ");
  }, [track.instrument, track.detune, track.variant]);
  const patch = (fn: (t: typeof track) => void) =>
    edit((p) => {
      const t = p.tracks.find((x) => x.id === track.id);
      if (t) fn(t);
    });
  return (
    <div className="instrument-panel">
      <div className="synth-main">
        <div className="synth-heading">
          <div className="synth-emblem">
            <AudioLines size={25} />
          </div>
          <div>
            <span>NOCTURNE INSTRUMENTS</span>
            <h3>{instrumentName(track.instrument)}</h3>
            <select
              aria-label="Instrument preset"
              value={track.instrument}
              onChange={(e) =>
                patch((t) => {
                  t.instrument = e.target.value;
                  t.variant = 0;
                  t.sample = undefined;
                })
              }
            >
              {instruments.map(([, id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          </div>
          <span className="synth-poly">
            POLYPHONIC
            <br />
            <b>WEB AUDIO</b>
          </span>
        </div>
        <div className="oscilloscope">
          <svg viewBox="0 0 700 70" preserveAspectRatio="none">
            <path
              d={`M ${waveform}`}
              fill="none"
              stroke={track.color}
              strokeWidth="1.5"
            />
          </svg>
          <span>SOURCE WAVEFORM</span>
        </div>
        <div className="synth-controls">
          <Slider
            label="Attack"
            value={track.attack}
            min={0.001}
            max={1.5}
            step={0.001}
            display={`${(track.attack * 1000).toFixed(0)} ms`}
            onChange={(v) =>
              patch((t) => {
                t.attack = v;
              })
            }
          />
          <Slider
            label="Release"
            value={track.release}
            min={0.01}
            max={2}
            step={0.01}
            display={`${track.release.toFixed(2)} s`}
            onChange={(v) =>
              patch((t) => {
                t.release = v;
              })
            }
          />
          <Slider
            label="Decay"
            value={track.decay ?? 0.15}
            min={0.01}
            max={1.5}
            step={0.01}
            display={`${(track.decay ?? 0.15).toFixed(2)} s`}
            onChange={(v) =>
              patch((t) => {
                t.decay = v;
              })
            }
          />
          <Slider
            label="Sustain"
            value={track.sustain ?? 1}
            onChange={(v) =>
              patch((t) => {
                t.sustain = v;
              })
            }
          />
          <Slider
            label="Filter cutoff"
            value={track.cutoff}
            min={100}
            max={20000}
            step={20}
            display={`${(track.cutoff / 1000).toFixed(1)} kHz`}
            onChange={(v) =>
              patch((t) => {
                t.cutoff = v;
              })
            }
          />
          <Slider
            label="Fine tune"
            value={track.detune}
            min={-100}
            max={100}
            step={1}
            display={`${track.detune} ct`}
            onChange={(v) =>
              patch((t) => {
                t.detune = v;
              })
            }
          />
        </div>
        <div className="audition-keys">
          {Array.from({ length: 24 }, (_, i) => (
            <button
              key={i}
              aria-label={`Audition note ${48 + i}`}
              className={[1, 3, 6, 8, 10].includes(i % 12) ? "black" : ""}
              onPointerDown={() => void engine.previewTrack(track, 48 + i, 0.5)}
            >
              {i % 12 === 0 ? `C${3 + i / 12}` : ""}
            </button>
          ))}
        </div>
        <Sampler {...props} />
      </div>
      <div className="effects-chain">
        <header>
          <h4>Effect chain</h4>
          <span>{track.effects.length} inserts</span>
        </header>
        <div className="effect-add">
          <select
            aria-label="Effect type"
            value={effectType}
            onChange={(e) => setEffectType(e.target.value)}
          >
            {effects.map((e) => (
              <option key={e}>{e}</option>
            ))}
          </select>
          <IconButton
            label="Add effect"
            disabled={track.effects.length >= 16}
            onClick={() =>
              patch((t) =>
                t.effects.push({
                  id: uid(),
                  type: effectType,
                  amount: effectType === "EQ" ? 0.5 : 0.3,
                  enabled: true,
                }),
              )
            }
          >
            <Plus size={16} />
          </IconButton>
        </div>
        <div className="effect-list">
          {track.effects.map((effect, index) => (
            <div
              key={effect.id}
              className={`effect-card ${!effect.enabled ? "bypassed" : ""}`}
            >
              <div>
                <IconButton
                  label={`Toggle ${effect.type}`}
                  active={effect.enabled}
                  onClick={() =>
                    patch((t) => {
                      t.effects[index].enabled = !effect.enabled;
                    })
                  }
                >
                  <Power size={12} />
                </IconButton>
                <strong>{effect.type}</strong>
                <small>{String(index + 1).padStart(2, "0")}</small>
                <IconButton
                  label={`Remove ${effect.type}`}
                  onClick={() =>
                    patch((t) => {
                      t.effects.splice(index, 1);
                    })
                  }
                >
                  <Trash2 size={12} />
                </IconButton>
              </div>
              <Slider
                label={
                  effect.type === "EQ"
                    ? "Low shelf"
                    : effect.type === "Filter"
                      ? "Darken"
                      : effect.type === "Compressor"
                        ? "Compression"
                        : effect.type === "Noise gate"
                          ? "Threshold"
                          : "Amount"
                }
                value={effect.amount}
                onChange={(v) =>
                  patch((t) => {
                    t.effects[index].amount = v;
                  })
                }
              />
              {index > 0 && (
                <button
                  className="reorder-effect"
                  onClick={() =>
                    patch((t) => {
                      const [fx] = t.effects.splice(index, 1);
                      t.effects.splice(index - 1, 0, fx);
                    })
                  }
                >
                  Move up in chain ↑
                </button>
              )}
            </div>
          ))}
          {!track.effects.length && (
            <div className="empty-small">
              A clean signal.
              <br />
              Add an effect to shape your sound.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
