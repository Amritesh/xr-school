# Light and Mirrors: headset trial

Two stops, built first to find out whether the reflections look right and run smoothly on a Quest: the lake, and the blind bend. The address is `/labs/light-and-mirrors`. It is not in the catalogue or curriculum. There is no voice yet, only words.

## Open it on the Quest (same Wi-Fi as the PC)

VR only starts on a trusted address, so the Quest browser must be told once to trust the PC.

1. On the PC, start the built app from this folder: `npm --workspace apps/web run start -- --port 3061`. If Windows asks about the network, allow private networks only.
2. On the PC, run `ipconfig` and note the IPv4 address, for example `192.168.1.20`.
3. In the Quest browser, open `chrome://flags` and search for **Insecure origins treated as secure**. Type `http://192.168.1.20:3061` with your own number, choose **Enabled**, and relaunch the browser.
4. Open `http://192.168.1.20:3061/labs/light-and-mirrors` and choose **Enter VR**.
5. After the trial, set that flag back to **Disabled**.

## What to try

| Stop | Do this |
|---|---|
| Lake | Choose A, B or C on the panel to your left. Point at the orange float, hold the trigger, drag it, and let go. Miss twice to see Help. |
| Bend | Turn the orange wheel: point and hold the trigger, or reach out and grip the rim. Let go when you see the bus. |

## What to report

1. The **frames a second** on the panel's top line at each stop. The target is 72.
2. Do the lake reflection and the road mirror look deep and real, or flat and wrong?
3. Can you reach and turn the wheel easily, standing and sitting?
4. Can you read the panel without straining your neck?
5. Any dizziness, flicker or jumping?

## Measured so far, without a headset

| | Draw calls (limit 120) | Triangles (limit 250,000) |
|---|---|---|
| Lake, browser | 28 | about 168,000 |
| Bend, browser | 21 | about 171,000 |
| Lake, VR | 68 for both eyes | about 169,000 for each eye, 337,000 for both |
| Bend, VR | 64 for both eyes | about 171,000 for each eye, 341,000 for both |

The authoring standard does not say whether the triangle limit is for one eye or both. Counted for both eyes, this world is over it. If the frame rate is below 72, the trees and grass are the first things to thin out.

The VR numbers come from a stand-in headset inside a normal browser. It proves the VR code runs from start to finish. It cannot show speed, comfort or how depth feels.
