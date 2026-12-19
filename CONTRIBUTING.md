# Contributing

Thanks for helping out. New extensions and fixes are both welcome.

## Before you start

Read [docs/EXTENSIONS.md](docs/EXTENSIONS.md). Extensions run in a plain JavaScript sandbox with no `fetch`, no DOM and no timers, so it's worth a read before you write any code.

Want an AI assistant to do the building? Give it [docs/BUILD_WITH_AI.md](docs/BUILD_WITH_AI.md). If you like to agree a written plan first, this repo works with OpenSpec: see [docs/OPENSPEC.md](docs/OPENSPEC.md).

## Add an extension

1. Make a folder named after the extension id (lowercase) with an `index.js` inside. Put it in `comics/`, `novels/`, `mixed/` (for sites with both) or, for video, `anime/`, `donghua/`, `drama/` or `western/` (the first word of the description says which; the medium is `anime` for all four), matching the `medium` in `versioning.json`.
2. Add an entry for it to `versioning.json`. Copying a similar extension's entry is the easy way.
3. Set `contentRating` honestly: `safe`, `mature` or `adult`. If the site rates titles one by one, also return each title's own minimum age as `ageRating` (0, 16 or 18).
4. Test it against the live site with `npm install` then `node docs/test-extension.mjs <type>/<id>/index.js "search term"`. It checks compatibility and that browse, search, every feed, details, chapters and reading all return real results, and that the first cover and page image load. Fix every `FAIL`.
5. Hash your file and put the result in `sha256`:
   ```bash
   shasum -a 256 <type>/<id>/index.js
   ```
6. Open a pull request.

## Fix an extension

Bump its `version`, update its `sha256`, and say what broke in the pull request.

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

Accepted extensions credit you by name or handle. If you'd rather stay anonymous, just say so in the pull request.

## License

By contributing, you agree your work is released under the [GNU General Public License v3.0](LICENSE).
