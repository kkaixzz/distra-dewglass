"use strict";
// Runs index.js the way Distra does, against a simulated Discord: node tests/test.js
// The fake components return the same element shapes as Discord 354.6. This cannot show how things
// look or how fast they are: that needs a real iPhone.
const fs = require("fs"), path = require("path"), crypto = require("crypto"), zlib = require("zlib"), assert = require("assert");
const root = path.join(__dirname, "..");
const code = fs.readFileSync(path.join(root, "index.js"), "utf8");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

const P = {
    bar: "modules/main_tabs_v2/native/you_bar/YouBarBackground.tsx",
    shade: "modules/main_tabs_v2/native/you_bar/YouBarFloatingShade.tsx",
    constants: "modules/main_tabs_v2/native/you_bar/YouBarConstants.tsx",
    chat: "modules/chat_input/native/ChatInput.tsx",
    header: "modules/main_tabs_v2/native/shared_components/HeaderShared.tsx",
    card: "design/components/Card/native/Card.native.tsx",
    group: "design/components/TableRow/native/TableRowGroup.native.tsx",
    sheet: "design/components/Sheet/native/BottomSheet.native.tsx",
    blur: "modules/visual_effect_view/native/VisualEffectView.tsx",
    index: "design/native.tsx"
};

// ---- A very small React ----
function Component(props) { this.props = props; } // a plain function, as in the real React
Component.prototype.setState = function () { };
const Fragment = "Fragment";
const createElement = (type, config, ...kids) => {
    const { key = null, ...props } = config || {};
    if (kids.length) props.children = kids.length === 1 ? kids[0] : kids;
    return { $$typeof: "element", type, key, props };
};
const cloneElement = (el, { key = el.key, ...config }, ...kids) => {
    const props = { ...el.props, ...config };
    if (kids.length) props.children = kids.length === 1 ? kids[0] : kids;
    return { ...el, key, props };
};
let current = null;
const slot = make => {
    const at = current.path + "#" + current.n++;
    if (!current.root.state.has(at)) current.root.state.set(at, make());
    return current.root.state.get(at);
};
const React = {
    Component, Fragment, createElement, cloneElement,
    useState(initial) {
        const cell = slot(() => ({ value: typeof initial === "function" ? initial() : initial }));
        return [cell.value, v => { cell.value = typeof v === "function" ? v(cell.value) : v; }];
    },
    useReducer(reduce, initial) {
        const cell = slot(() => ({ value: initial }));
        return [cell.value, a => { cell.value = reduce(cell.value, a); }];
    },
    useEffect(effect) { slot(() => { current.root.effects.push(effect); return {}; }); }
};
/** Renders function and class components until only host elements are left. */
function mount(element) {
    const rootNode = { state: new Map(), effects: [], cleanups: [] };
    const walk = (node, at) => {
        if (node == null || typeof node !== "object") return node;
        if (Array.isArray(node)) return node.map((n, i) => walk(n, at + "/" + (n && n.key || i)));
        let type = node.type;
        assert(type, "element without a type at " + at);
        if (type.type) type = type.type;
        if (typeof type === "function") {
            if (type.prototype instanceof Component) {
                const inst = new type(node.props);
                try { return walk(inst.render(), at + "/b"); } catch (e) {
                    inst.state = type.getDerivedStateFromError(e);
                    inst.componentDidCatch(e);
                    return walk(inst.render(), at + "/b");
                }
            }
            const saved = current;
            current = { root: rootNode, path: at, n: 0 };
            let out;
            try { out = type(node.props); } finally { current = saved; }
            return walk(out, at + "/f");
        }
        return { type, key: node.key, props: { ...node.props, children: walk(node.props.children, at + "/c") } };
    };
    const api = {
        render() { api.tree = walk(element, ""); rootNode.effects.splice(0).forEach(e => rootNode.cleanups.push(e())); return api.tree; },
        unmount() { rootNode.cleanups.forEach(c => c && c()); }
    };
    api.render();
    return api;
}
const all = (node, test, out = []) => {
    if (Array.isArray(node)) node.forEach(n => all(n, test, out));
    else if (node && typeof node === "object" && node.props) { if (test(node)) out.push(node); all(node.props.children, test, out); }
    return out;
};
const texts = tree => { const out = []; const go = n => Array.isArray(n) ? n.forEach(go) : typeof n === "string" ? out.push(n) : n && n.props && go(n.props.children); go(tree); return out; };
const flat = style => Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : style || {};

