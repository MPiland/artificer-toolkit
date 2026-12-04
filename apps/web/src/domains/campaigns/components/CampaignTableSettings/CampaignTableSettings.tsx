import {
  Alert,
  Button,
  Checkbox,
  MultiSelect,
  NumberInput,
  Select,
  Switch,
  Text,
  Textarea,
  Title
} from '@mantine/core'
import { LoadingState } from '#app/ui/primitives/LoadingState'
import { tableSafetyPracticeOptions } from '../../tableSafetyPractices'
import { TableSafetyPracticeCheckbox } from '../TableSafetyPractice/TableSafetyPractice'
import { convexQuery } from '@convex-dev/react-query'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api as convexApi } from '@artificer-toolkit/apis/convex/api'
import {
  campaignPlaySettingsDtoSchema,
  campaignPlaySettingsOptionsDtoSchema,
  type CampaignPlaySettingsDto,
  type CampaignPlaySettingsOptionsDto
} from '@artificer-toolkit/schema/api/campaignSettings'
import type { CampaignDetailDto } from '@artificer-toolkit/schema/api/campaignCore'
import { useMutation as useConvexMutation } from 'convex/react'
import * as styles from './CampaignTableSettings.css'
import { SettingRow, SettingsSection } from './SettingsLayout'

const policyFields: ReadonlyArray<{
  key:
    | 'absentCharacterPolicy'
    | 'contentGuidance'
    | 'allowedContentRules'
    | 'tableConduct'
    | 'contentBoundaries'
  label: string
  help: string
  placeholder: string
}> = [
  {
    key: 'absentCharacterPolicy',
    label: 'Absent-character policy',
    help: 'What happens to a player’s Character when they miss a session.',
    placeholder: 'e.g. The Character follows along and the GM plays them lightly'
  },
  {
    key: 'contentGuidance',
    label: 'Content guidance',
    help: 'The themes and tone players should expect at this table.',
    placeholder: 'e.g. Heroic fantasy with occasional horror'
  },
  {
    key: 'allowedContentRules',
    label: 'Allowed content and rules',
    help: 'Which sources, homebrew and optional rules are allowed at this table.',
    placeholder: 'e.g. SRD content and approved homebrew only'
  },
  {
    key: 'tableConduct',
    label: 'Table conduct',
    help: 'How you expect everyone at the table to treat each other.',
    placeholder: 'e.g. Be kind, share the spotlight, keep side chatter short'
  },
  {
    key: 'contentBoundaries',
    label: 'Content boundaries',
    help: 'Topics that are off-limits or handled with care at this table.',
    placeholder: 'e.g. No harm to children; violence stays off-screen'
  }
]
type Draft = Omit<CampaignPlaySettingsDto, 'campaignId' | 'updatedAt' | 'version'>

export function CampaignTableSettings({ campaign }: { campaign: CampaignDetailDto }) {
  const settings = useQuery(
    convexQuery(convexApi.campaigns.playSettings.get, { campaignId: campaign.id })
  )
  const options = useQuery(
    convexQuery(convexApi.campaigns.playSettings.options, { campaignId: campaign.id })
  )
  if (settings.isPending || options.isPending)
    return <LoadingState label='Loading table settings' />
  if (settings.isError || options.isError)
    return <Alert color='red'>Table settings are unavailable.</Alert>
  return (
    <CampaignTableSettingsForm
      campaign={campaign}
      options={campaignPlaySettingsOptionsDtoSchema.parse(options.data)}
      settings={campaignPlaySettingsDtoSchema.parse(settings.data)}
    />
  )
}

