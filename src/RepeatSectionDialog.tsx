import { useState } from "react";
import { Copy } from "lucide-react";
import type { Clip, Project } from "./model";
import { sectionSummary } from "./repeatSection";
import type { SectionRepeat } from "./repeatSection";
import { Modal } from "./ui";

export default function RepeatSectionDialog({
  project,
  clip,
  close,
  apply,
}: {
  project: Project;
  clip?: Clip;
  close: () => void;
  apply: (options: SectionRepeat) => void;
}) {
  const [from, setFrom] = useState(
    String(
      Math.floor((clip?.start ?? project.loopStart) / project.beatsPerBar) + 1,
    ),
  );
  const [through, setThrough] = useState(
    String(
      Math.min(
        project.bars,
        Math.ceil(
          clip
            ? (clip.start + clip.length) / project.beatsPerBar
            : project.loopEnd / project.beatsPerBar,
        ),
      ),
    ),
  );
  const [copies, setCopies] = useState("1");
  const [name, setName] = useState("Verse");
  const options = {
    from: Number(from),
    through: Number(through),
    copies: Number(copies),
    name,
  };
  let summary: ReturnType<typeof sectionSummary> | undefined;
  let error = "";
  try {
    summary = sectionSummary(project, options);
  } catch (e) {
    error = (e as Error).message;
  }
  return (
    <Modal
      title="Turn your loop into a song."
      subtitle="Repeat a section across every track, all at once."
      close={close}
    >
      <form
        className="repeat-section-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (summary) apply(options);
        }}
      >
        <div className="two-fields">
          <label>
            Start bar
            <input
              type="number"
              min="1"
              max={project.bars}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label>
            End bar (included)
            <input
              type="number"
              min={Number(from) || 1}
              max={project.bars}
              value={through}
              onChange={(e) => setThrough(e.target.value)}
            />
          </label>
        </div>
        <div className="two-fields">
          <label>
            Extra copies
            <input
              type="number"
              min="1"
              max="16"
              value={copies}
              onChange={(e) => setCopies(e.target.value)}
            />
          </label>
          <label>
            New section name
            <input
              maxLength={64}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Verse, Hook, Outro…"
            />
          </label>
        </div>
        <div className="repeat-section-preview" aria-live="polite">
          {summary ? (
            <>
              <strong>
                {summary.clips} clips · {summary.tracks} tracks · {summary.bars}{" "}
                bars per copy
              </strong>
              <span>
                Copies go into bars {options.through + 1}–
                {options.through + summary.bars * options.copies}. Later music
                moves right—nothing is overwritten.
              </span>
            </>
          ) : (
            <span>{error}</span>
          )}
        </div>
        <p className="modal-note">
          Choose whole clips; widen the range if a clip crosses either edge. All
          track clips and automation in these bars are repeated together. Notes
          stay linked: edit a pattern to update its copies. Loop playback turns
          off so you can hear your whole song. Undo reverses this in one step.
        </p>
        <button
          className="primary-button full"
          type="submit"
          disabled={!summary}
        >
          <Copy size={15} />
          Repeat section
        </button>
      </form>
    </Modal>
  );
}
