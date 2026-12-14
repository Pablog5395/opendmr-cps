// One transfer over the cable at a time (js/ui/state.js beginTransfer / endTransfer): a second one is refused with a
// message, and Read, Write, New, Open and Import CSV stay disabled until the first ends (the bugs: a second Write
// crossed replies with the first; New or Open during a write made it send the other codeplug). Node 18.19 or 20.6 and
// later (module.register).
import assert from 'node:assert/strict';
import {register} from 'node:module';

// js/lang/index.js is made by serve.py / build.py: English alone here
const en = new URL('../../../js/lang/en.js', import.meta.url).href;
const index = 'data:text/javascript,' + encodeURIComponent(`import {LANG} from '${en}'; export const LANGS = [LANG];`);
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(specifier, context, next) {
    return specifier === './lang/index.js' ? {url: ${JSON.stringify(index)}, shortCircuit: true} : next(specifier, context);
}`));

const elements = {};
const element = () => ({disabled: false, hidden: true, textContent: '', classList: {toggle() {}, remove() {}}});
globalThis.document = {getElementById: (id) => (elements[id] ??= element()), addEventListener() {}};
globalThis.window = {addEventListener() {}};
globalThis.localStorage = {getItem: () => null};
Object.defineProperty(globalThis, 'navigator', {value: {languages: ['en']}, configurable: true});

const {app, beginTransfer, endTransfer} = await import('../../../js/ui/state.js');
const BUTTONS = ['btnRead', 'btnWrite', 'btnNew', 'btnOpen', 'btnCsvImport'];
const disabled = () => BUTTONS.filter((id) => document.getElementById(id).disabled);
app.link = {connected: true, suspended: false};
app.radio = {radioType: 11};

assert.equal(beginTransfer(), true, 'the first transfer starts');
assert.equal(app.busy, true);
assert.deepEqual(disabled(), BUTTONS, 'every button that starts a transfer or replaces the codeplug is disabled');
assert.equal(beginTransfer(), false, 'a second one is refused');
assert.equal(document.getElementById('toast').hidden, false, 'and the user told');
endTransfer();
assert.equal(app.busy, false);
assert.deepEqual(disabled(), [], 'all back when it ends');
assert.equal(beginTransfer(), true, 'the next one starts');
endTransfer();

app.radio = null; // no radio answering: Read and Write stay disabled, the files' buttons don't
endTransfer();
assert.deepEqual(disabled(), ['btnRead', 'btnWrite']);

console.log('transfer guard: ok');
process.exit(0); // the toast's timer
