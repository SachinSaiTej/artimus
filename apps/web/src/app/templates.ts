/**
 * Bundled starter templates (PRD §3.10). Each is a canonical AAL 1.1 document
 * with one ready-to-run scenario. The gallery reads display info from the
 * document's own `metadata.template`, so a template is a single JSON file.
 * `examples/templates/` holds identical copies for use outside the app.
 */
import type { AalDocument } from '@artimus/aal-spec'
import ecommercePlatform from '../assets/templates/ecommerce-platform.aal.json'
import urlShortener from '../assets/templates/url-shortener.aal.json'
import socialFeed from '../assets/templates/social-feed.aal.json'
import rideHailing from '../assets/templates/ride-hailing.aal.json'
import videoStreaming from '../assets/templates/video-streaming.aal.json'
import orderManagement from '../assets/templates/order-management.aal.json'

export interface TemplateInfo {
  id: string
  title: string
  description: string
  tags: string[]
  learn: string[]
  componentCount: number
  connectionCount: number
  /** Raw document; always pass it through parseAalText before use. */
  raw: unknown
}

function describeTemplate(raw: unknown): TemplateInfo {
  const doc = raw as AalDocument
  const meta = (doc.metadata?.template ?? {}) as Partial<{
    id: string
    title: string
    tags: string[]
    learn: string[]
  }>
  return {
    id: meta.id ?? doc.system.id,
    title: meta.title ?? doc.system.name,
    description: doc.system.description ?? '',
    tags: meta.tags ?? [],
    learn: meta.learn ?? [],
    componentCount: doc.components.length,
    connectionCount: doc.connections.length,
    raw,
  }
}

export const TEMPLATES: readonly TemplateInfo[] = [
  ecommercePlatform,
  urlShortener,
  socialFeed,
  rideHailing,
  videoStreaming,
  orderManagement,
].map(describeTemplate)
