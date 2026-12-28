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
    index: "design/native.tsx",
    screen: "modules/main_tabs_v2/native/channel/StandaloneChannelScreen.tsx",
    view: "modules/chat/native/ChatView.tsx",
    fade: "modules/chat_input/native/ChatInputScrimGradient.tsx",
    channels: "modules/channel_list_v2/native/components/ChannelListPanelBackdrop.tsx",
    panel: "modules/main_tabs_v2/native/panels/MainTabsNavigatorPanel.tsx",
    status: "modules/status_bar/native/components/ThemedStatusBar.tsx",
    profile: "modules/profile_customization/native/ProfileCustomizationUtils.tsx",
    main: "components_native/MainChannels.tsx",
    width: "modules/channel_list_v2/native/useChannelListWidth.tsx",
    barHeight: "modules/main_tabs_v2/native/you_bar/hooks/useYouBarTotalHeight.tsx",
    icon: "modules/guild/native/GuildIcon.tsx",
    open: "modules/guilds_bar/native/utils/transitionGuildsBarToGuildOrOpenSelectedChannel.tsx",
    menu: "modules/guild_action_sheet/native/openGuildActionSheet.tsx",
    folderMenu: "modules/guilds_bar/native/GuildsBarFolderSettingsModalActionCreators.tsx",
    save: "actions/UserSettingsActionCreators.tsx",
    you: "modules/main_tabs_v2/native/tabs/you/YouScreen.tsx",
    youBar: "modules/main_tabs_v2/native/tabs/you/YouBannerDecorations.tsx",
    colors: "modules/user_profile/hooks/native/useUserProfileColors.tsx",
    styles: "modules/user_profile/native/UserProfileSharedStyles.tsx",
    buttons: "modules/user_profile/native/UserProfileTextButtonGroup.tsx",
    badgeSheet: "modules/badges/native/CustomizeBadgesSheet.tsx",
    badges: "modules/user_profile/hooks/useBadges.tsx",
    settings: "modules/settings/native/renderer/SettingListRenderer.tsx",
    settingsNav: "modules/user_settings/core/native/SettingsNavigator.tsx",
    searchBar: "design/components/Search/native/SearchBar.native.tsx",
    inputBox: "design/components/Input/native/InputFieldContainer.native.tsx",
    arrow: "design/components/TableRow/native/TableRowArrow.native.tsx",
    divider: "design/components/TableRow/native/TableRowDivider.native.tsx"
};
/** Every patch Dewglass makes when nothing is missing. */
const HOOKS = 35;
const PRESETS = ["dew", "dusk", "moss", "ember", "ink", "frost"];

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
        const root = current.root;
        return [cell.value, a => { cell.value = reduce(cell.value, a); root.asked = true; }];
    },
    useRef(initial) { return slot(() => ({ current: initial })); },
    createContext(value) { const context = { value }; context.Provider = { context }; return context; },
    useContext: context => context.value,
    /** Before the screen shows, and again when something in `deps` changed. */
    useLayoutEffect(effect, deps) { const cell = slot(() => ({})); if (!cell.deps || deps.some((d, i) => d !== cell.deps[i])) { cell.deps = deps; current.root.effects.push(effect); } },
    useEffect(effect) { slot(() => { current.root.effects.push(effect); return {}; }); }
};
let drawn = null;
/** Renders function and class components until only host elements are left. */
function mount(element) {
    const rootNode = { state: new Map(), effects: [], cleanups: [] };
    const walk = (node, at) => {
        if (node == null || typeof node !== "object") return node;
        if (Array.isArray(node)) return node.map((n, i) => walk(n, at + "/" + (n && n.key || i)));
        let type = node.type;
        assert(type, "element without a type at " + at);
        if (type.context) {
            const was = type.context.value;
            type.context.value = node.props.value;
            try { return { type: "Context", key: node.key, props: { children: walk(node.props.children, at + "/c") } }; } finally { type.context.value = was; }
        }
        if (type.type) type = type.type;
        if (typeof type === "function") {
            if (type.prototype instanceof Component) {
                const inst = new type(node.props);
                inst._reactInternals = drawn; // where the real React keeps what is on the screen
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
        /** Draws only as often as components ask for it. */
        settle() { for (let i = 0; rootNode.asked; i++) { assert(i < 10, "keeps drawing"); rootNode.asked = false; this.render(); } },
        render() { this.tree = api.tree = walk(element, ""); rootNode.effects.splice(0).forEach(e => rootNode.cleanups.push(e())); return api.tree; },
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
        [P.chat]: { default: memo(p => h("Context", { channel: 1 }, h("View", { children: [p.typing ? h("View", { key: "typing", style: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "flat" }, pointerEvents: "none" }) : null, h("Uploads", {}), h("Wrap", {}, h(Fragment, { children: [false, h("Scrim", {}),
            h("View", { style: [{ backgroundColor: "x", borderRadius: 24 }, false, false], onStartShouldSetResponder() { }, onResponderRelease() { }, onLayout() { }, children: [h("Reply", {}), false, h("View", {}, h("TextInput", { key: "field" }))] }), false] }))] }))) },
        [P.header]: { Header: memo(p => h("View", { style: [{ minHeight: 44 }, p.style] })) },
        [P.card]: { Card },
        [P.group]: { TableRowGroup: group },
        [P.sheet]: { BottomSheet: p => h("Sheet", p) },
        [P.blur]: { default: p => h("NativeBlur", p) },
        [P.index]: {},
        [P.screen]: { default: memo(p => h("Surface", { name: "channel_screen", style: ["container", undefined], children: h(Fragment, { children: [
            h(ChatHeader, { channelId: p.channelId, frame: p.frame }),
            h("TTIView", { name: "chat_container", style: { flex: 1, backgroundColor: "content" }, children: h(files[P.view].default, { channelId: p.channelId }) })] }) })) },
        [P.view]: { default: memo(p => h("Profiler", { children: [h("Tracker", {}), p.disableGradient ? null : h("ThemedGradient", { absolute: true }), h("Messages", {})] })) },
        [P.fade]: { ChatInputScrimGradient: p => h("View", { style: { position: "absolute", top: -27, left: 0, right: 0, bottom: 0 }, pointerEvents: "none",
            children: [h("Gradient", { colors: ["clear", p.scrimBase], style: { height: p.gradientHeight } }), h("View", { style: { flex: 1, backgroundColor: p.scrimBase } })] }) },
        [P.channels]: { default: p => h("View", { style: ["panel"], children: [h("ThemedGradient", { offsetX: 72, offsetY: 47 }), h("View", { pointerEvents: "none", style: { position: "absolute", backgroundColor: "PANEL_BG" } }), h("View", { style: { flex: 1 }, children: p.children })] }) },
        [P.panel]: { default: memo(() => h("Provider", { value: 1, children: [null, h("Gesture", { children: h("View", { style: [{ flex: 1 }, { backgroundColor: "LOWEST" }], collapsable: false, children: h("Coachmark", { children: "tabs" }) }) })] })) },
        [P.status]: { default: () => h("StatusBar", { barStyle: opt.discordTheme === "light" ? "dark-content" : "light-content" }) },
        [P.width]: { default: () => 318 },
        [P.main]: { default: memo(() => h("Profiler", { profile: 1, children: h(MainScreen, {}) })) },
        [P.profile]: { useUserProfileBannerBackgroundColor: p => p.displayProfile && p.displayProfile.primaryColor != null ? p.displayProfile.primaryColor : p.guess },
        [P.you]: { default: p => h(YouScreen, { user: { id: "1" }, profile: p.profile || {}, picture: p.picture }) },
        [P.youBar]: { default: memo(p => {
            const c = files[P.colors].useUserProfileColors(p.profile || {});
            return h("View", { style: { position: "absolute", alignItems: "center" }, pointerEvents: "box-none", children: [h("Gradient", { style: { color: "x" } }),
                h("View", { style: { marginBottom: 24, borderRadius: 16, backgroundColor: c.containerBackground, flexDirection: "row", borderColor: "edge", borderWidth: 1 }, children: [h("View", { key: "a" }), h("View", { key: "b", children: "icons" }), h("View", { key: "c" })] })] });
        }) },
        [P.colors]: { useUserProfileColors: () => ({ containerBackground: "#222222", containerBorderColor: "#333333", avatarBackground: "#111111" }) },
        [P.styles]: { default: () => SHARED, useUserProfileCardRadius: () => 16 },
        [P.buttons]: { default: p => h("View", { style: ["row", p.style], children: p.secondaryButton }) },
        [P.badgeSheet]: { default: () => h("Sheet", { startExpanded: true, children: h("SheetScroll", { contentContainerStyle: { paddingBottom: 30 }, children: h("Grid", {}) }) }) },
        [P.badges]: { default: user => [...(opt.distraBadges || []), ...(user ? user.getBadges() : [])] }
    };
    const SHARED = { card: { borderRadius: 16, padding: 16 }, cards: { rowGap: 16 } };
    // Discord's page for your own profile, as deep as the real one.
    function YouScreen(p) {
        React.useState(0);
        const color = "#" + files[P.profile].useUserProfileBannerBackgroundColor({ user: p.user, displayProfile: p.profile, guess: 0x151313 }).toString(16).padStart(6, "0");
        const banner = h("Animated", { style: ["fill", {}], children: [h("View", { style: ["fill", { backgroundColor: color }] }), p.picture ? h("Image", { source: p.picture }) : null, h("ScrollBlur", {})] });
        return h("LayerScope", { children: h("Theme", { primaryColor: p.profile.primaryColor, secondaryColor: p.profile.secondaryColor, children: h("Analytics", { children: h("View", { style: ["container"], children: [false, h("PageBackground", {}),
            h("Scroll", { onScroll() { }, contentContainerStyle: { paddingBottom: 88 }, children: [h("Animated", { style: [{ aspectRatio: 2 }, {}], children: [h("Back", {}), banner] }), null, h("Content", {})] }), null, h(files[P.youBar].default, { profile: p.profile })] }) }) }) });
    }
    // Discord's main screen: the server icons and the list next to them, or its test with a home drawer.
    function LeftPanel(p) {
        React.useState(0);
        const side = h("View", { nativeID: "messages-parent-view", style: [{ left: 72, borderLeftWidth: 1, borderTopWidth: 1 }, p.panelStyles], children: h(() => "list " + files[P.width].default(), {}) });
        return h("View", { style: [{ position: "absolute" }, { width: opt.wide ? 400 : undefined }], children: [h("GuildsBar", {}), side] });
    }
    function HomeDrawer() { React.useState(0); return h("DrawerContext", { children: [null, h("Gesture", { children: h(LeftPanel, { panelStyles: { transform: 1 } }) })] }); }
    const MainScreen = memo(() => opt.homeDrawer ? h(HomeDrawer, {}) : h("View", { style: { flex: 1 }, children: h(LeftPanel, {}) }));
    function ChatHeader(p) {
        React.useState(0); // the real one uses hooks too
        return h(Fragment, { children: [h("TTIView", { name: "channel_header", style: ["header", { backgroundColor: "content" }], children: "title" }), p.frame] });
    }
    Object.assign(files, makeSettings(files, opt));
    if (opt.hubCopy) Object.assign(files[P.index], { Card, TableRowGroup: group });
    else Object.defineProperty(files[P.index], "Card", { get: () => files[P.card].Card, enumerable: true });
    const rows = { TableRow: p => h("Row", p, p.label, p.subLabel), TableRowGroup: p => h("Group", p), Stack: "Stack" };
    return { files, RowManager, rows, switches: { TableSwitchRow: p => h("SwitchRow", p, p.label) }, me: { id: "1" } };
}

/** Discord's main Settings screen, with the shapes of 354.6: one list whose rows are made by `renderItem`. */
const SETTING_ROWS = [["PREMIUM", "Get Nitro", "route"], ["ACCOUNT", "Account", "route"], ["CLIPS", "Clips", "route"], ["SCAN_QR_CODE", "Scan QR Code", "pressable"]];
function makeSettings(files, opt) {
    const h = createElement, memo = type => ({ type }), opened = opt.opened = opt.opened || [], search = opt.search = opt.search || { query: "" };
    const TableRow = p => h("TableRow", { label: p.label, onPress: p.onPress, variant: p.variant, children: [p.icon, typeof p.label === "string" ? h("Text", {}, p.label) : p.label, p.trailing, p.arrow ? h(files[P.arrow].TableRowArrow, {}) : null, p.end ? null : h(files[P.divider].TableRowDivider, {})] });
    const RowIcon = ({ IconComponent, variant }) => h("IconBox", {}, h(IconComponent, { size: "md", color: variant === "danger" ? "red" : "grey" }));
    const Setting = memo(p => h(TableRow, { label: p.useTitle(), arrow: p.type === "route" || p.withArrow, variant: p.variant, icon: p.IconComponent ? h(RowIcon, p) : null, start: p.start, end: p.end, onPress: p.type === "route" ? () => opened.push(p.screen.route) : p.onPress }));
    const Result = p => h(TableRow, { label: p.title, icon: p.IconComponent ? h(RowIcon, p) : h("Spacer", {}), start: p.index === 0, end: p.index === p.total - 1, onPress: () => opened.push(p.settingData.screen.route) });
    const renderItem = ({ item }) => item.type === "section_footer" ? h("Spacer", {}, item.label) : item.type === "section_header" ? h("Spacer", {}, typeof item.label === "string" ? h("GroupTitle", {}, item.label) : item.label)
        : item.type === "setting_search_result" ? h(Result, item) : h(Setting, { ...item.settingData, start: item.start, end: item.end });
    const icon = name => () => h("Glyph", { name });
    const setting = (id, title, type, more) => ({ type, useTitle: () => title, IconComponent: icon(id), ...(type === "route" ? { screen: { route: id } } : { onPress: () => opened.push(id) }), ...more });
    const section = (label, rows) => [{ type: "section_header", label }, ...rows.map((row, i) => ({ type: "section_row", setting: row[0], settingData: setting(...row), start: i === 0, end: i === rows.length - 1 }))];
    const data = [...section("Account Settings", SETTING_ROWS.filter(row => row[0] !== opt.withoutSetting)), ...section("Distra", [["DISTRA_PLUGINS", "Plugins", "pressable", { withArrow: true }]]), ...section(undefined, [["LOGOUT", "Log Out", "pressable", { variant: "danger" }]]), ...(opt.extraRows || [])];
    const found = [0, 1].map(index => ({ type: "setting_search_result", setting: "CLIPS" + index, title: "Clips " + index, settingData: setting("CLIPS", "Clips", "route"), IconComponent: index ? undefined : icon("CLIPS"), index, total: 2 }));
    const FlashList = p => h("List", { onScroll: p.onScroll, keyboardShouldPersistTaps: p.keyboardShouldPersistTaps, contentContainerStyle: p.contentContainerStyle, children: [p.ListHeaderComponent ? h(p.ListHeaderComponent, { key: "header" }) : null, ...p.data.map((item, i) => h("Cell", { key: String(i) }, p.renderItem({ item, index: i })))] });
    const inner = [...section("Privacy", [["DM_FILTER", "Filter", "route", { useDescription: () => "Who can write to you" }], ["TAGS", "Tags", "toggle"], ["AGE", "Age", "static"]]), { type: "section_footer", label: "More about this" }];
    const dismiss = () => { }, keyExtractor = item => item.setting;
    const SettingSearchBar = () => h("View", { style: { marginTop: 16 } }, h(files[P.searchBar].SearchBar, { testID: "user_settings_search_input", size: "md", onChange: query => { search.query = query; } }));
    return {
        [P.settings]: { SettingsList: memo(() => h("View", { style: { backgroundColor: "sheet", flexGrow: 1 }, children: h(FlashList, { data: inner, renderItem, keyExtractor }) })), SearchableSettingsList: memo(() => h(FlashList, { data: search.query ? found : data, renderItem, keyExtractor, onScroll: dismiss, keyboardShouldPersistTaps: "always", ListHeaderComponent: SettingSearchBar, contentContainerStyle: { paddingHorizontal: 16, paddingBottom: 50 } })) },
        [P.settingsNav]: { default: memo(() => h("Location", { children: [h("Analytics", {}), h("View", { style: { flex: 1 }, children: h("Navigator", { id: "settings-navigator", children: [
            h("Screen", { name: "OVERVIEW", options: () => ({ title: "Settings", headerShadowVisible: false, contentStyle: { backgroundColor: "sheet", borderTopWidth: 1 } }), listeners: {}, getComponent() { } }),
            [h("Screen", { name: "ACCOUNT", options: () => ({ title: "Account", contentStyle: { backgroundColor: "sheet", borderTopWidth: 1 } }), getComponent() { }, initialParams: undefined })]] }) })] })) },
        [P.searchBar]: { SearchBar: p => h(files[P.inputBox].InputFieldContainer, { round: p.round, children: [h("Magnifier", {}), h("NativeInput", { placeholder: "Search", placeholderTextColor: "dim", testID: p.testID, onChange: p.onChange }), null] }) },
        [P.inputBox]: { InputFieldContainer: p => h("Field", { round: p.round, style: [{ flexGrow: 1 }, { backgroundColor: "input", borderWidth: 1 }, { borderRadius: p.round ? 999 : 12 }, { minHeight: 40 }], children: [h("Ring", {}), p.children] }) },
        [P.arrow]: { TableRowArrow: () => h("Arrow", { style: { width: 8, height: 24 }, color: "grey" }) },
        [P.divider]: { TableRowDivider: () => h("Divider", { style: { height: 1 } }) },
        "modules/user_settings/overview/native/SettingsOverviewScreen.tsx": { default: function SettingsOverviewScreen() { return h(files[P.settings].SearchableSettingsList, {}); } },
        "design/components/TableRow/native/TableRow.native.tsx": { TableRow }, "design/components/TableRow/native/TableRowIcon.native.tsx": { TableRowIcon: RowIcon },
        "modules/settings/native/search/SettingSearchBar.tsx": { default: SettingSearchBar },
        "modules/settings/native/renderer/SettingRendererUtils.tsx": { onRouteSettingOnPress() { } }
    };
}

/** Discord's server list: stores, the one save function and the actions the dock calls. */
function makeServers(list, folders) {
    const log = [], guilds = {}, tree = { version: 1, root: { children: [] } };
    list.forEach(g => { guilds[g.id] = g; });
    const node = id => ({ type: "guild", id });
    const servers = {
        log, saves: [], mentions: {}, unread: new Set(), selected: null, guilds, tree, expanded: new Set(), reject: null, ignore: false,
        set(next) { // the way SortedGuildStore rebuilds its tree from saved settings
            tree.version++;
            tree.root.children = next.map(f => f.folderId == null ? node(f.guildIds[0]) : { type: "folder", id: f.folderId, name: f.folderName, color: f.folderColor, expanded: servers.expanded.has(f.folderId), children: f.guildIds.map(node) });
        },
        now: () => tree.root.children.map(n => n.type === "folder" ? { name: n.name, ids: n.children.map(c => c.id) } : n.id)
    };
    servers.stores = {
        SortedGuildStore: { getGuildsTree: () => tree }, GuildStore: { getGuild: id => guilds[id] }, SelectedGuildStore: { getGuildId: () => servers.selected },
        GuildReadStateStore: { getMentionCount: id => servers.mentions[id] || 0, hasUnread: id => servers.unread.has(id) },
        PrivateChannelReadStateStore: { getUnreadPrivateChannelIds: () => [] }
    };
    servers.props = {
        useStateFromStores: { useStateFromStores: (stores, get) => { assert(stores.every(Boolean)); return get(); } },
        toggleGuildFolderExpand: { toggleGuildFolderExpand: id => { log.push("toggle " + id); tree.root.children.forEach(n => { if (n.id === id) n.expanded = !n.expanded; }); } },
        openCreateGuildModal: { openCreateGuildModal: () => log.push("add") }
    };
    servers.files = {
        [P.barHeight]: { useYouBarTotalHeight: () => 90 }, [P.icon]: { default: { type: p => createElement("GuildIcon", p) } },
        [P.open]: { default: id => log.push("open " + id) }, [P.menu]: { default: g => log.push("menu " + g.id) }, [P.folderMenu]: { showGuildsBarFolderModal: id => log.push("folder " + id) },
        [P.save]: { saveGuildFolders(next) { servers.saves.push(JSON.parse(JSON.stringify(next))); if (servers.reject) return Promise.reject(servers.reject); if (!servers.ignore) servers.set(next); return Promise.resolve(); } }
    };
    servers.set(folders || list.map(g => ({ guildIds: [g.id] })));
    return servers;
}

function boot(opt = {}) {
    const time = opt.time || clock();
    const discord = opt.discord || makeDiscord(opt);
    if (opt.servers) Object.assign(discord.files, opt.servers.files);
    (opt.missing || []).forEach(p => delete discord.files[p]);
    const patcher = makePatcher();
    // Unless a test says otherwise, this version has already run once before.
    const store = opt.store || { version: manifest.version };
    const listeners = new Set();
    const lookups = {};
    const reg = { calls: 0, setWrapperComponentProvider(p) { reg.calls++; reg.provider = p; } };
    const RN = {
        View: "View", PixelRatio: { getFontScale: () => opt.fontScale || 1 }, Text: "Text", Image: "Image", ScrollView: "ScrollView", TextInput: "TextInput", TouchableOpacity: "Touchable", processColor: c => "n" + c, StyleSheet: { hairlineWidth: 0.33, flatten: s => flat(s) },
        Animated: { View: "AnimatedView", Value: class { constructor(v) { this.v = v; } setValue(v) { this.v = v; } interpolate(range) { return { of: this, range }; } }, loop: opt.loops && (run => { const loop = { to: run.to, on: false, start() { loop.on = true; }, stop() { loop.on = false; } }; opt.loops.push(loop); return loop; }), timing: (value, to) => ({ to, start() { if (opt.animationFails) throw new Error("no animation"); value.animated = true; (value.to = value.to || []).push(to && to.toValue); value.v = to ? to.toValue : value.v; } }) },
        Dimensions: { get: () => ({ width: 390, height: 844 }) },
        StatusBar: opt.noStatusBar ? undefined : { style: "default", setBarStyle(style) { RN.StatusBar.style = style; } },
        Keyboard: opt.noKeyboard ? undefined : { on: new Map(), addListener(name, f) { RN.Keyboard.on.set(name, f); return { remove: () => RN.Keyboard.on.delete(name) }; } },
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
    const toasts = [], copied = [], opened = [];
    const G = { distra: opt.noDistra ? undefined : { version: "1.0", loader: { discord: { version: "354.6" } }, metro: { findByFilePath: p => { if (opt.finderFails) throw new Error("finder broke"); return discord.files[p]; } }, plugins: opt.plugins, themes: opt.noThemes ? undefined : themes, reload() { G.reloaded = true; } } };
    const vendetta = {
        plugin: { storage: store }, utils: opt.fetcher ? { safeFetch: opt.fetcher } : undefined, patcher: patcher.api, logger: { warn() { } }, ui: { toasts: { showToast: m => toasts.push(m) } },
        metro: {
            common: { React, ReactNative: RN, clipboard: { setString: t => copied.push(t), getString: () => Promise.resolve(opt.clip) }, url: { openURL: u => opened.push(u) } },
            findByName: n => n === "RowManager" && !opt.noRows ? discord.RowManager : undefined,
            findByStoreName: n => { lookups[n] = (lookups[n] || 0) + 1; if (n === "UserProfileStore") return { getUserProfile: id => ({ userId: id, bio: "" }) }; return n === "UserStore" ? { getCurrentUser: () => discord.me } : n === "AccessibilityStore" && "calm" in opt ? { get useReducedMotion() { return opt.calm; } } : n === "ThemeStore" ? { theme: opt.discordTheme || "darker" } : opt.servers ? opt.servers.stores[n] : undefined; },
            findByProps: (...p) => opt.props && opt.props[p[0]] ? opt.props[p[0]] : opt.nav && p[0] === "useRoute" ? opt.nav.core : opt.nav && p[0] === "HeaderHeightContext" ? { HeaderHeightContext: opt.nav.height } : p[0] === "getProfileBadgeIconUrl" ? { getProfileBadgeIconUrl: b => "https://badge.test/" + b.icon } : opt.noSettingsUi ? undefined : opt.servers && opt.servers.props[p[0]] ? opt.servers.props[p[0]] : p.includes("TableSwitchRow") ? discord.switches : discord.rows
        }
    };
    const FakeDate = class extends Date { }; FakeDate.now = time.now;
    const plugin = new Function("globalThis", "setTimeout", "clearTimeout", "Date", "fetch", "XMLHttpRequest", "WebSocket", "return vendetta=>{return " + code + "\n}")(
        G, time.setTimeout, time.clearTimeout, FakeDate, ...Array(3).fill(() => { throw new Error("network used"); }))(vendetta);
    plugin.onLoad();
    const env = { opt, plugin, store, time, discord, patcher, state, reg, listeners, lookups, toasts, copied, opened, G, RN, files: discord.files };
    env.settings = () => mount(createElement(plugin.settings, {}));
    env.status = () => { const s = env.settings(); return Object.fromEntries(all(s.tree, n => n.type === "Row").map(n => [n.props.label, n.props.subLabel])); };
    env.press = (label, value) => {
        const node = all(env.settings().tree, n => n.props.label === label || n.props.accessibilityLabel === label)[0];
        assert(node, "no control " + label);
        (node.props.onValueChange || node.props.onPress)(value);
    };
    env.picture = () => env.state.installed["plugin:dewglass"].manifest.picture;
    env.theme = () => env.state.installed["plugin:dewglass"].manifest.main;
    env.bar = () => mount(createElement(env.files[P.bar].default, { barWidth: 300 })).tree;
    return env;
}
/** Every function a patch could touch, to prove that turning off brings the originals back. */
const originals = d => [d.files[P.bar].default.type, d.files[P.shade].default.type, d.files[P.chat].default.type, d.files[P.header].Header.type, d.files[P.card].Card, d.files[P.group].TableRowGroup, d.files[P.sheet].BottomSheet, d.RowManager.prototype.generate,
    d.files[P.screen].default.type, d.files[P.view].default.type, d.files[P.fade].ChatInputScrimGradient, d.files[P.channels].default, d.files[P.panel].default.type, d.files[P.status].default, d.files[P.profile].useUserProfileBannerBackgroundColor, d.files[P.main].default.type, d.files[P.width].default,
    d.files[P.you].default, d.files[P.youBar].default.type, d.files[P.colors].useUserProfileColors, d.files[P.styles].default, d.files[P.styles].useUserProfileCardRadius, d.files[P.buttons].default, d.files[P.badgeSheet].default,
    d.files[P.settings].SearchableSettingsList.type, d.files[P.settings].SettingsList.type, d.files[P.settingsNav].default.type, d.files[P.searchBar].SearchBar, d.files[P.inputBox].InputFieldContainer, d.files[P.arrow].TableRowArrow, d.files[P.divider].TableRowDivider];
const row = (env, author = "1", more = {}) => new env.discord.RowManager().generate({ rowType: 1, message: { author: { id: author } }, ...more });
const glassIn = tree => all(tree, n => n.type === "View" && flat(n.props.style).zIndex === -1);
const bodyOf = tree => flat(all(glassIn(tree), n => n.key === "body")[0].props.style).backgroundColor;

let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n     " + (e && e.stack || e).split("\n").slice(0, 4).join("\n     ")); } }

// ---- Files ----
test("manifest matches index.js", () => {
    assert.equal(manifest.hash, crypto.createHash("sha256").update(code).digest("hex"));
    assert.equal(manifest.main, "index.js");
    assert(code.includes('var VERSION = "' + manifest.version + '"'));
});
test("index.js is one expression, as Distra needs", () => assert(code.startsWith("(")));
test("no request to Discord, no token, no hidden code, no unknown address", () => {
    for (const bad of [/\bfetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /getToken/, /\btoken\b.*Store/i, /\beval\s*\(/, /\bFunction\s*\(/, /http:\/\//, /discord\.com\/api/]) assert(!bad.test(code), String(bad));
    // The only addresses in the code: the project itself and the examples in the editor.
    for (const url of code.match(/https:\/\/[a-z][^"\s]*/g)) assert(/^https:\/\/(github\.com\/kkaixzz\/distra-dewglass|raw\.githubusercontent\.com\/kkaixzz\/distra-dewglass\/|example\.com\/)/.test(url), url);
    assert(Math.max(...code.split("\n").map(l => l.length)) < 400);
});

// ---- Normal start ----
test("starts by itself and hooks every area", () => {
    const env = boot(), s = env.status();
    for (const label of ["Floating bar", "Fade under the bar", "Chat input", "Headers", "Cards", "Settings groups", "Sheets", "My messages", "Chat screen", "Chat picture", "Fade above the chat input", "Background while someone types",
        "Channel list", "Server list", "Status bar", "Status bar of the main screen", "Profile banner"]) assert(s[label].startsWith("hooked"), label + ": " + s[label]);
    assert.equal(env.state.selected, "plugin:dewglass");
    assert.equal(s["Native blur"], "found");
    assert.equal(s["Colors and wallpaper"], "applied");
    assert(!("Error" in s));
});
test("floating bar becomes a glass pill with native blur", () => {
    const out = boot().bar();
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
test("headers are flat with a hairline, with one stable style object", () => {
    const env = boot(), call = () => env.files[P.header].Header.type({ navigation: 1 }).props.style[1];
    assert.equal(flat(call()).borderBottomLeftRadius, undefined);
    assert.equal(flat(call()).borderBottomWidth, 0.33);
    assert.equal(call(), call());
});
test("cards and settings groups share one corner radius and hairline edges", () => {
    const env = boot(), card = flat(env.files[P.card].Card({}).props.style);
    assert.equal(card.borderRadius, 20);
    assert.equal(card.borderWidth, 0.33);
    assert.equal(flat(env.files[P.card].Card({ radius: 8 }).props.style).borderRadius, 8);
    assert.equal(flat(env.files[P.card].Card({ border: "none" }).props.style).borderWidth, undefined);
    const out = env.files[P.group].TableRowGroup({ title: "T", children: "x" });
    const box = all(out, n => "accessibilityLabel" in n.props)[0];
    assert.equal(flat(box.props.style).borderRadius, 20);
    assert.equal(flat(box.props.style).borderColor, card.borderColor);
});
test("a component copied into the design index is patched too, once", () => {
    const env = boot({ hubCopy: true }), out = env.files[P.index].Card({});
    assert.equal(flat(out.props.style).borderRadius, 20);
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

// ---- Pictures ----
function readPng(url) {
    const png = Buffer.from(url.split(",")[1], "base64");
    assert.equal(png.slice(0, 8).toString("hex"), "89504e470d0a1a0a");
    let at = 8, data, width, height, channels, colors, clear;
    while (at < png.length) {
        const n = png.readUInt32BE(at), type = png.slice(at + 4, at + 8).toString();
        if (type === "IHDR") { width = png.readUInt32BE(at + 8); height = png.readUInt32BE(at + 12); channels = png[at + 17] === 6 ? 4 : png[at + 17] === 3 ? 0 : 3; if (!channels) assert.equal(png[at + 16], 4); }
        if (type === "PLTE") colors = png.slice(at + 8, at + 8 + n);
        if (type === "tRNS") clear = png.slice(at + 8, at + 8 + n);
        if (type === "IDAT") data = png.slice(at + 8, at + 8 + n);
        if (zlib.crc32) assert.equal(png.readUInt32BE(at + 8 + n), zlib.crc32(png.slice(at + 4, at + 8 + n)));
        at += n + 12;
    }
    const px = zlib.inflateSync(data);
    if (!channels) { // 16 colors, two pixels in a byte
        const line = Math.ceil(width / 2) + 1; assert.equal(px.length, height * line); assert.equal(colors.length, 48); assert.equal(clear.length, 16);
        return { width, height, at: (x, y) => { const two = px[y * line + 1 + (x >> 1)], n = x % 2 ? two & 15 : two >> 4; return [...colors.slice(n * 3, n * 3 + 3), clear[n]]; } };
    }
    assert.equal(px.length, height * (width * channels + 1));
    return { width, height, at: (x, y) => [...px.slice(y * (width * channels + 1) + 1 + x * channels, y * (width * channels + 1) + 1 + (x + 1) * channels)] };
}
test("wallpaper is a valid, smooth picture made on the device", () => {
    for (const preset of PRESETS) {
        const pic = readPng(boot({ store: { preset } }).picture());
        assert.deepEqual([pic.width, pic.height], [60, 130]);
        for (let y = 1; y < 130; y++) for (let x = 1; x < 60; x++) {
            const here = pic.at(x, y), left = pic.at(x - 1, y), up = pic.at(x, y - 1);
            here.forEach((v, i) => assert(Math.abs(v - left[i]) <= 5 && Math.abs(v - up[i]) <= 5, preset + " has a visible step at " + x + "," + y));
        }
    }
});
test("the light on glass fades out to nothing, without a hard edge", () => {
    const pic = readPng(all(boot().bar(), n => n.type === "Image")[0].props.source.uri);
    let last = 255;
    for (let y = 0; y < pic.height; y++) { const a = pic.at(0, y)[3]; assert(a <= last && last - a < 14); last = a; }
    assert.equal(last, 0);
});

// ---- Colors ----
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const opacityOf = h => h.length > 7 ? parseInt(h.slice(7), 16) / 255 : 1;
const lum = c => c.map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const cover = (under, top) => rgb(top).map((v, i) => v * opacityOf(top) + under[i] * (1 - opacityOf(top)));
test("theme values are all plain colors", () => {
    for (const id of PRESETS) {
        const m = boot({ store: { preset: id } }).theme();
        for (const v of [...Object.values(m.raw), ...Object.values(m.semantic)]) assert(/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(v), v);
        assert.equal(m.type, id === "frost" ? "light" : "dark");
    }
});
test("surfaces Discord draws without blur are solid, so nothing shows through", () => {
    for (const id of PRESETS) for (const [name, v] of Object.entries(boot({ store: { preset: id, strength: 100 } }).theme().semantic))
        if (/BACKGROUND/.test(name) && !/^MESSAGE_/.test(name) && name !== "MOBILE_KEYBOARD_GAP_BACKGROUND") assert.equal(v.length, 7, name + " " + v);
});
test("text stays readable on every surface, the wallpaper and the glass, in every preset, strength, tint and accent", () => {
    let worst = [99], glassWorst = [99];
    const check = (value, name) => { if (value < worst[0]) worst = [value, name]; };
    const accents = ["", "#4cc2ff", "#b69cff", "#5fd9a6", "#ff9d6c", "#ff7fa8", "#ffd25e", "#000080", "#ffffff"], tints = ["", "#ffffff", "#7fc4ff", "#b8a2ff", "#ff9dbf", "#8fe3c0", "#ffcf8a"];
    for (const preset of PRESETS) {
        const looks = [...accents.map(accent => ({ accent })), ...tints.map(tint => ({ tint })), ...[0, 25, 80, 100].map(strength => ({ strength }))];
        for (const more of looks) {
            const env = boot({ store: { preset, ...more } }), m = env.theme(), s = m.semantic, name = preset + " " + JSON.stringify(more);
            const pic = readPng(env.picture()), light = m.type === "light";
            // Main text, Discord's fainter grey text, and links.
            const inks = { text: rgb(light ? "#10192a" : "#f4f7fb"), faint: rgb(light ? "#4a566a" : m.raw.NEUTRAL_24), link: rgb(s.TEXT_LINK) };
            const glass = bodyOf(env.bar());
            for (const [ink, color] of Object.entries(inks)) {
                for (const surface of ["TABLEROW_BACKGROUND_DEFAULT", "TABLEROW_BACKGROUND_PRESSED", "MOBILE_ACTIONSHEET_BACKGROUND", "MOBILE_FLOATINGBAR_BACKGROUND"]) check(ratio(color, rgb(s[surface])), name + " " + ink + " on " + surface);
                for (let y = 0; y < 130; y += 5) for (let x = 0; x < 60; x += 5) {
                    const wall = pic.at(x, y);
                    check(ratio(color, wall), name + " " + ink + " on wallpaper");
                    check(ratio(color, cover(wall, s.MESSAGE_MENTIONED_BACKGROUND_DEFAULT)), name + " " + ink + " on a mention");
                    check(ratio(color, cover(wall, glass)), name + " " + ink + " on glass");
                }
            }
            // Lists: half the glow on Discord's two flat list colors, with the grey it uses for read channels.
            const quiet = rgb(m.raw[light ? "NEUTRAL_50" : "NEUTRAL_29"]);
            for (const step of light ? [1, 4, 6] : [86, 92]) for (let y = 0; y < 130; y += 5) for (let x = 0; x < 60; x += 5) {
                const flat = rgb(m.raw["NEUTRAL_" + step]), seen = pic.at(x, y).map((v, i) => (v + flat[i]) / 2);
                check(ratio(inks.text, seen), name + " text on a list");
                check(ratio(quiet, seen), name + " read channels on a list");
            }
            // Glass over the worst case: a white (or black) picture right behind it.
            const hard = ratio(inks.text, cover(light ? [0, 0, 0] : [255, 255, 255], glass));
            if (hard < glassWorst[0]) glassWorst = [hard, name];
            check(ratio([255, 255, 255], rgb(s.CONTROL_PRIMARY_BACKGROUND_DEFAULT)), name + " button");
        }
    }
    console.log("     lowest contrast " + worst[0].toFixed(2) + " (" + worst[1] + "), glass over a white or black picture " + glassWorst[0].toFixed(2) + " (" + glassWorst[1] + ")");
    assert(worst[0] >= 4.5, "worst contrast " + worst);
    assert(glassWorst[0] >= 3, "worst on glass " + glassWorst);
});

// ---- Scrolling ----
test("drawing again reuses the same glass, until a setting changes", () => {
    const env = boot(), glass = () => env.files[P.bar].default.type({ barWidth: 300 }).props.children;
    const first = glass();
    assert.equal(glass(), first);
    env.press("Ember"); env.time.tick(300);
    assert.notEqual(glass(), first);
});
test("many messages need one store lookup and share one tint", () => {
    const env = boot(), first = row(env);
    for (let i = 0; i < 500; i++) row(env, i % 2 ? "1" : "2");
    assert.equal(env.lookups.UserStore, 1);
    assert.equal(row(env).backgroundHighlight.backgroundColor, first.backgroundHighlight.backgroundColor);
});
test("switching accounts moves the tint to the new account", () => {
    const env = boot(); row(env);
    env.discord.me.id = "2";
    assert(row(env, "2").backgroundHighlight);
    assert.equal(row(env, "1").backgroundHighlight, undefined);
});

// ---- Launch screen ----
const launch = env => mount(createElement(env.reg.provider({ rootTag: 1 }), {}, createElement("Discord", {})));
test("launch screen shows, never takes touches and is gone in about a second", () => {
    const env = boot(), m = launch(env);
    assert(texts(m.tree).includes("Dewglass"));
    assert.equal(all(m.tree, n => n.type === "AnimatedView")[0].props.pointerEvents, "none");
    assert.equal(all(m.tree, n => n.type === "Discord").length, 1);
    env.time.tick(1050); m.render();
    assert(!texts(m.tree).includes("Dewglass"));
    assert.equal(all(m.tree, n => n.type === "Discord").length, 1);
});
test("launch screen is fully drawn and still goes away when the animation breaks", () => {
    const env = boot({ animationFails: true }), m = launch(env);
    assert.equal(all(m.tree, n => n.key === "mark")[0].props.style.opacity.v, 1);
    env.time.tick(1050); m.render();
    assert(!texts(m.tree).includes("Dewglass"));
});
test("launch wrapper stays the same for the first screen and is not used for others", () => {
    const env = boot(), first = env.reg.provider({ rootTag: 1 });
    assert.equal(env.reg.provider({ rootTag: 2 }), null);
    env.plugin.onUnload();
    assert.equal(env.reg.provider({ rootTag: 1 }), first);
});
test("no launch screen when off, when enabled late, or without the wrapper", () => {
    assert.equal(boot({ store: { version: manifest.version, launchScreen: false } }).reg.calls, 0);
    const late = boot(); late.time.tick(20000);
    assert.equal(late.reg.provider({ rootTag: 1 }), null);
    assert.equal(boot({ noRegistry: true }).status()["Launch screen"], "not available");
});
test("installing, updating or turning on while Discord is open never touches the live screen", () => {
    for (const store of [{}, { version: "1.0.0" }, { version: manifest.version, stopped: true }]) {
        const env = boot({ store });
        assert.equal(env.reg.calls, 0);
        assert.equal(env.status()["Launch screen"], "shows from the next start");
        env.time.tick(9000);
        assert.equal(boot({ store }).reg.calls, 1, "the next start shows it");
    }
});

// ---- Chat, lists, status bar and profile ----
const show = (env, file, props, name = "default") => mount(createElement(env.files[file][name], props || {})).tree;
const pictures = tree => all(tree, n => n.type === "Image");
test("a chat is one surface: one wallpaper behind header, messages and input", () => {
    const env = boot(), tree = show(env, P.screen, { channelId: "5" });
    assert.equal(pictures(tree).length, 1, "drawn once, not again by the chat inside");
    assert.equal(pictures(tree)[0].props.source.uri, env.picture());
    const back = all(tree, n => n.key === "dewglass")[0];
    assert.equal(back.props.style.zIndex, -1);
    assert.equal(back.props.pointerEvents, "none");
    for (const name of ["channel_header", "chat_container"]) assert.equal(flat(all(tree, n => n.props.name === name)[0].props.style).backgroundColor, "transparent", name);
    assert.equal(all(tree, n => n.type === "Messages").length, 1);
    assert(texts(tree).includes("title"));
    const s = env.theme().semantic;
    for (const name of ["STANDALONE_CHANNEL_HEADER_BORDER", "MOBILE_KEYBOARD_GAP_BACKGROUND"]) assert.equal(opacityOf(s[name]), 0, name);
    const under = readPng(env.theme().background.url);
    assert.deepEqual([under.width, under.height, under.at(0, 0)[3], env.theme().background.opacity], [1, 1, 0, 1], "nothing a second time behind the list");
});
test("the chat header stays one component, so React does not restart it", () => {
    const env = boot(), header = () => env.files[P.screen].default.type({ channelId: "5" }).props.children.props.children[0].type;
    assert.equal(header(), header());
});
test("a chat beside the channel list keeps Discord's own frame and still gets a wallpaper", () => {
    const env = boot(), tree = show(env, P.screen, { channelId: "5", frame: createElement("Frame", {}) });
    assert.equal(flat(all(tree, n => n.props.name === "channel_header")[0].props.style).backgroundColor, "content");
    assert.equal(pictures(tree).length, 1);
});
test("chats opened elsewhere draw their own wallpaper, unless the screen has its own background", () => {
    const env = boot(), tree = show(env, P.view);
    assert.equal(pictures(tree).length, 1);
    assert.equal(all(tree, n => n.type === "ThemedGradient").length, 1);
    assert.equal(pictures(show(env, P.view, { disableGradient: true })).length, 0);
});
test("without the chat hook, Distra draws the wallpaper behind the messages as before", () => {
    const env = boot({ missing: [P.view] });
    assert.equal(env.theme().background.url, env.picture());
    assert.equal(env.theme().semantic.MOBILE_KEYBOARD_GAP_BACKGROUND, undefined);
    assert.equal(env.files[P.fade].ChatInputScrimGradient({ gradientHeight: 55, scrimBase: "flat" }).props.children.length, 2);
});
test("messages fade into the wallpaper itself, not into a flat band", () => {
    for (const preset of PRESETS) {
        const env = boot({ store: { preset } }), page = mount(createElement(env.files[P.fade].ChatInputScrimGradient, { gradientHeight: 55, scrimBase: "flat" }));
        assert.equal(page.tree.props.style.top, -27, "same place as Discord's");
        assert.equal(all(page.tree, n => n.props.style && n.props.style.backgroundColor === "flat").length, 0);
        const area = all(page.tree, n => n.props.onLayout)[0];
        area.props.onLayout({ nativeEvent: { layout: { height: 111 } } });
        page.render();
        const strip = readPng(pictures(page.tree)[0].props.source.uri), wall = readPng(env.picture());
        let last = -1;
        for (let y = 0; y < strip.height; y++) {
            const a = strip.at(0, y)[3]; assert(a >= last); last = a;
            // The strip is 112 points high and ends above the 34 free points of an 844 point screen.
            const at = (844 - 34 - 112 + 112 * (y + 0.5) / strip.height) / 844;
            for (const x of [0, 0.5, 1]) {
                const mine = strip.at(Math.round(x * 29), y), there = wall.at(Math.round(x * 59), Math.round(at * 129));
                there.forEach((v, i) => assert(Math.abs(v - mine[i]) <= 3, preset + " differs from the wallpaper: " + mine + " and " + there));
            }
        }
        assert(strip.at(0, 0)[3] < 12); assert.equal(last, 255);
    }
});
test("with the keyboard open the fade uses the part of the wallpaper behind it, and stops listening when it closes", () => {
    const env = boot(), page = mount(createElement(env.files[P.fade].ChatInputScrimGradient, { gradientHeight: 55, scrimBase: "flat" }));
    const wall = readPng(env.picture()), keys = env.RN.Keyboard.on;
    const last = () => { page.render(); const s = readPng(pictures(page.tree)[0].props.source.uri); return s.at(0, s.height - 1); };
    const closeTo = (got, y) => wall.at(0, Math.round(y / 844 * 129)).forEach((v, i) => assert(Math.abs(v - got[i]) <= 4, got + " at " + y));
    closeTo(last(), 809);
    keys.get("keyboardWillShow")({ endCoordinates: { height: 336 } });
    closeTo(last(), 507);
    keys.get("keyboardWillHide")();
    closeTo(last(), 809);
    page.unmount();
    assert.equal(keys.size, 0);
    const bare = boot({ noKeyboard: true });
    assert.equal(pictures(show(bare, P.fade, { gradientHeight: 55 }, "ChatInputScrimGradient")).length, 1);
});
test("the background while someone types uses the wallpaper too", () => {
    const env = boot(), typing = all(show(env, P.chat, { typing: true }), n => n.key === "typing")[0];
    assert.equal(typing.props.style.backgroundColor, "transparent");
    assert.equal(readPng(pictures(typing)[0].props.source.uri).at(0, 0)[3], 255);
    assert.equal(all(show(env, P.chat), n => n.key === "typing").length, 0);
});
test("lists get the same glow at the same place, and keep their own color and content", () => {
    const env = boot(), list = show(env, P.channels, { children: "channels" });
    const tint = list.props.children[1], glow = pictures(list)[0].props;
    assert.equal(tint.props.style.backgroundColor, "PANEL_BG");
    assert.deepEqual([glow.style.left, glow.style.top, glow.style.width, glow.style.height, glow.style.opacity], [-72, -47, 390, 844, 0.5]);
    assert.deepEqual(texts(list), ["channels"]);
    const box = all(show(env, P.panel), n => n.props.collapsable === false)[0];
    assert.equal(box.props.children[0].type, "Coachmark", "content stays first");
    assert.equal(box.props.children[1].props.style.zIndex, -1);
    assert.equal(box.props.style[1].backgroundColor, "LOWEST");
    assert.equal(env.files[P.channels].default({}).props.children[1].props.children, env.files[P.channels].default({}).props.children[1].props.children, "shared while scrolling");
});
test("clock and battery are light on dark presets, also when Discord is set to light", () => {
    for (const preset of PRESETS) {
        const env = boot({ store: { preset }, discordTheme: "light" }), want = preset === "frost" ? "dark-content" : "light-content";
        assert.equal(env.RN.StatusBar.style, want);
        env.RN.StatusBar.setBarStyle("dark-content"); // what Discord asks for
        assert.equal(env.RN.StatusBar.style, want);
        assert.equal(show(env, P.status).props.barStyle, want);
    }
    const dark = boot({ store: { preset: "frost" } });
    assert.equal(show(dark, P.status).props.barStyle, "dark-content", "Frost on a dark Discord");
    dark.RN.StatusBar.setBarStyle("light-content");
    assert.equal(dark.RN.StatusBar.style, "light-content", "photos and videos keep light icons");
});
test("clock and battery follow a new preset, and Discord again after turning off", () => {
    const env = boot({ discordTheme: "light" });
    env.press("Frost (light)"); env.time.tick(300);
    assert.equal(env.RN.StatusBar.style, "dark-content");
    env.press("Dusk"); env.time.tick(300);
    assert.equal(env.RN.StatusBar.style, "light-content");
    env.plugin.onUnload();
    assert.equal(env.RN.StatusBar.style, "dark-content");
    const dark = boot({ store: { preset: "frost" } }); dark.press("Colors", false); dark.time.tick(300);
    assert.equal(dark.RN.StatusBar.style, "light-content");
});
test("a black or grey profile banner gets the preset's color, a chosen or colorful one stays", () => {
    const env = boot({ store: { preset: "dusk" } }), color = p => env.files[P.profile].useUserProfileBannerBackgroundColor(p);
    assert.equal(color({ guess: 0x151313 }), 0x422b7d);
    assert.equal(color({ guess: 0x808080, displayProfile: {} }), 0x422b7d);
    assert.equal(color({ guess: 0xc04488 }), 0xc04488);
    assert.equal(color({ guess: 0x151313, displayProfile: { primaryColor: 0 } }), 0);
    assert.equal(color({ guess: undefined }), undefined);
});
test("new areas leave changed components alone", () => {
    const discord = makeDiscord();
    discord.files[P.screen].default.type = () => createElement("NewScreen", {});
    discord.files[P.view].default.type = () => createElement("NewView", { children: "x" });
    discord.files[P.fade].ChatInputScrimGradient = () => null;
    discord.files[P.channels].default = () => createElement("NewList", {});
    discord.files[P.panel].default.type = () => null;
    discord.files[P.status].default = () => null;
    const env = boot({ discord });
    assert.equal(env.files[P.screen].default.type({}).type, "NewScreen");
    assert.equal(env.files[P.view].default.type({}).type, "NewView");
    assert.equal(env.files[P.fade].ChatInputScrimGradient({}), null);
    assert.equal(env.files[P.channels].default({}).type, "NewList");
    assert.equal(env.files[P.panel].default.type({}), null);
    assert.equal(env.files[P.status].default(), null);
    assert(!("Error" in env.status()));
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
    assert.equal(env.patcher.active(), HOOKS);
    assert.equal(themeState.selected, "plugin:dewglass");
});
test("unloading the plugin restores everything and leaves no timers", () => {
    const discord = makeDiscord(), before = originals(discord), env = boot({ discord });
    env.press("Dusk"); // a change that is still waiting to be applied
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
        "Server and channel lists": () => env.files[P.channels].default({}).props.children[1].props.children === undefined,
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
    assert.equal(second.status()["Dewglass " + manifest.version], "Safe mode");
    const third = boot({ store });
    assert.equal(third.patcher.active(), 0, "safe mode stays until the person leaves it");
    third.press("Start Dewglass again");
    assert.equal(third.patcher.active(), HOOKS);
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
        const tree = env.bar();
        assert.equal(s["Native blur"], "not found, using solid surfaces");
        assert.equal(all(tree, n => n.type === "NativeBlur").length, 0);
        assert.equal(bodyOf(tree).length, 7, "solid without blur");
    }
    if (name === "constants") assert.equal(env.files[P.bar].default.type({ barWidth: 300 }).type, "Masked");
});
test("nothing found at all: Discord starts normally and the status says so", () => {
    const env = boot({ missing: Object.values(P), noRows: true, noThemes: true, noRegistry: true, noSettingsUi: true, noStatusBar: true });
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
    assert.equal(env.patcher.active(), HOOKS);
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
test("native blur that crashes falls back to a solid surface at once", () => {
    const discord = makeDiscord(); discord.files[P.blur].default = () => { throw new Error("no view"); };
    const env = boot({ discord }), first = env.bar();
    assert.equal(all(glassIn(first), n => flat(n.props.style).backgroundColor && flat(n.props.style).backgroundColor.length === 7).length, 1, "solid layer in place of the blur");
    assert.equal(bodyOf(env.bar()).length, 7);
    assert.equal(env.status()["Native blur"], "failed, using solid surfaces");
});
test("damaged settings are repaired, and settings from 1.0.0 are kept", () => {
    const env = boot({ store: { preset: "nope", strength: "high", areas: 5, accent: 12, enabled: "yes" } });
    assert.deepEqual([env.store.preset, env.store.strength, env.store.accent, env.store.enabled], ["dew", 60, "", true]);
    const old = boot({ store: { preset: "moss", strength: 80, tint: "#ff9dbf", accent: "#ffd25e", enabled: true, blur: false, areas: { sheets: false } } }).store;
    assert.deepEqual([old.preset, old.strength, old.tint, old.accent, old.blur, old.areas.sheets], ["moss", 80, "#ff9dbf", "#ffd25e", false, false]);
});

// ---- Settings page ----
test("presets, strength, tint and accent change the look", () => {
    const env = boot(), seen = () => JSON.stringify(env.theme()) + bodyOf(env.bar());
    for (const label of ["Ember", "100%", "Rose", "Jade"]) { const was = seen(); env.press(label); env.time.tick(300); assert.notEqual(seen(), was, label); }
    env.press("Frost (light)"); env.time.tick(300);
    assert.equal(env.theme().type, "light");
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

// ---- Server dock ----
const LIST = [
    { id: "11", name: "Minecraft Builders" }, { id: "12", name: "Valorant EU" }, { id: "13", name: "Python Help" }, { id: "14", name: "JavaScript Cafe" },
    { id: "15", name: "Family" }, { id: "16", name: "Late Night Talk", description: "We play games together" }
];
const FOLDERS = [{ guildIds: ["11"] }, { folderId: 7, folderName: "Work", folderColor: 255, guildIds: ["13", "14"] }, { guildIds: ["12"] }, { guildIds: ["15"] }, { guildIds: ["16"] }];
const home = env => mount(createElement(env.files[P.main].default, {}));
const labelled = (tree, text) => all(tree, n => typeof n.type === "string" && String(n.props.accessibilityLabel || "").startsWith(text))[0];
const railIn = tree => all(tree, n => n.type === "GuildsBar").length;
const sideOf = tree => all(tree, n => n.props.nativeID === "messages-parent-view")[0];
const dockState = env => env.status()["Server icons"];

test("dock: the icons move into a glass row and the list gets the full width", () => {
    const servers = makeServers(LIST, FOLDERS), env = boot({ servers }), tree = home(env).tree;
    assert.equal(railIn(tree), 0);
    assert.equal(flat(sideOf(tree).props.style).left, 0);
    assert.equal(sideOf(tree).props.children, "list 390");
    ["Direct messages", "Minecraft Builders", "Work, folder", "Valorant EU", "Family", "Add a server"].forEach(name => assert(labelled(tree, name), name));
    assert.equal(glassIn(tree).length, 0, "no glass that can sink behind the list");
    assert.equal(all(tree, n => n.key === "edge").length, 1, "one glass layer, however many servers there are");
    assert.equal(dockState(env), "shown");
    const dock = all(tree, n => flat(n.props.style).bottom === 102)[0];
    assert(dock, "sits 12 above Discord's bar");
});
const dockIn = tree => all(tree, n => n.type === "View" && flat(n.props.style).bottom === 102)[0];
const alphaOf = color => color.length === 9 ? parseInt(color.slice(7), 16) / 255 : 1;
test("dock: one frosted panel lies behind the row, in a layer of its own, at every strength", () => {
    [0, 60, 100].forEach(strength => [true, false].forEach(blur => {
        const env = boot({ servers: makeServers(LIST, FOLDERS), store: { strength, blur } }), dock = dockIn(home(env).tree);
        assert(flat(dock.props.style).zIndex > 0, "its own layer above the list");
        const parts = [].concat(dock.props.children), panel = parts[0], place = flat(panel.props.style);
        assert.equal(all(panel, n => n.key === "body").length, 1, "the panel is drawn first");
        assert(!(place.zIndex < 0) && place.left === 0 && place.right === 0 && place.top === 0 && place.bottom === 0);
        assert.equal(place.borderTopLeftRadius, flat(parts[1].props.style).borderRadius);
        assert(alphaOf(flat(all(panel, n => n.key === "body")[0].props.style).backgroundColor) >= 0.975, "text behind it cannot be read");
    }));
});
test("dock: both ends melt into the panel, and stay out of the way of touches", () => {
    const dock = dockIn(home(boot({ servers: makeServers(LIST) })).tree);
    const body = rgb(flat(all(dock, n => n.key === "body")[0].props.style).backgroundColor.slice(0, 7));
    ["left", "right"].forEach(side => {
        const end = all(dock, n => n.key === side && n.type === "View")[0];
        assert.equal(end.props.pointerEvents, "none"); assert.equal(end.props.style[side], 0);
        const row = all(dock, n => n.type === "ScrollView")[0];
        assert(flat(row.props.contentContainerStyle).paddingHorizontal >= end.props.style.width, "nothing is covered at rest");
        const uri = all(end, n => n.type === "Image")[0].props.source.uri, pic = readPng(uri);
        const outer = side === "left" ? 0 : pic.width - 1, inner = pic.width - 1 - outer;
        assert(pic.at(outer, 70)[3] > 245 && pic.at(inner, 70)[3] < 10);
        assert.deepEqual(pic.at(outer, 70).slice(0, 3), body);
    });
});
test("dock: the Read all button is one line and still calls its plugin", () => {
    const env = boot({ servers: makeServers(LIST) }); let taps = 0;
    env.G.__readAllPress = () => taps++;
    const button = labelled(home(env).tree, "Read All"), text = all(button, n => n.type === "Text")[0];
    assert.equal(text.props.numberOfLines, 1); assert(text.props.adjustsFontSizeToFit); assert(flat(button.props.style).width >= 64);
    button.props.onPress(); assert.equal(taps, 1);
});
test("dock: switching it off and on takes effect at once, and off is Discord's own layout", () => {
    const plain = mount(createElement(makeDiscord().files[P.main].default, {})).tree;
    const env = boot({ servers: makeServers(LIST) }), page = home(env);
    env.press("Show the server dock", false);
    assert.equal(railIn(page.render()), 1);
    assert.equal(sideOf(page.tree).props.children, "list 318");
    assert.deepEqual(sideOf(page.tree).props.style, sideOf(plain).props.style);
    env.press("Show the server dock", true);
    assert.equal(railIn(page.render()), 0);
    env.plugin.onUnload();
    assert.equal(railIn(page.render()), 1, "turning Dewglass off brings the list back without a reload");
    assert.equal(sideOf(page.tree).props.children, "list 318");
});
test("dock: taps use Discord's own actions", () => {
    const servers = makeServers(LIST, FOLDERS), page = home(boot({ servers }));
    labelled(page.tree, "Minecraft").props.onPress(); labelled(page.tree, "Minecraft").props.onLongPress(); labelled(page.tree, "Direct").props.onPress(); labelled(page.tree, "Add").props.onPress();
    labelled(page.tree, "Work").props.onLongPress(); assert(!labelled(page.tree, "Python"));
    labelled(page.tree, "Work").props.onPress(); page.render();
    labelled(page.tree, "Python").props.onPress();
    assert.deepEqual(servers.log, ["open 11", "menu 11", "open @me", "add", "folder 7", "toggle 7", "open 13"]);
    assert.equal(servers.saves.length, 0, "looking around never saves anything");
});
test("dock: unread, mentions and the open server are shown and read aloud", () => {
    const servers = makeServers(LIST, FOLDERS); servers.mentions["13"] = 120; servers.mentions["14"] = 3; servers.unread.add("15"); servers.selected = "12";
    const tree = home(boot({ servers })).tree;
    assert.equal(labelled(tree, "Work").props.accessibilityLabel, "Work, folder, 123 mentions");
    assert(texts(labelled(tree, "Work")).includes("99+"));
    assert.equal(labelled(tree, "Family").props.accessibilityLabel, "Family, unread");
    assert.deepEqual(all(tree, n => n.props.accessibilityState && n.props.accessibilityState.selected).map(n => n.props.accessibilityLabel), ["Valorant EU"]);
});
test("dock: the end of a list can be scrolled above it, and only while it is shown", () => {
    const servers = makeServers(LIST), env = boot({ servers });
    const list = () => all(mount(createElement(env.files[P.channels].default, { children: createElement("List", { insetEnd: 100, scrollIndicatorInsetBottom: 90 }) })).tree, n => n.type === "List")[0].props;
    assert.equal(list().insetEnd, 100);
    home(env);
    assert.deepEqual([list().insetEnd, list().scrollIndicatorInsetBottom], [192, 182]);
    env.press("Show the server dock", false);
    assert.equal(list().insetEnd, 100);
});
test("dock: whatever is missing, Discord's own list stays", () => {
    [P.barHeight, P.icon, P.open, P.channels].forEach(file => {
        const env = boot({ servers: makeServers(LIST), missing: [file] }), tree = home(env).tree;
        assert.equal(railIn(tree), 1, file); assert.equal(sideOf(tree).props.children, "list 318"); assert.notEqual(dockState(env), "shown");
    });
    ["SortedGuildStore", "GuildStore", "GuildReadStateStore", "SelectedGuildStore"].forEach(name => {
        const servers = makeServers(LIST); delete servers.stores[name];
        assert.equal(railIn(home(boot({ servers })).tree), 1, name);
    });
    [P.menu, P.folderMenu].forEach(file => assert.equal(railIn(home(boot({ servers: makeServers(LIST, FOLDERS), missing: [file] })).tree), 0, file));
});
test("dock: a crash inside it brings Discord's own list back", () => {
    const servers = makeServers(LIST); servers.files[P.icon].default.type = () => { throw new Error("icon broke"); };
    const env = boot({ servers }), page = home(env);
    assert.equal(railIn(page.tree), 1); assert.equal(railIn(page.render()), 1);
    assert.equal(dockState(env), "failed, using Discord's own server list");
    assert.equal(sideOf(page.tree).props.children, "list 318");
});
test("dock: steps aside for the Server Drawer plugin and on wide screens, and works with the home drawer", () => {
    const drawer = on => ({ builtins: { x: { enabled: on, manifest: { name: "Server Drawer" } } } });
    assert.equal(railIn(home(boot({ servers: makeServers(LIST), plugins: drawer(true) })).tree), 1);
    assert.equal(railIn(home(boot({ servers: makeServers(LIST), plugins: drawer(false) })).tree), 0);
    assert.equal(railIn(home(boot({ servers: makeServers(LIST), wide: true })).tree), 1);
    const tree = home(boot({ servers: makeServers(LIST), homeDrawer: true })).tree;
    assert.equal(railIn(tree), 0); assert(labelled(tree, "Family")); assert.equal(flat(sideOf(tree).props.style).left, 0);
});

// ---- Server organizer ----
function organizer(env) {
    const page = env.settings();
    page.find = name => all(page.tree, n => typeof n.type === "string" && (n.props.label === name || n.props.accessibilityLabel === name))[0];
    page.tap = name => { const node = page.find(name); assert(node && node.props.onPress, "cannot tap " + name); node.props.onPress(); page.render(); return page; };
    page.has = text => JSON.stringify([texts(page.tree), all(page.tree, n => n.type === "Row").map(n => [n.props.label, n.props.subLabel])]).includes(text);
    return page.tap("Organize servers into folders");
}
const settle = () => new Promise(done => setImmediate(done));
const ids = saved => saved.flatMap(f => f.guildIds).sort().join();
const EVERY = LIST.map(g => g.id).join();
const later = [];
const slow = (name, fn) => later.push([name, fn]);

// ---- Folders without the dock ----
test("folders: the dock switch never saves or changes folders, and the organizer opens without it", () => {
    const servers = makeServers(LIST, FOLDERS), before = JSON.stringify(servers.now()), env = boot({ servers }), page = home(env);
    [false, true, false].forEach(value => { env.press("Show the server dock", value); page.render(); });
    assert.equal(railIn(page.tree), 1, "Discord's own list is back"); assert.equal(env.store.areas.dock, false);
    assert.equal(servers.saves.length, 0); assert.equal(JSON.stringify(servers.now()), before);
    const tool = organizer(env); assert(tool.find("Work"));
    tool.tap("Suggest folders").tap("Review changes"); assert(tool.has("New folder: Gaming"));
});
slow("folders: with the dock off the organizer still saves, and undo and the dock still work", async () => {
    const servers = makeServers(LIST, FOLDERS), env = boot({ servers, store: { areas: { dock: false } } });
    const tool = organizer(env).tap("Suggest folders").tap("Review changes");
    tool.find("Apply to my Discord account").props.onPress(); await settle();
    assert.equal(servers.saves.length, 1);
    const after = JSON.stringify(servers.now()); assert(after.includes("Gaming"));
    env.press("Show the server dock", true); env.press("Show the server dock", false);
    assert.equal(servers.saves.length, 1); assert.equal(JSON.stringify(servers.now()), after);
});
test("folders: the dock switch is in the Servers group, once, next to the organizer, and says folders are kept", () => {
    const tree = boot().settings().tree, found = all(tree, n => typeof n.type === "string" && n.props.label === "Show the server dock");
    assert.equal(found.length, 1); assert(/folders stay exactly as they are/.test(found[0].props.subLabel));
    const group = all(tree, n => n.props && n.props.title === "Servers")[0];
    assert(all(group, n => n.props.label === "Show the server dock").length && all(group, n => n.props.label === "Organize servers into folders").length);
});
// ---- Profile page ----
const you = (env, props = {}) => mount(createElement(env.files[P.you].default, props)).tree;
const bannerOf = tree => all(tree, n => n.type === "Animated" && n.props.children.length === 3)[0].props.children;
const fillOf = tree => flat(bannerOf(tree)[0].props.style).backgroundColor;
test("profile: a near-black banner gets the preset's glow and melts into the page, saved black included", () => {
    const env = boot({ store: { preset: "dusk" } });
    [{}, { primaryColor: 0x151313 }].forEach(profile => {
        const parts = bannerOf(you(env, { profile }));
        assert.equal(flat(parts[0].props.style).backgroundColor, "#422b7d"); assert.equal(parts[1].type, "Image"); assert(/^data:image\/png/.test(parts[1].props.source.uri)); assert.equal(parts[2].type, "ScrollBlur");
    });
});
test("profile: colors, pictures and Nitro themes people chose stay", () => {
    const env = boot({ store: { preset: "dusk" } });
    assert.equal(fillOf(you(env, { profile: { primaryColor: 0xc04488 } })), "#c04488");
    const picture = bannerOf(you(env, { picture: "mine" })); assert.equal(picture[1].props.source, "mine");
    const nitro = you(env, { profile: { primaryColor: 0x101010, secondaryColor: 0x202020, themeColors: [0x101010, 0x202020] } });
    assert.equal(fillOf(nitro), "#101010"); assert.equal(bannerOf(nitro)[1], null); assert.equal(glassIn(nitro).length, 0);
    assert.equal(env.files[P.profile].useUserProfileBannerBackgroundColor({ user: { id: "2" }, displayProfile: { primaryColor: 0 } }), 0, "someone else's black stays");
});
test("profile: frosted bar, room below the last card, glass cards", () => {
    const env = boot({ store: { preset: "dusk" } }), tree = you(env);
    assert.equal(all(tree, n => n.type === "Scroll")[0].props.contentContainerStyle.paddingBottom, 128);
    const bar = all(tree, n => n.type === "View" && flat(n.props.style || {}).marginBottom === 24)[0];
    assert.equal(flat(bar.props.style).backgroundColor, "transparent"); assert.equal(bar.props.children.length, 4); assert(all(bar, n => n.type === "NativeBlur").length);
    const colors = env.files[P.colors].useUserProfileColors({}); assert.equal(colors.containerBackground, "#422b7d66"); assert.equal(colors.avatarBackground, "#111111");
    assert.equal(env.files[P.styles].default().card.borderRadius, 20); assert.equal(env.files[P.styles].default(), env.files[P.styles].default(), "same object every time");
});
test("profile: Edit Profile is a quiet button, other buttons are left alone", () => {
    const env = boot(), Buttons = env.files[P.buttons].default, edit = createElement("Button", { variant: "primary", icon: createElement("Pencil", { color: "#ffffff" }) });
    const quiet = Buttons({ secondaryButton: edit }).props.children; assert.equal(quiet.props.variant, "secondary"); assert.notEqual(quiet.props.icon.props.color, "#ffffff");
    assert.equal(Buttons({ primaryButton: "x", secondaryButton: edit }).props.children, edit);
});
test("profile: text on glass cards is readable in every preset", () => {
    const lum = c => c.map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    const rgb = x => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16));
    ["dew", "dusk", "moss", "ember", "ink", "frost"].forEach(preset => {
        const env = boot({ store: { preset } }), light = preset === "frost", card = env.files[P.colors].useUserProfileColors({}).containerBackground;
        const ground = rgb(env.theme().raw["NEUTRAL_" + (light ? 4 : 90)]), a = parseInt(card.slice(7), 16) / 255, on = rgb(card).map((v, i) => v * a + ground[i] * (1 - a));
        const x = lum(on), y = lum(rgb(light ? "#4a566a" : "#aab5c6")), ratio = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
        assert(ratio >= 4.5, preset + " " + ratio);
    });
});
test("profile: switched off or changed by Discord, the page is Discord's own", () => {
    const env = boot(); env.press("Profile page", false);
    const tree = you(env); assert.equal(fillOf(tree), "#151313"); assert.equal(glassIn(tree).length, 0); assert.equal(all(tree, n => n.type === "Scroll")[0].props.contentContainerStyle.paddingBottom, 88);
    const discord = makeDiscord(); discord.files[P.you].default = () => createElement("NewPage", {}); discord.files[P.youBar].default.type = () => null; discord.files[P.badgeSheet].default = () => null;
    const other = boot({ discord }); assert.equal(you(other).type, "NewPage"); assert.equal(other.files[P.youBar].default.type({}), null); assert.equal(other.files[P.badgeSheet].default({}), null);
});
// ---- Custom badges ----
test("badges: added badges are listed below Discord's own, for looking only", () => {
    const env = boot({ distraBadges: [{ id: "distra-badge-1-0", description: "Distra Developer", icon: "a.png" }, { id: "x", description: "Cat" , icon: "b.png" }] });
    const tree = mount(createElement(env.files[P.badgeSheet].default, {})).tree, words = texts(tree).join();
    assert.equal(all(tree, n => n.type === "Grid").length, 1); assert(words.includes("Custom badges") && words.includes("Distra Developer") && words.includes("Cat"));
    assert(all(tree, n => n.type === "Image").some(n => n.props.source.uri === "https://badge.test/a.png")); assert(!all(tree, n => n.props.onPress).length);
});
test("badges: without added badges, or without Discord's badge list, the sheet is as it was", () => {
    [{}, { missing: [P.badges] }].forEach(opt => { const tree = mount(createElement(boot(opt).files[P.badgeSheet].default, {})).tree; assert.equal(texts(tree).join(), ""); assert.equal(all(tree, n => n.type === "Grid").length, 1); });
});
test("organizer: opening, choosing and suggesting never saves", () => {
    const servers = makeServers(LIST, FOLDERS), page = organizer(boot({ servers }));
    page.tap("Suggest folders").tap("Review changes");
    assert(page.has("New folder: Gaming") && page.has("Minecraft Builders, Valorant EU, Late Night Talk"));
    page.tap("Back, change nothing yet").tap("Start over").tap("Back to Dewglass settings");
    assert(page.find("Organize servers into folders"));
    assert.equal(servers.saves.length, 0);
    assert.deepEqual(servers.now(), makeServers(LIST, FOLDERS).now());
});
test("organizer: a suggestion leaves existing folders and unclear servers alone", () => {
    const page = organizer(boot({ servers: makeServers(LIST, FOLDERS) })); page.tap("Suggest folders");
    assert(page.find("Work") && page.find("Gaming") && page.find("Family"));
    const none = organizer(boot({ servers: makeServers([{ id: "1", name: "Zzz" }, { id: "2", name: "Start Party" }]) })); none.tap("Suggest folders");
    assert(none.has("No groups found")); assert(!none.find("Review changes"));
});
slow("organizer: several servers go into one folder with one save, and undo puts it back", async () => {
    const servers = makeServers(LIST, FOLDERS), env = boot({ servers }), page = organizer(env);
    page.tap("Work").tap("Valorant EU").tap("Family").tap("Python Help").tap("New folder");
    all(page.tree, n => n.type === "TextInput")[0].props.onChangeText("Friends"); page.render();
    page.tap("Green").tap("Review changes");
    assert(page.has("New folder: Friends") && page.has("Taken out: Python Help")); assert.equal(servers.saves.length, 0);
    const apply = page.find("Apply to my Discord account").props.onPress; apply(); page.render();
    if (page.find("Applying...").props.onPress) assert.fail("a second tap must do nothing");
    await settle(); page.render();
    assert.equal(servers.saves.length, 1); assert.equal(ids(servers.saves[0]), EVERY);
    const made = servers.saves[0].find(f => f.folderName === "Friends");
    assert.deepEqual([made.guildIds, made.folderColor], [["12", "15", "13"], 0x2fa87a]);
    assert.deepEqual(servers.now().find(f => f.name === "Work").ids, ["14"]);
    assert(page.has("Applied."));
    env.time.tick(11000);
    page.tap("Undo the last folder change"); assert(page.has("Folder removed: Friends")); assert.equal(servers.saves.length, 1);
    page.tap("Apply to my Discord account"); await settle();
    assert.deepEqual(servers.now(), makeServers(LIST, FOLDERS).now());
});
slow("organizer: two saves right after each other are refused", async () => {
    const servers = makeServers(LIST, FOLDERS), page = organizer(boot({ servers }));
    page.tap("Family").tap("To Work").tap("Review changes").tap("Apply to my Discord account"); await settle(); page.render();
    page.tap("Valorant EU").tap("To Work").tap("Review changes").tap("Apply to my Discord account"); await settle(); page.render();
    assert.equal(servers.saves.length, 1); assert(page.has("Wait a few seconds"));
});
slow("organizer: a list that changed meanwhile is not overwritten", async () => {
    const servers = makeServers(LIST, FOLDERS), page = organizer(boot({ servers }));
    page.tap("Family").tap("To Work").tap("Review changes");
    servers.guilds["99"] = { id: "99", name: "Just joined" }; servers.set([{ guildIds: ["99"] }].concat(FOLDERS.filter(f => f.guildIds[0] !== "12")));
    page.tap("Apply to my Discord account"); await settle(); page.render();
    assert.equal(servers.saves.length, 0); assert(page.has("nothing was saved")); assert(page.find("Just joined")); assert(!page.find("Valorant EU"));
    page.tap("Review changes").tap("Apply to my Discord account"); await settle();
    assert.equal(ids(servers.saves[0]), "11,13,14,15,16,99");
});
slow("organizer: a failed or missing save says so, and leaves no false undo", async () => {
    const servers = makeServers(LIST, FOLDERS), env = boot({ servers }), page = organizer(env); servers.reject = new Error("offline");
    page.tap("Family").tap("To Work").tap("Review changes").tap("Apply to my Discord account"); await settle(); page.render();
    assert(page.has("offline") && !page.has("Applied.")); assert.equal(env.store.folderUndo, null);
    const gone = organizer(boot({ servers: makeServers(LIST, FOLDERS), missing: [P.save] }));
    gone.tap("Family").tap("To Work").tap("Review changes").tap("Apply to my Discord account"); await settle(); gone.render();
    assert(gone.has("Nothing was changed"));
    const half = makeServers(LIST, FOLDERS), other = organizer(boot({ servers: half })); half.ignore = true;
    other.tap("Family").tap("To Work").tap("Review changes").tap("Apply to my Discord account"); await settle(); other.render();
    assert(other.has("did not take over everything"));
});
slow("organizer: 300 random edits never lose or double a server", async () => {
    let seed = 7; const pick = list => list[(seed = seed * 48271 % 2147483647) % list.length];
    for (let round = 0; round < 60; round++) {
        const servers = makeServers(LIST, FOLDERS), page = organizer(boot({ servers }));
        for (let i = 0; i < 5; i++) {
            LIST.filter(() => pick([0, 1])).forEach(g => { if (page.find(g.name) && page.find(g.name).props.accessibilityRole === "checkbox") page.tap(g.name); });
            const actions = all(page.tree, n => n.type === "Touchable" && /^(New folder|To |Out of folder|Clear selection|Suggest)/.test(n.props.accessibilityLabel || "") && n.props.style.minHeight === 48 && n.props.accessibilityState && "disabled" in n.props.accessibilityState);
            if (actions.length) { pick(actions).props.onPress(); page.render(); }
        }
        if (page.find("Clear selection")) page.tap("Clear selection");
        if (!page.find("Review changes")) continue;
        page.tap("Review changes").tap("Apply to my Discord account"); await settle();
        assert.equal(servers.saves.length, 1); assert.equal(ids(servers.saves[0]), EVERY);
        assert(servers.saves[0].every(f => f.guildIds.length > 0));
    }
});
test("organizer: without Discord's server list it says so and changes nothing", () => {
    const page = organizer(boot());
    assert(page.has("The organizer could not open"));
});
test("a damaged undo record is ignored", () => {
    const page = organizer(boot({ servers: makeServers(LIST), store: { version: manifest.version, folderUndo: "x" } }));
    assert(!page.find("Undo the last folder change"));
});

// ---- Glass settings ----
const settingsScreen = env => mount(createElement(env.files[P.settings].SearchableSettingsList, {}));
const plainSettings = opt => mount(createElement(makeDiscord(opt).files[P.settings].SearchableSettingsList, {})).tree;
const tableRows = tree => all(tree, n => n.type === "TableRow");
const cells = tree => all(tree, n => n.type === "Cell");
const seen = tree => JSON.parse(JSON.stringify(tree));
const kai = { id: "482913377120045078", username: "kai.private", globalName: "Kai Private", email: "kai@mail.test", phone: "+15550100" };
const withMe = (opt = {}) => { const env = boot(opt); Object.assign(env.discord.me, kai); return env; };
test("settings: every row keeps its place, name and tap", () => {
    const opt = {}, tree = settingsScreen(withMe(opt)).tree, off = {}, plain = plainSettings(off);
    const names = t => cells(t).map(cell => texts(cell).join());
    assert.deepEqual(names(tree), names(plain));
    cells(tree).forEach(cell => tableRows(cell).forEach(n => n.props.onPress())); tableRows(plain).forEach(n => n.props.onPress());
    assert.deepEqual(opt.opened, off.opened); assert.deepEqual(opt.opened, ["PREMIUM", "ACCOUNT", "CLIPS", "SCAN_QR_CODE", "DISTRA_PLUGINS", "LOGOUT"]);
    const list = all(tree, n => n.type === "List")[0], was = all(plain, n => n.type === "List")[0];
    assert.deepEqual([list.props.contentContainerStyle, list.props.keyboardShouldPersistTaps, typeof list.props.onScroll], [was.props.contentContainerStyle, "always", "function"], "scrolling as before");
});
test("settings: groups are frosted cards with one corner, one picture lies behind, and nothing is blurred", () => {
    const tree = settingsScreen(withMe()).tree, frames = cells(tree).map(cell => cell.props.children).filter(n => n && n.type === "View").map(n => n.props.style);
    assert.equal(frames.length, 6);
    assert.deepEqual(frames.map(s => [s.borderTopLeftRadius, s.borderBottomLeftRadius]), [[24, 0], [0, 0], [0, 0], [0, 24], [24, 24], [24, 24]]);
    frames.forEach((s, i) => { assert(s.backgroundColor.length === 9 && s.borderLeftWidth === 0.33 && s.height === undefined); assert.equal(s.borderTopWidth, [0.33, 0, 0, 0, 0.33, 0.33][i]); });
    const glow = all(tree, n => n.key === "dewglass-glow"); assert.equal(glow.length, 1); assert.equal(glow[0].props.pointerEvents, "none");
    const pic = readPng(pictures(glow[0])[0].props.source.uri); assert(pic.at(0, 0)[3] < 5, "no line below the header"); assert.equal(pic.at(0, pic.height - 1)[3], 255);
    assert.equal(all(tree, n => n.type === "NativeBlur").length, 0);
});
test("settings: icons sit on small tiles in a few shades, Log Out keeps its warning color", () => {
    const tree = settingsScreen(withMe()).tree, glyphs = all(tree, n => n.type === "Glyph"); assert.equal(glyphs.length, 6);
    const tiles = all(tree, n => n.type === "View" && flat(n.props.style).width === 32).map(n => n.props.style.backgroundColor); assert.equal(tiles.length, 6); assert(new Set(tiles).size <= 4);
    const colors = []; const discord = makeDiscord(); const list = discord.files[P.settings].SearchableSettingsList, draw = list.type;
    list.type = () => { const el = draw(); el.props.data.forEach(item => { if (item.settingData) item.settingData.IconComponent = p => { colors.push(p.color); return null; }; }); return el; };
    settingsScreen(boot({ discord })); assert.equal(colors[colors.length - 1], "red"); assert(/^#/.test(colors[0]));
});
test("settings: the profile card shows names and picture, and a tap is Discord's own Account tap", () => {
    const opt = {}, env = withMe(opt); env.discord.me.getAvatarSource = () => ({ uri: "avatar" });
    const tree = settingsScreen(env).tree, card = all(tree, n => n.key === "profile")[0];
    assert.deepEqual(texts(card), ["Kai Private", "kai.private"]); assert(pictures(card).some(n => n.props.source.uri === "avatar"));
    tableRows(card)[0].props.onPress(); assert.deepEqual(opt.opened, ["ACCOUNT"]); assert.equal(all(card, n => n.type === "Arrow").length, 1);
    env.discord.me.getAvatarSource = () => { throw new Error("no picture"); }; assert(texts(settingsScreen(env).tree).includes("K"), "a letter in place of a picture");
    assert.equal(all(settingsScreen(withMe({ withoutSetting: "ACCOUNT" })).tree, n => n.key === "profile").length, 0, "no Account row, no card");
});
test("settings: the switch is on by default, and off is exactly Discord's own screen, at once", () => {
    const old = { preset: "moss", areas: { sheets: false } }, env = boot({ store: old }), page = settingsScreen(env); assert.equal(old.areas.settings, true); assert(all(page.tree, n => n.key === "dewglass-glow").length);
    env.press("Glass settings", false); page.render(); assert.deepEqual(seen(page.tree), seen(plainSettings()));
    env.press("Glass settings", true); page.render(); assert(all(page.tree, n => n.key === "dewglass-glow").length);
    env.press("Glass settings", false); const next = boot({ store: old }); assert.deepEqual(seen(settingsScreen(next).tree), seen(plainSettings()), "stays off after a restart");
    env.plugin.onUnload(); const on = boot({ store: { areas: { settings: true } } }), live = settingsScreen(on); on.plugin.onUnload(); live.render(); assert.deepEqual(seen(live.tree), seen(plainSettings()), "also after turning the plugin off");
});
test("settings: the switch leaves the preset colors to Colors", () => {
    const env = boot({ store: { preset: "dusk" } }), before = JSON.stringify(env.theme()), applied = env.state.applied;
    env.press("Glass settings", false); env.time.tick(500); assert.equal(JSON.stringify(env.theme()), before); assert.equal(env.state.applied, applied); assert.equal(env.store.areas.colors, true);
});
test("settings: without Colors the glass takes Discord's own light or dark side, and its text stays readable", () => {
    let worst = [99];
    for (const preset of PRESETS) for (const discordTheme of ["light", "darker"]) for (const strength of [0, 100]) {
        const env = boot({ discordTheme, store: { preset, strength, areas: { colors: false } } }); Object.assign(env.discord.me, kai); const tree = settingsScreen(env).tree, light = discordTheme === "light";
        const pic = readPng(pictures(all(tree, n => n.key === "dewglass-glow")[0])[0].props.source.uri), sheet = rgb(light ? "#ffffff" : "#28282d"), frame = cells(tree)[1].props.children.props.style.backgroundColor;
        // Discord's own title and subtitle, and ours.
        const inks = [...new Set(all(tree, n => n.type === "Text" && n.props.style && n.props.allowFontScaling !== false).map(n => flat(n.props.style).color))].concat(light ? ["#2f3035", "#4d4e56"] : ["#fbfbfb", "#c2c3c9"]);
        for (let y = 0; y < pic.height; y += 6) for (let x = 0; x < pic.width; x += 5) {
            const p = pic.at(x, y), wall = sheet.map((v, i) => v + (p[i] - v) * p[3] / 255);
            inks.forEach(ink => [wall, cover(wall, frame)].forEach(back => { const value = ratio(rgb(ink), back); if (value < worst[0]) worst = [value, preset + " " + discordTheme + " " + ink]; }));
        }
    }
    console.log("     lowest contrast in settings without Colors " + worst[0].toFixed(2) + " (" + worst[1] + ")"); assert(worst[0] >= 4.5, String(worst));
});
test("settings: search is a pill with a readable placeholder, keeps typing, and results open the right page", () => {
    const opt = { search: { query: "" } }, env = withMe(opt), page = settingsScreen(env), field = () => all(page.tree, n => n.type === "Field")[0], input = () => all(page.tree, n => n.type === "NativeInput")[0];
    assert.equal(field().props.round, true); assert.equal(flat(field().props.style).borderRadius, 999); assert.equal(input().props.placeholderTextColor, "#aab5c6"); assert.equal(input().props.placeholder, "Search");
    const type = () => env.files[P.settings].SearchableSettingsList.type().props.list; const Header = el => mountHeader(env, el); assert.equal(Header(type()), Header(type()), "the field is not made again while typing");
    input().props.onChange("cl"); page.render(); const rows = cells(page.tree); assert.equal(rows.length, 2); assert.equal(flat(rows[0].props.children.props.style).borderTopLeftRadius, 24); assert.equal(flat(rows[1].props.children.props.style).borderBottomLeftRadius, 24);
    tableRows(rows[1])[0].props.onPress(); assert.deepEqual(opt.opened, ["CLIPS"]);
    const other = mount(createElement(env.files[P.searchBar].SearchBar, { testID: "gif_search" })).tree; assert.equal(other.props.round, undefined); assert.equal(flat(other.props.style).backgroundColor, "input");
});
/** The component on top of the list, as the list gets it. */
function mountHeader(env, list) {
    let Header; const spy = cloneElement(list, {}); spy.type = p => { Header = p.ListHeaderComponent; return null; };
    const Screen = env.files[P.settings].SearchableSettingsList.type().type; mount(createElement(Screen, { list: spy })); return Header;
}
test("settings: only the line below the word Settings goes, other pages keep theirs", () => {
    const env = boot(), screens = () => all(env.files[P.settingsNav].default.type(), n => n.type === "Screen"), line = i => { const o = screens()[i].props.options({}); return [o.title, flat(o.contentStyle).borderTopWidth, flat(o.contentStyle).backgroundColor]; };
    assert.deepEqual([line(0), line(1)], [["Settings", 0, "sheet"], ["Account", 1, "sheet"]]); const open = screens()[0].props.options;
    env.press("Glass settings", false); assert.deepEqual(line(0), ["Settings", 1, "sheet"]); assert.equal(open({}).contentStyle.borderTopWidth, 1, "also a page that is already open");
});
test("settings: arrows, dividers and boxes in other places are not touched", () => {
    const env = boot(), tree = settingsScreen(env).tree; assert.equal(flat(all(tree, n => n.type === "Arrow")[0].props.style).transform[0].scale, 0.8); assert.equal(flat(all(tree, n => n.type === "Divider")[0].props.style).opacity, 0.5);
    assert.deepEqual(env.files[P.arrow].TableRowArrow().props.style, { width: 8, height: 24 }); assert.deepEqual(env.files[P.divider].TableRowDivider().props.style, { height: 1 });
    assert.equal(flat(env.files[P.inputBox].InputFieldContainer({ children: null }).props.style).backgroundColor, "input"); assert.equal(flat(all(env.files[P.group].TableRowGroup({ children: "x" }), n => "accessibilityLabel" in n.props)[0].props.style).backgroundColor, undefined);
});
test("settings: text and icons are readable in every preset, at every strength, tint and accent", () => {
    let worst = [99], icon = [99];
    for (const preset of PRESETS) for (const more of [{}, { strength: 0 }, { strength: 100 }, { tint: "#ff9dbf" }, { accent: "#ffd25e" }]) {
        const env = boot({ store: { preset, ...more } }); Object.assign(env.discord.me, kai); const tree = settingsScreen(env).tree, light = preset === "frost";
        const pic = readPng(pictures(all(tree, n => n.key === "dewglass-glow")[0])[0].props.source.uri), under = rgb(env.theme().semantic.MOBILE_ACTIONSHEET_BACKGROUND);
        const frame = cells(tree)[1].props.children.props.style.backgroundColor, inks = [...new Set(all(tree, n => n.type === "Text" && n.props.style && n.props.allowFontScaling !== false).map(n => flat(n.props.style).color))].concat(light ? "#10192a" : "#f4f7fb");
        for (let y = 0; y < pic.height; y += 6) for (let x = 0; x < pic.width; x += 5) {
            const p = pic.at(x, y), wall = under.map((v, i) => v + (p[i] - v) * p[3] / 255), glass = cover(wall, frame), row = cover(glass, env.theme().semantic.CARD_MUTED_BG);
            inks.forEach(ink => [wall, glass, row].forEach(back => { const value = ratio(rgb(ink), back); if (value < worst[0]) worst = [value, preset + " " + ink]; }));
        }
        all(tree, n => n.type === "View" && flat(n.props.style).width === 32).forEach(n => { icon.tiles = (icon.tiles || 0) + 1; });
        const colors = [], discord = makeDiscord(), list = discord.files[P.settings].SearchableSettingsList, draw = list.type;
        list.type = () => { const el = draw(); el.props.data.forEach(item => { if (item.settingData) item.settingData.IconComponent = p => createElement("Glyph", { color: p.color }); }); return el; };
        all(settingsScreen(boot({ discord, store: { preset, ...more } })).tree, n => n.type === "View" && flat(n.props.style).width === 32).forEach(n => { const color = n.props.children.props.color; if (color === "red") return; const value = ratio(rgb(color), rgb(n.props.style.backgroundColor)); if (value < icon[0]) icon = [value, preset]; });
    }
    console.log("     lowest contrast in settings " + worst[0].toFixed(2) + " (" + worst[1] + "), icons " + icon[0].toFixed(2) + " (" + icon[1] + ")");
    assert(worst[0] >= 4.5, "text " + worst); assert(icon[0] >= 4.5, "icons " + icon);
});
test("settings: larger text can grow, and rows grow with it and with a second line", () => {
    const env = withMe(), trees = [settingsScreen(env).tree, env.settings().tree];
    trees.forEach(tree => {
        all(tree, n => n.type === "Text" && n.props.allowFontScaling === false).forEach(n => assert.equal(texts(n)[0].length, 1, "only the letter in the round picture"));
        all(tree, n => n.type === "View" && typeof flat(n.props.style).height === "number" && texts(n).length && n.key !== "face" && n.key !== "preview").forEach(n => assert.fail("fixed height around text: " + texts(n)));
    });
    const room = opt => { const page = openPage(opt); page.render(); return all(page.tree, n => n.type === "View" && [32, 44, 64, 88].includes(flat(n.props.style).minHeight)).map(n => n.props.style.minHeight); };
    assert.deepEqual(room({}), [44, 32, 32], "a row with a subtitle is higher"); assert.deepEqual(room({ fontScale: 2 }), [88, 64, 64]); assert.deepEqual(room({ fontScale: 0.8 }), [44, 32, 32], "never lower");
    all(settingsScreen(boot({ fontScale: 3 })).tree, n => n.type === "Cell").forEach(cell => all(cell, n => n.props.style && flat(n.props.style).height > 40).forEach(n => assert.fail("fixed height")));
});
const touch = (x, y) => ({ nativeEvent: { pageX: x, pageY: y } });
test("settings: a pressed row gets lighter and gives way, scrolling and Reduce Motion do not move it", () => {
    const light = row => all(row, n => n.key === "light")[0].props.style.opacity, move = row => all(row, n => n.key === "row")[0].props.style.transform[0].scale;
    const env = boot({ calm: false }), row = cells(settingsScreen(env).tree)[1].props.children, p = row.props;
    assert.deepEqual(move(row).range.outputRange, [1, 0.985]); assert.equal(all(row, n => n.key === "light")[0].props.pointerEvents, "none"); assert.equal(light(row).v, 0);
    p.onTouchStart(touch(10, 10)); p.onTouchMove(touch(10, 40)); p.onTouchCancel(); env.time.tick(500); assert(light(row).to.every(v => v === 0), "scrolling");
    p.onTouchStart(touch(10, 10)); p.onTouchMove(touch(12, 11)); env.time.tick(200); assert.equal(light(row).to.pop(), 1); assert.equal(move(row).of.to.pop(), 1); p.onTouchEnd(touch(12, 11)); assert.equal(light(row).to.pop(), 0); assert.equal(move(row).of.to.pop(), 0);
    for (const opt of [{ calm: true }, {}]) {
        const still = boot(opt), one = cells(settingsScreen(still).tree)[1].props.children; one.props.onTouchStart(touch(1, 1)); still.time.tick(200);
        assert.equal(light(one).v, 1); assert.equal(move(one).of.v, 0); assert.equal(light(one).to, undefined, "no animation"); one.props.onTouchEnd(); assert.equal(light(one).v, 0);
    }
    const plain = boot(); delete plain.RN.Animated; assert.equal(tableRows(settingsScreen(plain).tree).length, 7, "without animations the rows are just rows");
    env.plugin.onUnload(); p.onTouchStart(touch(1, 1)); env.time.tick(200); p.onTouchEnd(); assert(!("Error" in env.status()));
});
/** One page in Discord's settings navigator, the way its native stack draws it: the bar's picture, then the page. */
function openPage(opt = {}, { index = 1, bar = 108, supported = true, barLast = false, Page, name = "SettingsList", route = { key: "page-" + index }, options } = {}) {
    const page = {}, height = React.createContext(bar), navigation = { sets: 0, setOptions(o) { assert.deepEqual(o, {}); navigation.sets++; } };
    opt.nav = { height, core: { useRoute() { if (!route) throw new Error("no route"); return route; }, useNavigation: () => navigation } };
    const env = boot(opt), Stack = () => {
        const screen = all(env.files[P.settingsNav].default.type(), n => n.type === "Screen")[index], made = Object.assign({}, screen.props.options({ route, navigation }), options); page.options = made;
        const parts = [supported && made.headerBackground ? createElement("Bar", { key: "bar", style: { height: bar } }, createElement(() => made.headerBackground(), {})) : null, createElement("Body", { key: "body", style: made.contentStyle }, createElement(Page ? Page(env) : env.files[P.settings][name], {}))];
        return barLast ? parts.reverse() : parts;
    };
    return Object.assign(page, mount(createElement("Stack", {}, createElement(() => createElement(Fragment, {}, Stack()), {}))), { env, navigation, bar: () => all(page.tree, n => n.type === "Bar")[0], glow: () => all(page.tree, n => n.key === "dewglass-glow")[0] });
}
test("settings: the glow runs behind the bar, as one picture without an edge", () => {
    for (const [index, name] of [[0, "SearchableSettingsList"], [1, "SettingsList"]]) {
        const page = openPage({}, { index, name }); page.render(); assert.equal(page.navigation.sets, 1); page.render(); assert.equal(page.navigation.sets, 1, "asked once");
        const top = pictures(page.bar())[0].props, below = pictures(page.glow())[0].props;
        assert.equal(top.source.uri, below.source.uri); assert.deepEqual([top.style.top, below.style.top], [0, -108]); assert.equal(top.style.height, 844); assert.equal(below.style.height, 844);
        assert.equal(readPng(top.source.uri).at(0, 0).length > 3 ? readPng(top.source.uri).at(0, 0)[3] : 255, 255, "solid"); assert.equal(flat(page.glow().props.style).overflow, "hidden");
        assert.equal(page.options.contentStyle.borderTopWidth, 0); assert.equal(page.options.headerShadowVisible, false); assert.equal(page.options.contentStyle.backgroundColor, "sheet"); assert(page.options.title);
    }
});
test("settings: the two pictures line up by themselves, whichever is drawn first", () => {
    for (const barLast of [false, true]) { const page = openPage({}, { barLast }); page.settle(); assert(page.bar()); assert.equal(flat(pictures(page.glow())[0].props.style).top, -108); }
});
test("settings: a page that opens from a row gets the same cards, and every row keeps its tap", () => {
    const opt = {}, page = openPage(opt); page.render(); const rows = cells(page.tree), plain = mount(createElement(makeDiscord().files[P.settings].SettingsList, {})).tree;
    assert.deepEqual(rows.map(c => texts(c).join()), cells(plain).map(c => texts(c).join())); tableRows(page.tree).forEach(n => n.props.onPress && n.props.onPress()); assert.deepEqual(opt.opened, ["DM_FILTER", "TAGS", "AGE"]);
    assert.deepEqual(rows.slice(1, 4).map(c => flat(c.props.children.props.style).borderTopLeftRadius), [24, 0, 0]); assert.equal(rows[1].props.children.props.onTouchStart !== undefined, true); assert.equal(rows[3].props.children.props.onTouchStart, undefined, "a row that does nothing does not react");
});
test("settings: the switch, a crash and unloading give the bar and the pages back", () => {
    const page = openPage(), env = page.env, discord = openPage({ store: { areas: { settings: false } } }); page.render(); assert(page.bar());
    env.press("Glass settings", false); page.render(); page.render(); assert.equal(page.navigation.sets, 2); assert.equal(page.bar(), undefined); assert.deepEqual(seen(page.tree), seen(discord.tree)); assert.equal(page.options.contentStyle.borderTopWidth, 1);
    env.press("Glass settings", true); page.render(); page.render(); assert(page.bar()); assert.equal(flat(pictures(page.glow())[0].props.style).top, -108);
    env.plugin.onUnload(); page.render(); assert.equal(page.bar(), undefined); assert.deepEqual(seen(page.tree), seen(discord.tree));
    const late = openPage({ store: { areas: { settings: false } } }); late.env.press("Glass settings", true); late.render(); late.render(); assert(late.bar(), "also when it is switched on while the page is open");
    const broken = openPage(); broken.render(); const View = broken.env.RN.View; broken.env.press("Ember"); broken.env.RN.View = () => { throw new Error("glass broke"); }; broken.render(); broken.env.RN.View = View; broken.render(); broken.render(); assert.deepEqual(seen(broken.tree), seen(discord.tree));
});
test("settings: other pages, other lists and unknown versions keep Discord's bar", () => {
    const own = openPage({}, { Page: () => () => createElement("OwnPage", {}) }); own.render(); assert.equal(own.bar(), undefined); assert.equal(own.options.contentStyle.borderTopWidth, 1); assert.equal(own.options.headerBackground, undefined);
    const plain = mount(createElement(makeDiscord().files[P.settings].SettingsList, {})).tree; assert.deepEqual(seen(mount(createElement(boot().files[P.settings].SettingsList, {})).tree), seen(plain), "the same list outside of Settings");
    for (const how of [{ bar: null }, { bar: 0 }, { supported: false }]) { const page = openPage({}, how); page.render(); page.render(); const pic = pictures(page.glow())[0].props; assert.equal(pic.style.top, 0); assert(readPng(pic.source.uri).at(0, 0)[3] < 5, "fades in below the bar"); }
    const old = boot(); assert(all(settingsScreen(old).tree, n => n.key === "dewglass-glow").length, "navigation parts missing"); assert(!("Error" in old.status()));
    const discord = makeDiscord(); all(discord.files[P.settingsNav].default.type(), () => false); const nav = discord.files[P.settingsNav].default, draw = nav.type;
    nav.type = () => { const el = draw(); all(el, n => n.type === "Screen").forEach(n => { const was = n.props.options; n.props.options = i => ({ ...was(i), headerTransparent: true }); }); return el; }; const clear = openPage({ discord }); clear.render(); assert.equal(clear.options.headerBackground, undefined);
});
test("settings: the page of Dewglass has the glow behind its bar too", () => {
    const page = openPage({}, { Page: env => env.plugin.settings }); page.render(); assert(page.bar()); assert.equal(flat(pictures(page.glow())[0].props.style).top, -108);
});
test("settings: drawing again reuses frames and rows, until the look changes", () => {
    const env = boot(), item = { type: "section_row", setting: "CLIPS", start: true, end: false, settingData: { type: "route", IconComponent: () => null } }; let got = [];
    const render = info => { got.push(info.item); return createElement("Row", {}); }, Screen = env.files[P.settings].SearchableSettingsList.type().type; let row;
    const draw = () => mount(createElement(Screen, { list: createElement(p => { row = p.renderItem; return null; }, { renderItem: render, data: [item] }) }));
    draw(); const first = row, frame = first({ item }).props.style; draw(); assert.equal(row, first); assert.equal(first({ item }).props.style, frame); assert.equal(got[0], got[1]); assert.notEqual(got[0], item); assert.equal(item.settingData.IconComponent(), null, "Discord's own data is not changed");
    env.press("Ember"); draw(); assert.notEqual(row, first); assert.notEqual(row({ item }).props.style, frame);
});
test("settings: missing, new or broken parts leave Discord's screen working", () => {
    [P.settingsNav, P.searchBar, P.inputBox, P.arrow, P.divider].forEach(file => { const discord = makeDiscord(), keep = discord.files[file], env = boot({ discord, missing: [file] }); discord.files[file] = keep; assert.equal(tableRows(settingsScreen(env).tree).length, 7, file); });
    const discord = makeDiscord(); discord.files[P.settings].SearchableSettingsList.type = () => createElement("NewList", {}); discord.files[P.settingsNav].default.type = () => null; discord.files[P.arrow].TableRowArrow = () => null; discord.files[P.divider].TableRowDivider = () => null;
    discord.files[P.inputBox].InputFieldContainer = () => null; const env = boot({ discord }); assert.equal(settingsScreen(env).tree.type, "NewList"); assert.equal(env.files[P.settingsNav].default.type(), null); assert(!("Error" in env.status()));
    const opt = { extraRows: [{ type: "section_row", setting: "NEW", settingData: { type: "hologram", useTitle: () => "New thing" }, start: true, end: true }, { type: "mystery", setting: "X", settingData: { useTitle: () => "Odd" } }] }, extra = cells(settingsScreen(boot(opt)).tree).slice(-2);
    assert.deepEqual(extra.map(cell => cell.props.children.type), ["TableRow", "TableRow"], "kinds of rows it does not know get no frame");
    const noText = boot(); noText.discord.me = null; assert.equal(tableRows(settingsScreen(noText).tree).length, 7);
});
test("settings: a crash in the glass brings back Discord's list and switches the glass off until the next start", () => {
    const env = boot(), View = env.RN.View, page = settingsScreen(env); let broken = true;
    env.press("Ember"); env.RN.View = () => { if (broken) throw new Error("glass broke"); return null; };
    page.render(); env.RN.View = View; broken = false; assert.deepEqual(seen(page.tree), seen(plainSettings())); page.render(); assert.deepEqual(seen(page.tree), seen(plainSettings())); assert(env.status().Error.includes("glass broke"));
});
test("settings page: glow, cards and icon tiles with the switch on, the old plain page with it off", () => {
    const env = boot(), tree = env.settings().tree, glow = t => all(t, n => n.key === "dewglass-glow").length; assert.equal(glow(tree), 1);
    const find = (t, label) => all(t, n => typeof n.type === "string" && n.props.label === label); assert.equal(find(tree, "Glass settings").length, 1); assert.equal(find(tree, "Copy Settings info").length, 1); assert.equal(find(tree, "Organize servers into folders")[0].props.arrow, true);
    assert.equal(all(tree, n => n.key === "presets")[0].props.style[0].borderRadius, 24); env.press("Glass settings", false); const plain = env.settings().tree; assert.equal(glow(plain), 0); assert.equal(find(plain, "Organize servers into folders")[0].props.arrow, undefined);
    assert.equal(find(plain, "Glass settings").length, 1, "can be turned on again"); assert.deepEqual(all(plain, n => n.key === "presets")[0].props.style, { gap: 12 });
    const icons = makeDiscord(); icons.files["design/components/Icon/native/redesign/generated/SettingsIcon.tsx"] = { SettingsIcon: p => createElement("Gear", p) }; const toggle = find(boot({ discord: icons }).settings().tree, "Glass settings")[0]; assert.equal(flat(toggle.props.icon.props.style).width, 32);
    const own = makeDiscord(); own.rows.TableRowGroup = own.files[P.group].TableRowGroup; Object.defineProperty(own.rows, "TableRowGroup", { get: () => own.files[P.group].TableRowGroup }); const boxes = all(boot({ discord: own }).settings().tree, n => "accessibilityRole" in n.props && "accessibilityLabel" in n.props && Array.isArray(n.props.style)); assert(boxes.length > 4 && boxes.every(n => flat(n.props.style).borderRadius === 24 && flat(n.props.style).backgroundColor.length === 9));
    assert(texts(boot({ noSettingsUi: true }).settings().tree).includes("Glass settings: On"));
});

// ---- Copy Settings info ----
/** What React keeps for a drawn screen: linked nodes with the real props, personal ones included. */
function fiberTree(node, parent = null) {
    const fiber = { type: node[0], elementType: node[0], memoizedProps: node[1], return: parent, child: null, sibling: null }; let last = null;
    node.slice(2).forEach(kid => { const next = fiberTree(kid, fiber); if (last) last.sibling = next; else fiber.child = next; last = next; }); return fiber;
}
function openSettings(env, screen) {
    const f = env.files, secret = { label: "Secret label", onPress() { }, icon: null, "482913377120045078": 1, "kai.private": 2, "Kai Private": 3, "a message from a friend": 4, value: "mfa.SeCrEt" };
    const list = [f[P.settings].SearchableSettingsList.type, { node: "Secret node" }, [function FlashList() { }, { data: ["Secret item"], renderItem() { } }, [f["modules/settings/native/search/SettingSearchBar.tsx"].default, {}, [f[P.searchBar].SearchBar, { testID: "user_settings_search_input", defaultValue: "Secret search" }]],
        [f["design/components/TableRow/native/TableRow.native.tsx"].TableRow, secret, [f[P.arrow].TableRowArrow, {}], ["RCTText", { children: "Kai Private" }]], [f["design/components/TableRow/native/TableRow.native.tsx"].TableRow, secret]]];
    const root = fiberTree([null, null, [function AppRoot() { }, { user: kai }, [f[P.settingsNav].default.type, { route: "Secret route" }, screen ? [screen, {}, list] : [function Empty() { }, {}], [function PluginPage() { }, {}]]]]); root.stateNode = { current: root };
    let deep = root; while (deep.child) deep = deep.child; return deep;
}
const infoOf = env => { env.press("Copy Settings info"); return env.copied[env.copied.length - 1]; };
test("info: names the real parts of the open screen, and nothing personal", () => {
    const env = withMe(); settingsScreen(env); drawn = openSettings(env, env.files["modules/user_settings/overview/native/SettingsOverviewScreen.tsx"].default); let text; try { text = infoOf(env); } finally { drawn = null; }
    for (const part of ["Screen: default in modules/user_settings/overview/native/SettingsOverviewScreen.tsx", "List: ", "Header: ", "Search: ", "Row: TableRow in design/components/TableRow/native/TableRow.native.tsx", "Row group: ", "Section title: ", "Icon: ", "Arrow: ", "Account tap: onRouteSettingOnPress", "Drawn screen", "FlashList", "props label onPress icon", "Settings list: hooked"]) assert(text.includes(part), part + "\n" + text);
    assert(/Row: TableRow[^\n]*\n[^\n]*drawn 2/.test(text), text); assert(/inside [^\n]*AppRoot/.test(text));
    for (const secret of [...Object.values(kai), "Secret", "SeCrEt", "friend", "482913"]) assert(!text.toLowerCase().includes(String(secret).toLowerCase()), "leaks " + secret);
    assert.equal(env.toasts[env.toasts.length - 1], "Copied. Paste it in the chat.");
});
test("info: finds a screen that has another file, says so when Settings is closed, and never throws", () => {
    const moved = withMe(); drawn = openSettings(moved, function OtherOverview() { }); try { assert(infoOf(moved).includes("Drawn screen")); } finally { drawn = null; }
    const closed = withMe(); drawn = openSettings(closed, null); try { assert(infoOf(closed).includes("was not open")); } finally { drawn = null; } assert(closed.toasts[0].includes("not open"));
    assert(infoOf(withMe()).includes("could not be read")); assert(infoOf(boot({ missing: Object.values(P) })).includes("file not found")); assert(infoOf(boot({ finderFails: true })).includes("file not found")); assert(infoOf(boot({ noDistra: true })).includes("Unknown version"));
    const off = withMe({ store: { enabled: false } }); assert(infoOf(off).includes("Settings info"), "also with Dewglass off");
});

// ---- Backgrounds ----
test("backgrounds: disabled by default and a failed launch disables the feature", () => {
    const store = { background: { type: "video", url: "https://invalid.example/clip.mp4" }, myBackgrounds: [{ id: "keep", back: { name: "Saved" } }] };
    let requests = 0;
    const env = boot({ store, fetcher: () => { requests++; throw new Error("network should remain unused"); } });
    assert.equal(env.store.communityBackgrounds, false); assert.equal(env.store.background.url, store.background.url);
    assert.equal(drawnBack(chatOf(env).tree).length, 0); assert.equal(requests, 0);
    let tree = env.settings().tree;
    let control = all(tree, n => n.props.label === "Community Backgrounds")[0]; assert(control);
    assert.equal(all(tree, n => n.props.label === "Browse backgrounds").length, 0);
    control.props.onPress();
    tree = env.settings().tree;
    assert.equal(env.store.communityBackgrounds, true);
    control = all(tree, n => n.props.label === "Community Backgrounds")[0];
    assert(control.props.subLabel.includes("Currently On"));
    assert.equal(all(tree, n => n.props.label === "Browse backgrounds").length, 1);
    const crash = boot({ store: { communityBackgrounds: true, background: { ...LINK }, myBackgrounds: store.myBackgrounds, booting: true, enabled: true } });
    assert.equal(crash.store.communityBackgrounds, false); assert.equal(crash.store.background, null); assert.deepEqual(crash.store.myBackgrounds, store.myBackgrounds);
});

const STARTERS = ["Night Rain", "Rolling Fog", "Old Cemetery", "Misty Forest", "Starry Night", "First Snow", "Embers", "Moonlit Graves", "Pine Ridge", "Quiet Moon"];
/** Opens Community Backgrounds the way a finger does. */
function backgrounds(opt = {}) {
    opt = { ...opt, store: { ...(opt.store || {}), communityBackgrounds: true } };
    const env = boot(opt), page = env.settings();
    const find = name => all(page.tree, n => typeof n.type === "string" && (n.props.label === name || n.props.accessibilityLabel === name))[0];
    const tap = name => { const node = find(name); assert(node, "no control " + name + " in " + texts(page.tree).join(" | ").slice(0, 600)); (node.props.onPress || node.props.onValueChange)(!node.props.value); page.render(); };
    const write = text => { all(page.tree, n => n.props.accessibilityLabel === "Code of the background")[0].props.onChangeText(text); env.time.tick(500); page.render(); };
    const said = () => all(page.tree, n => n.key === "state")[0].props.children;
    tap("Community Backgrounds");
    tap("Browse backgrounds");
    return { env, page, find, tap, write, said, words: () => texts(page.tree).join("\n"), store: env.store };
}
/** What is on disk after a start that went well. */
const rested = store => ({ ...JSON.parse(JSON.stringify(store)), booting: false });
const chatOf = env => mount(createElement(env.files[P.view].default, {}));
const drawnBack = tree => all(tree, n => n.type === "View" && n.props.accessibilityElementsHidden);
const sceneCode = more => JSON.stringify({ name: "Mine", colors: ["#101820", "#203040"], ...more });
const MEDIA = { fast: "components_native/common/FastImage.tsx", video: "components_native/common/Video.tsx", picker: "modules/image/native/ImagePicker.tsx", folder: "../discord_common/js/packages/rtn-codegen/js/NativeFileModule.tsx", files: "utils/FileManagerUtils.native.tsx" };
function withMedia(opt = {}) {
    const discord = makeDiscord(opt), removed = opt.removed = [];
    Object.assign(discord.files, { [MEDIA.fast]: { default: p => createElement("Fast", p) }, [MEDIA.video]: { VideoComponent: p => createElement("Film", p) }, [MEDIA.folder]: { default: { getConstants: () => ({ DocumentsDirPath: "/var/app 1/Documents" }) } },
        [MEDIA.files]: { removeFile: (where, file) => { removed.push([where, file]); return Promise.resolve(); } }, [MEDIA.picker]: { default: { launchImageLibraryAsync: ask => { opt.asked = ask; return Promise.resolve(opt.picked); } } } });
    opt.props = { ...opt.props, keepLocalCopy: { pick() { }, keepLocalCopy: ask => { opt.kept = ask; return Promise.resolve([opt.copyFails ? { status: "error" } : { status: "success", localUri: "file:///var/old/Documents/abc/" + ask.files[0].fileName }]); } } };
    return Object.assign(opt, { discord });
}
const saved = (back, more) => ({ version: manifest.version, communityBackgrounds: true, background: back, ...more });
const LINK = { name: "Cat", author: "", type: "image", url: "https://pics.test.org/cat.jpg" };

test("backgrounds: nothing is chosen at first, and every scene applies, shows in chats, lists and Settings, and goes back", () => {
    const b = backgrounds(); assert.equal(b.store.background, null); assert.deepEqual(b.store.myBackgrounds, []); assert.equal(drawnBack(chatOf(b.env).tree).length, 0);
    for (const name of STARTERS) {
        b.tap("Apply " + name); assert(b.find("In use: " + name)); assert.equal(b.store.background.name, name);
        const chat = drawnBack(chatOf(b.env).tree)[0]; assert(chat, name); assert(pictures(chat).length > 1, name); pictures(chat).forEach(p => readPng(p.props.source.uri));
        assert.equal(chat.props.pointerEvents, "none"); assert.equal(drawnBack(settingsScreen(b.env).tree).length, 1, name + " in Settings");
        assert.equal(drawnBack(mount(createElement(b.env.files[P.channels].default, {})).tree).length, 1, name + " in lists");
    }
    b.tap("Use the wallpaper of my preset"); assert.equal(b.store.background, null); assert.equal(drawnBack(chatOf(b.env).tree).length, 0); assert(!("Error" in b.env.status()));
});
test("backgrounds: text stays readable on every scene with every preset, also when someone asks for no dimming", () => {
    let low = 99, where = "";
    for (const preset of PRESETS) {
        const b = backgrounds({ store: { version: manifest.version, preset } });
        for (const name of STARTERS) {
            b.tap("Apply " + name); b.store.background.dim = 0; b.store.dim = 0.01;
            const env = boot({ store: rested(b.store) }), box = drawnBack(chatOf(env).tree)[0], dim = flat(all(box, n => n.key === "dim")[0].props.style).backgroundColor, text = rgb(env.theme().type === "light" ? "#10192a" : "#f4f7fb"), layers = [];
            // Every picture with the strength it really gets from the boxes around it.
            (function walk(node, strength) {
                if (Array.isArray(node)) return node.forEach(n => walk(n, strength));
                if (!node || typeof node !== "object" || node.key === "dim") return;
                const style = flat(node.props.style), now = strength * (style.opacity === undefined ? 1 : style.opacity);
                if (node.type === "Image") layers.push({ uri: node.props.source.uri, now });
                walk(node.props.children, now);
            })(box, 1);
            const base = readPng(layers.shift().uri), spots = [], seenBefore = new Set();
            for (let y = 0; y < base.height; y += 9) for (let x = 0; x < base.width; x += 9) spots.push(base.at(x, y).slice(0, 3));
            // The strongest patch of each layer, as large as a part of a letter, over every spot of the ground.
            const tops = layers.filter(l => !seenBefore.has(l.uri + l.now) && seenBefore.add(l.uri + l.now)).map(({ uri, now }) => {
                const pic = readPng(uri), side = 6; let best = 0;
                for (let y = 0; y + side <= pic.height; y += 3) for (let x = 0; x + side <= pic.width; x += 3) { let sum = 0; for (let i = 0; i < side * side; i++) sum += pic.at(x + i % side, y + (i / side | 0))[3]; best = Math.max(best, sum); }
                return { color: pic.at(0, 0).slice(0, 3), a: best / side / side / 255 * now };
            });
            assert(tops.length && tops.every(l => l.a > 0), name);
            for (const spot of spots) for (const top of [{ color: spot, a: 0 }, ...tops]) {
                const seen = ratio(cover(spot.map((v, i) => v * (1 - top.a) + top.color[i] * top.a), dim), text); if (seen < low) { low = seen; where = preset + ", " + name; }
            }
        }
    }
    console.log("     lowest contrast on a scene " + low.toFixed(2) + " (" + where + ")"); assert(low >= 4.5, where + " " + low);
});
test("backgrounds: the editor says what is wrong and on which line", () => {
    const b = backgrounds(); b.tap("Create"); b.tap("Start with a scene"); assert.equal(b.said(), "The code is fine.");
    for (const [text, part] of [["", "start with {"], ["[]", "start with {"], ["{\n\"name\": \"A\"\n\"colors\": []}", "Line 3: a comma or } is missing"], ["{\n\"name\": \"A,\n}", "Line 2: this text has no closing quote"], ["{\"name\": A}", "has to be in \"quotes\""], ["{\"name\": \"A\",}", "comma too many"], ["{\"name\": \"A\"} x", "after the last }"], ["{\"name\": \"A\", \"colors\": [\"#123456\"", "missing"],
        ["{\"name\": \"A\", \"name\": \"B\"}", "there twice"], ["{\"__proto__\": {}}", "cannot be used"], ["{\"name\": \"A\"}", "\"colors\" is missing"], [sceneCode({ colors: ["red"] }), "#1b2a3c"], [sceneCode({ colors: Array(6).fill("#123456") }), "5 items at most"], [sceneCode({ name: " " }), "Give your background a name"], [sceneCode({ name: "x".repeat(41) }), "40 characters"], [sceneCode({ script: "x" }), "\"script\" is not known"],
        [sceneCode({ layers: [{ kind: "constructor" }] }), "Layer 1: \"kind\" has to be one of"], [sceneCode({ layers: [{ kind: "rain" }, { kind: "rain", amount: 9 }] }), "from 0 to 1"], [sceneCode({ layers: [{ kind: "moon", amount: 1 }] }), "not known in a layer of the kind moon"], [sceneCode({ layers: Array(9).fill({ kind: "hills" }) }), "8 items at most"], [sceneCode({ layers: Array(5).fill({ kind: "rain" }) }), "4"], [sceneCode({ type: "toString" }), "scene, image, gif or video"], ["{" + " ".repeat(8000) + "}", "too long"], ["{\"a\":" + "[".repeat(50), "too many brackets"]]) {
        b.write(text); assert(b.said().includes(part), JSON.stringify(text.slice(0, 80)) + " said " + b.said());
    }
    b.write(sceneCode().replace(/"/g, "\u201c")); assert.equal(b.said(), "The code is fine.", "curly quotes of the iPhone keyboard"); b.tap("Save"); assert.equal(b.store.myBackgrounds[0].back.name, "Mine");
});
test("backgrounds: the written format matches the code", () => {
    const doc = fs.readFileSync(path.join(root, "community", "README.md"), "utf8"), b = backgrounds(); b.tap("Create"); b.tap("Start with a scene"); b.write(doc.match(/### Example\n\n```json\n([\s\S]*?)```/)[1]); assert.equal(b.said(), "The code is fine.");
    b.write(sceneCode({ layers: [{ kind: "x" }] })); for (const kind of b.said().split("one of ")[1].split(", ")) assert(doc.includes("`" + kind.replace(".", "") + "`"), kind);
});
test("backgrounds: code from others is only read, never run, and strange links are refused", () => {
    const b = backgrounds(); b.tap("Create"); b.tap("Picture from a link"); globalThis.ran = false; b.tap("Save and apply"); assert(b.said().includes("your own link")); assert.equal(b.store.background, null);
    for (const text of ["{\"name\": (globalThis.ran = true)}", "{\"name\": `${globalThis.ran = true}`}", "globalThis.ran = true", "{get name() { globalThis.ran = true }}", "{\"name\": new Date()}"]) { b.write(text); assert(/^Line 1/.test(b.said()), b.said()); b.tap("Save and apply"); assert.equal(b.store.background, null); }
    const link = (url, type = "image") => { b.write(JSON.stringify({ name: "L", type, url })); return b.said(); };
    for (const url of ["http://a.com/x.png", "javascript:alert(1)", "data:image/png;base64,AA", "file:///etc/passwd", "https://localhost/x.png", "https://192.168.1.1/x.png", "https://user:pw@a.com/x.png", "https://a.com:8080/x.png", "https://nas.local/x.png", "https://discord.com/api/v9/users/@me", "https://cdn.discordapp.com/x.png", "https://a.com/x y.png", "https://a.com/x.js", "https://a.com/x.svg", "https://a.com/x.mp4", 5]) assert.notEqual(link(url), "The code is fine.", String(url));
    assert.notEqual(link("https://a.com/x.png", "gif"), "The code is fine."); assert.notEqual(link("https://a.com/x.webm", "video"), "The code is fine.");
    assert.equal(link("https://a.com/x.gif?s=1", "gif"), "The code is fine."); assert.equal(link("https://a.com/x.mp4", "video"), "The code is fine."); assert.equal(link("https://a.com/x"), "The code is fine."); assert.equal(globalThis.ran, false); delete globalThis.ran;
});
test("backgrounds: create, edit, duplicate and delete, and an edit shows at once when it is in use", () => {
    const b = backgrounds(); b.tap("Create"); b.tap("Start with a scene"); b.write(sceneCode()); b.tap("Save and apply"); assert.equal(b.store.background.name, "Mine"); assert(b.find("In use: Mine"));
    b.tap("Edit Mine"); b.write(sceneCode({ name: "Newer", colors: ["#401010"] })); b.tap("Close"); assert(b.find("Tap again to leave without saving")); b.tap("Save"); assert.equal(b.store.myBackgrounds.length, 1); assert.equal(b.store.background.name, "Newer");
    b.tap("Duplicate Newer"); assert.deepEqual(b.store.myBackgrounds.map(e => e.back.name).sort(), ["Newer", "Newer copy"]);
    b.tap("Delete Newer"); assert.equal(b.store.myBackgrounds.length, 2, "asks first"); b.tap("Tap again to delete Newer"); assert.deepEqual(b.store.myBackgrounds.map(e => e.back.name), ["Newer copy"]); assert.equal(b.store.background, null, "back to the preset");
    assert.equal(boot({ store: rested(b.store) }).store.myBackgrounds.length, 1, "still there after a restart");
});
test("backgrounds: movement uses iOS, is shared, and stops off screen, in the background, with Reduce Motion and when turned off", () => {
    const running = o => o.loops.filter(l => l.on), rain = store => { const b = backgrounds({ store }); b.tap("Apply Night Rain"); return rested(b.store); }, store = rain();
    const o = { calm: false, loops: [], store }, env = boot(o), chat = chatOf(env); const count = running(o).length; assert(count >= 4, "rain and fog move: " + count); assert(running(o).every(l => l.to.useNativeDriver === true && l.to.isInteraction === false));
    const list = settingsScreen(env); assert.equal(running(o).length, count, "Settings moves in step with the same clocks"); list.unmount(); assert.equal(running(o).length, count); env.listeners.forEach(f => f("background")); assert.equal(running(o).length, 0, "app in the background"); env.listeners.forEach(f => f("active")); assert.equal(running(o).length, count);
    chat.unmount(); assert.equal(running(o).length, 0, "off screen"); assert.equal(env.listeners.size, 0); chatOf(env); assert(running(o).length > 0); env.plugin.onUnload(); assert.equal(running(o).length, 0, "after unload");
    for (const more of [{ calm: true }, {}, { calm: false, store: { ...store, moveBackground: false } }, { calm: false, props: { useRoute: { useRoute: () => ({}), useNavigation: () => ({}), useIsFocused: () => false } } }]) { const q = { loops: [], ...more, store: rested(more.store || store) }, e = boot(q); assert.equal(drawnBack(chatOf(e).tree).length, 1, "a still picture"); assert.equal(running(q).length, 0, JSON.stringify(Object.keys(more))); }
    const still = backgrounds({ calm: false, loops: [] }); still.tap("Apply Quiet Moon"); still.env.opt.loops.length = 0; chatOf(still.env); assert.equal(running(still.env.opt).length, 0); assert(still.words().includes("By Dewglass. Still")); assert(still.words().includes("By Dewglass. Animated"));
});
test("backgrounds: a picture, a GIF and a video use Discord's own parts, and a missing or broken one gives the preset back", () => {
    const show = (back, opt = {}) => { const env = boot(withMedia({ calm: false, loops: [], store: saved(back), ...opt })); return { env, chat: chatOf(env), list: settingsScreen(env) }; };
    let s = show(LINK), one = all(s.chat.tree, n => n.type === "Fast")[0]; assert.equal(one.props.source.uri, LINK.url); assert.equal(one.props.resizeMode, "cover"); assert.equal(one.props.enableAnimation, false); assert.equal(all(s.list.tree, n => n.type === "Fast").length, 1);
    one.props.onError(); assert.equal(all(chatOf(s.env).tree, n => n.type === "Fast").length, 0, "broken link"); assert(pictures(chatOf(s.env).tree).length); assert(s.env.status().Background.includes("could not be loaded"));
    s = show({ ...LINK, type: "gif", url: "https://pics.test.org/a.gif" }); assert.equal(all(s.chat.tree, n => n.type === "Fast")[0].props.paused, false); assert.equal(all(s.list.tree, n => n.type === "Fast")[0].props.paused, true, "still in Settings");
    s = show({ ...LINK, type: "gif", url: "https://pics.test.org/a.gif" }, { calm: true }); assert.equal(all(s.chat.tree, n => n.type === "Fast")[0].props.paused, true, "Reduce Motion");
    const film = { ...LINK, type: "video", url: "https://pics.test.org/a.mp4" }; s = show(film); one = all(s.chat.tree, n => n.type === "Film")[0]; assert.equal(one.props.muted, true); assert.equal(one.props.paused, false); assert.equal(all(s.list.tree, n => n.type === "Film").length, 0, "one video at a time"); assert.equal(all(show(film, { calm: true }).chat.tree, n => n.type === "Film")[0].props.paused, true);
    for (const back of [film, { ...LINK, type: "gif", url: "https://pics.test.org/a.gif" }]) { const env = boot({ store: saved(back) }), tree = chatOf(env).tree; assert.equal(all(tree, n => n.type === "Messages").length, 1); assert(pictures(tree).length, "the wallpaper of the preset"); }
    assert.equal(pictures(chatOf(boot({ store: saved(LINK) })).tree).some(p => p.props.source.uri === LINK.url), true, "a still picture works without Discord's part");
});
test("backgrounds: broken saved data, a reset and a crash at the start never lose your own ones or break Discord", () => {
    for (const bad of [5, "x", [], {}, { type: "scene" }, { name: "A", type: "video", url: "file:///x" }, { name: "A", type: "scene", colors: ["#123456"], layers: [{ kind: "x" }] }, { name: "A", type: "image", file: 5 }]) { const env = boot({ store: saved(bad, { myBackgrounds: [{ id: "a", back: bad }] }) }); assert.equal(drawnBack(chatOf(env).tree).length, 0); const page = env.settings(); const control = all(page.tree, n => n.props.label === "Community Backgrounds")[0]; (control.props.onValueChange || control.props.onPress)(true); page.render(); all(page.tree, n => n.props.label === "Browse backgrounds")[0].props.onPress(); page.render(); assert(texts(page.tree).includes("Community")); }
    const mine = [{ id: "a", back: LINK }], crash = boot({ store: saved(LINK, { myBackgrounds: mine, booting: true, enabled: true }) }); assert.equal(crash.store.safeMode, true); assert.equal(crash.store.background, null); assert.deepEqual(crash.store.myBackgrounds, mine);
    const reset = boot({ store: saved(LINK, { myBackgrounds: mine }) }); reset.press("Reset to normal Discord"); assert.equal(reset.store.background, null); assert.deepEqual(reset.store.myBackgrounds, mine);
    const off = backgrounds({ store: { enabled: false } }); off.tap("Apply Embers"); assert.equal(off.store.background.name, "Embers"); assert(off.env.toasts.pop().includes("when Dewglass is on"));
});
/** Distra's own part: its section, its rows and the setter that moves keys of plugins to "Plugin Settings". */
function distraSettings() {
    const went = [], config = { VendettaCustomPage: { type: "route" } }, builders = { createList: o => ({ type: "list", sections: o.sections }) }, opt = { discord: makeDiscord() };
    opt.discord.files["modules/settings/native/renderer/SettingBuilders.tsx"] = builders;
    opt.props = { SETTING_RENDERER_CONFIG: { SETTING_RENDERER_CONFIG: config }, getRootNavigationRef: { getRootNavigationRef: () => ({ navigate: (...a) => went.push(a) }) } };
    return { went, config, builders, opt, sections: () => [{ label: "Account Settings", settings: ["ACCOUNT"] }, { label: "Distra", settings: ["DISTRA_PLUGINS"] }, { settings: ["LOGOUT"] }] };
}
test("backgrounds: Discord Settings receives no extra row patch while backgrounds are disabled", () => {
    const d = distraSettings(), env = boot(d.opt), sections = d.sections(); d.builders.createList({ sections }); d.builders.createList({ sections });
    assert.deepEqual(sections.map(s => s.settings.length), [1, 1, 1]); assert.deepEqual(Object.keys(d.config), ["VendettaCustomPage"]);
    assert.equal(env.store.communityBackgrounds, false);
});
test("backgrounds: nothing goes online before the page opens, and links of others wait for a tap", () => {
    const asked = [], opt = withMedia({ fetcher: url => { asked.push(url); return Promise.resolve({ ok: false }); } }), env = boot(opt); env.settings(); chatOf(env); settingsScreen(env); assert.equal(asked.length, 0);
    const b = backgrounds(withMedia({ fetcher: opt.fetcher })); assert.equal(asked.length, 1); assert(asked[0].startsWith("https://raw.githubusercontent.com/kkaixzz/distra-dewglass/")); b.tap("Apply Embers"); b.tap("My backgrounds"); assert.equal(asked.length, 1);
});
slow("backgrounds: the community list shows good entries, skips bad ones, and asks before it opens a link", async () => {
    const list = { backgrounds: [{ name: "Teal", author: "Ana", colors: ["#0a2a2a"] }, { name: "Bad", colors: ["x"] }, null, { ...LINK, author: "Bo" }, { name: "Sneaky", type: "image", file: "/etc/passwd" }] };
    const b = backgrounds(withMedia({ fetcher: url => Promise.resolve(url.includes("/main/") ? { ok: false } : { ok: true, text: () => Promise.resolve(JSON.stringify(list)) }) })); await settle(); b.page.render(); b.env.time.tick(5000); b.page.render();
    assert(b.find("Apply Teal") && b.find("Apply Cat") && !b.find("Apply Bad") && !b.find("Apply Sneaky")); assert(b.words().includes("By Ana. Still")); assert.equal(all(b.page.tree, n => n.type === "Fast").length, 0); b.tap("Show Cat from pics.test.org"); assert.equal(all(b.page.tree, n => n.type === "Fast").length, 1);
    b.tap("Save a copy of Teal"); assert.equal(b.store.myBackgrounds[0].back.name, "Teal"); b.tap("Apply Teal"); assert.equal(b.store.background.author, "Ana");
    for (const fetcher of [() => Promise.reject(new Error("offline")), () => { throw new Error("x"); }, () => Promise.resolve({ ok: true, text: () => Promise.resolve("<html>") }), undefined]) { const off = backgrounds({ fetcher }); await settle(); off.page.render(); assert(off.words().includes("could not be loaded"), off.words()); assert(off.find("Apply Night Rain")); }
    const file = JSON.parse(fs.readFileSync(path.join(root, "community", "backgrounds.json"), "utf8")); assert(Array.isArray(file.backgrounds)); const real = backgrounds({ fetcher: () => Promise.resolve({ ok: true, text: () => Promise.resolve(JSON.stringify(file)) }) }); await settle(); real.page.render(); for (const entry of file.backgrounds) assert(real.find("Apply " + entry.name), entry.name);
});
slow("backgrounds: a picture or video from the phone is copied, keeps working after an update of iOS folders, and is deleted with its background", async () => {
    const opt = withMedia({ calm: false, loops: [], picked: { assets: [{ uri: "file:///tmp/my clip.mov", fileName: "my clip.mov", type: "video/quicktime", fileSize: 5e6 }] } }), b = backgrounds(opt); b.tap("Create"); b.tap("Choose a video"); await settle(); b.page.render();
    assert.equal(opt.asked.mediaType, "video"); assert.equal(opt.kept.destination, "documentDirectory"); assert.deepEqual(b.store.background, { name: "My video", author: "", type: "video", file: "abc/my_clip.mov" }); assert.equal(all(chatOf(b.env).tree, n => n.type === "Film")[0].props.source.uri, "file:///var/app%201/Documents/abc/my_clip.mov");
    assert(!b.find("Share My video"), "stays on the phone"); b.tap("Duplicate My video"); b.tap("Delete My video"); b.tap("Tap again to delete My video"); assert.equal(opt.removed.length, 0, "the copy still needs the file"); b.tap("Delete My video copy"); b.tap("Tap again to delete My video copy"); assert.deepEqual(opt.removed, [["documents", "abc/my_clip.mov"]]);
    for (const [picked, more, part] of [[{ didCancel: true }, {}, ""], [{ errorCode: "permission" }, {}, "could not be used"], [{ assets: [{ uri: "file:///a.jpg", fileSize: 9e8 }] }, {}, "too large"], [{ assets: [{ uri: "file:///a.jpg" }] }, { copyFails: true }, "could not be used"]]) { const c = backgrounds(withMedia({ picked, ...more })); c.tap("Create"); c.tap("Choose a picture"); await settle(); c.page.render(); assert.equal(c.store.myBackgrounds.length, 0); assert(c.words().includes(part)); assert(!c.words().includes("Choose a picture...")); }
    const gif = backgrounds(withMedia({ picked: { assets: [{ uri: "file:///a.gif", fileName: "a.gif", type: "image/gif" }] } })); gif.tap("Create"); gif.tap("Choose a picture"); await settle(); assert.equal(gif.store.background.type, "gif"); const none = backgrounds(); none.tap("Create"); assert(none.words().includes("no photo picker")); assert(!none.find("Choose a picture"));
});
slow("backgrounds: Share fills in a GitHub page and copies the code, Paste reads it back, and nothing is sent", async () => {
    const asked = [], opt = { clip: sceneCode({ name: "Pasted" }), fetcher: u => { asked.push(u); return Promise.resolve({ ok: false }); }, store: { version: manifest.version, myBackgrounds: [{ id: "a", back: { ...LINK } }] } }, b = backgrounds(opt); await settle(); const before = asked.length;
    b.tap("My backgrounds"); b.tap("Share Cat"); assert.equal(asked.length, before); assert(b.env.opened[0].startsWith("https://github.com/kkaixzz/distra-dewglass/issues/new?title=Community%20background%3A%20Cat&body=")); assert.deepEqual(JSON.parse(b.env.copied.pop()), LINK); assert(decodeURIComponent(b.env.opened[0]).includes(LINK.url));
    b.tap("Create"); b.tap("Start with a scene"); b.tap("Paste"); await settle(); b.env.time.tick(500); b.page.render(); assert.equal(b.said(), "The code is fine."); b.tap("Save"); assert.equal(b.store.myBackgrounds[0].back.name, "Pasted");
});

(async () => {
    for (const [name, fn] of later) {
        try { await fn(); passed++; console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n     " + (e && e.stack || e).split("\n").slice(0, 4).join("\n     ")); }
    }
    console.log("\n" + passed + " passed, " + failed + " failed");
    process.exit(failed ? 1 : 0);
})();
