/**
 * Moving shots of each room, filmed from a listing's own 360 tour.
 *
 * Most homes have a 360 tour and no video, so this is what their reels are cut from. Two tour shapes are understood:
 *   - 3DVista exports: media/panorama_<id>_0/<face>/<level>/<row>_<col>.webp|jpg, names in locale/en.txt;
 *   - tours made on RealEVR (server/tour-generator.ts): tour.json with one equirectangular panos/<slug>.jpg per room.
 * For each room the AI picks the tidiest, most attractive direction (rooms with nothing presentable are left out), then
 * ffmpeg pans gently across it as if held in a hand. Finished shots are kept on disk, so a room is only filmed once.
 */
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { execFile } from 'child_process'
import { promisify } from 'util'
import sharp, { type OverlayOptions } from 'sharp'
import { getS3FileUrl } from './s3-util'
import { fontArg } from './promo-video'
import { getGeminiClient } from './lib/gemini'
import { geminiChatModels, isProviderResting } from './gene/ai-provider'

const execFileAsync = promisify(execFile)
export const SHOT_FPS = 25
export const SHOT_SEC = 3
const FRAMES = SHOT_FPS * SHOT_SEC
const PAN_DEGREES = 30
const TILE = 512
const FACES = 'rludfb' // ffmpeg's cubemap order
const HEADINGS = [0, 45, 90, 135, 180, 225, 270, 315]
const CACHE = path.join(process.cwd(), 'data', 'gene', 'tour-shots')

export interface TourScene {
    key: string
    name: string
    kind: 'cube' | 'equirect'
    /** cube: the panorama's folder; equirect: the image. Always on our own bucket. */
    url: string
}

export interface RoomShot {
    file: string
    label: string
}

/** "LOUNGE AREA" -> "Lounge area"; camera file names and other non-words give ''. */
export function roomLabel(raw: string): string {
    const s = raw.replace(/[\u0000-\u001f_]+/g, ' ').replace(/\s+/g, ' ').trim()
    if (!s || /\d{4,}|\.(jpe?g|png|webp)$|^(img|dsc|pano|panorama|scene|untitled)\b/i.test(s)) return ''
    // "KITCHENB": a slip or a room number stuck to the word.
    const word = s.replace(/^(kitchen|bedroom|bathroom|balcony|lounge)[a-z]$/i, '$1')
    const text = word === word.toUpperCase() ? word.toLowerCase() : word
    return (text.charAt(0).toUpperCase() + text.slice(1)).slice(0, 28)
}

// What sells a home, best first. Rooms that match nothing (or are never worth showing) rank last or are dropped.
const RANK: [RegExp, number][] = [
    [/corridor|hallway|stair|store|l[ao]undry|maid|boys|parking|lift|elevator|toilet/i, 0],
    [/loung|living|sitting|salon/i, 10],
    [/kitchen|dining/i, 9],
    [/master|bedroom|bed\b/i, 8],
    [/balcon|terrace|pool|view|rooftop|garden/i, 7],
    [/exterior|compound|front|entrance|outside|gym/i, 6],
    [/bath|ensuite|shower/i, 4],
]
function rank(label: string): number {
    return RANK.find(([re]) => re.test(label))?.[1] ?? 2
}

/** The best rooms to film, most attractive first, with at most two of the same kind (two bedrooms, not five). */
export function pickScenes(scenes: TourScene[], max: number): TourScene[] {
    const perKind = new Map<number, number>()
    return scenes
        .map((s, i) => ({ s, i, r: rank(s.name) }))
        .filter((x) => x.s.name && x.r > 0)
        .sort((a, b) => b.r - a.r || a.i - b.i)
        .filter((x) => {
            const n = (perKind.get(x.r) ?? 0) + 1
            perKind.set(x.r, n)
            return n <= 2
        })
        .slice(0, max)
        .map((x) => x.s)
}

/** The rooms named in a 3DVista export's locale file. */
export function parseVistaRooms(locale: string, baseUrl: string): TourScene[] {
    return Array.from(locale.matchAll(/^(panorama_[0-9A-Fa-f_]+)\.label\s*=\s*(.+?)\s*$/gm)).map(([, key, name]) => ({
        key,
        name: roomLabel(name),
        kind: 'cube' as const,
        url: `${baseUrl}media/${key}_0/`,
    }))
}

