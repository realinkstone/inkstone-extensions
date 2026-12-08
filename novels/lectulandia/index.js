const SITE = 'https://ww3.lectulandia.co';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const GENRES = [
  { id: 'arqueologia', label: 'Arqueología' },
  { id: 'arte', label: 'Arte' },
  { id: 'autoayuda', label: 'Autoayuda' },
  { id: 'aventuras', label: 'Aventuras' },
  { id: 'biografia', label: 'Biografía' },
  { id: 'ciencia', label: 'Ciencia' },
  { id: 'ciencia-ficcion', label: 'Ciencia ficción' },
  { id: 'clasico', label: 'Clásico' },
  { id: 'cuentos', label: 'Cuentos' },
  { id: 'distopia', label: 'Distopía' },
  { id: 'divulgacion-cientifica', label: 'Divulgación científica' },
  { id: 'drama', label: 'Drama' },
  { id: 'ensayo', label: 'Ensayo' },
  { id: 'erotico', label: 'Erótico' },
  { id: 'espionaje', label: 'Espionaje' },
  { id: 'fantasia', label: 'Fantasía' },
  { id: 'filosofia', label: 'Filosofía' },
  { id: 'historia', label: 'Historia' },
  { id: 'humor', label: 'Humor' },
  { id: 'infantil', label: 'Infantil' },
  { id: 'intriga', label: 'Intriga' },
  { id: 'juvenil', label: 'Juvenil' },
  { id: 'memorias', label: 'Memorias' },
  { id: 'misterio', label: 'Misterio' },
  { id: 'mitologia', label: 'Mitología' },
  { id: 'novela', label: 'Novela' },
  { id: 'novela-negra', label: 'Novela negra' },
  { id: 'poesia', label: 'Poesía' },
  { id: 'policiaco', label: 'Policíaco' },
  { id: 'politica', label: 'Política' },
  { id: 'psicologia', label: 'Psicología' },
  { id: 'realismo-magico', label: 'Realismo mágico' },
  { id: 'relato', label: 'Relato' },
  { id: 'romantico', label: 'Romántico' },
  { id: 'satira', label: 'Sátira' },
  { id: 'teatro', label: 'Teatro' },
  { id: 'terror', label: 'Terror' },
  { id: 'thriller', label: 'Thriller' },
  { id: 'viajes', label: 'Viajes' },
];

