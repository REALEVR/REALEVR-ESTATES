/**
 * AFCON 2027 free BnB sign-up.
 *
 * BnB owners within 200 km of an AFCON 2027 stadium register for free and
 * upload their own 360° photos, a couple of videos and a few photos. RealEVR
 * uses them to make a promo video, a 360° tour on Estates and a shareable
 * video. No account is needed to sign up.
 *
 * Storage: every file and the registration itself live under
 *   staging-tours/afcon-hosts/<id>/
 * in the tours bucket. staging-tours/* is excluded from the bucket's public
 * read policy (see s3-tour-hosting.ts setupS3TourBucket), so nothing a host
 * uploads is public until RealEVR publishes it.
 *
 * Flow (all JSON):
 *   1. POST /api/afcon-hosts/start                   -> { id, token }
 *   2. POST /api/afcon-hosts/:id/presign             -> multipart part URLs for one file
 *      (the browser PUTs the parts straight to S3, as the tour-ZIP upload does)
 *   3. POST /api/afcon-hosts/:id/complete            -> finishes that file's multipart upload
 *      POST /api/afcon-hosts/:id/abort               -> drops a failed file
 *   4. POST /api/afcon-hosts/:id/submit              -> saves the registration, emails the admins
 *   GET  /api/admin/afcon-hosts                      -> admin list (strict admin only)
 *
 * The token is an HMAC of the id, so only the browser that started a sign-up
 * can upload into it or submit it.
 */
import type { Express, Request, Response, NextFunction } from 'express'
import crypto from 'crypto'
import { nanoid } from 'nanoid'
import { z } from 'zod'
import { S3Client, HeadObjectCommand, ListObjectsV2Command, GetObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import {
  createStagingMultipartUpload,
  completeStagingMultipartUpload,
  abortStagingMultipartUpload,
  writeTourObject,
  readTourObject,
} from './s3-tour-hosting'
import { sendEmail } from './email-service'
import {
  AFCON_MEDIA_LIMITS,
  AFCON_ZONE_KM,
  afconMediaProblem,
  isValidLatLng,
  nearestVenue,
  type AfconMediaKind,
} from '../shared/afcon'

const BUCKET = process.env.S3_TOURS_BUCKET || 'realevr-tours'
const PREFIX = 'staging-tours/afcon-hosts/'
const URL_TTL_SECONDS = 6 * 60 * 60
const ADMIN_LINK_TTL_SECONDS = 7 * 24 * 60 * 60

const s3 = new S3Client({
  region: process.env.AWS_REGION || 'us-east-1',
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
  },
  maxAttempts: 3,
})

const SECRET = process.env.AFCON_HOSTS_SECRET || process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex')

function tokenFor(id: string): string {
  return crypto.createHmac('sha256', SECRET).update(`afcon-hosts:${id}`).digest('hex')
}

function validId(id: unknown): id is string {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{10,32}$/.test(id)
}

function tokenOk(id: string, token: unknown): boolean {
  if (typeof token !== 'string' || token.length !== 64) return false
  const a = Buffer.from(tokenFor(id))
  const b = Buffer.from(token)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

function prefixFor(id: string): string {
  return `${PREFIX}${id}/`
}

// --- light per-IP limits (in memory; a restart resets them, which is fine) ---
const hits = new Map<string, number[]>()
function overLimit(bucket: string, max: number, windowMs: number): boolean {
  const now = Date.now()
  const list = (hits.get(bucket) || []).filter((t) => now - t < windowMs)
  list.push(now)
  hits.set(bucket, list)
  if (hits.size > 5000) {
    hits.forEach((v, k) => {
      if (!v.some((t) => now - t < windowMs)) hits.delete(k)
    })
  }
  return list.length > max
}
function ipOf(req: Request): string {
  return (req.ip || req.socket.remoteAddress || 'unknown').toString()
}

// Files handed out per sign-up, to keep each one inside the limits.
const issued = new Map<string, Record<AfconMediaKind, number>>()
function issuedFor(id: string): Record<AfconMediaKind, number> {
  let c = issued.get(id)
  if (!c) {
    c = { pano: 0, video: 0, photo: 0 }
    issued.set(id, c)
  }
  return c
}

function safeName(name: string): string {
  const base = (name || 'file').split(/[\\/]/).pop() || 'file'
  return base.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-+/g, '-').slice(-80) || 'file'
}

function authed(req: Request, res: Response): string | null {
  const id = req.params.id
  if (!validId(id) || !tokenOk(id, req.body?.token)) {
    res.status(403).json({ message: 'This sign-up link has expired. Please reload the page and start again.' })
    return null
  }
  return id
}

