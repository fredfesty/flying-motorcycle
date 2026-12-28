# Flying motorcycle

A four-rotor flying motorcycle for the **Meta Quest 3**. You ride it round a desert canyon at sunset.
It is a web page: nothing to install.

**Play:** https://fredfesty.github.io/flying-motorcycle/

## Start on the Quest

1. Open the link in the Quest's own browser.
2. Press **Ride in VR**.
3. Hold the bars where they feel right, with the throttle closed.
4. Press any trigger, A or X. The game lines its bars up with yours.
5. Roll the right grip back to take off.

The number marked **fps** (dashboard, and top left on a normal screen) is averaged over the last 5 seconds. Aim for 72 in the headset.

## Controls

| What you do | What happens |
|---|---|
| Twist the right grip back | More power. About half a twist hovers |
| Push the bars forward | Nose down, go forward. More power now means faster, not higher |
| Close the grip | Sink. With the nose down too, dive |
| Pull the bars back | Slow down. At speed, swoop up |
| Lean the bars left or right | Turn. The nose follows |
| Left X, Y or a thumbstick click | Boost (pushes the way the bike is tilted) |
| Hold A for 1 second | Repair |
| Hold B for 1 second | Back to the start |
| Hold both triggers for 1 second | Set the resting place of the bars again |

Without a headset: WASD to tilt and lean, Space up, Shift down, F boost, R repair, T restart, C outside view. Move the mouse to look around (no button).
A gamepad works too.

On a phone: right thumb slides Power (let go to hover), left thumb tilts and turns on the round pad. Best with the phone sideways.

## Building the handlebar

- A T-shape on a floor pivot, able to lean forward, back, left and right.
- One controller strapped to each grip, just inside the hand, so the thumb reaches the buttons.
- The **right** grip must turn freely, with its controller. The left one should not turn.
- **Do not hide a controller inside a tube.** The Quest's cameras find it by small lights on its surface.
- Keep each controller close to the bar. Its angle does not matter.
- Loose grips, one in each hand, work too.

![How to build the handlebar](docs/handlebar.png)

## Crashes

- A gentle touch just scrapes.
- A hit above about 25 km/h bends a rotor. The bike pulls to that side.
- A hit above about 54 km/h knocks a rotor out. You can still fly on three, but it is hard work.
- Damage stays until you repair or restart.
- The old cabins and rusted cars are solid too. Plants, fences and birds are not.

## Changing how it feels

- `src/bars.js`, `FEEL`: how far you push, lean and twist.
- `src/physics.js`, `TUNE`: speed, lean, power, boost, how strong the bike is.

## For whoever edits the code

- There is no build step. The page runs the files as they are. **After any change, run `node tools/stamp.mjs`**, or browsers may mix old and new files. The version shows top right on the start page.
- `src/world.js` is the shape of the canyon. After changing it run `node tools/bake.mjs`.
- `src/relics.js` makes the cabins, cars, fences and birds. Where they stand is in `src/world.js` (`WANT`).
- `tools/bake-textures.mjs` paints the rock, sand, water and sky.
- Tests: `node tests/flight.mjs`, `node tests/bars-flight.mjs`. With a web server on port 8123 here: `node tests/screen.cjs keys` and `IWER=.../iwer.min.js node tests/headset.cjs`.
- `lib/` holds three.js (MIT) and the Sofia Sans fonts (OFL).
