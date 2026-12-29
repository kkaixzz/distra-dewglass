"use strict";
// Checks for 2.6.1: Community Backgrounds behind a switch, the crash note and the 5 second launch screen.
// Run with: node tests/backgrounds-2.6.1.js
// This is a small simulation with its own clock. It cannot show what native code does on a real iPhone.
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert"), crypto = require("crypto");
const FILE = process.env.DEWGLASS || path.join(__dirname, "..", "index.js");
const code = fs.readFileSync(FILE, "utf8");
const NEW_PARTS = /FastImage|Video\.tsx|ImagePicker|NativeFileModule|FileManagerUtils|SettingBuilders/;
const LIST = "modules/channel_list_v2/native/components/ChannelListPanelBackdrop.tsx";

function makeReact() {
    let now = null;
    const Fragment = Symbol("Fragment");
    function hook(make) { const i = now.at++; if (!(i in now.hooks)) now.hooks[i] = make(); return now.hooks[i]; }
    // A plain function, like in React itself: the plugin calls it with .call(this, props).
    function Component(props) { this.props = props; }
    const React = {
        Component, Fragment,
        createElement(type, props, ...kids) {
            const all = Object.assign({}, props), key = all.key;
            delete all.key;
            if (kids.length) all.children = kids.length === 1 ? kids[0] : kids;
            return { $el: true, type, key: key === undefined ? null : String(key), props: all };
        },
        cloneElement(el, props, ...kids) { return React.createElement(el.type, Object.assign({ key: el.key === null ? undefined : el.key }, el.props, props), ...kids); },
        createContext(value) { const c = { value }; c.Provider = { $provider: c }; return c; },
        useContext(c) { hook(() => ({})); return c.value; },
        useState(first) { const root = now.root; const cell = hook(() => { const v = [typeof first === "function" ? first() : first]; v[1] = (next) => { v[0] = typeof next === "function" ? next(v[0]) : next; root.dirty = true; }; return v; }); return [cell[0], cell[1]]; },
        useReducer(reduce, first) { const s = React.useState(first); return [s[0], () => s[1]((n) => reduce(n))]; },
        useRef(first) { return hook(() => ({ current: first })); },
        useEffect(run, deps) {
            const e = hook(() => ({ effect: true }));
            if (!e.deps || !deps || deps.some((d, i) => d !== e.deps[i])) now.root.queue.push(() => { if (e.clean) e.clean(); e.clean = run(); });
            e.deps = deps;
        }
    };
    React.useLayoutEffect = React.useEffect;
    React.mount = function (element) {
        const root = { cells: new Map(), queue: [], dirty: true, out: null };
        function walk(el, where, seen) {
            if (el === null || el === undefined || typeof el === "boolean") return [];
            if (Array.isArray(el)) return el.flatMap((kid, i) => walk(kid, where + "/" + (kid && kid.key || i), seen));
            if (!el.$el) return [String(el)];
            const { type, props } = el, id = where + ":" + (typeof type === "function" ? type.name : "");
            if (type === Fragment) return walk(props.children, id, seen);
            if (type && type.$provider) { const c = type.$provider, before = c.value; c.value = props.value; try { return walk(props.children, id, seen); } finally { c.value = before; } }
            if (typeof type === "function") {
                seen.add(id);
                if (!root.cells.has(id)) root.cells.set(id, { hooks: [], root });
                const cell = root.cells.get(id);
                if (type.prototype && type.prototype.render) {
                    const made = cell.made || (cell.made = new type(props));
                    made.props = props;
                    try { return walk(made.render(), id, seen); } catch (e) { made.state = type.getDerivedStateFromError(e); made.componentDidCatch(e); return walk(made.render(), id, seen); }
                }
                const before = now; now = cell; cell.at = 0;
                let result; try { result = type(props); } finally { now = before; }
                return walk(result, id, seen);
            }
            return [{ type: String(type), props, kids: walk(props.children, id, seen) }];
        }
        root.update = function () {
            for (let n = 0; root.dirty; n++) {
                assert(n < 50, "endless redraw");
                root.dirty = false;
                const seen = new Set();
                root.out = walk(element, "", seen);
                for (const [id, cell] of root.cells) if (!seen.has(id)) { cell.hooks.forEach((e) => e && e.clean && e.clean()); root.cells.delete(id); }
                root.queue.splice(0).forEach((run) => run());
            }
            return root;
        };
        root.unmount = function () { root.cells.forEach((cell) => cell.hooks.forEach((e) => e && e.clean && e.clean())); root.cells.clear(); };
        root.all = function () { const list = []; (function go(nodes) { nodes.forEach((n) => { if (n && n.type) { list.push(n); go(n.kids); } }); })(root.update().out); return list; };
        return root.update();
    };
    return React;
}

