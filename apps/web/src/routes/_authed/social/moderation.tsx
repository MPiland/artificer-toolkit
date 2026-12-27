import { createFileRoute, notFound } from '@tanstack/react-router'
import { SocialModerationPage } from '#domains/social/SocialModerationPage'

export const Route = createFileRoute('/_authed/social/moderation')({
  // The server refuses the queue on its own; this keeps the refusal from reading as an outage.
  beforeLoad: ({ context }) => {
    if (!context.isSuperAdmin) throw notFound()
  },
  component: SocialModerationPage
})
