# Third-party notices

`main.js` bundles the following packages. All of them are MIT-licensed; the
copyright notices below are reproduced as required.

`@codemirror/state`, `@codemirror/view`, `@codemirror/language`,
`@codemirror/commands`, `@codemirror/search`, `@codemirror/autocomplete`,
`@lezer/common`, `@lezer/highlight` and `@lezer/lr` are **not** bundled: they are
`require`d at runtime, so Obsidian's own copies are used and only one instance of each
exists. Their licenses still apply to that use and are listed below.

## CodeMirror 6

- `@codemirror/state`, `@codemirror/view`, `@codemirror/language`,
  `@codemirror/commands`, `@codemirror/search`, `@codemirror/autocomplete`,
  `@codemirror/legacy-modes`
- `@codemirror/lang-python`, `@codemirror/lang-javascript`, `@codemirror/lang-json`,
  `@codemirror/lang-html`, `@codemirror/lang-css`, `@codemirror/lang-cpp`,
  `@codemirror/lang-java`, `@codemirror/lang-rust`, `@codemirror/lang-php`,
  `@codemirror/lang-sql`, `@codemirror/lang-xml`, `@codemirror/lang-yaml`

Copyright (C) 2018-2026 by Marijn Haverbeke <marijn@haverbeke.berlin> and others.

## Lezer

- `@lezer/common`, `@lezer/highlight`, `@lezer/lr`, `@lezer/javascript`,
  `@lezer/python`, `@lezer/json`, `@lezer/html`, `@lezer/css`, `@lezer/cpp`,
  `@lezer/java`, `@lezer/rust`, `@lezer/php`, `@lezer/xml`, `@lezer/yaml`

Copyright (C) 2018-2026 by Marijn Haverbeke <marijn@haverbeke.berlin> and others.

## MIT license text

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

The exact dependency versions are pinned in `package-lock.json`; run
`npm ls --all` after `npm install` to reproduce the tree.