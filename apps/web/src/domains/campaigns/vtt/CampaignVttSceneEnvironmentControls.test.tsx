import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { CampaignSceneStateDto } from '@artificer-toolkit/schema/api/vttScenes'
import { SRD_SYSTEM_ID } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { tabletopLiveScene } from './CampaignTabletop.stories.fixtures'
import { CampaignVttSceneEnvironmentControls } from './CampaignVttSceneEnvironmentControls'

function renderControls(changes: Partial<CampaignSceneStateDto> = {}) {
  const scene: CampaignSceneStateDto = { ...tabletopLiveScene, ...changes }
  const dispatch = vi.fn()
  renderWithAppProviders(
    <CampaignVttSceneEnvironmentControls
      disabled={false}
      dispatch={dispatch}
      gameSystemId={SRD_SYSTEM_ID}
      scene={scene}
      sceneRef={{ current: scene }}
      onFogOff={vi.fn()}
    />
  )
  return { dispatch, scene, user: userEvent.setup() }
}

describe('Scene light (VTT_UI-10.1)', () => {
  it("offers the System's bright, dim and dark levels, and not magical darkness", async () => {
    const { user } = renderControls()
    await user.click(screen.getByRole('combobox', { name: 'Scene light' }))
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Bright light',
      'Dim light',
      'Ordinary darkness'
    ])
  })

  it('sets the light and keeps daylight, which only sunlight rules read', async () => {
    const { dispatch, scene, user } = renderControls({ daylight: true })
    await user.click(screen.getByRole('combobox', { name: 'Scene light' }))
    await user.click(screen.getByRole('option', { name: 'Ordinary darkness' }))
    expect(dispatch).toHaveBeenCalledExactlyOnceWith({
      commandId: expect.any(String),
      daylight: true,
      expectedSceneVersion: scene.version,
      illumination: 'ORDINARY_DARKNESS',
      sceneId: scene.id,
      type: 'SET_SCENE_AMBIENT_ILLUMINATION'
    })
  })
})
