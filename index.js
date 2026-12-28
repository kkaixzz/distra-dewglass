(function () {
    "use strict";

    // Dewglass for Distra. Vendetta plugin format: Distra evaluates this file as one expression with
    // `vendetta` in scope, so the file has to start with "(".
    //
    // Six layers, each of which can fail without the others:
    //   1. Colors and chat wallpaper, through Distra's own theme engine (distra.themes).
    //   2. Glass shapes and backgrounds, by patching a few Discord components found by their source file path.
    //   3. A short launch screen, through React Native's AppRegistry wrapper.
    //   4. The server dock: your server icons in a glass row above the bar at the bottom.
    //   5. The Settings screen: glass around Discord's own rows, which keep their own taps, titles and order.
    //   6. Backgrounds: scenes drawn from a small text format, pictures and videos behind the glass. The text only
    //      describes a picture: it is checked word by word and never run as code.
    // The server organizer on the settings page is separate. It works on a copy of your server list.
    // The paths and props were read from Discord 354.6 (the version Distra is built for).
    // The network is used for two things only: the list of community backgrounds, when you open that page, and a picture
    // or video from a link you chose. Neither goes to Discord. One thing reaches your Discord account, and only after you tap Apply:
    // the organizer hands the new folders to the function Discord itself calls after you drag a server.
    //
    // Design rules, so every part looks like the same material:
    //   - Every surface comes from one ramp of one hue per preset. Nothing is mixed with grey, black or white.
    //   - See-through color is only used on top of real blur. Without blur, surfaces are solid.
    //   - One hairline edge and one soft sheen per surface. No shadows under see-through layers.
    //   - Corners come from RADIUS and nowhere else.

    var VERSION = "2.6.1";
    /** Community backgrounds stay completely dormant until explicitly enabled. */
    function backgroundsEnabled() { return store.communityBackgrounds === true; }
    var THEME_ID = "dewglass";
    /** The id Distra gives a theme that a plugin applies. */
    var OUR_THEME = "plugin:" + THEME_ID;
    /** A start counts as good after this long. */
    var STABLE_MS = 8000;
    var LAUNCH_ENTER_MS = 320;
    var LAUNCH_SHOW_MS = 750;
    var LAUNCH_FADE_MS = 250;
    /** The launch screen is only used for the first screen Discord opens within this time. */
    var LAUNCH_WINDOW_MS = 15000;
    /** An area that fails this often is switched off until the next start. */
    var MAX_FAILURES = 3;
    var RADIUS = { control: 14, card: 20, input: 24, group: 24, sheet: 28 };
    /** Size of the wallpaper picture. It is a smooth gradient, so iOS can scale it up without visible steps. */
    var WALL_WIDTH = 60, WALL_HEIGHT = 130;
    /** How strong the wallpaper's glow is behind lists. Softer than in chat, because list text is fainter. */
    var LIST_GLOW = 0.5;

    var metro = vendetta.metro;
    var patcher = vendetta.patcher;
    var store = vendetta.plugin.storage;

    var AREAS = [
        ["colors", "Colors", "Text, backgrounds and accent across the app"],
        ["wallpaper", "Chat wallpaper", "One soft gradient from the top of a chat to the bottom"],
        ["lists", "Server and channel lists", "The same soft glow behind your lists"],
        ["dock", "Show the server dock", "Off brings back Discord's list on the left. Your folders stay exactly as they are."],
        ["tabBar", "Floating bar", "The bar at the bottom of the main screen"],
        ["chatInput", "Chat input", "The box you type in"],
        ["headers", "Headers", "The bar at the top of screens"],
        ["cards", "Cards and lists", "Cards and settings groups"],
        ["sheets", "Sheets", "Panels that slide up"],
        ["buttons", "Buttons", "Colors and edges of buttons"],
        ["profile", "Profile page", "Soft banner, glass cards and a frosted bar. Uses Colors"],
        ["messages", "Tint my messages", "A light tint behind messages you sent"],
        ["settings", "Glass settings", "Glass cards and a soft glow in Discord's Settings, the pages behind it and here. Off brings back the normal look. Colors stay."]
    ];

    /** hue and sat color every surface. wall holds the two glows of the wallpaper. */
    var PRESETS = {
        dew: { title: "Dew", hue: 212, sat: 0.36, accent: "#4cc2ff", wall: ["#154a75", "#282c72"] },
        dusk: { title: "Dusk", hue: 262, sat: 0.32, accent: "#b69cff", wall: ["#422b7d", "#6b2a63"] },
        moss: { title: "Moss", hue: 160, sat: 0.24, accent: "#5fd9a6", wall: ["#155441", "#184456"] },
        ember: { title: "Ember", hue: 16, sat: 0.26, accent: "#ff9d6c", wall: ["#6b311c", "#521f40"] },
        ink: { title: "Ink", hue: 220, sat: 0.08, accent: "#a9c4ea", wall: ["#272d38", "#1d2430"] },
        frost: { title: "Frost (light)", light: true, hue: 214, sat: 0.5, accent: "#1f6fd6", wall: ["#cfe3fa", "#e3dcf8"] }
    };

    var ACCENTS = [["#4cc2ff", "Sky"], ["#b69cff", "Lilac"], ["#5fd9a6", "Jade"], ["#ff9d6c", "Coral"], ["#ff7fa8", "Pink"], ["#ffd25e", "Gold"]];
    var TINTS = [["", "Preset"], ["#ffffff", "Neutral"], ["#7fc4ff", "Blue"], ["#b8a2ff", "Violet"], ["#ff9dbf", "Rose"], ["#8fe3c0", "Mint"], ["#ffcf8a", "Amber"]];

    var FILES = {
        barBackground: "modules/main_tabs_v2/native/you_bar/YouBarBackground.tsx",
        barShade: "modules/main_tabs_v2/native/you_bar/YouBarFloatingShade.tsx",
        barConstants: "modules/main_tabs_v2/native/you_bar/YouBarConstants.tsx",
        chatInput: "modules/chat_input/native/ChatInput.tsx",
        header: "modules/main_tabs_v2/native/shared_components/HeaderShared.tsx",
        card: "design/components/Card/native/Card.native.tsx",
        group: "design/components/TableRow/native/TableRowGroup.native.tsx",
        sheet: "design/components/Sheet/native/BottomSheet.native.tsx",
        blur: "modules/visual_effect_view/native/VisualEffectView.tsx",
        designIndex: "design/native.tsx",
        channelScreen: "modules/main_tabs_v2/native/channel/StandaloneChannelScreen.tsx",
        chatView: "modules/chat/native/ChatView.tsx",
        chatFade: "modules/chat_input/native/ChatInputScrimGradient.tsx",
        channelList: "modules/channel_list_v2/native/components/ChannelListPanelBackdrop.tsx",
        mainPanel: "modules/main_tabs_v2/native/panels/MainTabsNavigatorPanel.tsx",
        statusBar: "modules/status_bar/native/components/ThemedStatusBar.tsx",
        profileColor: "modules/profile_customization/native/ProfileCustomizationUtils.tsx",
        mainChannels: "components_native/MainChannels.tsx",
        listWidth: "modules/channel_list_v2/native/useChannelListWidth.tsx",
        barHeight: "modules/main_tabs_v2/native/you_bar/hooks/useYouBarTotalHeight.tsx",
        barMargins: "modules/main_tabs_v2/native/you_bar/hooks/useYouBarMargins.tsx",
        questHeight: "modules/quests/native/QuestHooks.native.tsx",
        guildIcon: "modules/guild/native/GuildIcon.tsx",
        openServer: "modules/guilds_bar/native/utils/transitionGuildsBarToGuildOrOpenSelectedChannel.tsx",
        serverMenu: "modules/guild_action_sheet/native/openGuildActionSheet.tsx",
        folderMenu: "modules/guilds_bar/native/GuildsBarFolderSettingsModalActionCreators.tsx",
        chatIcon: "design/components/Icon/native/redesign/generated/ChatIcon.tsx",
        plusIcon: "design/components/Icon/native/redesign/generated/CirclePlusIcon.tsx",
        folderIcon: "design/components/Icon/native/redesign/generated/FolderIcon.tsx",
        saveFolders: "actions/UserSettingsActionCreators.tsx",
        profilePage: "modules/main_tabs_v2/native/tabs/you/YouScreen.tsx",
        profileBar: "modules/main_tabs_v2/native/tabs/you/YouBannerDecorations.tsx",
        profileColors: "modules/user_profile/hooks/native/useUserProfileColors.tsx",
        profileStyles: "modules/user_profile/native/UserProfileSharedStyles.tsx",
        profileButtons: "modules/user_profile/native/UserProfileTextButtonGroup.tsx",
        badgeSheet: "modules/badges/native/CustomizeBadgesSheet.tsx",
        badgeList: "modules/user_profile/hooks/useBadges.tsx",
        settingsList: "modules/settings/native/renderer/SettingListRenderer.tsx",
        settingsNav: "modules/user_settings/core/native/SettingsNavigator.tsx",
        searchBar: "design/components/Search/native/SearchBar.native.tsx",
        inputBox: "design/components/Input/native/InputFieldContainer.native.tsx",
        rowArrow: "design/components/TableRow/native/TableRowArrow.native.tsx",
        rowDivider: "design/components/TableRow/native/TableRowDivider.native.tsx",
        fastImage: "components_native/common/FastImage.tsx",
        video: "components_native/common/Video.tsx",
        imagePicker: "modules/image/native/ImagePicker.tsx",
        fileModule: "../discord_common/js/packages/rtn-codegen/js/NativeFileModule.tsx",
        fileTools: "utils/FileManagerUtils.native.tsx",
        settingBuilders: "modules/settings/native/renderer/SettingBuilders.tsx"
    };

    var running = false;
    var look = null;
    var unpatches = [];
    /** label -> { area, state, seen } for the status page. */
    var hooks = {};
    /** area -> number of failures since the start. */
    var failures = {};
    var errors = [];
    var themeState = "Not started";
    var BlurView = null;
    var blurState = "Not looked up";
    var blurFailed = false;
    var themeTimer = null;
    var bootTimer = null;
    var appStateListener = null;
    var Boundary = null;
    var loadedAt = 0;
    var userStore = null;
    /** True while the clock and battery at the top follow Dewglass and not Discord. */
    var barChanged = false;
    /** Kept for the whole session: removing the wrapper from a live screen would restart Discord's UI. */
    var launch = { installed: false, armed: false, used: false, rootTag: undefined, state: "Not used" };

    // ------------------------------------------------------------------
    // Small helpers

    function log(message, error) {
        try {
            vendetta.logger.warn("[Dewglass] " + message, error === undefined ? "" : error);
        } catch (e) { /* logging must never break anything */ }
    }

    function describe(error) {
        return String(error && error.message || error).slice(0, 160);
    }

    function note(where, error) {
        var line = where + ": " + describe(error);
        if (errors.indexOf(line) === -1) errors = errors.concat(line).slice(-8);
        log(where, error);
    }

    function attempt(where, action) {
        try {
            return action();
        } catch (e) {
            note(where, e);
            return undefined;
        }
    }

    function toast(message) {
        try {
            vendetta.ui.toasts.showToast(message);
        } catch (e) { /* the page itself shows the result */ }
    }

    function ReactLib() { return metro.common.React; }
    function Native() { return metro.common.ReactNative; }
    function h() {
        var React = ReactLib();
        return React.createElement.apply(React, arguments);
    }

    function on(area) {
        return running && store.areas[area] !== false && !((failures[area] || 0) >= MAX_FAILURES);
    }

    function fail(area, label, error) {
        failures[area] = (failures[area] || 0) + 1;
        note(label, error);
        if (failures[area] >= MAX_FAILURES && hooks[label]) hooks[label].state = "switched off after errors";
    }

    function byPath(path) {
        var api = globalThis.distra && globalThis.distra.metro;
        if (!api || typeof api.findByFilePath !== "function") throw new Error("Distra's module search is missing");
        return api.findByFilePath(path);
    }

    // ------------------------------------------------------------------
    // Colors. Everything is "#rrggbb" or "#rrggbbaa".

    function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }
    function hex2(value) { return ("0" + Math.round(clamp(value, 0, 255)).toString(16)).slice(-2); }
    function toHex(rgb) { return "#" + hex2(rgb[0]) + hex2(rgb[1]) + hex2(rgb[2]); }
    function toRgb(hex) {
        var n = parseInt(hex.slice(1, 7), 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    function alpha(hex, opacity) { return hex.slice(0, 7) + hex2(opacity * 255); }
    /** What `top` looks like when it covers `under` with this opacity. */
    function over(under, top, opacity) {
        var x = toRgb(under), y = toRgb(top);
        return toHex([0, 1, 2].map(function (i) { return x[i] + (y[i] - x[i]) * opacity; }));
    }
    function hsl(hue, sat, light) {
        var a = sat * Math.min(light, 1 - light);
        return toHex([0, 8, 4].map(function (n) {
            var k = (n + hue / 30) % 12;
            return 255 * (light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
        }));
    }
    function toHsl(hex) {
        var c = toRgb(hex).map(function (v) { return v / 255; });
        var high = Math.max(c[0], c[1], c[2]), low = Math.min(c[0], c[1], c[2]), range = high - low;
        var light = (high + low) / 2;
        if (!range) return [0, 0, light];
        var hue = high === c[0] ? (c[1] - c[2]) / range + 6 : high === c[1] ? (c[2] - c[0]) / range + 2 : (c[0] - c[1]) / range + 4;
        return [hue * 60 % 360, range / (1 - Math.abs(2 * light - 1)), light];
    }
    function luminance(hex) {
        var c = toRgb(hex).map(function (v) {
            v /= 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    }
    function contrast(a, b) {
        var x = luminance(a), y = luminance(b);
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    }
    /** Makes `color` lighter (step > 0) or deeper until it is readable on every background. Keeps its hue, so it stays clean. */
    function readable(color, backgrounds, step, ratio) {
        var c = toHsl(color), out = color.slice(0, 7);
        for (var light = c[2]; light > 0 && light < 1; light += step) {
            out = hsl(c[0], c[1], light);
            if (backgrounds.every(function (background) { return contrast(out, background) >= ratio; })) return out;
        }
        return step > 0 ? "#ffffff" : "#000000";
    }
    function validHex(text) {
        var match = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(text == null ? "" : text).trim());
        if (!match) return null;
        var hex = match[1].toLowerCase();
        return "#" + (hex.length === 3 ? hex.replace(/./g, "$&$&") : hex);
    }

    /** Lightness of Discord's NEUTRAL_1 (white) to NEUTRAL_100 (black) greys. */
    var RAMP = [[1, 1], [24, 0.7], [50, 0.335], [84, 0.14], [100, 0.02]];
    function rampLight(step) {
        for (var i = 1; i < RAMP.length; i++) {
            if (step > RAMP[i][0]) continue;
            var a = RAMP[i - 1], b = RAMP[i];
            return a[1] + (b[1] - a[1]) * (step - a[0]) / (b[0] - a[0]);
        }
        return 0;
    }
    /** One step of a preset's ramp. The light end has less color, so text looks white and not blue. */
    function neutral(p, step) {
        var amount = p.light ? 1 : clamp(0.45 + step / 90, 0.45, 1);
        return hsl(p.hue, p.sat * amount, rampLight(step));
    }

    function preset() { return PRESETS[store.preset] || PRESETS.dew; }

    /** All colors and sizes for the current settings. `other` takes the place of the chosen preset. */
    function buildLook(other) {
        var p = other || preset();
        var light = !!p.light;
        var strength = clamp(Number(store.strength) || 0, 0, 100) / 100;
        var accent = validHex(store.accent) || p.accent;
        var ground = neutral(p, light ? 4 : 90);
        var surface = neutral(p, light ? 1 : 84);
        var raised = neutral(p, light ? 8 : 78);
        // A tint changes the hue of the glass. It is never mixed in as a layer, which would look like haze.
        var tint = validHex(store.tint), tintHsl = tint ? toHsl(tint) : null;
        var bodyHue = tintHsl && tintHsl[1] > 0.05 ? tintHsl[0] : p.hue;
        var bodySat = tintHsl && tintHsl[1] <= 0.05 ? 0.06 : p.sat;
        var body = hsl(bodyHue, bodySat, light ? 0.98 : 0.13);
        var line = light ? neutral(p, 70) : hsl(p.hue, 0.5, 0.88);
        var text = light ? "#10192a" : "#f4f7fb";
        var button = readable(accent, ["#ffffff"], -0.01, 4.6);
        // Behind messages. In the dark it uses the deep button color: a pale accent would only look like fog there.
        var wash = light ? accent : button;
        // Every place where colored text can end up, glows and message tint included.
        var places = [ground, surface, raised, body];
        p.wall.forEach(function (glow) {
            var wall = over(ground, glow, 0.8);
            places.push(wall, over(wall, wash, 0.16));
        });
        return {
            version: (look ? look.version : 0) + 1,
            light: light,
            preset: p,
            ground: ground,
            surface: surface,
            raised: raised,
            pressed: neutral(p, light ? 13 : 72),
            body: body,
            // Only used on real blur. Never below 0.64, so text stays readable on top of any picture.
            opacity: 0.88 - 0.24 * strength,
            line: line,
            edge: alpha(line, light ? 0.16 : 0.14 + 0.06 * strength),
            sheen: light ? 0.5 : 0.05 + 0.05 * strength,
            text: text,
            faint: light ? "#4a566a" : "#aab5c6",
            accent: accent,
            accentText: readable(accent, places, light ? -0.01 : 0.01, 4.6),
            button: button,
            mention: alpha(wash, light ? 0.1 : 0.16),
            mine: alpha(wash, light ? 0.08 : 0.13),
            wall: [ground, neutral(p, light ? 6 : 94)].concat(p.wall),
            /** The background someone chose instead of the wallpaper of the preset, or null. */
            back: backgroundsEnabled() ? chosenBackground() : null
        };
    }

    // ------------------------------------------------------------------
    // Pictures: tiny PNGs made here, so nothing has to be downloaded.

    var CRC = null;
    function crc32(bytes) {
        if (!CRC) {
            CRC = [];
            for (var n = 0; n < 256; n++) {
                var c = n;
                for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
                CRC[n] = c >>> 0;
            }
        }
        var crc = 0xffffffff;
        for (var i = 0; i < bytes.length; i++) crc = CRC[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
        return (crc ^ 0xffffffff) >>> 0;
    }
    function charCodes(text) {
        var out = [];
        for (var i = 0; i < text.length; i++) out.push(text.charCodeAt(i) & 255);
        return out;
    }
    function u32(value) { return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255]; }
    function chunk(type, data) {
        var body = charCodes(type).concat(data);
        return u32(data.length).concat(body, u32(crc32(body)));
    }
    function base64(bytes) {
        var set = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        var out = "";
        for (var i = 0; i < bytes.length; i += 3) {
            var n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
            out += set[(n >> 18) & 63] + set[(n >> 12) & 63]
                + (i + 1 < bytes.length ? set[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? set[n & 63] : "=");
        }
        return out;
    }
    /** `raw` is the pixel data with a 0 before each row. It has to stay under 65536 bytes: one uncompressed block. */
    function png(width, height, hasAlpha, raw) { return pngFile(width, height, 8, hasAlpha ? 6 : 2, [], raw); }
    /** One color in 16 steps from clear to solid, two pixels per byte. `mask` holds 0 to 1 for every pixel. */
    function pngMask(width, height, color, mask) {
        var c = toRgb(color), colors = [], clear = [], raw = [];
        for (var i = 0; i < 16; i++) { colors.push(c[0], c[1], c[2]); clear.push(i * 17); }
        for (var y = 0; y < height; y++) {
            raw.push(0);
            for (var x = 0; x < width; x += 2) {
                var at = y * width + x;
                raw.push(Math.round(mask[at] * 15) << 4 | (x + 1 < width ? Math.round(mask[at + 1] * 15) : 0));
            }
        }
        return pngFile(width, height, 4, 3, chunk("PLTE", colors).concat(chunk("tRNS", clear)), raw);
    }
    function pngFile(width, height, depth, kind, extra, raw) {
        var a = 1, b = 0, size = raw.length;
        for (var i = 0; i < size; i++) {
            a = (a + raw[i]) % 65521;
            b = (b + a) % 65521;
        }
        var data = [0x78, 0x01, 1, size & 255, size >> 8, ~size & 255, (~size >> 8) & 255].concat(raw, u32(((b << 16) | a) >>> 0));
        return "data:image/png;base64," + base64([137, 80, 78, 71, 13, 10, 26, 10]
            .concat(chunk("IHDR", u32(width).concat(u32(height), [depth, kind, 0, 0, 0])), extra, chunk("IDAT", data), chunk("IEND", [])));
    }

    /** Adds one pixel of the wallpaper to `raw`. fx and fy go from 0 to 1 across the screen. */
    function wallPixel(c, fx, fy, x, y, raw) {
        var dx = fx - 0.95, dy = (fy - 0.22) * 1.7;
        var first = 0.7 * Math.exp(-(dx * dx + dy * dy) / 0.32);
        dx = fx - 0.02;
        dy = (fy - 0.74) * 1.7;
        var second = 0.6 * Math.exp(-(dx * dx + dy * dy) / 0.36);
        // Less than one step of noise. It hides the bands a dark gradient gets on a phone screen.
        var dither = ((x * 5 + y * 3) % 8) / 8 - 0.44;
        for (var i = 0; i < 3; i++) {
            var v = c[0][i] + (c[1][i] - c[0][i]) * fy;
            v += (c[2][i] - v) * first;
            v += (c[3][i] - v) * second;
            raw.push(clamp(Math.round(v + dither), 0, 255));
        }
    }

    var wallCache = {};
    function wallKey(colors) { return colors.join() + "@" + WALL_WIDTH + "x" + WALL_HEIGHT; }
    function wallpaper(colors) {
        var key = wallKey(colors);
        if (wallCache[key]) return wallCache[key];
        var c = colors.map(toRgb), raw = [];
        for (var y = 0; y < WALL_HEIGHT; y++) {
            raw.push(0);
            for (var x = 0; x < WALL_WIDTH; x++) wallPixel(c, x / (WALL_WIDTH - 1), y / (WALL_HEIGHT - 1), x, y, raw);
        }
        return (wallCache[key] = png(WALL_WIDTH, WALL_HEIGHT, false, raw));
    }

    /**
     * The part of the wallpaper that lies behind the chat input, `from` to `to` (0 to 1 down the screen).
     * The first `fade` of it goes from clear to solid, so messages melt into the wallpaper.
     */
    function wallStrip(colors, from, to, fade, rows) {
        var c = colors.map(toRgb), raw = [], width = 30;
        for (var y = 0; y < rows; y++) {
            raw.push(0);
            var at = (y + 0.5) / rows, step = fade > 0 ? clamp(at / fade, 0, 1) : 1;
            var solid = Math.round(255 * step * step * (3 - 2 * step));
            for (var x = 0; x < width; x++) {
                wallPixel(c, x / (width - 1), from + (to - from) * at, x, y, raw);
                raw.push(solid);
            }
        }
        return png(width, rows, true, raw);
    }

    var clearPicture = null;
    /** One see-through pixel. */
    function clearPixel() { return clearPicture || (clearPicture = png(1, 1, true, [0, 0, 0, 0, 0])); }

    var sheenPicture = null;
    /** White that fades out downwards: the soft light on top of glass. */
    function sheen() {
        if (sheenPicture) return sheenPicture;
        var raw = [];
        for (var y = 0; y < 48; y++) {
            var left = 1 - y / 47;
            raw.push(0, 255, 255, 255, Math.round(255 * left * left));
        }
        return (sheenPicture = png(1, 48, true, raw));
    }

    /** One end of the server dock, `width` by `height`: the panel's own color, solid at the edge and clear further in. */
    function dockEnd(right, width, height, sheenHeight) {
        var body = toRgb(look.body), raw = [];
        for (var y = 0; y < height; y++) {
            raw.push(0);
            var left = clamp(1 - (y + 0.5) / sheenHeight, 0, 1), light = look.sheen * left * left;
            for (var x = 0; x < width; x++) {
                var step = ((right ? x : width - 1 - x) + 0.5) / width;
                for (var i = 0; i < 3; i++) raw.push(Math.round(body[i] + (255 - body[i]) * light));
                raw.push(Math.round(255 * step * step * (3 - 2 * step)));
            }
        }
        return png(width, height, true, raw);
    }

    // ------------------------------------------------------------------
    // Layer 1: Distra's theme engine

    function themes() {
        var api = globalThis.distra && globalThis.distra.themes;
        return api && typeof api.applyPluginTheme === "function" && typeof api.selectTheme === "function" && typeof api.getSelectedTheme === "function" ? api : null;
    }

    /** All backgrounds here are solid: Discord draws them without blur, so text below would show through. */
    function buildSemantic() {
        var s = {};
        function set(names, color) { names.forEach(function (name) { s[name] = color; }); }
        if (on("colors")) {
            set(["TEXT_LINK", "TEXT_BRAND", "ICON_BRAND", "CONTROL_BRAND_FOREGROUND"], look.accentText);
            set(["BACKGROUND_BRAND"], look.button);
            set(["BORDER_MUTED", "BORDER_SUBTLE"], look.edge);
            set(["MESSAGE_MENTIONED_BACKGROUND_DEFAULT"], look.mention);
            set(["MESSAGE_HIGHLIGHT_BACKGROUND_DEFAULT"], look.mine);
        }
        if (on("tabBar")) set(["MOBILE_FLOATINGBAR_BACKGROUND", "MOBILE_FLOATINGBAR_BACKGROUND_NAMEPLATE"], look.surface);
        if (on("chatInput")) {
            set(["MOBILE_CHATINPUT_BACKGROUND_DEFAULT", "MOBILE_CHATINPUT_BACKGROUND_ACTIVE"], look.surface);
            set(["MOBILE_CHATINPUT_BORDER_DEFAULT", "MOBILE_CHATINPUT_BORDER_ACTIVE"], look.edge);
        }
        if (on("headers")) set(["MOBILE_HEADER_BORDER"], look.edge);
        // The chat's own header and the strip by the home indicator belong to the wallpaper: no line, no second color.
        if (on("headers") || on("wallpaper")) set(["STANDALONE_CHANNEL_HEADER_BORDER"], alpha(look.line, 0));
        if (ownPicture()) set(["MOBILE_KEYBOARD_GAP_BACKGROUND"], alpha(look.ground, 0));
        if (on("cards")) {
            set(["TABLEROW_BACKGROUND_DEFAULT", "CARD_BACKGROUND_DEFAULT", "CARD_SECONDARY_BACKGROUND_DEFAULT"], look.surface);
            set(["TABLEROW_BACKGROUND_PRESSED", "CARD_SECONDARY_BACKGROUND_ACTIVE"], look.raised);
        }
        if (profileOn()) set(["CARD_MUTED_BG"], profileCard());
        if (on("sheets")) set(["MOBILE_ACTIONSHEET_BACKGROUND"], look.light ? look.ground : look.body);
        if (on("buttons")) {
            var button = toHsl(look.button);
            set(["CONTROL_PRIMARY_BACKGROUND_DEFAULT"], look.button);
            set(["CONTROL_PRIMARY_BACKGROUND_ACTIVE"], hsl(button[0], button[1], button[2] * 0.86));
            set(["CONTROL_PRIMARY_TEXT_DEFAULT"], "#ffffff");
            set(["CONTROL_PRIMARY_BORDER_DEFAULT", "CONTROL_PRIMARY_BORDER_ACTIVE"], alpha("#ffffff", 0.12));
            set(["CONTROL_SECONDARY_BACKGROUND_DEFAULT"], look.raised);
            set(["CONTROL_SECONDARY_BACKGROUND_ACTIVE"], look.pressed);
            set(["CONTROL_SECONDARY_BORDER_DEFAULT", "CONTROL_SECONDARY_BORDER_ACTIVE"], look.edge);
        }
        return s;
    }

    /**
     * Dewglass draws the chat wallpaper itself, behind the whole screen. Distra can only draw it behind the
     * message list, which leaves the header and the bottom flat. That way is only used when the hook is missing.
     */
    function ownPicture() { return on("wallpaper") && !!hooks["Chat picture"] && hooks["Chat picture"].state === "hooked"; }

    /** Without the picture: that is only made when the theme really has to be applied. */
    function buildManifest() {
        var raw = {};
        if (on("colors")) {
            for (var step = 1; step <= 100; step++) raw["NEUTRAL_" + step] = neutral(look.preset, step);
            raw.BRAND_500 = raw.BLURPLE_50 = look.button;
            raw.BRAND_360 = look.accentText;
        }
        var main = { type: look.light ? "light" : "dark", raw: raw, semantic: buildSemantic() };
        var print = crc32(charCodes(JSON.stringify(main) + (on("wallpaper") ? wallKey(look.wall) + ownPicture() : ""))).toString(16);
        return {
            spec: 3, type: "color", id: THEME_ID, version: VERSION, dewglass: VERSION + "-" + print,
            display: { name: "Dewglass", description: "Made by the Dewglass plugin. Turn the plugin off to remove it.", authors: [{ name: "kkaixzz" }] },
            main: main
        };
    }

    function applyTheme() {
        var api = themes();
        if (!api) {
            themeState = "not available in this version of Distra";
            return;
        }
        try {
            var wanted = AREAS.some(function (area) { return area[0] !== "messages" && area[0] !== "lists" && area[0] !== "dock" && area[0] !== "profile" && area[0] !== "settings" && on(area[0]); });
            if (!wanted) {
                restoreTheme();
                themeState = "not needed";
                return;
            }
            var manifest = buildManifest();
            var selected = api.getSelectedTheme();
            var id = selected ? selected.id : null;
            // Distra already applied it before the first screen: applying it again would only flash.
            if (id === OUR_THEME && selected.manifest && selected.manifest.dewglass === manifest.dewglass) {
                if (selected.manifest.picture) wallCache[wallKey(look.wall)] = selected.manifest.picture;
                themeState = "applied";
                return;
            }
            // Distra makes the message list see-through and puts a picture behind it.
            if (on("wallpaper")) manifest.main.background = ownPicture() ? { url: clearPixel(), opacity: 1 } : { url: wallpaper(look.wall), opacity: 0.9 };
            // Kept with the theme, so it does not have to be made again at the next start. Distra ignores it.
            if (on("wallpaper") || on("lists")) manifest.picture = wallpaper(look.wall);
            if (id !== OUR_THEME) store.previousTheme = id;
            api.applyPluginTheme(THEME_ID, manifest);
            themeState = "applied";
        } catch (e) {
            themeState = "failed";
            note("Theme", e);
        }
    }

    /** Puts back the theme that was active before, and deletes ours. */
    function restoreTheme() {
        if (themeTimer !== null) clearTimeout(themeTimer);
        themeTimer = null;
        var api = themes();
        if (!api) return;
        attempt("Restore theme", function () {
            var selected = api.getSelectedTheme();
            if (selected && selected.id === OUR_THEME) {
                try {
                    api.selectTheme(store.previousTheme || null);
                } catch (e) {
                    api.selectTheme(null); // the old theme was deleted meanwhile
                }
            }
            if (typeof api.removeTheme === "function") api.removeTheme(OUR_THEME);
            store.previousTheme = null;
            themeState = "off";
        });
    }

    function settingsChanged() {
        if (!running) return;
        look = buildLook();
        dockChanged();
        if (themeTimer !== null) clearTimeout(themeTimer);
        // A moment later, so quick taps apply once.
        themeTimer = setTimeout(function () {
            themeTimer = null;
            if (!running) return;
            applyTheme();
            syncStatusBar();
        }, 200);
    }

    // ------------------------------------------------------------------
    // Clock, signal and battery at the top. Discord colors them for its own light or dark setting, so with
    // Discord on light they are black, also on a dark preset. The iOS appearance itself is not touched.

    function setStatusBar(style) {
        var bar = Native().StatusBar;
        if (bar && typeof bar.setBarStyle === "function") bar.setBarStyle(style);
    }

    function syncStatusBar() {
        attempt("Status bar", function () {
            if (on("colors")) {
                barChanged = true;
                setStatusBar(look.light ? "dark-content" : "light-content");
            } else if (barChanged) {
                barChanged = false;
                var discord = metro.findByStoreName("ThemeStore");
                setStatusBar(discord && discord.theme === "light" ? "dark-content" : "light-content");
            }
        });
    }

    // ------------------------------------------------------------------
    // Glass

    function fillStyle(extra) {
        var style = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 };
        for (var key in extra) style[key] = extra[key];
        return style;
    }

    /** The thinnest line the screen can draw. */
    function hairline() {
        var sheet = Native().StyleSheet;
        return sheet && sheet.hairlineWidth || 0.5;
    }

    /** `make()` once per look and name. The same objects every time let React skip work while scrolling. */
    var made = {};
    function perLook(name, make) {
        var entry = made[name];
        if (!entry || entry.version !== look.version) entry = made[name] = { version: look.version, value: make() };
        return entry.value;
    }

    /** Shows its fallback instead of crashing when something inside it fails. ES5, for Discord's JS engine. */
    function makeBoundary() {
        var React = ReactLib();
        function SafeArea(props) {
            React.Component.call(this, props);
            this.state = { failed: false };
        }
        SafeArea.prototype = Object.create(React.Component.prototype);
        SafeArea.prototype.constructor = SafeArea;
        SafeArea.getDerivedStateFromError = function () { return { failed: true }; };
        SafeArea.prototype.componentDidCatch = function (error) {
            var tell = this.props.onFail;
            attempt("Boundary", function () { if (tell) tell(error); });
        };
        SafeArea.prototype.render = function () {
            return this.state.failed ? this.props.fallback || null : this.props.children;
        };
        return SafeArea;
    }

    function onBlurFail(error) {
        blurFailed = true;
        blurState = "failed, using solid surfaces";
        note("Native blur", error);
    }

    function blurOn() { return !!BlurView && !blurFailed && store.blur !== false; }

    /** The glass itself: blur, one clean color, a soft light from above and a hairline edge. Solid without blur. */
    function Glass(props) {
        var RN = Native();
        var bottom = props.flatBottom ? 0 : props.radius;
        var shape = { borderTopLeftRadius: props.radius, borderTopRightRadius: props.radius, borderBottomLeftRadius: bottom, borderBottomRightRadius: bottom };
        var outer = fillStyle(shape);
        outer.overflow = "hidden";
        // Below what the bar itself holds. A place that draws its glass first needs no negative layer.
        outer.zIndex = props.inOrder ? 0 : -1;
        var edge = fillStyle(shape);
        edge.borderWidth = hairline();
        edge.borderColor = look.edge;
        if (props.flatBottom) edge.borderBottomWidth = 0;
        var color = props.blur ? alpha(look.body, Math.max(look.opacity, props.minOpacity || 0)) : look.body;
        return h(RN.View, { pointerEvents: "none", style: outer },
            props.blur ? h(Boundary, { key: "blur", onFail: onBlurFail, fallback: h(RN.View, { style: fillStyle({ backgroundColor: look.body }) }) },
                h(BlurView, { blurTheme: look.light ? "light" : "dark", blurStyle: "ultra-thin", style: fillStyle() })) : null,
            h(RN.View, { key: "body", style: fillStyle({ backgroundColor: color }) }),
            h(RN.Image, { key: "sheen", source: { uri: sheen() }, resizeMode: "stretch", style: { position: "absolute", top: 0, left: 0, right: 0, width: "100%", height: props.sheen, opacity: look.sheen } }),
            h(RN.View, { key: "edge", style: edge })
        );
    }

    /** One shared element per place, so React does not draw the glass again when Discord redraws around it. */
    function glass(radius, sheenHeight, extra) {
        var blur = blurOn();
        return perLook("glass" + radius + JSON.stringify(extra || {}) + blur, function () {
            var props = { key: "dewglass", radius: radius, sheen: sheenHeight, blur: blur };
            for (var key in extra) props[key] = extra[key];
            return h(Glass, props);
        });
    }

    /** Backdrop of a sheet. Discord's sheet passes its own style, with the size and position. */
    function SheetGlass(props) {
        return h(Native().View, {
            pointerEvents: "none",
            style: [props.style, { backgroundColor: "transparent", overflow: "hidden", borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet }]
        }, glass(RADIUS.sheet, 72, { flatBottom: true, minOpacity: 0.84 }));
    }

    // ------------------------------------------------------------------
    // Backgrounds

    function screenSize() { return Native().Dimensions.get("window"); }

    /** The wallpaper behind a whole chat. One shared element, so it is not drawn again while scrolling. */
    function chatPicture(behind) {
        return perLook("chat" + behind, function () {
            var RN = Native(), place = fillStyle({ backgroundColor: look.ground });
            if (behind) place.zIndex = -1;
            if (look.back) return h(RN.View, { key: "dewglass", pointerEvents: "none", style: place }, backdrop("chat"));
            return h(RN.View, { key: "dewglass", pointerEvents: "none", style: place },
                h(RN.Image, { source: { uri: wallpaper(look.wall) }, resizeMode: "stretch", style: fillStyle({ width: "100%", height: "100%" }) }));
        });
    }

    /** The same picture at the same place on the screen, softer, for a panel that starts at x, y. */
    function listGlow(x, y, behind) {
        var size = screenSize();
        return perLook(["list", x, y, size.width, size.height, behind].join(), function () {
            var place = { position: "absolute", left: -x, top: -y, width: size.width, height: size.height, opacity: LIST_GLOW };
            if (behind) place.zIndex = -1;
            if (look.back) {
                // Dimmed instead of see-through: a see-through layer with movement in it costs far more to draw.
                place.opacity = 1;
                return h(Native().View, { key: "dewglass", pointerEvents: "none", style: place }, backdrop("list"));
            }
            return h(Native().Image, { key: "dewglass", source: { uri: wallpaper(look.wall) }, resizeMode: "stretch", accessible: false, style: place });
        });
    }

    /** Fills the area behind the chat input with the matching part of the wallpaper. `below` is what lies under it. */
    function ChatFade(props) {
        var RN = Native();
        var height = ReactLib().useState(props.fade + 56);
        var keyboard = ReactLib().useState(0);
        ReactLib().useEffect(function () {
            // The input moves up with the keyboard, the wallpaper stays: use the part that is behind it then.
            var keys = RN.Keyboard, listening = [];
            attempt("Keyboard", function () {
                if (!keys || typeof keys.addListener !== "function") return;
                listening.push(keys.addListener("keyboardWillShow", function (event) {
                    var at = event && event.endCoordinates;
                    keyboard[1](at && at.height > 0 ? Math.round(at.height) : 0);
                }));
                listening.push(keys.addListener("keyboardWillHide", function () { keyboard[1](0); }));
            });
            return function () { listening.forEach(function (item) { if (item && item.remove) item.remove(); }); };
        }, []);
        var screen = screenSize().height;
        // iPhones without a home button keep 34 points free at the bottom.
        var end = screen - Math.max(screen >= 780 ? 34 : 0, keyboard[0]) - props.below;
        var key = ["fade", height[0], props.fade, end, screen].join();
        var source = perLook(key, function () {
            // Another background can move or come from a link, so it cannot be cut to fit here. Messages fade into its color.
            if (look.back) return { uri: fadeStrip(shown().ground, props.fade / height[0], props.fade ? 0.84 : 0.6) };
            return { uri: wallStrip(look.wall, (end - height[0]) / screen, end / screen, props.fade / height[0], clamp(Math.round(height[0] / 3), 8, 48)) };
        });
        return h(RN.View, {
            pointerEvents: "none", style: fillStyle(),
            onLayout: function (event) {
                // Steps of 4 points, so a new picture is only made when the input grows by a line.
                var next = Math.max(4, Math.round(event.nativeEvent.layout.height / 4) * 4);
                if (next !== height[0]) height[1](next);
            }
        }, h(RN.Image, { source: source, resizeMode: "stretch", fadeDuration: 0, style: fillStyle({ width: "100%", height: "100%" }) }));
    }

    // ------------------------------------------------------------------
    // Profile page

    /** The profile's colors only fit together with the preset's own background and text. */
    function profileOn() { return on("profile") && on("colors"); }
    /** Set by Discord's color hook: this profile has a Nitro theme of its own, which is kept as it is. */
    var ownProfileTheme = false;
    function profileCard() { return look.light ? alpha("#ffffff", 0.72) : alpha(look.preset.wall[0], 0.4); }

    /**
     * Lies on a banner that is one plain color and lets it melt into the page. With `whole` it also is the
     * banner: the two glows of the preset, side by side.
     */
    function bannerPicture(whole) {
        var ground = toRgb(look.ground), from = toRgb(look.preset.wall[0]), to = toRgb(look.preset.wall[1]);
        var raw = [], width = whole ? 40 : 1, rows = 64;
        for (var y = 0; y < rows; y++) {
            raw.push(0);
            var step = clamp((y / (rows - 1) - 0.3) / 0.7, 0, 1), solid = step * step * (3 - 2 * step);
            for (var x = 0; x < width; x++) {
                var across = x / Math.max(1, width - 1), dither = ((x * 5 + y * 3) % 8) / 8 - 0.44;
                for (var i = 0; i < 3; i++) {
                    var color = from[i] + (to[i] - from[i]) * across;
                    raw.push(whole ? clamp(Math.round(color + (ground[i] - color) * solid + dither), 0, 255) : ground[i]);
                }
                raw.push(whole ? 255 : Math.round(255 * solid));
            }
        }
        return png(width, rows, true, raw);
    }

    function bannerLayer(whole) {
        return perLook("banner" + whole, function () {
            return h(Native().Image, { key: "dewglass", source: { uri: bannerPicture(whole) }, resizeMode: "stretch", fadeDuration: 0, accessible: false, style: fillStyle({ width: "100%", height: "100%" }) });
        });
    }

    /** Room below the last card, on top of what Discord leaves. Its own amount ends behind the floating bar. */
    var PROFILE_ROOM = 40;
    var roomStyles = new WeakMap();
    function withRoom(style) {
        var known = roomStyles.get(style);
        if (!known) roomStyles.set(style, known = Object.assign({}, style, { paddingBottom: style.paddingBottom + PROFILE_ROOM }));
        return known;
    }

    /** Discord's own profile screen -> the same screen with the soft banner. Kept, so React sees one component. */
    var softProfiles = new WeakMap();
    function softProfile(Screen) {
        var known = softProfiles.get(Screen);
        if (known) return known;
        function SoftProfile(props) {
            var element = Screen(props);
            if (!element || !on("profile")) return element;
            return attempt("Profile page", function () {
                var clone = ReactLib().cloneElement, themed = false;
                var next = replaceFirst(element, function (part) {
                    if (part.primaryColor != null && part.secondaryColor != null) themed = true;
                    return typeof part.onScroll === "function" && !!part.contentContainerStyle && typeof part.contentContainerStyle.paddingBottom === "number";
                }, function (list) { return clone(list, { contentContainerStyle: withRoom(list.props.contentContainerStyle) }); }, 0);
                if (themed || !on("colors")) return next;
                return replaceFirst(next, function (part) { return !!bannerFill(part); }, function (banner) {
                    var parts = banner.props.children, fill = bannerFill(banner.props);
                    // A picture someone chose as banner is never touched.
                    if (parts[1]) return banner;
                    var layer = bannerLayer(fill.toLowerCase() === look.preset.wall[0]);
                    return clone(banner, { children: [parts[0], layer].concat(parts.slice(2)) });
                }, 0);
            }) || element;
        }
        softProfiles.set(Screen, SoftProfile);
        return SoftProfile;
    }

    /** The plain color in Discord's banner: its first layer, below the picture and the blur. */
    function bannerFill(props) {
        var parts = props.children, style = Array.isArray(parts) && parts.length === 3 && parts[0] && parts[0].props && !parts[0].props.children && parts[0].props.style;
        var color = Array.isArray(style) && style.length === 2 && style[1] && Object.keys(style[1]).length === 1 && style[1].backgroundColor;
        return typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? color : null;
    }

    var cardStyles = new WeakMap();
    function profileStyles(styles) {
        var known = cardStyles.get(styles);
        if (!known) cardStyles.set(styles, known = Object.assign({}, styles, { card: Object.assign({}, styles.card, { borderRadius: RADIUS.card }) }));
        return known;
    }

    /**
     * Badges that Distra and plugins add. Discord's sheet is drawn from its official catalogue, so they are
     * missing there. Asking the profile's own badge list with no official badges leaves exactly the added ones.
     */
    function customBadges(id) {
        var list = byPath(FILES.badgeList), store = metro.findByStoreName("UserProfileStore");
        if (!list || typeof list.default !== "function" || !id) return [];
        var profile = store && store.getUserProfile ? store.getUserProfile(id) : null;
        var badges = list.default(Object.assign({}, profile, { userId: id, getBadges: function () { return []; } }));
        return Array.isArray(badges) ? badges.filter(function (badge) { return badge && badge.id && badge.icon; }) : [];
    }

    /** Only shows them. They are not Discord's, so they cannot be moved or hidden, and nothing is saved. */
    function CustomBadges() {
        var RN = Native(), badges = customBadges(currentUserId());
        if (!badges.length) return null;
        var icons = metro.findByProps("getProfileBadgeIconUrl"), dark = !on("colors") || !look.light;
        // Without our colors the sheet follows Discord's own light or dark setting.
        if (!on("colors")) { var themeStore = metro.findByStoreName("ThemeStore"); dark = !themeStore || themeStore.theme !== "light"; }
        var text = dark ? "#f4f7fb" : "#10192a", faint = dark ? "#aab5c6" : "#4a566a";
        return h(RN.View, { style: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 } },
            h(RN.Text, { key: "title", accessibilityRole: "header", style: { color: text, fontSize: 16, fontWeight: "600" } }, "Custom badges"),
            h(RN.Text, { key: "note", style: { color: faint, fontSize: 13, lineHeight: 18, marginTop: 4, marginBottom: 12 } }, "Added by Distra or a plugin. Discord does not know them, so they cannot be moved or hidden here."),
            h(RN.View, { key: "list", style: { gap: 8 } }, badges.map(function (badge) {
                var name = String(badge.description || "Custom badge");
                var url = icons ? attempt("Badge picture", function () { return icons.getProfileBadgeIconUrl(badge); }) : null;
                return h(RN.View, {
                    key: String(badge.id), accessible: true, accessibilityLabel: name,
                    style: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 8, borderRadius: RADIUS.card, borderWidth: hairline(), borderColor: alpha(text, 0.16), backgroundColor: alpha(text, 0.06) }
                },
                    typeof url === "string" ? h(RN.Image, { key: "icon", source: { uri: url }, resizeMode: "contain", style: { width: 28, height: 28 } }) : null,
                    h(RN.Text, { key: "name", numberOfLines: 2, style: { color: text, fontSize: 15, flex: 1 } }, name));
            }))
        );
    }

    var CLEAR = { backgroundColor: "transparent" };
    /** Discord's chat header -> the same header without its own background. Kept, so React sees one component. */
    var clearHeaders = new WeakMap();
    function clearHeader(Header) {
        var known = clearHeaders.get(Header);
        if (known) return known;
        function ClearHeader(props) {
            var element = Header(props);
            if (!on("wallpaper")) return element;
            return attempt("Chat header", function () {
                var parts = element.props.children, bar = parts[0];
                return ReactLib().cloneElement(element, { children: [ReactLib().cloneElement(bar, { style: [bar.props.style, CLEAR] })].concat(parts.slice(1)) });
            }) || element;
        }
        clearHeaders.set(Header, ClearHeader);
        return ClearHeader;
    }

    // ------------------------------------------------------------------
    // Layer 2: patches

    /** Where the render function of `exports[name]` lives: [object, key], or null. */
    function renderTarget(exports, name) {
        var component = exports && exports[name];
        if (!component) return null;
        if (typeof component === "function") return [exports, name];
        if (typeof component.type === "function") return [component, "type"];
        if (component.type && typeof component.type.render === "function") return [component.type, "render"];
        if (typeof component.render === "function") return [component, "render"];
        return null;
    }

    function canReplace(parent, key) {
        var own = Object.getOwnPropertyDescriptor(parent, key);
        return !own || !!own.writable || !!own.set;
    }

    /**
     * Patches one function. `change` only runs while its area is on, and an error in it leaves
     * Discord's own result in place.
     */
    function hook(area, label, kind, find, change) {
        var entry = hooks[label] = { area: area, state: "not found", seen: 0 };
        try {
            var target = find();
            if (!target) return;
            if (!canReplace(target[0], target[1])) {
                entry.state = "found, but locked";
                return;
            }
            var callback = function (args, result) {
                if (!on(area)) return undefined;
                try {
                    var changed = change(args, result);
                    if (changed !== undefined) entry.seen += 1;
                    return changed;
                } catch (e) {
                    fail(area, label, e);
                    return undefined;
                }
            };
            unpatches.push(patcher[kind](target[1], target[0], callback));
            if (target[2]) unpatches.push(patcher[kind](target[1], target[2], callback));
            entry.state = "hooked";
        } catch (e) {
            entry.state = "failed";
            note(label, e);
        }
    }

    function fromFile(path, name) {
        return function () {
            var exports = byPath(path);
            var target = renderTarget(exports, name);
            // Discord's design index can hold its own copy of a plain function component.
            if (target && target[0] === exports) {
                var index = attempt("Design index", function () { return byPath(FILES.designIndex); });
                var copy = index && index !== exports ? Object.getOwnPropertyDescriptor(index, name) : null;
                if (copy && copy.writable && copy.value === exports[name]) target.push(index);
            }
            return target;
        };
    }

    /**
     * Replaces the first element in a rendered tree that `matches`. Returns the same tree when there is
     * none. Nothing is changed in place.
     */
    function replaceFirst(node, matches, replace, depth) {
        if (!node || typeof node !== "object" || depth > 12) return node;
        if (Array.isArray(node)) {
            for (var i = 0; i < node.length; i++) {
                var next = replaceFirst(node[i], matches, replace, depth + 1);
                if (next !== node[i]) {
                    var copy = node.slice();
                    copy[i] = next;
                    return copy;
                }
            }
            return node;
        }
        if (!node.props) return node;
        if (matches(node.props)) return replace(node);
        var children = replaceFirst(node.props.children, matches, replace, depth + 1);
        return children === node.props.children ? node : ReactLib().cloneElement(node, { children: children });
    }

    /** Same style object for the same input, so Discord's memoized parts stay memoized. */
    var styleCache = new WeakMap();
    var NO_STYLE = {};
    function headerStyle(style) {
        var key = style && typeof style === "object" ? style : NO_STYLE;
        var cached = styleCache.get(key);
        if (cached && cached.version === look.version) return cached.style;
        // Straight across the screen: round corners here would show another color behind them.
        var styles = [style, { backgroundColor: look.ground, borderBottomWidth: hairline(), borderColor: look.edge }];
        styleCache.set(key, { version: look.version, style: styles });
        return styles;
    }

    function edgeStyle() {
        return perLook("edge", function () { return { borderWidth: hairline(), borderColor: look.edge }; });
    }
    var CARD_CORNERS = { borderRadius: RADIUS.card };
    var CLEAR_INPUT = { backgroundColor: "transparent", borderWidth: 0, borderRadius: RADIUS.input };

    function withProps(args, changes) {
        return [Object.assign({}, args[0], changes)].concat(Array.prototype.slice.call(args, 1));
    }

    /** Runs for every message that is drawn, so the store is only searched for once. */
    function currentUserId() {
        if (!userStore) userStore = metro.findByStoreName("UserStore");
        var me = userStore && userStore.getCurrentUser();
        return me ? String(me.id) : null;
    }

    function installHooks() {
        var barHeight = attempt("Bar size", function () {
            var constants = byPath(FILES.barConstants);
            return constants && Number(constants.YOU_BAR_HEIGHT);
        }) || 0;

        hook("tabBar", "Floating bar", "after", fromFile(FILES.barBackground, "default"), function (args, element) {
            var props = args[0];
            // While something is docked above it, Discord animates the corners: keep its own shape then.
            if (!element || !props || props.condensedReason != null || !(props.barWidth > 0) || !barHeight) return undefined;
            return h(Native().View, { style: { position: "absolute", width: props.barWidth, height: barHeight, borderRadius: barHeight / 2 } },
                glass(barHeight / 2, "70%"));
        });

        hook("tabBar", "Fade under the bar", "after", fromFile(FILES.barShade, "default"), function (args, element) {
            var React = ReactLib();
            var parts = element && element.props && element.props.children;
            if (!Array.isArray(parts) || parts.length !== 3) return undefined;
            // The first part only blocks touches and stays as it is.
            return React.cloneElement(element, {
                children: parts.map(function (part, i) {
                    return i === 0 || !part || !part.props ? part : React.cloneElement(part, { style: [part.props.style, { opacity: 0.45 }] });
                })
            });
        });

        hook("chatInput", "Chat input", "after", fromFile(FILES.chatInput, "default"), function (args, element) {
            var next = replaceFirst(element, function (props) {
                return typeof props.onStartShouldSetResponder === "function" && typeof props.onResponderRelease === "function" && typeof props.onLayout === "function";
            }, function (box) {
                return ReactLib().cloneElement(box, {
                    style: [box.props.style, CLEAR_INPUT],
                    // Last in the list, but drawn behind (zIndex -1), so the text field keeps its place and state.
                    children: [].concat(box.props.children, glass(RADIUS.input, 36))
                });
            }, 0);
            return next === element ? undefined : next;
        });

        hook("headers", "Headers", "before", fromFile(FILES.header, "Header"), function (args) {
            return args[0] ? withProps(args, { style: headerStyle(args[0].style) }) : undefined;
        });

        hook("cards", "Cards", "before", fromFile(FILES.card, "Card"), function (args) {
            var props = args[0];
            if (!props || props.variant === "transparent" || props.border === "none") return undefined;
            return withProps(args, {
                radius: props.radius == null ? RADIUS.card : props.radius,
                style: [edgeStyle(), props.style]
            });
        });

        hook("cards", "Settings groups", "after", fromFile(FILES.group, "TableRowGroup"), function (args, element) {
            var next = replaceFirst(element, function (props) {
                return "accessibilityRole" in props && "accessibilityLabel" in props && Array.isArray(props.style);
            }, function (box) {
                var trailing = args[0] && args[0].hasTrailingText;
                return ReactLib().cloneElement(box, { style: [box.props.style, edgeStyle(), trailing ? null : CARD_CORNERS] });
            }, 0);
            return next === element ? undefined : next;
        });

        hook("sheets", "Sheets", "before", fromFile(FILES.sheet, "BottomSheet"), function (args) {
            var props = args[0];
            // Sheets that bring their own background (profiles, promotions) keep it.
            if (!props || props.backgroundComponent != null || props.borderGradient != null || props.backgroundStyles != null || props.showGradient) return undefined;
            return withProps(args, { backgroundComponent: SheetGlass });
        });

        hook("wallpaper", "Chat screen", "after", fromFile(FILES.channelScreen, "default"), function (args, element) {
            if (!ownPicture()) return undefined;
            var clone = ReactLib().cloneElement;
            var next = replaceFirst(element, function (props) {
                var parts = props.children;
                return Array.isArray(parts) && parts.length === 2 && !!parts[0] && !!parts[1] && !!parts[1].props && parts[1].props.name === "chat_container";
            }, function (box) {
                var header = box.props.children[0], chat = box.props.children[1], view = chat.props.children;
                // With the chat beside the list (iPad) the header has a frame of its own: leave that as it is.
                if (!header.props || header.props.frame != null || typeof header.type !== "function" || !view || !view.props) return box;
                return clone(box, {
                    children: [
                        h(clearHeader(header.type), header.props),
                        // The chat inside is told that its wallpaper is already there.
                        clone(chat, { style: [chat.props.style, CLEAR], children: clone(view, { dewglassPicture: true }) }),
                        chatPicture(true)
                    ]
                });
            }, 0);
            return next === element ? undefined : next;
        });

        // Chats that open in another place, like a call, draw the wallpaper themselves.
        hook("wallpaper", "Chat picture", "after", fromFile(FILES.chatView, "default"), function (args, element) {
            var parts = element && element.props && element.props.children;
            if (!args[0] || args[0].dewglassPicture || args[0].disableGradient || !Array.isArray(parts) || parts.length !== 3) return undefined;
            var React = ReactLib();
            // Takes the place of Discord's own theme gradient, so everything around it keeps its position.
            return React.cloneElement(element, { children: [parts[0], h(React.Fragment, null, parts[1], chatPicture(false)), parts[2]] });
        });

        hook("wallpaper", "Fade above the chat input", "after", fromFile(FILES.chatFade, "ChatInputScrimGradient"), function (args, element) {
            var parts = element && element.props && element.props.children;
            var first = Array.isArray(parts) && parts[0] && parts[0].props && parts[0].props.style;
            if (!ownPicture() || !first || !(first.height > 0)) return undefined;
            return ReactLib().cloneElement(element, { children: h(ChatFade, { fade: first.height, below: args[0] && args[0].inline ? 56 : 0 }) });
        });

        hook("wallpaper", "Background while someone types", "after", fromFile(FILES.chatInput, "default"), function (args, element) {
            if (!ownPicture()) return undefined;
            var next = replaceFirst(element, function (props) {
                var style = props.style;
                return props.pointerEvents === "none" && !props.children && !!style && style.position === "absolute" && style.top === 0 && style.bottom === 0 && !!style.backgroundColor;
            }, function (box) {
                return ReactLib().cloneElement(box, { style: Object.assign({}, box.props.style, CLEAR), children: h(ChatFade, { fade: 0, below: 0 }) });
            }, 0);
            return next === element ? undefined : next;
        });

        hook("dock", "Server dock", "after", fromFile(FILES.mainChannels, "default"), function (args, element) {
            var inner = element && element.props && element.props.children;
            if (!inner || !renderOf(inner.type)) return undefined;
            return ReactLib().cloneElement(element, { children: h(screenGate(inner.type), inner.props) });
        });

        hook("dock", "List width", "after", fromFile(FILES.listWidth, "default"), function (args, width) {
            return dockShown() && typeof width === "number" ? width + RAIL : undefined;
        });

        hook("dock", "Room below the lists", "after", fromFile(FILES.channelList, "default"), function (args, element) {
            var parts = element && element.props && element.props.children, clone = ReactLib().cloneElement;
            if (!dockShown() || !Array.isArray(parts) || parts.length !== 3 || !parts[0]) return undefined;
            // The list goes on below the glass. Only its end moves up, so the last row can be reached.
            var room = DOCK_HEIGHT + DOCK_GAP + DOCK_CLEAR;
            var list = replaceFirst(parts[2], function (props) { return typeof props.insetEnd === "number"; }, function (found) {
                var end = found.props.scrollIndicatorInsetBottom;
                return clone(found, { insetEnd: found.props.insetEnd + room, scrollIndicatorInsetBottom: typeof end === "number" ? end + room : end });
            }, 0);
            return clone(element, {
                style: [].concat(element.props.style, { borderTopLeftRadius: RADIUS.card, borderTopRightRadius: RADIUS.card }),
                children: [clone(parts[0], { offsetX: 0 }), parts[1], list]
            });
        });

        hook("lists", "Channel list", "after", fromFile(FILES.channelList, "default"), function (args, element) {
            var parts = element && element.props && element.props.children;
            if (!Array.isArray(parts) || parts.length !== 3 || !parts[0] || !parts[1] || !parts[1].props || !parts[1].props.style) return undefined;
            // Discord's own gradient, the first part, knows where the panel starts.
            var at = parts[0].props || {}, clone = ReactLib().cloneElement;
            return clone(element, { children: [parts[0], clone(parts[1], { children: listGlow(Number(at.offsetX) || 0, Number(at.offsetY) || 0, false) }), parts[2]] });
        });

        hook("lists", "Server list", "after", fromFile(FILES.mainPanel, "default"), function (args, element) {
            var next = replaceFirst(element, function (props) {
                return props.collapsable === false && Array.isArray(props.style) && props.style.length === 2 && !!props.children;
            }, function (box) {
                // Last in the list, but drawn behind (zIndex -1), so everything in it keeps its place and state.
                return ReactLib().cloneElement(box, { children: [].concat(box.props.children, listGlow(0, 0, true)) });
            }, 0);
            return next === element ? undefined : next;
        });

        hook("colors", "Status bar", "before", function () {
            var bar = Native().StatusBar;
            return bar && typeof bar.setBarStyle === "function" ? [bar, "setBarStyle"] : null;
        }, function (args) {
            // On a light preset, light-content is left alone: Discord uses it on top of photos and videos.
            var style = look.light ? args[0] === "light-content" ? args[0] : "dark-content" : "light-content";
            return style === args[0] ? undefined : [style].concat(Array.prototype.slice.call(args, 1));
        });

        hook("colors", "Status bar of the main screen", "after", fromFile(FILES.statusBar, "default"), function (args, element) {
            var style = look.light ? "dark-content" : "light-content";
            if (!element || !element.props || !element.props.barStyle || element.props.barStyle === style) return undefined;
            return ReactLib().cloneElement(element, { barStyle: style });
        });

        hook("profile", "Profile banner", "after", fromFile(FILES.profileColor, "useUserProfileBannerBackgroundColor"), function (args, color) {
            var asked = args[0] || {}, profile = asked.displayProfile;
            if (typeof color !== "number" || !on("colors")) return undefined;
            if (profile && profile.primaryColor != null) {
                // A saved color is kept. Only on your own profile, a plain black or grey one gives way to the
                // preset: Discord fills the whole banner with it. A Nitro theme always stays.
                if (profile.themeColors && profile.themeColors.length) return undefined;
                if (!asked.user || String(asked.user.id) !== currentUserId()) return undefined;
            }
            var parts = toHsl("#" + ("00000" + (color & 0xffffff).toString(16)).slice(-6));
            // Without a saved color, Discord guesses from the avatar. A dark picture then gives a dead black box.
            if (parts[1] >= 0.12 && parts[2] >= 0.12) return undefined;
            return parseInt(look.preset.wall[0].slice(1), 16);
        });

        hook("profile", "Profile page", "after", fromFile(FILES.profilePage, "default"), function (args, element) {
            if (!element || typeof element.type !== "function" || !element.props || !element.props.user) return undefined;
            return h(softProfile(element.type), Object.assign({ key: element.key }, element.props));
        });

        hook("profile", "Profile colors", "after", fromFile(FILES.profileColors, "useUserProfileColors"), function (args, colors) {
            var asked = args[0] || {};
            ownProfileTheme = asked.primaryColor != null && asked.secondaryColor != null;
            if (ownProfileTheme || !on("colors") || !colors) return undefined;
            return Object.assign({}, colors, { containerBackground: profileCard(), containerBorderColor: look.edge });
        });

        hook("profile", "Profile cards", "after", fromFile(FILES.profileStyles, "default"), function (args, styles) {
            return styles && styles.card ? profileStyles(styles) : undefined;
        });

        hook("profile", "Profile card corners", "after", fromFile(FILES.profileStyles, "useUserProfileCardRadius"), function () { return RADIUS.card; });

        hook("profile", "Edit Profile button", "before", fromFile(FILES.profileButtons, "default"), function (args) {
            var props = args[0], button = props && props.secondaryButton, clone = ReactLib().cloneElement;
            if (!button || props.primaryButton || ownProfileTheme || !on("colors") || !button.props || button.props.variant !== "primary") return undefined;
            var icon = button.props.icon;
            return withProps(args, { secondaryButton: clone(button, { variant: "secondary", icon: icon && icon.props ? clone(icon, { color: look.accentText }) : icon }) });
        });

        hook("profile", "Profile bar", "after", fromFile(FILES.profileBar, "default"), function (args, element) {
            if (ownProfileTheme || !on("colors")) return undefined;
            var next = replaceFirst(element, function (props) {
                return !!props.style && props.style.flexDirection === "row" && props.style.backgroundColor != null && Array.isArray(props.children);
            }, function (bar) {
                // The glass is the first part, not a layer below: iOS would draw that behind the page.
                return ReactLib().cloneElement(bar, {
                    style: [bar.props.style, { backgroundColor: "transparent", borderColor: "transparent", borderRadius: RADIUS.card }],
                    children: [glass(RADIUS.card, 40, { inOrder: true, minOpacity: 0.84 })].concat(bar.props.children)
                });
            }, 0);
            return next === element ? undefined : next;
        });

        hook("profile", "Custom badges", "after", fromFile(FILES.badgeSheet, "default"), function (args, element) {
            var list = element && element.props && element.props.children;
            if (!list || Array.isArray(list) || !list.props || !list.props.children) return undefined;
            var clone = ReactLib().cloneElement;
            var more = h(Boundary, { key: "dewglass", onFail: function (error) { note("Custom badges", error); } }, h(CustomBadges, {}));
            return clone(element, { children: clone(list, {}, list.props.children, more) });
        });

        hook("messages", "My messages", "after", function () {
            var rows = metro.findByName("RowManager");
            return rows && rows.prototype && typeof rows.prototype.generate === "function" ? [rows.prototype, "generate"] : null;
        }, function (args, row) {
            var data = args[0];
            if (!data || data.rowType !== 1 || !row || !row.message || !data.message || !data.message.author) return undefined;
            // Mentions, replies and other plugins have a highlight of their own.
            if (row.backgroundHighlight && row.backgroundHighlight.backgroundColor != null) return undefined;
            if (String(data.message.author.id) !== currentUserId()) return undefined;
            row.backgroundHighlight = Object.assign({}, row.backgroundHighlight, perLook("message", function () {
                var color = Native().processColor;
                return { backgroundColor: color(look.mine), gutterColor: color(alpha(look.accent, 0.75)) };
            }));
            return row;
        });

        // These three stay on when Glass settings is off: the wrapper then only hands Discord's list back, so the switch works at once.
        hook("settingsScreen", "Settings list", "after", fromFile(FILES.settingsList, "SearchableSettingsList"), function (args, element) {
            return isRowList(element) ? h(SettingsScreen, { list: element }) : undefined;
        });

        hook("settingsScreen", "Settings pages", "after", fromFile(FILES.settingsList, "SettingsList"), function (args, element) {
            return element && element.props && isRowList(element.props.children) ? h(SettingsPage, { page: element }) : undefined;
        });

        hook("settingsScreen", "Settings header", "after", fromFile(FILES.settingsNav, "default"), function (args, element) {
            return glassScreens(element);
        });

        hook("settings", "Settings search", "before", fromFile(FILES.searchBar, "SearchBar"), function (args) {
            // `round` is an option of Discord's own search field.
            return settingsGlass() && args[0] && args[0].testID === SETTINGS_SEARCH ? withProps(args, { round: true }) : undefined;
        });

        hook("settings", "Settings search box", "after", fromFile(FILES.inputBox, "InputFieldContainer"), function (args, element) {
            if (!inGlass() || !element || !element.props || !Array.isArray(element.props.style)) return undefined;
            var clone = ReactLib().cloneElement;
            return replaceFirst(clone(element, { style: element.props.style.concat(boxStyle()) }), function (props) {
                return "placeholderTextColor" in props;
            }, function (field) { return clone(field, { placeholderTextColor: shown().faint }); }, 0);
        });

        hook("settings", "Settings arrows", "after", fromFile(FILES.rowArrow, "TableRowArrow"), function (args, element) {
            return inGlass() && element && element.props ? ReactLib().cloneElement(element, { style: [element.props.style, SOFT_ARROW] }) : undefined;
        });

        hook("settings", "Settings dividers", "after", fromFile(FILES.rowDivider, "TableRowDivider"), function (args, element) {
            return inGlass() && element && element.props ? ReactLib().cloneElement(element, { style: [element.props.style, SOFT_LINE] }) : undefined;
        });

        hook("settings", "Settings page groups", "after", fromFile(FILES.group, "TableRowGroup"), function (args, element) {
            if (!inGlass()) return undefined;
            var next = replaceFirst(element, function (props) {
                return "accessibilityRole" in props && "accessibilityLabel" in props && Array.isArray(props.style);
            }, function (box) { return ReactLib().cloneElement(box, { style: box.props.style.concat(groupStyle()) }); }, 0);
            return next === element ? undefined : next;
        });
    }

    function removeHooks() {
        dropPinnedRow();
        unpatches.splice(0).reverse().forEach(function (unpatch) { attempt("Remove patch", unpatch); });
        Object.keys(hooks).forEach(function (label) { hooks[label].state = "off"; });
        made = {};
        styleCache = new WeakMap();
        rowCache = new WeakMap();
        tintedIcons = new WeakMap();
        accountRow = null;
        userStore = null;
        themeStore = null;
        calmStore = null;
        otherSide = null;
        navigation = null;
        settingsRoutes = {};
        glassRoutes = {};
        drawnBars = {};
    }

    // ------------------------------------------------------------------
    // Layer 4: server dock
    //
    // Discord's main screen is two views side by side: the server icons, and the list next to them. The dock
    // leaves out the first, lets the second fill the screen and draws the icons in a row at the bottom.
    // Discord's own layout is kept as the fallback for everything that can go wrong.

    var ME = "@me";
    /** Width of Discord's column of server icons. */
    var RAIL = 72;
    var READ_WIDTH = 64;
    var TILE = 48, DOCK_PAD = 12, DOCK_HEIGHT = TILE + 2 * DOCK_PAD, DOCK_GAP = 12, DOCK_SIDE = 16;
    var DOCK_SHEEN = Math.round(DOCK_HEIGHT * 0.7);
    /** Frosted: what scrolls behind the dock is only a hint of color, also where Discord's blur does nothing. */
    var DOCK_FROST = 0.98;
    /** Space between the last row of a list and the dock. */
    var DOCK_CLEAR = 8;
    var UNREAD_RED = "#d22d39", VOICE_GREEN = "#3fbf72";
    var dock = { parts: null, missing: "", failed: false, shown: false, state: "Not used", listeners: [] };

    function dockChanged() {
        dock.listeners.slice().forEach(function (redraw) { attempt("Server dock", redraw); });
    }

    /** Redraws the component that calls it when the dock is switched on or off, or gets other colors. */
    function useDockUpdates() {
        var redraw = ReactLib().useReducer(function (n) { return n + 1; }, 0)[1];
        ReactLib().useEffect(function () {
            dock.listeners.push(redraw);
            return function () { dock.listeners = dock.listeners.filter(function (item) { return item !== redraw; }); };
        }, []);
    }

    /** What the dock is built from. Looked up when the main screen is first drawn: Discord has loaded it all by then. */
    function dockParts() {
        if (dock.parts || dock.missing) return dock.parts;
        function file(path, name) {
            var found = attempt("Server dock", function () { return byPath(path); });
            return found ? found[name] : undefined;
        }
        function find(name) { return attempt("Server dock", function () { return metro.findByStoreName(name); }); }
        function props() {
            var names = arguments;
            return attempt("Server dock", function () { return metro.findByProps.apply(metro, names); });
        }
        var flux = props("useStateFromStores"), folders = props("toggleGuildFolderExpand"), gestures = props("GestureDetector", "Gesture");
        var parts = {
            use: flux && flux.useStateFromStores,
            sorted: find("SortedGuildStore"), guilds: find("GuildStore"), read: find("GuildReadStateStore"), selected: find("SelectedGuildStore"),
            Icon: file(FILES.guildIcon, "default"),
            open: file(FILES.openServer, "default"),
            toggle: folders && folders.toggleGuildFolderExpand,
            height: file(FILES.barHeight, "useYouBarTotalHeight")
        };
        for (var name in parts) {
            if (parts[name]) continue;
            dock.missing = name;
            dock.state = "not available, " + name + " is missing";
            return null;
        }
        // The dock also works without these.
        parts.folders = folders;
        parts.margin = file(FILES.barMargins, "useYouBarHorizontalMargin");
        parts.quest = file(FILES.questHeight, "useMobileQuestDockHeight");
        parts.media = find("GuildMediaStateStore");
        parts.dms = find("PrivateChannelReadStateStore");
        parts.menu = file(FILES.serverMenu, "default");
        parts.folderMenu = file(FILES.folderMenu, "showGuildsBarFolderModal");
        parts.add = props("openCreateGuildModal");
        parts.ChatIcon = file(FILES.chatIcon, "ChatIcon");
        parts.PlusIcon = file(FILES.plusIcon, "CirclePlusIcon");
        parts.FolderIcon = file(FILES.folderIcon, "FolderIcon");
        // The same gesture Discord puts on its own sideways lists here, so a swipe scrolls them and does not open the chat.
        parts.Detector = gestures && gestures.GestureDetector;
        parts.gesture = parts.Detector ? attempt("Dock gesture", function () { return gestures.Gesture.Native().disallowInterruption(true); }) : null;
        return (dock.parts = parts);
    }

    /** Distra's own Server Drawer plugin moves the server icons too. Two of them would fight over the same space. */
    function otherDrawer() {
        return !!attempt("Server Drawer", function () {
            var api = globalThis.distra.plugins || {};
            return [api.builtins, api.plugins].some(function (list) {
                return Object.keys(list || {}).some(function (id) {
                    var record = list[id];
                    return record && record.enabled && /^server\s*drawer$/i.test(String(record.manifest && record.manifest.name).trim());
                });
            });
        });
    }

    function dockWanted() {
        if (!on("dock")) return false;
        if (dock.failed) return false;
        // Without this the last rows of a list would stay behind the dock.
        if (!hooks["Room below the lists"] || hooks["Room below the lists"].state !== "hooked") {
            dock.state = "off, Discord's lists were not found";
            return false;
        }
        if (otherDrawer()) {
            dock.state = "off, the Server Drawer plugin is on";
            return false;
        }
        return !!dockParts();
    }
    function dockShown() { return dock.shown && !dock.failed && on("dock"); }

    /** The render function of a function component or a memo around one. */
    function renderOf(type) {
        var render = typeof type === "function" ? type : type && typeof type.type === "function" ? type.type : null;
        return render && !(render.prototype && render.prototype.isReactComponent) ? render : null;
    }
    /** component -> its wrapped version. Kept, so React sees one component and keeps what is on screen. */
    var wrappers = new WeakMap();
    function wrapped(type, make) {
        var known = wrappers.get(type);
        if (!known) wrappers.set(type, known = make(renderOf(type)));
        return known;
    }

    /** Around the component that chooses between Discord's normal main screen and its test with a home drawer. */
    function screenGate(Inner) {
        return wrapped(Inner, function (render) {
            return function DewglassScreen(props) {
                var element = render(props);
                return attempt("Server dock", function () {
                    var child = element.props.children;
                    if (child && renderOf(child.type)) return ReactLib().cloneElement(element, { children: h(panelGate(child.type), child.props) });
                    return child == null && renderOf(element.type) ? h(drawerGate(element.type), element.props) : element;
                }) || element;
            };
        });
    }

    /** The home drawer slides the list aside to show server names. With the dock there is nothing below it, so it is left out. */
    function drawerGate(Drawer) {
        return wrapped(Drawer, function (render) {
            return function DewglassDrawer(props) {
                var tree = render(props), panel = null;
                useDockUpdates();
                if (!dockWanted()) return tree;
                replaceFirst(tree, function (props) { return "panelStyles" in props; }, function (found) { return (panel = found); }, 0);
                return panel && renderOf(panel.type) ? h(Native().View, { style: { flex: 1 } }, h(panelGate(panel.type), {})) : tree;
            };
        });
    }

    // One clean sheet across the screen: no line on the left, the same corner on both sides.
    var DOCKED = { left: 0, borderLeftWidth: 0, borderTopWidth: 0, borderTopLeftRadius: RADIUS.card, borderTopRightRadius: RADIUS.card };

    /** Around Discord's main screen: [server icons, list]. */
    function panelGate(Panel) {
        return wrapped(Panel, function (render) {
            return function DewglassPanel(props) {
                var tree = render(props);
                useDockUpdates();
                dock.shown = false;
                if (!dockWanted()) return tree;
                return attempt("Server dock", function () {
                    var parts = tree.props.children, list = Array.isArray(parts) && parts.length === 2 ? parts[1] : null;
                    if (!list || !list.props || list.props.nativeID !== "messages-parent-view") {
                        dock.state = "off, Discord's main screen has changed";
                        return tree;
                    }
                    // With the chat beside the list (iPad) there is room for Discord's own column.
                    if ([].concat(tree.props.style).some(function (style) { return style && style.width != null; })) {
                        dock.state = "off, not made for wide screens";
                        return tree;
                    }
                    var clone = ReactLib().cloneElement;
                    dock.shown = true;
                    dock.state = "shown";
                    return h(Boundary, {
                        key: "dewglass-dock", fallback: tree,
                        onFail: function (error) {
                            dock.failed = true;
                            dock.shown = false;
                            dock.state = "failed, using Discord's own server list";
                            note("Server dock", error);
                            dockChanged();
                        }
                    }, clone(tree, { children: [clone(list, { key: "list", style: [].concat(list.props.style, DOCKED) }), h(Dock, { key: "dock" })] }));
                }) || tree;
            };
        });
    }

    function label(text) { return { accessible: true, accessibilityRole: "button", accessibilityLabel: text }; }

    /** One square in the dock. `mark` is { count, unread, voice }. */
    function tile(key, title, options, picture) {
        var RN = Native(), mark = options.mark || {}, parts = [picture];
        if (options.selected) parts.push(h(RN.View, { key: "ring", pointerEvents: "none", style: { position: "absolute", top: -4, left: -4, right: -4, bottom: -4, borderRadius: 20, borderWidth: 2, borderColor: look.accent } }));
        if (mark.voice) parts.push(h(RN.View, { key: "voice", style: { position: "absolute", top: -3, right: -3, width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: look.body, backgroundColor: VOICE_GREEN } }));
        if (mark.count > 0) {
            parts.push(h(RN.View, { key: "count", style: { position: "absolute", right: -5, bottom: -5, minWidth: 22, height: 22, paddingHorizontal: 5, borderRadius: 11, borderWidth: 2, borderColor: look.body, backgroundColor: UNREAD_RED, alignItems: "center", justifyContent: "center" } },
                h(RN.Text, { allowFontScaling: false, style: { color: "#ffffff", fontSize: 11, lineHeight: 14, fontWeight: "700" } }, mark.count > 99 ? "99+" : String(mark.count))));
        } else if (mark.unread) parts.push(h(RN.View, { key: "unread", style: { position: "absolute", left: TILE / 2 - 3, bottom: -9, width: 6, height: 6, borderRadius: 3, backgroundColor: look.text } }));
        var words = title + (mark.count > 0 ? ", " + mark.count + " mentions" : mark.unread ? ", unread" : "") + (mark.voice ? ", voice active" : "");
        return h(RN.TouchableOpacity, Object.assign(label(words), {
            key: key, activeOpacity: 0.7, onPress: options.onPress, onLongPress: options.onLongPress, delayLongPress: 350, onLayout: options.onLayout,
            accessibilityState: { selected: !!options.selected, expanded: options.expanded }, style: { width: options.width || TILE, height: TILE }
        }), parts);
    }

    function square(key, color, content) {
        return h(Native().View, { key: key, style: { width: TILE, height: TILE, borderRadius: 16, alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: color } }, content);
    }
    function glyph(Icon, fallback, color) {
        return Icon ? h(Icon, { size: "md", color: color }) : h(Native().Text, { allowFontScaling: false, style: { color: color, fontSize: 15, fontWeight: "700" } }, fallback);
    }
    function tap(action) { return function () { attempt("Server dock", action); }; }

    /** Unread state of some servers together, as text, so nothing is drawn again while it stays the same. */
    function useMark(parts, ids) {
        var text = parts.use([parts.read].concat(parts.media || []), function () {
            var count = 0, unread = false, voice = false;
            ids.forEach(function (id) {
                count += parts.read.getMentionCount(id) || 0;
                unread = unread || !!parts.read.hasUnread(id);
                var media = parts.media && parts.media.getGuildMediaState(id);
                voice = voice || !!media && (media.audio || media.video || media.screenshare || media.liveStage);
            });
            return [count, unread ? 1 : 0, voice ? 1 : 0].join();
        }, [ids.join()]).split(",");
        return { count: Number(text[0]), unread: text[1] === "1", voice: text[2] === "1" };
    }

    function ServerTile(props) {
        var parts = dockParts(), id = props.id;
        var guild = parts.use([parts.guilds], function () { return parts.guilds.getGuild(id); }, [id]);
        var mark = useMark(parts, [id]);
        if (!guild) return null;
        return tile("tile", guild.name, {
            mark: mark, selected: props.selected, onLayout: props.onLayout,
            onPress: tap(function () { parts.open(id); }),
            onLongPress: parts.menu ? tap(function () { parts.menu(guild); }) : undefined
        }, h(parts.Icon, { key: "icon", guild: guild, size: "LARGE", selected: props.selected }));
    }

    function folderColor(color) { return color == null ? look.button : "#" + ("00000" + (Number(color) & 0xffffff).toString(16)).slice(-6); }

    function FolderTile(props) {
        var RN = Native(), parts = dockParts(), node = props.node, color = folderColor(node.color);
        var ids = node.children.map(function (child) { return String(child.id); });
        var mark = useMark(parts, ids), inside = ids.indexOf(props.selected) !== -1, title = node.name || "Folder";
        var options = {
            expanded: !!node.expanded, selected: inside && !node.expanded, mark: node.expanded ? null : mark,
            onPress: tap(function () { parts.toggle.call(parts.folders, node.id); }),
            onLongPress: parts.folderMenu ? tap(function () { parts.folderMenu(node.id); }) : undefined
        };
        if (!node.expanded) {
            return h(RN.View, { onLayout: props.onLayout }, tile("folder", title + ", folder", options, square("grid", alpha(color, 0.38),
                h(RN.View, { style: { width: 42, flexDirection: "row", flexWrap: "wrap", gap: 2 } }, ids.slice(0, 4).map(function (id) {
                    var guild = parts.guilds.getGuild(id);
                    return guild ? h(parts.Icon, { key: id, guild: guild, size: "XSMALL_20", nested: true, selected: false }) : h(RN.View, { key: id, style: { width: 20, height: 20 } });
                })))));
        }
        return h(RN.View, { onLayout: props.onLayout, style: { flexDirection: "row", gap: 10, borderRadius: 16, backgroundColor: alpha(color, 0.2) } },
            tile("folder", title + ", folder", options, square("open", alpha(color, 0.38), glyph(parts.FolderIcon, title.slice(0, 2), look.text))),
            ids.map(function (id) { return h(ServerTile, { key: id, id: id, selected: id === props.selected }); }));
    }

    function Dock() {
        var React = ReactLib(), RN = Native(), parts = dockParts();
        // Sits right above the bar, and above the quest card Discord sometimes puts on top of it.
        var bottom = parts.height() + (parts.quest ? parts.quest() || 0 : 0) + DOCK_GAP;
        var margin = parts.margin ? parts.margin() : 16;
        useDockUpdates();
        parts.use([parts.sorted], function () { return parts.sorted.getGuildsTree().version; }, []);
        var selected = parts.use([parts.selected], function () { return parts.selected.getGuildId() || ME; }, []);
        var unreadDms = parts.use(parts.dms ? [parts.dms] : [], function () { return !!parts.dms && parts.dms.getUnreadPrivateChannelIds().length > 0; }, []);
        var scroller = React.useRef(null), places = React.useRef({}), moved = React.useRef(false);
        var nodes = parts.sorted.getGuildsTree().root.children;
        var target = null;
        nodes.forEach(function (node) {
            if (String(node.id) === selected || (node.children || []).some(function (child) { return String(child.id) === selected; })) target = String(node.id);
        });
        function show(animated) {
            var x = selected === ME ? 0 : places.current[target];
            if (scroller.current && typeof x === "number") scroller.current.scrollTo({ x: Math.max(0, x - 2 * TILE), y: 0, animated: animated });
        }
        React.useEffect(function () { attempt("Server dock", function () { if (moved.current) show(true); }); }, [selected]);
        function place(id) {
            return function (event) {
                places.current[id] = event.nativeEvent.layout.x;
                if (moved.current || id !== target) return;
                moved.current = true;
                attempt("Server dock", function () { show(false); });
            };
        }
        var quiet = alpha(look.line, 0.1), readAll = globalThis.__readAllPress;
        var items = [
            // The Read All plugin shares its button this way, for docks like this one.
            typeof readAll === "function" ? tile("read", "Read All", { width: READ_WIDTH, onPress: tap(function () { globalThis.__readAllPress(); }), onLongPress: tap(function () { (globalThis.__readAllLongPress || globalThis.__readAllPress)(); }) },
                h(RN.View, { key: "all", style: { width: READ_WIDTH, height: TILE, borderRadius: 16, paddingHorizontal: 6, alignItems: "center", justifyContent: "center", backgroundColor: quiet } },
                    h(RN.Text, { allowFontScaling: false, numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.7, style: { color: look.text, fontSize: 12, lineHeight: 16, fontWeight: "600", textAlign: "center" } }, "Read all"))) : null,
            tile("dms", "Direct messages", { selected: selected === ME, mark: { unread: unreadDms }, onPress: tap(function () { parts.open(ME); }) },
                square("icon", selected === ME ? look.button : quiet, glyph(parts.ChatIcon, "DM", selected === ME ? "#ffffff" : look.text))),
            h(RN.View, { key: "line", style: { width: hairline() * 2, height: 28, borderRadius: 1, backgroundColor: alpha(look.line, 0.25) } })
        ].concat(nodes.map(function (node) {
            var id = String(node.id);
            if (node.type === "folder") return h(FolderTile, { key: id, node: node, selected: selected, onLayout: place(id) });
            return h(ServerTile, { key: id, id: id, selected: id === selected, onLayout: place(id) });
        }), parts.add ? tile("add", "Add a server", { onPress: tap(function () { parts.add.openCreateGuildModal(); }) }, square("icon", quiet, glyph(parts.PlusIcon, "+", look.text))) : null);
        var list = h(RN.ScrollView, {
            key: "list", ref: scroller, horizontal: true, showsHorizontalScrollIndicator: false, scrollsToTop: false, style: { flex: 1 },
            contentContainerStyle: { alignItems: "center", gap: 10, paddingHorizontal: DOCK_SIDE }
        }, items);
        function end(right) {
            return perLook("dockEnd" + right, function () {
                var place = { position: "absolute", top: 0, bottom: 0, width: DOCK_SIDE };
                place[right ? "right" : "left"] = 0;
                return h(RN.View, { key: right ? "right" : "left", pointerEvents: "none", style: place },
                    h(RN.Image, { source: { uri: dockEnd(right, DOCK_SIDE, DOCK_HEIGHT, DOCK_SHEEN) }, resizeMode: "stretch", style: { width: DOCK_SIDE, height: DOCK_HEIGHT } }));
            });
        }
        // A layer of its own, with the glass drawn first. Without a zIndex here iOS sorts the glass among the
        // views around the dock, and it ends up behind the channel list, where nobody can see it.
        return h(RN.View, { collapsable: false, style: { position: "absolute", left: margin, right: margin, bottom: bottom, height: DOCK_HEIGHT, zIndex: 1 } },
            glass(RADIUS.sheet, DOCK_SHEEN, { inOrder: true, minOpacity: DOCK_FROST }),
            h(RN.View, { key: "row", style: { flex: 1, borderRadius: RADIUS.sheet, overflow: "hidden" } },
                parts.gesture ? h(parts.Detector, { key: "list", gesture: parts.gesture }, list) : list, end(false), end(true)));
    }

    // ------------------------------------------------------------------
    // Layer 5: the Settings screen
    //
    // Discord 354.6 draws it as one list: a title, a row, a row. Every row stays Discord's own component with its own
    // tap, badge and switch. Dewglass draws a frame around it, tints its icon and puts one picture behind the list.
    // There is no blur here, and nothing is drawn again while scrolling. The only thing that moves is a row while a
    // finger is on it, and not with Reduce Motion.

    var SETTINGS_SEARCH = "user_settings_search_input";
    /** The kinds of rows Discord has in this list. Anything new is left as Discord draws it. */
    var FRAMED = ["route", "pressable", "toggle", "static"];
    var SOFT_ARROW = { opacity: 0.6, transform: [{ scale: 0.8 }] };
    var SOFT_LINE = { opacity: 0.5 };
    var ICON_TILE = 32, FACE = 56;
    /** How much a pressed row shrinks, and how long a finger has to rest on it first. */
    var PRESS_SCALE = 0.985, PRESS_WAIT_MS = 90;
    /** True inside a part that Dewglass draws as glass settings, so shared rows elsewhere never change. */
    var GlassScope = null;
    var rowCache = new WeakMap(), rowMakers = new WeakMap(), headers = new WeakMap(), tintedIcons = new WeakMap(), lineOptions = new WeakMap();
    /** Discord's own Account row: { item, made }. The card at the top is this row with another title. */
    var accountRow = null;
    /** Names of the props of the list and its rows, for Copy Settings info. */
    var settingsSeen = null;

    var themeStore = null, calmStore = null;
    function discordIsLight() {
        if (!themeStore) themeStore = attempt("Theme", function () { return metro.findByStoreName("ThemeStore"); }) || null;
        return !!themeStore && themeStore.theme === "light";
    }

    function settingsGlass() { return !!look && on("settings"); }

    /**
     * The look of the glass in Settings. Without our colors Discord keeps its own text, so a dark preset with Discord
     * on light (or the other way round) gets the same hues on Discord's side: a dark glow below black text helps nobody.
     */
    var otherSide = null;
    function shown() {
        if (!look || on("colors") || discordIsLight() === look.light) return look;
        if (!otherSide || otherSide.version !== look.version + 0.5) {
            var p = look.preset, light = !look.light;
            otherSide = buildLook({
                light: light, hue: p.hue, sat: light ? clamp(p.sat + 0.14, 0, 0.5) : clamp(p.sat - 0.18, 0, 0.32), accent: p.accent,
                wall: p.wall.map(function (glow) {
                    var c = toHsl(glow);
                    return hsl(c[0], clamp(c[1], 0, light ? 0.75 : 0.45), light ? 0.9 : 0.24);
                })
            });
            otherSide.version = look.version + 0.5;
        }
        return otherSide;
    }
    /** `perLook` for the settings, which can have another look than the rest. */
    function perShown(name, make) { return perLook(name + (shown() === look ? "" : " other"), make); }

    /** True when nothing should move. Discord's own store knows its setting and the one of iOS. Without it, nothing moves. */
    function calm() {
        if (!calmStore) calmStore = attempt("Reduce Motion", function () { return metro.findByStoreName("AccessibilityStore"); }) || null;
        return !calmStore || calmStore.useReducedMotion !== false;
    }
    /** How much larger the person has set text on this iPhone. */
    function textScale() {
        var ratio = Native().PixelRatio;
        return clamp(ratio && typeof ratio.getFontScale === "function" && Number(ratio.getFontScale()) || 1, 1, 2);
    }

    function scope() { return GlassScope || (GlassScope = ReactLib().createContext(false)); }
    /** Only called while a component is drawn. */
    function inGlass() { return !!GlassScope && ReactLib().useContext(GlassScope) === true && settingsGlass(); }

    function glassFill() {
        // On a picture the cards need more body of their own, like dark panels floating over it.
        if (shown().back) return shown().light ? alpha("#ffffff", 0.72) : alpha(shown().body, 0.56);
        return plainFill();
    }
    function plainFill() { return shown().light ? alpha("#ffffff", 0.55) : alpha(shown().line, 0.05); }
    function glassEdge() { return shown().light ? alpha("#ffffff", 0.9) : shown().edge; }
    function groupStyle() {
        return perShown("settingsGroup", function () { return { borderRadius: RADIUS.group, borderWidth: hairline(), borderColor: glassEdge(), backgroundColor: glassFill() }; });
    }
    function boxStyle() {
        return perShown("settingsBox", function () { return { borderWidth: hairline(), borderColor: glassEdge(), backgroundColor: glassFill() }; });
    }
    /** One row's part of the card around a group. */
    function rowFrame(start, end) {
        return perShown("settingsRow" + !!start + !!end, function () {
            var top = start ? RADIUS.group : 0, bottom = end ? RADIUS.group : 0, line = hairline();
            return {
                overflow: "hidden", backgroundColor: glassFill(), borderColor: glassEdge(),
                borderLeftWidth: line, borderRightWidth: line, borderTopWidth: start ? line : 0, borderBottomWidth: end ? line : 0,
                borderTopLeftRadius: top, borderTopRightRadius: top, borderBottomLeftRadius: bottom, borderBottomRightRadius: bottom
            };
        });
    }

    /**
     * The preset's glow. `below` is the height of the bar above it when that shows the same picture: then this one
     * starts where the bar ends. Without it the top is clear, so it grows out of the bar's color without a line.
     */
    function settingsPicture(below) {
        var size = screenSize();
        return perShown(["settingsPicture", below, size.height].join(), function () {
            if (shown().back) {
                return h(Native().View, { key: "dewglass-glow", pointerEvents: "none", style: fillStyle({ overflow: "hidden" }) },
                    backdrop("settings", { top: below }), below ? null : h(Native().Image, { key: "top", source: { uri: fadeStrip(shown().light ? shown().ground : shown().body, 1, 1) }, resizeMode: "stretch", fadeDuration: 0, accessible: false, style: { position: "absolute", top: 0, left: 0, right: 0, width: "100%", height: 96, transform: [{ scaleY: -1 }] } }));
            }
            var RN = Native(), source = below ? wallpaper(shown().wall) : wallStrip(shown().wall, 0, 1, 0.12, 120);
            var place = below ? { position: "absolute", top: -below, left: 0, right: 0, width: "100%", height: size.height } : fillStyle({ width: "100%", height: "100%" });
            return h(RN.View, { key: "dewglass-glow", pointerEvents: "none", style: fillStyle({ overflow: "hidden" }) },
                h(RN.Image, { source: { uri: source }, resizeMode: "stretch", fadeDuration: 0, accessible: false, style: place }));
        });
    }

    /** A few related shades of the preset. The same row always gets the same one. */
    function iconShade(name) {
        return perShown("shade" + name, function () {
            var p = shown().preset, sum = 0;
            for (var i = 0; i < name.length; i++) sum = (sum * 31 + name.charCodeAt(i)) % 9973;
            var hue = [p.hue, toHsl(p.wall[0])[0], toHsl(p.wall[1])[0], (p.hue + 14) % 360][sum % 4], sat = clamp(p.sat * 1.6, 0.12, 0.55);
            return shown().light ? { back: hsl(hue, sat, 0.9), front: hsl(hue, sat, 0.33) } : { back: hsl(hue, sat, 0.27), front: hsl(hue, clamp(sat + 0.2, 0, 0.8), 0.86) };
        });
    }
    function iconTile(shade, content) {
        return h(Native().View, { style: { width: ICON_TILE, height: ICON_TILE, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: shade.back } }, content);
    }
    /**
     * Discord's icon component -> the same icon on a small tile. Kept until the look changes, so rows keep theirs.
     * Discord's rows are as high as what is in them, so the space around the tile makes room for a second line
     * (`tall`) and for larger text. The whole row, tap area included, grows with it.
     */
    function tintedIcon(Icon, name, danger, tall) {
        var known = tintedIcons.get(Icon);
        if (!known || known.version !== shown().version) tintedIcons.set(Icon, known = { version: shown().version, made: {} });
        var key = name + !!tall;
        if (!known.made[key]) {
            known.made[key] = function DewglassIcon(props) {
                var shade = iconShade(name);
                return h(Native().View, { style: { minHeight: Math.round((tall ? 44 : ICON_TILE) * textScale()), justifyContent: "center" } },
                    iconTile(shade, h(Icon, Object.assign({}, props, { size: "sm", color: danger ? props.color : shade.front }))));
            };
        }
        return known.made[key];
    }

    function SectionTitle(props) {
        return h(Native().Text, { accessibilityRole: "header", style: { color: shown().faint, fontSize: 14, fontWeight: "600", marginLeft: 12, marginBottom: 8 } }, props.text);
    }

    /** What Discord's row is told instead: a tinted icon, or a smaller section title. Taps are never touched. */
    function glassItem(item) {
        var known = rowCache.get(item);
        if (known && known.version === shown().version) return known.item;
        var next = item, data = item.settingData;
        if (item.type === "section_header" && typeof item.label === "string") {
            next = Object.assign({}, item, { label: h(SectionTitle, { text: item.label }) });
        } else if (item.type === "section_row" && data && data.IconComponent) {
            next = Object.assign({}, item, { settingData: Object.assign({}, data, { IconComponent: tintedIcon(data.IconComponent, String(item.setting), data.variant === "danger", !!data.useDescription) }) });
        } else if (item.type === "setting_search_result" && item.IconComponent) {
            next = Object.assign({}, item, { IconComponent: tintedIcon(item.IconComponent, String(item.setting), false, true) });
        }
        rowCache.set(item, { version: shown().version, item: next });
        return next;
    }

    /** A row with its frame. Under a finger it gets a little lighter and gives way a little. Scrolling is not a press. */
    function PressRow(props) {
        var RN = Native(), React = ReactLib(), motion = RN.Animated, kept = React.useRef(null);
        React.useEffect(function () { return function () { if (kept.current) clearTimeout(kept.current.timer); }; }, []);
        if (!motion || !motion.Value || !motion.View) return h(RN.View, { style: props.style }, props.children);
        if (!kept.current) {
            var made = kept.current = { timer: null, x: 0, y: 0, waits: false, light: new motion.Value(0), move: new motion.Value(0) };
            made.scale = made.move.interpolate({ inputRange: [0, 1], outputRange: [1, PRESS_SCALE] });
        }
        var row = kept.current;
        function to(value, still) {
            row.waits = false;
            clearTimeout(row.timer);
            attempt("Press effect", function () {
                if (still) {
                    row.light.setValue(value);
                    row.move.setValue(0);
                } else [row.light, row.move].forEach(function (part) { motion.timing(part, { toValue: value, duration: value ? 90 : 200, useNativeDriver: true }).start(); });
            });
        }
        function at(event) { return event && event.nativeEvent || {}; }
        return h(RN.View, {
            style: props.style,
            onTouchStart: function (event) {
                clearTimeout(row.timer);
                row.x = at(event).pageX;
                row.y = at(event).pageY;
                row.waits = true;
                row.timer = setTimeout(function () { to(1, calm()); }, PRESS_WAIT_MS);
            },
            onTouchMove: function (event) {
                if (Math.abs(at(event).pageY - row.y) > 8 || Math.abs(at(event).pageX - row.x) > 8) to(0, calm());
            },
            onTouchEnd: function () {
                clearTimeout(row.timer);
                // A quick tap still gets its short flash.
                if (row.waits) row.light.setValue(1);
                to(0, calm());
            },
            onTouchCancel: function () { to(0, calm()); }
        },
            h(motion.View, { key: "row", style: { transform: [{ scale: row.scale }] } }, props.children),
            h(motion.View, { key: "light", pointerEvents: "none", style: fillStyle({ backgroundColor: alpha(shown().line, 0.08), opacity: row.light }) }));
    }

    /** Discord's `renderItem` -> the same with glass around it. A new one per look, so the list draws its rows again. */
    function glassRows(render) {
        var known = rowMakers.get(render);
        if (known && known.version === shown().version) return known.made;
        function made(info) {
            var item = info && info.item;
            if (!item || !settingsGlass()) return render(info);
            return attempt("Settings row", function () {
                var data = item.settingData, start, end;
                if (item.type === "setting_search_result") {
                    start = item.index === 0;
                    end = item.index === item.total - 1;
                } else if (item.type === "section_row_placeholder" || item.type === "section_row" && data && FRAMED.indexOf(data.type) !== -1) {
                    start = item.start;
                    end = item.end;
                } else if (item.type !== "section_header") return null;
                var element = render(Object.assign({}, info, { item: glassItem(item) }));
                if (item.type === "section_header" || !element) return element;
                var still = item.type === "section_row_placeholder" || !!data && data.type === "static";
                return h(still ? Native().View : PressRow, { style: rowFrame(start, end) }, element);
            }) || render(info);
        }
        rowMakers.set(render, { version: shown().version, made: made });
        return made;
    }

    /** Your picture and names, read on this device from what Discord already has. */
    function ProfileTitle() {
        var RN = Native(), users = metro.findByStoreName("UserStore"), flux = metro.findByProps("useStateFromStores");
        function me() { return users && users.getCurrentUser(); }
        var user = flux && flux.useStateFromStores ? flux.useStateFromStores([users], me, []) : me();
        if (!user) return h(RN.Text, { style: { color: shown().text, fontSize: 18, fontWeight: "700" } }, "Account");
        var name = String(user.globalName || user.username || "Account"), shade = iconShade("profile");
        var source = attempt("Profile picture", function () { return typeof user.getAvatarSource === "function" ? user.getAvatarSource(undefined, false, 96) : null; });
        var face = { width: FACE, height: FACE, borderRadius: FACE / 2 };
        return h(RN.View, { style: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 4 } },
            source ? h(RN.Image, { key: "face", source: source, accessible: false, style: face })
                : h(RN.View, { key: "face", style: Object.assign({ alignItems: "center", justifyContent: "center", backgroundColor: shade.back }, face) },
                    h(RN.Text, { allowFontScaling: false, style: { color: shade.front, fontSize: 22, fontWeight: "700" } }, name.slice(0, 1).toUpperCase())),
            h(RN.View, { key: "names", style: { flexShrink: 1, gap: 2 } },
                h(RN.Text, { key: "name", numberOfLines: 2, style: { color: shown().text, fontSize: 18, fontWeight: "700" } }, name),
                user.username ? h(RN.Text, { key: "user", numberOfLines: 1, style: { color: shown().faint, fontSize: 14 } }, String(user.username)) : null));
    }
    function profileTitle() {
        return h(Boundary, { onFail: function (error) { note("Profile card", error); }, fallback: h(Native().Text, { style: { color: shown().text, fontSize: 18, fontWeight: "700" } }, "Account") }, h(ProfileTitle, {}));
    }

    function rememberAccount(data) {
        if (accountRow) return;
        var item = data.filter(function (row) { return row && row.type === "section_row" && row.setting === "ACCOUNT" && row.settingData && row.settingData.type === "route"; })[0];
        if (!item) return;
        accountRow = Object.assign({}, item, {
            start: true, end: true,
            settingData: Object.assign({}, item.settingData, { useTitle: profileTitle, useDescription: undefined, useTrailing: undefined, IconComponent: undefined })
        });
    }

    /** Discord's search field with the profile card above it. One component per search field, so typing is never interrupted. */
    function glassHeader(Header, render) {
        var known = headers.get(Header);
        if (!known) {
            known = { render: render };
            known.made = function DewglassSettingsTop() {
                var RN = Native(), card = null;
                useDockUpdates();
                if (accountRow && settingsGlass()) card = attempt("Profile card", function () { return known.render({ item: accountRow, index: 0 }); });
                return h(ReactLib().Fragment, null,
                    card ? h(RN.View, { key: "profile", style: { paddingTop: 16 } }, h(PressRow, { style: rowFrame(true, true) }, card)) : null,
                    h(Header, { key: "search" }));
            };
            headers.set(Header, known);
        }
        known.render = render;
        return known.made;
    }

    function safeKeys(object) { return object && typeof object === "object" ? Object.keys(object) : []; }

    function isRowList(element) {
        var props = element && element.props;
        return !!props && typeof props.renderItem === "function" && Array.isArray(props.data);
    }

    // The bar with the X and the title. Discord's navigator can draw a picture of ours behind it (`headerBackground`)
    // and tells every page how high the bar is (`HeaderHeightContext`). The page shows the rest of the same picture, so
    // there is no edge. A page only gets this bar after it said that it has a glow: all other pages keep Discord's bar.

    /** Discord's navigation parts, looked up when the first settings page is drawn. */
    var navigation = null;
    /** By the key of an open page: seen in Discord's settings, has a glow of ours, and its bar was really drawn. */
    var settingsRoutes = {}, glassRoutes = {}, drawnBars = {};
    function navigationParts() {
        if (navigation) return navigation;
        var core = attempt("Navigation", function () { return metro.findByProps("useRoute", "useNavigation", "NavigationContainer"); });
        var bars = attempt("Navigation", function () { return metro.findByProps("HeaderHeightContext", "getHeaderTitle"); });
        return (navigation = {
            route: core && typeof core.useRoute === "function" ? core.useRoute : null,
            actions: core && typeof core.useNavigation === "function" ? core.useNavigation : null,
            heights: bars && bars.HeaderHeightContext || null,
            focus: core && typeof core.useIsFocused === "function" ? core.useIsFocused : null
        });
    }
    /** Discord's hooks throw outside of a page. */
    function askHook(hook) {
        try {
            return hook ? hook() : null;
        } catch (e) {
            return null;
        }
    }
    function barHeightHere() {
        var heights = navigationParts().heights;
        return heights && Number(ReactLib().useContext(heights)) || 0;
    }

    /** For a page that draws a glow: { inside: is it one of Discord's settings pages, below: height of the glass bar or 0 }. */
    function usePageGlass() {
        var React = ReactLib(), parts = navigationParts(), glassy = settingsGlass();
        var route = askHook(parts.route), actions = askHook(parts.actions), height = barHeightHere();
        var redraw = React.useReducer(function (n) { return n + 1; }, 0)[1];
        var key = route && route.key ? String(route.key) : "", inside = !!settingsRoutes[key];
        var wants = glassy && inside && height > 0 && !!actions && typeof actions.setOptions === "function";
        // Before the screen shows, so the bar never changes in front of the person.
        (React.useLayoutEffect || React.useEffect)(function () {
            if (!key || wants === !!glassRoutes[key] || !actions) return;
            if (wants) glassRoutes[key] = true;
            else delete glassRoutes[key];
            // Nothing new in it: it makes the navigator ask for the page's options again.
            attempt("Settings header", function () { actions.setOptions({}); });
            redraw();
        }, [key, wants]);
        React.useEffect(function () { return function () { delete glassRoutes[key]; delete drawnBars[key]; }; }, [key]);
        return { inside: inside, below: wants && glassRoutes[key] && drawnBars[key] ? height : 0 };
    }

    /** The part of the picture behind the bar. Draws nothing when the page below cannot know the height. */
    function BarGlow() {
        var React = ReactLib();
        useDockUpdates();
        // The page can be drawn before its bar. It has to hear that the bar is there, or the two pictures do not line up.
        (React.useLayoutEffect || React.useEffect)(function () { dockChanged(); }, []);
        var height = barHeightHere(), size = screenSize();
        if (!height || !settingsGlass()) return null;
        if (shown().back) return h(Native().View, { key: "dewglass-bar", pointerEvents: "none", style: { flex: 1, overflow: "hidden" } }, backdrop("settings"));
        return h(Native().View, { key: "dewglass-bar", pointerEvents: "none", style: { flex: 1, overflow: "hidden" } },
            h(Native().Image, { source: { uri: wallpaper(shown().wall) }, resizeMode: "stretch", fadeDuration: 0, accessible: false, style: { position: "absolute", top: 0, left: 0, right: 0, width: "100%", height: size.height } }));
    }

    /** A crash in the glass: Discord's own list comes back, and the glass stays off until the next start. */
    function settingsFailed(error) {
        failures.settings = MAX_FAILURES;
        note("Settings screen", error);
        dockChanged();
    }

    /** Around Discord's list. While the switch is off it only hands the list back. */
    function SettingsScreen(props) {
        var list = props.list;
        useDockUpdates();
        var page = usePageGlass();
        if (!settingsGlass()) return list;
        return attempt("Settings screen", function () {
            var Header = list.props.ListHeaderComponent, changes = { renderItem: glassRows(list.props.renderItem) };
            rememberAccount(list.props.data);
            var row = list.props.data.filter(function (item) { return item && item.settingData; })[0];
            if (!settingsSeen && row) settingsSeen = { list: safeKeys(list.props), item: safeKeys(row), data: safeKeys(row.settingData) };
            if (typeof Header === "function" || Header && typeof Header === "object" && !Header.props) changes.ListHeaderComponent = glassHeader(Header, list.props.renderItem);
            return h(Boundary, { key: "dewglass-settings", fallback: list, onFail: settingsFailed },
                h(scope().Provider, { value: true }, h(Native().View, { style: { flex: 1 } }, settingsPicture(page.below), ReactLib().cloneElement(list, Object.assign({ key: "list" }, changes)))));
        }) || list;
    }

    /** Around a page that opens from a row and is made of the same rows. The same list in other places of Discord is left alone. */
    function SettingsPage(props) {
        var view = props.page, list = view.props.children;
        useDockUpdates();
        var page = usePageGlass();
        if (!settingsGlass() || !page.inside) return view;
        return attempt("Settings page", function () {
            var clone = ReactLib().cloneElement;
            return h(Boundary, { key: "dewglass-settings", fallback: view, onFail: settingsFailed },
                h(scope().Provider, { value: true }, clone(view, { children: [settingsPicture(page.below), clone(list, { key: "list", renderItem: glassRows(list.props.renderItem) })] })));
        }) || view;
    }

    /** Gives every page of Discord's settings navigator the options below. Returns undefined when there are none. */
    function glassScreens(element) {
        var found = 0;
        function go(node, depth) {
            if (!node || typeof node !== "object" || depth > 12) return node;
            if (Array.isArray(node)) {
                var list = node.map(function (item) { return go(item, depth + 1); });
                return list.some(function (item, i) { return item !== node[i]; }) ? list : node;
            }
            if (!node.props) return node;
            if (typeof node.props.options === "function" && typeof node.props.getComponent === "function") {
                found += 1;
                // Only the main page comes without `initialParams`.
                return ReactLib().cloneElement(node, { options: glassOptions(node.props.options, !("initialParams" in node.props)) });
            }
            var children = go(node.props.children, depth + 1);
            return children === node.props.children ? node : ReactLib().cloneElement(node, { children: children });
        }
        var next = go(element, 0);
        return found ? next : undefined;
    }

    /** The line below the title is a border on the page under it. On a page with a glow it goes, and the bar shows the glow. */
    function glassOptions(options, main) {
        var known = lineOptions.get(options);
        if (!known) {
            var bars = {};
            lineOptions.set(options, known = function (info) {
                var made = options.apply(this, arguments), key = info && info.route && info.route.key ? String(info.route.key) : "";
                if (key) settingsRoutes[key] = true;
                if (!settingsGlass() || !made || !main && !glassRoutes[key]) return made;
                var changes = {};
                if (made.contentStyle) changes.contentStyle = Object.assign({}, Native().StyleSheet.flatten(made.contentStyle), { borderTopWidth: 0 });
                // A page with a bar of its own keeps it.
                if (glassRoutes[key] && !made.headerBackground && !made.headerTransparent && !made.header) {
                    changes.headerShadowVisible = false;
                    changes.headerBackground = bars[key] || (bars[key] = function () {
                        drawnBars[key] = true;
                        return h(Boundary, { onFail: settingsFailed }, h(BarGlow, {}));
                    });
                }
                return Object.assign({}, made, changes);
            });
        }
        return known;
    }

    // ------------------------------------------------------------------
    // Copy Settings info: which of Discord's components are really on this phone. It reads names of components,
    // files and props. Values are never read into the text: no messages, names of people, ids or login data.

    var SETTINGS_DIR = "modules/settings/native/", TABLE_DIR = "design/components/TableRow/native/";
    var PARTS = [
        ["Screen", "modules/user_settings/overview/native/SettingsOverviewScreen.tsx", "default"],
        ["List", FILES.settingsList, "SearchableSettingsList"],
        ["Header", FILES.settingsNav, "default"],
        ["Search", SETTINGS_DIR + "search/SettingSearchBar.tsx", "default"],
        ["Search field", FILES.searchBar, "SearchBar"],
        ["Search box", FILES.inputBox, "InputFieldContainer"],
        ["Row", TABLE_DIR + "TableRow.native.tsx", "TableRow"],
        ["Row maker", SETTINGS_DIR + "renderer/SettingRenderer.tsx", "renderSettingItem"],
        ["Row group", FILES.group, "TableRowGroup"],
        ["Section title", FILES.group, "TableRowGroupTitle"],
        ["Icon", TABLE_DIR + "TableRowIcon.native.tsx", "TableRowIcon"],
        ["Arrow", FILES.rowArrow, "TableRowArrow"],
        ["Divider", FILES.rowDivider, "TableRowDivider"],
        ["Account tap", SETTINGS_DIR + "renderer/SettingRendererUtils.tsx", "onRouteSettingOnPress"]
    ];
    var probeAnchor = null;

    /** A small class component: React keeps the drawn tree on it, which is how the real screen can be found. */
    var ProbeAnchor = null;
    function makeAnchor() {
        var React = ReactLib();
        function DewglassProbe(props) { React.Component.call(this, props); }
        DewglassProbe.prototype = Object.create(React.Component.prototype);
        DewglassProbe.prototype.constructor = DewglassProbe;
        DewglassProbe.prototype.componentWillUnmount = function () { if (probeAnchor === this) probeAnchor = null; };
        DewglassProbe.prototype.render = function () { probeAnchor = this; return null; };
        return DewglassProbe;
    }

    /** Only things that look like a name in code. The signed in person's own names are left out as well. */
    function codeNames(names, limit) {
        var me = attempt("Settings info", function () { return metro.findByStoreName("UserStore").getCurrentUser(); }) || {};
        var own = [me.id, me.username, me.globalName].filter(Boolean).map(function (name) { return String(name).toLowerCase(); });
        return names.filter(function (name) {
            return typeof name === "string" && /^[A-Za-z_$][A-Za-z0-9_$.-]{0,48}$/.test(name) && !/\d{5}/.test(name) && own.indexOf(name.toLowerCase()) === -1;
        }).slice(0, limit);
    }
    function nameOfType(type) {
        if (!type) return "";
        if (typeof type === "string") return type;
        var name = type.displayName || type.name || type.type && nameOfType(type.type) || type.render && nameOfType(type.render) || "";
        return codeNames([name], 1)[0] || "";
    }
    function kindOfPart(part) {
        if (typeof part === "function") return "function";
        if (part && part.type) return "memo";
        if (part && part.render) return "forwardRef";
        return part == null ? "missing" : typeof part;
    }

    /** Goes through what is drawn right now. Returns null when React does not show it. */
    function eachDrawn(visit) {
        var fiber = probeAnchor && (probeAnchor._reactInternals || probeAnchor._reactInternalFiber), steps = 0;
        if (!fiber) return false;
        while (fiber.return && steps++ < 5000) fiber = fiber.return;
        if (fiber.stateNode && fiber.stateNode.current) fiber = fiber.stateNode.current;
        var stack = [[fiber, 0, null]];
        for (var count = 0; stack.length && count < 60000; count++) {
            var next = stack.pop(), place = { fiber: next[0], depth: next[1], above: next[2] };
            if (next[0].sibling) stack.push([next[0].sibling, next[1], next[2]]);
            visit(place);
            if (next[0].child) stack.push([next[0].child, next[1] + 1, place]);
        }
        return true;
    }

    function settingsInfo() {
        var lines = ["Dewglass " + VERSION + " Settings info", versionText(), "Names of components, files and props only.", ""];
        var parts = PARTS.map(function (part) {
            var exports = attempt("Settings info", function () { return byPath(part[1]); }), found = exports && exports[part[2]];
            return { title: part[0], path: part[1], name: part[2], exports: exports, found: found, drawn: 0, props: [] };
        });
        function partOf(fiber) {
            return parts.filter(function (part) {
                var known = part.found;
                return known && (typeof known === "function" || typeof known === "object") && (fiber.type === known || fiber.elementType === known || fiber.type === known.type && !!known.type);
            })[0];
        }
        var root = null, places = [];
        var readable = attempt("Settings info", function () {
            return eachDrawn(function (place) {
                var fiber = place.fiber, props = fiber.memoizedProps, part = partOf(fiber);
                places.push(place);
                if (part) {
                    part.drawn += 1;
                    if (!part.props.length) part.props = codeNames(safeKeys(props), 30);
                    if (part.title === "Screen" && !root) root = place;
                }
                if (!root && props && props.testID === SETTINGS_SEARCH) root = place;
            });
        });
        // The screen component can have another file on this version: then go up from the search field.
        for (var up = 0; root && parts[0].drawn === 0 && up < 14 && root.above; up++) root = root.above;
        parts.forEach(function (part) {
            lines.push(part.title + ": " + part.name + " in " + part.path);
            lines.push("  " + (part.exports ? kindOfPart(part.found) + ", exports " + (codeNames(safeKeys(part.exports), 12).join(" ") || "none") : "file not found") + ", drawn " + part.drawn);
            if (part.props.length) lines.push("  props " + part.props.join(" "));
        });
        if (settingsSeen) {
            lines.push("", "List props: " + codeNames(settingsSeen.list, 30).join(" "), "Row data: " + codeNames(settingsSeen.item, 20).join(" "), "Row settings: " + codeNames(settingsSeen.data, 30).join(" "));
        }
        lines.push("", "Patches");
        Object.keys(hooks).forEach(function (label) {
            if (/^Settings/.test(label)) lines.push("  " + label + ": " + hooks[label].state + ", " + hooks[label].seen);
        });
        var found = navigationParts();
        lines.push("  Navigation: page " + (found.route ? "found" : "missing") + ", bar height " + (found.heights ? "found" : "missing") + ", glass bars drawn " + Object.keys(drawnBars).length);
        lines.push("", root ? "Drawn screen" : readable ? "The main Settings screen was not open" : "React's tree could not be read");
        if (root) {
            var above = [];
            for (var place = root.above; place; place = place.above) if (nameOfType(place.fiber.type)) above.push(nameOfType(place.fiber.type));
            lines.push("  inside " + above.slice(0, 30).join(" < "));
            var used = {}, more = 0;
            places.forEach(function (item) {
                var inside = item, parent = "";
                while (inside && inside !== root) {
                    inside = inside.above;
                    if (inside && !parent) parent = nameOfType(inside.fiber.type);
                }
                var name = nameOfType(item.fiber.type), key = parent + ">" + name;
                if (!inside || !name || used[key]) return;
                used[key] = true;
                if (++more <= 90) lines.push("  " + (parent ? parent + " > " : "") + name + " (" + codeNames(safeKeys(item.fiber.memoizedProps), 14).join(" ") + ")");
            });
        }
        return { text: lines.join("\n"), open: !!root };
    }

    // ------------------------------------------------------------------
    // Server organizer. It works on a copy: [{ folder, id, name, color, servers }], where a server outside a
    // folder is an entry of its own. Discord only hears about it when the person taps Apply.

    var MAX_FOLDER_NAME = 32;
    /** At least this long between two saves, so the button cannot be used to flood Discord. */
    var SAVE_PAUSE_MS = 10000;
    var lastSave = 0;
    var FOLDER_COLORS = [[0x3b8fe8, "Blue"], [0x8a6cf0, "Violet"], [0x2fa87a, "Green"], [0xe0713c, "Orange"], [0xd9558a, "Pink"], [0xc99a2e, "Gold"], [0x7b8794, "Grey"]];
    /** Words that say what a server is about. Short ones have to match a whole word. */
    var KINDS = [
        ["Gaming", 0x3b8fe8, "game games gaming gamer gamers minecraft roblox valorant fortnite genshin honkai steam xbox playstation psx ps2 ps3 ps4 ps5 psp nintendo emulator emulation esports league overwatch csgo cs2 gta osu pokemon palworld terraria speedrun porting ported modding mods rpg mmo dnd dungeon warframe destiny helldivers"],
        ["Tech and code", 0x2fa87a, "code coding developer developers devs dev programming programmer python javascript typescript rustlang linux github opensource software hardware android jailbreak sideload tweaks homelab hacking cyber security webdev startup crypto ai"],
        ["Art and design", 0xd9558a, "art arts artist artists design designer designers drawing illustration animation photography photo blender figma graphic creative"],
        ["Music", 0x8a6cf0, "music musician producer producers spotify band guitar piano vocaloid kpop rap edm audio hiphop"],
        ["Anime and shows", 0xe0713c, "anime manga otaku waifu weeb vtuber hololive movies movie netflix cinema"],
        ["Study", 0xc99a2e, "study studying school university college student students campus homework math maths physics science language languages english spanish japanese learning"]
    ];

    function folderNodes() {
        var sorted = metro.findByStoreName("SortedGuildStore");
        return sorted.getGuildsTree().root.children.map(function (node) {
            return node.type === "folder"
                ? { folder: true, id: node.id, name: node.name || "", color: node.color == null ? null : node.color, servers: node.children.map(function (child) { return String(child.id); }) }
                : { folder: false, servers: [String(node.id)] };
        }).filter(function (entry) { return entry.servers.length > 0; });
    }
    function copyPlan(plan) { return JSON.parse(JSON.stringify(plan)); }
    /** The same shape Discord's own list has when it saves. */
    function forDiscord(plan) {
        return plan.map(function (entry) {
            if (!entry.folder) return { guildIds: entry.servers.slice() };
            var name = String(entry.name || "").trim().slice(0, MAX_FOLDER_NAME);
            return { folderId: entry.id, folderName: name || undefined, folderColor: entry.color == null ? undefined : entry.color, guildIds: entry.servers.slice() };
        });
    }
    function planKey(plan) {
        return JSON.stringify(forDiscord(plan).map(function (item) {
            return [item.folderId == null ? "" : String(item.folderId), item.folderName || "", item.folderColor == null ? "" : String(item.folderColor), item.guildIds];
        }));
    }
    function samePlan(a, b) { return planKey(a) === planKey(b); }
    function allServers(plan) { return plan.reduce(function (list, entry) { return list.concat(entry.servers); }, []); }
    /** Every server exactly once, in both. Without this nothing is saved, so a mistake here can never lose a server. */
    function complete(plan, current) {
        var a = allServers(plan).sort(), b = allServers(current).sort();
        return a.length > 0 && a.join() === b.join() && a.every(function (id, i) { return i === 0 || id !== a[i - 1]; });
    }
    /** `plan` with the servers of `current`: left ones go, joined ones come first, as Discord does it. */
    function fitTo(plan, current) {
        var have = allServers(current), used = {};
        var kept = copyPlan(plan).map(function (entry) {
            entry.servers = entry.servers.filter(function (id) {
                if (used[id] || have.indexOf(id) === -1) return false;
                return (used[id] = true);
            });
            return entry;
        }).filter(function (entry) { return entry.servers.length > 0; });
        return have.filter(function (id) { return !used[id]; }).map(function (id) { return { folder: false, servers: [id] }; }).concat(kept);
    }
    function newFolderId(plan) {
        var id;
        do id = Math.floor(Math.random() * 4294967296); while (plan.some(function (entry) { return entry.id === id; }));
        return id;
    }
    /** Takes `ids` out of where they are. A new folder goes where the first of them was. */
    function moveServers(plan, ids, folderId, fresh) {
        var next = [], placed = false;
        copyPlan(plan).forEach(function (entry) {
            var taken = entry.servers.filter(function (id) { return ids.indexOf(id) !== -1; });
            var staying = entry.folder && entry.id === folderId;
            if (fresh && taken.length && !placed) {
                placed = true;
                next.push(Object.assign({ folder: true, id: folderId, servers: ids.slice() }, fresh));
            }
            if (!staying) entry.servers = entry.servers.filter(function (id) { return ids.indexOf(id) === -1; });
            if (staying) entry.servers = entry.servers.concat(ids.filter(function (id) { return entry.servers.indexOf(id) === -1; }));
            if (entry.servers.length) next.push(entry);
            if (folderId === null) taken.forEach(function (id) { next.push({ folder: false, servers: [id] }); });
        });
        return next;
    }

    function plainWords(text) {
        var clean = String(text || "");
        try { clean = clean.normalize("NFKD"); } catch (e) { /* fancy letters are then not understood */ }
        return clean.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    }
    /** What a server is about, from its name and description on this device. null when that does not say. */
    function kindOf(guild, me) {
        var name = plainWords(guild.name), about = plainWords(guild.description), best = null, most = 0;
        function hits(words, kind) {
            var joined = words.join(" ");
            return kind[2].split(" ").filter(function (word) { return word.length < 5 ? words.indexOf(word) !== -1 : joined.indexOf(word) !== -1; }).length;
        }
        KINDS.forEach(function (kind) {
            var score = 3 * hits(name, kind) + hits(about, kind);
            if (score > most) {
                most = score;
                best = kind;
            }
        });
        if (guild.hubType != null) return KINDS[5];
        return best || (me && String(guild.ownerId) === me ? ["My servers", 0x7b8794] : null);
    }
    /** Groups servers that are not in a folder yet. Existing folders are only added to when the name fits. */
    function suggest(plan, guilds, me) {
        var groups = {}, next = plan;
        plan.forEach(function (entry) {
            var guild = entry.folder ? null : guilds.getGuild(entry.servers[0]);
            var kind = guild && kindOf(guild, me);
            if (kind) (groups[kind[0]] = groups[kind[0]] || { kind: kind, ids: [] }).ids.push(entry.servers[0]);
        });
        Object.keys(groups).forEach(function (name) {
            var ids = groups[name].ids;
            var known = next.filter(function (entry) { return entry.folder && String(entry.name).trim().toLowerCase() === name.toLowerCase(); })[0];
            if (known) next = moveServers(next, ids, known.id, null);
            else if (ids.length > 1) next = moveServers(next, ids, newFolderId(next), { name: name, color: groups[name].kind[1] });
        });
        return next;
    }

    /** What applying would change, in words: [[title, detail]]. */
    function planChanges(before, after, nameOf) {
        var lines = [];
        function names(ids) { return ids.map(nameOf).join(", "); }
        function title(entry) { return String(entry.name || "").trim() || "Folder without a name"; }
        function known(plan, id) { return plan.filter(function (entry) { return entry.folder && entry.id === id; })[0]; }
        after.forEach(function (entry) {
            if (!entry.folder) return;
            var old = known(before, entry.id);
            if (!old) {
                lines.push(["New folder: " + title(entry), names(entry.servers)]);
                return;
            }
            var added = entry.servers.filter(function (id) { return old.servers.indexOf(id) === -1; });
            var gone = old.servers.filter(function (id) { return entry.servers.indexOf(id) === -1; });
            var more = [];
            if (title(old) !== title(entry)) more.push("New name, it was " + title(old));
            if (old.color !== entry.color) more.push("New color");
            if (added.length) more.push("Added: " + names(added));
            if (gone.length) more.push("Taken out: " + names(gone));
            if (more.length) lines.push(["Changed folder: " + title(entry), more.join(". ")]);
        });
        before.forEach(function (entry) {
            if (entry.folder && !known(after, entry.id)) lines.push(["Folder removed: " + title(entry), "You stay in all of its servers: " + names(entry.servers)]);
        });
        if (!lines.length && !samePlan(before, after)) lines.push(["New order", "Only the order of your list changes"]);
        return lines;
    }

    /** One save through Discord's own function, the one it calls after you drag a server. Tells `done(error)`. */
    function saveToDiscord(plan, base, done) {
        try {
            var exports = byPath(FILES.saveFolders), save = exports && exports.saveGuildFolders;
            if (typeof save !== "function") throw new Error("Discord's save function was not found. Nothing was changed");
            var current = folderNodes();
            if (!samePlan(base, current)) throw new Error("changed");
            if (!complete(plan, current)) throw new Error("The new list does not match your servers. Nothing was changed");
            if (lastSave && Date.now() - lastSave < SAVE_PAUSE_MS) throw new Error("Wait a few seconds between two changes");
            lastSave = Date.now();
            var undo = store.folderUndo;
            store.folderUndo = { before: copyPlan(base), at: Date.now() };
            Promise.resolve(save(forDiscord(plan))).then(function () {
                done(samePlan(plan, folderNodes()) ? null : new Error("Discord did not take over everything. Look at your server list before you go on"));
            }, function (error) {
                store.folderUndo = undo || null;
                done(error);
            });
        } catch (e) {
            done(e);
        }
    }

    function Organizer(props) {
        var React = ReactLib(), RN = Native(), kit = props.kit, view = kit.view;
        var first = React.useState(folderNodes)[0];
        var base = React.useState(first), plan = React.useState(first), picked = React.useState([]), opened = React.useState({});
        var step = React.useState("edit"), busy = React.useState(false), message = React.useState("");
        var guilds = metro.findByStoreName("GuildStore");
        var Icon = attempt("Server icon", function () { return byPath(FILES.guildIcon).default; });
        var changed = !samePlan(base[0], plan[0]), chosen = picked[0];

        function nameOf(id) {
            var guild = guilds && guilds.getGuild(id);
            return guild ? guild.name : "Server that is not available";
        }
        function update(next, text) {
            plan[1](next);
            picked[1]([]);
            message[1](text || "");
        }
        function pick(id) { picked[1](chosen.indexOf(id) === -1 ? chosen.concat(id) : chosen.filter(function (other) { return other !== id; })); }
        function edit(id, changes) {
            plan[1](plan[0].map(function (entry) { return entry.folder && entry.id === id ? Object.assign({}, entry, changes) : entry; }));
        }
        function open(id, value) {
            var next = Object.assign({}, opened[0]);
            next[id] = value;
            opened[1](next);
        }
        function newFolder() {
            var id = newFolderId(plan[0]);
            update(moveServers(plan[0], chosen, id, { name: "New folder", color: FOLDER_COLORS[0][0] }), "Folder made. Give it a name below.");
            open(id, true);
        }
        function autoSort() {
            var next = suggest(plan[0], guilds, currentUserId());
            update(next, samePlan(next, plan[0]) ? "No groups found in the names and descriptions. Pick servers yourself below." : "Here is a suggestion. Change anything you like, then review it.");
        }
        function undo() {
            var current = folderNodes(), saved = store.folderUndo;
            base[1](current);
            plan[1](fitTo(saved.before, current));
            picked[1]([]);
            step[1]("review");
            message[1]("This puts your folders back to how they were before the last change made here.");
        }
        function apply() {
            if (busy[0]) return;
            busy[1](true);
            saveToDiscord(plan[0], base[0], function (error) {
                busy[1](false);
                var current = attempt("Server list", folderNodes) || base[0];
                if (error && error.message === "changed") {
                    plan[1](fitTo(plan[0], current));
                    base[1](current);
                    step[1]("edit");
                    message[1]("Your server list changed meanwhile, so nothing was saved. Check the folders again.");
                } else if (error) {
                    note("Server folders", error);
                    message[1](describe(error));
                } else {
                    base[1](current);
                    plan[1](current);
                    step[1]("edit");
                    message[1]("Applied. Discord saves it to your account in the background. You can undo it here.");
                }
            });
        }

        function button(key, title, onPress, main, off) {
            return h(RN.TouchableOpacity, {
                key: key, onPress: off ? undefined : onPress, disabled: !!off, accessibilityRole: "button", accessibilityLabel: title, accessibilityState: { disabled: !!off },
                style: { minHeight: 48, borderRadius: RADIUS.control, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", opacity: off ? 0.5 : 1, backgroundColor: main ? view.button : alpha(kit.faint, 0.14) }
            }, h(RN.Text, { style: { color: main ? "#ffffff" : kit.text, fontSize: 16, fontWeight: "600" } }, title));
        }
        function server(id) {
            var guild = guilds && guilds.getGuild(id), on = chosen.indexOf(id) !== -1;
            return h(RN.TouchableOpacity, {
                key: id, onPress: function () { pick(id); }, accessibilityRole: "checkbox", accessibilityLabel: nameOf(id), accessibilityState: { checked: on },
                style: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 12, borderRadius: RADIUS.control, backgroundColor: on ? alpha(view.accent, 0.16) : "transparent" }
            },
                Icon && guild ? h(Icon, { key: "icon", guild: guild, size: "SMALL_36", selected: false }) : h(RN.View, { key: "icon", style: { width: 36, height: 36, borderRadius: 12, backgroundColor: alpha(kit.faint, 0.2) } }),
                h(RN.Text, { key: "name", numberOfLines: 1, style: { flex: 1, color: kit.text, fontSize: 16, fontWeight: "500" } }, nameOf(id)),
                h(RN.View, { key: "check", style: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: on ? 0 : 1.5, borderColor: alpha(kit.faint, 0.6), backgroundColor: on ? view.button : "transparent" } },
                    on ? h(RN.Text, { allowFontScaling: false, style: { color: "#ffffff", fontSize: 14, fontWeight: "700" } }, "\u2713") : null));
        }
        function card(key, content) {
            return h(RN.View, { key: key, style: { borderRadius: RADIUS.card, borderWidth: hairline(), borderColor: alpha(kit.faint, 0.3), backgroundColor: alpha(kit.faint, 0.08), padding: 8, gap: 4 } }, content);
        }
        function folder(entry) {
            var isNew = !base[0].some(function (old) { return old.folder && old.id === entry.id; });
            var isOpen = opened[0][entry.id] === undefined ? isNew : opened[0][entry.id];
            var title = String(entry.name).trim() || "Folder without a name";
            return card("f" + entry.id, [
                h(RN.TouchableOpacity, {
                    key: "head", onPress: function () { open(entry.id, !isOpen); }, accessibilityRole: "button", accessibilityLabel: title, accessibilityState: { expanded: isOpen },
                    style: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingHorizontal: 8 }
                },
                    h(RN.View, { key: "color", style: { width: 14, height: 14, borderRadius: 7, backgroundColor: entry.color == null ? view.button : "#" + ("00000" + Number(entry.color).toString(16)).slice(-6) } }),
                    h(RN.Text, { key: "name", numberOfLines: 1, style: { flex: 1, color: kit.text, fontSize: 16, fontWeight: "600" } }, title),
                    h(RN.Text, { key: "count", style: { color: kit.faint, fontSize: 14 } }, entry.servers.length + (isOpen ? "  Close" : "  Edit"))),
                isOpen ? h(RN.TextInput, {
                    key: "input", value: entry.name, maxLength: MAX_FOLDER_NAME, placeholder: "Folder name", placeholderTextColor: kit.faint, accessibilityLabel: "Name of " + title, returnKeyType: "done",
                    onChangeText: function (text) { edit(entry.id, { name: text }); }, keyboardAppearance: kit.light ? "light" : "dark",
                    style: { color: kit.text, fontSize: 16, minHeight: 48, borderRadius: RADIUS.control, backgroundColor: alpha(kit.faint, 0.12), paddingHorizontal: 16, paddingVertical: 12 }
                }) : null,
                isOpen ? h(RN.View, { key: "colors", style: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 4 } }, FOLDER_COLORS.map(function (color) {
                    var on = entry.color === color[0];
                    return h(RN.TouchableOpacity, {
                        key: color[1], onPress: function () { edit(entry.id, { color: color[0] }); }, accessibilityRole: "button", accessibilityLabel: color[1], accessibilityState: { selected: on },
                        style: { width: 40, height: 44, alignItems: "center", justifyContent: "center" }
                    }, h(RN.View, { style: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: on ? kit.text : "transparent", backgroundColor: "#" + color[0].toString(16) } }));
                })) : null
            ].concat(isOpen ? entry.servers.map(server) : [], isOpen ? button("split", "Remove this folder", function () { update(moveServers(plan[0], entry.servers, null, null)); }) : []));
        }

        var folders = plan[0].filter(function (entry) { return entry.folder; });
        var loose = plan[0].filter(function (entry) { return !entry.folder; });
        var info = message[0] ? h(RN.Text, { key: "message", accessibilityLiveRegion: "polite", style: { color: kit.text, fontSize: 15, lineHeight: 21 } }, message[0]) : null;
        var body, bar = null;
        if (step[0] === "review") {
            var lines = planChanges(base[0], plan[0], nameOf);
            body = [
                info,
                kit.group("changes", "What will change", lines.length ? lines.map(function (line, i) { return kit.row("c" + i, line[0], line[1]); }) : [kit.row("none", "Nothing changes")]),
                kit.hint("sync", "Folders belong to your Discord account, so they also change on your computer and other devices. Everything is sent as one normal settings save, the same as after dragging one server. You do not leave any server."),
                button("apply", busy[0] ? "Applying..." : "Apply to my Discord account", apply, true, busy[0] || !lines.length),
                button("back", "Back, change nothing yet", function () { step[1]("edit"); message[1](""); }, false, busy[0])
            ];
        } else {
            body = [
                kit.group("top", undefined, [
                    kit.row("close", "Back to Dewglass settings", changed ? "Leaves without applying" : undefined, props.onClose),
                    kit.row("auto", "Suggest folders", "Groups servers that are not in a folder, by name and description. Nothing leaves your phone.", autoSort)
                ].concat(store.folderUndo && Array.isArray(store.folderUndo.before) ? [kit.row("undo", "Undo the last folder change", "Shows what goes back first", undo)] : [])),
                info,
                kit.hint("how", "Tap servers to select them, then choose what to do at the bottom. Nothing is saved until you review it and tap Apply."),
                folders.length ? kit.heading("folders", "Folders") : null
            ].concat(folders.map(folder), kit.heading("loose", "Not in a folder"), loose.length ? card("loose-card", loose.map(function (entry) { return server(entry.servers[0]); })) : kit.hint("all", "All of your servers are in folders."));
            var actions = [];
            if (chosen.length) {
                actions = [button("new", "New folder", newFolder, true)].concat(folders.map(function (entry) {
                    return button("to" + entry.id, "To " + (String(entry.name).trim() || "folder without a name"), function () { update(moveServers(plan[0], chosen, entry.id, null)); });
                }), button("out", "Out of folder", function () { update(moveServers(plan[0], chosen.filter(function (id) { return folders.some(function (entry) { return entry.servers.indexOf(id) !== -1; }); }), null, null)); }),
                    button("clear", "Clear selection", function () { picked[1]([]); }));
            } else if (changed) actions = [button("review", "Review changes", function () { step[1]("review"); message[1](""); }, true), button("reset", "Start over", function () { update(base[0]); })];
            if (actions.length) {
                bar = h(RN.View, { key: "bar", style: { paddingTop: 12, paddingBottom: 34, gap: 8, borderTopWidth: hairline(), borderColor: alpha(kit.faint, 0.3) } },
                    chosen.length ? h(RN.Text, { key: "count", style: { color: kit.faint, fontSize: 13, paddingHorizontal: 16 } }, chosen.length + " selected") : null,
                    h(RN.ScrollView, { key: "actions", horizontal: true, showsHorizontalScrollIndicator: false, keyboardShouldPersistTaps: "handled", style: { flexGrow: 0 }, contentContainerStyle: { gap: 8, paddingHorizontal: 16 } }, actions));
            }
        }
        return h(RN.View, { style: { flex: 1 } },
            h(RN.ScrollView, { key: step[0], style: { flex: 1 }, contentContainerStyle: { padding: 16, paddingBottom: 72, gap: 16 }, keyboardShouldPersistTaps: "handled" }, body), bar);
    }

    // ------------------------------------------------------------------
    // Layer 6: backgrounds
    //
    // A background is a small piece of JSON: colors, soft lights and up to 8 layers (rain, fog, trees, ...), or a link to
    // a picture, GIF or video. It is read by the reader below, never by eval or Function, and every word and number is
    // checked. All art is drawn here into small pictures. Things that move are whole pictures sliding by, moved by iOS
    // itself (the native driver), so nothing runs in JavaScript while you scroll.

    var MAX_CODE = 8000, MAX_LAYERS = 8, MAX_MOVING = 4, MAX_MINE = 50, SCREEN_SHAPE = 2.16;
    var REPO = "https://github.com/kkaixzz/distra-dewglass";
    var RAW = "https://raw.githubusercontent.com/kkaixzz/distra-dewglass/";
    /** The branch the community list is read from: the first one that has it. */
    var COMMUNITY = [RAW + "main/community/backgrounds.json", RAW + "dewglass-2.0/community/backgrounds.json"];
    var TYPES = { scene: "Scene", image: "Picture", gif: "Moving picture", video: "Video" };
    /** Smallest, largest and normal value of every number a layer can have. */
    var NUMBERS = { opacity: [0, 1, 1], amount: [0, 1, 0.5], speed: [0, 3, 1], size: [0.05, 0.6, 0.2], x: [0, 1, 0.5], y: [0, 1, 0.2], height: [0.05, 0.6, 0.3], seed: [0, 9999, 1] };
    /** kind -> [the settings it knows, normal color, moves, other normal values, how much of the color shows below text]. */
    var LAYERS = {
        stars: [["amount", "speed", "height", "seed"], "#ffffff", true, { height: 0.6, opacity: 0.8 }, 0.3],
        moon: [["x", "y", "size"], "#d9dfe4", false, { x: 0.72, opacity: 0.9 }, 1],
        hills: [["height", "seed"], "#0b1218", false, {}, 1],
        trees: [["height", "amount", "seed"], "#0a1210", false, {}, 1],
        deadtree: [["height", "x", "seed"], "#07090c", false, { height: 0.42, x: 0.16 }, 1],
        graves: [["height", "amount", "seed"], "#06080b", false, { height: 0.24 }, 1],
        fence: [["height", "seed"], "#06080b", false, { height: 0.1 }, 1],
        bats: [["amount", "x", "y", "size", "seed"], "#05070a", false, { size: 0.5, x: 0.6, y: 0.22 }, 1],
        rain: [["amount", "speed", "seed"], "#cfe0ee", true, { opacity: 0.5 }, 0.35],
        snow: [["amount", "speed", "seed"], "#ffffff", true, { opacity: 0.7 }, 0.5],
        embers: [["amount", "speed", "seed"], "#ff9a4d", true, { opacity: 0.8 }, 0.4],
        fog: [["y", "height", "speed", "seed"], "#b9c6cf", true, { y: 0.7, height: 0.45, opacity: 0.4 }, 0.8]
    };
    /** Seconds for one round of the near and the far copy at normal speed. */
    var ROUND = { rain: [1.2, 1.85], snow: [22, 35], embers: [19, 30], fog: [70, 110], stars: [5, 8] };

    function rule(x, y, color, size, strength) { return { x: x, y: y, color: color, size: size, strength: strength }; }
    function layer(kind, more) { return Object.assign({ kind: kind }, more); }
    /** Made for Dewglass, drawn by the code below. */
    var STARTERS = [
        { name: "Night Rain", type: "scene", colors: ["#0d1721", "#162735", "#1d3140"],
          glow: [rule(0.8, 0.3, "#3f6a86", 0.5, 0.5), rule(0.1, 0.75, "#2a4a63", 0.5, 0.5)],
          layers: [layer("hills", { height: 0.24, color: "#0c1720", seed: 4 }),
              layer("trees", { height: 0.2, color: "#081016", amount: 0.5, seed: 11 }),
              layer("fog", { y: 0.8, height: 0.3, opacity: 0.22, color: "#8fb0c4" }),
              layer("rain", { amount: 0.65 })] },
        { name: "Rolling Fog", type: "scene", colors: ["#1b252b", "#2a383e", "#1a2428"],
          glow: [rule(0.5, 0.35, "#5d737c", 0.6, 0.5)],
          layers: [layer("hills", { height: 0.42, color: "#1c2a30", seed: 21 }),
              layer("fog", { y: 0.52, height: 0.4, opacity: 0.4, seed: 3 }),
              layer("hills", { height: 0.22, color: "#10191d", seed: 8 }),
              layer("fog", { y: 0.82, height: 0.4, opacity: 0.45, seed: 9, speed: 1.4 })] },
        { name: "Old Cemetery", type: "scene", colors: ["#0a0f18", "#17202e", "#26313c"],
          glow: [rule(0.72, 0.2, "#6d8296", 0.45, 0.55)],
          layers: [layer("moon", { x: 0.72, y: 0.19, size: 0.24, color: "#dfe3da" }),
              layer("bats", { x: 0.5, y: 0.27, amount: 0.5, seed: 5 }),
              layer("hills", { height: 0.34, color: "#33444f", seed: 14 }),
              layer("fog", { y: 0.74, height: 0.3, opacity: 0.4, color: "#9fb2bd" }),
              layer("deadtree", { height: 0.5, x: 0.14, seed: 6 }),
              layer("graves", { height: 0.25, amount: 0.7, seed: 3 }),
              layer("fog", { y: 0.93, height: 0.22, opacity: 0.4, color: "#8fa3ae", seed: 7, speed: 1.6 })] },
        { name: "Misty Forest", type: "scene", colors: ["#1d2f30", "#2a4240", "#132120"],
          glow: [rule(0.35, 0.28, "#7fa39a", 0.55, 0.45)],
          layers: [layer("trees", { height: 0.55, color: "#23393a", amount: 0.7, seed: 31 }),
              layer("fog", { y: 0.62, height: 0.36, opacity: 0.4, color: "#a9c2bb" }),
              layer("trees", { height: 0.42, color: "#142525", amount: 0.6, seed: 17 }),
              layer("fog", { y: 0.85, height: 0.32, opacity: 0.32, color: "#93aea7", seed: 5, speed: 1.3 }),
              layer("trees", { height: 0.24, color: "#091312", amount: 0.5, seed: 44 })] },
        { name: "Starry Night", type: "scene", colors: ["#070b1c", "#121a3a", "#27284f"],
          glow: [rule(0.25, 0.3, "#3a3f86", 0.6, 0.5), rule(0.9, 0.7, "#5a3a72", 0.5, 0.4)],
          layers: [layer("stars", { amount: 0.8, height: 0.6 }),
              layer("hills", { height: 0.2, color: "#0b0f22", seed: 12 }),
              layer("trees", { height: 0.13, color: "#060816", amount: 0.8, seed: 9 })] },
        { name: "First Snow", type: "scene", colors: ["#1b2635", "#2c3d50", "#43566a"],
          glow: [rule(0.6, 0.25, "#6e8aa6", 0.6, 0.4)],
          layers: [layer("trees", { height: 0.36, color: "#22313f", amount: 0.6, seed: 52 }),
              layer("hills", { height: 0.18, color: "#5b6e81", seed: 27 }),
              layer("trees", { height: 0.2, color: "#141e29", amount: 0.25, seed: 60 }),
              layer("snow", { amount: 0.6 })] },
        { name: "Embers", type: "scene", colors: ["#120b0c", "#2a1512", "#4a2015"],
          glow: [rule(0.5, 1, "#c2521f", 0.55, 0.6), rule(0.15, 0.8, "#7c2a1b", 0.4, 0.4)],
          layers: [layer("hills", { height: 0.2, color: "#150b0a", seed: 33 }),
              layer("embers", { amount: 0.6 })] },
        { name: "Moonlit Graves", type: "scene", colors: ["#0b1016", "#1a2530", "#141c24"],
          glow: [rule(0.3, 0.24, "#7f94a3", 0.4, 0.5)],
          layers: [layer("stars", { amount: 0.3, height: 0.4, speed: 0 }),
              layer("moon", { x: 0.3, y: 0.23, size: 0.3, color: "#d6dcd6" }),
              layer("hills", { height: 0.38, color: "#374a56", seed: 41 }),
              layer("deadtree", { height: 0.46, x: 0.84, seed: 15 }),
              layer("fence", { height: 0.12, color: "#131c24", seed: 2 }),
              layer("graves", { height: 0.2, amount: 0.5, seed: 18 })] },
        { name: "Pine Ridge", type: "scene", colors: ["#2b2440", "#6a4258", "#b0685a"],
          glow: [rule(0.7, 0.42, "#e09a6e", 0.45, 0.5)],
          layers: [layer("hills", { height: 0.5, color: "#54384f", seed: 2 }),
              layer("hills", { height: 0.36, color: "#35263c", seed: 19 }),
              layer("trees", { height: 0.26, color: "#17121f", amount: 0.7, seed: 23 })] },
        { name: "Quiet Moon", type: "scene", colors: ["#0c1424", "#1a2a42", "#2b3f58"],
          glow: [rule(0.62, 0.26, "#8fa8c4", 0.5, 0.45)],
          layers: [layer("stars", { amount: 0.45, height: 0.5, speed: 0 }),
              layer("moon", { x: 0.62, y: 0.25, size: 0.36 }),
              layer("hills", { height: 0.3, color: "#101b2c", seed: 71 }),
              layer("hills", { height: 0.18, color: "#0a1220", seed: 72 })] }
    ];

    // ---- Reading the text ----

    /** Reads JSON and says in plain words what is wrong and on which line. It can only make text, numbers, lists and objects. */
    function readCode(source) {
        // The iPhone keyboard likes to turn straight quotes into curly ones.
        var text = String(source).replace(/[\u201c\u201d\u201e]/g, "\"").replace(/\u00a0/g, " "), at = 0, deep = 0;
        if (text.length > MAX_CODE) throw new Error("The code is too long. " + MAX_CODE + " characters is the most.");
        function fail(message, where) { throw new Error("Line " + text.slice(0, where === undefined ? at : where).split("\n").length + ": " + message); }
        function space() { while (at < text.length && " \t\r\n".indexOf(text.charAt(at)) !== -1) at++; }
        function word() {
            var start = at++, out = "";
            for (;;) {
                var c = text.charAt(at++);
                if (!c || c === "\n") fail("this text has no closing quote.", start);
                if (c === "\"") return out;
                if (c === "\\") {
                    c = text.charAt(at++);
                    var known = { n: "\n", t: "\t", r: "", b: "", f: "", "\"": "\"", "\\": "\\", "/": "/" };
                    if (c === "u" && /^[0-9a-f]{4}$/i.test(text.substr(at, 4))) {
                        out += String.fromCharCode(parseInt(text.substr(at, 4), 16));
                        at += 4;
                    } else if (c in known) out += known[c];
                    else fail("\\" + c + " is not allowed in text.");
                } else out += c;
            }
        }
        function value() {
            space();
            var c = text.charAt(at), start = at;
            if (!c) fail("the code stops too early. Is a } or ] missing?");
            if (c === "\"") return word();
            if (c === "{" || c === "[") {
                if (++deep > 6) fail("too many brackets inside each other.");
                var list = c === "[", end = list ? "]" : "}", out = list ? [] : {};
                at++;
                space();
                if (text.charAt(at) === end) { at++; deep--; return out; }
                for (;;) {
                    space();
                    if (list) out.push(value());
                    else {
                        if (text.charAt(at) !== "\"") fail(text.charAt(at) === "}" ? "there is a comma too many before }." : "a name in \"quotes\" has to come here.");
                        var name = word();
                        if (name === "__proto__" || Object.prototype.hasOwnProperty.call(out, name)) fail("\"" + name + "\" cannot be used here or is there twice.");
                        space();
                        if (text.charAt(at) !== ":") fail("a : has to come after \"" + name + "\".");
                        at++;
                        out[name] = value();
                    }
                    space();
                    c = text.charAt(at++);
                    if (c === end) { deep--; return out; }
                    if (c !== ",") { at--; fail(c ? "a comma or " + end + " is missing before " + c : "a closing " + end + " is missing.", list || c ? at : start); }
                    space();
                    if (text.charAt(at) === end) fail("there is a comma too many before " + end + ".");
                }
            }
            var number = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(at, at + 40));
            if (number) { at += number[0].length; return Number(number[0]); }
            var plain = /^[a-z]+/i.exec(text.slice(at, at + 40));
            if (plain && (plain[0] === "true" || plain[0] === "false")) { at += plain[0].length; return plain[0] === "true"; }
            fail(plain ? "text like " + plain[0] + " has to be in \"quotes\"." : c + " does not belong here.");
        }
        space();
        if (text.charAt(at) !== "{") fail("the code has to start with {.");
        var result = value();
        space();
        if (at < text.length) fail("there is something after the last }.");
        return result;
    }

    /** A picture or video link. No addresses inside a home network, no user names in it, nothing of Discord. */
    function checkLink(url, type) {
        var parts = typeof url === "string" && url.length <= 600 && /^https:\/\/((?:[a-z0-9-]+\.)+[a-z]{2,})(\/[^\s"'<>\\]*)?$/i.exec(url);
        if (!parts) throw new Error("\"url\" has to be a full link that starts with https://");
        if (/(^|\.)(discord\.com|discord\.gg|discordapp\.com|discordapp\.net|local|internal|localhost)$/i.test(parts[1])) throw new Error("Links from Discord stop working after a while and are not used here. Put the file on another site.");
        var ending = (/\.([a-z0-9]{2,5})$/i.exec(url.split(/[?#]/)[0]) || [])[1];
        ending = ending ? ending.toLowerCase() : "";
        var film = /^(mp4|m4v|mov)$/.test(ending);
        if (type === "video" && !film) throw new Error("A video link has to end in .mp4, .m4v or .mov");
        if (type !== "video" && (film || /^(webm|mkv|avi|svg|html?|js)$/.test(ending))) throw new Error("This link is not a picture. For a video use \"type\": \"video\".");
        if (type === "gif" && !/^(gif|webp)$/.test(ending)) throw new Error("A moving picture link has to end in .gif or .webp");
        return url;
    }
    function hostOf(url) { return String(url).split("/")[2] || ""; }

    function moves(back) {
        return back.type === "gif" || back.type === "video" || back.type === "scene" && back.layers.some(function (item) { return LAYERS[item.kind][2] && item.speed > 0; });
    }
    function kindText(back) { return (moves(back) ? "Animated" : "Still") + (back.type === "video" ? " video" : back.type === "scene" ? "" : " picture"); }

    /**
     * Makes a clean background of `raw`, or throws an Error that says what to change. Only known words get through, so
     * nothing else can end up in Discord's components. `file` is the one saved file this background may keep.
     */
    function cleanBackground(raw, file) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("A background has to be written between { and }.");
        function only(object, names, where) {
            Object.keys(object).forEach(function (name) {
                if (names.indexOf(name) === -1) throw new Error("\"" + name.slice(0, 30) + "\" is not known " + where + ". Possible: " + names.join(", "));
            });
        }
        function words(name, most, need) {
            var text = raw[name];
            if (text === undefined && !need) return "";
            if (typeof text !== "string") throw new Error("\"" + name + "\" has to be text.");
            text = text.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim();
            if (need && !text) throw new Error("\"" + name + "\" is missing. Give your background a name.");
            if (text.length > most) throw new Error("\"" + name + "\" can have " + most + " characters at most.");
            return text;
        }
        function number(object, name, limits) {
            var value = object[name];
            if (value === undefined) return limits[2];
            if (typeof value !== "number" || !(value >= limits[0] && value <= limits[1])) throw new Error("\"" + name + "\" has to be a number from " + limits[0] + " to " + limits[1] + ".");
            return value;
        }
        function color(value, where) {
            var hex = typeof value === "string" ? validHex(value) : null;
            if (!hex) throw new Error("A color in " + where + " has to look like #1b2a3c.");
            return hex;
        }
        function list(name, most) {
            var value = raw[name];
            if (value === undefined) return [];
            if (!Array.isArray(value)) throw new Error("\"" + name + "\" has to be a list between [ and ].");
            if (value.length > most) throw new Error("\"" + name + "\" can have " + most + " items at most.");
            return value;
        }
        var type = raw.type === undefined ? "scene" : raw.type;
        if (typeof type !== "string" || !Object.prototype.hasOwnProperty.call(TYPES, type)) throw new Error("\"type\" has to be scene, image, gif or video.");
        only(raw, type === "scene" ? ["name", "author", "type", "colors", "glow", "layers", "dim"] : ["name", "author", "type", "url", "dim"].concat(file ? ["file"] : []), "in this type");
        var back = { name: words("name", 40, true), author: words("author", 32), type: type };
        if (raw.dim !== undefined) back.dim = number(raw, "dim", [0, 0.95, 0]);
        if (type !== "scene") {
            if (file && raw.file === file) back.file = file;
            else back.url = checkLink(raw.url, type);
            return back;
        }
        back.colors = list("colors", 5).map(function (value) { return color(value, "\"colors\""); });
        if (back.colors.length < 1) throw new Error("\"colors\" is missing. Write 1 to 5 colors, from the top of the screen to the bottom.");
        back.glow = list("glow", 4).map(function (item, i) {
            if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("Light " + (i + 1) + " in \"glow\" has to be between { and }.");
            only(item, ["x", "y", "size", "color", "strength"], "in \"glow\"");
            return rule(number(item, "x", [0, 1, 0.5]), number(item, "y", [0, 1, 0.3]), color(item.color, "\"glow\""), number(item, "size", [0.05, 1, 0.5]), number(item, "strength", [0, 1, 0.5]));
        });
        var moving = 0;
        back.layers = list("layers", MAX_LAYERS).map(function (item, i) {
            var where = "Layer " + (i + 1);
            if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error(where + " has to be between { and }.");
            if (typeof item.kind !== "string" || !Object.prototype.hasOwnProperty.call(LAYERS, item.kind)) throw new Error(where + ": \"kind\" has to be one of " + Object.keys(LAYERS).join(", "));
            var info = LAYERS[item.kind], next = { kind: item.kind };
            only(item, ["kind", "color", "opacity"].concat(info[0]), "in a layer of the kind " + item.kind);
            next.color = item.color === undefined ? info[1] : color(item.color, where.toLowerCase());
            ["opacity"].concat(info[0]).forEach(function (name) {
                var limits = NUMBERS[name];
                next[name] = number(item, name, name in info[3] ? [limits[0], limits[1], info[3][name]] : limits);
            });
            if (info[2] && next.speed > 0) moving++;
            return next;
        });
        if (moving > MAX_MOVING) throw new Error("Only " + MAX_MOVING + " layers can move, to keep scrolling smooth. Give the others \"speed\": 0.");
        return back;
    }
    function copyOf(object) { return JSON.parse(JSON.stringify(object)); }
    function codeOf(back) { return JSON.stringify(back, null, 2); }

    /** What is saved can come from an older version or another phone, so it is checked again at every start. */
    function chosenBackground() {
        if (!backgroundsEnabled() || !store.background) return null;
        return attempt("Background", function () {
            var saved = copyOf(store.background);
            return cleanBackground(saved, saved.file);
        }) || null;
    }

    // ---- Drawing ----

    var pictures = {}, pictureCount = 0;
    /** `make()` once per key. Old ones go when there are many, for example after looking through the gallery. */
    function picture(key, make) {
        if (pictures[key] === undefined) {
            if (++pictureCount > 90) { pictures = {}; pictureCount = 1; }
            pictures[key] = make();
        }
        return pictures[key];
    }
    /** The same seed always gives the same row of numbers, so a scene looks the same for everyone. */
    function randoms(seed) {
        var state = Math.floor(seed * 7919) + 101 | 0;
        return function () {
            state = state + 0x6d2b79f5 | 0;
            var t = Math.imul(state ^ state >>> 15, 1 | state);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }
    function smooth(value) { var v = clamp(value, 0, 1); return v * v * (3 - 2 * v); }

    /** The color of a scene at a place from 0 to 1, without its layers. */
    function scenePixel(stops, lights, fx, fy) {
        var at = fy * (stops.length - 1), low = Math.min(Math.floor(at), Math.max(0, stops.length - 2)), next = stops[Math.min(low + 1, stops.length - 1)], out = [];
        for (var i = 0; i < 3; i++) out.push(stops[low][i] + (next[i] - stops[low][i]) * smooth(at - low));
        lights.forEach(function (light) {
            var dx = fx - light.x, dy = (fy - light.y) * 1.7, power = light.strength * Math.exp(-(dx * dx + dy * dy) / Math.max(0.004, light.size * light.size * 0.55));
            for (var k = 0; k < 3; k++) out[k] += (light.rgb[k] - out[k]) * power;
        });
        return out;
    }
    function sceneParts(back) {
        return [back.colors.map(toRgb), back.glow.map(function (light) { return Object.assign({ rgb: toRgb(light.color) }, light); })];
    }
    function sceneBase(back, small) {
        var width = small ? 24 : WALL_WIDTH, height = small ? 52 : WALL_HEIGHT;
        return picture("base" + width + JSON.stringify([back.colors, back.glow]), function () {
            var parts = sceneParts(back), raw = [];
            for (var y = 0; y < height; y++) {
                raw.push(0);
                for (var x = 0; x < width; x++) {
                    var c = scenePixel(parts[0], parts[1], x / (width - 1), y / (height - 1)), dither = ((x * 5 + y * 3) % 8) / 8 - 0.44;
                    for (var i = 0; i < 3; i++) raw.push(clamp(Math.round(c[i] + dither), 0, 255));
                }
            }
            return png(width, height, false, raw);
        });
    }

    /** A sheet to draw shapes on: 0 is clear, 1 is solid. Shapes only add. */
    function makeSheet(width, height) {
        var dots = [], size = width * height;
        for (var i = 0; i < size; i++) dots.push(0);
        function paint(x0, y0, x1, y1, cover, wrap) {
            for (var y = Math.floor(y0); y <= Math.ceil(y1); y++) {
                if (!wrap && (y < 0 || y >= height)) continue;
                for (var x = Math.floor(x0); x <= Math.ceil(x1); x++) {
                    if (!wrap && (x < 0 || x >= width)) continue;
                    var value = clamp(cover(x, y), 0, 1), at = wrap ? (y % height + height) % height * width + (x % width + width) % width : y * width + x;
                    if (value > dots[at]) dots[at] = value;
                }
            }
        }
        return {
            width: width, height: height, dots: dots, paint: paint,
            /** Everything below `line(x)`. */
            land: function (line) {
                for (var x = 0; x < width; x++) {
                    var top = line(x);
                    for (var y = Math.max(0, Math.floor(top)); y < height; y++) dots[y * width + x] = Math.max(dots[y * width + x], clamp(y - top + 0.5, 0, 1));
                }
            },
            /** A round line that can get thinner. */
            stroke: function (x0, y0, x1, y1, from, to) {
                var dx = x1 - x0, dy = y1 - y0, long = dx * dx + dy * dy || 1, most = Math.max(from, to) + 1;
                paint(Math.min(x0, x1) - most, Math.min(y0, y1) - most, Math.max(x0, x1) + most, Math.max(y0, y1) + most, function (x, y) {
                    var t = clamp(((x - x0) * dx + (y - y0) * dy) / long, 0, 1), px = x - x0 - dx * t, py = y - y0 - dy * t;
                    return from + (to - from) * t + 0.5 - Math.sqrt(px * px + py * py);
                });
            },
            /** A box around x, y that leans over. `arch` rounds its top. */
            slab: function (x, y, half, tall, lean, arch) {
                var c = Math.cos(lean), s = Math.sin(lean), reach = tall + half + 2;
                paint(x - reach, y - reach, x + reach, y + reach, function (px, py) {
                    var u = (px - x) * c + (py - y) * s, v = (py - y) * c - (px - x) * s;
                    if (arch && v < -tall + half) { var dy = v + tall - half; return half + 0.5 - Math.sqrt(u * u + dy * dy); }
                    return Math.min(half - Math.abs(u), v + tall, half - v) + 0.5;
                });
            }
        };
    }

    function wave(random, rough) {
        var parts = [0.7, 1.7, 3.9, 9].map(function (speed, i) { return [speed * (0.8 + random() * 0.4), random() * 6.3, [0.55, 0.28, 0.12, 0.05][i] * (i > 1 ? rough : 1)]; });
        return function (fx) { return parts.reduce(function (sum, p) { return sum + Math.sin(fx * p[0] * 6.283 + p[1]) * p[2]; }, 0) * 0.5 + 0.5; };
    }

    /** Hills, trees, graves and so on: one strip along the bottom of the screen, `item.height` of it high. */
    function landPicture(item, wide) {
        var width = Math.min(wide, Math.floor(Math.sqrt(118000 / (item.height * SCREEN_SHAPE)))), height = Math.max(8, Math.round(item.height * SCREEN_SHAPE * width));
        width -= width % 2;
        return picture("land" + width + JSON.stringify(item), function () {
            var sheet = makeSheet(width, height), random = randoms(item.seed), curve = wave(random, 1), unit = width / 360;
            var i, x, tall;
            if (item.kind === "hills") sheet.land(function (px) { return height * (0.08 + 0.62 * curve(px / width)); });
            if (item.kind === "trees") {
                var floor = function (px) { return height * (0.84 + 0.1 * curve(px / width)); };
                sheet.land(floor);
                for (i = 0; i < 6 + item.amount * 26; i++) {
                    x = random() * width;
                    tall = height * (0.38 + 0.42 * random());
                    pine(sheet, x, floor(clamp(x, 0, width - 1)) + 3 * unit, tall, random);
                }
            }
            if (item.kind === "deadtree") {
                var root = item.x * width;
                sheet.land(function (px) { var off = (px - root) / (width * 0.16); return height * (1.02 - 0.05 * Math.exp(-off * off)); });
                branch(sheet, root, height, -1.57 + (item.x < 0.5 ? 0.12 : -0.12), height * 0.27, 7.5 * unit, 0, random);
            }
            if (item.kind === "graves") {
                var ground = function (px) { return height * (0.8 + 0.1 * curve(px / width)); }, many = Math.round(3 + item.amount * 7);
                sheet.land(ground);
                for (i = 0; i < 90; i++) { x = random() * width; sheet.stroke(x, ground(x) + 2, x + (random() - 0.5) * 5 * unit, ground(x) - (2 + random() * 7) * unit, 0.8 * unit, 0.2); }
                for (i = 0; i < many; i++) {
                    x = width * (i + 0.25 + random() * 0.5) / many;
                    tall = height * (0.2 + 0.2 * random());
                    grave(sheet, x, ground(x) + 3 * unit, tall, (random() - 0.5) * 0.34, Math.floor(random() * 4), unit);
                }
            }
            if (item.kind === "fence") {
                var step = 13 * unit;
                sheet.land(function () { return height * 0.94; });
                sheet.slab(width / 2, height * 0.42, width, 0.9 * unit, 0, false);
                sheet.paint(0, height * 0.4, width, height * 0.4 + 2 * unit, function () { return 1; });
                sheet.paint(0, height * 0.8, width, height * 0.8 + 2 * unit, function () { return 1; });
                for (x = step / 2; x < width; x += step) {
                    var lean = (random() - 0.5) * 3 * unit, top = height * (0.12 + random() * 0.08);
                    if (random() < 0.06) continue; // a missing bar here and there
                    sheet.stroke(x, height, x + lean, top + 5 * unit, 1.1 * unit, 1.1 * unit);
                    sheet.stroke(x + lean, top + 6 * unit, x + lean, top, 2.2 * unit, 0.1);
                }
            }
            return pngMask(width, height, item.color, sheet.dots);
        });
    }
    function pine(sheet, x, base, tall, random) {
        var layers = 6 + Math.floor(random() * 4), wide = 0.17 + random() * 0.07, phase = random() * 6;
        sheet.paint(x - tall * wide - 2, base - tall, x + tall * wide + 2, base, function (px, py) {
            var t = (py - base + tall) / tall;
            if (t < 0) return 0;
            var part = t * layers % 1, side = px < x ? 1 : -1;
            var half = tall * wide * t * (0.5 + 0.5 * part) * (1 + 0.16 * Math.sin(py * 1.9 + phase * side));
            if (t > 0.94) half = tall * 0.018;
            return half - Math.abs(px - x) + 0.6;
        });
    }
    function branch(sheet, x, y, angle, long, thick, depth, random) {
        var x1 = x + Math.cos(angle) * long, y1 = y + Math.sin(angle) * long, bend = (random() - 0.5) * long * 0.22;
        var mx = (x + x1) / 2 + Math.sin(angle) * bend, my = (y + y1) / 2 - Math.cos(angle) * bend;
        sheet.stroke(x, y, mx, my, thick, thick * 0.82);
        sheet.stroke(mx, my, x1, y1, thick * 0.82, thick * 0.62);
        if (depth > 6 || long < 3) return;
        var many = depth > 0 && random() < 0.25 ? 3 : 2;
        for (var i = 0; i < many; i++) {
            var turn = (i === 0 ? -1 : i === 1 ? 1 : 0) * (0.3 + random() * 0.5);
            branch(sheet, x1, y1, angle + turn - (angle + turn + 1.57) * 0.06, long * (0.64 + random() * 0.2), thick * 0.62, depth + 1, random);
        }
    }
    function grave(sheet, x, y, tall, lean, kind, unit) {
        var half = tall * 0.3, sin = Math.sin(lean), cos = Math.cos(lean);
        function up(part, aside) { return [x + sin * tall * part + cos * (aside || 0), y - cos * tall * part + sin * (aside || 0)]; }
        if (kind === 3) { // a cross
            var low = up(0), high = up(1.35), left = up(0.95, -half * 1.15), right = up(0.95, half * 1.15);
            sheet.stroke(low[0], low[1], high[0], high[1], 3.4 * unit, 2.8 * unit);
            sheet.stroke(left[0], left[1], right[0], right[1], 2.8 * unit, 2.8 * unit);
            return;
        }
        sheet.slab(x, y, half * (kind === 1 ? 0.8 : 1), tall, lean, kind !== 2);
        if (kind === 1) { // a small cross on top
            var a = up(1), b = up(1.4), c = up(1.24, -half * 0.45), d = up(1.24, half * 0.45);
            sheet.stroke(a[0], a[1], b[0], b[1], 1.8 * unit, 1.5 * unit);
            sheet.stroke(c[0], c[1], d[0], d[1], 1.5 * unit, 1.5 * unit);
        }
        if (kind === 2) sheet.slab(up(1)[0], up(1)[1] + 2 * unit, half * 1.25, 3 * unit, lean, false);
    }

    /** Drops, flakes, sparks or stars on a picture that repeats without an edge. */
    function dotPicture(item, wide) {
        var width = Math.min(240, wide), height = width * 2;
        width -= width % 2;
        return picture("dots" + width + [item.kind, item.amount, item.seed, item.color].join(), function () {
            var sheet = makeSheet(width, height), random = randoms(item.seed + 5), unit = width / 240;
            var many = Math.round((item.kind === "rain" ? 40 + item.amount * 150 : item.kind === "stars" ? 30 + item.amount * 170 : 16 + item.amount * 90));
            for (var i = 0; i < many; i++) {
                var x = random() * width, y = random() * height, near = random(), shine = 0.35 + 0.65 * near * near;
                if (item.kind === "rain") drop(sheet, x, y, (14 + near * 34) * unit, shine);
                else dot(sheet, x, y, (item.kind === "stars" ? 0.55 + 1 * near * near * near : item.kind === "snow" ? 0.8 + 1.7 * near : 0.6 + 1.1 * near) * unit, shine);
            }
            return pngMask(width, height, item.color, sheet.dots);
        });
    }
    function drop(sheet, x, y, long, shine) {
        sheet.paint(x - 1, y, x + 1, y + long, function (px, py) {
            var t = (py - y) / long;
            return t < 0 || t > 1 ? 0 : (1 - Math.abs(px - x)) * shine * t * (t > 0.92 ? (1 - t) / 0.08 : 1);
        }, true);
    }
    function dot(sheet, x, y, size, shine) {
        sheet.paint(x - size - 1, y - size - 1, x + size + 1, y + size + 1, function (px, py) {
            var dx = px - x, dy = py - y;
            return (size + 0.5 - Math.sqrt(dx * dx + dy * dy)) * shine;
        }, true);
    }

    /** Soft clouds that repeat from left to right and are clear at the top and the bottom. */
    function fogPicture(item) {
        return picture("fog" + item.seed + item.color, function () {
            var width = 72, height = 36, random = randoms(item.seed + 9), c = toRgb(item.color), raw = [], grids = [4, 9, 18].map(function (cells) {
                var rows = [];
                for (var r = 0; r < cells + 2; r++) { rows.push([]); for (var k = 0; k < cells; k++) rows[r].push(random()); }
                return rows;
            });
            function noise(grid, fx, fy) {
                var cells = grid[0].length, gx = fx * cells, gy = fy * (grid.length - 1.001), ix = Math.floor(gx), iy = Math.floor(gy), tx = smooth(gx - ix), ty = smooth(gy - iy);
                function at(row, k) { return grid[Math.min(row, grid.length - 1)][k % cells]; }
                var top = at(iy, ix) + (at(iy, ix + 1) - at(iy, ix)) * tx, low = at(iy + 1, ix) + (at(iy + 1, ix + 1) - at(iy + 1, ix)) * tx;
                return top + (low - top) * ty;
            }
            for (var y = 0; y < height; y++) {
                raw.push(0);
                var fy = y / (height - 1), hold = smooth(Math.min(fy, 1 - fy) * 2.6);
                for (var x = 0; x < width; x++) {
                    var cloud = noise(grids[0], x / width, fy) * 0.58 + noise(grids[1], x / width, fy) * 0.29 + noise(grids[2], x / width, fy) * 0.13;
                    raw.push(c[0], c[1], c[2], Math.round(255 * hold * smooth((cloud - 0.28) / 0.42)));
                }
            }
            return png(width, height, true, raw);
        });
    }

    function moonPicture(item) {
        return picture("moon" + item.color, function () {
            var size = 120, c = toRgb(item.color), raw = [], r = 38, spots = [[-12, -10, 11], [9, -15, 7], [13, 7, 10], [-7, 13, 8], [-20, 5, 5], [3, 0, 5]];
            for (var y = 0; y < size; y++) {
                raw.push(0);
                for (var x = 0; x < size; x++) {
                    var dx = x - 59.5, dy = y - 59.5, away = Math.sqrt(dx * dx + dy * dy), disc = clamp(r - away + 0.5, 0, 1);
                    var halo = 0.3 * Math.pow(clamp(1 - (away - r) / 21, 0, 1), 2), shade = 1 - 0.16 * smooth((dx * 0.7 + dy * 0.7) / r);
                    spots.forEach(function (spot) { shade -= 0.1 * smooth((spot[2] - Math.sqrt((dx - spot[0]) * (dx - spot[0]) + (dy - spot[1]) * (dy - spot[1]))) / 4 + 0.5); });
                    for (var i = 0; i < 3; i++) raw.push(Math.round(c[i] * (disc > 0 ? shade : 1)));
                    raw.push(Math.round(255 * Math.max(disc, halo)));
                }
            }
            return png(size, size, true, raw);
        });
    }

    function batPicture(item, wide) {
        var width = Math.min(220, wide);
        width -= width % 2;
        return picture("bats" + width + JSON.stringify(item), function () {
            var height = Math.round(width * 0.6), sheet = makeSheet(width, height), random = randoms(item.seed + 3), many = Math.round(2 + item.amount * 8);
            for (var i = 0; i < many; i++) {
                var s = width * (0.03 + 0.05 * random()), x = s + random() * (width - 2 * s), y = s + random() * (height - 2 * s), flap = 0.3 + random() * 0.5, t = s * 0.13;
                [-1, 1].forEach(function (side) {
                    sheet.stroke(x, y, x + side * s * 0.5, y - s * flap, t * 1.7, t * 1.2);
                    sheet.stroke(x + side * s * 0.5, y - s * flap, x + side * s, y - s * flap * 0.3, t * 1.2, 0.2);
                    sheet.stroke(x + side * s * 0.45, y - s * flap * 0.7, x + side * s * 0.55, y + s * 0.02, t, 0.2);
                });
                sheet.stroke(x, y - s * 0.1, x, y + s * 0.2, t * 1.6, t * 0.6);
            }
            return pngMask(width, height, item.color, sheet.dots);
        });
    }

    /** Clear at the top, `strongest` of `color` after the first `fade` of the height. */
    function fadeStrip(color, fade, strongest) {
        return picture(["strip", color, fade, strongest].join(), function () {
            var c = toRgb(color), raw = [], rows = 48;
            for (var y = 0; y < rows; y++) raw.push(0, c[0], c[1], c[2], Math.round(255 * strongest * (fade > 0 ? smooth((y + 0.5) / rows / fade) : 1)));
            return png(1, rows, true, raw);
        });
    }

    // ---- Readable text ----

    /** How much of the ground color lies over a background in a chat. Other places start from this and add more. */
    function dimFor(back, view, wish) {
        var least = leastDim(back, view), own = back.dim === undefined ? back.type === "scene" ? 0.15 : 0.6 : back.dim;
        return clamp(Math.max(least, wish || own), 0, 0.95);
    }
    /** For a scene every color is known, so text always stays readable. A picture could be anything: see the page. */
    function leastDim(back, view) {
        if (back.type !== "scene") return 0.35;
        return picture("least" + JSON.stringify(back) + view.ground + view.text, function () {
            var parts = sceneParts(back), spots = [], worst = 0;
            for (var y = 0; y <= 12; y++) for (var x = 0; x <= 6; x++) spots.push(toHex(scenePixel(parts[0], parts[1], x / 6, y / 12)));
            back.layers.forEach(function (item) {
                var part = LAYERS[item.kind][4] * item.opacity;
                // Land hides what is behind it. Light things lie on top of it.
                spots = spots.concat(spots.slice(0, 91).map(function (spot) { return over(spot, item.color, part); }));
            });
            spots.forEach(function (spot) {
                while (worst < 0.95 && (contrast(view.text, over(spot, view.ground, worst)) < 5 || contrast(view.faint, over(spot, view.ground, worst)) < 3.2)) worst += 0.05;
            });
            return Math.min(0.95, worst);
        });
    }
    /** Lists and Settings have small quiet text, so they get more than a chat. */
    function dimIn(place, dim) { return place === "settings" ? 1 - (1 - dim) * 0.62 : place === "list" ? 1 - (1 - dim) * 0.58 : dim; }

    // ---- Movement ----

    /** One clock per moving thing, shared by every place that shows it: the bar in Settings stays in step with the page. */
    var clocks = {}, watching = null, watchers = 0, awake = true;
    function clockFor(key, seconds) {
        if (!clocks[key]) clocks[key] = { value: new (Native().Animated.Value)(0), ms: Math.round(seconds * 1000), users: 0, run: null };
        return clocks[key];
    }
    function canMove() { var motion = Native().Animated; return !!motion && !!motion.Value && !!motion.View && typeof motion.loop === "function"; }
    function motionOn() { return backgroundsEnabled() && running && awake && store.moveBackground !== false && canMove() && !calm(); }
    function runClocks() {
        var go = motionOn(), motion = Native().Animated;
        Object.keys(clocks).forEach(function (key) {
            var clock = clocks[key], wanted = go && clock.users > 0;
            attempt("Background movement", function () {
                if (wanted && !clock.run) {
                    clock.value.setValue(0);
                    var easing = Native().Easing;
                    // `isInteraction: false`, or Discord would wait for it to end before it does other work.
                    clock.run = motion.loop(motion.timing(clock.value, { toValue: 1, duration: clock.ms, easing: easing && easing.linear || function (t) { return t; }, useNativeDriver: true, isInteraction: false }));
                    clock.run.start();
                } else if (!wanted && clock.run) {
                    var run = clock.run;
                    clock.run = null;
                    run.stop();
                }
            });
        });
    }
    function stopClocks() {
        Object.keys(clocks).forEach(function (key) { clocks[key].users = 0; });
        runClocks();
        clocks = {};
        pictures = {};
        pictureCount = 0;
        backFailed = {};
    }
    /** Listens for the app going to the background and for Reduce Motion, only while something moves. */
    function watchMotion() {
        if (++watchers > 1) return;
        var state = Native().AppState, setting = calmStore, listener = null;
        function again() { runClocks(); dockChanged(); }
        awake = !state || state.currentState !== "background";
        attempt("App state", function () {
            if (state && typeof state.addEventListener === "function") listener = state.addEventListener("change", function (next) { awake = next === "active"; again(); });
        });
        attempt("Reduce Motion", function () { if (setting && typeof setting.addChangeListener === "function") setting.addChangeListener(again); });
        watching = function () {
            awake = true;
            attempt("App state", function () { if (listener) listener.remove(); });
            attempt("Reduce Motion", function () { if (setting && typeof setting.removeChangeListener === "function") setting.removeChangeListener(again); });
        };
    }
    function unwatchMotion() {
        if (--watchers > 0) return;
        watchers = 0;
        if (watching) watching();
        watching = null;
    }

    // ---- Showing ----

    /** Key of a background that could not be shown -> why. The wallpaper of the preset takes its place. */
    var backFailed = {};
    function backKey(back) { return back.url || back.file || JSON.stringify(back); }
    function backFails(back, why) {
        if (backFailed[backKey(back)]) return;
        backFailed[backKey(back)] = why;
        note("Background", why);
        dockChanged();
    }

    function fileUri(file) {
        if (/^file:/.test(file)) return file;
        var module = byPath(FILES.fileModule), info = module && module.default && module.default.getConstants();
        if (!info || !info.DocumentsDirPath) throw new Error("The folder with your files was not found");
        return "file://" + encodeURI(info.DocumentsDirPath) + "/" + file;
    }

    /** The chosen background for one place: "chat", "list" or "settings". */
    function backdrop(place, more) {
        var view = shown();
        return h(Boundary, { key: "dewglass-back", onFail: function (error) { backFails(view.back, describe(error)); }, fallback: presetPicture(view) }, h(Backdrop, Object.assign({ back: view.back, place: place }, more)));
    }
    function presetPicture(view, key) {
        return h(Native().Image, { key: key || "wall", source: { uri: wallpaper(view.wall) }, resizeMode: "stretch", fadeDuration: 0, accessible: false, style: fillStyle({ width: "100%", height: "100%" }) });
    }
    function still(key, uri, style) {
        return h(Native().Image, { key: key, source: { uri: uri }, resizeMode: "stretch", fadeDuration: 0, accessible: false, style: Object.assign({ position: "absolute" }, style) });
    }

    /**
     * A background with the shade that keeps text readable. `box` is its size when that is not the screen, `top` how far
     * above its place it starts, `still` holds it.
     */
    function Backdrop(props) {
        var React = ReactLib(), RN = Native(), back = props.back, view = props.view || shown() || buildLook(), place = props.place;
        useDockUpdates();
        var focused = askHook(navigationParts().focus) !== false;
        var size = props.box || screenSize(), small = !!props.box && size.width < 260;
        // A second film or GIF next to the one in the chat would cost battery, so other places show it still or not at all.
        var film = back.type === "gif" || back.type === "video", here = place === "chat" || place === "preview";
        var playing = moves(back) && focused && !props.still && (!film || here) && motionOn();
        var failed = !!backFailed[backKey(back)], used = [];
        var layers = back.type === "scene" ? back.layers.map(function (item, i) { return drawLayer(item, i, size, small, function (name, seconds) {
            var clock = clockFor(JSON.stringify(item) + name, seconds);
            used.push(clock);
            return clock.value;
        }); }) : null;
        React.useEffect(function () {
            if (!playing) return undefined;
            var mine = used;
            mine.forEach(function (clock) { clock.users++; });
            watchMotion();
            runClocks();
            return function () {
                mine.forEach(function (clock) { clock.users = Math.max(0, clock.users - 1); });
                runClocks();
                unwatchMotion();
            };
        }, [playing, backKey(back)]);
        var whole = fillStyle({ width: "100%", height: "100%" });
        return h(RN.View, { pointerEvents: "none", accessibilityElementsHidden: true, style: { position: "absolute", top: -(props.top || 0), left: 0, width: "100%", height: size.height, overflow: "hidden", backgroundColor: view.ground } },
            back.type === "scene" ? still("base", sceneBase(back, small), { top: 0, left: 0, width: "100%", height: "100%" }) : presetPicture(view),
            failed ? null : layers || drawMedia(back, playing, here, whole),
            h(RN.View, { key: "dim", style: fillStyle({ backgroundColor: alpha(view.ground, dimIn(place, dimFor(back, view, props.dim === undefined ? store.dim : props.dim))) }) }));
    }

    function drawMedia(back, playing, here, style) {
        var uri = back.file ? fileUri(back.file) : back.url;
        function broken() { backFails(back, "could not be loaded. Is the link still right, and are you online?"); }
        if (back.type === "video") {
            var found = here && byPath(FILES.video), Film = found && found.VideoComponent;
            if (here && !Film) throw new Error("this Discord version has no video part Dewglass knows");
            return here ? h(Film, { key: "video", source: { uri: uri }, style: style, resizeMode: "cover", muted: true, paused: !playing, disableFocus: true, mixWithOthers: "mix", preventsDisplaySleepDuringVideoPlayback: false, onError: broken }) : null;
        }
        var fast = attempt("Picture part", function () { return byPath(FILES.fastImage); }), Fast = fast && fast.default;
        if (Fast) return h(Fast, { key: "picture", source: { uri: uri }, style: style, resizeMode: "cover", fadeDuration: 0, accessible: false, enableAnimation: back.type === "gif", paused: !playing, onError: broken });
        // Without Discord's own part a GIF could not be held still, so it is not shown at all.
        if (back.type === "gif") throw new Error("this Discord version cannot hold a moving picture still");
        return h(Native().Image, { key: "picture", source: { uri: uri }, style: style, resizeMode: "cover", fadeDuration: 0, accessible: false, onError: broken });
    }

    function drawLayer(item, i, size, small, clock) {
        var RN = Native(), wide = small ? 150 : 360, key = "layer" + i, W = size.width, H = size.height, live = canMove() && item.speed > 0;
        var Mover = live ? RN.Animated.View : RN.View;
        if (item.kind === "moon") {
            // The disc is 76 of the 120 points of its picture. The rest is its halo.
            var full = item.size * W * 120 / 76;
            return still(key, moonPicture(item), { width: full, height: full, left: item.x * W - full / 2, top: item.y * H - full / 2, opacity: item.opacity });
        }
        if (item.kind === "bats") return still(key, batPicture(item, wide), { width: item.size * W, height: item.size * W * 0.6, left: (item.x - item.size / 2) * W, top: item.y * H - item.size * W * 0.3, opacity: item.opacity });
        if (item.kind === "fog") {
            var fog = fogPicture(item);
            return h(RN.View, { key: key, style: { position: "absolute", left: 0, right: 0, top: (item.y - item.height / 2) * H, height: item.height * H, opacity: item.opacity } }, [0, 1].map(function (n) {
                var tile = W * (n ? 2.6 : 1.8), way = live ? clock("fog" + n, ROUND.fog[n] / item.speed).interpolate({ inputRange: [0, 1], outputRange: n ? [-tile, 0] : [0, -tile] }) : -tile * 0.4;
                return h(Mover, { key: "f" + n, style: { position: "absolute", top: n ? "12%" : 0, height: "88%", left: 0, width: tile * 2, opacity: n ? 0.7 : 0.8, transform: [{ translateX: way }] } },
                    still("a", fog, { left: 0, top: 0, width: tile, height: "100%" }), still("b", fog, { left: tile, top: 0, width: tile, height: "100%" }));
            }));
        }
        if (item.kind === "stars") {
            var sky = item.height * H;
            return h(RN.View, { key: key, style: { position: "absolute", left: 0, right: 0, top: 0, height: sky, overflow: "hidden", opacity: item.opacity } }, [0, 1].map(function (n) {
                var shine = live ? clock("stars" + n, ROUND.stars[n] / item.speed).interpolate({ inputRange: [0, 0.5, 1], outputRange: n ? [0.95, 0.35, 0.95] : [0.4, 1, 0.4] }) : 0.8;
                return h(Mover, { key: "s" + n, style: fillStyle({ opacity: shine }) },
                    still("a", dotPicture(Object.assign({}, item, { seed: item.seed + n * 50, amount: item.amount / 2 }), wide), { left: 0, top: 0, width: W, height: 2 * W }));
            }));
        }
        if (item.kind === "rain" || item.kind === "snow" || item.kind === "embers") {
            var drops = dotPicture(item, wide), tall = 2.6 * W, copies = Math.ceil(H * 1.2 / tall) + 1, rain = item.kind === "rain";
            // The far copy is the same picture, mirrored, smaller in strength and slower.
            return h(RN.View, { key: key, style: { position: "absolute", left: "-15%", width: "130%", top: "-10%", height: "120%", opacity: item.opacity, transform: rain ? [{ rotate: "9deg" }] : [] } }, [0, 1].map(function (n) {
                var range = item.kind === "embers" ? [0, -tall] : [-tall, 0], images = [];
                for (var k = 0; k < copies; k++) images.push(still("i" + k, drops, { left: 0, top: k * tall, width: W * 1.3, height: tall, transform: [{ scaleX: n ? -1 : 1 }] }));
                return h(Mover, { key: "d" + n, style: { position: "absolute", left: 0, top: 0, width: W * 1.3, height: copies * tall, opacity: n ? 0.5 : 1, transform: [{ translateY: live ? clock("move" + n, ROUND[item.kind][n] / item.speed).interpolate({ inputRange: [0, 1], outputRange: range }) : n ? -tall * 0.4 : -tall * 0.1 }] } }, images);
            }));
        }
        return still(key, landPicture(item, wide), { left: 0, bottom: 0, width: "100%", height: item.height * H, opacity: item.opacity });
    }

    // ---- Your own files ----

    function pickerParts() {
        var picker = attempt("Photo picker", function () { return byPath(FILES.imagePicker); }), copier = attempt("File copy", function () { return metro.findByProps("keepLocalCopy", "pick"); });
        picker = picker && picker.default;
        return picker && typeof picker.launchImageLibraryAsync === "function" && copier && typeof copier.keepLocalCopy === "function" ? { open: picker, copy: copier } : null;
    }
    /**
     * Opens the photo picker of iOS and keeps a copy of what was picked in the app's own folder. The original stays where
     * it is and nothing is uploaded. `done` gets a background, or null and a reason (empty when the person cancelled).
     */
    function pickMedia(film, done) {
        var parts = pickerParts(), ended = false;
        function end(back, why) { if (!ended) { ended = true; done(back, why || ""); } }
        if (!parts) return end(null, "This Discord version has no photo picker Dewglass knows. Use a link instead.");
        try {
            Promise.resolve(parts.open.launchImageLibraryAsync({ mediaType: film ? "video" : "photo", selectionLimit: 1 })).then(function (result) {
                var asset = result && !result.didCancel && result.assets && result.assets[0];
                if (result && result.errorCode) throw new Error(String(result.errorCode));
                if (!asset || !asset.uri) return end(null);
                if (asset.fileSize > (film ? 80 : 30) * 1048576) return end(null, "This file is too large. " + (film ? "80" : "30") + " MB is the most, or Discord gets slow.");
                var name = String(asset.fileName || asset.uri.split("/").pop() || "background").replace(/[^\w.-]+/g, "_").slice(-60);
                var moving = /gif|webp/i.test(String(asset.type || "")) || /\.(gif|webp)$/i.test(name);
                return Promise.resolve(parts.copy.keepLocalCopy({ files: [{ uri: asset.uri, fileName: name }], destination: "documentDirectory" })).then(function (copies) {
                    var copy = copies && copies[0];
                    if (!copy || copy.status !== "success" || !copy.localUri) throw new Error("the copy was not saved");
                    // iOS moves the app's folder with updates, so only the part after Documents is remembered.
                    var file = String(copy.localUri), cut = file.indexOf("/Documents/");
                    if (cut !== -1) file = file.slice(cut + 11);
                    end({ name: film ? "My video" : "My picture", author: "", type: film ? "video" : moving ? "gif" : "image", file: file });
                });
            }).then(undefined, function (error) {
                note("Photo picker", error);
                end(null, "This file could not be used. Try another one.");
            });
        } catch (e) {
            note("Photo picker", e);
            end(null, "The photo picker could not open.");
        }
    }
    /** Deletes a saved copy when no background uses it any more. */
    function forgetFile(file) {
        var used = store.myBackgrounds.some(function (entry) { return entry.back.file === file; }) || store.background && store.background.file === file;
        if (!file || used || /^file:/.test(file) || file.indexOf("..") !== -1) return;
        attempt("Delete file", function () {
            var gone = byPath(FILES.fileTools).removeFile("documents", decodeURIComponent(file));
            if (gone && gone.then) gone.then(undefined, function () { });
        });
    }

    // ---- Your list ----

    function useBackground(back) {
        store.background = back ? copyOf(back) : null;
        store.dim = 0;
        if (back) delete backFailed[backKey(back)];
        settingsChanged();
    }
    function myBackgrounds() {
        return store.myBackgrounds.map(function (entry) {
            try { return { id: String(entry.id), back: cleanBackground(copyOf(entry.back), entry.back.file) }; } catch (e) { return null; }
        }).filter(Boolean);
    }
    function sameBack(a, b) { return !!a && !!b && JSON.stringify(a) === JSON.stringify(b); }
    /** Saves under `id`, or as a new one. When the old version is in use, the new one takes its place at once. */
    function keepBackground(back, id) {
        var list = store.myBackgrounds.slice(), at = -1, before = null;
        list.forEach(function (entry, i) { if (entry.id === id) at = i; });
        if (at === -1 && list.length >= MAX_MINE) throw new Error("You have " + MAX_MINE + " backgrounds. Delete one first.");
        if (at === -1) list.unshift({ id: id = "b" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e6), back: copyOf(back) });
        else {
            before = copyOf(list[at].back);
            list[at] = { id: id, back: copyOf(back) };
        }
        store.myBackgrounds = list;
        if (before && sameBack(chosenBackground(), cleanBackground(before, before.file))) useBackground(back);
        return id;
    }
    function dropBackground(id) {
        var gone = store.myBackgrounds.filter(function (entry) { return entry.id === id; })[0];
        store.myBackgrounds = store.myBackgrounds.filter(function (entry) { return entry.id !== id; });
        if (gone) forgetFile(gone.back.file);
    }

    // ---- The community list ----

    /** Reads the list when its page is open. A plain request to GitHub without anything about you or your account in it. */
    function loadCommunity(done) {
        var at = 0;
        function next() {
            var url = COMMUNITY[at++];
            if (!url) return done(null);
            var utils = vendetta.utils, ask = utils && typeof utils.safeFetch === "function" ? utils.safeFetch : fetch;
            Promise.resolve(ask(url)).then(function (answer) {
                if (!answer || !answer.ok) return next();
                return answer.text().then(function (text) {
                    var list = readCommunity(text);
                    done(list);
                });
            }).then(undefined, next);
        }
        try { next(); } catch (e) { done(null); }
    }
    /** Every entry goes through the same check as your own code. One bad entry never hides the others. */
    function readCommunity(text) {
        if (text.length > 400000) throw new Error("The list is too long");
        var data = JSON.parse(text), list = data && data.backgrounds;
        if (!Array.isArray(list)) throw new Error("Not a list");
        return list.slice(0, 200).map(function (entry) {
            try { return cleanBackground(entry); } catch (e) { return null; }
        }).filter(Boolean);
    }
    /** Opens GitHub with the text filled in. The person reads it there and sends it, or not. The plugin sends nothing. */
    function shareBackground(back) {
        var code = codeOf(back), title = "Community background: " + back.name, intro = "I made this background for Dewglass and I am allowed to share everything in it.\n\n";
        var body = intro + "```json\n" + code + "\n```\n", address = REPO + "/issues/new?title=" + encodeURIComponent(title) + "&body=";
        attempt("Copy", function () { metro.common.clipboard.setString(code); });
        if (address.length + encodeURIComponent(body).length > 7000) body = intro + "Paste your code here. It is already copied.\n";
        try {
            metro.common.url.openURL(address + encodeURIComponent(body));
            toast("Code copied. Send it on the GitHub page.");
        } catch (e) {
            note("Share", e);
            toast("GitHub could not open. The code is copied.");
        }
    }

    // ---- The row in Discord's Settings ----

    var PIN = "DEWGLASS_BACKGROUNDS", PAGE_ROUTE = "VendettaCustomPage", pinnedIn = null;
    /**
     * Distra collects rows of plugins in "Plugin Settings": a plugin adds its key to the Distra section (see keepPluginRowsApart
     * in Distra's src/ui/settings). Without that section, that route or that navigator nothing is added.
     */
    function pinRow(sections) {
        var home = Array.isArray(sections) && sections.filter(function (section) { return section && section.label === "Distra" && Array.isArray(section.settings); })[0];
        if (!home || sections.some(function (section) { return section && Array.isArray(section.settings) && section.settings.indexOf(PIN) !== -1; })) return false;
        var holder = metro.findByProps("SETTING_RENDERER_CONFIG"), rows = holder && holder.SETTING_RENDERER_CONFIG, root = metro.findByProps("getRootNavigationRef");
        if (!rows || !rows[PAGE_ROUTE] || !root || typeof root.getRootNavigationRef !== "function") return false;
        var icon = attempt("Settings icon", function () { return byPath("design/components/Icon/native/redesign/generated/ImageIcon.tsx"); });
        function title() { return "Community Backgrounds"; }
        rows[PIN] = {
            type: "pressable", title: title, useTitle: title, withArrow: true, usePredicate: function () { return pinnedIn !== null; }, IconComponent: icon && icon.ImageIcon || undefined,
            onPress: function () { attempt("Community Backgrounds", function () { root.getRootNavigationRef().navigate(PAGE_ROUTE, { title: title(), render: BackgroundsPage }); }); }
        };
        pinnedIn = rows;
        home.settings = home.settings.concat(PIN);
        return true;
    }
    function dropPinnedRow() {
        // An open Settings screen can still hold the key, so the row stays behind, hidden and without a tap.
        if (pinnedIn && pinnedIn[PIN]) pinnedIn[PIN].onPress = function () { };
        pinnedIn = null;
    }
    function BackgroundsPage() { return h(Settings, { only: "backgrounds" }); }

    // ---- The page ----

    var LINKS = {
        image: { name: "My picture", type: "image", url: "https://example.com/picture.jpg", dim: 0.6 },
        gif: { name: "My moving picture", type: "gif", url: "https://example.com/picture.gif", dim: 0.6 },
        video: { name: "My video", type: "video", url: "https://example.com/video.mp4", dim: 0.6 }
    };

    /** A small picture of a background. They are drawn one after the other, so opening the page does not hang. */
    function Thumb(props) {
        var React = ReactLib(), RN = Native(), back = props.back, ready = React.useState(!props.wait), asked = React.useState(false);
        React.useEffect(function () {
            if (!props.wait) return undefined;
            var timer = setTimeout(function () { ready[1](true); }, props.wait);
            return function () { clearTimeout(timer); };
        }, []);
        var frame = { width: props.box.width, height: props.box.height, borderRadius: RADIUS.control, overflow: "hidden", backgroundColor: back.type === "scene" ? back.colors[0] : props.view.surface };
        // Someone else's link is only opened when you ask for it: the site it is on can see your internet address.
        if (props.ask && back.url && !asked[0]) {
            return h(RN.TouchableOpacity, { onPress: function () { asked[1](true); }, accessibilityRole: "button", accessibilityLabel: "Show " + back.name + " from " + hostOf(back.url), style: Object.assign(frame, { alignItems: "center", justifyContent: "center", padding: 8 }) },
                h(RN.Text, { key: "show", style: { color: props.view.text, fontSize: 14, fontWeight: "600", textAlign: "center" } }, "Tap to show"),
                h(RN.Text, { key: "host", style: { color: props.view.faint, fontSize: 12, textAlign: "center", marginTop: 4 } }, "Loads from " + hostOf(back.url)));
        }
        return h(RN.View, { accessible: true, accessibilityRole: "image", accessibilityLabel: "Preview of " + back.name, style: frame },
            ready[0] ? h(Boundary || (Boundary = makeBoundary()), { key: "picture", fallback: presetPicture(props.view) }, h(Backdrop, { back: back, view: props.view, place: "preview", box: props.box, still: !props.moving, dim: props.dim })) : null,
            ready[0] ? props.children : null);
    }

    function Backgrounds(props) {
        var React = ReactLib(), RN = Native(), kit = props.kit, view = kit.view;
        var tab = React.useState("community"), found = React.useState(undefined), editing = React.useState(null), sure = React.useState(null), message = React.useState(""), help = React.useState(false);
        var redraw = React.useReducer(function (n) { return n + 1; }, 0)[1], open = React.useRef(true);
        useDockUpdates();
        function load() { found[1](undefined); loadCommunity(function (list) { if (open.current) found[1](list); }); }
        React.useEffect(function () { open.current = true; load(); return function () { open.current = false; }; }, []);
        var current = chosenBackground(), mine = myBackgrounds();
        var size = screenSize(), wide = Math.min(size.width, 560) - 32, half = { width: Math.floor((wide - 12) / 2), height: Math.floor((wide - 12) / 2 * 1.35) };

        function say(text) { message[1](text || ""); }
        function use(back) {
            useBackground(back);
            say("");
            sure[1](null);
            redraw();
            toast(running ? back ? back.name + " is on" : "Back to the wallpaper of your preset" : "Saved. It shows when Dewglass is on.");
        }
        function button(key, title, onPress, strong, label) {
            return h(RN.TouchableOpacity, {
                key: key, onPress: onPress, accessibilityRole: "button", accessibilityLabel: label || title,
                style: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: strong ? view.button : alpha(kit.faint, 0.16) }
            }, h(RN.Text, { style: { color: strong ? "#ffffff" : kit.text, fontSize: 14, fontWeight: "600", textAlign: "center" } }, title));
        }
        function info(back) { return (back.author ? "By " + back.author + ". " : "") + kindText(back); }
        function words(back) {
            return h(RN.View, { key: "words", style: { gap: 2 } },
                h(RN.Text, { key: "name", numberOfLines: 2, style: { color: kit.text, fontSize: 15, fontWeight: "600" } }, back.name),
                h(RN.Text, { key: "info", numberOfLines: 2, style: { color: kit.faint, fontSize: 13, lineHeight: 18 } }, info(back)));
        }
        function tile(key, back, i, ask, actions) {
            return h(RN.View, { key: key, style: { width: half.width, gap: 8 } },
                h(Thumb, { key: "thumb", back: back, view: view, box: half, wait: 40 + i * 45, ask: ask, dim: 0.0001 }), words(back), actions);
        }
        function grid(key, tiles) { return h(RN.View, { key: key, style: { flexDirection: "row", flexWrap: "wrap", gap: 12, rowGap: 24 } }, tiles); }
        function isOn(back) { return sameBack(current, back); }
        function applyButton(back) { return button("use", isOn(back) ? "In use" : "Apply", function () { use(back); }, !isOn(back), (isOn(back) ? "In use: " : "Apply ") + back.name); }
        function save(back, id, then) {
            try {
                then(keepBackground(back, id));
            } catch (e) { say(describe(e)); }
        }
        function pick(film) {
            say(film ? "Choose a video..." : "Choose a picture...");
            pickMedia(film, function (back, why) {
                if (!open.current) { if (back) attempt("My background", function () { keepBackground(back); }); return; }
                say(why);
                if (back) save(back, undefined, function () { tab[1]("mine"); use(back); });
            });
        }
        function edit(back, id) { say(""); editing[1]({ text: codeOf(back), id: id, file: back.file }); }

        if (editing[0]) {
            return h(Editor, { key: "editor", kit: kit, button: button, start: editing[0], onClose: function (saved) { editing[1](null); if (saved) tab[1]("mine"); redraw(); } });
        }

        var failed = current && backFailed[backKey(current)], dim = current ? dimFor(current, view, store.dim) : 0;
        var body = [
            props.onClose ? kit.group("top", undefined, [kit.row("close", "Back to Dewglass settings", undefined, props.onClose)]) : null,
            h(RN.View, { key: "now", style: { gap: 12 } },
                kit.heading("now", "Current background"),
                current ? h(Thumb, { key: "thumb" + JSON.stringify(current), back: current, view: view, box: { width: wide, height: 220 }, moving: true, dim: store.dim },
                    h(RN.View, { key: "sample", style: { position: "absolute", left: 16, right: 16, bottom: 16, gap: 2 } },
                        h(RN.Text, { key: "a", style: { color: view.text, fontSize: 16, fontWeight: "600" } }, current.name),
                        h(RN.Text, { key: "b", style: { color: view.text, fontSize: 15 } }, "This is how a message looks on it."),
                        h(RN.Text, { key: "c", style: { color: view.faint, fontSize: 13 } }, info(current)))) : null,
                current ? null : kit.hint("none", "The wallpaper of your preset, " + preset().title + "."),
                failed ? h(RN.Text, { key: "failed", accessibilityLiveRegion: "polite", style: { color: kit.text, fontSize: 15, lineHeight: 21 } }, "This background " + failed + " Your preset's wallpaper is shown instead.") : null,
                current ? button("off", "Use the wallpaper of my preset", function () { use(null); }) : null),
            current ? kit.choices("dim", "Dim the background", [[0, "Automatic"], [0.4, "40%"], [0.55, "55%"], [0.7, "70%"], [0.85, "85%"]].map(function (value) {
                return kit.chip("d" + value[0], value[1], store.dim === value[0], function () { store.dim = value[0]; settingsChanged(); redraw(); });
            }), kit.hint("dimhint", "Now " + Math.round(dim * 100) + "%. " + (current.type === "scene" ? "It never goes below what text needs to stay readable." : "Dewglass cannot see how bright a picture or video is. Choose more if text is hard to read."))) : null,
            kit.group("motion", undefined, [kit.toggle("move", "Moving backgrounds", calm() ? "Reduce Motion is on, so backgrounds stay still" : "Off shows them as a still picture and saves battery", store.moveBackground !== false, function (value) { store.moveBackground = value; settingsChanged(); redraw(); })]),
            h(RN.View, { key: "tabs", style: { flexDirection: "row", flexWrap: "wrap", gap: 8 } }, [["community", "Community"], ["mine", "My backgrounds"], ["create", "Create"]].map(function (item) {
                return kit.chip(item[0], item[1], tab[0] === item[0], function () { say(""); sure[1](null); tab[1](item[0]); });
            })),
            message[0] ? h(RN.Text, { key: "message", accessibilityLiveRegion: "polite", style: { color: kit.text, fontSize: 15, lineHeight: 21 } }, message[0]) : null
        ];
        if (tab[0] === "community") {
            var list = found[0];
            body.push(kit.heading("starters", "Made for Dewglass"), grid("grid", STARTERS.map(function (raw, i) {
                var back = cleanBackground(Object.assign({ author: "Dewglass" }, copyOf(raw)));
                return tile(back.name, back, i, false, applyButton(back));
            })), kit.heading("people", "From the community"),
                list && list.length ? grid("others", list.map(function (back, i) {
                    return tile("c" + i + back.name, back, STARTERS.length + i, true, h(RN.View, { key: "actions", style: { gap: 8 } }, applyButton(back), button("keep", "Save a copy", function () { save(back, undefined, function () { toast("Saved in My backgrounds"); redraw(); }); }, false, "Save a copy of " + back.name)));
                })) : h(RN.View, { key: "empty", style: { gap: 12 } }, kit.hint("state", list === undefined ? "Loading the list..." : list ? "Nothing here yet. Make one under Create and share it from My backgrounds." : "The list could not be loaded. Everything above works without it."),
                    list === null ? button("again", "Try again", load) : null),
                kit.hint("rules", "Each background is looked at before it gets on this list. The list comes from GitHub, and pictures and videos from the site named on them. Those sites can see your internet address, like any website. Nothing goes to Discord."));
        }
        if (tab[0] === "mine") {
            body.push(mine.length ? grid("mine", mine.map(function (entry, i) {
                var back = entry.back;
                return tile(entry.id, back, i, false, h(RN.View, { key: "actions", style: { gap: 8 } }, applyButton(back),
                    button("edit", "Edit", function () { edit(back, entry.id); }, false, "Edit " + back.name),
                    button("copy", "Duplicate", function () { save(Object.assign({}, back, { name: back.name.slice(0, 35) + " copy" }), undefined, redraw); }, false, "Duplicate " + back.name),
                    back.file ? null : button("share", "Share", function () { shareBackground(back); }, false, "Share " + back.name),
                    button("delete", sure[0] === entry.id ? "Tap again to delete" : "Delete", function () {
                        if (sure[0] !== entry.id) return sure[1](entry.id);
                        if (isOn(back)) use(null);
                        dropBackground(entry.id);
                        sure[1](null);
                        redraw();
                    }, false, (sure[0] === entry.id ? "Tap again to delete " : "Delete ") + back.name)));
            })) : kit.hint("nomine", "Nothing here yet. Open Create to make one, or save a copy from the community."),
                kit.hint("sharing", "Share copies the code and opens GitHub, where you send it yourself with your own GitHub account. Everyone can see what you send there. Pictures and videos from your phone stay on your phone and cannot be shared. Put them on a website and use a link for that."));
        }
        if (tab[0] === "create") {
            var picks = !!pickerParts();
            body.push(kit.group("files", "From your phone", picks ? [
                kit.row("photo", "Choose a picture", "Also a GIF. A copy stays on your phone, nothing is uploaded.", function () { pick(false); }, true),
                kit.row("film", "Choose a video", "Plays without sound, over and over, in chats only. Lists and Settings show your preset.", function () { pick(true); }, true)
            ] : [kit.row("nopicker", "Not available", "This Discord version has no photo picker Dewglass knows. Links work.")]),
                kit.group("code", "With code", [
                    kit.row("scene", "Start with a scene", "Colors, lights and layers like rain and fog", function () { edit(Object.assign({ author: "" }, copyOf(STARTERS[0]), { name: "My rain" })); }, true),
                    kit.row("image", "Picture from a link", undefined, function () { edit(LINKS.image); }, true),
                    kit.row("gif", "Moving picture from a link", "GIF or WebP", function () { edit(LINKS.gif); }, true),
                    kit.row("video", "Video from a link", "MP4, M4V or MOV", function () { edit(LINKS.video); }, true)
                ]),
                kit.choices("copy", "Or change a finished one", STARTERS.map(function (raw) { return kit.chip(raw.name, raw.name, false, function () { edit(Object.assign({ author: "" }, copyOf(raw), { name: "My " + raw.name })); }); })),
                button("help", help[0] ? "Hide the guide" : "How the code works", function () { help[1](!help[0]); }), help[0] ? h(Guide, { key: "guide", kit: kit }) : null);
        }
        return h(RN.ScrollView, { style: { flex: 1 }, contentContainerStyle: { padding: 16, paddingBottom: 72, gap: 24 }, keyboardShouldPersistTaps: "handled" }, body);
    }

    var GUIDE = [
        ["The parts", "\"name\" and \"colors\" are needed, the rest is optional. \"colors\" has 1 to 5 colors from the top of the screen to the bottom. \"dim\" from 0 to 0.95 is how much of the background is covered so text stays readable."],
        ["\"glow\"", "Up to 4 soft lights. \"x\" and \"y\" go from 0 (left, top) to 1 (right, bottom), \"size\" from 0.05 to 1, \"strength\" from 0 to 1, and each has a \"color\"."],
        ["\"layers\"", "Up to " + MAX_LAYERS + ", from back to front, at most " + MAX_MOVING + " of them moving. Every layer has a \"kind\" and can have a \"color\" and an \"opacity\"."],
        ["Links", "\"type\" is image, gif or video and \"url\" is a link that starts with https://. Discord's own links stop working after a while and are refused."],
        ["Only pictures, no programs", "This is text that describes a picture. It is never run as code, so a background from someone else cannot read or change anything in Discord."]
    ];
    function Guide(props) {
        var kit = props.kit, View = Native().View;
        return h(View, { style: { gap: 16 } }, GUIDE.map(function (part) { return h(View, { key: part[0], style: { gap: 4 } }, kit.heading("t", part[0]), kit.hint("d", part[1])); }).concat(
            h(View, { key: "kinds", style: { gap: 4 } }, kit.heading("t", "Kinds of layers"), Object.keys(LAYERS).map(function (kind) {
                return kit.hint(kind, kind + (LAYERS[kind][2] ? " (moves)" : "") + ": " + LAYERS[kind][0].map(function (name) { return name + " " + NUMBERS[name][0] + " to " + NUMBERS[name][1]; }).join(", "));
            }))));
    }

    /** Text below, what it looks like above. The picture follows a moment after you stop typing. */
    function Editor(props) {
        var React = ReactLib(), RN = Native(), kit = props.kit, view = kit.view, button = props.button, start = props.start;
        var text = React.useState(start.text), checked = React.useState(start.text), help = React.useState(false), trouble = React.useState(""), leave = React.useState(false), timer = React.useRef(null), last = React.useRef(null);
        React.useEffect(function () { return function () { clearTimeout(timer.current); }; }, []);
        function type(next) {
            text[1](next);
            trouble[1]("");
            leave[1](false);
            clearTimeout(timer.current);
            timer.current = setTimeout(function () { checked[1](next); }, 450);
        }
        function read(code) {
            try {
                return { back: cleanBackground(readCode(code), start.file) };
            } catch (e) { return { problem: describe(e) }; }
        }
        // The last text that worked stays visible while there is a mistake in the new one.
        var now = read(checked[0]);
        if (now.back) last.current = now.back;
        function isExample(back) { return !!back && /^https:\/\/example\.com\//.test(back.url || ""); }
        var seen = now.back || last.current, problem = trouble[0] || now.problem, sketch = isExample(seen);
        function finish(apply) {
            var result = read(text[0]);
            checked[1](text[0]);
            if (!result.back) return trouble[1](result.problem);
            if (isExample(result.back)) return trouble[1]("Put your own link behind \"url\" first.");
            try {
                keepBackground(result.back, start.id);
                if (apply) useBackground(result.back);
                toast(apply ? result.back.name + " is on" : "Saved in My backgrounds");
                props.onClose(true);
            } catch (e) { trouble[1](describe(e)); }
        }
        function paste() {
            attempt("Paste", function () { Promise.resolve(metro.common.clipboard.getString()).then(function (code) { if (code) type(String(code).slice(0, MAX_CODE + 1)); }).then(undefined, function () { toast("Could not paste"); }); });
        }
        var wide = Math.min(screenSize().width, 560) - 32;
        return h(RN.ScrollView, { style: { flex: 1 }, contentContainerStyle: { padding: 16, paddingBottom: 320, gap: 16 }, keyboardShouldPersistTaps: "handled" }, [
            h(RN.View, { key: "bar", style: { flexDirection: "row", flexWrap: "wrap", gap: 8 } },
                button("save", "Save", function () { finish(false); }, false), button("use", "Save and apply", function () { finish(true); }, true), button("paste", "Paste", paste),
                button("back", leave[0] ? "Tap again to leave without saving" : "Close", function () { if (text[0] === start.text || leave[0]) props.onClose(false); else leave[1](true); })),
            seen && !sketch ? h(Thumb, { key: "view" + JSON.stringify(seen), back: seen, view: view, box: { width: wide, height: 260 }, moving: true, dim: 0.0001 },
                h(RN.Text, { key: "sample", style: { position: "absolute", left: 16, right: 16, bottom: 16, color: view.text, fontSize: 16 } }, "This is how a message looks on it.")) : kit.hint("nothing", "The preview shows here once the code is complete" + (sketch ? " and has your own link." : ".")),
            h(RN.Text, { key: "state", accessibilityLiveRegion: "polite", style: { color: kit.text, fontSize: 15, lineHeight: 21, fontWeight: problem ? "600" : "400" } }, problem || "The code is fine."),
            seen && backFailed[backKey(seen)] ? h(RN.Text, { key: "broken", style: { color: kit.text, fontSize: 15, lineHeight: 21 } }, "The picture or video " + backFailed[backKey(seen)]) : null,
            h(RN.TextInput, {
                key: "code", value: text[0], onChangeText: type, multiline: true, scrollEnabled: false, accessibilityLabel: "Code of the background", autoCorrect: false, autoCapitalize: "none", spellCheck: false, keyboardAppearance: kit.light ? "light" : "dark", textAlignVertical: "top",
                style: { color: kit.text, fontFamily: "Menlo", fontSize: 14, lineHeight: 20, minHeight: 280, borderRadius: RADIUS.control, backgroundColor: alpha(kit.light ? "#ffffff" : view.ground, 0.7), padding: 16 }
            }),
            button("help", help[0] ? "Hide the guide" : "How the code works", function () { help[1](!help[0]); }), help[0] ? h(Guide, { key: "guide", kit: kit }) : null
        ]);
    }

    // ------------------------------------------------------------------
    // Layer 3: launch screen

    /** `enter` goes from 0 to 1 while the drop and the name settle in. */
    function LaunchArt(props) {
        var RN = Native();
        var settle = { alignItems: "center", opacity: props.enter, transform: [{ scale: props.enter.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] };
        return h(RN.View, { style: fillStyle({ alignItems: "center", justifyContent: "center", backgroundColor: look.ground }) },
            h(RN.Image, { key: "wall", source: { uri: wallpaper(look.wall) }, resizeMode: "stretch", style: fillStyle({ width: "100%", height: "100%" }) }),
            h(RN.Animated.View, { key: "mark", style: settle },
                // A drop of water: three round corners and one sharp one, turned upright.
                h(RN.View, {
                    key: "drop",
                    style: { width: 84, height: 84, borderRadius: 42, borderTopLeftRadius: 8, transform: [{ rotate: "45deg" }], overflow: "hidden", backgroundColor: look.button }
                }, h(RN.Image, { key: "light", source: { uri: sheen() }, resizeMode: "stretch", style: fillStyle({ width: "100%", height: "100%", opacity: 0.4 }) })),
                h(RN.Text, { key: "name", allowFontScaling: false, style: { marginTop: 32, fontSize: 24, fontWeight: "600", color: look.text } }, "Dewglass"))
        );
    }

    /** Wraps Discord's root. Discord is always drawn; the art only lies on top for a moment and never takes touches. */
    function LaunchRoot(props) {
        var React = ReactLib();
        var RN = Native();
        var visible = React.useState(true);
        var fade = React.useState(function () { return new RN.Animated.Value(1); })[0];
        var enter = React.useState(function () { return new RN.Animated.Value(0); })[0];
        React.useEffect(function () {
            try {
                RN.Animated.timing(enter, { toValue: 1, duration: LAUNCH_ENTER_MS, useNativeDriver: true }).start();
            } catch (e) {
                note("Launch animation", e);
                attempt("Launch animation", function () { enter.setValue(1); });
            }
            var fading = setTimeout(function () {
                attempt("Launch fade", function () {
                    RN.Animated.timing(fade, { toValue: 0, duration: LAUNCH_FADE_MS, useNativeDriver: true }).start();
                });
            }, LAUNCH_SHOW_MS);
            // Does not depend on the animation, so the screen always goes away.
            var gone = setTimeout(function () {
                if (launch.state === "showing") launch.state = "shown and closed";
                visible[1](false);
            }, LAUNCH_SHOW_MS + LAUNCH_FADE_MS + 30);
            return function () {
                clearTimeout(fading);
                clearTimeout(gone);
            };
        }, []);
        var show = visible[0] && running && store.launchScreen !== false;
        return h(React.Fragment, null,
            h(React.Fragment, { key: "discord" }, props.children),
            show ? h(Boundary, { key: "dewglass", onFail: function (error) { launch.state = "failed"; note("Launch screen", error); } },
                h(RN.Animated.View, { pointerEvents: "none", style: fillStyle({ opacity: fade, zIndex: 9999 }) }, h(LaunchArt, { enter: enter }))) : null
        );
    }

    function armLaunch() {
        launch.armed = store.launchScreen !== false && !launch.used;
        if (launch.installed || !launch.armed) return;
        attempt("Launch screen", function () {
            var registry = Native().AppRegistry;
            if (!registry || typeof registry.setWrapperComponentProvider !== "function") {
                launch.state = "not available";
                return;
            }
            // Once Discord's first screen uses the wrapper it has to keep it: a different answer later
            // (React Native asks again when a screen's props change) would restart Discord's whole UI.
            registry.setWrapperComponentProvider(function (parameters) {
                var rootTag = parameters && parameters.rootTag;
                if (launch.used) return rootTag === launch.rootTag ? LaunchRoot : null;
                if (!running || !launch.armed || Date.now() - loadedAt > LAUNCH_WINDOW_MS) return null;
                launch.used = true;
                launch.rootTag = rootTag;
                launch.state = "showing";
                return LaunchRoot;
            });
            launch.installed = true;
            launch.state = "ready";
        });
    }

    // ------------------------------------------------------------------
    // Start, stop and safe mode

    function start() {
        if (running) return;
        running = true;
        failures = {};
        errors = [];
        hooks = {};
        blurFailed = false;
        try {
            if (!Boundary) Boundary = makeBoundary();
            look = buildLook();
            BlurView = attempt("Native blur", function () {
                var found = byPath(FILES.blur);
                return found && found.default;
            }) || null;
            blurState = BlurView ? "found" : "not found, using solid surfaces";
            installHooks();
            applyTheme();
            syncStatusBar();
            dockChanged();
        } catch (e) {
            stop();
            note("Start", e);
        }
    }

    function stop() {
        running = false;
        removeHooks();
        if (backgroundsEnabled()) stopClocks();
        // The main screen goes back to Discord's own layout by itself.
        dock = { parts: null, missing: "", failed: false, shown: false, state: "off", listeners: dock.listeners };
        dockChanged();
        restoreTheme();
        syncStatusBar();
    }

    function markStable() {
        if (bootTimer !== null) clearTimeout(bootTimer);
        bootTimer = null;
        attempt("App state", function () { if (appStateListener) appStateListener.remove(); });
        appStateListener = null;
        if (store.booting !== false) store.booting = false;
    }

    /**
     * Remembers that a start is under way. If Discord dies before it counts as good, the note is still
     * there next time and the UI changes stay off.
     */
    function watchBoot() {
        var state = attempt("App state", function () { return Native().AppState; });
        function begin() {
            store.booting = true;
            if (bootTimer !== null) clearTimeout(bootTimer);
            bootTimer = setTimeout(markStable, STABLE_MS);
        }
        // iOS can start apps in the background and end them again without anything being wrong.
        var hidden = !!state && state.currentState === "background";
        if (!hidden) begin();
        attempt("App state", function () {
            if (!state || typeof state.addEventListener !== "function") return;
            appStateListener = state.addEventListener("change", function (next) {
                if (next === "background") markStable();
                else if (next === "active" && hidden) {
                    hidden = false;
                    begin();
                }
            });
        });
    }

    function defaults(reset) {
        function set(key, value, valid) { if (reset || !valid(store[key])) store[key] = value; }
        function bool(v) { return typeof v === "boolean"; }
        function text(v) { return typeof v === "string"; }
        set("enabled", !reset, bool);
        set("preset", "dew", function (v) { return Object.prototype.hasOwnProperty.call(PRESETS, v); });
        set("strength", 60, function (v) { return typeof v === "number" && v >= 0 && v <= 100; });
        set("tint", "", text);
        set("accent", "", text);
        set("blur", true, bool);
        set("launchScreen", true, bool);
        set("communityBackgrounds", false, bool);
        set("moveBackground", true, bool);
        set("dim", 0, function (v) { return typeof v === "number" && v >= 0 && v <= 0.95; });
        if (reset || !store.background || typeof store.background !== "object") store.background = null;
        // Backgrounds someone made themselves survive a reset.
        if (!Array.isArray(store.myBackgrounds)) store.myBackgrounds = [];
        set("safeMode", false, bool);
        if (reset || !store.areas || typeof store.areas !== "object") store.areas = {};
        AREAS.forEach(function (area) { if (typeof store.areas[area[0]] !== "boolean") store.areas[area[0]] = true; });
    }

    function setEnabled(value) {
        store.enabled = value;
        store.safeMode = false;
        if (value) start();
        else stop();
    }

    function resetAll() {
        markStable();
        stop();
        defaults(true);
        errors = [];
    }

    function reloadDiscord() {
        markStable();
        // Settings are written a moment after a change.
        setTimeout(function () {
            try {
                globalThis.distra.reload();
            } catch (e) {
                toast("Close and reopen Discord instead");
            }
        }, 500);
    }

    /**
     * Distra also starts plugins while Discord is already open: after installing, updating or turning them
     * on. A new launch wrapper would then restart Discord's whole UI, so it waits for the next start.
     */
    function startedWithDiscord() {
        var fresh = store.version === VERSION && store.stopped !== true;
        store.version = VERSION;
        store.stopped = false;
        return fresh;
    }

    function onLoad() {
        loadedAt = Date.now();
        defaults(false);
        var withDiscord = startedWithDiscord();
        if (store.booting === true && store.enabled) {
            store.safeMode = true;
            // A failed launch must never retry the optional native background path.
            store.communityBackgrounds = false;
            store.background = null;
        }
        store.booting = false;
        if (!store.enabled || store.safeMode) {
            restoreTheme();
            return;
        }
        watchBoot();
        start();
        if (running && withDiscord) armLaunch();
        else launch.state = "shows from the next start";
    }

    function onUnload() {
        store.stopped = true;
        markStable();
        stop();
        launch.armed = false;
    }

    // ------------------------------------------------------------------
    // Settings page

    function statusLines() {
        var lines = [
            ["Dewglass " + VERSION, store.safeMode ? "Safe mode" : running ? "On" : "Off"],
            ["Native blur", store.blur === false ? "switched off" : blurState],
            ["Colors and wallpaper", themeState],
            ["Background", !store.background ? "wallpaper of the preset" : !look || !look.back ? "chosen, not shown now" : kindText(look.back) + (backFailed[backKey(look.back)] ? ", " + backFailed[backKey(look.back)] : "")],
            ["Launch screen", store.launchScreen === false ? "switched off" : launch.state],
            ["Server icons", store.areas.dock === false ? "Discord's own list" : dock.state],
            ["Settings look", store.areas.settings === false ? "Discord's own" : settingsGlass() ? "glass" + (Object.keys(drawnBars).length ? ", top bar too" : "") : "Discord's own"]
        ];
        Object.keys(hooks).forEach(function (label) {
            var entry = hooks[label];
            var more = entry.state !== "hooked" ? "" : store.areas[entry.area] === false ? ", area off" : ", drawn " + entry.seen + " times";
            lines.push([label, entry.state + more]);
        });
        return lines;
    }

    function versionText() {
        try {
            return "Distra " + globalThis.distra.version + ", Discord " + globalThis.distra.loader.discord.version;
        } catch (e) {
            return "Unknown version";
        }
    }

    /** Row -> one of Discord's own icons. A missing one only means a row without a picture. */
    var PAGE_ICONS = {
        enabled: "MagicWandIcon", settings: "SettingsIcon", info: "CopyIcon", copy: "CopyIcon", dock: "ServerIcon", organize: "FolderIcon", colors: "PaintPaletteIcon", wallpaper: "ImageIcon",
        lists: "ListBulletsIcon", tabBar: "HomeIcon", chatInput: "KeyboardIcon", headers: "WindowTopIcon", cards: "AppsIcon", sheets: "ScreenIcon", buttons: "StarIcon", profile: "UserIcon",
        backgrounds: "ImageIcon", photo: "ImageIcon", film: "ScreenIcon", scene: "PaintPaletteIcon", image: "ImageIcon", gif: "StarIcon", video: "ScreenIcon", move: "MagicWandIcon",
        messages: "ChatIcon", blur: "EyeIcon", launch: "MobilePhoneIcon", reload: "RefreshIcon", reset: "RetryIcon"
    };
    var pageIcons = {};
    function pageIcon(key) {
        var name = PAGE_ICONS[key];
        if (!name) return undefined;
        if (!(name in pageIcons)) {
            var found = attempt("Settings icon", function () { return byPath("design/components/Icon/native/redesign/generated/" + name + ".tsx"); });
            pageIcons[name] = found && found[name] || null;
        }
        return pageIcons[name] ? iconTile(iconShade(key), h(pageIcons[name], { size: "sm", color: iconShade(key).front })) : undefined;
    }

    function Settings(props) {
        var React = ReactLib();
        var RN = Native();
        var redraw = React.useReducer(function (n) { return n + 1; }, 0)[1];
        var accentText = React.useState(store.accent || "");
        var organizing = React.useState(false), browsing = React.useState(false), only = !!props && props.only === "backgrounds";
        var ui = attempt("Settings components", function () { return metro.findByProps("TableRow", "TableRowGroup", "Stack"); });
        var switches = attempt("Settings switch", function () { return metro.findByProps("TableSwitchRow"); });
        // While Dewglass is off, this page still needs its colors for the preview.
        var view = running ? look : buildLook();
        var light = running && store.areas.colors ? view.light : attempt("Theme", function () { return metro.findByStoreName("ThemeStore").theme === "light"; });
        var text = light ? "#10192a" : "#f4f7fb", faint = light ? "#4a566a" : "#aab5c6";

        function change(action) {
            return function (value) {
                attempt("Settings", function () { action(value); });
                settingsChanged();
                redraw();
            };
        }
        // Read once per drawing: with it off, this page is as plain as before.
        var glassy = settingsGlass(), page = usePageGlass();
        function pageGlass(content) {
            if (!glassy) return content;
            return h(scope().Provider, { value: true }, h(RN.View, { style: { flex: 1 } }, settingsPicture(page.below), content));
        }
        function hint(key, body) { return h(RN.Text, { key: key, style: { color: faint, fontSize: 13, lineHeight: 18 } }, body); }
        function heading(key, body) { return h(RN.Text, { key: key, style: { color: text, fontSize: 16, fontWeight: "600" } }, body); }
        function icon(key) { return glassy ? pageIcon(key) : undefined; }
        function row(key, title, detail, onPress, opens) {
            if (ui) return h(ui.TableRow, { key: key, label: title, subLabel: detail || undefined, onPress: onPress, icon: icon(key), arrow: glassy && opens ? true : undefined });
            return h(RN.TouchableOpacity, { key: key, onPress: onPress, disabled: !onPress, style: { paddingVertical: 12 } }, heading("t", title), detail ? hint("d", detail) : null);
        }
        function group(key, title, rows) {
            return h.apply(null, [ui ? ui.TableRowGroup : RN.View, { key: key, title: title, style: !ui && glassy ? [groupStyle(), { paddingHorizontal: 16 }] : undefined }].concat(rows));
        }
        function toggle(key, title, detail, value, onChange) {
            var Switch = switches && switches.TableSwitchRow;
            if (ui && Switch) return h(Switch, { key: key, label: title, subLabel: detail, value: value, onValueChange: onChange, icon: icon(key) });
            return row(key, title + ": " + (value ? "On" : "Off"), detail, function () { onChange(!value); });
        }
        function area(id) { return AREAS.filter(function (item) { return item[0] === id; })[0]; }
        var dockArea = area("dock"), settingsArea = area("settings");
        function chip(key, title, chosen, onPress, color) {
            return h(RN.TouchableOpacity, {
                key: key, onPress: onPress, accessibilityRole: "button", accessibilityLabel: title, accessibilityState: { selected: chosen },
                style: {
                    flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1.5,
                    borderColor: chosen ? view.accent : "transparent", backgroundColor: alpha(faint, chosen ? 0.18 : 0.12)
                }
            },
                color ? h(RN.View, { key: "dot", style: { width: 16, height: 16, borderRadius: 8, backgroundColor: color } }) : null,
                // The same weight either way, so chips do not change their width when chosen.
                h(RN.Text, { key: "title", style: { color: text, fontSize: 14, fontWeight: "600" } }, title));
        }
        function choices(key, title, items, extra) {
            // On glass the colors and strengths sit in a card like the rows do.
            return h(RN.View, { key: key, style: glassy ? [groupStyle(), { gap: 12, padding: 16 }] : { gap: 12 } }, heading("title", title),
                h(RN.View, { key: "items", style: { flexDirection: "row", flexWrap: "wrap", gap: 8 } }, items), extra || null);
        }

        if (organizing[0]) {
            return pageGlass(h(Boundary || (Boundary = makeBoundary()), { key: "organizer", onFail: function (error) { note("Server organizer", error); }, fallback: group("broken", undefined, [row("sorry", "The organizer could not open", "Nothing was changed on your account")]) },
                h(Organizer, { kit: { view: view, light: light, text: text, faint: faint, hint: hint, heading: heading, row: row, group: group }, onClose: function () { organizing[1](false); } })));
        }

        if (only || browsing[0]) {
            var tools = { view: view, light: light, text: text, faint: faint, hint: hint, heading: heading, row: row, group: group, chip: chip, choices: choices, toggle: toggle };
            return pageGlass(h(Boundary || (Boundary = makeBoundary()), { key: "backgrounds", onFail: function (error) { note("Community Backgrounds", error); }, fallback: group("broken", undefined, [row("sorry", "This page could not open", "Your backgrounds are still saved")]) },
                h(Backgrounds, { kit: tools, onClose: only ? undefined : function () { browsing[1](false); } })));
        }

        var lines = statusLines();
        function copyStatus() {
            var all = [versionText()].concat(lines.map(function (line) { return line.join(": "); }), errors.map(function (line) { return "Error: " + line; }));
            try {
                metro.common.clipboard.setString(all.join("\n"));
                toast("Status copied");
            } catch (e) {
                toast("Could not copy");
            }
        }
        function copySettingsInfo() {
            var info = attempt("Settings info", settingsInfo);
            try {
                if (!info) throw new Error("no info");
                metro.common.clipboard.setString(info.text);
                toast(info.open ? "Copied. Paste it in the chat." : "Copied, but the Settings screen was not open. Open this page from Discord's Settings and try again.");
            } catch (e) {
                toast("Could not copy");
            }
        }
        function pickAccent(color) {
            return change(function () {
                store.accent = color;
                accentText[1](color);
            });
        }
        function saveAccent() {
            var typed = accentText[0].trim();
            var hex = validHex(typed);
            if (typed && !hex) toast("Use a color like #4cc2ff");
            else if ((hex || "") !== store.accent) pickAccent(hex || "")();
        }

        return pageGlass(h(RN.ScrollView, { style: { flex: 1 }, contentContainerStyle: { padding: 16, paddingBottom: 72, gap: 24 }, keyboardShouldPersistTaps: "handled" },
            h(ProbeAnchor || (ProbeAnchor = makeAnchor()), { key: "probe" }),
            store.safeMode ? group("safe", "Safe mode", [
                row("why", "Discord closed while it was starting", "To be safe, Dewglass left Discord unchanged this time. A background of your own is off now, but still saved."),
                row("leave", "Start Dewglass again", "If it happens again, turn off the areas below one by one", function () { setEnabled(true); redraw(); })
            ]) : null,
            group("main", undefined, [
                toggle("enabled", "Dewglass", "Turn everything on or off", store.enabled && !store.safeMode, function (value) { setEnabled(value); redraw(); })
            ]),
            group("look", "Settings screen", [
                toggle("settings", settingsArea[1], settingsArea[2], store.areas.settings !== false, change(function (value) { store.areas.settings = value; })),
                row("info", "Copy Settings info", "Open Discord's Settings first, then come back here from there. Copies names of components, files and props. Nothing personal.", copySettingsInfo)
            ]),
            h(RN.View, { key: "preview", style: { height: 144, borderRadius: glassy ? RADIUS.group : RADIUS.card, overflow: "hidden", justifyContent: "flex-end", padding: 12, backgroundColor: view.ground } },
                h(RN.Image, { key: "wall", source: { uri: wallpaper(view.wall) }, resizeMode: "stretch", style: fillStyle({ width: "100%", height: "100%" }) }),
                h(RN.View, { key: "card", style: { borderRadius: RADIUS.control, borderWidth: hairline(), borderColor: view.edge, backgroundColor: alpha(view.body, view.opacity), paddingHorizontal: 16, paddingVertical: 12, gap: 2 } },
                    h(RN.Text, { key: "name", style: { color: view.text, fontSize: 16, fontWeight: "600" } }, preset().title),
                    h(RN.Text, { key: "glass", style: { color: view.accentText, fontSize: 14, fontWeight: "500" } }, "Glass " + store.strength + "%"))),
            group("backgrounds", "Background", [
                toggle("backgrounds", "Community Backgrounds", "Optional scenes, pictures and videos. Off keeps this feature inactive.", backgroundsEnabled(), change(function (value) {
                    store.communityBackgrounds = value;
                    if (!value) stopClocks();
                })),
                backgroundsEnabled() ? row("backgrounds-page", "Browse backgrounds", (view.back ? "Now: " + view.back.name : "Using your preset wallpaper"), function () { browsing[1](true); }, true) : null
            ]),
            choices("presets", "Preset", Object.keys(PRESETS).map(function (id) {
                return chip(id, PRESETS[id].title, store.preset === id, change(function () {
                    store.preset = id;
                    store.accent = "";
                    store.tint = "";
                    accentText[1]("");
                }), PRESETS[id].accent);
            })),
            choices("strength", "Glass strength", [0, 25, 60, 80, 100].map(function (value) {
                return chip("s" + value, value + "%", store.strength === value, change(function () { store.strength = value; }));
            }), hint("hint", "Higher is more see-through. Needs native blur: without it, surfaces are solid.")),
            choices("tint", "Glass tint", TINTS.map(function (tint) {
                return chip(tint[1], tint[1], store.tint === tint[0], change(function () { store.tint = tint[0]; }), tint[0] || preset().accent);
            })),
            choices("accent", "Accent color", [chip("preset", "From preset", !store.accent, pickAccent(""), preset().accent)].concat(ACCENTS.map(function (accent) {
                return chip(accent[0], accent[1], store.accent === accent[0], pickAccent(accent[0]), accent[0]);
            })), h(RN.TextInput, {
                key: "hex", value: accentText[0], onChangeText: accentText[1], onSubmitEditing: saveAccent, onBlur: saveAccent, placeholder: "Your own, like #4cc2ff", placeholderTextColor: faint,
                autoCorrect: false, autoCapitalize: "none", maxLength: 7, returnKeyType: "done", keyboardAppearance: light ? "light" : "dark",
                style: { color: text, fontSize: 16, minHeight: 48, borderRadius: RADIUS.control, backgroundColor: alpha(faint, 0.12), paddingHorizontal: 16, paddingVertical: 12 }
            })),
            group("servers", "Servers", [
                toggle("dock", dockArea[1], dockArea[2], store.areas.dock !== false, change(function (value) { store.areas.dock = value; })),
                row("organize", "Organize servers into folders", "Select several at once or start from a suggestion. You review it before anything is saved.", function () { organizing[1](true); }, true)
            ]),
            group("areas", "Areas", AREAS.filter(function (area) { return area !== dockArea && area !== settingsArea; }).map(function (area) {
                return toggle(area[0], area[1], area[2], store.areas[area[0]] !== false, change(function (value) { store.areas[area[0]] = value; }));
            })),
            group("extras", "Extras", [
                toggle("blur", "Native blur", "Real blur behind glass. Turn it off if scrolling is not smooth.", store.blur !== false, change(function (value) { store.blur = value; })),
                toggle("launch", "Launch screen", "Shown for a second when Discord starts", store.launchScreen !== false, change(function (value) { store.launchScreen = value; }))
            ]),
            group("actions", undefined, [
                row("reload", "Reload Discord", "Finishes changes on screens that are already open", reloadDiscord),
                row("reset", "Reset to normal Discord", "Turns Dewglass off and clears its settings. Backgrounds you made stay saved.", function () { resetAll(); accentText[1](""); redraw(); toast("Discord is back to normal"); })
            ]),
            group("status", "Status", lines.map(function (line, i) { return row("l" + i, line[0], line[1]); })
                .concat(errors.map(function (line, i) { return row("e" + i, "Error", line); }), row("copy", "Copy status", versionText(), copyStatus))),
            hint("note", "Only you see this look. Server folders you apply are saved to your Discord account. Dewglass is unofficial and not made or approved by Discord.")
        ));
    }

    return { onLoad: onLoad, onUnload: onUnload, settings: Settings };
})()
