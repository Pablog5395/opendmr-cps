// The debug page: the radio's receive log and debug log

import * as L from '../../codeplug/layout.js';
import {t} from '../../i18n.js';
import {icon} from '../../icons.js';
import {VERSION} from '../../version.js';
import {dialog, download, el, pageHead, progress, status, timeStamp, toast} from '../dom.js';
import {app, fileStem, linkFree, online, render} from '../state.js';

/* ---- debug: the radio's receive log (OpenDMR src/services/rx_log.h) ---- */

const RX_LOG_MAGIC = 0x314C5852; // "RXL1": a sector of the log
const RX_LOG_FILE = 'ODRXLOG1';
const RX_LOG_HEADER = 16;
const RX_LOG_STATES = ['rxLogOff', 'rxLogRecording', 'rxLogPaused', 'rxLogClearing', 'rxLogForeign', 'rxLogError'];
let debugLogText = null; // the debug log read last ('' empty), null: not read
let debugLogNone = false; // the firmware has none
let rxLogBusy = false;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Where the records of a sector end in its first bytes: {end, done}; done: the end found (0xFF where a record would
// start, or the sector's end), else more bytes are needed
function rxLogEnd(bytes, sectorSize) {
    let i = RX_LOG_HEADER;
    for (;;) {
        if ((i + 6) > sectorSize) {
            return {end: i, done: true};
        }
        if ((i + 2) > bytes.length) {
            return {end: i, done: false};
        }
        const n = bytes[i + 1];
        if (bytes[i] === 0xFF || n < 6 || (i + n) > sectorSize) {
            return {end: i, done: true};
        }
        if ((i + n) > bytes.length) {
            return {end: i, done: false};
        }
        i += n;
    }
}

// A sector of the log up to its last record (1 KB reads as they are: records pack badly; the 0xFF after the last
// one not read)
async function rxLogReadSector(address) {
    const data = new Uint8Array(L.SECTOR);
    let got = 0;
    for (;;) {
        data.set(await app.link.readPlain(address + got, 1024), got);
        got += 1024;
        const e = rxLogEnd(data.subarray(0, got), L.SECTOR);
        if (e.done) {
            return data.slice(0, e.end);
        }
    }
}

// The sectors of the log: in one request ('D' 'L' 'h'), or each header read (the first firmware with the log)
async function rxLogFind(s) {
    try {
        return (await app.link.rxLogSectors(s.sectors)).map((seq, n) => (seq === null ? null : {n, seq}))
            .filter((x) => x);
    } catch (e) {
        if (e.message !== 'refused') {
            throw e;
        }
    }
    const found = [];
    for (let n = 0; n < s.sectors; n++) {
        const head = await app.link.readPacked(s.base + (n * L.SECTOR), RX_LOG_HEADER);
        const v = new DataView(head.buffer, head.byteOffset, head.byteLength);
        if (v.getUint32(0, true) === RX_LOG_MAGIC) {
            found.push({n, seq: v.getUint32(4, true)});
        }
        progress(n + 1, s.sectors);
    }
    return found;
}

function rxLogError(e) {
    toast(e.message === 'refused' ? t('rxLogNoFirmware') : `${t('error')}: ${e.message}`, 6000);
}

async function rxLogDo(op, arg = null) {
    if (!online() || rxLogBusy || !linkFree()) {
        return;
    }
    rxLogBusy = true;
    try {
        app.rxLog = await app.link.rxLog(op, arg);
    } catch (e) {
        app.rxLog = null;
        rxLogError(e);
    } finally {
        rxLogBusy = false;
        render();
    }
}

async function rxLogClear() {
    const yes = await dialog(t('rxLogClear'), el('p', {}, t('rxLogClearAsk')),
        [[t('rxLogClear'), true, 'primary'], [t('cancel'), false]]);
    if (!yes) {
        return;
    }
    await rxLogDo('c');
    // the erase takes a while (up to about 10 s)
    for (let i = 0; i < 60 && app.rxLog?.state === 3; i++) {
        await wait(500);
        if (app.busy) { // a codeplug transfer: asked after it
            i--;
            continue;
        }
        await rxLogDo('s');
    }
}

// Paused, all of it in the flash, every sector of the log read (packed: an empty one costs a few bytes), resumed.
// The file: RX_LOG_FILE, the JSON length (u32 LE), JSON, then each sector oldest first: its length (u16 LE) and its
// bytes up to its last record (no 0xFF)
async function rxLogExport() {
    if (!online() || rxLogBusy || !linkFree()) {
        return;
    }
    rxLogBusy = true;
    status(t('rxLogReading'));
    const sectors = [];
    let s = null;
    try {
        s = await app.link.rxLog('p', 1);
        for (let i = 0; i < 50 && s.pending > 0; i++) {
            await wait(100);
            s = await app.link.rxLog('s');
        }
        const found = await rxLogFind(s);
        if (found.length) {
            await app.link.speedUp(s.base + (found[0].n * L.SECTOR), true); // as the DMR IDs: up to 750000
            try {
                for (let i = 0; i < found.length; i++) {
                    const x = found[i];
                    sectors.push({seq: x.seq, data: await rxLogReadSector(s.base + (x.n * L.SECTOR))});
                    progress(i + 1, found.length);
                }
            } finally {
                await app.link.speedDown();
            }
        }
        s = await app.link.rxLog('p', 0);
    } catch (e) {
        await app.link.rxLog('p', 0).catch(() => {});
        rxLogError(e);
        status(t('error'));
        return;
    } finally {
        rxLogBusy = false;
        progress(0, 0);
    }
    app.rxLog = s;
    if (!sectors.length) {
        status(t('rxLogEmpty'));
        toast(t('rxLogEmpty'), 5000);
        render();
        return;
    }
    sectors.sort((a, b) => a.seq - b.seq);
    const now = new Date();
    const enc = new TextEncoder();
    const meta = enc.encode(JSON.stringify({
        cps: VERSION, firmware: app.radio ? `${app.radio.git} ${app.radio.build}` : '', callsign: app.codeplug.general.callsign,
        dmrId: app.codeplug.general.dmrId, read: now.toISOString(), dropped: s.dropped, sectors: sectors.length,
    }));
    const parts = [enc.encode(RX_LOG_FILE), new Uint8Array(new Uint32Array([meta.length]).buffer), meta];
    let bytes = 0;
    for (const x of sectors) {
        parts.push(new Uint8Array([x.data.length & 0xFF, x.data.length >> 8]), x.data);
        bytes += x.data.length;
    }
    const name = `${fileStem('radio')}-rxlog-${timeStamp(now)}.rxlog`;
    download(name, parts);
    status(t('rxLogSaved').replace('{name}', name).replace('{kb}', Math.max(1, Math.round(bytes / 1024))));
    render();
}

// The radio's debug log (OpenDMR debug_log.h: lines where something failed), read and saved as a text file to
// attach to an issue
async function debugLogSave() {
    if (!online() || rxLogBusy || !linkFree()) {
        return;
    }
    rxLogBusy = true;
    status(t('debugLogReading'));
    render();
    try {
        const text = await app.link.debugLog(progress);
        debugLogNone = (text === null);
        debugLogText = text;
        if (text === null) {
            status(t('debugLogNone'));
            return;
        }
        const now = new Date();
        const firmware = app.radio ? (app.radio.git + ' ' + app.radio.build) : '?';
        const head = `OpenDMR debug log, read ${now.toISOString()}, firmware ${firmware}, CPS ${VERSION}\n`;
        const name = `${fileStem('radio')}-debuglog-${timeStamp(now)}.txt`;
        download(name, [head, text], 'text/plain');
        status(t('debugLogSaved').replace('{name}', name));
    } catch (e) {
        console.warn('debug log', e);
        status(t('error'));
    } finally {
        rxLogBusy = false;
        progress(0, 0);
        render();
    }
}

function debugLogCard(off) {
    const lines = (debugLogText || '').trimEnd().split('\n').filter((x) => x);
    return el('div', {class: 'card form-card'},
        el('h3', {class: 'card-title'}, t('debugLog')),
        el('p', {class: 'muted'}, t('debugLogIntro')),
        el('div', {class: 'id-sources'},
            el('button', {class: 'primary', disabled: off, onclick: debugLogSave}, icon('download'), t('debugLogSave'))),
        debugLogNone ? el('p', {class: 'id-warn'}, t('debugLogNone')) : null,
        (debugLogText !== null && !debugLogNone) ? (lines.length
            ? el('pre', {class: 'debug-log'}, lines.slice(-30).join('\n'))
            : el('p', {class: 'muted'}, t('debugLogEmpty'))) : null);
}

export function viewDebug(main) {
    const connected = !!online();
    const st = app.rxLog;
    const off = !connected || rxLogBusy;
    main.append(pageHead(t('debug')),
        el('div', {class: 'general-cards'},
            debugLogCard(off),
            el('div', {class: 'card form-card'},
                el('h3', {class: 'card-title'}, t('rxLog')),
                el('p', {class: 'muted'}, t('rxLogIntro')),
                el('dl', {class: 'info'},
                    el('dt', {}, t('rxLogRecord')), el('dd', {}, st ? t(st.enabled ? 'on' : 'off') : '–'),
                    el('dt', {}, t('rxLogState')), el('dd', {}, st ? t(RX_LOG_STATES[st.state] ?? 'error') : '–'),
                    el('dt', {}, t('rxLogDropped')), el('dd', {}, st ? String(st.dropped) : '–')),
                st?.state === 4 ? el('p', {class: 'id-warn'}, t('rxLogForeignHint')) : null,
                el('div', {class: 'id-sources'},
                    el('button', {class: 'primary', disabled: off, onclick: rxLogExport}, icon('download'), t('rxLogExport')),
                    el('button', {disabled: off || !st, onclick: () => rxLogDo('e', st?.enabled ? 0 : 1)},
                        icon('plug'), t(st?.enabled ? 'rxLogTurnOff' : 'rxLogTurnOn')),
                    el('button', {disabled: off, onclick: () => rxLogDo('s')}, icon('scan'), t('rxLogRefresh')),
                    el('button', {disabled: off, onclick: rxLogClear}, icon('trash'), t('rxLogClear'))),
                connected ? null : el('p', {class: 'muted'}, t('idConnectFirst')),
                el('p', {class: 'muted id-hint'}, t('rxLogHow')))));
    if (connected && !st && !rxLogBusy && !app.busy) {
        rxLogDo('s');
    }
}
