#!/usr/bin/env node
// Generate site themes from bundled shiki editor themes.
//
//   node scripts/gen-editor-themes.mjs
//
// Writes:
//   src/styles/themes/editor-themes.css  palette + code-role variables
//   src/data/editor-themes.json          id / label / dark, for the menus
//   src/data/editor-palettes.json        resolved colours, for build-time use
//
// Each theme's palette comes from its own editor colours: background and
// foreground from `editor.*`, the 16 ANSI slots from `terminal.ansi*`, and
// the code roles (--code-keyword, --code-string, ...) by highlighting a
// sample with the real theme and reading back the colour shiki gave each
// known token. The greys are an even OKLCH lightness ramp between the
// background and foreground, like custom-light's. Every colour that is used
// as text is then held to a contrast floor against the background (hue and
// chroma kept, lightness moved), so pale themes such as Material Lighter stay
// readable.
import { writeFileSync } from 'node:fs'
import * as prettier from 'prettier'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { bundledThemes, createHighlighter } from 'shiki'
import { PALETTE_ROLES } from '../src/shiki-themes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

// accent: the theme's own signature colour (its focus/link/cursor colour,
// or for Dracula its pink). ansi: only for themes that ship no terminal
// palette (One Light): the Atom One Light terminal colours.
// Carbonfox (EdenEast/nightfox.nvim, after IBM Carbon) isn't bundled with
// shiki, so it's written out here from nightfox's palette/carbonfox.lua
// (syntax roles) and extra/carbonfox/kitty.conf (terminal colours).
const CARBONFOX = {
    name: 'carbonfox',
    type: 'dark',
    colors: {
        'editor.background': '#161616',
        'editor.foreground': '#f2f4f8',
        ...Object.fromEntries(
            [
                ['Black', '#282828'],
                ['Red', '#ee5396'],
                ['Green', '#25be6a'],
                ['Yellow', '#08bdba'],
                ['Blue', '#78a9ff'],
                ['Magenta', '#be95ff'],
                ['Cyan', '#33b1ff'],
                ['White', '#dfdfe0'],
                ['BrightBlack', '#484848'],
                ['BrightRed', '#f16da6'],
                ['BrightGreen', '#46c880'],
                ['BrightYellow', '#2dc7c4'],
                ['BrightBlue', '#8cb6ff'],
                ['BrightMagenta', '#c8a5ff'],
                ['BrightCyan', '#52bdff'],
                ['BrightWhite', '#e4e4e5'],
            ].map(([k, v]) => [`terminal.ansi${k}`, v]),
        ),
    },
    tokenColors: [
        ['comment, punctuation.definition.comment', '#6e6f70', 'italic'],
        ['keyword, storage.type, storage.modifier', '#be95ff'],
        ['keyword.control', '#c8a5ff'],
        ['keyword.operator, punctuation', '#b6b8bb'],
        ['string, punctuation.definition.string', '#25be6a'],
        ['string.regexp', '#2dc7c4'],
        ['constant.numeric', '#3ddbd9'],
        ['constant.language, constant.character', '#5ae0df'],
        [
            'entity.name.type, entity.name.class, support.type, support.class',
            '#08bdba',
        ],
        [
            'entity.name.function, support.function, meta.function-call',
            '#8cb6ff',
        ],
        ['support.function.builtin, variable.language', '#ee5396'],
        ['variable, variable.other.readwrite', '#dfdfe0'],
        ['variable.parameter', '#33b1ff'],
        [
            'variable.other.property, variable.other.member, support.type.property-name, meta.property-name',
            '#78a9ff',
        ],
        ['entity.name.tag', '#be95ff'],
        ['entity.other.attribute-name', '#78a9ff'],
        ['meta.decorator, entity.name.function.decorator', '#ff91c1'],
    ].map(([scope, foreground, fontStyle]) => ({
        scope: scope.split(/,\s*/),
        settings: { foreground, ...(fontStyle ? { fontStyle } : {}) },
    })),
}

