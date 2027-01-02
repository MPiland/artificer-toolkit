import { mkdir, writeFile } from 'node:fs/promises'
import { chromium, expect as playwrightExpect, type Page } from '@playwright/test'
import type {
  EncounterFailedSaveBrowserControls,
  EncounterFailedSaveBrowserFixture
} from '../../../apis/tests/developmentEncounterFailedSave'
import type { EncounterMovementAccount } from './encounterMovement'
import {
  captureDiagnostics,
  signIn,
  waitForRouterIdle,
  watchAuthenticatedSession
} from './campaignCollaboration'
import { captureLegacyRequests } from './sceneLive'
import { captureEncounterCommands, waitForCommand } from './encounterCommandCapture'

const expect = playwrightExpect.configure({ timeout: 90_000 })
const origin = 'http://localhost:3000'

/**
 * A player's failed save opens its modal by itself over their map. They set it aside, bring it back and
 * spend a use, while the GM, who answers only for creatures no player runs, sees a badge.
 */
export async function verifyEncounterFailedSaveBrowser(
  input: EncounterFailedSaveBrowserFixture & {
    owner: EncounterMovementAccount
    player: EncounterMovementAccount
    campaign: { id: string; publicId: string }
    evidenceDirectory: string
  },
  verify: (controls: EncounterFailedSaveBrowserControls) => Promise<void>
): Promise<void> {
  await mkdir(input.evidenceDirectory, { recursive: true })
  const browser = await chromium.launch({ headless: true })
  const diagnostics: string[] = []
  const abortedRequests = new Map<string, string>()
  const forbiddenLegacyRequests: string[] = []
  const pages: Partial<Record<'owner' | 'player', Page>> = {}
  let stage = 'sign in'
  let failure: string | undefined
  const screenshot = (page: Page, name: string) =>
    page.screenshot({ caret: 'initial', path: `${input.evidenceDirectory}/${name}.png` })
  try {
    async function openLiveScene(
      account: EncounterMovementAccount,
      role: 'owner' | 'player',
      viewport: { width: number; height: number }
    ) {
      stage = `open the ${role} scene`
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce' })
      context.setDefaultTimeout(30_000)
      const page = await context.newPage()
      pages[role] = page
      const session = watchAuthenticatedSession(page)
      captureDiagnostics(page, role, () => stage, diagnostics, abortedRequests)
      captureLegacyRequests(page, role, () => stage, forbiddenLegacyRequests)
      const commands = captureEncounterCommands(page, diagnostics, () => stage)
      await signIn(page, account, session)
      session.authenticated = false
      await page.goto(
        `${origin}/tabletop/campaigns/${encodeURIComponent(input.campaign.publicId)}`,
        { waitUntil: 'domcontentloaded', timeout: 90_000 }
      )
      await expect.poll(() => session.authenticated).toBe(true)
      await waitForRouterIdle(page)
      await expect(
        page.getByRole('region', { name: 'Live scene: ' + input.scene.name })
      ).toBeVisible()
      await expect(page.getByText('Scene map ready.', { exact: true })).toBeVisible()
      return {
        page,
        commands,
        badge: page.getByRole('button', { name: 'Open pending decision' }),
        modal: page.getByRole('dialog', { name: 'Pending decision' })
      }
    }

    const gm = await openLiveScene(input.owner, 'owner', { width: 1280, height: 800 })
    const player = await openLiveScene(input.player, 'player', { width: 1440, height: 900 })

    stage = 'see the modal open by itself'
    await expect(player.modal.getByText('Your Strength save failed', { exact: true })).toBeVisible()
    await screenshot(player.page, 'failed-save-player')

    stage = 'the GM sees a badge, not a modal'
    await expect(gm.badge).toHaveText('Strength save failed')
    await expect(gm.modal).toHaveCount(0)
    await screenshot(gm.page, 'failed-save-gm-badge')

    stage = 'set the modal aside and bring it back'
    await player.page.keyboard.press('Escape')
    await expect(player.modal).toHaveCount(0)
    await expect(player.badge).toBeFocused()
    await screenshot(player.page, 'failed-save-set-aside')
    expect(player.commands.size).toBe(0)
    await player.badge.click()
    await expect(player.modal).toBeVisible()

    stage = 'the GM opens the player’s choice'
    await gm.badge.click()
    await expect(gm.modal.getByText(input.hero.label, { exact: true })).toBeVisible()
    await screenshot(gm.page, 'failed-save-gm-open')

    await verify({
      spendIronWill: async () => {
        stage = 'spend Iron Will'
        const count = player.commands.size
        await player.modal.getByRole('button', { name: 'Use Iron Will, 1 left' }).click()
        const { command, result } = await waitForCommand(player.commands, count)
        if (command.type !== 'RESOLVE_RULE_OCCURRENCE')
          throw new Error(
            `The player submitted ${command.type} instead of RESOLVE_RULE_OCCURRENCE.`
          )
        await expect(player.modal).toHaveCount(0)
        await expect(player.badge).toHaveCount(0)
        await expect(gm.modal).toHaveCount(0)
        return { command, result }
      }
    })
  } catch (error) {
    failure = error instanceof Error ? error.message : 'Failed save browser proof failed.'
    await Promise.allSettled(
      Object.entries(pages).map(([role, page]) => screenshot(page, `failed-save-failure-${role}`))
    )
    throw error
  } finally {
    await browser.close()
    for (const diagnostic of abortedRequests.values()) diagnostics.push(diagnostic)
    const scrub = (text: string) => {
      let clean = text.replace(/(https?:\/\/[^?\s"'<>]+)\?[^\s"'<>]+/g, '$1?[redacted]')
      for (const account of [input.owner, input.player])
        clean = clean
          .replaceAll(account.email, '[fixture email]')
          .replaceAll(account.password, '[fixture password]')
      return clean
    }
    await writeFile(
      `${input.evidenceDirectory}/failed-save-diagnostics.json`,
      JSON.stringify(
        {
          stage,
          failure: failure && scrub(failure),
          diagnostics: diagnostics.map(scrub),
          forbiddenLegacyRequests
        },
        null,
        2
      )
    )
    if (!failure) {
      expect(diagnostics.map(scrub)).toEqual([])
      expect(forbiddenLegacyRequests).toEqual([])
    }
  }
}