// ---- A clock the tests control ----
function clock() {
    let now = 1000, id = 0;
    const timers = new Map();
    return {
        setTimeout: (fn, ms) => { timers.set(++id, { fn, at: now + (ms || 0) }); return id; },
        clearTimeout: i => { timers.delete(i); },
        now: () => now,
        pending: () => timers.size,
        tick(ms) {
            const end = now + ms;
            for (;;) {
                const next = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
                if (!next) break;
                timers.delete(next[0]); now = next[1].at; next[1].fn();
            }
            now = end;
        }
    };
}

// ---- Patcher that, like Distra's, puts the original function back after the last unpatch ----
function makePatcher() {
    const made = new Map();
    let active = 0;
    const patch = kind => (name, parent, cb) => {
        if (parent == null || typeof parent[name] !== "function") throw new TypeError("cannot patch " + name);
        if (!made.has(parent)) made.set(parent, {});
        const box = made.get(parent);
        if (!box[name]) {
            const original = parent[name], entry = box[name] = { original, before: [], after: [] };
            parent[name] = function (...args) {
                for (const b of entry.before) args = b.call(this, args) || args;
                let result = original.apply(this, args);
                for (const a of entry.after) { const r = a.call(this, args, result); if (r !== undefined) result = r; }
                return result;
            };
        }
        const entry = box[name];
        entry[kind].push(cb); active++;
        return () => {
            const i = entry[kind].indexOf(cb);
            if (i < 0) return false;
            entry[kind].splice(i, 1); active--;
            if (!entry.before.length && !entry.after.length) { parent[name] = entry.original; delete box[name]; }
            return true;
        };
    };
    return { api: { before: patch("before"), after: patch("after") }, active: () => active };
}

// ---- Discord 354.6, simplified. Shapes copied from its source. ----
function makeDiscord(opt = {}) {
    const h = createElement;
    const memo = type => ({ type });
    class RowManager { generate(data) { return { rowType: data.rowType, message: { content: [] }, ...(data.highlight ? { backgroundHighlight: data.highlight } : {}) }; } }
    const Card = props => h("View", { ...props, style: [{ borderRadius: props.radius }, { backgroundColor: "card" }, props.style] });
    const group = p => h("Provider", { value: true }, h("View", { style: { flexShrink: 0 }, children: [p.title != null && h("Text", { accessibilityRole: "header", style: {} }, p.title), false,
        h("View", { style: [{ borderRadius: 16, overflow: "hidden" }, null], accessibilityRole: "none", accessibilityLabel: p.accessibilityLabel, children: p.children }), false] }));
    const files = {
        [P.bar]: { default: memo(p => h("Masked", { ...p })) },
        [P.shade]: { default: memo(() => h(Fragment, { children: [h("View", { style: [{}, { opacity: 0 }], pointerEvents: "box-only" }), h("Gradient", { style: [{ position: "absolute" }] }), h("View", { style: [{ position: "absolute" }] })] })) },
        [P.constants]: { YOU_BAR_HEIGHT: 56 },
        [P.chat]: { default: memo(() => h("Context", { channel: 1 }, h("View", { children: [null, h("Uploads", {}), h("Wrap", {}, h(Fragment, { children: [false, h("Scrim", {}),
            h("View", { style: [{ backgroundColor: "x", borderRadius: 24 }, false, false], onStartShouldSetResponder() { }, onResponderRelease() { }, onLayout() { }, children: [h("Reply", {}), false, h("View", {}, h("TextInput", { key: "field" }))] }), false] }))] }))) },
        [P.header]: { Header: memo(p => h("View", { style: [{ minHeight: 44 }, p.style] })) },
        [P.card]: { Card },
        [P.group]: { TableRowGroup: group },
        [P.sheet]: { BottomSheet: p => h("Sheet", p) },
        [P.blur]: { default: p => h("NativeBlur", p) },
        [P.index]: {}
    };
    if (opt.hubCopy) Object.assign(files[P.index], { Card, TableRowGroup: group });
    else Object.defineProperty(files[P.index], "Card", { get: () => files[P.card].Card, enumerable: true });
    const rows = { TableRow: p => h("Row", p, p.label, p.subLabel), TableRowGroup: p => h("Group", p), Stack: "Stack" };
    return { files, RowManager, rows, switches: { TableSwitchRow: p => h("SwitchRow", p, p.label) }, me: { id: "1" } };
}

