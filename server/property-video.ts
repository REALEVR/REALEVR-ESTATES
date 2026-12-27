/**
 * Listing videos and video walk-throughs.
 *
 * An owner (or admin) uploads a phone video of the home. In the background the server:
 *   1. steadies the shaky hand-held footage (ffmpeg deshake), evens out the light and turns it into a web-friendly
 *      720p MP4 that starts playing straight away (faststart);
 *   2. finds where the scene changes (one room to the next) and saves a thumbnail for each, so the walk-through
 *      player can jump room to room;
 *   3. saves a cover frame, and stores all of it on the listing's `videos` list.
 * Progress streams to the browser through the same job channel the tour uploads use
 * (GET /api/upload/virtual-tour/progress/:jobId).
 */
import type { Express, Request, Response, RequestHandler } from 'express'
import multer from 'multer'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { nanoid } from 'nanoid'
import { storage } from './storage'
import { uploadFileToS3, getS3FileUrl } from './s3-util'
import { probeVideoDuration } from './video-frame-extractor'
import { keepOriginal } from './agent-content'

const execFileAsync = promisify(execFile)

const MAX_VIDEO_BYTES = 500 * 1024 * 1024
const MAX_DURATION_SEC = 15 * 60
const MAX_VIDEOS_PER_LISTING = 5
const MAX_CHAPTERS = 12
const VIDEO_TYPES = new Set(['video/mp4', 'video/quicktime', 'video/webm', 'video/x-matroska', 'video/3gpp'])

export interface ListingVideo {
    id: string
    url: string
    posterUrl: string
    durationSec: number
    chapters: { t: number; thumbUrl: string; label?: string }[]
    createdAt: string
}

const workRoot = path.join(os.tmpdir(), 'realevr-video')
fs.mkdirSync(workRoot, { recursive: true })

const videoUpload = multer({
    storage: multer.diskStorage({
        destination: workRoot,
        filename: (_req, _file, cb) => cb(null, `in_${nanoid(12)}`), // never the visitor's own file name
    }),
    limits: { fileSize: MAX_VIDEO_BYTES, files: 1 },
    fileFilter: (_req, file, cb) => {
        if (VIDEO_TYPES.has(file.mimetype)) cb(null, true)
        else cb(new Error('Please upload an MP4, MOV, WebM or 3GP video.') as any)
    },
})

let progress: { createJob: () => string; sendProgress: (id: string, d: Record<string, unknown>) => void } | null = null
async function jobs() {
    if (!progress) progress = (await import('./tour-progress-manager')) as any
    return progress!
}

async function ffmpeg(args: string[]): Promise<string> {
    // execFile with an argument list: nothing from the upload is ever passed through a shell.
    const { stderr } = await execFileAsync('ffmpeg', ['-hide_banner', '-nostdin', '-y', ...args], {
        maxBuffer: 64 * 1024 * 1024,
        timeout: 30 * 60 * 1000,
    })
    return stderr
}

/** Times (seconds) where the picture changes a lot: moving into another room. Spaced at least 4 s apart. */
async function findSceneChanges(file: string, duration: number): Promise<number[]> {
    let log = ''
    try {
        log = await ffmpeg(['-i', file, '-vf', "scale=320:-2,select='gt(scene,0.32)',showinfo", '-an', '-f', 'null', '-'])
    } catch (err: any) {
        log = String(err?.stderr || '')
    }
    const times = Array.from(log.matchAll(/pts_time:([0-9.]+)/g)).map((m) => Number(m[1])).filter((t) => Number.isFinite(t))
    const picked: number[] = [0]
    for (const t of times) if (t - picked[picked.length - 1] >= 4 && t < duration - 1) picked.push(t)
    // A long take with no cuts still gets evenly spaced stops so the viewer can skip through it.
    if (picked.length < 3 && duration > 20) {
        const step = duration / 5
        for (let t = step; t < duration - 2; t += step) if (!picked.some((p) => Math.abs(p - t) < 4)) picked.push(t)
    }
    return picked.sort((a, b) => a - b).slice(0, MAX_CHAPTERS)
}

