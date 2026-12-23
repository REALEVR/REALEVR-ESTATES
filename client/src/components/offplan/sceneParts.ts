import * as THREE from 'three'
import { HOME_DEPTH, STOREY, toPlate, type BuildingModel, type HomeSlot, type Wall } from '@shared/off-plan/layout'
import { furnish, type Finish } from '@shared/off-plan/furniture'

export const COLOURS = { sky: 0xe9eef2, ground: 0xd9d6cc, slab: 0xf6f3ec, floor: 0xd8c3a3, gold: 0xf5be47, wall: 0xf7f4ee, plate: 0xe9e3d6, block: 0xe4e1d9, tree: 0x7d9a70 }
const FINISHES: Record<Finish, number> = { wood: 0xa9794f, fabric: 0x4e6377, linen: 0xf1ebdf, white: 0xfbfaf7, dark: 0x2a2f38, rug: 0xcfc4b0, steel: 0xb9c0c6, leaf: 0x5f8456, gold: 0xd9a441 }
const WALL_THICK = 0.14
const CEILING = STOREY - 0.35
const SILL = 0.45
const LINTEL = 0.3

const box = new THREE.BoxGeometry(1, 1, 1)
const materials = new Map<string, THREE.MeshStandardMaterial>()
export function paint(colour: number, roughness = 0.85): THREE.MeshStandardMaterial {
    const key = `${colour}-${roughness}`
    const found = materials.get(key)
    if (found) return found
    const made = new THREE.MeshStandardMaterial({ color: colour, roughness })
    materials.set(key, made)
    return made
}
const glass = new THREE.MeshStandardMaterial({ color: 0xbcd3e0, transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false })

export function block(x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material, shadows = true): THREE.Mesh {
    const mesh = new THREE.Mesh(box, material)
    mesh.position.set(x, y, z)
    mesh.scale.set(w, h, d)
    mesh.castShadow = shadows && material !== glass
    mesh.receiveShadow = shadows
    return mesh
}

/** One storey of facade: two window bays with a glint of light behind, tiled around the building. */
function facadeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 128
    const c = canvas.getContext('2d')
    if (c) {
        c.fillStyle = '#e9e4d8'
        c.fillRect(0, 0, 256, 128)
        for (const [x, tint] of [[14, '#5f7f95'], [142, '#6d8ca1']] as const) {
            const g = c.createLinearGradient(0, 10, 100, 118)
            g.addColorStop(0, tint)
            g.addColorStop(1, '#2f4557')
            c.fillStyle = g
            c.fillRect(x, 12, 100, 106)
            c.fillStyle = '#d5cfc1'
            c.fillRect(x + 48, 12, 4, 106)
        }
    }
    const t = new THREE.CanvasTexture(canvas)
    t.wrapS = THREE.RepeatWrapping
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return t
}

/** A unit box whose side faces repeat the facade by their real width. */
function facadeGeometry(width: number, depth: number): THREE.BoxGeometry {
    const g = new THREE.BoxGeometry(width, STOREY - 0.3, depth)
    const uv = g.attributes.uv as THREE.BufferAttribute
    const BAY = 6.8
    for (let i = 0; i < uv.count; i++) {
        const face = Math.floor(i / 4)
        if (face < 2) uv.setX(i, uv.getX(i) * Math.max(1, Math.round(depth / BAY)))
        else if (face > 3) uv.setX(i, uv.getX(i) * Math.max(1, Math.round(width / BAY)))
    }
    return g
}

export interface Towers { group: THREE.Group; bodies: THREE.InstancedMesh; place: (lift: { tower: number; level: number; amount: number } | null) => void; tint: (hover: number, selected: number) => void; dispose: () => void }

