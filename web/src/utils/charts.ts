/*
 * charts.ts — shared Chart.js runtime for doc-post charts.
 *
 * Used by PostChart.astro (line/scatter charts in posts) and BarChart.astro
 * (categorical bars). Canvas can't resolve CSS custom properties, so every
 * color is resolved against a 1×1 probe canvas at build time; charts rebuild
 * when [data-webtui-theme] flips on <html>. Chart.js handles resize/DPR
 * itself (responsive + maintainAspectRatio: false).
 *
 * Payload lives in `data-chart` as JSON — no per-mount <script> tags, so the
 * MDX pipeline doesn't need to hoist anything. Unknown color names are
 * passed through verbatim (e.g. a literal '#ff0000') as a fallback.
 */
import Chart from 'chart.js/auto'
import type { Chart as ChartInstance, Plugin } from 'chart.js'

type SeriesColor = string // CSS var name without `--` (e.g. 'blue'), or any CSS color

export interface SeriesSpec {
    name: string
    color: SeriesColor
    data: (number | null)[]
    /** dash pattern in px, e.g. [5, 4] */
    dash?: number[]
    /** symmetric ± error per point (same unit as data) */
    err?: (number | null)[]
    /** marker style; default 'circle'. Set false to hide points */
    marker?: 'circle' | 'rectRot' | 'triangle' | false
    /** draw this series on the secondary (right) y axis */
    y1?: boolean
    /** fill under the line with a translucent version of `color` */
    fill?: boolean
    /** override the default 2px line width */
    borderWidth?: number
}

export interface HLine {
    y: number
    color: string
    dash?: number[]
    label?: string
}

export interface ChartPayload {
    kind: 'line' | 'bar'
    xLabel?: string
    yLabel?: string
    y1Label?: string
    /** x categories (bar kind) — for line charts x values come from `x` */
    categories?: string[]
    /** line charts: shared x values */
    x?: number[]
    xLog?: boolean
    yLog?: boolean
    y1Log?: boolean
    /** custom y ticks (value + label); replaces auto tick generation */
    yTicks?: { value: number; label: string }[]
    yMin?: number
    yMax?: number
    /** rotate x tick labels (bar charts with long category names) */
    rotate?: number
    height?: number
    series: SeriesSpec[]
    hlines?: HLine[]
    legend?: boolean
}

/* ── theme plumbing ─────────────────────────────────────────────────── */

let _probeCanvas: HTMLCanvasElement | null = null
let _probeCtx: CanvasRenderingContext2D | null = null
let _span: HTMLSpanElement | null = null

function probeCtx(): CanvasRenderingContext2D {
    if (!_probeCanvas) {
        _probeCanvas = document.createElement('canvas')
        _probeCanvas.width = 1
        _probeCanvas.height = 1
        _probeCtx = _probeCanvas.getContext('2d', { willReadFrequently: true })!
    }
    return _probeCtx!
}
function probeEl(): HTMLSpanElement {
    if (!_span) {
        _span = document.createElement('span')
        _span.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none'
        document.body.appendChild(_span)
    }
    return _span
}

/**
 * Resolve any CSS color expression to a concrete "rgb()/rgba()" string that
 * Chart.js can parse. Two steps: getComputedStyle resolves var()/color-mix
 * through the cascade, then a 1×1 canvas rasterizes the result so the output
 * is a plain rgb()/rgba() — Chart.js's color parser cannot read oklch() or
 * color(...) output.
 */
export function resolveColor(expr: string): string {
    const span = probeEl()
    span.style.color = ''
    span.style.color = expr
    const computed = getComputedStyle(span).color
    const css = computed || '#888'
    const ctx = probeCtx()
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = '#010203'
    ctx.fillStyle = css // invalid: keeps sentinel, we detect below
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
    if (r === 1 && g === 2 && b === 3 && a === 255) return css
    return a === 255
        ? `rgb(${r}, ${g}, ${b})`
        : `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`
}

