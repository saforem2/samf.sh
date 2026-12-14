// Site themes generated from shiki's bundled editor themes (GitHub, Ayu,
// Dracula, One, Material). The list is written by
// scripts/gen-editor-themes.mjs alongside their CSS, so menus and the
// light/dark checks can't drift from what the stylesheet defines.
import editorThemes from '@/data/editor-themes.json'

export type EditorTheme = {
    id: string
    label: string
    family: string
    dark: boolean
}

export const EDITOR_THEMES: EditorTheme[] = editorThemes

// Dark editor themes whose names don't say so (dracula, material).
export const DARK_EDITOR_THEME_IDS: string[] = EDITOR_THEMES.filter(
    (t) => t.dark,
).map((t) => t.id)

export const isDarkThemeName = (name: string | null | undefined): boolean =>
    /dark|mocha|alcf/i.test(name ?? '') ||
    DARK_EDITOR_THEME_IDS.includes(name ?? '')

export type ThemeGroup = { label: string; options: [string, string][] }

// Every theme the pickers offer, grouped by family. Light before dark
// within a family. The flat THEME_OPTIONS below is derived from this, so the
// command window's dropdown, the theme dialog and the slide help dialog all
// list the same themes in the same order.
const family = (name: string): [string, string][] =>
    EDITOR_THEMES.filter((t) => t.family === name)
        .sort((a, b) => Number(a.dark) - Number(b.dark))
        .map((t) => [t.id, t.label])

const EDITOR_FAMILIES = [...new Set(EDITOR_THEMES.map((t) => t.family))]

export const THEME_GROUPS: ThemeGroup[] = [
    { label: 'System', options: [['auto', 'Auto (system)']] },
    {
        label: 'samf.sh',
        options: [
            ['custom-light', 'Light'],
            ['custom-dark', 'Dark'],
        ],
    },
    {
        label: 'Catppuccin',
        options: [
            ['catppuccin-latte', 'Catppuccin Latte'],
            ['catppuccin', 'Catppuccin Mocha'],
        ],
    },
    ...EDITOR_FAMILIES.map((name) => ({ label: name, options: family(name) })),
    {
        label: 'Work',
        options: [
            ['doe', 'DOE'],
            ['alcf', 'ALCF'],
        ],
    },
]

export const THEME_OPTIONS: Record<string, string> = Object.fromEntries(
    THEME_GROUPS.flatMap((g) => g.options),
)

// Deck templates: offered in the slide help dialog, not on normal pages.
export const SLIDE_ONLY_THEMES = ['doe', 'alcf']

// Every theme pickable on a normal page (no 'auto', no deck templates),
// with its appearance, for the Light / Dark card grids. Order follows
// THEME_GROUPS.
const DARK_SITE_THEMES = ['custom-dark', 'catppuccin']
export const THEME_LIST: { id: string; label: string; dark: boolean }[] =
    THEME_GROUPS.flatMap((g) => g.options)
        .filter(([id]) => id !== 'auto' && !SLIDE_ONLY_THEMES.includes(id))
        .map(([id, label]) => ({
            id,
            label,
            dark:
                DARK_SITE_THEMES.includes(id) ||
                DARK_EDITOR_THEME_IDS.includes(id),
        }))
