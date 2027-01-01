import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { mocked } from 'storybook/test'
import {
  ConvexProviderWithAuth,
  ConvexReactClient,
  useConvex,
  useConvexAuth,
  useQuery
} from 'convex/react'
import { useQueryClient } from '@tanstack/react-query'
import { useState, type ComponentProps, type ReactNode } from 'react'
import type { AuthSessionUserDto } from '@artificer-toolkit/schema/api/auth'
import { nodeRuntimeResolveRequestDtoSchema } from '@artificer-toolkit/schema/api/nodeRuntime'
import { compactNodeRuntimeResponse } from '@artificer-toolkit/schema/api/nodeRuntimeTransport'
import {
  authoredCreateRouteLoaderData,
  authoredRouteStoryRecords,
  createEditLoaderData
} from '#domains/authoredRouteStory.fixtures'
import { AuthoringLayout } from '#forms/layout/AuthoringLayout'
import { fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { TestRouterProvider } from '#test/TestRouterProvider'

/** Where the stand-in for the server keeps the draft it was last given, so that a reload reads it. */
const STORED_DRAFT = 'authoring-canvas-story-draft'

const author: AuthSessionUserDto = {
  userId: '13c13d4a-1a19-4cdc-8dc8-a9cac3492b1e',
  role: 'user',
  email: 'author@example.invalid',
  username: 'advanced_author',
  registrationCompleted: true,
  authoringExperience: 'advanced'
}

type FeatRecord = (typeof authoredRouteStoryRecords)['feat']

const storedFeat = (): FeatRecord => {
  const stored = sessionStorage.getItem(STORED_DRAFT)
  return stored ? (JSON.parse(stored) as FeatRecord) : authoredRouteStoryRecords.feat
}

/** Answers the node map from the real resolver, as the deployment would. */
function FixtureResolution({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  useState(() =>
    queryClient.setQueryDefaults(['convexQuery'], {
      queryFn: async ({ queryKey }) =>
        compactNodeRuntimeResponse(
          await resolveFixtureNodeRuntime(nodeRuntimeResolveRequestDtoSchema.parse(queryKey[2]))
        )
    })
  )
  return children
}

/** The page under a router that knows its author, as the app's own routes have it. */
function AuthoredPage(props: ComponentProps<typeof AuthoringLayout>) {
  return (
    <TestRouterProvider initialPath='/feats' user={author}>
      <FixtureResolution>
        <AuthoringLayout {...props} />
      </FixtureResolution>
    </TestRouterProvider>
  )
}

// The whole authoring page over a stand-in for the server: the real node map resolver and normalizer,
// and a draft kept for the browser session. The browser journeys of the canvas run on these stories.
const meta = {
  title: 'Forms/Authoring canvas in the layout',
  component: AuthoringLayout,
  parameters: { layout: 'fullscreen' },
  args: { data: authoredCreateRouteLoaderData.authoringData, domain: 'creature', mode: 'create' },
  beforeEach: () => {
    mocked(ConvexProviderWithAuth).mockImplementation(({ children }) => <>{children}</>)
    mocked(useConvexAuth).mockReturnValue({
      isAuthenticated: true,
      isLoading: false,
      isRefreshing: false
    })
    mocked(useQuery).mockReturnValue({ assetId: null, revision: 0 })
    mocked(useConvex).mockReturnValue(
      Object.assign(new ConvexReactClient('https://fixture.invalid'), {
        ...fixtureNodeRuntimeClient,
        mutation: async (_reference: unknown, input: { payload: FeatRecord }) => {
          sessionStorage.setItem(STORED_DRAFT, JSON.stringify(input.payload))
          return {
            ...createEditLoaderData('feat', 'ownedDraft', input.payload).authoringData.draft
          }
        }
      })
    )
  },
  render: (args) => <AuthoredPage {...args} />
} satisfies Meta<typeof AuthoringLayout>

export default meta

type Story = StoryObj<typeof meta>

/** A draft the author owns: what was last saved in this browser session, or the seeded feat. */
export const OwnedFeatDraft: Story = {
  render: () => (
    <AuthoredPage
      data={createEditLoaderData('feat', 'ownedDraft', storedFeat()).authoringData}
      domain='feat'
      mode='edit'
    />
  )
}

/** A new record with nothing filled in. */
export const NewCreature: Story = {}