const colorCache = new Map<string, string>()
export function seriesColor(name: string, alpha?: number): string {
    const key = `${name}|${alpha ?? 1}`
    let hit = colorCache.get(key)
    if (!hit) {
        const isRaw = /^(#|rgb\(|rgba\(|hsl|oklch|oklab|color\()/i.test(name)
        const expr =
            isRaw || name.startsWith('--') || name.startsWith('var(')
                ? name.startsWith('--')
                    ? `var(${name})`
                    : name
                : `var(--${name}, ${name})`
        hit =
            alpha === undefined
                ? resolveColor(expr)
                : resolveColor(
                      `color-mix(in srgb, ${expr} ${Math.round(alpha * 100)}%, transparent)`,
                  )
        colorCache.set(key, hit)
    }
    return hit
}

let _fontProbe: HTMLSpanElement | null = null
function fontFamily(): string {
    if (!_fontProbe) {
        _fontProbe = document.createElement('span')
        _fontProbe.style.cssText =
            'position:absolute;visibility:hidden;font-family:var(--font-family)'
        document.body.appendChild(_fontProbe)
    }
    return getComputedStyle(_fontProbe).fontFamily || 'monospace'
}

function axisColors() {
    return {
        tick: resolveColor('var(--foreground2)'),
        title: resolveColor('var(--foreground1)'),
        grid: resolveColor(
            'color-mix(in srgb, var(--foreground3) 30%, transparent)',
        ),
        border: resolveColor(
            'color-mix(in srgb, var(--foreground3) 60%, transparent)',
        ),
    }
}

const rebuilders = new Set<() => void>()
let themeObserverInstalled = false
function installThemeObserver() {
    if (themeObserverInstalled) return
    themeObserverInstalled = true
    const obs = new MutationObserver(() => {
        colorCache.clear()
        for (const rebuild of rebuilders) {
            try {
                rebuild()
            } catch (err) {
                console.error('chart theme rebuild failed:', err)
            }
        }
    })
    obs.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-webtui-theme'],
    })
}

/* ── error-bar plugin ───────────────────────────────────────────────── */

const errorBarsPlugin: Plugin<'line'> = {
    id: 'postErrorBars',
    afterDatasetsDraw(chart) {
        const { ctx } = chart
        for (let di = 0; di < chart.data.datasets.length; di++) {
            const ds = chart.data.datasets[
                di
            ] as (typeof chart.data.datasets)[number] & {
                err?: (number | null)[]
            }
            if (!ds.err || chart.getDatasetMeta(di).hidden) continue
            const meta = chart.getDatasetMeta(di)
            const scale = chart.scales[ds.yAxisID ?? 'y']
            const log = scale.type === 'logarithmic'
            ctx.save()
            ctx.strokeStyle = String(ds.borderColor)
            ctx.globalAlpha = 0.85
            ctx.lineWidth = 1.2
            for (let i = 0; i < ds.data.length; i++) {
                const raw = ds.data[i] as { y: number } | number | null
                const v =
                    typeof raw === 'object' && raw !== null
                        ? raw.y
                        : (raw as number | null)
                const e = ds.err[i]
                if (v == null || e == null || !Number.isFinite(e)) continue
                const el = meta.data[i] as unknown as { x: number } | undefined
                if (!el) continue
                const x = el.x
                let yLo = v - e
                if (log) yLo = Math.max(v - e, v * 0.5, 1e-12)
                const yTop = scale.getPixelForValue(v + e)
                const yBot = scale.getPixelForValue(yLo)
                ctx.beginPath()
                ctx.moveTo(x, yTop)
                ctx.lineTo(x, yBot)
                const cap = 4
                ctx.moveTo(x - cap, yTop)
                ctx.lineTo(x + cap, yTop)
                ctx.moveTo(x - cap, yBot)
                ctx.lineTo(x + cap, yBot)
                ctx.stroke()
            }
            ctx.restore()
        }
    },
}

/* ── chart construction ─────────────────────────────────────────────── */

