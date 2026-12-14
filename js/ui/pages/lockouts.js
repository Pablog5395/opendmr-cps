// The scan lockouts page

import {LOCKOUTS_MAX} from '../../codeplug/codeplug.js';
import {t} from '../../i18n.js';
import {button, el, mhz, pageHead, parseMhz, toast} from '../dom.js';
import {app, render} from '../state.js';

/* ---- scan lockouts (OpenDMR: * held on a scan, the quick menu's Scan lockout, the main menu's list) ---- */

export function lockedChannels() {
    return app.codeplug.channels.filter((ch) => ch.zoneSkip || ch.allSkip);
}

export function viewLockouts(main) {
    const input = el('input', {placeholder: '144.10000', spellcheck: false, class: 'lockout-input'});
    const add = () => {
        const hz = parseMhz(input.value);
        if (hz === null) {
            toast(t('lockoutBadFrequency'));
            return;
        }
        if (app.codeplug.lockouts.includes(hz)) {
            toast(t('lockoutAlready'));
            return;
        }
        if (app.codeplug.lockouts.length >= LOCKOUTS_MAX) {
            toast(t('lockoutFull').replace('{n}', LOCKOUTS_MAX));
            return;
        }
        app.codeplug.lockouts.push(hz);
        app.codeplug.lockouts.sort((a, b) => a - b);
        app.codeplug.lockoutsDirty = true;
        render();
    };
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            add();
        }
    });
    const freqRows = app.codeplug.lockouts.map((hz) => el('div', {class: 'lockout-row'},
        el('span', {class: 'lockout-freq'}, mhz(hz) + ' MHz'),
        button(t('unlock'), 'x', () => {
            app.codeplug.lockouts = app.codeplug.lockouts.filter((f) => f !== hz);
            app.codeplug.lockoutsDirty = true;
            render();
        }, 'ghost')));
    const channels = lockedChannels();
    const channelRows = channels.map((ch) => el('div', {class: 'lockout-row'},
        el('span', {class: 'lockout-freq'}, `${ch.number}  ${ch.name}`),
        el('span', {class: 'muted'}, [ch.zoneSkip ? t('zoneSkip') : null, ch.allSkip ? t('allSkip') : null]
            .filter((s) => s).join(' · ')),
        button(t('unlock'), 'x', () => {
            ch.zoneSkip = false;
            ch.allSkip = false;
            render();
        }, 'ghost')));
    main.append(pageHead(t('scanLockouts')),
        el('div', {class: 'general-cards'},
            el('div', {class: 'card form-card'},
                el('h3', {class: 'card-title'}, `${t('lockoutFrequencies')} (${app.codeplug.lockouts.length} / ${LOCKOUTS_MAX})`),
                el('p', {class: 'muted'}, t('lockoutFrequenciesHint')),
                freqRows.length ? el('div', {class: 'lockout-list'}, freqRows) : el('p', {class: 'muted'}, t('lockoutNone')),
                el('div', {class: 'lockout-add'}, input, button(t('lockoutAdd'), 'plus', add))),
            el('div', {class: 'card form-card'},
                el('h3', {class: 'card-title'}, `${t('lockoutChannels')} (${channels.length})`),
                el('p', {class: 'muted'}, t('lockoutChannelsHint')),
                channelRows.length ? el('div', {class: 'lockout-list'}, channelRows) : el('p', {class: 'muted'}, t('lockoutNone')))));
}
