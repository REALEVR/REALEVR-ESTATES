import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { STOREY, homesOn, toPlate, viewpoint, walkRoute, type BuildingModel, type HomeSlot } from '@shared/off-plan/layout'
import { COLOURS, buildHome, buildSkybridge, buildSurroundings, buildTowers, type Towers } from './sceneParts'

export type Stage =
    | { at: 'building' }
    | { at: 'floor'; tower: number; level: number; homeId?: string }
    | { at: 'inside'; tower: number; level: number; homeId: string; roomId: string }

export interface SceneStyle { skybridge?: boolean; flatRoof?: boolean }

export interface SceneEvents {
    onFloor: (tower: number, level: number) => void
    onHome: (homeId: string) => void
    onRoom: (roomId: string) => void
    onHover: (label: string | null) => void
}

const EYE = 1.6
const WALK_SPEED = 3.2
const TAP_SLOP = 7
const GAP = 14

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

/** The 3D side of the off-plan explorer. It draws only when something moves, so an idle page costs nothing. */
export class OffPlanScene {
    private renderer: THREE.WebGLRenderer
    private scene = new THREE.Scene()
    private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 1500)
    private controls: OrbitControls
    private sun = new THREE.DirectionalLight(0xfff1dc, 3)
    private fill = new THREE.HemisphereLight(0xf3f7fb, 0xcbbfa8, 1.7)
    private towers: Towers
    private offsets: THREE.Vector3[]
    private detail = new THREE.Group()
    private link = new THREE.Group()
    private plates: THREE.Mesh[] = []
    private stage: Stage = { at: 'building' }
    private frame = 0
    private tween: ((now: number) => boolean) | null = null
    private look = { yaw: 0, pitch: 0 }
    private press: { x: number; y: number; yaw: number; pitch: number } | null = null
    private resizer: ResizeObserver
    private still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    constructor(private host: HTMLElement, private model: BuildingModel, private events: SceneEvents, style: SceneStyle = {}) {
        this.renderer = new THREE.WebGLRenderer({ antialias: true })
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
        this.renderer.shadowMap.enabled = true
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping
        this.renderer.domElement.className = 'block h-full w-full outline-none'
        host.appendChild(this.renderer.domElement)
        this.scene.background = new THREE.Color(COLOURS.sky)
        this.scene.fog = new THREE.Fog(COLOURS.sky, 220, 620)

        const cols = Math.ceil(Math.sqrt(model.towers))
        const rows = Math.ceil(model.towers / cols)
        this.offsets = Array.from({ length: model.towers }, (_, i) => new THREE.Vector3(((i % cols) - (cols - 1) / 2) * (model.width + GAP), 0, (Math.floor(i / cols) - (rows - 1) / 2) * (model.depth + GAP)))
        this.towers = buildTowers(model, this.offsets, model.villas && !style.flatRoof)
        if (style.skybridge && model.towers > 1) this.link.add(buildSkybridge(model, this.offsets[0], this.offsets[1]))
        this.sun.castShadow = true
        this.sun.shadow.mapSize.set(2048, 2048)
        this.sun.shadow.bias = -0.0004
        this.sun.shadow.normalBias = 0.05
        this.scene.add(this.link, this.towers.group, buildSurroundings(this.radius()), this.detail, this.sun, this.sun.target, this.fill)

        this.controls = new OrbitControls(this.camera, this.renderer.domElement)
        this.controls.enableDamping = !this.still
        this.controls.enablePan = false
        this.controls.maxPolarAngle = Math.PI / 2 - 0.04
        this.controls.addEventListener('change', this.wake)
        const el = this.renderer.domElement
        // Sideways drags turn the model; up and down still scrolls the page on a phone.
        el.style.touchAction = 'pan-y'
        el.addEventListener('pointerdown', this.down)
        el.addEventListener('pointermove', this.move)
        el.addEventListener('pointerup', this.up)
        el.addEventListener('pointercancel', this.cancel)
        el.addEventListener('pointerleave', this.leave)
        this.resizer = new ResizeObserver(this.resize)
        this.resizer.observe(host)
        this.resize()
        this.frameBuilding(true)
    }

    private radius = () => Math.max(...this.offsets.map((o) => Math.hypot(o.x, o.z))) + Math.hypot(this.model.width, this.model.depth) / 2
    private height = () => this.model.floors * STOREY
    private home = (id: string): HomeSlot => {
        const homes = homesOn(this.model, this.stage.at === 'building' ? 0 : this.stage.level)
        return homes.find((h) => h.id === id) ?? homes[0]
    }
    /** The corner a floor plate is measured from, in the world. */
    private corner = (tower: number, level: number) => new THREE.Vector3(this.offsets[tower].x - this.model.width / 2, level * STOREY, this.offsets[tower].z - this.model.depth / 2)

    show(next: Stage) {
        const prev = this.stage
        this.stage = next
        this.link.visible = next.at === 'building'
        const sameFloor = prev.at !== 'building' && next.at !== 'building' && prev.tower === next.tower && prev.level === next.level
        if (next.at === 'building') return this.showBuilding()
        if (next.at === 'floor') return sameFloor && prev.at === 'floor' ? this.pickHome(next.homeId) : this.showFloor(next, prev.at === 'building')
        if (prev.at === 'inside' && sameFloor && prev.homeId === next.homeId) return this.walkTo(prev.roomId, next.roomId)
        this.enter(next)
    }

    private showBuilding() {
        this.clearDetail()
        this.towers.group.visible = true
        this.towers.place(null)
        this.towers.tint(-1, -1)
        this.outside()
        this.frameBuilding(false)
    }

    private frameBuilding(instant: boolean) {
        const target = new THREE.Vector3(0, this.height() * 0.46, 0)
        const size = Math.max(this.height() * 1.15, this.radius() * 2.1)
        const fit = Math.max(1, 1.15 / this.camera.aspect)
        const far = (size / 2 / Math.tan((this.camera.fov * Math.PI) / 360)) * 1.15 * fit
        const dir = new THREE.Vector3(0.62, 0.3, 0.8).normalize()
        this.controls.minDistance = this.radius() * 1.2
        this.controls.maxDistance = far * 1.7
        this.light(target, this.height() + this.radius())
        this.flyTo(target.clone().addScaledVector(dir, far), target, instant ? 0 : 900)
    }

    private showFloor(s: Extract<Stage, { at: 'floor' }>, lift: boolean) {
        this.clearDetail()
        this.towers.group.visible = true
        const corner = this.corner(s.tower, s.level)
        this.detail.position.copy(corner)
        for (const h of homesOn(this.model, s.level)) {
            const { group, plate } = buildHome(h, true)
            this.detail.add(group)
            this.plates.push(plate)
        }
        this.pickHome(s.homeId)
        this.outside()
        this.towers.tint(-1, -1)
        const target = corner.clone().add(new THREE.Vector3(this.model.width / 2, 0.5, this.model.depth / 2))
        const span = Math.max(this.model.depth * 1.35, (this.model.width * 1.1) / Math.min(this.camera.aspect, 1.6))
        const far = (span / 2 / Math.tan((this.camera.fov * Math.PI) / 360)) * 1.25
        this.controls.minDistance = 8
        this.controls.maxDistance = far * 1.8
        this.light(target, this.model.width)
        const place = (amount: number) => this.towers.place({ tower: s.tower, level: s.level, amount })
        this.flyTo(target.clone().addScaledVector(new THREE.Vector3(0.28, 0.86, 0.55).normalize(), far), target, 1000, lift ? place : undefined)
        if (!lift) place(1)
    }

    private pickHome(id?: string) {
        for (const p of this.plates) (p.material as THREE.MeshStandardMaterial).color.set(p.userData.homeId === id && !this.model.villas ? COLOURS.gold : COLOURS.floor)
        this.wake()
    }

    private enter(s: Extract<Stage, { at: 'inside' }>) {
        this.clearDetail()
        const h = this.home(s.homeId)
        this.detail.position.copy(this.corner(s.tower, s.level))
        const { group, plate } = buildHome(h, false)
        this.detail.add(group)
        this.plates = [plate]
        this.towers.group.visible = false
        this.controls.enabled = false
        this.tween = null
        this.camera.fov = this.camera.aspect < 1 ? 82 : 68
        this.camera.near = 0.05
        this.camera.updateProjectionMatrix()
        const centre = toPlate(h, h.plan.w / 2, h.plan.d / 2)
        this.light(this.detail.position.clone().add(new THREE.Vector3(centre.x, 1, centre.z)), h.plan.w, h.flipped ? -1 : 1)
        this.fill.intensity = 2.5
        this.fill.groundColor.set(0xf3ede2)
        const v = viewpoint(h.plan.rooms.find((r) => r.id === s.roomId) ?? h.plan.rooms[0])
        this.stand(h, v.x, v.z)
        this.look = { yaw: this.heading(h, v), pitch: -0.08 }
        this.aim()
    }

    private outside() {
        this.controls.enabled = true
        this.camera.fov = 38
        this.camera.near = 0.5
        this.fill.intensity = 1.7
        this.fill.groundColor.set(0xcbbfa8)
        this.camera.updateProjectionMatrix()
    }

    private stand(h: HomeSlot, x: number, z: number) {
        const at = toPlate(h, x, z)
        this.camera.position.set(this.detail.position.x + at.x, this.detail.position.y + 0.19 + EYE, this.detail.position.z + at.z)
    }

    private heading(h: HomeSlot, v: { x: number; z: number; lookX: number; lookZ: number }) {
        const [from, to] = [toPlate(h, v.x, v.z), toPlate(h, v.lookX, v.lookZ)]
        return Math.atan2(-(to.x - from.x), -(to.z - from.z))
    }

    private aim() {
        this.camera.rotation.set(this.look.pitch, this.look.yaw, 0, 'YXZ')
        this.wake()
    }

    /** Walks between rooms through the doors, turning to face the new room on the way. */
    private walkTo(fromId: string, toId: string) {
        if (this.stage.at !== 'inside') return
        const h = this.home(this.stage.homeId)
        const room = h.plan.rooms.find((r) => r.id === toId)
        if (!room || fromId === toId) return
        const start = viewpoint(h.plan.rooms.find((r) => r.id === fromId) ?? room)
        const points = [start, ...walkRoute(h.plan, fromId, toId)].map(({ x, z }) => new THREE.Vector2(x, z))
        const lengths = points.slice(1).map((p, i) => p.distanceTo(points[i]))
        const total = lengths.reduce((a, b) => a + b, 0)
        const yaw0 = this.look.yaw
        const turn = Math.atan2(Math.sin(this.heading(h, viewpoint(room)) - yaw0), Math.cos(this.heading(h, viewpoint(room)) - yaw0))
        const pitch0 = this.look.pitch
        this.animate(Math.max(500, (total / WALK_SPEED) * 1000), (t) => {
            let left = t * total
            let i = 0
            while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++]
            const p = points[i].clone().lerp(points[i + 1], lengths[i] ? Math.min(1, left / lengths[i]) : 1)
            this.stand(h, p.x, p.y)
            this.look = { yaw: yaw0 + turn * t, pitch: pitch0 + (-0.08 - pitch0) * t }
            this.camera.rotation.set(this.look.pitch, this.look.yaw, 0, 'YXZ')
        })
    }

    private light(target: THREE.Vector3, reach: number, side = 1) {
        this.sun.target.position.copy(target)
        this.sun.position.copy(target).add(new THREE.Vector3(0.55, 0.75, 0.62 * side).multiplyScalar(reach * 1.6 + 20))
        const cam = this.sun.shadow.camera
        cam.left = cam.bottom = -reach * 1.1
        cam.right = cam.top = reach * 1.1
        cam.near = 1
        cam.far = reach * 5 + 60
        cam.updateProjectionMatrix()
    }

    private flyTo(position: THREE.Vector3, target: THREE.Vector3, ms: number, also?: (t: number) => void) {
        const [p0, t0] = [this.camera.position.clone(), this.controls.target.clone()]
        this.animate(ms, (t) => {
            this.camera.position.lerpVectors(p0, position, t)
            this.controls.target.lerpVectors(t0, target, t)
            this.camera.lookAt(this.controls.target)
            also?.(t)
        })
    }

    private animate(ms: number, step: (t: number) => void) {
        const begun = performance.now()
        const length = this.still ? 0 : ms
        this.tween = (now) => {
            const t = length ? Math.min(1, (now - begun) / length) : 1
            step(ease(Math.max(0, t)))
            return t < 1
        }
        this.wake()
    }

    private wake = () => {
        if (!this.frame) this.frame = requestAnimationFrame(this.draw)
    }

    private draw = (now: number) => {
        this.frame = 0
        const moving = this.tween?.(now) ?? false
        if (!moving) this.tween = null
        if (this.controls.enabled && !moving) this.controls.update()
        this.renderer.render(this.scene, this.camera)
        if (moving) this.wake()
    }

    private resize = () => {
        const { clientWidth: w, clientHeight: h } = this.host
        if (!w || !h) return
        this.renderer.setSize(w, h, false)
        this.camera.aspect = w / h
        this.camera.updateProjectionMatrix()
        this.wake()
    }

    private hit(e: PointerEvent, objects: THREE.Object3D[]) {
        const r = this.renderer.domElement.getBoundingClientRect()
        const ray = new THREE.Raycaster()
        ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera)
        return ray.intersectObjects(objects, false)[0]
    }

    private down = (e: PointerEvent) => {
        this.press = { x: e.clientX, y: e.clientY, ...this.look }
        if (this.stage.at === 'inside') this.renderer.domElement.setPointerCapture(e.pointerId)
    }

    private move = (e: PointerEvent) => {
        if (this.stage.at === 'inside') {
            if (!this.press || this.tween) return
            const TURN = 0.0045
            this.look = { yaw: this.press.yaw + (e.clientX - this.press.x) * TURN, pitch: THREE.MathUtils.clamp(this.press.pitch + (e.clientY - this.press.y) * TURN, -1.1, 1) }
            return this.aim()
        }
        if (this.press || e.pointerType === 'touch') return
        this.hover(e)
    }

    private hover(e: PointerEvent) {
        let label: string | null = null
        if (this.stage.at === 'building') {
            const i = this.hit(e, [this.towers.bodies])?.instanceId ?? -1
            this.towers.tint(i, -1)
            label = i < 0 ? null : this.floorName(i)
        } else {
            const id = this.hit(e, this.plates)?.object.userData.homeId as string | undefined
            label = id && !this.model.villas ? `Choose ${id}` : null
        }
        this.events.onHover(label)
        this.renderer.domElement.style.cursor = label ? 'pointer' : 'grab'
        this.wake()
    }

    private floorName(i: number) {
        const tower = Math.floor(i / this.model.floors)
        const level = (i % this.model.floors) + 1
        if (this.model.villas) return `Villa ${tower + 1}`
        return this.model.towers > 1 ? `Tower ${tower + 1}, level ${level}` : `Level ${level}`
    }

    private up = (e: PointerEvent) => {
        const p = this.press
        this.press = null
        if (!p || Math.hypot(e.clientX - p.x, e.clientY - p.y) > TAP_SLOP || this.tween) return
        if (this.stage.at === 'building') {
            const i = this.hit(e, [this.towers.bodies])?.instanceId
            if (i !== undefined) this.events.onFloor(Math.floor(i / this.model.floors), i % this.model.floors)
        } else if (this.stage.at === 'floor') {
            const id = this.hit(e, this.plates)?.object.userData.homeId as string | undefined
            if (id) this.events.onHome(id)
        } else this.tapFloor(e, this.stage.homeId)
    }

    /** Tapping the floor of another room walks there. */
    private tapFloor(e: PointerEvent, homeId: string) {
        const hit = this.hit(e, this.plates)
        if (!hit) return
        const h = this.home(homeId)
        const room = h.plan.rooms.find((r) => {
            const a = toPlate(h, r.x, r.z)
            const b = toPlate(h, r.x + r.w, r.z + r.d)
            const [x, z] = [hit.point.x - this.detail.position.x, hit.point.z - this.detail.position.z]
            return x >= Math.min(a.x, b.x) && x <= Math.max(a.x, b.x) && z >= Math.min(a.z, b.z) && z <= Math.max(a.z, b.z)
        })
        if (room) this.events.onRoom(room.id)
    }

    private cancel = () => { this.press = null }
    private leave = () => {
        if (this.stage.at === 'building') this.towers.tint(-1, -1)
        this.events.onHover(null)
        this.wake()
    }

    private clearDetail() {
        for (const p of this.plates) (p.material as THREE.Material).dispose()
        this.plates = []
        this.detail.clear()
        this.events.onHover(null)
    }

    dispose() {
        cancelAnimationFrame(this.frame)
        this.frame = -1
        this.resizer.disconnect()
        this.controls.dispose()
        this.clearDetail()
        this.towers.dispose()
        this.renderer.dispose()
        this.renderer.domElement.remove()
    }
}
