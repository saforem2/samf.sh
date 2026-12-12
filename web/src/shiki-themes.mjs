import { bundledThemes } from 'shiki'
import nvimLightRole from './shiki/nvim-light-role.json' with { type: 'json' }

// These TextMate scope maps are based on the installed Onelight Lush role map.
// Both the light and the dark custom themes are built from that one base so
// the two never drift apart in scope coverage; the dark theme keeps the same
// role→hue assignments with lightness lifted for the #1c1c1c canvas. The
// optional nvim-dark-role.json Cyberdream export is no longer referenced.
// remap swaps base-theme hexes (case-insensitive) in this theme only, so a
// palette change reaches the base role map's rules too, not just ours.
const withOverrides = (
    base,
    { name, displayName, foreground, background, rules, remap = {} },
) => {
    const swap = Object.fromEntries(
        Object.entries(remap).map(([from, to]) => [from.toUpperCase(), to]),
    )
    const recolor = (entry) => {
        const color = entry.settings?.foreground
        const to = color && swap[color.toUpperCase()]
        return to
            ? { ...entry, settings: { ...entry.settings, foreground: to } }
            : entry
    }
    return buildTheme(base, recolor, {
        name,
        displayName,
        foreground,
        background,
        rules,
    })
}

const buildTheme = (
    base,
    recolor,
    { name, displayName, foreground, background, rules },
) => ({
    ...base,
    displayName,
    name,
    foreground,
    background,
    colors: {
        ...base.colors,
        'editor.background': background,
        'editor.foreground': foreground,
    },
    tokenColors: [
        {
            ...base.tokenColors[0],
            settings: {
                ...base.tokenColors[0].settings,
                foreground,
            },
        },
        ...base.tokenColors.slice(1).map(recolor),
        ...rules.map(([scope, color, fontStyle]) => ({
            scope,
            settings: {
                foreground: color,
                ...(fontStyle ? { fontStyle } : {}),
            },
        })),
    ],
})

