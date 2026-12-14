// Build-time giscus theme generator: one stylesheet per (mode, body font).
//
// The giscus iframe is a separate document on https://giscus.app, so it
// can't see the site's CSS or the [data-mono-font] the font picker writes.
// The only way in is the theme URL, so Comments.astro asks for
// /themes/giscus/<mode>/<font>.css and this module builds each one from:
//   - public/themes/giscus-<mode>.css, the hand-written base theme
//   - the [data-mono-font='<font>'] → --font-stack mapping in global.css
//   - the @font-face rules (public/fonts/*/*.css) for the families in that
//     stack, plus mIosevka-Term for code and the comment box
// So adding a font to the picker needs no change here.
//
// Server-only (node:fs), anchored on process.cwd() = the web/ workspace,
// like fontFaceCss in Layout.astro.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import editorPalettes from '../data/editor-palettes.json'

export const GISCUS_MODES = ['light', 'dark'] as const
export type GiscusMode = (typeof GISCUS_MODES)[number]

type EditorPalette = {
    dark: boolean
    background: string[]
    foreground: string[]
    accent: string
    url: string
    red: string
    green: string
    yellow: string
    code: Record<string, string>
}
const PALETTES = editorPalettes as Record<string, EditorPalette>

// One giscus stylesheet per base mode, plus one per generated editor theme
// (GitHub, Ayu, Dracula, One, Material) so the comment box takes that
// theme's colours rather than custom-light/dark's. Other site themes use the
// mode stylesheet.
export const GISCUS_THEMES: string[] = [
    ...GISCUS_MODES,
    ...Object.keys(PALETTES),
]

// The editor theme's colours as overrides of the base theme's --color-*
// variables (same names, so every rule in the base keeps working).
function paletteOverrides(p: EditorPalette): string {
    const [bg0, bg1, bg2, bg3] = p.background
    const [fg0, fg1, fg2, fg3] = p.foreground
    const c = p.code
    const vars: Record<string, string> = {
        'color-canvas-default': bg0,
        'color-canvas-overlay': bg1,
        'color-canvas-inset': bg1,
        'color-canvas-subtle': bg1,
        'color-fg-default': fg0,
        'color-fg-muted': fg2,
        'color-fg-subtle': fg3,
        'color-border-default': bg3,
        'color-border-muted': bg2,
        'color-neutral-muted': `${bg2}66`,
        'color-accent-fg': p.accent,
        'color-accent-emphasis': p.accent,
        'color-accent-muted': `${p.accent}55`,
        'color-accent-subtle': `${p.accent}14`,
        'color-btn-primary-text': bg0,
        'color-btn-primary-bg': p.accent,
        'color-btn-primary-border': p.accent,
        'color-btn-primary-hover-bg': p.accent,
        'color-btn-primary-hover-border': fg0,
        'color-btn-primary-selected-bg': p.accent,
        'color-btn-primary-disabled-text': `${bg0}99`,
        'color-btn-primary-disabled-bg': `${p.accent}80`,
        'color-btn-primary-disabled-border': `${p.accent}80`,
        'color-btn-text': fg1,
        'color-btn-bg': bg1,
        'color-btn-border': bg2,
        'color-btn-hover-bg': bg2,
        'color-btn-hover-border': bg3,
        'color-btn-active-bg': bg3,
        'color-btn-active-border': fg3,
        'color-btn-selected-bg': bg2,
        'color-segmented-control-bg': bg1,
        'color-segmented-control-button-bg': bg0,
        'color-segmented-control-button-selected-border': fg3,
        'color-action-list-item-default-hover-bg': bg2,
        'color-social-reaction-bg-hover': bg2,
        'color-scale-gray-7': bg2,
        'color-scale-blue-8': `${p.accent}33`,
        'color-success-fg': p.green,
        'color-attention-fg': p.yellow,
        'color-attention-muted': `${p.yellow}66`,
        'color-attention-subtle': `${p.yellow}1a`,
        'color-danger-fg': p.red,
        'color-danger-muted': `${p.red}66`,
        'color-danger-subtle': `${p.red}1a`,
        'color-primer-shadow-inset': `inset 0 1px 0 ${bg2}33`,
        'color-prettylights-syntax-comment': c.comment,
        'color-prettylights-syntax-constant': c.number,
        'color-prettylights-syntax-entity': c.function,
        'color-prettylights-syntax-storage-modifier-import': fg0,
        'color-prettylights-syntax-entity-tag': c.tag,
        'color-prettylights-syntax-keyword': c.keyword,
        'color-prettylights-syntax-string': c.string,
        'color-prettylights-syntax-variable': fg0,
        'color-prettylights-syntax-string-regexp': c.regex,
        'color-prettylights-syntax-markup-heading': c.heading,
        'color-prettylights-syntax-markup-list': p.yellow,
        'color-prettylights-syntax-markup-italic': fg0,
        'color-prettylights-syntax-markup-bold': fg0,
        'color-prettylights-syntax-meta-diff-range': c.keyword,
        'color-prettylights-syntax-constant-other-reference-link': p.url,
    }
    const body = Object.entries(vars)
        .map(([k, v]) => `    --${k}: ${v};`)
        .join('\n')
    return `
/* Editor-theme palette (src/data/editor-palettes.json). */
main {
    color-scheme: ${p.dark ? 'dark' : 'light'};
${body}
}
.gsc-comment-content a,
.gsc-reply-content a {
    color: ${p.url} !important;
}
`
}

