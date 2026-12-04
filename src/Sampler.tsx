import { AudioLines, Play, X } from "lucide-react";
import { useMemo } from "react";
import { audioAssets, engine, samplerBuffer, soundBuffer } from "./audio";
import type { EditorProps } from "./editor-types";
import { audioClipRegion, library, noteName, uid } from "./model";
import type { Track } from "./model";
import { IconButton, Slider, Waveform } from "./ui";

export default function Sampler({
  project,
  track,
  clip,
  edit,
  notify,
}: EditorProps) {
  const patch = (fn: (track: Track) => void) =>
    edit((p) => {
      const target = p.tracks.find((t) => t.id === track.id);
      if (target) fn(target);
    });
  const sample = track.sample,
    raw = sample && audioAssets.get(sample.audio),
    region = useMemo(
      () =>
        raw
          ? samplerBuffer(new OfflineAudioContext(1, 1, raw.sampleRate), track)
          : undefined,
      [raw, track],
    );
  return (
    <section
      className="sampler-panel"
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDrop={async (e) => {
        e.preventDefault();
        const sound = library.find(
          (s) => s.id === e.dataTransfer.getData("application/nocturne-sound"),
        );
        if (!sound) return;
        const trackId = track.id;
        try {
          const ctx = await engine.init(),
            buffer = soundBuffer(ctx, sound),
            id = uid();
          audioAssets.set(id, buffer);
          edit((p) => {
            if (p.id !== project.id) {
              audioAssets.delete(id);
              return;
            }
            const target = p.tracks.find((t) => t.id === trackId);
            if (target)
              target.sample = {
                audio: id,
                name: sound.name,
                root: sound.category === "Bass" ? 33 + sound.key : 48,
                start: 0,
                end: buffer.duration,
                reverse: false,
              };
          });
          notify(
            `${sound.name} loaded into sampler. Play the keys or sequence notes.`,
          );
        } catch {
          notify("Could not load this sample. Try again.");
        }
      }}
    >
      <header>
        <h4>
          <AudioLines size={15} /> Sample instrument
        </h4>
        {sample && (
          <IconButton
            label="Unload sample"
            onClick={() =>
              patch((t) => {
                t.sample = undefined;
              })
            }
          >
            <X size={13} />
          </IconButton>
        )}
      </header>
      {sample && raw ? (
        <>
          <strong>{sample.name}</strong>
          <div className="sample-wave">
            <Waveform
              values={(region || raw).getChannelData(0)}
              color={track.color}
            />
          </div>
          <div className="sample-summary">
            <span>
              {(sample.end - sample.start).toFixed(2)}s ·{" "}
              {sample.reverse ? "Reversed" : "Forward"}
            </span>
            <IconButton
              label="Preview sampler"
              onClick={() =>
                void engine.previewTrack(
                  track,
                  sample.root,
                  sample.end - sample.start,
                )
              }
            >
              <Play size={13} />
            </IconButton>
          </div>
          <Slider
            label="Sample start"
            value={sample.start}
            min={0}
            max={Math.max(0, sample.end - 0.01)}
            step={0.01}
            display={`${sample.start.toFixed(2)} s`}
            onChange={(v) =>
              patch((t) => {
                if (t.sample)
                  t.sample.start = Math.min(v, t.sample.end - 0.001);
              })
            }
          />
          <Slider
            label="Sample end"
            value={sample.end}
            min={sample.start + 0.01}
            max={raw.duration}
            step={0.01}
            display={`${sample.end.toFixed(2)} s`}
            onChange={(v) =>
              patch((t) => {
                if (t.sample)
                  t.sample.end = Math.max(v, t.sample.start + 0.001);
              })
            }
          />
          <label className="sample-root">
            Root note{" "}
            <select
              aria-label="Sampler root note"
              value={sample.root}
              onChange={(e) =>
                patch((t) => {
                  if (t.sample) t.sample.root = +e.target.value;
                })
              }
            >
              {Array.from({ length: 97 }, (_, i) => i + 12).map((n) => (
                <option key={n} value={n}>
                  {noteName(n)}
                </option>
              ))}
            </select>
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={sample.reverse}
              onChange={(e) =>
                patch((t) => {
                  if (t.sample) t.sample.reverse = e.target.checked;
                })
              }
            />
            Reverse sample
          </label>
          <p>
            Trim a chop with Start / End. Keys and MIDI notes play this region
            at the selected root pitch.
          </p>
        </>
      ) : (
        <p>
          Drop a library sound here to play, trim, reverse and pitch it across
          the keyboard.
        </p>
      )}
      {clip?.audio && (
        <button
          className="small-button full"
          onClick={() => {
            const buffer = audioAssets.get(clip.audio!);
            if (!buffer) return;
            const { start, end } = audioClipRegion(
              clip,
              project.bpm,
              buffer.duration,
            );
            if (end <= start) {
              notify(
                "This clip is outside its source audio. Choose an audible region.",
              );
              return;
            }
            patch((t) => {
              t.sample = {
                audio: clip.audio!,
                name: clip.name,
                root: 60,
                start,
                end,
                reverse: !!clip.reverse,
              };
            });
            notify(
              "Selected audio region loaded. Add a MIDI pattern to sequence the sampler.",
            );
          }}
        >
          Load selected audio clip
        </button>
      )}
    </section>
  );
}