function buildConfig(p: ChartPayload): ConstructorParameters<typeof Chart>[1] {
    const font = fontFamily()
    const { tick, title, grid, border } = axisColors()
    const xs = p.kind === 'bar' ? (p.categories ?? []) : (p.x ?? [])
    const tickSize = 12
    const titleSize = 12
    const legendSize = 12

    const seriesDatasets = p.series.map((s) => {
        const color = seriesColor(s.color)
        const base = {
            label: s.name,
            data: xs.map((x, i) => {
                const y = s.data[i]
                if (y === null || y === undefined) return null
                return p.kind === 'bar' ? y : { x: x as number, y }
            }),
        }
        if (p.kind === 'bar') {
            return {
                ...base,
                type: 'bar' as const,
                backgroundColor: seriesColor(s.color, 0.65),
                borderColor: color,
                borderWidth: 1,
            }
        }
        const marker = s.marker === undefined ? 'circle' : s.marker
        return {
            ...base,
            type: 'line' as const,
            borderColor: color,
            backgroundColor: color,
            borderDash: s.dash,
            borderWidth: s.borderWidth ?? 2,
            pointRadius:
                marker === false ? 0 : s.marker === 'rectRot' ? 4.5 : 3.5,
            pointHoverRadius: 6,
            pointStyle: marker === false ? 'circle' : marker,
            tension: 0,
            fill: s.fill ?? false,
            yAxisID: s.y1 ? 'y1' : 'y',
            err: s.err,
        }
    })

    const refDatasets = (p.hlines ?? []).map((r) => ({
        type: 'line' as const,
        __isRefLine: true,
        label: r.label ?? '',
        // span the x domain with two points (category axis: first/last category)
        data:
            p.kind === 'bar'
                ? (p.categories ?? []).map(() => r.y)
                : [
                      { x: xs[0] as number, y: r.y },
                      { x: xs[xs.length - 1] as number, y: r.y },
                  ],
        borderColor: seriesColor(r.color),
        backgroundColor: seriesColor(r.color),
        borderWidth: 1.25,
        borderDash: r.dash ?? [4, 4],
        pointRadius: 0,
        pointHoverRadius: 0,
        fill: false,
        tension: 0,
        yAxisID: 'y',
    }))

    const xScale =
        p.kind === 'bar'
            ? {
                  type: 'category' as const,
                  grid: { display: false },
                  border: { color: border },
                  ticks: {
                      color: tick,
                      font: { family: font, size: tickSize },
                      maxRotation: p.rotate ?? 0,
                      minRotation: p.rotate ?? 0,
                      autoSkip: false,
                  },
                  title: {
                      display: !!p.xLabel,
                      text: p.xLabel ?? '',
                      color: title,
                      font: {
                          family: font,
                          size: titleSize,
                          weight: 600 as const,
                      },
                  },
              }
            : {
                  type: (p.xLog ? 'logarithmic' : 'linear') as
                      | 'linear'
                      | 'logarithmic',
                  grid: { color: grid },
                  border: { color: border },
                  ticks: {
                      color: tick,
                      font: { family: font, size: tickSize },
                      precision: 0,
                      ...(p.xLog
                          ? { callback: (v: string | number) => logTick(v) }
                          : {}),
                  },
                  title: {
                      display: !!p.xLabel,
                      text: p.xLabel ?? '',
                      color: title,
                      font: {
                          family: font,
                          size: titleSize,
                          weight: 600 as const,
                      },
                  },
              }

    const logTicks = p.yLog
        ? { callback: (v: string | number) => logTick(v) }
        : {}
    const yScale = {
        position: 'left' as const,
        type: (p.yLog ? 'logarithmic' : 'linear') as 'linear' | 'logarithmic',
        min: p.yMin,
        max: p.yMax,
        beginAtZero: p.kind === 'bar' && p.yMax === undefined,
        grid: { color: grid },
        border: { color: border },
        ...(p.yTicks
            ? {
                  afterBuildTicks: (scale: {
                      ticks: { value: number }[]
                  }) => {
                      scale.ticks = p.yTicks!.map((t) => ({ value: t.value }))
                  },
              }
            : {}),
        ticks: {
            color: tick,
            font: { family: font, size: tickSize },
            ...(p.yLog ? { autoSkip: false, minor: { display: false } } : {}),
            ...logTicks,
            ...(p.yTicks
                ? {
                      autoSkip: false,
                      callback(value: number | string) {
                          const v = Number(value)
                          const hit = p.yTicks!.find(
                              (t) => Math.abs(t.value - v) < 1e-6,
                          )
                          return hit ? hit.label : ''
                      },
                  }
                : {}),
        },
        title: {
            display: !!p.yLabel,
            text: p.yLabel ?? '',
            color: title,
            font: { family: font, size: titleSize, weight: 600 as const },
        },
    }

    const scales: Record<string, unknown> = { x: xScale, y: yScale }
    if (p.y1Label !== undefined) {
        scales.y1 = {
            position: 'right' as const,
            type: (p.y1Log ? 'logarithmic' : 'linear') as
                | 'linear'
                | 'logarithmic',
            grid: { drawOnChartArea: false },
            border: { color: border },
            ticks: { color: tick, font: { family: font, size: tickSize } },
            title: {
                display: true,
                text: p.y1Label,
                color: title,
                font: { family: font, size: titleSize, weight: 600 as const },
            },
        }
    }

    // dataset indexes occupied by the hlines we appended after the series
    const refIndexes = new Set(
        (p.hlines ?? []).map((_, k) => p.series.length + k),
    )

    return {
        type: p.kind === 'bar' ? 'bar' : 'line',
        data: {
            ...(p.kind === 'bar' ? { labels: p.categories } : {}),
            datasets: [...seriesDatasets, ...refDatasets],
        },
        plugins: p.kind === 'line' ? [errorBarsPlugin] : [],
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            interaction: { mode: 'nearest', intersect: false },
            plugins: {
                legend: {
                    display: p.legend ?? p.series.length > 1,
                    position: 'top',
                    labels: {
                        color: tick,
                        usePointStyle: true,
                        padding: 14,
                        boxWidth: 10,
                        boxHeight: 10,
                        font: { family: font, size: legendSize },
                        filter: (
                            item: { datasetIndex: number },
                            data: { datasets: unknown[] },
                        ) =>
                            !(
                                data.datasets[item.datasetIndex] as {
                                    __isRefLine?: boolean
                                }
                            ).__isRefLine,
                    },
                },
                tooltip: {
                    filter: (item: { datasetIndex: number }) =>
                        !refIndexes.has(item.datasetIndex),
                    titleFont: { family: font },
                    bodyFont: { family: font },
                    callbacks: {
                        label(item) {
                            const ds = item.dataset as typeof item.dataset & {
                                err?: (number | null)[]
                            }
                            const i = item.dataIndex
                            const v = item.parsed.y
                            const e = ds.err?.[i]
                            const base = `${ds.label}: ${formatNum(v)}`
                            return e != null
                                ? `${base} ± ${formatNum(e)}`
                                : base
                        },
                    },
                },
            },
            scales,
        },
    } as ConstructorParameters<typeof Chart>[1]
}

