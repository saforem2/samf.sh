import { PeleError, renderAsync as renderPele } from 'pele/lazy'
import type { TextMeasurer } from 'pele/core'

const PAN_STEP = 40
const ZOOM_STEP = 1.2
const MIN_SCALE = 0.5
const MAX_SCALE = 8

interface ViewportState {
    scale: number
    tx: number
    ty: number
}

// pele CSS variable names, shared by the expand-modal clone and the renderer.
// Values come from web/src/styles/pele.css via the cascade; this module only
// needs the names when copying computed values onto the cloned modal SVG.
const peleCssVars = [
    '--pele-bg',
    '--pele-fg',
    '--pele-fg-on-light',
    '--pele-fg-on-dark',
    '--pele-muted',
    '--pele-line',
    '--pele-surface',
    '--pele-surface-alt',
    '--pele-border',
    '--pele-accent',
    '--pele-critical',
    '--pele-error',
    '--pele-series-1',
    '--pele-series-2',
    '--pele-series-3',
    '--pele-series-4',
    '--pele-series-5',
    '--pele-series-6',
    '--pele-series-7',
    '--pele-series-8',
    '--pele-font',
    '--pele-font-mono',
    '--pele-title-weight',
    '--pele-heading-weight',
    '--pele-bold-weight',
    '--pele-radius',
] as const

const SVG_NS = 'http://www.w3.org/2000/svg'
const ALLOWED_SVG_ELEMENTS = new Set([
    'circle',
    'clippath',
    'defs',
    'desc',
    'ellipse',
    'g',
    'line',
    'marker',
    'mask',
    'path',
    'polygon',
    'polyline',
    'rect',
    'stop',
    'svg',
    'text',
    'title',
    'tspan',
])
const ALLOWED_SVG_ATTRIBUTES = new Set([
    'aria-label',
    'class',
    'clip-path',
    'cx',
    'cy',
    'd',
    'data-icon',
    'data-id',
    'dominant-baseline',
    'fill',
    'fill-opacity',
    'fill-rule',
    'font-family',
    'font-size',
    'font-style',
    'font-weight',
    'height',
    'id',
    'mask',
    'marker-end',
    'marker-mid',
    'marker-start',
    'offset',
    'opacity',
    'points',
    'preserveaspectratio',
    'r',
    'role',
    'rx',
    'ry',
    'stop-color',
    'stop-opacity',
    'stroke',
    'stroke-dasharray',
    'stroke-dashoffset',
    'stroke-linecap',
    'stroke-linejoin',
    'stroke-opacity',
    'stroke-width',
    'style',
    'text-anchor',
    'transform',
    'viewbox',
    'width',
    'x',
    'x1',
    'x2',
    'xmlns',
    'xmlns:xlink',
    'xml:space',
    'y',
    'y1',
    'y2',
])

