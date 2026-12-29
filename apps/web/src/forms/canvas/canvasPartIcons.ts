import {
  Activity,
  Check,
  Diamond,
  Droplets,
  Flame,
  HeartPulse,
  Move,
  ScrollText,
  Shield,
  Sparkles,
  Swords,
  Wand2,
  X,
  type LucideIcon
} from 'lucide-react'

export type CanvasPartTone = 'neutral' | 'craft' | 'check' | 'harm' | 'help' | 'state'
type CanvasPartIcon = { Icon: LucideIcon; tone: CanvasPartTone }

export const ROOT_PART_ICON: CanvasPartIcon = { Icon: ScrollText, tone: 'craft' }
const DEFAULT_PART_ICON: CanvasPartIcon = { Icon: Diamond, tone: 'neutral' }

/** Looked up by the shared trigger, path and effect codes, never by a map or a named record. */
const PART_ICONS: Partial<Record<string, CanvasPartIcon>> = {
  ACTIVATED: { Icon: Sparkles, tone: 'craft' },
  SAVING_THROW: { Icon: Shield, tone: 'check' },
  FOLLOW_UP_SAVE: { Icon: Shield, tone: 'check' },
  FOLLOW_UP_CHECK: { Icon: Activity, tone: 'check' },
  MELEE_WEAPON_ATTACK: { Icon: Swords, tone: 'check' },
  RANGED_WEAPON_ATTACK: { Icon: Swords, tone: 'check' },
  UNARMED_ATTACK: { Icon: Swords, tone: 'check' },
  MELEE_SPELL_ATTACK: { Icon: Wand2, tone: 'check' },
  RANGED_SPELL_ATTACK: { Icon: Wand2, tone: 'check' },
  ON_SAVE_FAIL: { Icon: X, tone: 'harm' },
  ON_MISS: { Icon: X, tone: 'harm' },
  ON_SAVE_SUCCESS: { Icon: Check, tone: 'help' },
  ON_CHECK_SUCCESS: { Icon: Check, tone: 'help' },
  ON_HIT: { Icon: Check, tone: 'help' },
  DAMAGE: { Icon: Flame, tone: 'harm' },
  HIT_POINT_LOSS: { Icon: Droplets, tone: 'harm' },
  HEAL: { Icon: HeartPulse, tone: 'help' },
  CONDITION: { Icon: Activity, tone: 'state' },
  FORCED_MOVEMENT: { Icon: Move, tone: 'check' },
  MOVEMENT_RULE: { Icon: Move, tone: 'check' },
  TELEPORT: { Icon: Move, tone: 'check' }
}

export function getCanvasPartIcon(kind: string | undefined): CanvasPartIcon {
  return (kind && PART_ICONS[kind]) || DEFAULT_PART_ICON
}
