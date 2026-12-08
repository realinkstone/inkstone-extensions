const SITE = 'https://www.lacartoons.com';
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const CHANNELS = [
  ['1', 'Nickelodeon'],
  ['2', 'Cartoon Network'],
  ['3', 'Fox Kids'],
  ['4', 'Hanna Barbera'],
  ['5', 'Disney'],
  ['6', 'Warner Channel'],
  ['7', 'Marvel'],
  ['8', 'Otros'],
];

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return undefined;
  return /^https?:\/\//.test(u) ? u : SITE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  async getSearchTags() {
    return CHANNELS.map(([id, label]) => ({ id, label }));
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    const params = [];
    if (query) params.push(`Titulo=${encodeURIComponent(query)}`);
    if (tags.length) {
      const found = CHANNELS.find(([id, label]) => id === tags[0].id || label === tags[0].label || label === tags[0].id);
      params.push(`Categoria_id=${encodeURIComponent(found ? found[0] : tags[0].id)}`);
    }
    if (page > 1) params.push(`page=${page}`);
    const $ = cheerio.load(await this.get(`${SITE}/${params.length ? `?${params.join('&')}` : ''}`));
    const seen = new Set();
    const results = [];
    $('.conjuntos-series a[href^="/serie/"]').each((i, el) => {
      const id = (/^\/serie\/(\d+)/.exec($(el).attr('href') || '') || [])[1];
      if (!id || seen.has(id)) return;
      seen.add(id);
      results.push({ mangaId: id, title: clean($(el).find('.nombre-serie').first().text()) || id, image: absolute($(el).find('img').first().attr('src')), webURL: `${SITE}/serie/${id}`, medium: 'anime' });
    });
    const more = $(`a[href*="page=${page + 1}"]`).length > 0;
    return { results, metadata: more && results.length ? { page: page + 1 } : undefined };
  }

  async page(mangaId) {
    return cheerio.load(await this.get(`${SITE}/serie/${encodeURIComponent(mangaId)}`));
  }

  async getMangaDetails(mangaId) {
    const $ = await this.page(mangaId);
    const heading = $('h2.subtitulo-serie-seccion').first();
    const channel = clean(heading.find('.marcador').first().text());
    const info = (label) =>
      clean(
        $('.informacion-serie-seccion p')
          .filter((i, el) => clean($(el).text()).indexOf(label) === 0)
          .first()
          .find('span')
          .first()
          .text(),
      );
    return {
      mangaInfo: {
        title: clean(heading.clone().children().remove().end().text()) || mangaId,
        image: absolute($('.imagen-serie img').first().attr('src')),
        desc: info('Reseña') || clean(heading.text()),
        tags: [channel, info('Idioma'), info('Año')].filter(Boolean),
        status: 'UNKNOWN',
        webURL: `${SITE}/serie/${mangaId}`,
        medium: 'anime',
      },
    };
  }

  async getChapters(mangaId) {
    const $ = await this.page(mangaId);
    const list = [];
    $('h4[data-temporada-id]').each((i, el) => {
      const season = Number($(el).attr('data-temporada-id')) || i + 1;
      $(el)
        .next('.episodio-panel')
        .find('a[href^="/serie/capitulo/"]')
        .each((j, a) => {
          const id = $(a).attr('href');
          const label = clean($(a).find('span').first().text()).replace(/-$/, '');
          const title = clean($(a).clone().children().remove().end().text());
          const number = Number((/(\d+)/.exec(label) || [])[1]) || j + 1;
          list.push({ id, name: title ? `Episodio ${number}: ${title}` : `Episodio ${number}`, number, season, seasonName: `Temporada ${season}` });
        });
    });
    if (!list.length) throw new Error('LACartoons: this series lists no episodes');
    return list.sort((a, b) => b.season - a.season || b.number - a.number);
  }

  async getVideos(mangaId, chapterId) {
    const $ = cheerio.load(await this.get(SITE + chapterId));
    const urls = $('iframe[src]')
      .map((i, el) => String($(el).attr('src')).replace(/^\/\//, 'https://'))
      .get()
      .filter((u) => /^https?:\/\//.test(u));
    if (!urls.length) throw new Error('LACartoons: this episode has no player');
    const videos = [];
    for (const url of urls) {
      const host = (/^https?:\/\/([^/]+)/.exec(url) || [])[1] || '';
      if (/ok\.ru/.test(host)) {
        try {
          const page = cheerio.load(await this.get(url, { 'User-Agent': UA }));
          const raw = page('[data-options]').first().attr('data-options');
          const options = raw ? JSON.parse(raw) : null;
          const meta = options && options.flashvars && options.flashvars.metadata;
          const data = typeof meta === 'string' ? JSON.parse(meta) : meta;
          if (data && data.hlsManifestUrl) videos.push({ url: data.hlsManifestUrl, server: 'OK.ru', quality: 'OK.ru, Latino', headers: { 'User-Agent': UA } });
        } catch (e) {
          console.error(`LACartoons: OK.ru failed: ${e && e.message}`);
        }
      }
      videos.push({ url, type: 'embed', server: host, quality: `${host}, Latino` });
    }
    return videos;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async get(url, headers) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: Object.assign({ Accept: 'text/html' }, headers || {}) }));
    if (response.status < 200 || response.status >= 300) throw new Error(`LACartoons: HTTP ${response.status}`);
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
