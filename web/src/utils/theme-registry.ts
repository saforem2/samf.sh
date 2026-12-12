// Site themes generated from shiki's bundled editor themes (GitHub, Ayu,
// Dracula, One, Material). The list is written by
// scripts/gen-editor-themes.mjs alongside their CSS, so menus and the
// light/dark checks can't drift from what the stylesheet defines.
import editorThemes from '@/data/editor-themes.json'

export type EditorTheme = { id: string; label: string; dark: boolean }

export const EDITOR_THEMES: EditorTheme[] = editorThemes

export const EDITOR_THEME_OPTIONS: Record<string, string> = Object.fromEntries(
    EDITOR_THEMES.map((t) => [t.id, t.label]),
)

// Dark editor themes whose names don't say so (dracula, material).
export const DARK_EDITOR_THEME_IDS: string[] = EDITOR_THEMES.filter(
    (t) => t.dark,
).map((t) => t.id)

export const isDarkThemeName = (name: string | null | undefined): boolean =>
    /dark|mocha|alcf/i.test(name ?? '') ||
    DARK_EDITOR_THEME_IDS.includes(name ?? '')