const kindSchema = z.enum(['pano', 'video', 'photo'])

const presignSchema = z.object({
  token: z.string(),
  kind: kindSchema,
  name: z.string().min(1).max(200),
  type: z.string().min(1).max(100),
  size: z.number().int().positive(),
})

const completeSchema = z.object({
  token: z.string(),
  key: z.string().min(1).max(400),
  uploadId: z.string().min(1).max(400),
  parts: z.array(z.object({ partNumber: z.number().int().positive(), etag: z.string().min(1).max(200) })).min(1).max(1000),
})

const phoneRe = /^\+?[0-9 ()-]{7,20}$/

const submitSchema = z.object({
  token: z.string(),
  website: z.string().max(0).optional().or(z.literal('')), // honeypot: people never fill this
  business: z.object({
    name: z.string().trim().min(2).max(120),
    type: z.enum(['bnb', 'guesthouse', 'apartment', 'villa', 'hotel', 'lodge', 'campsite', 'other']),
    rooms: z.number().int().min(1).max(500),
    maxGuests: z.number().int().min(1).max(2000).optional(),
    priceFrom: z.string().trim().max(60).optional().or(z.literal('')),
    description: z.string().trim().max(1500).optional().or(z.literal('')),
    links: z.string().trim().max(400).optional().or(z.literal('')),
  }),
  owner: z.object({
    name: z.string().trim().min(2).max(120),
    role: z.enum(['owner', 'manager']),
    phone: z.string().trim().regex(phoneRe, 'Phone number looks wrong'),
    whatsapp: z.string().trim().regex(phoneRe).optional().or(z.literal('')),
    email: z.string().trim().email().max(160),
  }),
  location: z.object({
    country: z.enum(['UG', 'KE', 'TZ']),
    town: z.string().trim().min(2).max(120),
    address: z.string().trim().max(300).optional().or(z.literal('')),
    lat: z.number(),
    lng: z.number(),
    source: z.enum(['gps', 'map-link', 'town']),
  }),
  files: z
    .array(z.object({ key: z.string().min(1).max(400), kind: kindSchema, name: z.string().max(200), size: z.number().int().positive() }))
    .max(AFCON_MEDIA_LIMITS.pano.max + AFCON_MEDIA_LIMITS.video.max + AFCON_MEDIA_LIMITS.photo.max),
  consent: z.object({
    ownsRights: z.literal(true),
    promoUse: z.literal(true),
    contactOk: z.literal(true),
  }),
})

export type AfconHostRegistration = Omit<z.infer<typeof submitSchema>, 'token' | 'website'> & {
  id: string
  createdAt: string
  nearestVenue: { id: string; name: string; city: string; km: number }
  status: 'new'
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c] || c)
}

async function signedGet(key: string): Promise<string> {
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: BUCKET, Key: key }), { expiresIn: ADMIN_LINK_TTL_SECONDS })
}

async function adminEmail(reg: AfconHostRegistration): Promise<void> {
  const links = await Promise.all(
    reg.files.map(async (f) => `<li>${esc(AFCON_MEDIA_LIMITS[f.kind].label)}: <a href="${esc(await signedGet(f.key))}">${esc(f.name)}</a> (${Math.round(f.size / 1024 / 1024)} MB)</li>`)
  )
  const html = `
    <h2>New AFCON BnB sign-up: ${esc(reg.business.name)}</h2>
    <p><b>Owner:</b> ${esc(reg.owner.name)} (${esc(reg.owner.role)}), ${esc(reg.owner.phone)}${reg.owner.whatsapp ? `, WhatsApp ${esc(reg.owner.whatsapp)}` : ''}, ${esc(reg.owner.email)}</p>
    <p><b>Place:</b> ${esc(reg.location.town)}, ${esc(reg.location.country)}${reg.location.address ? ` (${esc(reg.location.address)})` : ''}<br/>
       <b>Pin:</b> ${reg.location.lat.toFixed(5)}, ${reg.location.lng.toFixed(5)} (from ${esc(reg.location.source)})<br/>
       <b>Nearest stadium:</b> ${esc(reg.nearestVenue.name)}, ${esc(reg.nearestVenue.city)}, about ${reg.nearestVenue.km} km</p>
    <p><b>Type:</b> ${esc(reg.business.type)}, ${reg.business.rooms} rooms${reg.business.maxGuests ? `, up to ${reg.business.maxGuests} guests` : ''}${reg.business.priceFrom ? `, from ${esc(reg.business.priceFrom)}` : ''}</p>
    ${reg.business.description ? `<p>${esc(reg.business.description)}</p>` : ''}
    ${reg.business.links ? `<p><b>Links:</b> ${esc(reg.business.links)}</p>` : ''}
    <p><b>Files (${reg.files.length})</b>, download links work for 7 days:</p>
    <ul>${links.join('')}</ul>
    <p>Sign-up id: ${esc(reg.id)}. Saved at ${esc(PREFIX + reg.id)}/registration.json</p>`
  const title = `AFCON BnB sign-up: ${reg.business.name} (${reg.location.town})`
  const message = `${reg.owner.name}, ${reg.owner.phone}. ${reg.business.rooms} rooms, about ${reg.nearestVenue.km} km from ${reg.nearestVenue.name}. ${reg.files.length} files uploaded.`
  // In-app bell + email + WhatsApp, each best effort, so a broken email setup alone doesn't hide a sign-up.
  const { notifyAdminsEverywhere } = await import('./gene/admin-notify')
  await notifyAdminsEverywhere({ title, message, html, link: '/api/admin/afcon-hosts', data: { afconHostId: reg.id } })
}