export function buildTowers(m: BuildingModel, offsets: THREE.Vector3[], pitchedRoof: boolean): Towers {
    const count = m.towers * m.floors
    const texture = facadeTexture()
    const facade = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.55 })
    const bodyGeo = facadeGeometry(m.width, m.depth)
    const slabGeo = new THREE.BoxGeometry(m.width + 1.8, 0.3, m.depth + 1.8)
    const railGeo = new THREE.BoxGeometry(m.width + 1.7, 0.95, m.depth + 1.7)
    const bodies = new THREE.InstancedMesh(bodyGeo, facade, count)
    const slabs = new THREE.InstancedMesh(slabGeo, paint(COLOURS.slab), count + m.towers)
    const rails = new THREE.InstancedMesh(railGeo, glass, count)
    for (const mesh of [bodies, slabs]) mesh.castShadow = mesh.receiveShadow = true
    const ROOF_HEIGHT = 2.6
    // A four-sided cone turned to line up with the walls makes a hipped roof.
    const roofGeo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).scale(m.width + 2.4, ROOF_HEIGHT, m.depth + 2.4)
    const roofs = new THREE.InstancedMesh(roofGeo, paint(0xb4683c), pitchedRoof ? m.towers : 0)
    roofs.castShadow = true
    const group = new THREE.Group()
    group.add(slabs, bodies, rails, roofs)
    const matrix = new THREE.Matrix4()
    const put = (mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, shown: boolean) => {
        matrix.makeScale(shown ? 1 : 0, shown ? 1 : 0, shown ? 1 : 0).setPosition(x, y, z)
        mesh.setMatrixAt(i, matrix)
    }
    const LIFT_HEIGHT = 40
    const place: Towers['place'] = (lift) => {
        offsets.forEach((o, t) => {
            const cut = lift !== null && lift.tower === t
            const raised = cut ? lift.amount * LIFT_HEIGHT : 0
            for (let f = 0; f < m.floors; f++) {
                const above = lift !== null && lift.tower === t && f > lift.level
                const open = lift !== null && lift.tower === t && f === lift.level
                const y = f * STOREY + (above ? lift.amount * LIFT_HEIGHT : 0)
                const shown = !above || lift.amount < 1
                const i = t * m.floors + f
                put(slabs, i, o.x, y, o.z, shown)
                put(bodies, i, o.x, y + STOREY / 2, o.z, shown && !open)
                put(rails, i, o.x, y + 0.62, o.z, shown && !open)
            }
            const topShown = !cut || lift.amount < 1
            put(slabs, count + t, o.x, m.floors * STOREY + raised, o.z, topShown)
            if (pitchedRoof) put(roofs, t, o.x, m.floors * STOREY + ROOF_HEIGHT / 2 + raised, o.z, topShown)
        })
        for (const mesh of [slabs, bodies, rails, roofs]) {
            mesh.instanceMatrix.needsUpdate = true
            mesh.computeBoundingSphere()
        }
    }
    const plain = new THREE.Color(0xffffff)
    const hot = new THREE.Color(0xffd27a)
    const tint: Towers['tint'] = (hover, selected) => {
        for (let i = 0; i < count; i++) bodies.setColorAt(i, i === hover || i === selected ? hot : plain)
        if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true
    }
    tint(-1, -1)
    place(null)
    return { group, bodies, place, tint, dispose: () => { [bodyGeo, slabGeo, railGeo, roofGeo].forEach((g) => g.dispose()); texture.dispose(); facade.dispose(); [bodies, slabs, rails, roofs].forEach((i) => i.dispose()) } }
}

function wallMeshes(h: HomeSlot, w: Wall, height: number): THREE.Mesh[] {
    const a = toPlate(h, w.x1, w.z1)
    const b = toPlate(h, w.x2, w.z2)
    const [cx, cz] = [(a.x + b.x) / 2, (a.z + b.z) / 2]
    const lx = Math.abs(a.x - b.x) + WALL_THICK
    const lz = Math.abs(a.z - b.z) + WALL_THICK
    const solid = (y: number, tall: number, m: THREE.Material = paint(COLOURS.wall)) => block(cx, y + tall / 2, cz, m === glass ? lx - WALL_THICK : lx, tall, m === glass ? 0.04 : lz, m)
    if (w.kind === 'solid') return [solid(0, height)]
    if (height < CEILING) return [solid(0, SILL), solid(SILL, height - SILL, glass)]
    const parts = [solid(0, SILL), solid(height - LINTEL, LINTEL), solid(SILL, height - SILL - LINTEL, glass)]
    const panes = Math.max(2, Math.round(lx / 1.7))
    const frame = paint(FINISHES.dark)
    for (let i = 0; i <= panes; i++) parts.push(block(cx - lx / 2 + 0.05 + ((lx - 0.1) * i) / panes, SILL + (height - SILL - LINTEL) / 2, cz, 0.05, height - SILL - LINTEL, 0.07, frame))
    return parts
}

