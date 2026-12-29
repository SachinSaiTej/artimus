/** A small shop of six services, read from code, as a ready-made project. Loaded on first use. */
const files = import.meta.glob('../../../../examples/from-code/retail-shop/*.aal.json', { import: 'default' })

export const SAMPLE_PROJECT = {
  name: 'Retail shop',
  description: 'Six services read from Python and Java code. They talk through Kafka and APIs; each has its own database.',
  serviceCount: Object.keys(files).length,
}

export function loadSampleProject(): Promise<unknown[]> {
  return Promise.all(Object.keys(files).sort().map((path) => files[path]!()))
}
