// The contacts page

import {CALL_TYPES} from '../../codeplug/codeplug.js';
import {t} from '../../i18n.js';
import {button, el, field, iconButton, intRange, nameInput, pageHead, searchBox, select, valueInput} from '../dom.js';
import {bulkDelete, removeContacts} from './channels.js';
import {app, counts} from '../state.js';

/* ---- contacts ---- */

export function viewContacts(main) {
    let filter = '';
    let selected = null;
    let shown = [];
    const [search] = searchBox((f) => {
        filter = f;
        fill();
    });
    const body = el('tbody');
    const drawer = el('div', {class: 'card drawer'});

    function row(c) {
        const tr = el('tr', {class: c === selected ? 'selected' : '', onclick: () => {
            selected = c;
            body.querySelectorAll('tr').forEach((r) => r.classList.remove('selected'));
            tr.classList.add('selected');
            openDrawer();
        }},
        bulk.tick(c),
        el('td', {class: 'num'}, c.index),
        el('td', {class: 'name'}, c.name),
        el('td', {class: 'mono'}, c.id),
        el('td', {class: 'dim'}, t(c.callType)),
        el('td', {class: 'dim'}, c.timeslot ? 'TS' + c.timeslot : ''));
        c.row = tr;
        return tr;
    }

    function fill() {
        shown = app.codeplug.contacts.filter((c) => !filter || c.name.toLowerCase().includes(filter) ||
            String(c.id).includes(filter));
        body.replaceChildren(...shown.map(row));
        bulk.update();
    }

    const bulk = bulkDelete({
        items: () => app.codeplug.contacts,
        shown: () => shown,
        remove: (list) => {
            removeContacts(list);
            if (list.includes(selected)) {
                selected = null;
            }
        },
        redraw: () => {
            counts();
            fill();
            openDrawer();
        },
    });

    function openDrawer() {
        const c = selected;
        if (!c || !app.codeplug.contacts.includes(c)) {
            drawer.replaceChildren(el('div', {class: 'empty'}, t('pickItem')));
            return;
        }
        const changed = () => {
            const fresh = row(c);
            fresh.classList.add('selected');
            c.row.replaceWith(fresh);
            drawer.querySelector('h3').textContent = c.name;
        };
        drawer.replaceChildren(
            el('div', {class: 'drawer-head'}, el('h3', {}, c.name),
                iconButton('trash', t('delete'), () => {
                    removeContacts([c]);
                    selected = null;
                    counts();
                    fill();
                    openDrawer();
                }, 'danger')),
            el('div', {class: 'section'}, el('div', {class: 'fields'},
                field(t('name'), nameInput(c.name, 16, (v) => {
                    c.name = v;
                    changed();
                }), {wide: true}),
                field(t('id'), valueInput(c.id, (v) => {
                    c.id = v;
                    changed();
                }, intRange(1, 16777215))),
                field(t('callType'), select(CALL_TYPES.map((x) => [x, t(x)]), c.callType, (v) => {
                    c.callType = v;
                    changed();
                })),
                field(t('tsOverride'), select([[0, t('none')], [1, 'TS1'], [2, 'TS2']], c.timeslot, (v) => {
                    c.timeslot = +v;
                    changed();
                })))));
    }

    main.append(
        pageHead(t('contacts'), el('span', {class: 'spacer'}), bulk.button, search,
            button(t('add'), 'plus', () => {
                const i = app.codeplug.freeContactIndex();
                if (!i) {
                    return;
                }
                const c = {index: i, name: 'TG ' + i, id: 1, callType: 'group', timeslot: 0, raw: null};
                app.codeplug.contacts.push(c);
                app.codeplug.contacts.sort((a, b) => a.index - b.index);
                selected = c;
                counts();
                fill();
                openDrawer();
                c.row?.scrollIntoView({block: 'nearest'});
            }, 'primary')),
        el('div', {class: 'work'},
            el('div', {class: 'card', style: 'flex:1;min-width:0'},
                el('div', {class: 'table-wrap'},
                    el('table', {class: 'grid'},
                        el('thead', {}, el('tr', {}, bulk.head, ['number', 'name', 'id', 'callType', 'tsOverride']
                            .map((k) => el('th', {}, t(k))))),
                        body))),
            drawer));
    fill();
    openDrawer();
}
