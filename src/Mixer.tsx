import { Plus, Volume2 } from "lucide-react";
import { engine } from "./audio";
import type { Edit } from "./editor-types";
import { instrumentName } from "./model";
import type { Project } from "./model";
import { Meter } from "./ui";
export default function Mixer({
  project,
  edit,
  selected,
  select,
  addTrack,
}: {
  project: Project;
  edit: Edit;
  selected: string;
  select: (id: string) => void;
  addTrack: () => void;
}) {
  return (
    <div className="mixer">
      <div className="mixer-scroll">
        {Array.from(
          { length: Math.max(32, project.tracks.length) },
          (_, index) => {
            const t = project.tracks[index];
            return t ? (
              <div
                key={t.id}
                className={`mixer-strip ${t.id === selected ? "selected" : ""}`}
                style={{ "--track": t.color } as React.CSSProperties}
                onClick={() => select(t.id)}
              >
                <div className="channel-color" />
                <div className="channel-number">
                  {String(index + 1).padStart(2, "0")}
                </div>
                <strong title={t.name}>{t.name}</strong>
                <small>{instrumentName(t.instrument)}</small>
                <div className="insert-pills">
                  {t.effects
                    .filter((e) => e.enabled)
                    .slice(0, 2)
                    .map((e) => (
                      <span key={e.id}>{e.type}</span>
                    ))}
                  {!t.effects.length && (
                    <span className="muted">No inserts</span>
                  )}
                </div>
                <label className="pan-control">
                  PAN
                  <input
                    aria-label={`${t.name} pan`}
                    type="range"
                    min="-1"
                    max="1"
                    step=".01"
                    value={t.pan}
                    onChange={(e) =>
                      edit((p) => {
                        p.tracks[index].pan = +e.target.value;
                      })
                    }
                  />
                </label>
                <label className="pan-control">
                  SEND
                  <input
                    aria-label={`${t.name} reverb send`}
                    type="range"
                    min="0"
                    max="1"
                    step=".01"
                    value={t.send ?? 0}
                    onChange={(e) =>
                      edit((p) => {
                        p.tracks[index].send = +e.target.value;
                      })
                    }
                  />
                </label>
                <div className="fader-area">
                  <div className="db-scale">
                    <span>+0</span>
                    <span>−12</span>
                    <span>−24</span>
                    <span>−∞</span>
                  </div>
                  <input
                    className="vertical-fader"
                    aria-label={`${t.name} channel fader`}
                    type="range"
                    min="0"
                    max="1.2"
                    step=".01"
                    value={t.volume}
                    onChange={(e) =>
                      edit((p) => {
                        p.tracks[index].volume = +e.target.value;
                      })
                    }
                  />
                  <Meter analyser={engine.channels.get(t.id)?.analyser} />
                </div>
                <b className="channel-db">
                  {t.volume > 0.001
                    ? (20 * Math.log10(t.volume)).toFixed(1)
                    : "−∞"}{" "}
                  <small>dB</small>
                </b>
                <div className="channel-ms">
                  <button
                    className={t.mute ? "mute-on" : ""}
                    onClick={(e) => {
                      e.stopPropagation();
                      edit((p) => {
                        p.tracks[index].mute = !t.mute;
                      });
                    }}
                    aria-label={`Mixer mute ${t.name}`}
                  >
                    M
                  </button>
                  <button
                    className={t.solo ? "solo-on" : ""}
                    onClick={(e) => {
                      e.stopPropagation();
                      edit((p) => {
                        p.tracks[index].solo = !t.solo;
                      });
                    }}
                    aria-label={`Mixer solo ${t.name}`}
                  >
                    S
                  </button>
                </div>
                <select
                  aria-label={`${t.name} output bus`}
                  value={t.bus}
                  onChange={(e) =>
                    edit((p) => {
                      p.tracks[index].bus = +e.target.value;
                    })
                  }
                >
                  <option value="0">Master</option>
                  <option value="1">Bus 1</option>
                  <option value="2">Bus 2</option>
                  <option value="3">Bus 3</option>
                  <option value="4">Bus 4</option>
                </select>
              </div>
            ) : (
              <div key={`empty-${index}`} className="mixer-strip empty-strip">
                <div className="channel-number">
                  {String(index + 1).padStart(2, "0")}
                </div>
                <button
                  onClick={addTrack}
                  title={`Assign channel ${index + 1}`}
                >
                  <Plus size={16} />
                </button>
                <span>Unassigned</span>
              </div>
            );
          },
        )}
        {Array.from({ length: 4 }, (_, i) => (
          <div className="mixer-strip bus-strip" key={`bus-${i}`}>
            <div className="channel-number">BUS {i + 1}</div>
            <strong>Group bus {i + 1}</strong>
            <small>Route channels here</small>
            <div className="fader-area">
              <input
                className="vertical-fader"
                type="range"
                aria-label={`Bus ${i + 1} volume`}
                min="0"
                max="1.2"
                step=".01"
                value={project.buses?.[i] ?? 1}
                onChange={(e) =>
                  edit((p) => {
                    p.buses ||= [1, 1, 1, 1];
                    p.buses[i] = +e.target.value;
                  })
                }
              />
              <Meter analyser={engine.channels.get(`bus-${i + 1}`)?.analyser} />
            </div>
            <b className="channel-db">
              {((project.buses?.[i] ?? 1) > 0.001
                ? 20 * Math.log10(project.buses?.[i] ?? 1)
                : -100
              ).toFixed(1)}{" "}
              dB
            </b>
          </div>
        ))}
      </div>
      <div className="master-strip">
        <div className="master-title">
          <Volume2 size={16} />
          MASTER
        </div>
        <Meter analyser={engine.masterAnalyser} />
        <input
          className="vertical-fader"
          type="range"
          aria-label="Master fader"
          min="0"
          max="1"
          step=".01"
          value={project.master}
          onChange={(e) =>
            edit((p) => {
              p.master = +e.target.value;
            })
          }
        />
        <b>
          {project.master > 0.001
            ? (20 * Math.log10(project.master)).toFixed(1)
            : "−∞"}{" "}
          dB
        </b>
        <span>Safety limiter</span>
      </div>
    </div>
  );
}