/** One home: floor, walls and furniture. Cut low to look into from above, or full height with a ceiling to stand in. */
export function buildHome(h: HomeSlot, cutaway: boolean): { group: THREE.Group; plate: THREE.Mesh } {
    const group = new THREE.Group()
    const centre = toPlate(h, h.plan.w / 2, h.plan.d / 2)
    const plate = block(centre.x, 0.17, centre.z, h.plan.w - 0.02, 0.05, HOME_DEPTH - 0.02, new THREE.MeshStandardMaterial({ color: COLOURS.floor, roughness: 0.7 }))
    plate.castShadow = false
    plate.userData.homeId = h.id
    const inner = new THREE.Group()
    inner.position.y = 0.19
    const height = cutaway ? 1.25 : CEILING
    for (const w of h.plan.walls) inner.add(...wallMeshes(h, w, height))
    for (const room of h.plan.rooms) {
        if (room.kind === 'bathroom') {
            const c = toPlate(h, room.x + room.w / 2, room.z + room.d / 2)
            const tiles = block(c.x, 0.012, c.z, room.w, 0.01, room.d, paint(0xdfe5e6, 0.4))
            tiles.castShadow = false
            inner.add(tiles)
        }
        for (const p of furnish(room, h.beds === 0)) {
            if (cutaway && p.y > height) continue
            const at = toPlate(h, p.x + p.w / 2, p.z + p.d / 2)
            const tall = cutaway ? Math.min(p.h, height - p.y) : p.h
            inner.add(block(at.x, p.y + tall / 2, at.z, p.w, tall, p.d, paint(FINISHES[p.finish])))
        }
    }
    if (!cutaway) inner.add(block(centre.x, CEILING + 0.05, centre.z, h.plan.w + 0.3, 0.1, HOME_DEPTH + 0.3, paint(0xffffff)))
    group.add(plate, inner)
    return { group, plate }
}

/** Plain blocks and trees that give a sense of height. They do not show the real neighbourhood. */
export function buildSurroundings(radius: number): THREE.Group {
    const g = new THREE.Group()
    const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 64), paint(COLOURS.ground))
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.2
    ground.receiveShadow = true
    g.add(ground)
    let seed = 7
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const blocks = 90
    for (let i = 0; i < blocks; i++) {
        const angle = (i / blocks) * Math.PI * 2 + rand() * 0.2
        const far = radius + 60 + rand() * 260
        const tall = 4 + rand() * 14
        g.add(block(Math.cos(angle) * far, tall / 2 - 0.2, Math.sin(angle) * far, 10 + rand() * 14, tall, 10 + rand() * 14, paint(COLOURS.block), false))
    }
    const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), paint(COLOURS.tree), 70)
    const m = new THREE.Matrix4()
    for (let i = 0; i < 70; i++) {
        const angle = rand() * Math.PI * 2
        const far = radius + 6 + rand() * 45
        const size = 1.6 + rand() * 1.8
        m.makeScale(size, size * 1.2, size).setPosition(Math.cos(angle) * far, size * 1.1, Math.sin(angle) * far)
        crowns.setMatrixAt(i, m)
    }
    crowns.castShadow = true
    g.add(crowns)
    return g
}

/** A glazed bridge between two towers, near the top. Its real height is not published. */
export function buildSkybridge(m: BuildingModel, a: THREE.Vector3, b: THREE.Vector3): THREE.Group {
    const g = new THREE.Group()
    const y = (m.floors - 2) * STOREY
    const from = a.x + m.width / 2
    const span = b.x - m.width / 2 - from
    const x = from + span / 2
    const DEPTH = 6
    g.add(block(x, y + 0.2, a.z, span, 0.4, DEPTH, paint(COLOURS.slab)), block(x, y + STOREY + 0.1, a.z, span, 0.3, DEPTH, paint(COLOURS.slab)), block(x, y + STOREY / 2 + 0.1, a.z, span, STOREY - 0.4, DEPTH - 0.6, paint(0x5f7f95, 0.2)))
    return g
}
