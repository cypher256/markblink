<img src="assets/icon.svg" width="96" alt="" />

# Markdown Viewer - Markblink

A fast, private Markdown viewer. See what changed, even after AI edits. Your documents stay on your device.

![A plan with green lines beside the items that changed, and a note with an old number crossed out and the new one underlined](store/images/en-1.png)

Markblink is a free, open source extension that shows Markdown files in Chrome, ready to read. It is for anyone who works with `.md` files: developers reading READMEs, teams sharing documentation, and people reading what an AI has written.

## Get started

1. **[Add Markblink to Chrome](https://chromewebstore.google.com/detail/gedabfjogljejpplkeimpjnlmmdphkil)** from the Chrome Web Store.
2. Press the button on the page that opens, and turn on “Allow access to file URLs”.
3. Drag a Markdown file into Chrome.

To try it before you install it, [open the demo](https://cypher256.github.io/markblink/). Watch an AI rewrite a document, and see a line appear beside each change. There is also [a short video](https://www.youtube.com/watch?v=If00bT7HJ2g).

> This page describes the latest source. Some of it may not be in the version in the store yet. To use it now, [build it from source](#build-it-from-source).

## Read along while an AI writes

While an AI writes a plan or a design in Markdown, keep the document open in Markblink. Each passage it rewrites is marked in the margin, so you can read what has changed instead of reading it all again.

Claude Code, ChatGPT (Codex), Antigravity, GitHub Copilot and Grok Build read the `AGENTS.md` in your project. Add this line to it, and an AI that can run commands on your computer opens each document in Chrome after writing it. If you use `CLAUDE.md` with Claude Code, add it there instead.

```text
When you finish writing a Markdown file for me to read, open it in Chrome.
```

Leave it open, and any later changes are marked. Markblink itself contains no AI, and never sends your documents to an AI service.

## How to use

### What the marks mean

When a document changes, Markblink marks what is new since you last read it.

![A changed document: a green line beside a rewritten item, a note above it with an old word crossed out and a new one underlined, a short red line in a table, and a green dot beside a file in the folder tree](store/images/en-marks.png)

| You see                               | It means                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A green line beside the text          | This is new or rewritten. Point at the line to see when it changed and, if it was rewritten, what is different. Redrawn images are marked, too                                                                                                                                                                                       |
| <del>Crossed out</del> in the note    | These words were removed                                                                                                                                                                                                                                                                                                             |
| <ins>Underlined</ins> in the note     | These words were added                                                                                                                                                                                                                                                                                                               |
| A short red line                      | A paragraph, list item or table row was removed here. Point at the line to read it                                                                                                                                                                                                                                                   |
| A green line in the table of contents | This heading, or something below it, has changed. The line is red if text was removed and nothing was added                                                                                                                                                                                                                          |
| A green dot in the folder tree        | This document is new, or has changed since you last read it. When you open a new one, “New file” appears at the top. A closed folder has a dot if it contains a new or changed document. A document that was already there but that you have not opened yet gets no dot when it changes, because there is nothing to compare it with |
| ↑ ↓ at the top                        | Go to the previous or the next change                                                                                                                                                                                                                                                                                                |
| ✓ at the top                          | Mark all changes as read. The lines and the dot disappear                                                                                                                                                                                                                                                                            |

To compare the whole document, press one of the two compare buttons at the top. One shows the old and new versions **side by side**; the other shows them **one above the other**, as in a code review. Images, diagrams and tables are compared as you see them, not as Markdown source. The time of each change is shown above it. Press the button again to go back to reading. Markblink remembers your last choice and uses it the next time you open a document that has changed.

![The old and new versions of a document side by side, with a changed sentence, a redrawn chart, and a changed table row](store/images/en-compare.png)

The lines and dots stay until you press ✓, even if you open another document or close this one and open it again. To clear all the dots at once, press the ✓ above the folder tree. Markblink remembers what you have read until you close the browser. When Markblink itself is updated, it keeps your reading history only for the documents that are open at that moment. The dots beside new documents stay, too. Markblink keeps small copies of the images, and if there are too many, it deletes the oldest ones.

### Shortcuts

| Shortcut                | On a Mac       | Action                           |
| ----------------------- | -------------- | -------------------------------- |
| <kbd>Ctrl+Shift+F</kbd> | <kbd>⇧⌘F</kbd> | Search the folder, as in VS Code |
| <kbd>Alt+Shift+S</kbd>  | <kbd>⌥⇧S</kbd> | Show or hide the sidebar         |
| <kbd>Alt+Shift+L</kbd>  | <kbd>⌥⇧L</kbd> | Open the settings                |
| <kbd>Alt+Shift+V</kbd>  | <kbd>⌥⇧V</kbd> | Show the formatted document      |
| <kbd>Alt+Shift+U</kbd>  | <kbd>⌥⇧U</kbd> | Show the source                  |
| <kbd>Alt+Shift+H</kbd>  | <kbd>⌥⇧H</kbd> | Save as HTML                     |
| <kbd>Alt+Shift+N</kbd>  | <kbd>⌥⇧N</kbd> | Go to the next change            |
| <kbd>Alt+Shift+P</kbd>  | <kbd>⌥⇧P</kbd> | Go to the previous change        |
| <kbd>Alt+Shift+R</kbd>  | <kbd>⌥⇧R</kbd> | Mark all changes as read         |
| <kbd>Alt+Shift+C</kbd>  | <kbd>⌥⇧C</kbd> | Compare side by side             |
| <kbd>Alt+Shift+D</kbd>  | <kbd>⌥⇧D</kbd> | Compare one above the other      |

## Fast

- A 100 KB document is readable in about 0.12 seconds, and so is a 1 MB one. That is the time from opening a local file until its first text appears, measured with Chrome 151 on a Mac. Your times will vary with the computer and the document.
- The text appears first. Colors, math and diagrams follow, starting with what is on your screen.
- The theme (light, sepia or one of three dark ones), font and text width that you choose in the settings apply instantly.

![The settings for the theme, width and font, next to a document in the sepia theme](store/images/en-3.png)

## Updates when the file changes

Leave a document open while an AI or an editor works on it. When the file on your computer is saved, the page updates in about a second. Images that are added or redrawn later show up, too. You never have to reload.

- **See what changed.** A line marks each new paragraph, list item and table row, and buttons at the top take you from one change to the next.
- **See what changed while you were away.** Reload a file, or close it and open it again: the parts that are new since you last read it are marked, and you see when that was.
- **See the old text, and which files changed.** Point at a line to see what was there before. In the folder tree, a dot marks each changed or new document. See [what the marks mean](#what-the-marks-mean).
- **Compare two versions.** See the old document beside the new one, with its images and diagrams.
- **Keep your place.** Only the changed parts are updated, so the text you are reading does not move.
- **Search results follow, too.** Search all Markdown files of a project by name and text. While the results are on the screen, Markblink checks the files again about every 10 seconds, and less often in very large folders.

![Search results for a project on the left, and changes in the open document on the right, with a note that shows the old text](store/images/en-5.png)

## Safe

- **Nothing you open is sent anywhere.** There is no server, no account and no tracking. Markblink’s [content security policy](static/manifest.json) makes Chrome itself block its background script from connecting to the web.
- **It reads only what you allow:** local files after you turn on a switch, and a website only after you allow that site.
- **Markdown documents cannot run code.** Scripts, forms and page styles inside a document are removed.
- **You can verify all of this yourself.** The source is here under the MIT license, [tests](tests/browser/privacy.test.ts) cover these guarantees, and you can [rebuild any release and compare it](SECURITY.md#verify-a-release) with the published file.

One thing to know: if a document includes images from the web, Chrome loads them from there, as on any web page. See the [privacy policy](PRIVACY.md).

## What it shows

- GitHub Flavored Markdown: tables, task lists, footnotes, alerts and emoji names. Also `==marked text==` and YAML or TOML front matter.
- Syntax-highlighted code with a copy button, and math with KaTeX.
- Mermaid, PlantUML and Graphviz diagrams. They are drawn in your browser, and nothing in them is sent anywhere. Diagrams and images can be enlarged. PlantUML themes, `!include` and the standard library (such as C4) are not supported. On websites with strict security settings, such as `raw.githubusercontent.com`, PlantUML and Graphviz diagrams are shown as text.
- Wiki links, as in Obsidian: `[[name]]`, `[[name|display text]]` and `[[name#heading]]` link to the document with that name, wherever it is in the project. Wiki links work only in local files.
- A search through all Markdown files of a project. Results appear as you type, and open at the line you choose. Press **Aa** in the search field to match case.
- Links to the document you are reading. Below the table of contents, open the list of lines in the project that link to it, and go to any of them.
- A sidebar with a table of contents, a tree of your project’s Markdown files and, if you turn it on, a list of recent files. You can pin the ones you use most. To make the sidebar wider or narrower, drag its edge or use the slider in the settings.
- The other files of a project, beside the tree: images, code with colors and line numbers, web pages, PDF, audio and video.
- Line numbers from the source file, shown beside the text if you turn them on in the settings. When an AI says that it changed line 120, you can find the place right away.
- The Markdown source with line numbers and colors, one click away.
- The file’s path above the text.
- Each project remembers its theme, its text width, how wide the sidebar is, and whether it is open, so all documents in the tree look the same. One click applies the current theme, text width, and sidebar state (open or closed) to all projects.
- Text from around the world: right-to-left languages, line breaks in Chinese and Japanese, and older encodings.

![The sidebar with the Markdown files of a project as a tree, a field to search them, and the path of the open file above the text](store/images/en-2.png)

![The same document in light and in dark colors](store/images/en-4.png)

Find in page, translate, the back button and links to headings work as on any page. You can also print a document, or save it as a single HTML file. Whatever the theme, it prints on a white background.

## Open files with a double-click

Once `.md` files open in Chrome or Edge, a double-click is all it takes to read one in Markblink. No extension can change which app opens your files, so you have to change it yourself, but only once.

- **Mac:** In Finder, select an `.md` file and press <kbd>⌘I</kbd>. Under **Open with**, choose the browser that has Markblink, then click **Change All**.
- **Windows:** In **Settings** > **Apps** > **Default apps**, search for `.md` and choose the browser that has Markblink.

To open a file in your editor instead, right-click the file and choose your editor.

## Questions

**How do I open an .md file in Chrome?** Install Markblink, allow it to read your files, and drag the file into a Chrome window, or open a folder in Chrome and choose the file. You can also [open files with a double-click](#open-files-with-a-double-click).

**Why do I have to turn on “Allow access to file URLs”?** In Chrome, only you can decide whether an extension may read files on your computer. Markblink takes you to the switch when you install it. While the switch is off, Markdown files on your computer open as plain text and the toolbar button shows a “!”. Click the button to get back to the switch.

**Does it work with files on GitHub?** GitHub already shows them well. On a page that shows raw text, press the toolbar button to view it as Markdown, either just this once or always on that site.

**Can I edit documents with it?** No, it is for reading. When an AI or your own editor saves the file, the page updates in about a second.

**Can I change the theme and the font?** Press the gear button in the corner to change the theme (light, sepia or one of three dark ones), font and width, or to add your own CSS. The theme can also match that of your system. Your CSS overrides the built-in styles, without `!important`. To make everything larger, use Chrome’s zoom.

**Can my company use it?** Yes, for free. The [enterprise page](SECURITY.md) lists the permissions, why each is needed, and how to deploy Markblink across your organization.

## Build it from source

You need Node.js 22.12 or later.

```sh
npm ci --ignore-scripts
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Choose **Load unpacked** and select the `dist` folder.
3. Drag a Markdown file into Chrome.

Please [open an issue](https://github.com/cypher256/markblink/issues) to share an idea or report a problem. To work on the code, see [CONTRIBUTING.md](CONTRIBUTING.md).

If you find Markblink useful, [a review in the Chrome Web Store](https://chromewebstore.google.com/detail/gedabfjogljejpplkeimpjnlmmdphkil/reviews) helps other people find it.

## Author

[Shinji Kashihara](https://github.com/cypher256), who also makes [Pleiades](https://willbrains.jp/), the Japanese localization of Eclipse, and [3R Harness](https://github.com/cypher256/3r-harness), a methodology for handing over development to AI.

## License

[MIT](LICENSE). The bundled libraries keep [their own licenses](CONTRIBUTING.md#libraries), and the extension includes the full list.