/** Only this listing's own tour folder on our bucket: an owner-set link must never make the server call other places. */
function tourBase(p: any): string | null {
    try {
        const u = new URL(String(p.tourUrl))
        const own = new URL(getS3FileUrl('x'))
        if (u.protocol !== 'https:' || u.host !== own.host || !u.pathname.startsWith(`/tours/property_${Number(p.id)}/`)) return null
        return u.origin + u.pathname.replace(/[^/]*$/, '')
    } catch {
        return null
    }
}

async function fetchBytes(url: string, maxBytes: number): Promise<Buffer | null> {
    const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30_000) }).catch(() => null)
    if (!res?.ok || Number(res.headers.get('content-length') ?? 0) > maxBytes) return null
    const buf = Buffer.from(await res.arrayBuffer())
    return buf.length <= maxBytes ? buf : null
}

export async function listTourScenes(p: any): Promise<TourScene[]> {
    const base = tourBase(p)
    if (!base) return []
    const own = await fetchBytes(`${base}tour.json`, 1_000_000)
    if (own) {
        try {
            const rooms = JSON.parse(own.toString('utf8')).rooms
            return (Array.isArray(rooms) ? rooms : [])
                .filter((r: any) => typeof r?.panoUrl === 'string' && /^panos\/[\w-]+\.jpg$/.test(r.panoUrl))
                .map((r: any) => ({ key: String(r.slug), name: roomLabel(String(r.name)), kind: 'equirect' as const, url: base + r.panoUrl }))
        } catch {
            return []
        }
    }
    const locale = await fetchBytes(`${base}locale/en.txt`, 2_000_000)
    return locale ? parseVistaRooms(locale.toString('utf8'), base) : []
}

/** Put a cube panorama's tiles back together as one 3x2 image; false if this export does not have them. */
async function stitchCube(scene: TourScene, dest: string): Promise<boolean> {
    const ext = (await fetchBytes(`${scene.url}f/0/0_0.webp`, 3_000_000)) ? 'webp' : 'jpg'
    const size = TILE * 4
    const layers: OverlayOptions[] = []
    for (let i = 0; i < FACES.length; i++) {
        // Floor and ceiling barely show, so the smaller level is plenty.
        const grid = 'ud'.includes(FACES[i]) ? 2 : 4
        const tiles = await Promise.all(
            Array.from({ length: grid * grid }, async (_, n) => {
                const row = Math.floor(n / grid)
                const input = await fetchBytes(`${scene.url}${FACES[i]}/${grid === 2 ? 1 : 0}/${row}_${n % grid}.${ext}`, 3_000_000)
                return input && { input, left: (n % grid) * TILE, top: row * TILE }
            })
        )
        if (tiles.some((t) => !t)) return false
        const face = await sharp({ create: { width: grid * TILE, height: grid * TILE, channels: 3, background: '#000' } })
            .composite(tiles as OverlayOptions[])
            .jpeg({ quality: 95 })
            .toBuffer()
        layers.push({ input: grid === 2 ? await sharp(face).resize(size, size).toBuffer() : face, left: (i % 3) * size, top: Math.floor(i / 3) * size })
    }
    await sharp({ create: { width: size * 3, height: size * 2, channels: 3, background: '#000' } }).composite(layers).jpeg({ quality: 92 }).toFile(dest)
    return true
}

const deg = (rad: number) => (rad * 180) / Math.PI
function v360(kind: TourScene['kind'], yaw: number, w: number, h: number, focal: number): string {
    const input = kind === 'cube' ? `c3x2:flat:in_forder=${FACES}` : 'e:flat'
    const fov = (size: number) => (2 * deg(Math.atan(size / 2 / focal))).toFixed(4)
    return `v360=${input}:w=${w}:h=${h}:h_fov=${fov(w)}:v_fov=${fov(h)}:yaw=${yaw}`
}

/**
 * The camera move. Asking v360 for every frame takes half a minute per shot, so it is asked once, for a picture wide
 * enough for the whole move; turning the camera inside a flat picture is then exactly a perspective change (the four
 * corners of each frame, rotated), which is several times quicker.
 */
