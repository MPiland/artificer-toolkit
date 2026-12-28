import { Alert, Button, Group, Radio, Select, Stack, Text, TextInput, Title } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { type SubmitEvent, useRef, useState } from 'react'
import { api as convexApi } from '@artificer-toolkit/apis/convex/api'
import type {
  CampaignContentMaturityDto,
  CampaignFormatDto,
  CampaignToneTagDto
} from '@artificer-toolkit/schema/api/campaigns'
import { useMutation as useConvexMutation } from 'convex/react'
import { errorMessage } from '#app/lib/errorMessage'
import { useSystemList } from '#app/data/systems/useSystemList'
import { queryKeys } from '#app/lib/queryKeys'
import { buildCampaignRouteParams } from '#app/routing/authoredRouteParams'
import RichTextEditor from '#app/ui/primitives/RichTextEditor/RichTextEditor'
import { CampaignMetadataFields } from './components/CampaignMetadataFields'
import * as sharedStyles from './campaigns.css'

export function CampaignCreatePage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const systems = useSystemList()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [format, setFormat] = useState<CampaignFormatDto>('ONGOING')
  const [toneTags, setToneTags] = useState<CampaignToneTagDto[]>(['HEROIC'])
  const [toneDetails, setToneDetails] = useState('')
  const [contentMaturity, setContentMaturity] = useState<CampaignContentMaturityDto>('STANDARD')
  const [gameSystemId, setGameSystemId] = useState('')
  const [primaryRulesCatalogueId, setPrimaryRulesCatalogueId] = useState('')
  const [visibility, setVisibility] = useState<'PRIVATE' | 'PUBLIC'>('PRIVATE')
  const [showErrors, setShowErrors] = useState(false)
  const nameInput = useRef<HTMLInputElement>(null)
  const systemInput = useRef<HTMLInputElement>(null)
  const catalogueInput = useRef<HTMLInputElement>(null)
  const nameError = name.trim() ? null : 'Enter a Campaign name.'
  const systemError = gameSystemId ? null : 'Select a Game System.'
  const catalogueError = primaryRulesCatalogueId
    ? null
    : gameSystemId
      ? 'Select a Primary Rules Catalogue.'
      : 'Select a Game System first, then a Primary Rules Catalogue.'
  const selectedSystem = systems.data?.find((system) => system.id === gameSystemId)
  const createNativeCampaign = useConvexMutation(convexApi.campaigns.create.create)
  const createCampaign = useMutation({
    mutationFn: () =>
      createNativeCampaign({
        name,
        description: description.trim() || null,
        format,
        toneTags,
        toneDetails: toneDetails.trim() || null,
        contentMaturity,
        gameSystemId,
        primaryRulesCatalogueId,
        additionalRulesCatalogueIds: []
      }),
    onSuccess: async (campaign) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.campaigns.list() })
      // The Campaign stays private; a Social Hub listing is its own record, so Public hands off to it.
      if (visibility === 'PUBLIC') {
        await navigate({
          to: '/social/hosting/new',
          search: { campaignId: campaign.id, audience: 'PUBLIC' }
        })
        return
      }
      await navigate({
        to: '/campaigns/$campaignPublicId/$campaignSlug',
        params: buildCampaignRouteParams(campaign.publicId, campaign.name)
      })
    }
  })

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault()
    if (nameError || systemError || catalogueError) {
      setShowErrors(true)
      const firstInvalid = nameError ? nameInput : systemError ? systemInput : catalogueInput
      firstInvalid.current?.focus()
      return
    }
    createCampaign.mutate()
  }

  return (
    <div className={`${sharedStyles.page} ${sharedStyles.createPage}`}>
      <header className={sharedStyles.createHeader}>
        <Title order={1}>Create a Campaign</Title>
        <Text c='dimmed'>Open a table and invite players when you are ready.</Text>
      </header>
      <form className={sharedStyles.createForm} noValidate onSubmit={handleSubmit}>
        {createCampaign.error ? (
          <Alert color='red' title='Campaign not created'>
            {errorMessage(createCampaign.error)}
          </Alert>
        ) : null}
        {systems.isError ? (
          <Alert color='red' title='Game Systems unavailable'>
            Campaign creation needs an available Game System and Rules Catalogue.
          </Alert>
        ) : null}
        <TextInput
          classNames={{ input: sharedStyles.input }}
          error={showErrors ? nameError : null}
          label='Campaign name'
          maxLength={100}
          onChange={(event) => setName(event.currentTarget.value)}
          ref={nameInput}
          required
          value={name}
        />
        <RichTextEditor
          label='Description'
          maximumLength={20000}
          name='campaign-description'
          onChange={setDescription}
          placeholder='Set the scene, tone, and premise for your table.'
          value={description}
        />
        <CampaignMetadataFields
          contentMaturity={contentMaturity}
          format={format}
          toneDetails={toneDetails}
          toneTags={toneTags}
          onContentMaturityChange={setContentMaturity}
          onFormatChange={setFormat}
          onToneDetailsChange={setToneDetails}
          onToneTagsChange={setToneTags}
        />
        <Select
          data={(systems.data ?? []).map((system) => ({ value: system.id, label: system.label }))}
          disabled={systems.isPending}
          error={showErrors ? systemError : null}
          label='Game System'
          onChange={(value) => {
            setGameSystemId(value ?? '')
            setPrimaryRulesCatalogueId('')
          }}
          ref={systemInput}
          required
          searchable
          value={gameSystemId || null}
        />
        <Select
          data={(selectedSystem?.rulesCatalogues ?? []).map((catalogue) => ({
            value: catalogue.id,
            label: catalogue.label
          }))}
          disabled={!selectedSystem}
          error={showErrors ? catalogueError : null}
          label='Primary Rules Catalogue'
          onChange={(value) => setPrimaryRulesCatalogueId(value ?? '')}
          ref={catalogueInput}
          required
          value={primaryRulesCatalogueId || null}
        />
        <Radio.Group
          label='Who can find it'
          onChange={(value) => setVisibility(value === 'PUBLIC' ? 'PUBLIC' : 'PRIVATE')}
          value={visibility}
        >
          <Stack gap='xs' mt='xs'>
            <Radio
              description='Only people you invite can find and join it.'
              label='Private'
              value='PRIVATE'
            />
            <Radio
              description='List it on the Social Hub so players can find it and apply. You add the listing details next, and nothing is public until you publish.'
              label='Public'
              value='PUBLIC'
            />
          </Stack>
        </Radio.Group>
        <Group className={sharedStyles.createActions}>
          <Button disabled={systems.isError} loading={createCampaign.isPending} type='submit'>
            {visibility === 'PUBLIC' ? 'Create and set up listing' : 'Create Campaign'}
          </Button>
          <Button component={Link} to='/campaigns' variant='default'>
            Cancel
          </Button>
        </Group>
      </form>
    </div>
  )
}
