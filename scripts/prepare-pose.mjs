import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  writeFile,
} from "node:fs/promises";
import { createHash } from "node:crypto";

const dir = "public/pose";
const wasm = "node_modules/@mediapipe/tasks-vision/wasm";
const file = dir + "/lite.task";
const digest =
  "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a";
const valid = (bytes) =>
  createHash("sha256").update(bytes).digest("hex") === digest;

await mkdir(dir, { recursive: true });
for (const name of await readdir(wasm))
  await copyFile(wasm + "/" + name, dir + "/" + name);

if (!(await readFile(file).then(valid, () => false))) {
  try {
    const res = await fetch(
      "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
      { signal: AbortSignal.timeout(15000) },
    );
    const data = new Uint8Array(await res.arrayBuffer());
    if (!res.ok || !valid(data)) throw new Error();
    await writeFile(file, data);
  } catch {
    console.warn(
      "Pose model download or verification failed. Skeleton unavailable. Retry with npm run predev.",
    );
  }
}
