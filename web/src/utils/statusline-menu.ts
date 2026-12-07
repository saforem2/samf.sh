/**
 * Statusline hamburger (.vsl-menu) — opens the site's command dialog
 * (#command-dialog, mounted by Filter.astro) the same way Ctrl/Cmd+P does.
 * Shared by Doc.astro (doc pages) and the landing statusline in Intro.astro.
 */
export function initStatuslineMenu(): void {
    const button = document.querySelector<HTMLButtonElement>('.vsl-menu')
    if (!button || button.dataset.bound === 'true') return
    const dialog = document.getElementById(
        'command-dialog',
    ) as HTMLDialogElement | null
    if (!dialog) return
    button.addEventListener('click', () => {
        if (!dialog.open) dialog.showModal()
    })
    button.dataset.bound = 'true'
}
