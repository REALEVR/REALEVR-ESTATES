import { useQuery } from '@tanstack/react-query'
import { LISTING_QUESTIONS, ListingAnswers } from '@shared/listing-questions'

/** "About this home": the owner's answers to the listing questions, grouped the same way they were asked. */
export default function HomeFacts({ propertyId }: { propertyId: number }) {
    const { data } = useQuery<{ answers: ListingAnswers }>({
        queryKey: [`/api/properties/${propertyId}/about`],
        queryFn: () => fetch(`/api/properties/${propertyId}/about`).then((r) => (r.ok ? r.json() : { answers: {} })),
    })
    const answers = data?.answers || {}
    const rows = LISTING_QUESTIONS.filter((q) => answers[q.id] != null)
    if (rows.length < 3) return null
    const sections = Array.from(new Set(rows.map((q) => q.section)))
    return (
        <section className="space-y-4 rounded-2xl border p-5">
            <h2 className="section-title !text-xl">About this home</h2>
            {sections.map((section) => (
                <div key={section}>
                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">{section}</h3>
                    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                        {rows.filter((q) => q.section === section).map((q) => (
                            <div key={q.id} className="text-sm">
                                <dt className="text-muted-foreground">{q.label.replace(/\?$/, '')}</dt>
                                <dd className="font-medium">{Array.isArray(answers[q.id]) ? (answers[q.id] as string[]).join(', ') : String(answers[q.id])}</dd>
                            </div>
                        ))}
                    </dl>
                </div>
            ))}
        </section>
    )
}