// Themes shiki doesn't bundle, written out from their own sources.
// ansi: the 16 terminal colours in slot order; tokens: [scopes, colour,
// fontStyle?] rules for the code colours.
const ANSI_NAMES = [
    'Black',
    'Red',
    'Green',
    'Yellow',
    'Blue',
    'Magenta',
    'Cyan',
    'White',
    'BrightBlack',
    'BrightRed',
    'BrightGreen',
    'BrightYellow',
    'BrightBlue',
    'BrightMagenta',
    'BrightCyan',
    'BrightWhite',
]
const inlineTheme = (name, type, bg, fg, ansi, tokens) => ({
    name,
    type,
    colors: {
        'editor.background': bg,
        'editor.foreground': fg,
        ...Object.fromEntries(
            ansi.map((v, i) => [`terminal.ansi${ANSI_NAMES[i]}`, v]),
        ),
    },
    tokenColors: tokens.map(([scope, foreground, fontStyle]) => ({
        scope: scope.split(/,\s*/),
        settings: { foreground, ...(fontStyle ? { fontStyle } : {}) },
    })),
})
// Scope groups shared by the inline themes' token lists.
const S = {
    comment: 'comment, punctuation.definition.comment',
    keyword: 'keyword, storage.type, storage.modifier, keyword.control',
    operator: 'keyword.operator',
    punct: 'punctuation',
    string: 'string, punctuation.definition.string',
    escape: 'constant.character.escape, string.regexp',
    number: 'constant.numeric',
    constant: 'constant.language, constant.character',
    type: 'entity.name.type, entity.name.class, support.type, support.class',
    func: 'entity.name.function, support.function, meta.function-call',
    builtin: 'support.function.builtin, variable.language',
    variable: 'variable, variable.other.readwrite',
    param: 'variable.parameter',
    property:
        'variable.other.property, variable.other.member, support.type.property-name, meta.property-name',
    tag: 'entity.name.tag',
    attr: 'entity.other.attribute-name',
}
const tokens = (m) =>
    Object.entries(m).map(([k, v]) =>
        Array.isArray(v) ? [S[k], ...v] : [S[k], v],
    )

// Oxocarbon (nyoom-engineering/oxocarbon.nvim): terminal colours from the
// superset-themes oxocarbon-{dark,light}.json, code colours from
// oxocarbon.nvim's highlight groups (String base14, Function base08, ...).
const OXOCARBON_DARK = inlineTheme(
    'oxocarbon-dark',
    'dark',
    '#161616',
    '#f2f4f8',
    [
        '#262626',
        '#ff7eb6',
        '#42be65',
        '#82cfff',
        '#33b1ff',
        '#be95ff',
        '#3ddbd9',
        '#dde1e6',
        '#525252',
        '#ff7eb6',
        '#42be65',
        '#82cfff',
        '#33b1ff',
        '#be95ff',
        '#3ddbd9',
        '#f2f4f8',
    ],
    tokens({
        comment: ['#6f6f6f', 'italic'],
        keyword: '#78a9ff',
        operator: '#78a9ff',
        punct: '#c6c6c6',
        string: '#be95ff',
        escape: '#82cfff',
        number: '#82cfff',
        constant: '#78a9ff',
        type: '#78a9ff',
        func: '#3ddbd9',
        builtin: '#ff7eb6',
        variable: '#dde1e6',
        param: '#dde1e6',
        property: '#ee5396',
        tag: '#78a9ff',
        attr: '#82cfff',
    }),
)
const OXOCARBON_LIGHT = inlineTheme(
    'oxocarbon-light',
    'light',
    '#ffffff',
    '#161616',
    [
        '#161616',
        '#da1e28',
        '#198038',
        '#f1c21b',
        '#0f62fe',
        '#8a3ffc',
        '#1192e8',
        '#dde1e6',
        '#525252',
        '#fa4d56',
        '#24a148',
        '#fddc69',
        '#4589ff',
        '#a56eff',
        '#33b1ff',
        '#ffffff',
    ],
    tokens({
        comment: ['#6f6f6f', 'italic'],
        keyword: '#ee5396',
        operator: '#ee5396',
        punct: '#525252',
        string: '#be95ff',
        escape: '#ffab91',
        number: '#ffab91',
        constant: '#ee5396',
        type: '#ee5396',
        func: '#ff7eb6',
        builtin: '#673ab7',
        variable: '#37474f',
        param: '#37474f',
        property: '#ff6f00',
        tag: '#ee5396',
        attr: '#ffab91',
    }),
)

