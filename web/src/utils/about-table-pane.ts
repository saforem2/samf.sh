import { vimFocusElement } from '@/utils/vim'

const rowLinkSelector =
    'a[href]:not([href=""], [data-footnote-ref], .footnote-popover a)'

// The page-level j/k walk's stops (Doc.astro's mainItemQuery).
const pageWalkSelector = '#main-content :is([tabindex="0"], a[href], summary)'

const isWalkable = (el: HTMLElement) => {
    if (el.hidden || !el.getClientRects().length) return false
    const closed = el.closest('details:not([open])')
    return !closed || el.closest('summary')?.parentElement === closed
}

// j past the last row / k before the first: hand focus to the page walk's
// next stop outside the pane, so the pane is not a trap.
const leavePane = (pane: HTMLElement, direction: 1 | -1) => {
    const outside = Array.from(
        document.querySelectorAll<HTMLElement>(pageWalkSelector),
    ).filter((el) => !pane.contains(el) && isWalkable(el))
    const after = (el: HTMLElement) =>
        Boolean(
            pane.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING,
        )
    const next =
        direction === 1
            ? outside.find(after)
            : outside.filter((el) => !after(el)).at(-1)
    if (next) vimFocusElement(next)
    return Boolean(next)
}

const normalize = (text: string) =>
    text.trim().replace(/\s+/g, ' ').toLowerCase()