function pathOf(href) {
  const match = /\/book\/([^/?#]+)/.exec(href || '');
  return match ? match[1] : null;
}

function extractCookies(headers) {
  if (!headers) return '';
  const key = Object.keys(headers).find((name) => name.toLowerCase() === 'set-cookie');
  if (!key) return '';
  const raw = Array.isArray(headers[key]) ? headers[key].join(', ') : String(headers[key]);
  const cookies = [];
  const parts = raw.split(/,(?=\s*[a-zA-Z0-9_]+=[^;]+)/);
  for (const part of parts) {
    const pair = part.trim().split(';')[0];
    if (pair && pair.includes('=')) {
      const name = pair.split('=')[0].trim();
      if (!/^(path|expires|domain|samesite|max-age|priority)$/i.test(name)) {
        cookies.push(pair);
      }
    }
  }
  return cookies.join('; ');
}

function parseCards($) {
  return $('article.card')
    .map((i, el) => {
      const link = $(el).find('a.title, a.card-click-target').first();
      const mangaId = pathOf(link.attr('href'));
      const title = $(el).find('a.title').first().text().replace(/[\r\n\t]+/g, ' ').trim();
      const img = $(el).find('img.cover').first();
      const image = img.attr('src') || img.attr('data-src');
      const author = $(el).find('div.subdetail a').first().text().trim() || undefined;
      return mangaId && title ? { mangaId, title, image, author, medium: 'novel' } : null;
    })
    .get()
    .filter(Boolean);
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 2 } });
  }

  getSourceFeeds() {
    return [{ id: 'latest', name: 'Últimas novedades' }];
  }

  async getSearchTags() {
    return GENRES;
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') return { results: [] };
    const query = ((request && request.title) || '').trim();
    const tag = ((request && request.includedTags) || [])[0];
    const page = (metadata && metadata.page) || 1;
    let url;
    if (query) {
      url = page === 1 ? `${SITE}/search/${encodeURIComponent(query)}/` : `${SITE}/search/${encodeURIComponent(query)}/page/${page}/`;
    } else if (tag && tag.id) {
      url = page === 1 ? `${SITE}/genero/${encodeURIComponent(tag.id)}/` : `${SITE}/genero/${encodeURIComponent(tag.id)}/page/${page}/`;
    } else {
      url = page === 1 ? `${SITE}/book/` : `${SITE}/book/page/${page}/`;
    }
    const $ = cheerio.load(await this.get(url));
    const results = parseCards($);
    const next = $('div.page-nav a.next.page-numbers').length > 0;
    return {
      results,
      metadata: results.length && next ? { page: page + 1 } : undefined,
    };
  }

  async getMangaDetails(mangaId) {
    const $ = cheerio.load(await this.get(`${SITE}/book/${mangaId}/`));
    const title = $('#title h1').first().text().replace(/[\r\n\t]+/g, ' ').trim() || mangaId;
    const author = $('#autor a').first().text().trim() || undefined;
    const img = $('#cover img').first();
    const image = img.attr('src') || $('meta[property="og:image"]').attr('content');
    const tags = $('#genero a').map((i, el) => $(el).text().trim()).get().filter(Boolean);
    const serie = $('#serie').text().replace(/[\r\n\t]+/g, ' ').trim();
    const syn = $('#sinopsis span').first();
    syn.find('br').replaceWith('\n\n');
    const desc = [serie, syn.text().replace(/\n{3,}/g, '\n\n').trim()].filter(Boolean).join('\n\n');
    const isAdult = tags.some((t) => /er[oó]tic/i.test(t));
    return {
      mangaInfo: {
        title,
        image,
        desc: desc || undefined,
        author,
        status: 'COMPLETED',
        tags,
        webURL: `${SITE}/book/${mangaId}/`,
        medium: 'novel',
        ageRating: isAdult ? 18 : undefined,
      },
    };
  }

  async getChapters(mangaId) {
    const $ = cheerio.load(await this.get(`${SITE}/book/${mangaId}/`));
    const chapters = [];
    $('#downloadContainer a').each((i, el) => {
      const href = $(el).attr('href') || '';
      const type = $(el).find('input').val() || '';
      const isEpub = /epub|\bt=1\b/i.test(href) || /epub/i.test(type);
      const isPdf = /pdf|\bt=2\b/i.test(href) || /pdf/i.test(type);
      if (!isEpub && !isPdf) return;
      const match = /[?&]d=([^&]+)/.exec(href);
      if (!match) return;
      let code;
      try {
        code = App.base64Decode(decodeURIComponent(match[1]));
      } catch (_) {
        return;
      }
      const fmt = isEpub ? 'epub' : 'pdf';
      const label = isEpub ? 'EPUB' : 'PDF';
      const chapterId = `${fmt}:${code}`;
      chapters.push({
        id: chapterId,
        chapterId,
        name: `Libro (${label})`,
      });
    });
    if (!chapters.length) throw new Error('Lectulandia: no se encontraron enlaces de descarga');
    return chapters.map((c, i) => ({ ...c, number: i + 1 }));
  }

  async getChapterDetails(mangaId, chapterId) {
    let code = chapterId;
    if (code.includes(':')) code = code.split(':')[1];
    if (!code || code === 'epub' || code === 'pdf') {
      const $ = cheerio.load(await this.get(`${SITE}/book/${mangaId}/`));
      const wantPdf = chapterId.toLowerCase().includes('pdf');
      const selector = wantPdf ? 'a[href*="t=2"]' : 'a[href*="t=1"]';
      const link = $(selector).first();
      const href = link.attr('href') || $('#downloadContainer a').first().attr('href') || '';
      const match = /[?&]d=([^&]+)/.exec(href);
      if (!match) throw new Error('Lectulandia: enlace de descarga no encontrado');
      code = App.base64Decode(decodeURIComponent(match[1]));
    }
    const fileUrl = `https://www.antupload.com/file/${code}`;
    const response = await this.requests.schedule(App.createRequest({
      url: fileUrl,
      method: 'GET',
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'User-Agent': UA,
      },
    }));
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`Lectulandia: HTTP ${response.status} al consultar antupload`);
    }
    const $ = cheerio.load(response.data);
    const downloadHref = $('#downloadB').attr('href');
    if (!downloadHref) {
      throw new Error('Lectulandia: el archivo ya no está disponible en antupload');
    }
    const downloadUrl = downloadHref.startsWith('http') ? downloadHref : `https://www.antupload.com${downloadHref}`;
    const cookies = extractCookies(response.headers);
    return {
      id: chapterId,
      mangaId,
      pages: [],
      text: `Este capítulo es un libro en formato ${/pdf/i.test(chapterId) ? 'PDF' : 'EPUB'}. Si tu lector no lo abre, todavía no admite libros.`,
      book: {
        url: downloadUrl,
        headers: {
          Cookie: cookies,
          Referer: fileUrl,
          'User-Agent': UA,
        },
      },
    };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({
      url,
      method: 'GET',
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'User-Agent': UA,
      },
    }));
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`Lectulandia: HTTP ${response.status} from ${url}`);
    }
    return String(response.data);
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /lectulandia\.co\/.*\/(small|big)\.jpg$/.test(u),
      low: (u) => u.replace(/\/(small|big)\.jpg$/, '/small.jpg'),
      high: (u) => u.replace(/\/(small|big)\.jpg$/, '/big.jpg'),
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
