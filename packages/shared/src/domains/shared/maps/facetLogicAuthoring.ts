import {
  actionAppearancePresets,
  actionPresentationPresets
} from '@artificer-toolkit/design-system'

export const LOGIC_OPTION_AUTHORING = {
  description: 'Adds another way to qualify. Only one option has to be met.',
  authoring: {
    headed: true,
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
    headed: true,
    collection: {
      actions: [
        {
          type: 'collection.add',
          label: 'Add subject',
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
          label: 'Remove subject',
          presentation: actionPresentationPresets.text
        }
      ],
      ordering: { mode: 'derived' },
      itemLabel: 'subject',
      emptyLabel: 'No conditions added yet.',
      showHeading: false,
      join: 'AND',
      rowLayout: 'flat',
      rowExpansion: 'expanded',
      rowSummary: 'facet-context'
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
          label: 'Add condition',
          presentation: actionPresentationPresets.text
        },
        {
          type: 'collection.remove',
          label: 'Remove condition',
          presentation: actionPresentationPresets.icon
        }
      ],
      ordering: { mode: 'derived' },
      itemLabel: 'condition',
      emptyLabel: 'This condition has not been configured yet.',
      showHeading: false,
      join: 'AND',
      rowLayout: 'compact',
      rowExpansion: 'expanded',
      rowSummary: 'facet-condition'
    }
  }
} as const
