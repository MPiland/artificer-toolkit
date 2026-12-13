import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import viteReact from '@vitejs/plugin-react'
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin'
import { vanillaExtractPlugin } from '@vanilla-extract/vite-plugin'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'
import type { BrowserConfigOptions } from 'vitest/node'
import { sourceResolve, workspaceSourceAliases } from '../../scripts/vitestSource.mjs'
import { storyAuthProxy } from './.storybook/authProxy.ts'

const configDir = join(dirname(fileURLToPath(import.meta.url)), '.storybook')

const storyBrowser: BrowserConfigOptions = {
  // Vitest's default browser port (63315) sits in the dynamic range Windows reserves for Hyper-V,
  // so the story runner pins a port below it.
  api: {
    host: '127.0.0.1',
    port: 6106,
    strictPort: true
  },
  commands: {
    // Chromium terminates service workers at will; MockServiceWorker.stories.tsx proves mocking
    // survives it.
    async stopServiceWorkers({ page }) {
      const session = await page.context().newCDPSession(page)
      await session.send('ServiceWorker.enable')
      await session.send('ServiceWorker.stopAllWorkers')
      await session.detach()
    },
    // MarketingProductCapture.backend.stories.tsx saves the product images of the marketing page.
    // The browser proof sets CONVEX_E2E_OUTPUT to its evidence folder; elsewhere nothing is written.
    // The frame is sized to the capture first (the runner fits it to its own window), so the page's
    // media queries answer as they do at that width; `height: 'page'` grows it to the whole page.
    async saveMarketingCapture(
      { iframe },
      name: string,
      size: { width: number; height: number | 'page' },
      crop: { collapse?: string[]; layout?: string; hide?: string[]; element?: string } = {}
    ) {
      const output = process.env.CONVEX_E2E_OUTPUT
      if (!output) return
      const directory = join(output, 'marketing')
      await mkdir(directory, { recursive: true })
      const frame = iframe.owner()
      const body = iframe.locator('body')
      // The runner scales its frame down to fit its window; a capture is shot at the frame's own size.
      const resize = (width: string, height: string, unscaled: boolean) =>
        frame.evaluate(
          (element, to) => {
            element.style.width = to.width
            element.style.height = to.height
            for (let level = element as HTMLElement | null; level; level = level.parentElement) {
              if (to.unscaled) {
                level.dataset.savedTransform ??= level.style.transform
                level.style.transform = 'none'
              } else if (level.dataset.savedTransform !== undefined) {
                level.style.transform = level.dataset.savedTransform
                delete level.dataset.savedTransform
              }
            }
          },
          { width, height, unscaled }
        )
      await resize(`${size.width}px`, size.height === 'page' ? '900px' : `${size.height}px`, true)
      try {
        if (size.height === 'page') {
          // The page may scroll inside a nested container, so take the tallest scrollable content.
          const pageHeight = await body.evaluate(() =>
            Math.max(
              ...[document.documentElement, ...document.body.querySelectorAll('*')].map(
                (element) => element.scrollHeight
              )
            )
          )
          await resize(`${size.width}px`, `${pageHeight}px`, true)
        }
        // Resizing can switch a picture to its phone crop, which then loads; wait until every image
        // on the page has painted before shooting.
        await body.evaluate(async () => {
          const painted = () =>
            [...document.images].every((image) => image.complete && image.naturalWidth > 0)
          // The browser picks the new source on the frame after the resize, so let that frame pass first.
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
          for (let attempt = 0; attempt < 100 && !painted(); attempt += 1)
            await new Promise((done) => setTimeout(done, 100))
          await Promise.all([...document.images].map((image) => image.decode().catch(() => null)))
        })
        // A crop removes what the shot leaves out (a toolbar) before the map is fitted, so the map
        // fills the space; it may also hide overlays and shoot one element instead of the page.
        const injectCrop = (selectors: string[] | undefined, rule: string) =>
          selectors?.length
            ? body.evaluate(
                (_, to) => {
                  const style = document.createElement('style')
                  style.dataset.marketingCrop = ''
                  style.textContent = `${to.selectors.join(',')}{${to.rule}}`
                  document.head.append(style)
                },
                { selectors, rule }
              )
            : undefined
        await injectCrop(crop.collapse, 'display:none !important')
        if (crop.layout)
          await body.evaluate((_, css) => {
            const style = document.createElement('style')
            style.dataset.marketingCrop = ''
            style.textContent = css
            document.head.append(style)
          }, crop.layout)
        // The Stage renderer follows its host only on a window resize, which resizing the frame does
        // not fire; the map's own fit control then refits it (dispatched, since an open drawer covers
        // the button).
        // Pixi sizes its canvas to the host on the next animation frame after a resize, and a frame
        // the runner has scaled may be slow to give one; resize until the canvas matches its host.
        await body.evaluate(async () => {
          const canvas = document.querySelector<HTMLCanvasElement>('canvas[role="img"]')
          const host = canvas?.parentElement
          for (let attempt = 0; attempt < 50; attempt += 1) {
            window.dispatchEvent(new Event('resize'))
            await new Promise((done) => setTimeout(done, 200))
            if (!canvas || !host) return
            if (
              Math.abs(Number.parseFloat(canvas.style.width) - host.clientWidth) < 2 &&
              Math.abs(Number.parseFloat(canvas.style.height) - host.clientHeight) < 2
            )
              return
          }
        })
        // By label, not role: a collapsed toolbar leaves the button out of the accessibility tree.
        const fit = body.locator('[aria-label="Fit map to view"]')
        if ((await fit.count()) > 0) await fit.dispatchEvent('click')
        await body.evaluate(() => new Promise((done) => setTimeout(done, 800)))
        // Hidden, not removed, so the layout the map was fitted to does not move.
        await injectCrop(crop.hide, 'visibility:hidden !important')
        const shot = crop.element ? iframe.locator(crop.element).first() : body
        await shot.screenshot({ path: join(directory, `${name}.png`) })
      } finally {
        await body.evaluate(() =>
          document.head
            .querySelectorAll('style[data-marketing-crop]')
            .forEach((rule) => rule.remove())
        )
        await resize('', '', false)
      }
    }
  },
  enabled: true,
  fileParallelism: false,
  headless: true,
  // The marketing captures are shot at twice the pixel density.
  // A CI runner's /dev/shm is 64 MB; Chromium renderers that outgrow it crash between story files.
  provider: playwright({
    launchOptions: { args: ['--disable-dev-shm-usage'] },
    contextOptions: { deviceScaleFactor: 2 }
  }),
  instances: [{ browser: 'chromium' }]
}

