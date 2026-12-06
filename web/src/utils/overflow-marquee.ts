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

function measure(el: HTMLElement): void {
    const inner = el.querySelector<HTMLElement>(':scope > .clip-inner')
    if (!inner) return

    const dx = inner.offsetWidth - el.clientWidth
    if (dx > 1) {
        // ~30px per second of travel — slow enough to read while it moves,
        // a smidge quicker than a crawl.
        const ms = Math.min(5000, Math.max(1200, Math.round((dx / 30) * 1000)))
        el.style.setProperty('--clip-dx', `${-Math.ceil(dx)}px`)
        el.style.setProperty('--clip-duration', `${ms}ms`)
        el.classList.add('is-clippable')
    } else {
        el.classList.remove('is-clippable')
        el.style.removeProperty('--clip-dx')
        el.style.removeProperty('--clip-duration')
    }
}

export function initOverflowMarquee(root: ParentNode = document): void {
    const targets = root.querySelectorAll<HTMLElement>(SELECTOR)
    for (const el of targets) {
        el.addEventListener('pointerenter', () => measure(el), {
            passive: true,
        })
        el.addEventListener('focusin', () => measure(el))
        // Cheap up-front pass so `is-clippable` reflects steady state before
        // the first hover (e.g. for tests / debugging).
        measure(el)
    }
    // Fonts landing late changes widths; re-measure once they settle.
    if (document.fonts?.ready) {
        document.fonts.ready.then(() => {
            for (const el of targets) measure(el)
        })
    }
}
