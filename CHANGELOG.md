# Changelog

## 2.6.1

Test build against the crashes of 2.6.0. **Not confirmed on a real iPhone**, and the exact cause of the crashes is not proven.

- **Community Backgrounds are off by default**, also after an update from 2.6.0. While they are off, no saved background is read, nothing of them is drawn and nothing is loaded from the internet. In the simulator the patches are then the same as in 2.5.0
- **Left out:** moving scenes, GIFs, WebP, videos, choosing a file from the phone and the extra row in Discord's Settings. All of them were new in 2.6.0 and are not known to work in Discord 354.0
- **What is left** are still scenes and still pictures from a link, made of plain views and pictures only. Discord's Settings never show a background
- **Crash note:** a note is saved a second before a background is drawn. If it is still there at the next start, Community Backgrounds are switched off before anything of them is read. Your own backgrounds stay saved. A crash while Discord starts switches them off as well. The note can be lost if Discord dies before iOS has written it
- **A saved background waits** about 9 seconds after a start, so it cannot be part of a crash while Discord starts
- **Launch screen:** 5 seconds instead of one. Its timers and animations are stopped when it goes away. It can still be switched off
- Opening the settings of Dewglass no longer writes a crash note, as an earlier draft of 2.6.1 did

171 checks in `tests/test.js` and 17 in `tests/backgrounds-2.6.1.js` pass in a simulated Discord. 2.6.0 passed all of its checks as well, so this does not prove anything about a phone.

## 2.6.0

Community Backgrounds. Your settings are kept, and nothing changes until you choose a background.

- **A new page:** Community Backgrounds, opened from the settings of Dewglass or from the Plugin Settings section in Discord's Settings
- **Ten scenes made for Dewglass:** seven that move (rain, fog, a cemetery, a misty forest, stars, snow and embers) and three still ones. All art is drawn by the plugin itself
- **My backgrounds:** create, edit, duplicate, share and delete your own, with a live preview and clear messages about mistakes
- **Pictures, GIFs and videos** from a link or from your phone. If one cannot be shown, the wallpaper of your preset comes back
- **Easy to read:** scenes are never dimmed less than text needs, and you can choose more
- **Calm:** movement stops off screen, in the background and with Reduce Motion, and has its own switch
- **Safe:** code of a background is only read, never run. If Discord closes while starting, your background is turned off but stays saved
- **New: the plugin goes online** when you open this page (the list on GitHub) and when you use a background with a link. It never did before. Nothing goes to Discord

Tested in a simulated Discord only. 2.6.0 is not confirmed on a real iPhone yet.

## 2.5.0

Second stage of glass Settings. Your settings are kept.

- **Behind the top bar:** the glow now runs behind the X and the word Settings as one picture, without a solid bar or a line. If a Discord version cannot do that, the look of 2.4.0 stays
- **Pages behind the rows:** pages that Discord builds from the same rows get the same glow, cards and icon tiles. Pages with a layout of their own keep Discord's look
- **Press effect:** a row gets a little lighter and gives way a little under your finger. With Reduce Motion it only gets lighter. Scrolling does not set it off
- **Row height:** rows grow with a second line and with larger text
- **With Colors off:** the glass now also shows when the preset does not fit Discord's light or dark setting. It then uses the hues of the preset on Discord's side, so text stays readable
- Every row is still Discord's own, with the same name, place and tap. The Glass settings switch turns all of this off at once

Tested in a simulated Discord only. 2.5.0 is not confirmed on a real iPhone yet.

## 2.4.0

First stage of glass Settings. Your settings are kept.

- **Glass settings:** Discord's Settings get frosted cards with large corners, small tinted icon tiles, softer arrows and dividers, smaller section titles, a round search field and the glow of your preset. The line below the word Settings is gone. Every row is still Discord's own, with the same name, place and tap
- **Profile card:** your picture, display name and username at the top. It is Discord's own Account row with another title, so it opens the same page
- **The page of Dewglass** has the same look
- **One switch:** "Glass settings" is on by default. Off brings back Discord's normal look and leaves your preset colors alone
- **Copy Settings info:** a button that copies which components the Settings screen really uses on your phone. Names of components, files and props only, nothing personal
- There is no blur on the rows and nothing moves by itself. If something is missing or crashes, Discord's own screen stays or comes back
- Not done yet: the glow behind the header bar itself, and the pages behind the rows

Tested in a simulated Discord only. 2.4.0 is not confirmed on a real iPhone yet.

## 2.3.0

Folders without the dock, a new profile page and custom badges. Your settings are kept.

- **Folders without the dock:** "Show the server dock" now sits in the Servers group, next to the folder organizer. Off brings back Discord's normal list on the left. It never changes your folders, and the organizer works either way
- **Profile page:** a soft banner that melts into the page instead of ending in a hard edge, glass cards with one corner size, a quieter Edit Profile button and a frosted bar with room below the last card. It has its own switch
- **The black banner is fixed at its likely cause:** Dewglass kept every saved banner color, a plain black one included. On your own profile a plain black or grey color now gives way to the preset. Colorful banners, banner pictures and Nitro themes stay
- **Custom badges:** badges that Distra or a plugin adds are listed at the end of the "Your badges" sheet. They can be looked at there, not moved or hidden, because Discord does not know them

Tested in a simulated Discord only. 2.3.0 is not confirmed on a real iPhone yet.

## 2.2.1

Fixes for what a screenshot of 2.2.0 on an iPhone showed. Your settings are kept.

- **The server dock has its frosted panel.** The glass was there, but iOS drew it behind the channel list. It is now one panel in the color of your preset, and channel names and badges behind it can no longer be read
- Both ends of the row fade into the panel, so no icon is cut off hard
- "Read all" fits on one line
- A little more room below the lists, so the last channel stops clear of the dock
- The profile bar and the channel list are unchanged

Tested in a simulated Discord only. 2.2.1 is not confirmed on a real iPhone yet.

## 2.2.0

Your servers in a better place, and folders without the dragging. Your settings are kept.

- **Server dock:** servers, folders and direct messages sit in a glass row above the bar at the bottom, and lists get the full width. It has its own switch. Discord's own list stays when anything the dock needs is missing, and comes back if the dock crashes
- **Organize servers into folders:** select several servers at once, or start from a suggestion. You edit and review everything first, one tap applies it as one normal Discord save, and you can undo it
- Folders are the first thing Dewglass can change on your Discord account. It only does so when you tap Apply
- The channel list and the glass bar are as see-through as before

Tested in a simulated Discord only. 2.2.0 is not confirmed on a real iPhone yet.

## 2.1.0

Fixes for what screenshots of 2.0.0 on an iPhone showed. Your settings are kept.

- The clock, signal and battery are light on dark presets, also when Discord or iOS is set to light. Turning Dewglass off gives them back to Discord
- A chat is one surface: one wallpaper from the top edge to the bottom. The flat header, the line below it and the flat band behind the chat input are gone
- Messages fade into the wallpaper itself, also with the keyboard open
- The server and channel lists have the same glow as chats, at half strength. It has its own switch. The channel panel and the glass bar are as see-through as before
- A profile banner without a chosen color no longer turns black or grey when the avatar is dark. It gets a color of the preset. Banners and colors people chose are not touched
- If Discord changes one of the new places, only that part falls back to how 2.0.0 looked

Tested in a simulated Discord only. 2.1.0 itself is not confirmed on a real iPhone yet.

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
