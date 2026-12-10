/** RealEVR's two WhatsApp lines. New members get a tap-to-chat welcome for both (no WhatsApp Business messaging). */
export const REALEVR_WHATSAPP = ['256771891323', '256702742333'] as const

export function welcomeChatText(name?: string | null, role?: string | null) {
    const hi = `Hi RealEVR! I'm ${name ? name.trim() + ', ' : ''}`
    if (role === 'landlord' || role === 'agent') return `${hi}${role === 'agent' ? 'an agent' : 'a landlord'} who just joined RealEVR Estates. I'd like help getting my property promoted.`
    return `${hi}I just joined RealEVR Estates and I'm looking for a place.`
}

export function waLink(number: string, text: string) {
    return `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}

export const displayNumber = (n: string) => `+${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`