export function CampaignTableSettingsForm({
  campaign,
  options,
  settings
}: {
  campaign: CampaignDetailDto
  options: CampaignPlaySettingsOptionsDto
  settings: CampaignPlaySettingsDto
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(settings))
  const editable = campaign.capabilities.manageActiveCampaign
  const savePlaySettings = useConvexMutation(convexApi.campaigns.playSettings.save)
  const selectedInitiativePolicy = options.initiativePolicies.find(
    (policy) => policy.definitionId === draft.initiativePolicyDefinitionId
  )
  const [syncedVersion, setSyncedVersion] = useState(settings.version)
  if (syncedVersion !== settings.version) {
    setSyncedVersion(settings.version)
    setDraft(toDraft(settings))
  }

  const save = useMutation({
    mutationFn: () =>
      savePlaySettings({
        campaignId: campaign.id,
        expectedVersion: settings.version,
        ...draft
      })
  })

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  return (
    <section className={styles.panel} aria-labelledby='table-settings-title'>
      <div>
        <Title id='table-settings-title' order={2}>
          Table expectations
        </Title>
        <Text c='dimmed' size='sm'>
          Schedule norms, table agreements, and the live safety method stay visible to every member.
        </Text>
      </div>
      <SettingsSection title='Schedule'>
        <SettingRow
          label='Normal cadence (days)'
          help='How often the table normally meets, in days.'
        >
          {(id) => (
            <NumberInput
              disabled={!editable}
              id={id}
              min={1}
              max={365}
              placeholder='e.g. 7'
              value={draft.normalCadenceDays ?? ''}
              onChange={(value) => set('normalCadenceDays', value === '' ? null : Number(value))}
            />
          )}
        </SettingRow>
        <SettingRow
          label='Expected duration (minutes)'
          help='How long a typical session runs, in minutes.'
        >
          {(id) => (
            <NumberInput
              disabled={!editable}
              id={id}
              min={15}
              max={1440}
              step={15}
              placeholder='e.g. 180'
              value={draft.expectedDurationMinutes ?? ''}
              onChange={(value) =>
                set('expectedDurationMinutes', value === '' ? null : Number(value))
              }
            />
          )}
        </SettingRow>
        <SettingRow
          label='Quorum'
          help='The fewest players needed to run a session. Leave empty to run with whoever can attend.'
        >
          {(id) => (
            <NumberInput
              disabled={!editable}
              id={id}
              min={1}
              max={100}
              placeholder='e.g. 3'
              value={draft.quorum ?? ''}
              onChange={(value) => set('quorum', value === '' ? null : Number(value))}
            />
          )}
        </SettingRow>
      </SettingsSection>
      <SettingsSection title='Rules automation'>
        <SettingRow
          label='Automation mode'
          help='Assisted resolves the rules for you. Manual tracks turns, HP and dice only. New Encounters snapshot these settings.'
        >
          {(id) => (
            <Select
              allowDeselect={false}
              data={[
                { value: 'ASSISTED', label: 'Assisted' },
                { value: 'MANUAL', label: 'Manual' }
              ]}
              disabled={!editable}
              id={id}
              onChange={(value) => {
                if (value === 'ASSISTED' || value === 'MANUAL') set('automationMode', value)
              }}
              value={draft.automationMode}
            />
          )}
        </SettingRow>
        <SettingRow
          label='Noticing concealed zones'
          help='GM prompt quietly tells only the GM when a Character who does not know of a concealed zone could spot it. Search only waits for a player to search and the GM to decide.'
        >
          {(id) => (
            <Select
              allowDeselect={false}
              data={[
                { value: 'GM_PROMPT', label: 'GM prompt' },
                { value: 'SEARCH_ONLY', label: 'Search only' }
              ]}
              disabled={!editable}
              id={id}
              onChange={(value) => {
                if (value === 'GM_PROMPT' || value === 'SEARCH_ONLY') set('zoneNoticing', value)
              }}
              value={draft.zoneNoticing}
            />
          )}
        </SettingRow>
        <SettingRow
          label='Track ammunition'
          help='Each ammunition attack draws a piece from the chosen stack and is refused when none is left. Off, the chosen ammunition still applies its bonuses and nothing is counted.'
        >
          {(id) => (
            <Switch
              checked={draft.trackAmmunition}
              disabled={!editable}
              id={id}
              onChange={(event) => set('trackAmmunition', event.currentTarget.checked)}
            />
          )}
        </SettingRow>
        <SettingRow
          label='Automatic cover'
          help='Attacks and area saves gain half or three-quarters cover from walls and creatures on the Scene, and total cover blocks the target. Off, no cover is applied automatically.'
        >
          {(id) => (
            <Switch
              checked={draft.automaticCover}
              disabled={!editable}
              id={id}
              onChange={(event) => set('automaticCover', event.currentTarget.checked)}
            />
          )}
        </SettingRow>
        <SettingRow
          label='Reaction time (seconds)'
          help='How long a reaction offer counts down before it declines itself.'
        >
          {(id) => (
            <NumberInput
              allowDecimal={false}
              clampBehavior='strict'
              disabled={!editable}
              id={id}
              min={3}
              max={15}
              value={draft.reactionSeconds}
              onChange={(value) => {
                if (typeof value === 'number') set('reactionSeconds', value)
              }}
            />
          )}
        </SettingRow>
        <SettingRow
          label='Initiative policy'
          help='How turn order is decided. Leave empty to use the Game System default.'
        >
          {(id) => (
            <Select
              clearable
              data={options.initiativePolicies.map((policy) => ({
                value: policy.definitionId,
                label: policy.label
              }))}
              disabled={!editable}
              id={id}
              onChange={(value) => {
                set('initiativePolicyDefinitionId', value)
                set('initiativeTieDefinitionId', null)
              }}
              placeholder='Game System default'
              value={draft.initiativePolicyDefinitionId}
            />
          )}
        </SettingRow>
        <SettingRow
          label='Initiative tie resolver'
          help='How tied initiative scores are broken. Leave empty to use the policy default.'
        >
          {(id) => (
            <Select
              clearable
              data={(selectedInitiativePolicy?.tieResolvers ?? []).map((resolver) => ({
                value: resolver.definitionId,
                label: resolver.label
              }))}
              disabled={!editable || !selectedInitiativePolicy}
              id={id}
              onChange={(value) => set('initiativeTieDefinitionId', value)}
              placeholder={selectedInitiativePolicy ? 'Policy default' : 'Choose a policy first'}
              value={draft.initiativeTieDefinitionId}
            />
          )}
        </SettingRow>
        <SettingRow
          label='Optional combat rules'
          help='Each selected rule is frozen when a new Encounter starts.'
        >
          {(id) => (
            <MultiSelect
              clearable
              data={options.optionalCombatRules.map((rule) => ({
                value: rule.definitionId,
                label: rule.label
              }))}
              disabled={!editable}
              id={id}
              maxValues={14}
              onChange={(values) =>
                set(
                  'optionalCombatRuleDefinitionIds',
                  [...values].sort((left, right) => left.localeCompare(right))
                )
              }
              placeholder='None selected'
              searchable
              value={draft.optionalCombatRuleDefinitionIds}
            />
          )}
        </SettingRow>
      </SettingsSection>
      <SettingsSection title='Table agreements'>
        {policyFields.map((field) => (
          <SettingRow help={field.help} key={field.key} label={field.label} wide>
            {(id) => (
              <PolicyField
                disabled={!editable}
                id={id}
                placeholder={field.placeholder}
                value={draft[field.key]}
                onChange={(value) => set(field.key, value)}
              />
            )}
          </SettingRow>
        ))}
      </SettingsSection>
      <SettingsSection title='Safety'>
        <Checkbox.Group
          label='Safety practices'
          value={draft.safetyPractices}
          onChange={(values) =>
            set(
              'safetyPractices',
              tableSafetyPracticeOptions
                .filter((practice) => values.includes(practice.value))
                .map((practice) => practice.value)
            )
          }
        >
          <div className={styles.practiceGrid}>
            {tableSafetyPracticeOptions.map((practice) => (
              <TableSafetyPracticeCheckbox
                disabled={!editable}
                key={practice.value}
                option={practice}
              />
            ))}
          </div>
        </Checkbox.Group>
        <SettingRow
          help='How anyone at the table can pause, change or skip a scene while playing, for example an X-card or a word typed in chat.'
          label='Live pause / change / skip method'
          wide
        >
          {(id) => (
            <PolicyField
              disabled={!editable}
              id={id}
              maxLength={500}
              placeholder='e.g. Type "pause" in chat or tap the X-card'
              value={draft.liveSafetyMethod}
              onChange={(value) => set('liveSafetyMethod', value)}
            />
          )}
        </SettingRow>
      </SettingsSection>
      {save.error ? <Alert color='red'>Table settings couldn’t be saved.</Alert> : null}
      {editable ? (
        <Button loading={save.isPending} onClick={() => save.mutate()}>
          Save table settings
        </Button>
      ) : null}
    </section>
  )
}

function PolicyField({
  disabled,
  id,
  maxLength = 4000,
  placeholder,
  value,
  onChange
}: {
  disabled: boolean
  id: string
  maxLength?: number
  placeholder: string
  value: string | null
  onChange: (value: string | null) => void
}) {
  return (
    <Textarea
      autosize
      disabled={disabled}
      id={id}
      maxLength={maxLength}
      minRows={2}
      placeholder={placeholder}
      value={value ?? ''}
      onChange={(event) => onChange(event.currentTarget.value.trimStart() || null)}
    />
  )
}

function toDraft(settings: CampaignPlaySettingsDto): Draft {
  const { campaignId: _campaignId, updatedAt: _updatedAt, version: _version, ...draft } = settings
  return draft
}
