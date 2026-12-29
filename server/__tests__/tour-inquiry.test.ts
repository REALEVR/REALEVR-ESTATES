import test from 'node:test'
import assert from 'node:assert/strict'
import { readTourInquiry, registerTourInquiryRoutes, tourInquiryEmail } from '../tour-inquiry'

const at = new Date('2026-12-29T18:00:00Z')

test('reads a tap from a tour and drops anything odd', () => {
    assert.deepEqual(readTourInquiry({ tour: '1772727738950', room: 'Lounge', host: '256700000001', visitor: '256700000002' }), { tour: '1772727738950', room: 'Lounge', host: '256700000001', visitor: '256700000002' })
    assert.equal(readTourInquiry({ tour: 'old-kampala', host: 'call me', visitor: '447700900123' })?.host, '')
    for (const bad of [undefined, {}, { tour: '../x', visitor: '256700000002' }, { tour: '<b>', visitor: '256700000002' }, { tour: 'old-kampala' }, { tour: 'old-kampala', visitor: 'hello' }]) assert.equal(readTourInquiry(bad), null)
})

test('email uses our own property name, Kampala time, and escapes what the visitor sent', () => {
    const m = tourInquiryEmail({ tour: '1772727738950', room: '<img src=x>\r\nBcc: a@b.c', host: '256700000001', visitor: '256700000002' }, { title: 'Kyanja & Sons', location: 'Kyanja' }, at)
    assert.equal(m.subject, 'Tour inquiry: Kyanja & Sons')
    assert.ok(m.html.includes('Kyanja &amp; Sons') && m.html.includes('&lt;img') && !m.html.includes('<img'))
    assert.ok(m.text.includes('21:00') && m.text.includes("Host's number: +256700000001") && m.text.includes("Visitor's number: +256700000002"))
})

test('answers at once, emails RealEVR, and survives an email failure', async () => {
    let handler: any
    const mails: string[] = []
    const app = { post: (_p: string, h: any) => (handler = h) } as any
    const res = () => { const r: any = { code: 0, status(c: number) { r.code = c; return r }, end() { return r }, json() { return r } }; return r }
    registerTourInquiryRoutes(app, { getProperty: async () => { throw new Error('db') }, sendEmail: async (m) => (mails.push(`${m.to} ${m.subject}`), true) })
    let r = res(); await handler({ body: { tour: '1772727738950', visitor: '256700000002' } }, r); assert.equal(r.code, 204); assert.deepEqual(mails, ['realevrug@gmail.com Tour inquiry: Tour 1772727738950'])
    r = res(); await handler({ body: {} }, r); assert.equal(r.code, 400); assert.equal(mails.length, 1)
    registerTourInquiryRoutes(app, { getProperty: async () => null, sendEmail: async () => { throw new Error('smtp') } })
    r = res(); await handler({ body: { tour: 'old-kampala', visitor: '256700000002' } }, r); assert.equal(r.code, 204)
})
