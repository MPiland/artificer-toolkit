import { mkdir, writeFile } from 'node:fs/promises'
import { chromium, expect as playwrightExpect, type Page } from '@playwright/test'
import type {
  ResolveEncounterActionInputDto,
  ResolveRuleOccurrenceInputDto
} from '@artificer-toolkit/schema/api/encounters'
import type {
  EncounterPlayerBrowserControls,
  EncounterPlayerBrowserFixture
} from '../../../apis/tests/developmentEncounterPlayer'
import type { EncounterMovementAccount } from './encounterMovement'
import {
  captureDiagnostics,
  signIn,
  waitForRouterIdle,
  watchAuthenticatedSession
} from './campaignCollaboration'
import { captureLegacyRequests } from './sceneLive'
import { captureEncounterCommands, waitForCommand } from './encounterCommandCapture'
import { pointOnMap, verifyGmTokenCard, verifyPlayerTokenPictures } from './tokenPictures'

const expect = playwrightExpect.configure({ timeout: 90_000 })
const origin = 'http://localhost:3000'

/**
 * Plays one player's turns on their own Character with no GM step: a Club attack on a Wolf picked from
 * the map, a Shield reaction, a Thunderwave aimed on the map, and a death save.
 *
 * The Wolf's turns and the dice it rolls go through the owner's API as stand-ins (see the fixture): the
 * acceptance criterion is that the player's own actions need no GM step, so no GM browser is open while
 * the player plays.
 *
 * Before the first turn, the token pictures and hover cards are checked as the player, as the GM and as
 * a second member with no Character, to whom the hero is another player's.
 */
