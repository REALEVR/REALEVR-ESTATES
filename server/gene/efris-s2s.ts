/**
 * Direct system-to-system (S2S) link to URA's EFRIS, as a RentReceiptIssuer (./rent-receipt-issuer.ts).
 *
 * STATUS: built and tested only against a local stand-in for URA (scripts/efris-mock-test.ts). It has NOT been run
 * against URA's own test server, because that needs credentials URA issues during onboarding: a registered device
 * number per taxpayer (here, per landlord TIN), and a key pair whose public part URA records (its "thumbprint").
 * It is OFF unless EFRIS_S2S_ENABLED=1 and those credentials are set, so the live site behaves as before.
 *
 * PROTOCOL (from URA's public descriptions of EFRIS S2S; every point marked CONFIRM must be checked against URA's
 * Interface Design guide when RealEVR is onboarded, since URA's spec isn't published openly):
 *  - One endpoint takes every request as JSON: { data, globalInfo, returnStateInfo }. globalInfo.interfaceCode says
 *    what the request is: T101 server time, T104 symmetric key, T109 upload an invoice or receipt.
 *  - T104's answer carries an AES key, encrypted with the client's RSA public key (CONFIRM field name and padding).
 *  - After that, request content is JSON, AES-encrypted (CONFIRM: AES/ECB/PKCS5), base64-encoded, and signed with the
 *    client's RSA private key (CONFIRM: SHA1withRSA over the base64 content).
 *  - T109's answer gives the fiscal document number (basicInformation.invoiceNo), its verification code
 *    (antifakeCode) and a QR code string (summary.qrCode).
 */
import crypto from 'crypto'
import type { RentReceiptIssuer, RentReceiptRequest, RentReceiptResult } from './rent-receipt-issuer'

export interface EfrisS2SConfig {
    url: string // URA's S2S endpoint (test or production)
    privateKeyPem: string // RealEVR's RSA private key; its public part is registered with URA
    deviceNoFor: (landlordTin: string) => string | undefined // the EFRIS device number URA registered for that TIN
    fetchImpl?: typeof fetch
    now?: () => Date
}

// CONFIRM with URA: these codes describe a non-VAT receipt for rent paid by mobile money.
export const RENT_CODES = {
    invoiceKind: '2', // 1 = invoice (VAT-registered seller), 2 = receipt
    invoiceType: '1', // 1 = original
    dataSource: '103', // 103 = system-to-system (WebService API)
    invoiceIndustryCode: '101', // 101 = general industry
    buyerType: '1', // 1 = individual / business-to-consumer
    taxCategoryCode: '03', // exempt (residential rent is VAT-exempt in Uganda)
    taxRate: '-',
    paymentMode: '105', // mobile money
    unitOfMeasure: '101', // per item
    goodsCategoryId: '', // the EFRIS commodity code for residential rent, set at onboarding
}

const two = (n: number) => String(n).padStart(2, '0')
/** EFRIS dates read "yyyy-MM-dd HH:mm:ss", in Kampala time. */
export function efrisTime(d: Date): string {
    const k = new Date(d.getTime() + 3 * 3600_000) // Africa/Kampala is UTC+3 all year
    return `${k.getUTCFullYear()}-${two(k.getUTCMonth() + 1)}-${two(k.getUTCDate())} ${two(k.getUTCHours())}:${two(k.getUTCMinutes())}:${two(k.getUTCSeconds())}`
}

export function aesEncrypt(keyB64: string, plain: string): string {
    const key = Buffer.from(keyB64, 'base64')
    const c = crypto.createCipheriv(`aes-${key.length * 8}-ecb`, key, null)
    return Buffer.concat([c.update(plain, 'utf8'), c.final()]).toString('base64')
}

export function aesDecrypt(keyB64: string, cipherB64: string): string {
    const key = Buffer.from(keyB64, 'base64')
    const d = crypto.createDecipheriv(`aes-${key.length * 8}-ecb`, key, null)
    return Buffer.concat([d.update(Buffer.from(cipherB64, 'base64')), d.final()]).toString('utf8')
}

