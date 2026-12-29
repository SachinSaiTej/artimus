import { describe, it, expect } from 'vitest'
import { assertRuleTypesExist, classify, imageName } from '../src/rules'
import { hostsIn, hostsInSetting } from '../src/hosts'

describe('imageName', () => {
  it.each([
    ['postgres:16-alpine', 'postgres'],
    ['bitnami/postgresql:15', 'bitnami/postgresql'],
    ['registry.example.com:5000/team/redis:7@sha256:abc', 'team/redis'],
    ['localhost/orders', 'orders'],
    ['ghcr.io/acme/api', 'acme/api'],
  ])('%s → %s', (image, expected) => expect(imageName(image)).toBe(expected))
})

describe('classify', () => {
  it('maps well-known images with high confidence', () => {
    expect(classify({ image: 'mariadb:11.8', name: 'db' })).toMatchObject({ type: 'relational_database', confidence: 0.9 })
    expect(classify({ image: 'redis:alpine', name: 'x' }).type).toBe('cache')
    expect(classify({ image: 'confluentinc/cp-kafka:7', name: 'x' }).type).toBe('event_stream')
    expect(classify({ image: 'rabbitmq:3-management', name: 'x' }).type).toBe('message_queue')
    expect(classify({ image: 'nginx:alpine', name: 'web' }).type).toBe('load_balancer')
    expect(classify({ image: 'mongo:8.0', name: 'x' }).type).toBe('nosql_database')
  })

  it('falls back to the service name, then to a generic service', () => {
    expect(classify({ name: 'proxy' })).toMatchObject({ type: 'load_balancer', confidence: 0.6 })
    expect(classify({ name: 'email-worker' }).type).toBe('worker')
    expect(classify({ name: 'backend' })).toMatchObject({ type: 'service', confidence: 0.4 })
    expect(classify({ image: 'wordpress:latest', name: 'wordpress' })).toMatchObject({ type: 'service', confidence: 0.5 })
  })

  it('does not match substrings inside other words', () => {
    expect(classify({ name: 'dashboard' }).type).toBe('service') // contains "db"-ish letters but not a db
    expect(classify({ name: 'leaderboard' }).type).toBe('service')
  })

  it('only maps to catalogue types', () => {
    expect(() => assertRuleTypesExist()).not.toThrow()
  })
})

describe('hostsIn', () => {
  it('extracts only the host from URLs, dropping credentials and paths', () => {
    expect(hostsIn('postgres://admin:s3cret@orders-db:5432/orders?sslmode=disable')).toEqual([
      { host: 'orders-db', scheme: 'postgres', form: 'url' },
    ])
  })

  it('handles host:port, lists, and bare words', () => {
    expect(hostsIn('kafka-1:9092,kafka-2:9092').map((h) => h.host)).toEqual(['kafka-1', 'kafka-2'])
    expect(hostsIn('cache')).toEqual([{ host: 'cache', form: 'bare' }])
    expect(hostsIn('8080')).toEqual([])
  })

  it('counts bare words only for host-like variable names', () => {
    expect(hostsInSetting('WORDPRESS_DB_HOST', 'db')).toHaveLength(1)
    expect(hostsInSetting('MYSQL_DATABASE', 'wordpress')).toEqual([])
    expect(hostsInSetting('CACHE_URL', 'redis://cache:6379')).toHaveLength(1)
    expect(hostsInSetting('ANYTHING', 'cache:6379')).toHaveLength(1)
  })
})
