import { Link } from 'wouter'
import { Clapperboard, ShieldCheck, Upload } from 'lucide-react'

const STEPS = [
    { icon: Upload, title: 'List free', text: 'Add photos or a phone video of your home. No fees, no limits.' },
    { icon: Clapperboard, title: 'Get a promo video', text: 'We steady it, light it and turn it into a video with your price and link.' },
    { icon: ShieldCheck, title: 'Share and get paid safely', text: 'Post it on WhatsApp, TikTok, Instagram and Facebook. Tenants pay through RealEVR, straight to you.' },
]

/** Home page: the free-listing offer for owners, brokers, agents and BnB hosts, after the homes (simple mode). */
export default function FreeListingBand() {
    return (
        <section className="px-4 py-6 md:px-8 md:py-10">
            <div className="mx-auto max-w-[1500px] overflow-hidden rounded-[1.75rem] bg-[hsl(222_47%_11%)] px-6 py-8 text-white md:px-12 md:py-12">
                <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
                    <div className="max-w-2xl">
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[hsl(var(--gold))]">
                            Owners · Brokers · Agents · BnB hosts
                        </p>
                        <h2 className="font-display text-3xl font-bold leading-tight tracking-[-0.02em] md:text-5xl">
                            List your property free. Share it as a video.
                        </h2>
                    </div>
                    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                        <Link
                            href="/list-your-property"
                            className="inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-[hsl(var(--gold))] px-7 py-3 text-base font-bold text-[hsl(var(--gold-foreground))] transition hover:brightness-105"
                        >
                            List free now
                        </Link>
                        <Link
                            href="/agent/register"
                            className="inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-white/30 px-7 py-3 text-base font-semibold text-white transition hover:bg-white/10"
                        >
                            Become an agent, free
                        </Link>
                        <Link
                            href="/developers"
                            className="inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-white/30 px-7 py-3 text-base font-semibold text-white transition hover:bg-white/10"
                        >
                            Show our homes on your site
                        </Link>
                    </div>
                </div>
                <ol className="mt-8 grid gap-4 md:grid-cols-3">
                    {STEPS.map((s, i) => (
                        <li key={s.title} className="rounded-2xl bg-white/[0.06] p-5">
                            <div className="mb-3 flex items-center gap-3">
                                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[hsl(var(--gold))] text-sm font-bold text-[hsl(var(--gold-foreground))]">
                                    {i + 1}
                                </span>
                                <s.icon className="h-5 w-5 text-[hsl(var(--gold))]" aria-hidden="true" />
                            </div>
                            <p className="font-semibold">{s.title}</p>
                            <p className="mt-1 text-sm leading-relaxed text-white/75">{s.text}</p>
                        </li>
                    ))}
                </ol>
            </div>
        </section>
    )
}
