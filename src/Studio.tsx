import { useLayoutEffect, useRef, useState } from "react";
import {
  Play,
  Pause,
  Square,
  Circle,
  Repeat2,
  Volume2,
  ChevronDown,
  Undo2,
  Redo2,
  Download,
  Save,
  HelpCircle,
  PanelLeftClose,
  PanelRightClose,
  Piano,
  Grid3X3,
  SlidersHorizontal,
  AudioLines,
  Sparkles,
  ChevronRight,
  Plus,
  Music2,
  FolderOpen,
  Upload,
  X,
  Headphones,
  Keyboard,
  Mic,
  Maximize2,
  CircleHelp,
  MousePointer2,
  Check,
} from "lucide-react";
import { engine, download } from "./audio";
import { instruments, keys, library, scales, templates, uid } from "./model";
import type { Project } from "./model";
import { openProject, restoreProject } from "./storage";
import { exportMidi, importMidi } from "./midi";
import { useStudio } from "./useStudio";
import Library from "./Library";
import Arrangement from "./Arrangement";
import PianoRoll from "./PianoRoll";
import Sequencer from "./Sequencer";
import Mixer from "./Mixer";
import Instrument from "./Instrument";
import PitchLab from "./PitchLab";
import Generator from "./Generator";
import Inspector from "./Inspector";
import RepeatSectionDialog from "./RepeatSectionDialog";
import { repeatSection } from "./repeatSection";
import { ExportDialog, RecordDialog, Guide } from "./Dialogs";
import { IconButton, Meter, Modal } from "./ui";
import "./App.css";
const tabs = [
  { id: "piano", name: "Piano roll", icon: Piano },
  { id: "drums", name: "Channel rack", icon: Grid3X3 },
  { id: "mixer", name: "Mixer", icon: SlidersHorizontal },
  { id: "instrument", name: "Instrument & FX", icon: AudioLines },
  { id: "pitch", name: "Pitch lab", icon: Mic },
  { id: "generate", name: "Idea lab", icon: Sparkles },
];
export default function Studio() {
  const s = useStudio(),
    {
      project,
      track,
      clip,
      pattern,
      edit,
      select,
      playing,
      position,
      panel,
      setPanel,
      modal,
      setModal,
      saved,
      notify,
      undo,
      redo,
      seek,
      closeModal,
    } = s;
  const [menu, setMenu] = useState(false),
    [showLibrary, setShowLibrary] = useState(true),
    [showInspector, setShowInspector] = useState(
      () => window.innerWidth > 1050,
    ),
    [automation, setAutomation] = useState(false),
    [panelHeight, setPanelHeight] = useState(325),
    [intro, setIntro] = useState(
      () => !localStorage.getItem("nocturne-intro-dismissed"),
    ),
    [metro, setMetro] = useState(false);
  const [dismissedEmpty, setDismissedEmpty] = useState("");
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [workspaceHeight, setWorkspaceHeight] = useState(0);
  useLayoutEffect(() => {
    const workspace = workspaceRef.current!;
    const observer = new ResizeObserver(([entry]) =>
      setWorkspaceHeight(entry.contentRect.height),
    );
    observer.observe(workspace);
    return () => observer.disconnect();
  }, []);
  // Keep a ruler and usable track lanes above the editor. If the window is
  // too short for both, the center workspace scrolls instead of clipping.
  const editorHeight = Math.min(
    panelHeight,
    Math.max(300, workspaceHeight - 220 - 6),
  );
  const empty = project.tracks.every((t) =>
    t.clips.every(
      (c) =>
        !c.audio && !t.patterns.find((p) => p.id === c.pattern)?.notes.length,
    ),
  );
  const showEmpty = empty && dismissedEmpty !== (project.id || project.name);
  const audioInput = useRef<HTMLInputElement>(null),
    midiInput = useRef<HTMLInputElement>(null),
    projectInput = useRef<HTMLInputElement>(null);
  const currentBar = Math.floor(position / project.beatsPerBar) + 1,
    currentBeat = Math.floor(position % project.beatsPerBar) + 1;
  return (
    <div
      className="studio"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          void s.importAudio(e.dataTransfer.files);
        }
      }}
    >
      <header className="app-header">
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            setModal("templates");
          }}
        >
          <div className="brand-mark">
            {[10, 22, 16, 27, 12].map((h, i) => (
              <i key={i} style={{ height: h }} />
            ))}
          </div>
          <div>
            nocturne<span>STUDIO</span>
          </div>
        </a>
        <span className="header-divider" />
        <div className="project-menu">
          <button
            className="project-menu-button"
            onClick={() => setMenu(!menu)}
          >
            <span>
              <strong>{project.name}</strong>
              <small>
                <span className="status-dot" />
                {saved}
              </small>
            </span>
            <ChevronDown size={14} />
          </button>
          {menu && (
            <>
              <div className="menu-scrim" onClick={() => setMenu(false)} />
              <div className="dropdown">
                <button
                  onClick={() => {
                    setModal("templates");
                    setMenu(false);
                  }}
                >
                  <Plus size={15} />
                  New project / templates
                </button>
                <button
                  onClick={() => {
                    projectInput.current?.click();
                    setMenu(false);
                  }}
                >
                  <FolderOpen size={15} />
                  Open project file
                </button>
                <button
                  onClick={() => {
                    void s.save();
                    setMenu(false);
                  }}
                >
                  <Save size={15} />
                  Save project file<kbd>Ctrl S</kbd>
                </button>
                <button
                  onClick={() => {
                    const name = prompt("Project name", project.name);
                    if (name?.trim())
                      edit((p) => {
                        p.name = name.trim();
                      });
                    setMenu(false);
                  }}
                >
                  Rename project
                </button>
                <button
                  onClick={() => {
                    setModal("recent");
                    setMenu(false);
                  }}
                >
                  Recent local projects
                </button>
                <hr />
                <button
                  onClick={() => {
                    midiInput.current?.click();
                    setMenu(false);
                  }}
                >
                  <Upload size={15} />
                  Import MIDI
                </button>
                <button
                  onClick={() => {
                    download(exportMidi(project), `${project.name}.mid`);
                    setMenu(false);
                  }}
                >
                  Export MIDI
                </button>
                <button
                  onClick={() => {
                    setModal("guide");
                    setMenu(false);
                  }}
                >
                  <HelpCircle size={15} />
                  Quick start & capabilities
                </button>
              </div>
            </>
          )}
        </div>
        <div className="header-center">
          <span className="project-type">MUSIC WORKSPACE</span>
          <span className="header-version">v1.0</span>
        </div>
        <div className="header-actions">
          <IconButton
            label="Undo (Ctrl+Z)"
            onClick={undo}
            disabled={!s.history.current.length}
          >
            <Undo2 size={16} />
          </IconButton>
          <IconButton
            label="Redo (Ctrl+Shift+Z)"
            onClick={redo}
            disabled={!s.future.current.length}
          >
            <Redo2 size={16} />
          </IconButton>
          <span className="divider" />
          <IconButton
            label="Quick start guide"
            onClick={() => setModal("guide")}
          >
            <CircleHelp size={17} />
          </IconButton>
          <button className="save-button" onClick={() => void s.save()}>
            <Save size={14} />
            <span>Save</span>
          </button>
          <button className="export-button" onClick={() => setModal("export")}>
            <Download size={14} />
            Export
          </button>
        </div>
      </header>
      <div className="transport">
        <div className="transport-buttons">
          <IconButton
            label="Return to start"
            onClick={() => seek(project.loop ? project.loopStart : 0)}
          >
            <span className="return-icon">|◀</span>
          </IconButton>
          <IconButton
            label="Stop"
            onClick={() => {
              if (s.recording) s.finishRecording();
              s.stop();
            }}
          >
            <Square size={15} fill="currentColor" />
          </IconButton>
          <button
            className={`play-button ${playing ? "playing" : ""}`}
            aria-label={playing ? "Pause" : "Play"}
            title="Play / pause (Space)"
            onClick={() => void s.togglePlay()}
          >
            {playing ? (
              <Pause size={19} fill="currentColor" />
            ) : (
              <Play size={19} fill="currentColor" />
            )}
          </button>
          <IconButton
            label={s.recording ? "Stop recording" : "Record audio"}
            active={s.recording}
            className="record-button"
            onClick={() =>
              s.recording ? s.finishRecording() : setModal("record")
            }
          >
            <Circle size={17} fill="currentColor" />
          </IconButton>
          <IconButton
            label="Loop playback"
            active={project.loop}
            onClick={() =>
              edit((p) => {
                p.loop = !p.loop;
              })
            }
          >
            <Repeat2 size={18} />
          </IconButton>
        </div>
        <div className="position-display">
          <strong>
            {String(currentBar).padStart(3, "0")}
            <b>:</b>
            {String(currentBeat).padStart(2, "0")}
            <b>:</b>
            {String(Math.floor((position % 1) * 100)).padStart(2, "0")}
          </strong>
          <span>
            BARS <i>BEATS</i> TICKS
          </span>
        </div>
        <div className="transport-setting tempo">
          <input
            type="number"
            aria-label="Tempo BPM"
            min="40"
            max="240"
            value={project.bpm}
            onChange={(e) => {
              const value = +e.target.value;
              if (value >= 40 && value <= 240)
                edit((p) => {
                  p.bpm = value;
                });
            }}
          />
          <span>BPM</span>
        </div>
        <div className="transport-setting">
          <select
            aria-label="Time signature"
            value={project.beatsPerBar}
            onChange={(e) =>
              edit((p) => {
                p.beatsPerBar = +e.target.value;
              })
            }
          >
            {[3, 4, 5, 6, 7].map((x) => (
              <option key={x} value={x}>
                {x}/4
              </option>
            ))}
          </select>
          <span>TIME SIG</span>
        </div>
        <div className="transport-setting key-setting">
          <div>
            <select
              aria-label="Musical key"
              value={project.key}
              onChange={(e) =>
                edit((p) => {
                  p.key = +e.target.value;
                })
              }
            >
              {keys.map((k, i) => (
                <option key={k} value={i}>
                  {k}
                </option>
              ))}
            </select>
            <select
              aria-label="Musical scale"
              value={project.scale}
              onChange={(e) =>
                edit((p) => {
                  p.scale = e.target.value;
                })
              }
            >
              {Object.keys(scales).map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <span>PROJECT KEY</span>
        </div>
        <IconButton
          label="Metronome"
          active={metro}
          onClick={() => {
            engine.metronome = !metro;
            setMetro(!metro);
          }}
        >
          <span className="metronome-icon">♩</span>
        </IconButton>
        <div className="transport-right">
          {s.recording ? (
            <span className="recording-status">
              <i />
              Recording {s.recordSeconds}s{" "}
              <button onClick={s.finishRecording}>Finish take</button>
            </span>
          ) : (
            <span className="audio-status">
              <span className="status-dot" />
              {playing ? "Audio engine running" : "Ready when you are"}
            </span>
          )}
          <Volume2 size={15} />
          <input
            aria-label="Master volume"
            type="range"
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
          <Meter analyser={engine.masterAnalyser} horizontal />
          <IconButton
            label="Toggle sample browser"
            active={showLibrary}
            onClick={() => setShowLibrary(!showLibrary)}
          >
            <PanelLeftClose size={16} />
          </IconButton>
          <IconButton
            label="Toggle inspector"
            active={showInspector}
            onClick={() => setShowInspector(!showInspector)}
          >
            <PanelRightClose size={16} />
          </IconButton>
        </div>
      </div>
      {(showEmpty || intro) && (
        <div className="welcome-strip">
          <div className="welcome-icon">
            <Headphones size={19} />
          </div>
          <div>
            <strong>
              {empty
                ? "Your canvas is quiet. Let’s add your first sound."
                : "Something great starts with a little curiosity."}
            </strong>
            <span>
              {empty
                ? "Draw notes in Piano roll, make an idea, or open Channel rack and add a drum kit."
                : "Press play to hear your first session. Every note is yours to change."}
            </span>
          </div>
          {empty ? (
            <div className="empty-start-actions">
              <button
                className="small-button"
                onClick={() => {
                  setPanel("generate");
                  setPanelHeight(Math.min(520, window.innerHeight - 260));
                }}
              >
                Make an idea <Sparkles size={14} />
              </button>
              <button
                className="small-button"
                onClick={() => setPanel("drums")}
              >
                Start with drums <Grid3X3 size={14} />
              </button>
            </div>
          ) : (
            <button onClick={() => setModal("templates")}>
              Explore starter sessions <ChevronRight size={14} />
            </button>
          )}
          <IconButton
            label="Dismiss welcome"
            onClick={() => {
              setIntro(false);
              setDismissedEmpty(project.id || project.name);
              localStorage.setItem("nocturne-intro-dismissed", "true");
            }}
          >
            <X size={15} />
          </IconButton>
        </div>
      )}
      <main
        className={`main-workspace ${showLibrary ? "" : "hide-library"} ${showInspector ? "" : "hide-inspector"}`}
        style={{
          gridTemplateColumns: `${showLibrary ? "252px" : "0px"} minmax(0, 1fr) ${showInspector ? "222px" : "0px"}`,
        }}
      >
        <div className="library-wrapper">
          {showLibrary && (
            <Library
              addSound={(so) => void s.addSound(so)}
              addInstrument={s.addInstrument}
              importAudio={() => audioInput.current?.click()}
            />
          )}
        </div>
        <div className="center-workspace" ref={workspaceRef}>
          <Arrangement
            project={project}
            edit={edit}
            selectedTrack={track?.id}
            selectedClip={clip?.id}
            select={select}
            position={position}
            seek={seek}
            addTrack={() => setModal("addTrack")}
            addSound={(id, b, t) => {
              const so = library.find((so) => so.id === id);
              if (so) void s.addSound(so, b, t);
            }}
            onClipAction={s.clipAction}
            auto={automation}
            setAuto={setAutomation}
            repeatSection={() => setModal("repeatSection")}
          />
          <div
            className="panel-resizer"
            onPointerDown={(e) => {
              const y = e.clientY,
                h = editorHeight;
              const move = (event: PointerEvent) =>
                setPanelHeight(
                  Math.max(
                    300,
                    Math.min(600, h + y - event.clientY),
                  ),
                );
              const end = () => window.removeEventListener("pointermove", move);
              window.addEventListener("pointermove", move);
              window.addEventListener("pointerup", end, { once: true });
            }}
          >
            <i />
          </div>
          <section className="bottom-panel" style={{ height: editorHeight }}>
            <div className="panel-tab-bar">
              <nav>
                {tabs.map((tab) => (
                  <button
                    key={tab.id}
                    className={panel === tab.id ? "selected" : ""}
                    onClick={() => setPanel(tab.id)}
                  >
                    <tab.icon size={14} />
                    <span>{tab.name}</span>
                    {tab.id === "generate" && <i>NEW</i>}
                  </button>
                ))}
              </nav>
              <IconButton
                label="Expand or reduce editor"
                onClick={() =>
                  setPanelHeight(
                    panelHeight > 400
                      ? 325
                      : 600,
                  )
                }
              >
                <Maximize2 size={13} />
              </IconButton>
            </div>
            {track && pattern && (
              <>
                <div className="editor-context">
                  <span
                    className="track-dot"
                    style={{ background: track.color }}
                  />
                  <strong>{track.name}</strong>
                  <ChevronRight size={11} />
                  <select
                    aria-label="Active pattern"
                    value={pattern.id}
                    onChange={(e) =>
                      edit((p) => {
                        const c = p.tracks
                          .find((t) => t.id === track.id)!
                          .clips.find((c) => c.id === clip?.id);
                        if (c) {
                          c.pattern = e.target.value;
                          c.audio = undefined;
                        }
                      })
                    }
                  >
                    {track.patterns.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <button
                    title="Add empty pattern"
                    onClick={() =>
                      edit((p) => {
                        const t = p.tracks.find((t) => t.id === track.id)!,
                          id = uid();
                        t.patterns.push({
                          id,
                          name: `Pattern ${t.patterns.length + 1}`,
                          length: 16,
                          notes: [],
                        });
                        if (clip) {
                          const c = t.clips.find((c) => c.id === clip.id)!;
                          c.pattern = id;
                          c.audio = undefined;
                        }
                      })
                    }
                  >
                    <Plus size={12} />
                  </button>
                  <span className="editor-context-right">
                    {panel === "mixer"
                      ? "32 CHANNEL CONSOLE"
                      : `${keys[project.key]} ${project.scale} · ${pattern.length / 4} bars`}
                  </span>
                </div>
                {panel === "piano" && <PianoRoll {...s.editorProps} />}
                {panel === "drums" && <Sequencer {...s.editorProps} />}
                {panel === "mixer" && (
                  <Mixer
                    project={project}
                    edit={edit}
                    selected={track.id}
                    select={(t) => select(t)}
                    addTrack={() => setModal("addTrack")}
                  />
                )}
                {panel === "instrument" && <Instrument {...s.editorProps} />}
                {panel === "pitch" && (
                  <PitchLab key={clip?.id} {...s.editorProps} />
                )}
                {panel === "generate" && (
                  <Generator key={track.id} {...s.editorProps} />
                )}
              </>
            )}
          </section>
        </div>
        <div className={`inspector-wrapper ${showInspector ? "open" : ""}`}>
          {showInspector && (
            <button
              className="inspector-close"
              aria-label="Close inspector"
              onClick={() => setShowInspector(false)}
            >
              ×
            </button>
          )}
          {showInspector && track && (
            <Inspector
              project={project}
              track={track}
              clip={clip}
              edit={edit}
              action={s.clipAction}
              notify={notify}
              showInstrument={() => setPanel("instrument")}
            />
          )}
        </div>
      </main>
      <footer className="app-footer">
        <span>
          <span className="status-dot" />
          WEB AUDIO <b>·</b>{" "}
          {engine.ctx
            ? `${(engine.ctx.sampleRate / 1000).toFixed(1)} kHz`
            : "Click play to enable audio"}{" "}
          <b>·</b> {project.tracks.length} tracks
        </span>
        <span>
          <Keyboard size={12} />
          <kbd>SPACE</kbd> Play / pause{" "}
          <span className="footer-separator">/</span>
          <MousePointer2 size={11} /> Double-click to create
        </span>
        <a
          href="https://app.devin.ai/sessions/bb3c107a4f504903911796a2f025625e"
          target="_blank"
          rel="noreferrer"
        >
          Request changes ↗
        </a>
      </footer>
      {s.toast && (
        <div className="toast" role="status">
          <Check size={15} />
          {s.toast}
        </div>
      )}
      <input
        ref={audioInput}
        hidden
        type="file"
        accept="audio/*,.wav,.mp3,.flac,.ogg,.m4a"
        multiple
        onChange={(e) => {
          void s.importAudio(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={projectInput}
        hidden
        type="file"
        accept=".nocturne,.json"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file)
            try {
              if (await s.changeProject(() => openProject(file)))
                notify("Project opened with all included audio.");
            } catch (error) {
              notify(
                error instanceof Error
                  ? error.message
                  : "Could not open this project.",
              );
            }
          e.target.value = "";
        }}
      />
      <input
        ref={midiInput}
        hidden
        type="file"
        accept=".mid,.midi"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file)
            try {
              const tracks = await importMidi(file);
              edit((p) => p.tracks.push(...tracks));
              select(tracks[0].id);
              notify(`${tracks.length} MIDI tracks imported`);
            } catch (error) {
              notify(
                error instanceof Error
                  ? error.message
                  : "Could not import MIDI.",
              );
            }
          e.target.value = "";
        }}
      />
      {(modal === "templates" || modal === "recent") && (
        <Modal
          title={
            modal === "recent"
              ? "Pick up where you left off."
              : "Your next session starts here."
          }
          subtitle={
            modal === "recent"
              ? "Projects saved in this browser."
              : "Choose an original, fully editable starter—or make something from nothing."
          }
          close={closeModal}
          wide
        >
          {modal === "templates" ? (
            <div className="template-grid">
              {templates.map((t, i) => (
                <button
                  key={t.name}
                  className="template-card"
                  onClick={() => {
                    s.newProject(i);
                    setIntro(false);
                  }}
                  style={
                    {
                      "--template-color": [
                        "#bca3e9",
                        "#80c6bf",
                        "#ddaa7d",
                        "#b4c389",
                        "#8daded",
                        "#878b96",
                      ][i],
                    } as React.CSSProperties
                  }
                >
                  <div className={`template-art template-art-${i}`}>
                    <div>
                      {Array.from({ length: 9 }, (_, n) => (
                        <i
                          key={n}
                          style={{
                            height: `${20 + Math.abs(Math.sin(n + i)) * 65}%`,
                            width: `${6 + i}px`,
                          }}
                        />
                      ))}
                    </div>
                    {i === 5 && <Plus size={32} />}
                  </div>
                  <h3>{t.name}</h3>
                  <span>{t.genre}</span>
                  <small>
                    {t.bpm} BPM <b>·</b> {keys[t.key]} minor
                    <ChevronRight size={13} />
                  </small>
                </button>
              ))}
            </div>
          ) : (
            <div className="recent-list">
              {(
                JSON.parse(
                  localStorage.getItem("nocturne-recents") || "[]",
                ) as { name: string; date: string; project: Project }[]
              ).map((r, i) => (
                <button
                  key={i}
                  onClick={async () => {
                    try {
                      await s.changeProject(() => restoreProject(r.project));
                    } catch {
                      notify(
                        "Could not recover this project. Try a downloaded backup.",
                      );
                    }
                  }}
                >
                  <Music2 size={20} />
                  <span>
                    <strong>{r.name}</strong>
                    <small>{new Date(r.date).toLocaleString()}</small>
                  </span>
                  <ChevronRight size={15} />
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}
      {modal === "addTrack" && (
        <Modal
          title="Make room for a new sound."
          subtitle="Choose an instrument. You can change it any time."
          close={closeModal}
        >
          <div className="add-instrument-grid">
            {instruments.map(([family, id, title]) => (
              <button key={id} onClick={() => s.addInstrument(id)}>
                <Piano size={15} />
                <span>
                  <strong>{title}</strong>
                  <small>{family}</small>
                </span>
                <Plus size={14} />
              </button>
            ))}
          </div>
          <button
            className="secondary-button full"
            onClick={() => {
              closeModal();
              audioInput.current?.click();
            }}
          >
            <Upload size={15} />
            Import audio instead
          </button>
        </Modal>
      )}
      {modal === "export" && (
        <ExportDialog project={project} close={closeModal} notify={notify} />
      )}
      {modal === "repeatSection" && (
        <RepeatSectionDialog
          project={project}
          clip={clip}
          close={closeModal}
          apply={(options) => {
            s.stop();
            edit((p) => {
              repeatSection(p, options);
            });
            closeModal();
            notify(
              `Section repeated across all tracks. Loop off — press Play to hear the whole song.`,
            );
          }}
        />
      )}
      {modal === "record" && (
        <RecordDialog
          start={s.startRecording}
          close={closeModal}
          tracks={project.tracks}
          selectedTrack={track.id}
        />
      )}
      {modal === "guide" && <Guide close={closeModal} />}
    </div>
  );
}
