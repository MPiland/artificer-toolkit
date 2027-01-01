import { Button, Tooltip, UnstyledButton } from '@mantine/core'
import { Image as ImageIcon, Pencil, Plus, Shield } from 'lucide-react'
import { useState } from 'react'
import { useMediaImage } from '#app/data/media'
import type { MediaImageControlProps } from './MediaImage.types'
import { MediaImageDialog } from './MediaImageDialog'
import * as styles from './MediaImage.css'

export function MediaImageControl({
  beforeChange,
  disabled = false,
  label,
  mode,
  profile,
  readOnly = false,
  target,
  variant = 'artwork'
}: MediaImageControlProps) {
  const [opened, setOpened] = useState(false)
  const imageQuery = useMediaImage(target, 'THUMBNAIL')
  const image = imageQuery.data ?? null
  const actionLabel = image && variant === 'artwork' ? 'Change image' : label
  const disabledLabel = target
    ? `${label} is read-only.`
    : 'Enter a name and save the draft to add an image.'
  if (readOnly && !image) return null

  return (
    <div className={styles.control}>
      {variant === 'portrait' ? (
        <Tooltip label={label}>
          <span className={styles.portraitTriggerWrapper}>
            <UnstyledButton
              aria-label={label}
              className={styles.portraitTrigger}
              disabled={disabled}
              type='button'
              onClick={() => setOpened(true)}
            >
              <span className={styles.portrait}>
                {image ? (
                  <img alt='' className={styles.image} src={image.url} />
                ) : (
                  <Shield aria-hidden='true' size={24} />
                )}
              </span>
            </UnstyledButton>
          </span>
        </Tooltip>
      ) : variant === 'artwork' ? (
        <Tooltip label={disabled ? disabledLabel : actionLabel}>
          <span>
            <UnstyledButton
              aria-label={actionLabel}
              className={`${styles.artworkTrigger}${image ? ` ${styles.artworkTriggerFilled}` : ''}`}
              disabled={disabled}
              type='button'
              onClick={() => setOpened(true)}
            >
              {image ? (
                <>
                  <img alt='' className={styles.image} src={image.url} />
                  <span aria-hidden='true' className={styles.artworkEditBadge}>
                    <Pencil size={14} />
                  </span>
                </>
              ) : (
                <Plus aria-hidden='true' size={28} />
              )}
            </UnstyledButton>
          </span>
        </Tooltip>
      ) : (
        <Tooltip label={disabled ? disabledLabel : label}>
          <span>
            <Button
              disabled={disabled}
              leftSection={
                <span className={styles.avatar}>
                  {image ? (
                    <img alt='' className={styles.image} src={image.url} />
                  ) : (
                    <ImageIcon aria-hidden='true' size={17} />
                  )}
                </span>
              }
              type='button'
              variant='subtle'
              onClick={() => setOpened(true)}
            >
              {label}
            </Button>
          </span>
        </Tooltip>
      )}
      {target && opened ? (
        <MediaImageDialog
          beforeChange={beforeChange}
          current={image}
          disabled={disabled}
          label={label}
          mode={mode}
          opened={opened}
          profile={profile}
          target={target}
          onClose={() => setOpened(false)}
        />
      ) : null}
    </div>
  )
}
