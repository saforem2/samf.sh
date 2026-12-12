// Shared per-reload exclusive shuffle for widget accents.
// Imported as a plain module (not is:inline) so it deduplicates if multiple
// widgets include it — idempotent guard on window.__wAcReady.
import { DARK_EDITOR_THEME_IDS } from '@/utils/theme-registry'

export type ShuffleOpts = {
    pool?: string[]
    selectors?: string[]
}

// Work's random accent. Hues come from the theme's own tokens (blue and
// green are reserved for posts/talks; yellow is excluded entirely — on a
// light page no yellow that still reads as yellow clears the contrast
// floor). Lightness/chroma are NOT inherited from the tokens: the light
// theme ships `--yellow` at ~1.5:1 and the old soft variant (l*1.14, c*0.62)
// washed every hue out unevenly. Instead the pool solves a shared OKLCH
// chroma per hue — same saturation for every candidate — at the lightness
// that just clears MIN_CONTRAST against the resolved page background.
const _hues = ['red', 'orange', 'teal', 'aqua', 'purple', 'pink'] as const
// Shared chroma for the pool — roughly the median chroma of the dark-theme
// accents, high enough to read as "loud" but short of gamut clipping on white.
const POOL_CHROMA = 0.16
// Non-text UI accents need >= 3:1 (WCAG 1.4.11) against the page surface.
const MIN_CONTRAST = 3

// Fallbacks used when the DOM is unavailable or solving fails. Pre-solved
// for the default themes at POOL_CHROMA / 3:1.
const LIGHT_FALLBACK = [
    'oklch(0.650 0.16 18.7565)', // red
    'oklch(0.641 0.16 62.6451)', // orange
    'oklch(0.594 0.16 206.078)', // teal
    'oklch(0.600 0.16 213.683)', // aqua
    'oklch(0.647 0.16 296.891)', // purple
    'oklch(0.649 0.16 1.7802)', //  pink
] as const
const DARK_FALLBACK = [
    'oklch(0.632 0.17 18.7565)',
    'oklch(0.620 0.17 62.6451)',
    'oklch(0.569 0.17 206.078)',
    'oklch(0.574 0.17 213.683)',
    'oklch(0.627 0.17 296.891)',
    'oklch(0.632 0.17 1.7802)',
] as const

const DEFAULT_SELECTORS = ['.work-widget'] as const

function shuffle<T>(arr: T[]): T[] {
    const a = [...arr]
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
}

// Parse the color formats getComputedStyle emits in modern browsers
// (oklch()/color() are kept verbatim, rgb()/rgba() for sRGB literals).
// Values are returned as OKLCH (l,c,h) or sRGB bytes — see toOklch/toSrgb.
type Oklch = { l: number; c: number; h: number }
type Rgb = [number, number, number]

