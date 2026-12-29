const SITE = 'https://onisaga.com';
const MEDIA = 'https://media.onisaga.com';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const LIMIT = 60;
const RATINGS = ['safe', 'suggestive'];

const EXCLUDED_WORDS =
  /\b(?:loli|lolis|lolita|lolicon|shota|shotas|shotacon|underage|toddlercon)\b|child prostitut|child child|childlike|pedo|preteen/i;
const EXCLUDED_FALLBACK = [
  'childlike-male-lead',
  'childlike-female-lead',
  'loli-female-lead',
  'shota-protagonist',
  'loli-protagonist',
  'lolita',
  'underage-seme',
  'child-prostitute',
  'childlike-uke',
  'shota-uke',
  'child-child-relationship',
  'legal-shota',
  'legal-loli',
  'loli-mother',
  'shota-seme',
];

const LANGUAGES = {
  en: 'English',
  ja: 'Japanese',
  'pt-BR': 'Portuguese (Brazil)',
  'es-419': 'Spanish (Latin America)',
  es: 'Spanish',
  fr: 'French',
};

function cleanText(text) {
  return String(text === undefined || text === null ? '' : text)
    .replace(/\s+/g, ' ')
    .trim();
}

function mapStatus(value) {
  switch (String(value || '').toLowerCase()) {
    case 'releasing':
      return 'ONGOING';
    case 'completed':
      return 'COMPLETED';
    case 'hiatus':
      return 'HIATUS';
    case 'cancelled':
      return 'CANCELLED';
    default:
      return 'UNKNOWN';
  }
}

function ageOf(rating) {
  switch (String(rating || '').toLowerCase()) {
    case 'suggestive':
      return 16;
    case 'mature':
    case 'explicit':
      return 18;
    default:
      return 0;
  }
}

