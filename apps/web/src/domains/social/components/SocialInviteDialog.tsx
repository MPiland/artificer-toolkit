import {
  Alert,
  Button,
  type ButtonProps,
  Group,
  Modal,
  Select,
  Stack,
  Text,
  TextInput
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { notifications } from '@mantine/notifications'
import { useMutation } from '@tanstack/react-query'
import { type SubmitEvent, useState } from 'react'
import { HelpIcon } from '#app/ui/primitives/HelpIcon'
import { api as convexApi } from '@artificer-toolkit/apis/convex/api'
import { useMutation as useConvexMutation } from 'convex/react'
import { errorMessage } from '#app/lib/errorMessage'
import type { InviteDestination, InviteUnavailable } from '../socialInviteModel'

/**
 * Invites a player into a Campaign, through one of its listings or the Campaign itself. With
 * several destinations the GM picks one; while none can invite, the action says why.
 */
export function SocialInviteDialog({
  destinations,
  unavailable,
  loading = false,
  size = 'xs',
  onLoadMore
}: {
  destinations: readonly InviteDestination[]
  unavailable?: InviteUnavailable
  loading?: boolean
  /** Matches the buttons beside it. */
  size?: ButtonProps['size']
  /** Loads more destinations into the picker, while there are more to load. */
  onLoadMore?: () => void
}) {
  const [opened, { close, open }] = useDisclosure(false)
  const [recipient, setRecipient] = useState('')
  const [chosenKey, setChosenKey] = useState<string | null>(null)
  const picking = destinations.length > 1 || onLoadMore !== undefined
  const destination = picking
    ? destinations.find((option) => destinationKey(option) === chosenKey)
    : destinations[0]
  const createInvitation = useConvexMutation(convexApi.social.invitations.create)
  const createEmailInvitation = useConvexMutation(convexApi.social.invitations.createForEmail)
  const invite = useMutation({
    // An address names an email invitation; anything else is a username.
    mutationFn: async ({
      value,
      target
    }: {
      value: string
      target: InviteDestination['target']
    }) => {
      if (value.includes('@')) {
        await createEmailInvitation({ target, email: value })
        // Worded the same whether or not the address has an account (SOCIAL-1.12).
        return "Invitation sent. They'll find it in their Social Hub inbox after signing in."
      }
      await createInvitation({ target, username: value })
      return 'Invitation added to the player inbox.'
    },
    onSuccess: (message) => {
      notifications.show({ color: 'green', message })
      setRecipient('')
      close()
    }
  })

  if (unavailable)
    return (
      <Group gap={6}>
        <Button disabled size={size} variant='default'>
          Invite player
        </Button>
        <Text c='dimmed' size='xs'>
          {unavailable.label}
        </Text>
        <HelpIcon label={unavailable.label}>
          <Text size='sm'>{unavailable.help}</Text>
        </HelpIcon>
      </Group>
    )

  return (
    <>
      <Button loading={loading} size={size} variant='default' onClick={open}>
        Invite player
      </Button>
      <Modal
        centered
        opened={opened}
        title={
          <Group gap='xs' wrap='nowrap'>
            <span>
              {!picking && destination ? `Invite to ${destination.name}` : 'Invite a player'}
            </span>
            <HelpIcon label='invitations'>
              <Text size='sm'>
                A username reaches that player&apos;s Social Hub inbox. An email address reaches its
                account&apos;s inbox, or invites them to sign up first. For privacy, you won&apos;t
                see which, and email invitations stay off your invitation list. Accepting seats the
                player in the Campaign Party.
              </Text>
            </HelpIcon>
          </Group>
        }
        onClose={close}
      >
        <form
          onSubmit={(event: SubmitEvent) => {
            event.preventDefault()
            if (destination) invite.mutate({ value: recipient.trim(), target: destination.target })
          }}
        >
          <Stack>
            {picking ? (
              <Select
                allowDeselect={false}
                data-autofocus
                data={destinations.map((option) => ({
                  label: option.name,
                  value: destinationKey(option)
                }))}
                label='Campaign'
                placeholder='Choose a Campaign'
                required
                value={chosenKey}
                onChange={setChosenKey}
              />
            ) : null}
            {onLoadMore ? (
              <Button size='xs' type='button' variant='subtle' onClick={onLoadMore}>
                Load more Campaigns
              </Button>
            ) : null}
            <TextInput
              autoCapitalize='none'
              autoComplete='off'
              // The GM chooses the Campaign first when there is a choice to make.
              data-autofocus={!picking || undefined}
              inputMode='email'
              label='Email or username'
              maxLength={320}
              required
              spellCheck={false}
              value={recipient}
              onChange={(event) => setRecipient(event.currentTarget.value)}
            />
            {invite.error ? <Alert color='red'>{errorMessage(invite.error)}</Alert> : null}
            <Button
              disabled={!recipient.trim() || !destination}
              loading={invite.isPending}
              type='submit'
            >
              Send invitation
            </Button>
          </Stack>
        </form>
      </Modal>
    </>
  )
}

function destinationKey({ target }: InviteDestination) {
  return target.kind === 'LISTING' ? target.listingPublicId : target.campaignId
}