/** One start of Discord. `store` stays between starts, like the settings on the phone. */
function boot(store, options) {
    options = options || {};
    const React = makeReact(), timers = new Map(), env = { store, paths: [], fetched: [], loops: 0, runs: [], roots: [], hooked: 0, listeners: [], marks: [] };
    let clock = 0, ids = 0;
    class Value { constructor(v) { this.v = v; } setValue(v) { this.v = v; } interpolate(o) { return { animated: true, range: o.outputRange }; } }
    const Animated = {
        Value, View: "Animated.View",
        timing(value, config) { const run = { config, started: false, stopped: false, start() { run.started = true; }, stop() { run.stopped = true; } }; env.runs.push(run); return run; },
        loop(inner) { return { start() { env.loops++; }, stop() { env.loops--; } }; },
        parallel() { return { start() { }, stop() { } }; }, spring() { return Animated.timing(null, {}); }
    };
    const state = { currentState: "active", addEventListener(name, fn) { env.listeners.push(fn); return { remove() { env.listeners = env.listeners.filter((x) => x !== fn); } }; } };
    env.app = (next) => { state.currentState = next; env.listeners.slice().forEach((fn) => fn(next)); };
    const RN = {
        View: "View", Image: "Image", Text: "Text", ScrollView: "ScrollView", TextInput: "TextInput", TouchableOpacity: "TouchableOpacity", Animated, Easing: { linear: (t) => t }, AppState: state,
        Dimensions: { get: () => ({ width: 390, height: 844 }) }, StyleSheet: { hairlineWidth: 0.33 }, StatusBar: { setBarStyle() { } }, PixelRatio: { getFontScale: () => 1 },
        AppRegistry: { setWrapperComponentProvider(fn) { env.wrapper = fn; } }
    };
    const modules = { [LIST]: { default: () => React.createElement("Panel", null, React.createElement("Gradient", { offsetX: 0, offsetY: 0 }), React.createElement("View", { style: {} }), React.createElement("View", null)) } };
    const vendetta = {
        plugin: { storage: store },
        logger: { warn() { } },
        ui: { toasts: { showToast() { } } },
        utils: { safeFetch(url) { env.fetched.push(url); return Promise.resolve({ ok: true, text: () => Promise.resolve(options.list || '{"backgrounds":[]}') }); } },
        patcher: {},
        metro: {
            common: { React, ReactNative: RN, clipboard: { setString() { }, getString: () => "" }, url: { openURL() { } } },
            findByProps(...names) {
                if (names[0] === "TableRow") return { TableRow: "TableRow", TableRowGroup: "TableRowGroup", Stack: "Stack" };
                if (names[0] === "TableSwitchRow") return { TableSwitchRow: "TableSwitchRow" };
                return undefined;
            },
            findByName: () => undefined,
            findByStoreName: (name) => name === "AccessibilityStore" ? { useReducedMotion: false, addChangeListener() { }, removeChangeListener() { } } : name === "ThemeStore" ? { theme: "dark" } : undefined
        }
    };
    ["before", "after", "instead"].forEach((kind) => {
        vendetta.patcher[kind] = (name, object, fn) => {
            const original = object[name];
            env.hooked++;
            object[name] = function (...args) {
                if (kind === "before") return original.apply(this, fn(args) || args);
                const out = original.apply(this, args), next = fn(args, out);
                return next === undefined ? out : next;
            };
            return () => { env.hooked--; object[name] = original; };
        };
    });
    const sandbox = {
        vendetta, console, JSON, Math, Promise,
        setTimeout(fn, ms) { timers.set(++ids, { fn, at: clock + (ms || 0) }); return ids; },
        clearTimeout(id) { timers.delete(id); },
        Date: class extends Date { constructor(...a) { super(...(a.length ? a : [1e12 + clock])); } static now() { return 1e12 + clock; } },
        distra: { version: "0.1.4", metro: { findByFilePath(p) { env.paths.push(p); return modules[p]; } } }
    };
    sandbox.globalThis = sandbox;
    env.timers = timers;
    env.pass = function (ms) {
        const end = clock + ms;
        for (;;) {
            const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
            if (!due) break;
            clock = Math.max(clock, due[1].at);
            timers.delete(due[0]);
            due[1].fn();
            env.roots.forEach((r) => r.update());
        }
        clock = end;
    };
    env.mount = (el) => { const r = React.mount(el); env.roots.push(r); return r; };
    env.leave = (r) => { r.unmount(); env.roots = env.roots.filter((x) => x !== r); };
    /** Everything drawn behind the channel list now. */
    env.list = () => { const r = React.mount(React.createElement(function List() { return modules[LIST].default(); })); r.update(); const nodes = r.all(); env.lastList = r; env.roots.push(r); return nodes; };
    env.shows = () => { const nodes = env.list(); env.leave(env.lastList); return nodes.some((n) => n.props.accessibilityElementsHidden === true); };
    env.page = () => env.mount(React.createElement(env.plugin.settings));
    env.React = React;
    env.plugin = vm.runInNewContext(code, sandbox);
    env.plugin.onLoad();
    return env;
}
const row = (r, label) => r.all().find((n) => (n.props.label || n.props.accessibilityLabel) === label);
function press(r, label) { const n = row(r, label); assert(n, "no row: " + label); n.props.onPress(); r.update(); }
function flip(r, value) { row(r, "Community Backgrounds").props.onValueChange(value); r.update(); }
const settle = () => new Promise((done) => setImmediate(() => setImmediate(done)));
const RAIN = { name: "Rain", type: "scene", colors: ["#0d1721", "#162735"], glow: [], layers: [{ kind: "rain", color: "#cfe0ee", opacity: 0.5, amount: 0.65, speed: 1, seed: 1 }] };
const copy = (x) => JSON.parse(JSON.stringify(x));
const old = (more) => Object.assign({ version: "2.6.0", enabled: true, stopped: false, booting: false, moveBackground: true, dim: 0, background: copy(RAIN), myBackgrounds: [{ id: "b1", back: copy(RAIN) }] }, more);

