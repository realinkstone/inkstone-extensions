# Inkstone

**Extension Registry.** Community-made extensions that add content to Boundless Reader, Boundless Player and Sumizuri. Free and open source under the MIT license.

Each extension is one small JavaScript file that your app downloads and runs on your device (in a sandbox, in Boundless Reader).

The full catalog and docs live at [inkstone.web.app](https://inkstone.web.app). Questions or a broken extension? Come say hi on [Discord](https://discord.gg/6pX2XgFYcs).

## Add it to your app

<p align="center">
  <a href="https://inkstone.web.app/boundless"><img src="docs/assets/add-to-boundless.svg" alt="Add to Boundless Reader" height="52"></a>
  &nbsp;
  <a href="https://inkstone.web.app/boundless-player"><img src="docs/assets/add-to-boundless-player.svg" alt="Add to Boundless Player" height="52"></a>
  &nbsp;
  <a href="https://inkstone.web.app/sumizuri"><img src="docs/assets/add-to-sumizuri.svg" alt="Add to Sumizuri" height="52"></a>
</p>

Tap a button on the device that has the app. It opens the app and asks you to confirm. Or paste this into Boundless Reader's or Boundless Player's extension settings (Add a Repository), or into Sumizuri (Browse, then Repos, then Add a repo):

```
https://inkstone.web.app
```

Step by step guide: [inkstone.web.app/installation](https://inkstone.web.app/installation)

Nothing installs until you pick an extension, and removing one takes a tap.

## What's in here

```
comics/<id>/index.js       extensions for manga, manhwa and webtoons
novels/<id>/index.js       extensions for novels
mixed/<id>/index.js        extensions that do both
anime/<id>/index.js        anime extensions, for apps that play video such as Sumizuri
donghua/<id>/index.js      donghua (Chinese animation) extensions, the same video format
drama/<id>/index.js        drama extensions (live action series and telefilms), the same video format
western/<id>/index.js      western series, films and cartoons, the same video format
versioning.json            the list your app reads
docs/assets/               the Add to Boundless Reader, Boundless Player and Sumizuri buttons
docs/BUILD_WITH_AI.md      have an AI assistant build one for you
docs/EXTENSIONS.md         how an extension works
docs/TESTING.md            check an extension works
docs/test-extension.mjs    the test script
docs/OPENSPEC.md           the spec-driven way, with OpenSpec
openspec/                  specs describing how extensions work
AGENTS.md                  instructions for AI coding assistants
```

## Build one with AI

Open this repo in Claude Code, Cursor, Codex or any coding assistant and tell it which site you want. It picks up [AGENTS.md](AGENTS.md) and follows [docs/BUILD_WITH_AI.md](docs/BUILD_WITH_AI.md). Or paste that guide into a chat.

Prefer to review a written plan before any code is written? This repo works with [OpenSpec](https://github.com/Fission-AI/OpenSpec). Run `openspec init`, then propose a change for your site. See [docs/OPENSPEC.md](docs/OPENSPEC.md).

## Extensions

500 extensions right now. Ratings are Safe, Mature or Adult, and some extensions also rate each title on its own.

Each extension lives in the folder for what it offers: `comics`, `novels`, `mixed` for those that do both, or `anime`. The site still serves every one at `inkstone.web.app/<id>/index.js`, so the folders change nothing in the apps.

### Comics

| Extension | Site | Language | Rating | Version |
| --- | --- | --- | --- | --- |
| [1668Manga](comics/1668manga/index.js) | 1668manga.com | Thai | Mature | 1.0.0 |
| [1Manga.co](comics/onemangaco/index.js) | 1manga.co | English | Mature | 1.0.0 |
| [Akaza Scans](comics/akazascans/index.js) | akazascans.org | English | Safe | 1.1.0 |
| [Amanga Planet](comics/amangaplanet/index.js) | amangaplanet.com.tr | Turkish | Safe | 1.0.0 |
| [Amuy](comics/amuy/index.js) | apenasmaisumyaoi.com | Brazilian Portuguese | Adult | 1.1.0 |
| [Anikiga](comics/anikiga/index.js) | anikiga.com | Turkish | Safe | 1.1.0 |
| [Anime-Sama](comics/animesama/index.js) | anime-sama.to | French | Mature | 1.0.2 |
| [AnimeShinigami](comics/animeshinigami/index.js) | animeshinigami.com | Italian | Safe | 1.1.0 |
| [AnzManga](comics/anzmanga/index.js) | anzmanga25.com | Spanish | Mature | 1.0.0 |
| [ApollComics](comics/apollcomics/index.js) | apollcomics.es | Spanish | Mature | 1.1.0 |
| [Aqua Manga](comics/aquamanga/index.js) | aquamanga.io | English | Mature | 1.1.0 |
| [Arena Scans](comics/arenascans/index.js) | arenascan.com | English | Mature | 1.0.1 |
| [Arven Toons](comics/arventoons/index.js) | arventoons.com | English | Mature | 1.0.0 |
| [AsiaLotus](comics/asialotus/index.js) | asialotuss.com | Spanish | Mature | 1.1.0 |
| [Aster Scans](comics/asterscans/index.js) | asterscans.com | English | Safe | 1.1.0 |
| [AsuraScans](mixed/asurascans/index.js) | asurascans.com | English | Safe | 2.5.0 |
| [Athrea Scans](comics/athreascans/index.js) | athreascans.com | English | Adult | 1.1.0 |
| [Atsumaru](mixed/atsu/index.js) | atsu.moe | English | Mature | 1.1.0 |
| [Bega Translation](comics/begatranslation/index.js) | begatranslation.com | Spanish | Adult | 1.1.0 |
| [BL village](comics/blvillage/index.js) | blvillage.com | Japanese | Adult | 1.2.0 |
| [BloomScans](comics/bloomscans/index.js) | bloomscans.com | Spanish | Mature | 1.0.0 |
| [Blue Solo](comics/bluesolo/index.js) | bluesolo.org | French | Safe | 1.1.0 |
| [BokugenTranslation](comics/bokugentranslation/index.js) | bokugents.com | Spanish | Mature | 1.0.0 |
| [Boruto Explorer](comics/borutoexplorer/index.js) | leitor.borutoexplorer.com.br | Brazilian Portuguese | Safe | 1.1.0 |
| [Bun Manga](comics/bunmanga/index.js) | bunmanga.com | English | Safe | 1.1.0 |
| [ByMichiScan](comics/bymichiscan/index.js) | bymichiby.com | Spanish | Mature | 1.1.0 |
| [Café com Yaoi](comics/cafcomyaoi/index.js) | cafecomyaoi.com.br | Brazilian Portuguese | Mature | 1.1.0 |
| [Celestial Moon](comics/celestialmoon/index.js) | lecturacelestialmoon.site | Spanish | Mature | 1.0.0 |
| [CerberusSeries](comics/cerberusseries/index.js) | legionscans.com | Spanish | Mature | 1.1.0 |
| [Chikari](mixed/chikari/index.js) | chikari.moe | English | Adult | 4.4.3 |
| [CManga](comics/cmanga/index.js) | cmangavn.com | Vietnamese | Adult | 1.0.1 |
| [Cocomic](comics/cocomic/index.js) | cocomic.co | English | Adult | 1.0.3 |
| [ComicFury](comics/comicfury/index.js) | comicfury.com | English | Adult | 1.0.0 |
| [ComicLand](comics/comicland/index.js) | comicland.org | English | Adult | 1.0.0 |
| [comico.moe](comics/comicomoe/index.js) | comico.moe | English | Mature | 1.0.0 |
| [Comics18](comics/comics18/index.js) | comics18.org | Spanish | Adult | 1.0.0 |
| [D9 Comics (ES)](comics/d9comicses/index.js) | d9comics.com | Spanish | Safe | 1.0.0 |
| [Danke fürs Lesen](comics/danke/index.js) | danke.moe | English | Mature | 1.0.0 |
| [DarkRoom Fansub](comics/darkroomfansub/index.js) | lector-darkroomfansub.blogspot.com | Spanish | Mature | 1.0.0 |
| [DatGarScanlation](comics/datgarscanlation/index.js) | datgarscanlation.blogspot.com | Spanish | Mature | 1.0.0 |
| [Decadence Scans](comics/decadencescans/index.js) | reader.decadencescans.com | English | Adult | 1.1.0 |
| [DivaScans](comics/divascans/index.js) | divascans.org | English | Adult | 1.0.0 |
| [Doodmanga](comics/doodmanga/index.js) | doodmanga.com | Thai | Safe | 1.1.0 |
| [DoujinHentai](comics/doujinhentai/index.js) | doujinhentai.net | Spanish | Adult | 1.0.1 |
| [Dragon Translation](comics/dragontranslation/index.js) | dragontranslation.org | Spanish | Adult | 1.1.0 |
| [Drake Scans](comics/drakescans/index.js) | drakecomic.net | English | Mature | 1.0.0 |
| [Dynasty (Manhuako)](comics/dynasty/index.js) | manhuako.net | Spanish | Mature | 1.0.0 |
| [Dynasty Scans](comics/dynastyscans/index.js) | dynasty-scans.com | English | Mature | 1.0.0 |
| [El Vosque](comics/elvosque/index.js) | elvosque.es | Spanish | Safe | 1.0.0 |
| [Elf Toon](comics/elftoon/index.js) | elftoon.net | English | Mature | 1.0.0 |
| [EnchiladaScan](comics/enchiladascan/index.js) | enchiladascan.github.io | Spanish | Mature | 1.0.0 |
| [Eternal Mangas](comics/eternalmangas/index.js) | eternalmangas.org | Spanish | Adult | 1.0.3 |
| [Eva Scans](comics/evascans/index.js) | evascans.net | English | Adult | 1.1.0 |
| [EzManga](mixed/ezmanga/index.js) | ezmanga.org | English | Safe | 1.0.2 |
| [Flame Scans](comics/flamescans/index.js) | flamecomics.xyz | English | Safe | 1.0.0 |
| [Flash-Manga](comics/flashmanga/index.js) | flash-manga.net | Thai | Safe | 1.0.2 |
| [FMTEAM](comics/fmteam/index.js) | fmteam.fr | French | Safe | 1.1.0 |
| [FokaScans](comics/fokascans/index.js) | fokascans.pages.dev | Spanish | Safe | 1.0.0 |
| [Fropi](comics/fropi/index.js) | fropi.net | English | Mature | 1.0.0 |
| [Gaiatoon](comics/gaiatoon/index.js) | gaiatoon.com | Turkish | Mature | 1.2.0 |
| [GakaMangas](comics/gakamangas/index.js) | gakamangas.com | English | Safe | 1.1.0 |
| [Gcomics](comics/gcomics/index.js) | gcomics.online | Spanish | Safe | 1.0.0 |
| [GD Scans](comics/gdscans/index.js) | gdscans.com | English | Adult | 1.1.0 |
| [GhosToon](comics/ghostoon/index.js) | ghostoon.com | Turkish | Adult | 1.1.0 |
| [GlobalComix](comics/globalcomix/index.js) | globalcomix.com | English | Adult | 1.2.0 |
| [GodaComic](comics/godacomic/index.js) | manhuascans.org | English | Mature | 1.0.0 |
| [Grabber Zone](comics/grabberzone/index.js) | grabber.zone | English | Safe | 1.1.0 |
| [GTO The Great Site](comics/gtothegreatsite/index.js) | reader.gtothegreatsite.net | Italian | Mature | 1.1.0 |
| [Hachirumi Scans](comics/hachirumi/index.js) | hachirumi.com | English | Mature | 1.0.0 |
| [Hades no Fansub](comics/hadesnofansub/index.js) | lectorhades.latamtoon.com | Spanish | Adult | 1.1.0 |
| [HeavenManga](comics/heavenmanga/index.js) | heavenmanga.com | Spanish | Mature | 1.0.5 |
| [HentaiMode](comics/hentaimode/index.js) | hentaimode.com | Spanish | Adult | 1.1.0 |
| [Hijala Scans](comics/hijala/index.js) | en-hijala.com | English | Safe | 1.0.0 |
| [HiperDEX](comics/hiperdex/index.js) | hiperdex.tv | English | Adult | 1.0.1 |
| [HiveToons](comics/hivetoon/index.js) | hivetoons.org | English | Adult | 1.1.0 |
| [Hizo Manga](comics/hizomanga/index.js) | hizomanga.net | Arabic | Safe | 1.1.0 |
| [HManga](comics/hmanga/index.js) | hmanga.asia | Spanish | Adult | 1.0.0 |
| [Hot Cabaret Scan](comics/hotcabaretscan/index.js) | hotcabaretscan.com | Brazilian Portuguese | Mature | 1.1.0 |
| [House Of Otakus](comics/houseofotakus/index.js) | houseofotakusv2.xyz | Spanish | Safe | 1.0.1 |
| [Hunlight Comics](comics/hunlightcomics/index.js) | hunlightcomics.com | English | Safe | 1.1.0 |
| [Ikigai Mangas](comics/ikigaimangas/index.js) | ikigaimangas.com | Spanish | Adult | 1.1.0 |
| [InkStory](comics/inkstory/index.js) | inkstory.net | Russian | Mature | 1.1.1 |
| [InManga](comics/inmanga/index.js) | inmanga.com | Spanish | Safe | 1.1.1 |
| [Inu Manga](comics/inumanga/index.js) | inu-manga.net | Thai | Mature | 1.0.3 |
| [Inventario Oculto](comics/inventariooculto/index.js) | inventariooculto.com | Spanish | Adult | 1.1.0 |
| [JenTranslation](comics/jentranslation/index.js) | jentranslation11.blogspot.com | Spanish | Mature | 1.0.0 |
| [Jinmangas](comics/jinmangas/index.js) | mangafree.info | English | Adult | 1.1.0 |
| [JustManga](comics/justmanga/index.js) | justanime.to | English | Mature | 1.1.0 |
| [Kagane](comics/kagane/index.js) | kagane.org | English | Safe | 1.3.4 |
| [KaliScan.org](comics/kaliscanorg/index.js) | kaliscan.org | English | Adult | 1.1.0 |
| [Kami Sama Explorer](comics/kamisamaexplorer/index.js) | leitor.kamisama.com.br | Brazilian Portuguese | Safe | 1.2.0 |
| [Kayn Scans](comics/kaynscans/index.js) | kaynscans.com | English | Mature | 1.0.0 |
| [Kazoku Den](comics/kazokuden/index.js) | kazokuden.com | Spanish | Mature | 1.1.0 |
| [Keikomik](comics/keikomik/index.js) | keikomik.net | Indonesian | Adult | 1.0.0 |
| [Ken Scans](comics/kenscans/index.js) | kencomics.com | English | Mature | 1.2.0 |
| [Kingofshojo](comics/kingofshojo/index.js) | kingofshojo.com | English | Adult | 1.1.0 |
| [Kissmanga.in](comics/kissmangain/index.js) | kissmanga.in | English | Mature | 1.0.0 |
| [KlikManga](comics/klikmanga/index.js) | klikmanga.org | Indonesian | Safe | 1.2.0 |
| [Kmansin09](comics/kmansin09/index.js) | kmansin09.top | Japanese | Safe | 1.1.0 |
| [Kokkokutei Scan KT](comics/kokkokuteiscankt/index.js) | kokkokuteisukyankt.blogspot.com | Spanish | Mature | 1.0.0 |
| [KokoMangas](comics/kokomangas/index.js) | kokomangas.com | English | Adult | 1.2.0 |
| [Komikindo](comics/komikindo/index.js) | komikindo.ch | Indonesian | Adult | 1.1.0 |
| [Komiku](comics/komiku/index.js) | komiku.org | Indonesian | Adult | 1.1.0 |
| [Komiwa](comics/komiwa/index.js) | komiwa.net | Spanish | Mature | 1.1.0 |
| [Komix](comics/komix/index.js) | komix.to | English | Mature | 1.1.0 |
| [Koreli Scans](comics/koreliscans/index.js) | nabicix.com | Turkish | Safe | 1.0.3 |
| [KSGroupScans](comics/ksgroupscans/index.js) | ksgroupscans.com | English | Mature | 1.1.0 |
| [KuManga](comics/kumanga/index.js) | kumanga.com | Spanish | Adult | 1.0.1 |
| [KunManga](comics/kunmanga/index.js) | kunmanga.com | English | Adult | 1.1.1 |
| [KuraManga](comics/kuramanga/index.js) | kuramanga.com | English | Adult | 1.0.0 |
| [Kuro Manga](comics/kuromanga/index.js) | kuromanga.id | Indonesian | Mature | 1.0.0 |
| [Lagoon Scans](comics/lagoonscans/index.js) | lagoonscans.com | English | Safe | 1.1.0 |
| [League of Legends (ES)](comics/leagueoflegendses/index.js) | universe.leagueoflegends.com | Spanish | Safe | 1.0.0 |
| [Lector Asteria](comics/lectorasteria/index.js) | visor.chifa-tong.online | Spanish | Adult | 1.0.0 |
| [LectorJPG](comics/lectorjpg/index.js) | visorjpg.lat | Spanish | Mature | 1.0.0 |
| [Lectormanga](comics/lectormanga/index.js) | lector-mangas.lat | Spanish | Adult | 1.2.3 |
| [LectorTMO.vip](comics/lectortmovip/index.js) | lectortmo.vip | Spanish | Mature | 1.0.0 |
| [Leer Manhwas](comics/leermanhwas/index.js) | leermanhwas.com | Spanish | Adult | 1.0.2 |
| [LeerCapitulo](comics/leercapitulo/index.js) | leercapitulo.co | Spanish | Adult | 1.0.2 |
| [LeerMangaEsp](comics/leermangaesp/index.js) | mangalect.org | Spanish | Mature | 1.0.0 |
| [LelManga](comics/lelmanga/index.js) | lelmanga.com | French | Adult | 1.1.0 |
| [Lelscans](comics/lelscans/index.js) | lelscan.net | French | Safe | 1.1.2 |
| [lHentai](comics/lhentai/index.js) | lhentai.com | Spanish | Adult | 1.0.0 |
| [LHTranslation](comics/lhtranslation/index.js) | lhtranslation.net | English | Mature | 1.1.0 |
| [LupiTeam](comics/lupiteam/index.js) | lupiteam.net | Italian | Safe | 1.1.0 |
| [Luscious](comics/luscious/index.js) | luscious.net | Spanish | Adult | 1.1.0 |
| [Madara Scans](comics/madarascans/index.js) | madarascans.net | English | Mature | 1.1.0 |
| [Magus Manga](comics/magusmanga/index.js) | magustoon.org | English | Safe | 1.0.0 |
| [Manga Dass](comics/mangadass/index.js) | mangadass.com | English | Mature | 1.0.0 |
| [Manga Demon](comics/mangademon/index.js) | demonicscans.org | English | Mature | 1.0.1 |
| [Manga District](comics/mangadistrict/index.js) | mangadistrict.com | English | Adult | 1.0.0 |
| [Manga Eclipse](comics/mangaeclipse/index.js) | mangaeclipse.com | English | Mature | 1.1.0 |
| [Manga Livre.to](comics/mangalivreto/index.js) | mangalivre.to | Brazilian Portuguese | Mature | 1.1.0 |
| [Manga Trend](comics/mangatrend/index.js) | mangatrend.org | English | Safe | 1.2.0 |
| [Manga-Corporation](comics/mangacorporation/index.js) | manga-corporation.com | French | Safe | 1.1.0 |
| [Manga-Scantrad](comics/mangascantrad/index.js) | manga-scantrad.io | French | Adult | 1.1.0 |
| [Mangabat](comics/mangabats/index.js) | mangabats.com | English | Adult | 1.0.0 |
| [MangaBerri](comics/mangaberri/index.js) | mangaberri.com | English | Mature | 1.0.0 |
| [MangaBuddy](comics/mangabuddy/index.js) | mangabuddy1.co.uk | English | Adult | 1.4.1 |
| [MangaCK](comics/mangack/index.js) | mangack.com | English | Mature | 1.1.0 |
| [MangaDE](comics/mangade/index.js) | mangade.io | English | Mature | 1.0.0 |
| [MangaDex](comics/mangadex/index.js) | mangadex.org | English | Safe | 1.5.0 |
| [MangaDNA](comics/mangadna/index.js) | mangadna.com | English | Mature | 1.0.0 |
| [MangaDot](comics/mangadot/index.js) | mangadot.net | English | Mature | 1.1.0 |
| [MangaFire](comics/mangafire/index.js) | mangafire.to | English | Mature | 1.6.0 |
| [MangaFox](comics/mangafox/index.js) | fanfox.net | English | Adult | 1.0.0 |
| [MangaFox.fun](comics/mangafoxfun/index.js) | mangafox.fun | English | Mature | 1.0.0 |
| [MangaFreak](comics/mangafreak/index.js) | mangafreak.me | English | Adult | 1.0.1 |
| [MangaGo](comics/mangago/index.js) | mangago.me | English | Adult | 1.1.1 |
| [MangaHere](comics/mangahere/index.js) | mangahere.cc | English | Adult | 1.1.2 |
| [MangaHere.onl](comics/mangahereonl/index.js) | mangahere.onl | English | Mature | 1.0.0 |
| [MangaHot](comics/mangahot/index.js) | mangahot.org | English | Adult | 1.0.0 |
| [MangaHub](comics/mangahub/index.js) | mangahub.io | English | Adult | 1.0.1 |
| [MangaIsekaiThai](comics/mangaisekaithai/index.js) | mangaisekaithai.net | Thai | Safe | 1.1.0 |
| [MangaK](comics/mangak/index.js) | mangak.io | English | Mature | 1.0.0 |
| [Mangakakalot](comics/mangakakalot/index.js) | mangagoku.com | English | Adult | 1.3.1 |
| [Mangakakalot.fun](comics/mangakakalotfun/index.js) | mangakakalot.fun | English | Mature | 1.0.0 |
| [MangaKatana](comics/mangakatana/index.js) | mangakatana.com | English | Adult | 1.1.3 |
| [MangaKimi](comics/mangakimi/index.js) | mangakimi.com | Thai | Mature | 1.1.0 |
| [Mangalink](comics/mangalink/index.js) | linkmanga.com | English | Mature | 1.0.0 |
| [MangaMikan](comics/mangamikan/index.js) | mangamikan.com | English | Mature | 1.0.0 |
| [MangaMukai](comics/mangamukai/index.js) | mangamukai.com | Spanish | Mature | 1.0.0 |
| [MangaNel](comics/manganel/index.js) | manganel.me | English | Mature | 1.0.0 |
| [MangaOni](comics/mangaoni/index.js) | manga-oni.com | Spanish | Mature | 1.0.0 |
| [MangaOnline.fun](comics/mangaonlinefun/index.js) | mangaonline.fun | English | Mature | 1.0.0 |
| [MangaOwl](comics/mangaowl/index.js) | mangaowl.io | English | Adult | 1.0.1 |
| [MangaPanda.onl](comics/mangapandaonl/index.js) | mangapanda.onl | English | Mature | 1.0.0 |
| [Mangapill](comics/mangapill/index.js) | mangapill.com | English | Adult | 1.0.0 |
| [MangaPlaza](comics/mangaplaza/index.js) | mangaplaza.com | English | Adult | 1.1.1 |
| [MangaRead](comics/mangaread/index.js) | mangaread.org | English | Adult | 1.1.0 |
| [MangaReader.site](comics/mangareadersite/index.js) | mangareader.site | English | Mature | 1.0.0 |
| [Mangas.in](comics/mangasin/index.js) | m440.in | Spanish | Adult | 1.0.1 |
| [Mangasushi](comics/mangasushi/index.js) | mangasushi.org | English | Adult | 1.1.0 |
| [MangaToday](comics/mangatoday/index.js) | mangatoday.fun | English | Mature | 1.0.0 |
| [MangaToon](comics/mangatoon/index.js) | mangatoon.mobi | English | Mature | 1.3.0 |
| [MangaTown](comics/mangatown/index.js) | mangatown.com | English | Adult | 1.2.0 |
| [MangaTV](comics/mangatv/index.js) | mangatv.net | Spanish | Adult | 1.0.1 |
| [MangaWOW](comics/mangawow/index.js) | mangawow.org | Turkish | Mature | 1.1.0 |
| [MangaYi](comics/mangayi/index.js) | mangayi.com | English | Mature | 1.0.0 |
| [MangoLibreria](comics/mangolibreria/index.js) | lectorfenix.com | Spanish | Adult | 1.1.1 |
| [Manhua Plus (.com)](comics/manhuapluscom/index.js) | manhuaplus.com | English | Mature | 1.1.0 |
| [ManhuaBuddy](comics/manhuabuddy/index.js) | manhuabuddy.com | English | Mature | 1.0.0 |
| [ManhuaBug](comics/manhuabug/index.js) | manhuabug.com | Thai | Safe | 1.1.0 |
| [ManhuaFast](comics/manhuafast/index.js) | manhuafast.net | English | Mature | 1.0.1 |
| [Manhuagui](comics/manhuagui/index.js) | m.manhuagui.com | Chinese | Adult | 1.1.0 |
| [ManhuaHot](comics/manhuahot/index.js) | manhuahot.com | English | Mature | 1.1.0 |
| [Manhuanext](comics/manhuanext/index.js) | manhuanext.com | English | Safe | 1.1.0 |
| [Manhuaplus](comics/manhuaplus/index.js) | manhuaplus.org | English | Safe | 1.0.0 |
| [ManhuaThai](comics/manhuathai/index.js) | manhuathai.com | Thai | Safe | 1.1.0 |
| [Manhuaus](comics/manhuaus/index.js) | manhuaus.club | English | Mature | 1.0.0 |
| [ManhuaVN](comics/manhuavn/index.js) | manhuavn.top | Vietnamese | Adult | 1.2.1 |
| [Manhwa Latino](comics/manhwalatino/index.js) | manhwa-latino.com | Spanish | Adult | 1.0.0 |
| [Manhwa Reads](comics/manhwareads/index.js) | manhwareads.com | English | Mature | 1.0.1 |
| [Manhwa18](comics/manhwa18/index.js) | manhwa18.cc | English | Adult | 1.0.2 |
| [ManhwaBreakup](comics/manhwabreakup/index.js) | manhwabreakup.com | Thai | Safe | 1.1.0 |
| [ManhwaBuddy](comics/manhwabuddy/index.js) | manhwabuddy.com | English | Adult | 1.0.0 |
| [ManhwaClan](comics/manhwaclan/index.js) | manhwaclan.com | English | Adult | 1.0.1 |
| [Manhwaddict](comics/manhwaddict/index.js) | manhwaddict.com | English | Adult | 1.1.0 |
| [ManhwaGalaxy](comics/manhwagalaxy/index.js) | manhwagalaxy.com | English | Adult | 1.1.0 |
| [ManhwaHQ](comics/manhwahq/index.js) | manhwahq.com | English | Adult | 1.2.0 |
| [ManhwaHub.to](comics/manhwahub/index.js) | manhwahub.to | English | Adult | 1.0.0 |
| [ManhwaOnline](comics/manhwaonline/index.js) | manhwaonline.org | English | Mature | 1.0.0 |
| [ManhwaShot](comics/manhwashot/index.js) | manhwashot.lat | Spanish | Mature | 1.1.0 |
| [Manhwato](comics/manhwato/index.js) | manhwato.com | English | Mature | 1.0.0 |
| [ManhwaTop](comics/manhwatop/index.js) | manhwatop.com | English | Adult | 1.1.0 |
| [ManhwaWeb](comics/manhwaweb/index.js) | manhwaweb.com | Spanish | Adult | 1.0.3 |
| [Marmota](comics/marmota/index.js) | marmota.me | Spanish | Safe | 1.1.0 |
| [MegaBanana](comics/megabanana/index.js) | megabanana.mx | Spanish | Mature | 1.0.0 |
| [Menudo-Fansub](comics/menudofansub/index.js) | menudo-fansub.com | Spanish | Safe | 1.1.0 |
| [MGeko](comics/mgeko/index.js) | mgeko.cc | English | Safe | 1.0.0 |
| [Mgread.io](comics/mangayy/index.js) | mgread.io | English | Mature | 2.0.0 |
| [MHScans](comics/mhscans/index.js) | mhscans.com | Spanish | Safe | 1.1.0 |
| [Miau Scan](comics/miauscan/index.js) | leer.lectovela.com | Spanish | Mature | 1.1.0 |
| [Mist Scans](comics/mistscans/index.js) | mistscans.to | English | Mature | 1.0.0 |
| [MKissa Manga](comics/mkissamanga/index.js) | mkissa.to | English | Mature | 1.1.0 |
| [Monopoly Scan](comics/monopolyscan/index.js) | monopolymanhua.com | Spanish | Safe | 1.1.0 |
| [MundoManhwa](comics/mundomanhwa/index.js) | mundomanhwa.com | Spanish | Adult | 1.1.0 |
| [NamiComi](comics/namicomi/index.js) | namicomi.com | Spanish | Mature | 1.1.0 |
| [NanaseProject (LMTO)](comics/nanaseproject/index.js) | nanaseproject.com | Spanish | Mature | 1.0.0 |
| [Natomanga](comics/natomanga/index.js) | saiyanmanga.com | English | Adult | 1.3.1 |
| [Naver Webtoon](comics/navercomic/index.js) | comic.naver.com | Korean | Mature | 1.2.0 |
| [Nebulosa Scan](comics/nebulosascan/index.js) | nebulosascan.com | Brazilian Portuguese | Mature | 1.1.0 |
| [NekoScans](comics/nekoscans/index.js) | nekoproject.org | Spanish | Safe | 1.0.0 |
| [NetTruyen](comics/nettruyen/index.js) | nettruyenviet10.com | Vietnamese | Adult | 1.0.3 |
| [Ngomik](comics/ngomik/index.js) | 02.ngomik.cc | Indonesian | Safe | 1.0.1 |
| [NiAdd](comics/niadd/index.js) | es.niadd.com | Spanish | Mature | 1.0.0 |
| [Ninja Scan](comics/ninjascan/index.js) | ninjacomics.xyz | Brazilian Portuguese | Safe | 1.1.0 |
| [NirvanaManga](comics/nirvanamanga/index.js) | nirvanamanga.com | Turkish | Adult | 1.0.1 |
| [Nocturne Summer](comics/nocturnesummer/index.js) | nocfsb.com | Portuguese | Mature | 1.0.1 |
| [Nora no Fansub](comics/noranofansub/index.js) | noranofansub.com | Spanish | Safe | 1.0.0 |
| [Novelas Chafas](comics/novelaschafas/index.js) | novelasmaschafas.blogspot.com | Spanish | Mature | 1.0.0 |
| [Nyx Scans](comics/nyxscans/index.js) | nyxscans.com | English | Safe | 1.0.1 |
| [Olympus Scanlation](comics/olympusscans/index.js) | olympusbiblioteca.com | Spanish | Adult | 1.1.0 |
| [OmniscientScan](comics/omniscientscan/index.js) | omniscan.site | Spanish | Safe | 1.0.0 |
| [OneManga.info](comics/onemangainfo/index.js) | onemanga.info | English | Mature | 1.0.0 |
| [Orion Scans](comics/orionscans/index.js) | orion-scans.com | English | Safe | 1.0.0 |
| [OriYami](comics/oriyami/index.js) | oriyami.com | English | Mature | 1.1.0 |
| [Phoenix Scans](comics/phoenixscans/index.js) | phoenixscans.com | Italian | Mature | 1.1.0 |
| [Platinum Lily Scan](comics/platinumlilyscan/index.js) | platinumlilyscan.com | Spanish | Mature | 1.0.0 |
| [Project Suki](comics/projectsuki/index.js) | projectsuki.com | English | Mature | 1.2.0 |
| [Pzykosis666HFansub](comics/pzykosis666hfansub/index.js) | lector.pzykosis666hfansub.com | Spanish | Adult | 1.0.0 |
| [Qi Manga](mixed/qimanga/index.js) | qimanga.com | English | Safe | 1.1.2 |
| [Rackus](comics/rackus/index.js) | rackusreads.com | English | Safe | 1.1.0 |
| [Ragnarok Scanlation](comics/ragnarokscanlation/index.js) | ragnarokscanlation.org | Spanish | Safe | 1.1.0 |
| [RagnaScans](comics/ragnascans/index.js) | lector.ragnascan.xyz | Spanish | Mature | 1.0.0 |
| [Rakuen Translations](comics/rakuentranslations/index.js) | rakuentranslations.com | Spanish | Mature | 1.1.0 |
| [Ranoa](comics/ranoa/index.js) | ranoa.lat | Spanish | Safe | 1.0.0 |
| [Raven Scans](comics/ravenscans/index.js) | ravenscans.org | English | Adult | 1.0.2 |
| [RavenManga](comics/ravenmanga/index.js) | raventard.xyz | Spanish | Mature | 1.1.0 |
| [Rawkuma](comics/rawkuma/index.js) | rawkuma.net | Japanese | Adult | 1.1.0 |
| [ReadManga.cc](comics/readmangacc/index.js) | readmanga.cc | English | Mature | 1.0.0 |
| [ReManga](comics/remanga/index.js) | remanga.org | Russian | Adult | 1.2.2 |
| [Renascans](comics/renascans/index.js) | renascans.net | English | Safe | 1.2.0 |
| [RichtoScan](comics/richtoscan/index.js) | r1.richtoon.top | Spanish | Safe | 1.1.0 |
| [Rinko Comics](comics/rinkocomics/index.js) | rinkocomics.com | English | Mature | 1.0.0 |
| [Ritto](comics/ritto/index.js) | ritto.cc | Spanish | Mature | 1.1.0 |
| [RokariComics](comics/rokaricomics/index.js) | rokaricomics.com | English | Adult | 1.1.0 |
| [Rolia Scan](comics/roliascan/index.js) | roliascan.com | English | Mature | 1.0.0 |
| [Rùa Hấp Chanh Dây](comics/rahpchanhdy/index.js) | ruahapchanhday2.com | Vietnamese | Adult | 1.1.0 |
| [Rüya Manga](comics/ryamanga/index.js) | ruyamanga2.com | Turkish | Safe | 1.1.0 |
| [S2Manga](comics/s2manga/index.js) | s2read.com | English | Adult | 1.0.3 |
| [Sana Scans](comics/sanascans/index.js) | sanascans.com | English | Safe | 1.0.0 |
| [SayComic (ES)](comics/saycomices/index.js) | saycomic.com | Spanish | Mature | 1.0.0 |
| [Scan-VF](comics/scanvf/index.js) | scan-vf.net | French | Safe | 1.0.0 |
| [Scythe Scans](comics/scythescans/index.js) | scythescans.com | English | Safe | 1.1.0 |
| [Seinagi](comics/seinagi/index.js) | online.seinagi.org.es | Spanish | Mature | 1.0.0 |
| [Seraphic Deviltry](comics/seraphicdeviltry/index.js) | spanish.seraphic-deviltry.com | Spanish | Adult | 1.1.0 |
| [Shadow Manga](comics/shadowmanga/index.js) | shademanga.com | Spanish | Mature | 1.0.2 |
| [Shonen Semanal](comics/shonensemanal/index.js) | mangas.shonensemanal.cc | Spanish | Safe | 1.0.0 |
| [SilentQuill](comics/silentquill/index.js) | silentquill.net | English | Mature | 1.0.0 |
| [SingManga](comics/singmanga/index.js) | sing-manga.com | Thai | Safe | 1.0.1 |
| [SkyMangas](comics/skymangas/index.js) | skymangas.com | Spanish | Mature | 1.0.0 |
| [Slow Manga](comics/slowmanga/index.js) | slow-manga.net | Thai | Mature | 1.1.0 |
| [Speed Manga](comics/speedmanga/index.js) | speed-manga.com | Thai | Mature | 1.0.1 |
| [SpnManga](comics/spnmanga/index.js) | spnmanga.com | Spanish | Mature | 1.0.0 |
| [SubManhwa](comics/submanhwa/index.js) | submanhwa.com | Spanish | Adult | 1.1.0 |
| [SwordMangas](comics/swordmangas/index.js) | swordmangas.com | Spanish | Mature | 1.0.0 |
| [Tanuki-Manga](comics/tanukimanga/index.js) | tanuki-manga.net | Thai | Mature | 1.1.0 |
| [Tapas](comics/tapas/index.js) | tapas.io | English | Mature | 1.2.0 |
| [Tarot Scans](comics/tarotscans/index.js) | tarotscans.com | Turkish | Adult | 1.0.2 |
| [TaurusFansub](comics/taurusfansub/index.js) | lectortaurus.com | Spanish | Mature | 1.1.0 |
| [TCB Scans](comics/tcbscans/index.js) | tcbonepiecechapters.com | English | Safe | 1.0.0 |
| [ThaiManga](comics/thaimanga/index.js) | thaimanga.net | Thai | Mature | 1.0.1 |
| [Thunder Scans](mixed/thunderscans/index.js) | en-thunderscans.com | English | Mature | 1.2.0 |
| [Tilki Scans](comics/tilkiscans/index.js) | tilkiscans.com | Turkish | Mature | 1.2.0 |
| [Timeless Toons](comics/timelesstoons/index.js) | timelesstoons.net | English | Mature | 1.0.0 |
| [TmoManhwa](comics/tmomanhwa/index.js) | tmomanhwa.com | Spanish | Adult | 1.1.1 |
| [TonizuToon](comics/tonizutoon/index.js) | tonizu.top | Turkish | Safe | 1.1.0 |
| [ToonGod](comics/toongod/index.js) | toongod.org | English | Adult | 1.2.0 |
| [ToonGrab](comics/toongrab/index.js) | toongrab.com | English | Safe | 1.1.0 |
| [Toonily](comics/toonily/index.js) | toonily.com | English | Adult | 1.4.0 |
| [Toonizy](comics/toonizy/index.js) | toonizy.com | English | Safe | 1.1.0 |
| [TOONTOP](comics/toontop/index.js) | toontop.io | English | Mature | 1.0.0 |
| [ToonVerse](comics/toonverse/index.js) | toonverse.net | English | Mature | 1.0.0 |
| [TopComicPorno](comics/topcomicporno/index.js) | topcomicporno.com | Spanish | Adult | 1.0.0 |
| [TopManhua](comics/topmanhua/index.js) | manhuatop.org | English | Mature | 1.0.0 |
| [Tortuga Ceviri](comics/tortugaceviri/index.js) | tortugaceviri.com | Turkish | Safe | 1.2.0 |
| [Traducciones Moonlight](comics/traduccionesmoonlight/index.js) | traduccionesmoonlight.com | Spanish | Adult | 1.0.0 |
| [Tritinia Scans](comics/tritinia/index.js) | tritinia.org | English | Mature | 1.1.0 |
| [TruyenQQ](comics/truyenqq/index.js) | truyenqqko.com | Vietnamese | Safe | 1.0.1 |
| [TruyenTuoiTho](comics/truyentuoitho/index.js) | truyentuoitho.com | Vietnamese | Safe | 1.1.0 |
| [Tsundoku Traduções](comics/tsundokutradues/index.js) | tsundoku.com.br | Brazilian Portuguese | Adult | 1.1.0 |
| [Türkçe Manga Oku](comics/trkemangaoku/index.js) | trmangaoku.com | Turkish | Safe | 1.1.0 |
| [Turkmanga](comics/turkmanga/index.js) | turkmanga.org | Turkish | Adult | 1.0.1 |
| [TuttoAnimeManga](comics/tuttoanimemanga/index.js) | tuttoanimemanga.net | Italian | Mature | 1.1.0 |
| [Uchuujin Projects](comics/uchuujinprojects/index.js) | uchuujinmangas.com | Spanish | Mature | 1.0.3 |
| [UnderTranslations](comics/undertranslations/index.js) | undertranslations.com | Spanish | Mature | 1.1.0 |
| [Valir Scans](comics/valirscans/index.js) | valirscans.org | English | Mature | 1.0.0 |
| [Violet Scans](comics/violetscans/index.js) | violetmanga.com | English | Safe | 1.1.0 |
| [VIZ Manga](comics/viz/index.js) | viz.com | English | Mature | 1.1.0 |
| [Vortex Scans](comics/vortexscans/index.js) | vortexscans.org | English | Safe | 1.0.0 |
| [VyManga](comics/vymanga/index.js) | mangavyvy.com | English | Mature | 1.0.0 |
| [WaManga](comics/wamanga/index.js) | wamanga.ru | Russian | Adult | 1.3.0 |
| [Webnex](comics/webnex/index.js) | webnex.cc | English | Mature | 1.0.0 |
| [WEBTOON](comics/webtoons/index.js) | webtoons.com | English | Safe | 1.3.0 |
| [Webtoon Hatti](comics/webtoonhatti/index.js) | webtoonhatti.club | Turkish | Safe | 1.1.0 |
| [WebtoonClub](comics/webtoonclub/index.js) | webtoonclub.com | English | Mature | 1.0.0 |
| [Webtooni](comics/webtooni/index.js) | webtooni.net | English | Adult | 1.0.0 |
| [WebtoonScan](comics/webtoonscan/index.js) | webtoonscan.org | English | Adult | 1.0.0 |
| [Weeb Central](comics/weebcentral/index.js) | weebcentral.com | English | Adult | 1.0.0 |
| [Weloma](comics/weloma/index.js) | weloma.art | Japanese | Mature | 1.0.0 |
| [XComic](comics/xcomic/index.js) | xcomic.me | English | Mature | 1.0.0 |
| [xkcd (ES)](comics/xkcdes/index.js) | es.xkcd.com | Spanish | Safe | 1.0.0 |
| [XToonHub](comics/xtoonhub/index.js) | xtoonhub1.com | English | Mature | 1.0.0 |
| [YakshaComics](comics/yakshacomics/index.js) | yakshacomics.com | English | Safe | 1.2.0 |
| [Yuri on Air](comics/yurionair/index.js) | yurionair.top | Brazilian Portuguese | Safe | 1.1.0 |
| [Yuri-Online](comics/yurionline/index.js) | yuri-online.com | Spanish | Safe | 1.1.0 |
| [Yurimanga](comics/yurimanga/index.js) | yurimanga.net | English | Adult | 1.1.1 |
| [Zenith Scans](comics/zenithscans/index.js) | zenithscans.com | Turkish | Safe | 1.0.0 |
| [Zinmanga](comics/zinmanga/index.js) | zinmanga.net | English | Safe | 1.0.1 |
| [ZonaTMO.org](comics/zonatmoorg/index.js) | zonatmo.org | Spanish | Adult | 1.0.1 |
| [مانجا العاشق](comics/3asq/index.js) | 3asq.online | Arabic | Mature | 1.1.0 |
| [مانجا ليك](comics/mangalik/index.js) | mangalik.net | Arabic | Safe | 1.1.0 |

### Novels

| Extension | Site | Language | Rating | Version |
| --- | --- | --- | --- | --- |
| [17K Novel Network](novels/17k/index.js) | 17k.com | Chinese | Mature | 1.3.1 |
| [AbertoVerse](novels/abertoverse/index.js) | abertoverse.com | English | Safe | 1.1.0 |
| [AsuraScans](mixed/asurascans/index.js) | asurascans.com | English | Safe | 2.5.0 |
| [Atsumaru](mixed/atsu/index.js) | atsu.moe | English | Mature | 1.1.0 |
| [Baka-Tsuki](novels/bakatsuki/index.js) | baka-tsuki.org | English | Mature | 1.0.0 |
| [BookFrom](novels/bookfrom/index.js) | bookfrom.net | English | Mature | 1.1.0 |
| [Chikari](mixed/chikari/index.js) | chikari.moe | English | Adult | 4.4.3 |
| [Dreame](novels/dreame/index.js) | dreame.com | English | Adult | 1.3.0 |
| [Elejandría](novels/elejandria/index.js) | elejandria.com | Spanish | Mature | 1.1.0 |
| [Exnovels](novels/exnovels/index.js) | exnovels.com | English | Safe | 1.0.1 |
| [EzManga](mixed/ezmanga/index.js) | ezmanga.org | English | Safe | 1.0.2 |
| [FreeWebNovel](novels/freewebnovel/index.js) | freewebnovel.com | English | Adult | 1.2.2 |
| [GoodNovel](novels/goodnovel/index.js) | goodnovel.com | English | Adult | 1.2.1 |
| [JabraScan](novels/jabrascan/index.js) | jabrascan.net | Spanish | Mature | 1.0.0 |
| [JJWXC](novels/jjwxc/index.js) | jjwxc.net | Chinese | Mature | 1.3.0 |
| [KnoxT](novels/knoxt/index.js) | knoxt.space | English | Mature | 1.1.0 |
| [Lectulandia](novels/lectulandia/index.js) | ww3.lectulandia.co | Spanish | Mature | 1.1.0 |
| [LibRead](novels/libread/index.js) | libread.com | English | Adult | 1.2.0 |
| [LightNovel.to](novels/lightnovelto/index.js) | lightnovel.to | English | Mature | 1.1.0 |
| [LNMTL](novels/lnmtl/index.js) | lnmtl.com | English | Mature | 1.0.1 |
| [Memory of the World](novels/memoryoftheworld/index.js) | library.memoryoftheworld.org | English | Mature | 1.0.0 |
| [MoboReader](novels/moboreader/index.js) | moboreader.com | English | Adult | 1.2.0 |
| [Novel Archive](novels/novelarchive/index.js) | novelarchive.st | English | Mature | 1.1.0 |
| [Novela en Español](novels/novelaenespanol/index.js) | novelaenespanol.com | Spanish | Mature | 1.1.0 |
| [NovelasLigeras](novels/novelasligeras/index.js) | novelasligeras.net | Spanish | Adult | 1.1.0 |
| [NovelBuddy](novels/novelbuddy/index.js) | novelbuddy.me | English | Adult | 1.2.0 |
| [NovelCool](novels/novelcool/index.js) | novelcool.com | English | Mature | 1.0.0 |
| [NovelFire](novels/novelfire/index.js) | novelfire.net | English | Adult | 2.6.0 |
| [NovelFull](novels/novelfull/index.js) | novelfull.net | English | Adult | 1.1.2 |
| [NovelHi](novels/novelhi/index.js) | novelhi.com | English | Mature | 1.0.0 |
| [NovelPing](novels/novelping/index.js) | novelping.com | English | Mature | 1.1.0 |
| [NovelsTime](novels/novelstime/index.js) | novelstime.com | English | Mature | 1.0.0 |
| [NovelUpdates](novels/novelupdates/index.js) | novelupdates.com | English | Mature | 1.0.0 |
| [Novgo](novels/novgo/index.js) | novgo.net | English | Mature | 1.0.1 |
| [Qi Manga](mixed/qimanga/index.js) | qimanga.com | English | Safe | 1.1.2 |
| [Qidian](novels/qidian/index.js) | qidian.com | Chinese | Safe | 1.3.0 |
| [Ranobes](novels/ranobes/index.js) | ranobes.top | English | Adult | 1.2.1 |
| [ReadAnyBook](novels/readanybook/index.js) | readanybook.com | English | Mature | 1.1.0 |
| [ReadNovelFull](novels/readnovelfull/index.js) | readnovelfull.com | English | Adult | 1.2.0 |
| [ReadWN](novels/readwn/index.js) | wuxiabox.com | English | Adult | 1.2.2 |
| [Royal Road](novels/royalroad/index.js) | royalroad.com | English | Safe | 1.1.0 |
| [ScribbleHub](novels/scribblehub/index.js) | scribblehub.com | English | Adult | 1.0.2 |
| [ScrollersPub](novels/scrollerspub/index.js) | scrollerspub.com | English | Mature | 1.0.0 |
| [Sleepy Translations](novels/sleepytranslations/index.js) | sleepytranslations.com | English | Adult | 1.1.0 |
| [Thunder Scans](mixed/thunderscans/index.js) | en-thunderscans.com | English | Mature | 1.2.0 |
| [Traducciones Isekai](novels/traduccionesisekai/index.js) | traduccionesisekai.blogspot.com | Spanish | Mature | 1.3.0 |
| [Traducciones Moonlight Novelas](novels/traduccionesmoonlightnovelas/index.js) | traduccionesmoonlight.com | Spanish | Adult | 1.0.0 |
| [Wattpad](novels/wattpad/index.js) | wattpad.com | English | Adult | 1.3.0 |
| [Webfic](novels/webfic/index.js) | webfic.com | English | Adult | 1.3.1 |
| [Webnovel](novels/webnovel/index.js) | webnovel.com | English | Adult | 1.5.0 |
| [Wikisource (Español)](novels/wikisourcees/index.js) | es.wikisource.org | Spanish | Safe | 1.0.3 |
| [WoopRead](novels/woopread/index.js) | woopread.com | English | Mature | 1.1.0 |
| [Wuxia Dreams](novels/wuxiadreams/index.js) | wuxiadreams.com | English | Mature | 1.0.0 |
| [WuxiaClick](novels/wuxiaclick/index.js) | wuxia.click | English | Mature | 1.0.0 |
| [Wuxiaworld](novels/wuxiaworld/index.js) | wuxiaworld.com | English | Mature | 1.2.0 |
| [WuxiaWorld.site](novels/wuxiaworldsite/index.js) | wuxiaworld.site | English | Adult | 1.2.0 |
| [Xnovel](novels/xnovel/index.js) | xnovel.me | English | Mature | 1.0.0 |

### Anime

Video extensions use `medium: "anime"` and a `getVideos` method. Sumizuri plays them. Boundless skips them for now.

| Extension | Site | Language | Rating | Version |
| --- | --- | --- | --- | --- |
| [9ime](anime/nineime/index.js) | 9ime.live | English | Mature | 1.1.0 |
| [Anidap](anime/anidap/index.js) | anidap.lol | English | Mature | 1.1.0 |
| [AniHQ](anime/anihq/index.js) | anihq.cc | English | Mature | 1.0.1 |
| [Anikoto](anime/anikoto/index.js) | anikototv.bz | English | Mature | 1.0.12 |
| [AniLight](anime/anilight/index.js) | anilight.live | English | Mature | 1.1.0 |
| [AnimeAV1](anime/animeav1/index.js) | animeav1.com | Spanish | Mature | 1.1.1 |
| [AnimeDUB](anime/animedub/index.js) | animedub.app | English | Mature | 1.1.0 |
| [AnimeGG](anime/animegg/index.js) | animegg.org | English | Mature | 1.0.8 |
| [AnimeHeaven](anime/animeheaven/index.js) | animeheaven.me | English | Mature | 1.0.8 |
| [AnimeJL](anime/animejl/index.js) | anime-jl.net | Spanish | Adult | 1.0.18 |
| [AnimeLatinoHD](anime/animelatinohd/index.js) | animelatinohd.com | Spanish | Mature | 1.1.1 |
| [AnimeMovil](anime/animemovil/index.js) | tvanime.tv | Spanish | Adult | 1.0.6 |
| [Animenix](anime/animenix/index.js) | animenix.com | Spanish | Mature | 1.0.0 |
| [AnimeOnline.Ninja](anime/animeonlineninja/index.js) | veranime.ninja | Spanish | Mature | 1.0.11 |
| [AnimeParadise](anime/animeparadise/index.js) | animeparadise.moe | English | Mature | 1.1.0 |
| [AnimeSuge](anime/animesuge/index.js) | animesuge.cz | English | Mature | 1.0.1 |
| [animeTVplus](anime/animetvplus/index.js) | animetvplus.xyz | English | Mature | 1.1.0 |
| [Anistream](anime/anistream/index.js) | anistream.one | English | Mature | 1.1.0 |
| [AniWorld](anime/aniworld/index.js) | aniworld.to | German | Mature | 2.0.0 |
| [AniXo](anime/anixo/index.js) | anixo.live | English | Mature | 1.2.0 |
| [AniZone](anime/anizone/index.js) | anizone.to | English | Mature | 1.1.1 |
| [Beatz Anime](anime/beatzanime/index.js) | beatz-anime.net | Spanish | Mature | 1.0.3 |
| [HentaiLA](anime/hentaila/index.js) | hentaila.com | Spanish | Adult | 1.0.10 |
| [HiAnimes](anime/hianimesse/index.js) | hianimes.se | English | Mature | 1.0.0 |
| [Itasha](anime/itasha/index.js) | itasha.live | English | Mature | 1.1.0 |
| [Japanese Animated Film Classics](anime/jpclassics/index.js) | animation.filmarchives.jp | English | Safe | 1.0.0 |
| [JKAnime](anime/jkanime/index.js) | jkanime.net | Spanish | Mature | 1.0.8 |
| [Just4Anime](anime/just4anime/index.js) | just4anime.live | English | Mature | 1.1.0 |
| [JustAnime](anime/justanime/index.js) | justanime.to | English | Mature | 1.1.0 |
| [Katanime](anime/katanime/index.js) | katanime.net | Spanish | Mature | 1.0.11 |
| [Kawaii Anime](anime/kawaiianime/index.js) | kawaiianime.cc | English | Mature | 1.1.0 |
| [KickAssAnime](anime/kickassanime/index.js) | kaa.lt | English | Mature | 1.2.0 |
| [Kuroko](anime/kuroko/index.js) | kuroko.cc | English | Mature | 1.1.0 |
| [Latanime](anime/latanime/index.js) | latanime.org | Spanish | Mature | 1.1.1 |
| [Miruro](anime/miruro/index.js) | miruro.cx | English | Mature | 1.1.0 |
| [MKissa](anime/mkissa/index.js) | mkissa.to | English | Mature | 1.2.0 |
| [MMani](anime/mmani/index.js) | mmani.com | English | Mature | 1.1.0 |
| [MonosChinos](anime/monoschinos/index.js) | monoschinos.st | Spanish | Mature | 1.0.10 |
| [Nekomiru](anime/nekomiru/index.js) | nekomiru.com | English | Mature | 1.0.3 |
| [SerienStream](anime/serienstream/index.js) | serienstream.to | German | Mature | 1.0.4 |
| [TioAnime](anime/tioanime/index.js) | tioanime.com | Spanish | Mature | 1.0.11 |
| [UniqueStream](anime/uniquestream/index.js) | anime.uniquestream.net | English | Mature | 1.4.0 |
| [VerAnime](anime/veranime/index.js) | verani.me | Spanish | Mature | 1.1.1 |
| [VerAnimes](anime/veranimes/index.js) | wwv.veranimes.net | Spanish | Mature | 1.0.14 |
| [Watch Anime World](anime/watchanimeworld/index.js) | watchanimeworld.one | Hindi | Mature | 1.2.0 |
| [Xanime](anime/xanime/index.js) | xanime.me | English | Mature | 1.1.0 |
| [Zenkai](anime/zenkai/index.js) | zenkai.to | English | Mature | 1.0.1 |

### Donghua

Video extensions use `medium: "anime"` and a `getVideos` method. Sumizuri plays them. Boundless skips them for now.

| Extension | Site | Language | Rating | Version |
| --- | --- | --- | --- | --- |
| [Anime4i](donghua/anime4i/index.js) | anime4i.com | English | Safe | 1.1.0 |
| [AnimeKhor](donghua/animekhor/index.js) | animekhor.org | English | Safe | 1.1.0 |
| [AnimeXin](donghua/animexin/index.js) | animexin.dev | English | Safe | 1.0.12 |
| [Donghua4K](donghua/donghua4k/index.js) | donghua4k.net | English | Safe | 1.1.0 |
| [DonghuaStream](donghua/donghuastream/index.js) | donghuastream.org | English | Safe | 1.1.0 |
| [DonghuaWorld](donghua/donghuaworld/index.js) | donghuaworld.com | English | Safe | 1.0.2 |
| [LMAnime](donghua/lmanime/index.js) | lmanime.com | English | Safe | 1.1.0 |
| [LuciferDonghua](donghua/luciferdonghua/index.js) | luciferdonghua.org | English | Safe | 1.0.12 |
| [MundoDonghua](donghua/mundodonghua/index.js) | mundodonghua.com | Spanish | Mature | 1.0.13 |
| [MyDonghua](donghua/mydonghua/index.js) | mydonghua.com | English | Safe | 1.1.0 |
| [NarulDonghua](donghua/naruldonghua/index.js) | naruldonghua.com | English | Safe | 1.0.12 |
| [WowTopix](donghua/wowtopix/index.js) | wowtopix.com | English | Safe | 1.1.0 |

### Drama

Video extensions use `medium: "anime"` and a `getVideos` method. Sumizuri plays them. Boundless skips them for now.

| Extension | Site | Language | Rating | Version |
| --- | --- | --- | --- | --- |
| [ARY Plus](drama/aryplus/index.js) | aryplus.tv | Urdu | Safe | 1.2.0 |
| [AsiaLiveAction](drama/asialiveaction/index.js) | asialiveaction.com | Spanish | Mature | 1.0.13 |
| [DoramasFlix](drama/doramasflix/index.js) | doramasflix.in | Spanish | Mature | 1.2.1 |
| [DoramasYT](drama/doramasyt/index.js) | doramasyt.com | Spanish | Mature | 1.0.11 |
| [Dramahood](drama/dramahood/index.js) | dramahood.mom | English | Mature | 1.0.1 |
| [DramaHQ](drama/dramahq/index.js) | dramahq.tv | English | Mature | 1.0.0 |
| [Kat Drama](drama/katdrama/index.js) | k-drama.in | English | Mature | 1.2.0 |
| [KissAsian](drama/kissasian/index.js) | kissasian.com.gr | English | Mature | 1.0.7 |
| [KissAsian (kissasia.cam)](drama/kissasiacam/index.js) | kissasia.cam | English | Mature | 1.1.0 |
| [KissBae](drama/kissbae/index.js) | kissbae.com | English | Mature | 1.0.0 |
| [MyAsianTV](drama/myasiantv/index.js) | myasiantv.here | English | Mature | 1.1.0 |

### Western

Video extensions use `medium: "anime"` and a `getVideos` method. Sumizuri plays them. Boundless skips them for now.

| Extension | Site | Language | Rating | Version |
| --- | --- | --- | --- | --- |
| [1Flex](western/1flex/index.js) | 1flex.org | English | Mature | 1.1.0 |
| [7Movies](western/7movies/index.js) | 7movies.ac | English | Mature | 1.1.0 |
| [AniCine](western/anicine/index.js) | anicine.live | English | Mature | 1.1.1 |
| [Animaceries Latino](western/animacerieslatino/index.js) | veramericandadlatino.blogspot.com | Spanish | Mature | 1.1.1 |
| [arc018](western/arc018/index.js) | arc018.stream | English | Mature | 1.0.2 |
| [ArrowTV](western/arrowtv/index.js) | arrowtv.net | English | Mature | 1.1.0 |
| [ARTE](western/arte/index.js) | arte.tv | English | Mature | 1.0.0 |
| [Atlantic](western/atlantic/index.js) | atlantic.bz | English | Mature | 1.1.0 |
| [Best Series](western/bestseries/index.js) | bstsrs.in | English | Mature | 1.1.0 |
| [Bingr](western/bingr/index.js) | bingr.one | English | Mature | 1.1.0 |
| [Chillflix](western/chillflix/index.js) | chillflix.lol | English | Mature | 1.1.0 |
| [CineCalidad](western/cinecalidad/index.js) | cinecalidad.org | Spanish | Mature | 1.0.4 |
| [CinePlus123](western/cineplus123/index.js) | cineplus123.org | Spanish | Mature | 1.1.1 |
| [Cno.to](western/cno/index.js) | cno.to | English | Mature | 1.1.0 |
| [CorsFlix](western/corsflix/index.js) | watch.corsflix.net | English | Mature | 1.1.0 |
| [Cuevana](western/cuevana/index.js) | cuevana3.eu | Spanish | Mature | 1.1.1 |
| [Danish Silent Film](western/danishsilentfilm/index.js) | stumfilm.dk | English | Mature | 1.1.0 |
| [FlixLatam](western/flixlatam/index.js) | flixlatam.com | Spanish | Mature | 1.0.0 |
| [Ghostflix](western/ghostflix/index.js) | ghostflix.st | English | Mature | 1.1.1 |
| [Gnula](western/gnula/index.js) | gnula.life | Spanish | Mature | 1.1.1 |
| [HydraHD](western/hydrahd/index.js) | hydrahd.app | English | Mature | 1.1.1 |
| [Internet Archive Films](western/internetarchive/index.js) | archive.org | English | Mature | 1.0.1 |
| [LACartoons](western/lacartoons/index.js) | lacartoons.com | Spanish | Safe | 1.0.0 |
| [LocoPelis](western/locopelis/index.js) | locopelis.com | Spanish | Mature | 1.0.0 |
| [MegaCartoons](western/megacartoons/index.js) | megacartoons.net | English | Safe | 1.0.0 |
| [MeowTV](western/meowtv/index.js) | meowtv.ru | English | Mature | 1.1.0 |
| [moanatv](western/moanatv/index.js) | lfmx.app | English | Mature | 1.1.0 |
| [NEPU](western/nepu/index.js) | nepu.us | English | Mature | 1.1.0 |
| [NFB](western/nfb/index.js) | nfb.ca | English | Safe | 1.0.0 |
| [OnlyFlix](western/onlyflix/index.js) | onlyflix.to | English | Mature | 1.1.0 |
| [PelisForte](western/pelisforte/index.js) | www2.pelisforte.se | Spanish | Mature | 1.0.1 |
| [PoseidonHD](western/poseidonhd/index.js) | poseidonhd2.co | Spanish | Mature | 1.1.1 |
| [PressPlayZ](western/pressplayz/index.js) | pressplayz.top | English | Mature | 1.1.0 |
| [Primeshows](western/primeshows/index.js) | primeshows.org | English | Mature | 1.1.1 |
| [Q62](western/q62flix/index.js) | q62flix.ws | English | Mature | 1.1.0 |
| [Reelix](western/reelix/index.js) | reelix.ac | English | Mature | 1.1.0 |
| [RetroFlix](western/retroflix/index.js) | retroflix.org | English | Mature | 1.0.0 |
| [SeriesKao](western/serieskao/index.js) | serieskao.top | Spanish | Mature | 1.0.0 |
| [SeriesMetro](western/seriesmetro/index.js) | www3.seriesmetro.net | Spanish | Mature | 1.0.0 |
| [ShuttleTV](western/shuttletv/index.js) | shuttletv.pk | English | Mature | 1.1.0 |
| [Spacedom](western/spacedom/index.js) | spacedom.live | English | Mature | 1.1.0 |
| [SweetFox](western/sweetfox/index.js) | sweetfox.app | English | Mature | 1.1.0 |
| [ToonTales](western/toontales/index.js) | toontales.net | English | Safe | 1.0.0 |
| [Way2Movies](western/way2movies/index.js) | beta.way2movies.live | English | Mature | 1.1.0 |
| [WCO](western/wco/index.js) | wco.tv | English | Mature | 1.1.0 |
| [ZetMoon](western/zetmoon/index.js) | zetmoon.live | English | Mature | 1.1.0 |

## Known issues

These extensions are known to be broken right now:

- **BloomScans** (`bloomscans`): The site refuses every visit with HTTP 403 (checked on 2026-12-08).
- **Kami Sama Explorer** (`kamisamaexplorer`): The reader site shows a "Coming Soon" page on every address.
- **KuManga** (`kumanga`): Chapters cannot be opened: the site now needs a token its own script builds. Latest, details and chapter lists still load.
- **NekoScans** (`nekoscans`): The site's domain has expired (checked on 2026-12-08).
- **NirvanaManga** (`nirvanamanga`): The site's server answers HTTP 521 (down) on every address (checked on 2026-11-18 and 2026-11-19).
- **RichtoScan** (`richtoscan`): The site's server answers HTTP 500 on every page (checked on 2026-11-18 and 2026-11-19).

## Credits

Thanks to the people who built extensions for Inkstone.

- [matsukiender-star](https://github.com/matsukiender-star): Animaceries Latino, AnimeAV1, AnimeJL, AnimeLatinoHD, AnimeMovil, Animenix, AnimeOnline.Ninja, AnzManga, ApollComics, AsiaLiveAction, AsiaLotus, Beatz Anime, BloomScans, ByMichiScan, Celestial Moon, CerberusSeries, CineCalidad, CinePlus123, Comics18, Cuevana, D9 Comics (ES), DarkRoom Fansub, DatGarScanlation, DoramasFlix, DoramasYT, DoujinHentai, Dragon Translation, Dynasty (Manhuako), El Vosque, Elejandría, EnchiladaScan, Eternal Mangas, FlixLatam, FokaScans, Gcomics, Gnula, HeavenManga, HentaiLA, HentaiMode, HManga, Ikigai Mangas, JabraScan, JenTranslation, JKAnime, Katanime, Kokkokutei Scan KT, KuManga, LACartoons, Latanime, League of Legends (ES), Lector Asteria, LectorJPG, LectorTMO.vip, Lectulandia, Leer Manhwas, LeerCapitulo, LeerMangaEsp, lHentai, LocoPelis, Luscious, MangaMukai, MangaOni, Mangas.in, MangaTV, MangoLibreria, Manhwa Latino, ManhwaShot, ManhwaWeb, Marmota, MegaBanana, Menudo-Fansub, Miau Scan, MonosChinos, MundoDonghua, MundoManhwa, NamiComi, NanaseProject (LMTO), Nora no Fansub, Novela en Español, Novelas Chafas, NovelasLigeras, OmniscientScan, PelisForte, Platinum Lily Scan, PoseidonHD, Pzykosis666HFansub, RagnaScans, Ranoa, RavenManga, Ritto, SayComic (ES), Seinagi, Seraphic Deviltry, SeriesKao, SeriesMetro, Shadow Manga, Shonen Semanal, SkyMangas, SpnManga, SubManhwa, SwordMangas, TaurusFansub, TioAnime, TmoManhwa, TopComicPorno, Traducciones Isekai, Traducciones Moonlight, Traducciones Moonlight Novelas, VerAnime, VerAnimes, Wikisource (Español), xkcd (ES), ZonaTMO.org
- [omfgitsjesus](https://discord.com/users/177424485526274048): HiperDEX

## Contributing

New extensions and fixes are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Copyright and takedowns

Inkstone doesn't host any content. The extensions are code that runs on your device and reads from other sites. If you think something in this repository infringes your rights, open an issue with the "Copyright or takedown request" template, or message us on [Discord](https://discord.gg/6pX2XgFYcs). More at [inkstone.web.app/copyright](https://inkstone.web.app/copyright).

## License

MIT. See [LICENSE](LICENSE).

## Disclaimer

Inkstone is an independent project. It isn't part of Boundless Reader and isn't endorsed by it.

Inkstone doesn't host any content. Extensions read from third party sites, and everything they show belongs to those sites and their owners.
