/** Which files are read as source code, and which languages are only counted. */
export type Language = 'python' | 'java'

const READ: Record<string, Language> = { py: 'python', java: 'java' }

/** Languages Artimus recognises but does not read yet; reported so gaps are visible. */
const NOT_READ: Record<string, string> = {
  js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', ts: 'TypeScript', tsx: 'TypeScript', go: 'Go', cs: 'C#', rb: 'Ruby',
  php: 'PHP', rs: 'Rust', kt: 'Kotlin', scala: 'Scala', groovy: 'Groovy', swift: 'Swift', dart: 'Dart', ex: 'Elixir', exs: 'Elixir', c: 'C/C++', cc: 'C/C++', cpp: 'C/C++',
  vue: 'Vue', svelte: 'Svelte',
}

const extensionOf = (path: string): string => path.slice(path.lastIndexOf('.') + 1).toLowerCase()

export function languageOf(path: string): Language | undefined {
  return READ[extensionOf(path)]
}

export function unreadLanguageOf(path: string): string | undefined {
  return NOT_READ[extensionOf(path)]
}

const SUPPORT_DIRECTORY = /(^|\/)(tests?|testing|testdata|fixtures|docs?|examples?|samples?|migrations?|alembic|genproto|generated|\.[^/]+)\//i
const SUPPORT_FILE = /(^|\/)((test_[^/]*|[^/]*_test|conftest|setup|[^/]*_pb2(_grpc)?)\.py|[^/]*(Test|Tests|IT)\.java|(package|module)-info\.java)$/

/** Tests, docs, examples, and generated stubs do not describe the running system. */
export function isProductionSource(path: string): boolean {
  // Java package names are not folders of samples: `src/main/java/org/…/samples/petclinic`.
  const folders = path.replace(/((?:^|\/)src\/main\/java\/).*$/, '$1')
  return !SUPPORT_DIRECTORY.test(folders) && !SUPPORT_FILE.test(path)
}
