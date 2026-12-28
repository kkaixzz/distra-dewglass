# Changelog

## 2.0.0

A cleaner look, smoother scrolling and safer updates. Your settings from 1.0.0 are kept.

### Look

- One color ramp per preset. Backgrounds, cards, glass and buttons now belong together, and nothing is mixed with grey, black or white, which caused the haze
- Surfaces without blur are solid. Text no longer shows through cards, sheets and bars
- Glass has a soft light that fades out and a hairline edge. The hard white band, the bright line on top and the shadow under see-through glass are gone
- Headers go straight across the screen. Their round corners showed another color behind them
- One set of corner sizes: 14, 20, 24 and 28
- A sharper, calmer chat wallpaper without visible bands
- Accent colors keep their hue when they are adjusted for contrast, and buttons no longer look grey
- A glass tint changes the color of the glass instead of adding a milky layer
- Launch screen: a new drop that settles in and is gone after about a second (it was 1.65 seconds)
- Settings page: accent colors have names, chips are larger and do not change size when chosen

### Speed and stability

- Glass, edges and message tints are made once and used again, not made again on every redraw
- Discord's user store is searched for once, not for every message
- The wallpaper is only made when the theme changes, not at every start
- Installing, updating or turning on the plugin while Discord is open no longer sets up the launch screen, which could restart Discord's whole screen. It shows from the next start
- If native blur fails, a solid surface takes its place at once

Tested in a simulated Discord only. Not confirmed on a real iPhone yet.

## 1.0.0

First version.

- Glass floating bar, chat input and sheets, using Discord's own native blur when it is there
- New headers, cards, buttons, colors and chat wallpaper
- A tint on your own messages
- A launch screen that always goes away
- Six presets, glass strength, tint, accent color and a switch for each area
- Safe mode after a failed start, Reset to normal Discord, and a Status section

Tested in a simulated Discord only. Not confirmed on a real iPhone yet.
