// The themes page: the radio's colours

import * as TH from '../../codeplug/themes.js';
import {localText, t} from '../../i18n.js';
import {SCREEN_HEIGHT, SCREEN_WIDTH, SCREENS} from '../screens.js';
import {button, check, download, el, field, iconButton, pageHead, pickFiles, select, toast} from '../dom.js';
import {app, render} from '../state.js';

/* ---- themes: the radio's colours ---- */

// The theme being edited ({builtin: id} or {user: id}) and the screen of the preview
let themePick = {builtin: 0};
let themeScreen = 'vfo';
const screenCache = new Map(); // 'vfo/dark' -> the frame buffer's bytes

async function screenBytes(name, kind) {
    const key = `${name}/${kind}`;
    if (!screenCache.has(key)) {
        const packed = Uint8Array.from(atob(SCREENS[name][kind]), (c) => c.charCodeAt(0));
        const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        screenCache.set(key, new Uint8Array(await new Response(stream).arrayBuffer()));
    }
    return screenCache.get(key);
}

// A screen of the radio in these colours: the frame buffer's palette indexes coloured (the capture under a theme as
// dark as this one: its text edges took such colours)
async function drawScreen(canvas, colours, dark) {
    const bytes = await screenBytes(themeScreen, dark ? 'dark' : 'light');
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT);
    const rgb = colours.map((c) => [(c >> 16) & 0xFF, (c >> 8) & 0xFF, c & 0xFF]);
    for (let i = 0; i < bytes.length; i++) {
        for (const [k, idx] of [[0, bytes[i] >> 4], [1, bytes[i] & 0x0F]]) {
            const o = ((2 * i) + k) * 4;
            img.data.set(rgb[idx], o);
            img.data[o + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);
}

const hexColour = (c) => '#' + c.toString(16).padStart(6, '0').toUpperCase();

export function viewThemes(main) {
    const builtinName = (b) => localText({en: b.name[0], zh: b.name[1], es: b.name[2]});
    const roleText = (pair) => localText({zh: pair[0], en: pair[1]});
    const th = app.codeplug.themes;
    const changed = () => {
        app.codeplug.themesDirty = true;
    };
    const themeName = (pick) => (pick.user !== undefined ?
        (th.user.find((u) => u.id === pick.user)?.name || '—') : builtinName(TH.BUILTIN[pick.builtin]));
    const current = () => {
        if (themePick.user !== undefined) {
            const u = th.user.find((x) => x.id === themePick.user);
            if (u) {
                return {pick: themePick, colours: u.colours, dark: u.dark, user: u};
            }
            themePick = {builtin: 0};
        }
        const b = th.builtin[themePick.builtin];
        return {pick: themePick, colours: TH.builtinColours(th, themePick.builtin), dark: b.dark, builtin: b};
    };
    const list = el('div', {class: 'items'});
    const editor = el('div', {class: 'card drawer theme-editor'});
    const canvas = el('canvas', {class: 'theme-screen', width: SCREEN_WIDTH, height: SCREEN_HEIGHT});
    const screens = el('div', {class: 'theme-screens'});
    const SCREEN_NAMES = {vfo: 'VFO', channel: t('channels'), menu: t('themeMenu'), options: t('themeOptions'),
        quick: t('themeQuick'), fm: t('themeFm')};

    function swatches(colours) {
        return el('span', {class: 'swatches'}, [0, 6, 7, 8, 9, 13].map((i) =>
            el('i', {style: `background:${hexColour(colours[i])}`})));
    }

    function addUser(from) {
        const id = TH.freeUserId(th);
        if (id === null) {
            toast(t('themesFull'));
            return;
        }
        const base = from ?? current();
        th.user.push({id, name: TH.fitName(`${themeName(base.pick)} 2`), dark: base.dark, colours: [...base.colours]});
        themePick = {user: id};
        changed();
        draw();
    }

    function drawList() {
        const row = (pick, name, colours, opts) => el('div', {
            class: 'item theme-item' + (((pick.user ?? -1) === (themePick.user ?? -1) &&
                (pick.builtin ?? -1) === (themePick.builtin ?? -1)) ? ' selected' : '') + (opts.hidden ? ' hidden-theme' : ''),
            onclick: () => {
                themePick = pick;
                draw();
            },
        }, swatches(colours), el('span', {class: 'theme-name'}, name),
        opts.tag ? el('span', {class: 'tag'}, opts.tag) : null);
        list.replaceChildren(
            el('div', {class: 'group-title'}, t('themesBuiltin')),
            ...TH.BUILTIN.map((b, id) => row({builtin: id}, builtinName(b), TH.builtinColours(th, id), {
                hidden: th.builtin[id].hidden,
                tag: th.builtin[id].hidden ? t('themeHiddenTag') : (th.builtin[id].colours ? t('themeChangedTag') : null),
            })),
            el('div', {class: 'group-title'}, `${t('themesMine')} (${th.user.length} / ${TH.USER_THEMES_MAX})`),
            ...th.user.map((u) => row({user: u.id}, u.name || '—', u.colours, {})),
            ...(th.user.length ? [] : [el('div', {class: 'muted small', style: 'padding:6px 10px'}, t('themesNoneYet'))]));
    }

    function drawEditor() {
        const c = current();
        const edit = (fn) => {
            const first = c.builtin && !c.builtin.colours;
            if (first) { // a built-in theme's first change: its own colours copied
                c.builtin.colours = [...TH.BUILTIN[themePick.builtin].colours];
            }
            fn(c.builtin ? c.builtin.colours : c.user.colours);
            changed();
            if (first) { // its "back to its own colours" button now
                draw();
                return;
            }
            drawList();
            drawWarnings();
            drawScreen(canvas, current().colours, current().dark);
        };
        const warnings = el('div', {class: 'theme-warnings'});
        function drawWarnings() {
            const low = TH.lowContrast(current().colours);
            warnings.replaceChildren(...(low.length ? [el('div', {class: 'muted small'}, t('themeLowContrast')),
                ...low.map((w) => el('div', {class: 'warn-text small'},
                    `${roleText(TH.ROLES[w.a].name)} / ${roleText(TH.ROLES[w.b].name)}: ${w.ratio.toFixed(1)} : 1` +
                    ` (${t('themeAtLeast')} ${w.min})`))] : [el('div', {class: 'muted small'}, t('themeContrastOk'))]));
        }
        const rows = TH.ROLES.map((role, i) => {
            const picker = el('input', {type: 'color', value: hexColour(c.colours[i]).toLowerCase()});
            const hex = el('input', {class: 'mono hex', value: hexColour(c.colours[i]), spellcheck: false, maxLength: 7});
            const set = (v) => edit((colours) => {
                colours[i] = v;
                picker.value = hexColour(v).toLowerCase();
                hex.value = hexColour(v);
            });
            picker.addEventListener('input', () => set(parseInt(picker.value.slice(1), 16)));
            hex.addEventListener('change', () => {
                const m = /^#?([0-9a-f]{6})$/i.exec(hex.value.trim());
                if (!m) {
                    hex.classList.add('invalid');
                    toast(t('badValue'));
                    return;
                }
                hex.classList.remove('invalid');
                set(parseInt(m[1], 16));
            });
            return el('div', {class: 'theme-role'}, picker, hex,
                el('div', {class: 'theme-role-text'}, el('div', {}, roleText(role.name)),
                    el('div', {class: 'muted small'}, roleText(role.use))));
        });
        const head = c.user ? [
            field(t('name'), (() => {
                const input = el('input', {value: c.user.name, maxLength: 16, spellcheck: false});
                input.addEventListener('change', () => {
                    c.user.name = TH.fitName(input.value.trim());
                    input.value = c.user.name;
                    changed();
                    drawList();
                });
                return input;
            })(), {wide: true}),
        ] : [];
        editor.replaceChildren(
            el('div', {class: 'drawer-head'}, el('h3', {}, themeName(themePick)),
                c.user ? iconButton('trash', t('delete'), () => {
                    if (confirm(t('themeDeleteAsk'))) {
                        th.user = th.user.filter((u) => u !== c.user);
                        themePick = {builtin: 0};
                        changed();
                        draw();
                    }
                }, 'danger') : null),
            el('div', {class: 'section'},
                el('div', {class: 'fields'}, ...head,
                    field(t('themeKind'), select([[1, t('themeDark')], [0, t('themeLight')]], c.dark ? 1 : 0, (v) => {
                        if (c.builtin && !c.builtin.colours) {
                            c.builtin.colours = [...TH.BUILTIN[themePick.builtin].colours];
                        }
                        (c.builtin ?? c.user).dark = v === '1';
                        changed();
                        draw();
                    }))),
                c.builtin ? check(t('themeHide'), c.builtin.hidden, (v) => {
                    const shown = TH.BUILTIN.filter((b, id) => !th.builtin[id].hidden).length;
                    if (v && shown <= 1 && !th.user.length) {
                        toast(t('themeLastShown'));
                        draw();
                        return;
                    }
                    c.builtin.hidden = v;
                    changed();
                    drawList();
                }) : null,
                el('div', {class: 'theme-actions'},
                    button(t('themeCopy'), 'copy', () => addUser(current()), 'ghost'),
                    (c.builtin && c.builtin.colours) ? button(t('themeRestore'), null, () => {
                        c.builtin.colours = null;
                        c.builtin.dark = TH.BUILTIN[themePick.builtin].dark;
                        changed();
                        draw();
                    }, 'ghost') : null)),
            el('div', {class: 'section'}, el('h4', {}, t('themeColours')), warnings, ...rows));
        drawWarnings();
    }

    // A theme to share (#117): a JSON file of its name, kind and colours
    function exportTheme(c) {
        const name = themeName(c.pick);
        download((name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'theme') + '.opendmr-theme.json',
            [TH.themeToJson(name, c.dark, c.colours)], 'application/json');
    }

    // Shared themes' files: each one of my themes (while there is room)
    async function importThemes(files) {
        const added = [];
        const bad = [];
        for (const f of files) {
            try {
                const theme = TH.themeFromJson(await f.text());
                const id = TH.freeUserId(th);
                if (id === null) {
                    bad.push(`${f.name}: ${t('themesFull')}`);
                    continue;
                }
                const name = theme.name || TH.fitName(f.name.replace(/(\.opendmr-theme)?\.json$/i, ''));
                th.user.push({id, name, dark: theme.dark, colours: theme.colours});
                added.push(id);
            } catch (e) {
                bad.push(`${f.name}: ${e.message}`);
            }
        }
        if (added.length) {
            themePick = {user: added[added.length - 1]};
            changed();
            draw();
        }
        toast([t('themesImported').replace('{n}', added.length), ...bad].join('\n'), bad.length ? 10000 : 4000);
    }

    function drawScreens() {
        screens.replaceChildren(...Object.keys(SCREENS).map((name) => el('button', {
            class: 'chip' + (name === themeScreen ? ' active' : ''),
            onclick: () => {
                themeScreen = name;
                drawScreens();
                drawScreen(canvas, current().colours, current().dark);
            },
        }, SCREEN_NAMES[name] ?? name)));
    }

    function draw() {
        drawList();
        drawEditor();
        drawScreens();
        drawScreen(canvas, current().colours, current().dark);
    }

    main.append(
        pageHead(t('themes'), el('span', {class: 'spacer'}),
            button(t('themesFactory'), null, () => {
                if (TH.isDefault(th) || !confirm(t('themesFactoryAsk'))) {
                    return;
                }
                app.codeplug.themes = TH.emptyThemes();
                themePick = {builtin: 0};
                changed();
                render();
            }, 'ghost'),
            button(t('themesImport'), 'open', () => pickFiles({accept: '.json,application/json', multiple: true}, importThemes),
                'ghost'),
            button(t('themeExport'), 'save', () => exportTheme(current()), 'ghost'),
            button(t('themeNew'), 'plus', () => addUser(null), 'primary')),
        el('p', {class: 'muted', style: 'margin:0 0 10px'}, t('themesIntro')),
        el('div', {class: 'work'},
            el('div', {class: 'card', style: 'width:250px;flex:none'}, list),
            editor,
            el('div', {class: 'card theme-preview'}, screens, canvas,
                el('div', {class: 'muted small'}, t('themePreviewNote')))));
    draw();
}
