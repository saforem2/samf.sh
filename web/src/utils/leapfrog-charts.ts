/*
 * leapfrog-charts.ts — chart series for the LeapfrogLayers post, derived
 * from src/data/leapfrog.json (which is itself extracted from
 * outputs/metrics.json + outputs/volume_scaling/volume_metrics.json and the
 * post's combined-metrics table). Kept out of the MDX so the post reads
 * linearly and the data wrangling lives in one typed place.
 */
import d from '@/data/leapfrog.json'

export const betas: number[] = d.betas
export const NLFS: number[] = d.nlf // [4, 5, 10, 20]
export const VOL_NLFS: number[] = d.volNlf // [4, 10, 20]
export const VOL_BETAS: number[] = d.volBetas // [2, 4, 6]

/** Per-β palette, shared across figures so colour identifies β. */
export const betaColor: Record<number, string> = {
    2: 'blue',
    3: 'green',
    4: 'yellow',
    5: 'orange',
    6: 'red',
    7: 'purple',
}

export const RUN_STYLE: { key: string; label: string; color: string }[] = [
    { key: 'canon', label: 'canon 32×32 4k', color: 'foreground2' },
    { key: 'oom1', label: 'OOM1 64×64 8k', color: 'blue' },
    { key: 'oom2', label: 'OOM2 128×128 40k', color: 'green' },
    { key: 'oom3', label: 'OOM3 128×128 80k', color: 'orange' },
    { key: 'oom4', label: 'OOM4 256×256 40k', color: 'purple' },
    { key: 'oom5', label: 'OOM5 128×128 160k', color: 'red' },
    { key: 'oom6', label: 'OOM6 256×256 80k', color: 'teal' },
]

// ── HMC vs N_LF (per β) ────────────────────────────────────────────────
export const tauVsNlfSeries = betas.map((b) => ({
    name: `β=${b}`,
    color: betaColor[b],
    data: d.tauVsNlf8x8[String(b)],
    err: d.tauVsNlf8x8Err[String(b)],
}))

export const plaqVsNlfSeries = betas.map((b) => ({
    name: `β=${b}`,
    color: betaColor[b],
    data: d.plaqVsNlf8x8[String(b)],
}))

// ── HMC τ vs β, split by NLF ──────────────────────────────────────────
export const tauVsBetaSeries = NLFS.map((n) => ({
    name: `N_LF=${n}`,
    color: ['blue', 'green', 'orange', 'red'][NLFS.indexOf(n)],
    data: d.tauVsBetaByNlf8x8[String(n)],
    err: d.tauVsBetaByNlf8x8Err[String(n)],
}))

// ── HMC ⟨|ΔQ|⟩ vs β, split by NLF ─────────────────────────────────────
export const tunVsBetaSeries = NLFS.map((n) => ({
    name: `N_LF=${n}`,
    color: ['blue', 'green', 'orange', 'red'][NLFS.indexOf(n)],
    data: d.tunnelVsBetaByNlf8x8[String(n)],
}))

// ── Volume comparison: 8×8 vs 16×16 (HMC), N_LF=4 (paper headline) ─────
// 16×16 only has β = 2, 4, 6; chart only those β so both lines share the
// same x-axis (caption says 16×16 ran 2000 steps vs 5000 on 8×8).
export const volTauSeries = [
    { name: '8×8', color: 'blue', data: d.vol['4'].x8 },
    { name: '16×16', color: 'orange', data: d.vol['4'].x16 },
]
export const volTunSeries = [
    { name: '8×8', color: 'blue', data: d.volTun['4'].x8 },
    { name: '16×16', color: 'orange', data: d.volTun['4'].x16 },
]

// ── Plaquette bias: canonical HMC vs canonical L2HMC ───────────────────
export const plaqBiasCanonSeries = [
    { name: 'HMC (canon)', color: 'blue', data: d.plaqBiasCanon.hmc },
    {
        name: 'L2HMC (canon)',
        color: 'orange',
        dash: [5, 4],
        data: d.plaqBiasCanon.l2hmc,
    },
]

// ── OOM ladder vs frozen ε=0.2 HMC ─────────────────────────────────────
export const oomTauSeries = RUN_STYLE.map((r) => ({
    name: r.label,
    color: r.color,
    data: d.oom.l2hmc_tau[r.key],
    err: d.oom.l2hmc_tau_std[r.key],
    dash: r.key === 'canon' ? [5, 4] : undefined,
}))
export const hmcTauSeries = {
    name: 'HMC ε=0.2 (frozen)',
    color: 'foreground0',
    dash: [6, 4],
    data: d.oom.hmc_tau,
    err: d.oom.hmc_tau_std,
}
export const tauRatioSeries = RUN_STYLE.filter((r) => r.key !== 'canon').map(
    (r) => ({
        name: r.label.split(' ')[0],
        color: r.color,
        data: d.oom.l2hmc_tau[r.key].map((t: number, i: number) =>
            t > 0 ? d.oom.hmc_tau[i] / t : null,
        ),
    }),
)
export const oomBiasSeries = RUN_STYLE.map((r) => ({
    name: r.label,
    color: r.color,
    data: d.oom.l2hmc_plaq_bias[r.key].map((v: number) => Math.abs(v)),
}))
export const hmcBiasSeries = {
    name: 'HMC ε=0.2 (frozen)',
    color: 'foreground0',
    marker: 'rectRot' as const,
    data: d.oom.hmc_plaq_bias.map((v: number) => Math.abs(v)),
}

/** τ_vs_β series for the frozen ε=0.2 baseline, N_LF=4 only (the headline HMC row). */
export const hmcTauVsBetaSeries = tauVsBetaSeries.filter(
    (s) => s.name === 'N_LF=4',
)

// ── Charge freezing lane view (γ lanes offset by beta) ──────────────────
import qz from '@/data/qfreezing.json'

export const qfreezeX: number[] = qz.x
export const qfreezeLaneOffsets: Record<string, number> = qz.laneOffsets
/** Lane-centre y ticks (β=7 at the bottom lane, β=2 on top). */
export const qfreezeTicks: { value: number; label: string }[] = Object.entries(
    qz.laneOffsets,
)
    .map(([b, off]) => ({ value: off as number, label: `\u03B2=${b}` }))
    .sort((a, b) => a.value - b.value)
export const qfreezeYMin = -1.8
export const qfreezeYMax = 16.8
const laneSeries = (panel: 'hmc' | 'l2hmc') =>
    Object.entries(qz[panel] as Record<string, number[]>).map(([b, data]) => ({
        name: `β=${b}`,
        color: betaColor[Number(b)],
        data,
        marker: false as const,
    }))
export const qfreezeHmcSeries = laneSeries('hmc')
export const qfreezeL2hmcSeries = laneSeries('l2hmc')
