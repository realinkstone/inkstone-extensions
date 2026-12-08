const SITE_BASE = 'https://www.dreame.com';
const API_BASE = 'https://wap-api.dreame.com';

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const LOCKED_CHAPTER_TEXT =
  "This chapter is a Dreame paid/coins-only chapter; only a short preview could be shown above. Read the rest on dreame.com or in the official Dreame app.";
const EMPTY_CHAPTER_TEXT = "This chapter's text could not be loaded from Dreame right now.";

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function cleanText(text) {
  return decodeEntities(String(text || '')).replace(/\s+/g, ' ').trim();
}

function cleanParagraphs(text) {
  return decodeEntities(String(text || ''))
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripTags(text) {
  return String(text || '').replace(/<[^>]+>/g, '');
}

function withPage(url, page) {
  if (!page || page <= 1) return url;
  return `${url}${url.indexOf('?') === -1 ? '?' : '&'}page=${page}`;
}

function parseNextData(html) {
  const $ = cheerio.load(html);
  const raw = $('#__NEXT_DATA__').first().html();
  if (!raw) throw new Error('Dreame: __NEXT_DATA__ not found on page');
  return JSON.parse(raw);
}

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  iexcl: '¡', cent: '¢', pound: '£', curren: '¤', yen: '¥',
  brvbar: '¦', sect: '§', uml: '¨', copy: '©', ordf: 'ª',
  laquo: '«', not: '¬', shy: '­', reg: '®', macr: '¯',
  deg: '°', plusmn: '±', sup2: '²', sup3: '³', acute: '´',
  micro: 'µ', para: '¶', middot: '·', cedil: '¸', sup1: '¹',
  ordm: 'º', raquo: '»', frac14: '¼', frac12: '½', frac34: '¾',
  iquest: '¿',
  Agrave: 'À', Aacute: 'Á', Acirc: 'Â', Atilde: 'Ã', Auml: 'Ä',
  Aring: 'Å', AElig: 'Æ', Ccedil: 'Ç', Egrave: 'È', Eacute: 'É',
  Ecirc: 'Ê', Euml: 'Ë', Igrave: 'Ì', Iacute: 'Í', Icirc: 'Î',
  Iuml: 'Ï', ETH: 'Ð', Ntilde: 'Ñ', Ograve: 'Ò', Oacute: 'Ó',
  Ocirc: 'Ô', Otilde: 'Õ', Ouml: 'Ö', times: '×', Oslash: 'Ø',
  Ugrave: 'Ù', Uacute: 'Ú', Ucirc: 'Û', Uuml: 'Ü', Yacute: 'Ý',
  THORN: 'Þ', szlig: 'ß',
  agrave: 'à', aacute: 'á', acirc: 'â', atilde: 'ã', auml: 'ä',
  aring: 'å', aelig: 'æ', ccedil: 'ç', egrave: 'è', eacute: 'é',
  ecirc: 'ê', euml: 'ë', igrave: 'ì', iacute: 'í', icirc: 'î',
  iuml: 'ï', eth: 'ð', ntilde: 'ñ', ograve: 'ò', oacute: 'ó',
  ocirc: 'ô', otilde: 'õ', ouml: 'ö', divide: '÷', oslash: 'ø',
  ugrave: 'ù', uacute: 'ú', ucirc: 'û', uuml: 'ü', yacute: 'ý',
  thorn: 'þ', yuml: 'ÿ',
  OElig: 'Œ', oelig: 'œ', Scaron: 'Š', scaron: 'š', Yuml: 'Ÿ',
  ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', sbquo: '‚',
  ldquo: '“', rdquo: '”', bdquo: '„', dagger: '†', Dagger: '‡',
  bull: '•', hellip: '…', permil: '‰', prime: '′', Prime: '″',
  lsaquo: '‹', rsaquo: '›', euro: '€', trade: '™',
};

function decodeEntities(text) {
  return String(text || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-zA-Z]+);/g, (full, name) =>
      Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : full
    );
}