export function panFilters(): { width: number; height: number; focal: number; perspective: string } {
    const focal = 864 // about 64 degrees across a 1080 wide frame, like a phone's main camera
    const [tx, ty] = [540 / focal, 960 / focal]
    const half = ((PAN_DEGREES / 2) * Math.PI) / 180
    const depth = Math.cos(half) - tx * Math.sin(half)
    const width = 2 * Math.ceil((focal * (tx * Math.cos(half) + Math.sin(half))) / depth) + 4
    const height = 2 * Math.ceil((focal * ty) / depth) + 4
    const a = `(${-PAN_DEGREES / 2}+${PAN_DEGREES}*on/${FRAMES - 1})*PI/180`
    const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy], i) => {
        const z = `(cos(${a})-(${sx * tx})*sin(${a}))`
        return `x${i}='${width / 2}+${focal}*((${sx * tx})*cos(${a})+sin(${a}))/${z}':y${i}='${height / 2}+${focal}*(${sy * ty})/${z}'`
    })
    return { width, height, focal, perspective: `perspective=${corners.join(':')}:interpolation=linear:eval=frame` }
}
const signed = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180

async function ffmpeg(cwd: string, args: string[]): Promise<void> {
    // Runs in its own folder so file names inside filters are short, fixed names of ours.
    await execFileAsync('ffmpeg', ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y', ...args], { cwd, maxBuffer: 16 * 1024 * 1024, timeout: 10 * 60 * 1000 })
}

// Changing how directions are chosen? Raise this, so rooms already filmed are filmed again.
const ANGLE_VERSION = 2

const headingPrompt = (room: string) =>
    `These 8 frames are numbered 1 to 8 in their top left corner. They look in different directions from one spot in the same room ("${room}") of a home being advertised. ` +
    'First say in a few words what the main thing in each frame is. Then pick the ONE frame that shows best what the room is for:\n' +
    '- living room: the sofa or seating, whole and near the middle; a TV wall only if there is no seating to show\n' +
    '- bedroom: the bed with its headboard and pillows; never just a window, curtain or wardrobe if a bed is there\n' +
    '- dining: the table with its chairs\n' +
    '- kitchen: the worktop, sink, cooker and cupboards\n' +
    '- bathroom: the basin, mirror or shower rather than the toilet\n' +
    '- balcony or outside: the open view or the building\n' +
    '- an empty room: the widest, brightest view with the windows\n' +
    'Between two that show it, take the one where it is whole, centred and bright. ' +
    'Avoid open drawers, laundry, building materials, rubbish, cleaning tools, people, and frames mostly filled by a wall, door or curtain.\n' +
    'Answer JSON only: {"frames": ["<frame 1>", ... 8 items], "best": <1-8>, "presentable": <false only if every direction is messy or unfinished>}'

/** Which way to face, or null when the room should not be shown at all. `sure` is false when no AI answer was available. */
async function chooseHeading(scene: TourScene, work: string, image: string): Promise<{ yaw: number; sure: boolean } | null> {
    const ai = getGeminiClient()
    if (!ai || process.env.PHOTO_AI_CHECK === '0' || isProviderResting('gemini')) return { yaw: 0, sure: false }
    try {
        // Eight separate views, not one camera told to turn: v360 adds each new angle to the last one.
        const tags = HEADINGS.map((_, i) => `[s${i}]`).join('')
        const views = HEADINGS.map((yaw, i) => `[s${i}]${v360(scene.kind, signed(yaw), 216, 384, 173)},drawtext=${fontArg()}:text=${i + 1}:fontsize=44:fontcolor=white:box=1:boxcolor=black:boxborderw=8:x=10:y=10[v${i}]`).join(';')
        const graph = `[0:v]scale=3072:-2,split=${HEADINGS.length}${tags};${views};${HEADINGS.map((_, i) => `[v${i}]`).join('')}hstack=${HEADINGS.length}[out]`
        await ffmpeg(work, ['-i', image, '-filter_complex', graph, '-map', '[out]', '-frames:v', '1', 'sheet.jpg'])
        const data = fs.readFileSync(path.join(work, 'sheet.jpg')).toString('base64')
        const models = geminiChatModels()
        // Twice round: "busy" usually passes in a few seconds, and nobody is waiting for this.
        for (let i = 0; i < models.length * 2; i++) {
            const model = models[i % models.length]
            if (i === models.length) await new Promise((done) => setTimeout(done, 8000))
            try {
                const res = await ai.models.generateContent({
                    model,
                    contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'image/jpeg', data } }, { text: headingPrompt(scene.name) }] }],
                    config: { responseMimeType: 'application/json', maxOutputTokens: 2000, abortSignal: AbortSignal.timeout(30_000) },
                })
                const answer = JSON.parse((res.text || '').trim())
                if (answer.presentable === false) return null
                const yaw = HEADINGS[Number(answer.best) - 1]
                if (yaw !== undefined) return { yaw, sure: true }
            } catch (err: any) {
                // Busy, retired or unclear: try the next model.
                console.warn(`[tour-shots] ${model} did not answer (${err?.status ?? err?.name ?? 'unclear'})`)
            }
        }
    } catch (err: any) {
        console.warn('[tour-shots] could not choose a direction', err?.message)
    }
    return { yaw: 0, sure: false } // where the tour itself opens
}

