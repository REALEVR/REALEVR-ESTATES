/**
 * AFCON 2027 free BnB sign-up ("AFCON hosts"): the venues, the 200 km zone
 * around them, and the upload limits. Shared by the sign-up page and the
 * server, so both judge a location and a file the same way.
 *
 * Host cities: CAF named Kampala, Hoima, Nairobi, Dar es Salaam, Arusha and
 * Zanzibar (21 Nov 2026). Stadium coordinates are approximate (within a few
 * km), which is plenty for a 200 km radius. Tournament: 19 Jun - 17 Jul 2027.
 */

export const AFCON_ZONE_KM = 200

export interface AfconVenue { id: string; name: string; city: string; country: 'UG' | 'KE' | 'TZ'; lat: number; lng: number }

export const AFCON_VENUES: readonly AfconVenue[] = [
  { id: 'namboole', name: 'Mandela National Stadium (Namboole)', city: 'Kampala', country: 'UG', lat: 0.3507, lng: 32.6608 },
  { id: 'hoima', name: 'Hoima City Stadium', city: 'Hoima', country: 'UG', lat: 1.433, lng: 31.352 },
  { id: 'talanta', name: 'Raila Odinga International Stadium (Talanta)', city: 'Nairobi', country: 'KE', lat: -1.305, lng: 36.788 },
  { id: 'kasarani', name: 'Moi International Sports Centre, Kasarani', city: 'Nairobi', country: 'KE', lat: -1.2219, lng: 36.8917 },
  { id: 'mkapa', name: 'Benjamin Mkapa Stadium', city: 'Dar es Salaam', country: 'TZ', lat: -6.853, lng: 39.273 },
  { id: 'arusha', name: 'Samia Suluhu Hassan Stadium', city: 'Arusha', country: 'TZ', lat: -3.387, lng: 36.683 },
  { id: 'amaan', name: 'Amaan Stadium', city: 'Zanzibar', country: 'TZ', lat: -6.17, lng: 39.215 },
]

export interface AfconTown { name: string; country: 'UG' | 'KE' | 'TZ'; lat: number; lng: number }

