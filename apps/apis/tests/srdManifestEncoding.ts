import { brotliCompressSync } from 'node:zlib'
import { jsonValueSchema } from '@artificer-toolkit/schema/projections/identity'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'

/** A corpus embedded the way the generated SRD manifest is: with its checksum, base64 of Brotli-compressed JSON. */
export function encodeSrdCorpus(corpus: object) {
  const manifestChecksum = checksumRuleDocument(jsonValueSchema.parse(corpus))
  const json = JSON.stringify({ ...corpus, manifestChecksum })
  return { encoded: brotliCompressSync(Buffer.from(json)).toString('base64'), manifestChecksum }
}