/** Film one room (or reuse the finished shot). Null when the room is not presentable or its images are missing. */
async function filmScene(propertyId: number, scene: TourScene, work: string): Promise<RoomShot | null> {
    // The version of the picture is part of the name, so a room photographed again is filmed again.
    const head = await fetch(scene.kind === 'cube' ? `${scene.url}f/0/0_0.webp` : scene.url, { method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(15_000) }).catch(() => null)
    const id = crypto.createHash('sha256').update(`${scene.url} ${head?.headers.get('etag') ?? ''} ${ANGLE_VERSION}`).digest('hex').slice(0, 20)
    const dir = path.join(CACHE, `property_${propertyId}`)
    const done = path.join(dir, `${id}.mp4`)
    const skip = path.join(dir, `${id}.skip`)
    if (fs.existsSync(done)) return { file: done, label: scene.name }
    if (fs.existsSync(skip)) return null
    fs.mkdirSync(dir, { recursive: true })

    const image = 'room.jpg'
    if (scene.kind === 'cube') {
        if (!(await stitchCube(scene, path.join(work, image)))) return null
    } else {
        const buf = await fetchBytes(scene.url, 40_000_000)
        if (!buf) return null
        await sharp(buf).resize(6144, 3072, { fit: 'fill' }).jpeg({ quality: 92 }).toFile(path.join(work, image))
    }
    const heading = await chooseHeading(scene, work, image)
    console.log(`[tour-shots] ${propertyId} ${scene.name}: ${heading ? `facing ${heading.yaw}${heading.sure ? '' : ' (not checked)'}` : 'not presentable, left out'}`)
    if (heading === null) {
        fs.writeFileSync(skip, scene.name)
        return null
    }
    const pan = panFilters()
    await ffmpeg(work, ['-i', image, '-vf', v360(scene.kind, signed(heading.yaw), pan.width, pan.height, pan.focal), '-frames:v', '1', '-q:v', '2', 'wide.jpg'])
    await ffmpeg(work, [
        '-i', 'wide.jpg',
        '-vf', `format=yuv420p,loop=loop=${FRAMES}:size=1,setpts=N/${SHOT_FPS}/TB,${pan.perspective},scale=1080:1920,eq=saturation=1.06`,
        '-frames:v', String(FRAMES), '-r', String(SHOT_FPS), '-an',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p', '-threads', '2', 'shot.mp4',
    ])
    if (!heading.sure) {
        // Use it now, but do not keep it: next time the AI may be there to pick a better direction.
        const file = path.join(work, `${id}.mp4`)
        fs.renameSync(path.join(work, 'shot.mp4'), file)
        return { file, label: scene.name }
    }
    fs.copyFileSync(path.join(work, 'shot.mp4'), `${done}.part`)
    fs.renameSync(`${done}.part`, done)
    return { file: done, label: scene.name }
}

/** Up to `max` finished room shots from the listing's 360 tour, best room first. Never throws for one bad room. */
export async function tourRoomShots(p: any, work: string, max: number): Promise<RoomShot[]> {
    const shots: RoomShot[] = []
    const wanted = pickScenes(await listTourScenes(p), max + 3) // a few spare, for rooms that turn out untidy
    for (const scene of wanted) {
        if (shots.length >= max) break
        try {
            const shot = await filmScene(Number(p.id), scene, work)
            if (shot) shots.push(shot)
        } catch (err: any) {
            console.warn(`[tour-shots] ${scene.name} of ${p.id} skipped:`, String(err?.message).slice(0, 200))
        }
    }
    return shots
}
