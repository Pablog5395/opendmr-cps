// Changed custom data blocks go into the radio's own chain by type, as custom_data.c places them, and stay pending
// until written (the bugs: a block written at this image's offset overwrote one the radio had added since; an edit
// stored by Save file was not written by the next Write radio).
import assert from 'node:assert/strict';
import {Codeplug, CustomDataDamaged} from '../../../js/codeplug/codeplug.js';
import * as L from '../../../js/codeplug/layout.js';

const LOCKOUTS = 0x44540005;
const KEYMAP = 0x44540002;
const NXDN_ID = 0x44540006;
const OLD_LANGUAGE = 0x44540004;

const u32 = (img, at) => (img[at] | (img[at + 1] << 8) | (img[at + 2] << 16) | (img[at + 3] << 24)) >>> 0;
const put32 = (img, at, v) => img.set([v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, v >>> 24], at);

// The chain as the firmware walks it: [{type, at, data}] up to the end (both words 0xFFFFFFFF) or a break
function chain(img) {
    const out = [];
    for (let at = L.CUSTOM_DATA + 12; at + 8 <= L.CUSTOM_DATA_END;) {
        const type = u32(img, at);
        const length = u32(img, at + 4);
        if ((type === 0xFFFFFFFF && length === 0xFFFFFFFF) || length === 0) {
            break;
        }
        out.push({type, at, data: Array.from(img.subarray(at + 8, at + 8 + length))});
        at += 8 + length;
    }
    return out;
}

// A radio image with the custom data header and blocks [type, bytes] in that order, then the chain's end
function radioWith(...blocks) {
    const img = Codeplug.blankImage();
    img.set(new TextEncoder().encode('OpenGD77'), L.CUSTOM_DATA);
    put32(img, L.CUSTOM_DATA + 8, 1);
    let at = L.CUSTOM_DATA + 12;
    for (const [type, bytes] of blocks) {
        put32(img, at, type);
        put32(img, at + 4, bytes.length);
        img.set(bytes, at + 8);
        at += 8 + bytes.length;
    }
    img.fill(0xFF, at, at + 8);
    return {img, end: at};
}

const lockouts = new Uint8Array(132);
const keymap = [1, 2, 3, 4, 5, 6, 7, 8];
const nxdn = (id) => [1, 0, id & 0xFF, id >> 8];

// 1. Read, then the radio adds its key map at its free place; NXDN ID changed here: the key map stays, the NXDN block
// goes after it
{
    const radio = radioWith([LOCKOUTS, lockouts]);
    const cp = new Codeplug(Uint8Array.from(radio.img));
    const now = radioWith([LOCKOUTS, lockouts], [KEYMAP, keymap]).img;
    cp.general.nxdnId = 4321;
    cp.store();
    cp.applyCustomBlocks(now);
    assert.deepEqual(chain(now).map((b) => b.type), [LOCKOUTS, KEYMAP, NXDN_ID], 'key map kept, NXDN ID added after it');
    assert.deepEqual(chain(now)[1].data, keymap, 'key map bytes kept');
    assert.deepEqual(chain(now)[2].data, nxdn(4321), 'NXDN ID written');
}

// 2. Save file (a store) before Write radio (another store): the edit is still pending
{
    const radio = radioWith([LOCKOUTS, lockouts]);
    const cp = new Codeplug(Uint8Array.from(radio.img));
    cp.general.nxdnId = 4321;
    cp.store();
    cp.store();
    const now = Uint8Array.from(radio.img);
    cp.applyCustomBlocks(now);
    assert.deepEqual(chain(now).find((b) => b.type === NXDN_ID)?.data, nxdn(4321), 'NXDN ID written after two stores');
}

// 3. A file saved earlier (no key map, NXDN ID at another place): the radio's NXDN block is changed where it is
{
    const file = radioWith([NXDN_ID, nxdn(1)]);
    const cp = new Codeplug(Uint8Array.from(file.img));
    const now = radioWith([KEYMAP, keymap], [NXDN_ID, nxdn(1)]).img;
    cp.general.nxdnId = 77;
    cp.store();
    cp.applyCustomBlocks(now);
    assert.deepEqual(chain(now).map((b) => [b.type, b.data]), [[KEYMAP, keymap], [NXDN_ID, nxdn(77)]],
        'the radio\'s NXDN block changed in place, the key map kept');
}

// 4. The radio's chain broken where the new block would go: refused until the user agrees to clear that part
{
    const radio = radioWith([LOCKOUTS, lockouts]);
    const cp = new Codeplug(Uint8Array.from(radio.img));
    const now = Uint8Array.from(radio.img);
    put32(now, radio.end, KEYMAP); // a block of length 0: nothing can be added after it
    put32(now, radio.end + 4, 0);
    cp.general.nxdnId = 4321;
    cp.store();
    const before = Uint8Array.from(now);
    assert.throws(() => cp.applyCustomBlocks(now), CustomDataDamaged, 'a broken chain refused');
    assert.deepEqual(now, before, 'nothing changed when refused');
    assert.throws(() => cp.applyCustomBlocks(now, radio.end + 8), CustomDataDamaged, 'consent for another offset does not count');
    cp.applyCustomBlocks(now, radio.end); // agreed for this one
    assert.deepEqual(chain(now).map((b) => b.type), [LOCKOUTS, NXDN_ID], 'the broken part cleared, NXDN ID added');
}

