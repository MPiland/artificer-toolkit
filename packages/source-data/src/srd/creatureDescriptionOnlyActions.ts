/**
 * Printed SRD Creature actions, reactions and legendary actions that knowingly author no Effect,
 * stat-block audit (creatureStatBlocks.test.ts) reports them, each with its reason. Every other
 * printed action must author an Effect, so a printed attack can't silently lack one (D61). The
 * audit fails when an entry no longer applies.
 */

const UNMODELED =
  'The printed mechanics have no model yet, so the GM resolves the printed text (mechanics follow-up, D60).'
const DESCRIPTION_ONLY =
  'The printed text changes no state the product resolves, so the action is description-only (D156, class C).'

const entries = (reason: string, keys: readonly string[]) =>
  keys.map((key) => [key, reason] as const)

export const SRD_CREATURE_DESCRIPTION_ONLY_ACTIONS: ReadonlyMap<string, string> = new Map([
  ...entries(UNMODELED, [
    // Reading surface thoughts.
    'Doppelganger|actions Read Thoughts',
    // A 5-foot-radius sphere at a point, which waits on area targeting.
    'Gibbering Mouther|actions Blinding Spittle (Recharge 5-6)',
    // Charming every humanoid within 300 feet that hears the song.
    'Harpy|actions Luring Song',
    'Kraken|actions Fling',
    'Otyugh|actions Tentacle Slam',
    'Shrieker|reactions Shriek',
    'Solar|actions Flying Sword',
    'Stone Giant|reactions Rock Catching',
    'Succubus/Incubus|actions Etherealness'
  ]),
  ...entries(DESCRIPTION_ONLY, [
    'Black Pudding|reactions Split',
    'Ochre Jelly|reactions Split',
    'Green Hag|actions Illusory Appearance',
    'Sea Hag|actions Illusory Appearance'
  ])
])