function srgbToLinear(v: number): number {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
function linearToSrgb(c: number): number {
    const x = Math.min(1, Math.max(0, c))
    return Math.round(
        (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055) * 255,
    )
}
function rgbToOklch([r, g, b]: Rgb): Oklch {
    const R = srgbToLinear(r),
        G = srgbToLinear(g),
        B = srgbToLinear(b)
    const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
    const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
    const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
    const b2 = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
    const C = Math.sqrt(a * a + b2 * b2)
    let h = (Math.atan2(b2, a) * 180) / Math.PI
    if (h < 0) h += 360
    return { l: L, c: C, h }
}
function oklchToSrgb({ l, c, h }: Oklch): Rgb {
    const hr = (h * Math.PI) / 180
    const a = c * Math.cos(hr),
        b2 = c * Math.sin(hr)
    const l_ = l + 0.3963377774 * a + 0.2158037573 * b2
    const m_ = l - 0.1055613458 * a - 0.0638541728 * b2
    const s_ = l - 0.0894841775 * a - 1.291485548 * b2
    const L = l_ ** 3,
        M = m_ ** 3,
        S = s_ ** 3
    return [
        linearToSrgb(+4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S),
        linearToSrgb(-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S),
        linearToSrgb(-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S),
    ]
}
function parseColor(str: string): Rgb | null {
    const s = str.trim()
    const hex = s.match(/^#([0-9a-f]{3,8})$/i)
    if (hex) {
        let h = hex[1]
        if (h.length === 3 || h.length === 4)
            h = h
                .split('')
                .map((c) => c + c)
                .join('')
        const n = parseInt(h.slice(0, 6), 16)
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    }
    const rgb = s.match(/rgba?\(\s*([\d.]+)%?[,\s]+([\d.]+)%?[,\s]+([\d.]+)%?/i)
    if (rgb) {
        const pct = s.includes('%')
        const v = (x: string) =>
            pct ? (parseFloat(x) * 255) / 100 : parseFloat(x)
        return [v(rgb[1]), v(rgb[2]), v(rgb[3])]
    }
    const ok = s.match(
        /oklch\(\s*([\d.]+)%?\s+([\d.]+)\s+([\d.]+)(?:deg)?(?:\s*\/\s*[\d.]+%?)?\s*\)/i,
    )
    if (ok) {
        const rawL = parseFloat(ok[1])
        const l = s.includes('%') && rawL > 1 ? rawL / 100 : rawL
        return oklchToSrgb({ l, c: parseFloat(ok[2]), h: parseFloat(ok[3]) })
    }
    return null
}

function relativeLuminance([r, g, b]: Rgb): number {
    const f = (v: number) => {
        const c = v / 255
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

function contrast(a: Rgb, b: Rgb): number {
    const la = relativeLuminance(a)
    const lb = relativeLuminance(b)
    const [hi, lo] = la > lb ? [la, lb] : [lb, la]
    return (hi + 0.05) / (lo + 0.05)
}

// Resolve any CSS color to sRGB bytes by letting the browser compute it,
// then parsing whatever format it serializes back (oklch() in modern engines,
// rgb() elsewhere).
function resolveColor(css: string): Rgb | null {
    const el = document.createElement('div')
    el.style.cssText = `position:absolute;visibility:hidden;background-color:${css}`
    document.body.appendChild(el)
    const resolved = getComputedStyle(el).backgroundColor
    el.remove()
    return parseColor(resolved)
}

function pageBackground(): Rgb {
    // --background0 is the page surface behind widgets.
    return resolveColor('var(--background0, #ffffff)') ?? [255, 255, 255]
}

// Solve the lightness for a hue (in oklch) at POOL_CHROMA that yields
// `targetContrast` against `bg`. Bisection over L ∈ [0, 1].
function solveLightness(
    hueToken: string,
    bg: Rgb,
    targetContrast: number,
): string | null {
    // Resolve the theme token to its hue, then bisect lightness at a fixed
    // chroma until contrast against the page background clears the floor.
    const base = resolveColor(`var(${hueToken})`)
    if (!base) return null
    const hue = rgbToOklch(base).h
    const bgLum = relativeLuminance(bg)
    const isLightBg = bgLum > 0.5
    const okAt = (l: number) =>
        contrast(oklchToSrgb({ l, c: POOL_CHROMA, h: hue }), bg) >=
        targetContrast
    let lo = 0.05
    let hi = 0.99
    for (let i = 0; i < 32; i++) {
        const mid = (lo + hi) / 2
        // Light bg: lower L = more contrast, keep highest passing L.
        // Dark bg: higher L = more contrast, keep lowest passing L.
        if (isLightBg) {
            if (okAt(mid)) lo = mid
            else hi = mid
        } else {
            if (okAt(mid)) hi = mid
            else lo = mid
        }
    }
    const finalL = isLightBg ? lo : hi
    return `oklch(${finalL.toFixed(4)} ${POOL_CHROMA} ${hue.toFixed(4)})`
}

function isLightTheme(): boolean {
    const t = document.documentElement.getAttribute('data-webtui-theme') ?? ''
    if (DARK_EDITOR_THEME_IDS.includes(t)) return false
    if (/dark|mocha|black|nord|gruvbox-dark|vitesse-dark/.test(t)) return false
    if (/light|latte|doe|alcf|vitesse-light|gruvbox-light/.test(t)) return true
    // Unknown theme: fall back to the page background luminance.
    const bg = pageBackground()
    return relativeLuminance(bg) > 0.5
}

function buildPool(): string[] {
    if (typeof document === 'undefined') return [...LIGHT_FALLBACK]
    const bg = pageBackground()
    const solved = _hues
        .map((name) => solveLightness(`--${name}`, bg, MIN_CONTRAST))
        .filter((v): v is string => !!v)
    if (solved.length) return solved
    return isLightTheme() ? [...LIGHT_FALLBACK] : [...DARK_FALLBACK]
}

function resolvePool(explicit: string | null | undefined): string[] {
    if (explicit) {
        const p = explicit
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        if (p.length) return p
    }
    return buildPool()
}

export function initWidgetAccentShuffle(opts: ShuffleOpts = {}): void {
    const w = window as unknown as { __wAcReady?: boolean }
    if (w.__wAcReady) return
    w.__wAcReady = true

    const apply = () => {
        // Discover pools: if any widget declares data-accent-pool, use the first
        // explicit one; otherwise fall back to opts.pool or the solved default.
        const probe =
            document.querySelector<HTMLElement>('[data-accent-pool]') ??
            document.querySelector<HTMLElement>(
                opts.selectors?.[0] ?? DEFAULT_SELECTORS[0],
            )
        const pool = resolvePool(
            (probe as HTMLElement | null)?.getAttribute('data-accent-pool') ??
                (opts.pool ? opts.pool.join(',') : null),
        )
        const selectors = opts.selectors ?? [...DEFAULT_SELECTORS]

        // Collect live widget nodes in DOM order; skip opt-outs.
        const nodes: HTMLElement[] = []
        for (const sel of selectors) {
            for (const n of document.querySelectorAll<HTMLElement>(sel)) {
                if (n.getAttribute('data-random-accent') === 'false') continue
                nodes.push(n)
            }
        }
        if (!nodes.length) return

        // Exclusive assignment: shuffle a copy of the pool and deal one per node.
        // If more nodes than colors, reshuffle for the overflow (so duplicates
        // only appear after every color has been used once).
        let deck = shuffle(pool)
        let idx = 0
        const nextPick = () => {
            if (idx >= deck.length) {
                deck = shuffle(pool)
                idx = 0
            }
            return deck[idx++]
        }

        for (const node of nodes) {
            const pick = nextPick()
            const ref = pick
            node.style.setProperty('--widget-accent', ref)
            node.style.setProperty('--wbl-accent', ref)
            node.style.setProperty(
                '--wbl-border',
                `color-mix(in srgb, ${ref} 45%, var(--background2))`,
            )
        }
    }

    if (
        document.querySelector(
            (opts.selectors ?? [...DEFAULT_SELECTORS]).join(','),
        )
    )
        apply()
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', apply, { once: true })
    }
    document.addEventListener('astro:page-load', apply)
    document.addEventListener('astro:after-swap', apply)
    // Re-deal when the theme attribute flips: the solved pool depends on the
    // page background, so a light→dark swap must re-solve or the accent can
    // end up unreadable.
    new MutationObserver(() => apply()).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-webtui-theme'],
    })
}
