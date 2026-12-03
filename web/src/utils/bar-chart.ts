/*
 * bar-chart.ts — client-side runtime for BarChart.astro.
 *
 * Same pattern as scaling-chart.ts: no top-level uPlot import, one shared
 * theme observer + resize listener for every mounted chart, colors resolved
 * from live CSS custom properties so the chart follows the active theme.
 */
import 'uplot/dist/uPlot.min.css'
import type UPlot from 'uplot'

type Payload = {
    id: string
    title?: string
    yLabel?: string
    xLabel?: string
    categories: string[]
    series: { name: string; color: string; data: number[] }[]
    refs: { name: string; color: string; dash?: number[]; data: number[] }[]
    yMax?: number
    rotate: number
    height: number
}

let _probe: HTMLSpanElement | null = null
function getProbe(): HTMLSpanElement {
    if (_probe) return _probe
    _probe = document.createElement('span')
    _probe.style.cssText = 'position:absolute;visibility:hidden;'
    document.body.appendChild(_probe)
    return _probe
}
function cssColor(varName: string, fallback = '#888'): string {
    const probe = getProbe()
    probe.style.color = `var(--${varName}, ${fallback})`
    return getComputedStyle(probe).color
}
function cssColorExpr(expr: string): string {
    const probe = getProbe()
    probe.style.color = expr
    return getComputedStyle(probe).color
}
function bodyFontFamily(): string {
    const probe = getProbe()
    probe.style.fontFamily = ''
    probe.style.fontFamily = 'var(--font-family)'
    return getComputedStyle(probe).fontFamily || 'monospace'
}
function fontStr(sizeEm: number, bold = false): string {
    const bodyPx = parseFloat(getComputedStyle(document.body).fontSize) || 16
    const px = Math.round(sizeEm * bodyPx)
    return `${bold ? 'bold ' : ''}${px}px ${bodyFontFamily()}`
}

const themeRebuilders = new Set<() => void>()
let _themeObserverInstalled = false
function installThemeObserver() {
    if (_themeObserverInstalled) return
    _themeObserverInstalled = true
    new MutationObserver(() => {
        for (const rebuild of themeRebuilders) rebuild()
    }).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-webtui-theme'],
    })
}

const resizeHandlers = new Set<() => void>()
let _resizeListenerInstalled = false
let _resizeRaf: number | null = null
function installResizeListener() {
    if (_resizeListenerInstalled) return
    _resizeListenerInstalled = true
    window.addEventListener('resize', () => {
        if (_resizeRaf) cancelAnimationFrame(_resizeRaf)
        _resizeRaf = requestAnimationFrame(() => {
            for (const fn of resizeHandlers) fn()
        })
    })
}

function initBarChart(
    uPlot: typeof UPlot,
    mount: HTMLElement,
    payload: Payload,
) {
    let chart: UPlot | null = null

    function build() {
        if (chart) chart.destroy()

        const fg2 = cssColor('foreground2', '#888')
        const fg3 = cssColor('foreground3', '#bbb')
        const gridColor = cssColorExpr(
            'oklch(from var(--foreground3, #bbb) l c h / 0.15)',
        )

        const n = payload.categories.length
        const x = Array.from({ length: n }, (_, i) => i + 0.5)
        const allSeries = [...payload.series, ...payload.refs]
        const data = [x, ...allSeries.map((s) => s.data)] as UPlot.AlignedData

        const opts: UPlot.Options = {
            width: mount.clientWidth || 600,
            height: payload.height,
            scales: {
                x: {
                    time: false,
                    range: () => [0, n],
                },
                y: payload.yMax ? { range: [0, payload.yMax] } : {},
            },
            axes: [
                {
                    label: payload.xLabel,
                    labelSize: payload.xLabel ? 28 : 0,
                    labelFont: fontStr(0.85, true),
                    stroke: fg2,
                    grid: { stroke: gridColor, width: 1 },
                    ticks: { stroke: gridColor, width: 1 },
                    font: fontStr(0.78),
                    size: payload.rotate ? 56 : 34,
                    rotate: payload.rotate || undefined,
                    values: (_u, splits) =>
                        splits.map((v) => {
                            const i = Math.floor(v)
                            return i >= 0 && i < n && v - i === 0.5
                                ? payload.categories[i]
                                : ''
                        }),
                },
                {
                    label: payload.yLabel,
                    labelSize: payload.yLabel ? 32 : 0,
                    labelFont: fontStr(0.85, true),
                    stroke: fg2,
                    grid: { stroke: gridColor, width: 1 },
                    ticks: { stroke: gridColor, width: 1 },
                    font: fontStr(0.78),
                    size: 52,
                },
            ],
            series: [
                { label: payload.xLabel || 'x' },
                ...payload.series.map((s) => ({
                    label: s.name,
                    stroke: cssColor(s.color),
                    fill: cssColorExpr(
                        `oklch(from var(--${s.color}, ${cssColor(s.color)}) l c h / 0.65)`,
                    ),
                    width: 1,
                    paths: uPlot.paths.bars?.({ size: [0.7, 80, 8] }),
                    points: { show: false },
                })),
                ...payload.refs.map((r) => ({
                    label: r.name,
                    stroke: cssColor(r.color, fg3),
                    width: 1,
                    dash: r.dash ?? [4, 4],
                    paths: uPlot.paths.linear
                        ? uPlot.paths.linear()
                        : undefined,
                    points: { show: false },
                })),
            ],
            legend: {
                show: payload.series.length > 1 || payload.refs.length > 0,
            },
            cursor: {
                drag: { x: false, y: false },
                points: { show: false },
            },
        }

        chart = new uPlot(opts, data, mount)
    }

    build()

    resizeHandlers.add(() => {
        if (chart)
            chart.setSize({ width: mount.clientWidth, height: payload.height })
    })
    themeRebuilders.add(build)
    installResizeListener()
    installThemeObserver()
}

;(async () => {
    const mounts = Array.from(
        document.querySelectorAll<HTMLElement>('.bar-chart-mount'),
    )
    if (mounts.length === 0) return
    const mod = await import('uplot')
    const uPlot = mod.default
    for (const mount of mounts) {
        const raw = mount.dataset.barChartPayload
        if (!raw) continue
        try {
            initBarChart(uPlot, mount, JSON.parse(raw) as Payload)
        } catch (err) {
            console.error('BarChart init failed:', err)
        }
    }
})()
