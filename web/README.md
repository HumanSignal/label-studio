# Label Studio

Label Studio is a complex, NX-managed project divided into three main components:

## [Main App (`apps/labelstudio`)][lso]
This is the primary application that consolidates all frontend framework elements. It's the hub for integrating and managing the different libraries and functionalities of Label Studio.

## [Library - Label Studio Frontend (`libs/editor`)][lsf]
Label Studio Frontend, developed with React and mobx-state-tree, is a robust frontend library tailored for data annotation. It's designed for seamless integration into your applications, providing a rich set of features for data handling and visualization. Customization and extensibility are core aspects, allowing for tailored annotation experiences.

## [Library - Datamanager (`libs/datamanager`)][dm]
Datamanager is an advanced tool specifically for data exploration within Label Studio. Key features include:

<img align="right" height="180" src="https://github.com/HumanSignal/label-studio/blob/develop/images/heartex_icon_opossum_green@2x.png?raw=true" />

## Installation Instructions

1 - **Dependencies Installation:**
- Execute `bun install --frozen-lockfile` to install all necessary dependencies.

2 - **Environment Configuration (Optional for HMR):**
- If you want to enable Hot Module Replacement (HMR), create an `.env` file in the root Label Studio directory.
- Add the following configuration:
  - `FRONTEND_HMR=true`: Enables Hot Module Replacement in Django.