// Cyberdream (scottmckendry/cyberdream.nvim): palette from its colors.lua.
const cyberdream = (name, type, c) =>
    inlineTheme(
        name,
        type,
        c.bg,
        c.fg,
        [
            type === 'dark' ? c.bgAlt : c.fg,
            c.red,
            c.green,
            c.yellow,
            c.blue,
            c.purple,
            c.cyan,
            type === 'dark' ? c.fg : c.grey,
            c.grey,
            c.pink,
            c.green,
            c.orange,
            c.blue,
            c.magenta,
            c.cyan,
            type === 'dark' ? c.fg : c.bgAlt,
        ],
        tokens({
            comment: [c.grey, 'italic'],
            keyword: c.orange,
            operator: c.purple,
            punct: c.grey,
            string: c.green,
            escape: c.magenta,
            number: c.pink,
            constant: c.pink,
            type: c.purple,
            func: c.blue,
            builtin: c.cyan,
            variable: c.fg,
            param: c.magenta,
            property: c.cyan,
            tag: c.blue,
            attr: c.orange,
        }),
    )
const CYBERDREAM_DARK = cyberdream('cyberdream-dark', 'dark', {
    bg: '#16181a',
    bgAlt: '#1e2124',
    fg: '#ffffff',
    grey: '#7b8496',
    blue: '#5ea1ff',
    green: '#5eff6c',
    cyan: '#5ef1ff',
    red: '#ff6e5e',
    yellow: '#f1ff5e',
    magenta: '#ff5ef1',
    pink: '#ff5ea0',
    orange: '#ffbd5e',
    purple: '#bd5eff',
})
const CYBERDREAM_LIGHT = cyberdream('cyberdream-light', 'light', {
    bg: '#ffffff',
    bgAlt: '#eaeaea',
    fg: '#16181a',
    grey: '#7b8496',
    blue: '#0057d1',
    green: '#008b0c',
    cyan: '#008c99',
    red: '#d11500',
    yellow: '#997b00',
    magenta: '#d100bf',
    pink: '#f40064',
    orange: '#d17c00',
    purple: '#a018ff',
})

const THEMES = [
    {
        id: 'github-light',
        family: 'GitHub',
        shiki: 'github-light',
        label: 'GitHub Light',
        accent: '#0366d6',
    },
    {
        id: 'github-dark',
        family: 'GitHub',
        shiki: 'github-dark',
        label: 'GitHub Dark',
        accent: '#79b8ff',
    },
    {
        id: 'ayu-light',
        family: 'Ayu',
        shiki: 'ayu-light',
        label: 'Ayu Light',
        accent: '#f29718',
    },
    {
        id: 'ayu-dark',
        family: 'Ayu',
        shiki: 'ayu-dark',
        label: 'Ayu Dark',
        accent: '#e6b450',
    },
    {
        id: 'dracula',
        family: 'Dracula',
        shiki: 'dracula',
        label: 'Dracula',
        accent: '#ff79c6',
    },
    {
        id: 'one-light',
        family: 'One',
        shiki: 'one-light',
        label: 'One Light',
        accent: '#526fff',
        ansi: [
            '#383a42',
            '#e45649',
            '#50a14f',
            '#c18401',
            '#4078f2',
            '#a626a4',
            '#0184bc',
            '#a0a1a7',
            '#4f525e',
            '#e06c75',
            '#98c379',
            '#e5c07b',
            '#61afef',
            '#c678dd',
            '#56b6c2',
            '#ffffff',
        ],
    },
    {
        id: 'one-dark',
        family: 'One',
        shiki: 'one-dark-pro',
        label: 'One Dark',
        accent: '#61afef',
    },
    {
        id: 'material',
        family: 'Material',
        shiki: 'material-theme',
        label: 'Material',
        accent: '#80cbc4',
    },
    {
        id: 'oxocarbon-dark',
        family: 'Oxocarbon',
        shiki: 'oxocarbon-dark',
        theme: OXOCARBON_DARK,
        source: 'oxocarbon.nvim',
        label: 'Oxocarbon Dark',
        accent: '#33b1ff',
    },
    {
        id: 'oxocarbon-light',
        family: 'Oxocarbon',
        shiki: 'oxocarbon-light',
        theme: OXOCARBON_LIGHT,
        source: 'oxocarbon.nvim',
        label: 'Oxocarbon Light',
        accent: '#0f62fe',
    },
    {
        id: 'cyberdream-dark',
        family: 'Cyberdream',
        shiki: 'cyberdream-dark',
        theme: CYBERDREAM_DARK,
        source: 'cyberdream.nvim',
        label: 'Cyberdream Dark',
        accent: '#5ef1ff',
    },
    {
        id: 'cyberdream-light',
        family: 'Cyberdream',
        shiki: 'cyberdream-light',
        theme: CYBERDREAM_LIGHT,
        source: 'cyberdream.nvim',
        label: 'Cyberdream Light',
        accent: '#008c99',
    },
    {
        id: 'carbonfox',
        family: 'Carbonfox',
        shiki: 'carbonfox',
        theme: CARBONFOX,
        source: 'nightfox.nvim',
        label: 'Carbonfox',
        accent: '#78a9ff',
    },
    {
        id: 'material-light',
        family: 'Material',
        shiki: 'material-theme-lighter',
        label: 'Material Light',
        accent: '#39adb5',
    },
]

