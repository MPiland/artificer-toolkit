import { AUTHORING_ACTION_PRESENTATIONS } from '#utils'

/** A path's result blocks stay open: an author reads a block's outcomes without opening its row. */
export const RESULT_BLOCK_LIST_GROUP = {
  presentation: 'inline',
  authoring: {
    collection: {
      actions: [
        {
          type: 'collection.add',
          label: 'Add Result',
          presentation: AUTHORING_ACTION_PRESENTATIONS.button
        },
        {
          type: 'collection.remove',
          label: 'Remove Result',
          presentation: AUTHORING_ACTION_PRESENTATIONS.icon
        }
      ],
      ordering: { mode: 'derived' },
      rowLayout: 'card',
      rowExpansion: 'expanded'
    }
  }
} as const
