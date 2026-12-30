import { Alert } from '@mantine/core'

/** Stands in for the fields of a published record's row that lost its id. */
export function MissingRowIdentityNotice() {
  return (
    <Alert color='yellow' role='alert'>
      This row is missing information the app needs, so it can&apos;t be edited. Remove it and add
      it again, or delete this draft to go back to the published version.
    </Alert>
  )
}
