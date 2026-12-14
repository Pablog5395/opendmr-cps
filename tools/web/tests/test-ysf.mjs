// YSF channels keep their mode and DG-ID through a codeplug read/write (the bug: they became DMR channels).
import assert from 'node:assert/strict';
import {Codeplug, YSF_DGID_MAX} from '../../../js/codeplug/codeplug.js';
import * as L from '../../../js/codeplug/layout.js';

const cp = new Codeplug();
const ch = Codeplug.newChannel(1);
ch.mode = 'YSF';
ch.dgid = 42;
cp.writeChannel(ch);
const at = L.channelAddress(1);
const raw = cp.img.subarray(at, at + L.CHANNEL_SIZE);

const read = cp.readChannel(1);
assert.equal(read.mode, 'YSF', 'mode read back');
assert.equal(read.dgid, 42, 'DG-ID read back');
assert.equal(raw[37], 0xA7, 'YSF mode tag in byte 37');
assert.equal(raw[42], 0xB0, 'DG-ID tag in byte 42');
assert.equal(raw[44], 42, 'DG-ID in byte 44');

// A channel without the tag (an older CPS, a DMR colour code) sends DG-ID 0
raw[42] = 0;
assert.equal(cp.readChannel(1).dgid, 0, 'no tag: DG-ID 0');

// The value is clamped to the firmware's range
ch.dgid = 200;
cp.writeChannel(ch);
assert.equal(cp.readChannel(1).dgid, 0, 'out of range: DG-ID 0');
ch.dgid = YSF_DGID_MAX;
cp.writeChannel(ch);
assert.equal(cp.readChannel(1).dgid, YSF_DGID_MAX, 'the maximum DG-ID');
console.log('YSF OK');
