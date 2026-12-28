import { Accordion, Checkbox, Loader, Stack, Text, TextInput } from '@mantine/core'
import { useState } from 'react'
import type { AuthoredSubjectKindDto } from '@artificer-toolkit/schema/api/content'
import {
  shareRowKey,
  type ShareRowState,
  type SharedContentTarget
} from './useCampaignContentSharing'
import * as contentStyles from './campaignContent.css'

/** A type with more owned records than this gets a filter box. */
const FILTER_THRESHOLD = 10

export interface OwnedContentItem {
  id: string
  label: string
}

/** One content type's owned homebrew as a checklist; ticked means shared with the Campaign. */
export function CampaignContentGroup({
  items,
  label,
  onChange,
  ownerUserId,
  rows,
  sharedIds,
  subjectKind
}: {
  items: readonly OwnedContentItem[]
  label: string
  onChange: (target: SharedContentTarget, shared: boolean, itemLabel: string) => void
  ownerUserId: string
  rows: ReadonlyMap<string, ShareRowState>
  sharedIds: ReadonlySet<string>
  subjectKind: AuthoredSubjectKindDto
}) {
  const [filter, setFilter] = useState('')
  const needle = filter.trim().toLowerCase()
  const visible = needle ? items.filter((item) => item.label.toLowerCase().includes(needle)) : items
  const sharedCount = items.filter((item) => sharedIds.has(item.id)).length
  return (
    <Accordion.Item value={subjectKind}>
      <Accordion.Control>
        <span className={contentStyles.groupHeader}>
          <Text component='span' fw={600}>
            {label}
          </Text>
          <Text c='dimmed' component='span' size='sm'>
            {sharedCount} of {items.length} shared
          </Text>
        </span>
      </Accordion.Control>
      <Accordion.Panel>
        <Stack gap={0}>
          {items.length > FILTER_THRESHOLD ? (
            <TextInput
              aria-label={`Filter ${label} homebrew`}
              mb='xs'
              onChange={(event) => setFilter(event.currentTarget.value)}
              placeholder='Filter by name'
              type='search'
              value={filter}
            />
          ) : null}
          {visible.map((item) => {
            const row = rows.get(shareRowKey({ subjectKind, subjectId: item.id }))
            const checked = row?.pending ? row.pending === 'SHARE' : sharedIds.has(item.id)
            return (
              <div className={contentStyles.shareRow} key={item.id}>
                <Checkbox
                  aria-busy={Boolean(row?.pending)}
                  checked={checked}
                  error={row?.error}
                  label={item.label}
                  onChange={(event) => {
                    if (row?.pending) return
                    onChange(
                      { subjectKind, subjectId: item.id, sharedBy: ownerUserId },
                      event.currentTarget.checked,
                      item.label
                    )
                  }}
                />
                {row?.pending ? <Loader aria-label='Saving' size='xs' /> : null}
              </div>
            )
          })}
          {visible.length === 0 ? (
            <Text c='dimmed' size='sm'>
              No {label.toLowerCase()} homebrew matches that filter.
            </Text>
          ) : null}
        </Stack>
      </Accordion.Panel>
    </Accordion.Item>
  )
}
