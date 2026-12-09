/** RealEVR's two WhatsApp lines. New members get a tap-to-chat welcome for both (no WhatsApp Business messaging). */
export const REALEVR_WHATSAPP = ['256771891323', '256702742333'] as const

export function welcomeChatText(name?: string | null, role?: string | null) {
    const who = role === 'landlord' ? 'a landlord' : role === 'agent' ? 'an agent' : 'a new member'
    return `Hi RealEVR! I'm ${name ? name.trim() + ', ' : ''}${who} who just joined RealEVR Estates. I'd like help getting my property promoted.`
}

export function waLink(number: string, text: string) {
    return `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}

export const displayNumber = (n: string) => `+${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`