const ANSI_KEYS = [
    'Black',
    'Red',
    'Green',
    'Yellow',
    'Blue',
    'Magenta',
    'Cyan',
    'White',
    'BrightBlack',
    'BrightRed',
    'BrightGreen',
    'BrightYellow',
    'BrightBlue',
    'BrightMagenta',
    'BrightCyan',
    'BrightWhite',
]

// ---------- colour maths (sRGB <-> OKLab/OKLCH) ----------
const hexToRgb = (hex) => {
    let h = hex.replace('#', '')
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('')
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
}
const alphaOf = (hex) => {
    let h = hex.replace('#', '')
    if (h.length === 4) h = [...h].map((c) => c + c).join('')
    return h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1
}
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const fromLin = (c) =>
    c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
function rgbToOklch(rgb) {
    const [r, g, b] = rgb.map(toLin)
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
    return [
        L,
        Math.hypot(A, B),
        ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360,
    ]
}
function oklchToLinRgb([L, C, H]) {
    const a = C * Math.cos((H * Math.PI) / 180)
    const b = C * Math.sin((H * Math.PI) / 180)
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
    return [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ]
}
const inGamut = (lin) => lin.every((c) => c >= -1e-4 && c <= 1 + 1e-4)
// Clip chroma (keeping L and H) until the colour fits sRGB.
function oklchToRgb([L, C, H]) {
    L = Math.min(1, Math.max(0, L))
    let lo = 0
    let hi = C
    if (!inGamut(oklchToLinRgb([L, C, H]))) {
        for (let i = 0; i < 30; i++) {
            const mid = (lo + hi) / 2
            if (inGamut(oklchToLinRgb([L, mid, H]))) lo = mid
            else hi = mid
        }
        C = lo
    }
    return oklchToLinRgb([L, C, H]).map((c) =>
        fromLin(Math.min(1, Math.max(0, c))),
    )
}
const rgbToHex = (rgb) =>
    '#' +
    rgb
        .map((c) =>
            Math.round(Math.min(1, Math.max(0, c)) * 255)
                .toString(16)
                .padStart(2, '0'),
        )
        .join('')
const lum = (rgb) => {
    const [r, g, b] = rgb.map(toLin)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
    const [x, y] = [lum(hexToRgb(a)), lum(hexToRgb(b))].sort((p, q) => q - p)
    return (x + 0.05) / (y + 0.05)
}
const norm = (hex) => rgbToHex(hexToRgb(hex))
// Composite a translucent colour (#rrggbbaa) over the background.
function flatten(hex, bg) {
    const a = alphaOf(hex)
    if (a >= 1) return norm(hex)
    const f = hexToRgb(hex)
    const g = hexToRgb(bg)
    return rgbToHex(f.map((c, i) => c * a + g[i] * (1 - a)))
}
const lch = (hex) => rgbToOklch(hexToRgb(hex))
const fromLch = (v) => rgbToHex(oklchToRgb(v))

// Move lightness away from the background until `hex` reaches `ratio`.
function withContrast(hex, bg, ratio, dark) {
    if (contrast(hex, bg) >= ratio) return norm(hex)
    const [L, C, H] = lch(hex)
    let out = hex
    for (let i = 1; i <= 100; i++) {
        const L2 = dark ? L + i * 0.005 : L - i * 0.005
        out = fromLch([L2, C, H])
        if (contrast(out, bg) >= ratio) break
    }
    return out
}
// The site's bright variants: the base lifted 0.06 in OKLCH lightness.
const brighten = (hex) => {
    const [L, C, H] = lch(hex)
    return fromLch([L + 0.06, C, H])
}
const hueDist = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))