async function processVideo(propertyId: number, inputPath: string, contentType: string, jobId: string): Promise<void> {
    const { sendProgress } = await jobs()
    const id = nanoid(10)
    const work = fs.mkdtempSync(path.join(workRoot, 'job_'))
    try {
        sendProgress(jobId, { progress: 5, message: 'Checking the video...' })
        const duration = await probeVideoDuration(inputPath)
        if (!Number.isFinite(duration) || duration < 3) throw new Error('The video is too short (at least 3 seconds).')
        if (duration > MAX_DURATION_SEC) throw new Error('The video is longer than 15 minutes. Please trim it.')

        sendProgress(jobId, { progress: 15, message: 'Steadying and brightening the footage...' })
        const out = path.join(work, 'walkthrough.mp4')
        await ffmpeg([
            '-i', inputPath,
            '-vf', "deshake,scale='min(1280,iw)':-2,eq=brightness=0.02:saturation=1.08,format=yuv420p",
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-threads', '2',
            '-c:a', 'aac', '-b:a', '96k', '-ac', '2',
            '-movflags', '+faststart',
            '-map_metadata', '-1', // drop location and device data from the phone
            out,
        ])

        sendProgress(jobId, { progress: 65, message: 'Finding each room...' })
        const stops = (await findSceneChanges(out, duration)).map((t) => ({ t }))
        await publishWalkthrough(propertyId, id, work, out, duration, stops, jobId)
    } catch (err: any) {
        console.error('[property-video] processing failed', err?.message)
        const message = typeof err?.message === 'string' && !err.message.startsWith('Command failed') ? err.message : 'We could not process that video. Try another file.'
        sendProgress(jobId, { error: message, done: true })
    } finally {
        fs.rm(work, { recursive: true, force: true }, () => {})
        await keepOriginal(propertyId, { path: inputPath, contentType })
        fs.rm(inputPath, { force: true }, () => {})
    }
}

/** Thumbnails for each stop, a poster, the upload, and the listing update. Shared by single videos and room-by-room recordings. */
async function publishWalkthrough(
    propertyId: number, id: string, work: string, out: string, duration: number,
    stops: { t: number; label?: string }[], jobId: string
): Promise<void> {
    const { sendProgress } = await jobs()
    const prefix = `videos/property_${propertyId}/${id}`
    {
        const chapters: ListingVideo['chapters'] = []
        for (let i = 0; i < stops.length; i++) {
            const thumb = path.join(work, `stop_${i}.jpg`)
            await ffmpeg(['-ss', String(Math.max(0, stops[i].t + 0.5)), '-i', out, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '4', thumb])
            if (!fs.existsSync(thumb)) continue
            const key = `${prefix}/stop_${i}.jpg`
            await uploadFileToS3(key, fs.readFileSync(thumb), 'image/jpeg')
            chapters.push({ t: Math.round(stops[i].t * 10) / 10, thumbUrl: getS3FileUrl(key), ...(stops[i].label ? { label: stops[i].label } : {}) })
        }

        sendProgress(jobId, { progress: 80, message: 'Saving the cover picture...' })
        const poster = path.join(work, 'poster.jpg')
        await ffmpeg(['-ss', String(Math.min(2, duration / 3)), '-i', out, '-frames:v', '1', '-q:v', '3', poster])
        const posterKey = `${prefix}/poster.jpg`
        await uploadFileToS3(posterKey, fs.readFileSync(poster), 'image/jpeg')

        sendProgress(jobId, { progress: 88, message: 'Uploading the walk-through...' })
        const videoKey = `${prefix}/walkthrough.mp4`
        await uploadFileToS3(videoKey, fs.readFileSync(out), 'video/mp4')

        const video: ListingVideo = {
            id,
            url: getS3FileUrl(videoKey),
            posterUrl: getS3FileUrl(posterKey),
            durationSec: Math.round(duration),
            chapters,
            createdAt: new Date().toISOString(),
        }
        const property: any = await storage.getProperty(propertyId)
        const videos: ListingVideo[] = Array.isArray(property?.videos) ? property.videos : []
        await storage.updateProperty(propertyId, { videos: [...videos, video].slice(-MAX_VIDEOS_PER_LISTING) } as any)
        sendProgress(jobId, { progress: 100, message: 'Your video walk-through is live.', done: true, video })
        // Refresh the promo video so it uses the new footage.
        void import('./promo-delivery').then((m) => m.deliverPromoSoon(propertyId, 'new'))
        void import('./reels').then((m) => m.makeReelsSoon(propertyId))
    }
}

