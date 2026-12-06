# Nocturne Studio

A functional, local-first browser music workspace: React + TypeScript, actual Web Audio synthesis/processing, and IndexedDB project storage. No backend, account, external AI service, or API key required.

## Run

Use Node 24 (`nvm use` reads `.nvmrc`). In a Devin shell, run `source ~/.nvm/nvm.sh` first if Node is not on PATH.

```sh
npm install
npm run dev -- --host 0.0.0.0
```

Production: `npm run build`, then `npm start` (port 3000, overridden with `PORT`). The production server serves only `dist`. Microphone recording requires HTTPS or localhost. Current desktop Chrome/Edge is recommended.

## Checks

```sh
npm run build
npm run lint
npx playwright install chromium
npm test
```

The integration suite uses real OfflineAudioContext renders and checks sound generation, effects, routing, MIDI, persistence, pitch processing, and file encoding. It starts Vite on port 5173 if no server is running there. UI-driven validation is separate.

## Included

- Editable multitrack audio/MIDI timeline: move, resize, split, duplicate, copy/paste, delete, snapping, zoom, section markers, expandable length, loop region, colors/group labels, mute/solo, level/pan, undo/redo.
- Piano roll: note draw/drag/resize/erase, velocity, probability, duplicate, quantize, humanize, grid/octaves, scale locking/highlighting, chord insertion, and multiple patterns. While this editor is open, the computer keys `A W S E D F T G Y H U J K O L P ;` audition the selected track chromatically from C4; `Z` / `X` shift the playing octave. Scale lock also applies to keyboard playing. Hold multiple keys for chords; release each key to release its voice. This is audition only, not MIDI recording; procedural notes have an eight-second sustain window and samples keep their natural length. Typing controls, dialogs, menus, and modifier shortcuts do not play notes.
- 16/32-step drum rack, variable resolution, pages, swing, per-step velocity/chance, 808 pitch/length/glides, sound-variation reassignment, pattern duplication, and eight-channel kit insertion. Right-click or Shift-click an active step to edit it.
- 34 original synthesis presets, 352 sound variations (including 16 distinct voices per drum/808/Reese), five editable starter sessions, and an empty canvas. Search, BPM/key filters, favorites, stoppable audition, drag/drop, and personal audio import.
- Playable sampler in Instrument & FX: drop a library sound or load a selected audio clip, trim a chop, reverse it, set its root note, and play/sequence it chromatically. Sampler audio is included in autosave and portable projects.
- Actual Web Audio insert chains, bypass/reorder, ADSR/filter/tuning, 32 expandable mixer slots, four group buses, shared ambience sends, live meters, and master limiting.
- Browser microphone/interface input selection, count-in, same-track original takes and phrase comping in the Inspector, left/right trim, fades/reverse/tape-speed editing, granular stretching, selected-phrase monophonic pitch analysis, Natural/Hard tune correction with solo A/B previews, formant-preserving doubling and fixed-interval harmony layers.
- Volume/pan/cutoff automation breakpoints and local theory-based, editable MIDI generation for melodies/chords/bass/808/drums/textures.
- 16/24-bit WAV at 44.1/48 kHz; 128–320 kbps MP3; arranged MIDI import/export; loop/song ranges; WAV stems ZIP. Offline rendering shares playback's graph/scheduler.
- IndexedDB autosave/audio recovery, recent projects, portable `.nocturne` backups including audio, shortcuts, help, and resizable/hideable panels.

## First-version boundaries

This is a working browser studio, not yet a commercial-DAW replacement. Presets are procedural approximations, not multisampled acoustic instruments; vocal textures are synthesized, not human performances. The library is 352 synthesis variations, not hand-recorded samples. The generator is rule-based MIDI, not an AI model.

Effects are lightweight creative processors: EQ currently provides a low shelf, the de-esser is a fixed sibilance-band cut, and gating/transient processing are simplified. Pitch Lab uses local Signalsmith JS/WASM spectral processing with formant compensation. Natural follows the note centre to keep vibrato; Hard tune uses faster instantaneous correction. Choose the project key/scale before applying. Both work best on clean solo singing, not full mixes; retuning may still color difficult/noisy recordings and is not real-time monitoring. Original audio and Undo are preserved. Clip time-stretching is still granular and does not preserve formants. Library loop tempo matching initially uses tape speed, changing pitch.

`npm install`/`npm ci` applies a version-pinned one-line Signalsmith scheduling fix (`scripts/patch-stretch.mjs`) so offline rendering keeps every future pitch-contour point, not just the final one. The underlying DSP/WASM is unmodified. The integration suite includes real CC0 singing plus known-pitch vibrato and consonant regressions.

Live insert amounts update without restarting playback; insert changes rebuild only that track's processors, and bus routing keeps playing sources connected. The shared ambience send is wet-only. Master WAV/MP3 renders above −1 dBFS sample peak receive a single stereo-linked gain reduction before encoding (quiet mixes are unchanged). This prevents encoder clipping without flattening transients; it is not true-peak or loudness normalization. Stems retain their relative levels and are not individually normalized.

Not implemented: advanced take-lane comping/alignment, formant control, transparent realtime pitch correction, automatic key/tempo/chord detection, arbitrary automation targets/curves, plugin hosting, external MIDI devices, custom shortcuts, FLAC, cloud collaboration, or disk streaming. Group labels are not nested groups; actual shared level control uses buses. Recording latency depends on the browser/device; there is no automatic compensation. Large projects can use substantial CPU/RAM. Download a project backup before clearing browser storage. No service worker is registered.

## Architecture and deployment

Portable project backups are limited to 200 MB. Oversized sessions are refused before download; export stems and shorten the session before creating a backup.

`model.ts` defines serializable projects; `audio.ts` owns synthesis, scheduling, playback/offline graphs, and WAV serialization; `storage.ts` stores projects/audio; `useStudio.ts` owns editing/history/recording. Workspaces are separate React components. Pitch, MIDI, generation, and MP3/ZIP export are independent modules.

Audio stays on the device. The deployed app is organization-visible behind the Devin Apps authenticated proxy and depends on its managing session; archiving/ending that session takes it offline. See THIRD_PARTY_NOTICES.md for licenses and sound provenance.
