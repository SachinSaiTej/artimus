/**
 * Imported packages that no rule covers. Artimus cannot tell whether such a
 * package talks to another system, so it says which ones it does not know
 * instead of leaving a silent hole in the diagram.
 */
import type { FileFacts, ImportFact } from './facts'
import { libraryOfModule } from './libraries'

export interface UnrecognisedLibrary {
  name: string
  file: string
  line: number
  /** A credential named after the package sits in the same file: almost certainly an outside service. */
  credential?: string
}

const PYTHON_STANDARD = new Set(
  '__future__ _thread abc argparse array ast asyncio atexit base64 binascii bisect builtins bz2 calendar cgi cmath cmd code codecs collections colorsys compileall concurrent configparser contextlib contextvars copy copyreg cprofile csv ctypes curses dataclasses datetime dbm decimal difflib dis distutils doctest email encodings ensurepip enum errno faulthandler fcntl filecmp fileinput fnmatch fractions ftplib functools gc getopt getpass gettext glob graphlib grp gzip hashlib heapq hmac html http imaplib imghdr imp importlib inspect io ipaddress itertools json keyword linecache locale logging lzma mailbox marshal math mimetypes mmap multiprocessing netrc numbers operator optparse os pathlib pdb pickle pkgutil platform plistlib poplib posixpath pprint profile pstats pty pwd pydoc queue quopri random re readline reprlib resource runpy sched secrets select selectors shelve shlex shutil signal site smtplib socket socketserver sqlite3 ssl stat statistics string struct subprocess symtable sys sysconfig syslog tarfile telnetlib tempfile termios textwrap threading time timeit tkinter token tokenize tomllib trace traceback tracemalloc turtle types typing unicodedata unittest urllib uu uuid venv warnings wave weakref webbrowser wsgiref xml xmlrpc zipapp zipfile zipimport zlib zoneinfo'.split(' '),
)
/** Common packages that work inside the process. */
const IN_PROCESS_PYTHON = /^(pydantic\w*|dotenv|typing_extensions|annotated_types|yaml|toml|tomli|click|typer|rich|tqdm|numpy|pandas|scipy|sklearn|matplotlib|PIL|jinja2|markupsafe|markdown|bs4|lxml|attrs?|marshmallow|jwt|jose|passlib|bcrypt|argon2|pwdlib|cryptography|itsdangerous|werkzeug|uvicorn|gunicorn|hypercorn|gevent|anyio|tenacity|backoff|loguru|structlog|pythonjsonlogger|alembic|email_validator|python_multipart|multipart|orjson|ujson|dateutil|pytz|slugify|six|setuptools|pkg_resources|pytest|faker|apscheduler|schedule|fastapi_utils|freezegun|environs|decouple|pypika|aiofiles|cachetools|simplejson|regex|chardet|certifi|flask_\w+|wtforms|corsheaders)$/i
const IN_PROCESS_JAVA = /^(java|javax|jakarta|jdk|sun|kotlin|scala|lombok|tools\.jackson|org\.codehaus\.jackson|reactor|javassist|ch\.qos|org\.(springframework|slf4j|apache\.(commons|logging|log4j)|junit|mockito|assertj|hamcrest|mapstruct|jspecify|quartz|jetbrains|json|yaml|joda|aspectj|hibernate|webjars|ehcache|w3c|xml)|com\.(fasterxml|google\.(common|gson|protobuf|inject|errorprone)|github\.benmanes|jayway)|io\.(swagger|micrometer|jsonwebtoken|netty|grpc|github\.resilience4j|projectreactor|reactivex))(\.|$)/
const CREDENTIAL = /^([A-Z][A-Z0-9_]*?)_(API_?KEY|API_TOKEN|ACCESS_KEY|ACCESS_TOKEN|AUTH_TOKEN|SECRET_KEY|KEY|TOKEN|SECRET)$/
const flat = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]/g, '')

export function findUnrecognised(files: readonly FileFacts[]): UnrecognisedLibrary[] {
  // Any folder or file of the repository can be an import root.
  const local = new Set(files.filter((f) => f.language === 'python').flatMap((f) => f.path.replace(/\.py$/, '').split('/')))
  const folders = [...new Set(files.filter((f) => f.language === 'java').map((f) => `/${f.path.split('/').slice(0, -1).join('/')}/`))]
  const found = new Map<string, UnrecognisedLibrary>()
  for (const file of files) {
    for (const imported of file.imports) {
      const name = file.language === 'python' ? pythonPackage(imported, local) : javaPackage(imported, folders)
      if (!name || isKnown(imported)) continue
      const credential = file.settings.map((s) => s.name).find((setting) => {
        const owner = flat(CREDENTIAL.exec(setting)?.[1] ?? '')
        return owner.length > 2 && flat(name).includes(owner)
      })
      const existing = found.get(name)
      if (!existing || (credential && !existing.credential)) found.set(name, { name, file: file.path, line: imported.line, ...(credential ? { credential } : {}) })
    }
  }
  return [...found.values()].sort((a, b) => Number(Boolean(b.credential)) - Number(Boolean(a.credential)) || a.name.localeCompare(b.name))
}

const isKnown = (i: ImportFact): boolean => libraryOfModule(i.module) !== undefined || i.names.some((n) => libraryOfModule(`${i.module}.${n}`) !== undefined)

function pythonPackage({ module }: ImportFact, local: ReadonlySet<string>): string | undefined {
  const parts = module.split('.')
  const root = parts[0]!
  if (!root || local.has(root) || PYTHON_STANDARD.has(root.toLowerCase()) || IN_PROCESS_PYTHON.test(root) || /_pb2(_grpc)?$/.test(module)) return undefined
  // Vendor namespaces say nothing on their own: `google.cloud.vision`.
  return /^(google|azure)$/.test(root) ? parts.slice(0, 3).join('.') : root
}

function javaPackage({ module }: ImportFact, folders: readonly string[]): string | undefined {
  if (IN_PROCESS_JAVA.test(module)) return undefined
  const parts = module.split('.').filter((p) => /^[a-z]/.test(p)).slice(0, 3)
  if (parts.length < 2) return undefined
  // Same organisation as the repository's own code: `com.shop.shared` next to `com.shop.orders`.
  const own = `/${parts.slice(0, 2).join('/')}/`
  return folders.some((f) => f.includes(own)) ? undefined : parts.join('.')
}