export function sign(privateKeyPem: string, contentB64: string): string {
    return crypto.createSign('RSA-SHA1').update(contentB64, 'utf8').sign(privateKeyPem, 'base64')
}

/** The payload URA records for one rent receipt. */
export function buildRentReceiptContent(req: RentReceiptRequest, deviceNo: string, issuedAt: Date) {
    const amount = req.amount.toFixed(2)
    return {
        sellerDetails: { tin: req.landlordTin, ninBrn: '', legalName: '', businessName: '', address: '', mobilePhone: '', linePhone: '', emailAddress: '', placeOfBusiness: '', referenceNo: req.reference },
        basicInformation: {
            invoiceNo: '',
            antifakeCode: '',
            deviceNo,
            issuedDate: efrisTime(issuedAt),
            operator: 'RealEVR Estates',
            currency: req.currency,
            oriInvoiceId: '',
            invoiceType: RENT_CODES.invoiceType,
            invoiceKind: RENT_CODES.invoiceKind,
            dataSource: RENT_CODES.dataSource,
            invoiceIndustryCode: RENT_CODES.invoiceIndustryCode,
        },
        buyerDetails: { buyerTin: '', buyerNinBrn: '', buyerLegalName: req.buyerName, buyerType: RENT_CODES.buyerType, buyerReferenceNo: req.reference },
        goodsDetails: [
            {
                item: req.description,
                itemCode: 'RENT',
                qty: '1',
                unitOfMeasure: RENT_CODES.unitOfMeasure,
                unitPrice: amount,
                total: amount,
                taxRate: RENT_CODES.taxRate,
                tax: '0',
                orderNumber: '0',
                discountFlag: '2',
                deemedFlag: '2',
                exciseFlag: '2',
                goodsCategoryId: RENT_CODES.goodsCategoryId,
            },
        ],
        taxDetails: [{ taxCategoryCode: RENT_CODES.taxCategoryCode, netAmount: amount, taxRate: RENT_CODES.taxRate, taxAmount: '0', grossAmount: amount }],
        summary: { netAmount: amount, taxAmount: '0', grossAmount: amount, itemCount: '1', modeCode: '1', remarks: `Rent paid ${req.paidOn} via RealEVR Estates, ref ${req.reference}` },
        payWay: [{ paymentMode: RENT_CODES.paymentMode, paymentAmount: amount, orderNumber: 'a' }],
        extend: {},
    }
}

export class EfrisS2SIssuer implements RentReceiptIssuer {
    name = 'efris-s2s'
    private aesKey: { tin: string; key: string; at: number } | null = null
    private cfg: EfrisS2SConfig

    constructor(cfg: EfrisS2SConfig) {
        this.cfg = cfg
    }

    private envelope(interfaceCode: string, tin: string, deviceNo: string, content: string, encrypted: boolean) {
        const now = (this.cfg.now ?? (() => new Date()))()
        return {
            data: {
                content,
                signature: encrypted ? sign(this.cfg.privateKeyPem, content) : '',
                dataDescription: { codeType: encrypted ? '1' : '0', encryptCode: encrypted ? '2' : '1', zipCode: '0' },
            },
            globalInfo: {
                appId: 'AP04',
                version: '1.1.20191201',
                dataExchangeId: crypto.randomUUID().replace(/-/g, ''),
                interfaceCode,
                requestCode: 'TP',
                requestTime: efrisTime(now),
                responseCode: 'TA',
                userName: 'admin',
                deviceMAC: 'FFFFFFFFFFFF',
                deviceNo,
                tin,
                brn: '',
                taxpayerID: '1',
                longitude: '32.5825',
                latitude: '0.3476',
                agentType: '0',
                extendField: { responseDateFormat: 'dd/MM/yyyy', responseTimeFormat: 'dd/MM/yyyy HH:mm:ss' },
            },
            returnStateInfo: { returnCode: '', returnMessage: '' },
        }
    }

