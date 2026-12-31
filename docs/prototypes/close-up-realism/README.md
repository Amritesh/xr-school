# Close-up realism: how the light realistic look works

**Status: approved by the owner on 31 December 2026. Used in Plant Pollination. The short rule for every chapter is in the [design language](../../simulation-design/xr-school-design-language.md), 7.2.1.**

Real detail goes where the child looks closely. Everything else keeps the simple style.

## Pictures

- `compare.jpg`: now, the new light version, and the first realistic test (too heavy)
- `red-flower.jpg`: the big teaching flower, now and new
- `light-*.jpg`: the new light version, full size
- `in-the-chapter.jpg`, `opening.jpg`: how it looks in the finished chapter

## The rule

1. **Two kinds of things.** *Close-up* things are what the child looks at or handles in this step. All other things are *background*.
2. **Background** keeps the simple style: colours and light already painted in, no live light, no live shadow. The ground may use one shared 512 px grain picture. Its colours are calmed a little so the two styles match.
3. **Close-up things** in a chapter share one colour picture (2048 px), one bump picture (1024 px), one sun, and one small sky picture for reflections. Thin things such as petals and leaves let light through.
4. **Detail lives in the pictures, not the shape.** Veins, pores and ribs are painted. Shapes stay simple.
5. **Pictures are made once and saved as files.** Never work out surface patterns live on the headset.
6. **Alike things are drawn together.** Leaves, bricks and grass are each one draw, with a small colour change for each copy.
7. **The sun's shadow is drawn once** and kept. It is drawn again only when something it falls from has moved.
8. **Load late, show only what is near.** The finer copies come after the lesson is ready, and a large one shows only while the child is near it. All of them share one picture, so nothing is loaded again from place to place. It is freed when the child leaves the chapter.
9. **Slow device: step down by itself.** First drop the bump pictures, then use the simple version. The lesson must work the same without them.
10. **No** glow effects, live reflections, see-through glass effects or full-screen effects.

## Limits for one view

| | Limit |
|---|---|
| Whole view, both eyes, with Pixi and boards | 120 draws, 250,000 triangles |
| Close-up things in one place | 20 draws for one eye, 60,000 triangles |
| Close-up pictures in memory | about 28 MB for the whole chapter |
| Shadow | one, 2048 x 1024 px, drawn once |

## Measured on 31 December 2026

Desktop PC with an RTX 4070, 3360 x 1760 points, one camera, time to finish one frame, median of five runs. These numbers compare the versions with each other. They do not say how fast a Quest will be.

| View | Simple style | New light version | First realistic test |
|---|---|---|---|
| Garden bed | 0.48 ms | 0.83 ms | 11.74 ms |
| Pumpkin | 0.59 ms | 1.03 ms | 10.16 ms |
| Yellow flower | 0.54 ms | 0.95 ms | 7.52 ms |

Garden bed: 29 draws and 230,217 triangles in the new version, against 4,414 draws and 1,146,802 triangles in the first test. Lesson boards and Pixi are not in these counts.

## Measured in the finished chapter

| | Simple garden | Light realistic look |
|---|---|---|
| Most draws in the headset stand-in, both eyes, with Pixi and boards | 88 | 88 |
| Most triangles in one view (limit 250,000) | not measured again | 243,567 |
| Time for one frame, same PC and size as above, whole chapter page | 1.18 ms | 1.67 ms |
| Extra download | - | about 1.6 MB |

The frame times were taken while another program was using the graphics card, by switching between the looks, so compare them only with each other. The first step down (no bumps) took 1.56 ms, so it saves little; the simple garden is the step that really helps.

## Still to prove

- Speed on a real Quest, a real phone and a school laptop
- That a slow device really recovers after stepping down. The switch is tested; a real slow device is not.
