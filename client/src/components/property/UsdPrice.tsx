import { useQuery } from '@tanstack/react-query'
import { usdLabel, type UsdRatesLike } from '@shared/usd-price'

interface UsdRatesResponse extends UsdRatesLike {
    asOf: string
    source: string
}

const HOUR_MS = 3_600_000

/** Per-dollar exchange rates from /api/fx/usd, fetched once and shared by every price on the page. Null when none. */
export function useUsdRates(): UsdRatesResponse | null {
    const { data } = useQuery<UsdRatesResponse | null>({
        queryKey: ['/api/fx/usd'],
        queryFn: async () => {
            const res = await fetch('/api/fx/usd')
            if (res.status === 204 || !res.ok) return null
            return (await res.json()) as UsdRatesResponse
        },
        staleTime: HOUR_MS,
        retry: false,
    })
    return data ?? null
}

interface UsdPriceProps {
    price: number | null | undefined
    currency: string | null | undefined
    className?: string
}

/**
 * "about US$400" beside a local price. Renders nothing when the price is already in dollars or no trustworthy rate
 * is available, so a wrong dollar figure is never shown.
 */
export function UsdPrice({ price, currency, className }: UsdPriceProps) {
    const rates = useUsdRates()
    const label = usdLabel(price, currency, rates)
    if (!label) return null
    const asOf = rates?.asOf ? new Date(rates.asOf).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''
    return (
        <span className={className ?? 'text-sm text-muted-foreground'} title={asOf ? `Estimate at the exchange rate of ${asOf}` : 'Estimate'}>
            {label}
        </span>
    )
}
