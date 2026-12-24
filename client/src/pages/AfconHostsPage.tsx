import { useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PageSeo } from '@/components/seo/PageSeo'
import { useToast } from '@/hooks/use-toast'
import { CheckCircle2, Film, Image as ImageIcon, Loader2, LocateFixed, MapPin, Orbit, Trophy, Upload, X } from 'lucide-react'
import {
  AFCON_COUNTRIES,
  AFCON_MEDIA_LIMITS,
  AFCON_SIGNUP,
  AFCON_TOWNS,
  AFCON_VENUES,
  AFCON_ZONE_KM,
  afconMediaProblem,
  nearestVenue,
  parseLatLng,
  type AfconMediaKind,
} from '@shared/afcon'
import { startAfconSignup, submitAfconSignup, uploadAfconFile, type AfconSession } from '@/lib/afcon-upload'

type Country = 'UG' | 'KE' | 'TZ'
type PickedFile = { file: File; kind: AfconMediaKind; progress: number; key?: string; error?: string }
type Pin = { lat: number; lng: number; source: 'gps' | 'map-link' | 'town' }

const TYPES = [
  { value: 'bnb', label: 'BnB' },
  { value: 'guesthouse', label: 'Guest house' },
  { value: 'apartment', label: 'Serviced apartment' },
  { value: 'villa', label: 'Villa or house' },
  { value: 'hotel', label: 'Small hotel' },
  { value: 'lodge', label: 'Lodge' },
  { value: 'campsite', label: 'Campsite' },
  { value: 'other', label: 'Other' },
]

const HOST_CITIES = 'Kampala, Hoima, Nairobi, Dar es Salaam, Arusha and Zanzibar'

const MEDIA_HELP: Record<AfconMediaKind, { icon: typeof Orbit; hint: string; accept: string }> = {
  pano: {
    icon: Orbit,
    hint: 'One 360° photo per room or space, from a 360 camera or a phone panorama app. JPG or PNG.',
    accept: 'image/jpeg,image/png',
  },
  video: {
    icon: Film,
    hint: 'A couple of short walk-through videos, landscape if you can. MP4 or MOV.',
    accept: 'video/mp4,video/quicktime,video/webm,video/3gpp',
  },
  photo: {
    icon: ImageIcon,
    hint: 'A few bright photos: outside, best room, bathroom, view. JPG, PNG or HEIC.',
    accept: 'image/jpeg,image/png,image/webp,image/heic,image/heif',
  },
}

