const SITE = 'https://nanaseproject.com';
const STATUS = { ongoing: 'ONGOING', publishing: 'ONGOING', 'en emisión': 'ONGOING', completed: 'COMPLETED', finished: 'COMPLETED', finalizado: 'COMPLETED', hiatus: 'HIATUS', paused: 'HIATUS', cancelled: 'CANCELLED', dropped: 'CANCELLED' };
const ADULT = ['hentai', 'smut', 'adulto', '+18', 'erotico', 'erótico'];

function flight(html) {
  const re = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g;
  let out = '';
  let m;
  while ((m = re.exec(html))) out += JSON.parse(`"${m[1]}"`);
  return out;
}

function valueAfter(text, key) {
  const at = text.indexOf(key);
  if (at < 0) return undefined;
  let i = at + key.length;
  while (text[i] === ' ') i++;
  const open = text[i];
  if (open !== '{' && open !== '[') {
    const m = /^-?\d+(\.\d+)?/.exec(text.slice(i));
    return m ? Number(m[0]) : undefined;
  }
  let depth = 0;
  let quoted = false;
  for (let j = i; j < text.length; j++) {
    const c = text[j];
    if (quoted) {
      if (c === '\\') j++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') {
      depth--;
      if (depth === 0) return JSON.parse(text.slice(i, j + 1));
    }
  }
  return undefined;
}

function cover(m) {
  if (m.coverImage) return m.coverImage;
  const list = m.coverImages || [];
  return list.length ? list[0].imageUrl : undefined;
}

function toManga(m) {
  const manga = { mangaId: m.slug, title: m.title || m.slug, image: cover(m), webURL: `${SITE}/manga/${m.slug}`, medium: 'comics' };
  if (m.isAdult) manga.ageRating = 18;
  return manga;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  getSourceFeeds() {
    return [
      { id: 'recent', name: 'Latest' },
      { id: 'rating', name: 'Top rated' },
      { id: 'title', name: 'A-Z' },
    ];
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = ((request && request.title) || '').trim();
    const sort = request && request.feed && request.feed !== 'recent' ? request.feed : query ? 'title' : 'recent';
    const genres = ((request && request.includedTags) || []).map((t) => `&genre=${encodeURIComponent(t.id)}`).join('');
    const data = flight(await this.get(`${SITE}/series?page=${page}&sort=${sort}${query ? `&q=${encodeURIComponent(query)}` : ''}${genres}`));
    const list = valueAfter(data, '"mangas":');
    if (!Array.isArray(list)) throw new Error('NanaseProject: the catalog page changed');
    const total = valueAfter(data, '"total":') || 0;
    const size = valueAfter(data, '"pageSize":') || list.length;
    return { results: list.map(toManga), metadata: page * size < total ? { page: page + 1 } : undefined };
  }

  async getSearchTags() {
    return ['Acción', 'Artes Marciales', 'Aventuras', 'Ciencia Ficción', 'Comedia', 'Deportes', 'Drama', 'Ecchi', 'Escolares', 'Fantasía', 'Gore', 'Harem', 'Isekai', 'Magia', 'Misterio', 'Psicológico', 'Recuentos de la vida', 'Romance', 'Seinen', 'Shoujo', 'Shounen', 'Sobrenatural', 'Terror', 'Tragedia'].map((g) => ({ id: g, label: g }));
  }

  async page(mangaId) {
    return this.get(`${SITE}/manga/${encodeURIComponent(mangaId)}`);
  }

  async title(mangaId) {
    return flight(await this.page(mangaId));
  }

  async getMangaDetails(mangaId) {
    const html = await this.page(mangaId);
    const data = flight(html);
    const $ = cheerio.load(html);
    const title = $('h1').first().text().replace(/\s+/g, ' ').trim();
    if (!title) throw new Error('NanaseProject: this series is no longer on the site');
    const info = { title, webURL: `${SITE}/manga/${mangaId}`, medium: 'comics' };
    const cover = /"coverImage":("(?:[^"\\]|\\.)*")/.exec(data) || /"image":("(?:[^"\\]|\\.)*")/.exec(data);
    info.image = cover ? JSON.parse(cover[1]) : $('meta[property="og:image"]').attr('content');
    const desc = /"slug":"[^"]*","description":("(?:[^"\\]|\\.)*")/.exec(data);
    info.desc = (desc ? JSON.parse(desc[1]) : $('meta[property="og:description"]').attr('content') || '').trim() || title;
    const box = $('[class*="BetaMangaProfile_genres"]').first();
    const genres = box.find('a[href^="/genero/"]').map((i, el) => $(el).text().trim()).get().filter(Boolean);
    const facts = {};
    $('dl[class*="facts"] > div').each((i, el) => {
      facts[$(el).find('dt').first().text().trim().toLowerCase()] = $(el).find('dd').first().text().trim();
    });
    info.tags = [facts['tipo'], facts['demografía']].concat(genres).filter(Boolean);
    info.status = STATUS[String(facts['estado'] || '').toLowerCase()] || 'UNKNOWN';
    info.completed = info.status === 'COMPLETED';
    if (facts['autor']) info.author = facts['autor'];
    if (box.find('b').text().indexOf('+18') >= 0 || info.tags.some((t) => ADULT.includes(t.toLowerCase()))) info.ageRating = 18;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const list = valueAfter(await this.title(mangaId), '"chapters":');
    if (!Array.isArray(list)) throw new Error('NanaseProject: the series page has no chapter list');
    return list
      .filter((c) => c && c.slug && (!c.status || c.status === 'published'))
      .map((c) => {
        const chapter = { id: c.slug, name: c.title && c.title[0] !== '$' ? `Capítulo ${c.number}: ${c.title}` : `Capítulo ${c.number}` };
        if (typeof c.number === 'number') chapter.number = c.number;
        const time = Date.parse(c.publishedAt || c.createdAt || '');
        if (!Number.isNaN(time)) chapter.time = time;
        const group = (c.groupNames || []).join(', ') || c.groupName;
        if (group) chapter.group = group;
        return chapter;
      })
      .sort((a, b) => (b.number || 0) - (a.number || 0));
  }

  async getChapterDetails(mangaId, chapterId) {
    const data = flight(await this.get(`${SITE}/manga/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`));
    const at = data.indexOf('"pages":["');
    const pages = at >= 0 ? valueAfter(data.slice(at), '"pages":') : [];
    if (!Array.isArray(pages) || !pages.length) throw new Error('NanaseProject returned no pages for this chapter');
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`NanaseProject: HTTP ${response.status}`);
    return String(response.data);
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
