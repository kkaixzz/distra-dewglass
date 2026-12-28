(function () {
    "use strict";

    // Dewglass for Distra. Vendetta plugin format: Distra evaluates this file as one expression with
    // `vendetta` in scope, so the file has to start with "(".
    //
    // Three layers, each of which can fail without the others:
    //   1. Colors and chat wallpaper, through Distra's own theme engine (distra.themes).
    //   2. Glass shapes and backgrounds, by patching a few Discord components found by their source file path.
    //   3. A short launch screen, through React Native's AppRegistry wrapper.
    // The paths and props were read from Discord 354.6 (the version Distra is built for).
    // Nothing here talks to the network or to your Discord account.
    //
    // Design rules, so every part looks like the same material:
    //   - Every surface comes from one ramp of one hue per preset. Nothing is mixed with grey, black or white.
    //   - See-through color is only used on top of real blur. Without blur, surfaces are solid.
    //   - One hairline edge and one soft sheen per surface. No shadows under see-through layers.
    //   - Corners come from RADIUS and nowhere else.

    var VERSION = "2.1.0";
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
    var RADIUS = { control: 14, card: 20, input: 24, sheet: 28 };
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
        ["tabBar", "Floating bar", "The bar at the bottom of the main screen"],
        ["chatInput", "Chat input", "The box you type in"],
        ["headers", "Headers", "The bar at the top of screens"],
        ["cards", "Cards and lists", "Cards and settings groups"],
        ["sheets", "Sheets", "Panels that slide up"],
        ["buttons", "Buttons", "Colors and edges of buttons"],
        ["messages", "Tint my messages", "A light tint behind messages you sent"]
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
        profileColor: "modules/profile_customization/native/ProfileCustomizationUtils.tsx"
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

    /** All colors and sizes for the current settings. */
    function buildLook() {
        var p = preset();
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
            wall: [ground, neutral(p, light ? 6 : 94)].concat(p.wall)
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
    function png(width, height, hasAlpha, raw) {
        var a = 1, b = 0, size = raw.length;
        for (var i = 0; i < size; i++) {
            a = (a + raw[i]) % 65521;
            b = (b + a) % 65521;
        }
        var data = [0x78, 0x01, 1, size & 255, size >> 8, ~size & 255, (~size >> 8) & 255].concat(raw, u32(((b << 16) | a) >>> 0));
        return "data:image/png;base64," + base64([137, 80, 78, 71, 13, 10, 26, 10]
            .concat(chunk("IHDR", u32(width).concat(u32(height), [8, hasAlpha ? 6 : 2, 0, 0, 0])), chunk("IDAT", data), chunk("IEND", [])));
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
            var wanted = AREAS.some(function (area) { return area[0] !== "messages" && area[0] !== "lists" && on(area[0]); });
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
        outer.zIndex = -1;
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
        return perLook("glass" + radius + (extra ? "sheet" : "") + blur, function () {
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

        hook("colors", "Profile banner", "after", fromFile(FILES.profileColor, "useUserProfileBannerBackgroundColor"), function (args, color) {
            var profile = args[0] && args[0].displayProfile;
            // A color the person chose is always kept.
            if (typeof color !== "number" || (profile && profile.primaryColor != null)) return undefined;
            var parts = toHsl("#" + ("00000" + (color & 0xffffff).toString(16)).slice(-6));
            // Without one, Discord guesses from the avatar. A dark or grey picture then gives a dead black box.
            if (parts[1] >= 0.12 && parts[2] >= 0.12) return undefined;
            return parseInt(look.preset.wall[0].slice(1), 16);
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
    }

    function removeHooks() {
        unpatches.splice(0).reverse().forEach(function (unpatch) { attempt("Remove patch", unpatch); });
        Object.keys(hooks).forEach(function (label) { hooks[label].state = "off"; });
        made = {};
        styleCache = new WeakMap();
        userStore = null;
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
        } catch (e) {
            stop();
            note("Start", e);
        }
    }

    function stop() {
        running = false;
        removeHooks();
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
        if (store.booting === true && store.enabled) store.safeMode = true;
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
            ["Launch screen", store.launchScreen === false ? "switched off" : launch.state]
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

    function Settings() {
        var React = ReactLib();
        var RN = Native();
        var redraw = React.useReducer(function (n) { return n + 1; }, 0)[1];
        var accentText = React.useState(store.accent || "");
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
        function hint(key, body) { return h(RN.Text, { key: key, style: { color: faint, fontSize: 13, lineHeight: 18 } }, body); }
        function heading(key, body) { return h(RN.Text, { key: key, style: { color: text, fontSize: 16, fontWeight: "600" } }, body); }
        function row(key, title, detail, onPress) {
            if (ui) return h(ui.TableRow, { key: key, label: title, subLabel: detail || undefined, onPress: onPress });
            return h(RN.TouchableOpacity, { key: key, onPress: onPress, disabled: !onPress, style: { paddingVertical: 12 } }, heading("t", title), detail ? hint("d", detail) : null);
        }
        function group(key, title, rows) {
            return h.apply(null, [ui ? ui.TableRowGroup : RN.View, { key: key, title: title }].concat(rows));
        }
        function toggle(key, title, detail, value, onChange) {
            var Switch = switches && switches.TableSwitchRow;
            if (ui && Switch) return h(Switch, { key: key, label: title, subLabel: detail, value: value, onValueChange: onChange });
            return row(key, title + ": " + (value ? "On" : "Off"), detail, function () { onChange(!value); });
        }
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
            return h(RN.View, { key: key, style: { gap: 12 } }, heading("title", title),
                h(RN.View, { key: "items", style: { flexDirection: "row", flexWrap: "wrap", gap: 8 } }, items), extra || null);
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

        return h(RN.ScrollView, { style: { flex: 1 }, contentContainerStyle: { padding: 16, paddingBottom: 72, gap: 24 }, keyboardShouldPersistTaps: "handled" },
            store.safeMode ? group("safe", "Safe mode", [
                row("why", "Discord closed while it was starting", "To be safe, Dewglass left Discord unchanged this time."),
                row("leave", "Start Dewglass again", "If it happens again, turn off the areas below one by one", function () { setEnabled(true); redraw(); })
            ]) : null,
            group("main", undefined, [
                toggle("enabled", "Dewglass", "Turn everything on or off", store.enabled && !store.safeMode, function (value) { setEnabled(value); redraw(); })
            ]),
            h(RN.View, { key: "preview", style: { height: 144, borderRadius: RADIUS.card, overflow: "hidden", justifyContent: "flex-end", padding: 12, backgroundColor: view.ground } },
                h(RN.Image, { key: "wall", source: { uri: wallpaper(view.wall) }, resizeMode: "stretch", style: fillStyle({ width: "100%", height: "100%" }) }),
                h(RN.View, { key: "card", style: { borderRadius: RADIUS.control, borderWidth: hairline(), borderColor: view.edge, backgroundColor: alpha(view.body, view.opacity), paddingHorizontal: 16, paddingVertical: 12, gap: 2 } },
                    h(RN.Text, { key: "name", style: { color: view.text, fontSize: 16, fontWeight: "600" } }, preset().title),
                    h(RN.Text, { key: "glass", style: { color: view.accentText, fontSize: 14, fontWeight: "500" } }, "Glass " + store.strength + "%"))),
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
            group("areas", "Areas", AREAS.map(function (area) {
                return toggle(area[0], area[1], area[2], store.areas[area[0]] !== false, change(function (value) { store.areas[area[0]] = value; }));
            })),
            group("extras", "Extras", [
                toggle("blur", "Native blur", "Real blur behind glass. Turn it off if scrolling is not smooth.", store.blur !== false, change(function (value) { store.blur = value; })),
                toggle("launch", "Launch screen", "Shown for a second when Discord starts", store.launchScreen !== false, change(function (value) { store.launchScreen = value; }))
            ]),
            group("actions", undefined, [
                row("reload", "Reload Discord", "Finishes changes on screens that are already open", reloadDiscord),
                row("reset", "Reset to normal Discord", "Turns Dewglass off and clears its settings", function () { resetAll(); accentText[1](""); redraw(); toast("Discord is back to normal"); })
            ]),
            group("status", "Status", lines.map(function (line, i) { return row("l" + i, line[0], line[1]); })
                .concat(errors.map(function (line, i) { return row("e" + i, "Error", line); }), row("copy", "Copy status", versionText(), copyStatus))),
            hint("note", "Only you see this look. Dewglass is unofficial and not made or approved by Discord.")
        );
    }

    return { onLoad: onLoad, onUnload: onUnload, settings: Settings };
})()
