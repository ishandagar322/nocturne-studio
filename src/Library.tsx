import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Play,
  Plus,
  Star,
  ChevronRight,
  SlidersHorizontal,
  AudioLines,
  Piano,
  FolderOpen,
} from "lucide-react";
import { engine, synthBuffer } from "./audio";
import { instruments, isDrum, keys, library } from "./model";
import type { Sound } from "./model";
import { IconButton, Waveform } from "./ui";
export default function Library({
  addSound,
  addInstrument,
  importAudio,
}: {
  addSound: (s: Sound) => void;
  addInstrument: (id: string) => void;
  importAudio: () => void;
}) {
  const [tab, setTab] = useState("Sounds"),
    [search, setSearch] = useState(""),
    [category, setCategory] = useState("All sounds"),
    [kind, setKind] = useState("All"),
    [bpm, setBpm] = useState(""),
    [key, setKey] = useState(""),
    [filters, setFilters] = useState(false),
    [preview, setPreview] = useState("");
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("nocturne-favorites") || "[]");
    } catch {
      return [];
    }
  });
  const results = useMemo(
    () =>
      library.filter(
        (s) =>
          `${s.name} ${s.instrument}`
            .toLowerCase()
            .includes(search.toLowerCase()) &&
          (category === "All sounds" ||
            (category === "Favorites"
              ? favorites.includes(s.id)
              : s.category === category)) &&
          (kind === "All" || s.loop === (kind === "Loops")) &&
          (!bpm || !s.loop || Math.abs(s.bpm - +bpm) <= 10) &&
          (!key ||
            isDrum(s.instrument) ||
            s.category === "FX" ||
            s.key === +key),
      ),
    [search, category, favorites, kind, bpm, key],
  );
  useEffect(() => () => engine.stopPreview(), []);
  const toggle = (id: string) =>
    setFavorites((old) => {
      const next = old.includes(id)
        ? old.filter((x) => x !== id)
        : [...old, id];
      localStorage.setItem("nocturne-favorites", JSON.stringify(next));
      return next;
    });
  return (
    <aside className="library">
      <div className="library-heading">
        <span>YOUR SOUND STARTS HERE</span>
        <SlidersHorizontal size={13} />
      </div>
      <div className="segmented">
        <button
          className={tab === "Sounds" ? "selected" : ""}
          onClick={() => setTab("Sounds")}
        >
          <AudioLines size={14} />
          Sounds
        </button>
        <button
          className={tab === "Instruments" ? "selected" : ""}
          onClick={() => setTab("Instruments")}
        >
          <Piano size={14} />
          Instruments
        </button>
      </div>
      <label className="search">
        <Search size={15} />
        <input
          placeholder="Find your next sound…"
          aria-label="Search library"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <kbd>⌕</kbd>
      </label>
      {tab === "Sounds" ? (
        <>
          <nav className="categories">
            {[
              "All sounds",
              "Favorites",
              "Drums",
              "Bass",
              "Melodic",
              "Textures",
              "FX",
            ].map((c) => (
              <button
                key={c}
                className={category === c ? "selected" : ""}
                onClick={() => setCategory(c)}
              >
                <span>
                  {c === "Favorites" ? (
                    <Star size={13} />
                  ) : (
                    <ChevronRight size={12} />
                  )}
                  {c}
                </span>
                <small>
                  {c === "All sounds"
                    ? library.length
                    : c === "Favorites"
                      ? favorites.length
                      : library.filter((s) => s.category === c).length}
                </small>
              </button>
            ))}
          </nav>
          <div className="library-filter">
            <div className="filter-pills">
              {["All", "Loops", "One-shots"].map((k) => (
                <button
                  key={k}
                  onClick={() => setKind(k)}
                  className={kind === k ? "selected" : ""}
                >
                  {k}
                </button>
              ))}
            </div>
            <IconButton
              label="Filter BPM and key"
              active={filters}
              onClick={() => setFilters(!filters)}
            >
              <SlidersHorizontal size={13} />
            </IconButton>
          </div>
          {filters && (
            <div className="filter-fields">
              <input
                aria-label="Filter BPM within ten"
                type="number"
                placeholder="BPM ±10"
                min="40"
                max="240"
                value={bpm}
                onChange={(e) => setBpm(e.target.value)}
              />
              <select
                aria-label="Filter key"
                value={key}
                onChange={(e) => setKey(e.target.value)}
              >
                <option value="">All keys</option>
                {keys.map((k, i) => (
                  <option key={k} value={i}>
                    {k} minor
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="sound-count">
            {results.length} original sounds <span>Drag to arrange</span>
          </div>
          {(search ||
            category !== "All sounds" ||
            kind !== "All" ||
            bpm ||
            key) && (
            <button
              className="small-button library-clear"
              onClick={() => {
                setSearch("");
                setCategory("All sounds");
                setKind("All");
                setBpm("");
                setKey("");
              }}
            >
              Clear library filters
            </button>
          )}
          <div className="sound-list">
            {results.map((s) => (
              <div
                className={`sound-row ${preview === s.id ? "previewing" : ""}`}
                key={s.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("application/nocturne-sound", s.id);
                  e.dataTransfer.effectAllowed = "copy";
                }}
              >
                <IconButton
                  label={`Preview ${s.name}`}
                  onClick={() => {
                    if (preview === s.id) {
                      engine.stopPreview();
                      setPreview("");
                      return;
                    }
                    setPreview(s.id);
                    void engine
                      .previewSound(s, () =>
                        setPreview((old) => (old === s.id ? "" : old)),
                      )
                      .catch(() =>
                        setPreview((old) => (old === s.id ? "" : old)),
                      );
                  }}
                >
                  <Play
                    size={12}
                    fill={preview === s.id ? "currentColor" : "none"}
                  />
                </IconButton>
                <div
                  className="sound-details"
                  onDoubleClick={() => addSound(s)}
                >
                  <strong>{s.name}</strong>
                  <span>
                    {s.loop
                      ? `${s.bpm} BPM · ${keys[s.key]} min · Loop`
                      : `${s.category} · One-shot`}
                  </span>
                  <SoundThumbnail sound={s} />
                </div>
                <div className="sound-actions">
                  <IconButton
                    label={`Favorite ${s.name}`}
                    active={favorites.includes(s.id)}
                    onClick={() => toggle(s.id)}
                  >
                    <Star
                      size={11}
                      fill={favorites.includes(s.id) ? "currentColor" : "none"}
                    />
                  </IconButton>
                  <IconButton
                    label={`Add ${s.name}`}
                    onClick={() => addSound(s)}
                  >
                    <Plus size={13} />
                  </IconButton>
                </div>
              </div>
            ))}
            {!results.length && (
              <div className="empty-small">
                No sounds found.
                <br />
                Try a broader search or clear filters.
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="instrument-list">
          {["Keys", "Synths", "Strings", "Textures", "Drums", "Bass", "FX"].map(
            (group) => (
              <section key={group}>
                <h4>{group}</h4>
                {instruments
                  .filter(
                    (i) =>
                      i[0] === group &&
                      i[2].toLowerCase().includes(search.toLowerCase()),
                  )
                  .map(([, id, name]) => (
                    <div
                      className="instrument-row"
                      key={id}
                      draggable
                      onDragStart={(e) =>
                        e.dataTransfer.setData(
                          "application/nocturne-instrument",
                          id,
                        )
                      }
                    >
                      <IconButton
                        label={`Preview ${name}`}
                        onClick={() => void engine.preview(id, 60)}
                      >
                        <Play size={12} />
                      </IconButton>
                      <span>{name}</span>
                      <IconButton
                        label={`Add ${name} instrument`}
                        onClick={() => addInstrument(id)}
                      >
                        <Plus size={14} />
                      </IconButton>
                    </div>
                  ))}
              </section>
            ),
          )}
        </div>
      )}
      <button className="import-button" onClick={importAudio}>
        <FolderOpen size={15} /> Import your audio <span>+</span>
      </button>
      <div className="library-footer">
        <i />
        Original synthesis. Yours to create with.
      </div>
    </aside>
  );
}
function SoundThumbnail({ sound }: { sound: Sound }) {
  const values = useMemo(() => {
    const ctx = new OfflineAudioContext(1, 1, 8000);
    return synthBuffer(
      ctx,
      sound.instrument,
      sound.category === "Bass" ? 33 + sound.key : 48 + sound.key,
      0.2,
      sound.variant,
    ).getChannelData(0);
  }, [sound]);
  return (
    <div className="mini-wave">
      <Waveform values={values} />
    </div>
  );
}
