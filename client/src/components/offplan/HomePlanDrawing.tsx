import { toPlate, type HomeSlot, type Room } from '@shared/off-plan/layout'

const PAD = 0.2
const FILL: Record<Room['kind'], string> = { living: 'fill-[#F6E9CC]', kitchen: 'fill-[#F1E4D3]', landing: 'fill-[#EFEBE2]', bedroom: 'fill-[#DCE6EC]', bathroom: 'fill-[#D3E2DE]', hall: 'fill-[#EFEBE2]', office: 'fill-[#DCE6EC]' }

/** The home's plan from above, windows at the top. The room you are in is outlined. */
export default function HomePlanDrawing({ home, roomId }: { home: HomeSlot; roomId?: string }) {
    const { plan } = home
    const flat = { ...home, x: 0, z: 0, flipped: true }
    return (
        <svg viewBox={`${-PAD} ${-PAD} ${plan.w + PAD * 2} ${plan.d + PAD * 2}`} className="h-48 w-full shrink-0" role="img" aria-label={`Example floor plan: ${plan.rooms.map((r) => r.name).join(', ')}`}>
            {plan.rooms.map((r) => {
                const { x, z } = toPlate(flat, r.x, r.z + r.d)
                return <rect key={r.id} x={x} y={z} width={r.w} height={r.d} className={FILL[r.kind]} />
            })}
            {plan.walls.map((w, i) => {
                const [a, b] = [toPlate(flat, w.x1, w.z1), toPlate(flat, w.x2, w.z2)]
                return <line key={i} x1={a.x} y1={a.z} x2={b.x} y2={b.z} strokeWidth={0.14} strokeLinecap="square" className={w.kind === 'window' ? 'stroke-[#6FA3C0]' : 'stroke-[#1C2536]'} />
            })}
            {plan.rooms.filter((r) => r.id === roomId).map((r) => {
                const c = toPlate(flat, r.x + r.w / 2, r.z + r.d / 2)
                return <circle key={r.id} cx={c.x} cy={c.z} r={0.35} strokeWidth={0.12} className="fill-[#F5BE47] stroke-[#1C2536]" />
            })}
        </svg>
    )
}
