// Codeplug sectors read and written over a cable that garbles a byte: read again, or written again, until the radio's
// CRC ('D' 'K') agrees; a firmware without 'D' 'K' (before 0.4.0) unchecked; 0.4.x ('D' 'K', no packed reads) checked.
import assert from 'node:assert/strict';
import {crc32} from '../../../js/codeplug/oddb.js';

globalThis.localStorage = {getItem: () => null, setItem: () => {}};
const {RadioLink} = await import('../../../js/radio/link.js');
const SECTOR = 4096;

// A radio of 4 sectors. crcs: it answers 'D' 'K'; packs: 'D' 'Z'; garble(): true flips the next transfer's byte;
// refuse(): true refuses the next 'D' 'K' (a request garbled on the cable); lose(): true loses its reply;
// packs(): false refuses the next 'D' 'Z' (always: a firmware before 0.5.0).
// n: the requests it has had
function radio({crcs = true, packs = () => true, garble = () => false, refuse = () => false, lose = () => false} = {}) {
    const flash = new Uint8Array(4 * SECTOR).map((_, i) => (i * 7) & 0xFF);
    const link = new RadioLink();
    link.port = {};
    link.baud = 115200;
    let reply = [];
    let pending = null; // the sector an 'X' 1 prepared
    const n = {reads: 0, prepares: 0, crcs: 0};
    const spoil = (data) => {
        if (garble()) {
            data[100] ^= 0x01;
        }
        return data;
    };
    link.readPacked = async (address, length) => {
        if (!packs()) {
            throw new Error('refused');
        }
        n.reads++;
        return spoil(flash.slice(address, address + length));
    };
    link.read = async (area, address, length) => {
        n.reads++;
        return spoil(flash.slice(address, address + length));
    };
    link.send = async (bytes) => {
        const r = [...bytes];
        if (r[0] === 0x44 && r[1] === 0x4B) {
            n.crcs++;
            const a = ((r[2] << 24) | (r[3] << 16) | (r[4] << 8) | r[5]) >>> 0;
            const c = crc32(flash.subarray(a, a + SECTOR));
            reply = (crcs && !refuse()) ? [0x44, 0x4B, c >>> 24, (c >>> 16) & 0xFF, (c >>> 8) & 0xFF, c & 0xFF]
                : [0x2D];
            if (lose()) {
                reply = null;
            }
        } else if (r[0] === 0x58 && r[1] === 1) {
            n.prepares++;
            pending = {sector: (r[2] << 16) | (r[3] << 8) | r[4], data: new Uint8Array(SECTOR)};
            reply = [0x58, 1];
        } else if (r[0] === 0x58 && r[1] === 2) {
            const a = ((r[2] << 24) | (r[3] << 16) | (r[4] << 8) | r[5]) >>> 0;
            pending.data.set(spoil(Uint8Array.from(r.slice(8))), a - (pending.sector * SECTOR));
            reply = [0x58, 2];
        } else if (r[0] === 0x58 && r[1] === 3) {
            flash.set(pending.data, pending.sector * SECTOR);
            reply = [0x58, 3];
        }
    };
    link.receive = async (n) => {
        if (reply === null) {
            throw new Error('timeout');
        }
        if (reply[0] === 0x2D) {
            throw new Error('refused');
        }
        return Uint8Array.from(reply.splice(0, n));
    };
    return {link, flash, n};
}

const once = () => { let n = 0; return () => (n++ === 0); };