export const customLightTheme = withOverrides(nvimLightRole, {
    name: 'custom-light',
    displayName: 'Lush OneLight',
    // Derived from mbph /tmp/lushify-onelight.lua (the active Nvim/Lush
    // light theme). Keep textmate scopes broadly grouped by treesitter role
    // so the web theme tracks the editor instead of inventing its own roles.
    foreground: '#444444',
    background: '#FFFFFF',
    // New kitty light palette (kitty-config themes/theme-light.conf):
    // color4 blue #0068FE, color5 purple #651FFF for keywords. Types
    // (float, bool, class names) are --orange #FF5722; subscripted
    // generics (List[...]) kitty color1 red #FF1744. Defs are blue; calls
    // and builtins (sorted, len) are --pink #FF3BD3 (also self); True/False/None use kitty color3 orange #FF794E; parameters
    // and members are cyan #00838F; docstrings are gray #8A8F98, a step
    // darker than comments. Defs, calls, builtins, parameters, types and
    // self are italic (as in catppuccin-latte).
    remap: {
        '#9A77CF': '#651FFF',
        '#118DC3': '#0068FE',
    },
    rules: [
        // comments / punctuation — Comment / Delimiter
        // comment body is italic; the delimiter ('#', '//') is not
        [['comment'], '#9B9FA6', 'italic'],
        [['punctuation.definition.comment'], '#9B9FA6', 'normal'],
        [['punctuation', 'punctuation.separator'], '#6A6A6A'],
        [
            [
                'punctuation.definition.string.begin',
                'punctuation.definition.string.end',
            ],
            '#00B300',
        ],
        // @variable — Identifier-ish body text
        [['variable', 'variable.other.readwrite'], '#444444'],
        // @variable.member / @property
        [['variable.other.member', 'variable.other.property'], '#00838F'],
        // @variable.parameter — Lush @variable.parameter is #FF1744
        [['variable.parameter'], '#00838F', 'italic'],
        // List[float] in an annotation: TextMate scopes the callee name as
        // meta.indexed-name.python under meta.item-access.python (not as a type).
        // Scope it to parameter annotations so `nums[0]` stays default-colored,
        // and paint it with the type color since it IS a type there.
        [
            [
                'meta.function.parameters.python meta.indexed-name.python',
                'meta.function.parameters.python meta.item-access.python',
            ],
            '#FF1744',
            'italic',
        ],
        // ...but not what's inside the brackets: Sequence[Any] keeps Any
        // (and the brackets) plain; builtin types there still go amber.
        [
            [
                'meta.function.parameters.python meta.item-access.arguments.python',
            ],
            '#444444',
            'normal',
        ],
        // function params: def f(<this>) — Lush @variable.parameter is #FF1744
        [
            [
                'variable.parameter.function',
                'variable.parameter.function.language.python',
            ],
            '#00838F',
            'italic',
        ],
        // make sure def/class read as keywords (mauve), not type-orange
        [
            [
                'storage.type.function',
                'storage.type.class',
                'storage.type.function.python',
                'storage.type.class.python',
            ],
            '#651FFF',
        ],
        // @variable.builtin (self/this) — now theme orange
        [['variable.language'], '#FF3BD3', 'italic'],
        // numbers — @number; blue, matching the theme's module/def blue
        [
            [
                'constant.numeric',
                'constant.character',
                'constant.character.escape',
            ],
            '#0068FE',
        ],
        [
            ['constant.numeric.shell', 'constant.numeric.integer.shell'],
            '#0068FE',
        ],
        // @constant.builtin / True, False, None — orange, like builtins
        [['constant.language', 'constant.language.python'], '#FF794E'],
        [['constant.language.boolean', 'constant.language.null'], '#FF794E'],
        // strings — theme --green (#00B300), quotes included (the
        // punctuation.definition.string.* rule above uses the same green).
        [['string'], '#00B300'],
        [
            [
                'string.quoted',
                'string.template',
                'string.interpolated',
                'storage.type.string.python',
            ],
            '#00B300',
        ],
        [['string.regexp', 'string.regexp.python'], '#00B300'],
        // docstrings read as comments: gray
        [
            ['string.quoted.docstring', 'string.quoted.docstring.multi.python'],
            '#8A8F98',
        ],
        // ...including the triple quotes, which otherwise take the string green
        [
            [
                'string.quoted.docstring punctuation.definition.string.begin',
                'string.quoted.docstring punctuation.definition.string.end',
            ],
            '#8A8F98',
        ],
        [
            ['string.unquoted.argument.shell', 'string.unquoted.argument'],
            '#6A6A6A',
        ],
        // @operator — Operator #56b6c2
        [['keyword.operator', 'punctuation.accessor'], '#56B6C2'],
        // keywords — Keyword / Statement / Conditional / Repeat
        [
            [
                'keyword',
                'keyword.control',
                'keyword.declaration',
                'keyword.control.import',
                'keyword.control.from',
                'keyword.control.conditional',
                'keyword.control.flow',
                'keyword.control.repeat',
            ],
            '#651FFF',
        ],
        // storage/types-as-keywords — Type; theme orange instead of amber
        [['storage.type', 'storage.modifier', 'keyword.type'], '#651FFF'],
        // @type / annotations — Type; theme orange instead of warm amber
        [
            [
                'entity.name.type',
                'support.type',
                'meta.type',
                'support.type.primitive',
                'support.type.python',
            ],
            '#FF5722',
            'italic',
        ],
        // @module — #0068fe, kitty light color4. Shiki's TextMate
        // pipeline rejects non-hex foregrounds, so the hex is used here;
        // the oklch() spelling only survives in CSS.
        [
            [
                'entity.name.namespace',
                'support.module',
                'entity.name.namespace.python',
            ],
            '#0068FE',
        ],
        // @function / defs — Function #0068fe (kitty light color4), italic
        [
            [
                'entity.name.function',
                'entity.name.function.python',
                'entity.name.function.method',
                'entity.name.function.method.python',
                'support.function',
            ],
            '#0068FE',
            'italic',
        ],
        // @function.call / @function.method.call — pink. The meta.* scopes
        // wrap the whole call, arguments included, so only the name scopes
        // below carry the italic.
        [
            [
                'meta.function-call',
                'meta.function-call.python',
                'meta.method-call',
                'meta.method-call.python',
            ],
            '#FF3BD3',
        ],
        [
            [
                'meta.function-call.generic',
                'entity.name.function.call',
                'variable.function',
            ],
            '#FF3BD3',
            'italic',
        ],
        // @function.builtin — pink italic, like calls
        [
            ['support.function.builtin', 'support.function.builtin.python'],
            '#FF3BD3',
            'italic',
        ],
        // @attribute / decorators — Attribute #651fff (kitty light color5)
        [['entity.other.attribute-name', 'meta.function.decorator'], '#651FFF'],
        // shell / flags
        [['entity.name.function.call.shell'], '#0068FE'],
        [
            ['constant.other.option', 'constant.other.option.dash.shell'],
            '#651FFF',
        ],
        // --- base-role overrides (moved out of nvim-light-role.json so
        // that file stays byte-identical to the upstream Lush export) ---
        // markdown / markup literals and fenced code
        [['string', 'markup.fenced_code', 'markup.inline'], '#00B300'],
        // HTML/XML tag names get red, as in One Light, so <span> doesn't
        // share the string green with the attribute values it carries.
        [['entity.name.tag'], '#FF1744'],
        [
            [
                'string.quoted',
                'string.regexp',
                'string.interpolated',
                'string.template',
                'string.unquoted.plain.out.yaml',
                'keyword.other.template',
            ],
            '#00B300',
        ],
        // markdown links + markdown metadata delimiters
        [
            [
                'markup.underline.link',
                'punctuation.definition.metadata.markdown',
            ],
            '#FF3BD3',
        ],
    ],
})

