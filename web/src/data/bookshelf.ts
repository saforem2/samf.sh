export interface Audiobook {
    title: string
    author: string
    asin: string
    cover: string
    lastListened?: string // YYYY-MM-DD
}

// Public metadata only, most recent first. Keep raw account exports outside the site.
export const books: Audiobook[] = []
