/**
 * What the source reader reports about one file. Facts are language-independent,
 * so everything built on them (services, connections, API paths) works the same
 * for Python and Java. Facts live in memory only: call arguments may contain
 * secrets, so they are never written out; only what is derived from them is.
 */
import type { QueryFact } from './queries'
import type { Timing } from './timing'

export interface ImportFact {
  /** As written: `app.services.orders`, `org.springframework.web.client.RestClient`. */
  module: string
  /** Local names the import binds. */
  names: string[]
  /** Original names of aliased imports: `import router as api` → `{ api: 'router' }`. */
  renamed?: Record<string, string>
  line: number
}

export type SymbolKind = 'class' | 'function' | 'closure'

export interface SymbolFact {
  /** Unique within the file: `OrderService.create@12`. */
  id: string
  name: string
  kind: SymbolKind
  line: number
  endLine: number
  /** Line of its name, when annotations come first. */
  nameLine?: number
  /** Id of the enclosing symbol. */
  parent?: string
  /** Declared base types and interfaces (classes only). */
  bases?: string[]
  /** Names that bases are reached through: `models` in `class Order(models.Model)`. */
  baseRoots?: string[]
  /** Declared return type (functions only). */
  returns?: string
  /** Declared parameters, without default values (functions only). */
  params?: { name: string; type?: string }[]
  /** Return type as written (functions only). */
  returnType?: string
  /** A function without a body. */
  abstract?: boolean
  /** Only reads or sets a field. */
  accessor?: boolean
  /** What kind of class, when it is not a plain one. */
  form?: 'interface' | 'enum' | 'record'
  /** First sentence of its documentation (functions only). */
  purpose?: string
}

export interface CallFact {
  /** Dotted path with arguments removed: `client.get().uri`. */
  callee: string
  /** String literals passed directly; interpolated parts become `{}`. */
  strings: string[]
  /** Names passed directly: possible handler references. */
  references: string[]
  /** Inline functions passed directly (symbol ids). */
  closures: string[]
  /** Port-like integers passed directly. */
  ports: number[]
  /** Topics a consumer names: `KafkaConsumer("a", "b", group_id="c")`. */
  subjects?: string[]
  /** SQL passed directly, masked. */
  sql?: QueryFact
  /** Names that may hold the statement it runs. */
  statementNames?: string[]
  /** The whole expression it is part of, masked. */
  code?: QueryFact
  /** How many arguments it passes. */
  args?: number
  line: number
  /** Enclosing symbol id; absent at file level. */
  in?: string
}

export interface AnnotationFact {
  /** `GetMapping`, `app.get`, `KafkaListener`. */
  name: string
  strings: string[]
  references: string[]
  /** Topics or queues a listener names: `@KafkaListener(topics = {"a", "b"})`. */
  subjects?: string[]
  /** SQL in its arguments, masked: `@Query("select …")`. */
  sql?: QueryFact
  line: number
  /** Annotated symbol id. */
  on?: string
}

/** A name whose origin is known: assigned from a call, or declared with a type. */
export interface BindingFact {
  name: string
  /** Callee of the assigned call or constructor. */
  from?: string
  /** Declared type, generics stripped. */
  type?: string
  /** Name the type is reached through: `asyncpg` in `asyncpg.Pool`. */
  typeRoot?: string
  /** Taken by name out of something else: `client` in `client["shop"]["orders"]`. */
  itemOf?: string
  /** Constant URL path: `API_PREFIX = "/api/v1"`. */
  path?: string
  /** Configuration key injected into it: `@Value("${payments.url}")`. */
  configKey?: string
  /** Statement it holds, masked: `QUERY = "select …"`. */
  query?: QueryFact
  line: number
  in?: string
}

/** An environment variable name used by the code (`PAYMENT_SERVICE_ADDR`), never its value. */
export interface SettingFact {
  name: string
  /** Variable the setting is assigned to. */
  boundTo?: string
  line: number
  in?: string
}

/** A URL literal reduced to scheme, host, and path. Credentials and queries are dropped. */
export interface UrlFact {
  scheme: string
  host: string
  port?: number
  path: string
  /** Variable or constant the URL is assigned to. */
  boundTo?: string
  line: number
  in?: string
}

/** A scheduled job or background loop, and what it runs. */
export interface TimerFact {
  timing: Timing
  /** Dotted names of what it runs. */
  handlers: string[]
  /** Inline functions it runs (symbol ids). */
  closures: string[]
  /** Task named by a string: `app.tasks.cleanup`. */
  task?: string
  /** The function it is declared on, or whose body loops. */
  on?: string
  name?: string
  loop?: boolean
  line: number
  in?: string
}

export interface FileFacts {
  path: string
  language: string
  /** The file has syntax the grammar could not read; the rest was still used. */
  partial: boolean
  imports: ImportFact[]
  symbols: SymbolFact[]
  calls: CallFact[]
  annotations: AnnotationFact[]
  bindings: BindingFact[]
  settings: SettingFact[]
  urls: UrlFact[]
  timers: TimerFact[]
}

