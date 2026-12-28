(function () {
    "use strict";

    // Dewglass for Distra. Vendetta plugin format: Distra evaluates this file as one expression with
    // `vendetta` in scope, so the file has to start with "(".
    //
    // Three layers, each of which can fail without the others:
    //   1. Colors and chat wallpaper, through Distra's own theme engine (distra.themes).
    //   2. Glass shapes, by patching a few Discord components found by their source file path.
    //   3. A short launch screen, through React Native's AppRegistry wrapper.
    // The paths and props were read from Discord 354.6 (the version Distra is built for).
    // Nothing here talks to the network or to your Discord account.

    var VERSION = "1.0.0";
    var THEME_ID = "dewglass";
    /** The id Distra gives a theme that a plugin applies. */
    var OUR_THEME = "plugin:" + THEME_ID;
    /** A start counts as good after this long. */
    var STABLE_MS = 8000;
    var LAUNCH_SHOW_MS = 1300;
    var LAUNCH_FADE_MS = 350;
    /** The launch screen is only used for the first screen Discord opens within this time. */
    var LAUNCH_WINDOW_MS = 15000;
    /** An area that fails this often is switched off until the next start. */
    var MAX_FAILURES = 3;

    var metro = vendetta.metro;
    var patcher = vendetta.patcher;
    var store = vendetta.plugin.storage;

    var AREAS = [
        ["colors", "Colors", "Text, backgrounds and accent across the app"],
        ["wallpaper", "Chat wallpaper", "A soft gradient behind messages"],
        ["tabBar", "Floating bar", "The bar at the bottom of the main screen"],
        ["chatInput", "Chat input", "The box you type in"],
        ["headers", "Headers", "The bar at the top of screens"],
        ["cards", "Cards and lists", "Cards and settings groups"],
        ["sheets", "Sheets", "Panels that slide up"],
        ["buttons", "Buttons", "Glass colors and edges"],
        ["messages", "Tint my messages", "A light tint behind messages you sent"]
    ];

    /** hue and sat color the greys. wall is [top, bottom, glow, glow]. */
    var PRESETS = {
        dew: { title: "Dew", hue: 212, sat: 0.34, accent: "#4cc2ff", tint: "#7fc4ff", wall: ["#0a1a30", "#0d2238", "#1c5a8c", "#3a2f86"] },
        dusk: { title: "Dusk", hue: 262, sat: 0.3, accent: "#b69cff", tint: "#b8a2ff", wall: ["#150f2c", "#1d1230", "#5b3a9c", "#8a2f6b"] },
        moss: { title: "Moss", hue: 158, sat: 0.24, accent: "#5fd9a6", tint: "#8fe3c0", wall: ["#08201b", "#0c1f22", "#1d6b52", "#1d4f6b"] },
        ember: { title: "Ember", hue: 18, sat: 0.24, accent: "#ff9d6c", tint: "#ffb48f", wall: ["#24110e", "#1f1016", "#8a3d24", "#6b2348"] },
        ink: { title: "Ink", hue: 220, sat: 0.05, accent: "#c9d3e0", tint: "#ffffff", wall: ["#08090b", "#0c0d10", "#262a31", "#1d1f27"] },
        frost: { title: "Frost (light)", light: true, hue: 212, sat: 0.3, accent: "#1f6fd6", tint: "#ffffff", wall: ["#e9f1fb", "#f3f0fb", "#c6ddf7", "#e0d2f5"] }
    };

    var ACCENTS = ["#4cc2ff", "#b69cff", "#5fd9a6", "#ff9d6c", "#ff7fa8", "#ffd25e"];
    var TINTS = [["", "Preset"], ["#ffffff", "Clear"], ["#7fc4ff", "Blue"], ["#b8a2ff", "Violet"], ["#ff9dbf", "Rose"], ["#8fe3c0", "Mint"], ["#ffcf8a", "Amber"]];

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
        designIndex: "design/native.tsx"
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
    function mix(a, b, amount) {
        var x = toRgb(a), y = toRgb(b);
        return toHex([0, 1, 2].map(function (i) { return x[i] + (y[i] - x[i]) * amount; }));
    }
    function hsl(hue, sat, light) {
        var a = sat * Math.min(light, 1 - light);
        return toHex([0, 8, 4].map(function (n) {
            var k = (n + hue / 30) % 12;
            return 255 * (light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
        }));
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
    /** Moves `color` toward `toward` until it is readable on `background`. */
    function readable(color, background, toward, ratio) {
        var out = color;
        for (var i = 0; i < 20 && contrast(out, background) < ratio; i++) out = mix(out, toward, 0.1);
        return out;
    }
    function validHex(text) {
        var match = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(text == null ? "" : text).trim());
        if (!match) return null;
        var hex = match[1].toLowerCase();
        return "#" + (hex.length === 3 ? hex.replace(/./g, "$&$&") : hex);
    }

    /** Lightness of Discord's NEUTRAL_1 (white) to NEUTRAL_100 (black) greys. */
    var RAMP = [[1, 1], [24, 0.675], [50, 0.335], [84, 0.14], [100, 0.02]];
    function rampLight(step) {
        for (var i = 1; i < RAMP.length; i++) {
            if (step > RAMP[i][0]) continue;
            var a = RAMP[i - 1], b = RAMP[i];
            return a[1] + (b[1] - a[1]) * (step - a[0]) / (b[0] - a[0]);
        }
        return 0;
    }

    function preset() { return PRESETS[store.preset] || PRESETS.dew; }

    /** All colors and sizes for the current settings. */
    function buildLook() {
        var p = preset();
        var light = !!p.light;
        var strength = clamp(Number(store.strength) || 0, 0, 100) / 100;
        var tint = validHex(store.tint) || p.tint;
        var accent = validHex(store.accent) || p.accent;
        var ground = light ? hsl(p.hue, p.sat, 0.95) : hsl(p.hue, p.sat, 0.1);
        var body = light ? mix("#ffffff", tint, 0.08) : mix(hsl(p.hue, p.sat, 0.12), tint, 0.08);
        // Never below 0.64: text on the glass has to stay readable on top of any picture.
        var opacity = 0.94 - 0.3 * strength;
        return {
            version: (look ? look.version : 0) + 1,
            light: light,
            strength: strength,
            hue: p.hue,
            sat: p.sat,
            ground: ground,
            body: body,
            opacity: opacity,
            fill: alpha(body, opacity),
            veil: light ? alpha("#ffffff", 0.6 + 0.3 * strength) : alpha(tint, 0.05 + 0.06 * strength),
            veilPressed: light ? alpha(mix("#ffffff", tint, 0.5), 0.95) : alpha(tint, 0.14 + 0.06 * strength),
            edge: light ? alpha("#ffffff", 0.95) : alpha(mix(tint, "#ffffff", 0.5), 0.14 + 0.14 * strength),
            edgeSoft: light ? alpha("#10233d", 0.1) : alpha(mix(tint, "#ffffff", 0.5), 0.08 + 0.08 * strength),
            shine: alpha("#ffffff", light ? 0.35 : 0.03 + 0.05 * strength),
            glint: alpha("#ffffff", light ? 0.9 : 0.2 + 0.25 * strength),
            text: light ? "#10192a" : "#f4f7fb",
            accent: accent,
            accentText: readable(accent, ground, light ? "#000000" : "#ffffff", 4.5),
            button: readable(accent, "#ffffff", "#000000", 4.5),
            wall: p.wall
        };
    }

    // ------------------------------------------------------------------
    // Wallpaper: a tiny PNG made here, so no picture has to be downloaded.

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
    function u32(value) { return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255]; }
    function chunk(type, data) {
        var body = type.split("").map(function (c) { return c.charCodeAt(0); }).concat(data);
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

    var wallCache = {};
    function wallpaper(colors) {
        var key = colors.join();
        if (wallCache[key]) return wallCache[key];
        var width = 30, height = 64;
        var top = toRgb(colors[0]), bottom = toRgb(colors[1]);
        var glows = [[0.85, 0.16, 0.4, toRgb(colors[2])], [0.1, 0.78, 0.45, toRgb(colors[3])]];
        var raw = [];
        for (var y = 0; y < height; y++) {
            raw.push(0);
            for (var x = 0; x < width; x++) {
                var fx = x / (width - 1), fy = y / (height - 1);
                var pixel = top.map(function (v, i) { return v + (bottom[i] - v) * fy; });
                glows.forEach(function (glow) {
                    var dx = fx - glow[0], dy = (fy - glow[1]) * 1.6;
                    var power = 0.75 * Math.exp(-(dx * dx + dy * dy) / (2 * glow[2] * glow[2]));
                    pixel = pixel.map(function (v, i) { return v + (glow[3][i] - v) * power; });
                });
                pixel.forEach(function (v) { raw.push(Math.round(clamp(v, 0, 255))); });
            }
        }
        var a = 1, b = 0;
        raw.forEach(function (v) { a = (a + v) % 65521; b = (b + a) % 65521; });
        var size = raw.length;
        // One uncompressed deflate block.
        var zlib = [0x78, 0x01, 1, size & 255, size >> 8, ~size & 255, (~size >> 8) & 255].concat(raw, u32(((b << 16) | a) >>> 0));
        var png = [137, 80, 78, 71, 13, 10, 26, 10]
            .concat(chunk("IHDR", u32(width).concat(u32(height), [8, 2, 0, 0, 0])), chunk("IDAT", zlib), chunk("IEND", []));
        return (wallCache[key] = "data:image/png;base64," + base64(png));
    }

    // ------------------------------------------------------------------
    // Layer 1: Distra's theme engine

    function themes() {
        var api = globalThis.distra && globalThis.distra.themes;
        return api && typeof api.applyPluginTheme === "function" && typeof api.selectTheme === "function" && typeof api.getSelectedTheme === "function" ? api : null;
    }

    function buildSemantic() {
        var s = {};
        function set(names, color) { names.forEach(function (name) { s[name] = color; }); }
        if (on("colors")) {
            set(["TEXT_LINK", "TEXT_BRAND", "ICON_BRAND", "CONTROL_BRAND_FOREGROUND"], look.accentText);
            set(["BACKGROUND_BRAND"], look.button);
            set(["BORDER_MUTED", "BORDER_SUBTLE"], look.edgeSoft);
            set(["MESSAGE_MENTIONED_BACKGROUND_DEFAULT"], alpha(look.accent, 0.12));
        }
        if (on("tabBar")) {
            set(["MOBILE_FLOATINGBAR_BACKGROUND", "MOBILE_FLOATINGBAR_BACKGROUND_NAMEPLATE"], look.fill);
        }
        if (on("chatInput")) {
            set(["MOBILE_CHATINPUT_BACKGROUND_DEFAULT", "MOBILE_CHATINPUT_BACKGROUND_ACTIVE"], look.fill);
            set(["MOBILE_CHATINPUT_BORDER_DEFAULT", "MOBILE_CHATINPUT_BORDER_ACTIVE"], look.edge);
        }
        if (on("headers")) set(["MOBILE_HEADER_BORDER"], look.edgeSoft);
        if (on("cards")) {
            set(["TABLEROW_BACKGROUND_DEFAULT", "CARD_BACKGROUND_DEFAULT", "CARD_SECONDARY_BACKGROUND_DEFAULT"], look.veil);
            set(["TABLEROW_BACKGROUND_PRESSED", "CARD_SECONDARY_BACKGROUND_ACTIVE"], look.veilPressed);
        }
        if (on("sheets")) set(["MOBILE_ACTIONSHEET_BACKGROUND"], alpha(look.body, Math.max(look.opacity, 0.8)));
        if (on("buttons")) {
            set(["CONTROL_PRIMARY_BACKGROUND_DEFAULT"], look.button);
            set(["CONTROL_PRIMARY_BACKGROUND_ACTIVE"], mix(look.button, "#000000", 0.15));
            set(["CONTROL_PRIMARY_TEXT_DEFAULT"], "#ffffff");
            set(["CONTROL_PRIMARY_BORDER_DEFAULT", "CONTROL_PRIMARY_BORDER_ACTIVE"], alpha("#ffffff", 0.35));
            set(["CONTROL_SECONDARY_BACKGROUND_DEFAULT"], look.veilPressed);
            set(["CONTROL_SECONDARY_BACKGROUND_ACTIVE"], look.veil);
            set(["CONTROL_SECONDARY_BORDER_DEFAULT", "CONTROL_SECONDARY_BORDER_ACTIVE"], look.light ? look.edgeSoft : look.edge);
        }
        return s;
    }

    function buildManifest() {
        var raw = {};
        if (on("colors")) {
            for (var step = 1; step <= 100; step++) raw["NEUTRAL_" + step] = hsl(look.hue, look.sat, rampLight(step));
            raw.BRAND_500 = raw.BLURPLE_50 = look.button;
            raw.BRAND_360 = look.accentText;
        }
        var main = { type: look.light ? "light" : "dark", raw: raw, semantic: buildSemantic() };
        // Distra makes the message list see-through and puts this picture behind it.
        if (on("wallpaper")) main.background = { url: wallpaper(look.wall), opacity: 0.85 };
        var print = crc32(JSON.stringify(main).split("").map(function (c) { return c.charCodeAt(0) & 255; })).toString(16);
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
            var wanted = AREAS.some(function (area) { return area[0] !== "messages" && on(area[0]); });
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
                themeState = "applied";
                return;
            }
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
            if (running) applyTheme();
        }, 200);
    }

    // ------------------------------------------------------------------
    // Glass

    function fillStyle(extra) {
        var style = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 };
        for (var key in extra) style[key] = extra[key];
        return style;
    }

    /** The color of thin lines around glass. */
    function lineColor() { return look.light ? look.edgeSoft : look.edge; }

    /** Shows nothing instead of crashing when something inside it fails. ES5, for Discord's JS engine. */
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
            return this.state.failed ? null : this.props.children;
        };
        return SafeArea;
    }

    function onBlurFail(error) {
        blurFailed = true;
        blurState = "failed, using the fallback";
        note("Native blur", error);
    }

    /** The glass itself: blur (if there is one), color, a soft shine and a bright edge. */
    function Glass(props) {
        var RN = Native();
        var bottom = props.flatBottom ? 0 : props.radius;
        var shape = { borderTopLeftRadius: props.radius, borderTopRightRadius: props.radius, borderBottomLeftRadius: bottom, borderBottomRightRadius: bottom };
        var blur = !!BlurView && !blurFailed && store.blur !== false;
        var opacity = Math.max(look.opacity, props.minOpacity || 0);
        // Blur adds its own body, so the color can be lighter. Without it the color does the work.
        if (!blur) opacity = Math.min(0.96, opacity + 0.06);
        var outer = fillStyle(shape);
        outer.overflow = "hidden";
        outer.zIndex = -1;
        var edge = fillStyle(shape);
        edge.borderWidth = 1;
        edge.borderColor = lineColor();
        return h(RN.View, { pointerEvents: "none", style: outer },
            blur ? h(Boundary, { key: "blur", onFail: onBlurFail },
                h(BlurView, { blurTheme: look.light ? "light" : "dark", blurStyle: "ultra-thin", style: fillStyle() })) : null,
            h(RN.View, { key: "body", style: fillStyle({ backgroundColor: alpha(look.body, opacity) }) }),
            h(RN.View, { key: "shine", style: { position: "absolute", top: 0, left: 0, right: 0, height: props.shine || "45%", backgroundColor: look.shine } }),
            h(RN.View, { key: "edge", style: edge }),
            h(RN.View, { key: "glint", style: { position: "absolute", top: 0, left: props.radius, right: props.radius, height: 1, backgroundColor: look.glint } })
        );
    }

    /** Backdrop of a sheet. Discord's sheet passes its own style, with the size and position. */
    function SheetGlass(props) {
        var RN = Native();
        return h(RN.View, { pointerEvents: "none", style: [props.style, { backgroundColor: "transparent", overflow: "hidden", borderTopLeftRadius: 28, borderTopRightRadius: 28 }] },
            h(Glass, { radius: 28, flatBottom: true, minOpacity: 0.8, shine: 56 }));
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
        var made = [style, {
            backgroundColor: look.light ? "#ffffff" : mix(look.ground, look.body, 0.6),
            borderBottomWidth: 1,
            borderColor: lineColor(),
            borderBottomLeftRadius: 24,
            borderBottomRightRadius: 24
        }];
        styleCache.set(key, { version: look.version, style: made });
        return made;
    }

    function withProps(args, changes) {
        return [Object.assign({}, args[0], changes)].concat(Array.prototype.slice.call(args, 1));
    }

    function currentUserId() {
        var users = metro.findByStoreName("UserStore");
        var me = users && users.getCurrentUser();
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
            return h(Native().View, {
                style: {
                    position: "absolute", width: props.barWidth, height: barHeight, borderRadius: barHeight / 2,
                    shadowColor: "#000000", shadowOpacity: look.light ? 0.16 : 0.4, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }
                }
            }, h(Glass, { radius: barHeight / 2 }));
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
                    style: [box.props.style, { backgroundColor: "transparent", borderWidth: 0, borderRadius: 26 }],
                    // Last in the list, but drawn behind (zIndex -1), so the text field keeps its place and state.
                    children: [].concat(box.props.children, h(Glass, { key: "dewglass", radius: 26 }))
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
                radius: props.radius == null ? 22 : props.radius,
                style: [{ borderWidth: 1, borderColor: lineColor() }, props.style]
            });
        });

        hook("cards", "Settings groups", "after", fromFile(FILES.group, "TableRowGroup"), function (args, element) {
            var next = replaceFirst(element, function (props) {
                return "accessibilityRole" in props && "accessibilityLabel" in props && Array.isArray(props.style);
            }, function (box) {
                var trailing = args[0] && args[0].hasTrailingText;
                return ReactLib().cloneElement(box, { style: [box.props.style, { borderWidth: 1, borderColor: lineColor() }, trailing ? null : { borderRadius: 22 }] });
            }, 0);
            return next === element ? undefined : next;
        });

        hook("sheets", "Sheets", "before", fromFile(FILES.sheet, "BottomSheet"), function (args) {
            var props = args[0];
            // Sheets that bring their own background (profiles, promotions) keep it.
            if (!props || props.backgroundComponent != null || props.borderGradient != null || props.backgroundStyles != null || props.showGradient) return undefined;
            return withProps(args, { backgroundComponent: SheetGlass });
        });

        var tint = null, tintVersion = -1;
        hook("messages", "My messages", "after", function () {
            var rows = metro.findByName("RowManager");
            return rows && rows.prototype && typeof rows.prototype.generate === "function" ? [rows.prototype, "generate"] : null;
        }, function (args, row) {
            var data = args[0];
            if (!data || data.rowType !== 1 || !row || !row.message || !data.message || !data.message.author) return undefined;
            // Mentions, replies and other plugins have a highlight of their own.
            if (row.backgroundHighlight && row.backgroundHighlight.backgroundColor != null) return undefined;
            if (String(data.message.author.id) !== currentUserId()) return undefined;
            if (tintVersion !== look.version) {
                tint = { backgroundColor: Native().processColor(alpha(look.accent, 0.1)), gutterColor: Native().processColor(alpha(look.accent, 0.7)) };
                tintVersion = look.version;
            }
            row.backgroundHighlight = Object.assign({}, row.backgroundHighlight, tint);
            return row;
        });
    }

    function removeHooks() {
        unpatches.splice(0).reverse().forEach(function (unpatch) { attempt("Remove patch", unpatch); });
        Object.keys(hooks).forEach(function (label) { hooks[label].state = "off"; });
    }

    // ------------------------------------------------------------------
    // Layer 3: launch screen

    function LaunchArt() {
        var RN = Native();
        return h(RN.View, { style: fillStyle({ alignItems: "center", justifyContent: "center", backgroundColor: look.wall[0] }) },
            h(RN.Image, { key: "wall", source: { uri: wallpaper(look.wall) }, resizeMode: "stretch", style: fillStyle({ width: "100%", height: "100%" }) }),
            // A drop of water: three round corners and one sharp one, turned upright.
            h(RN.View, {
                key: "drop",
                style: {
                    width: 112, height: 112, borderRadius: 56, borderTopLeftRadius: 10, transform: [{ rotate: "45deg" }], overflow: "hidden",
                    backgroundColor: alpha(look.accent, 0.28), borderWidth: 1.5, borderColor: alpha("#ffffff", 0.6)
                }
            },
                h(RN.View, { key: "light", style: { position: "absolute", left: 16, top: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: alpha("#ffffff", 0.3) } }),
                h(RN.View, { key: "spark", style: { position: "absolute", right: 24, bottom: 22, width: 12, height: 12, borderRadius: 6, backgroundColor: alpha("#ffffff", 0.75) } })
            ),
            h(RN.Text, { key: "name", allowFontScaling: false, style: { marginTop: 40, fontSize: 28, fontWeight: "700", letterSpacing: 0.5, color: look.text } }, "Dewglass")
        );
    }

    /** Wraps Discord's root. Discord is always drawn; the art only lies on top for a moment and never takes touches. */
    function LaunchRoot(props) {
        var React = ReactLib();
        var RN = Native();
        var visible = React.useState(true);
        var fade = React.useState(function () { return new RN.Animated.Value(1); })[0];
        React.useEffect(function () {
            var fading = setTimeout(function () {
                attempt("Launch fade", function () {
                    RN.Animated.timing(fade, { toValue: 0, duration: LAUNCH_FADE_MS, useNativeDriver: true }).start();
                });
            }, LAUNCH_SHOW_MS);
            // Does not depend on the animation, so the screen always goes away.
            var gone = setTimeout(function () {
                if (launch.state === "showing") launch.state = "shown and closed";
                visible[1](false);
            }, LAUNCH_SHOW_MS + LAUNCH_FADE_MS + 50);
            return function () {
                clearTimeout(fading);
                clearTimeout(gone);
            };
        }, []);
        var show = visible[0] && running && store.launchScreen !== false;
        return h(React.Fragment, null,
            h(React.Fragment, { key: "discord" }, props.children),
            show ? h(Boundary, { key: "dewglass", onFail: function (error) { launch.state = "failed"; note("Launch screen", error); } },
                h(RN.Animated.View, { pointerEvents: "none", style: fillStyle({ opacity: fade, zIndex: 9999 }) }, h(LaunchArt))) : null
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
            blurState = BlurView ? "found" : "not found, using the fallback";
            installHooks();
            applyTheme();
        } catch (e) {
            stop();
            note("Start", e);
        }
    }

    function stop() {
        running = false;
        removeHooks();
        restoreTheme();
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

    function onLoad() {
        loadedAt = Date.now();
        defaults(false);
        if (store.booting === true && store.enabled) store.safeMode = true;
        store.booting = false;
        if (!store.enabled || store.safeMode) {
            restoreTheme();
            return;
        }
        watchBoot();
        start();
        if (running) armLaunch();
    }

    function onUnload() {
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
        var text = light ? "#10192a" : "#f4f7fb", faint = light ? "#4d586b" : "#a9b4c4";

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
                    flexDirection: "row", alignItems: "center", gap: 8, minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: chosen ? 2 : 1,
                    borderColor: chosen ? view.accent : alpha(faint, 0.45), backgroundColor: alpha(faint, 0.12)
                }
            },
                color ? h(RN.View, { key: "dot", style: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: alpha(faint, 0.6), backgroundColor: color } }) : null,
                h(RN.Text, { key: "title", style: { color: text, fontSize: 14, fontWeight: chosen ? "700" : "500" } }, title));
        }
        function choices(key, title, items, extra) {
            return h(RN.View, { key: key, style: { gap: 10 } }, heading("title", title),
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
            h(RN.View, { key: "preview", style: { height: 132, borderRadius: 24, overflow: "hidden", justifyContent: "center", padding: 20, backgroundColor: view.wall[0] } },
                h(RN.Image, { key: "wall", source: { uri: wallpaper(view.wall) }, resizeMode: "stretch", style: fillStyle({ width: "100%", height: "100%" }) }),
                h(RN.View, { key: "card", style: { borderRadius: 22, borderWidth: 1, borderColor: view.edge, backgroundColor: view.fill, padding: 16, gap: 4 } },
                    h(RN.Text, { key: "name", style: { color: view.text, fontSize: 16, fontWeight: "700" } }, preset().title),
                    h(RN.Text, { key: "glass", style: { color: view.accentText, fontSize: 14, fontWeight: "600" } }, "Glass " + store.strength + "%"))),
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
            }), hint("hint", "Higher is more see-through.")),
            choices("tint", "Glass tint", TINTS.map(function (tint) {
                return chip(tint[1], tint[1], store.tint === tint[0], change(function () { store.tint = tint[0]; }), tint[0] || preset().tint);
            })),
            choices("accent", "Accent color", [chip("preset", "Preset", !store.accent, pickAccent(""), preset().accent)].concat(ACCENTS.map(function (color) {
                return chip(color, color, store.accent === color, pickAccent(color), color);
            })), h(RN.TextInput, {
                key: "hex", value: accentText[0], onChangeText: accentText[1], onSubmitEditing: saveAccent, onBlur: saveAccent, placeholder: "Your own, like #4cc2ff", placeholderTextColor: faint,
                autoCorrect: false, autoCapitalize: "none", maxLength: 7, returnKeyType: "done", keyboardAppearance: light ? "light" : "dark",
                style: { color: text, fontSize: 16, minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: alpha(faint, 0.45), paddingHorizontal: 14, paddingVertical: 10 }
            })),
            group("areas", "Areas", AREAS.map(function (area) {
                return toggle(area[0], area[1], area[2], store.areas[area[0]] !== false, change(function (value) { store.areas[area[0]] = value; }));
            })),
            group("extras", "Extras", [
                toggle("blur", "Native blur", "Real blur behind glass. Turn it off if scrolling is not smooth.", store.blur !== false, change(function (value) { store.blur = value; })),
                toggle("launch", "Launch screen", "Shown for a moment when Discord starts", store.launchScreen !== false, change(function (value) { store.launchScreen = value; }))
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