export const customDarkTheme = withOverrides(nvimLightRole, {
    name: 'custom-dark',
    displayName: 'Lush Dark',
    // Dark twin of the Lush light (one-light) role map: same role→hue
    // assignment, same scope list, same rule order — only the palette is
    // lifted for the #1c1c1c canvas (same hues as the light theme, lightness
    // raised so every role clears ~6:1 against #1C1C1C; comment/docstring
    // grey is the one grey that stays muted by design). Built from the same
    // base file as customLightTheme so the two themes cannot drift apart in
    // scope coverage.
    foreground: '#E4E4E4',
    background: '#1C1C1C',
    rules: [
        // comments / punctuation — Comment / Delimiter
        // comment body is italic; the delimiter ('#', '//') is not
        [['comment'], '#9B9FA6', 'italic'],
        [['punctuation.definition.comment'], '#9B9FA6', 'normal'],
        // docstrings — same role as comments (the base role file already
        // puts string.quoted.docstring.multi in the comment group)
        [['punctuation', 'punctuation.separator'], '#A8A8A8'],
        // exact scope group the light base paints #6A6A6A (too dim on #1C1C1C)
        [
            [
                'punctuation.definition.arguments',
                'punctuation.definition.dict',
                'punctuation.separator',
                'meta.function-call.arguments',
            ],
            '#A8A8A8',
        ],
        [
            [
                'punctuation.definition.string.begin',
                'punctuation.definition.string.end',
            ],
            '#45CE72',
        ],
        // ...but a docstring's triple quotes match its comment-grey body
        [
            [
                'string.quoted.docstring punctuation.definition.string.begin',
                'string.quoted.docstring punctuation.definition.string.end',
            ],
            '#9B9FA6',
        ],
        // @variable — body text
        [['variable', 'variable.other.readwrite'], '#E4E4E4'],
        // @variable.member / @property
        [['variable.other.member', 'variable.other.property'], '#FF8291'],
        // @variable.parameter — matches the light theme's member/param hue
        [['variable.parameter'], '#FF8291'],
        // annotation subscripts — type context, same as light (Type orange)
        [
            [
                'meta.function.parameters.python meta.indexed-name.python',
                'meta.function.parameters.python meta.item-access.python',
            ],
            '#FF8A5C',
        ],
        // def/class keywords — same hue family as light's keyword purple
        [
            [
                'storage.type.function',
                'storage.type.class',
                'storage.type.function.python',
                'storage.type.class.python',
            ],
            '#B99AE0',
        ],
        // @variable.builtin (self/this) — Type orange, as in light
        [['variable.language'], '#FF8A5C'],
        // numbers — the light theme's module/def blue
        [
            [
                'constant.numeric',
                'constant.character',
                'constant.character.escape',
            ],
            '#5EBBE0',
        ],
        [
            ['constant.numeric.shell', 'constant.numeric.integer.shell'],
            '#5EBBE0',
        ],
        // @constant.builtin / True, False, None — keyword purple (light)
        [['constant.language', 'constant.language.python'], '#B99AE0'],
        [['constant.language.boolean', 'constant.language.null'], '#B99AE0'],
        // strings — green, mirroring light (#05A551 lifted to clear AA on #1C1C1C)
        [['string'], '#45CE72'],
        [
            [
                'string.quoted',
                'string.template',
                'string.interpolated',
                'storage.type.string.python',
            ],
            '#45CE72',
        ],
        [['string.regexp', 'string.regexp.python'], '#45CE72'],
        [
            ['string.unquoted.argument.shell', 'string.unquoted.argument'],
            '#A8A8A8',
        ],
        // @operator — teal (light keeps the #56B6C2 teal)
        [['keyword.operator', 'punctuation.accessor'], '#57C7D3'],
        // keywords — purple (light #9A77CF, lifted for dark)
        [
            [
                'keyword',
                'keyword.control',
                'keyword.declaration',
                'keyword.control.import',
                'keyword.control.from',
                'keyword.control.conditional',
                'keyword.control.flow',
                'keyword.control.repeat',
            ],
            '#B99AE0',
        ],
        // storage/types-as-keywords — Type orange (light #FF5722)
        [['storage.type', 'storage.modifier', 'keyword.type'], '#FF8A5C'],
        // @type / annotations — Type orange
        [
            [
                'entity.name.type',
                'support.type',
                'meta.type',
                'support.type.primitive',
                'support.type.python',
            ],
            '#FF8A5C',
        ],
        // @module — light #118DC3 lifted
        [
            [
                'entity.name.namespace',
                'support.module',
                'entity.name.namespace.python',
            ],
            '#5EBBE0',
        ],
        // @function / defs — Function blue (light #118DC3)
        [
            [
                'entity.name.function',
                'entity.name.function.python',
                'entity.name.function.method',
                'entity.name.function.method.python',
                'support.function',
            ],
            '#5EBBE0',
        ],
        // @function.call — call-site pink (light #EC407A)
        [
            [
                'meta.function-call',
                'meta.function-call.generic',
                'meta.function-call.generic.python',
                'meta.function-call.python',
                'meta.method-call',
                'meta.method-call.python',
                'entity.name.function.call',
                'variable.function',
            ],
            '#F06E9E',
        ],
        // @function.builtin — builtins pink, matching light's #FF4081 lifted
        [
            ['support.function.builtin', 'support.function.builtin.python'],
            '#FF5C93',
        ],
        // @attribute / decorators — keyword purple
        [['entity.other.attribute-name', 'meta.function.decorator'], '#B99AE0'],
        // shell / flags
        [['entity.name.function.call.shell'], '#5EBBE0'],
        [
            ['constant.other.option', 'constant.other.option.dash.shell'],
            '#B99AE0',
        ],
        // markdown / markup literals and fenced code — same green as strings
        [['string', 'markup.fenced_code', 'markup.inline'], '#45CE72'],
        // HTML/XML tag names get red, as in One Light, so <span> doesn't
        // share the string green with the attribute values it carries.
        [['entity.name.tag'], '#FF6B6B'],
        [
            [
                'string.quoted',
                'string.regexp',
                'string.interpolated',
                'string.template',
                'string.unquoted.plain.out.yaml',
                'keyword.other.template',
            ],
            '#45CE72',
        ],
        // markdown links + markdown metadata delimiters — Type orange
        [
            [
                'markup.underline.link',
                'punctuation.definition.metadata.markdown',
            ],
            '#FF8A5C',
        ],
    ],
})