function coverOf(url, width) {
  const text = String(url || '');
  if (!/^https:\/\/media\.onisaga\.com\/api\/covers\//.test(text)) return undefined;
  return `${text.replace(/[?&]w=\d+/, '')}${text.indexOf('?') === -1 ? '?' : '&'}w=${width}`;
}

function markdownToText(text) {
  return cleanText(
    String(text || '')
      .replace(/\(Source:[^)]*\)/gi, ' ')
      .replace(/[*_`#>]+/g, ' ')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'),
  );
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 4 } });
    this.excluded = null;
  }

  getSourceFeeds() {
    return [
      { id: 'updated', name: 'Latest update' },
      { id: 'new', name: 'New on site' },
      { id: 'published', name: 'First published' },
      { id: 'title', name: 'Title A-Z' },
      { id: 'manga', name: 'Manga' },
      { id: 'manhwa', name: 'Manhwa' },
      { id: 'manhua', name: 'Manhua' },
      { id: 'completed', name: 'Completed' },
    ];
  }

  async getSearchTags() {
    try {
      const rows = await this.taxonomy();
      return rows
        .filter((row) => row && row.group === 'genre' && row.slug && row.name)
        .map((row) => ({ id: String(row.slug), label: cleanText(row.name) }));
    } catch (e) {
      if (e && e.kind === 'challenge') throw e;
      console.error('OniSaga getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') return { results: [] };
    const query = cleanText(request && request.title);
    const feed = (request && request.feed) || 'updated';
    const includedTags = ((request && request.includedTags) || []).map((tag) => tag && tag.id).filter(Boolean);

    const payload = { limit: LIMIT, facets: false, ratings: RATINGS };
    if (query) {
      payload.q = query;
      payload.sort = 'relevance';
    } else if (['updated', 'new', 'published', 'title'].indexOf(feed) !== -1) {
      payload.sort = feed;
    } else {
      payload.sort = 'updated';
    }
    if (['manga', 'manhwa', 'manhua'].indexOf(feed) !== -1) payload.origin = [feed];
    if (feed === 'completed') payload.status = ['completed'];
    if (includedTags.length) payload.genres = { include: includedTags };
    payload.tags = { exclude: await this.excludedTags() };
    if (metadata && metadata.cursor) payload.cursor = metadata.cursor;

    const body = await this.rpc('browse', payload);
    const items = body && Array.isArray(body.items) ? body.items : [];
    const results = [];
    items.forEach((item) => {
      if (!item || !item.slug || !item.title) return;
      const manga = {
        mangaId: String(item.slug),
        title: cleanText(item.title),
        webURL: `${SITE}/title/${encodeURIComponent(item.slug)}`,
        medium: 'comics',
        ageRating: ageOf(item.contentRating),
      };
      const image = coverOf(item.coverUrl, 240);
      if (image) manga.image = image;
      const synopsis = markdownToText(item.synopsis);
      if (synopsis) manga.summary = synopsis.slice(0, 280);
      if (item.publicationStatus === 'completed') manga.completed = true;
      if (item.startDate) manga.year = String(item.startDate).slice(0, 4);
      results.push(manga);
    });
    const next = body && body.nextCursor;
    return { results, metadata: next && results.length ? { cursor: next } : undefined };
  }

  async getMangaDetails(mangaId) {
    const slug = String(mangaId);
    const d = await this.rpc('detail', { slug });
    if (!d || !d.canonical_title) throw new Error('OniSaga: title not found');

    const terms = Array.isArray(d.terms) ? d.terms : [];
    const tags = [];
    terms.forEach((term) => {
      if (!term || !term.name) return;
      if (['genre', 'theme', 'tag', 'content_warning'].indexOf(term.group) === -1) return;
      const name = cleanText(term.name);
      if (name && tags.indexOf(name) === -1) tags.push(name);
    });
    const people = [];
    (Array.isArray(d.credits) ? d.credits : []).forEach((credit) => {
      if (!credit || !credit.name) return;
      if (['original_creator', 'story', 'art', 'story_and_art'].indexOf(credit.role) === -1) return;
      const name = cleanText(credit.name);
      if (name && people.indexOf(name) === -1) people.push(name);
    });
    const alt = [];
    (Array.isArray(d.titles) ? d.titles : []).forEach((one) => {
      const name = cleanText(one && (one.title || one.name));
      if (name && alt.indexOf(name) === -1 && name !== cleanText(d.canonical_title)) alt.push(name);
    });

    const mangaInfo = {
      title: cleanText(d.canonical_title),
      desc: markdownToText(d.synopsis_md),
      status: mapStatus(d.publication_status),
      tags,
      webURL: `${SITE}/title/${encodeURIComponent(slug)}`,
      medium: 'comics',
      ageRating: ageOf(d.content_rating),
    };
    const image = coverOf(`${MEDIA}/api/covers/${encodeURIComponent(slug)}?mv=${d.metadata_version || 0}`, 480);
    if (image) mangaInfo.image = image;
    if (people.length) mangaInfo.author = people.join(', ');
    if (alt.length) mangaInfo.altTitles = alt.slice(0, 12);
    if (d.start_date) mangaInfo.year = String(d.start_date).slice(0, 4);
    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const slug = String(mangaId);
    const found = [];
    const seen = {};
    let address = `${SITE}/title/${encodeURIComponent(slug)}?chapters=all`;
    for (let page = 0; page < 60 && address; page++) {
      const html = await this.html(address);
      const $ = cheerio.load(html);
      $('[data-unit]').each((_, el) => {
        const unit = $(el);
        const release = cleanText(unit.attr('data-releases')).split(',')[0];
        if (!release || seen[release]) return;
        const text = cleanText(unit.text());
        const numberMatch = text.match(/Ch\s*([0-9]+(?:\.[0-9]+)?)/i);
        const number = numberMatch ? parseFloat(numberMatch[1]) : NaN;
        let name = cleanText(unit.find('[id$="-t"]').first().text());
        if (!name) name = cleanText(unit.attr('aria-label'));
        if (!name) name = Number.isFinite(number) ? `Chapter ${numberMatch[1]}` : `Release ${release}`;
        const chapter = { id: release, chapterId: release, name, number: Number.isFinite(number) ? number : found.length + 1 };
        const stamp = Date.parse(unit.find('time').first().attr('datetime') || '');
        if (!Number.isNaN(stamp)) chapter.time = stamp;
        seen[release] = true;
        found.push(chapter);
      });
      let next = '';
      $('a[href]').each((_, el) => {
        if (next) return;
        if (/^\s*Next \d+ chapters/i.test($(el).text())) next = $(el).attr('href') || '';
      });
      address = next ? (/^https?:/.test(next) ? next : SITE + next) : '';
    }
    if (!found.length) throw new Error('OniSaga: this title lists no chapters');
    found.sort((a, b) => a.number - b.number);
    return found;
  }

  async getChapterDetails(mangaId, chapterId) {
    const slug = String(mangaId);
    let html = await this.html(`${SITE}/read/${encodeURIComponent(slug)}/${encodeURIComponent(chapterId)}`);
    const wanted = this.language();
    if (wanted !== 'default') {
      const other = this.languageAddress(html, wanted);
      if (other) html = await this.html(SITE + other);
    }
    const pages = this.pagesOf(html);
    if (!pages.length) throw new Error('OniSaga: no pages found in this chapter');
    return { id: chapterId, mangaId, pages, referer: SITE + '/' };
  }

  language() {
    let value = 'en';
    try {
      value = App.getSourceSetting('language') || 'en';
    } catch (e) {
      value = 'en';
    }
    return String(value);
  }

  languageAddress(html, code) {
    const text = String(html).replace(/\\+"/g, '"').replace(/\\+u0026/g, '&');
    const re = /"language":"([A-Za-z0-9-]+)","label":"[^"]*","href":"(\/read\/[^"]+)","current":(true|false)/g;
    let match;
    while ((match = re.exec(text))) {
      if (match[1] === code) return match[3] === 'true' ? '' : match[2];
    }
    return '';
  }

  pagesOf(html) {
    const re =
      /https:\/\/media\.onisaga\.com\/api\/media\/[0-9a-f-]{36}\?k=p(?:\\+u0026|&amp;|&)r=\d+(?:\\+u0026|&amp;|&)n=\d+(?:\\+u0026|&amp;|&)p=\w+(?:\\+u0026|&amp;|&)pv=\d+(?:\\+u0026|&amp;|&)e=\d+(?:\\+u0026|&amp;|&)g=[0-9a-f]+\.[A-Za-z0-9_-]+/g;
    const pages = [];
    (String(html).match(re) || []).forEach((raw) => {
      const url = raw.replace(/\\+u0026/g, '&').replace(/&amp;/g, '&');
      if (pages.indexOf(url) === -1) pages.push(url);
    });
    return pages;
  }

  async taxonomy() {
    if (!this.taxonomyRows) this.taxonomyRows = this.rpc('taxonomy', {});
    try {
      return await this.taxonomyRows;
    } catch (e) {
      this.taxonomyRows = null;
      throw e;
    }
  }

  async excludedTags() {
    if (this.excluded) return this.excluded;
    try {
      const rows = await this.taxonomy();
      const list = (Array.isArray(rows) ? rows : [])
        .filter((row) => row && row.group === 'tag' && EXCLUDED_WORDS.test(String(row.slug || '').replace(/-/g, ' ')))
        .map((row) => String(row.slug));
      this.excluded = list.length ? list : EXCLUDED_FALLBACK;
    } catch (e) {
      if (e && e.kind === 'challenge') throw e;
      this.excluded = EXCLUDED_FALLBACK;
    }
    return this.excluded;
  }

  challenge() {
    return { message: "OniSaga: Cloudflare's check page came back instead of the site", kind: 'challenge', origin: SITE };
  }

  isCheck(response) {
    const head = String(response.data || '').slice(0, 4000);
    if (/<title>\s*Just a moment/i.test(head)) return true;
    return response.status === 403 && /cf-mitigated/i.test(JSON.stringify(response.headers || {}));
  }

  async rpc(name, payload) {
    const response = await this.requests.schedule(
      App.createRequest({
        url: `${SITE}/api/rpc/catalog/${name}`,
        method: 'POST',
        headers: { 'User-Agent': UA, Accept: 'application/json', 'Content-Type': 'application/json', Referer: SITE + '/browse', Origin: SITE },
        body: JSON.stringify({ json: payload }),
      }),
    );
    if (this.isCheck(response)) throw this.challenge();
    if (response.status === 404) throw new Error('OniSaga: not found');
    if (response.status < 200 || response.status >= 300) throw new Error(`OniSaga HTTP ${response.status}`);
    let data = response.data;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch (e) {
        throw new Error('OniSaga: the catalog did not answer with JSON');
      }
    }
    return data && data.json !== undefined ? data.json : data;
  }

  async html(url) {
    const response = await this.requests.schedule(
      App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA, Referer: SITE + '/' } }),
    );
    if (this.isCheck(response)) throw this.challenge();
    if (response.status === 404) throw new Error('OniSaga: page not found');
    if (response.status < 200 || response.status >= 300) throw new Error(`OniSaga HTTP ${response.status}`);
    return String(response.data || '');
  }
}

module.exports = { Source };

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