function flat(style) { return Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : style || {}; }
function checkNodes(nodes) {
    nodes.forEach((n) => {
        const style = flat(n.props.style);
        (function look(v, name) {
            if (typeof v === "number") assert(Number.isFinite(v), name + " is " + v);
            else if (v === undefined && name) assert(["transform"].indexOf(name) === -1, name + " is undefined");
            else if (v && typeof v === "object") Object.keys(v).forEach((k) => look(v[k], k));
        })(style, "");
        if (/color$/i.test("backgroundColor") && style.backgroundColor) assert(/^(#[0-9a-f]{6}([0-9a-f]{2})?|transparent)$/i.test(style.backgroundColor), style.backgroundColor);
        if (n.type === "Image") assert(typeof n.props.source.uri === "string" && /^(data:image\/png;base64,|https:)/.test(n.props.source.uri), "picture source");
    });
}

const tests = [];
const test = (name, run) => tests.push([name, run]);

test("fresh install: off, and nothing of backgrounds runs", () => {
    const store = {}, e = boot(store);
    assert.strictEqual(store.backgroundsOn, false);
    const page = e.page();
    e.pass(60000);
    assert(!e.shows());
    assert(row(page, "Community Backgrounds") && !row(page, "Choose a background"));
    assert.deepStrictEqual(e.paths.filter((p) => NEW_PARTS.test(p)), []);
    assert.deepStrictEqual(e.fetched, []);
    assert.strictEqual(e.loops, 0);
    assert(!("backgroundTrial" in store), "no crash note while off");
    assert.strictEqual(e.listeners.length, 0);
});
test("update from 2.6.0 with a saved moving scene: off, nothing drawn, own backgrounds kept", () => {
    const store = old(), e = boot(store);
    assert(!e.shows());
    e.page();
    e.pass(60000);
    assert(!e.shows());
    assert.strictEqual(store.backgroundsOn, false);
    assert.strictEqual(store.myBackgrounds.length, 1);
    assert.deepStrictEqual(e.fetched, []);
    assert.strictEqual(e.loops, 0);
});
test("switch on: the note is saved a second before anything is drawn, and goes after 8 seconds", () => {
    const store = old(), e = boot(store), page = e.page();
    e.pass(20000);
    flip(page, true);
    assert.strictEqual(store.backgroundTrial, true);
    e.pass(999);
    assert(!e.shows(), "drawn too early");
    e.pass(1);
    assert(e.shows());
    assert.strictEqual(store.backgroundTrial, true);
    e.pass(8000);
    assert.strictEqual(store.backgroundTrial, false);
    assert(e.shows());
    flip(page, false);
    assert(!e.shows());
});
test("a crash after applying: next start has backgrounds off, Dewglass itself runs", () => {
    const store = old(), e = boot(store), page = e.page();
    e.pass(20000);
    flip(page, true);
    e.pass(1500);
    const next = copy(store), again = boot(next); // Discord died here
    assert.strictEqual(next.backgroundsOn, false);
    assert.strictEqual(next.background, null);
    assert.strictEqual(next.backgroundTrial, false);
    assert.strictEqual(next.safeMode, false);
    assert.strictEqual(next.myBackgrounds.length, 1);
    again.pass(60000);
    assert(!again.shows());
    assert(/Switched off, because/.test(row(again.page(), "Community Backgrounds").props.subLabel));
});
test("start with the switch on: nothing for 9 seconds", () => {
    const store = old({ version: "2.6.1", backgroundsOn: true }), e = boot(store);
    e.pass(8999);
    assert(!e.shows());
    e.pass(1);
    assert(e.shows());
});
test("crash while starting: safe mode, and backgrounds off", () => {
    const store = old({ backgroundsOn: true, booting: true }), e = boot(store);
    assert.strictEqual(store.safeMode, true);
    assert.strictEqual(store.backgroundsOn, false);
    assert.strictEqual(store.background, null);
    e.pass(60000);
    assert(!e.shows());
});
test("going to the background is not a crash, coming back continues", () => {
    const store = old(), e = boot(store), page = e.page();
    e.pass(20000);
    flip(page, true);
    e.app("background");
    assert.strictEqual(store.backgroundTrial, false);
    e.pass(30000);
    assert(!e.shows());
    e.app("active");
    assert.strictEqual(store.backgroundTrial, true);
    e.pass(1000);
    assert(e.shows());
    e.app("background");
    assert.strictEqual(store.backgroundTrial, false);
    e.app("active");
    assert.strictEqual(store.backgroundTrial, false);
    assert.strictEqual(e.listeners.length, 0);
});
test("broken saved backgrounds never stop a start and are never drawn", () => {
    const layer = (more) => Object.assign(copy(RAIN), { layers: [Object.assign({ kind: "rain" }, more)] });
    [5, "x", [], {}, { name: "a" }, Object.assign(copy(RAIN), { colors: [null] }), Object.assign(copy(RAIN), { layers: "no" }), layer({ speed: NaN }), layer({ amount: "1" }), layer({ kind: "constructor" }), layer({ opacity: Infinity }),
        { name: "v", type: "video", url: "https://a.com/b.mp4" }, { name: "g", type: "gif", url: "https://a.com/b.gif" }, { name: "g", type: "image", url: "https://a.com/b.gif" }, { name: "f", type: "image", file: "../x.png" },
        { name: "l", type: "image", url: "http://a.com/b.png" }, { name: "j", type: "image", url: "javascript:alert(1)" }].forEach((bad) => {
        const e = boot(old({ version: "2.6.1", backgroundsOn: true, background: bad }));
        e.pass(20000);
        assert(!e.shows(), JSON.stringify(bad));
        assert(e.hooked > 0, "Dewglass runs");
    });
});
test("page: previews wait for the note, all ten scenes are still, plain and have valid values", async () => {
    const store = old({ version: "2.6.1", backgroundsOn: true, background: null }), e = boot(store), page = e.page();
    e.pass(20000);
    press(page, "Choose a background");
    assert.deepStrictEqual(e.fetched, []);
    assert.strictEqual(store.backgroundTrial, true);
    assert(!row(page, "Preview of Night Rain"));
    e.pass(3000);
    await settle();
    assert.strictEqual(e.fetched.length, 1);
    const shown = page.all().filter((n) => /^Preview of /.test(n.props.accessibilityLabel || "") && n.kids.length);
    assert.strictEqual(shown.length, 10);
    checkNodes(page.all());
    assert(!page.all().some((n) => n.type === "Animated.View"));
    assert.strictEqual(e.loops, 0);
    e.pass(60000);
    assert.strictEqual(store.backgroundTrial, true, "kept while the page is open");
    press(page, "Back to Dewglass settings");
    e.pass(8000);
    assert.strictEqual(store.backgroundTrial, false);
    assert.deepStrictEqual(e.paths.filter((p) => NEW_PARTS.test(p)), []);
});
test("every scene behind the list: only views and pictures, valid values", async () => {
    const e0 = boot(old({ version: "2.6.1", backgroundsOn: true })), p0 = e0.page();
    e0.pass(20000);
    press(p0, "Choose a background");
    e0.pass(3000);
    const names = p0.all().map((n) => n.props.accessibilityLabel || "").filter((t) => /^Apply /.test(t));
    assert.strictEqual(names.length, 10);
    names.forEach((name) => {
        press(p0, name);
        e0.pass(1000);
        const nodes = e0.list();
        e0.leave(e0.lastList);
        assert(nodes.some((n) => n.props.accessibilityElementsHidden));
        checkNodes(nodes);
        nodes.forEach((n) => assert(["View", "Image", "Panel", "Gradient"].indexOf(n.type) !== -1, n.type));
    });
    assert.strictEqual(e0.loops, 0);
});
test("community list: at most 24, bad entries left out, broken or huge lists do not matter", async () => {
    const many = JSON.stringify({ backgrounds: [{ evil: 1 }, null].concat(Array.from({ length: 300 }, (_, i) => Object.assign(copy(RAIN), { name: "N" + i }))) });
    for (const [list, count] of [[many, 22], ["{", 0], ["[]", 0], ['{"backgrounds":5}', 0], ['{"backgrounds":[' + " ".repeat(400001) + "]}", 0]]) {
        const e = boot(old({ version: "2.6.1", backgroundsOn: true, background: null }), { list }), page = e.page();
        press(page, "Choose a background");
        e.pass(1000);
        await settle();
        page.update();
        assert.strictEqual(page.all().filter((n) => /^Save a copy of/.test(n.props.accessibilityLabel || "")).length, count);
        assert(row(page, "Apply Night Rain"));
    }
});
test("a picture link is a plain picture and only loads while the switch is on", () => {
    const back = { name: "P", type: "image", url: "https://example.org/a.jpg" }, e = boot(old({ version: "2.6.1", backgroundsOn: true, background: back })), page = e.page();
    e.pass(20000);
    const has = () => { const n = e.list(); e.leave(e.lastList); return n.filter((x) => x.type === "Image").map((x) => x.props.source.uri).includes(back.url); };
    assert(has());
    flip(page, false);
    assert(!has());
});
test("launch screen: there for 5 seconds, then gone, animations stopped, no timer left", () => {
    const e = boot({ version: "2.6.1", stopped: false }), Root = e.wrapper({ rootTag: 1 });
    const r = e.mount(e.React.createElement(Root, null, e.React.createElement("Discord")));
    const there = () => r.all().some((n) => n.kids.includes("Dewglass"));
    assert(there() && r.all().some((n) => n.type === "Discord"));
    assert.strictEqual(r.all().find((n) => n.type === "Animated.View").props.pointerEvents, "none");
    e.pass(4999);
    assert(there(), "gone too early");
    e.pass(1);
    assert(!there(), "still there");
    assert(r.all().some((n) => n.type === "Discord"));
    assert.strictEqual(e.runs.length, 2);
    assert(e.runs.every((run) => run.started && run.stopped));
    e.pass(10000);
    assert.strictEqual(e.timers.size, 0);
});
test("launch screen: leaving early stops everything", () => {
    const e = boot({ version: "2.6.1", stopped: false }), Root = e.wrapper({ rootTag: 1 }), r = e.mount(e.React.createElement(Root, null));
    e.pass(1000);
    e.leave(r);
    assert(e.runs.length === 1 && e.runs[0].stopped);
    e.pass(8000);
    assert.strictEqual(e.runs.length, 1);
});
test("turning the plugin off removes patches, timers, listeners and the note", () => {
    const store = old(), e = boot(store), page = e.page();
    e.pass(20000);
    flip(page, true);
    e.pass(1200);
    e.plugin.onUnload();
    assert.strictEqual(e.hooked, 0);
    assert.strictEqual(e.listeners.length, 0);
    assert.strictEqual(store.backgroundTrial, false);
    assert.strictEqual(e.timers.size, 0);
    assert(!e.shows());
});
test("reset switches backgrounds off and keeps your own", () => {
    const store = old({ version: "2.6.1", backgroundsOn: true }), e = boot(store), page = e.page();
    e.pass(20000);
    press(page, "Reset to normal Discord");
    assert.strictEqual(store.backgroundsOn, false);
    assert.strictEqual(store.myBackgrounds.length, 1);
});
test("no code from outside is run, and manifest and file belong together", () => {
    assert(!/\beval\s*\(|new Function|\.loop\(/.test(code));
    const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "manifest.json"), "utf8"));
    assert.strictEqual(manifest.version, "2.6.1");
    assert(code.includes('var VERSION = "2.6.1"'));
    assert.strictEqual(manifest.hash, crypto.createHash("sha256").update(code).digest("hex"));
});

if (require.main === module) (async () => {
    let bad = 0;
    for (const [name, run] of tests) {
        try { await run(); console.log("ok   " + name); } catch (e) { bad++; console.log("FAIL " + name + "\n     " + (e && e.stack || e).toString().split("\n").slice(0, 4).join("\n     ")); }
    }
    console.log(`\n${tests.length - bad} passed, ${bad} failed`);
    process.exitCode = bad ? 1 : 0;
})();
module.exports = { boot, old, press, row, copy, RAIN };
