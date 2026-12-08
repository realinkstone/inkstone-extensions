const SITE = 'https://m440.in';

const STATUS = { 'en curso': 'ONGOING', 'en emisión': 'ONGOING', finalizado: 'COMPLETED', terminado: 'COMPLETED', abandonado: 'CANCELLED', cancelado: 'CANCELLED' };

const KEY_HOOK = [
  '(function () {',
  '  var real; var done = false;',
  '  Object.defineProperty(window, "CryptoJS", { configurable: true, get: function () { return real; }, set: function (value) {',
  '    real = value; var decrypt = value.AES.decrypt;',
  '    value.AES.decrypt = function (data, key) {',
  '      if (!done && typeof key === "string") { done = true; __reportResult(key); }',
  '      return decrypt.apply(this, arguments);',
  '    };',
  '  } });',
  '  setTimeout(function () { if (!done) __reportError("the page did not decrypt its chapter list"); }, 20000);',
  '})();',
].join('\n');

function coverOf(slug) {
  return `${SITE}/uploads/manga/${slug}/cover/cover_250x350.jpg`;
}

function decrypt(payload, key) {
  const params = CryptoJS.lib.CipherParams.create({ ciphertext: CryptoJS.enc.Base64.parse(payload.ct), salt: CryptoJS.enc.Hex.parse(payload.s) });
  let list = JSON.parse(CryptoJS.AES.decrypt(params, key).toString(CryptoJS.enc.Utf8));
  if (typeof list === 'string') list = JSON.parse(list);
  return list;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 1 } });
    this.state = App.createSourceStateManager();
  }

  async getSearchResults(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const page = (metadata && metadata.page) || 1;
    if (query) {
      if (query.length < 3) return { results: [] };
      const found = JSON.parse(await this.get(`${SITE}/search?q=${encodeURIComponent(query)}`, 'application/json'));
      const results = found
        .map((item) => {
          const slug = (/\/manga\/([^/"\\]+)/.exec(item.label || '') || [])[1];
          return slug && { mangaId: slug, title: item.value, image: coverOf(slug), referer: `${SITE}/`, medium: 'comics' };
        })
        .filter(Boolean);
      return { results };
    }
    const latest = JSON.parse(await this.get(`${SITE}/lasted?p=${page}`, 'application/json'));
    const results = latest.data.map((item) => ({ mangaId: item.manga_slug, title: item.manga_name, image: coverOf(item.manga_slug), referer: `${SITE}/`, medium: 'comics' }));
    return { results, metadata: page < latest.totalPages ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const $ = cheerio.load(await this.get(`${SITE}/manga/${encodeURIComponent(mangaId)}`));
    const field = (label) => $('dt').filter((i, el) => $(el).text().trim() === label).first().next('dd');
    return {
      mangaInfo: {
        title: $('h2.widget-title').first().text().trim() || mangaId,
        image: $('.boxed img.img-responsive').attr('src') || coverOf(mangaId),
        referer: `${SITE}/`,
        desc: $('.well p').map((i, el) => $(el).text().trim()).get().filter(Boolean).join('\n\n'),
        author: field('Autor(es)').text().trim() || undefined,
        status: STATUS[$('div.manga-name span.label').first().text().trim().toLowerCase()] || 'UNKNOWN',
        tags: field('Categorías').find('a').map((i, el) => $(el).text().trim()).get(),
        webURL: `${SITE}/manga/${mangaId}`,
        medium: 'comics',
      },
    };
  }

  async getChapters(mangaId) {
    const url = `${SITE}/manga/${encodeURIComponent(mangaId)}`;
    const literal = /=\s*("\{\\"ct\\"(?:[^"\\]|\\.)*")/.exec(await this.get(url));
    if (!literal) throw new Error('Mangas.in: the title page has no chapter list');
    const payload = JSON.parse(JSON.parse(literal[1]));
    let key = await this.state.retrieve('key');
    let list = null;
    try {
      list = key ? decrypt(payload, key) : null;
    } catch (e) {
      list = null;
    }
    if (!list) {
      const found = await App.executeInWebView({ url, script: KEY_HOOK, runBeforePageScripts: true, timeoutMs: 30000 });
      if ('error' in found) throw new Error(`Mangas.in: could not read the chapter list key (${found.error})`);
      key = found.value;
      await this.state.store('key', key);
      list = decrypt(payload, key);
    }
    return list.map((chapter) => {
      const time = Date.parse(String(chapter.created_at || '').replace(' ', 'T') + 'Z');
      const name = chapter.name && chapter.name !== `Capítulo ${chapter.number}` ? `Capítulo ${chapter.number}: ${chapter.name}` : `Capítulo ${chapter.number}`;
      return {
        id: chapter.slug,
        chapterId: chapter.slug,
        name,
        number: Number.isFinite(+chapter.number) ? +chapter.number : undefined,
        volume: chapter.volume ? String(chapter.volume) : undefined,
        time: Number.isNaN(time) ? undefined : time,
      };
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const $ = cheerio.load(await this.get(`${SITE}/manga/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`));
    const pages = $('#all > img.img-responsive')
      .map((i, el) => {
        const src = ($(el).attr('data-src') || $(el).attr('src') || '').trim();
        if (/^https?:\/\//.test(src)) return src;
        try {
          return decodeURIComponent(App.base64Decode(src.split('://').pop()));
        } catch (e) {
          return null;
        }
      })
      .get()
      .filter((src) => src && /^https?:\/\//.test(src));
    return { id: chapterId, mangaId, pages };
  }

  async get(url, accept) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: accept || 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`Mangas.in: HTTP ${response.status} from ${url}`);
    return String(response.data);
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
