/**
 * Find hostnames referenced by a configuration value, e.g. an environment
 * variable. Only the host part is ever returned: credentials, paths, and query
 * strings are discarded, so secrets never leave this function.
 */
const URL_LIKE = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/\s]*@)?(\[[^\]]+\]|[^:/?#\s,]+)/i
const HOST_PORT = /^([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*)(?::\d{1,5})?$/i

export interface HostReference {
  host: string
  /** URL scheme when the value was a URL (e.g. `postgres`), useful as a protocol hint. */
  scheme?: string
  /** How it was written. A bare word is ambiguous (`MYSQL_DATABASE=wordpress`). */
  form: 'url' | 'host-port' | 'bare'
}

/** Variable names whose bare values are hostnames (`DB_HOST=db`, `REDIS_ADDR=cache`). */
const HOST_VARIABLE = /(^|_)(HOST|HOSTNAME|ADDR|ADDRESS|SERVER|SERVERS|ENDPOINT|URL|URI|DSN|BROKER|BROKERS|NODES|SERVICE|UPSTREAM|BACKEND)$/i

export function isHostVariable(name: string): boolean {
  return HOST_VARIABLE.test(name)
}

/**
 * Hosts a named setting points at. URLs and `host:port` always count; a bare word
 * only counts when the variable name says it is a host.
 */
export function hostsInSetting(name: string, value: string): HostReference[] {
  const hostVariable = isHostVariable(name)
  return hostsIn(value).filter((ref) => ref.form !== 'bare' || hostVariable)
}

/** Hosts in a value. Handles URLs, `host:port`, bare hosts, and comma-separated lists. */
export function hostsIn(value: string): HostReference[] {
  const found: HostReference[] = []
  for (const part of value.split(/[,\s]+/)) {
    if (!part) continue
    const url = URL_LIKE.exec(part)
    if (url) {
      found.push({ host: url[1]!.toLowerCase(), scheme: part.slice(0, part.indexOf(':')).toLowerCase(), form: 'url' })
      continue
    }
    const hostPort = HOST_PORT.exec(part)
    if (hostPort && /[a-z]/i.test(hostPort[1]!)) {
      found.push({ host: hostPort[1]!.toLowerCase(), form: part.includes(':') ? 'host-port' : 'bare' })
    }
  }
  return found
}

/** First DNS label: `orders.default.svc.cluster.local` → `orders`. */
export function firstLabel(host: string): string {
  return host.split('.')[0]!
}
