import {
  ACTIVATION_CODE,
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  EFFECT_KIND,
  MEASUREMENT_UNIT_CODE,
  RANGE_KIND,
  SUBJECT,
  TARGET_SELECTION_KIND,
  TARGET_DISPOSITION_KIND,
  TRIGGER,
  SPELL_COMPONENT,
  type SpellAuthored
} from '@artificer-toolkit/shared'
import { CLASS_IDS, SPELL_IDS } from '../ids.js'
import { schoolId, spellChildId, SRD_SYSTEM_ID, SRD_USER_ID } from './shared.js'
export const teleport: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.TELEPORT,
  label: 'Teleport',
  description:
    "<p>This spell instantly transports you and up to eight willing creatures of your choice that you can see within range, or a single object that you can see within range, to a destination you select. If you target an object, it must be able to fit entirely inside a 10-foot cube, and it can't be held or carried by an unwilling creature. The destination you choose must be known to you, and it must be on the same plane of existence as you. Your familiarity with the destination determines whether you arrive there successfully. The GM rolls d100 and consults the table.</p><p>Familiarity Mishap Similar Area Off Target On Target Permanent circle - - - 01-100 Associated object - - - 01-100 Very familiar 01-05 06-13 14-24 25-100 Seen casually 01-33 34-43 44-53 54-100 Viewed once 01-43 44-53 54-73 74-100 Description 01-43 44-53 54-73 74-100 False destination 01-50 51-100 - - Familiarity. &quot;Permanent circle&quot; means a permanent teleportation circle whose sigil sequence you know. &quot;Associated object&quot; means that you possess an object taken from the desired destination within the last six months, such as a book from a wizard's library, bed linen from a royal suite, or a chunk of marble from a lich's secret tomb. &quot;Very familiar&quot; is a place you have been very often, a place you have carefully studied, or a place you can see when you cast the spell. &quot;Seen casually&quot; is someplace you have seen more than once but with which you aren't very familiar. &quot;Viewed once&quot; is a place you have seen once, possibly using magic. &quot;Description&quot; is a place whose location and appearance you know through someone else's description, perhaps from a map. &quot;False destination&quot; is a place that doesn't exist. Perhaps you tried to scry an enemy's sanctum but instead viewed an illusion, or you are attempting to teleport to a familiar location that no longer exists. On Target. You and your group (or the target object) appear where you want to. Off Target. You and your group (or the target object) appear a random distance away from the destination in a random direction. Distance off target is 1d10 1d10 percent of the distance that was to be traveled. For example, if you tried to travel 120 miles, landed off target, and rolled a 5 and 3 on the two d10s, then you would be off target by 15 percent, or 18 miles. The GM determines the direction off target randomly by rolling a d8 and designating 1 as north, 2 as northeast, 3 as east, and so on around the points of the compass. If you were teleporting to a coastal city and wound up 18 miles out at sea, you could be in trouble. Similar Area. You and your group (or the target object) wind up in a different area that's visually or thematically similar to the target area. If you are heading for your home laboratory, for example, you might wind up in another wizard's laboratory or in an alchemical supply shop that has many of the same tools and implements as your laboratory. Generally, you appear in the closest similar place, but since the spell has no range limit, you could conceivably wind up anywhere on the plane. Mishap. The spell's unpredictable magic results in a difficult journey. Each teleporting creature (or the target object) takes 3d10 force damage, and the GM rerolls on the table to see where you wind up (multiple mishaps can occur, dealing damage each time).</p>",
  castingTime: { unit: CASTING_TIME_UNIT_CODE.ROUND, amount: 1 },
  level: 7,
  classIds: [CLASS_IDS.BARD, CLASS_IDS.SORCERER, CLASS_IDS.WIZARD],
  components: [SPELL_COMPONENT.VERBAL],
  magicSchoolId: schoolId('CONJURATION'),
  effects: [
    {
      id: spellChildId(SPELL_IDS.TELEPORT, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.ACTIVATED,
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.TELEPORT, 0x211, 1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 10,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.CHOSEN_CREATURES,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY,
          // The caster and up to eight willing creatures.
          maxTargets: 9
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.TELEPORT, 0x212, 1),
          order: 1,
          pathCode: PATH_CODE.ON_USE,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.TELEPORT, 0x212, 1) + '__result',
              order: 1,
              resultKind: 'SEQUENCE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.TELEPORT, 0x2f0, 1),
                  // The travelers leave the Encounter for a place the table does not model; the
                  // familiarity table, the mishap damage and the object variant are the GM's.
                  effectKind: EFFECT_KIND.TELEPORT,
                  targetKind: 'CHOSEN_CREATURES',
                  destinationKind: 'SPECIAL'
                },
                {
                  id: spellChildId(SPELL_IDS.TELEPORT, 0x212, 1),
                  effectKind: EFFECT_KIND.MANUAL_ADJUDICATION,
                  label: 'Resolve the Destination',
                  reasonCode: 'EXTERNAL_WORLD_STATE' as const,
                  instructions:
                    'Your familiarity with the destination determines whether you arrive there successfully.'
                }
              ]
            }
          ]
        }
      ]
    }
  ],
  userId: SRD_USER_ID,
  systemId: SRD_SYSTEM_ID
}
