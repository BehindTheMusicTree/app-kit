# 🧭 Contributing Guidelines

Thank you for your interest in contributing to `@behindthemusictree/app-kit`!

This package is consumed by `grow-the-music-tree-frontend` and `hear-the-music-tree-frontend`.
Changes here affect both apps, so please keep that blast radius in mind.

## Table of Contents

- [Contributors vs Maintainers](#contributors-vs-maintainers)
- [Development Workflow](#development-workflow)
  - [1. Fork \& Clone](#1-fork--clone)
  - [2. Environment Setup](#2-environment-setup)
  - [3. Branching (GitHub Flow)](#3-branching-github-flow)
  - [4. Developing](#4-developing)
  - [5. Verifying](#5-verifying)
  - [6. Committing](#6-committing)
  - [7. Pull Request Process](#7-pull-request-process)
  - [8. Releasing _(For Maintainers)_](#8-releasing-for-maintainers)
- [License \& Attribution](#license--attribution)

## Contributors vs Maintainers

**Contributors** can submit bug reports/feature requests via GitHub Issues, open pull requests,
improve documentation, and participate in discussions.

**Maintainers** review pull requests and maintain the publish workflow
(`.github/workflows/publish.yml`, which publishes both packages on npm through trusted publishing).

## Development Workflow

### 1. Fork & Clone

```bash
git clone https://github.com/YOUR-USERNAME/app-kit.git
cd app-kit
```

Maintainers can clone directly:

```bash
git clone https://github.com/BehindTheMusicTree/app-kit.git
cd app-kit
```

### 2. Environment Setup

Requirements:

- **Node.js 20.x or higher**
- **pnpm** (see `packageManager` in `package.json` for the pinned version)

```bash
pnpm install
```

### 3. Branching (GitHub Flow)

Branch from `main` and open a pull request back into `main`. Squash merges use the pull
request title as the commit subject. Pushes to `main` go through pull requests.

### 4. Developing

```bash
pnpm dev     # tsup --watch on packages/app-kit + apps/playground running in parallel
```

`apps/playground` is a small Vite app for manually exercising exported components — use it to
sanity-check UI changes before opening a PR.

Generic, stateless UI primitives (`Button`, `Input`, `Table`, ...) live in
[`@behindthemusictree/ui`](https://github.com/BehindTheMusicTree/ui), not in this package. This
package never imports it: `packages/app-kit` is headless, and only `packages/app-kit-ui` consumes
`@behindthemusictree/ui` to build the styled business components. Neither should grow new generic
UI components of its own.

When adding a new module, export it from both its own barrel (`src/<module>/index.ts`) and the
root barrel (`src/index.ts`), and add a matching subpath entry to `tsup.config.ts` and the
`exports` map in `packages/app-kit/package.json`.

### 5. Verifying

```bash
pnpm build   # tsup: ESM + CJS + .d.ts for every entry point
pnpm lint    # tsc --noEmit across the workspace, including browser tests
pnpm test    # Vitest suites with coverage thresholds
pnpm --filter app-kit-playground exec playwright install chromium  # first run
pnpm --filter app-kit-playground test:e2e
```

All checks must pass before opening a PR; CI runs them with Chromium installed.
A PR that only changes the documents listed in `.github/pr-route.json` skips the `build` job (install,
lint, tests and E2E) and the `coverage` job; `Tests success` still gates it.
Browser tests exercise the real playground at desktop and 390px mobile widths. API and image
requests use deterministic fixtures, so they need neither staging access nor an API key.
Each run starts its own Vite server on an allocated port and never reuses an existing server.
The suite also covers mobile search/account access and sheet controls at responsive breakpoints.
To use installed Chrome locally, prefix the test command with `PLAYWRIGHT_CHANNEL=chrome`.
CI retains screenshots and traces on failure.
Failed browser tests save traces under `apps/playground/test-results/`; inspect one with
`pnpm --filter app-kit-playground exec playwright show-trace <trace.zip>`.

### 6. Committing

Use [Conventional Commits](https://www.conventionalcommits.org/) for pull request titles.
Describe the user-facing change in the title. Release Please uses the squash commit to
determine the version bump and generate the changelog. Use `feat:` for a minor release,
`fix:` for a patch and `!` for a breaking change.

### 7. Pull Request Process

1. Ensure build, lint, unit/integration tests, and browser tests pass locally.
2. Open a PR against `main` describing what changed and why. Document consumer migration
   steps for breaking changes.

### 8. Releasing _(For Maintainers)_

Release Please updates the changelog and both package versions in a PR that merges
automatically after the required checks pass. The same main-push workflow validates the
merged version, creates its annotated tag and publishes both packages to npm with provenance
through Trusted Publishing. The build packs `app-kit-ui` with an `app-kit` peer range derived
from the workspace version and publishes `app-kit` first.

An existing npm version is skipped only if its SHA-512 integrity matches the packed
artifact. CI creates the GitHub Release after both packages are available. To recover from
a partial publication, rerun the failed publication on the same commit.

## License & Attribution

By contributing, you agree your contributions are licensed under this repository's
[LICENSE](LICENSE).
