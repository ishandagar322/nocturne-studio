import { useEffect, useMemo, useRef, useState } from "react";
import { AudioLines, Play, ScanLine, Square, WandSparkles } from "lucide-react";
import { audioAssets, engine } from "./audio";
import type { EditorProps } from "./editor-types";
import { detectPitch } from "./pitch";
import { correctVocal, renderPitch } from "./tuning";
import type { TuningMode } from "./tuning";
import { makeTrack, noteName, uid } from "./model";
import { Slider, Waveform } from "./ui";
import { vocalRegion } from "./vocals";
export default function PitchLab({
  project,
  track,
  clip,
  edit,
  notify,
}: EditorProps) {
  const [mode, setMode] = useState<TuningMode>("natural"),
    [strength, setStrength] = useState(0.9),
    [retuneMs, setRetuneMs] = useState(80),
    [transpose, setTranspose] = useState(0),
    [harmony, setHarmony] = useState(7),
    [busy, setBusy] = useState(false),
    [analyzed, setAnalyzed] = useState(false),
    [audition, setAudition] = useState("");
  const playback = useRef<AudioBufferSourceNode | null>(null),
    generation = useRef(0),
    prepared = useRef<AudioBuffer | null>(null);
  const source = clip?.audio ? audioAssets.get(clip.audio) : undefined;
  const buffer = useMemo(
    () => (source && clip ? vocalRegion(source, clip, project.bpm) : undefined),
    [source, clip, project.bpm],
  );
  const frames = useMemo(
    () => (buffer && analyzed ? detectPitch(buffer) : []),
    [buffer, analyzed],
  );
  useEffect(() => {
    const invalidate = () => {
      generation.current++;
      prepared.current = null;
      playback.current?.stop();
    };
    invalidate();
    return invalidate;
  }, [buffer, mode, strength, retuneMs, transpose, project.key, project.scale]);
  const min = frames.length
      ? Math.floor(Math.min(...frames.map((f) => f.midi))) - 2
      : 48,
    max = frames.length
      ? Math.ceil(Math.max(...frames.map((f) => f.midi))) + 2
      : 72;
  if (!buffer || !clip)
    return (
      <div className="pitch-empty">
        <div>
          <AudioLines size={32} />
        </div>
        <h3>A little polish. A lot of character.</h3>
        <p>
          Select a recorded or imported audio clip to analyze its pitch,
          <br />
          retune monophonic vocals, or transpose it without changing its length.
        </p>
        <span>
          Import audio from the library, or press Record to capture a take.
        </span>
      </div>
    );
  const options = {
    mode,
    strength,
    retuneMs,
    transpose,
    key: project.key,
    scale: project.scale,
  };
  const prepare = async () => {
    if (!prepared.current) {
      const token = generation.current;
      await new Promise((r) => setTimeout(r, 30));
      const result = await correctVocal(buffer, options);
      if (generation.current !== token)
        throw new Error("Phrase or settings changed. Preview again.");
      prepared.current = result;
    }
    return prepared.current;
  };
  const preview = async (kind: "original" | "tuned") => {
    playback.current?.stop();
    playback.current = null;
    if (audition === kind) {
      setAudition("");
      return;
    }
    setAudition("");
    setBusy(true);
    const token = generation.current;
    try {
      const audio = kind === "original" ? buffer : await prepare(),
        ctx = await engine.init();
      if (generation.current !== token) return;
      engine.stop();
      const source = ctx.createBufferSource();
      source.buffer = audio;
      source.connect(ctx.destination);
      source.onended = () => {
        engine.sources.delete(source);
        source.disconnect();
        if (playback.current === source) {
          playback.current = null;
          setAudition("");
        }
      };
      playback.current = source;
      engine.sources.add(source);
      setAudition(kind);
      source.start();
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Could not preview this phrase.",
      );
    } finally {
      setBusy(false);
    }
  };
  const addLayer = async (kind: "double" | "harmony") => {
    if (project.tracks.length >= 128) {
      notify("This project has reached the 128-track limit.");
      return;
    }
    setBusy(true);
    const token = generation.current;
    await new Promise((r) => setTimeout(r, 30));
    try {
      const result = await renderPitch(buffer, [
          { time: 0, shift: kind === "double" ? -0.12 : harmony, voiced: 1 },
        ]),
        id = uid(),
        layer = makeTrack("grand", project.tracks.length);
      if (generation.current !== token) throw new Error("Phrase changed.");
      audioAssets.set(id, result);
      layer.name = `${track.name} · ${kind === "double" ? "Double" : `Harmony ${harmony > 0 ? "+" : ""}${harmony} st`}`;
      layer.volume = track.volume * 0.65;
      layer.pan = kind === "double" ? -0.35 : 0.35;
      layer.bus = track.bus;
      layer.effects = structuredClone(track.effects).map((e) => ({
        ...e,
        id: uid(),
      }));
      const delayBeats = kind === "double" ? (0.018 * project.bpm) / 60 : 0;
      layer.clips = [
        {
          ...clip,
          id: uid(),
          name: layer.name,
          audio: id,
          pattern: layer.patterns[0].id,
          start: clip.start + delayBeats,
          length: (result.duration * project.bpm) / 60,
          offset: 0,
          speed: 1,
          pitch: 0,
          reverse: false,
        },
      ];
      edit((p) => {
        p.tracks.push(layer);
        p.bars = Math.min(
          256,
          Math.max(
            p.bars,
            Math.ceil(
              (layer.clips[0].start + layer.clips[0].length) / p.beatsPerBar,
            ),
          ),
        );
      });
      notify(
        `${kind === "double" ? "Detuned double" : "Fixed-interval harmony"} added on its own track. Original preserved.`,
      );
    } catch {
      notify("Could not process this phrase. Try a shorter clip.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pitch-lab">
      <div className="pitch-visual">
        <div className="pitch-wave">
          <Waveform values={buffer.getChannelData(0)} color={track.color} />
        </div>
        <svg
          viewBox="0 0 800 130"
          preserveAspectRatio="none"
          className="pitch-curve"
        >
          {Array.from({ length: max - min + 1 }, (_, i) => (
            <g key={i}>
              <line
                x1="30"
                x2="800"
                y1={(i / (max - min)) * 130}
                y2={(i / (max - min)) * 130}
                stroke="currentColor"
                strokeOpacity=".1"
              />
              <text
                x="0"
                y={(i / (max - min)) * 130 + 5}
                fontSize="8"
                fill="currentColor"
              >
                {noteName(max - i)}
              </text>
            </g>
          ))}
          {frames.map((f, i) => (
            <line
              key={i}
              x1={(f.time / buffer.duration) * 770 + 30}
              x2={
                (Math.min(
                  f.time + 0.01,
                  frames[i + 1]?.time ?? buffer.duration,
                  buffer.duration,
                ) /
                  buffer.duration) *
                  770 +
                30
              }
              y1={((max - f.midi) / (max - min)) * 130}
              y2={((max - f.midi) / (max - min)) * 130}
              stroke={track.color}
              strokeWidth="3"
              strokeLinecap="round"
            />
          ))}
        </svg>
        <div className="pitch-time">
          <span>0:00</span>
          <span>{buffer.duration.toFixed(2)} seconds · selected phrase</span>
        </div>
      </div>
      <div className="pitch-tools">
        <h3>
          Pitch lab <span>MONOPHONIC</span>
        </h3>
        <p>
          Keep the singer’s character, or snap the melody into tune. Best with a
          clean solo vocal, without backing music in the recording.
        </p>
        <span className="tuning-target">
          Tune to {noteName(60 + project.key).replace(/\d+$/, "")}{" "}
          {project.scale} · project key
        </span>
        <div
          className="tuning-modes"
          role="group"
          aria-label="Correction style"
        >
          <button
            aria-pressed={mode === "natural"}
            disabled={busy}
            onClick={() => {
              setMode("natural");
              setStrength(0.9);
              setRetuneMs(80);
            }}
          >
            Natural <small>Keep vibrato & expression</small>
          </button>
          <button
            aria-pressed={mode === "hard"}
            disabled={busy}
            onClick={() => {
              setMode("hard");
              setStrength(1);
              setRetuneMs(5);
            }}
          >
            Hard tune <small>Fast, locked-in notes</small>
          </button>
        </div>
        <button
          className="secondary-button"
          disabled={busy}
          onClick={() => {
            setAnalyzed(true);
            notify("Pitch analyzed. Detected notes appear on the left.");
          }}
        >
          <ScanLine size={14} />
          Analyze pitch
        </button>
        <Slider
          label="Scale correction"
          value={strength}
          onChange={setStrength}
        />
        <Slider
          label="Retune speed"
          value={retuneMs}
          min={5}
          max={200}
          step={5}
          display={`${retuneMs} ms`}
          onChange={setRetuneMs}
        />
        <Slider
          label="Transpose"
          value={transpose}
          min={-12}
          max={12}
          step={1}
          display={`${transpose > 0 ? "+" : ""}${transpose} st`}
          onChange={setTranspose}
        />
        <div className="tuning-preview">
          <button
            className="secondary-button"
            disabled={busy}
            onClick={() => void preview("original")}
          >
            {audition === "original" ? (
              <Square size={12} />
            ) : (
              <Play size={12} />
            )}{" "}
            Original
          </button>
          <button
            className="secondary-button"
            disabled={busy}
            onClick={() => void preview("tuned")}
          >
            {audition === "tuned" ? <Square size={12} /> : <Play size={12} />}{" "}
            {busy ? "Processing…" : "Preview tuned"}
          </button>
        </div>
        <button
          className="primary-button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await new Promise((r) => setTimeout(r, 30));
            try {
              playback.current?.stop();
              const result = await prepare(),
                id = uid();
              audioAssets.set(id, result);
              edit((p) => {
                const c = p.tracks
                  .find((t) => t.id === track.id)!
                  .clips.find((c) => c.id === clip.id)!;
                c.audio = id;
                c.name += mode === "natural" ? " · natural" : " · hard tune";
                c.pitch = 0;
                c.speed = 1;
                c.offset = 0;
                c.sourceEnd = undefined;
                c.reverse = false;
              });
              setAnalyzed(false);
              notify(
                "Retuning applied to a new audio copy. Undo restores the original.",
              );
            } catch (error) {
              notify(
                error instanceof Error
                  ? error.message
                  : "Could not retune this phrase. Try a shorter clip.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <WandSparkles size={14} />
          {busy ? "Retuning…" : "Apply retuning"}
        </button>
        <small>
          Formant-preserving processing, entirely on your device. Preview is the
          solo phrase; Apply creates a new copy. Undo restores the original.
        </small>
        <div className="vocal-layer-tools">
          <button
            className="secondary-button"
            disabled={busy}
            onClick={() => void addLayer("double")}
          >
            Create vocal double
          </button>
          <label className="field-label">
            Harmony interval
            <select
              aria-label="Harmony interval"
              value={harmony}
              onChange={(e) => setHarmony(+e.target.value)}
            >
              <option value={3}>Minor third (+3 st)</option>
              <option value={4}>Major third (+4 st)</option>
              <option value={7}>Fifth (+7 st)</option>
              <option value={12}>Octave up (+12 st)</option>
              <option value={-12}>Octave down (−12 st)</option>
            </select>
          </label>
          <button
            className="secondary-button"
            disabled={busy}
            onClick={() => void addLayer("harmony")}
          >
            Create harmony
          </button>
          <small>
            Separate layers keep your lead untouched. Double: −12 cents, 18 ms
            delay. Harmony: fixed semitones, not automatic voice leading.
          </small>
        </div>
      </div>
    </div>
  );
}