function boot(opt = {}) {
    const time = opt.time || clock();
    const discord = opt.discord || makeDiscord(opt);
    (opt.missing || []).forEach(p => delete discord.files[p]);
    const patcher = makePatcher();
    const store = opt.store || {};
    const listeners = new Set();
    const reg = { calls: 0, setWrapperComponentProvider(p) { reg.calls++; reg.provider = p; } };
    const RN = {
        View: "View", Text: "Text", Image: "Image", ScrollView: "ScrollView", TextInput: "TextInput", TouchableOpacity: "Touchable", processColor: c => "n" + c,
        Animated: { View: "AnimatedView", Value: class { constructor(v) { this.v = v; } }, timing: () => ({ start() { if (opt.animationFails) throw new Error("no animation"); } }) },
        AppRegistry: opt.noRegistry ? {} : reg,
        AppState: { currentState: opt.appState || "active", addEventListener: (n, f) => { listeners.add(f); return { remove: () => listeners.delete(f) }; } }
    };
    // Same rules as Distra's src/lib/themes/index.ts.
    const state = opt.themeState || { installed: {}, selected: null, applied: 0 };
    const themes = {
        getSelectedTheme: () => state.selected ? state.installed[state.selected] || null : null,
        selectTheme(id) { if (id && !state.installed[id]) throw new Error("That theme isn't installed"); state.selected = id; state.applied++; },
        applyPluginTheme(id, m) {
            if (opt.themeFails) throw new Error("theme engine broke");
            if (m.spec !== 3 || !m.main || !m.display.name) throw new Error("Not a theme");
            state.installed["plugin:" + id] = { id: "plugin:" + id, manifest: JSON.parse(JSON.stringify(m)) };
            themes.selectTheme("plugin:" + id);
        },
        removeTheme(id) { if (state.selected === id) themes.selectTheme(null); delete state.installed[id]; }
    };
    const toasts = [], copied = [];
    const G = { distra: opt.noDistra ? undefined : { version: "1.0", loader: { discord: { version: "354.6" } }, metro: { findByFilePath: p => { if (opt.finderFails) throw new Error("finder broke"); return discord.files[p]; } }, themes: opt.noThemes ? undefined : themes, reload() { G.reloaded = true; } } };
    const vendetta = {
        plugin: { storage: store }, patcher: patcher.api, logger: { warn() { } }, ui: { toasts: { showToast: m => toasts.push(m) } },
        metro: {
            common: { React, ReactNative: RN, clipboard: { setString: t => copied.push(t) } },
            findByName: n => n === "RowManager" && !opt.noRows ? discord.RowManager : undefined,
            findByStoreName: n => n === "UserStore" ? { getCurrentUser: () => discord.me } : n === "ThemeStore" ? { theme: "darker" } : undefined,
            findByProps: (...p) => opt.noSettingsUi ? undefined : p.includes("TableSwitchRow") ? discord.switches : discord.rows
        }
    };
    const FakeDate = class extends Date { }; FakeDate.now = time.now;
    const plugin = new Function("globalThis", "setTimeout", "clearTimeout", "Date", "fetch", "XMLHttpRequest", "WebSocket", "return vendetta=>{return " + code + "\n}")(
        G, time.setTimeout, time.clearTimeout, FakeDate, ...Array(3).fill(() => { throw new Error("network used"); }))(vendetta);
    plugin.onLoad();
    const env = { plugin, store, time, discord, patcher, state, reg, listeners, toasts, copied, G, files: discord.files };
    env.settings = () => mount(createElement(plugin.settings, {}));
    env.status = () => { const s = env.settings(); return Object.fromEntries(all(s.tree, n => n.type === "Row").map(n => [n.props.label, n.props.subLabel])); };
    env.press = (label, value) => {
        const node = all(env.settings().tree, n => n.props.label === label || n.props.accessibilityLabel === label)[0];
        assert(node, "no control " + label);
        (node.props.onValueChange || node.props.onPress)(value);
    };
    return env;
}
/** Every function a patch could touch, to prove that turning off brings the originals back. */
const originals = d => [d.files[P.bar].default.type, d.files[P.shade].default.type, d.files[P.chat].default.type, d.files[P.header].Header.type, d.files[P.card].Card, d.files[P.group].TableRowGroup, d.files[P.sheet].BottomSheet, d.RowManager.prototype.generate];
const row = (env, author = "1", more = {}) => new env.discord.RowManager().generate({ rowType: 1, message: { author: { id: author } }, ...more });
const glassIn = tree => all(tree, n => n.type === "View" && flat(n.props.style).zIndex === -1);

