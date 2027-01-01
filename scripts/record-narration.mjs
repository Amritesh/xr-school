import { spawn } from "node:child_process";
import { readdir, readFile, rename, rm, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { clipsOf, fromSrt } from "../apps/web/lib/narrationScript.ts";

// Records the narration scripts (narration/*.srt) in the school's one voice (narration/voice.json).
//   npm run narration:record -- light-and-mirrors --list   only counts what is missing
//   npm run narration:record -- light-and-mirrors          records the lines that have no clip yet
//   npm run narration:record -- solar-system --even         also makes every silence in a clip half a second (needs ffmpeg)
//   npm run narration:record -- --all-chapters --again     every line of every script, after voice.json has changed
// Set NARRATION_PYTHON to the Python that has edge-tts. It sends the lesson's words to the online speech service, so ask first.
const PROFILE = JSON.parse(await readFile(resolve("narration/voice.json"), "utf8"));
const options = process.argv.slice(2);
const again = options.includes("--again");
const even = options.includes("--even");
const scripts = (await readdir(resolve("narration"))).filter((name) => name.endsWith(".srt")).map((name) => name.slice(0, -4));
const chapters = options.includes("--all-chapters") ? scripts : options.filter((option) => !option.startsWith("--"));
if (chapters.length === 0 || chapters.some((chapter) => !scripts.includes(chapter))) {
  console.error(`Name a chapter, or use --all-chapters. There are scripts for: ${scripts.join(", ")}`);
  process.exit(1);
}
const AT_ONCE = 6;
const TRIES = 4;
const folder = resolve("apps/web/public/narration");

const whole = async (path) => {
  const size = await stat(path).then((file) => file.size, () => 0);
  if (size < 1024) return false;
  const head = await readFile(path).then((bytes) => bytes.subarray(0, 2));
  return head[0] === 0xff && (head[1] & 0xe0) === 0xe0;
};

const lines = [];
for (const chapter of chapters) lines.push(...fromSrt(await readFile(resolve("narration", `${chapter}.srt`), "utf8")));
const clips = clipsOf(lines);
const waiting = [];
for (const [key, text] of clips) if (again || !(await whole(resolve(folder, `${key}.mp3`)))) waiting.push([key, text]);
console.log(`${clips.size} lines, ${waiting.length} to record in ${PROFILE.voice}`);

const failed = [];
/** The voice leaves a whole second between sentences and at the end: too long for a lesson that plays by itself. */
async function shorten(path) {
  const short = `${path}.mp3`;
  const code = await new Promise((done) => {
    const child = spawn("ffmpeg", ["-v", "error", "-y", "-f", "mp3", "-i", path, "-af", "silenceremove=stop_periods=-1:stop_duration=0.5:stop_threshold=-45dB", "-codec:a", "libmp3lame", "-b:a", "64k", "-write_xing", "0", "-id3v2_version", "0", short], { stdio: "ignore", timeout: 40_000 });
    child.on("error", () => done(-1));
    child.on("close", done);
  });
  if (code === 0 && (await whole(short))) { await rename(short, path); return true; }
  await rm(short, { force: true });
  return false;
}
async function record(key, text) {
  const part = resolve(folder, `${key}.${process.pid}.part`);
  // `say` in voice.json: names this voice says wrongly, spelled the way they sound. The page still shows the real spelling.
  const spoken = Object.entries(PROFILE.say ?? {}).reduce((words, [name, sound]) => words.replace(new RegExp(`\\b${name}\\b`, "g"), sound), text.replace(/(\d) cm\b/g, "$1 centimetres"));
  for (let attempt = 1; attempt <= TRIES; attempt += 1) {
    const code = await new Promise((done) => {
      const child = spawn(process.env.NARRATION_PYTHON ?? "python3", ["-m", "edge_tts", "--voice", PROFILE.voice,
        `--rate=${PROFILE.rate}`, `--pitch=${PROFILE.pitch}`, "--text", spoken, "--write-media", part], { stdio: "ignore", timeout: 40_000 });
      child.on("error", () => done(-1));
      child.on("close", done);
    });
    if (code === 0 && (await whole(part)) && (!even || (await shorten(part)))) return rename(part, resolve(folder, `${key}.mp3`));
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
