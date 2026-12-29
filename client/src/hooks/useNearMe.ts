import { useCallback, useMemo, useState } from 'react'
import { usePlace } from '@/lib/place'
import { nearestFirst, type LatLng } from '@shared/nearby'

export type NearMeStatus = 'idle' | 'asking' | 'denied' | 'unavailable'

/**
 * "Homes near me". The browser is asked for the position only when the visitor taps
 * the button, never on page load. Once shared, the position is kept with the rest of
 * the visitor's place (lib/place.tsx), so the next visit is already sorted.
 */
export function useNearMe() {
    const { place, shareLocation } = usePlace()
    const [status, setStatus] = useState<NearMeStatus>('idle')

    const from: LatLng | null = useMemo(
        () =>
            place.source === 'geo' && typeof place.lat === 'number' && typeof place.lng === 'number'
                ? { lat: place.lat, lng: place.lng }
                : null,
        [place.source, place.lat, place.lng],
    )

    const ask = useCallback(async () => {
        setStatus('asking')
        const result = await shareLocation()
        setStatus(result === 'ok' ? 'idle' : result)
        return result
    }, [shareLocation])

    const sort = useCallback(
        <T extends { latitude?: number | null; longitude?: number | null; location?: string | null }>(list: T[]) =>
            from ? nearestFirst(list, from) : list.map((item) => ({ item, km: null as number | null })),
        [from],
    )

    return { from, active: !!from, status, ask, sort }
}
