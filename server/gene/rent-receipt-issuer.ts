/**
 * The one place a real EFRIS link for RENT receipts plugs in.
 *
 * A URA rent receipt must be issued under the LANDLORD's own TIN, so RealEVR can only issue it automatically once it has
 * a system-to-system link that URA allows to act for many taxpayers: either RealEVR's own accreditation as an EFRIS
 * integrator, or an accredited integrator's API. Until then the issuer below answers 'not_connected' and nothing is ever
 * presented as a URA receipt; the landlord issues it in URA's app or portal from the details Estates prepares
 * (./efris-receipt-helper.ts).
 *
 * To connect a provider later: write a RentReceiptIssuer that calls its API and returns the fiscal document number URA
 * gave back, then call setRentReceiptIssuer() once at start-up. Nothing else in RentRail needs to change.
 */

export interface RentReceiptRequest {
    landlordTin: string
    buyerName: string
    description: string
    amount: number
    currency: string
    paidOn: string // YYYY-MM-DD
    paymentMethod: string
    reference: string // RentRail txRef, so a retry can't issue twice
}

export type RentReceiptResult =
    | { status: 'issued'; receiptNo: string; issuedAt: string; provider: string }
    | { status: 'not_connected' }
    | { status: 'failed'; error: string }

export interface RentReceiptIssuer {
    name: string
    issue(request: RentReceiptRequest): Promise<RentReceiptResult>
}

const notConnected: RentReceiptIssuer = {
    name: 'none',
    issue: async () => ({ status: 'not_connected' }),
}

let current: RentReceiptIssuer = notConnected

export function setRentReceiptIssuer(issuer: RentReceiptIssuer): void {
    current = issuer
}

export function getRentReceiptIssuer(): RentReceiptIssuer {
    return current
}

export function rentReceiptIssuerConnected(): boolean {
    return current !== notConnected
}
