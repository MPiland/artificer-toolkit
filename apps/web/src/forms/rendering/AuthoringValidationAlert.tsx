import { Alert, List, Text } from '@mantine/core'
import { useAuthoringResolution, useAuthoringSession } from '../layout/AuthoringFormContext'
import {
  findAuthoringValidationTarget,
  type AuthoringNavigationTarget
} from '../layout/authoringNavigation'
import { describeIssuePath } from './authoringIssueLabel'

type AuthoringValidationAlertProps = {
  /** The canvas has no step rail, so it lists every issue. */
  listsAllIssues?: boolean
  /** Also lists the issues no step owns, which no other target would show. */
  listsUnownedIssues?: boolean
  target?: AuthoringNavigationTarget
  validationTargets: readonly AuthoringNavigationTarget[]
}

export function AuthoringValidationAlert({
  listsAllIssues = false,
  listsUnownedIssues = false,
  target,
  validationTargets
}: AuthoringValidationAlertProps) {
  const { validationIssues } = useAuthoringSession()
  const { model } = useAuthoringResolution()
  if (!target && !listsAllIssues) return null

  const issues = validationIssues.filter((issue) => {
    if (listsAllIssues) return true
    const owner = findAuthoringValidationTarget(issue.path, validationTargets)
    return owner ? owner.id === target?.id : listsUnownedIssues
  })
  if (issues.length === 0) return null

  return (
    <Alert color='red' title='Fix validation issues'>
      <List size='sm' spacing={4} withPadding>
        {issues.map((issue, index) => {
          const field = describeIssuePath(model, issue.path)
          return (
            <List.Item key={index}>
              {field ? (
                <Text component='span' fw={600} inherit>
                  {field}:{' '}
                </Text>
              ) : null}
              {issue.message}
            </List.Item>
          )
        })}
      </List>
    </Alert>
  )
}
