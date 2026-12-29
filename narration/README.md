# Narration scripts

What is said and who says it are kept apart, so the voice or the character can change for the whole school while the script stays.

- **`<chapter>.srt`**: every line the guide can say in that chapter, in lesson order. Any subtitle program opens it. The times only
  show the order and a rough length, because the lesson waits for the child.
- **`voice.json`**: the one voice (and speaker) for every script here.

## A new chapter

1. Give the chapter a function that lists its spoken words (`apps/web/lib/lightNarration.ts` is the example) and add it to
   `scripts/write-narration-scripts.mjs`.
2. `npm run narration:scripts` writes the SRT. The lesson's own words are the source: change them there, then run it again.
3. Copy the "keeps the script the same as the lesson" test in `tests/unit/narration-script.test.ts`.
4. When the owner has approved recording: `npm run narration:record -- <chapter>`. It sends the words to an online speech service.

## Another voice for the school

1. Change `voice.json`.
2. With the owner's approval: `npm run narration:record -- --all-chapters --again`. Clips are named after their words, so the new
   ones replace the old ones and no lesson changes.
3. Change `NARRATION_ASSET_VERSION` in `apps/web/components/simulations/narrationAudio.ts`, or browsers may keep playing the old clips.

A new character also needs a new `speaker`, a new model, and new words in the lines that say the character's name.

**Not covered yet:** chapters made before 2026-12-29 have clips but no SRT, so `--all-chapters` does not reach them.