// ---------- code roles from the real theme ----------
// [role, lang, code, token text]. The first sample whose token is found wins.
const SAMPLES = {
    python: `# comment\n@decorator\ndef fn(param: int = 42) -> str:\n    return len(param) if True else None\nclass Foo(Base):\n    pass\nobj.attr = 1\n`,
    ts: `import { a } from "mod";\nconst re = /ab+c/g;\nfunction f(p: number): void {\n    obj.prop = p + 1;\n    console.log(\`t \${p}\\n\`);\n}\n`,
    html: `<div class="c">text</div>\n`,
    css: `.cls { color: #fff; margin: 0 1px; }\n`,
    markdown: `# Head\n\n[link](https://x.com)\n`,
}
const PROBES = {
    comment: [['python', '# comment']],
    string: [
        ['ts', '"mod"'],
        ['ts', 'mod'],
    ],
    regex: [['ts', 'ab+c']],
    escape: [['ts', '\\n']],
    keyword: [
        ['ts', 'const'],
        ['python', 'def'],
    ],
    operator: [
        ['ts', '+'],
        ['ts', '='],
    ],
    function: [
        ['python', 'fn'],
        ['ts', 'f'],
    ],
    type: [
        ['python', 'Foo'],
        ['ts', 'number'],
        ['python', 'int'],
    ],
    parameter: [
        ['python', 'param'],
        ['ts', 'p'],
    ],
    property: [
        ['ts', 'prop'],
        ['python', 'attr'],
        ['css', 'color'],
    ],
    number: [
        ['python', '42'],
        ['ts', '1'],
    ],
    constant: [
        ['python', 'True'],
        ['python', 'None'],
    ],
    tag: [['html', 'div']],
    attribute: [['html', 'class']],
    link: [['markdown', 'https://x.com']],
    heading: [
        ['markdown', 'Head'],
        ['markdown', '# Head'],
    ],
    punctuation: [
        ['ts', '{'],
        ['ts', ';'],
    ],
}

async function codeRoles(h, theme) {
    const toks = {}
    for (const [lang, code] of Object.entries(SAMPLES))
        toks[lang] = h.codeToTokens(code, { lang, theme }).tokens.flat()
    const out = {}
    for (const role of Object.keys(PALETTE_ROLES)) {
        for (const [lang, text] of PROBES[role] ?? []) {
            const t = toks[lang].find((k) => k.content.trim() === text)
            if (t?.color) {
                out[role] = t.color
                break
            }
        }
    }
    return out
}

// ---------- build ----------
const h = await createHighlighter({
    themes: THEMES.map((t) => t.theme ?? t.shiki),
    langs: Object.keys(SAMPLES),
})

const registry = []
const palettes = {}
const blocks = []

