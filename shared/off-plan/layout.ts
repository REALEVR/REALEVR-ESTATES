/**
 * The illustrative building behind the 3D explorer. Developers rarely publish floor plans, so the model is worked out
 * from the published facts (storeys, towers, number of homes, bedrooms) and standard room sizes. It is always labelled
 * as illustrative on screen. All measurements are metres; a home's z runs from its front door (0) to its windows.
 */
import type { HomeType, OffPlanProject } from './types'

export type RoomKind = 'living' | 'kitchen' | 'landing' | 'bedroom' | 'bathroom' | 'hall' | 'office'
export interface Rect { x: number; z: number; w: number; d: number }
export interface Room extends Rect { id: string; name: string; kind: RoomKind; /** Where the door is; walking in or out passes here. */ door: { x: number; z: number } }
export interface Wall { x1: number; z1: number; x2: number; z2: number; kind: 'solid' | 'window' }
export interface HomePlan { beds: number; w: number; d: number; rooms: Room[]; walls: Wall[] }
export interface HomeSlot { id: string; beds: number; type: HomeType; plan: HomePlan; /** Corner on the floor plate. */ x: number; z: number; /** Back-row homes face the other way. */ flipped: boolean }
export interface BuildingModel {
    /** Separate houses rather than a tower; each `tower` is then one house. */
    villas: boolean
    towers: number
    floors: number
    /** False when the source gives no storey count and the model uses a typical one. */
    floorsPublished: boolean
    width: number
    depth: number
    homes: HomeSlot[]
    /** A villa's upstairs, which has its own rooms. */
    upstairs?: HomeSlot[]
}

/** The homes on a level: every level of a tower is alike, but a villa has a ground and an upper floor. */
export const homesOn = (m: BuildingModel, level: number) => (level > 0 && m.upstairs ? m.upstairs : m.homes)

export const STOREY = 3
export const HOME_DEPTH = 8.6
export const CORRIDOR = 2
const FRONT = 4.4
const HALL = 1.3
const BACK = HOME_DEPTH - FRONT - HALL
const LIVING_W = 4.8
const BED_W = 3.4
const DOOR = 1
/** How far a home may be narrowed or widened to match a published size before rooms stop making sense. */
const STRETCH = { min: 0.85, max: 1.6 }
const STUDIO_W = 6
const OFFICE_W = 7.5
const TYPICAL_FLOORS = 14
const TYPICAL_HOMES = 6
const MAX_HOMES = 8
const VILLAS_DRAWN = 6

/** A wall along x or z with a gap for a door centred at `gap`. */
function wallWithDoor(x1: number, z1: number, x2: number, z2: number, gap: number, size = DOOR): Wall[] {
    const alongX = z1 === z2
    const [a, b] = alongX ? [x1, x2] : [z1, z2]
    const piece = (from: number, to: number): Wall[] =>
        to - from < 0.05 ? [] : [alongX ? { x1: from, z1, x2: to, z2, kind: 'solid' } : { x1, z1: from, x2, z2: to, kind: 'solid' }]
    return [...piece(a, gap - size / 2), ...piece(gap + size / 2, b)]
}

function shell(w: number, doorX: number): Wall[] {
    const d = HOME_DEPTH
    return [...wallWithDoor(0, 0, w, 0, doorX), { x1: 0, z1: 0, x2: 0, z2: d, kind: 'solid' }, { x1: w, z1: 0, x2: w, z2: d, kind: 'solid' }]
}

