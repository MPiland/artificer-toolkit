import {
  actionAppearancePresets,
  actionPresentationPresets
} from '@artificer-toolkit/design-system'

export const LOGIC_OPTION_AUTHORING = {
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
      rowSummary: 'facet-context'
    }
  }
} as const

export const LOGIC_CONDITION_AUTHORING = {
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