export async function verifyEncounterPlayerBrowser(
  input: EncounterPlayerBrowserFixture & {
    owner: EncounterMovementAccount
    player: EncounterMovementAccount
    onlooker: EncounterMovementAccount
    pictureColors: Parameters<typeof verifyPlayerTokenPictures>[2]['pictureColors']
    campaign: { id: string; publicId: string }
    evidenceDirectory: string
  },
  verify: (controls: EncounterPlayerBrowserControls) => Promise<void>
): Promise<void> {
  await mkdir(input.evidenceDirectory, { recursive: true })
  const browser = await chromium.launch({ headless: true })
  const diagnostics: string[] = []
  const abortedRequests = new Map<string, string>()
  const forbiddenLegacyRequests: string[] = []
  let stage = 'sign in'
  let failure: string | undefined
  let player: Page | undefined
  const submitted: Array<ResolveEncounterActionInputDto | ResolveRuleOccurrenceInputDto> = []
  try {
    async function openLiveScene(
      account: EncounterMovementAccount,
      role: 'owner' | 'player',
      name: string
    ) {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 900 },
        reducedMotion: 'reduce'
      })
      context.setDefaultTimeout(30_000)
      const page = await context.newPage()
      if (name === 'player') player = page
      const session = watchAuthenticatedSession(page)
      captureDiagnostics(page, role, () => stage, diagnostics, abortedRequests)
      captureLegacyRequests(page, role, () => stage, forbiddenLegacyRequests)
      // Listens for the live socket, so it attaches before the page opens one.
      const commands = captureEncounterCommands(page, diagnostics, () => stage)
      await signIn(page, account, session)
      session.authenticated = false
      await page.goto(
        origin + '/tabletop/campaigns/' + encodeURIComponent(input.campaign.publicId),
        {
          waitUntil: 'domcontentloaded',
          timeout: 90_000
        }
      )
      await expect.poll(() => session.authenticated).toBe(true)
      await waitForRouterIdle(page)
      stage = 'hydrate ' + name + ' scene'
      await expect(
        page.getByRole('region', { name: 'Live scene: ' + input.scene.name })
      ).toBeVisible({ timeout: 90_000 })
      await expect(page.getByText('Scene map ready.', { exact: true })).toBeVisible()
      return { context, page, commands }
    }

    const { page, commands } = await openLiveScene(input.player, 'player', 'player')
    await expect(page.getByRole('button', { name: 'Open actions', exact: true })).toBeVisible()
    stage = 'player token pictures'
    await verifyPlayerTokenPictures(page, input, {
      pictureColors: input.pictureColors,
      ownsHero: true,
      evidencePath: input.evidenceDirectory + '/player-token-pictures.png'
    })
    stage = 'sign in GM'
    const gm = await openLiveScene(input.owner, 'owner', 'GM')
    stage = 'GM token card'
    await verifyGmTokenCard(gm.page, input, input.evidenceDirectory)
    await gm.context.close()
    stage = 'sign in onlooker'
    const onlooker = await openLiveScene(input.onlooker, 'player', 'onlooker')
    stage = 'onlooker token pictures'
    await verifyPlayerTokenPictures(onlooker.page, input, {
      pictureColors: input.pictureColors,
      ownsHero: false,
      evidencePath: input.evidenceDirectory + '/onlooker-token-pictures.png'
    })
    await onlooker.context.close()

    const decisionDrawer = page.getByRole('dialog', { name: 'Pending decision' })
    async function openDecision() {
      if (await decisionDrawer.isVisible()) return
      await page.getByRole('button', { name: 'Open pending decision', exact: true }).click()
      await expect(decisionDrawer).toBeVisible()
    }
    async function submitAction(click: () => Promise<void>) {
      const count = commands.size
      await click()
      const { command, result } = await waitForCommand(commands, count)
      if (command.type !== 'RESOLVE_ACTION')
        throw new Error('The player submitted ' + command.type + ' instead of RESOLVE_ACTION.')
      submitted.push(command)
      return { command, result }
    }
    async function submitDecision(click: () => Promise<void>) {
      const count = commands.size
      await click()
      const { command, result } = await waitForCommand(commands, count)
      if (command.type !== 'RESOLVE_RULE_OCCURRENCE')
        throw new Error(
          'The player submitted ' + command.type + ' instead of RESOLVE_RULE_OCCURRENCE.'
        )
      submitted.push(command)
      return { command, result }
    }
    async function openAction(label: RegExp) {
      await page.getByRole('button', { name: 'Open actions', exact: true }).click()
      const control = page.getByRole('combobox', { name: 'Action', exact: true })
      await expect(control).toBeEnabled()
      await control.click()
      await page.getByRole('option', { name: label }).first().click()
    }
    const resolveAction = () =>
      submitAction(() => page.getByRole('button', { name: 'Resolve action', exact: true }).click())

    await verify({
      attackWolfFromMap: async () => {
        stage = 'attack the Wolf picked from the map'
        await openAction(/^Club/)
        await page.getByRole('button', { name: 'Pick on map', exact: true }).click()
        await expect(page.getByRole('dialog', { name: 'Pick a target' })).toBeVisible()
        const wolf = await pointOnMap(page, input.map, {
          x: input.wolf.x + 12,
          y: input.wolf.y + 12
        })
        // Hovering first lets the renderer hit-test the token; it then names the Wolf and its distance.
        await page.mouse.move(wolf.x, wolf.y)
        await expect(
          page.getByRole('status').filter({ hasText: input.wolf.label + ': ' })
        ).toContainText(/\d+(\.\d)? ft/)
        // The Actions drawer's overlay lingers while it closes, and a press on it would dismiss the drawer.
        await expect(page.getByRole('dialog', { name: 'Actions', exact: true })).toBeHidden()
        await page.mouse.click(wolf.x, wolf.y)
        // A map pick closes the targeting drawer and fills the action's Target.
        await expect(page.getByRole('dialog', { name: 'Pick a target' })).toBeHidden()
        await expect(page.getByRole('combobox', { name: 'Target', exact: true })).toHaveValue(
          input.wolf.label
        )
        await page.screenshot({
          caret: 'initial',
          path: input.evidenceDirectory + '/player-wolf-picked-from-map.png',
          fullPage: true
        })
        const step = await resolveAction()
        await expect(
          page.getByText('Action paused for a required decision.', { exact: true })
        ).toBeVisible()
        await page.getByRole('button', { name: 'Close actions', exact: true }).click()
        return step
      },
      answerEvidence: async (value) => {
        stage = 'answer the evidence ' + value
        await openDecision()
        const entry = decisionDrawer.getByLabel(/^(Die 1|Result)$/)
        // A fresh row mounts empty for each new request, so a typed value is a stale one.
        await expect(entry).toHaveValue('')
        await entry.fill(String(value))
        return submitDecision(() =>
          decisionDrawer.getByRole('button', { name: 'Submit roll', exact: true }).click()
        )
      },
      useReaction: async () => {
        stage = 'use the offered reaction'
        // A timed offer opens the drawer itself, with its countdown (D207).
        await expect(decisionDrawer).toBeVisible()
        await expect(decisionDrawer.getByRole('timer')).toContainText(/\d+ seconds? to react/)
        await expect(decisionDrawer.getByText('Reaction', { exact: false }).first()).toBeVisible()
        await page.screenshot({
          caret: 'initial',
          path: input.evidenceDirectory + '/player-reaction-offered.png',
          fullPage: true
        })
        // Enter takes the first offered reaction.
        return submitDecision(() => page.keyboard.press('Enter'))
      },
      answerRollReaction: async (use) => {
        stage = use ? 'use the reaction on the roll' : 'decline the reaction to the roll'
        // The rolled d20's reaction choice is a timed offer, so it opens the drawer itself (D207, D219).
        await expect(decisionDrawer).toBeVisible()
        await expect(decisionDrawer.getByRole('timer')).toContainText(/\d+ seconds? to react/)
        await expect(
          decisionDrawer.getByText(new RegExp('^' + input.wolf.label + ' rolled \\d+, total \\d+$'))
        ).toBeVisible()
        if (!use)
          return submitDecision(() =>
            decisionDrawer.getByRole('button', { name: 'Decline', exact: true }).click()
          )
        await page.screenshot({
          caret: 'initial',
          path: input.evidenceDirectory + '/player-roll-reaction-offered.png',
          fullPage: true
        })
        // One offered reaction reads "Use reaction".
        return submitDecision(() =>
          decisionDrawer.getByRole('button', { name: 'Use reaction', exact: true }).click()
        )
      },
      castThunderwaveFromMap: async () => {
        stage = 'aim Thunderwave on the map'
        await openAction(/^Thunderwave/)
        await expect(page.getByText('Area direction', { exact: true })).toBeVisible()
        await page.getByRole('button', { name: 'Aim on map', exact: true }).click()
        await expect(page.getByText('Area direction', { exact: true })).toBeHidden()
        // Press on the caster's side facing the Wolf and drag toward it: the renderer snaps the origin
        // to the caster's nearest edge, and the aim is only valid when it points away from the token.
        const from = await pointOnMap(page, input.map, {
          x: input.hero.x + 40,
          y: input.hero.y + 25
        })
        const toward = await pointOnMap(page, input.map, {
          x: input.wolf.x + 12,
          y: input.wolf.y + 12
        })
        await page.mouse.move(from.x, from.y)
        await page.mouse.down()
        await page.mouse.move(toward.x, toward.y, { steps: 10 })
        await page.mouse.up()
        await expect(page.getByText('Area direction', { exact: true })).toBeVisible()
        await expect(page.getByText(/^In the area:/)).toContainText(input.wolf.label)
        await page.screenshot({
          caret: 'initial',
          path: input.evidenceDirectory + '/player-thunderwave-aimed.png',
          fullPage: true
        })
        // The Character pays the cast modifier's cost and names the Wolf as the creature it affects.
        await page.getByRole('combobox', { name: 'Pay a cost' }).click()
        await page.getByRole('option', { name: /\(costs 1\)$/ }).click()
        await page.getByRole('combobox', { name: 'Creatures it affects' }).click()
        await page.getByRole('option', { name: input.wolf.label, exact: true }).click()
        await page.screenshot({
          caret: 'initial',
          path: input.evidenceDirectory + '/player-thunderwave-cast-modifier.png',
          fullPage: true
        })
        const step = await resolveAction()
        await expect(
          page.getByText('Action paused for a required decision.', { exact: true })
        ).toBeVisible()
        await page.getByRole('button', { name: 'Close actions', exact: true }).click()
        return step
      },
      endTurn: async () => {
        stage = 'end the player turn'
        await page.getByRole('button', { name: 'Open turn order', exact: true }).click()
        const order = page.getByLabel('Encounter turn order')
        await expect(order.locator('[aria-current="true"]')).toContainText(input.hero.label)
        await page.getByRole('button', { name: 'End turn', exact: true }).click()
        await expect(order.locator('[aria-current="true"]')).toContainText(input.wolf.label)
        await page.getByRole('button', { name: 'Close turn order', exact: true }).click()
      },
      assertDeathSaveSettled: async () => {
        stage = 'verify the rolled death save leaves no pending decision'
        await expect(decisionDrawer).toBeHidden()
        await expect(
          page.getByRole('button', { name: 'Open pending decision', exact: true })
        ).toBeHidden()
      },
      assertDeathSaveOffered: async () => {
        stage = 'verify the death save is offered'
        await openDecision()
        await expect(decisionDrawer.getByText('Death save', { exact: true })).toBeVisible()
        await page.screenshot({
          caret: 'initial',
          path: input.evidenceDirectory + '/player-death-save.png',
          fullPage: true
        })
      }
    })
    expect(submitted.map((command) => command.type)).toEqual([
      'RESOLVE_ACTION',
      'RESOLVE_RULE_OCCURRENCE',
      'RESOLVE_RULE_OCCURRENCE',
      'RESOLVE_RULE_OCCURRENCE',
      'RESOLVE_RULE_OCCURRENCE',
      'RESOLVE_ACTION',
      // Heckle on the roll, its die (the player enters it, D219), then the death save.
      'RESOLVE_RULE_OCCURRENCE',
      'RESOLVE_RULE_OCCURRENCE',
      'RESOLVE_RULE_OCCURRENCE'
    ])
    expect(forbiddenLegacyRequests).toEqual([])
  } catch (error) {
    failure = error instanceof Error ? error.message : 'Player browser proof failed.'
    await Promise.allSettled([
      player?.screenshot({
        caret: 'initial',
        path: input.evidenceDirectory + '/player-failure.png',
        fullPage: true
      })
    ])
    throw error
  } finally {
    await browser.close()
    for (const diagnostic of abortedRequests.values()) diagnostics.push(diagnostic)
    const scrub = (text: string) => {
      let clean = text.replace(/(https?:\/\/[^?\s"'<>]+)\?[^\s"'<>]+/g, '$1?[redacted]')
      for (const account of [input.owner, input.player, input.onlooker])
        clean = clean
          .replaceAll(account.email, '[fixture email]')
          .replaceAll(account.password, '[fixture password]')
      return clean
    }
    await writeFile(
      input.evidenceDirectory + '/player-diagnostics.json',
      JSON.stringify(
        {
          stage,
          failure: failure && scrub(failure),
          submitted: submitted.map((command) => command.type),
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
