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

## Controls

| What you do | What happens |
|---|---|
| Twist the right grip back | More power. About half a twist hovers |
| Push the bars forward | Nose down, go forward |
| Pull the bars back | Slow down. At speed, swoop up |
| Lean the bars left or right | Turn. The nose follows |
| Left X, Y or a thumbstick click | Boost (pushes the way the bike is tilted) |
| Hold A for 1 second | Repair |
| Hold B for 1 second | Back to the start |
| Hold both triggers for 1 second | Set the resting place of the bars again |

Without a headset: WASD to tilt and lean, Space up, Shift down, F boost, R repair, T restart, C outside view.
A gamepad and a phone's touch screen work too.

## Building the handlebar

- A T-shape on a floor pivot, able to lean forward, back, left and right.
- One controller in each tube. The **right** tube must turn freely. The left one should not.
- **Leave the front face of each controller uncovered.** The Quest finds them by lights on it.
- It does not matter at what angle the controllers sit in the tubes.
- Loose tubes, one in each hand, work too.

## Crashes

- A gentle touch just scrapes.
- A hit above about 25 km/h bends a rotor. The bike pulls to that side.
- A hit above about 54 km/h knocks a rotor out. You can still fly on three, but it is hard work.
- Damage stays until you repair or restart.

## Changing how it feels

- `src/bars.js`, `FEEL`: how far you push, lean and twist.
- `src/physics.js`, `TUNE`: speed, lean, power, boost, how strong the bike is.

## For whoever edits the code

- There is no build step. The page runs the files as they are.
- `src/world.js` is the shape of the canyon. After changing it run `node tools/bake.mjs`.
- `tools/bake-textures.mjs` paints the rock, sand, water and sky.
- Tests: `node tests/flight.mjs`, `node tests/bars-flight.mjs`. With a web server on port 8123 here: `node tests/screen.cjs keys` and `IWER=.../iwer.min.js node tests/headset.cjs`.
- `lib/` holds three.js (MIT) and the Sofia Sans fonts (OFL).
