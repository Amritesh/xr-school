import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { floatScript } from "../apps/web/lib/float/floatNarration.ts";
import { lightScript } from "../apps/web/lib/lightNarration.ts";
import { pollenScript } from "../apps/web/lib/pollen/pollenNarration.ts";
import { solarScript } from "../apps/web/lib/solar/solarNarration.ts";
import { toSrt } from "../apps/web/lib/narrationScript.ts";

// Writes narration/<chapter>.srt from the words in each lesson: npm run narration:scripts
// A new chapter adds its own line here. Nothing is recorded or sent anywhere.
const CHAPTERS = {
  "float-or-sink": floatScript,
  "light-and-mirrors": lightScript,
  "plant-pollination": pollenScript,
  "solar-system": solarScript,
};

await mkdir(resolve("narration"), { recursive: true });
for (const [chapter, script] of Object.entries(CHAPTERS)) {
  const lines = script();
  await writeFile(resolve("narration", `${chapter}.srt`), toSrt(lines), "utf8");
  console.log(`narration/${chapter}.srt: ${lines.length} lines`);
}
