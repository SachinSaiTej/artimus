import { describe, it, expect } from 'vitest'
import { composeDetector } from '../src/detectors/compose'

const detect = (text: string, path = 'docker-compose.yml') => composeDetector.detect([{ path, text }])

describe('composeDetector', () => {
  it('matches compose file names', () => {
    for (const p of ['docker-compose.yml', 'compose.yaml', 'deploy/docker-compose.prod.yml', 'compose.dev.yaml']) expect(composeDetector.matches(p)).toBe(true)
    for (const p of ['kustomization.yaml', 'values.yaml', 'docker-compose.txt']) expect(composeDetector.matches(p)).toBe(false)
  })

  it('reads services, list and map depends_on, replicas, ports, and line numbers', () => {
    const d = detect(`services:
  api:
    build: ./api
    ports: ["8080:8080"]
    deploy:
      replicas: 3
    depends_on:
      db:
        condition: service_healthy
      cache:
        condition: service_started
  worker:
    build: ./worker
    depends_on: [queue]
  db:
    image: postgres:16
  cache:
    image: redis:7
  queue:
    image: rabbitmq:3
`)
    const byName = Object.fromEntries(d.components.map((c) => [c.name, c]))
    expect(byName.api).toMatchObject({ type: 'service', replicas: 3, public: true, key: 'compose:docker-compose.yml#api' })
    expect(byName.api!.source).toMatchObject({ file: 'docker-compose.yml', line: 2, detector: 'compose' })
    expect(byName.db!.type).toBe('relational_database')
    expect(byName.worker!.public).toBe(false)
    const edges = d.connections.map((c) => `${c.fromKey.split('#')[1]}->${c.toKey.split('#')[1]}:${c.type}`).sort()
    expect(edges).toEqual(['api->cache:synchronous', 'api->db:synchronous', 'worker->queue:asynchronous'])
    expect(d.connections.find((c) => c.toKey.endsWith('#db'))!.source.line).toBe(8)
  })

  it('finds connections in environment values (list and map) via names and aliases, without storing values', () => {
    const d = detect(`services:
  api:
    image: acme/api:1
    environment:
      - DATABASE_URL=postgres://admin:hunter2@primary:5432/app
      - REDIS_HOST=cache
      - MYSQL_DATABASE=queue
  sender:
    image: acme/sender
    environment:
      BROKERS: "events:9092"
  pg:
    image: postgres
    container_name: primary
  cache:
    image: redis
  queue:
    image: rabbitmq
  events:
    image: redpanda/redpanda
`)
    const edges = d.connections.map((c) => `${c.fromKey.split('#')[1]}->${c.toKey.split('#')[1]}`).sort()
    expect(edges).toEqual(['api->cache', 'api->pg', 'sender->events'])
    expect(d.connections.find((c) => c.toKey.endsWith('#pg'))!.protocol).toBe('postgres')
    expect(d.connections.find((c) => c.toKey.endsWith('#events'))!.type).toBe('asynchronous')
    expect(JSON.stringify(d)).not.toContain('hunter2')
    expect(JSON.stringify(d)).not.toContain('admin')
  })

  it('notes unknown dependencies, invalid YAML, and override files instead of failing', () => {
    expect(detect('services:\n  a:\n    depends_on: [ghost]\n').notes[0]).toContain('unknown service "ghost"')
    expect(detect('services: [unclosed').notes[0]).toContain('not valid YAML')
    expect(detect('services:\n  a:\n    image: x\n', 'docker-compose.override.yml').components).toHaveLength(0)
  })

  it('ignores files without services and self references', () => {
    expect(detect('version: "3"\nvolumes: {}\n').components).toHaveLength(0)
    expect(detect('services:\n  a:\n    environment:\n      A_HOST: a\n').connections).toHaveLength(0)
  })
})
