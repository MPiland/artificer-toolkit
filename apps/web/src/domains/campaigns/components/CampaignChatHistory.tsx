import { ActionIcon, Button, Group, Menu, Stack, Text } from '@mantine/core'
import { LoadingState } from '#app/ui/primitives/LoadingState'
import { MoreHorizontal } from 'lucide-react'
import type { ComponentProps, RefObject } from 'react'
import clsx from 'clsx'
import type { EncounterTimelineDto } from '@artificer-toolkit/schema/api/encounters'
import { deletedCampaignAuthorLabel } from '@artificer-toolkit/schema/api/campaignCommunication'
import type { CampaignChatEntryDto } from '@artificer-toolkit/schema/api/campaignCommunication'
import type { RollHistoryEntryDto } from '@artificer-toolkit/schema/api/rolls'
import { CharacterSheetRollReveal } from '#app/domains/characters/sheet/dice/CharacterSheetRollReveal'
import { formatRollEvidence } from '#app/components/dice/dice.utils'
import * as chatStyles from './CampaignChat.css'
import { CampaignRuleCheckRoll } from './CampaignRuleCheckRoll'
import type { CampaignChatRoom, CampaignRollView } from './campaignChat.types'

export function CampaignChatHistory({
  chatLog,
  conversationLabel,
  currentUserId,
  directUserId,
  encounterEntries,
  entries,
  hasNextPage,
  isHistoryLoading,
  isLoadingOlderMessages,
  isPrivateRollsError,
  isPrivateRollsPending,
  privateRolls,
  rollView,
  room,
  onEntryAction,
  onLoadOlderMessages,
  onRevealRoll
}: {
  chatLog: RefObject<HTMLDivElement | null>
  conversationLabel: string
  currentUserId: string
  directUserId: string | undefined
  encounterEntries:
    | Pick<EncounterTimelineDto['entries'][number], 'id' | 'visibility' | 'roll' | 'createdAt'>[]
    | undefined
  entries: readonly CampaignChatEntryDto[]
  hasNextPage: boolean
  isHistoryLoading: boolean
  isLoadingOlderMessages: boolean
  isPrivateRollsError: boolean
  isPrivateRollsPending: boolean
  privateRolls: readonly RollHistoryEntryDto[] | undefined
  rollView: CampaignRollView
  room: CampaignChatRoom
  onEntryAction: (action: { kind: 'EDIT' | 'UNSEND'; entry: CampaignChatEntryDto }) => void
  onLoadOlderMessages: () => void
  onRevealRoll: ComponentProps<typeof CharacterSheetRollReveal>['onReveal']
}) {
  const showRolls = rollView !== null

  return (
    <div
      className={chatStyles.chatLog}
      aria-label={`${conversationLabel} history`}
      aria-live='polite'
      role='log'
      ref={chatLog}
    >
      {!showRolls && hasNextPage ? (
        <Button
          className={chatStyles.historyControl}
          loading={isLoadingOlderMessages}
          size='compact-sm'
          variant='subtle'
          onClick={onLoadOlderMessages}
        >
          Load older messages
        </Button>
      ) : null}
      {rollView === 'MINE' && isPrivateRollsPending ? (
        <LoadingState label='Loading rolls' variant='rows' />
      ) : null}
      {rollView === 'MINE' && isPrivateRollsError ? (
        <Text c='red'>Roll history could not be loaded.</Text>
      ) : null}
      {rollView === 'MINE' && !isPrivateRollsPending && !privateRolls?.length ? (
        <Text c='dimmed'>No private rolls yet.</Text>
      ) : null}
      {rollView === 'MINE'
        ? privateRolls?.map((privateRoll) => (
            <div
              className={clsx(chatStyles.chatMessageRow, chatStyles.chatMessageRowOwn)}
              key={privateRoll.id}
            >
              <article
                aria-label='Private roll'
                className={clsx(
                  chatStyles.chatBubble,
                  chatStyles.chatBubbleOwn,
                  chatStyles.rollBubble
                )}
              >
                <div className={chatStyles.chatMessageMeta}>
                  <Text className={chatStyles.chatAuthor} fw={600} size='sm'>
                    {privateRoll.source.label}
                  </Text>
                  <Text c='dimmed' size='xs'>
                    {formatChatTime(privateRoll.createdAt)}
                  </Text>
                </div>
                {privateRoll.ruleCheck ? (
                  <CampaignRuleCheckRoll
                    evidence={privateRoll.evidence}
                    ruleCheck={privateRoll.ruleCheck}
                  />
                ) : (
                  <>
                    <Text>
                      Rolled <strong>{privateRoll.evidence.total}</strong>
                    </Text>
                    <Text c='dimmed' size='xs'>
                      {formatRollEvidence(privateRoll.evidence)}
                    </Text>
                  </>
                )}
                <CharacterSheetRollReveal roll={privateRoll} onReveal={onRevealRoll} />
              </article>
            </div>
          ))
        : null}
      {rollView === 'ENCOUNTER' && !encounterEntries?.some((entry) => entry.roll) ? (
        <Text c='dimmed'>No enemy rolls yet.</Text>
      ) : null}
      {rollView === 'ENCOUNTER'
        ? encounterEntries?.flatMap((entry) => {
            const encounterRoll = entry.roll
            if (!encounterRoll) return []
            return [
              <div className={chatStyles.chatMessageRow} key={entry.id}>
                <article
                  aria-label={`${encounterRoll.characterLabel ?? 'Enemy'} roll`}
                  className={clsx(chatStyles.chatBubble, chatStyles.rollBubble)}
                >
                  <div className={chatStyles.chatMessageMeta}>
                    <Text className={chatStyles.chatAuthor} fw={600} size='sm'>
                      {encounterRoll.characterLabel ?? 'Enemy'} · {encounterRoll.source.label}
                    </Text>
                    <Text c='dimmed' size='xs'>
                      {formatChatTime(entry.createdAt)}
                    </Text>
                  </div>
                  <Text>
                    Rolled <strong>{encounterRoll.evidence.total}</strong>
                  </Text>
                  <Text c='dimmed' size='xs'>
                    {encounterRoll.normalizedExpression} · {entry.visibility.toLowerCase()}
                  </Text>
                </article>
              </div>
            ]
          })
        : null}
      {!showRolls && room === 'DIRECT' && !directUserId ? (
        <Text className={chatStyles.chatEmpty} c='dimmed'>
          Choose a Campaign member to start a direct conversation.
        </Text>
      ) : null}
      {!showRolls && isHistoryLoading ? (
        <LoadingState label='Loading messages' variant='rows' />
      ) : null}
      {!showRolls &&
      !isHistoryLoading &&
      (room !== 'DIRECT' || directUserId) &&
      entries.length === 0 ? (
        <Text className={chatStyles.chatEmpty} c='dimmed'>
          No messages yet. Start the conversation below.
        </Text>
      ) : null}
      {!showRolls
        ? entries.map((entry) => (
            <div
              className={clsx(
                chatStyles.chatMessageRow,
                entry.authorUserId === currentUserId && chatStyles.chatMessageRowOwn
              )}
              key={entry.id}
            >
              <article
                className={clsx(
                  chatStyles.chatBubble,
                  entry.authorUserId === currentUserId && chatStyles.chatBubbleOwn,
                  entry.kind === 'ROLL' && chatStyles.rollBubble,
                  entry.unsentAt && chatStyles.unsentBubble
                )}
              >
                <div className={chatStyles.chatMessageMeta}>
                  <Text className={chatStyles.chatAuthor} fw={600} size='sm'>
                    {entry.authorUsername === deletedCampaignAuthorLabel
                      ? deletedCampaignAuthorLabel
                      : (entry.characterLabel ?? `@${entry.authorUsername}`)}
                  </Text>
                  <Group gap={4} wrap='nowrap'>
                    <Text c='dimmed' size='xs'>
                      {formatChatTime(entry.createdAt)}
                      {entry.editedAt ? ' · edited' : ''}
                    </Text>
                    {entry.authorUserId === currentUserId &&
                    !entry.unsentAt &&
                    entry.kind === 'CHAT' ? (
                      <Menu position='bottom-end' withinPortal>
                        <Menu.Target>
                          <ActionIcon aria-label='Message actions' size='sm' variant='subtle'>
                            <MoreHorizontal aria-hidden='true' size={15} />
                          </ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item onClick={() => onEntryAction({ kind: 'EDIT', entry })}>
                            Edit
                          </Menu.Item>
                          <Menu.Item
                            color='red'
                            onClick={() => onEntryAction({ kind: 'UNSEND', entry })}
                          >
                            Unsend
                          </Menu.Item>
                        </Menu.Dropdown>
                      </Menu>
                    ) : null}
                  </Group>
                </div>
                {entry.unsentAt ? (
                  <Text c='dimmed' fs='italic'>
                    Message unsent
                  </Text>
                ) : entry.kind === 'ROLL_NOTICE' ? (
                  <Text c='dimmed' fs='italic'>
                    {entry.characterLabel
                      ? `${entry.characterLabel} made a roll`
                      : 'The GM made a roll'}
                  </Text>
                ) : entry.kind === 'ROLL' ? (
                  <Stack gap='xs'>
                    {entry.rolls.map(({ roll, revealedByGm }) => (
                      <div key={roll.id}>
                        {roll.ruleCheck ? (
                          <CampaignRuleCheckRoll
                            evidence={roll.evidence}
                            ruleCheck={roll.ruleCheck}
                          />
                        ) : (
                          <Text>
                            Rolled {roll.normalizedExpression}:{' '}
                            <strong>{roll.evidence.total}</strong>
                          </Text>
                        )}
                        {revealedByGm ? (
                          <Text c='dimmed' size='xs'>
                            Revealed by GM
                          </Text>
                        ) : null}
                      </div>
                    ))}
                  </Stack>
                ) : (
                  <Text style={{ whiteSpace: 'pre-wrap' }}>{entry.body}</Text>
                )}
              </article>
            </div>
          ))
        : null}
    </div>
  )
}

function formatChatTime(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  }).format(new Date(value))
}
