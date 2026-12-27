import { Alert, Drawer, Skeleton } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'

import {
  getCharacterPreparationOptions,
  getCharacterSheetSlice,
  getCharacterSheetPanel
} from '#app/data/characters/queries'
import type { CharacterSheetResponseDto } from '@artificer-toolkit/schema/api/characterSheetData'
import type { CharacterSheetPanelTargetDto } from '@artificer-toolkit/schema/api/characterSheetPanel'
import { errorMessage } from '#app/lib/errorMessage'
import type { CharacterSheet, SubmitSheetCommand } from '../core/CharacterSheet.types'
import * as sheetOverlayStyles from '../shared/sheetOverlay.css'
import { CharacterSheetInspectorContent } from './CharacterSheetInspectorContent'
import * as inspectorEditorStyles from './inspectorEditor.css'
import * as inspectorShellStyles from './inspectorShell.css'

export function CharacterSheetInspector({
  campaignId,
  characterId,
  equipmentItems,
  commandError,
  expectedVersion,
  liveSheet,
  pending,
  target,
  submitCommand,
  onClose,
  onTargetChange
}: {
  campaignId?: string | null
  characterId: string
  equipmentItems?: CharacterSheet['inventory']['items']
  commandError?: string
  expectedVersion: number
  /** The room's pushed Sheet while a live Run holds the Character. */
  liveSheet?: CharacterSheetResponseDto
  pending: boolean
  target: CharacterSheetPanelTargetDto
  submitCommand: SubmitSheetCommand
  onClose: () => void
  onTargetChange: (target: CharacterSheetPanelTargetDto) => void
}) {
  const isMobile = useMediaQuery('(max-width: 760px)', false)
  const panelQuery = useQuery(getCharacterSheetPanel(characterId, target, campaignId))
  const requiresEquipment =
    (target.kind === 'COMPANION' || target.kind === 'VEHICLE') &&
    panelQuery.data?.editable === true &&
    panelQuery.data.allowedCommands.includes('UPDATE_EXTRA')
  const inventoryQuery = useQuery(
    getCharacterSheetSlice(
      requiresEquipment && !liveSheet ? characterId : undefined,
      'INVENTORY',
      campaignId
    )
  )
  const preparationOptionsQuery = useQuery(
    getCharacterPreparationOptions(target.kind === 'SPELLS' ? characterId : undefined, campaignId)
  )

  return (
    <Drawer
      aria-busy={pending}
      classNames={{
        body: sheetOverlayStyles.drawerBody,
        content: `${sheetOverlayStyles.drawerContent} ${inspectorShellStyles.drawerContent}`,
        header: sheetOverlayStyles.drawerHeader,
        title: sheetOverlayStyles.drawerTitle
      }}
      closeButtonProps={{ 'aria-label': 'Close character inspector' }}
      opened
      overlayProps={{ backgroundOpacity: 0.55, blur: 0 }}
      position={isMobile ? 'bottom' : 'right'}
      size={isMobile ? 'auto' : '26rem'}
      title={panelQuery.data?.title ?? 'Character details'}
      onClose={onClose}
    >
      {pending ? (
        <Alert color='blue' role='status' title='Saving changes'>
          Updating the character sheet…
        </Alert>
      ) : null}
      {commandError ? (
        <Alert color='red' role='alert' title='Character sheet update failed'>
          {commandError}
        </Alert>
      ) : null}
      {panelQuery.isPending ? (
        <div className={inspectorEditorStyles.loading} aria-label='Loading character details'>
          <Skeleton height={24} width='45%' />
          <Skeleton height={64} />
          <Skeleton height={16} width='72%' />
          <Skeleton height={120} />
          <Skeleton height={160} />
        </div>
      ) : panelQuery.error ? (
        <div className={inspectorShellStyles.section}>
          <Alert color='red' title='Character details unavailable'>
            {errorMessage(panelQuery.error)}
          </Alert>
        </div>
      ) : panelQuery.data ? (
        <CharacterSheetInspectorContent
          expectedVersion={expectedVersion}
          equipmentItems={
            equipmentItems ??
            liveSheet?.inventory.items ??
            inventoryQuery.data?.inventory.items ??
            []
          }
          panel={panelQuery.data}
          pending={
            pending ||
            (requiresEquipment &&
              !liveSheet &&
              inventoryQuery.data?.meta.streamVersion !== expectedVersion)
          }
          preparationOptions={preparationOptionsQuery.data ?? undefined}
          preparationOptionsError={
            preparationOptionsQuery.error ? errorMessage(preparationOptionsQuery.error) : undefined
          }
          preparationOptionsPending={target.kind === 'SPELLS' && preparationOptionsQuery.isPending}
          submitCommand={submitCommand}
          onClose={onClose}
          onTargetChange={onTargetChange}
        />
      ) : null}
    </Drawer>
  )
}
