import { Link } from 'wouter'
import { PageSeo } from '@/components/seo/PageSeo'
import { COMPANY } from '@shared/company'

const SITE = 'https://estates.realevr.com'
const MCP_URL = `${SITE}/mcp`

function Code({ children }: { children: string }) {
    return <pre className="overflow-x-auto rounded-lg bg-muted p-4 text-xs leading-relaxed">{children}</pre>
}

const TOOLS: Array<[string, string]> = [
    ['Search homes', 'Find available rentals, BnBs, homes for sale and bank sales by place, type, bedrooms, price or a plain description. Each result links to its listing page.'],
    ['Get one listing', 'The full public details of one home: price, rooms, size, amenities, description and its page.'],
    ['List places with homes', 'The countries and cities where homes are listed, with how many in each.'],
    ['Real estate facts and news', 'Plain answers about renting, buying and property rules in African countries, with their sources.'],
]

const EXAMPLES = [
    'Find a two bedroom apartment in Kololo under 3 million shillings a month.',
    'Show me furnished BnBs in Nairobi with parking.',
    'Which cities does RealEVR have homes in?',
    'Can foreigners buy land in Uganda?',
]

/**
 * How to use RealEVR Estates inside Claude and ChatGPT, and the public description both app directories ask for
 * (server/ai-discovery.ts, server/assistants/mcp.ts).
 */
export default function AiAssistantsPage() {
    return (
        <div className="container mx-auto max-w-3xl px-4 py-12 space-y-10">
            <PageSeo
                title="Use RealEVR Estates in Claude and ChatGPT"
                description="Search real, available homes in Africa from Claude or ChatGPT. Free, no account needed, and every home links to its 360° virtual tour."
                canonicalPath="/ai-assistants"
            />
            <header className="space-y-3">
                <h1 className="text-3xl font-display font-bold">Use RealEVR Estates in Claude and ChatGPT</h1>
                <p className="text-muted-foreground">
                    Ask your AI assistant for a home and it searches the homes that are available on RealEVR Estates right now.
                    Every answer links to the listing page, where you can walk through the 360° tour, see the photos and map, and
                    contact the owner. It is free and you don't need a RealEVR account.
                </p>
            </header>

            <section className="space-y-3">
                <h2 className="text-xl font-semibold">Add it to Claude</h2>
                <ol className="list-decimal pl-6 space-y-1 text-sm">
                    <li>In Claude, open <strong>Settings</strong>, then <strong>Connectors</strong>.</li>
                    <li>Find <strong>RealEVR Estates</strong> in the directory and select <strong>Connect</strong>. If it isn't listed yet, choose <strong>Add custom connector</strong> and paste the address below.</li>
                    <li>Start a chat and ask for a home.</li>
                </ol>
                <Code>{MCP_URL}</Code>
            </section>

            <section className="space-y-3">
                <h2 className="text-xl font-semibold">Add it to ChatGPT</h2>
                <ol className="list-decimal pl-6 space-y-1 text-sm">
                    <li>In ChatGPT, open the <strong>Apps</strong> directory and search for <strong>RealEVR Estates</strong>.</li>
                    <li>Select it, then <strong>Connect</strong>. No sign-in is needed.</li>
                    <li>Mention RealEVR Estates in a chat, or just ask for a home and pick it from the suggestions.</li>
                </ol>
            </section>

            <section className="space-y-3">
                <h2 className="text-xl font-semibold">What it can do</h2>
                <ul className="space-y-2 text-sm">
                    {TOOLS.map(([name, what]) => (
                        <li key={name}>
                            <strong>{name}.</strong> {what}
                        </li>
                    ))}
                </ul>
                <p className="text-sm text-muted-foreground">It only reads. It can't book, pay, message anyone or change anything on RealEVR.</p>
            </section>

            <section className="space-y-3">
                <h2 className="text-xl font-semibold">Things to ask</h2>
                <ul className="list-disc pl-6 space-y-1 text-sm">
                    {EXAMPLES.map((e) => (
                        <li key={e}>{e}</li>
                    ))}
                </ul>
            </section>

            <section className="space-y-3">
                <h2 className="text-xl font-semibold">Your data</h2>
                <p className="text-sm">
                    The assistant sends RealEVR only the search you asked for, such as a place, a price or a question. RealEVR doesn't
                    receive your name, your account or the rest of your conversation, and doesn't save your searches. The
                    address of the computer that sends each request (usually Anthropic's or OpenAI's, not yours) is held in
                    memory for one minute to keep the service fair for everyone, then forgotten. Results show only what any visitor can see on the website: never an owner's
                    phone number or email. See the <Link href="/privacy" className="text-accent hover:underline">Privacy Policy</Link> and{' '}
                    <Link href="/terms" className="text-accent hover:underline">Terms</Link>.
                </p>
            </section>

            <section className="space-y-3">
                <h2 className="text-xl font-semibold">For developers and other AI tools</h2>
                <p className="text-sm">
                    Any MCP client (Claude Code, Cursor, the MCP Inspector) can connect to <code>{MCP_URL}</code> over Streamable HTTP,
                    with no sign-in. The same search is a plain REST API described at <a href="/openapi.json" className="text-accent hover:underline">/openapi.json</a>.
                    Both are free and read-only, up to 60 requests a minute from one address. To show listings on your own site,
                    see the <Link href="/developers" className="text-accent hover:underline">developer page</Link>.
                </p>
                <Code>{`curl -X POST ${MCP_URL} -H 'content-type: application/json' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`}</Code>
            </section>

            <section className="space-y-2 text-sm">
                <h2 className="text-xl font-semibold">Help</h2>
                <p>
                    Something wrong or missing? Email <a href={`mailto:${COMPANY.emails.support}`} className="text-accent hover:underline">{COMPANY.emails.support}</a>{' '}
                    or use the <Link href="/contact" className="text-accent hover:underline">contact page</Link>.
                </p>
            </section>
        </div>
    )
}
