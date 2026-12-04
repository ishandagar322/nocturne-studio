import { audioAssets, wav } from "./audio";
import { uid, validateProject } from "./model";
import type { Project } from "./model";
export const PROJECT_FILE_LIMIT = 200_000_000;
const sizeError = () =>
  new Error(
    "Project backups support up to 200 MB. Export audio stems and save a shorter session before creating a backup.",
  );

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("nocturne-studio", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("projects");
      req.result.createObjectStore("audio");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function read<T>(store: string, key: string): Promise<T | undefined> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = d.transaction(store).objectStore(store).get(key);
    req.onsuccess = () => {
      resolve(req.result);
      d.close();
    };
    req.onerror = () => {
      reject(req.error);
      d.close();
    };
  });
}
export async function saveProject(project: Project) {
  migrateIdentity(project);
  const d = await db();
  const ids = new Set(
    project.tracks.flatMap((t) =>
      [...t.clips, ...(t.takes || [])].flatMap((c) =>
        c.audio ? [c.audio] : [],
      ),
    ),
  );
  const tx = d.transaction(["projects", "audio"], "readwrite");
  tx.objectStore("projects").put(project, "autosave");
  for (const id of ids) {
    const buffer = audioAssets.get(id);
    if (buffer)
      tx.objectStore("audio").put(
        {
          sampleRate: buffer.sampleRate,
          channels: Array.from({ length: buffer.numberOfChannels }, (_, i) =>
            buffer.getChannelData(i).slice(),
          ),
        },
        id,
      );
  }
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => {
      d.close();
      resolve();
    };
    tx.onerror = () => {
      d.close();
      reject(tx.error);
    };
  });
  try {
    const recent = JSON.parse(
      localStorage.getItem("nocturne-recents") || "[]",
    ) as { name: string; date: string; project: Project }[];
    localStorage.setItem(
      "nocturne-recents",
      JSON.stringify(
        [
          { name: project.name, date: new Date().toISOString(), project },
          ...recent.filter((x) => x.project.id !== project.id),
        ].slice(0, 8),
      ),
    );
  } catch {
    /* Recent metadata must not invalidate a committed IndexedDB save. */
  }
}
export async function restoreProject(project?: Project) {
  const p = project || (await read<Project>("projects", "autosave"));
  if (!p || !validateProject(p)) return undefined;
  migrateIdentity(p);
  const ids = new Set(
    p.tracks.flatMap((t) =>
      [...t.clips, ...(t.takes || [])].flatMap((c) =>
        c.audio ? [c.audio] : [],
      ),
    ),
  );
  // Restoring does not unlock playback or request microphone permission.
  for (const id of ids) {
    const stored = await read<{ sampleRate: number; channels: Float32Array[] }>(
      "audio",
      id,
    );
    if (stored) {
      const b = new AudioBuffer({
        numberOfChannels: stored.channels.length,
        length: stored.channels[0].length,
        sampleRate: stored.sampleRate,
      });
      stored.channels.forEach((c, i) =>
        b.copyToChannel(new Float32Array(c), i),
      );
      audioAssets.set(id, b);
    }
  }
  return p;
}
function migrateIdentity(project: Project) {
  if (project.id) return;
  const signature = JSON.stringify(project);
  project.id = uid();
  try {
    const recent = JSON.parse(
      localStorage.getItem("nocturne-recents") || "[]",
    ) as { project: Project }[];
    let changed = false;
    for (const entry of recent)
      if (!entry.project.id && JSON.stringify(entry.project) === signature) {
        entry.project.id = project.id;
        changed = true;
      }
    if (changed)
      localStorage.setItem("nocturne-recents", JSON.stringify(recent));
  } catch {
    /* Quota/corruption in recents must not block project recovery. */
  }
}
export async function projectFile(project: Project) {
  const audio: Record<string, string> = {};
  const ids = new Set(
    project.tracks.flatMap((t) =>
      [...t.clips, ...(t.takes || [])].flatMap((c) =>
        c.audio ? [c.audio] : [],
      ),
    ),
  );
  for (const id of ids)
    if (!audioAssets.has(id))
      throw new Error(
        "An audio clip is unavailable. Recover its audio before creating a portable backup.",
      );
  const estimate =
    JSON.stringify(project).length +
    Array.from(ids).reduce((total, id) => {
      const b = audioAssets.get(id);
      return (
        total +
        (b
          ? Math.ceil((44 + b.length * b.numberOfChannels * 3) / 3) * 4 + 200
          : 0)
      );
    }, 0);
  if (estimate > PROJECT_FILE_LIMIT) throw sizeError();
  for (const t of project.tracks)
    for (const c of [...t.clips, ...(t.takes || [])])
      if (c.audio && audioAssets.has(c.audio) && !audio[c.audio]) {
        const blob = wav(audioAssets.get(c.audio)!, 24);
        audio[c.audio] = await new Promise<string>((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(fr.result as string);
          fr.onerror = reject;
          fr.readAsDataURL(blob);
        });
      }
  const result = new Blob([JSON.stringify({ ...project, audio })], {
    type: "application/json",
  });
  if (result.size > PROJECT_FILE_LIMIT) throw sizeError();
  return result;
}
export async function openProject(file: File) {
  if (file.size > PROJECT_FILE_LIMIT) throw sizeError();
  const value = JSON.parse(await file.text()) as Project & {
    audio?: Record<string, string>;
  };
  if (!validateProject(value))
    throw new Error("This is not a valid Nocturne project.");
  value.id = uid();
  const audio =
    (value as Project & { audio?: Record<string, string> }).audio || {};
  const ids = new Set(
    value.tracks.flatMap((t) =>
      [...t.clips, ...(t.takes || [])].flatMap((c) =>
        c.audio ? [c.audio] : [],
      ),
    ),
  );
  const imported = new Map<string, { id: string; buffer: AudioBuffer }>();
  for (const id of ids) {
    const data = audio[id];
    if (typeof data !== "string" || !data.startsWith("data:audio/wav;base64,"))
      throw new Error("Invalid audio data in project.");
    const binary = atob(data.split(",")[1]),
      arr = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    imported.set(id, {
      id: uid(),
      buffer: decodeBackupWav(arr.buffer),
    });
  }
  // Commit only after every asset has decoded. Imported IDs never enter the shared namespace.
  for (const t of value.tracks)
    for (const c of [...t.clips, ...(t.takes || [])])
      if (c.audio) c.audio = imported.get(c.audio)!.id;
  for (const { id, buffer } of imported.values()) audioAssets.set(id, buffer);
  delete (value as Project & { audio?: unknown }).audio;
  return value;
}
// Backups contain our own PCM WAV format. Decode samples directly, because
// decodeAudioData would resample to the decoding context's rate.
function decodeBackupWav(bytes: ArrayBuffer) {
  const view = new DataView(bytes),
    text = (offset: number, count: number) =>
      String.fromCharCode(...new Uint8Array(bytes, offset, count));
  if (bytes.byteLength < 44 || text(0, 4) !== "RIFF" || text(8, 4) !== "WAVE")
    throw new Error("Invalid backup WAV.");
  let channels = 0,
    rate = 0,
    bits = 0,
    dataStart = 0,
    dataLength = 0;
  for (let offset = 12; offset + 8 <= bytes.byteLength;) {
    const size = view.getUint32(offset + 4, true),
      kind = text(offset, 4),
      start = offset + 8;
    if (start + size > bytes.byteLength)
      throw new Error("Truncated backup WAV.");
    if (kind === "fmt ") {
      if (size < 16 || view.getUint16(start, true) !== 1)
        throw new Error("Backup WAV must contain PCM.");
      channels = view.getUint16(start + 2, true);
      rate = view.getUint32(start + 4, true);
      bits = view.getUint16(start + 14, true);
    }
    if (kind === "data") {
      dataStart = start;
      dataLength = size;
    }
    offset = start + size + (size % 2);
  }
  if (
    channels < 1 ||
    channels > 32 ||
    rate < 8000 ||
    rate > 192000 ||
    ![16, 24, 32].includes(bits) ||
    !dataLength ||
    dataLength % ((channels * bits) / 8)
  )
    throw new Error("Invalid backup WAV format.");
  const length = dataLength / ((channels * bits) / 8),
    buffer = new AudioBuffer({
      numberOfChannels: channels,
      sampleRate: rate,
      length,
    });
  for (let channel = 0; channel < channels; channel++) {
    const dest = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      const offset = dataStart + ((i * channels + channel) * bits) / 8;
      const sample =
        bits === 16
          ? view.getInt16(offset, true)
          : bits === 32
            ? view.getInt32(offset, true)
            : view.getUint8(offset) |
              (view.getUint8(offset + 1) << 8) |
              (view.getInt8(offset + 2) << 16);
      dest[i] = sample / 2 ** (bits - 1);
    }
  }
  return buffer;
}
