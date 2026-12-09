const SITE = 'https://xcomic.me';
const GQL = `${SITE}/query/`;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const PAGE_SIZE = 36;
const HTML_PAGE = 48;
const MAX_SOURCES = 8;

const FEEDS = [
  { id: 'updated', name: 'Latest Updates', sort: 'field_update', htmlSort: 'update' },
  { id: 'popular', name: 'Most Followed', sort: 'field_follow', htmlSort: 'follow' },
  { id: 'top', name: 'Top Rated', sort: 'field_score', htmlSort: 'score' },
  { id: 'new', name: 'Recently Added', sort: 'field_create', htmlSort: 'create' },
  { id: 'chapters', name: 'Most Chapters', sort: 'field_chapter', htmlSort: 'chapter' },
  { id: 'az', name: 'A to Z', sort: 'field_name_asc', htmlSort: 'name_asc' },
];

const GENRES = [
  ['action', 'Action'], ['adult', 'Adult'], ['adventure', 'Adventure'], ['age_gap', 'Age Gap'], ['aliens', 'Aliens'], ['animals', 'Animals'], ['art_by_ai', 'Art-by-AI'],
  ['bara', 'Bara'], ['beasts', 'Beasts'], ['blackmail', 'Blackmail'], ['bloody', 'Bloody'], ['bodyswap', 'Bodyswap'], ['boys', 'Boys'], ['boys_love', 'Boys Love'],
  ['brocon_siscon', 'Brocon Siscon'], ['cars', 'Cars'], ['cheating_infidelity', 'Cheating/Infidelity'], ['childhood_friends', 'Childhood Friends'], ['college_life', 'College life'],
  ['comedy', 'Comedy'], ['comic', 'Comic'], ['contest_winning', 'Contest winning'], ['cooking', 'Cooking'], ['crime', 'Crime'], ['crossdressing', 'Crossdressing'],
  ['cultivation', 'Cultivation'], ['death_game', 'Death Game'], ['degeneratemc', 'Degeneratemc'], ['delinquents', 'Delinquents'], ['dementia', 'Dementia'], ['demons', 'Demons'],
  ['drama', 'Drama'], ['dungeons', 'Dungeons'], ['ecchi', 'Ecchi'], ['emperors_daughter', "Emperor's Daughter"], ['fantasy', 'Fantasy'], ['female_protagonists', 'Female-protagonists'],
  ['fetish', 'Fetish'], ['futa', 'Futa'], ['game', 'Game'], ['genderswap', 'Genderswap'], ['ghosts', 'Ghosts'], ['girls', 'Girls'], ['girls_love', 'Girls Love'], ['gore', 'Gore'],
  ['gyaru', 'Gyaru'], ['harem', 'Harem'], ['harlequin', 'Harlequin'], ['hentai', 'Hentai'], ['historical', 'Historical'], ['horror', 'Horror'], ['incest', 'Incest'], ['isekai', 'Isekai'],
  ['kids', 'Kids'], ['loli', 'Loli'], ['mafia', 'Mafia'], ['magic', 'Magic'], ['magical_girls', 'Magical Girls'], ['mahjong', 'Mahjong'], ['male_protagonists', 'Male-protagonists'],
  ['martial_arts', 'Martial Arts'], ['master_servant', 'Master-Servant'], ['mature', 'Mature'], ['mecha', 'Mecha'], ['medical', 'Medical'], ['milf', 'Milf'], ['military', 'Military'],
  ['monster_girls', 'Monster Girls'], ['monsters', 'Monsters'], ['music', 'Music'], ['mystery', 'Mystery'], ['netorare_ntr', 'Netorare/NTR'], ['netori', 'Netori'], ['ninja', 'Ninja'],
  ['office_workers', 'Office Workers'], ['omegaverse', 'Omegaverse'], ['parody', 'Parody'], ['philosophical', 'Philosophical'], ['police', 'Police'], ['post_apocalyptic', 'Post-Apocalyptic'],
  ['psychological', 'Psychological'], ['regression', 'Regression'], ['reincarnation', 'Reincarnation'], ['revenge', 'Revenge'], ['reverse_harem', 'Reverse Harem'],
  ['reverse_isekai', 'Reverse Isekai'], ['romance', 'Romance'], ['royal_family', 'Royal family'], ['royalty', 'Royalty'], ['samurai', 'Samurai'], ['school_life', 'School Life'],
  ['sci_fi', 'Sci-Fi'], ['sexual_violence', 'Sexual Violence'], ['shota', 'Shota'], ['shoujo_ai', 'Shoujo ai'], ['shounen_ai', 'Shounen ai'], ['showbiz', 'Showbiz'],
  ['slice_of_life', 'Slice of Life'], ['sm_bdsm_sub_dom', 'SM/BDSM/SUB-DOM'], ['smut', 'Smut'], ['space', 'Space'], ['spy', 'Spy'], ['sports', 'Sports'], ['step_family', 'Step-family'],
  ['story_by_ai', 'Story-by-AI'], ['super_power', 'Super Power'], ['superhero', 'Superhero'], ['supernatural', 'Supernatural'], ['survival', 'Survival'], ['suspense', 'Suspense'],
  ['teacher_student', 'Teacher-Student'], ['thriller', 'Thriller'], ['time_travel', 'Time Travel'], ['tower_climbing', 'Tower Climbing'], ['traditional_games', 'Traditional Games'],
  ['tragedy', 'Tragedy'], ['transmigration', 'Transmigration'], ['vampires', 'Vampires'], ['video_games', 'Video Games'], ['villainess', 'Villainess'], ['violence', 'Violence'],
  ['virtual_reality', 'Virtual Reality'], ['wuxia', 'Wuxia'], ['xianxia', 'Xianxia'], ['xuanhuan', 'Xuanhuan'], ['yakuzas', 'Yakuzas'], ['youkai', 'Youkai'], ['zombies', 'Zombies'],
];
const GENRE_LABEL = {};
for (const [id, label] of GENRES) GENRE_LABEL[id] = label;

