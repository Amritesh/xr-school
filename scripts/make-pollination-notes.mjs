import { writeFile, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

// Takes the four pictures for "Remember this" from the chapter's own scenes, without panels or Pixi, and makes no sound.
//   node scripts/make-pollination-notes.mjs http://localhost:3081      (with the site running there)
// Each picture: stage, step of that stage, its beat, seconds to wait, and what to cut out of a 1440x860 page.
const PICTURES = {
  pollination: ['explain', 1, 0, 4.5, [440, 180, 630, 378]],
  fertilisation: ['explain', 4, 2, 2.5, [430, 250, 800, 480]],
  fruit: ['explain', 4, 3, 4.5, [350, 290, 900, 540]],
  plants: ['intro', 1, 0, 7.5, [300, 60, 1000, 600]],
};
const folder = resolve("apps/web/public/models/plant-pollination");
const browser = await chromium.launch({ args: ["--mute-audio", "--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 1 });
await page.goto(`${process.argv[2] ?? "http://localhost:3000"}/labs/plant-pollination`, { waitUntil: "domcontentloaded" });
await page.waitForSelector("[data-testid=pollen-lesson][data-ready=true]", { timeout: 60_000 });
await page.getByRole("button", { name: /explore in browser/i }).first().click();
await page.waitForFunction(() => window.pollenTest.world().look() === 0, null, { timeout: 30_000 }); // the finer copies are there
await page.addStyleTag({ content: "body * { visibility: hidden !important } canvas { visibility: visible !important }" });
const entries = JSON.parse(await readFile(resolve(folder, "SOURCES.json"), "utf8")).filter(({ file }) => !file.startsWith("note-"));
for (const [name, [stage, index, beat, seconds, [x, y, width, height]]] of Object.entries(PICTURES)) {
  await page.evaluate(([to, at, part]) => {
    const lesson = window.pollenTest;
    lesson.jump(to);
    const state = lesson.state();
    lesson.put({ ...state, progress: { ...state.progress, [to]: at }, beat: part });
    lesson.world().pixi.visible = false;
  }, [stage, index, beat]);
  await page.waitForTimeout(seconds * 1000);
  const small = await browser.newPage();
  const shot = (await page.screenshot({ clip: { x, y, width, height } })).toString("base64");
  const data = await small.evaluate(async source => {
    const picture = new Image();
    picture.src = source;
    await picture.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: 732, height: 440 });
    canvas.getContext("2d").drawImage(picture, 0, 0, 732, 440);
    return canvas.toDataURL("image/jpeg", 0.84).split(",")[1];
  }, `data:image/png;base64,${shot}`);
  await small.close();
  const bytes = Buffer.from(data, "base64");
  await writeFile(resolve(folder, `note-${name}.jpg`), bytes);
  entries.push({ file: `note-${name}.jpg`, source: "scripts/make-pollination-notes.mjs", author: "XR School project", license: "XR-School-original", modifications: "Picture of the chapter's own scene", bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
  console.log(name, bytes.length);
}
await writeFile(resolve(folder, "SOURCES.json"), `${JSON.stringify(entries, null, 2)}\n`);
await browser.close();