function openPlan(kind: 'studio' | 'office', w: number): HomePlan {
    const bathW = 2.2
    const front = BACK + HALL
    return {
        beds: 0, w, d: HOME_DEPTH,
        rooms: [
            kind === 'studio'
                ? { id: 'living', name: 'Living and sleeping', kind: 'living', x: 0, z: front, w, d: FRONT, door: { x: 1.6, z: front } }
                : { id: 'office', name: 'Office floor', kind: 'office', x: 0, z: front, w, d: FRONT, door: { x: 1.6, z: front } },
            { id: 'kitchen', name: kind === 'studio' ? 'Kitchen' : 'Reception', kind: kind === 'studio' ? 'kitchen' : 'office', x: 0, z: 0, w: w - bathW, d: front, door: { x: 1.6, z: front } },
            { id: 'bath', name: kind === 'studio' ? 'Bathroom' : 'Washroom', kind: 'bathroom', x: w - bathW, z: 0, w: bathW, d: front, door: { x: w - bathW, z: BACK / 2 } },
        ],
        walls: [
            ...shell(w, 1.6),
            ...wallWithDoor(w - bathW, 0, w - bathW, front, BACK / 2, 0.9),
            { x1: w - bathW, z1: front, x2: w, z2: front, kind: 'solid' },
            { x1: 0, z1: HOME_DEPTH, x2: w, z2: HOME_DEPTH, kind: 'window' },
        ],
    }
}

/** Living and kitchen run front to back on one side; bedrooms sit along the windows, reached by a hall with bathrooms behind it. */
function bedroomPlan(beds: number, stretch: number): HomePlan {
    const livingW = LIVING_W * stretch
    const bedW = BED_W * stretch
    const w = livingW + beds * bedW
    const hallZ = BACK
    const bedZ = BACK + HALL
    const hallMid = hallZ + HALL / 2
    const baths = beds > 1 ? 2 : 1
    const bathW = (w - livingW) / baths
    const bedrooms: Room[] = Array.from({ length: beds }, (_, i) => {
        const x = livingW + i * bedW
        return { id: `bed-${i + 1}`, name: beds === 1 ? 'Bedroom' : i === beds - 1 ? 'Main bedroom' : `Bedroom ${i + 2}`, kind: 'bedroom', x, z: bedZ, w: bedW, d: FRONT, door: { x: x + 0.8, z: bedZ } }
    })
    const bathrooms: Room[] = Array.from({ length: baths }, (_, i) => {
        const x = livingW + i * bathW
        return { id: `bath-${i + 1}`, name: baths === 1 ? 'Bathroom' : `Bathroom ${i + 1}`, kind: 'bathroom', x, z: 0, w: bathW, d: BACK, door: { x: x + bathW / 2, z: BACK } }
    })
    return {
        beds, w, d: HOME_DEPTH,
        rooms: [
            { id: 'living', name: 'Living room', kind: 'living', x: 0, z: bedZ, w: livingW, d: FRONT, door: { x: livingW, z: hallMid } },
            { id: 'kitchen', name: 'Kitchen', kind: 'kitchen', x: 0, z: 0, w: livingW, d: bedZ, door: { x: livingW, z: hallMid } },
            { id: 'hall', name: 'Hall', kind: 'hall', x: livingW, z: hallZ, w: w - livingW, d: HALL, door: { x: livingW, z: hallMid } },
            ...bedrooms, ...bathrooms,
        ],
        walls: [
            ...shell(w, livingW / 2),
            ...wallWithDoor(livingW, 0, livingW, HOME_DEPTH, hallMid, HALL),
            ...bedrooms.flatMap((r) => wallWithDoor(r.x, bedZ, r.x + r.w, bedZ, r.door.x)),
            ...bedrooms.slice(1).map((r): Wall => ({ x1: r.x, z1: bedZ, x2: r.x, z2: HOME_DEPTH, kind: 'solid' })),
            ...bathrooms.flatMap((r) => wallWithDoor(r.x, BACK, r.x + r.w, BACK, r.door.x, 0.9)),
            ...bathrooms.slice(1).map((r): Wall => ({ x1: r.x, z1: 0, x2: r.x, z2: BACK, kind: 'solid' })),
            { x1: 0, z1: HOME_DEPTH, x2: livingW, z2: HOME_DEPTH, kind: 'window' },
            ...bedrooms.map((r): Wall => ({ x1: r.x, z1: HOME_DEPTH, x2: r.x + r.w, z2: HOME_DEPTH, kind: 'window' })),
        ],
    }
}