export default defineConfig({
  ssr: sourceResolve.ssr,
  resolve: {
    ...sourceResolve.resolve,
    alias: workspaceSourceAliases,
    tsconfigPaths: true
  },
  plugins: [
    vanillaExtractPlugin({
      unstable_mode: 'inlineCssInDev'
    }),
    viteReact()
  ],
  test: {
    allowOnly: false,
    coverage: {
      exclude: [
        'src/**/*.stories.{ts,tsx}',
        'src/**/*.{test,spec}.{ts,tsx}',
        'src/**/*.css.ts',
        'src/**/fixtures/**',
        'src/routeTree.gen.ts',
        'src/test/**',
        'src/vite-env.d.ts'
      ],
      include: ['src/**/*.{ts,tsx}'],
      provider: 'v8',
      reporter: ['text', 'html']
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          globals: true,
          environment: 'jsdom',
          setupFiles: ['./src/test/setup.ts'],
          css: true,
          // jsdom + React tests are CPU-bound. Vitest's default (one worker per logical CPU) puts
          // two busy workers on every physical core, which stretches multi-second tests 3-5x and
          // trips their timeouts. One worker per physical core is also faster overall. Node has no
          // physical-core API, so half the logical CPUs stands in for it: GitHub runners and
          // developer machines are two-threads-per-core, and the share scales with the machine.
          maxWorkers: '50%',
          include: ['src/**/*.{test,spec}.{ts,tsx}'],
          exclude: ['**/node_modules/**', '**/tests/e2e/**', '**/*.browser.test.tsx'],
          // Workspace packages resolve outside node_modules, so Vitest transforms them, and its
          // module runner then drops `export *` bindings of the shared barrels rules-runtime uses.
          // Load rules-runtime's built ESM natively instead, as Node and the browser bundle do.
          server: {
            deps: {
              external: [/[\\/]packages[\\/]rules-runtime[\\/]dist[\\/]/]
            }
          }
        }
      },
      {
        extends: true,
        plugins: [
          storybookTest({
            configDir,
            storybookScript: 'yarn storybook'
          })
        ],
        test: {
          name: 'storybook',
          // `.storybook/main.ts`'s `stories`, relative to this directory. The plugin applies them only
          // when a run starts, so a tool that resolves this config without running it
          // (scripts/affectedTests.mjs) would otherwise list Vitest's default test files.
          include: ['src/**/!(*.backend).stories.@(ts|tsx)'],
          fileParallelism: false,
          maxWorkers: 1,
          browser: storyBrowser
        }
      },
      {
        extends: true,
        server: { proxy: storyAuthProxy },
        plugins: [
          storybookTest({
            configDir: join(configDir, 'backend'),
            storybookScript: 'yarn storybook --config-dir .storybook/backend'
          })
        ],
        test: {
          // Stories that read the seeded local deployment (D221). They run only in the
          // `storybook-backend-browser` proof, which starts that deployment and the web app.
          // `include` mirrors `.storybook/backend/main.ts`'s `stories`, as above.
          name: 'storybook-backend',
          include: ['src/**/*.backend.stories.@(ts|tsx)'],
          // A story's first read crosses the network, and an authoring walkthrough then drives many
          // steps; the Playwright walkthrough these replace allowed each one a minute.
          testTimeout: 60_000,
          fileParallelism: false,
          maxWorkers: 1,
          browser: storyBrowser
        }
      }
    ]
  }
})
