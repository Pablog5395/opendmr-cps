#!/usr/bin/env python3
"""Builds opendmr-cps-debug.html: the whole CPS in one file, readable, to debug the page opened from disk.

  py build.py

release.py makes the release page (opendmr-cps.html) from the same bundle, packed small.

Chrome and Edge give a file:// page the serial port, but not the JS modules it imports: here they go in the page, each
module wrapped in a function giving its exports. Only the forms this code uses are handled: `import {a, b as c} from
'./x.js'`, `import * as X from './x.js'`, and `export` before function, async function, class and const.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).parent
OUT = ROOT / 'opendmr-cps-debug.html'
LINK = '<link rel="stylesheet" href="css/app.css">'
SCRIPT = '<script type="module" src="js/app.js"></script>'

IMPORT = re.compile(r"^import\s+(\*\s+as\s+(\w+)|\{([^}]*)\})\s+from\s+'([^']+)';\s*$", re.M)
EXPORT = re.compile(r'^export\s+(?:async\s+function\*?|function\*?|class|const|let)\s+([\w$]+)', re.M)


LANG_DIR = ROOT / 'js' / 'lang'
LANG_INDEX = LANG_DIR / 'index.js'  # not on disk: made from the language files (serve.py serves the same)
LANG_CODES = '[/* the codes of js/lang/ */]'  # in index.html: filled by with_lang_codes()


def lang_files():
    """The language files of js/lang/, English first, then by file name (each named after its code: test-i18n.mjs)"""
    files = sorted((p for p in LANG_DIR.glob('*.js') if p != LANG_INDEX), key=lambda p: (p.stem != 'en', p.stem))
    if not any(p.stem == 'en' for p in files):
        sys.exit(f'{LANG_DIR}: no en.js, the base language')
    return files


def with_lang_codes(html):
    """index.html with the language codes in its first script (the page's language before the code runs)"""
    assert html.count(LANG_CODES) == 1
    return html.replace(LANG_CODES, json.dumps([p.stem for p in lang_files()]))


def lang_index():
    """js/lang/index.js: every language file of js/lang/, English first, then by file name"""
    files = lang_files()
    names = ['lang_' + re.sub(r'\W', '_', p.stem) for p in files]
    return ('// made by build.py / serve.py from the files of js/lang/\n' +
            ''.join(f"import {{LANG as {n}}} from './{p.name}';\n" for p, n in zip(files, names)) +
            f'export const LANGS = [{", ".join(names)}];\n')


def var(path):
    return '__' + re.sub(r'\W', '_', path.relative_to(ROOT / 'js').with_suffix('').as_posix())


def bundle(entry):
    done, order = set(), []

    def visit(path):
        if path in done:
            return
        done.add(path)
        text = lang_index() if path == LANG_INDEX.resolve() else path.read_text(encoding='utf-8')
        for m in IMPORT.finditer(text):
            visit((path.parent / m.group(4)).resolve())
        order.append((path, text))

    visit(entry.resolve())
    parts = []
    for path, text in order:
        def imp(m):
            source = var((path.parent / m.group(4)).resolve())
            if m.group(2):
                return f'const {m.group(2)} = {source};'
            names = [n.strip() for n in m.group(3).split(',') if n.strip()]
            return 'const {%s} = %s;' % (', '.join(re.sub(r'\s+as\s+', ': ', n) for n in names), source)

        names = EXPORT.findall(text)
        body = EXPORT.sub(lambda m: m.group(0)[len('export'):].lstrip(), IMPORT.sub(imp, text))
        if re.search(r'^\s*(import|export)\b', body, re.M):
            sys.exit(f'{path}: an import or export this script does not know')
        is_entry = path == entry.resolve()
        parts.append(f'// ---- {path.relative_to(ROOT).as_posix()} ----\n' +
                     (body if is_entry else
                      f'const {var(path)} = (() => {{\n{body}\nreturn {{{", ".join(names)}}};\n}})();\n'))
    return '\n'.join(parts)


def page_shell():
    """index.html without the note for its opening from disk, and a word that it is made"""
    html = (ROOT / 'index.html').read_text(encoding='utf-8')
    assert html.count(LINK) == 1 and html.count(SCRIPT) == 1
    html, hints = re.subn(r'<script id="file-hint">.*?</script>\n', '', html, flags=re.S)
    assert hints == 1
    html = with_lang_codes(html)
    return html.replace('<head>', '<head>\n<!-- made by build.py / release.py from index.html, css/ and js/: edit those -->', 1)


def main():
    css = (ROOT / 'css' / 'app.css').read_text(encoding='utf-8')
    js = bundle(ROOT / 'js' / 'app.js').replace('</script', '<\\/script')
    html = page_shell().replace(LINK, f'<style>\n{css}</style>').replace(SCRIPT, f'<script type="module">\n{js}</script>')
    OUT.write_text(html, encoding='utf-8', newline='\n')
    print(f'{OUT.name}: {OUT.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
