// setRelease() takes the OpenDMR and the Peperina release folder (the firmware named opendmr.bin or peperina.bin).
//   node tools/web/tests/test-release.mjs
import {setRelease, ReleaseMissing} from '../../../js/radio/assets.js';

const tools = (dir) => [
    {path: `${dir}/tools/debug/updater/updater.bin`, data: new Uint8Array(10)},
    {path: `${dir}/tools/backup/dumper/dumper.bin`, data: new Uint8Array(10)},
];
const version = (text) => [{path: 'VERSION.txt', data: new TextEncoder().encode(text)}];
const firmware = (path) => [{path, data: new Uint8Array(4096)}];

function eq(what, got, want) {
    if (got !== want) {
        throw new Error(`${what}: ${got} != ${want}`);
    }
}

let release = await setRelease([...firmware('peperina-0.12.5/peperina.bin'),
    ...tools('peperina-0.12.5'), ...version('Peperina 0.12.5\nBase: OpenDMR v0.12.5\n')]);
eq('peperina name', release.firmwareName, 'peperina.bin');
eq('peperina version', release.version, '0.12.5');
eq('peperina folder', release.name, 'peperina-0.12.5');
eq('peperina size', release.files.firmware.length, 4096);

release = await setRelease([...firmware('OpenDMR-0.12.7/opendmr.bin'),
    ...tools('OpenDMR-0.12.7'), ...version('OpenDMR 0.12.7\n')]);
eq('opendmr name', release.firmwareName, 'opendmr.bin');
eq('opendmr version', release.version, '0.12.7');

// a folder one level above the release
release = await setRelease([...firmware('zips/peperina-0.12.5/peperina.bin'),
    ...tools('zips/peperina-0.12.5'), ...version('Peperina 0.12.5\n')]);
eq('above folder', release.name, 'peperina-0.12.5');

let missing = null;
try {
    await setRelease([...tools('peperina-0.12.5'), ...version('Peperina 0.12.5\n')]);
} catch (e) {
    missing = e;
}
if (!(missing instanceof ReleaseMissing)) {
    throw new Error('a release without the firmware has to be ReleaseMissing');
}
if (!missing.message.includes('opendmr.bin') || !missing.message.includes('peperina.bin')) {
    throw new Error(`the missing firmware message names both: ${missing.message}`);
}
console.log('ok');