/** A home for this many bedrooms, as wide as its published floor area needs. */
export function homePlan(beds: number, kind: OffPlanProject['kind'] = 'apartment', area?: number): HomePlan {
    const usual = kind === 'office' ? OFFICE_W : beds <= 0 ? STUDIO_W : LIVING_W + Math.min(beds, 5) * BED_W
    const stretch = area ? Math.min(STRETCH.max, Math.max(STRETCH.min, area / HOME_DEPTH / usual)) : 1
    if (kind === 'office') return openPlan('office', usual * stretch)
    return beds <= 0 ? openPlan('studio', usual * stretch) : bedroomPlan(Math.min(beds, 5), stretch)
}

function homesPerFloor(p: OffPlanProject, floors: number, towers: number): number {
    const wanted = p.units && p.floors ? Math.round(p.units / (floors * towers)) : TYPICAL_HOMES
    return Math.max(2, Math.min(MAX_HOMES, wanted))
}

/** Puts homes on both sides of a corridor, always filling the shorter side next, so the plate stays compact. */
function placeHomes(types: HomeType[], kind: OffPlanProject['kind']): { homes: HomeSlot[]; width: number } {
    const sized = types.map((type) => ({ type, plan: homePlan(type.beds, kind, type.size) })).sort((a, b) => b.plan.w - a.plan.w)
    const rows: [typeof sized, typeof sized] = [[], []]
    const widths = [0, 0]
    for (const home of sized) {
        const row = widths[0] <= widths[1] ? 0 : 1
        rows[row].push(home)
        widths[row] += home.plan.w
    }
    const width = Math.max(...widths)
    const homes = rows.flatMap((row, r) => {
        let x = (width - widths[r]) / 2
        return row.map(({ type, plan }) => {
            const slot = { id: '', beds: type.beds, type, plan, x, z: r === 0 ? HOME_DEPTH + CORRIDOR : 0, flipped: r === 1 }
            x += plan.w
            return slot
        })
    })
    return { homes: homes.map((h, i) => ({ ...h, id: String.fromCharCode(65 + i) })), width }
}

const usualWidth = (beds: number) => LIVING_W + beds * BED_W

/** A two-storey villa: living rooms and a bedroom or two below, the other bedrooms round a family lounge above. */
function villaFloors(type: HomeType): { ground: HomeSlot; upper: HomeSlot; width: number } {
    const width = type.size ? type.size / 2 / HOME_DEPTH : usualWidth(Math.ceil(type.beds / 2))
    const strain = (below: number) => Math.max(Math.abs(Math.log(width / usualWidth(below))), Math.abs(Math.log(width / usualWidth(type.beds - below))))
    const below = type.beds > 2 && strain(2) < strain(1) ? 2 : 1
    const plan = (beds: number) => bedroomPlan(beds, width / usualWidth(beds))
    const downstairs = plan(below)
    const above = plan(type.beds - below)
    const rename = (p: HomePlan, names: Record<string, string>): HomePlan => ({ ...p, rooms: p.rooms.map((r) => ({ ...r, name: names[r.id] ?? r.name })) })
    const slot = (id: string, p: HomePlan): HomeSlot => ({ id, beds: type.beds, type, plan: p, x: 0, z: 0, flipped: false })
    return {
        width,
        ground: slot('A', rename(downstairs, { kitchen: 'Kitchen and dining', 'bed-1': 'Guest bedroom', 'bed-2': 'Second guest room' })),
        upper: slot('A', rename({ ...above, rooms: above.rooms.map((r) => (r.id === 'kitchen' ? { ...r, kind: 'landing' as const } : r)) }, { living: 'Family lounge', kitchen: 'Stairs and landing' })),
    }
}

const typesOf = (p: OffPlanProject): HomeType[] => {
    if (p.homeTypes?.length) return p.homeTypes
    const beds = p.beds.length ? p.beds : p.kind === 'office' ? [0] : [1, 2]
    return beds.map((b) => ({ beds: b, size: p.sizes?.[b], price: p.prices?.[b] }))
}