/** Towns a host can pick when they can't share a map pin. Town-centre coordinates. */
export const AFCON_TOWNS: readonly AfconTown[] = [
  { name: 'Buikwe', country: 'UG', lat: 0.3375, lng: 33.0106 },
  { name: 'Bukomansimbi', country: 'UG', lat: -0.15, lng: 31.6 },
  { name: 'Buliisa', country: 'UG', lat: 2.0333, lng: 31.4167 },
  { name: 'Busia', country: 'UG', lat: 0.46, lng: 34.09 },
  { name: 'Entebbe', country: 'UG', lat: 0.0512, lng: 32.4637 },
  { name: 'Fort Portal', country: 'UG', lat: 0.671, lng: 30.275 },
  { name: 'Gomba (Kanoni)', country: 'UG', lat: 0.18, lng: 31.89 },
  { name: 'Gulu', country: 'UG', lat: 2.7746, lng: 32.299 },
  { name: 'Hoima', country: 'UG', lat: 1.4331, lng: 31.3524 },
  { name: 'Ibanda', country: 'UG', lat: -0.1333, lng: 30.5 },
  { name: 'Iganga', country: 'UG', lat: 0.6092, lng: 33.4686 },
  { name: 'Jinja', country: 'UG', lat: 0.4244, lng: 33.2042 },
  { name: 'Kagadi', country: 'UG', lat: 0.9378, lng: 30.8089 },
  { name: 'Kakumiro', country: 'UG', lat: 0.7811, lng: 31.3236 },
  { name: 'Kalangala', country: 'UG', lat: -0.31, lng: 32.225 },
  { name: 'Kampala', country: 'UG', lat: 0.3476, lng: 32.5825 },
  { name: 'Kamuli', country: 'UG', lat: 0.9472, lng: 33.1197 },
  { name: 'Kamwenge', country: 'UG', lat: 0.1867, lng: 30.45 },
  { name: 'Kasese', country: 'UG', lat: 0.1833, lng: 30.0833 },
  { name: 'Kayunga', country: 'UG', lat: 0.7025, lng: 32.8886 },
  { name: 'Kibaale', country: 'UG', lat: 0.8, lng: 31.0667 },
  { name: 'Kiboga', country: 'UG', lat: 0.9161, lng: 31.7742 },
  { name: 'Kiryandongo', country: 'UG', lat: 1.88, lng: 32.06 },
  { name: 'Kyenjojo', country: 'UG', lat: 0.6328, lng: 30.6214 },
  { name: 'Kyotera', country: 'UG', lat: -0.63, lng: 31.54 },
  { name: 'Lira', country: 'UG', lat: 2.2499, lng: 32.8999 },
  { name: 'Lugazi', country: 'UG', lat: 0.3833, lng: 32.9333 },
  { name: 'Luweero', country: 'UG', lat: 0.8492, lng: 32.4731 },
  { name: 'Lyantonde', country: 'UG', lat: -0.4031, lng: 31.1578 },
  { name: 'Masaka', country: 'UG', lat: -0.3333, lng: 31.7333 },
  { name: 'Masindi', country: 'UG', lat: 1.6744, lng: 31.715 },
  { name: 'Mbale', country: 'UG', lat: 1.082, lng: 34.175 },
  { name: 'Mbarara', country: 'UG', lat: -0.6072, lng: 30.6545 },
  { name: 'Mityana', country: 'UG', lat: 0.4175, lng: 32.0228 },
  { name: 'Mpigi', country: 'UG', lat: 0.2253, lng: 32.3136 },
  { name: 'Mubende', country: 'UG', lat: 0.5575, lng: 31.395 },
  { name: 'Mukono', country: 'UG', lat: 0.3533, lng: 32.7553 },
  { name: 'Murchison Falls (Paraa)', country: 'UG', lat: 2.2833, lng: 31.5667 },
  { name: 'Nakaseke', country: 'UG', lat: 0.73, lng: 32.42 },
  { name: 'Nakasongola', country: 'UG', lat: 1.3089, lng: 32.4564 },
  { name: 'Rakai', country: 'UG', lat: -0.72, lng: 31.41 },
  { name: 'Sembabule', country: 'UG', lat: -0.0772, lng: 31.4567 },
  { name: 'Soroti', country: 'UG', lat: 1.7146, lng: 33.6111 },
  { name: 'Ssese Islands (Bugala)', country: 'UG', lat: -0.36, lng: 32.24 },
  { name: 'Tororo', country: 'UG', lat: 0.6928, lng: 34.1806 },
  { name: 'Wakiso', country: 'UG', lat: 0.4044, lng: 32.4594 },
  { name: 'Amboseli', country: 'KE', lat: -2.65, lng: 37.26 },
  { name: 'Athi River', country: 'KE', lat: -1.456, lng: 36.978 },
  { name: 'Eldoret', country: 'KE', lat: 0.5143, lng: 35.2698 },
  { name: 'Embu', country: 'KE', lat: -0.5333, lng: 37.45 },
  { name: 'Kajiado', country: 'KE', lat: -1.8524, lng: 36.782 },
  { name: 'Kiambu', country: 'KE', lat: -1.1714, lng: 36.8356 },
  { name: 'Kisumu', country: 'KE', lat: -0.0917, lng: 34.768 },
  { name: 'Kitengela', country: 'KE', lat: -1.476, lng: 36.96 },
  { name: 'Kitui', country: 'KE', lat: -1.3667, lng: 38.0167 },
  { name: 'Limuru', country: 'KE', lat: -1.1, lng: 36.65 },
  { name: 'Maasai Mara (Talek)', country: 'KE', lat: -1.45, lng: 35.22 },
  { name: 'Machakos', country: 'KE', lat: -1.5177, lng: 37.2634 },
  { name: 'Makueni (Wote)', country: 'KE', lat: -1.78, lng: 37.63 },
  { name: 'Meru', country: 'KE', lat: 0.047, lng: 37.649 },
  { name: 'Mombasa', country: 'KE', lat: -4.0435, lng: 39.6682 },
  { name: 'Muranga', country: 'KE', lat: -0.7167, lng: 37.15 },
  { name: 'Nairobi', country: 'KE', lat: -1.2864, lng: 36.8172 },
  { name: 'Naivasha', country: 'KE', lat: -0.7167, lng: 36.4333 },
  { name: 'Nakuru', country: 'KE', lat: -0.3031, lng: 36.08 },
  { name: 'Namanga', country: 'KE', lat: -2.545, lng: 36.79 },
  { name: 'Nanyuki', country: 'KE', lat: 0.0167, lng: 37.0667 },
  { name: 'Narok', country: 'KE', lat: -1.0833, lng: 35.8667 },
  { name: 'Ngong', country: 'KE', lat: -1.36, lng: 36.66 },
  { name: 'Nyahururu', country: 'KE', lat: 0.038, lng: 36.363 },
  { name: 'Nyeri', country: 'KE', lat: -0.4167, lng: 36.95 },
  { name: 'Ruiru', country: 'KE', lat: -1.15, lng: 36.96 },
  { name: 'Thika', country: 'KE', lat: -1.0333, lng: 37.0693 },
  { name: 'Arusha', country: 'TZ', lat: -3.3869, lng: 36.683 },
  { name: 'Babati', country: 'TZ', lat: -4.2117, lng: 35.7475 },
  { name: 'Bagamoyo', country: 'TZ', lat: -6.4422, lng: 38.9036 },
  { name: 'Dar es Salaam', country: 'TZ', lat: -6.7924, lng: 39.2083 },
  { name: 'Dodoma', country: 'TZ', lat: -6.163, lng: 35.7516 },
  { name: 'Jambiani', country: 'TZ', lat: -6.3167, lng: 39.55 },
  { name: 'Karatu', country: 'TZ', lat: -3.3417, lng: 35.6694 },
  { name: 'Kendwa', country: 'TZ', lat: -5.75, lng: 39.29 },
  { name: 'Kibaha', country: 'TZ', lat: -6.7667, lng: 38.9167 },
  { name: 'Kisarawe', country: 'TZ', lat: -6.9, lng: 39.0667 },
  { name: 'Kizimkazi', country: 'TZ', lat: -6.43, lng: 39.47 },
  { name: 'Longido', country: 'TZ', lat: -2.73, lng: 36.69 },
  { name: 'Mafia Island', country: 'TZ', lat: -7.91, lng: 39.66 },
  { name: 'Mkuranga', country: 'TZ', lat: -7.12, lng: 39.2 },
  { name: 'Monduli', country: 'TZ', lat: -3.3, lng: 36.45 },
  { name: 'Morogoro', country: 'TZ', lat: -6.821, lng: 37.661 },
  { name: 'Moshi', country: 'TZ', lat: -3.3349, lng: 37.3404 },
  { name: 'Mto wa Mbu', country: 'TZ', lat: -3.3667, lng: 35.85 },
  { name: 'Mwanga', country: 'TZ', lat: -3.66, lng: 37.58 },
  { name: 'Ngorongoro', country: 'TZ', lat: -3.2, lng: 35.5 },
  { name: 'Nungwi', country: 'TZ', lat: -5.7264, lng: 39.2983 },
  { name: 'Paje', country: 'TZ', lat: -6.2667, lng: 39.5333 },
  { name: 'Pangani', country: 'TZ', lat: -5.4256, lng: 38.9775 },
  { name: 'Pemba (Chake Chake)', country: 'TZ', lat: -5.2459, lng: 39.7666 },
  { name: 'Saadani', country: 'TZ', lat: -6.04, lng: 38.78 },
  { name: 'Same', country: 'TZ', lat: -4.07, lng: 37.73 },
  { name: 'Serengeti (Seronera)', country: 'TZ', lat: -2.45, lng: 34.83 },
  { name: 'Tanga', country: 'TZ', lat: -5.0689, lng: 39.0988 },
  { name: 'Tarangire', country: 'TZ', lat: -3.83, lng: 36.0 },
  { name: 'Usa River', country: 'TZ', lat: -3.3667, lng: 36.85 },
  { name: 'Zanzibar Stone Town', country: 'TZ', lat: -6.1659, lng: 39.2026 },
]