for (const t of THEMES) {
    const theme = t.theme ?? (await bundledThemes[t.shiki]()).default
    const c = theme.colors ?? {}
    const dark = theme.type === 'dark'
    const bg0 = norm(c['editor.background'])
    const fgRaw = flatten(c['editor.foreground'], bg0)

    // Greys: an even lightness ramp from the background toward the text.
    const [bL, bC, bH] = lch(bg0)
    const step = dark ? 0.035 : -0.035
    const bgs = [0, 1, 2, 3].map((i) =>
        i === 0 ? bg0 : fromLch([bL + step * i, bC, bH]),
    )
    const fg0 = withContrast(fgRaw, bg0, 7, dark)
    const [fL, fC, fH] = lch(fg0)
    const mixL = (k) => fL + (bL - fL) * k
    const fg1 = withContrast(fromLch([mixL(0.08), fC, fH]), bg0, 6, dark)
    const fg2 = withContrast(fromLch([mixL(0.35), fC, fH]), bg0, 4.5, dark)
    const fg3 = withContrast(fromLch([mixL(0.5), fC, fH]), bg0, 3, dark)

    // ANSI slots. Chromatic slots get a 3:1 floor so terminal output reads.
    const ansiRaw = t.ansi ?? ANSI_KEYS.map((k) => c[`terminal.ansi${k}`])
    const ansi = ansiRaw.map((hex, i) => {
        const flat = flatten(hex, bg0)
        const grey = [0, 7, 8, 15].includes(i)
        return grey ? flat : withContrast(flat, bg0, 3, dark)
    })

    const roles = await codeRoles(h, t.shiki)
    const pool = [...ansi, ...Object.values(roles)].map((x) => flatten(x, bg0))
    // Orange and pink have no ANSI slot: take the theme's own syntax colour
    // nearest that hue, else blend from its neighbours.
    const pick = (hue, fallback) => {
        const best = pool
            .map((hex) => ({ hex, v: lch(hex) }))
            .filter(({ v }) => v[1] > 0.08 && hueDist(v[2], hue) < 18)
            .sort((a, b) => hueDist(a.v[2], hue) - hueDist(b.v[2], hue))[0]
        return best ? best.hex : fallback()
    }
    const blend = (a, b, hue) => {
        const [La, Ca] = lch(a)
        const [Lb, Cb] = lch(b)
        return fromLch([(La + Lb) / 2, (Ca + Cb) / 2, hue])
    }
    const named = {
        red: ansi[1],
        orange: pick(55, () => blend(ansi[1], ansi[3], 55)),
        yellow: ansi[3],
        green: ansi[2],
        teal: ansi[6],
        aqua: ansi[14],
        blue: ansi[4],
        sky: ansi[12],
        purple: ansi[5],
        pink: pick(350, () => blend(ansi[5], ansi[1], 350)),
    }
    for (const k of Object.keys(named))
        named[k] = withContrast(named[k], bg0, 3, dark)
    const accent = withContrast(t.accent, bg0, 3, dark)
    const url = withContrast(
        c['textLink.foreground'] ?? ansi[4],
        bg0,
        4.5,
        dark,
    )

    // Code roles keep their hue; text roles get 4.5:1, comments 3:1.
    const codeFg = withContrast(fgRaw, bg0, 7, dark)
    const code = {}
    for (const role of Object.keys(PALETTE_ROLES)) {
        const raw = roles[role] ? flatten(roles[role], bg0) : codeFg
        code[role] = withContrast(raw, bg0, role === 'comment' ? 3 : 4.5, dark)
    }

    // Resolved colours for build-time consumers that can't read CSS
    // variables (the giscus iframe theme: src/utils/giscus-theme.ts).
    palettes[t.id] = {
        dark,
        background: bgs,
        foreground: [fg0, fg1, fg2, fg3],
        accent,
        url,
        red: named.red,
        green: named.green,
        yellow: named.yellow,
        code,
    }
    registry.push({ id: t.id, label: t.label, family: t.family, dark })

    const v = (name, value) => `    --${name}: ${value};`
    const lines = [
        t.source
            ? `/* ${t.label}: from ${t.source}. */`
            : `/* ${t.label}: from shiki's bundled \`${t.shiki}\`. */`,
        `html[data-webtui-theme='${t.id}'] {`,
        `    color-scheme: ${dark ? 'dark' : 'light'};`,
        v('oklch-scale', dark ? '1.15' : '0.85'),
        v('pre-line-height', '1.3'),
        v('pre-background', 'transparent'),
        ...bgs.map((x, i) => v(`background${i}`, x)),
        v('foreground0', fg0),
        v('foreground1', fg1),
        v('foreground2', fg2),
        v('foreground3', fg3),
        ...ansi.map((x, i) => v(`ansi-${i}`, x)),
        ...Object.entries(named).flatMap(([k, x]) => [
            v(k, x),
            v(`bright-${k}`, brighten(x)),
        ]),
        v('accent', accent),
        v('url', url),
        v('code-foreground', codeFg),
        ...Object.entries(code).map(([k, x]) => v(`code-${k}`, x)),
        '}',
    ]
    blocks.push(lines.join('\n'))
}

const ids = registry.map((r) => `[data-webtui-theme='${r.id}']`)
const all = (sel) => `html:is(${ids.join(', ')})${sel}`
const darkIds = registry
    .filter((r) => r.dark)
    .map((r) => `[data-webtui-theme='${r.id}']`)
const lightIds = registry
    .filter((r) => !r.dark)
    .map((r) => `[data-webtui-theme='${r.id}']`)

