import { useMemo, useState } from "react";
import { AudioLines, ScanLine, WandSparkles } from "lucide-react";
import { audioAssets } from "./audio";
import type { EditorProps } from "./editor-types";
import { detectPitch, transformAudio } from "./pitch";
import { noteName, uid } from "./model";
import { Slider, Waveform } from "./ui";
export default function PitchLab({
  project,
  track,
  clip,
  edit,
  notify,
}: EditorProps) {
  const [strength, setStrength] = useState(0.85),
    [transpose, setTranspose] = useState(0),
    [busy, setBusy] = useState(false),
    [analyzed, setAnalyzed] = useState(false);
  const buffer = clip?.audio ? audioAssets.get(clip.audio) : undefined;
  const frames = useMemo(
    () => (buffer && analyzed ? detectPitch(buffer) : []),
    [buffer, analyzed],
  );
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
              x2={((f.time + 0.075) / buffer.duration) * 770 + 30}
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
          <span>{buffer.duration.toFixed(2)} seconds</span>
        </div>
      </div>
      <div className="pitch-tools">
        <h3>
          Pitch lab <span>MONOPHONIC</span>
        </h3>
        <p>
          Real pitch analysis & granular retuning. Best with a clean,
          single-note vocal or instrument.
        </p>
        <button
          className="secondary-button"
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
          label="Transpose"
          value={transpose}
          min={-12}
          max={12}
          step={1}
          display={`${transpose > 0 ? "+" : ""}${transpose} st`}
          onChange={setTranspose}
        />
        <button
          className="primary-button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await new Promise((r) => setTimeout(r, 30));
            try {
              const detected = detectPitch(buffer),
                result = transformAudio(
                  buffer,
                  1,
                  transpose,
                  detected,
                  project.key,
                  project.scale,
                  strength,
                ),
                id = uid();
              audioAssets.set(id, result);
              edit((p) => {
                const c = p.tracks
                  .find((t) => t.id === track.id)!
                  .clips.find((c) => c.id === clip.id)!;
                c.audio = id;
                c.name += " · retuned";
                c.pitch = 0;
              });
              setAnalyzed(false);
              notify(
                "Retuning applied to a new audio copy. Undo restores the original.",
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
          Original audio is preserved. Granular processing can introduce
          texture; not formant-preserving.
        </small>
      </div>
    </div>
  );
}