/** Tick labels on a log axis: show only 1-, 2-, 5-per-decade nice values. */
function logTick(v: string | number): string {
    const n = typeof v === 'string' ? Number(v) : v
    if (!Number.isFinite(n) || n <= 0) return ''
    const exp = Math.floor(Math.log10(n) + 1e-9)
    const m = n / 10 ** exp
    const nice = [1, 2, 5].find((k) => Math.abs(m - k) < 1e-6)
    if (nice === undefined) return ''
    const shown = nice * 10 ** exp
    // trim trailing zeros: 0.01000 -> "0.01", 1000 -> "1000"
    return String(Number(shown.toPrecision(10)))
}

function formatNum(v: number): string {
    if (!Number.isFinite(v)) return String(v)
    const abs = Math.abs(v)
    if (abs !== 0 && (abs < 1e-2 || abs >= 1e5)) return v.toExponential(2)
    if (abs >= 100) return v.toFixed(1)
    if (abs >= 1) return v.toFixed(2)
    return v.toPrecision(3)
}

function initOne(mount: HTMLElement) {
    if (mount.dataset.chartMounted === '1') return
    const raw = mount.dataset.chart
    if (!raw) return
    mount.dataset.chartMounted = '1'
    let payload: ChartPayload
    try {
        payload = JSON.parse(raw) as ChartPayload
    } catch (err) {
        console.error('post-charts: bad JSON payload', err)
        return
    }
    const canvas = document.createElement('canvas')
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', mount.dataset.label || 'chart')
    mount.replaceChildren(canvas)

    let chart: ChartInstance | null = null
    const build = () => {
        if (chart) {
            chart.destroy()
            chart = null
        }
        try {
            chart = new Chart(canvas, buildConfig(payload))
        } catch (err) {
            console.error('post-charts: build failed', err)
        }
    }
    build()
    rebuilders.add(build)
    installThemeObserver()
}

export function mountPostCharts(root: ParentNode = document) {
    for (const mount of root.querySelectorAll<HTMLElement>('.chart-mount')) {
        initOne(mount)
    }
}
mountPostCharts()
