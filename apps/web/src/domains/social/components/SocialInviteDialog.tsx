import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Modal,
  Popover,
  Stack,
  Text,
  TextInput
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { notifications } from '@mantine/notifications'
import { useMutation } from '@tanstack/react-query'
import { CircleHelp } from 'lucide-react'
import { type SubmitEvent, useState } from 'react'
import type { SocialListingDto } from '@artificer-toolkit/schema/api/socialHub'
import { api as convexApi } from '@artificer-toolkit/apis/convex/api'
import { useMutation as useConvexMutation } from 'convex/react'
import { errorMessage } from '#app/lib/errorMessage'

export function SocialInviteDialog({
  listing
}: {
  listing: Pick<SocialListingDto, 'listingPublicId' | 'version' | 'status' | 'title'>
}) {
  const [opened, { close, open }] = useDisclosure(false)
  const [recipient, setRecipient] = useState('')
  const createInvitation = useConvexMutation(convexApi.social.invitations.create)
  const createEmailInvitation = useConvexMutation(convexApi.social.invitations.createForEmail)
  const invite = useMutation({
    // An address names an email invitation; anything else is a username.
    mutationFn: async (value: string) => {
      const target = {
        listingPublicId: listing.listingPublicId,
        expectedListingVersion: listing.version
      }
      if (value.includes('@')) {
        await createEmailInvitation({ ...target, email: value })
        // Worded the same whether or not the address has an account (SOCIAL-1.12).
        return "Invitation sent. They'll find it in their Social Hub inbox after signing in."
      }
      await createInvitation({ ...target, username: value })
      return 'Invitation added to the player inbox.'
    },
    onSuccess: (message) => {
      notifications.show({ color: 'green', message })
      setRecipient('')
      close()
    }
  })

  return (
    <>
      <Button disabled={listing.status !== 'OPEN'} size='xs' variant='default' onClick={open}>
        Invite player
      </Button>
      <Modal
        centered
        opened={opened}
        title={
          <Group gap='xs' wrap='nowrap'>
            <span>Invite to {listing.title}</span>
            <Popover position='bottom' shadow='md' width={280} withinPortal>
              <Popover.Target>
                <ActionIcon aria-label='How invitations work' size='sm' variant='subtle'>
                  <CircleHelp aria-hidden size={16} />
                </ActionIcon>
              </Popover.Target>
              <Popover.Dropdown>
                <Text size='sm'>
                  A username reaches that player&apos;s Social Hub inbox. An email address reaches
                  its account&apos;s inbox, or invites them to sign up first. For privacy, you
                  won&apos;t see which, and email invitations stay off your invitation list.
                </Text>
              </Popover.Dropdown>
            </Popover>
          </Group>
        }
        onClose={close}
      >
        <form
          onSubmit={(event: SubmitEvent) => {
            event.preventDefault()
            invite.mutate(recipient.trim())
          }}
        >
          <Stack>
            <TextInput
              autoCapitalize='none'
              autoComplete='off'
              data-autofocus
              inputMode='email'
              label='Email or username'
              maxLength={320}
              required
              spellCheck={false}
              value={recipient}
              onChange={(event) => setRecipient(event.currentTarget.value)}
            />
            {invite.error ? <Alert color='red'>{errorMessage(invite.error)}</Alert> : null}
            <Button disabled={!recipient.trim()} loading={invite.isPending} type='submit'>
              Send invitation
            </Button>
          </Stack>
        </form>
      </Modal>
    </>
  )
}
