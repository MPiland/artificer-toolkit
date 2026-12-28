import { Accordion, Stack, Text } from '@mantine/core'
import { Link } from '@tanstack/react-router'
import type { SocialModerationEvidenceDto } from '@artificer-toolkit/schema/api/socialModeration'
import { formatEnumLabel } from '#components/AuthoredDetail'
import {
  formatCapturedSchedule,
  formatListingLocation,
  formatSocialTimestamp,
  socialListingPolicyFields
} from '../socialModels'
import { tableSafetyPracticeOptions } from '#domains/campaigns/tableSafetyPractices'
import { SocialDetailField } from './SocialDetailField'

type Evidence = SocialModerationEvidenceDto['evidence']
type ListingEvidence = Extract<Evidence, { audience: unknown }>
type ApplicationEvidence = Extract<Evidence, { applicationPublicId: unknown }>

/** The reported content as it was when the report was filed; it may have changed since. */
export function SocialModerationEvidence({ evidence }: { evidence: Evidence }) {
  if ('applicationPublicId' in evidence) return <ApplicationEvidenceView evidence={evidence} />
  if ('listingPublicId' in evidence) return <ListingEvidenceView evidence={evidence} />
  return (
    <Stack gap='xs'>
      <ProfileFact
        label='Reported player'
        profilePublicId={evidence.profilePublicId}
        username={evidence.username}
      />
    </Stack>
  )
}

function ListingEvidenceView({ evidence }: { evidence: ListingEvidence }) {
  return (
    <Stack gap='xs'>
      <Fact label='Listing' value={evidence.title} />
      <ProfileFact
        label='Host'
        profilePublicId={evidence.hostProfilePublicId}
        username={evidence.hostUsername}
      />
      <Fact label='Listing status' value={formatEnumLabel(evidence.status)} />
      <Fact label='Audience' value={formatEnumLabel(evidence.audience)} />
      <Fact label='Format' value={formatEnumLabel(evidence.format)} />
      <Fact label='Content' value={formatEnumLabel(evidence.contentMaturity)} />
      <Fact label='Location' value={formatListingLocation(evidence)} />
      <Fact label='Schedule' value={formatCapturedSchedule(evidence.schedule)} />
      <Fact label='Timezone' value={evidence.schedule.timeZone} />
      <Fact label='Captured' value={formatSocialTimestamp(evidence.capturedAt)} />
      <SocialDetailField label='Summary' value={evidence.summary} />
      <SocialDetailField
        label='Tone'
        value={[evidence.toneTags.map(formatEnumLabel).join(', '), evidence.toneDetails]
          .filter(Boolean)
          .join('. ')}
      />
      <ExpectationsView expectations={evidence.expectations} />
    </Stack>
  )
}

function ApplicationEvidenceView({ evidence }: { evidence: ApplicationEvidence }) {
  return (
    <Stack gap='xs'>
      <ProfileFact
        label='Applicant'
        profilePublicId={evidence.applicantProfilePublicId}
        username={evidence.applicantUsername}
      />
      <Fact label='Listing' value={evidence.listingTitle} />
      <ProfileFact
        label='Host'
        profilePublicId={evidence.hostProfilePublicId}
        username={evidence.hostUsername}
      />
      <Fact label='Application status' value={formatEnumLabel(evidence.status)} />
      <Fact label='Submitted' value={formatSocialTimestamp(evidence.submittedAt)} />
      {evidence.respondedAt ? (
        <Fact label='Answered' value={formatSocialTimestamp(evidence.respondedAt)} />
      ) : null}
      <Fact label='Captured' value={formatSocialTimestamp(evidence.capturedAt)} />
      <SocialDetailField label='Message' value={evidence.message} />
      <ExpectationsView expectations={evidence.expectations} />
    </Stack>
  )
}

function ExpectationsView({ expectations }: { expectations: ListingEvidence['expectations'] }) {
  return (
    <Accordion>
      <Accordion.Item value='expectations'>
        <Accordion.Control>Table expectations</Accordion.Control>
        <Accordion.Panel>
          <Stack gap='sm'>
            {socialListingPolicyFields.map(([label, field]) => (
              <SocialDetailField key={field} label={label} value={expectations[field]} />
            ))}
            <SocialDetailField
              label='Safety practices'
              value={tableSafetyPracticeOptions
                .filter((option) => expectations.safetyPractices.includes(option.value))
                .map((option) => option.label)
                .join(', ')}
            />
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>
    </Accordion>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <Text>
      <strong>{label}:</strong> {value}
    </Text>
  )
}

function ProfileFact({
  label,
  profilePublicId,
  username
}: {
  label: string
  profilePublicId: string
  username: string
}) {
  return (
    <Text>
      <strong>{label}:</strong>{' '}
      <Link params={{ profilePublicId }} to='/social/profiles/$profilePublicId'>
        @{username}
      </Link>
    </Text>
  )
}
