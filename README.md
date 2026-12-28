# Dewglass for Distra

Makes Discord on your iPhone look like a different client: floating glass bars, soft wallpapers behind chat, new colors and its own launch screen. It is a plugin for [Distra](https://github.com/Distra-client/Distra-iOS), a Discord client mod for iPhone, and it starts by itself every time Discord does.

**Only you see it.** Your account, messages and settings on Discord are not changed.

> **New, and not tried on a real iPhone yet.** It passes checks in a simulated Discord, built from the source of Discord 354.6. If something looks wrong, [send a screenshot of the Status section](https://github.com/kkaixzz/distra-dewglass/issues).

## Install

You need [Distra](https://github.com/Distra-client/Distra-iOS) first. This does not work in the normal Discord app.

1. Copy this address:

   ```
   https://raw.githubusercontent.com/kkaixzz/distra-dewglass/main/
   ```

2. In Discord, go to **Settings > Distra > Plugins** and choose to install a plugin from a URL.
3. Paste the address, tap **Install** and make sure **Dewglass** is turned on.
4. Open the settings of Dewglass and tap **Reload Discord**. The launch screen shows from then on.

Opening the address in a browser shows an error. That is normal: it is a folder, and Distra finds the files inside it.

## What changes

| Area | What you get |
| --- | --- |
| Floating bar | The bar at the bottom of the main screen becomes a glass pill with a shadow |
| Chat input | The box you type in becomes floating glass |
| Headers | Rounded lower corners, a thin edge and a tinted, solid background |
| Cards and lists | Rounder corners, bright edges and see-through fills |
| Sheets | Panels that slide up get a glass background |
| Buttons | Glass colors and edges. Their shape stays the same |
| Colors | Text, backgrounds and accent across the whole app |
| Chat wallpaper | A soft gradient behind messages |
| Tint my messages | A light tint and a colored line on messages you sent |
| Launch screen | About a second and a half when Discord starts. It never blocks touches |

Each area has its own switch. There are six presets (Dew, Dusk, Moss, Ember, Ink and the light Frost), and you can set the glass strength, the tint and the accent color.

## Is it real glass?

Partly. Discord has a native blur view inside the app, and Dewglass uses it for the floating bar, the chat input and sheets. The highlights, edges and shadows around it are drawn by the plugin. If the blur is missing or fails, the plugin uses a more solid see-through color instead.

It is not the Liquid Glass material that iOS 26 has. No component for that was found in Discord 354.6, and a plugin cannot add native parts to an app. So there is no light bending at the edges.

## Something broke?

Try these in order:

1. **You can open settings:** tap **Reset to normal Discord** in the settings of Dewglass, or turn off only the area that looks wrong.
2. **Discord closed while starting:** open it again. If a start fails in its first 8 seconds, Dewglass goes into safe mode next time and leaves Discord unchanged. Open its settings and tap **Start Dewglass again** when you want it back.
3. **Still broken:** turn Dewglass off or remove it in **Settings > Distra > Plugins**. Distra also has a safe mode of its own that starts without plugins.
4. **The colors stay after you removed it:** choose another theme, or none, in Distra's theme settings.

If scrolling is not smooth, turn off **Native blur** first.

The **Status** section in the settings lists every area, whether it was hooked, how often it was drawn, and any errors. A screenshot of it is the best way to report a problem.

## What it cannot do

- **It is not a separate app.** It runs inside Discord.
- **The home screen icon stays**, and so does the first splash screen. iOS shows those before any plugin loads, and the Dewglass launch screen comes right after.
- **No message bubbles.** Discord draws messages with native code that a plugin cannot reshape. Your own messages get a tint instead.
- **Screens that are already open** can keep parts of the old look until you reload Discord.
- **It uses Distra's theme system.** While Dewglass is on, it replaces your Distra theme. Turning it off brings your theme back.
- A Discord update can break single areas. The rest keeps working, and Status shows which one is affected.

## Not confirmed on a real iPhone

- How it looks and how smoothly it scrolls, with blur on and off
- Whether the launch screen appears at the right moment
- Whether each patch reaches every screen that uses the component
- iPad, and Discord versions other than 354

## Is it safe?

This is an unofficial plugin. It is not made or approved by Discord, Distra or Apple. **Modified Discord clients are against Discord's Terms of Service**, so use it at your own risk.

It makes no network requests, does not track you and does not read your login token. It reads your own user ID on the device, only to know which messages are yours. All of the code is readable in [`index.js`](index.js).

## Tests

```
node tests/test.js
```

They run the plugin in a simulated Discord and cover missing and broken modules, turning off, reset, safe mode, the launch screen, settings and text contrast.

[Changelog](CHANGELOG.md)
