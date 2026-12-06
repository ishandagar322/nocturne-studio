// Physical QWERTY positions form a chromatic piano, independent of Caps Lock.
export const pianoKeys = [
  ["KeyA", "A"],
  ["KeyW", "W"],
  ["KeyS", "S"],
  ["KeyE", "E"],
  ["KeyD", "D"],
  ["KeyF", "F"],
  ["KeyT", "T"],
  ["KeyG", "G"],
  ["KeyY", "Y"],
  ["KeyH", "H"],
  ["KeyU", "U"],
  ["KeyJ", "J"],
  ["KeyK", "K"],
  ["KeyO", "O"],
  ["KeyL", "L"],
  ["KeyP", "P"],
  ["Semicolon", ";"],
] as const;

export function keyboardPitch(code: string, octave: number) {
  const offset = pianoKeys.findIndex(([key]) => key === code);
  return offset < 0 ? null : (octave + 1) * 12 + offset;
}

export function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      !!target.closest(
        'input, textarea, select, [role="textbox"], [role="searchbox"], [role="combobox"], [contenteditable="true"], [contenteditable="plaintext-only"]',
      ))
  );
}
