import { readFile, writeFile } from "node:fs/promises";

// signalsmith-stretch 1.3.2 discards scheduled future automation when it
// should discard only elapsed segments. Offline rendering queues the whole
// pitch contour up front, so this otherwise applies only the final pitch.
// Keep this one-line glue fix explicit, version-pinned and fail-closed.
// The DSP/WASM is unmodified. tests/tuning.spec.ts tests varying contours.
const file = new URL(
  "../node_modules/signalsmith-stretch/SignalsmithStretch.mjs",
  import.meta.url,
);
const original =
  "let currentMapSegment = this.timeMap[0];\n\t\t\t\t\twhile (this.timeMap.length > 1 && this.timeMap[1].output <= outputTime) {";
const fixed = original.replace("<= outputTime", "<= currentTime");
const code = await readFile(file, "utf8");
if (!code.includes(fixed)) {
  if (code.split(original).length !== 2)
    throw new Error(
      "Signalsmith scheduling patch no longer matches. Review the upstream update before building.",
    );
  await writeFile(file, code.replace(original, fixed));
}