function parseSafePeleSvg(markup: string): SVGSVGElement {
    const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml')
    const root = parsed.documentElement
    if (
        parsed.doctype ||
        root.localName.toLowerCase() === 'parsererror' ||
        root.namespaceURI !== SVG_NS ||
        root.localName.toLowerCase() !== 'svg'
    ) {
        throw new Error('Pele returned invalid SVG markup')
    }

    const elements = [root, ...Array.from(root.querySelectorAll('*'))]
    for (const element of elements) {
        const name = element.localName.toLowerCase()
        if (
            element.namespaceURI !== SVG_NS ||
            !ALLOWED_SVG_ELEMENTS.has(name)
        ) {
            element.remove()
            continue
        }

        for (const attribute of Array.from(element.attributes)) {
            const attrName = attribute.name.toLowerCase()
            const value = attribute.value.trim()
            const hasUnsafeUrl = /url\s*\(\s*['"]?(?!#)/i.test(value)
            const hasActiveCss = /javascript\s*:|expression\s*\(|@import/i.test(
                value,
            )
            if (
                !ALLOWED_SVG_ATTRIBUTES.has(attrName) ||
                ((attrName === 'href' || attrName === 'xlink:href') &&
                    !value.startsWith('#')) ||
                hasUnsafeUrl ||
                hasActiveCss
            ) {
                element.removeAttribute(attribute.name)
            }
        }
    }

    return document.importNode(root, true) as SVGSVGElement
}

// pele lays secondary text (edge labels, notes, axis ticks, legends) out
// at 0.875x and 0.75x of fontSize, with no option to change that. The site
// is a TUI with one text size, and styles/pele.css pins every label to
// --font-size, so measure every run at that one size: pele then reserves
// room for the text as it will actually be drawn. Bold/italic still count.
const STYLE_BOLD = 1
const STYLE_ITALIC = 2
function uniformSizeMeasurer(
    family: string,
    size: number,
): TextMeasurer | undefined {
    const ctx = document.createElement('canvas').getContext('2d')
    if (!ctx) return undefined
    const cache = new Map<string, number>()
    return {
        width(text, _requested, style) {
            const key = `${style}\u0000${text}`
            const hit = cache.get(key)
            if (hit !== undefined) return hit
            const italic = style & STYLE_ITALIC ? 'italic ' : ''
            const bold = style & STYLE_BOLD ? 'bold ' : ''
            ctx.font = `${italic}${bold}${size}px ${family}`
            const w = ctx.measureText(text).width
            cache.set(key, w)
            return w
        },
    }
}

function availableWidth(block: HTMLElement): number {
    return block.parentElement?.clientWidth ?? block.clientWidth
}

// Diagram sources set label colours with classDef (`color:#a6e3a1`), and
// most were picked for dark backgrounds: Catppuccin Mocha pastels that wash
// out on a light page. Keep each label's hue and chroma but move its
// OKLCH lightness away from the background until it clears WCAG AA, so the
// same source reads in every theme. Labels that already pass are untouched.
const LABEL_MIN_CONTRAST = 4.5
let colorProbe: CanvasRenderingContext2D | null | undefined
function cssToRgb(color: string): [number, number, number] | null {
    colorProbe ??= document
        .createElement('canvas')
        .getContext('2d', { willReadFrequently: true })
    if (!colorProbe || !color) return null
    colorProbe.clearRect(0, 0, 1, 1)
    colorProbe.fillStyle = '#000'
    colorProbe.fillStyle = color
    colorProbe.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = colorProbe.getImageData(0, 0, 1, 1).data
    return a === 0 ? null : [r / 255, g / 255, b / 255]
}
const toLinear = (c: number) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
const fromLinear = (c: number) =>
    c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
const luminance = ([r, g, b]: number[]) =>
    0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
const contrast = (a: number[], b: number[]) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (hi + 0.05) / (lo + 0.05)
}
function rgbToOklab([r, g, b]: number[]): number[] {
    const [lr, lg, lb] = [r, g, b].map(toLinear)
    const l = Math.cbrt(
        0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb,
    )
    const m = Math.cbrt(
        0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb,
    )
    const s = Math.cbrt(
        0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb,
    )
    return [
        0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ]
}
function oklabToRgb([L, A, B]: number[]): number[] {
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
    const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
    const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
    return [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map((c) => Math.min(1, Math.max(0, fromLinear(c))))
}
const toHex = (rgb: number[]) =>
    '#' +
    rgb
        .map((c) =>
            Math.round(c * 255)
                .toString(16)
                .padStart(2, '0'),
        )
        .join('')

// classDef colours are hard-coded hex, usually Catppuccin Mocha. Snap each
// chromatic fill and stroke to the nearest hue in the active theme's own
// palette (keeping the source alpha, so 30% tints stay tints); greys,
// black and white are left alone. Diagrams then speak the theme's colours
// in every theme, and re-render with the theme when it switches.
const PALETTE_NAMES = [
    // The accent is series 1 in charts: list it so an accent fill snaps to
    // itself, not to the nearest of pink/red (light) or yellow (dark).
    'accent',
    'red',
    'orange',
    'yellow',
    'green',
    'teal',
    'aqua',
    'blue',
    'purple',
    'pink',
]
const MIN_CHROMA = 0.04

function parseColor(value: string): { rgb: number[]; alpha: number } | null {
    const hex = value
        .trim()
        .match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i)
    if (hex) {
        let h = hex[1]
        if (h.length <= 4) h = [...h].map((c) => c + c).join('')
        const n = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255
        return { rgb: [n(0), n(2), n(4)], alpha: h.length === 8 ? n(6) : 1 }
    }
    // Inline styles read back normalised, e.g. rgba(250, 179, 135, 0.19).
    const fn = value.match(
        /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i,
    )
    if (fn) {
        const a = fn[4]
            ? fn[4].endsWith('%')
                ? parseFloat(fn[4]) / 100
                : parseFloat(fn[4])
            : 1
        return {
            rgb: [fn[1], fn[2], fn[3]].map((c) => Number(c) / 255),
            alpha: a,
        }
    }
    const rgb = cssToRgb(value)
    return rgb ? { rgb, alpha: 1 } : null
}

const hueOf = (rgb: number[]) => {
    const [, a, b] = rgbToOklab(rgb)
    return { chroma: Math.hypot(a, b), hue: Math.atan2(b, a) }
}

function themePalette(style: CSSStyleDeclaration) {
    const seen = new Set<string>()
    return PALETTE_NAMES.flatMap((name) => {
        const value = style.getPropertyValue(`--${name}`).trim()
        const rgb = value ? cssToRgb(value) : null
        if (!rgb) return []
        const hex = toHex(rgb)
        if (seen.has(hex)) return []
        seen.add(hex)
        const { chroma, hue } = hueOf(rgb)
        return chroma < MIN_CHROMA ? [] : [{ rgb, hue }]
    })
}

function snapToThemePalette(
    svg: SVGSVGElement,
    palette: ReturnType<typeof themePalette>,
) {
    if (palette.length === 0) return
    const pick = (rgb: number[], alpha: number) => {
        const { chroma, hue } = hueOf(rgb)
        if (chroma < MIN_CHROMA) return null
        const angle = (h: number) => {
            const d = Math.abs(h - hue) % (2 * Math.PI)
            return d > Math.PI ? 2 * Math.PI - d : d
        }
        const best = palette.reduce((a, b) =>
            angle(b.hue) < angle(a.hue) ? b : a,
        )
        const a =
            alpha < 1
                ? Math.round(alpha * 255)
                      .toString(16)
                      .padStart(2, '0')
                : ''
        return toHex(best.rgb) + a
    }
    // Inline styles (classDef, style, linkStyle) and literal fill/stroke
    // attributes (markers that inherit a linkStyle colour). Attributes
    // that hold var(--…) are pele's own theme hooks and stay as they are.
    for (const el of svg.querySelectorAll<SVGElement>(
        '[style*="fill"], [style*="stroke"], [fill^="#"], [stroke^="#"], [fill^="rgb"], [stroke^="rgb"]',
    )) {
        for (const prop of ['fill', 'stroke']) {
            const inline = parseColor(el.style.getPropertyValue(prop))
            if (inline) {
                const out = pick(inline.rgb, inline.alpha)
                if (out) el.style.setProperty(prop, out)
            }
            const attr = el.getAttribute(prop) ?? ''
            if (/^(#|rgb)/i.test(attr)) {
                const parsed = parseColor(attr)
                const out = parsed && pick(parsed.rgb, parsed.alpha)
                if (out) el.setAttribute(prop, out)
            }
        }
    }
}

// What a label actually sits on: its node's own fill when the node has
// one (blended over the page if translucent), else the page background.
// Without this, a label written dark for a bright box gets lightened to
// suit the dark page and ends up grey on that bright box.
function labelSurface(text: SVGElement, page: number[]): number[] {
    const shape = text
        .closest('.pele-node')
        ?.querySelector<SVGElement>('rect, polygon, path, circle, ellipse')
    const fill = shape && parseColor(shape.style.getPropertyValue('fill'))
    if (!fill) return page
    const opacity = Number.parseFloat(
        shape.style.getPropertyValue('fill-opacity') || '1',
    )
    const a = fill.alpha * (Number.isFinite(opacity) ? opacity : 1)
    return fill.rgb.map((c, i) => c * a + page[i] * (1 - a))
}

function ensureLabelContrast(svg: SVGSVGElement, background: string) {
    const page = cssToRgb(background)
    if (!page) return
    for (const text of svg.querySelectorAll<SVGElement>(
        'text[style*="fill"]',
    )) {
        const fill = text.style.getPropertyValue('fill')
        const rgb = cssToRgb(fill)
        if (!rgb) continue
        const bg = labelSurface(text, page)
        if (contrast(rgb, bg) >= LABEL_MIN_CONTRAST) continue
        const darken = luminance(bg) > 0.18
        const [L, A, B] = rgbToOklab(rgb)
        let out = rgb
        for (let step = 1; step <= 40; step++) {
            const l = darken ? L - step * 0.02 : L + step * 0.02
            if (l < 0 || l > 1) break
            out = oklabToRgb([l, A, B])
            if (contrast(out, bg) >= LABEL_MIN_CONTRAST) break
        }
        text.style.setProperty('fill', toHex(out))
    }
}

function applyTransform(svg: SVGElement, state: ViewportState) {
    svg.style.setProperty(
        'transform',
        `translate(${state.tx}px, ${state.ty}px) scale(${state.scale})`,
        'important',
    )
}

function clampScale(scale: number) {
    return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale))
}

// Width a diagram may take before pele flips it to a vertical layout: the
// prose measure (--structured-measure) on pages, the column on slides.
function svgWidth(svg: string): number {
    const m = svg.match(/<svg[^>]*?\swidth="([\d.]+)"/)
    return m ? Number.parseFloat(m[1]) : 0
}

function diagramBudget(node: HTMLElement): number {
    const own = node.clientWidth
    if (node.closest("[is-~='slide']")) return own
    const probe = document.createElement('div')
    probe.style.cssText =
        'position:absolute;visibility:hidden;width:var(--structured-measure)'
    node.append(probe)
    const measure = probe.getBoundingClientRect().width
    probe.remove()
    return measure > 0 ? Math.min(measure, own) : own
}

async function copyMermaidSource(btn: HTMLButtonElement, source: string) {
    if (!source) return
    try {
        await navigator.clipboard.writeText(source)
        btn.classList.add('mc-success')
        const originalTitle = btn.title
        btn.title = 'Copied!'
        setTimeout(() => {
            btn.classList.remove('mc-success')
            btn.title = originalTitle
        }, 1200)
    } catch (error) {
        console.error('Copy failed:', error)
    }
}

function openExpandedView(svg: SVGElement, source: string) {
    document.querySelector('.mermaid-modal')?.remove()

    const modal = document.createElement('div')
    modal.className = 'mermaid-modal'
    modal.setAttribute('role', 'dialog')
    modal.setAttribute('aria-modal', 'true')
    modal.setAttribute('aria-label', 'Expanded diagram')
    modal.tabIndex = -1

    const inner = document.createElement('div')
    inner.className = 'mermaid-modal-inner'

    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'mermaid-modal-close'
    closeBtn.setAttribute('aria-label', 'Close')
    closeBtn.title = 'Close (Esc)'
    closeBtn.textContent = '×'

    const svgClone = svg.cloneNode(true) as SVGElement
    svgClone.style.removeProperty('transform')
    svgClone.style.removeProperty('transform-origin')
    svgClone.style.removeProperty('cursor')
    svgClone.style.removeProperty('transition')
    const diagram = svg.closest<HTMLElement>('.mermaid')
    if (diagram) {
        const computedStyle = getComputedStyle(diagram)
        for (const name of peleCssVars) {
            const value = computedStyle.getPropertyValue(name).trim()
            if (value) svgClone.style.setProperty(name, value)
        }
    }
    svgClone.style.setProperty('width', '100%', 'important')
    svgClone.style.setProperty('height', '100%', 'important')
    svgClone.style.setProperty('max-width', 'none', 'important')
    svgClone.style.setProperty('max-height', 'none', 'important')

    inner.append(closeBtn, svgClone)
    modal.appendChild(inner)
    document.body.appendChild(modal)

    const previousFocus = document.activeElement as HTMLElement | null
    document.body.style.overflow = 'hidden'

    const close = () => {
        modal.remove()
        document.body.style.overflow = ''
        document.removeEventListener('keydown', onKey)
        previousFocus?.focus?.()
    }

    const onKey = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
            event.preventDefault()
            close()
        }
    }

    closeBtn.addEventListener('click', close)
    modal.addEventListener('click', (event) => {
        if (event.target === modal) close()
    })
    document.addEventListener('keydown', onKey)

    modal.focus()

    // Source is intentionally unused in the expanded view but kept for future use
    void source
}

