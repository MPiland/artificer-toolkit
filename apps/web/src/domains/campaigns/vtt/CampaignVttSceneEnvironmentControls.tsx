import { Group, Select, Switch } from '@mantine/core'
import type { MutableRefObject } from 'react'
import { combatPerceptionCapabilityRegistry } from '@artificer-toolkit/rules-runtime/platformPolicyModules'
import type {
  CampaignSceneStateDto,
  SceneCommandInputDto
} from '@artificer-toolkit/schema/api/vttScenes'
import { HelpIcon } from '#app/ui/primitives/HelpIcon'

/** The GM's Scene-wide environment: its light, daylight, fog of war, and when sight clears fog. */
export function CampaignVttSceneEnvironmentControls({
  gameSystemId,
  scene,
  sceneRef,
  disabled,
  dispatch,
  onFogOff
}: {
  gameSystemId: string
  scene: CampaignSceneStateDto
  sceneRef: MutableRefObject<CampaignSceneStateDto | undefined>
  disabled: boolean
  dispatch: (command: SceneCommandInputDto) => void
  onFogOff: () => void
}) {
  // A light-suppressing level is an effect's darkness, never a whole Scene's own light.
  const sceneLights = combatPerceptionCapabilityRegistry
    .require(gameSystemId)
    .illuminationLevels.filter(({ suppressesLight }) => !suppressesLight)
  return (
    <>
      <Group gap={4} wrap='nowrap'>
        <Select
          allowDeselect={false}
          aria-label='Scene light'
          data={sceneLights.map(({ code, label }) => ({ label, value: code }))}
          disabled={disabled}
          size='xs'
          value={scene.ambientIllumination}
          onChange={(value) => {
            const level = sceneLights.find(({ code }) => code === value)
            const current = sceneRef.current
            if (!level || !current) return
            dispatch({
              commandId: crypto.randomUUID(),
              daylight: current.daylight,
              expectedSceneVersion: current.version,
              illumination: level.code,
              sceneId: current.id,
              type: 'SET_SCENE_AMBIENT_ILLUMINATION'
            })
          }}
        />
        <HelpIcon label='Scene light'>
          The light across the whole Scene, before any torches or spells. In darkness players see
          the map as faint night until a light or their Character’s senses clear it. Daylight only
          decides whether sunlight rules apply.
        </HelpIcon>
      </Group>
      <Switch
        aria-label='Daylight'
        checked={scene.daylight}
        disabled={disabled}
        label='Daylight'
        size='xs'
        onChange={(event) => {
          const current = sceneRef.current
          if (!current) return
          dispatch({
            commandId: crypto.randomUUID(),
            daylight: event.currentTarget.checked,
            expectedSceneVersion: current.version,
            illumination: current.ambientIllumination,
            sceneId: current.id,
            type: 'SET_SCENE_AMBIENT_ILLUMINATION'
          })
        }}
      />
      <Select
        aria-label='Fog of war'
        data={[
          { label: 'Fog off', value: 'OFF' },
          { label: 'Shared party fog', value: 'SHARED_PARTY' },
          { label: 'Per-player fog', value: 'PER_PLAYER' }
        ]}
        disabled={disabled}
        size='xs'
        value={scene.fogMode}
        onChange={(value) => {
          if (value !== 'OFF' && value !== 'SHARED_PARTY' && value !== 'PER_PLAYER') return
          const current = sceneRef.current
          if (!current) return
          if (value === 'OFF') onFogOff()
          dispatch({
            commandId: crypto.randomUUID(),
            expectedSceneVersion: current.version,
            mode: value,
            sceneId: current.id,
            type: 'SET_SCENE_FOG_MODE'
          })
        }}
      />
      {scene.fogMode !== 'OFF' ? (
        <Select
          aria-label='Vision reveal timing'
          data={[
            { label: 'Reveal while dragging', value: 'ON_DRAG' },
            { label: 'Reveal on drop', value: 'ON_DROP' }
          ]}
          disabled={disabled}
          size='xs'
          value={scene.visionRevealMode}
          onChange={(value) => {
            if (value !== 'ON_DRAG' && value !== 'ON_DROP') return
            const current = sceneRef.current
            if (!current) return
            dispatch({
              commandId: crypto.randomUUID(),
              expectedSceneVersion: current.version,
              mode: value,
              sceneId: current.id,
              type: 'SET_SCENE_VISION_REVEAL_MODE'
            })
          }}
        />
      ) : null}
    </>
  )
}