// Stock bundled themes ship the comment delimiter ('#', '//') inside the same
// italic group as the comment body. Both custom themes in this file render the
// delimiter upright; keep catppuccin consistent by appending one override rule
// to the bundled themes rather than forking their palettes. Astro accepts a
// theme object anywhere a theme name is accepted, so call sites just use these
// exports instead of the bundled names.
const uprightCommentDelimiter = (theme) => ({
    ...theme,
    tokenColors: [
        ...(theme.tokenColors ?? []),
        {
            scope: ['punctuation.definition.comment'],
            settings: { fontStyle: 'normal' },
        },
    ],
})

const loadBundled = async (name) => {
    const mod = await bundledThemes[name]()
    return mod.default ?? mod
}

export const catppuccinMocha = uprightCommentDelimiter(
    await loadBundled('catppuccin-mocha'),
)
export const catppuccinLatte = uprightCommentDelimiter(
    await loadBundled('catppuccin-latte'),
)

// The Python grammar leaves the name in a return annotation unscoped
// (`-> List[float]` gives `List` only meta.function.python), so no theme
// rule can reach it without also catching default values and the rest of
// the signature. Paint it here instead, with the same colours the
// parameter-annotation generic rules use. Only names directly followed by
// `[` qualify, which keeps `-> MyClass` and `-> None` as they were.
const RETURN_GENERIC_STYLE = {
    color: '#FF1744',
    '--shiki-custom-light-font-style': 'italic',
    '--shiki-custom-dark': '#FF8A5C',
    '--shiki-custom-dark-font-style': 'inherit',
    '--shiki-palette': 'var(--code-type)',
}

