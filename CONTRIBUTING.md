# Contributing

Thanks for helping out. New extensions and fixes are both welcome.

## Before you start

Read [docs/EXTENSIONS.md](docs/EXTENSIONS.md). Extensions run in a plain JavaScript sandbox with no `fetch` and no DOM, so it's worth a read before you write any code.

Get [RepoDex](https://github.com/realinkstone/RepoDex/releases/latest), our free desktop app for building and checking extensions. The steps below use it. [The website](https://inkstone.web.app/contribute) has the same steps with more detail.

Want an AI assistant to do the building? Give it [docs/BUILD_WITH_AI.md](docs/BUILD_WITH_AI.md). If you like to agree a written plan first, this repo works with OpenSpec: see [docs/OPENSPEC.md](docs/OPENSPEC.md).

## Add an extension

1. Fork this repository, clone your fork and start a branch.
2. Open the folder in RepoDex and press **New source**, or make a folder named after the extension id (lowercase) with an `index.js` inside. It goes in `comics/`, `novels/`, `mixed/` (for sites with both) or, for video, `anime/`, `donghua/`, `drama/` or `western/` (the first word of the description says which; the medium is `anime` for all four), matching the `medium` in `versioning.json`.
3. Fill in its entry in `versioning.json`. Put your name in `author` and a link in `authorUrl`, or leave both out to stay anonymous.
4. Set `contentRating` honestly: `safe`, `mature` or `adult`. If the site rates titles one by one, also return each title's own minimum age as `ageRating` (0, 16 or 18).
5. Check it on the live site and write its `sha256`:
   ```bash
   repodex check . <id>
   repodex hashes . --fix
   repodex ci . --changed origin/main
   ```
   No RepoDex? Run `npm install`, then `node docs/test-extension.mjs <type>/<id>/index.js "search term"`, fix every `FAIL`, and put the result of `shasum -a 256 <type>/<id>/index.js` in `sha256`.
6. Open a pull request.

## Fix an extension

Run `repodex check . <id>` to see the first step that fails. After the fix, bump its `version`, update its `sha256`, and say what broke in the pull request. Leave the `author` as it is.

## A few rules

- Keep the code free of comments. Explain anything unusual in your pull request instead.
- Cover and page image URLs must be absolute.
- Pagination has to end on its own. No endless or repeating pages.
- No placeholder or made up data.
- `hosts` should list only the hosts your extension actually talks to.
- A source that exists only for explicit content must also carry `sumizuri-exclusive` in its `tags`, next to `hentai` or `explicit` and with `contentRating: "adult"`, so the Boundless apps do not list it. Sources that mix regular and explicit titles are not tagged this way. See [Tags](docs/EXTENSIONS.md#tags-the-optional-tags-field).

## Something broken?

Open an issue with the extension name, what you tried and what happened. You can also ask on [Discord](https://discord.gg/6pX2XgFYcs).

## Credit

The `author` of an entry is shown on the website and in the README. Leave it out if you'd rather stay anonymous.

## License

By contributing, you agree your work is released under the [GNU General Public License v3.0](LICENSE).