const shared = `
/* Variables that read the same in every editor theme. */
${all('')} {
    --text: var(--foreground1);
    --base: var(--background0);
    --mantle: var(--background1);
    --crust: var(--background2);
    --pre-linenumber-fg: var(--foreground3);
    --code-bg: var(--background1);
    --code-fg: var(--foreground1);
    --bs-body-bg: var(--background1);
    --bs-border-color: var(--background2);
    --callout-color: var(--foreground2);
    --bright-black: var(--ansi-8);
    --bright-white: var(--ansi-15);
    --h1: var(--accent);
    --h2: var(--blue);
    --h3: var(--green);
    --h4: var(--purple);
    --h5: var(--orange);
    --h6: var(--red);
    --peach: var(--orange);
    --maroon: var(--bright-red);
    --mauve: var(--purple);
    --lavender: var(--bright-purple);
    --sapphire: var(--sky);
    --rosewater: var(--bright-pink);
    --flamingo: var(--pink);
    --code-background: var(--background0);
    --background-active: oklch(
        from var(--accent) calc(l * var(--oklch-scale)) c h / 0.1
    );
}
/* Code blocks: the \`palette\` shiki theme paints every token with a
   --code-<role> variable (see PALETTE_ROLES in src/shiki-themes.mjs). */
${all(' .astro-code')} {
    --pre-background: transparent;
    background-color: transparent !important;
    color: var(--code-foreground) !important;
}
${all(' .astro-code span:not(.line):not([class*="ansi-"])')} {
    color: var(--shiki-palette) !important;
    font-style: normal !important;
    background-color: transparent !important;
}
${all(' .astro-code.ansi-block .ansi-line')} {
    color: var(--foreground0) !important;
}

/* Images authored per scheme. */
html:is(${lightIds.join(', ')}) .light-content,
html:is(${darkIds.join(', ')}) .dark-content {
    display: revert !important;
}
html:is(${lightIds.join(', ')}) .dark-content,
html:is(${darkIds.join(', ')}) .light-content {
    display: none !important;
}

/* Headings follow --h1..6, as in custom-light/dark. */
${all('')} {
    h1 { color: var(--h1); }
    h2 { color: var(--h2); }
    h3 { color: var(--h3); }
    h4 { color: var(--h4); }
    h5 { color: var(--h5); }
    h6 { color: var(--h6); }
}

/* Charts lead with the accent, then grey, as in custom-light/dark. */
${all(' .pele')} {
    --pele-fg-on-light: var(--foreground0);
    --pele-fg-on-dark: var(--background0);
    --pele-surface: var(--background0);
    --pele-surface-alt: var(--background1);
    --pele-border: var(--background3);
    --pele-accent: var(--accent);
    --pele-series-1: var(--accent);
    --pele-series-2: var(--foreground3);
    --pele-series-3: var(--blue);
    --pele-series-4: var(--green);
    --pele-series-5: var(--orange);
    --pele-series-6: var(--purple);
    --pele-series-7: var(--aqua);
    --pele-series-8: var(--red);
}
`

const header = `/* GENERATED by scripts/gen-editor-themes.mjs -- do not edit by hand.
   Site themes derived from editor themes (shiki's bundled ones, plus
   Carbonfox, Oxocarbon and Cyberdream from their own repos). */
`
// Format with the repo's prettier settings so `format:check` passes as-is.
const cssPath = join(ROOT, 'src/styles/themes/editor-themes.css')
const css = header + '\n' + blocks.join('\n\n') + '\n' + shared
writeFileSync(
    cssPath,
    await prettier.format(css, {
        ...(await prettier.resolveConfig(cssPath)),
        filepath: cssPath,
    }),
)
writeFileSync(
    join(ROOT, 'src/data/editor-themes.json'),
    JSON.stringify(registry, null, 4) + '\n',
)
writeFileSync(
    join(ROOT, 'src/data/editor-palettes.json'),
    JSON.stringify(palettes, null, 4) + '\n',
)
// ---------- one docs page per family ----------
// src/pages/webtui/plugins/theme-<family>.mdx: live examples (the Example
// iframe links editor-themes.css) and the resolved palette, with swatches.
const swatch = (hex) =>
    `<span class="ansi-swatch" style={{ background: '${hex}' }} /> \`${hex}\``