const spanText = (node) =>
    (node.children ?? [])
        .map((c) => (c.type === 'text' ? c.value : spanText(c)))
        .join('')

export const returnGenericTransformer = {
    name: 'python-return-generic',
    line(node) {
        if (this.options.lang !== 'python') return
        const spans = node.children.filter((c) => c.type === 'element')
        for (let i = 0; i < spans.length; i++) {
            if (spanText(spans[i]).trim() !== '->') continue
            // The name may come split up: `typing` `.` `Dict`.
            let j = i + 1
            while (j < spans.length && /^\s*[\w.]+$/.test(spanText(spans[j])))
                j++
            if (j === i + 1 || j === spans.length) continue
            if (!spanText(spans[j]).startsWith('[')) continue
            for (const name of spans.slice(i + 1, j)) {
                const style = Object.fromEntries(
                    String(name.properties.style ?? '')
                        .split(';')
                        .filter(Boolean)
                        .map((d) => [
                            d.slice(0, d.indexOf(':')),
                            d.slice(d.indexOf(':') + 1),
                        ]),
                )
                Object.assign(style, RETURN_GENERIC_STYLE)
                name.properties.style = Object.entries(style)
                    .map(([k, v]) => `${k}:${v}`)
                    .join(';')
            }
        }
    },
}

// ---------------------------------------------------------------------------
// Palette theme: one shiki theme for every site theme that has no hand-tuned
// code colours of its own (GitHub, Ayu, Dracula, One, Material). Each rule
// paints a role variable, `--code-<role>`, and each site theme sets those
// variables in src/styles/themes/editor-themes.css (generated by
// scripts/gen-editor-themes.mjs from the matching bundled shiki theme). So
// nine themes cost one extra `--shiki-palette` variable per token, not nine.
// Order matters only for equal-specificity scopes; TextMate matching picks
// the longest matching prefix.
export const PALETTE_ROLES = {
    comment: [
        'comment',
        'punctuation.definition.comment',
        'string.quoted.docstring',
    ],
    string: ['string', 'punctuation.definition.string'],
    regex: ['string.regexp'],
    escape: ['constant.character.escape'],
    keyword: ['keyword', 'storage.type', 'storage.modifier', 'keyword.control'],
    operator: ['keyword.operator'],
    function: [
        'entity.name.function',
        'support.function',
        'variable.function',
        'meta.function-call.generic',
    ],
    type: [
        'entity.name.type',
        'entity.name.class',
        'support.type',
        'support.class',
        'entity.other.inherited-class',
        'storage.type.primitive',
    ],
    parameter: ['variable.parameter'],
    property: [
        'variable.other.property',
        'variable.other.object.property',
        'variable.other.member',
        'meta.object-literal.key',
        'support.type.property-name',
    ],
    number: ['constant.numeric'],
    constant: ['constant', 'support.constant', 'variable.language'],
    tag: ['entity.name.tag'],
    attribute: ['entity.other.attribute-name'],
    link: ['markup.underline.link', 'string.other.link'],
    heading: ['markup.heading', 'entity.name.section'],
    punctuation: ['punctuation', 'meta.brace'],
}

export const paletteTheme = {
    name: 'palette',
    type: 'dark',
    colors: {
        'editor.background': 'var(--code-background)',
        'editor.foreground': 'var(--code-foreground)',
    },
    tokenColors: [
        {
            settings: {
                foreground: 'var(--code-foreground)',
                background: 'var(--code-background)',
            },
        },
        ...Object.entries(PALETTE_ROLES).map(([role, scope]) => ({
            scope,
            settings: { foreground: `var(--code-${role})` },
        })),
        // Re-assert after `punctuation` so string quotes stay string-coloured.
        {
            scope: ['punctuation.definition.string'],
            settings: { foreground: 'var(--code-string)' },
        },
        {
            scope: ['punctuation.definition.comment'],
            settings: { foreground: 'var(--code-comment)' },
        },
    ],
}
