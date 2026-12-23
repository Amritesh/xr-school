import { spawn } from "node:child_process";
import { readFile, rename, rm, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { everyLightLine } from "../apps/web/lib/lightNarration.ts";
import { narrationKey } from "../apps/web/lib/narrationKey.ts";

// Records every line Pixi can say in the Light chapter, in the same Neerja voice as the other chapters.
// Run from the repository root: NARRATION_PYTHON=python node --import tsx scripts/generate-light-narration.mjs
// It sends the lesson's words to the online speech service. Clips that already exist are kept; --list only counts.
const PROFILE = { voice: "en-IN-NeerjaExpressiveNeural", rate: "-8%", pitch: "-2Hz" };
const AT_ONCE = 6;
const TRIES = 4;
const folder = resolve("apps/web/public/narration");

const whole = async (path) => {
  const size = await stat(path).then((file) => file.size, () => 0);
  if (size < 1024) return false;
  const head = await readFile(path).then((bytes) => bytes.subarray(0, 2));
  return head[0] === 0xff && (head[1] & 0xe0) === 0xe0;
};

const lines = everyLightLine();
const clips = new Map(lines.map((text) => [narrationKey(text), text]));
if (clips.size !== lines.length) throw new Error("Two lines share one key");
const waiting = [];
for (const [key, text] of clips) if (!(await whole(resolve(folder, `${key}.mp3`)))) waiting.push([key, text]);
console.log(`${lines.length} lines, ${waiting.length} to record`);

const failed = [];
async function record(key, text) {
  const part = resolve(folder, `${key}.${process.pid}.part`);
  const spoken = text.replace(/(\d) cm\b/g, "$1 centimetres");
  for (let attempt = 1; attempt <= TRIES; attempt += 1) {
    const code = await new Promise((done) => {
      const child = spawn(process.env.NARRATION_PYTHON ?? "python3", ["-m", "edge_tts", "--voice", PROFILE.voice,
        `--rate=${PROFILE.rate}`, `--pitch=${PROFILE.pitch}`, "--text", spoken, "--write-media", part], { stdio: "ignore", timeout: 40_000 });
      child.on("error", () => done(-1));
      child.on("close", done);
    });
    if (code === 0 && (await whole(part))) return rename(part, resolve(folder, `${key}.mp3`));
    await rm(part, { force: true });
    await new Promise((done) => setTimeout(done, attempt * 2000));
  }
  failed.push(text);
}
if (!process.argv.includes("--list")) {
  let next = 0;
  let count = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (next < waiting.length) {
      await record(...waiting[next++]);
      if (++count % 50 === 0) console.log(`${count} of ${waiting.length}`);
    }
  }));
  if (failed.length > 0) {
    console.error(`${failed.length} not recorded:\n${failed.join("\n")}`);
    process.exitCode = 1;
  } else console.log("Every line is recorded.");
}
