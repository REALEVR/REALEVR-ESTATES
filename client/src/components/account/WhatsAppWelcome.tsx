import { useState } from 'react'
import { MessageCircle, X } from 'lucide-react'
import { REALEVR_WHATSAPP, displayNumber, waLink, welcomeChatText } from '@shared/whatsapp-contacts'

/** Welcome card with tap-to-chat buttons for both RealEVR WhatsApp lines. Dismissible when `dismissKey` is given. */
export default function WhatsAppWelcome({ name, role, dismissKey }: { name?: string | null; role?: string | null; dismissKey?: string }) {
    const storageKey = dismissKey ? `wa-welcome:${dismissKey}` : null
    const [hidden, setHidden] = useState(() => !!storageKey && typeof window !== 'undefined' && localStorage.getItem(storageKey) === '1')
    if (hidden) return null
    const text = welcomeChatText(name, role)
    return (
        <div className="relative rounded-2xl border border-[#25D366]/40 bg-[#25D366]/5 p-4 text-left">
            {storageKey && (
                <button type="button" aria-label="Hide" className="absolute right-2 top-2 rounded-full p-1 text-muted-foreground hover:bg-muted"
                    onClick={() => { localStorage.setItem(storageKey, '1'); setHidden(true) }}>
                    <X className="h-4 w-4" />
                </button>
            )}
            <p className="font-semibold text-foreground">Welcome to RealEVR{name ? `, ${name.split(' ')[0]}` : ''}!</p>
            <p className="mt-1 text-sm text-muted-foreground">Say hi to our team on WhatsApp. Save these numbers: we help with listings, promo videos and tenants.</p>
            <div className="mt-3 flex flex-wrap gap-2">
                {REALEVR_WHATSAPP.map((n) => (
                    <a key={n} href={waLink(n, text)} target="_blank" rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#25D366] px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
                        <MessageCircle className="h-4 w-4" /> {displayNumber(n)}
                    </a>
                ))}
            </div>
        </div>
    )
}
