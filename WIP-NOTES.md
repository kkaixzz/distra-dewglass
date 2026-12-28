# Work in progress: Dewglass 2.6.0, Community Backgrounds

This branch is a backup. **Do not merge it.** The live install address is branch `dewglass-2.0`, which stays at 2.5.0 until the owner has seen 2.6.0 and approved the release. `main` is not touched.

Base: 2.5.0, commit `61f372b8af1c5570299641a622ab194d2901b697`.

## State

The build is complete and waits for approval. `node tests/test.js` on Node 22, in a simulated Discord: **170 passed, 0 failed**. Nothing here was tried on a real iPhone. sha256 of `index.js`: `261bc908cccb3fb5b44ed6ce04c79c4551c66de8bae4342620f99007058e5f25`, the same as in `manifest.json`.

## Done

- Community Backgrounds page: current background, dimming, movement switch, Community, My backgrounds, Create with live preview and messages about mistakes
- Ten scenes drawn by the plugin: seven move, three are still
- Pictures, GIFs and videos from a link or from the phone
- Row in the settings of Dewglass, and in the Plugin Settings section of Discord's Settings when all parts are there
- README, CHANGELOG, `community/README.md` (the format) and the empty list `community/backgrounds.json`

## Found in the source

- Distra: plugins add a settings row by a key in `SETTING_RENDERER_CONFIG` and in the Distra section of `createList`. Distra moves it to "Plugin Settings". Pages open with the route `VendettaCustomPage`
- Discord 354.6: `FastImage.tsx` (pictures, can be paused), `Video.tsx` (`VideoComponent`, always loops, muted), `ImagePicker.tsx` (`launchImageLibraryAsync`), `keepLocalCopy` for the copy in the app folder

## Not confirmed

- Whether GIFs, moving WebP pictures and videos really play, and whether the photo picker works from inside Distra
- Smoothness and battery on a phone
- The community list has no address that works before the release: it is read from `main` first, then `dewglass-2.0`

## Decisions

- Code of a background is JSON, read by an own reader. No eval, no Function, no scripts from the internet
- The test that forbids network use now allows two things only: the community list, and links the person chose
- Sharing opens a filled in GitHub issue. The plugin sends nothing itself
- No gradient component is used, because none was confirmed. The art is made as small pictures instead
- A start that fails turns the background off but keeps it saved

## Next step

When the owner approves: check that `dewglass-2.0` is still at `61f372b`, commit all files except this one to it in one commit without force, and compare the sha256 of `index.js` with the manifest. If something looks wrong on the phone, fix it here first.