const LANGUAGES = [
  { code: 'en', label: 'English', flag: '\uD83C\uDDEC\uD83C\uDDE7' },
  { code: 'es', label: 'Spanish', flag: '\uD83C\uDDEA\uD83C\uDDF8' },
  { code: 'es_419', label: 'Spanish (Latin America)', flag: '\uD83C\uDDF2\uD83C\uDDFD' },
  { code: 'fr', label: 'French', flag: '\uD83C\uDDEB\uD83C\uDDF7' },
  { code: 'pt', label: 'Portuguese', flag: '\uD83C\uDDF5\uD83C\uDDF9' },
  { code: 'pt_br', label: 'Portuguese (Brazil)', flag: '\uD83C\uDDE7\uD83C\uDDF7' },
  { code: 'id', label: 'Indonesian', flag: '\uD83C\uDDEE\uD83C\uDDE9' },
  { code: 'ar', label: 'Arabic', flag: '\uD83C\uDDF8\uD83C\uDDE6' },
  { code: 'de', label: 'German', flag: '\uD83C\uDDE9\uD83C\uDDEA' },
  { code: 'it', label: 'Italian', flag: '\uD83C\uDDEE\uD83C\uDDF9' },
  { code: 'ru', label: 'Russian', flag: '\uD83C\uDDF7\uD83C\uDDFA' },
  { code: 'tr', label: 'Turkish', flag: '\uD83C\uDDF9\uD83C\uDDF7' },
  { code: 'vi', label: 'Vietnamese', flag: '\uD83C\uDDFB\uD83C\uDDF3' },
  { code: 'pl', label: 'Polish', flag: '\uD83C\uDDF5\uD83C\uDDF1' },
  { code: 'th', label: 'Thai', flag: '\uD83C\uDDF9\uD83C\uDDED' },
  { code: 'uk', label: 'Ukrainian', flag: '\uD83C\uDDFA\uD83C\uDDE6' },
  { code: 'ko', label: 'Korean', flag: '\uD83C\uDDF0\uD83C\uDDF7' },
  { code: 'ja', label: 'Japanese', flag: '\uD83C\uDDEF\uD83C\uDDF5' },
  { code: 'zh', label: 'Chinese', flag: '\uD83C\uDDE8\uD83C\uDDF3' },
];

