// Interface texts: one file per language in js/lang/ (en.js has every key; another language's missing keys show in
// English). lang/index.js is not on disk: serve.py and build.py make it from the files there, so a new file is a new
// language in the menu.

import {LANGS} from './lang/index.js';

const BASE = LANGS.find((l) => l.code === 'en');

function localStorageGet(key) {
    try {
        return localStorage.getItem(key);
    } catch (e) {
        return null;
    }
}

// The one saved, else the first of the browser's languages there is a file for (zh-TW finds zh), else English
function firstLanguage() {
    const saved = LANGS.find((l) => l.code === localStorageGet('lang'));
    if (saved) return saved;
    for (const want of (navigator.languages?.length ? navigator.languages : [navigator.language ?? 'en'])) {
        const w = want.toLowerCase();
        const found = LANGS.find((l) => l.code.toLowerCase() === w) ??
            LANGS.find((l) => l.code.toLowerCase() === w.split('-')[0]);
        if (found) return found;
    }
    return BASE;
}

let current = firstLanguage();

export function t(key) {
    return current.texts[key] ?? BASE.texts[key] ?? key;
}

// The code of the language shown: 'en', 'zh', 'es' ...
export function language() {
    return current.code;
}

// One of the texts {en, zh, es ...} kept with the data (the radio's menus, the themes): the language shown, else English
export function localText(texts) {
    return texts[current.code] ?? texts.en;
}

// [{code, name}] for the menu
export function languages() {
    return LANGS.map(({code, name}) => ({code, name}));
}

export function setLanguage(code) {
    current = LANGS.find((l) => l.code === code) ?? BASE;
    try {
        localStorage.setItem('lang', current.code);
    } catch (e) {
        // private window
    }
}

// Texts of the elements with data-i18n
export function applyTexts(root = document) {
    document.documentElement.lang = current.htmlLang ?? current.code;
    root.querySelectorAll('[data-i18n]').forEach((el) => {
        el.textContent = t(el.dataset.i18n);
    });
}
