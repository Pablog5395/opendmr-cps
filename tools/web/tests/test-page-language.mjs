// The language index.html declares before the code runs (browsers offer to translate from it): the one the interface
// will show, for every language file of js/lang/ (the bug: zh-CN for everyone, so Chrome offered Chinese -> English).
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
const script = html.match(/<head>[\s\S]*?<script>([\s\S]*?)<\/script>/)[1];
const codes = fs.readdirSync(new URL('../../../js/lang/', import.meta.url))
    .filter((f) => f.endsWith('.js') && f !== 'index.js').map((f) => f.slice(0, -3));
assert.ok(script.includes('[/* the codes of js/lang/ */]'), 'the place build.py fills');
const filled = script.replace('[/* the codes of js/lang/ */]', JSON.stringify(codes));

// The page's lang for a browser with these languages and this saved choice (null: none; 'throw': no localStorage)
function declared(languages, saved = null, language = languages[0]) {
    const documentElement = {lang: 'en'};
    const localStorage = {getItem: (key) => {
        if (saved === 'throw') {
            throw new Error('private window');
        }
        return (key === 'lang') ? saved : null;
    }};
    new Function('document', 'navigator', 'localStorage', filled)({documentElement}, {languages, language}, localStorage);
    return documentElement.lang;
}

for (const code of codes) {
    assert.equal(declared([code]), code, `${code}: a browser in it`);
    if (!code.includes('-')) {
        assert.equal(declared([`${code}-XX`]), code, `${code}: a regional variant of it`);
    }
    assert.equal(declared(['xx'], code), code, `${code}: chosen in the CPS`);
}
assert.equal(declared(['xx-YY']), 'en', 'no file for the browser\'s language: English');
assert.equal(declared(['xx', 'es-XX']), 'es', 'the first of the browser\'s languages there is a file for');
assert.equal(declared(['es'], 'xx'), 'es', 'a saved choice there is no file for: the browser\'s');
assert.equal(declared(['es'], 'throw'), 'es', 'no localStorage: the browser\'s');
assert.equal(declared(['es'], 'ru'), 'ru', 'the choice in the CPS before the browser\'s languages');
assert.equal(declared([], null, 'es-ES'), 'es', 'no languages list: navigator.language');
assert.equal(declared([], null, undefined), 'en', 'no browser languages: English');
console.log(`page language: ${codes.join(', ')} passed`);
