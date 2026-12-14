// Client-side theme switching shared by the pickers (the command window's
// dropdown, the theme dialog's buttons, the sidebar). The DOM gets the
// resolved theme so CSS selectors match; storage keeps the literal choice,
// 'auto' included, so the pickers can show it and follow OS flips.
export const THEME_STORAGE_KEY = 'webtui-theme'

const prefersDark = () =>
    window.matchMedia('(prefers-color-scheme: dark)').matches

export const resolveTheme = (theme: string): string =>
    theme === 'auto' ? (prefersDark() ? 'custom-dark' : 'custom-light') : theme

/** Mark every picker control (buttons and selects) with the current choice. */
export function markThemeControls(theme: string) {
    document
        .querySelectorAll<HTMLElement>('[data-theme-option]')
        .forEach((button) => {
            const isActive = button.getAttribute('data-theme-option') === theme
            button.setAttribute('aria-selected', String(isActive))
            button.setAttribute('variant-', 'background1')
            button.setAttribute('data-active', String(isActive))
        })
    document
        .querySelectorAll<HTMLSelectElement>('[data-theme-select]')
        .forEach((select) => {
            if (select.value !== theme) select.value = theme
        })
    // ui/Dropdown pickers hold their value in data-value. Only write on a
    // change: their observers call applyTheme, so an unconditional write
    // would loop.
    document
        .querySelectorAll<HTMLElement>('[data-theme-dropdown="true"]')
        .forEach((dropdown) => {
            if (dropdown.getAttribute('data-value') !== theme) {
                dropdown.setAttribute('data-value', theme)
            }
        })
}

export const storedTheme = (): string | null =>
    localStorage.getItem(THEME_STORAGE_KEY)

/**
 * Apply the stored choice (or mark 'auto' when there is none) and keep
 * following the OS preference while the choice is 'auto'. `pinned` lets a
 * page opt out of following (slide decks with a fixed theme). Idempotent:
 * every picker calls it, the listener is added once.
 */
let following = false
export function initTheme(pinned: () => boolean = () => false) {
    const stored = storedTheme()
    if (stored) applyTheme(stored)
    else markThemeControls('auto')
    if (following) return
    following = true
    window
        .matchMedia('(prefers-color-scheme: dark)')
        .addEventListener('change', () => {
            if (storedTheme() === 'auto' && !pinned()) applyTheme('auto')
        })
}

/** Wire every [data-theme-dropdown] (ui/Dropdown) to applyTheme. */
export function watchThemeDropdowns() {
    document
        .querySelectorAll<HTMLElement>('[data-theme-dropdown="true"]')
        .forEach((dropdown) => {
            new MutationObserver(() => {
                const value = dropdown.getAttribute('data-value')
                if (value && value !== storedTheme()) applyTheme(value)
            }).observe(dropdown, {
                attributes: true,
                attributeFilter: ['data-value'],
            })
        })
}

export function applyTheme(theme: string) {
    const root = document.documentElement
    const resolved = resolveTheme(theme)
    if (root.getAttribute('data-webtui-theme') !== resolved) {
        root.setAttribute('data-webtui-theme', resolved)
    }
    markThemeControls(theme)
    localStorage.setItem(THEME_STORAGE_KEY, theme)
}
