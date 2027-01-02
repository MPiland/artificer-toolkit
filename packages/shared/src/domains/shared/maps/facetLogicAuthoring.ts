import {
  actionAppearancePresets,
  actionPresentationPresets
} from '@artificer-toolkit/design-system'
import { AUTHORING_MODE_KIND_REGISTRY } from '#core'

export const LOGIC_OPTION_AUTHORING = {
  description: 'Adds another way to qualify. Only one option has to be met.',
  authoring: {
    collection: {
      actions: [
        {
          type: 'collection.add',
          label: 'Add option',
          presentation: {
            default: actionAppearancePresets.text,
            compact: {
              ...actionAppearancePresets.button,
              width: 'full',
              density: 'comfortable'
            }
          }
        },
        {
          type: 'collection.remove',
          label: 'Remove option',
          presentation: actionPresentationPresets.icon
        }
      ],
      ordering: { mode: 'derived' },
      itemLabel: 'option',
      emptyLabel: 'No restriction options added yet.',
      showHeading: false,
      join: 'OR',
      rowLayout: 'card',
      rowExpansion: 'expanded'
    }
  }
} as const

export const LOGIC_CONTEXT_AUTHORING = {
  description:
    'Also checks something other than the one above, such as the weapon as well as the character holding it.',
  authoring: {
    collection: {
      actions: [
        {
          type: 'collection.add',
          label: 'Add context',
          presentation: {
            default: actionAppearancePresets.text,
            compact: {
              ...actionAppearancePresets.button,
              width: 'full',
              density: 'comfortable'
            }
          }
        },
        {
          type: 'collection.remove',
          label: 'Remove context',
          presentation: actionPresentationPresets.text
        }
      ],
      ordering: { mode: 'derived' },
      itemLabel: 'context',
      emptyLabel: 'No contexts added yet.',
      showHeading: false,
      join: 'AND',
      rowLayout: 'flat',
      rowExpansion: 'expanded',
      rowSummary: 'facet-context',
      oneEachOf: 'subject'
    }
  }
} as const

export const LOGIC_CONDITION_AUTHORING = {
  description: 'Adds something else that must also be true.',
  authoring: {
    collection: {
      actions: [
        {
          type: 'collection.add',
          label: 'Add requirement',
          presentation: actionPresentationPresets.text
        },
        {
          type: 'collection.remove',
          label: 'Remove requirement',
          presentation: actionPresentationPresets.text
        }
      ],
      ordering: { mode: 'derived' },
      itemLabel: 'requirement',
      emptyLabel: 'No requirements added yet.',
      join: 'AND',
      rowLayout: 'compact',
      rowExpansion: 'expanded',
      rowSummary: 'facet-condition'
    }
  }
} as const

/** Whether a restriction means any of what its subject names, or only the ones picked. */
export const WHICH_ONES_OPTIONS = [
  { ...AUTHORING_MODE_KIND_REGISTRY.ALL, label: 'Any', description: 'Any of them counts.' },
  {
    ...AUTHORING_MODE_KIND_REGISTRY.SELECTED,
    label: 'Only these',
    description: 'Only the ones picked count.'
  }
]
