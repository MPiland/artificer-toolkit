import type { NotificationData } from '@mantine/notifications'
import { ConvexError } from 'convex/values'
import {
  authoredPublicationNameErrorSchema,
  type AuthoredUnautomatedEffect
} from '@artificer-toolkit/schema/api/authoredPublication'
import { authoredPublicationRefusalSchema } from '@artificer-toolkit/schema/api/content'
import { foundationVars } from '#css/foundations.css'
import type {
  ActivatedAuthoringItem,
  CreateActivateActionArgs,
  CreateCancelActionArgs,
  CreateCopyActionArgs,
  CreateDeleteRequestActionArgs,
  CreateDiscardDraftActionArgs,
  CreateDraftActionArgs,
  CreateUpdateDraftActionArgs,
  DraftAuthoringResponse,
  DuplicateAuthoringResponse
} from './authoringActionBuilders.types'

const UNAUTOMATED_EFFECT_NAME_LIMIT = 4

/**
 * The activation notice for Effects the game cannot run: the sentence once, then one name a line.
 * It stays until dismissed, and the name list is capped so it fits a phone screen.
 */
function unautomatedEffectsNotice(effects: readonly AuthoredUnautomatedEffect[]): NotificationData {
  const names = effects.slice(0, UNAUTOMATED_EFFECT_NAME_LIMIT).map(({ label }) => label)
  const hidden = effects.length - names.length
  return {
    autoClose: false,
    closeButtonProps: { 'aria-label': 'Dismiss' },
    color: foundationVars.color.status.warning,
    message: (hidden > 0 ? [...names, `and ${hidden} more`] : names).join('\n'),
    style: { whiteSpace: 'pre-line' },
    title: "This will save, but the game can't run it automatically yet."
  }
}

export function createCancelAction({ listPath, navigate }: CreateCancelActionArgs) {
  return async () => {
    await navigate({ to: listPath })
  }
}

export function createActivateAction<
  TSubmit extends object,
  TItem extends ActivatedAuthoringItem = ActivatedAuthoringItem
>({
  activateMutation,
  buildRouteParams,
  detailPath,
  messages,
  navigate,
  notifier,
  onRefused,
  readOnly = false,
  router
}: CreateActivateActionArgs<TSubmit, TItem>) {
  return async (payload: TSubmit) => {
    if (readOnly) return

    try {
      const response = await activateMutation.mutateAsync(payload)
      const unautomatedEffects = response?.unautomatedEffects ?? []
      notifier.show(
        unautomatedEffects.length > 0
          ? unautomatedEffectsNotice(unautomatedEffects)
          : { color: 'green', message: messages.activateSuccess }
      )

      if (response?.item?.id) {
        await navigate({
          params: buildRouteParams(response.publicId, response.item.label),
          to: detailPath
        })
        return
      }

      await router?.invalidate()
    } catch (error) {
      const data = error instanceof ConvexError ? error.data : undefined
      const nameError = authoredPublicationNameErrorSchema.safeParse(data)
      const refusal = authoredPublicationRefusalSchema.safeParse(data)
      let message = messages.activateError
      if (refusal.success) {
        onRefused?.(refusal.data.issues)
        message = 'Fix the validation issues before activating. Your draft is saved.'
      } else if (nameError.success) {
        message =
          nameError.data.code === 'ACTIVE_NAME_INDEX_INCOMPLETE'
            ? 'Active names need indexing before activation. Your draft is unchanged.'
            : nameError.data.scope === 'PARENT_CLASS'
              ? 'You already have an active subclass with this name under this parent. Rename this draft before activating.'
              : 'You already have an active item of this type with this name in this System. Rename this draft before activating.'
      }
      notifier.show({ color: 'red', message })
    }
  }
}

export function createCreateDraftAction<
  TSubmit extends object,
  TResponse extends DraftAuthoringResponse = DraftAuthoringResponse
>({
  buildRouteParams,
  draftMutation,
  editPath,
  messages,
  navigate,
  notifier
}: CreateDraftActionArgs<TSubmit, TResponse>) {
  return async (payload: TSubmit) => {
    try {
      const draft = await draftMutation.mutateAsync(payload)
      notifier.show({ color: 'green', message: messages.saveDraftSuccess })
      await navigate({
        params: buildRouteParams(draft.publicId, draft.label),
        to: editPath
      })
      return true
    } catch {
      notifier.show({ color: 'red', message: messages.saveDraftError })
      return false
    }
  }
}

export function createUpdateDraftAction<TSubmit extends object>({
  draftMutation,
  messages,
  notifier,
  readOnly = false
}: CreateUpdateDraftActionArgs<TSubmit>) {
  return async (payload: TSubmit) => {
    if (readOnly) return false

    try {
      await draftMutation.mutateAsync(payload)
      notifier.show({ color: 'green', message: messages.saveDraftSuccess })
      return true
    } catch {
      notifier.show({ color: 'red', message: messages.saveDraftError })
      return false
    }
  }
}

export function createCopyAction<
  TResponse extends DuplicateAuthoringResponse | null | undefined = DuplicateAuthoringResponse
>({
  buildRouteParams,
  duplicateMutation,
  editPath,
  messages,
  navigate,
  notifier,
  subjectId
}: CreateCopyActionArgs<TResponse>) {
  return async () => {
    try {
      const copied = await duplicateMutation.mutateAsync(subjectId)
      notifier.show({ color: 'green', message: messages.copySuccess })

      if (copied?.subjectId) {
        await navigate({
          params: buildRouteParams(copied.publicId, copied.label),
          to: editPath
        })
      }
    } catch {
      notifier.show({ color: 'red', message: messages.copyError })
    }
  }
}

export function createDeleteRequestAction({
  draft,
  label,
  requestDelete,
  subjectKindLabel,
  subjectId
}: CreateDeleteRequestActionArgs) {
  return () => {
    requestDelete({
      id: subjectId,
      kind: draft ? 'draft' : 'active',
      label: label || `Untitled ${subjectKindLabel}`
    })
  }
}

export function createDiscardDraftAction({
  activeRecord,
  discardDraftMutation,
  listPath,
  messages,
  navigate,
  notifier,
  router
}: CreateDiscardDraftActionArgs) {
  return async () => {
    try {
      await discardDraftMutation.mutateAsync()
      notifier.show({ color: 'green', message: messages.discardDraftSuccess })

      if (!activeRecord) {
        await navigate({ to: listPath })
        return
      }

      await router.invalidate()
    } catch {
      notifier.show({ color: 'red', message: messages.discardDraftError })
    }
  }
}
