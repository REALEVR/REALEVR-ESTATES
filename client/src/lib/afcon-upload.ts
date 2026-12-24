/**
 * Browser side of the AFCON BnB sign-up uploads (server/afcon-hosts.ts):
 * each file goes straight to S3 in parts, with retries, so a long video on a
 * slow phone connection doesn't have to pass through our server.
 */
import type { AfconMediaKind } from '@shared/afcon'

export interface AfconSession {
  id: string
  token: string
}

interface PresignResponse {
  key: string
  uploadId: string
  partSize: number
  parts: Array<{ partNumber: number; uploadUrl: string }>
  accelerated: boolean
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as { message?: string }).message || `Request failed (${res.status})`)
  return data as T
}

export function startAfconSignup(): Promise<AfconSession> {
  return postJson<AfconSession>('/api/afcon-hosts/start', {})
}

function putPart(url: string, blob: Blob, onProgress: (loaded: number) => void, register: (x: XMLHttpRequest) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    register(xhr)
    xhr.open('PUT', url)
    xhr.upload.onprogress = (e) => onProgress(e.loaded)
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const etag = xhr.getResponseHeader('ETag')
        if (etag) resolve(etag)
        else reject(new Error('The upload finished but the server did not confirm it'))
      } else {
        reject(Object.assign(new Error(`Upload failed (${xhr.status})`), { status: xhr.status }))
      }
    }
    xhr.onerror = () => reject(Object.assign(new Error('Network error'), { status: 0 }))
    xhr.onabort = () => reject(Object.assign(new Error('Cancelled'), { status: -1 }))
    xhr.send(blob)
  })
}

const PART_CONCURRENCY = 3
const PART_RETRIES = 4

/** Uploads one file and returns its S3 key. onProgress gets 0..1. */
export async function uploadAfconFile(
  session: AfconSession,
  kind: AfconMediaKind,
  file: File,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal
): Promise<string> {
  const presign = (standardEndpoint: boolean) =>
    postJson<PresignResponse>(`/api/afcon-hosts/${session.id}/presign`, {
      token: session.token,
      kind,
      name: file.name,
      type: file.type || 'application/octet-stream',
      size: file.size,
      standardEndpoint,
    })

  let p = await presign(false)
  const xhrs = new Set<XMLHttpRequest>()
  const onAbort = () => xhrs.forEach((x) => x.abort())
  signal?.addEventListener('abort', onAbort)

  const run = async (pres: PresignResponse) => {
    const loaded = new Array(pres.parts.length).fill(0)
    const report = () => onProgress(Math.min(1, loaded.reduce((a, b) => a + b, 0) / file.size))
    const results: Array<{ partNumber: number; etag: string }> = []
    let next = 0
    const worker = async () => {
      while (next < pres.parts.length) {
        const i = next++
        const part = pres.parts[i]
        const start = (part.partNumber - 1) * pres.partSize
        const blob = file.slice(start, Math.min(file.size, start + pres.partSize))
        let lastErr: unknown
        for (let attempt = 0; attempt < PART_RETRIES; attempt++) {
          if (signal?.aborted) throw new Error('Cancelled')
          try {
            const etag = await putPart(part.uploadUrl, blob, (l) => ((loaded[i] = l), report()), (x) => xhrs.add(x))
            loaded[i] = blob.size
            report()
            results.push({ partNumber: part.partNumber, etag })
            lastErr = null
            break
          } catch (err) {
            lastErr = err
            if ((err as { status?: number }).status === -1) throw err
            await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)))
          }
        }
        if (lastErr) throw lastErr
      }
    }
    await Promise.all(Array.from({ length: Math.min(PART_CONCURRENCY, pres.parts.length) }, worker))
    return results
  }

  try {
    let parts: Array<{ partNumber: number; etag: string }>
    try {
      parts = await run(p)
    } catch (err) {
      // Some networks block the S3 fast-upload address; try the normal one once.
      if (!p.accelerated || (err as { status?: number }).status === -1) throw err
      await postJson(`/api/afcon-hosts/${session.id}/abort`, { token: session.token, key: p.key, uploadId: p.uploadId }).catch(() => {})
      p = await presign(true)
      parts = await run(p)
    }
    await postJson(`/api/afcon-hosts/${session.id}/complete`, { token: session.token, key: p.key, uploadId: p.uploadId, parts })
    onProgress(1)
    return p.key
  } catch (err) {
    postJson(`/api/afcon-hosts/${session.id}/abort`, { token: session.token, key: p.key, uploadId: p.uploadId }).catch(() => {})
    throw err
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}

export function submitAfconSignup(session: AfconSession, body: Record<string, unknown>) {
  return postJson<{ ok: true; id: string; nearestVenue: { name: string; city: string; km: number } }>(
    `/api/afcon-hosts/${session.id}/submit`,
    { token: session.token, ...body }
  )
}
