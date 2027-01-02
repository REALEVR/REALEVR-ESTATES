import { useId } from 'react'
import type { OffPlanProject } from '@shared/off-plan'
import { buildingModel } from '@shared/off-plan/layout'

const W = 320
const H = 200
const GROUND = 184

/** A small number that is always the same for a project, so its drawing never changes between visits. */
const seedOf = (s: string) => Array.from(s).reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7)

const LIT_WINDOWS = 9

/** Windows are one repeating tile, so a page with every project on it stays light. */
function Tower({ id, x, w, floors, seed }: { id: string; x: number; w: number; floors: number; seed: number }) {
    const storey = Math.min(9, 164 / floors)
    const h = floors * storey
    const top = GROUND - h
    const bays = Math.max(3, Math.round(w / 13))
    const bay = (w - 6) / bays
    const pane = { width: +(bay - 2.4).toFixed(2), height: +(storey * 0.6).toFixed(2) }
    const lit = Array.from({ length: LIT_WINDOWS }, (_, i) => ((seed ^ ((i + 1) * 2654435761)) >>> 0) % (floors * bays))
    return (
        <g>
            <pattern id={id} x={x + 3} y={top} width={bay} height={storey} patternUnits="userSpaceOnUse">
                <rect x={1.2} y={storey * 0.2} {...pane} className="fill-[#5E7B90]" />
            </pattern>
            <rect x={x} y={top} width={w} height={h} className="fill-white" />
            <rect x={x + 3} y={top} width={w - 6} height={h} fill={`url(#${id})`} />
            {Array.from(new Set(lit)).map((n) => <rect key={n} x={+(x + 4.2 + (n % bays) * bay).toFixed(2)} y={+(top + Math.floor(n / bays) * storey + storey * 0.2).toFixed(2)} {...pane} className="fill-[#F5BE47]" />)}
        </g>
    )
}

const Villa = ({ x }: { x: number }) => (
    <g>
        <rect x={x} y={GROUND - 44} width={76} height={44} className="fill-white" />
        <path d={`M${x - 6} ${GROUND - 44} L${x + 38} ${GROUND - 68} L${x + 82} ${GROUND - 44} Z`} className="fill-[#B4683C]" />
        <rect x={x + 10} y={GROUND - 32} width={22} height={18} className="fill-[#F5BE47]" />
        <rect x={x + 46} y={GROUND - 30} width={18} height={30} className="fill-[#5E7B90]" />
    </g>
)

/** The project drawn to its published height. A drawing, not a photo or the developer's render. */
export default function BuildingSketch({ project }: { project: OffPlanProject }) {
    const model = buildingModel(project)
    const tileId = `w${useId().replace(/:/g, '')}`
    const seed = seedOf(project.slug)
    const towers = Math.min(model.towers, 5)
    const w = towers > 3 ? 40 : towers > 1 ? 62 : 74 + (seed % 26)
    const gap = 14
    const left = (W - towers * w - (towers - 1) * gap) / 2
    return (
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" className="h-full w-full" role="img" aria-label={`Drawing of ${project.name}`}>
            <rect width={W} height={H} className="fill-[#C9D8E1]" />
            <circle cx={40 + (seed % 230)} cy={38} r={15} className="fill-[#FBE7B6]" />
            <path d={`M0 ${GROUND - 26} Q80 ${GROUND - 62} 170 ${GROUND - 30} T320 ${GROUND - 40} V${H} H0 Z`} className="fill-[#A9BDB0]" />
            <rect y={GROUND} width={W} height={H - GROUND} className="fill-[#7F9A7B]" />
            {project.kind === 'villa' ? [18, 122, 226].map((x) => <Villa key={x} x={x} />) : Array.from({ length: towers }, (_, i) => <Tower key={i} id={`${tileId}-${i}`} x={left + i * (w + gap)} w={w} floors={model.floors} seed={seed + i} />)}
        </svg>
    )
}