let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n     " + (e && e.stack || e).split("\n").slice(0, 4).join("\n     ")); } }

// ---- Files ----
test("manifest matches index.js", () => {
    assert.equal(manifest.hash, crypto.createHash("sha256").update(code).digest("hex"));
    assert.equal(manifest.main, "index.js");
    assert(code.includes('var VERSION = "' + manifest.version + '"'));
});
test("index.js is one expression, as Distra needs", () => assert(code.startsWith("(")));
test("no network calls, no token, no hidden code", () => {
    for (const bad of [/\bfetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /getToken/, /\btoken\b.*Store/i, /\beval\s*\(/, /new Function/, /https?:\/\//]) assert(!bad.test(code), String(bad));
    assert(Math.max(...code.split("\n").map(l => l.length)) < 400);
});

// ---- Normal start ----
test("starts by itself and hooks every area", () => {
    const env = boot(), s = env.status();
    for (const label of ["Floating bar", "Fade under the bar", "Chat input", "Headers", "Cards", "Settings groups", "Sheets", "My messages"]) assert(s[label].startsWith("hooked"), label + ": " + s[label]);
    assert.equal(env.state.selected, "plugin:dewglass");
    assert.equal(s["Native blur"], "found");
    assert.equal(s["Colors and wallpaper"], "applied");
    assert(!("Error" in s));
});
test("floating bar becomes a glass pill with native blur", () => {
    const env = boot(), out = mount(createElement(env.files[P.bar].default, { barWidth: 300 })).tree;
    assert.equal(flat(out.props.style).width, 300);
    assert.equal(flat(out.props.style).height, 56);
    assert.equal(glassIn(out).length, 1);
    assert.equal(all(out, n => n.type === "NativeBlur").length, 1);
});
test("floating bar keeps Discord's shape while something is docked to it", () => {
    const env = boot();
    assert.equal(mount(createElement(env.files[P.bar].default, { barWidth: 300, condensedReason: "quest-bar" })).tree.type, "Masked");
});
test("the touch blocker under the bar is unchanged", () => {
    const env = boot(), parts = env.files[P.shade].default.type().props.children;
    assert.equal(flat(parts[0].props.style).opacity, 0);
    assert.equal(flat(parts[1].props.style).opacity, 0.45);
});
test("chat input gets glass, and the text field keeps its place and touch handlers", () => {
    const env = boot(), out = mount(createElement(env.files[P.chat].default, {})).tree;
    const box = all(out, n => n.props.onResponderRelease)[0];
    assert.equal(flat(box.props.style).backgroundColor, "transparent");
    assert.equal(box.props.children.length, 4);
    assert.equal(all(box.props.children[2], n => n.type === "TextInput").length, 1);
    assert.equal(glassIn(box).length, 1);
    assert(glassIn(box).every(n => n.props.pointerEvents === "none"));
});
test("headers are rounded, with one stable style object", () => {
    const env = boot(), call = () => env.files[P.header].Header.type({ navigation: 1 }).props.style[1];
    assert.equal(flat(call()).borderBottomLeftRadius, 24);
    assert.equal(call(), call());
});
test("cards and settings groups get edges and rounder corners", () => {
    const env = boot();
    assert.equal(flat(env.files[P.card].Card({}).props.style).borderRadius, 22);
    assert.equal(flat(env.files[P.card].Card({ radius: 8 }).props.style).borderRadius, 8);
    assert.equal(flat(env.files[P.card].Card({ border: "none" }).props.style).borderWidth, undefined);
    const out = env.files[P.group].TableRowGroup({ title: "T", children: "x" });
    const box = all(out, n => "accessibilityLabel" in n.props)[0];
    assert.equal(flat(box.props.style).borderRadius, 22);
});
test("a component copied into the design index is patched too, once", () => {
    const env = boot({ hubCopy: true }), out = env.files[P.index].Card({});
    assert.equal(flat(out.props.style).borderRadius, 22);
    assert.equal(all(boot().files[P.index].Card({}), n => n.props.style.length === 3).length, 1);
    env.plugin.onUnload();
    assert.equal(flat(env.files[P.index].Card({}).props.style).borderRadius, undefined);
});
test("plain sheets get glass, sheets with their own background keep it", () => {
    const env = boot(), Sheet = env.files[P.sheet].BottomSheet, own = () => null;
    const Back = Sheet({}).props.backgroundComponent;
    assert.equal(glassIn(mount(createElement(Back, { style: { top: 0 } })).tree).length, 1);
    assert.equal(Sheet({ backgroundComponent: own }).props.backgroundComponent, own);
    assert.equal(Sheet({ borderGradient: ["a"] }).props.backgroundComponent, undefined);
});
test("only my own messages are tinted, and other highlights win", () => {
    const env = boot();
    assert(row(env).backgroundHighlight.backgroundColor.startsWith("n#"));
    assert.equal(row(env, "2").backgroundHighlight, undefined);
    assert.equal(row(env, "1", { highlight: { backgroundColor: 5 } }).backgroundHighlight.backgroundColor, 5);
    assert.equal(new env.discord.RowManager().generate({ rowType: 2 }).backgroundHighlight, undefined);
});
test("wallpaper is a valid picture made on the device", () => {
    const env = boot(), url = env.state.installed["plugin:dewglass"].manifest.main.background.url;
    const png = Buffer.from(url.split(",")[1], "base64");
    assert.equal(png.slice(0, 8).toString("hex"), "89504e470d0a1a0a");
    let at = 8, data;
    while (at < png.length) {
        const n = png.readUInt32BE(at), type = png.slice(at + 4, at + 8).toString();
        if (type === "IDAT") data = png.slice(at + 8, at + 8 + n);
        if (zlib.crc32) assert.equal(png.readUInt32BE(at + 8 + n), zlib.crc32(png.slice(at + 4, at + 8 + n)));
        at += n + 12;
    }
    assert.equal(zlib.inflateSync(data).length, 64 * (30 * 3 + 1));
});
test("theme values are all plain colors", () => {
    for (const id of ["dew", "dusk", "moss", "ember", "ink", "frost"]) {
        const m = boot({ store: { preset: id } }).state.installed["plugin:dewglass"].manifest.main;
        for (const v of [...Object.values(m.raw), ...Object.values(m.semantic)]) assert(/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(v), v);
        assert.equal(m.type, id === "frost" ? "light" : "dark");
    }
});
test("text stays readable on the glass and the wallpaper, in every preset and strength", () => {
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const lum = c => c.map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    let worst = 99;
    for (const id of ["dew", "dusk", "moss", "ember", "ink", "frost"]) for (const strength of [0, 25, 60, 80, 100]) {
        const m = boot({ store: { preset: id, strength } }).state.installed["plugin:dewglass"].manifest.main;
        const png = Buffer.from(m.background.url.split(",")[1], "base64");
        const px = zlib.inflateSync(png.slice(41, png.length - 16));
        const text = rgb(m.type === "light" ? "#10192a" : "#f4f7fb");
        const fill = m.semantic.MOBILE_CHATINPUT_BACKGROUND_DEFAULT, a = parseInt(fill.slice(7), 16) / 255;
        for (let y = 0; y < 64; y += 3) for (let x = 0; x < 30; x += 3) {
            const o = y * 91 + 1 + x * 3, wall = [px[o], px[o + 1], px[o + 2]];
            const onGlass = rgb(fill).map((v, i) => v * a + wall[i] * (1 - a));
            worst = Math.min(worst, ratio(text, wall), ratio(text, onGlass));
        }
        // Glass over a worst case: a white (or black) picture right behind it.
        const behind = m.type === "light" ? 0 : 255;
        assert(ratio(text, rgb(fill).map(v => v * Math.min(0.96, a + 0.06) + behind * (1 - Math.min(0.96, a + 0.06)))) > 3, id + strength);
        assert(ratio(rgb("#ffffff"), rgb(m.semantic.CONTROL_PRIMARY_BACKGROUND_DEFAULT)) >= 4.5, id + " button");
    }
    assert(worst >= 4.5, "worst contrast " + worst.toFixed(2));
});

// ---- Launch screen ----
const launch = env => mount(createElement(env.reg.provider({ rootTag: 1 }), {}, createElement("Discord", {})));
test("launch screen shows, never takes touches and goes away", () => {
    const env = boot(), m = launch(env);
    assert(texts(m.tree).includes("Dewglass"));
    assert.equal(all(m.tree, n => n.type === "AnimatedView")[0].props.pointerEvents, "none");
    assert.equal(all(m.tree, n => n.type === "Discord").length, 1);
    env.time.tick(1800); m.render();
    assert(!texts(m.tree).includes("Dewglass"));
    assert.equal(all(m.tree, n => n.type === "Discord").length, 1);
});
test("launch screen goes away when the animation breaks", () => {
    const env = boot({ animationFails: true }), m = launch(env);
    env.time.tick(1800); m.render();
    assert(!texts(m.tree).includes("Dewglass"));
});
test("launch wrapper stays the same for the first screen and is not used for others", () => {
    const env = boot(), first = env.reg.provider({ rootTag: 1 });
    assert.equal(env.reg.provider({ rootTag: 2 }), null);
    env.plugin.onUnload();
    assert.equal(env.reg.provider({ rootTag: 1 }), first);
});
test("no launch screen when off, when enabled late, or without the wrapper", () => {
    assert.equal(boot({ store: { launchScreen: false } }).reg.calls, 0);
    const late = boot(); late.time.tick(20000);
    assert.equal(late.reg.provider({ rootTag: 1 }), null);
    assert.equal(boot({ noRegistry: true }).status()["Launch screen"], "not available");
});

// ---- Off, on and reset ----
test("turning off restores every function and the old theme, and on works again", () => {
    const discord = makeDiscord(), before = originals(discord);
    const themeState = { installed: { mine: { id: "mine", manifest: {} } }, selected: "mine", applied: 0 };
    const env = boot({ discord, themeState });
    assert.notDeepStrictEqual(originals(discord), before);
    env.press("Dewglass", false);
    originals(discord).forEach((f, i) => assert.equal(f, before[i]));
    assert.equal(env.patcher.active(), 0);
    assert.equal(themeState.selected, "mine");
    assert(!themeState.installed["plugin:dewglass"]);
    env.press("Dewglass", true);
    assert.equal(env.patcher.active(), 8);
    assert.equal(themeState.selected, "plugin:dewglass");
});
test("unloading the plugin restores everything and leaves no timers", () => {
    const discord = makeDiscord(), before = originals(discord), env = boot({ discord });
    env.plugin.onUnload();
    originals(discord).forEach((f, i) => assert.equal(f, before[i]));
    assert.equal(env.state.selected, null);
    assert.equal(env.time.pending(), 0);
    assert.equal(env.listeners.size, 0);
});
test("a previous theme that was deleted meanwhile falls back to Discord's own", () => {
    const env = boot({ themeState: { installed: { mine: { id: "mine", manifest: {} } }, selected: "mine", applied: 0 } });
    delete env.state.installed.mine;
    env.plugin.onUnload();
    assert.equal(env.state.selected, null);
});
test("the look survives a restart without applying it twice", () => {
    const store = {}, a = boot({ store }); a.time.tick(9000);
    const applied = a.state.applied, b = boot({ store, themeState: a.state });
    assert.equal(b.state.applied, applied);
    assert.equal(b.status()["Colors and wallpaper"], "applied");
});
test("a theme the person picks while Dewglass runs is not overwritten when turning off", () => {
    const env = boot(); env.state.installed.other = { id: "other", manifest: {} }; env.state.selected = "other";
    env.plugin.onUnload();
    assert.equal(env.state.selected, "other");
});
test("reset turns it off, clears settings and stays off after a restart", () => {
    const discord = makeDiscord(), before = originals(discord), env = boot({ discord, store: { preset: "ember", strength: 100, areas: { cards: false } } });
    env.press("Reset to normal Discord");
    originals(discord).forEach((f, i) => assert.equal(f, before[i]));
    assert.deepEqual([env.store.enabled, env.store.preset, env.store.strength, env.store.areas.cards], [false, "dew", 60, true]);
    const next = boot({ store: env.store });
    assert.equal(next.patcher.active(), 0);
    assert.equal(next.state.selected, null);
});
test("every area can be turned off by itself", () => {
    const env = boot();
    const off = { "Floating bar": () => env.files[P.bar].default.type({ barWidth: 300 }).type === "Masked", "Sheets": () => !env.files[P.sheet].BottomSheet({}).props.backgroundComponent, "Tint my messages": () => !row(env).backgroundHighlight,
        "Headers": () => !env.files[P.header].Header.type({}).props.style[1], "Cards and lists": () => flat(env.files[P.card].Card({}).props.style).borderRadius === undefined, "Chat input": () => !glassIn(mount(createElement(env.files[P.chat].default, {})).tree).length };
    for (const [label, isOff] of Object.entries(off)) { assert(!isOff(), label + " on"); env.press(label, false); assert(isOff(), label + " off"); }
    env.press("Buttons", false); env.press("Chat wallpaper", false); env.press("Colors", false); env.time.tick(500);
    assert.equal(env.state.selected, null);
});

// ---- Safe mode ----
test("a crash while starting leads to safe mode with nothing changed", () => {
    const store = {}, first = boot({ store }); first.time.tick(3000);
    assert.equal(store.booting, true);
    const discord = makeDiscord(), before = originals(discord), second = boot({ store, discord, themeState: first.state });
    assert.equal(store.safeMode, true);
    originals(discord).forEach((f, i) => assert.equal(f, before[i]));
    assert.equal(second.state.selected, null);
    assert.equal(second.reg.calls, 0);
    assert.equal(second.status()["Dewglass 1.0.0"], "Safe mode");
    const third = boot({ store });
    assert.equal(third.patcher.active(), 0, "safe mode stays until the person leaves it");
    third.press("Start Dewglass again");
    assert.equal(third.patcher.active(), 8);
    assert.equal(store.safeMode, false);
});
test("a good start, or leaving the app early, does not lead to safe mode", () => {
    const store = {}, a = boot({ store }); a.time.tick(8500);
    assert.equal(store.booting, false);
    const b = boot({ store }); [...b.listeners][0]("background");
    assert.equal(store.booting, false);
    boot({ store }).time.tick(9000);
    assert.equal(store.safeMode, false);
});
test("a start in the background only counts once the app opens", () => {
    const store = {}, env = boot({ store, appState: "background" });
    assert.equal(store.booting, false);
    [...env.listeners][0]("active");
    assert.equal(store.booting, true);
});

// ---- Things missing or broken ----
for (const [name, file] of Object.entries(P)) test("works without " + name, () => {
    const env = boot({ missing: [file] }), s = env.status();
    assert.equal(env.state.selected, "plugin:dewglass");
    assert(Object.values(s).filter(v => String(v).startsWith("hooked")).length >= 7);
    if (name === "blur") {
        const tree = mount(createElement(env.files[P.bar].default, { barWidth: 300 })).tree;
        assert.equal(s["Native blur"], "not found, using the fallback");
        assert.equal(all(tree, n => n.type === "NativeBlur").length, 0);
        assert.equal(glassIn(tree).length, 1);
    }
    if (name === "constants") assert.equal(env.files[P.bar].default.type({ barWidth: 300 }).type, "Masked");
});
test("nothing found at all: Discord starts normally and the status says so", () => {
    const env = boot({ missing: Object.values(P), noRows: true, noThemes: true, noRegistry: true, noSettingsUi: true });
    assert.equal(env.patcher.active(), 0);
    const t = texts(env.settings().tree).join("|");
    assert(t.includes("not found") && t.includes("not available in this version of Distra"));
});
test("without Distra's own API, or with a broken search, it does not throw", () => {
    boot({ noDistra: true }).settings();
    const env = boot({ finderFails: true });
    assert.equal(env.status()["Chat input"], "failed");
    assert(all(env.settings().tree, n => n.props.label === "Error").length > 0);
});
test("a broken theme engine leaves the shapes working", () => {
    const env = boot({ themeFails: true });
    assert.equal(env.status()["Colors and wallpaper"], "failed");
    assert.equal(env.patcher.active(), 8);
});
test("a component that changed shape is left alone", () => {
    const discord = makeDiscord();
    discord.files[P.chat].default.type = () => createElement("NewInput", {});
    discord.files[P.group].TableRowGroup = () => null;
    const env = boot({ discord });
    assert.equal(env.files[P.chat].default.type({}).type, "NewInput");
    assert.equal(env.files[P.group].TableRowGroup({}), null);
});
test("a read-only component is skipped and reported", () => {
    const discord = makeDiscord(), Card = discord.files[P.card].Card;
    Object.defineProperty(discord.files[P.card], "Card", { get: () => Card, configurable: false });
    const env = boot({ discord });
    assert.equal(env.status()["Cards"], "found, but locked");
    assert.equal(discord.files[P.card].Card, Card);
});
test("an area that keeps failing is switched off, and Discord's own result stays", () => {
    const env = boot();
    Object.defineProperty(env.discord, "me", { get() { throw new Error("store broke"); } });
    for (let i = 0; i < 5; i++) assert(row(env).message);
    assert.equal(env.status()["My messages"], "switched off after errors");
    assert.equal(row(env).backgroundHighlight, undefined);
});
test("native blur that crashes falls back to plain glass", () => {
    const discord = makeDiscord(); discord.files[P.blur].default = () => { throw new Error("no view"); };
    const env = boot({ discord }), draw = () => mount(createElement(env.files[P.bar].default, { barWidth: 300 })).tree;
    assert.equal(glassIn(draw()).length, 1);
    assert.equal(glassIn(draw()).length, 1);
    assert.equal(env.status()["Native blur"], "failed, using the fallback");
});
test("damaged settings are repaired", () => {
    const env = boot({ store: { preset: "nope", strength: "high", areas: 5, accent: 12, enabled: "yes" } });
    assert.deepEqual([env.store.preset, env.store.strength, env.store.accent, env.store.enabled], ["dew", 60, "", true]);
});

// ---- Settings page ----
test("presets, strength, tint and accent change the look", () => {
    const env = boot(), theme = () => env.state.installed["plugin:dewglass"].manifest.main, start = JSON.stringify(theme());
    env.press("Ember"); env.time.tick(300);
    const ember = JSON.stringify(theme()); assert.notEqual(ember, start);
    for (const label of ["100%", "Rose", "#5fd9a6"]) { const was = JSON.stringify(theme()); env.press(label); env.time.tick(300); assert.notEqual(JSON.stringify(theme()), was, label); }
    env.press("Frost (light)"); env.time.tick(300);
    assert.equal(theme().type, "light");
});
test("quick taps apply the theme once", () => {
    const env = boot(), was = env.state.applied;
    env.press("Dusk"); env.press("Moss"); env.press("Ink"); env.time.tick(500);
    assert.equal(env.state.applied, was + 1);
});
test("own accent color: good ones are kept, bad ones refused", () => {
    const env = boot(), page = env.settings(), field = () => all(page.render(), n => n.type === "TextInput")[0];
    field().props.onChangeText("zzz"); field().props.onSubmitEditing();
    assert.equal(env.store.accent, ""); assert.equal(env.toasts.length, 1);
    field().props.onChangeText("#F0A"); field().props.onSubmitEditing();
    assert.equal(env.store.accent, "#ff00aa");
});
test("the page works without Discord's setting rows", () => {
    const env = boot({ noSettingsUi: true }), t = texts(env.settings().tree);
    assert(t.includes("Dewglass: On") && t.includes("Reset to normal Discord"));
});
test("copy status and reload", () => {
    const env = boot(); env.press("Copy status"); assert(env.copied[0].includes("Chat input: hooked"));
    env.press("Reload Discord"); assert.equal(env.store.booting, false); env.time.tick(600); assert(env.G.reloaded);
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
