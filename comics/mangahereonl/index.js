const CONFIG = {
  site: "https://mangahere.onl",
  name: "MangaHere.onl",
  source: "mh01",
  feeds: [
    { id: "popular", name: "Popular", order: "POPULAR" },
    { id: "latest", name: "Latest Updates", order: "LATEST" },
    { id: "completed", name: "Completed", order: "COMPLETED" },
    { id: "az", name: "A-Z", order: "ALPHABET" },
  ],
};

const SITE = CONFIG.site;
const NAME = CONFIG.name;
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const SITE_HOST = SITE.replace(/^https?:\/\//, '').toLowerCase();
const IMG_HOST = 'https://imgx.mghcdn.com';
const NO_COVER = `${SITE}/android-chrome-192x192.png`;
const SEARCH_SOURCE = 'm01';
const SEARCH_PAGE = 30;
const COVER_HOST = 'https://thumb.mghcdn.com';
const SIGNED = ['lht', 'ass', 'fls', 'rss', 'drks', 'qunts', 'vortx', 'gds', 'utoon', 'ksgs', 'ezmg', 'thds', 'ifvs'];
const MIN_PER_CALL = 12;
const BATCH = 3;
const MAX_BATCHES = 3;

const GENRES = [
  ['action', 'Action'], ['adventure', 'Adventure'], ['comedy', 'Comedy'], ['adult', 'Adult'], ['drama', 'Drama'], ['historical', 'Historical'],
  ['martial-arts', 'Martial Arts'], ['romance', 'Romance'], ['ecchi', 'Ecchi'], ['supernatural', 'Supernatural'], ['webtoons', 'Webtoons'], ['manhwa', 'Manhwa'],
  ['fantasy', 'Fantasy'], ['harem', 'Harem'], ['shounen', 'Shounen'], ['manhua', 'Manhua'], ['mature', 'Mature'], ['seinen', 'Seinen'], ['sports', 'Sports'],
  ['school-life', 'School Life'], ['smut', 'Smut'], ['mystery', 'Mystery'], ['psychological', 'Psychological'], ['shounen-ai', 'Shounen ai'],
  ['slice-of-life', 'Slice of life'], ['shoujo-ai', 'Shoujo ai'], ['cooking', 'Cooking'], ['horror', 'Horror'], ['tragedy', 'Tragedy'], ['doujinshi', 'Doujinshi'],
  ['sci-fi', 'Sci-Fi'], ['yuri', 'Yuri'], ['yaoi', 'Yaoi'], ['shoujo', 'Shoujo'], ['gender-bender', 'Gender bender'], ['josei', 'Josei'], ['mecha', 'Mecha'],
  ['medical', 'Medical'], ['magic', 'Magic'], ['4-koma', '4-Koma'], ['music', 'Music'], ['webtoon', 'Webtoon'], ['isekai', 'Isekai'], ['game', 'Game'],
  ['award-winning', 'Award winning'], ['oneshot', 'Oneshot'], ['demons', 'Demons'], ['military', 'Military'], ['police', 'Police'], ['super-power', 'Super power'],
  ['food', 'Food'], ['kids', 'Kids'], ['magical-girls', 'Magical girls'], ['wuxia', 'Wuxia'], ['superhero', 'Superhero'], ['thriller', 'Thriller'],
  ['crime', 'Crime'], ['philosophical', 'Philosophical'], ['adaptation', 'Adaptation'], ['full-color', 'Full color'], ['crossdressing', 'Crossdressing'],
  ['reincarnation', 'Reincarnation'], ['manga', 'Manga'], ['cartoon', 'Cartoon'], ['survival', 'Survival'], ['comic', 'Comic'], ['english', 'English'],
  ['harlequin', 'Harlequin'], ['time-travel', 'Time travel'], ['traditional-games', 'Traditional games'], ['reverse-harem', 'Reverse harem'], ['animals', 'Animals'],
  ['aliens', 'Aliens'], ['video-games', 'Video games'], ['monsters', 'Monsters'], ['office-workers', 'Office workers'], ['system', 'System'],
  ['villainess', 'Villainess'], ['zombies', 'Zombies'], ['vampires', 'Vampires'], ['violence', 'Violence'], ['monster-girls', 'Monster girls'],
  ['anthology', 'Anthology'], ['ghosts', 'Ghosts'], ['delinquents', 'Delinquents'], ['post-apocalyptic', 'Post apocalyptic'], ['xianxia', 'Xianxia'],
  ['xuanhuan', 'Xuanhuan'], ['cultivation', 'Cultivation'], ['rebirth', 'Rebirth'], ['gore', 'Gore'], ['russian', 'Russian'], ['samurai', 'Samurai'],
  ['ninja', 'Ninja'], ['revenge', 'Revenge'], ['cheat-systems', 'Cheat systems'], ['dungeons', 'Dungeons'], ['overpowered', 'Overpowered'],
  ['royal-family', 'Royal family'], ['long-strip', 'Long strip'], ['web-comic', 'Web comic'], ['virtual-reality', 'Virtual reality'], ['genderswap', 'Genderswap'],
  ['suggestive', 'Suggestive'], ['mafia', 'Mafia'], ['murim', 'Murim'], ['returner', 'Returner'], ['official-colored', 'Official colored'],
  ['sexual-violence', 'Sexual violence'], ['gyaru', 'Gyaru'], ['blood', 'Blood'], ['fighting', 'Fighting'], ['girls-love', 'Girls love'], ['regression', 'Regression'],
  ['tower-climbing', 'Tower climbing'], ['fan-colored', 'Fan colored'], ['self-published', 'Self published'], ['safe', 'Safe'], ['boys-love', 'Boys love'],
  ['incest', 'Incest'], ['weak-to-strong', 'Weak to strong'], ['ruthless-protagonist', 'Ruthless protagonist'], ['smart-mc', 'Smart MC'], ['hunters', 'Hunters'],
  ['mahjong', 'Mahjong'], ['maga', 'Maga'], ['video-game', 'Video game'], ['superpower', 'Superpower'], ['royalty', 'Royalty'], ['indonesia', 'Indonesia'],
  ['showbiz', 'Showbiz'], ['childhood-friends', 'Childhood friends'], ['college-life', 'College life'], ['dementia', 'Dementia'], ['age-gap', 'Age gap'],
  ['monsters-tamer', 'Monsters tamer'], ['possession', 'Possession'], ['necromancy', 'Necromancy'], ['academy', 'Academy'], ['op-protagonist', 'OP protagonist'],
  ['suspense', 'Suspense'],
];

const NOT_OFFERED = ['erotica', 'pornographic', 'hentai', 'r-18', 'loli', 'shota'];

const ADULT_LABELS = ['adult', 'smut', 'hentai', 'erotica', 'pornographic', 'r-18', 'r18', 'sexual-violence', 'incest'];
const MATURE_LABELS = ['mature', 'ecchi', 'suggestive'];

const MONTH_MS = 30 * 86400000;

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function absolute(url) {
  const s = oneLine(url);
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (s.indexOf('//') === 0) return `https:${s}`;
  return s.charAt(0) === '/' ? SITE + s : `${SITE}/${s}`;
}

function slugOf(href) {
  const m = /\/manga\/([^/?#]+)/.exec(String(href || ''));
  if (!m) return '';
  try {
    return decodeURIComponent(m[1]);
  } catch (e) {
    return m[1];
  }
}

function genreSlug(href) {
  const m = /\/genre\/([^/?#]+)/.exec(String(href || ''));
  return m ? m[1].toLowerCase() : '';
}

function ageOf(slugs) {
  if (slugs.some((g) => ADULT_LABELS.indexOf(g) >= 0)) return 18;
  if (slugs.some((g) => MATURE_LABELS.indexOf(g) >= 0)) return 16;
  return 0;
}

function timeOf(text) {
  const t = oneLine(text).toLowerCase();
  let m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(t);
  if (m) return Date.UTC(Number(m[3]), Number(m[1]) - 1, Number(m[2]));
  const now = Date.now();
  if (/^less than an? (?:minute|hour)/.test(t)) return now - (now % 3600000);
  m = /^(an?|\d+)\s+(minute|hour|day|week|month|year)s?\s+ago$/.exec(t);
  if (!m) return undefined;
  const n = m[1].charAt(0) === 'a' ? 1 : Number(m[1]);
  const unit = m[2];
  if (unit === 'minute' || unit === 'hour') {
    const ms = unit === 'minute' ? 60000 : 3600000;
    const at = now - n * ms;
    return at - (at % 3600000);
  }
  const days = unit === 'day' ? n : unit === 'week' ? n * 7 : unit === 'month' ? Math.round((n * MONTH_MS) / 86400000) : n * 365;
  const at = now - days * 86400000;
  return at - (at % 86400000);
}

function statusOf(text) {
  const s = oneLine(text).toLowerCase();
  if (s.indexOf('ongoing') >= 0) return 'ONGOING';
  if (s.indexOf('complete') >= 0 || s.indexOf('finished') >= 0) return 'COMPLETED';
  if (s.indexOf('hiatus') >= 0) return 'HIATUS';
  if (s.indexOf('cancel') >= 0 || s.indexOf('drop') >= 0 || s.indexOf('discontinued') >= 0) return 'CANCELLED';
  return 'UNKNOWN';
}

function chapterName(number, rest) {
  const text = oneLine(rest).replace(/^[-–]\s*/, '');
  const bare = String(number);
  const junk = !text || text === bare || /^\d+(?:[.-]\d+)*(?:-[a-z]{2,4}-[a-z]{2,4})?$/i.test(text) || /^(?:chapter|ch\.?)\s*[\d.]+$/i.test(text);
  if (junk) return `Chapter ${bare}`;
  if (/(?:chapter|ch\.?)\s*[\d.]+\s*$/i.test(text) || text.indexOf(bare) >= 0) return text;
  return `Chapter ${bare}: ${text}`;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.parsed = new Map();
  }

  getSourceFeeds() {
    return CONFIG.feeds.map((f) => ({ id: f.id, name: f.name }));
  }

  async fetchText(url, options) {
    const opts = options || {};
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const headers = Object.assign({ 'User-Agent': UA, Accept: opts.accept || 'text/html' }, opts.headers || {});
        const request = opts.body === undefined
          ? App.createRequest({ url, method: 'GET', headers })
          : App.createRequest({ url, method: 'POST', headers, body: opts.body });
        const response = await this.requests.schedule(request);
        if (response.status !== 429 && (response.status < 502 || response.status > 504)) {
          if (response.status < 200 || response.status >= 300) throw new Error(`${NAME}: HTTP ${response.status} for ${url.replace(SITE, '')}`);
          return String(response.data || '');
        }
        last = response;
      } catch (e) {
        if (attempt === 1 || String(e && e.message).indexOf(`${NAME}:`) === 0) throw e;
      }
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
    throw new Error(`${NAME}: HTTP ${last ? last.status : 0} for ${url.replace(SITE, '')}`);
  }

  async getSearchTags() {
    let list = null;
    try {
      const text = await this.fetchText(`${SITE}/graphql`, {
        accept: 'application/json',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: '{genres{id,slug,title}}' }),
      });
      const data = JSON.parse(text);
      const rows = data && data.data && data.data.genres;
      if (Array.isArray(rows) && rows.length > 20) {
        list = rows.map((g) => [oneLine(g && g.slug).toLowerCase(), oneLine(g && g.title)]).filter((g) => g[0] && g[1]);
      }
    } catch (e) {
      list = null;
    }
    return (list || GENRES).filter((g) => NOT_OFFERED.indexOf(g[0]) < 0).map((g) => ({ id: g[0], label: g[1] }));
  }

  cards(html) {
    const $ = cheerio.load(String(html || ''));
    const out = [];
    const seen = new Set();
    $('.media-manga').each((_, el) => {
      const card = $(el);
      const link = card.find('h4 a[href*="/manga/"]').first();
      const href = oneLine(link.attr('href'));
      const hm = /^https?:\/\/([^/]+)\//i.exec(href);
      if (hm && hm[1].toLowerCase() !== SITE_HOST) return;
      const mangaId = slugOf(href);
      const title = oneLine(link.text());
      if (!mangaId || !title || seen.has(mangaId)) return;
      const labels = [];
      const slugs = [];
      card.find('a[href*="/genre/"]').each((__, a) => {
        const slug = genreSlug($(a).attr('href'));
        const label = oneLine($(a).text());
        if (slug && labels.indexOf(label) < 0) {
          slugs.push(slug);
          if (label) labels.push(label);
        }
      });
      if (!slugs.length) return;
      seen.add(mangaId);
      const item = { mangaId, title, image: absolute(card.find('img').first().attr('src')) || NO_COVER, medium: 'comics', tags: labels, ageRating: ageOf(slugs) };
      const by = /^by\s+(.+)$/i.exec(oneLine(card.find('h4 small').first().text()));
      if (by) item.author = by[1];
      out.push(item);
    });
    return { items: out, more: $('ul.pager li.next a').length > 0 };
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const feeds = CONFIG.feeds;
    const feed = feeds.find((f) => f.id === ((request && request.feed) || feeds[0].id)) || feeds[0];
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const chosen = included[0];
    const genre = oneLine(chosen && typeof chosen === 'object' ? chosen.id || chosen.label : chosen).toLowerCase();
    const start = Math.max(1, Math.floor(Number(metadata && metadata.page)) || 1);
    if (query && query.length < 3) return { results: [], metadata: undefined };
    if (query) return this.searchByText(query, genre, start);
    const urlOf = (page) => `${SITE}/search/page/${page}?q=${encodeURIComponent(query)}&order=${feed.order}&genre=${encodeURIComponent(genre || 'all')}`;
    const results = [];
    const seen = new Set();
    const take = (got) => {
      got.items.forEach((item) => {
        if (seen.has(item.mangaId)) return;
        seen.add(item.mangaId);
        results.push(item);
      });
    };
    let next = start;
    let more = false;
    const first = this.cards(await this.fetchText(urlOf(next)));
    take(first);
    more = first.more;
    next += 1;
    for (let batch = 0; batch < MAX_BATCHES && more && results.length < MIN_PER_CALL; batch++) {
      const pages = [];
      for (let i = 0; i < BATCH; i++) pages.push(next + i);
      const got = await Promise.all(pages.map((p) => this.fetchText(urlOf(p)).then((h) => this.cards(h))));
      got.forEach(take);
      more = got[got.length - 1].more;
      next += BATCH;
    }
    return { results, metadata: more ? { page: next } : undefined };
  }

  async searchByText(query, genre, start) {
    const offset = (start - 1) * SEARCH_PAGE;
    const body = `{search(x:${SEARCH_SOURCE},q:${JSON.stringify(query)},mod:POPULAR,limit:${SEARCH_PAGE},offset:${offset}){rows{id,slug,title,author,image,genres,isLicensed}}}`;
    const data = await this.graph(body);
    const rows = data && data.search && data.search.rows;
    if (!Array.isArray(rows)) throw new Error(`${NAME}: the search answer is not readable`);
    const items = [];
    const seen = new Set();
    rows.forEach((row) => {
      const mangaId = oneLine(row && row.slug);
      const title = oneLine(row && row.title);
      if (!mangaId || !title || seen.has(mangaId) || row.isLicensed === true) return;
      seen.add(mangaId);
      const labels = String(row.genres || '').split(',').map(oneLine).filter(Boolean);
      if (!labels.length) return;
      const slugs = labels.map((label) => label.toLowerCase().replace(/\s+/g, '-'));
      if (genre && slugs.indexOf(genre) < 0) return;
      const item = {
        mangaId,
        title,
        image: row.image ? `${COVER_HOST}/${oneLine(row.image).replace(/^\/+/, '')}` : NO_COVER,
        medium: 'comics',
        tags: labels,
        ageRating: ageOf(slugs),
      };
      const author = oneLine(row.author);
      if (author) item.author = author;
      items.push(item);
    });
    const own = await this.ownOf(items.map((item) => item.mangaId));
    return { results: items.filter((item) => own.has(item.mangaId)), metadata: rows.length >= SEARCH_PAGE ? { page: start + 1 } : undefined };
  }

  async graph(query) {
    const text = await this.fetchText(`${SITE}/graphql`, {
      accept: 'application/json',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    try {
      const parsed = JSON.parse(text);
      return parsed && parsed.data ? parsed.data : null;
    } catch (e) {
      return null;
    }
  }

  async ownOf(slugs) {
    const own = new Set();
    for (let i = 0; i < slugs.length; i += SEARCH_PAGE) {
      const chunk = slugs.slice(i, i + SEARCH_PAGE);
      const body = `{${chunk.map((slug, j) => `a${j}:manga(x:${CONFIG.source},slug:${JSON.stringify(slug)}){slug}`).join(' ')}}`;
      const data = await this.graph(body);
      if (!data) throw new Error(`${NAME}: the search could not be checked`);
      chunk.forEach((slug, j) => {
        if (data[`a${j}`]) own.add(slug);
      });
    }
    return own;
  }

  title(slug) {
    const hit = this.parsed.get(slug);
    if (hit && Date.now() - hit.at < 120000) return hit.promise;
    const promise = (async () => {
      const html = await this.fetchText(`${SITE}/manga/${encodeURIComponent(slug)}`);
      return this.readTitle(html, slug);
    })();
    this.parsed.set(slug, { at: Date.now(), promise });
    if (this.parsed.size > 4) this.parsed.delete(this.parsed.keys().next().value);
    promise.catch(() => {
      if (this.parsed.get(slug) && this.parsed.get(slug).promise === promise) this.parsed.delete(slug);
    });
    return promise;
  }

  readTitle(html, slug) {
    const $ = cheerio.load(String(html || ''));
    const root = $('#mangadetail');
    const h1 = root.find('h1').first();
    const title = oneLine(h1.contents().filter((_, n) => n.type === 'text').text());
    if (!root.length || !title) throw new Error(`${NAME}: title not found`);
    const panel = (label) => {
      let value;
      root.find('span').each((_, span) => {
        if (value !== undefined) return;
        if (oneLine($(span).text()) !== label) return;
        const next = $(span).next();
        if (next.length) value = oneLine(next.text());
      });
      return value;
    };
    const labels = [];
    const slugs = [];
    root.find('a[href*="/genre/"]').each((_, a) => {
      const gs = genreSlug($(a).attr('href'));
      const label = oneLine($(a).text());
      if (gs && slugs.indexOf(gs) < 0) {
        slugs.push(gs);
        if (label) labels.push(label);
      }
    });
    const pane = $('#chapters-tab-pane-999');
    pane.find('br').replaceWith('\n');
    const desc = pane.text().replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    const cover = root.find('img.manga-thumb').first().attr('src') || $('meta[property="og:image"]').attr('content');
    const info = {
      title,
      image: absolute(cover) || NO_COVER,
      desc: desc || `No summary is listed on ${NAME} for this title.`,
      status: statusOf(panel('Status')),
      tags: labels,
      webURL: `${SITE}/manga/${slug}`,
      medium: 'comics',
      ageRating: slugs.length ? ageOf(slugs) : 16,
    };
    const author = panel('Author');
    const artist = panel('Artist');
    if (author || artist) info.author = author && artist && author.indexOf(artist) < 0 ? `${author}; ${artist}` : author || artist;
    const chapters = [];
    const seen = new Set();
    $('a[href*="/chapter/"]').each((_, el) => {
      const a = $(el);
      const m = /\/chapter\/([^/?#]+)\/chapter-(\d+(?:\.\d+)?)\/?$/.exec(a.attr('href') || '');
      if (!m) return;
      const spans = a.find('span span');
      const label = oneLine(spans.first().text()).replace(/^#/, '');
      if (label !== m[2] || seen.has(m[2])) return;
      seen.add(m[2]);
      const chapter = { id: m[2], name: chapterName(m[2], spans.eq(1).text()), number: Number(m[2]) };
      const when = timeOf(a.find('small').first().text());
      if (when !== undefined) chapter.time = when;
      chapters.push(chapter);
    });
    chapters.sort((x, y) => y.number - x.number);
    return { info, chapters };
  }

  async getMangaDetails(mangaId) {
    const slug = oneLine(mangaId);
    if (!slug) throw new Error(`${NAME}: unknown title id`);
    const got = await this.title(slug);
    return { mangaInfo: got.info };
  }

  async getChapters(mangaId) {
    const slug = oneLine(mangaId);
    if (!slug) throw new Error(`${NAME}: unknown title id`);
    const got = await this.title(slug);
    return got.chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const slug = oneLine(mangaId);
    const id = oneLine(chapterId);
    if (!slug || !/^\d+(?:\.\d+)?$/.test(id)) throw new Error(`${NAME}: unknown chapter`);
    const query = `{chapter(x:${CONFIG.source},slug:${JSON.stringify(slug)},number:${id}){id,number,pages,s}}`;
    const text = await this.fetchText(`${SITE}/graphql`, {
      accept: 'application/json',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    let chapter = null;
    try {
      const data = JSON.parse(text);
      chapter = data && data.data && data.data.chapter;
    } catch (e) {
      throw new Error(`${NAME}: unreadable chapter answer`);
    }
    if (!chapter || typeof chapter.pages !== 'string') throw new Error(`${NAME} has no pages for this chapter`);
    let list;
    try {
      list = JSON.parse(chapter.pages);
    } catch (e) {
      throw new Error(`${NAME}: the chapter's page list is not readable (the site may have started to encrypt it)`);
    }
    const names = Array.isArray(list && list.i) ? list.i : Object.keys(list || {}).map((k) => list[k]);
    const prefix = list && typeof list.p === 'string' ? list.p : '';
    const code = oneLine(chapter.s);
    const query2 = code && SIGNED.indexOf(code) >= 0 ? `?x=${code}` : '';
    const pages = names.filter((n) => typeof n === 'string' && n).map((n) => `${IMG_HOST}/${prefix}${n}${query2}`);
    if (!pages.length) throw new Error(`${NAME} has no pages for this chapter`);
    return { id, mangaId: slug, pages };
  }
}

module.exports = { Source };

;(function () {
  var Source = module.exports && module.exports.Source;
  if (typeof Source !== 'function') return;

  var FLAGS = {"check":false,"explicit":false};
  var REFUSAL = 'This title is blocked by the content filter.';

  var ALWAYS = /lolicon|lolikon|rorikon|shotacon|shotakon|toddlercon|toddlerkon|jailbait|child porn|pornografia infantil|boku no pico|kodomo no jikan|ロリコン|ショタコン|лоликон|шотакон|сётакон|萝莉控|蘿莉控|正太控|롤리콘|쇼타콘|لوليكون|شوتاكون/;
  var SPLIT = /\b(?:loli|shota|toddler) con\b/;
  var CHARACTER = /\blolis?\b|\bshotas?\b|ロリ|ショタ|萝莉|蘿莉|正太|로리|쇼타|лоли|шота|لولي|شوتا/;
  var NAMED = /\b(?:lolis?|lolita|shotas?)\b/;
  var PUPIL = /school ?girls?\b|school ?boys?\b|elementary school|middle school|junior high|high ?school (?:girl|boy|student)|primary school|colegial[a-z]*|escuela (?:primaria|secundaria)|de primaria|estudiantes? de (?:secundaria|preparatoria)|\bni[ñn][ao]s?\b|\bni[ñn]it[ao]s?\b|shou?gakusei|chuu?gakusei|\bj[kcs]\b|女子[小中高]|[小中]学生|초등학생|중학생|여고생/;
  var SHOWS = /\bben ?10\b|loud house|casa ruidosa|casa loud|gravity falls|phineas (?:and|y) ferb|powerpuff|chicas superpoderosas|dexter'?s lab|laboratorio de dexter|odd ?parents|padrinos magicos|steven universe|adventure time|hora de aventuras?|teen titans|jovenes titanes|kim possible|danny phantom|jimmy neutron|american dragon|amazing world of gumball|mundo de gumball|\brugrats\b|dora the explorer|dora la exploradora|lilo (?:and|y|&) stitch|the incredibles|los increibles|turning red|total drama|isla del drama|owl house|\bamphibia\b|star vs\.? (?:the )?(?:forces|las fuerzas)|miraculous|my hero academia|boku no hero|\bnaruto\b|pokemon|\bdigimon\b|doraemon|crayon shin|yotsuba|made in abyss|spy ?x ?family|ro ?kyu ?bu/;
  var BARE = new Set(['loli', 'lolis', 'lolita', 'shota', 'shotas', 'ロリ', 'ショタ', '萝莉', '蘿莉', '正太', '로리', '쇼타', 'лоли', 'шота', 'لولي', 'شوتا', 'underage', 'preteen', 'pre teen', 'pedophilia', 'paedophilia', 'pedofilia', 'child abuse', 'cub']);
  var EXPLICIT = new Set(['adult', 'adults', 'adulto', 'adultos', 'adulte', 'adultes', 'hentai', 'smut', 'erotic', 'erotica', 'erotico', 'erotique', 'erotik', 'pornographic', 'pornografico', 'pornografia', 'porn', 'porno', 'nsfw', '18+', '+18', '19+', '+19', 'r18', 'r 18', 'explicit', 'explicit sex', 'sexual content', 'sexual violence', 'uncensored', 'sin censura', 'dewasa', 'yetiskin', 'ผู้ใหญ่', '成人', 'エロ', '色情', '성인', 'بالغين', 'للبالغين']);

  var refused = new Set();
  var cleared = new Set();
  var pending = new Map();

  function fold(value) {
    var text = String(value === undefined || value === null ? '' : value).toLowerCase();
    if (text.normalize) text = text.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');
    return text.replace(/[_\-‐-―]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function words(value, out) {
    if (value === undefined || value === null) return out;
    if (Array.isArray(value)) {
      value.forEach(function (one) {
        words(one, out);
      });
    } else if (typeof value === 'object') {
      words(value.label || value.name || value.title || value.id, out);
      if (value.tags) words(value.tags, out);
    } else {
      out.push(fold(value));
    }
    return out;
  }

  function banned(word) {
    return ALWAYS.test(word) || SPLIT.test(word) || CHARACTER.test(word) || BARE.has(word) || (FLAGS.explicit && (SHOWS.test(word) || PUPIL.test(word)));
  }

  function blocks(item) {
    if (!item || typeof item !== 'object') return false;
    var names = words([item.title, item.titles, item.altTitles], []);
    var tags = words([item.tags, item.genres], []);
    var explicit = FLAGS.explicit || Number(item.ageRating) >= 18 || tags.some(function (tag) {
      return EXPLICIT.has(tag);
    });
    if (names.some(function (name) { return ALWAYS.test(name) || (explicit && NAMED.test(name)); })) return true;
    if (FLAGS.explicit && names.concat(tags).some(function (word) { return SHOWS.test(word) || PUPIL.test(word); })) return true;
    return tags.some(function (tag) {
      if (ALWAYS.test(tag) || SPLIT.test(tag)) return true;
      if (BARE.has(tag)) return explicit;
      return CHARACTER.test(tag);
    });
  }

  function keep(list) {
    return list.filter(function (item) {
      if (!item) return true;
      var id = String(item.mangaId);
      if (refused.has(id)) return false;
      if (!blocks(item)) return true;
      refused.add(id);
      return false;
    });
  }

  function refusedQuery(request) {
    if (!request) return false;
    var query = fold(request.title);
    if (ALWAYS.test(query) || (FLAGS.explicit && (NAMED.test(query) || SHOWS.test(query) || PUPIL.test(query)))) return true;
    return words(request.includedTags, []).some(banned);
  }

  function prune(list) {
    if (!Array.isArray(list)) return list;
    var out = [];
    list.forEach(function (entry) {
      if (entry && Array.isArray(entry.tags)) {
        out.push(Object.assign({}, entry, { tags: prune(entry.tags) }));
        return;
      }
      var said = words(entry, []);
      if (entry && typeof entry === 'object') said.push(fold(entry.id));
      if (!said.some(banned)) out.push(entry);
    });
    return out;
  }

  var proto = Source.prototype;
  function wrap(name, make) {
    var inner = proto[name];
    if (typeof inner === 'function') proto[name] = make(inner);
  }

  wrap('getSearchResults', function (inner) {
    return async function (request) {
      if (refusedQuery(request)) return { results: [] };
      var out = await inner.apply(this, arguments);
      var list = Array.isArray(out) ? out : out && out.results;
      if (!Array.isArray(list)) return out;
      var kept = keep(list);
      if (kept.length === list.length) return out;
      return Array.isArray(out) ? kept : Object.assign({}, out, { results: kept });
    };
  });

  wrap('getMangaDetails', function (inner) {
    return function (mangaId) {
      var self = this;
      var args = arguments;
      var id = String(mangaId);
      var work = (async function () {
        if (refused.has(id)) throw new Error(REFUSAL);
        var out = await inner.apply(self, args);
        var info = out && (out.mangaInfo || out);
        if (blocks(info)) {
          refused.add(id);
          throw new Error(REFUSAL);
        }
        cleared.add(id);
        if (info && Array.isArray(info.related)) info.related = keep(info.related);
        return out;
      })();
      pending.set(id, work);
      var done = function () {
        if (pending.get(id) === work) pending.delete(id);
      };
      work.then(done, done);
      return work;
    };
  });

  async function allow(self, id) {
    if (refused.has(id)) throw new Error(REFUSAL);
    if (!FLAGS.check || cleared.has(id) || typeof self.getMangaDetails !== 'function') return;
    try {
      await (pending.get(id) || self.getMangaDetails(id));
    } catch (error) {
      if (refused.has(id) || FLAGS.explicit) throw error;
    }
  }

  ['getChapters', 'getChapterDetails', 'getVideos', 'getChapterDates', 'getPageData'].forEach(function (name) {
    wrap(name, function (inner) {
      return async function (mangaId) {
        await allow(this, String(mangaId));
        return inner.apply(this, arguments);
      };
    });
  });

  wrap('getSearchTags', function (inner) {
    return async function () {
      return prune(await inner.apply(this, arguments));
    };
  });

  wrap('getSourceFeeds', function (inner) {
    return function () {
      var feeds = inner.apply(this, arguments);
      if (!Array.isArray(feeds)) return feeds;
      return feeds.filter(function (feed) {
        return !feed || !(banned(fold(feed.name)) || banned(fold(feed.id)));
      });
    };
  });
})();