// 4b. Consent given for this image's break does not clear the radio's, even at the same offset: asked again
{
    const file = radioWith([LOCKOUTS, lockouts]);
    put32(file.img, file.end, KEYMAP);
    put32(file.img, file.end + 4, 0);
    const cp = new Codeplug(Uint8Array.from(file.img));
    const now = Uint8Array.from(file.img);
    cp.general.nxdnId = 4321;
    assert.throws(() => cp.store(), CustomDataDamaged, 'this image broken: store() asks first');
    cp.repairCustomData(file.end);
    cp.store();
    assert.throws(() => cp.applyCustomBlocks(now), CustomDataDamaged, 'the radio\'s break asked about');
}

// 8. A retire cut short (the new block written, the old one not yet retired): the retry uses the new one, no copy
{
    const now = radioWith([NXDN_ID, [1, 0]], [NXDN_ID, nxdn(4321)]).img;
    const cp = new Codeplug(Uint8Array.from(radioWith([NXDN_ID, [1, 0]]).img));
    cp.general.nxdnId = 4321;
    cp.store();
    cp.applyCustomBlocks(now);
    assert.deepEqual(chain(now).map((b) => [b.type, b.data.length]), [[0x4454FFFF, 2], [NXDN_ID, 4]], 'old retired, no copy');

    // the same with the chain broken after it: nothing needs a new place, so no question and the broken part kept
    const broken = radioWith([NXDN_ID, [1, 0]], [NXDN_ID, nxdn(1)]);
    put32(broken.img, broken.end, 0x44540003);
    put32(broken.img, broken.end + 4, 0);
    broken.img[broken.end + 8] = 0x5A;
    cp.applyCustomBlocks(broken.img);
    assert.equal(broken.img[broken.end + 8], 0x5A, 'the part after the break kept');
    assert.deepEqual(chain(broken.img)[1].data, nxdn(4321), 'NXDN ID written into the later block');

    // a block of this type and length 0 is a break: what looks like a block after it is not used
    const zero = radioWith([NXDN_ID, []], [NXDN_ID, nxdn(1)]).img;
    assert.throws(() => cp.applyCustomBlocks(zero), CustomDataDamaged, 'a zero-length block asked about');
}

// 6. A header with only its type erased is not a free place (custom_data.c: type and length 0xFFFFFFFF): the block
// after it is kept
{
    const now = radioWith([LOCKOUTS, lockouts], [0xFFFFFFFF, [0, 0, 0, 0]], [KEYMAP, keymap]).img;
    const cp = new Codeplug(Uint8Array.from(radioWith([LOCKOUTS, lockouts]).img));
    cp.general.nxdnId = 4321;
    cp.store();
    cp.applyCustomBlocks(now);
    assert.deepEqual(chain(now).map((b) => b.type), [LOCKOUTS, 0xFFFFFFFF, KEYMAP, NXDN_ID], 'key map kept, NXDN ID after it');
}

// 7. A block that did not fit here is not queued: undoing the edit leaves nothing to write
{
    const room = L.CUSTOM_DATA_END - (L.CUSTOM_DATA + 12) - 8 - 8 - 10; // too little left for an NXDN block
    const cp = new Codeplug(Uint8Array.from(radioWith([LOCKOUTS, new Uint8Array(room)]).img));
    const id = cp.general.nxdnId;
    cp.general.nxdnId = 4321;
    assert.throws(() => cp.store(), /no room/, 'no room here');
    assert.equal(cp.pendingBlocks.has(NXDN_ID), false, 'nothing queued');
    cp.general.nxdnId = id;
    cp.store();
    assert.equal(cp.pendingBlocks.size, 0, 'the undone edit is not written');
}

// 5. The old language block: kept up to date where the radio has one, never made where it has none
{
    const file = radioWith([LOCKOUTS, lockouts]);
    for (const has of [true, false]) {
        const cp = new Codeplug(Uint8Array.from(file.img));
        const now = has ? radioWith([LOCKOUTS, lockouts], [OLD_LANGUAGE, [1, 2]]).img : Uint8Array.from(file.img);
        cp.settings.language = 'en'; // the image's is 'zh'; the radio's old block says 'es' (2)
        cp.store();
        cp.applyCustomBlocks(now);
        const old = chain(now).find((b) => b.type === OLD_LANGUAGE);
        assert.equal(Boolean(old), has, has ? 'old language block kept' : 'no old language block made');
        if (has) {
            assert.deepEqual(old.data, [1, 0], 'old language block updated to English (0)');
        }
    }
}

console.log('CUSTOM DATA OK');
