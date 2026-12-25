import { useEffect, useMemo } from 'react'
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Link } from 'wouter'
import type { Property } from '@shared/schema'
import { hasPin, type Bounds } from '@shared/areas'

/** Where the map opens when no listing has a pin yet: Kampala, where most listings are. */
const FALLBACK_CENTER: [number, number] = [0.32, 32.58]
const FALLBACK_ZOOM = 12
const MAX_FIT_ZOOM = 15

/** "UGX 1,200,000" -> "UGX 1.2M": short enough for a pin on a phone screen. */
export function shortPrice(price: number | null | undefined, currency: string | null | undefined): string {
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return 'Ask'
    const cur = (currency || 'UGX').toUpperCase()
    const units: Array<[number, string]> = [
        [1e9, 'B'],
        [1e6, 'M'],
        [1e3, 'K'],
    ]
    for (const [size, suffix] of units) {
        if (price >= size) return `${cur} ${Number((price / size).toFixed(price / size >= 100 ? 0 : 1))}${suffix}`
    }
    return `${cur} ${price}`
}

function escapeHtml(s: string): string {
    return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
}

function priceIcon(label: string, active: boolean): L.DivIcon {
    return L.divIcon({
        className: '',
        html: `<div style="transform:translate(-50%,-100%);display:inline-block;white-space:nowrap;padding:3px 8px;border-radius:999px;font:600 12px/1.3 system-ui,sans-serif;background:${active ? '#FF5A5F' : '#fff'};color:${active ? '#fff' : '#111827'};border:1px solid ${active ? '#FF5A5F' : '#d1d5db'};box-shadow:0 1px 4px rgba(0,0,0,.3)">${escapeHtml(label)}</div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
    })
}

type Pinned = Property & { latitude: number; longitude: number }

function FitToPins({ pins, enabled }: { pins: Pinned[]; enabled: boolean }) {
    const map = useMap()
    const key = pins.map((p) => p.id).join(',')
    useEffect(() => {
        if (!enabled || pins.length === 0) return
        if (pins.length === 1) {
            map.setView([pins[0].latitude, pins[0].longitude], MAX_FIT_ZOOM)
            return
        }
        map.fitBounds(L.latLngBounds(pins.map((p) => [p.latitude, p.longitude] as [number, number])), { padding: [40, 40], maxZoom: MAX_FIT_ZOOM })
        // Refit only when the set of pins changes, not on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, enabled, map])
    return null
}

function BoundsWatcher({ onChange }: { onChange: (b: Bounds) => void }) {
    const map = useMapEvents({
        moveend: () => report(),
    })
    const report = () => {
        const b = map.getBounds()
        onChange({ south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() })
    }
    useEffect(() => {
        report()
        // Report the first view once the map is ready.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    return null
}

export interface ListingsMapProps {
    listings: Property[]
    height?: number | string
    /** Called with the visible area whenever the map stops moving. */
    onBoundsChange?: (b: Bounds) => void
    /** Zoom to fit the pins when they change (off once the visitor starts exploring, if the page wants). */
    fitToPins?: boolean
    activeId?: number | null
    onSelect?: (id: number) => void
}

/**
 * Homes on a free OpenStreetMap map. Only listings with their own saved latitude and longitude get a pin; nothing
 * is placed from a guessed address, so a pin always means "the owner put this home here".
 */
export default function ListingsMap({ listings, height = 420, onBoundsChange, fitToPins = true, activeId, onSelect }: ListingsMapProps) {
    const pins = useMemo(() => listings.filter((p): p is Pinned => hasPin(p)), [listings])
    const start: [number, number] = pins.length ? [pins[0].latitude, pins[0].longitude] : FALLBACK_CENTER

    return (
        <div className="isolate overflow-hidden rounded-xl border border-border" style={{ height }}>
            <MapContainer center={start} zoom={FALLBACK_ZOOM} style={{ height: '100%', width: '100%' }} scrollWheelZoom={false}>
                <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <FitToPins pins={pins} enabled={fitToPins} />
                {onBoundsChange && <BoundsWatcher onChange={onBoundsChange} />}
                {pins.map((p) => (
                    <Marker
                        key={p.id}
                        position={[p.latitude, p.longitude]}
                        icon={priceIcon(shortPrice(p.price, p.currency), activeId === p.id)}
                        eventHandlers={{ click: () => onSelect?.(p.id) }}
                    >
                        <Popup>
                            <div className="w-48">
                                {p.imageUrl && <img src={p.imageUrl} alt="" loading="lazy" className="mb-2 h-24 w-full rounded object-cover" />}
                                <Link href={`/property/${p.id}`} className="font-semibold text-foreground hover:underline">
                                    {p.title}
                                </Link>
                                <div className="text-xs text-muted-foreground">{p.location}</div>
                                <div className="mt-1 text-sm font-semibold">
                                    {typeof p.price === 'number' ? `${p.currency || 'UGX'} ${p.price.toLocaleString()}` : 'Price on request'}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                    {p.bedrooms} bed · {p.bathrooms} bath
                                </div>
                            </div>
                        </Popup>
                    </Marker>
                ))}
            </MapContainer>
        </div>
    )
}