function setupAboutTablePane(pane: HTMLElement) {
    const scroll = pane.querySelector<HTMLElement>('[data-pane-scroll]')
    const table = scroll?.querySelector('table')
    const head = table?.tHead
    const body = table?.tBodies[0]
    const title = pane.querySelector<HTMLElement>('[data-pane-title]')
    const keys = pane.querySelector<HTMLElement>('[data-pane-keys]')
    const count = pane.querySelector<HTMLElement>('[data-pane-count]')
    const filterButton = pane.querySelector<HTMLButtonElement>(
        '[data-pane-filter-button]',
    )
    const filter = pane.querySelector<HTMLElement>('[data-pane-filter]')
    const query = pane.querySelector<HTMLInputElement>('[data-pane-query]')
    const closeButton = pane.querySelector<HTMLButtonElement>(
        '[data-pane-close-filter]',
    )
    const empty = pane.querySelector<HTMLElement>('[data-pane-empty]')
    const foot = pane.querySelector<HTMLElement>('[data-pane-foot]')
    const position = pane.querySelector<HTMLElement>('[data-pane-position]')
    const scrollHint = pane.querySelector<HTMLElement>(
        '[data-pane-scroll-hint]',
    )
    const results = pane.querySelector<HTMLElement>('[data-pane-results]')
    const linksButton = pane.querySelector<HTMLButtonElement>(
        '[data-pane-row-links-button]',
    )
    const linksList = pane.querySelector<HTMLElement>('[data-pane-row-links]')
    if (
        !scroll ||
        !table ||
        !head ||
        !body ||
        !title ||
        !keys ||
        !count ||
        !filterButton ||
        !filter ||
        !query ||
        !closeButton ||
        !empty ||
        !foot ||
        !position ||
        !scrollHint ||
        !results ||
        !linksButton ||
        !linksList
    )
        return

    const isWork = pane.dataset.aboutTablePane === 'work'
    let rows: { row: HTMLTableRowElement; search: string }[]
    let visible: HTMLTableRowElement[] = []
    let cursor: HTMLTableRowElement | null = null
    let filterOpener: HTMLElement = filterButton
    let frame = 0

    table.setAttribute('aria-labelledby', title.id)
    scroll.setAttribute('aria-describedby', keys.id)
    keys.hidden = false
    filterButton.hidden = false
    foot.hidden = false

    const rowFor = (target: Element) => {
        const row = target.closest('tr')
        return row?.parentElement === body && !row.hidden ? row : null
    }

    const primaryLink = (row: HTMLTableRowElement) =>
        isWork
            ? row.cells[1]?.querySelector<HTMLAnchorElement>(rowLinkSelector)
            : row.querySelector<HTMLAnchorElement>('a[data-pane-primary][href]')

    const closeRowLinks = () => {
        linksList.hidden = true
        linksButton.setAttribute('aria-expanded', 'false')
    }

    const setCursor = (row: HTMLTableRowElement | null) => {
        if (row === cursor) return
        cursor?.removeAttribute('data-pane-cursor')
        cursor = row
        row?.setAttribute('data-pane-cursor', '')
        closeRowLinks()
        linksButton.hidden =
            !row || row.querySelectorAll(rowLinkSelector).length < 2
        if (!row || linksButton.hidden) return
        const label =
            primaryLink(row)?.textContent?.trim() ||
            row.cells[1]?.textContent?.trim()
        linksButton.setAttribute('aria-label', `Open links in row: ${label}`)
    }

    const visibleBounds = () => {
        const top = scroll.getBoundingClientRect().top + scroll.clientTop
        return {
            top: top + head.offsetHeight,
            bottom: top + scroll.clientHeight,
        }
    }

    const isInView = (row: HTMLTableRowElement) => {
        const { top, bottom } = visibleBounds()
        const rect = row.getBoundingClientRect()
        return rect.bottom > top + 1 && rect.top < bottom
    }

    const scrolledIndex = () => {
        if (visible.length === 0) return -1
        if (scroll.scrollTop < 1) return 0
        if (scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 1) {
            return visible.length - 1
        }
        const { top } = visibleBounds()
        // First row not covered by the sticky header. Rows are in document order.
        let start = 0
        let end = visible.length - 1
        while (start < end) {
            const middle = (start + end) >>> 1
            if (visible[middle].getBoundingClientRect().bottom > top + 1)
                end = middle
            else start = middle + 1
        }
        return start
    }

    const currentIndex = () =>
        cursor && isInView(cursor) ? visible.indexOf(cursor) : scrolledIndex()

    const updatePosition = () => {
        if (frame) cancelAnimationFrame(frame)
        frame = 0
        const overflows = scroll.scrollWidth > scroll.clientWidth + 1
        // Edge cues used by the shared .can-scroll-* rules: right edge fade,
        // left-edge shadow once scrolled past the pinned column.
        scroll.classList.toggle('has-horizontal-overflow', overflows)
        scroll.classList.toggle(
            'can-scroll-start',
            overflows && scroll.scrollLeft > 1,
        )
        scroll.classList.toggle(
            'can-scroll-end',
            overflows &&
                scroll.scrollLeft < scroll.scrollWidth - scroll.clientWidth - 1,
        )
        scrollHint.hidden = !overflows
        const text = `${currentIndex() + 1}/${visible.length}`
        if (position.textContent !== text) position.textContent = text
    }

    const queuePosition = () => {
        if (!frame) frame = requestAnimationFrame(updatePosition)
    }

    const revealRow = (row: HTMLTableRowElement) => {
        const { top, bottom } = visibleBounds()
        const rect = row.getBoundingClientRect()
        if (rect.top < top || rect.height > bottom - top) {
            scroll.scrollTop += rect.top - top
        } else if (rect.bottom > bottom) {
            scroll.scrollTop += rect.bottom - bottom
        }
    }

    const focusRow = (row: HTMLTableRowElement) => {
        // Only the inner pane should scroll when moving with j/k.
        row.focus({ preventScroll: true })
        revealRow(row)
        // Synchronous: the position should never trail the cursor.
        updatePosition()
    }

    const filterRows = () => {
        const words = normalize(query.value).split(' ').filter(Boolean)
        const next: HTMLTableRowElement[] = []
        for (const { row, search } of rows) {
            row.hidden = !words.every((word) => search.includes(word))
            if (!row.hidden) next.push(row)
        }
        visible = next
        setCursor(null)
        scroll.scrollTop = 0
        count.textContent = `(${rows.length})`
        empty.hidden = words.length === 0 || visible.length > 0
        results.textContent = filter.hidden
            ? ''
            : empty.hidden
              ? `${visible.length} of ${rows.length} rows match.`
              : 'No rows match this filter.'
        updatePosition()
    }

    const collectRows = () => {
        rows = Array.from(body.rows, (row) => {
            row.tabIndex = -1
            const text = Array.from(row.cells, (cell) => cell.textContent).join(
                ' ',
            )
            return { row, search: normalize(text) }
        })
        filterRows()
    }

    const openFilter = (opener: HTMLElement) => {
        if (filter.hidden) {
            filterOpener = opener
            filter.hidden = false
            filterButton.setAttribute('aria-expanded', 'true')
        }
        query.focus()
        query.select()
    }

    const closeFilter = () => {
        filter.hidden = true
        filterButton.setAttribute('aria-expanded', 'false')
        query.value = ''
        filterRows()
        const opener = filterOpener.isConnected ? filterOpener : scroll
        opener.focus()
        const row = rowFor(opener)
        if (row) revealRow(row)
        updatePosition()
    }

    filterButton.addEventListener('click', () => {
        if (filter.hidden) openFilter(filterButton)
        else closeFilter()
    })
    closeButton.addEventListener('click', closeFilter)
    query.addEventListener('input', filterRows)

    linksButton.addEventListener('click', () => {
        if (!linksList.hidden) {
            closeRowLinks()
            return
        }
        if (!cursor) return
        const items = Array.from(
            cursor.querySelectorAll<HTMLAnchorElement>(rowLinkSelector),
            (source) => {
                const item = document.createElement('li')
                const link = document.createElement('a')
                link.href = source.href
                link.target = source.target
                link.rel = source.rel
                link.textContent =
                    source.getAttribute('aria-label') || source.textContent
                item.append(link)
                return item
            },
        )
        linksList.replaceChildren(...items)
        linksList.hidden = false
        linksButton.setAttribute('aria-expanded', 'true')
    })

    pane.addEventListener('focusin', (event) => {
        if (!(event.target instanceof HTMLElement)) return
        if (event.target === scroll) {
            setCursor(visible[scrolledIndex()] ?? null)
        } else {
            const row = rowFor(event.target)
            if (row) setCursor(row)
        }
        queuePosition()
    })
    pane.addEventListener('focusout', (event) => {
        const next = event.relatedTarget
        if (next instanceof Node && pane.contains(next)) return
        setCursor(null)
        queuePosition()
    })

    pane.addEventListener('keydown', (event) => {
        const { key, target } = event
        if (!(target instanceof HTMLElement) || event.defaultPrevented) return
        const isStep = key === 'j' || key === 'k'
        if (
            event.isComposing ||
            event.ctrlKey ||
            event.altKey ||
            event.metaKey ||
            event.shiftKey
        ) {
            if (isStep) event.stopPropagation()
            return
        }

        const consume = () => {
            event.preventDefault()
            // The sitewide search also handles `/` and does not check defaultPrevented.
            event.stopPropagation()
        }

        if (target === query) {
            if (key === 'Escape') {
                consume()
                closeFilter()
            } else if (key === 'Enter' && visible[0]) {
                consume()
                focusRow(visible[0])
            }
            return
        }
        if (
            key === 'Escape' &&
            !linksList.hidden &&
            (target === linksButton || linksList.contains(target))
        ) {
            consume()
            linksButton.focus()
            closeRowLinks()
            return
        }

        // `/` opens the filter from anywhere in the pane (sort buttons,
        // footnote refs, the filter toggle) except text-entry controls.
        if (
            key === '/' &&
            !target.matches('input, textarea, select, [contenteditable]')
        ) {
            consume()
            openFilter(target)
            return
        }

        const row = rowFor(target)
        // A row anchor keeps its own Enter (including footnote/secondary links).
        // Sort buttons, disclosure controls and text inputs own their keys.
        const rowTarget = target === row
        const rowLink =
            row && target.matches(rowLinkSelector) && !target.closest('summary')
        if (target !== scroll && !rowTarget && !rowLink) {
            if (isStep) event.stopPropagation()
            return
        }

        if (isStep) {
            consume()
            const step = key === 'j' ? 1 : -1
            if (!visible.length) {
                leavePane(pane, step)
                return
            }
            const index = currentIndex()
            if (index === -1) return
            // From the pane itself (just arrived via the page walk), j/k
            // enter it on the top row in view.
            if (target === scroll) {
                focusRow(visible[index])
                return
            }
            // On a row at the edge, step out of the pane.
            const nextIndex = index + step
            if (nextIndex < 0 || nextIndex >= visible.length) {
                leavePane(pane, step)
                return
            }
            focusRow(visible[nextIndex])
        } else if (key === 'Enter' && !rowLink) {
            consume()
            const current = row ?? visible[currentIndex()]
            if (current) primaryLink(current)?.click()
        } else if (key === 'Escape') {
            consume()
            if (!filter.hidden) closeFilter()
            // Step out one level: row/link -> pane, pane -> page. Leaving focus
            // on the pane (rather than <body>) keeps the site's j/k walk where
            // the reader was instead of restarting at the top of the page.
            else if (target !== scroll) scroll.focus({ preventScroll: true })
            else scroll.blur()
        }
    })

    // Projects replace their tbody's rows both after loading and after re-sorting.
    if (pane.dataset.aboutTablePane === 'projects') {
        const observer = new MutationObserver(collectRows)
        observer.observe(body, { childList: true })
    }
    const resize = new ResizeObserver(() => {
        scroll.style.setProperty('--pane-column-head', `${head.offsetHeight}px`)
        queuePosition()
    })
    resize.observe(scroll)
    resize.observe(head)
    scroll.addEventListener('scroll', queuePosition, { passive: true })
    collectRows()
}

for (const pane of document.querySelectorAll<HTMLElement>(
    '[data-about-table-pane]',
)) {
    setupAboutTablePane(pane)
}