export function buildingModel(p: OffPlanProject): BuildingModel {
    const types = typesOf(p)
    if (p.kind === 'villa') {
        const { ground, upper, width } = villaFloors(types[0])
        return { villas: true, towers: VILLAS_DRAWN, floors: 2, floorsPublished: true, width, depth: HOME_DEPTH, homes: [ground], upstairs: [upper] }
    }
    const towers = p.towers ?? 1
    const floors = p.floors ?? p.drawnFloors ?? TYPICAL_FLOORS
    const count = Math.max(types.length, homesPerFloor(p, floors, towers))
    const { homes, width } = placeHomes(Array.from({ length: count }, (_, i) => types[i % types.length]), p.kind)
    return { villas: false, towers, floors, floorsPublished: p.floors !== undefined, width, depth: HOME_DEPTH * 2 + CORRIDOR, homes }
}

/** From a point inside a home to where it sits on the floor plate. */
export const toPlate = (h: HomeSlot, x: number, z: number) => ({ x: h.x + x, z: h.flipped ? HOME_DEPTH - z : h.z + z })

export const roomCentre = (r: Rect) => ({ x: r.x + r.w / 2, z: r.z + r.d / 2 })

/** Where to stand in a room to take most of it in, and the point to look at from there. */
export function viewpoint(r: Room): { x: number; z: number; lookX: number; lookZ: number } {
    const c = roomCentre(r)
    if (r.kind === 'bedroom') return { x: r.x + 0.8, z: r.z + 0.6, lookX: r.x + r.w * 0.75, lookZ: r.z + r.d }
    if (r.kind === 'living' || (r.kind === 'office' && r.d === FRONT)) return { x: r.x + r.w - 0.7, z: r.z + 0.3, lookX: r.x + r.w * 0.3, lookZ: r.z + r.d }
    if (r.kind === 'bathroom') return { x: c.x, z: r.z + r.d - 0.4, lookX: c.x, lookZ: r.z }
    if (r.kind === 'hall') return { x: r.x + 0.4, z: c.z, lookX: r.x + r.w, lookZ: c.z }
    return { x: r.x + r.w - 0.7, z: r.z + r.d - 0.5, lookX: r.x, lookZ: r.z }
}

/** The points someone passes walking from one room to another, using the doors rather than going through walls. */
export function walkRoute(plan: HomePlan, fromId: string, toId: string): Array<{ x: number; z: number }> {
    const room = (id: string) => plan.rooms.find((r) => r.id === id) ?? plan.rooms[0]
    const [from, to] = [room(fromId), room(toId)]
    const { x, z } = viewpoint(to)
    const end = { x, z }
    if (from.id === to.id) return [end]
    const openSide = (r: Room) => r.kind === 'living' || r.kind === 'kitchen' || r.kind === 'landing' || r.kind === 'office'
    const hall = plan.rooms.find((r) => r.kind === 'hall')
    /** In an open-plan home, the spot by the windows that clears the corner of the bathroom. */
    const byWindows = (x: number) => ({ x, z: BACK + HALL + 0.3 })
    if (openSide(from) && openSide(to)) return hall ? [end] : [byWindows(viewpoint(from.kind === 'living' || from.id === 'office' ? to : from).x), end]
    if (!hall) {
        const bath = openSide(from) ? to : from
        const inFront = { x: bath.door.x - 0.6, z: bath.door.z }
        const clear = byWindows(inFront.x)
        return openSide(from) ? [clear, inFront, bath.door, end] : [bath.door, inFront, clear, end]
    }
    const hallZ = roomCentre(hall).z
    const out = openSide(from) ? [from.door] : from.kind === 'hall' ? [] : [from.door, { x: from.door.x, z: hallZ }]
    const into = openSide(to) ? [to.door] : to.kind === 'hall' ? [] : [{ x: to.door.x, z: hallZ }, to.door]
    return [...out, ...into, end]
}