const MAX_ROOM_CLIPS = 24
/** Room jobs run one after another so two owners uploading at once can't starve the site of CPU. */
let roomQueue: Promise<unknown> = Promise.resolve()
const MAX_CLIP_SEC = 90

/**
 * Room-by-room recording from the dashboard: each clip is one room, in order. The clips are steadied, brought to one
 * shape and joined into a single walk-through whose chapters are the room names the owner recorded.
 */
async function processRoomClips(propertyId: number, clips: { path: string; label: string; contentType: string }[], jobId: string): Promise<void> {
    const { sendProgress } = await jobs()
    const id = nanoid(10)
    const work = fs.mkdtempSync(path.join(workRoot, 'rooms_'))
    try {
        sendProgress(jobId, { progress: 5, message: 'Checking your recordings...' })
        const durations: number[] = []
        for (const c of clips) durations.push(await probeVideoDuration(c.path))
        const usable = clips.map((c, i) => ({ ...c, d: durations[i] })).filter((c) => Number.isFinite(c.d) && c.d >= 1)
        if (!usable.length) throw new Error('The recordings were empty. Please record again.')
        // Portrait if most clips were filmed upright, which is how most people hold a phone.
        let portrait = 0
        for (const c of usable) {
            const dim = await ffmpeg(['-i', c.path]).catch((e: any) => String(e?.stderr || ''))
            const m = /, (\d{2,5})x(\d{2,5})[ ,]/.exec(dim)
            const rotated = /rotate\s*:\s*-?(90|270)|displaymatrix: rotation of -?90/.test(dim)
            if (m) {
                let w = Number(m[1])
                let h = Number(m[2])
                if (rotated) [w, h] = [h, w]
                if (h > w) portrait++
            }
        }
        const [W, H] = portrait * 2 >= usable.length ? [720, 1280] : [1280, 720]
        const parts: string[] = []
        const stops: { t: number; label: string }[] = []
        let at = 0
        for (let i = 0; i < usable.length; i++) {
            sendProgress(jobId, { progress: 10 + Math.round((i / usable.length) * 60), message: `Steadying ${usable[i].label}...` })
            const part = path.join(work, `part_${i}.mp4`)
            const len = Math.min(usable[i].d, MAX_CLIP_SEC)
            await ffmpeg([
                '-t', String(len), '-i', usable[i].path,
                '-vf', `deshake,scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x0b1220,setsar=1,fps=30,eq=brightness=0.02:saturation=1.08,format=yuv420p`,
                '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-threads', '2', '-map_metadata', '-1',
                part,
            ])
            parts.push(part)
            stops.push({ t: at, label: usable[i].label })
            at += await probeVideoDuration(part)
        }
        sendProgress(jobId, { progress: 72, message: 'Joining the rooms into one walk-through...' })
        const list = path.join(work, 'list.txt')
        fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'))
        const out = path.join(work, 'walkthrough.mp4')
        await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', out])
        await publishWalkthrough(propertyId, id, work, out, at, stops.slice(0, MAX_CHAPTERS * 2), jobId)
    } catch (err: any) {
        console.error('[property-video] room recording failed', err?.message)
        const message = typeof err?.message === 'string' && !err.message.startsWith('Command failed') ? err.message : 'We could not process those recordings. Please try again.'
        sendProgress(jobId, { error: message, done: true })
    } finally {
        fs.rm(work, { recursive: true, force: true }, () => {})
        for (const c of clips) {
            await keepOriginal(propertyId, { path: c.path, contentType: c.contentType, room: c.label })
            fs.rm(c.path, { force: true }, () => {})
        }
    }
}

