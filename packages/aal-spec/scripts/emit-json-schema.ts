/**
 * Generates docs/aal/AAL_JSON_SCHEMA.json from the Zod schema, so the published
 * JSON Schema is always in step with the code. Run: `npm run emit:schema`.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { z } from 'zod'
import { aalDocumentSchema } from '../src/schema'

const here = dirname(fileURLToPath(import.meta.url))
const outDir = resolve(here, '../../../docs/aal')
const outFile = resolve(outDir, 'AAL_JSON_SCHEMA.json')

const generated = z.toJSONSchema(aalDocumentSchema, { target: 'draft-2020-12' })

const schema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://artimus.dev/schema/aal/v1.json',
  title: 'Artimus Architecture Language (AAL) v1',
  ...generated,
}

mkdirSync(outDir, { recursive: true })
writeFileSync(outFile, JSON.stringify(schema, null, 2) + '\n')
console.log(`Wrote ${outFile}`)
