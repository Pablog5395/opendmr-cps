// The interface languages (js/lang/*.js): English has every key; another language has no key English lacks, and
// its texts keep English's placeholders ({baud}, {n} ...). Adapted from PR #32 (mvisions).
import assert from 'node:assert/strict';
import fs from 'node:fs';

const dir = new URL('../../../js/lang/', import.meta.url);
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'index.js');
const langs = {};
for (const f of files) {
    const {LANG} = await import(new URL(f, dir));
    assert.equal(LANG.code + '.js', f, `${f}: its code is the file's name`);
    assert.ok(LANG.name, `${f}: a name for the menu`);
    langs[LANG.code] = LANG;
}
const en = langs.en?.texts;
assert.ok(en, 'en.js, the base language');
const placeholders = (text) => [...text.matchAll(/\{[A-Za-z][A-Za-z0-9_]*\}/g)].map((m) => m[0]).sort();

for (const [code, lang] of Object.entries(langs)) {
    if (code === 'en') {
        continue;
    }
    const keys = Object.keys(lang.texts);
    for (const key of keys) {
        assert.ok(key in en, `${code}: ${key} is not a key of en.js`);
        assert.deepEqual(placeholders(lang.texts[key]), placeholders(en[key]), `${code}: ${key} placeholders`);
    }
    const missing = Object.keys(en).filter((k) => !(k in lang.texts));
    console.log(`${code}: ${keys.length} texts` + (missing.length ? `, ${missing.length} shown in English` : ''));
}
console.log(`languages: ${Object.keys(langs).sort().join(', ')} passed`);
