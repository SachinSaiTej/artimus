/**
 * Share links: the whole design, compressed into the part of the address after `#`.
 * Browsers never send that part to a server, so there is nothing to host or delete.
 * The other side of the link is untrusted input: size-limited, then parsed and
 * validated like any import.
 */
import type { AalDocument } from '@artimus/aal-spec'
import { parseAalText } from '../persistence/io'
import { toShared } from '../app/router'
import { withoutCodeDetails, withoutCodeMap, withoutDecisions } from './redact'

/** Longer links get cut off by chat and email programs. */
export const MAX_LINK_CHARACTERS = 16_000
const MAX_PAYLOAD_CHARACTERS = 200_000
const MAX_DOCUMENT_BYTES = 5_000_000
const FORMAT = '1.'

export interface ShareLink {
  url: string
  tooLong: boolean
}

export async function createShareLink(doc: AalDocument, options: { baseUrl: string; includeCode?: boolean; includeDecisions?: boolean }): Promise<ShareLink> {
  const design = options.includeDecisions ? doc : withoutDecisions(doc)
  const shared = options.includeCode ? withoutCodeMap(design) : withoutCodeDetails(design)
  const bytes = new TextEncoder().encode(JSON.stringify(shared))
  const packed = await collect(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw')), Infinity)
  const url = `${options.baseUrl}${toShared(FORMAT + toBase64Url(packed))}`
  return { url, tooLong: url.length > MAX_LINK_CHARACTERS }
}

/** Throws with a message fit to show when the link is damaged or holds no valid design. */
export async function readShareLink(payload: string): Promise<AalDocument> {
  if (!payload.startsWith(FORMAT)) throw new Error('This link was made by a different version of Artimus.')
  if (payload.length > MAX_PAYLOAD_CHARACTERS) throw new Error('This link is too large to open.')
  let text: string
  try {
    const packed = fromBase64Url(payload.slice(FORMAT.length))
    const bytes = await collect(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')), MAX_DOCUMENT_BYTES)
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new Error('This link is damaged or incomplete. Ask for it again, and check that all of it was copied.')
  }
  const parsed = parseAalText(text)
  if (!parsed.ok) throw new Error('This link does not hold a valid design.')
  return parsed.aal
}

/** Reads a stream, stopping at `limit`: a tiny link can unpack to gigabytes. */
async function collect(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > limit) {
      await reader.cancel()
      throw new Error('too large')
    }
    chunks.push(value)
  }
  const out = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
}
