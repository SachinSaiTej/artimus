/**
 * Generates docs/aal/AAL_JSON_SCHEMA.json from the Zod schema, so the published
 * JSON Schema is always in step with the code. The server checks documents against its
 * own copy, because its container is built from services/api alone. Run: `npm run emit:schema`.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { z } from 'zod'
import { aalDocumentSchema } from '../src/schema'
import { SUPPORTED_AAL_VERSIONS } from '../src/version'

const here = dirname(fileURLToPath(import.meta.url))
const outFiles = ['docs/aal/AAL_JSON_SCHEMA.json', 'services/api/artimus_api/aal_schema.json'].map((file) => resolve(here, '../../..', file))

const generated = z.toJSONSchema(aalDocumentSchema, {
  target: 'draft-2020-12',
  // Zod describes a parsed document, which has every default filled in. A file may leave those out.
  override: ({ jsonSchema }) => {
    const { properties, required } = jsonSchema
    if (properties && required) {
      jsonSchema.required = required.filter((key) => (properties[key] as { default?: unknown }).default === undefined)
    }
  },
})

const schema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://artimus.dev/schema/aal/v1.json',
  title: 'Artimus Architecture Language (AAL) v1',
  ...generated,
  properties: { ...generated.properties, aalVersion: { enum: [...SUPPORTED_AAL_VERSIONS] } },
}

for (const file of outFiles) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(schema, null, 2) + '\n')
  console.log(`Wrote ${file}`)
}
