import { Alert, SegmentedControl, Stack, Switch, useMantineColorScheme } from '@mantine/core'
import { useAuthoringExperience } from '#forms/layout/useAuthoringExperience'
import { errorMessage } from '#app/lib/errorMessage'
import { NotificationPreferences } from '#app/notifications/NotificationPreferences'
import { DiceSettingsControls } from './DiceSettingsControls'
import { MatureContentPreference } from './MatureContentPreference'
import { useDicePresentationPreferences } from './dicePreferences'
import * as styles from './settings.css'
import { useAutoRollDicePreference } from './useAutoRollDicePreference'

export function PreferencesSettingsPage() {
  const { colorScheme, setColorScheme } = useMantineColorScheme()
  const [dicePreferences, setDicePreferences] = useDicePresentationPreferences()
  const { experience, isUpdating, setExperience } = useAuthoringExperience()
  const autoRoll = useAutoRollDicePreference()

  return (
    <section aria-labelledby='preferences-settings-title'>
      <header className={styles.pageHeader}>
        <h1 className={styles.pageTitle} id='preferences-settings-title'>
          Preferences
        </h1>
        <p className={styles.pageDescription}>Choose how the Forge looks and works for you.</p>
      </header>
      <div className={styles.settingRow}>
        <div className={styles.settingCopy}>
          <h3 className={styles.settingTitle}>Appearance</h3>
          <p className={styles.settingDescription}>
            System follows the light or dark preference of each device.
          </p>
        </div>
        <SegmentedControl
          aria-label='Appearance'
          className={styles.appearanceControl}
          data={[
            { label: 'System', value: 'auto' },
            { label: 'Light', value: 'light' },
            { label: 'Dark', value: 'dark' }
          ]}
          value={colorScheme}
          onChange={(value) =>
            setColorScheme(value === 'light' || value === 'dark' ? value : 'auto')
          }
        />
      </div>
      <div className={styles.settingRow}>
        <div className={styles.settingCopy}>
          <h3 className={styles.settingTitle}>Authoring experience</h3>
          <p className={styles.settingDescription}>
            Guided asks a few plain-language questions. Advanced exposes every mechanic.
          </p>
        </div>
        <SegmentedControl
          aria-label='Authoring experience'
          className={styles.appearanceControl}
          data={[
            { label: 'Guided', value: 'guided' },
            { label: 'Advanced', value: 'advanced' }
          ]}
          disabled={isUpdating}
          value={experience}
          onChange={(value) => void setExperience(value === 'advanced' ? 'advanced' : 'guided')}
        />
      </div>
      <MatureContentPreference />
      <div className={styles.settingRow}>
        <div className={styles.settingCopy}>
          <h3 className={styles.settingTitle}>Roll my dice automatically</h3>
          <p className={styles.settingDescription}>
            The app rolls for you when a roll is needed. Turn off to enter physical dice results.
          </p>
        </div>
        <Stack gap='xs'>
          <Switch
            aria-label='Roll my dice automatically'
            checked={autoRoll.autoRollDice}
            disabled={autoRoll.disabled}
            onChange={(event) => autoRoll.setAutoRollDice(event.currentTarget.checked)}
          />
          {autoRoll.loadFailed ? (
            <Alert color='red'>Dice rolling preference is unavailable. Reload to try again.</Alert>
          ) : null}
          {autoRoll.updateError ? (
            <Alert color='red'>{errorMessage(autoRoll.updateError)}</Alert>
          ) : null}
        </Stack>
      </div>
      <DiceSettingsControls value={dicePreferences} onChange={setDicePreferences} />
      <div className={styles.settingRow}>
        <div className={styles.settingCopy}>
          <h3 className={styles.settingTitle}>Product notifications</h3>
          <p className={styles.settingDescription}>
            Choose where Social Hub and Campaign updates reach you.
          </p>
        </div>
        <NotificationPreferences />
      </div>
    </section>
  )
}