    private async post(body: unknown): Promise<any> {
        const res = await (this.cfg.fetchImpl ?? fetch)(this.cfg.url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(20_000),
        })
        if (!res.ok) throw new Error(`EFRIS answered HTTP ${res.status}`)
        const json = await res.json()
        const code = json?.returnStateInfo?.returnCode
        if (code && code !== '00') throw new Error(`EFRIS ${code}: ${json?.returnStateInfo?.returnMessage ?? 'error'}`)
        return json
    }

    /** T104: the AES key for this TIN's session, cached for 20 minutes. */
    private async keyFor(tin: string, deviceNo: string): Promise<string> {
        if (this.aesKey && this.aesKey.tin === tin && Date.now() - this.aesKey.at < 20 * 60_000) return this.aesKey.key
        const json = await this.post(this.envelope('T104', tin, deviceNo, '', false))
        const content = JSON.parse(Buffer.from(json.data.content, 'base64').toString('utf8'))
        const encryptedKey = content.passowrdDes ?? content.passwordDes // CONFIRM: URA's spelling of this field
        if (!encryptedKey) throw new Error('EFRIS sent no session key.')
        const key = crypto.privateDecrypt({ key: this.cfg.privateKeyPem, padding: crypto.constants.RSA_PKCS1_PADDING }, Buffer.from(encryptedKey, 'base64'))
        // The decrypted value is itself the base64 text of the AES key.
        const keyB64 = key.toString('utf8')
        this.aesKey = { tin, key: keyB64, at: Date.now() }
        return keyB64
    }

    async issue(req: RentReceiptRequest): Promise<RentReceiptResult> {
        try {
            const deviceNo = this.cfg.deviceNoFor(req.landlordTin)
            if (!deviceNo) return { status: 'failed', error: 'This landlord has no EFRIS device registered for RealEVR yet.' }
            const key = await this.keyFor(req.landlordTin, deviceNo)
            const issuedAt = (this.cfg.now ?? (() => new Date()))()
            const content = aesEncrypt(key, JSON.stringify(buildRentReceiptContent(req, deviceNo, issuedAt)))
            const json = await this.post(this.envelope('T109', req.landlordTin, deviceNo, content, true))
            const answer = JSON.parse(aesDecrypt(key, json.data.content))
            const receiptNo = answer?.basicInformation?.invoiceNo
            if (!receiptNo) return { status: 'failed', error: 'EFRIS answered without a receipt number.' }
            return { status: 'issued', receiptNo: String(receiptNo), issuedAt: issuedAt.toISOString(), provider: 'efris-s2s' }
        } catch (err: any) {
            return { status: 'failed', error: err?.message || 'EFRIS request failed.' }
        }
    }
}

/**
 * Turns the link on at start-up when, and only when, it is configured:
 *   EFRIS_S2S_ENABLED=1, EFRIS_S2S_URL, EFRIS_S2S_PRIVATE_KEY (PEM text or a path to it),
 *   EFRIS_S2S_DEVICES = JSON object of landlord TIN -> device number, e.g. {"1000000000":"1000000000_01"}.
 */
export async function enableEfrisS2SFromEnv(): Promise<boolean> {
    if (process.env.EFRIS_S2S_ENABLED !== '1') return false
    const url = process.env.EFRIS_S2S_URL
    let key = process.env.EFRIS_S2S_PRIVATE_KEY ?? ''
    if (key && !key.includes('BEGIN')) key = (await import('fs')).readFileSync(key, 'utf8')
    let devices: Record<string, string> = {}
    try {
        devices = JSON.parse(process.env.EFRIS_S2S_DEVICES || '{}')
    } catch {
        console.error('[gene/efris-s2s] EFRIS_S2S_DEVICES is not valid JSON; link stays off.')
        return false
    }
    if (!url || !key) {
        console.error('[gene/efris-s2s] EFRIS_S2S_ENABLED is set but the URL or private key is missing; link stays off.')
        return false
    }
    const { setRentReceiptIssuer } = await import('./rent-receipt-issuer')
    setRentReceiptIssuer(new EfrisS2SIssuer({ url, privateKeyPem: key, deviceNoFor: (tin) => devices[tin] }))
    console.log(`[gene/efris-s2s] EFRIS link on (${url}) for ${Object.keys(devices).length} landlord TIN(s).`)
    return true
}