for (const packs of [true, false]) { // 0.5.0 and later; 0.4.x
    const {link, flash} = radio({packs: () => packs, garble: once()});
    const img = new Uint8Array(flash.length);
    await link.readRegion(img, 0, flash.length);
    assert.deepEqual(img, flash, `a garbled read is read again (packed ${packs})`);
    assert.equal(link.crcs, true);
}
{
    const {link, n} = radio({garble: () => true});
    await assert.rejects(link.readRegion(new Uint8Array(4 * SECTOR), 0, 4 * SECTOR), /read back different/,
        'garbled every time: an error, not a wrong image');
    assert.equal(n.reads, 3, 'three reads');
}
{
    const {link, flash} = radio({packs: () => false, garble: once(), refuse: once()});
    const img = new Uint8Array(flash.length);
    await link.readRegion(img, 0, flash.length);
    assert.deepEqual([img, link.crcs], [flash, true], 'one refused CRC request (garbled) leaves the check on');
    link.suspended = true;
    link.port = {open: async () => {}};
    link.readLoop = async () => {};
    link.packs = true;
    await link.resume();
    assert.deepEqual([link.crcs, link.packs], [undefined, undefined], 'after the flasher: learnt again');
}
{
    // another radio on the port (one before 0.4.0) after a read of a newer one: read as it is, after forget()
    const newer = radio();
    const img = new Uint8Array(4 * SECTOR);
    await newer.link.readRegion(img, 0, img.length);
    const older = radio({crcs: false, packs: () => false});
    Object.assign(older.link, {crcs: newer.link.crcs, packs: newer.link.packs});
    older.link.forget();
    await older.link.readRegion(img, 0, img.length);
    assert.deepEqual(img, older.flash);
}
{
    const {link, flash, n} = radio({crcs: false, packs: () => false});
    const img = new Uint8Array(flash.length);
    const t0 = Date.now();
    await link.readRegion(img, 0, flash.length);
    assert.deepEqual([img, link.crcs, n.crcs], [flash, undefined, 12], 'a firmware before 0.4.0 reads unchecked');
    assert.ok(Date.now() - t0 < 150, 'refusals asked again at once');
}
{
    // refusals: one probe (attempts 1) never says no 'D' 'K'; once one is answered a refusal is a failure
    const {link} = radio({packs: () => false, refuse: () => true});
    assert.equal((await link.crcReply(0, 1)).refused, true);
    assert.equal(link.crcs, undefined, 'one refused probe');
    link.crcs = true;
    await assert.rejects(link.readRegion(new Uint8Array(4 * SECTOR), 0, 4 * SECTOR), /no CRC reply/, 'known: an error');
}
{
    // replies lost while nothing is known: an error, not an unchecked sector
    const {link} = radio({garble: () => true, lose: () => true});
    await assert.rejects(link.readRegion(new Uint8Array(SECTOR), 0, SECTOR), /no CRC reply/);
}
{
    // the first sector's requests garbled into refusals, its bytes garbled too: read again once a 'D' 'K' answers
    let refusals = 3;
    const {link, flash} = radio({packs: () => false, garble: once(), refuse: () => (refusals-- > 0)});
    const img = new Uint8Array(flash.length);
    await link.readRegion(img, 0, SECTOR); // a region of its own: read again at the end of the next one
    await link.readRegion(img, SECTOR, flash.length);
    assert.deepEqual([img, link.checks.get(img).unchecked.size], [flash, 0], 'the unchecked sector read again');
}
{
    // a lost reply, then a packed request refused (garbled): the plain reads after it still fail on refusals
    let k = 0;
    let p = 0;
    const {link} = radio({packs: () => (p++ === 0), garble: () => true, lose: () => (k++ === 0), refuse: () => true});
    await assert.rejects(link.readRegion(new Uint8Array(SECTOR), 0, SECTOR), /no CRC reply/);
}
{
    // unchecked, then verified when read again (a packed request refused: plain reads from the start): not read a
    // third time
    let refusals = 3;
    let p = 0;
    const {link, flash, n} = radio({packs: () => (p++ === 0), refuse: () => (refusals-- > 0)});
    const img = new Uint8Array(2 * SECTOR);
    await link.readRegion(img, 0, 2 * SECTOR);
    assert.deepEqual([img, n.reads], [flash.subarray(0, 2 * SECTOR), 1 + 8], 'one packed read, two plain sectors');
}
{
    // a lost reply, then refusals: a failure, not an unchecked sector
    let k = 0;
    const {link} = radio({packs: () => false, garble: () => true, lose: () => (k++ === 0), refuse: () => true});
    await assert.rejects(link.readRegion(new Uint8Array(SECTOR), 0, SECTOR), /no CRC reply/);
}
{
    const {link} = radio();
    await link.sectorCrc(0, 1, true);
    assert.equal(link.crcs, undefined, "a raw area's CRC reply says nothing of the window's");
}

// a write at 115200 (auto: no slower speed) is tried again, three times at most
const data = new Uint8Array(SECTOR).fill(0x5A);
{
    const {link, flash} = radio({garble: once()});
    await link.writeVerifiedSector(1, data);
    assert.deepEqual(flash.subarray(SECTOR, 2 * SECTOR), data, 'a garbled write is written again');
}
{
    const {link, n} = radio({garble: () => true});
    await assert.rejects(link.writeVerifiedSector(1, data), /sector 0x1000: read back different/,
        'garbled every time: an error');
    assert.equal(n.prepares, 3, 'three writes');
}
{
    // down from a faster speed to 115200: three tries there too
    const {link, n} = radio({garble: () => true});
    link.baud = 250000;
    link.speedDown = async () => { link.baud = 115200; };
    link.speedUp = async () => link.baud;
    link.cableKey = () => 'k';
    await assert.rejects(link.writeVerifiedSector(1, data), /read back different/);
    assert.equal(n.prepares, 4, 'one at 250000, three at 115200');
}
console.log('Checked transfers: ok');