export const AFCON_COUNTRIES = [
  { code: 'UG', name: 'Uganda' },
  { code: 'KE', name: 'Kenya' },
  { code: 'TZ', name: 'Tanzania' },
] as const

export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(bLat - aLat)
  const dLng = toRad(bLng - aLng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function isValidLatLng(lat: unknown, lng: unknown): lat is number {
  return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
}

export function nearestVenue(lat: number, lng: number): { venue: AfconVenue; km: number } {
  let best = { venue: AFCON_VENUES[0], km: Infinity }
  for (const venue of AFCON_VENUES) {
    const km = distanceKm(lat, lng, venue.lat, venue.lng)
    if (km < best.km) best = { venue, km }
  }
  return best
}

export function inAfconZone(lat: number, lng: number): boolean {
  return nearestVenue(lat, lng).km <= AFCON_ZONE_KM
}

/**
 * Reads a lat/lng out of a pasted Google Maps link or plain "lat, lng" text.
 * Handles "@0.35,32.66", "?q=0.35,32.66", "query=..", "ll=.." and "!3d0.35!4d32.66".
 * Short links (maps.app.goo.gl) carry no coordinates, so they return null.
 */
export function parseLatLng(text: string): { lat: number; lng: number } | null {
  const s = (text || '').trim()
  if (!s) return null
  const pats = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll|destination|center)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i,
    /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/,
  ]
  for (const re of pats) {
    const m = s.match(re)
    if (m) {
      const lat = Number(m[1])
      const lng = Number(m[2])
      if (isValidLatLng(lat, lng)) return { lat, lng }
    }
  }
  return null
}

export type AfconMediaKind = 'pano' | 'video' | 'photo'

/** What a host may upload. Sizes in bytes. */
export const AFCON_MEDIA_LIMITS: Record<AfconMediaKind, { label: string; max: number; maxBytes: number; types: readonly string[] }> = {
  pano: { label: '360° photos', max: 20, maxBytes: 60 * 1024 * 1024, types: ['image/jpeg', 'image/png'] },
  video: { label: 'Videos', max: 3, maxBytes: 1024 * 1024 * 1024, types: ['video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp'] },
  photo: { label: 'Photos', max: 10, maxBytes: 25 * 1024 * 1024, types: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'] },
}

export function afconMediaProblem(kind: AfconMediaKind, type: string, size: number): string | null {
  const lim = AFCON_MEDIA_LIMITS[kind]
  if (!lim) return 'Unknown file group'
  if (!lim.types.includes((type || '').toLowerCase())) return `${lim.label}: this file type is not accepted`
  if (!Number.isFinite(size) || size <= 0) return 'The file is empty'
  if (size > lim.maxBytes) return `${lim.label}: each file can be up to ${Math.round(lim.maxBytes / (1024 * 1024))} MB`
  return null
}

/** Shown on the page. Empty deadline means "open now, no closing date yet". */
export const AFCON_SIGNUP = {
  deadline: '',
  promoStart: 'mid-January 2027',
}
