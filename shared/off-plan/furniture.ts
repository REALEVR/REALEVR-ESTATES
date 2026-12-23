/** Simple furniture for the illustrative homes: plain boxes, placed clear of doors. Coordinates are inside the home. */
import type { Room } from './layout'

export type Finish = 'wood' | 'fabric' | 'linen' | 'white' | 'dark' | 'rug' | 'steel' | 'leaf' | 'gold'
export interface Piece { x: number; y: number; z: number; w: number; h: number; d: number; finish: Finish }

/** x and z are the piece's near corner measured from the room's own corner; y is its underside. */
type Draft = [x: number, y: number, z: number, w: number, h: number, d: number, finish: Finish]

function sitting(r: Room): Draft[] {
    return [
        [0.7, 0.01, 0.7, 3, 0.02, 2.4, 'rug'],
        [0.15, 0.12, 0.8, 0.9, 0.32, 2.2, 'fabric'], [0.1, 0.12, 0.8, 0.22, 0.75, 2.2, 'fabric'],
        [0.35, 0.44, 0.9, 0.6, 0.12, 0.95, 'linen'], [0.35, 0.44, 1.95, 0.6, 0.12, 0.95, 'linen'],
        [1.7, 0.3, 1.3, 0.65, 0.06, 1.2, 'wood'], [1.8, 0, 1.4, 0.45, 0.3, 1, 'dark'],
        [r.w - 0.5, 0.15, 1.3, 0.4, 0.4, 1.8, 'wood'], [r.w - 0.14, 0.9, 1.4, 0.06, 0.9, 1.6, 'dark'],
        [0.25, 0, r.d - 0.75, 0.4, 0.4, 0.4, 'white'], [0.15, 0.4, r.d - 0.85, 0.6, 1.1, 0.6, 'leaf'],
    ]
}

function sleeping(r: Room): Draft[] {
    const bedZ = r.d / 2 - 0.6
    return [
        [r.w - 2.15, 0.1, bedZ, 2, 0.28, 1.6, 'wood'], [r.w - 2.12, 0.38, bedZ + 0.03, 1.95, 0.22, 1.54, 'linen'],
        [r.w - 0.14, 0.1, bedZ - 0.1, 0.1, 1.05, 1.8, 'fabric'], [r.w - 0.62, 0.6, bedZ + 0.12, 0.42, 0.13, 0.62, 'white'], [r.w - 0.62, 0.6, bedZ + 0.86, 0.42, 0.13, 0.62, 'white'],
        [r.w - 2.13, 0.6, bedZ + 0.02, 0.9, 0.03, 1.56, 'gold'],
        [r.w - 0.5, 0, bedZ + 1.78, 0.42, 0.45, 0.42, 'wood'], [r.w - 1.7, 0, 0.12, 1.6, 2.2, 0.55, 'white'],
    ]
}

function cooking(r: Room): Draft[] {
    const run = r.d - 0.9
    const pieces: Draft[] = [
        [0.08, 0, 0.6, 0.6, 0.86, run, 'white'], [0.06, 0.86, 0.6, 0.64, 0.05, run, 'dark'],
        [0.08, 1.5, 0.6, 0.36, 0.7, run * 0.6, 'wood'], [0.2, 0.91, 1, 0.4, 0.02, 0.6, 'steel'],
        [0.08, 0, 0.08, 0.6, 1.9, 0.5, 'steel'],
    ]
    return r.w < 4.5 ? pieces : [...pieces, [3.45, 0.7, 0.7, 0.9, 0.05, 1.5, 'wood'], [3.8, 0, 1.2, 0.2, 0.7, 0.5, 'dark'], [4.38, 0, 0.8, 0.36, 0.85, 0.42, 'fabric'], [4.38, 0, 1.6, 0.36, 0.85, 0.42, 'fabric']]
}

/** A straight flight along the outside wall, going up from the kitchen or down from the landing. */
const STEPS = 10
const stairs = (r: Room): Draft[] => [
    ...Array.from({ length: STEPS }, (_, i): Draft => [0.08, 0, 0.3 + i * 0.3, 1, 0.12 + i * 0.13, 0.3, 'wood']),
    [1.1, 0, 0.3, 0.04, 1, STEPS * 0.3, 'dark'], [r.w - 1, 0, 0.2, 0.8, 0.9, 0.35, 'white'],
]

const washing = (r: Room): Draft[] => [
    [0.12, 0, 0.1, 0.75, 0.08, 0.95, 'white'], [0.86, 0.08, 0.1, 0.03, 1.9, 0.9, 'steel'],
    [r.w - 0.75, 0.2, 0.08, 0.68, 0.55, 0.46, 'wood'], [r.w - 0.77, 0.75, 0.08, 0.72, 0.08, 0.5, 'white'], [r.w - 0.58, 1.1, 0.08, 0.46, 0.75, 0.04, 'steel'],
    [0.12, 0, 1.45, 0.58, 0.4, 0.4, 'white'],
]

const working = (r: Room): Draft[] =>
    r.id === 'office'
        ? [0.5, 3.1].flatMap((x): Draft[] => [[x, 0.7, 1.9, 1.8, 0.05, 0.8, 'wood'], [x + 0.1, 0, 2, 0.1, 0.7, 0.6, 'dark'], [x + 1.6, 0, 2, 0.1, 0.7, 0.6, 'dark'], [x + 0.6, 0.75, 2.4, 0.6, 0.38, 0.04, 'dark'], [x + 0.65, 0.35, 1.25, 0.5, 0.55, 0.5, 'fabric']])
        : [[3.6, 0, 1.2, 0.6, 1.05, 1.8, 'wood'], [0.15, 0, 1.2, 0.7, 0.42, 1.8, 'fabric']]

export function furnish(room: Room, studio: boolean): Piece[] {
    const drafts =
        room.kind === 'living' ? [...sitting(room), ...(studio ? [[room.w - 1.95, 0.1, 2.3, 1.5, 0.4, 1.95, 'linen'], [room.w - 1.95, 0.5, 2.3, 1.5, 0.03, 1, 'gold']] as Draft[] : [])]
            : room.kind === 'bedroom' ? sleeping(room)
                : room.kind === 'kitchen' ? cooking(room)
                    : room.kind === 'landing' ? stairs(room)
                    : room.kind === 'bathroom' ? washing(room)
                        : room.kind === 'office' ? working(room) : []
    return drafts.map(([x, y, z, w, h, d, finish]) => ({ x: room.x + x, y, z: room.z + z, w, h, d, finish }))
}
