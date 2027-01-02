# Contributing

Bug reports and ideas are welcome, in any language. For a larger change, please open an issue first.

## Getting started

You need Node.js 22.12 or later.

```sh
npm ci --ignore-scripts
npx playwright install chromium
npm run watch
```

| Command                | What it does                                                          |
| ---------------------- | --------------------------------------------------------------------- |
| `npm run watch`        | Rebuilds whenever a source file changes                               |
| `npm run check`        | Checks formatting and types, and runs unit tests                      |
| `npm run test:browser` | Builds, then tests in a real browser                                  |
| `npm run package`      | Builds the package for the Chrome Web Store and prints its checksum   |
| `npm run demo`         | Builds the [demo](https://cypher256.github.io/markblink/) into `site` |
| `npm run icons`        | Regenerates the icons from `assets/icon.svg`                          |

## How the code is organized

```text
src/
  detect/      Decides whether a page is Markdown
  source/      Reads the text of the document, and follows its changes
  render/      Turns Markdown into safe HTML
  view/        Shows the document, the sidebar and the buttons
  features/    One folder or file for each thing the viewer can do with a document
  folder/      Lists of files
  recent/      Recent files
  background/  Does what pages may not do themselves
  popup/       The toolbar button
  welcome/     The first page after installation
demo/          A web page that runs the viewer without the extension
```

To add a feature, write a [`Feature`](src/features/feature.ts) and list it in [`features/index.ts`](src/features/index.ts). Large libraries are split into separate [files](src/parts.ts) that load only when a document needs them.

To add a language, copy `static/_locales/en` and translate the messages.

## How we decide what to add

1. If a better default solves the problem, we change the default instead of adding a setting.
2. If a request is a matter of taste, it belongs in the reader’s own CSS or in a setting.
3. A new feature must not slow down documents that do not use it.
4. We do not accept changes that send documents anywhere, require much broader permissions, or have nothing to do with reading Markdown.

A fix starts with a test that reproduces the problem.

## Libraries

Every bundled library must have a license that allows redistribution, such as MIT, BSD, ISC, Apache or MPL. The build collects the licenses into `dist/THIRD_PARTY_LICENSES.txt`.