Optional configurations (defaults should work for most setups):
  - `FRONTEND_HOSTNAME`: HMR server address (default: http://localhost:8010).
  - `DJANGO_HOSTNAME`: Django server address (default: http://localhost:8080).

If using Docker Compose with HMR:
- Update the `env_file: .env` directive in `docker-compose.override.yml` under the app service.
- Rerun the app or docker compose service from the project root for changes to take effect.

To start the development server with HMR:
- From the `web` directory: Run `bun run dev`
- Or from the project root: Run `make frontend-dev`

#### Custom Configuration for DataManager:
- If you need to customize the configuration specifically for DataManager, follow these steps:
  - Duplicate the `.env.example` file located in the DataManager directory and rename the copy to `.env`.
  - Make your desired changes in this new `.env` file. The key configurations to consider are:
      - `NX_API_GATEWAY`: Set this to your API root. For example, `http://localhost:8080/api/dm`.
      - `LS_ACCESS_TOKEN`: This is the access token for Label Studio, which can be obtained from your Label Studio account page.
- This process allows you to have a customized configuration for DataManager, separate from the default settings in the .env.local files.

## Usage Instructions
### Key Development and Build Commands
- **Label Studio App:**
    - `bun run ls:dev`: Build the main Label Studio app with Hot Module Reload for development.
    - `bun run ls:watch`: Build the main Label Studio app continuously for development.
    - `bun run ls:e2e`: Run end-to-end tests for the Label Studio app.
    - `bun run ls:unit`: Run unit tests for the Label Studio app.
- **Label Studio Frontend (Editor):**
    - `bun run lsf:watch`: Continuously build the frontend editor.
    - `bun run lsf:serve`: Run the frontend editor standalone.
    - `bun run lsf:integration`: Run integration tests for the frontend editor.
    - `bun run lsf:unit`: Run unit tests for the frontend editor.
- **Datamanager**
    - `bun run dm:watch`: Continuously build Datamanager.
    - `bun run dm:unit`: Run unit tests for Datamanager.
- **General**
    - `bun run build`: Build all apps and libraries in the project.
    - `bun run ui:serve`: Serve the Storybook instance for the shared UI library.
    - `bun run test:e2e`: Run end-to-end tests for all apps and libraries.
    - `bun run test:integration`: Run integration tests for all apps and libraries.
    - `bun run test:unit`: Run unit tests for all apps and libraries.
    - `bun run lint`: Run biome linter across all files with autofix.
    - `bun run lint-css`: Run Biome CSS linter across all CSS files with autofix.

### Keeping unit tests fast and independent

Use a scoped spy or a provider for each dependency. Replacing a module makes Bun load a separate
environment for the file. Keep UI and core package entry points out of browser setup. Import the specific
provider or helper needed by the preload.

Wait for an observable result. For a debounce or poll, start fake timers in the test or `beforeEach`,
advance the deadline, then restore real timers in `finally` or `afterEach`. A clock installed in
`beforeAll` disappears after the first case. Biome flags these patterns in test files. CI rejects new
module replacements and positive fixed waits on changed lines. Check a committed branch locally with
`bun ./tools/biome/check-unit-changes.ts "$(git rev-parse origin/main)"`.

### Reproducing a unit test failure

Run commands in the web workspace with the pinned Bun version. Use `bun run test:unit:coverage` for the
full suite. One CI job runs it on one machine. The runner reuses the browser and module cache within
a package for files with the same preload. Files that replace modules use Bun’s `--isolate` to reset the registry
and globals for each file. The runner recycles these processes after eight files to bound memory use. Coverage runs write one report per process under `test-output/` and `coverage/`.

For a pull request, the runner compares committed changes with the merge base. It follows imports,
re-exports, literal lazy imports and module mocks back to the tests that use them. It also keeps tests
that can load additional inputs through filesystem reads, subprocesses and computed imports.
PR coverage reports describe this selection. Reproduce the selection on a clean branch with
`bun run test:unit:coverage --affected-base=$(git rev-parse origin/main)`.

The runner traces CSS imports and literal `Bun.file(import.meta.dir + "/Widget.module.css")` reads.
It follows imports inside Bun preload mock factories, including `requireActual`. Registering a stub
alone does not load the module it replaces. Deleted frontend files, shared preload changes, unknown
inputs and analysis failures trigger a full run. Backend Python edits and generated SDK previews
alongside frontend changes leave filesystem checks enabled. Pushes, manual runs and the weekly check always run the full suite.

PRs use the default order. The weekly check rotates through seeds 1783–1787, one per run. Use the
printed command to replay the same group and seed, then pass one file to narrow down a failure.

```bash
bun run test:unit tools/unit-runner.test.ts
bun run test:unit --randomize --seed=1783 tools/unit-runner.test.ts
```

A file that fails only under a particular seed often shares state between cases. Recreate mutable fixtures
in `beforeEach`, release resources in `afterEach`, and wait for an observable result. Drive clock-dependent
assertions with fake timers. Use a scoped spy or a provider fixture for new dependencies.

A watchdog timeout means the parent saw no test start or finish during the inactivity window.
Check imports if no test started, then inspect the last completed case, setup, and teardown.
Console output alone cannot reset the watchdog. The runner reports every failed group and exits with a
failure even if the remaining files pass.

### Git Hooks
This project uses python `pre-commit` hooks to ensure code quality. To install the hooks, run `make configure-hooks` in the project root directory.
This will install the hooks and run them on every pre-push to ensure pull requests will be aligned with linting for both python and javascript/typescript code.

If for any reason you need to format or lint using the same `pre-commit` hooks directly, you can run `make fmt` or `make fmt-check` respectively from the project root directory.

## Ecosystem

| Project                          | Description |
|----------------------------------|-|
| [label-studio][lso]              | Server part, distributed as a pip package |
| [label-studio-frontend][lsf]     | Frontend part, written in JavaScript and React, can be embedded into your application |
| [label-studio-converter][lsc]    | Encode labels into the format of your favorite machine learning library |
| [label-studio-transformers][lst] | Transformers library connected and configured for use with label studio |
| [datamanager][dm]                | Data exploration tool for Label Studio |

## License

This software is licensed under the [Apache 2.0 LICENSE](../LICENSE) © [HumanSignal](https://www.humansignal.com/). 2020

<img src="https://github.com/HumanSignal/label-studio/blob/develop/images/opossum_looking.png?raw=true" title="Hey everyone!" height="140" width="140" />

[lsc]: https://github.com/HumanSignal/label-studio-converter
[lst]: https://github.com/HumanSignal/label-studio-transformers

[lsf]: libs/editor/README.md
[dm]: libs/datamanager/README.md
[lso]: apps/labelstudio/README.md

