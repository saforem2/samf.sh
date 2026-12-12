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