function setupInteractiveViewport(block: HTMLElement) {
    if (block.dataset.interactive === 'true') return

    const svg = block.querySelector('svg:not(.pele-icon)')
    if (!(svg instanceof SVGElement)) return

    block.dataset.interactive = 'true'
    block.classList.add('mermaid-interactive')

    // Wrap SVG in a viewport so overflow:hidden does not collapse the block
    // when it sits inside a flex container.
    const viewport = document.createElement('div')
    viewport.className = 'mermaid-viewport'
    svg.parentNode?.insertBefore(viewport, svg)
    viewport.appendChild(svg)
    // Controls are inserted as a leading row in the viewport (see below),
    // so the SVG is pushed down instead of overlaid.

    const state: ViewportState = { scale: 1, tx: 0, ty: 0 }

    svg.style.setProperty('transform-origin', '0 0', 'important')
    svg.style.setProperty('cursor', 'grab', 'important')
    svg.style.setProperty('transition', 'transform 0.15s ease-out', 'important')

    const reset = () => {
        state.scale = 1
        state.tx = 0
        state.ty = 0
        applyTransform(svg, state)
    }

    const pan = (dx: number, dy: number) => {
        state.tx += dx
        state.ty += dy
        applyTransform(svg, state)
    }

    const zoomAt = (factor: number, originX?: number, originY?: number) => {
        const newScale = clampScale(state.scale * factor)
        if (newScale === state.scale) return

        if (originX !== undefined && originY !== undefined) {
            const rect = viewport.getBoundingClientRect()
            const cx = originX - rect.left
            const cy = originY - rect.top
            const ratio = newScale / state.scale
            state.tx = cx - (cx - state.tx) * ratio
            state.ty = cy - (cy - state.ty) * ratio
        }

        state.scale = newScale
        applyTransform(svg, state)
    }

    // Drag-to-pan
    let dragging = false
    let dragStartX = 0
    let dragStartY = 0
    let dragStartTx = 0
    let dragStartTy = 0

    const onPointerDown = (event: PointerEvent) => {
        if (event.button !== 0) return
        const target = event.target
        if (target instanceof Element && target.closest('.mermaid-controls')) {
            return
        }
        dragging = true
        dragStartX = event.clientX
        dragStartY = event.clientY
        dragStartTx = state.tx
        dragStartTy = state.ty
        svg.style.setProperty('cursor', 'grabbing', 'important')
        svg.style.setProperty('transition', 'none', 'important')
        try {
            svg.setPointerCapture(event.pointerId)
        } catch {
            /* ignore */
        }
        event.preventDefault()
    }

    const onPointerMove = (event: PointerEvent) => {
        if (!dragging) return
        state.tx = dragStartTx + (event.clientX - dragStartX)
        state.ty = dragStartTy + (event.clientY - dragStartY)
        applyTransform(svg, state)
    }

    const endDrag = (event: PointerEvent) => {
        if (!dragging) return
        dragging = false
        svg.style.setProperty('cursor', 'grab', 'important')
        svg.style.setProperty(
            'transition',
            'transform 0.15s ease-out',
            'important',
        )
        try {
            svg.releasePointerCapture(event.pointerId)
        } catch {
            /* ignore */
        }
    }

    svg.addEventListener('pointerdown', onPointerDown)
    svg.addEventListener('pointermove', onPointerMove)
    svg.addEventListener('pointerup', endDrag)
    svg.addEventListener('pointercancel', endDrag)

    // Wheel-to-zoom (only when pointer is over the block)
    block.addEventListener(
        'wheel',
        (event) => {
            if (!event.ctrlKey && !event.metaKey) return
            event.preventDefault()
            const factor = event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP
            zoomAt(factor, event.clientX, event.clientY)
        },
        { passive: false },
    )

    // Build controls
    const controls = document.createElement('div')
    controls.className = 'mermaid-controls'
    controls.setAttribute('role', 'group')
    controls.setAttribute('aria-label', 'Diagram controls')

    const makeButton = (
        label: string,
        title: string,
        onClick: () => void,
        extraClass = '',
    ) => {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = `mermaid-ctrl ${extraClass}`.trim()
        btn.setAttribute('aria-label', title)
        btn.title = title
        btn.textContent = label
        btn.addEventListener('click', (event) => {
            event.preventDefault()
            event.stopPropagation()
            onClick()
        })
        return btn
    }

    const viewControls = document.createElement('div')
    viewControls.className = 'mermaid-control-group'
    viewControls.setAttribute('role', 'group')
    viewControls.setAttribute('aria-label', 'Zoom and reset')

    const zoomOutBtn = makeButton(
        '−',
        'Zoom out',
        () => zoomAt(1 / ZOOM_STEP),
        'mc-zoom-out',
    )
    const resetBtn = makeButton('↻', 'Reset view', reset, 'mc-reset')
    const zoomInBtn = makeButton(
        '+',
        'Zoom in',
        () => zoomAt(ZOOM_STEP),
        'mc-zoom-in',
    )
    viewControls.append(zoomOutBtn, resetBtn, zoomInBtn)

    const actionControls = document.createElement('div')
    actionControls.className = 'mermaid-control-group'
    actionControls.setAttribute('role', 'group')
    actionControls.setAttribute('aria-label', 'Diagram actions')

    const expandBtn = makeButton(
        '⤢',
        'Expand diagram',
        () => openExpandedView(svg, block.dataset.mermaid ?? ''),
        'mc-expand',
    )
    const copyBtn = makeButton(
        '⧉',
        'Copy diagram source',
        () => copyMermaidSource(copyBtn, block.dataset.mermaid ?? ''),
        'mc-copy',
    )
    actionControls.append(expandBtn, copyBtn)
    controls.append(viewControls, actionControls)
    // Before the SVG in document order: a reserved strip above the diagram
    // rather than an overlay on top of it.
    viewport.insertBefore(controls, svg)

    // Keyboard support when block is focused
    block.tabIndex = block.tabIndex < 0 ? 0 : block.tabIndex
    block.addEventListener('keydown', (event) => {
        if (event.target !== block) return
        switch (event.key) {
            case 'ArrowUp':
                pan(0, PAN_STEP)
                break
            case 'ArrowDown':
                pan(0, -PAN_STEP)
                break
            case 'ArrowLeft':
                pan(PAN_STEP, 0)
                break
            case 'ArrowRight':
                pan(-PAN_STEP, 0)
                break
            case '+':
            case '=':
                zoomAt(ZOOM_STEP)
                break
            case '-':
            case '_':
                zoomAt(1 / ZOOM_STEP)
                break
            case '0':
                reset()
                break
            default:
                return
        }
        event.preventDefault()
    })
}

