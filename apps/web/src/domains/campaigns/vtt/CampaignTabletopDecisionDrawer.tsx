import { ActionIcon, Button, Drawer, Indicator, Stack, Text, Tooltip } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { CircleHelp } from 'lucide-react'
import { useRef, useState, type ComponentProps } from 'react'
import type {
  EncounterCommandResultDto,
  PendingEncounterRuleOccurrenceSummaryDto
} from '@artificer-toolkit/schema/api/encounters'
import { CampaignTabletopDecisionContent, DecisionTitle } from './CampaignTabletopDecisionContent'
import {
  decisionAnswererId,
  decisionHeading,
  decisionNeedsMap,
  NO_AREA_AIM,
  timedReactionOffer,
  type DecisionHeading,
  type LegendaryAreaAim
} from './CampaignTabletopDecisionDrawer.model'
import { CampaignTabletopDecisionModal } from './CampaignTabletopDecisionModal'
import { useDecisionModal } from './useDecisionModal'

type ContentProps = ComponentProps<typeof CampaignTabletopDecisionContent>

/**
 * The pending decision's badge and the surface it opens: a modal for a choice the viewer answers
 * where they are, the side panel for one that needs the map in view.
 */
export function CampaignTabletopDecisionDrawer({
  actsFor,
  aim = NO_AREA_AIM,
  pending,
  skipped,
  onResolve,
  ...content
}: Pick<
  ContentProps,
  'canVoid' | 'connected' | 'encounter' | 'latestRoll' | 'submitting' | 'onResolve'
> & {
  /** Whether this viewer is the one who answers for an actor; their modal opens by itself. */
  actsFor?: (actorId: string) => boolean
  /** What a Legendary option needs to have its area aimed on the map; absent away from the stage. */
  aim?: LegendaryAreaAim
  pending: PendingEncounterRuleOccurrenceSummaryDto | null
  /** Set once the GM skipped this decision after it was shown (D39); closing it dismisses it. */
  skipped: { onDismiss: () => void } | null
}) {
  const decisionKey = pending && `${pending.occurrenceId}:${pending.occurrenceVersion}`
  // The other choices that need no map move to the modal with the quick choices' own slice.
  const inModal = pending?.kind === 'FAILED_SAVE_CHOICE' && !decisionNeedsMap(pending)
  const answererId = pending && decisionAnswererId(pending)
  const modal = useDecisionModal({
    decisionKey: inModal ? decisionKey : null,
    opensItself: answererId !== null && (actsFor?.(answererId) ?? false)
  })
  const badge = useRef<HTMLButtonElement>(null)
  const [useGone, setUseGone] = useState<{ heading: DecisionHeading; label: string } | null>(null)

  // A timed reaction opens its panel: it declines when its time runs out (D207).
  const timed = pending !== null && timedReactionOffer(pending) !== null
  const [panelOpened, panel] = useDisclosure(timed)
  const [trackedKey, setTrackedKey] = useState(decisionKey)
  if (trackedKey !== decisionKey) {
    setTrackedKey(decisionKey)
    if (timed) panel.open()
    else if (!pending || inModal) panel.close()
  }

  async function resolve(
    command: Parameters<ContentProps['onResolve']>[0]
  ): Promise<EncounterCommandResultDto> {
    const result = await onResolve(command)
    if (result.failedSaveUseGone && pending)
      setUseGone({
        heading: decisionHeading(
          pending,
          content.canVoid,
          command.type === 'RESOLVE_RULE_OCCURRENCE' &&
            command.resolution.kind === 'AREA_FAILED_SAVE_CHOICE'
            ? command.resolution.actorId
            : undefined
        ),
        label: result.failedSaveUseGone
      })
    return result
  }

  function setAside() {
    // The badge is how the decision comes back, so the focus waits there.
    if (!modal.typing) badge.current?.focus()
    modal.setAside()
  }

  const heading = pending && decisionHeading(pending, content.canVoid)
  return (
    <>
      {pending && heading ? (
        inModal ? (
          <Button
            aria-label={`Open pending decision: ${heading.title}`}
            leftSection={<CircleHelp aria-hidden size={18} />}
            ref={badge}
            size='sm'
            onClick={modal.open}
          >
            {heading.title}
          </Button>
        ) : (
          <Tooltip label='Pending decision'>
            <Indicator color='orange' size={8}>
              <ActionIcon
                aria-label='Open pending decision'
                size='lg'
                variant='filled'
                onClick={panel.open}
              >
                <CircleHelp aria-hidden size={18} />
              </ActionIcon>
            </Indicator>
          </Tooltip>
        )
      ) : null}
      {pending && inModal ? (
        <CampaignTabletopDecisionModal
          opened={modal.opened && !useGone}
          typing={modal.typing}
          onClose={setAside}
        >
          <CampaignTabletopDecisionContent
            {...content}
            aim={aim}
            opened={modal.opened}
            pending={pending}
            skipped={skipped !== null}
            onResolve={resolve}
            onSetAside={setAside}
          />
        </CampaignTabletopDecisionModal>
      ) : null}
      {pending && !inModal ? (
        <Drawer
          closeButtonProps={{ 'aria-label': 'Close pending decision' }}
          // Aiming hides the drawer to free the map without unmounting it, so the chosen option and
          // aim return with it.
          closeOnEscape={!aim.aiming && !timed}
          lockScroll={!aim.aiming}
          opened={panelOpened}
          position='right'
          size='min(30rem, 100vw)'
          styles={aim.aiming ? { root: { display: 'none' } } : undefined}
          title='Pending decision'
          trapFocus={!aim.aiming}
          zIndex={410}
          onClose={() => {
            panel.close()
            skipped?.onDismiss()
          }}
        >
          <CampaignTabletopDecisionContent
            {...content}
            aim={aim}
            opened={panelOpened}
            pending={pending}
            skipped={skipped !== null}
            onResolve={resolve}
          />
        </Drawer>
      ) : null}
      <CampaignTabletopDecisionModal opened={useGone !== null} onClose={() => setUseGone(null)}>
        {useGone ? (
          <Stack gap='sm'>
            <div>
              <DecisionTitle actors={content.encounter.actors} heading={useGone.heading} />
            </div>
            <Text size='sm'>
              {useGone.label} has no uses left, so {content.canVoid ? 'the' : 'your'} save still
              fails. Nothing was spent.
            </Text>
            <Button variant='default' onClick={() => setUseGone(null)}>
              OK
            </Button>
          </Stack>
        ) : null}
      </CampaignTabletopDecisionModal>
    </>
  )
}
