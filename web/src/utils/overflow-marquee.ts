// Hover/focus marquee for single-line text that clips with an ellipsis.
//
// Markup convention:
//   <span class="clip" data-clip><span class="clip-inner">long text…</span></span>
//
// The container keeps `overflow: hidden; text-overflow: ellipsis`. On hover
// (or keyboard focus inside), the inner span translates left by exactly the
// overflow distance so the clipped tail becomes readable. Measurement happens
// lazily on pointerenter/focusin (not on load) so late font swaps and
// container resizes can't leave a stale travel distance.

const SELECTOR = '[data-clip]'

// Read all widths first, then write. Interleaving offsetWidth reads with
// style writes forces a synchronous layout per element; batching keeps the
// up-front pass to a single layout pass for every clipped element on the
// page.
function measureAll(targets: HTMLElement[]): void {
    const measured = targets.map((el) => {
        const inner = el.querySelector<HTMLElement>(':scope > .clip-inner')
        return inner ? { el, dx: inner.offsetWidth - el.clientWidth } : null
    })
    for (const m of measured) {
        if (!m) continue
        if (m.dx > 1) {
            // ~30px per second of travel — slow enough to read while it moves,
            // a smidge quicker than a crawl.
            const ms = Math.min(
                5000,
                Math.max(1200, Math.round((m.dx / 30) * 1000)),
            )
            m.el.style.setProperty('--clip-dx', `${-Math.ceil(m.dx)}px`)
            m.el.style.setProperty('--clip-duration', `${ms}ms`)
            m.el.classList.add('is-clippable')
        } else {
            m.el.classList.remove('is-clippable')
            m.el.style.removeProperty('--clip-dx')
            m.el.style.removeProperty('--clip-duration')
        }
    }
}

function measure(el: HTMLElement): void {
    measureAll([el])
}

export function initOverflowMarquee(root: ParentNode = document): void {
    const targets = [...root.querySelectorAll<HTMLElement>(SELECTOR)]
    for (const el of targets) {
        el.addEventListener('pointerenter', () => measure(el), {
            passive: true,
        })
        el.addEventListener('focusin', () => measure(el))
    }
    // One batched pass up front so `is-clippable` reflects steady state
    // before the first hover. Deferred to idle time: the reads
    // (offsetWidth/clientWidth) force a synchronous layout, so running
    // them during hydration blocks the main thread on the critical path.
    // Font swaps change widths, so re-measure once they settle — also
    // batched rather than one forced layout per element.
    const scheduleIdle = (cb: () => void) => {
        if (typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(() => cb(), { timeout: 500 })
        } else {
            window.setTimeout(cb, 150)
        }
    }
    scheduleIdle(() => measureAll(targets))
    if (document.fonts?.ready) {
        document.fonts.ready.then(() => measureAll(targets))
    }
}
