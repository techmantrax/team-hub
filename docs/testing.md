# Testing

## Unit and integration tests (Vitest)

```sh
npm test
```

- Services run against a throwaway MongoDB replica set (`mongodb-memory-server`), one per test file.
- GitHub is a fake (`tests/helpers/fake-github.ts`) that behaves like the API, including errors.
- Every feature covers: valid input, invalid input, conflicts, unauthorised (members on admin
  actions, inactive people) and out-of-scope IDs (404).
- Pure helpers (`src/lib/breadcrumbs.ts`, `src/lib/board.ts`) have their own tests.

These run in CI on every pull request.

## Browser tests (Playwright)

They run against a dev server you start, with the sign-in bypass on:

```sh
npm run dev
```

In a second terminal:

```sh
npm run test:e2e
```

`.env.local` needs `DEV_AUTH_BYPASS=true`. Locally Playwright uses your installed Google Chrome.
To use Playwright's own Chromium instead, install it once with `npx playwright install chromium`
and set `E2E_BROWSER=chromium`. To test another server, set `E2E_BASE_URL`.

What they cover today (`e2e/shell.spec.ts`):

- sidebar, breadcrumbs and page heading agree on every navigation;
- `/` opens Overview; sidebar collapse with the button and ⌘B / Ctrl+B;
- theme follows the system, a picked theme survives a reload, the Settings picker works;
- Go to menu with ⌘K / Ctrl+K and from the header button;
- New → New project for admins;
- the phone layout: sidebar as a sheet that closes after navigating;
- no page errors or hydration errors on the main pages, at desktop and phone sizes;
- `/sign-in` renders without the shell; unknown URLs are 404.

They don't need any data: the pages render their empty states.

`e2e/demo.spec.ts` runs when `DEMO_MODE=true` (skipped otherwise). It loads the demo workspace if
needed (and leaves it loaded), then checks: switching project tabs keeps the header and reloads
only the content; a dragged card is saved to demo GitHub and survives a reload; every project page
loads without page or hydration errors.

Tests run one at a time (`workers: 1`): they share one dev server and one database. They wait for
the page to go idle before using keyboard shortcuts or dragging, because those attach in the browser.
Running them in CI is planned with the go-live work.
