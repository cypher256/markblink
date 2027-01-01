# Security and enterprise use

## At a glance

|                  |                                                                                                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cost and license | Free, MIT. The licenses of all libraries come with the extension in `THIRD_PARTY_LICENSES.txt`                                                                                   |
| Sends documents? | Never. There is no server. The [privacy policy](PRIVACY.md) lists everything that is stored                                                                                      |
| Remote code      | None. All code is bundled with the extension                                                                                                                                     |
| Connections      | The background script can reach only the extension itself and local files. Chrome enforces this                                                                                  |
| Tests            | [Tests](tests/browser/privacy.test.ts) run in a real browser on Linux and Windows for every change. Every push to `main` is also tested on macOS when GitHub has a Mac available |

## Permissions, and why

| Permission              | When it is requested        | Why                                                                                                                                                                  |
| ----------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `file:///*`             | At installation             | To show local Markdown files. It has no effect until the user turns on “Allow access to file URLs”                                                                   |
| `activeTab`             | At installation             | To show the current page when the user presses the toolbar button. Access ends when the user leaves the page                                                         |
| `scripting`             | At installation             | To run the viewer on the pages listed here                                                                                                                           |
| `storage`               | At installation             | To store the settings and, if turned on, the list of recent files. Document content is kept in memory only. The [privacy policy](PRIVACY.md) explains what is stored |
| Websites, one at a time | When the user allows a site | To always show Markdown on that site. The user can revoke it in Chrome                                                                                               |

## Protection against malicious documents

A document can come from anyone. Its HTML goes through [DOMPurify](https://github.com/cure53/DOMPurify) and further checks that keep only what is needed for reading: no scripts, event handlers, forms or style sheets, and only styles that cannot load files or reposition text. Mermaid runs at its strictest security level, and KaTeX runs with trusted commands disabled. PlantUML and Graphviz diagrams are drawn in a web worker, separate from the page, and the resulting images are sanitized before they are shown.

## Deploy Markblink across your organization

Administrators can use the [`ExtensionSettings`](https://support.google.com/chrome/a/answer/9867568) policy.

```json
{
  "gedabfjogljejpplkeimpjnlmmdphkil": {
    "installation_mode": "force_installed",
    "update_url": "https://clients2.google.com/service/update2/crx"
  }
}
```

To read local files, each user must turn on “Allow access to file URLs” once. Markblink takes them to the switch.

## Verify a release

Releases are built by [a public workflow](.github/workflows/release.yml) from the source tagged with the same version. The same source is meant to produce exactly the same file on every computer, so you can verify a release in two ways.

Replace `<version>` with the version of the release. Build it yourself, with the Node.js version in `.node-version`, and compare the checksum with the one in the release:

```sh
git clone --branch 'v<version>' https://github.com/cypher256/markblink
cd markblink
npm ci --ignore-scripts
npm run package
```

Or ask GitHub where the file came from:

```sh
gh attestation verify 'markblink-<version>.zip' --repo cypher256/markblink
```

The Chrome Web Store adds its own signature (`_metadata`) to what it delivers. All other files are the same as in the release.

## Report a security problem

Please [report it privately](https://github.com/cypher256/markblink/security/advisories/new) rather than in a public issue.
