import { useQuery } from '@tanstack/react-query'
import type { ListingAnswers } from '@shared/listing-questions'
import { buildKeyTerms } from '@shared/listing-page'
import type { Property } from '@shared/schema'

interface ListingKeyTermsProps {
    property: Pick<Property, 'id' | 'squareMeters' | 'availableFrom' | 'category'>
}

/** Same query (and cache) as HomeFacts: the owner's answers to the listing questions. */
export function useListingAnswers(propertyId: number): ListingAnswers {
    const { data } = useQuery<{ answers: ListingAnswers }>({
        queryKey: [`/api/properties/${propertyId}/about`],
        queryFn: () => fetch(`/api/properties/${propertyId}/about`).then((r) => (r.ok ? r.json() : { answers: {} })),
    })
    return data?.answers || {}
}

/**
 * The terms people ask first: floor area, deposit, rent paid upfront, shortest lease and when it opens. Each appears only
 * when the listing has it; with none, nothing is shown.
 */
export default function ListingKeyTerms({ property }: ListingKeyTermsProps) {
    const answers = useListingAnswers(property.id)
    const terms = buildKeyTerms(property, answers, new Date().toISOString().slice(0, 10))
    if (terms.length === 0) return null
    return (
        <section aria-label="Key terms" className="mb-4">
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3">
                {terms.map((t) => (
                    <div key={t.id} className="bg-card px-3 py-2.5" data-testid={`key-term-${t.id}`}>
                        <dt className="text-xs text-muted-foreground">{t.label}</dt>
                        <dd className="text-sm font-semibold text-foreground">{t.value}</dd>
                    </div>
                ))}
            </dl>
        </section>
    )
}