function chapterHtmlToText(html) {
  if (!html) return '';
  const text = decodeEntities(
    String(html)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<[^>]+>/g, '')
  );
  return text
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function trimToLastSentence(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return '';
  let lastEnd = -1;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '.' || ch === '!' || ch === '?' || ch === '…') {
      lastEnd = i;
    }
  }
  if (lastEnd === -1) return trimmed;
  let end = lastEnd + 1;
  while (end < trimmed.length && /["')’”]/.test(trimmed[end])) end += 1;
  return trimmed.slice(0, end);
}

function mapSearchItem(raw) {
  const id = String(raw.id);
  const manga = {
    mangaId: id,
    title: cleanText(stripTags(raw.name)) || id,
    image: raw.coverUrl || undefined,
    webURL: `${SITE_BASE}/story/${id}`,
    medium: 'novel',
  };
  const author = cleanText(raw.authorName);
  if (author) manga.author = author;
  const summary = cleanText(stripTags(raw.descr));
  if (summary) manga.summary = summary;
  if (Array.isArray(raw.tags) && raw.tags.length) {
    const tags = raw.tags.map((t) => cleanText(stripTags(t))).filter(Boolean);
    if (tags.length) manga.tags = tags;
  }
  return manga;
}

function mapGenreItem(raw) {
  const id = String(raw.id);
  const manga = {
    mangaId: id,
    title: cleanText(raw.name) || id,
    image: raw.cover_url || raw.s_cover_url || undefined,
    webURL: `${SITE_BASE}/story/${id}`,
    medium: 'novel',
  };
  const author = cleanText(raw.author_name);
  if (author) manga.author = author;
  const summary = cleanText(raw.descr);
  if (summary) manga.summary = summary;
  if (Array.isArray(raw.tags) && raw.tags.length) {
    const tags = raw.tags.map((t) => cleanText(t && t.name)).filter(Boolean);
    if (tags.length) manga.tags = tags;
  } else if (raw.categories && raw.categories.name) {
    manga.tags = [cleanText(raw.categories.name)];
  }
  if (typeof raw.read_num === 'number') manga.views = raw.read_num;
  return manga;
}

function mapRankingItem(raw) {
  const id = String(raw.id);
  const manga = {
    mangaId: id,
    title: cleanText(raw.name) || id,
    image: raw.cover_url || undefined,
    webURL: `${SITE_BASE}/story/${id}`,
    medium: 'novel',
  };
  const author = cleanText(raw.author_name);
  if (author) manga.author = author;
  const summary = cleanText(raw.descr);
  if (summary) manga.summary = summary;
  if (typeof raw.read_num === 'number') manga.views = raw.read_num;
  return manga;
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'ranking-6112', name: 'Moon Ticket' },
      { id: 'ranking-6113', name: 'Best Sellers' },
      { id: 'ranking-6114', name: 'Rising Stars' },
      { id: 'ranking-6115', name: 'New Releases' },
      { id: 'ranking-6116', name: 'Completed' },
      { id: 'ranking-6117', name: 'Must Reads' },
    ];
  }

  async getSearchTags() {
    try {
      const html = await this.requestHTML(`${SITE_BASE}/search.html`);
      const data = parseNextData(html);
      const genres = (data.props && data.props.pageProps && data.props.pageProps.genres) || [];
      return genres
        .filter((g) => String(g.id) !== '-1')
        .map((g) => ({ id: String(g.id), label: cleanText(g.title) }))
        .filter((t) => t.id && t.label);
    } catch (e) {
      console.error('Dreame getSearchTags failed:', e);
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') {
      return { results: [] };
    }

    const page = (metadata && metadata.page) || 1;
    const query = cleanText(request && request.title);

    try {
      if (query) {
        const url = `${API_BASE}/search/getsearch?${qs({ kw: query, pn: page })}`;
        const json = await this.requestJSON(url);
        if (!json || json.errno !== 0 || !json.data) {
          throw new Error(`Dreame: search failed (errno ${json && json.errno})`);
        }
        const list = Array.isArray(json.data.novelList) ? json.data.novelList : [];
        const results = list.map(mapSearchItem);
        return {
          results,
          metadata: results.length > 0 ? { page: page + 1 } : undefined,
        };
      }

      const tagId =
        request && request.includedTags && request.includedTags[0] && request.includedTags[0].id;
      if (tagId) {
        const url = withPage(`${SITE_BASE}/all-genres/${encodeURIComponent(tagId)}-genre.html`, page);
        const html = await this.requestHTML(url);
        const data = parseNextData(html);
        const genreData = (data.props && data.props.pageProps && data.props.pageProps.genreData) || {};
        const list = genreData.list || [];
        const total = typeof genreData.total === 'number' ? genreData.total : 0;
        const results = list.map(mapGenreItem);
        return {
          results,
          metadata: results.length > 0 && page * 10 < total ? { page: page + 1 } : undefined,
        };
      }

      const feed = (request && request.feed) || 'ranking-6112';
      const rankId = feed.indexOf('ranking-') === 0 ? feed.slice('ranking-'.length) : '6112';
      const url = withPage(`${SITE_BASE}/ranking/${encodeURIComponent(rankId)}`, page);
      const html = await this.requestHTML(url);
      const data = parseNextData(html);
      const info = (data.props && data.props.pageProps && data.props.pageProps.info) || {};
      const list = info.list || [];
      const pager = info.pager || {};
      const totalpage = typeof pager.totalpage === 'number' ? pager.totalpage : 0;
      const results = list.map(mapRankingItem);
      return {
        results,
        metadata: results.length > 0 && page < totalpage ? { page: page + 1 } : undefined,
      };
    } catch (e) {
      console.error('Dreame getSearchResults failed:', e);
      throw e;
    }
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/story/${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url);
    const data = parseNextData(html);
    const novelInfo = data.props && data.props.pageProps && data.props.pageProps.novelInfo;
    const n = novelInfo && novelInfo.novel;
    if (!n) {
      throw new Error('Dreame: manga not found');
    }

    const tags = Array.isArray(n.tag)
      ? n.tag.map((t) => cleanText((t && (t.name || t.tag_name)) || '')).filter(Boolean)
      : [];

    const mangaInfo = {
      mangaId: String(mangaId),
      title: cleanText(n.name) || String(mangaId),
      image: n.cover_url || n.s_cover_url || undefined,
      status: 'UNKNOWN',
      desc: cleanParagraphs(n.descr),
      tags,
      webURL: url,
      medium: 'novel',
    };
    const author = cleanText(n.author_name);
    if (author) mangaInfo.author = author;
    const chapterNum = Number(n.chapter_num);
    if (Number.isFinite(chapterNum) && chapterNum > 0) mangaInfo.chapters = chapterNum;
    const readNum = Number(n.read_num);
    if (Number.isFinite(readNum)) mangaInfo.views = readNum;
    const score = Number(n.score);
    if (Number.isFinite(score) && score > 0) mangaInfo.rating = score;

    return { mangaInfo };
  }

  async getChapters(mangaId) {
    try {
      const url = `${API_BASE}/novel/getcatelog?${qs({ nid: mangaId })}`;
      const json = await this.requestJSON(url);
      if (!json || json.errno !== 0 || !json.data || !json.data.pager) {
        throw new Error(`Dreame: chapter catalog failed (errno ${json && json.errno})`);
      }
      const list = Array.isArray(json.data.pager.chap_list) ? json.data.pager.chap_list : [];

      return list.map((c, index) => {
        const id = String(c.encode_id || c.id || '');
        return {
          id,
          chapterId: id,
          name: cleanText(c.title) || `Chapter ${index + 1}`,
          number: index + 1,
        };
      });
    } catch (e) {
      console.error('Dreame getChapters failed:', e);
      throw e;
    }
  }

  async getChapterDetails(mangaId, chapterId) {
    try {
      const url = `${API_BASE}/novel/getChapter?${qs({ cid: chapterId, bid: mangaId })}`;
      const json = await this.requestJSON(url);
      if (!json || json.errno !== 0 || !json.data) {
        throw new Error(`Dreame: chapter fetch failed (errno ${json && json.errno})`);
      }

      const info = json.data;
      const isFree = Number(info.is_free) === 1 || info.is_free === true;
      const decoded = chapterHtmlToText(App.base64Decode(info.content || ''));

      let text;
      if (isFree) {
        text = decoded || EMPTY_CHAPTER_TEXT;
      } else {
        const preview = trimToLastSentence(decoded);
        text = preview ? `${preview}\n\n${LOCKED_CHAPTER_TEXT}` : LOCKED_CHAPTER_TEXT;
      }

      return { id: chapterId, mangaId, pages: [], text };
    } catch (e) {
      console.error('Dreame getChapterDetails failed:', e);
      throw e;
    }
  }

  async requestHTML(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`Dreame HTTP ${response.status}`);
    }
    return response.data;
  }

  async requestJSON(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: {
        'User-Agent': UA,
        Accept: 'application/json',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`Dreame API HTTP ${response.status}`);
    }
    return JSON.parse(response.data);
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /assets\.dreame\.com\/.*@\d+w_\d+h\.webp$/.test(u),
      low: (u) => u.replace(/@\d+w_\d+h\.webp$/, '@200w_286h.webp'),
      high: (u) => u.replace(/@\d+w_\d+h\.webp$/, '@720w_1030h.webp'),
    },
  ];
  const hostOf = (u) => (/^https?:\/\/([^/?#]+)/i.exec(u) || [])[1];
  const made = new Set();
  const swap = (url, level, kind) => {
    if (typeof url !== 'string' || made.has(level + url)) return url;
    let out = url;
    for (const rule of RULES) {
      if (rule[level] && (!rule.hosts || rule.hosts.includes(hostOf(out))) && rule.match(out)) out = rule[level](out, kind);
    }
    if (out !== url) made.add(level + out);
    return out;
  };
  const resize = (item, level) => {
    if (!item) return item;
    const copy = Object.assign({}, item);
    if (copy.image) copy.image = swap(copy.image, level, 'image');
    if (copy.backdrop) copy.backdrop = swap(copy.backdrop, level, 'backdrop');
    return copy;
  };
  const wrap = (name, apply) => {
    const original = Source.prototype[name];
    Source.prototype[name] = async function (...args) {
      const result = await original.apply(this, args);
      const level = App.getSourceSetting('coverQuality');
      return result && (level === 'low' || level === 'high') ? apply(result, level) : result;
    };
  };
  wrap('getSearchResults', (result, level) =>
    Array.isArray(result.results) ? Object.assign({}, result, { results: result.results.map((item) => resize(item, level)) }) : result);
  wrap('getMangaDetails', (result, level) =>
    result.mangaInfo ? Object.assign({}, result, { mangaInfo: resize(result.mangaInfo, level) }) : result);
})();

;(function () {
  var Source = module.exports && module.exports.Source;
  if (typeof Source !== 'function') return;

  var FLAGS = {"check":true,"explicit":false};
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
