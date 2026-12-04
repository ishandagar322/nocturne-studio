import { useEffect, useState } from "react";
import {
  AudioLines,
  Circle,
  Download,
  HelpCircle,
  Mic,
  ChevronRight,
} from "lucide-react";
import { download, engine, wav } from "./audio";
import { projectFile } from "./storage";
import { exportMidi } from "./midi";
import type { Project } from "./model";
import { Modal } from "./ui";

export function ExportDialog({
  project,
  close,
  notify,
}: {
  project: Project;
  close: () => void;
  notify: (s: string) => void;
}) {
  const [format, setFormat] = useState("WAV"),
    [bits, setBits] = useState(24),
    [sampleRate, setSampleRate] = useState(44100),
    [bitrate, setBitrate] = useState(320),
    [range, setRange] = useState(project.loop ? "loop" : "song"),
    [stems, setStems] = useState(false),
    [busy, setBusy] = useState("");
  const start = range === "loop" ? project.loopStart : 0,
    end =
      range === "loop"
        ? project.loopEnd
        : Math.max(
            ...project.tracks.flatMap((t) =>
              t.clips.map((c) => c.start + c.length),
            ),
            16,
          );
  const run = async () => {
    setBusy("Preparing your mix…");
    await new Promise((r) => setTimeout(r, 40));
    try {
      const { exportStems, mp3 } = await import("./export");
      if (format === "Project")
        download(await projectFile(project), `${project.name}.nocturne`);
      else if (format === "MIDI")
        download(exportMidi(project), `${project.name}.mid`);
      else if (stems)
        download(
          await exportStems(project, start, end, sampleRate, bits, setBusy),
          `${project.name}-stems.zip`,
        );
      else {
        const buffer = await engine.render(project, start, end, sampleRate);
        setBusy(format === "MP3" ? "Encoding MP3…" : "Writing WAV…");
        await new Promise((r) => setTimeout(r, 30));
        download(
          format === "MP3" ? mp3(buffer, bitrate) : wav(buffer, bits),
          `${project.name}.${format.toLowerCase()}`,
        );
      }
      notify("Export complete. Your file is ready in Downloads.");
      close();
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Export failed. Try a shorter range.",
      );
    } finally {
      setBusy("");
    }
  };
  return (
    <Modal
      title="Let your music out."
      subtitle="Render your instruments, effects, and mix. Master peaks above −1 dBFS are reduced cleanly without clipping."
      close={busy ? () => {} : close}
    >
      <div className="export-form">
        <div className="export-format">
          {["WAV", "MP3", "MIDI", "Project"].map((f) => (
            <button
              key={f}
              className={format === f ? "selected" : ""}
              disabled={!!busy}
              onClick={() => setFormat(f)}
            >
              {f}
              <small>
                {f === "WAV"
                  ? "Lossless audio"
                  : f === "MP3"
                    ? "Easy to share"
                    : f === "MIDI"
                      ? "Editable notes"
                      : "Full backup"}
              </small>
            </button>
          ))}
        </div>
        {["WAV", "MP3"].includes(format) ? (
          <>
            <div className="two-fields">
              <label>
                Sample rate
                <select
                  disabled={!!busy}
                  value={sampleRate}
                  onChange={(e) => setSampleRate(+e.target.value)}
                >
                  <option value="44100">44,100 Hz</option>
                  <option value="48000">48,000 Hz</option>
                </select>
              </label>
              <label>
                {format === "WAV" ? "Bit depth" : "Bitrate"}
                <select
                  disabled={!!busy}
                  value={format === "WAV" ? bits : bitrate}
                  onChange={(e) =>
                    format === "WAV"
                      ? setBits(+e.target.value)
                      : setBitrate(+e.target.value)
                  }
                >
                  {(format === "WAV" ? [16, 24] : [128, 192, 256, 320]).map(
                    (v) => (
                      <option key={v} value={v}>
                        {v} {format === "WAV" ? "bit PCM" : "kbps"}
                      </option>
                    ),
                  )}
                </select>
              </label>
            </div>
            <label className="field-label">
              Time range
              <select
                disabled={!!busy}
                value={range}
                onChange={(e) => setRange(e.target.value)}
              >
                <option value="loop">
                  Loop region · bars{" "}
                  {project.loopStart / project.beatsPerBar + 1}–
                  {project.loopEnd / project.beatsPerBar + 1}
                </option>
                <option value="song">
                  Full arrangement · through last clip
                </option>
              </select>
            </label>
            {format === "WAV" && (
              <label className="checkbox-label">
                <input
                  disabled={!!busy}
                  type="checkbox"
                  checked={stems}
                  onChange={(e) => setStems(e.target.checked)}
                />
                Export individual track stems as a ZIP
              </label>
            )}
            <div className="export-summary">
              <AudioLines size={23} />
              <div>
                <strong>{project.name}</strong>
                <span>
                  {(((end - start) * 60) / project.bpm).toFixed(1)} seconds +
                  effect tail · {project.tracks.length} tracks
                </span>
              </div>
            </div>
          </>
        ) : (
          <p className="modal-note">
            {format === "MIDI"
              ? "All arranged MIDI notes and tempo are included. Audio clips, effects, and mixer settings are not part of the MIDI format."
              : "A portable .nocturne file includes your notes, audio, instruments, effects, automation, and mix settings."}
          </p>
        )}
        <button
          className="primary-button full"
          disabled={!!busy}
          onClick={() => void run()}
        >
          <Download size={15} />
          {busy || `Export ${stems && format === "WAV" ? "stems" : format}`}
        </button>
        <span className="privacy-note">
          Everything is rendered in your browser. No uploads.
        </span>
      </div>
    </Modal>
  );
}
export function RecordDialog({
  start,
  close,
  tracks,
  selectedTrack,
}: {
  start: (device: string, countIn: boolean, target: string) => Promise<void>;
  close: () => void;
  tracks: import("./model").Track[];
  selectedTrack: string;
}) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]),
    [device, setDevice] = useState(""),
    [countIn, setCountIn] = useState(true),
    [pending, setPending] = useState(false),
    [target, setTarget] = useState(
      () =>
        tracks.find(
          (t) =>
            t.id === selectedTrack && (t.takes || t.clips.some((c) => c.audio)),
        )?.id || "",
    );
  useEffect(() => {
    void navigator.mediaDevices
      ?.enumerateDevices()
      .then((d) => setDevices(d.filter((x) => x.kind === "audioinput")))
      .catch(() => {});
  }, []);
  return (
    <Modal
      title="Capture the moment."
      subtitle="Record a vocal or instrument directly into your arrangement."
      close={close}
    >
      <div className="record-dialog-art">
        <Mic size={42} />
        <span>YOUR NEXT TAKE</span>
      </div>
      <label className="field-label">
        Audio input
        <select value={device} onChange={(e) => setDevice(e.target.value)}>
          <option value="">System default microphone</option>
          {devices
            .filter((d) => d.deviceId)
            .map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `Audio input ${i + 1}`}
              </option>
            ))}
        </select>
      </label>
      <label className="field-label">
        Record takes onto
        <select
          aria-label="Recording track"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        >
          <option value="">New vocal track</option>
          {tracks
            .filter((t) => t.takes || t.clips.some((c) => c.audio))
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
        </select>
      </label>
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={countIn}
          onChange={(e) => setCountIn(e.target.checked)}
        />
        4-beat count-in before recording
      </label>
      <p className="modal-note">
        Wear headphones to keep your instrumental out of the microphone. Each
        pass is saved as an original take. The newest take plays; use the
        Inspector’s Vocal takes to comp phrases. The destination track is silent
        while recording.
      </p>
      <button
        className="primary-button record-start full"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          await start(device, countIn, target);
          setPending(false);
        }}
      >
        <Circle size={13} fill="currentColor" />
        {pending ? "Preparing microphone…" : "Start recording"}
      </button>
      <span className="privacy-note">
        Your browser will ask for microphone access. Audio stays on this device.
      </span>
    </Modal>
  );
}
export function Guide({ close }: { close: () => void }) {
  return (
    <Modal
      title="Less setup. More making."
      subtitle="A quick guide to your Nocturne workspace."
      close={close}
      wide
    >
      <div className="guide-grid">
        {[
          [
            "01",
            "Start with a sound",
            "Press Space to hear the starter song. Open the project menu for five original sessions and an empty canvas. Preview library sounds with ▶, then drag them onto a track.",
          ],
          [
            "02",
            "Make it your own",
            "Click a clip to edit its MIDI in the Piano roll. Click the grid to draw, drag notes to move, drag their right edge to resize. Right-click removes a note.",
          ],
          [
            "03",
            "Find your rhythm",
            "The Channel rack programs your drums in steps. Try 16 or 32 steps, change resolution, or add swing. Idea lab generates real, editable melodies, chords, bass, textures, and drum patterns.",
          ],
          [
            "04",
            "Shape the mix",
            "Mute or solo tracks, adjust faders and pan in the Mixer. Instrument & FX lets you pick a synthesis preset and chain effects. All processing is real Web Audio.",
          ],
          [
            "05",
            "Capture a take",
            "Import your own audio or record through your microphone. Resize and split clips, change fades and speed, reverse, or use Pitch lab for lightweight monophonic retuning.",
          ],
          [
            "06",
            "Keep what you create",
            "Autosave keeps this browser’s latest project in IndexedDB. Download a project file for a portable backup with audio. Export a WAV, MP3, MIDI, or a ZIP of WAV stems.",
          ],
        ].map(([num, title, body]) => (
          <section key={num}>
            <span>{num}</span>
            <div>
              <h3>{title}</h3>
              <p>{body}</p>
            </div>
          </section>
        ))}
      </div>
      <div className="shortcut-guide">
        <span>
          <kbd>Space</kbd>Play / pause
        </span>
        <span>
          <kbd>Ctrl Z</kbd>Undo
        </span>
        <span>
          <kbd>Ctrl ⇧ Z</kbd>Redo
        </span>
        <span>
          <kbd>Ctrl S</kbd>Save
        </span>
        <span>
          <kbd>Ctrl C / V</kbd>Copy / paste clip
        </span>
        <span>
          <kbd>Delete</kbd>Remove selected
        </span>
      </div>
      <details className="capabilities">
        <summary>What’s included in this first version—and what isn’t</summary>
        <p>
          Includes 34 procedurally synthesized instrument presets, 272 original
          sound variations, editable MIDI, 32 expandable mixer slots, 16
          lightweight insert processors, audio recording, basic granular
          time-stretch and pitch correction, volume/pan/filter automation, five
          starter songs, and local project backup.
        </p>
        <p>
          This is a working browser studio, not yet a replacement for a
          commercial DAW. Keyboard, guitar, string, and vocal presets are
          synthesis approximations, not sampled acoustic instruments or recorded
          singers. Pitch tools can add artifacts and do not preserve formants.
          The generator is rule-based, not AI. Full vocal comping/alignment,
          automatic key/tempo detection, pitch/effect automation, plugin
          hosting, external MIDI devices, custom shortcuts, and FLAC export are
          not implemented. Audio input and recording latency depend on your
          browser and device. Library loops use tape-speed tempo matching; the
          clip inspector offers rendered, pitch-independent time stretching.
        </p>
      </details>
      <div className="guide-footer">
        <span>
          <HelpCircle size={14} />
          Use Chrome or Edge on desktop for the best production experience.
        </span>
        <button className="primary-button" onClick={close}>
          Let’s make something
          <ChevronRight size={14} />
        </button>
      </div>
    </Modal>
  );
}