const RATING_WORDS = { safe: 0, suggestive: 16, erotica: 18, pornographic: 18 };
const STATUS_WORDS = { releasing: 'ONGOING', ongoing: 'ONGOING', completed: 'COMPLETED', hiatus: 'HIATUS', cancelled: 'CANCELLED', canceled: 'CANCELLED' };

const BROWSE_QUERY = `query($select: Title_Browse_Select) { get_title_browse_items(select: $select) { id data { id title authors content_rating_id genre_ids cover_url cover_local_url total_chapters } } }`;
const JUMP_QUERY = `query($select: Select_Comic_ChapterList_JumpList) { get_comic_chapterList_jumpList(select: $select) { items { id data { id dname title chaNum volNum datePublic dateCreate srcName } } } }`;

function wantedLanguages() {
  const raw = String(App.getSourceSetting('languages') || '').trim();
  let list = [];
  if (raw.charAt(0) === '[') {
    try {
      list = JSON.parse(raw);
    } catch (e) {
      list = [];
    }
  } else {
    list = raw.split(',');
  }
  list = list.filter((v) => typeof v === 'string').map((v) => v.trim().toLowerCase().replace('-', '_')).filter(Boolean);
  return list.length ? list : ['en'];
}

function flagOf(code) {
  const l = LANGUAGES.find((x) => x.code === code);
  return l ? l.flag : '';
}

function languageOfFlag(flag) {
  const l = LANGUAGES.find((x) => x.flag === flag);
  return l ? l.label : '';
}

