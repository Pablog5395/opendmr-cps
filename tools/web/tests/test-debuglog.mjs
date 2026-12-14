// link.debugLog() against a made-up debug area (OpenDMR debug_log.h): text sectors in number order, capture and foreign
// sectors skipped, a text sector cut at its first 0xFF; a firmware without area 11.
const {RadioLink} = await import('../../../js/radio/link.js');
let failures = 0;
const check = (ok, what) => { if (!ok) { failures++; console.log('FAIL ' + what); } else { console.log('ok   ' + what); } };
const BASE = 0x68C000, SECTOR = 4096;
const area = new Uint8Array(80 * SECTOR).fill(0xFF);
const enc = new TextEncoder();
function sector(s, number, kind, text) {
    const at = s * SECTOR;
    area.set(enc.encode('ODLG'), at);
    new DataView(area.buffer).setUint32(at + 4, number, true);
    area[at + 8] = kind.charCodeAt(0);
    if (text) { area.set(enc.encode(text), at + 16); }
}
sector(5, 12, 'T', '[1.0] a.c:1 second\n');
sector(70, 11, 'T', '[0.0] a.c:1 first\n');
sector(6, 13, 'C', 'not text');
area.set(enc.encode('OpenGD77junk'), 9 * SECTOR);
const link = new RadioLink();
let refuse = false;
link.read = async (a, address, length) => {
    if (refuse) { throw new Error('refused'); }
    if (a !== 11) { throw new Error('area ' + a); }
    return area.slice(address - BASE, address - BASE + length);
};
const text = await link.debugLog();
check(text === '[0.0] a.c:1 first\n[1.0] a.c:1 second\n', 'text sectors oldest first, capture and foreign skipped: ' + JSON.stringify(text));
refuse = true;
check(await link.debugLog() === null, 'a firmware without area 11: null');
console.log(failures ? 'FAILED' : 'all passed');
globalThis.testFailures = failures;
