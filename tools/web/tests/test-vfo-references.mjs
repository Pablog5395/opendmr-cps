// The VFOs' contact and TG list references, as the channels': a CSV import that replaces the contacts or TG lists
// makes them follow the names (or clears them), and the review before a write flags a VFO contact that is gone
// (the bug: a VFO kept a deleted record's index, and the next record added there became its target).
import assert from 'node:assert/strict';
import {Codeplug, newAprsConfig} from '../../../js/codeplug/codeplug.js';
import {exportCsv, importCsv} from '../../../js/codeplug/csv.js';
import * as L from '../../../js/codeplug/layout.js';
import {validateCodeplug} from '../../../js/codeplug/validate.js';

const contactsCsv = (names) => ({name: 'Contacts.csv',
    text: ['Contact Name,ID,ID Type,TS Override', ...names.map((n, i) => `${n},${91 + i},Group,Disabled`)].join('\n')});
const groupsCsv = (names) => ({name: 'TG_Lists.csv', text: ['TG List Name,Contact1', ...names.map((n) => `${n},`)].join('\n')});

function codeplug() {
    const cp = new Codeplug(new Uint8Array(L.IMAGE_SIZE).fill(0xFF));
    cp.channels = [];
    cp.zones = [];
    cp.contacts = [{index: 1, name: 'Local', id: 9, callType: 'group', timeslot: 0},
        {index: 2, name: 'World', id: 91, callType: 'group', timeslot: 0}];
    cp.rxGroups = [{number: 1, name: 'Old', contacts: []}, {number: 2, name: 'Mine', contacts: [2]}];
    cp.aprsConfigs = [{...newAprsConfig('Home'), index: 1}, {...newAprsConfig('Car'), index: 2}];
    Object.assign(cp.vfos[0], {mode: 'DMR', contact: 2, rxGroup: 2, aprs: 2});
    Object.assign(cp.vfos[1], {mode: 'DMR', contact: 1, rxGroup: 1});
    return cp;
}

// replaced: the VFOs follow their records' names to the new places, or lose them
let cp = codeplug();
const aprsOnly = codeplug();
aprsOnly.aprsConfigs = [{...newAprsConfig('Car'), index: 1}];
const aprsCsv = exportCsv(aprsOnly).find((f) => f.name === 'APRS.csv');
let report = importCsv(cp, [contactsCsv(['World', 'Other']), groupsCsv(['Mine']), aprsCsv], {replace: true});
assert.deepEqual(report.errors, []);
assert.deepEqual(cp.contacts.map((c) => [c.index, c.name]), [[1, 'World'], [2, 'Other']]);
assert.deepEqual(cp.vfos.map((v) => [v.contact, v.rxGroup]), [[1, 1], [0, 0]], 'VFO A follows, VFO B cleared');
assert.deepEqual(cp.vfos.map((v) => v.aprs), [1, 0], 'the APRS configuration too');
assert.deepEqual(cp.vfos.map((v) => v.vfo), [0, 1], 'still the two VFOs');

// merged: nothing moves
cp = codeplug();
report = importCsv(cp, [contactsCsv(['New'])], {replace: false});
assert.deepEqual(report.errors, []);
assert.deepEqual(cp.vfos.map((v) => [v.contact, v.rxGroup]), [[2, 2], [1, 1]]);

// the review: a VFO whose contact is gone is an error; an FM VFO's contact doesn't count
cp = codeplug();
cp.contacts = cp.contacts.filter((c) => c.index !== 2);
assert.deepEqual(validateCodeplug(cp).errors, [{key: 'checkMissingContact', params: {name: 'VFO A'}}]);
cp.vfos[0].mode = 'FM';
assert.deepEqual(validateCodeplug(cp).errors, []);

console.log('VFO references: ok');