function oneLine(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function absolute(path) {
  const p = String(path || '').trim();
  if (!p) return '';
  if (/^https?:\/\//.test(p)) return p;
  return p.charAt(0) === '/' ? SITE + p : '';
}

function ageOf(ratingWord) {
  return Object.prototype.hasOwnProperty.call(RATING_WORDS, ratingWord) ? RATING_WORDS[ratingWord] : 16;
}

const TOP_GENRES = ['adult', 'hentai', 'smut', 'sexual_violence'];
const LEANING_GENRES = ['ecchi', 'mature'];
function rateTitle(ratingWord, genreIds) {
  const ids = genreIds || [];
  if (ids.some((g) => TOP_GENRES.indexOf(g) >= 0)) return 18;
  const base = ageOf(ratingWord);
  if (base === 0 && ids.some((g) => LEANING_GENRES.indexOf(g) >= 0)) return 16;
  return base;
}

function genreIdsOf(labels) {
  return (labels || []).map((l) => {
    const hit = GENRES.find((g) => g[1].toLowerCase() === String(l).toLowerCase());
    return hit ? hit[0] : '';
  }).filter(Boolean);
}

function coverFor(data) {
  const local = absolute(data.cover_local_url);
  const thumb = /^https?:\/\//.test(String(data.cover_url || '')) ? data.cover_url : '';
  const m = /\.(\d+)\.webp$/.exec(local);
  const bytes = m ? Number(m[1]) : 0;
  if (local && thumb && bytes > 150000) return thumb;
  return local || thumb;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.pages = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map(([id, label]) => ({ id, label }));
  }

  async fetchText(url, options) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.requests.schedule(App.createRequest(Object.assign({ url, method: 'GET', headers: { 'User-Agent': UA } }, options || {})));
        if (response.status !== 429 && (response.status < 502 || response.status > 504)) return response;
        last = response;
      } catch (e) {
        if (attempt === 1) throw e;
      }
    }
    throw new Error(`XComic: HTTP ${last ? last.status : 0}`);
  }

  async graphql(query, variables) {
    const response = await this.fetchText(GQL, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, variables }) });
    let body;
    try {
      body = JSON.parse(response.data);
    } catch (e) {
      throw new Error(`XComic answered something that is not JSON (HTTP ${response.status})`);
    }
    if (!body || body.errors || !body.data) throw new Error(`XComic refused the request (HTTP ${response.status})`);
    return body.data;
  }

  async getHtml(path) {
    const response = await this.fetchText(SITE + path);
    if (response.status === 404) throw new Error('XComic: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`XComic: HTTP ${response.status}`);
    return String(response.data || '');
  }

  card(data) {
    const genres = Array.isArray(data.genre_ids) ? data.genre_ids.map(String) : [];
    const authors = Array.isArray(data.authors) ? data.authors.map(oneLine).filter(Boolean) : [];
    const card = {
      mangaId: String(data.id),
      title: oneLine(data.title),
      image: coverFor(data),
      medium: 'comics',
      tags: genres.map((g) => GENRE_LABEL[g] || '').filter(Boolean).slice(0, 6),
      ageRating: rateTitle(String(data.content_rating_id || '').toLowerCase(), genres),
    };
    if (authors.length) card.author = authors.join(', ');
    return card;
  }

  htmlCards(html) {
    const start = html.indexOf('<main');
    if (start < 0) throw new Error('XComic changed its search page (no main element)');
    const end = html.indexOf('<script', start);
    const $ = cheerio.load(html.slice(start, end > start ? end : html.length));
    const cards = [];
    const seen = new Set();
    $('a[href^="/title/"]').each((i, a) => {
      const id = String($(a).attr('href') || '').replace(/^\/title\//, '').split(/[?#]/)[0];
      if (!id || seen.has(id)) return;
      const root = $(a).closest('div.flex.border-b');
      const img = root.find('img').first();
      const title = oneLine(img.attr('alt') || root.find('a[href^="/title/"]').filter((j, x) => oneLine($(x).text())).first().text());
      if (!title) return;
      seen.add(id);
      let word = '';
      root.find('span').each((j, s) => {
        const t = oneLine($(s).text()).toLowerCase();
        if (!word && Object.prototype.hasOwnProperty.call(RATING_WORDS, t)) word = t;
      });
      const row = root.find('span').filter((j, s) => Object.prototype.hasOwnProperty.call(RATING_WORDS, oneLine($(s).text()).toLowerCase())).first().closest('div.flex-wrap');
      const labels = row.children('span').map((j, s) => oneLine($(s).text())).get().filter(Boolean);
      const card = { mangaId: id, title, image: absolute(img.attr('src')), medium: 'comics', tags: labels.slice(0, 6), ageRating: rateTitle(word, genreIdsOf(labels)) };
      const author = oneLine(root.find('div.text-sm.opacity-75').first().text());
      if (author) card.author = author;
      cards.push(card);
    });
    return cards;
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const page = (metadata && metadata.page) || 1;
    const feed = FEEDS.find((f) => f.id === ((request && request.feed) || FEEDS[0].id)) || FEEDS[0];
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const tagId = included.length ? String((included[0] && included[0].id) || included[0] || '') : '';
    const genre = tagId ? GENRES.find((g) => g[0] === tagId || g[1].toLowerCase() === tagId.toLowerCase()) : null;
    if (genre) {
      const params = [`genres_in=${encodeURIComponent(genre[0])}`];
      if (query) params.push(`word=${encodeURIComponent(query)}`);
      params.push(`sortby=${query ? 'score' : feed.htmlSort}`, `page=${page}`);
      const cards = this.htmlCards(await this.getHtml(`/search?${params.join('&')}`));
      return { results: cards, metadata: cards.length >= HTML_PAGE ? { page: page + 1 } : undefined };
    }
    const select = { size: PAGE_SIZE, page };
    if (query) select.word = query;
    else select.sortby = feed.sort;
    const data = await this.graphql(BROWSE_QUERY, { select });
    const items = Array.isArray(data.get_title_browse_items) ? data.get_title_browse_items : [];
    const results = [];
    for (const it of items) {
      const d = it && it.data;
      if (!d || !d.id || !oneLine(d.title)) continue;
      results.push(this.card(d));
    }
    return { results, metadata: items.length >= PAGE_SIZE ? { page: page + 1 } : undefined };
  }

  titlePage(mangaId) {
    const id = String(mangaId);
    const hit = this.pages.get(id);
    if (hit && Date.now() - hit.at < 300000) return hit.promise;
    const promise = this.getHtml(`/title/${encodeURIComponent(id)}`).then((html) => this.parseTitle(html, id));
    this.pages.set(id, { at: Date.now(), promise });
    promise.catch(() => {
      const now = this.pages.get(id);
      if (now && now.promise === promise) this.pages.delete(id);
    });
    if (this.pages.size > 40) {
      const oldest = this.pages.keys().next().value;
      this.pages.delete(oldest);
    }
    return promise;
  }

  parseTitle(html, id) {
    const start = html.indexOf('<main');
    if (start < 0) throw new Error('XComic: title page has no main element');
    const end = html.indexOf('<script', start);
    const $ = cheerio.load(html.slice(start, end > start ? end : html.length));
    const title = oneLine($('h1 a').first().text() || $('h1').first().text());
    if (!title) throw new Error('XComic: title not found');
    const section = $('section').first();
    const top = $('main').first();
    const cover = absolute($('img[src^="/_f/"]').first().attr('src'));
    const ratingSpan = top.find('span').filter((i, s) => !$(s).closest('section').length && Object.prototype.hasOwnProperty.call(RATING_WORDS, oneLine($(s).text()).toLowerCase())).first();
    const ratingWord = oneLine(ratingSpan.text()).toLowerCase();
    const row = ratingSpan.closest('div.flex-wrap');
    const labels = row.children('span').map((i, s) => oneLine($(s).text())).get().filter(Boolean);
    let status = 'UNKNOWN';
    row.children('div').each((i, d) => {
      const t = oneLine($(d).text()).toLowerCase();
      if (Object.prototype.hasOwnProperty.call(STATUS_WORDS, t)) status = STATUS_WORDS[t];
    });
    const people = [];
    top.find('a[href^="/search?word="]').each((i, a) => {
      const name = oneLine($(a).text());
      if (name && people.indexOf(name) < 0) people.push(name);
    });
    const tropes = [];
    top.find('a[href^="/tag/"]').each((i, a) => {
      const name = oneLine($(a).text());
      if (name && tropes.indexOf(name) < 0) tropes.push(name);
    });
    const alt = [];
    top.find('ul li').each((i, li) => {
      const t = oneLine($(li).text());
      if (t && t !== title && alt.indexOf(t) < 0 && alt.length < 3) alt.push(t);
    });
    let desc = $('div.prose').first().text().replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (alt.length) desc = `${desc}${desc ? '\n\n' : ''}Also known as: ${alt.join(' / ')}`;
    const sources = [];
    const seen = new Set();
    section.find('a[href^="/source/"]').each((i, a) => {
      const sid = String($(a).attr('href') || '').replace(/^\/source\//, '').split(/[?#]/)[0];
      if (!sid || seen.has(sid)) return;
      seen.add(sid);
      const box = $(a).closest('div[class*="border-base-300"]');
      const text = oneLine(box.text());
      const count = /(\d+)\s+chapters/.exec(text);
      const flag = oneLine(box.find('.font-family-NotoColorEmoji').first().text());
      const badge = oneLine(box.find('div.absolute span').filter((j, s) => !/^#/.test(oneLine($(s).text())) && !$(s).children().length).last().text());
      sources.push({ id: sid, flag, count: count ? Number(count[1]) : 0, group: badge });
    });
    const info = {
      title,
      image: cover,
      desc: desc || undefined,
      status,
      tags: labels.slice(0, 10).concat(tropes).filter((t, i, all) => all.indexOf(t) === i),
      webURL: `${SITE}/title/${id}`,
      medium: 'comics',
      ageRating: rateTitle(ratingWord, genreIdsOf(labels)),
    };
    if (people.length) info.author = people.join(', ');
    return { info, sources };
  }

  async getMangaDetails(mangaId) {
    const page = await this.titlePage(mangaId);
    return { mangaInfo: page.info };
  }

  async getChapters(mangaId) {
    const page = await this.titlePage(mangaId);
    if (!page.sources.length) throw new Error('XComic has no sources for this title yet');
    let flags = wantedLanguages().map(flagOf).filter((f, i, all) => f && all.indexOf(f) === i && page.sources.some((s) => s.flag === f));
    let fallback = false;
    if (!flags.length) {
      const totals = new Map();
      for (const s of page.sources) totals.set(s.flag, (totals.get(s.flag) || 0) + s.count);
      let best = '';
      for (const [flag, total] of totals) if (!best || total > totals.get(best)) best = flag;
      flags = [best];
      fallback = true;
    }
    const showLanguage = fallback || flags.length > 1;
    const plan = flags.map((flag, order) => ({ flag, order, sources: page.sources.filter((s) => s.flag === flag).sort((a, b) => b.count - a.count).slice(0, MAX_SOURCES) }));
    const lists = await Promise.all(
      plan.map(async (lang) => ({
        lang,
        sourceLists: await Promise.all(
          lang.sources.map(async (source) => {
            const data = await this.graphql(JUMP_QUERY, { select: { comic_id: source.id } });
            const items = data.get_comic_chapterList_jumpList && data.get_comic_chapterList_jumpList.items;
            return { source, items: Array.isArray(items) ? items : [] };
          }),
        ),
      })),
    );
    const rows = [];
    for (const { lang, sourceLists } of lists) {
      const taken = new Set();
      for (const { source, items } of sourceLists) {
        const newest = new Map();
        for (const it of items) {
          const d = it && it.data;
          const cid = String((d && d.id) || (it && it.id) || '');
          if (!cid) continue;
          const num = Number(d && d.chaNum);
          const key = Number.isFinite(num) ? String(num) : `id:${cid}`;
          const date = Number((d && (d.datePublic || d.dateCreate)) || 0);
          const old = newest.get(key);
          if (!old || date >= old.date) newest.set(key, { cid, d: d || {}, num, key, date });
        }
        const mine = [];
        for (const m of newest.values()) if (!taken.has(m.key)) mine.push(m);
        for (const m of mine) {
          taken.add(m.key);
          const title = oneLine(m.d.title);
          const label = oneLine(m.d.dname) || (Number.isFinite(m.num) ? `Chapter ${m.num}` : 'Chapter');
          const row = { id: m.cid, chapterId: m.cid, name: title && title.toLowerCase() !== label.toLowerCase() ? `${label}: ${title}` : label, order: lang.order };
          if (Number.isFinite(m.num)) row.number = m.num;
          const volume = Number(m.d.volNum);
          if (m.d.volNum !== null && m.d.volNum !== undefined && m.d.volNum !== '' && Number.isFinite(volume)) row.volume = String(volume);
          if (Number.isFinite(m.date) && m.date > 0) row.time = m.date;
          const group = [showLanguage ? languageOfFlag(lang.flag) || lang.flag : '', source.group || oneLine(m.d.srcName)].filter(Boolean).join(' ');
          if (group) row.group = group;
          rows.push(row);
        }
      }
    }
    if (!rows.length) throw new Error('XComic has no chapters in the chosen languages for this title yet');
    rows.sort((a, b) => (b.number === undefined ? -1 : b.number) - (a.number === undefined ? -1 : a.number) || a.order - b.order || (b.time || 0) - (a.time || 0));
    for (const row of rows) delete row.order;
    return rows;
  }

  async getChapterDetails(mangaId, chapterId) {
    const html = await this.getHtml(`/chapter/${encodeURIComponent(String(chapterId))}`);
    const marker = '"imageUrls",4,[';
    const at = html.indexOf(marker);
    if (at < 0) throw new Error('XComic has no pages for this chapter yet');
    const close = html.indexOf(']', at + marker.length);
    const inner = html.slice(at + marker.length, close);
    const pages = [];
    const token = /0,("(?:[^"\\]|\\.)*")(,|$)/g;
    let consumed = 0;
    let m;
    while ((m = token.exec(inner)) !== null) {
      if (m.index !== consumed) throw new Error('XComic changed its page list format');
      consumed = token.lastIndex;
      let url = '';
      try {
        url = JSON.parse(m[1]);
      } catch (e) {
        url = '';
      }
      if (/^https?:\/\//.test(url)) pages.push(url);
    }
    if (consumed !== inner.length) throw new Error('XComic changed its page list format');
    if (!pages.length) throw new Error('XComic has no pages for this chapter yet');
    return { id: chapterId, mangaId, pages };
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