async function hostEmail(reg: AfconHostRegistration): Promise<void> {
  const html = `
    <p>Hi ${esc(reg.owner.name)},</p>
    <p>Thank you for signing up <b>${esc(reg.business.name)}</b> for the free AFCON 2027 promotion on RealEVR Estates.</p>
    <p>We received ${reg.files.length} file${reg.files.length === 1 ? '' : 's'}. Our team will use them to make your promo video, a 360° virtual tour on RealEVR Estates and a video you can share. Promo videos start going out from mid-January 2027.</p>
    <p>We'll contact you on ${esc(reg.owner.phone)} or this email if we need anything else.</p>
    <p>RealEVR Estates<br/>https://estates.realevr.com</p>`
  await sendEmail({ to: reg.owner.email, subject: 'Your free AFCON 2027 BnB sign-up on RealEVR Estates', html })
}

export function registerAfconHostRoutes(app: Express, strictAdminGuard: (req: Request, res: Response, next: NextFunction) => unknown) {
  app.post('/api/afcon-hosts/start', (req: Request, res: Response) => {
    if (overLimit(`start:${ipOf(req)}`, 15, 60 * 60_000)) {
      return res.status(429).json({ message: 'Too many sign-ups from this connection. Please try again in an hour.' })
    }
    const id = nanoid(16)
    res.json({ id, token: tokenFor(id) })
  })

  app.post('/api/afcon-hosts/:id/presign', async (req: Request, res: Response) => {
    const id = authed(req, res)
    if (!id) return
    const parsed = presignSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ message: 'Missing file details' })
    const { kind, name, type, size } = parsed.data
    const problem = afconMediaProblem(kind, type, size)
    if (problem) return res.status(400).json({ message: problem })
    const counts = issuedFor(id)
    // A little slack over the limit so a host can retry a failed file.
    if (counts[kind] >= AFCON_MEDIA_LIMITS[kind].max * 2) {
      return res.status(400).json({ message: `${AFCON_MEDIA_LIMITS[kind].label}: up to ${AFCON_MEDIA_LIMITS[kind].max} files` })
    }
    if (overLimit(`presign:${ipOf(req)}`, 150, 60 * 60_000)) {
      return res.status(429).json({ message: 'Too many uploads from this connection. Please try again later.' })
    }
    try {
      const key = `${prefixFor(id)}${kind}/${nanoid(8)}-${safeName(name)}`
      const upload = await createStagingMultipartUpload(key, type, size, URL_TTL_SECONDS, {
        forceStandardEndpoint: req.body?.standardEndpoint === true,
      })
      counts[kind] += 1
      res.json({ key, ...upload })
    } catch (err) {
      console.error('afcon-hosts presign failed:', err)
      res.status(500).json({ message: 'Could not start the upload. Please try again.' })
    }
  })

  app.post('/api/afcon-hosts/:id/complete', async (req: Request, res: Response) => {
    const id = authed(req, res)
    if (!id) return
    const parsed = completeSchema.safeParse(req.body)
    if (!parsed.success || !parsed.data.key.startsWith(prefixFor(id))) return res.status(400).json({ message: 'Bad upload details' })
    try {
      await completeStagingMultipartUpload(parsed.data.key, parsed.data.uploadId, parsed.data.parts)
      res.json({ ok: true })
    } catch (err) {
      console.error('afcon-hosts complete failed:', err)
      res.status(500).json({ message: 'The upload did not finish. Please try that file again.' })
    }
  })

  app.post('/api/afcon-hosts/:id/abort', async (req: Request, res: Response) => {
    const id = authed(req, res)
    if (!id) return
    const key = req.body?.key
    const uploadId = req.body?.uploadId
    if (typeof key !== 'string' || !key.startsWith(prefixFor(id)) || typeof uploadId !== 'string') return res.json({ ok: true })
    try {
      await abortStagingMultipartUpload(key, uploadId)
    } catch {
      /* best effort */
    }
    res.json({ ok: true })
  })

  app.post('/api/afcon-hosts/:id/submit', async (req: Request, res: Response) => {
    const id = authed(req, res)
    if (!id) return
    const parsed = submitSchema.safeParse(req.body)
    if (!parsed.success) {
      const first = parsed.error.issues[0]
      return res.status(400).json({ message: `Please check: ${first?.path.join(' ') || 'the form'}` })
    }
    const data = parsed.data
    if (!isValidLatLng(data.location.lat, data.location.lng)) return res.status(400).json({ message: 'Please set where the BnB is' })
    const near = nearestVenue(data.location.lat, data.location.lng)
    if (near.km > AFCON_ZONE_KM) {
      return res.status(400).json({
        message: `This place is about ${Math.round(near.km)} km from the nearest AFCON stadium. The free offer is for places within ${AFCON_ZONE_KM} km.`,
      })
    }
    const regKey = `${prefixFor(id)}registration.json`
    if (await readTourObject(regKey).catch(() => null)) return res.status(409).json({ message: 'This sign-up was already sent.' })

    // Every file must sit under this sign-up, be within limits, and exist in S3.
    const perKind: Record<AfconMediaKind, number> = { pano: 0, video: 0, photo: 0 }
    for (const f of data.files) {
      if (!f.key.startsWith(`${prefixFor(id)}${f.kind}/`)) return res.status(400).json({ message: 'A file does not belong to this sign-up' })
      perKind[f.kind] += 1
    }
    for (const k of Object.keys(perKind) as AfconMediaKind[]) {
      if (perKind[k] > AFCON_MEDIA_LIMITS[k].max) return res.status(400).json({ message: `${AFCON_MEDIA_LIMITS[k].label}: up to ${AFCON_MEDIA_LIMITS[k].max} files` })
    }
    if (perKind.pano + perKind.video + perKind.photo === 0) {
      return res.status(400).json({ message: 'Please add at least one 360° photo, video or photo' })
    }
    try {
      const sizes = await Promise.all(data.files.map((f) => s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: f.key })).then((h) => h.ContentLength || 0)))
      data.files.forEach((f, i) => (f.size = sizes[i] || f.size))
    } catch {
      return res.status(400).json({ message: 'One of the files did not finish uploading. Please add it again.' })
    }

    const { token: _t, website: _w, ...rest } = data
    const reg: AfconHostRegistration = {
      ...rest,
      id,
      createdAt: new Date().toISOString(),
      nearestVenue: { id: near.venue.id, name: near.venue.name, city: near.venue.city, km: Math.round(near.km) },
      status: 'new',
    }
    try {
      await writeTourObject(regKey, JSON.stringify(reg, null, 2), 'application/json', 'no-store')
    } catch (err) {
      console.error('afcon-hosts save failed:', err)
      return res.status(500).json({ message: 'Could not save your sign-up. Please try again.' })
    }
    issued.delete(id)
    // Emails are best effort; the sign-up is already saved.
    adminEmail(reg).catch((e) => console.error('afcon-hosts admin email failed:', e))
    hostEmail(reg).catch((e) => console.error('afcon-hosts host email failed:', e))
    res.json({ ok: true, id, nearestVenue: reg.nearestVenue })
  })

  app.get('/api/admin/afcon-hosts', strictAdminGuard, async (_req: Request, res: Response) => {
    try {
      const keys: string[] = []
      let token: string | undefined
      do {
        const page = await s3.send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: PREFIX, ContinuationToken: token }))
        for (const o of page.Contents || []) if (o.Key?.endsWith('/registration.json')) keys.push(o.Key)
        token = page.IsTruncated ? page.NextContinuationToken : undefined
      } while (token)
      const regs = (
        await Promise.all(
          keys.map(async (k) => {
            const buf = await readTourObject(k).catch(() => null)
            try {
              return buf ? (JSON.parse(buf.toString('utf8')) as AfconHostRegistration) : null
            } catch {
              return null
            }
          })
        )
      ).filter(Boolean) as AfconHostRegistration[]
      regs.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      res.json({ count: regs.length, registrations: regs })
    } catch (err) {
      console.error('afcon-hosts admin list failed:', err)
      res.status(500).json({ message: 'Could not list sign-ups' })
    }
  })
}