const URL_PARTS = /([a-z][a-z0-9+.-]*):\/\/(?:[^@/\s"'`]*@)?(\{\}|[a-z0-9_](?:[a-z0-9_.-]*[a-z0-9_])?)(?::(\d+|\{\}))?([^\s"'`?#;,]*)/gi

/**
 * A web address mentioned in text, not one the program calls: a browser identity
 * (`Mozilla/5.0 (compatible; Bot/1.0; +https://bot.example)`) or a sentence.
 */
function isMention(before: string): boolean {
  const words = before.replace(/https?:\/\/\S+/gi, '')
  return before.endsWith('+') || (/\s/.test(words) && /\w/.test(words))
}

/** Every URL in a literal, without credentials or query strings. Web addresses mentioned in text are left out. */
export function urlsIn(text: string): Pick<UrlFact, 'scheme' | 'host' | 'port' | 'path'>[] {
  if (!text.includes('://')) return []
  return [...text.matchAll(URL_PARTS)].filter((m) => !/^https?$/i.test(m[1]!) || !isMention(text.slice(0, m.index))).map((m) => ({ scheme: m[1]!.toLowerCase(), host: m[2]!.toLowerCase(), ...(Number(m[3]) ? { port: Number(m[3]) } : {}), path: m[4] ?? '' }))
}

export function isSettingName(text: string): boolean {
  return text.length <= 80 && /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(text)
}

const CLOSER: Record<string, string> = { '(': ')', '[': ']', '{': '}' }

/** Keep only the call path: `self.repo.find("k", a)` → `repo.find()`. */
export function normalizeCallee(raw: string): string {
  let out = ''
  let depth = 0
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!
    if (ch === '"' || ch === "'") {
      // Skip the whole literal, including triple-quoted ones.
      const quote = raw.startsWith(ch.repeat(3), i) ? ch.repeat(3) : ch
      i += quote.length
      while (i < raw.length && !raw.startsWith(quote, i)) i += raw[i] === '\\' ? 2 : 1
      i += quote.length - 1
    } else if (ch in CLOSER) {
      if (depth === 0 && ch === '(' && out) out += '()'
      depth++
    } else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1)
    else if (depth === 0) out += ch
  }
  return out
    .replace(/<[^<>]*(?:<[^<>]*>[^<>]*)*>/g, '')
    .replace(/::/g, '.')
    .replace(/\b(?:await|new)\s+/g, '')
    .replace(/\s+/g, '')
    .replace(/^(?:this|self|cls|super\(\))\./, '')
    .replace(/^\.|\.$/g, '')
    .slice(0, 300)
}

const WRAPPER = /^(?:typing\.)?(?:Optional|Annotated|Final|ClassVar|Generator|AsyncGenerator|Iterator|AsyncIterator|Awaitable|Type)\[/

/** Simple name of a declared type: `Optional[db.Session]` → `Session`, `WebClient.Builder` → `WebClient`. */
export function simpleType(raw: string): string | undefined {
  let text = raw.trim()
  while (WRAPPER.test(text)) text = text.replace(WRAPPER, '')
  const parts = text.replace(/^["']|["']$/g, '').replace(/[<[\]|,\s].*$/s, '').split('.')
  const name = parts.find((p) => /^[A-Z]/.test(p)) ?? parts[parts.length - 1]
  return name && /^[A-Za-z_]\w*$/.test(name) ? name : undefined
}

/**
 * A declared type fit to show: `Annotated[str, Header("x")]` → `str`. Annotations can
 * hold literals, which may be secrets, so anything that is not a plain type is cut down.
 */
export function typeText(raw: string): string | undefined {
  let text = raw.replace(/\s+/g, ' ').trim().replace(/^(["'])([A-Za-z_][\w.[\], |]*)\1$/, '$2')
  const annotated = /^(?:typing\.)?Annotated\[(.*)\]$/.exec(text)?.[1]
  if (annotated) {
    let depth = 0
    const end = [...annotated].findIndex((ch) => (ch === '[' || ch === '(' ? void depth++ : ch === ']' || ch === ')' ? void depth-- : ch === ',' && depth === 0))
    text = annotated.slice(0, end < 0 ? undefined : end).trim()
  }
  text = text.replace(/\bLiteral\[[^\]]*\]/g, 'Literal').replace(/ ?([,|]) ?/g, (_, ch: string) => (ch === '|' ? ' | ' : ', '))
  return /^[A-Za-z_][\w.<>[\], |?&]*$/.test(text) && text.length <= 80 ? text : simpleType(raw)
}

export function lastSegment(dotted: string): string {
  return dotted.slice(dotted.lastIndexOf('.') + 1)
}
