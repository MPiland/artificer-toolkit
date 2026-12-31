import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

const sourceRoot = join(process.cwd(), 'src')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    const isSource = /\.(ts|tsx)$/.test(path) && !/\.(test|stories)\.tsx?$/.test(path)
    return isSource ? [path] : []
  })
}

function violations(pattern: RegExp, allowed: readonly string[] = []) {
  return sourceFiles(sourceRoot)
    .filter((path) => !allowed.some((suffix) => path.replaceAll(sep, '/').endsWith(suffix)))
    .filter((path) => pattern.test(readFileSync(path, 'utf8')))
    .map((path) => relative(process.cwd(), path))
}

describe('RELIABILITY-9.2: one all-pages contract', () => {
  it('no screen writes its own drain-all-pages effect', () => {
    expect(
      violations(/status === 'CanLoadMore'\)\s*\w+(?:\.\w+)*\.loadMore\(/, [
        'data/useLoadAllPages.ts'
      ])
    ).toEqual([])
  })
})

describe('PLATFORM-30.1: a refusal shows its reason', () => {
  it('reads request errors through errorMessage, because deployed Convex redacts error.message', () => {
    expect(
      violations(/[eE]rror\??\.message\b/, [
        'lib/errorMessage.ts',
        'test/storybook/storyWarmup.ts',
        'test/storybook/missingQueryFnReports.ts',
        // Better Auth responses, a local dice parse, a Worker rejection and a lost connection.
        'settings/accountClient.ts',
        'steps/abilities/CharacterAbilitiesStep.tsx',
        'components/CampaignEncounterWorkspace.tsx',
        'vtt/CampaignVttStage.tsx',
        // A list the canvas itself found full, thrown and caught in the browser.
        'canvas/AuthoringCanvas.tsx'
      ])
    ).toEqual([])
  })
})

describe('RELIABILITY-9.7: rendering is pure and SSR-stable', () => {
  it('reads the clock in a component file only to seed or refresh state, never to render', () => {
    expect(
      violations(/Date\.now\(\)|new Date\(\)/, [
        'CampaignClock/CampaignClockControl.tsx',
        'vtt/CampaignTabletopDecisionDrawer.tsx',
        'listing-editor/SocialListingInvitations.tsx',
        'components/SocialInvitationsView.tsx'
      ]).filter((path) => path.endsWith('.tsx'))
    ).toEqual([])
  })

  it('computes no locale- or time-zone-dependent value at module load', () => {
    expect(
      violations(
        /^(?:export )?const \w+ *= *(?:new )?Intl\.\w+\(\s*undefined|^(?:export )?const \w+ *=.*\.resolvedOptions\(\)/m
      )
    ).toEqual([])
  })
})
