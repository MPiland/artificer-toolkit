import { ActionIcon, Button, Drawer, Indicator, Stack, Text, Tooltip } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { CircleHelp } from 'lucide-react'
import { useId, useRef, useState, type ComponentProps } from 'react'
import type { CampaignDetailDto } from '@artificer-toolkit/schema/api/campaignCore'
import type {
  EncounterCommandResultDto,
  PendingEncounterRuleOccurrenceSummaryDto
} from '@artificer-toolkit/schema/api/encounters'
import { foundationVars } from '#css/foundations.css'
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
import { decisionFirstFocus } from './decisionFirstFocus'
import { answersForEncounterActor } from './encounterActorControl'
import { useDecisionModal } from './useDecisionModal'
import { useSecondsLeft } from './useSecondsLeft'

type ContentProps = ComponentProps<typeof CampaignTabletopDecisionContent>

/**
 * The pending decision's badge and the surface it opens: a modal for a choice the viewer answers
 * where they are, the side panel for one that needs the map in view.
 */
export function CampaignTabletopDecisionDrawer({
  aim = NO_AREA_AIM,
  pending,
  skipped,
  viewer,
  onResolve,
  ...content
}: Pick<ContentProps, 'connected' | 'encounter' | 'latestRoll' | 'submitting' | 'onResolve'> & {
  /** What a Legendary option needs to have its area aimed on the map; absent away from the stage. */
  aim?: LegendaryAreaAim
  pending: PendingEncounterRuleOccurrenceSummaryDto | null
  /** Set once the GM skipped this decision after it was shown (D39); closing it dismisses it. */
  skipped: { onDismiss: () => void } | null
  /** Who is looking: a modal opens by itself only for the one who answers. */
  viewer: { campaign: CampaignDetailDto; currentUserId: string }
}) {
  const canVoid = viewer.campaign.role === 'OWNER'
  const decisionKey = pending && `${pending.occurrenceId}:${pending.occurrenceVersion}`
  const inModal = pending !== null && !decisionNeedsMap(pending)
  const { actors } = content.encounter
  const answererId = pending && decisionAnswererId(pending)
  const answerer = actors.find(({ id }) => id === answererId)
  const modal = useDecisionModal({
    decisionKey: inModal ? decisionKey : null,
    opensItself: answererId
      ? answerer !== undefined &&
        answersForEncounterActor(viewer.campaign, viewer.currentUserId, answerer, actors)
      : canVoid
  })
  const badge = useRef<HTMLButtonElement>(null)
  const badgeTextId = useId()
  const [useGone, setUseGone] = useState<{ heading: DecisionHeading; label: string } | null>(null)

  const [panelOpened, panel] = useDisclosure(false)
  const [trackedKey, setTrackedKey] = useState(decisionKey)
  if (trackedKey !== decisionKey) {
    setTrackedKey(decisionKey)
    if (!pending || inModal) panel.close()
  }

  async function resolve(
    command: Parameters<ContentProps['onResolve']>[0]
  ): Promise<EncounterCommandResultDto> {
    const result = await onResolve(command)
    if (result.failedSaveUseGone && pending)
      setUseGone({
        heading: decisionHeading(
          pending,
          canVoid,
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
    skipped?.onDismiss()
  }

  const heading = pending && decisionHeading(pending, canVoid)
  const answerBy = pending && timedReactionOffer(pending)?.answerBy
  return (
    <>
      {pending && heading ? (
        inModal ? (
          <Button
            aria-describedby={badgeTextId}
            aria-label='Open pending decision'
            leftSection={<CircleHelp aria-hidden size={18} />}
            ref={badge}
            size='sm'
            onClick={modal.open}
          >
            <span id={badgeTextId}>
              {heading.title}
              {answerBy ? <BadgeCountdown answerBy={answerBy} /> : null}
            </span>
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
            canVoid={canVoid}
            aim={aim}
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
          closeOnEscape={!aim.aiming}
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
            canVoid={canVoid}
            aim={aim}
            pending={pending}
            skipped={skipped !== null}
            onResolve={resolve}
          />
        </Drawer>
      ) : null}
      <CampaignTabletopDecisionModal opened={useGone !== null} onClose={() => setUseGone(null)}>
        {useGone ? (
          <Stack gap='sm' {...decisionFirstFocus({ onEscape: () => setUseGone(null) })}>
            <div>
              <DecisionTitle actors={actors} heading={useGone.heading} />
            </div>
            <Text size='sm'>
              {useGone.label} has no uses left, so {canVoid ? 'the' : 'your'} save still fails.
              Nothing was spent.
            </Text>
            <Button
              c={foundationVars.color.text.primary}
              variant='default'
              onClick={() => setUseGone(null)}
            >
              OK
            </Button>
          </Stack>
        ) : null}
      </CampaignTabletopDecisionModal>
    </>
  )
}

/** The time a set-aside reaction still has, after its name on the badge. */
function BadgeCountdown({ answerBy }: { answerBy: number }) {
  const secondsLeft = useSecondsLeft(answerBy)
  return secondsLeft === null ? null : ` · ${secondsLeft} s`
}
