# Dewglass for Distra

Gives Discord on your iPhone a clean glass look: floating glass bars, calm wallpapers behind chat, new colors and its own launch screen. It is a plugin for [Distra](https://github.com/Distra-client/Distra-iOS), a Discord client mod for iPhone, and it starts by itself every time Discord does.

**Only you see the look.** Your messages are not changed, and nothing on your Discord account is, with one exception you start yourself: server folders you make in the organizer and then apply.

> **Version 2.6.1 is a test build. It is not confirmed that it stops the crashes of 2.6.0 on a real iPhone.** Community Backgrounds are off by default. It passes checks in a simulated Discord, built from the source of Discord 354.6, and 2.6.0 passed those as well. If something looks wrong, [send a screenshot of the Status section](https://github.com/kkaixzz/distra-dewglass/issues).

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

**To test 2.6.1:** `main` still has an older version. The test build is at `https://raw.githubusercontent.com/kkaixzz/distra-dewglass/dewglass-2.6.1-fix/`. Turn off every other copy of Dewglass first. Distra sees each address as a plugin of its own with its own settings, and two copies would change the same screens twice.

## What changes

| Area | What you get |
| --- | --- |
| Server dock | Your servers, folders and direct messages on a frosted panel above the bar at the bottom, so channel names get the full width |
| Floating bar | The bar at the bottom of the main screen becomes a glass pill |
| Chat input | The box you type in becomes floating glass |
| Headers | A solid background in the color of the preset, with a hairline below. The header of a chat is see-through and has no line |
| Cards and lists | Solid cards with one corner size and hairline edges |
| Sheets | Panels that slide up get a glass background |
| Buttons | Clear accent colors and quiet edges. Their shape stays the same |
| Colors | Text, backgrounds and accent across the whole app. The clock and battery are light on dark presets |
| Profile page | A soft banner that melts into the page, glass cards, a quieter Edit Profile button and a frosted bar. Your banner pictures, colorful banners and Nitro theme stay. A plain black or grey banner gets the color of the preset. Needs Colors to be on |
| Your badges | Badges that Distra or a plugin adds are listed below Discord's own. They cannot be moved or hidden there |
| Chat wallpaper | One soft gradient behind the header, the messages and the chat input |
| Community Backgrounds | Off until you turn them on. A still scene or a still picture from a link behind chats and lists instead of the gradient |
| Server and channel lists | The same soft glow behind your lists, at half strength so names stay readable |
| Tint my messages | A light tint and a colored line on messages you sent |
| Settings | Frosted cards, small tinted icon tiles, a profile card, a round search field and a soft glow that also runs behind the top bar, in Discord's Settings, on pages made of the same rows and on the page of Dewglass |
| Launch screen | 5 seconds when Discord starts. It never blocks touches and has its own switch |

Each area has its own switch. There are six presets (Dew, Dusk, Moss, Ember, Ink and the light Frost), and you can set the glass strength, the tint and the accent color.

## Server dock

Swipe the row sideways, tap to open, hold a server or folder for its menu. It shows mentions, unread servers and active voice chats. If you prefer the icons down the left side, turn off **Show the server dock** under **Servers**: the list goes back at once. Your folders are not touched, and the organizer below works with the dock on or off.

If something it needs is missing, or it crashes, Discord's own list stays or comes back by itself. It also steps aside on iPad and while the **Server Drawer** plugin is on, because both use the same place. To drag servers into another order, turn the dock off for a moment.

## Glass settings

Discord's Settings and the page of Dewglass get the same look: the glow of your preset, cards with large round corners, small icon tiles in a few related shades, softer arrows and dividers, and a round search field. A card with your picture and names sits at the top and opens **Account**.

Every row is still Discord's own, with its own name, place and tap. Search, scrolling, Log Out and swiping to close are Discord's as well. There is no blur on the rows and nothing moves by itself. A row you press gets a little lighter and gives way a little; with Reduce Motion it only gets lighter. Rows grow with a second line and with larger text.

The **Glass settings** switch brings back Discord's normal look. Your preset colors stay, because those belong to **Colors**. With Colors off, the glass follows Discord's own light or dark side in the hues of your preset, so text stays readable. If the list crashes, Discord's own list comes back by itself.

The glow runs behind the bar with the X and the title as one picture, without a line. If your Discord version cannot do that, the bar keeps one solid color and the glow fades in below it.

**Pages behind the rows:** pages that Discord builds from the same kind of rows get the same look. Pages with a layout of their own keep Discord's, because changing those blindly could break them.

**Copy Settings info** helps to check this on your phone. Open Discord's Settings, go to the settings of Dewglass from there and tap it. It copies the names of components, files and props, plus the Discord and Distra version. It does not copy messages, names of people, IDs or login data, and it sends nothing.

## Community Backgrounds

This is a test and **off by default**, also after an update from 2.6.0. While it is off, nothing of it is drawn, no saved background is read and nothing is loaded from the internet.

Open the settings of Dewglass, turn on **Community Backgrounds** and tap **Choose a background**.

- **Community:** ten still scenes made for Dewglass (Night Rain, Rolling Fog, Old Cemetery, Misty Forest, Starry Night, First Snow, Embers, Moonlit Graves, Pine Ridge and Quiet Moon), and below them what other people shared
- **My backgrounds:** your own, saved on your phone. Edit, duplicate, share or delete them
- **Create:** start with a scene, use a link to a still picture, or paste code. The preview changes while you type, and mistakes are explained with the line they are on

**Use the wallpaper of my preset** always brings the normal look back. **Dim the background** makes text easier to read. On scenes Dewglass knows every color and never dims less than text needs. It cannot see how bright a picture is, so choose more there if you need it.

**Left out for now:** moving scenes, GIFs, videos, choosing a file from the phone and the extra row in Discord's Settings. They were new in 2.6.0, and it is not known which of them work in Discord 354.0.

**If Discord crashes:** Dewglass saves a note a second before it draws a background, and removes it when all went well for 8 seconds. If the note is still there at the next start, Community Backgrounds are switched off before anything of them is read. What you made stays under **My backgrounds**. A saved background also waits about 9 seconds after a start. This has limits: the note can be lost if Discord dies before iOS has written it, and a crash long after a background was drawn is not noticed.

**Code of a background is never run.** It is a short list of colors and layers in JSON. Dewglass reads it with its own reader and refuses every word it does not know. The format is explained in [`community/README.md`](community/README.md).

**Sharing** opens GitHub in your browser with the text filled in. You read it there and decide whether to send it. A background only appears in the list after it was looked at and added by hand.

## Organize servers into folders

In the settings of Dewglass, tap **Organize servers into folders**.

1. Tap **Suggest folders** to group servers that are not in a folder yet, or select several servers yourself and tap **New folder** or **To** a folder you have.
2. Change names, colors and servers until it is right.
3. Tap **Review changes** to read exactly what will change, then **Apply to my Discord account**.

Nothing is saved before that last tap. **Undo the last folder change** brings the folders back to how they were, and shows you first what it will do.

- Folders belong to your account, so they change on your computer too. You never leave a server
- Suggestions come from words in server names and descriptions, on your phone. No server list is sent anywhere, and servers it is not sure about are left alone
- However many servers you move, it is one save through the function Discord itself uses after you drag a server, never one request per server, and never by itself in the background
- If you joined or left a server meanwhile, nothing is saved and you are asked to look again

## Is it real glass?

Partly. Discord has a native blur view inside the app, and Dewglass uses it for the floating bar, the chat input and sheets. The light and the edges on it are drawn by the plugin. If the blur is missing, fails or is turned off, these surfaces become solid, so text stays easy to read. Glass strength then has no visible effect.

It is not the Liquid Glass material that iOS 26 has. No component for that was found in Discord 354.6, and a plugin cannot add native parts to an app. So there is no light bending at the edges.

## Something broke?

Try these in order:

1. **You can open settings:** tap **Reset to normal Discord** in the settings of Dewglass, or turn off only the area that looks wrong.
2. **Discord closed while starting:** open it again. If a start fails in its first 8 seconds, Dewglass goes into safe mode next time and leaves Discord unchanged. Open its settings and tap **Start Dewglass again** when you want it back.
3. **Still broken:** turn Dewglass off or remove it in **Settings > Distra > Plugins**. Distra also has a safe mode of its own that starts without plugins. Removing it also deletes its settings and the backgrounds you made.
4. **The colors stay after you removed it:** choose another theme, or none, in Distra's theme settings.

If scrolling is not smooth, turn off **Native blur** first.

The **Status** section in the settings lists every area, whether it was hooked, how often it was drawn, and any errors. A screenshot of it is the best way to report a problem.

## What it cannot do

- **It is not a separate app.** It runs inside Discord.
- **The home screen icon stays**, and so does the first splash screen. iOS shows those before any plugin loads, and the Dewglass launch screen comes right after.
- **No message bubbles.** Discord draws messages with native code that a plugin cannot reshape. Your own messages get a tint instead.
- **The dark strip above your own profile stays.** It is the gap iOS leaves above a sheet, and Discord gives a plugin no way to color it.
- **A profile banner you chose yourself stays as it is**, picture or color.
- **The clock can be black for a moment at the very start**, before Discord loads plugins.
- **Screens that are already open** can keep parts of the old look until you reload Discord.
- **It does not sort new servers by itself.** That would change your account without you asking.
- **It cannot promise that Discord accepts it.** The folder save is a normal one, but any modified client is against Discord's rules (see below).
- **The bars and the space behind the chat input keep solid or frosted colors** over a background of your own.
- **It uses Distra's theme system.** While Dewglass is on, it replaces your Distra theme. Turning it off brings your theme back.
- **It does not follow light and dark mode by itself.** Choose Frost for a light look.
- A Discord update can break single areas. The rest keeps working, and Status shows which one is affected.

## Not confirmed on a real iPhone

- **Whether 2.6.1 stops the crashes of 2.6.0**
- How it looks and how smoothly it scrolls, with blur on and off
- Whether the launch screen appears at the right moment and is gone after 5 seconds
- The server dock: its exact place above the bar, swiping it, and the space it leaves below your lists
- The organizer, with a real account and a long server list
- Glass settings: how smoothly the list scrolls, large text sizes, how the press effect feels, whether the glow runs behind the top bar without a visible edge, and which of the pages behind the rows get it
- The see-through chat header, the fade behind the chat input and the glow behind the lists, which are new in 2.1.0
- The server list, if Discord has given you its test with a home drawer. That version paints its own flat color
- Whether each patch reaches every screen that uses the component
- Community Backgrounds: still scenes and pictures, and whether the crash note is written in time
- iPad, and Discord versions other than 354

## Is it safe?

This is an unofficial plugin. It is not made or approved by Discord, Distra or Apple. **Modified Discord clients are against Discord's Terms of Service**, so use it at your own risk.

With Community Backgrounds off, the plugin makes no network requests. With them on, it goes online in two cases only. When you open that page, it reads the community list from this repository on GitHub. And when you choose or tap to show a background with a link, the picture is loaded from the site named on it. GitHub and that site can see your internet address, like with any website. Nothing about you or your account is in these requests, and none go to Discord. When you apply folders, Discord saves them the way it always does. It does not track you and does not read your login token. It reads your own user ID on the device, to know which messages and servers are yours, and your own name and picture, to show them at the top of Settings. All of the code is readable in [`index.js`](index.js).

## Tests

```
node tests/test.js
node tests/backgrounds-2.6.1.js
```

They run the plugin in a simulated Discord and cover missing and broken modules, turning off, reset, safe mode, the launch screen, updates while Discord is open, reuse of glass while scrolling, the wallpaper behind chats and lists, the clock and battery, the server dock, the organizer, the Settings screen and the pages behind it, the top bar, the press effect with and without Reduce Motion, backgrounds (the switch, the crash note, the code reader and links), what Copy Settings info leaves out, settings, and text contrast for every preset. They cannot show what native code does on a real iPhone.

[Changelog](CHANGELOG.md)