const families = [...new Set(THEMES.map((t) => t.family))]
for (const family of families) {
    const members = THEMES.filter((t) => t.family === family).sort(
        (a, b) => Number(palettes[a.id].dark) - Number(palettes[b.id].dark),
    )
    const slug = family.toLowerCase()
    const themeMap = members
        .map((t) => `        '${t.id}': '${t.label}',`)
        .join('\n')
    const head = `| Variable | ${members.map((t) => t.label).join(' | ')} |\n|---|${members.map(() => '---').join('|')}|`
    const row = (name, get) =>
        `| \`--${name}\` | ${members.map((t) => swatch(get(palettes[t.id], t))).join(' | ')} |`
    const css = (id, name) => {
        const m = blocks
            .find((b) => b.includes(`'${id}'] {`))
            ?.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))
        return m ? m[1] : '—'
    }
    const rows = [
        ...[0, 1, 2, 3].map((i) =>
            row(`background${i}`, (p) => p.background[i]),
        ),
        ...[0, 1, 2, 3].map((i) =>
            row(`foreground${i}`, (p) => p.foreground[i]),
        ),
        row('accent', (p) => p.accent),
        row('url', (p) => p.url),
        ...[
            'red',
            'orange',
            'yellow',
            'green',
            'teal',
            'aqua',
            'blue',
            'sky',
            'purple',
            'pink',
        ].flatMap((n) => [
            row(n, (_, t) => css(t.id, n)),
            row(`bright-${n}`, (_, t) => css(t.id, `bright-${n}`)),
        ]),
    ]
    const codeRows = Object.keys(PALETTE_ROLES).map((role) =>
        row(`code-${role}`, (p) => p.code[role]),
    )
    const sources = members
        .map((t) => (t.source ? t.source : `\`${t.shiki}\``))
        .join(', ')
    const fromBundled = members.every((t) => !t.source)
    const mdx = `---
layout: '@/layouts/Doc.astro'
title: ${family} Theme
---

{/* GENERATED by scripts/gen-editor-themes.mjs -- do not edit by hand. */}

import Example from '@/components/Example.astro'
import typographyStyle from '@webtui/css/components/typography.css?raw'
import badgeStyle from '@webtui/css/components/badge.css?raw'
import buttonStyle from '@webtui/css/components/button.css?raw'

The ${family} ${members.length > 1 ? 'themes' : 'theme'}, generated from ${fromBundled ? "shiki's bundled " : ''}${sources}. Pick ${members.length > 1 ? 'them' : 'it'} from the theme menu (\`:\` or \`^P\`) to use ${members.length > 1 ? 'them' : 'it'} site-wide.

## Theme

<Example
    stylesheets={[typographyStyle, badgeStyle, buttonStyle]}
    themes={{
${themeMap}
    }}
    data-initial-theme="${members[0].id}"
    html={\`
<h1>Heading 1</h1>
<h2>Heading 2</h2>
<h3>Heading 3</h3>
<p>Body text with <a href="https://example.com">a link</a> and <code>inline code</code>.</p>
<span is-="badge" variant-="red">red</span>
<span is-="badge" variant-="orange">orange</span>
<span is-="badge" variant-="yellow">yellow</span>
<span is-="badge" variant-="green">green</span>
<span is-="badge" variant-="teal">teal</span>
<span is-="badge" variant-="blue">blue</span>
<span is-="badge" variant-="purple">purple</span>
<span is-="badge" variant-="pink">pink</span><br/>
<button variant-="foreground1">foreground1</button>
<button variant-="foreground0">foreground0</button>
<button variant-="background2">background2</button>
\`}
/>

## How it is built

- Page and text colours come from the theme's \`editor.background\` and
  \`editor.foreground\`. The greys are an even OKLCH lightness ramp between
  them.
- The 16 ANSI slots come from its \`terminal.ansi*\` colours.${members.some((t) => t.ansi) ? ' One Light ships none, so it uses the Atom One Light terminal palette.' : ''}
- \`--orange\` and \`--pink\` have no ANSI slot; they take the theme's own
  syntax colour nearest that hue.
- Each \`--bright-*\` is its base lifted 0.06 in OKLCH lightness.
- Any colour used as text is held to a contrast floor against
  \`--background0\` (3:1 for colours, 4.5:1 for links and code), keeping its
  hue.
- Code blocks use the theme's own syntax colours through the \`--code-*\`
  variables below.

<style>{\`
.ansi-swatch {
    display: inline-block;
    width: 2ch;
    height: 1em;
    vertical-align: -0.125em;
    box-shadow: inset 0 0 0 0.125ch var(--foreground3);
}
\`}</style>

## Palette

${head}
${rows.join('\n')}

## Code colours

${head}
${codeRows.join('\n')}
`
    writeFileSync(join(ROOT, `src/pages/webtui/plugins/theme-${slug}.mdx`), mdx)
}

console.log(registry.map((r) => `${r.id}${r.dark ? ' (dark)' : ''}`).join(', '))