const root = process.cwd()
const read = (...p: string[]) => readFileSync(join(root, ...p), 'utf8')

// --font-stack-<name>: <value>;  and  [data-mono-font='<id>'] { --font-stack: <value>; }
function bodyFontStacks(): Map<string, string> {
    const css = read('src/styles/global.css')
    const named = new Map<string, string>()
    for (const m of css.matchAll(/--font-stack-([a-z0-9-]+):\s*([^;]+);/g)) {
        named.set(m[1], m[2].replace(/\s+/g, ' ').trim())
    }
    const stacks = new Map<string, string>()
    for (const m of css.matchAll(
        /\[data-mono-font='([^']+)'\]\s*\{\s*--font-stack:\s*([^;]+);/g,
    )) {
        const value = m[2].replace(/\s+/g, ' ').trim()
        const ref = value.match(/^var\(--font-stack-([a-z0-9-]+)\)$/)
        const resolved = ref ? named.get(ref[1]) : value
        if (resolved) stacks.set(m[1], resolved)
    }
    return stacks
}

// Every @font-face block from public/fonts/*/*.css, keyed by family name.
function fontFaces(): Map<string, string[]> {
    const faces = new Map<string, string[]>()
    const fontsDir = join(root, 'public/fonts')
    for (const dir of readdirSync(fontsDir, { withFileTypes: true })) {
        if (!dir.isDirectory()) continue
        for (const file of readdirSync(join(fontsDir, dir.name))) {
            if (!file.endsWith('.css')) continue
            const css = read('public/fonts', dir.name, file)
            for (const block of css.match(/@font-face\s*\{[^}]*\}/g) ?? []) {
                const family = block.match(/font-family:\s*['"]([^'"]+)['"]/)
                if (!family) continue
                const list = faces.get(family[1]) ?? []
                list.push(block)
                faces.set(family[1], list)
            }
        }
    }
    return faces
}

const familiesIn = (stack: string) =>
    [...stack.matchAll(/'([^']+)'/g)].map((m) => m[1])

const stacks = bodyFontStacks()
const faces = fontFaces()

/** Body-font ids the picker can set, in global.css order. */
export const GISCUS_FONTS = [...stacks.keys()]

const CODE_FAMILY = 'mIosevka-Term Web'
// The base theme's own font-family line on `main`.
const BASE_FONT_RE = /(main\s*\{[\s\S]*?)font-family:\s*'mIosevka-QP Web'[^;]*;/

export function giscusThemeCss(theme: string, font: string): string {
    const palette = PALETTES[theme]
    const mode: GiscusMode = palette
        ? palette.dark
            ? 'dark'
            : 'light'
        : (theme as GiscusMode)
    if (!GISCUS_MODES.includes(mode)) {
        throw new Error(`giscus theme: unknown theme '${theme}'`)
    }
    const stack = stacks.get(font)
    if (!stack) throw new Error(`giscus theme: unknown body font '${font}'`)

    // Drop the base theme's hard-coded (absolute https://samf.sh) faces; the
    // ones emitted below use root-relative URLs, which resolve against this
    // stylesheet's own origin (samf.sh or a Pages preview alike).
    const base = read('public/themes', `giscus-${mode}.css`).replace(
        /@font-face\s*\{[^}]*\}\s*/g,
        '',
    )
    if (!BASE_FONT_RE.test(base)) {
        throw new Error(`giscus theme: no main font-family in giscus-${mode}`)
    }
    const themed = base.replace(BASE_FONT_RE, `$1font-family: ${stack};`)

    const needed = new Set([...familiesIn(stack), CODE_FAMILY])
    const faceCss = [...needed]
        .flatMap((family) => faces.get(family) ?? [])
        .join('\n')

    return `/* samf.sh giscus theme: ${theme}, body font '${font}'.
 * Generated by src/utils/giscus-theme.ts from public/themes/giscus-${mode}.css. */
${faceCss}

${themed}${palette ? paletteOverrides(palette) : ''}`
}
