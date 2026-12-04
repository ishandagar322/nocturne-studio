import type { Project, Track, Clip, Pattern } from "./model";
export type Edit = (fn: (p: Project) => void, history?: boolean) => void;
export type EditorProps = {
  project: Project;
  track: Track;
  clip?: Clip;
  pattern: Pattern;
  edit: Edit;
  notify: (s: string) => void;
  selectedNote: string;
  setSelectedNote: (id: string) => void;
  select: (track: string, clip?: string) => void;
  playing: boolean;
  position: number;
};