function stabilizeMermaidSvgLayout() {
    const mermaidSvgs = document.querySelectorAll(
        '.mermaid svg:not(.pele-icon)',
    )

    mermaidSvgs.forEach((node) => {
        if (!(node instanceof SVGElement)) return

        const viewBox = node.getAttribute('viewBox')
        if (!viewBox) return

        const [, , widthRaw, heightRaw] = viewBox
            .trim()
            .split(/\s+/)
            .map((value) => Number(value))

        if (!Number.isFinite(widthRaw) || !Number.isFinite(heightRaw)) return
        if (widthRaw <= 0 || heightRaw <= 0) return

        node.setAttribute('width', String(widthRaw))
        node.setAttribute('height', String(heightRaw))
        node.style.setProperty('display', 'block', 'important')
        // Draw at 1:1 so diagram text matches --font-size like the rest of
        // the page. The frame may widen past the prose measure to the full
        // column; only a diagram wider than the column shrinks to fit, and
        // a narrow one is never stretched up. Slides still fill their column.
        const onSlide = node.closest("[is-~='slide']") !== null
        node.style.setProperty(
            'width',
            onSlide ? '100%' : `${widthRaw}px`,
            'important',
        )
        node.style.setProperty('max-width', '100%', 'important')

        const renderedWidth =
            node.getBoundingClientRect().width ||
            node.parentElement?.getBoundingClientRect().width ||
            widthRaw
        // Default cap is half the viewport; a slide/block can raise it via
        // the --mermaid-max-height custom property (e.g. the launch diagram).
        const requestedMax = getComputedStyle(node)
            .getPropertyValue('--mermaid-max-height')
            .trim()
        const parsedMax = Number.parseFloat(requestedMax)
        const unit = requestedMax.replace(/^[0-9.]+/, '').trim()
        // On pages, a tall diagram scrolls like any other content instead
        // of shrinking its text; only slides (or an explicit cap) clamp it.
        const maxHeight =
            Number.isFinite(parsedMax) && unit.startsWith('vh')
                ? (window.innerHeight * parsedMax) / 100
                : Number.isFinite(parsedMax) && unit === 'px'
                  ? parsedMax
                  : onSlide
                    ? window.innerHeight * 0.5
                    : Infinity
        const naturalHeight = (renderedWidth * heightRaw) / widthRaw
        const resolvedHeight =
            Number.isFinite(naturalHeight) && naturalHeight > 0
                ? Math.min(naturalHeight, maxHeight)
                : heightRaw

        node.style.setProperty('height', `${resolvedHeight}px`, 'important')
        node.style.setProperty(
            'max-height',
            onSlide
                ? 'var(--mermaid-max-height, 50vh)'
                : 'var(--mermaid-max-height, none)',
            'important',
        )
        node.style.setProperty(
            'aspect-ratio',
            `${widthRaw} / ${heightRaw}`,
            'important',
        )
        node.style.setProperty('visibility', 'visible', 'important')

        // Enlarge arrowhead markers on the fork-tax diagram: its node text
        // is bumped to 1.6em for slide-distance viewing, which leaves
        // mermaid's default 8px arrowheads (SVG markerWidth/Height attrs,
        // not stylable via CSS) looking tiny. Scale them ~1.9x once here.
        if (node.closest('#fork-tax')) {
            node.querySelectorAll('marker').forEach((marker) => {
                if (marker.getAttribute('data-scaled') === '1') return
                const w = Number(marker.getAttribute('markerWidth'))
                const h = Number(marker.getAttribute('markerHeight'))
                if (Number.isFinite(w) && w > 0)
                    marker.setAttribute('markerWidth', (w * 1.9).toFixed(1))
                if (Number.isFinite(h) && h > 0)
                    marker.setAttribute('markerHeight', (h * 1.9).toFixed(1))
                marker.setAttribute('data-scaled', '1')
            })
        }

        // Timeline readability: match the blog version — keep all grid lines
        // (they anchor every milestone to the time axis) and just hide
        // duplicate year labels. Blog does this via CSS alone
        // (.grid .tick line { stroke:…; opacity:0.6 }) — no index math.
        const mermaidBlock = node.closest<HTMLElement>('.mermaid')
        if (mermaidBlock?.closest('#timeline')) {
            const seen = new Set<string>()
            for (const g of node.querySelectorAll<SVGGElement>('g.tick')) {
                const label = g.querySelector('text')?.textContent?.trim() ?? ''
                if (!label) continue
                if (seen.has(label)) {
                    const t = g.querySelector('text')
                    if (t) t.style.display = 'none'
                } else seen.add(label)
            }
        }
        if (mermaidBlock?.closest('#timeline')) {
            for (const el of node.querySelectorAll<SVGTextElement>(
                '.critText',
            )) {
                el.style.fill = '#fff'
                el.setAttribute('fill', '#fff')
            }
            // Mermaid puts .task.crit text INSIDE the bar's <g> but
            // with dark inherited fill — force all texts inside crit
            // groups to white. Use display text query too.
            for (const g of node.querySelectorAll('g.task.crit, g.crit')) {
                g.querySelectorAll('text').forEach((t) => {
                    ;(t as SVGTextElement).style.fill = '#fff'
                    t.setAttribute('fill', '#fff')
                })
            }
            // Broader: any text whose content is the problematic label
            // and sits inside a red fill — covers label-outside-text too
            node.querySelectorAll('text').forEach((t) => {
                const txt = t.textContent?.trim() ?? ''
                if (txt === 'torchtitan/ezpz') {
                    const fill =
                        (t as SVGTextElement).style.fill ||
                        t.getAttribute('fill') ||
                        ''
                    // Only override if parent has red fill
                    const parent = t.closest('g')
                    if (
                        parent?.querySelector(
                            'rect[fill=\"#ee3b24\"], rect[style*=\"ee3b24\"]',
                        ) ||
                        parent?.classList.contains('crit')
                    ) {
                        ;(t as SVGTextElement).style.fill = '#fff'
                        t.setAttribute('fill', '#fff')
                    } else if (
                        !fill ||
                        fill === 'var(--foreground0)' ||
                        fill === '#000'
                    ) {
                        // label-outside on a crit milestone — force white with shadow context
                        ;(t as SVGTextElement).style.fill = '#fff'
                        t.setAttribute('fill', '#fff')
                    }
                }
            })
        }

        const block = node.closest('.mermaid')
        if (block instanceof HTMLElement) {
            setupInteractiveViewport(block)
        }
    })
}

