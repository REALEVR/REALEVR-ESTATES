import { PageSeo } from '@/components/seo/PageSeo'

const base = typeof window !== 'undefined' ? window.location.origin : 'https://estates.realevr.com'

function Code({ children }: { children: string }) {
    return <pre className="overflow-x-auto rounded-lg bg-muted p-4 text-xs leading-relaxed">{children}</pre>
}

/** Public API and embed docs for partner sites (server/public-api.ts). */
export default function Developers() {
    return (
        <div className="container mx-auto max-w-3xl px-4 py-12 space-y-10">
            <PageSeo
                title="RealEVR Estates API — show our listings on your site"
                description="Free, read-only API and embeddable listing cards with promo videos. Show available homes from RealEVR Estates on your website or app."
                canonicalPath="/developers"
            />
            <header className="space-y-3">
                <h1 className="text-3xl font-display font-bold">Show RealEVR listings anywhere</h1>
                <p className="text-muted-foreground">
                    A free, read-only API for websites, apps and social tools. No key needed. Every listing comes with
                    its photos, video walk-through, a vertical promo video and a link back to the home, where viewers
                    pay safely through RealEVR. Add <code>?ref=yourname</code> to any call so the links credit you.
                </p>
            </header>

            <section className="space-y-3">
                <h2 className="text-xl font-semibold">1. Embed a listing card</h2>
                <p className="text-sm text-muted-foreground">Paste this where you want the card. It plays the promo video and links to the listing.</p>
                <Code>{`<iframe src="${base}/embed/listing/123?ref=yourname"
        width="400" height="640" style="border:0;border-radius:12px"
        loading="lazy" title="Home on RealEVR Estates"></iframe>`}</Code>
                <p className="text-sm text-muted-foreground">
                    Sites that support oEmbed (WordPress and most CMSs) show the card when you paste a listing link:
                    <code className="ml-1">{`${base}/api/oembed?url=${base}/property/123`}</code>
                </p>
            </section>

            <section className="space-y-3">
                <h2 className="text-xl font-semibold">2. List available homes</h2>
                <Code>{`GET ${base}/api/public/v1/listings?category=rental_units&location=kampala&limit=20&offset=0

category: rental_units | for_sale | bank_sales | bnbs
limit: 1–50 (default 20)`}</Code>
                <Code>{`{
  "total": 84, "limit": 20, "offset": 0,
  "listings": [{
    "id": 123, "title": "2 bedroom apartment", "category": "rental_units",
    "location": "Kira, Kampala", "price": 900000, "currency": "UGX",
    "priceLabel": "UGX 900,000 / month", "availability": "AVAILABLE NOW",
    "bedrooms": 2, "bathrooms": 1, "imageUrl": "https://…",
    "videos": [{ "url": "https://…mp4", "posterUrl": "https://…jpg" }],
    "promoVideo": { "url": "https://…mp4", "posterUrl": "https://…jpg" },
    "url": "${base}/property/123?ref=yourname",
    "embedUrl": "${base}/embed/listing/123?ref=yourname"
  }]
}`}</Code>
            </section>

            <section className="space-y-3">
                <h2 className="text-xl font-semibold">3. One listing, and ready-made share links</h2>
                <Code>{`GET ${base}/api/public/v1/listings/123
GET ${base}/api/public/v1/listings/123/share`}</Code>
                <p className="text-sm text-muted-foreground">
                    The share call returns the caption (with the link), the promo video and links for WhatsApp,
                    Facebook, X, Telegram, LinkedIn and email. For Instagram and TikTok, post the video and paste the
                    caption.
                </p>
            </section>

            <section className="space-y-2 text-sm text-muted-foreground">
                <h2 className="text-xl font-semibold text-foreground">Fair use</h2>
                <p>Up to 120 requests a minute per visitor. Responses are cached for two minutes. Only available homes are listed, and owners' contact details are never shared: people reach owners and pay through RealEVR.</p>
            </section>
        </div>
    )
}
