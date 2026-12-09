/**
 * Check a mobile money payment with IoTec itself before giving anything for it, and make sure each payment is
 * used only once. Never trust a transaction id or amount sent by the browser.
 */
import { readCollection, writeCollection } from './store'
import { getIotecAccessToken, getIotecCollection } from './rentrail'

export type IotecCheck = { ok: true; amount: number } | { ok: false; status: number; message: string }

export async function verifyAndConsumeIotecPayment(transactionId: unknown, minAmount = 1): Promise<IotecCheck> {
    if (typeof transactionId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(transactionId)) {
        return { ok: false, status: 400, message: 'That transaction id does not look right.' }
    }
    const consumed = readCollection<{ id: string }>('consumed-iotec-transactions')
    if (consumed.some((r) => r.id === transactionId)) {
        return { ok: false, status: 409, message: 'That payment has already been used.' }
    }
    try {
        const collection = await getIotecCollection(await getIotecAccessToken(), transactionId)
        const amount = Number(collection.amount)
        if (collection.status !== 'Success' || !Number.isFinite(amount) || amount < minAmount) {
            return { ok: false, status: 402, message: 'The payment has not gone through yet.' }
        }
        consumed.push({ id: transactionId })
        writeCollection('consumed-iotec-transactions', consumed)
        return { ok: true, amount }
    } catch (err) {
        console.error('[iotec-verify] gateway check failed', err)
        return { ok: false, status: 502, message: 'Could not check the payment with the gateway. Try again shortly.' }
    }
}