export function initMermaid() {
    const mermaidBlocks = Array.from(
        document.querySelectorAll<HTMLElement>('.mermaid'),
    )
    if (mermaidBlocks.length === 0) return

    let diagramSequence = 0
    const observedWidths = new WeakMap<HTMLElement, number>()
    let renderQueued = false
    let rendering = false
    let rerenderAfterCurrent = false

    const render = async () => {
        if (rendering) {
            rerenderAfterCurrent = true
            return
        }
        rendering = true
        try {
            const allNodes = Array.from(
                document.querySelectorAll<HTMLElement>('.mermaid'),
            )
            const nodes = allNodes.filter((node) => node.offsetParent !== null)
            nodes.forEach((node) => {
                const source = node.dataset.mermaid ?? node.textContent ?? ''
                if (!source.trim()) return
                node.dataset.mermaid = source
                node.dataset.interactive = 'false'
                node.classList.remove('mermaid-interactive')
                node.textContent = source
                observedWidths.set(node, availableWidth(node))
            })

            try {
                await document.fonts.ready
            } catch {
                // FontFaceSet missing or rejected — render with fallback metrics.
            }

            window.dispatchEvent(new CustomEvent('mermaid:render-start'))
            for (const node of nodes) {
                const source = node.dataset.mermaid ?? ''
                if (!source.trim()) continue
                const computedStyle = getComputedStyle(node)
                const fontSize = Number.parseFloat(computedStyle.fontSize) || 16
                try {
                    const render = (text: string) =>
                        renderPele(text, {
                            fontFamily: computedStyle.fontFamily,
                            fontFamilyMono: computedStyle.fontFamily,
                            fontSize,
                            // xychart thins out category labels that don't fit
                            // their band at the measured size, and its bands are
                            // narrow in a two-up grid: there the labels fit at
                            // --font-size but would be dropped if measured at it.
                            measurer: /^\s*xychart/.test(source)
                                ? undefined
                                : uniformSizeMeasurer(
                                      computedStyle.fontFamily,
                                      fontSize,
                                  ),
                            // Leave room for the border the interactive frame
                            // adds after render, so the SVG isn't scaled by it.
                            // On pages the budget is the prose measure, so a
                            // left-to-right flowchart wider than the text turns
                            // top-to-bottom (autoDirection) instead of shrinking.
                            maxWidth: Math.max(budget - 4, 1),
                            autoDirection: true,
                            idPrefix: `pele-${++diagramSequence}`,
                        })
                    const budget = diagramBudget(node)
                    let result = await render(source)
                    // pele's autoDirection doesn't always fire once text is
                    // measured at --font-size, so check the result: a
                    // sideways flowchart wider than the budget is drawn
                    // top-to-bottom instead of being shrunk.
                    const sideways = /^(\s*(?:flowchart|graph))\s+(?:LR|RL)\b/m
                    if (
                        sideways.test(source) &&
                        svgWidth(result.svg) > budget - 4
                    ) {
                        result = await render(source.replace(sideways, '$1 TB'))
                    }
                    // Diagram source comes from authored Markdown. Parse the
                    // renderer output as SVG XML and strip active content and
                    // non-local references before adding it to the document.
                    const svg = parseSafePeleSvg(result.svg)
                    snapToThemePalette(svg, themePalette(computedStyle))
                    ensureLabelContrast(
                        svg,
                        computedStyle
                            .getPropertyValue('--background0')
                            .trim() || computedStyle.backgroundColor,
                    )
                    node.replaceChildren(svg)
                } catch (error) {
                    const detail =
                        error instanceof PeleError
                            ? error.message
                            : error instanceof Error
                              ? error.message
                              : String(error)
                    console.error('Pele rendering failed:', detail, {
                        node,
                        error,
                    })
                    node.textContent = `Diagram could not be rendered: ${detail}`
                }
            }
            stabilizeMermaidSvgLayout()
            window.dispatchEvent(new CustomEvent('mermaid:rendered'))
        } finally {
            rendering = false
            if (rerenderAfterCurrent) {
                rerenderAfterCurrent = false
                scheduleRender()
            }
        }
    }

    const scheduleRender = () => {
        if (renderQueued) return
        renderQueued = true
        requestAnimationFrame(() => {
            renderQueued = false
            void render()
        })
    }

    // A rendered block shrink-wraps its diagram, so its own width follows
    // the render; watch the room its parent gives it instead, or every
    // render would look like a resize and trigger another.
    const resizeObserver = new ResizeObserver(() => {
        const changed = Array.from(mermaidBlocks).some((block) => {
            if (!(block instanceof HTMLElement)) return false
            const width = availableWidth(block)
            const previous = observedWidths.get(block)
            observedWidths.set(block, width)
            return previous !== undefined && Math.abs(width - previous) > 1
        })
        if (changed) scheduleRender()
    })
    new Set(
        Array.from(mermaidBlocks, (block) => block.parentElement ?? block),
    ).forEach((el) => resizeObserver.observe(el))

    void render()

    // render() skips hidden blocks, so a diagram inside a collapsed fold
    // misses theme and font changes. Opening a fold doesn't change its
    // width, so the observer above won't catch it: re-render when a
    // <details> holding a diagram opens. `toggle` doesn't bubble, hence
    // the capture listener.
    document.addEventListener(
        'toggle',
        (e) => {
            const el = e.target
            if (
                el instanceof HTMLDetailsElement &&
                el.open &&
                Array.from(mermaidBlocks).some((block) => el.contains(block))
            )
                scheduleRender()
        },
        true,
    )

    new MutationObserver(() => scheduleRender()).observe(
        document.documentElement,
        {
            attributes: true,
            attributeFilter: ['data-webtui-theme', 'data-code-font'],
        },
    )
}
