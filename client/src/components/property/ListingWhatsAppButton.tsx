import { MessageCircle } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { logAgentSignal } from '@/hooks/useAgent'
import { useKevinWhatsapp } from '@/components/kevin/useKevinWhatsapp'
import { countryByCode } from '@shared/africa'
import { listingEnquiryText, pickWhatsAppContact, waHref, type WhatsAppContact } from '@shared/listing-page'
import type { Property, User } from '@shared/schema'

interface UseListingWhatsAppArgs {
    property: Property
    owner: Pick<User, 'phoneNumber'> | null
    isBnB: boolean
    bookingConfirmed: boolean
}

export function useListingWhatsApp({ property, owner, isBnB, bookingConfirmed }: UseListingWhatsAppArgs): WhatsAppContact | null {
    const realevrNumber = useKevinWhatsapp()
    return pickWhatsAppContact({
        isBnB,
        bookingConfirmed,
        hostPhone: property.hostPhone,
        ownerContactPhone: property.ownerContactPhone,
        ownerPhone: owner?.phoneNumber,
        dial: countryByCode(property.country)?.dial,
        realevrNumber,
    })
}

interface ListingWhatsAppButtonProps {
    property: Property
    contact: WhatsAppContact
    isBnB: boolean
    /** "full" for the desktop action row, "icon" for the phone booking bar. */
    variant?: 'full' | 'icon'
}

/** One tap to a WhatsApp chat with the message already written: which home, where, and its link. */
export default function ListingWhatsAppButton({ property, contact, isBnB, variant = 'full' }: ListingWhatsAppButtonProps) {
    const { user } = useAuth()
    const url = `${window.location.origin}/property/${property.id}`
    const href = waHref(contact.number, listingEnquiryText(property, url, user?.fullName))
    const label = contact.who === 'realevr' ? 'WhatsApp RealEVR about this home' : isBnB ? 'WhatsApp the host' : 'WhatsApp the agent'
    const onClick = () => {
        if (user) logAgentSignal(property.id, 'inquired')
    }

    if (variant === 'icon') {
        return (
            <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClick}
                aria-label={label}
                title={label}
                data-testid="listing-whatsapp-icon"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#128C7E] text-white shadow-sm hover:bg-[#0E6F64] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#128C7E] focus-visible:ring-offset-2"
            >
                <MessageCircle className="h-5 w-5" fill="white" strokeWidth={0} aria-hidden="true" />
            </a>
        )
    }
    return (
        <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClick}
            data-testid="listing-whatsapp"
            className="inline-flex h-10 items-center gap-2 rounded-md bg-[#128C7E] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[#0E6F64] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#128C7E] focus-visible:ring-offset-2"
        >
            <MessageCircle className="h-4 w-4" fill="white" strokeWidth={0} aria-hidden="true" />
            {contact.who === 'realevr' ? 'WhatsApp us' : 'WhatsApp'}
        </a>
    )
}
