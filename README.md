# Trucks Passing Trucks

You drive a semi. Other semis are slower. Pass them, deliver on time, and get out of the way
of the cars behind you before they lose their patience and start ramming.

**Play:** open `index.html` in a browser. No build step, no server. (The font comes from Google Fonts;
offline it falls back to a system font.)

| | Touch / mouse | Keyboard |
|---|---|---|
| Change lanes | Tap or drag to a lane | Left / Right, A / D |
| Brake | Hold Brake | Down, S, Space |
| Horn (asks the vehicle ahead to move, annoys the ones behind) | Horn | H, Up, W |
| Pause, sound | Buttons | P, M |

## Where things are

- `js/jobs.js`: the six loads. Lanes, deadline, traffic, tempers, jokes. Start here to tune or add levels.
- `js/sim.js`: the rules: traffic AI, anger, ramming, collisions. No graphics.
- `js/models.js`: low-poly trucks, cars, cargo, scenery.
- `js/view.js`: camera, lighting, effects, angry faces and speech bubbles.
- `js/audio.js`: synthesised engine, horns and crashes.
- `js/main.js`: screens, input, HUD, pay receipt.
- `lib/three.min.js`: three.js r160 (MIT).

## Checks

- `node test/balance.js 24`: bots drive every load and report how often they make it.
- `node test/play.js`: plays the real page with taps and keys (needs Playwright).
