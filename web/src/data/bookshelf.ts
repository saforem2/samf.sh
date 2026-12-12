export interface Audiobook {
    title: string
    author: string
    asin: string
    cover: string
    lastListened?: string // YYYY-MM-DD
}

// Public metadata only, most recent first. Keep raw account exports outside the site.
export const books: Audiobook[] = [
    {
        title: 'Children of Strife',
        author: 'Adrian Tchaikovsky',
        asin: 'B0FH7DN3SW',
        cover: 'https://m.media-amazon.com/images/I/51NN9b4e7CL._SL500_.jpg',
    },
    {
        title: 'Children of Memory',
        author: 'Adrian Tchaikovsky',
        asin: 'B0B8446C65',
        cover: 'https://m.media-amazon.com/images/I/51bjBj3LPqL._SL500_.jpg',
    },
    {
        title: 'Children of Ruin',
        author: 'Adrian Tchaikovsky',
        asin: '1549119788',
        cover: 'https://m.media-amazon.com/images/I/51BU5jI-rnL._SL500_.jpg',
    },
    {
        title: 'Children of Time',
        author: 'Adrian Tchaikovsky',
        asin: 'B071Y9TTHC',
        cover: 'https://m.media-amazon.com/images/I/51tuexbxdIL._SL500_.jpg',
    },
    {
        title: 'The Player of Games',
        author: 'Iain M. Banks',
        asin: 'B004ZLBFZ4',
        cover: 'https://m.media-amazon.com/images/I/517-6e7ZGAL._SL500_.jpg',
    },
    {
        title: 'Consider Phlebas',
        author: 'Iain M. Banks',
        asin: 'B004ZLBCO8',
        cover: 'https://m.media-amazon.com/images/I/51SqiAarEnL._SL500_.jpg',
    },
    {
        title: 'The Faith of Beasts',
        author: 'James S. A. Corey',
        asin: 'B0FBCFCBG1',
        cover: 'https://m.media-amazon.com/images/I/51yY+iZ2uYL._SL500_.jpg',
    },
    {
        title: 'Livesuit',
        author: 'James S. A. Corey',
        asin: 'B0DG33GL7C',
        cover: 'https://m.media-amazon.com/images/I/51deBpvzX9L._SL500_.jpg',
    },
]