function mb(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(bytes > 100 * 1024 * 1024 ? 0 : 1)} MB`
}

export default function AfconHostsPage() {
  const { toast } = useToast()
  const [business, setBusiness] = useState({ name: '', type: 'bnb', rooms: '', maxGuests: '', priceFrom: '', description: '', links: '' })
  const [owner, setOwner] = useState({ name: '', role: 'owner', phone: '', whatsapp: '', email: '' })
  const [country, setCountry] = useState<Country>('UG')
  const [town, setTown] = useState('')
  const [address, setAddress] = useState('')
  const [mapLink, setMapLink] = useState('')
  const [pin, setPin] = useState<Pin | null>(null)
  const [locating, setLocating] = useState(false)
  const [files, setFiles] = useState<PickedFile[]>([])
  const [consent, setConsent] = useState({ ownsRights: false, promoUse: false, contactOk: false })
  const [honeypot, setHoneypot] = useState('')
  const [busy, setBusy] = useState(false)
  const [stage, setStage] = useState('')
  const [done, setDone] = useState<{ name: string; city: string; km: number } | null>(null)
  const sessionRef = useRef<AfconSession | null>(null)

  const towns = useMemo(() => AFCON_TOWNS.filter((t) => t.country === country), [country])
  const near = pin ? nearestVenue(pin.lat, pin.lng) : null
  const inZone = near ? near.km <= AFCON_ZONE_KM : false

  const counts = useMemo(() => {
    const c: Record<AfconMediaKind, number> = { pano: 0, video: 0, photo: 0 }
    files.forEach((f) => (c[f.kind] += 1))
    return c
  }, [files])

  const totalBytes = files.reduce((a, f) => a + f.file.size, 0)
  const uploadedFraction = totalBytes ? files.reduce((a, f) => a + f.file.size * f.progress, 0) / totalBytes : 0

  function pickTown(name: string) {
    setTown(name)
    const t = towns.find((x) => x.name === name)
    if (t && (!pin || pin.source === 'town')) setPin({ lat: t.lat, lng: t.lng, source: 'town' })
  }

  function useGps() {
    if (!navigator.geolocation) {
      toast({ title: 'Your browser cannot share its location', description: 'Paste a Google Maps link or pick your town instead.' })
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPin({ lat: pos.coords.latitude, lng: pos.coords.longitude, source: 'gps' })
        setLocating(false)
      },
      () => {
        setLocating(false)
        toast({ title: 'Could not get your location', description: 'Paste a Google Maps link or pick your town instead.' })
      },
      { enableHighAccuracy: true, timeout: 15000 }
    )
  }

  function readMapLink(text: string) {
    setMapLink(text)
    const ll = parseLatLng(text)
    if (ll) setPin({ ...ll, source: 'map-link' })
  }

  function addFiles(kind: AfconMediaKind, list: FileList | null) {
    if (!list) return
    const lim = AFCON_MEDIA_LIMITS[kind]
    const room = lim.max - counts[kind]
    const picked = Array.from(list)
    const accepted: PickedFile[] = []
    for (const file of picked.slice(0, Math.max(0, room))) {
      const problem = afconMediaProblem(kind, file.type, file.size)
      if (problem) toast({ title: file.name, description: problem, variant: 'destructive' })
      else accepted.push({ file, kind, progress: 0 })
    }
    if (picked.length > room) toast({ title: `${lim.label}: up to ${lim.max} files`, description: 'Extra files were left out.' })
    setFiles((prev) => [...prev, ...accepted])
  }

  function removeFile(i: number) {
    setFiles((prev) => prev.filter((_, j) => j !== i))
  }

  const formReady =
    business.name.trim().length >= 2 &&
    Number(business.rooms) >= 1 &&
    owner.name.trim().length >= 2 &&
    owner.phone.trim().length >= 7 &&
    /\S+@\S+\.\S+/.test(owner.email) &&
    town.trim().length >= 2 &&
    !!pin &&
    inZone &&
    files.length > 0 &&
    consent.ownsRights &&
    consent.promoUse &&
    consent.contactOk

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!formReady || busy || !pin) return
    setBusy(true)
    try {
      setStage('Starting your sign-up')
      if (!sessionRef.current) sessionRef.current = await startAfconSignup()
      const session = sessionRef.current
      const current = [...files]
      for (let i = 0; i < current.length; i++) {
        const f = current[i]
        if (f.key) continue
        setStage(`Uploading ${i + 1} of ${current.length}: ${f.file.name}`)
        try {
          const key = await uploadAfconFile(session, f.kind, f.file, (p) =>
            setFiles((prev) => prev.map((x) => (x.file === f.file ? { ...x, progress: p, error: undefined } : x)))
          )
          current[i] = { ...f, key, progress: 1 }
          setFiles((prev) => prev.map((x) => (x.file === f.file ? { ...x, key, progress: 1 } : x)))
        } catch (err) {
          const msg = (err as Error).message || 'Upload failed'
          setFiles((prev) => prev.map((x) => (x.file === f.file ? { ...x, error: msg } : x)))
          throw new Error(`${f.file.name} did not upload. Check your connection and press Send again; finished files are kept.`)
        }
      }
      setStage('Saving your sign-up')
      const result = await submitAfconSignup(session, {
        website: honeypot,
        business: {
          name: business.name.trim(),
          type: business.type,
          rooms: Number(business.rooms),
          maxGuests: business.maxGuests ? Number(business.maxGuests) : undefined,
          priceFrom: business.priceFrom.trim(),
          description: business.description.trim(),
          links: business.links.trim(),
        },
        owner: { ...owner, name: owner.name.trim(), phone: owner.phone.trim(), whatsapp: owner.whatsapp.trim(), email: owner.email.trim() },
        location: { country, town: town.trim(), address: address.trim(), lat: pin.lat, lng: pin.lng, source: pin.source },
        files: current.map((f) => ({ key: f.key!, kind: f.kind, name: f.file.name, size: f.file.size })),
        consent,
      })
      setDone(result.nearestVenue)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      toast({ title: 'Not sent yet', description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
      setStage('')
    }
  }

  const seo = (
    <PageSeo
      title="Free AFCON 2027 sign-up for BnBs | RealEVR Estates"
      description={`BnBs within ${AFCON_ZONE_KM} km of the AFCON 2027 stadiums in ${HOST_CITIES} can list free on RealEVR Estates and get a promo video, a 360° tour and a shareable video.`}
      canonicalPath="/afcon-hosts"
    />
  )

  if (done) {
    return (
      <div className="container mx-auto px-6 py-16">
        {seo}
        <div className="max-w-xl mx-auto text-center bg-white rounded-2xl shadow-sm p-10">
          <CheckCircle2 className="h-14 w-14 mx-auto text-green-600 mb-4" />
          <h1 className="text-2xl font-bold mb-3">You're signed up</h1>
          <p className="text-gray-600 mb-2">
            Thank you. <b>{business.name}</b> is about {done.km} km from {done.name}, {done.city}.
          </p>
          <p className="text-gray-600">
            Our team will turn your files into a promo video, a 360° tour on RealEVR Estates and a video you can share. Promo videos start going out from {AFCON_SIGNUP.promoStart}. We've sent a confirmation to {owner.email}.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-gray-50 min-h-screen">
      {seo}
      <section className="bg-gray-950 text-white">
        <div className="container mx-auto px-6 py-14 max-w-5xl">
          <p className="inline-flex items-center gap-2 text-amber-400 text-sm font-semibold uppercase tracking-wider mb-4">
            <Trophy className="h-4 w-4" /> AFCON 2027 · 19 June to 17 July
          </p>
          <h1 className="text-3xl md:text-5xl font-bold leading-tight mb-4">Host AFCON fans. List your BnB free.</h1>
          <p className="text-lg text-gray-300 max-w-3xl mb-6">
            BnBs within {AFCON_ZONE_KM} km of the stadiums in {HOST_CITIES} can sign up free on RealEVR Estates. Send us your 360° photos, a couple of videos and a few photos, and we'll make your promotion.
          </p>
          <div className="grid sm:grid-cols-3 gap-4 max-w-4xl">
            {[
              ['Promo video', `Posted on RealEVR channels from ${AFCON_SIGNUP.promoStart}.`],
              ['360° virtual tour', 'Guests walk through your place on RealEVR Estates before they book.'],
              ['Shareable video', 'Yours to post on WhatsApp, TikTok and Instagram.'],
            ].map(([t, d]) => (
              <div key={t} className="rounded-xl bg-white/5 border border-white/10 p-4">
                <p className="font-semibold text-amber-300">{t}</p>
                <p className="text-sm text-gray-300">{d}</p>
              </div>
            ))}
          </div>
          {AFCON_SIGNUP.deadline && <p className="mt-6 text-amber-300 font-semibold">Sign up by {AFCON_SIGNUP.deadline}.</p>}
        </div>
      </section>

      <form onSubmit={submit} className="container mx-auto px-6 py-10 max-w-3xl space-y-8">
        {/* honeypot: hidden from people, bots fill it */}
        <input type="text" name="website" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} className="hidden" aria-hidden="true" />

        <section className="bg-white rounded-2xl shadow-sm p-6 space-y-4">
          <h2 className="text-xl font-bold">1. Your BnB</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <Label htmlFor="bn">Business name</Label>
              <Input id="bn" value={business.name} onChange={(e) => setBusiness({ ...business, name: e.target.value })} required maxLength={120} />
            </div>
            <div>
              <Label>Type of place</Label>
              <Select value={business.type} onValueChange={(v) => setBusiness({ ...business, type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="rooms">Rooms or units to let</Label>
              <Input id="rooms" type="number" min={1} max={500} value={business.rooms} onChange={(e) => setBusiness({ ...business, rooms: e.target.value })} required />
            </div>
            <div>
              <Label htmlFor="guests">Guests it can sleep (optional)</Label>
              <Input id="guests" type="number" min={1} value={business.maxGuests} onChange={(e) => setBusiness({ ...business, maxGuests: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="price">Price per night from (optional)</Label>
              <Input id="price" placeholder="e.g. UGX 120,000" value={business.priceFrom} onChange={(e) => setBusiness({ ...business, priceFrom: e.target.value })} maxLength={60} />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="desc">What makes it special (optional)</Label>
              <Textarea id="desc" rows={3} maxLength={1500} value={business.description} onChange={(e) => setBusiness({ ...business, description: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="links">Website, Instagram or booking page (optional)</Label>
              <Input id="links" value={business.links} onChange={(e) => setBusiness({ ...business, links: e.target.value })} maxLength={400} />
            </div>
          </div>
        </section>

        <section className="bg-white rounded-2xl shadow-sm p-6 space-y-4">
          <h2 className="text-xl font-bold">2. You</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="on">Your name</Label>
              <Input id="on" value={owner.name} onChange={(e) => setOwner({ ...owner, name: e.target.value })} required maxLength={120} />
            </div>
            <div>
              <Label>You are the</Label>
              <Select value={owner.role} onValueChange={(v) => setOwner({ ...owner, role: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="owner">Owner</SelectItem>
                  <SelectItem value="manager">Manager</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="ph">Phone</Label>
              <Input id="ph" type="tel" placeholder="+256 7..." value={owner.phone} onChange={(e) => setOwner({ ...owner, phone: e.target.value })} required />
            </div>
            <div>
              <Label htmlFor="wa">WhatsApp, if different (optional)</Label>
              <Input id="wa" type="tel" value={owner.whatsapp} onChange={(e) => setOwner({ ...owner, whatsapp: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="em">Email</Label>
              <Input id="em" type="email" value={owner.email} onChange={(e) => setOwner({ ...owner, email: e.target.value })} required maxLength={160} />
            </div>
          </div>
        </section>

        <section className="bg-white rounded-2xl shadow-sm p-6 space-y-4">
          <h2 className="text-xl font-bold">3. Where it is</h2>
          <p className="text-sm text-gray-600">The free offer is for places within {AFCON_ZONE_KM} km of an AFCON stadium.</p>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <Label>Country</Label>
              <Select value={country} onValueChange={(v) => { setCountry(v as Country); setTown(''); if (pin?.source === 'town') setPin(null) }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{AFCON_COUNTRIES.map((c) => <SelectItem key={c.code} value={c.code}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>Nearest town</Label>
              <Select value={town} onValueChange={pickTown}>
                <SelectTrigger><SelectValue placeholder="Pick a town" /></SelectTrigger>
                <SelectContent>{towns.map((t) => <SelectItem key={t.name} value={t.name}>{t.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="addr">Area, street or landmark (optional)</Label>
              <Input id="addr" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} />
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <Button type="button" variant="outline" onClick={useGps} disabled={locating}>
              {locating ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <LocateFixed className="h-4 w-4 mr-2" />}
              I'm at the BnB now: use my location
            </Button>
            <Input placeholder="Or paste a Google Maps link to the BnB" value={mapLink} onChange={(e) => readMapLink(e.target.value)} />
          </div>
          {mapLink && !parseLatLng(mapLink) && (
            <p className="text-sm text-amber-700">That link has no map pin in it. Open the place in Google Maps on a computer and copy the address bar, or use your town.</p>
          )}
          {near && (
            <p className={`flex items-center gap-2 text-sm font-medium ${inZone ? 'text-green-700' : 'text-red-700'}`}>
              <MapPin className="h-4 w-4" />
              About {Math.round(near.km)} km from {near.venue.name}, {near.venue.city}
              {pin?.source === 'town' ? ' (town centre)' : ''}.
              {inZone ? ' You qualify.' : ` That's outside the ${AFCON_ZONE_KM} km zone.`}
            </p>
          )}
        </section>

        <section className="bg-white rounded-2xl shadow-sm p-6 space-y-5">
          <h2 className="text-xl font-bold">4. Your 360° photos, videos and photos</h2>
          <p className="text-sm text-gray-600">Add at least one file. Large videos can take a while on mobile data, so Wi-Fi helps.</p>
          {(Object.keys(AFCON_MEDIA_LIMITS) as AfconMediaKind[]).map((kind) => {
            const lim = AFCON_MEDIA_LIMITS[kind]
            const help = MEDIA_HELP[kind]
            const Icon = help.icon
            return (
              <div key={kind} className="border rounded-xl p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold flex items-center gap-2"><Icon className="h-4 w-4" /> {lim.label} <span className="text-gray-400 font-normal">({counts[kind]} of {lim.max})</span></p>
                    <p className="text-sm text-gray-600">{help.hint} Up to {Math.round(lim.maxBytes / 1024 / 1024)} MB each.</p>
                  </div>
                  <label className={`shrink-0 inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium cursor-pointer hover:bg-gray-50 ${counts[kind] >= lim.max || busy ? 'opacity-50 pointer-events-none' : ''}`}>
                    <Upload className="h-4 w-4" /> Add
                    <input type="file" multiple accept={help.accept} className="hidden" onChange={(e) => { addFiles(kind, e.target.files); e.target.value = '' }} />
                  </label>
                </div>
                {files.some((f) => f.kind === kind) && (
                  <ul className="mt-3 space-y-2">
                    {files.map((f, i) => f.kind !== kind ? null : (
                      <li key={`${f.file.name}-${i}`} className="text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate">{f.file.name} <span className="text-gray-400">{mb(f.file.size)}</span></span>
                          {f.key ? <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" /> : !busy && (
                            <button type="button" onClick={() => removeFile(i)} aria-label={`Remove ${f.file.name}`}><X className="h-4 w-4 text-gray-500" /></button>
                          )}
                        </div>
                        {(busy || f.progress > 0) && !f.key && <Progress value={f.progress * 100} className="h-1.5 mt-1" />}
                        {f.error && <p className="text-red-600">{f.error}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )
          })}
        </section>

        <section className="bg-white rounded-2xl shadow-sm p-6 space-y-4">
          <h2 className="text-xl font-bold">5. Your OK</h2>
          {([
            ['ownsRights', 'I own or manage this place, and I took these photos and videos or have the right to share them.'],
            ['promoUse', 'RealEVR may use and edit these files to make a promo video, a 360° tour on RealEVR Estates and a shareable video, and post them on its website and social media.'],
            ['contactOk', 'RealEVR may contact me by phone, WhatsApp or email about this listing and the AFCON promotion.'],
          ] as const).map(([k, text]) => (
            <label key={k} className="flex items-start gap-3 text-sm">
              <Checkbox checked={consent[k]} onCheckedChange={(v) => setConsent({ ...consent, [k]: v === true })} className="mt-0.5" />
              <span>{text}</span>
            </label>
          ))}
          <p className="text-xs text-gray-500">Signing up is free. Your files stay private until we publish your promotion. See our <a className="underline" href="/privacy">privacy policy</a>.</p>
        </section>

        <div className="space-y-3">
          {busy && (
            <div>
              <p className="text-sm text-gray-600 mb-1">{stage}</p>
              <Progress value={uploadedFraction * 100} />
            </div>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={!formReady || busy}>
            {busy ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Sending</> : 'Send my free sign-up'}
          </Button>
          {!formReady && !busy && (
            <p className="text-sm text-gray-500 text-center">Fill in each part, set where the BnB is, add at least one file and tick the three boxes.</p>
          )}
        </div>

        <section className="pt-4">
          <h2 className="text-lg font-bold mb-3">AFCON 2027 stadiums</h2>
          <ul className="grid sm:grid-cols-2 gap-2 text-sm text-gray-700">
            {AFCON_VENUES.map((v) => <li key={v.id}>{v.name}, {v.city}</li>)}
          </ul>
        </section>
      </form>
    </div>
  )
}
