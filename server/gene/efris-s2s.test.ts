/**
 * Tests the EFRIS link (./efris-s2s.ts) against a local stand-in for URA's server that follows the same protocol
 * assumptions. This proves our side encrypts, signs, exchanges keys and reads answers consistently. It does NOT prove
 * URA's real server agrees: that needs URA's test credentials (see efris-s2s.ts's top comment).
 *
 * Run: node --experimental-strip-types --test server/gene/efris-s2s.test.ts
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import crypto from 'node:crypto'
import { EfrisS2SIssuer, aesDecrypt, aesEncrypt, buildRentReceiptContent, efrisTime } from './efris-s2s.ts'

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
})

const LANDLORD_TIN = '1000000001'
const DEVICE = '1000000001_01'

/** A stand-in URA: hands out an AES key on T104, checks signature and content on T109, answers with a receipt number. */
function startMockUra(opts: { failCode?: string } = {}) {
    const aesKey = crypto.randomBytes(16).toString('base64')
    const seen: any[] = []
    const server = http.createServer((req, res) => {
        let body = ''
        req.on('data', (c) => (body += c))
        req.on('end', () => {
            const msg = JSON.parse(body)
            const g = msg.globalInfo
            const reply = (content: string, returnCode = '00', returnMessage = 'SUCCESS') => {
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ data: { content }, globalInfo: g, returnStateInfo: { returnCode, returnMessage } }))
            }
            if (opts.failCode) return reply('', opts.failCode, 'Device not registered')
            if (g.interfaceCode === 'T104') {
                const enc = crypto.publicEncrypt({ key: publicKey, padding: crypto.constants.RSA_PKCS1_PADDING }, Buffer.from(aesKey, 'utf8'))
                return reply(Buffer.from(JSON.stringify({ passowrdDes: enc.toString('base64'), sign: '' })).toString('base64'))
            }
            if (g.interfaceCode === 'T109') {
                const ok = crypto.createVerify('RSA-SHA1').update(msg.data.content, 'utf8').verify(publicKey, msg.data.signature, 'base64')
                if (!ok) return reply('', '99', 'Signature check failed')
                const invoice = JSON.parse(aesDecrypt(aesKey, msg.data.content))
                seen.push({ globalInfo: g, invoice })
                const answer = { basicInformation: { invoiceNo: '3240000012345', antifakeCode: '74532901234567' }, summary: { qrCode: 'mock-qr' } }
                return reply(aesEncrypt(aesKey, JSON.stringify(answer)))
            }
            reply('', '45', 'Unknown interface')
        })
    })
    return new Promise<{ url: string; seen: any[]; close: () => void }>((resolve) =>
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address() as any
            resolve({ url: `http://127.0.0.1:${port}/efrisws/ws/taapp/getInformation`, seen, close: () => server.close() })
        })
    )
}

const rent = {
    landlordTin: LANDLORD_TIN,
    buyerName: 'Sample Tenant',
    description: 'Residential rent',
    amount: 850000,
    currency: 'UGX',
    paidOn: '2027-01-05',
    paymentMethod: 'Mobile money',
    reference: 'RR-TEST-0001',
}

test('issues a rent receipt end to end: key exchange, encryption, signature, answer', async () => {
    const ura = await startMockUra()
    try {
        const issuer = new EfrisS2SIssuer({ url: ura.url, privateKeyPem: privateKey, deviceNoFor: (t) => (t === LANDLORD_TIN ? DEVICE : undefined) })
        const result = await issuer.issue(rent)
        assert.equal(result.status, 'issued')
        assert.equal((result as any).receiptNo, '3240000012345')
        assert.equal(ura.seen.length, 1)
        const { globalInfo, invoice } = ura.seen[0]
        assert.equal(globalInfo.tin, LANDLORD_TIN, 'issued under the landlord TIN, not RealEVR')
        assert.equal(globalInfo.deviceNo, DEVICE)
        assert.equal(invoice.sellerDetails.tin, LANDLORD_TIN)
        assert.equal(invoice.buyerDetails.buyerLegalName, 'Sample Tenant')
        assert.equal(invoice.summary.grossAmount, '850000.00')
        assert.equal(invoice.payWay[0].paymentAmount, '850000.00')
    } finally {
        ura.close()
    }
})

test('reuses the session key for a second receipt', async () => {
    const ura = await startMockUra()
    try {
        const issuer = new EfrisS2SIssuer({ url: ura.url, privateKeyPem: privateKey, deviceNoFor: () => DEVICE })
        await issuer.issue(rent)
        const second = await issuer.issue({ ...rent, reference: 'RR-TEST-0002' })
        assert.equal(second.status, 'issued')
        assert.equal(ura.seen.length, 2)
    } finally {
        ura.close()
    }
})

test('fails cleanly, without a receipt, when the landlord has no device registered', async () => {
    const issuer = new EfrisS2SIssuer({ url: 'http://127.0.0.1:9/unused', privateKeyPem: privateKey, deviceNoFor: () => undefined })
    const result = await issuer.issue(rent)
    assert.equal(result.status, 'failed')
})

test('a signature made with the wrong key is refused, and nothing is called a receipt', async () => {
    const ura = await startMockUra()
    try {
        const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } })
        const issuer = new EfrisS2SIssuer({ url: ura.url, privateKeyPem: other.privateKey, deviceNoFor: () => DEVICE })
        const result = await issuer.issue(rent)
        assert.equal(result.status, 'failed')
        assert.equal(ura.seen.length, 0)
    } finally {
        ura.close()
    }
})

test('an EFRIS error code becomes a failure, not a receipt', async () => {
    const ura = await startMockUra({ failCode: '2124' })
    try {
        const issuer = new EfrisS2SIssuer({ url: ura.url, privateKeyPem: privateKey, deviceNoFor: () => DEVICE })
        const result = await issuer.issue(rent)
        assert.equal(result.status, 'failed')
        assert.match((result as any).error, /2124/)
    } finally {
        ura.close()
    }
})

test('dates are in Kampala time and the receipt is VAT-exempt rent', () => {
    assert.equal(efrisTime(new Date('2027-01-05T21:30:00Z')), '2027-01-06 00:30:00')
    const c = buildRentReceiptContent(rent, DEVICE, new Date('2027-01-05T09:00:00Z'))
    assert.equal(c.basicInformation.invoiceKind, '2')
    assert.equal(c.taxDetails[0].taxAmount, '0')
})
