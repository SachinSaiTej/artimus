/**
 * The six challenges, one per template system. A challenge project is an ordinary
 * document that names its challenge in `metadata.challenge`. Every target is met by
 * the sample solution (template + `solution` changes): see challenges.test.ts.
 */
import { AAL_VERSION, type AalDocument } from '@artimus/aal-spec'
import type { Challenge } from '@artimus/simulation-engine'

type ConfigChanges = Record<string, Record<string, unknown>>

export interface ChallengeInfo extends Challenge {
  /** Changes that make the template of the same id meet the targets. */
  solution: { components?: ConfigChanges; connections?: ConfigChanges }
}

const DATABASES = ['relational_database', 'nosql_database']
const QUEUES = ['message_queue', 'event_stream']

export const CHALLENGES: readonly ChallengeInfo[] = [
  {
    id: 'order-management',
    title: 'Order Management System',
    brief:
      'A flash sale brings 800 orders a second. Every order is saved before the customer gets an answer. Shipping and emails happen afterwards, so they must not slow the customer down.',
    requestsPerSecond: 800,
    targets: { p99Ms: 200, errorRate: 0.001, availability: 0.9999, monthlyUsd: 2500 },
    requirements: [
      { label: 'a service that takes the orders', types: ['service', 'serverless_function'], minShare: 1, waits: true },
      { label: 'a relational database that saves every order', types: ['relational_database'], minShare: 1, waits: true },
      { label: 'a queue or stream for the work done afterwards', types: QUEUES, minShare: 1 },
      { label: 'a worker that does that work', types: ['worker', 'serverless_function'], minShare: 1 },
    ],
    solution: { components: { payments: { replicas: 2 } } },
  },
  {
    id: 'url-shortener',
    title: 'URL Shortener',
    brief:
      'A link goes viral: 20,000 redirects a second. Nearly all of them ask for the same few links. Every redirect that reaches your service is also counted for statistics, without making the visitor wait.',
    requestsPerSecond: 20000,
    targets: { p99Ms: 110, errorRate: 0.001, availability: 0.9999, monthlyUsd: 24000 },
    requirements: [
      { label: 'a service that answers redirects', types: ['service', 'serverless_function'], minShare: 0.5, waits: true },
      { label: 'a database that stores the links', types: DATABASES, minShare: 0.05, waits: true },
      { label: 'a queue or stream that takes the clicks', types: QUEUES, minShare: 0.5 },
      { label: 'a worker that counts them', types: ['worker', 'serverless_function'], minShare: 0.5 },
    ],
    solution: { connections: { 'redirect>urls': { callsPerRequest: 0.1 } } },
  },
  {
    id: 'ride-hailing',
    title: 'Ride-Hailing Backend',
    brief:
      'Drivers and riders send 3,000 requests a second. Most are drivers reporting where they are, which only a fast store can take. About a quarter are about trips, which must be saved. Riders are notified in the background.',
    requestsPerSecond: 3000,
    targets: { p99Ms: 160, errorRate: 0.001, availability: 0.9999, monthlyUsd: 4500 },
    requirements: [
      { label: 'a cache or NoSQL database for live locations', types: ['cache', 'nosql_database'], minShare: 0.75, waits: true },
      { label: 'a relational database for trips', types: ['relational_database'], minShare: 0.25, waits: true },
      { label: 'a queue or stream for notifications', types: QUEUES, minShare: 0.25 },
      { label: 'a worker that sends them', types: ['worker', 'serverless_function'], minShare: 0.25 },
    ],
    solution: {},
  },
  {
    id: 'ecommerce-platform',
    title: 'E-commerce Platform',
    brief:
      'Shoppers send 8,000 requests a second. Most browse products, at least one in ten searches, and about one in thirty pays. Orders must be saved, and packing them happens in the background.',
    requestsPerSecond: 8000,
    targets: { p99Ms: 120, errorRate: 0.001, availability: 0.9999, monthlyUsd: 12000 },
    requirements: [
      { label: 'a relational database for products and orders', types: ['relational_database'], minShare: 0.08, waits: true },
      { label: 'a search index', types: ['search_index'], minShare: 0.1, waits: true },
      { label: 'a queue or stream for paid orders', types: QUEUES, minShare: 0.03 },
      { label: 'a worker that packs them', types: ['worker', 'serverless_function'], minShare: 0.03 },
    ],
    solution: {},
  },
  {
    id: 'social-feed',
    title: 'Social Media Feed',
    brief:
      'People open their feed 15,000 times a second. One request in five is for a photo, and about one in twenty-five is a new post, which has to be copied into many followers\u2019 feeds in the background.',
    requestsPerSecond: 15000,
    targets: { p99Ms: 120, errorRate: 0.001, availability: 0.9999, monthlyUsd: 19000 },
    requirements: [
      { label: 'object storage for photos', types: ['object_storage'], minShare: 0.02, waits: true },
      { label: 'a database that stores the posts', types: DATABASES, minShare: 0.1, waits: true },
      { label: 'a queue or stream for new posts', types: QUEUES, minShare: 0.03 },
      { label: 'a worker that updates the feeds', types: ['worker', 'serverless_function'], minShare: 0.03 },
    ],
    solution: {},
  },
  {
    id: 'video-streaming',
    title: 'Video Streaming Platform',
    brief:
      'Players ask for pieces of video 50,000 times a second, far more than your own servers should see. About one request in ten is for the app itself: finding a film or starting it. Now and then someone uploads a video, which is converted in the background.',
    requestsPerSecond: 50000,
    targets: { p99Ms: 80, errorRate: 0.001, availability: 0.9999, monthlyUsd: 55000 },
    requirements: [
      { label: 'a CDN that delivers the video', types: ['cdn'], minShare: 0.9, waits: true },
      { label: 'object storage for the video files', types: ['object_storage'], minShare: 0.09, waits: true },
      { label: 'a database for the app', types: DATABASES, minShare: 0.03, waits: true },
      { label: 'a queue or stream for uploads', types: QUEUES, minShare: 0.001 },
      { label: 'a worker that converts them', types: ['worker', 'serverless_function'], minShare: 0.001 },
    ],
    solution: { connections: { 'cdn>origin': { callsPerRequest: 0.1 } } },
  },
]

export function challengeOf(doc: AalDocument | null): ChallengeInfo | undefined {
  const id = doc?.metadata.challenge
  return CHALLENGES.find((c) => c.id === id)
}

/** What a challenge starts from: only a Client. */
export function challengeStart(challenge: ChallengeInfo): AalDocument {
  return {
    aalVersion: AAL_VERSION,
    system: { id: `challenge-${challenge.id}`, name: `Challenge: ${challenge.title}`, description: challenge.brief },
    components: [{ id: 'client', type: 'client', name: 'Client', position: { x: 80, y: 240 }, config: {}, metadata: {} }],
    connections: [],
    groups: [],
    scenarios: [],
    metadata: { challenge: challenge.id },
  }
}
