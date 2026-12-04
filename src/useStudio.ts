import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { audioAssets, download, engine, soundBuffer } from "./audio";
import {
  createProject,
  instrumentName,
  makeTrack,
  splitClip,
  uid,
} from "./model";
import type { Clip, Project, Sound } from "./model";
import { projectFile, restoreProject, saveProject } from "./storage";
import { useToast } from "./useToast";
import { compTake, recordingMix } from "./vocals";

export function useStudio() {
  const [project, setProject] = useState<Project>(() => createProject(0)),
    [selectedTrack, setSelectedTrack] = useState(""),
    [selectedClip, setSelectedClip] = useState(""),
    [selectedNote, setSelectedNote] = useState("");
  const [playing, setPlaying] = useState(false),
    [position, setPosition] = useState(0),
    [panel, setPanel] = useState("piano"),
    [modal, setModal] = useState(""),
    [saved, setSaved] = useState("Saved locally"),
    [ready, setReady] = useState(false),
    [recording, setRecording] = useState(false),
    [recordSeconds, setRecordSeconds] = useState(0);
  const history = useRef<Project[]>([]),
    future = useRef<Project[]>([]),
    current = useRef(project),
    beat = useRef(position),
    clipboard = useRef<Clip | null>(null),
    recorder = useRef<MediaRecorder | null>(null),
    stream = useRef<MediaStream | null>(null),
    graphKey = useRef(""),
    micStart = useRef(0);
  const recordingOwner = useRef<Project | null>(null);
  const recordingTarget = useRef("");
  const projectLoading = useRef(false);
  const { toast, notify } = useToast();
  useLayoutEffect(() => {
    current.current = project;
  }, [project]);
  useLayoutEffect(() => {
    beat.current = position;
  }, [position]);
  const edit = useCallback(
    (fn: (p: Project) => void, historical = true) => {
      const old = current.current,
        next = structuredClone(old);
      fn(next);
      if (recordingOwner.current && next.bpm !== recordingOwner.current.bpm) {
        next.bpm = recordingOwner.current.bpm;
        notify("Finish the take before changing tempo.");
      }
      if (historical) {
        history.current.push(old);
        if (history.current.length > 70) history.current.shift();
        future.current = [];
      }
      current.current = next;
      setProject(next);
      setSaved("Saving…");
    },
    [notify],
  );
  const track =
      project.tracks.find((t) => t.id === selectedTrack) || project.tracks[0],
    clip = track?.clips.find((c) => c.id === selectedClip) || track?.clips[0],
    pattern =
      track?.patterns.find((p) => p.id === clip?.pattern) || track?.patterns[0];
  const select = (t: string, c?: string) => {
    setSelectedTrack(t);
    setSelectedNote("");
    if (c) setSelectedClip(c);
    else {
      const tr = current.current.tracks.find((x) => x.id === t);
      setSelectedClip(tr?.clips[0]?.id || "");
    }
  };
  const undo = useCallback(() => {
    if (recordingOwner.current || projectLoading.current) {
      notify("Finish the current take before using history.");
      return;
    }
    const old = history.current.pop();
    if (old) {
      future.current.push(current.current);
      current.current = old;
      setProject(old);
      notify("Undone");
    }
  }, [notify]);
  const redo = useCallback(() => {
    if (recordingOwner.current || projectLoading.current) {
      notify("Finish the current take before using history.");
      return;
    }
    const next = future.current.pop();
    if (next) {
      history.current.push(current.current);
      current.current = next;
      setProject(next);
      notify("Redone");
    }
  }, [notify]);
  const stop = useCallback(() => {
    if (recorder.current?.state === "recording") recorder.current.stop();
    setRecording(false);
    engine.stop();
    setPlaying(false);
    setPosition(0);
    beat.current = 0;
  }, []);
  const togglePlay = useCallback(async () => {
    if (recorder.current?.state === "recording") {
      recorder.current.stop();
      setRecording(false);
      engine.stop();
      setPlaying(false);
      return;
    }
    try {
      if (engine.playing) {
        const p = engine.position();
        engine.stop();
        setPosition(p);
        setPlaying(false);
      } else {
        const p = current.current,
          start =
            p.loop && (beat.current >= p.loopEnd || beat.current < p.loopStart)
              ? p.loopStart
              : beat.current;
        await engine.play(p, start);
        setPosition(start);
        setPlaying(true);
      }
    } catch {
      notify("Audio could not start. Try clicking Play again.");
    }
  }, [notify]);
  const seek = (value: number) => {
    if (recordingOwner.current) {
      notify("Finish the take before moving the playhead.");
      return;
    }
    setPosition(value);
    beat.current = value;
    if (engine.playing) void engine.play(current.current, value);
  };
  useEffect(() => {
    let canceled = false;
    void restoreProject()
      .then((p) => {
        if (!canceled && p) {
          current.current = p;
          setProject(p);
        }
      })
      .catch(() =>
        notify(
          "Local recovery is unavailable. You can still save a project file.",
        ),
      )
      .finally(() => {
        if (!canceled) setReady(true);
      });
    return () => {
      canceled = true;
    };
  }, [notify]);
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      void saveProject(project)
        .then(() => setSaved("Saved locally"))
        .catch(() => setSaved("Storage full · download a project file"));
    }, 900);
    return () => clearTimeout(timer);
  }, [project, ready]);
  useEffect(() => {
    const playback = recordingOwner.current
      ? recordingMix(
          project,
          recordingTarget.current,
          recordingOwner.current.bpm,
        )
      : project;
    const key = JSON.stringify([
      playback.bpm,
      playback.loopStart,
      playback.loopEnd,
      playback.tracks.map((t) => t.id),
    ]);
    if (graphKey.current && graphKey.current !== key && engine.playing) {
      const pos = engine.position();
      void engine.play(playback, pos);
    } else engine.sync(playback);
    graphKey.current = key;
  }, [project]);
  useEffect(() => {
    let raf = 0,
      last = 0;
    const update = (time: number) => {
      if (time - last > 35) {
        if (engine.playing) setPosition(Math.max(0, engine.position()));
        else if (playing) setPlaying(false);
        last = time;
      }
      raf = requestAnimationFrame(update);
    };
    raf = requestAnimationFrame(update);
    return () => cancelAnimationFrame(raf);
  }, [playing]);
  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(
      () =>
        setRecordSeconds(Math.floor((Date.now() - micStart.current) / 1000)),
      250,
    );
    return () => clearInterval(timer);
  }, [recording]);
  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => {
      if (recording || saved === "Saving…") e.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [recording, saved]);
  const addInstrument = (instrument: string) => {
    const t = makeTrack(instrument, current.current.tracks.length);
    if (current.current.tracks.length >= 128) {
      notify("This project has reached the 128-track limit.");
      return;
    }
    edit((p) => p.tracks.push(t));
    select(t.id, t.clips[0].id);
    setPanel("piano");
    setModal("");
    notify(`${instrumentName(instrument)} track added`);
  };
  const addSound = async (
    s: Sound,
    start = Math.round(beat.current),
    target?: string,
  ) => {
    try {
      const ctx = await engine.init(),
        buffer = soundBuffer(ctx, s),
        id = uid();
      audioAssets.set(id, buffer);
      const t = target
          ? current.current.tracks.find((t) => t.id === target)
          : undefined,
        newTrack = t || makeTrack(s.instrument, current.current.tracks.length),
        clipId = uid();
      if (!t) newTrack.clips = [];
      edit((p) => {
        if (!t) {
          newTrack.name = s.name;
          p.tracks.push(newTrack);
        }
        const tr = p.tracks.find((t) => t.id === newTrack.id)!;
        tr.clips.push({
          id: clipId,
          name: s.name,
          start,
          length: s.loop ? 8 : Math.max(0.25, (buffer.duration * p.bpm) / 60),
          offset: 0,
          pattern: tr.patterns[0].id,
          audio: id,
          pitch: 0,
          speed: s.loop ? p.bpm / s.bpm : 1,
          fade: 0.015,
        });
      });
      select(newTrack.id, clipId);
      notify(`${s.name} added${s.loop ? " · tempo matched (tape mode)" : ""}`);
    } catch {
      notify("Could not load that sound. Try again.");
    }
  };
  const importAudio = async (files: FileList | null) => {
    if (!files) return;
    for (const file of Array.from(files)) {
      if (file.size > 100_000_000) {
        notify(`${file.name}: audio must be smaller than 100 MB.`);
        continue;
      }
      try {
        const id = uid(),
          buffer = await engine.importAudio(file, id),
          t = makeTrack("grand", current.current.tracks.length);
        t.name = file.name.replace(/\.[^.]+$/, "");
        t.clips[0] = {
          ...t.clips[0],
          name: t.name,
          start: beat.current,
          length: (buffer.duration * current.current.bpm) / 60,
          audio: id,
        };
        edit((p) => {
          p.tracks.push(t);
          p.bars = Math.min(
            256,
            Math.max(
              p.bars,
              Math.ceil((beat.current + t.clips[0].length) / p.beatsPerBar),
            ),
          );
        });
        select(t.id, t.clips[0].id);
        notify(`${file.name} imported`);
      } catch {
        notify(`${file.name}: this audio format could not be decoded.`);
      }
    }
  };
  const clipAction = useCallback(
    (action: string) => {
      const p = current.current,
        t = p.tracks.find((t) => t.id === selectedTrack) || p.tracks[0],
        c = t?.clips.find((c) => c.id === selectedClip) || t?.clips[0];
      if (!c) {
        notify("Select a clip first.");
        return;
      }
      if (action === "copy") {
        clipboard.current = structuredClone(c);
        notify("Clip copied");
        return;
      }
      if (action === "paste") {
        if (!clipboard.current) {
          notify("Copy a clip first.");
          return;
        }
        const copy = {
          ...structuredClone(clipboard.current),
          id: uid(),
          start: beat.current,
        };
        if (!copy.audio && !t.patterns.some((p) => p.id === copy.pattern)) {
          notify("Paste MIDI clips into their original track.");
          return;
        }
        edit((p) => {
          p.tracks.find((x) => x.id === t.id)!.clips.push(copy);
        });
        setSelectedClip(copy.id);
        return;
      }
      if (action === "split") {
        const at = Math.round(beat.current * 4) / 4;
        if (at <= c.start || at >= c.start + c.length) {
          notify("Place the playhead inside the selected clip to split.");
          return;
        }
      }
      edit((p) => {
        const tr = p.tracks.find((x) => x.id === t.id)!;
        if (action === "delete")
          tr.clips = tr.clips.filter((x) => x.id !== c.id);
        if (action === "duplicate") {
          const copy = {
            ...structuredClone(c),
            id: uid(),
            start: c.start + c.length,
          };
          tr.clips.push(copy);
          setSelectedClip(copy.id);
        }
        if (action === "split") {
          const at = Math.round(beat.current * 4) / 4,
            original = tr.clips.find((x) => x.id === c.id)!,
            [left, right] = splitClip(
              c,
              at,
              p.bpm,
              c.audio ? audioAssets.get(c.audio)?.duration : undefined,
            );
          tr.clips.push(right);
          Object.assign(original, left);
        }
      });
    },
    [selectedTrack, selectedClip, edit, notify],
  );
  const save = useCallback(async () => {
    try {
      await saveProject(current.current);
      download(
        await projectFile(current.current),
        `${current.current.name}.nocturne`,
      );
      setSaved("Saved locally");
      notify("Project saved with its audio. Keep this file as your backup.");
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Could not save the project. Check available browser storage.",
      );
    }
  }, [notify]);
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        modal
      )
        return;
      const ctrl = e.ctrlKey || e.metaKey,
        key = e.key.toLowerCase();
      if (e.code === "Space") {
        e.preventDefault();
        void togglePlay();
      }
      if (ctrl && ["z", "s", "c", "v", "d"].includes(key)) {
        e.preventDefault();
        if (key === "z") {
          if (e.shiftKey) redo();
          else undo();
        }
        if (key === "s") void save();
        if (key === "c") clipAction("copy");
        if (key === "v") clipAction("paste");
        if (key === "d") clipAction("duplicate");
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (selectedNote)
          edit((p) => {
            for (const t of p.tracks)
              for (const pat of t.patterns)
                pat.notes = pat.notes.filter((n) => n.id !== selectedNote);
          });
        else clipAction("delete");
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [togglePlay, undo, redo, clipAction, save, selectedNote, edit, modal]);
  const load = (p: Project) => {
    if (recordingOwner.current || projectLoading.current) {
      notify(
        "Finish the current take or project load before changing projects.",
      );
      return false;
    }
    stop();
    history.current.push(current.current);
    future.current = [];
    current.current = p;
    setProject(p);
    setSelectedTrack("");
    setSelectedClip("");
    setSelectedNote("");
    setModal("");
    return true;
  };
  const changeProject = async (
    readProject: () => Promise<Project | undefined>,
  ) => {
    if (recordingOwner.current || projectLoading.current) {
      notify(
        "Finish the current take or project load before opening a project.",
      );
      return false;
    }
    projectLoading.current = true;
    try {
      const p = await readProject();
      projectLoading.current = false;
      return p ? load(p) : false;
    } finally {
      projectLoading.current = false;
    }
  };
  const newProject = (index: number) => {
    const next = createProject(index);
    if (index === 5) {
      next.tracks[0].name = instrumentName(next.tracks[0].instrument);
      next.markers = [];
    }
    if (load(next))
      notify(
        index === 5
          ? "Empty canvas is ready. Add notes, make an idea, or add a drum kit to hear sound."
          : `${templatesName(index)} is ready. Press Space to play.`,
      );
  };
  const startRecording = async (
    device: string,
    countIn: boolean,
    targetId = "",
  ) => {
    if (recordingOwner.current || projectLoading.current) {
      notify("Wait for the current take or project load to finish.");
      return;
    }
    recordingOwner.current = current.current;
    recordingTarget.current = targetId;
    const owner = current.current,
      bpm = owner.bpm,
      start = beat.current,
      target = owner.tracks.find((t) => t.id === targetId);
    if (
      (!target && owner.tracks.length >= 128) ||
      start >= 256 * owner.beatsPerBar
    ) {
      recordingOwner.current = null;
      notify(
        "Choose an existing vocal track or move the playhead inside the 256-bar recording range.",
      );
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: device ? { exact: device } : undefined,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      stream.current = media;
      await engine.init();
      engine.stop();
      setPlaying(false);
      setModal("");
      if (countIn) {
        notify("Count-in: 4 beats…");
        for (let i = 0; i < 4; i++) {
          void engine.preview("rim", i === 0 ? 84 : 72, 0.05);
          await new Promise((r) => setTimeout(r, 60_000 / bpm));
        }
      }
      const rec = new MediaRecorder(media),
        chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = async () => {
        media.getTracks().forEach((t) => t.stop());
        stream.current = null;
        const id = uid();
        try {
          const buffer = await engine.importAudio(
              new Blob(chunks, { type: rec.mimeType }),
              id,
            ),
            t = target || makeTrack("grand", current.current.tracks.length),
            take: Clip = {
              id: uid(),
              name: `Take ${(t.takes?.length || 0) + 1}`,
              pattern: t.patterns[0].id,
              audio: id,
              start,
              length: Math.min(
                (buffer.duration * bpm) / 60,
                256 * owner.beatsPerBar - start,
              ),
              offset: 0,
              pitch: 0,
              speed: 1,
              reverse: false,
              fade: 0.015,
            };
          let phraseId = "";
          edit((p) => {
            let tr = p.tracks.find((x) => x.id === t.id);
            if (!tr) {
              // A deleted destination still belongs to history. Never mutate
              // its captured object when bringing it back with the new take.
              tr = structuredClone(t);
              if (!target) {
                tr.name = `Vocals ${p.tracks.filter((x) => x.takes).length + 1}`;
                tr.clips = [];
                tr.effects = [
                  {
                    id: uid(),
                    type: "Compressor",
                    amount: 0.35,
                    enabled: true,
                  },
                ];
              }
              p.tracks.push(tr);
            }
            tr.takes ||= structuredClone(tr.clips.filter((c) => c.audio));
            tr.takes.push(take);
            phraseId = compTake(tr, take, start, start + take.length)!.id;
            p.bars = Math.max(
              p.bars,
              Math.ceil((start + take.length) / p.beatsPerBar),
            );
          });
          select(t.id, phraseId);
          beat.current = start;
          setPosition(start);
          setPanel("pitch");
          notify(
            "Take captured. Choose phrases from earlier takes in the Inspector.",
          );
        } catch {
          notify(
            "The recording could not be decoded. Try another browser or input device.",
          );
        } finally {
          recordingOwner.current = null;
        }
      };
      recorder.current = rec;
      rec.start(250);
      micStart.current = Date.now();
      setRecordSeconds(0);
      setRecording(true);
      const recordingProject = recordingMix(current.current, targetId, bpm);
      await engine.play(recordingProject, start);
      setPlaying(true);
    } catch (error) {
      if (recorder.current?.state === "recording") {
        recorder.current.onstop = null;
        recorder.current.stop();
      }
      setRecording(false);
      recordingOwner.current = null;
      stream.current?.getTracks().forEach((t) => t.stop());
      notify(
        error instanceof DOMException && error.name === "NotAllowedError"
          ? "Microphone access was denied. Allow it in your browser, then try again."
          : "Recording is unavailable. Check your microphone and browser permissions.",
      );
    }
  };
  const finishRecording = () => {
    if (recorder.current?.state === "recording") recorder.current.stop();
    setRecording(false);
    engine.stop();
    setPlaying(false);
  };
  const closeModal = useCallback(() => setModal(""), []);
  return {
    project,
    track,
    clip,
    pattern,
    edit,
    select,
    selectedNote,
    setSelectedNote,
    playing,
    position,
    panel,
    setPanel,
    modal,
    setModal,
    saved,
    toast,
    notify,
    history,
    future,
    undo,
    redo,
    stop,
    togglePlay,
    seek,
    addInstrument,
    addSound,
    importAudio,
    clipAction,
    save,
    load,
    changeProject,
    newProject,
    startRecording,
    finishRecording,
    recording,
    recordSeconds,
    closeModal,
    editorProps: {
      select,
      project,
      track,
      clip,
      pattern,
      edit,
      notify,
      selectedNote,
      setSelectedNote,
      playing,
      position,
    },
  };
}
function templatesName(index: number) {
  return [
    "Midnight in motion",
    "Blue hour",
    "Concrete echoes",
    "Golden cassette",
    "Neon horizons",
    "Empty canvas",
  ][index];
}
