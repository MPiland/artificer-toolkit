import { expect, type Locator, type Page } from '@playwright/test'

/**
 * Brings up the pending decision: its modal opens by itself for whoever must answer, and its badge
 * opens it for everyone else. The modal may open while the badge is being pressed, so it retries.
 */
export async function openPendingDecision(page: Page): Promise<Locator> {
  const decision = page.getByRole('dialog', { name: 'Pending decision' })
  await expect(async () => {
    if (!(await decision.isVisible()))
      await page
        .getByRole('button', { name: 'Open pending decision', exact: true })
        .click({ timeout: 1_000 })
    await expect(decision).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 90_000 })
  return decision
}

/** Sets a decision that opened by itself aside, so what is beneath can be reached. */
export async function setPendingDecisionAside(page: Page): Promise<void> {
  await (await openPendingDecision(page)).getByRole('button', { name: 'Look at the map' }).click()
  await expect(page.getByRole('dialog', { name: 'Pending decision' })).toBeHidden()
}