const roomUpload = multer({
    storage: multer.diskStorage({
        destination: workRoot,
        filename: (_req, _file, cb) => cb(null, `room_${nanoid(12)}`),
    }),
    limits: { fileSize: 200 * 1024 * 1024, files: MAX_ROOM_CLIPS },
    fileFilter: (_req, file, cb) => {
        if (VIDEO_TYPES.has(file.mimetype.split(';')[0])) cb(null, true)
        else cb(new Error('Each room must be a video.') as any)
    },
})

export function registerPropertyVideoRoutes(app: Express, ownerOrAdminOfProperty: RequestHandler): void {
    /** [owner/admin] Upload a phone video; returns a jobId to follow progress. */
    app.post('/api/upload/property-video/:propertyId', ownerOrAdminOfProperty, (req: Request, res: Response) => {
        videoUpload.single('video')(req, res, async (err: any) => {
            if (err) {
                const tooBig = err?.code === 'LIMIT_FILE_SIZE'
                return res.status(400).json({ message: tooBig ? 'The video is bigger than 500 MB.' : err.message || 'Upload failed.' })
            }
            if (!req.file) return res.status(400).json({ message: 'Choose a video to upload.' })
            const propertyId = Number(req.params.propertyId)
            const { createJob } = await jobs()
            const jobId = createJob()
            res.status(202).json({ jobId })
            void processVideo(propertyId, req.file.path, req.file.mimetype, jobId)
        })
    })

    /** [owner/admin] Room-by-room recording: clips[] in order, with rooms = JSON array of the room names. */
    app.post('/api/upload/property-video/:propertyId/rooms', ownerOrAdminOfProperty, (req: Request, res: Response) => {
        roomUpload.array('clips', MAX_ROOM_CLIPS)(req, res, async (err: any) => {
            const files = (req.files as Express.Multer.File[] | undefined) || []
            const cleanup = () => files.forEach((f) => fs.rm(f.path, { force: true }, () => {}))
            if (err) {
                cleanup()
                return res.status(400).json({ message: err?.code === 'LIMIT_FILE_SIZE' ? 'One room video is bigger than 200 MB.' : err.message || 'Upload failed.' })
            }
            if (!files.length) return res.status(400).json({ message: 'Record at least one room.' })
            let names: unknown = []
            try {
                names = JSON.parse(String(req.body?.rooms || '[]'))
            } catch {}
            const labels = Array.isArray(names) ? names : []
            const clips = files.map((f, i) => ({
                path: f.path,
                contentType: f.mimetype,
                label: String(labels[i] ?? `Room ${i + 1}`).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40) || `Room ${i + 1}`,
            }))
            const { createJob } = await jobs()
            const jobId = createJob()
            res.status(202).json({ jobId })
            const run = roomQueue.then(() => processRoomClips(Number(req.params.propertyId), clips, jobId))
            roomQueue = run.catch(() => {})
        })
    })

    /** [owner/admin] Remove one of the listing's videos (the files stay in storage; the listing stops showing it). */
    app.delete('/api/upload/property-video/:propertyId/:videoId', ownerOrAdminOfProperty, async (req: Request, res: Response) => {
        const propertyId = Number(req.params.propertyId)
        const property: any = await storage.getProperty(propertyId)
        const videos: ListingVideo[] = Array.isArray(property?.videos) ? property.videos : []
        await storage.updateProperty(propertyId, { videos: videos.filter((v) => v.id !== req.params.videoId) } as any)
        res.json({ ok: true })
    })
}
