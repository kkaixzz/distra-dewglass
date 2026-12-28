# Work in progress: Dewglass 2.6.0, Community Backgrounds

This branch is a backup. **Do not install from it and do not merge it.** The live install address is branch `dewglass-2.0`, which stays at 2.5.0 until the owner has seen 2.6.0 and approved the release. `main` is not touched.

Base: 2.5.0, commit `61f372b8af1c5570299641a622ab194d2901b697`.

## State of the tests

Run with `node tests/test.js` on Node 22 in a simulated Discord: **164 passed, 5 failed**. Nothing here was tried on a real iPhone. All 156 tests from 2.5.0 are kept (one is narrowed, see Decisions). 13 tests are new, and these 5 of them fail:

1. every scene applies and shows: a PNG size check fails on one picture kind. The test helper `readPng` knows 3 or 4 channels only, the masks look like another PNG type (not confirmed yet)
2. text stays readable on every scene and preset: the dim layer was not found in the drawn chat
3. movement is shared and stops: no moving clocks were counted
4. community list: the picture did not show after "Tap to show"
5. picture or video from the phone: the picker was not called

Each still has to be judged: a mistake in the new test or a real one in the plugin.

## Done

- `index.js`: the reader for the background format, all drawing code, 10 scenes, shared movement, dimming, pictures, GIFs and videos, the photo picker, My backgrounds, the editor with preview, the community list, sharing, the row in Discord's Settings
- `community/backgrounds.json`: the community list, still empty
- `tests/test.js`: the new tests
- `manifest.json`: version 2.6.0 and the sha256 of this `index.js`

## Left

- Fix the 5 failing tests, or the code behind them
- Look at the scenes again after the last color changes
- Update README and CHANGELOG (both are still the 2.5.0 texts, also what they say about network requests)
- Write a guide to the format, and how someone gets onto the community list
- Final hash, then hand the files over for the owner to look at. Release only after approval

## Confirmed in the source of Discord 354.6 (datamining commit 43d19cd), unless noted

- `components_native/common/FastImage.tsx`: pictures, `paused` and `enableAnimation`. That GIF and WebP really play is not confirmed on a phone
- `components_native/common/Video.tsx`: `VideoComponent` with `source`, `muted`, `paused`, `resizeMode`, always loops. Playback is not confirmed on a phone
- `modules/image/native/ImagePicker.tsx`: `launchImageLibraryAsync({ mediaType, selectionLimit })`. Result `{ didCancel, assets: [{ uri, fileName, type }] }` as Discord 361.7 uses it
- `keepLocalCopy({ files: [{ uri, fileName }], destination })` gives `[{ status, localUri }]` (use seen in 361.7, the module is also in 354.6)
- `utils/FileManagerUtils.native.tsx`: `removeFile(folder, path)`; the native file module has `getConstants().DocumentsDirPath`
- `modules/settings/native/renderer/SettingBuilders.tsx`: `createList`
- Distra `src/ui/settings/index.tsx`: a key added to the Distra section goes to "Plugin Settings"; the route `VendettaCustomPage` takes `{ title, render }` through `getRootNavigationRef().navigate`

## Decisions

- Backgrounds are plain JSON, read by a small reader of our own and checked word by word. Never eval, Function or scripts
- All art is drawn by the code. No copied pictures
- Videos play in chats only, without sound. GIFs move in chats and stand still in lists and Settings
- Movement uses the native driver and shared clocks. It stops off screen, with Reduce Motion and when the app is in the background
- Links of other people load only after a tap. Nothing goes to Discord
- The old test "no network calls" is narrowed: only this project's GitHub addresses may be in the code
- When Dewglass stops, its row in Settings stays behind hidden and without a tap, because an open Settings screen can still hold its key
- The glow behind the Settings bar from 2.5.0 stays as it is

## Exact next step

Run `node tests/test.js` and start with failing test 2: print the tree of the chat with a chosen background and look for the view with the key `dim`.
