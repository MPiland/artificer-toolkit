import { currentSrdDefinition } from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import type { LiveSessionWebSocketServerMessageDto } from '@artificer-toolkit/schema/api/liveSessions'
import type { CampaignSceneStateDto } from '@artificer-toolkit/schema/api/vttScenes'
import { CONDITION_RULE_STATE_DEFINITION_FAMILY_KEY } from '@artificer-toolkit/schema/shared/reusableDefinitionIdentity'
import { conditionRuleStateReusableDefinitionDocumentDtoSchema } from '@artificer-toolkit/schema/shared/ruleState'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'
import { applySceneDelta } from '@artificer-toolkit/shared/vtt'
import { SRD_SYSTEM_ID } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { testUuid } from '../src/testing/liveCaptureFixture.js'
/** A homebrew condition whose authored rules take away every sense that relies on sight. */
export const sandInTheEyes = (() => {
  const id = testUuid(0xd393)
  const document = conditionRuleStateReusableDefinitionDocumentDtoSchema.parse({
    schemaVersion: 1,
    kind: 'CONDITION_RULE_STATE',
    id,
    gameSystemId: SRD_SYSTEM_ID,
    capabilitySuppressions: [],
    perceptionContributions: [
      {
        id: testUuid(0xd394),
        order: 0,
        kind: 'SENSE_SUPPRESS',
        senseDefinitionIds: [],
        channels: ['VISUAL']
      }
    ],
    mechanics: []
  })
  return currentSrdDefinition({
    id,
    definitionFamilyKey: CONDITION_RULE_STATE_DEFINITION_FAMILY_KEY,
    label: 'Sand in the Eyes',
    description: 'Sand takes away your sight.',
    document,
    checksum: checksumRuleDocument(document)
  })
})()

/** The player's Scene: the last snapshot with every later delta applied. */
export function playerScene(messages: readonly LiveSessionWebSocketServerMessageDto[]) {
  let scene: CampaignSceneStateDto | null = null
  for (const message of messages) {
    if (message.type === 'STATE_SYNC') scene = message.state.scene
    if (message.type !== 'COMMAND_COMMITTED' || !scene) continue
    if (message.delta?.scope === 'SCENE_VERSION')
      scene = { ...scene, version: message.delta.version }
    if (message.delta?.scope === 'SCENE' && message.delta.result.delta)
      scene = applySceneDelta(scene, message.delta.result.delta, message.delta.result.version)
  }
  return scene
}

/** The creatures on the player's map. */
export function playerMap(messages: readonly LiveSessionWebSocketServerMessageDto[]) {
  return playerScene(messages)
    ?.tokens.map(({ label }) => label)
    .sort()
}
