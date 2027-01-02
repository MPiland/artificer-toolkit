import { Alert } from '@mantine/core'
import { MISSING_ROW_IDENTITY_NOTICE } from './rowIdentity'

/** Stands in for the fields of a published record's row that lost its id. */
export function MissingRowIdentityNotice() {
  return (
    <Alert color='yellow' role='alert'>
      {MISSING_ROW_IDENTITY_NOTICE}
    </Alert>
  )
}
