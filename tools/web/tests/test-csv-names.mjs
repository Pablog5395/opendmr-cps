// CSV import (js/codeplug/csv.js): a file's reference by a name that more than one record matches (or a file with two
// rows of one name) is reported (the bug: a zone member or TG list contact quietly went to the first record of its
// name).
import assert from 'node:assert/strict';
import {Codeplug} from '../../../js/codeplug/codeplug.js';
import {exportCsv, importCsv} from '../../../js/codeplug/csv.js';

const newChannel = (n) => Codeplug.newChannel(n);
const csv = (name, lines) => ({name, text: lines.join('\n')});
const run = (files, replace = true, cp = new Codeplug()) => ({cp, report: importCsv(cp, files, {replace, newChannel})});

// names: the CPS's own export with unique names imports back with no warning
const own = new Codeplug();
own.channels = [Object.assign(newChannel(1), {name: 'A', rx: 146520000, tx: 146520000}),
    Object.assign(newChannel(2), {name: 'B', rx: 446000000, tx: 446000000})];
own.contacts = [{index: 1, name: 'Local', id: 9, callType: 'group', timeslot: 0}];
own.zones = [{name: 'Z', channels: [2]}];
let {cp, report} = run(exportCsv(own));
assert.deepEqual([report.errors, report.warnings], [[], []], 'unique names');
assert.deepEqual(cp.zones[0].channels, [2]);

// a name two records have: the first taken, reported once for those records (any case), and the file's repeated rows
const channels = csv('Channels.csv', ['Channel Number,Channel Name,Rx Frequency,Channel Type,Contact',
    '1,Simplex,146.52,Analogue,', '2,Simplex,446.00,Analogue,', '3,Repeater,145.60,Digital,Local']);
const contacts = csv('Contacts.csv', ['Contact Name,ID,ID Type,TS Override', 'Local,9,Group,Disabled',
    'Local,8,Group,Disabled']);
({cp, report} = run([channels, contacts, csv('Zones.csv', ['Zone Name,Channel1', 'UHF,Simplex', 'Again,simplex']),
    csv('TG_Lists.csv', ['TG List Name,Contact1', 'RG,local'])]));
assert.deepEqual(report.errors, []);
assert.deepEqual(report.warnings.sort(), [
    '2 channels match "Simplex": references to it take the first',
    '2 contacts match "local": references to it take the first', // the TG list's, read first
    'Channels.csv: 2 rows named "Simplex"',
    'Contacts.csv: 2 rows named "Local"',
]);
assert.deepEqual(cp.zones.map((z) => z.channels), [[1], [1]], 'the first "Simplex"');
assert.deepEqual(cp.rxGroups[0].contacts, [1], 'the first "Local" (any case: the same two, reported once)');
assert.equal(cp.channels[2].contact, 1);

// a channel row's Contact and TG List alone
({cp, report} = run([contacts, csv('TG_Lists.csv', ['TG List Name,Contact1', 'RG,', 'RG,']),
    csv('Channels.csv', ['Channel Number,Channel Name,Rx Frequency,Channel Type,Contact,TG List',
        '1,R,145.60,Digital,Local,RG'])], true));
assert.deepEqual(report.warnings.filter((w) => w.includes('match')).sort(), [
    '2 TG lists match "RG": references to it take the first',
    '2 contacts match "Local": references to it take the first',
].sort());
assert.deepEqual([cp.channels[0].contact, cp.channels[0].rxGroup], [1, 1]);

// APRS by any case, as before: the first of "Call" and "CALL" for "CALL", reported
const aprs = csv('APRS.csv', ['APRS config Name,SSID', 'Call,7', 'CALL,9']);
({cp, report} = run([aprs, csv('Channels.csv', ['Channel Number,Channel Name,Rx Frequency,APRS', '1,X,144.39,CALL'])]));
assert.equal(cp.channels[0].aprs, 1);
assert.deepEqual(report.warnings, ['2 APRS configurations match "CALL": references to it take the first']);

// a kept channel following a replaced list: reported as well (APRS.csv alone, the channel's "CALL" now matches two)
const keptAprs = new Codeplug();
keptAprs.aprsConfigs = [{index: 1, name: 'Other', ssid: 1}, {index: 2, name: 'CALL', ssid: 9}];
keptAprs.channels = [Object.assign(newChannel(1), {name: 'X', aprs: 2})];
({cp, report} = run([aprs], true, keptAprs));
assert.deepEqual([cp.channels[0].aprs, cp.aprsConfigs.find((c) => c.index === 1).ssid], [1, 7], 'now "Call", slot 1');
assert.deepEqual(report.warnings, ['2 APRS configurations match "CALL": references to it take the first']);

// a kept TG list following replaced contacts, a kept zone following replaced channels: reported
const kept = new Codeplug();
kept.contacts = [{index: 1, name: 'Local', id: 9, callType: 'group', timeslot: 0}];
kept.rxGroups = [{number: 1, name: 'RG', contacts: [1]}];
kept.channels = [Object.assign(newChannel(1), {name: 'A'})];
kept.zones = [{name: 'Z', channels: [1]}];
({report} = run([contacts], true, kept));
assert.ok(report.warnings.includes('2 contacts match "Local": references to it take the first'), 'TG list');
({report} = run([csv('Channels.csv', ['Channel Number,Channel Name,Rx Frequency', '1,A,146.52', '2,A,446.00'])], true,
    kept));
assert.ok(report.warnings.includes('2 channels match "A": references to it take the first'), 'zone');

// lists the import replaces are not remapped into warnings: the old zone named "A", the new zones only "B"
const old = new Codeplug();
old.channels = [Object.assign(newChannel(1), {name: 'A'})];
old.zones = [{name: 'Old', channels: [1]}];
({cp, report} = run([csv('Channels.csv', ['Channel Number,Channel Name,Rx Frequency', '1,A,146.52', '2,A,446.00',
    '3,B,145.50']), csv('Zones.csv', ['Zone Name,Channel1', 'New,B'])], true, old));
assert.deepEqual(report.errors, []);
assert.deepEqual(report.warnings, ['Channels.csv: 2 rows named "A"']);
assert.deepEqual(cp.zones, [{name: 'New', channels: [3]}]);

// an append next to the codeplug's channel of that name: the file's own taken, reported (the two match "A")
const before = new Codeplug();
before.channels = [{...Codeplug.newChannel(1), name: 'A'}];
({cp, report} = run([csv('Channels.csv', ['Channel Name,Rx Frequency', 'A,146.52']),
    csv('Zones.csv', ['Zone Name,Channel1', 'Z,A'])], false, before));
assert.deepEqual(report.errors, []);
assert.deepEqual(report.warnings, ['2 channels match "A": references to it take the file\'s']);
assert.deepEqual([cp.channels.length, cp.zones.find((z) => z.name === 'Z').channels], [2, [cp.channels[1].number]]);

// the same with two rows of that name in the file: its first taken, said so
const before2 = new Codeplug();
before2.channels = [{...Codeplug.newChannel(1), name: 'A'}];
({cp, report} = run([csv('Channels.csv', ['Channel Name,Rx Frequency', 'A,146.52', 'A,146.55']),
    csv('Zones.csv', ['Zone Name,Channel1', 'Z,A'])], false, before2));
assert.ok(report.warnings.includes('3 channels match "A": references to it take the file\'s first'));
assert.deepEqual(cp.zones.find((z) => z.name === 'Z').channels, [cp.channels[1].number]);

console.log('CSV names: ok');
