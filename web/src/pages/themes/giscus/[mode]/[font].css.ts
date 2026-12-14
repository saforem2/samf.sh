// /themes/giscus/<mode>/<font>.css — the giscus theme for one site mode and
// body font, so the comments iframe follows the font picker. Built
// statically for every (mode, font) pair; see src/utils/giscus-theme.ts.
import type { APIRoute, GetStaticPaths } from 'astro'
import {
    GISCUS_FONTS,
    GISCUS_THEMES,
    giscusThemeCss,
} from '@/utils/giscus-theme'

export const getStaticPaths: GetStaticPaths = () =>
    GISCUS_THEMES.flatMap((mode) =>
        GISCUS_FONTS.map((font) => ({ params: { mode, font } })),
    )

export const GET: APIRoute = ({ params }) =>
    new Response(giscusThemeCss(params.mode as string, params.font as string), {
        headers: { 'Content-Type': 'text/css; charset=utf-8' },
    })
