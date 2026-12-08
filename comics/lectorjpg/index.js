const SITE = 'https://visorjpg.lat';
const API = 'https://api.visorjpg.lat';
const MEDIA = 'https://media.lectorjpg.com/images';
const STATUS = { 'on-going': 'ONGOING', ongoing: 'ONGOING', completed: 'COMPLETED', finished: 'COMPLETED', hiatus: 'HIATUS', 'on-hold': 'HIATUS', cancelled: 'CANCELLED', dropped: 'CANCELLED' };
const GENRES = [{ id: "bdsm", label: "BDSM" }, { id: "bebes", label: "Bebes" }, { id: "bestias", label: "Bestias" }, { id: "bl-sin-censura", label: "BL Sin Censura" }, { id: "boys-love", label: "Boys Love" }, { id: "che-tenete-un-poco-de-amor-propio", label: "Che Tenete Un Poco De Amor Propio" }, { id: "ciencia-ficcion", label: "Ciencia Ficción" }, { id: "comedia", label: "Comedia" }, { id: "crimen", label: "Crimen" }, { id: "del-campo", label: "Del Campo" }, { id: "demonios", label: "Demonios" }, { id: "deportes", label: "Deportes" }, { id: "drama", label: "Drama" }, { id: "escolar", label: "Escolar" }, { id: "espacial", label: "Espacial" }, { id: "fantasia", label: "Fantasía" }, { id: "furro", label: "Furro" }, { id: "harem", label: "Harem" }, { id: "harem-inverso", label: "Harem Inverso" }, { id: "historia", label: "Historia" }, { id: "josei", label: "Josei" }, { id: "juego", label: "Juego" }, { id: "mafia", label: "Mafia" }, { id: "magia", label: "Magia" }, { id: "manhwa-19", label: "Manhwa +19" }, { id: "militar", label: "Militar" }, { id: "moderno", label: "Moderno" }, { id: "morocho-hermoso", label: "Morocho Hermoso" }, { id: "mucho-gogogo", label: "Mucho Gogogo" }, { id: "musica", label: "Música" }, { id: "novela", label: "Novela" }, { id: "odio-amor", label: "Odio-Amor" }, { id: "omegaverse", label: "Omegaverse" }, { id: "psicologico", label: "Psicológico" }, { id: "reencarnacion", label: "Reencarnación" }, { id: "relacion-por-convivencia", label: "Relación Por Convivencia" }, { id: "romance", label: "Romance" }, { id: "smut", label: "Smut" }, { id: "telenovela", label: "Telenovela" }, { id: "teton", label: "Tetón" }, { id: "toxicidad", label: "Toxicidad" }, { id: "toxicidad-nivel-chernobil", label: "Toxicidad Nivel Chernóbil" }, { id: "universitario", label: "Universitario" }, { id: "venganza", label: "Venganza" }, { id: "Shoujo", label: "Shoujo" }, { id: "Shounen", label: "Shounen" }, { id: "Seinen", label: "Seinen" }, { id: "+ 18 Sin Censura", label: "+18 Sin Censura" }, { id: "nobl", label: "NoBL\uD83D\uDC8C" }, { id: "gl", label: "Girls Love" }, { id: "adulto", label: "Adulto" }, { id: "18", label: "+18" }, { id: "sistema", label: "Sistema" }, { id: "Acción", label: "Acción" }, { id: "Aventura", label: "Aventura" }, { id: "Sobrenatural", label: "Sobrenatural" }, { id: "Transmigración", label: "Transmigración" }, { id: "misterio", label: "Misterio" }, { id: "tragedia", label: "Tragedia" }, { id: "horror", label: "Horror" }, { id: "bl", label: "BL" }, { id: "thriller", label: "Thriller" }, ];
const ADULT = ['bl-sin-censura', 'hentai', 'smut', 'adulto', '18'];

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function devalue(values) {
  const done = new Map();
  const read = (i) => {
    if (i === -1) return undefined;
    if (done.has(i)) return done.get(i);
    const v = values[i];
    if (Array.isArray(v)) {
      const out = [];
      done.set(i, out);
      v.forEach((x) => out.push(read(x)));
      return out;
    }
    if (v && typeof v === 'object') {
      const out = {};
      done.set(i, out);
      Object.keys(v).forEach((k) => (out[k] = read(v[k])));
      return out;
    }
    done.set(i, v);
    return v;
  };
  return read(0);
}

function cover(item) {
  return item.cover_url || (item.cover ? `${MEDIA}/${item.cover}` : undefined);
}

function genresOf(item) {
  return (item.genres || item.limited_genres || []).map((g) => g && g.name).filter(Boolean);
}

function toManga(item) {
  const manga = { mangaId: item.slug, title: item.name || item.slug, image: cover(item), webURL: `${SITE}/series/${item.slug}`, medium: 'comics' };
  const slugs = (item.genres || item.limited_genres || []).map((g) => g && g.slug);
  if (item.is_nsfw || slugs.some((s) => ADULT.includes(s))) manga.ageRating = 18;
  return manga;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  getSourceFeeds() {
    return [
      { id: 'new', name: 'Latest' },
      { id: 'trending', name: 'Trending' },
    ];
  }

  async getSearchTags() {
    return GENRES;
  }

  async getSearchResults(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    if (!query && !tags.length && request && request.feed === 'trending') {
      const data = JSON.parse(await this.get(`${API}/home/trending`)).data || [];
      return { results: data.map(toManga) };
    }
    const genres = tags
      .map((t) => {
        const found = GENRES.find((g) => g.id === t.id || g.label === t.label || g.label === t.id);
        return found ? found.id : t.id;
      })
      .join(',');
    const params = { cursor: (metadata && metadata.cursor) || '', name: query };
    if (genres) params.genres = genres;
    const answer = JSON.parse(await this.get(`${API}/search?${qs(params)}`));
    const results = (answer.data || []).map(toManga);
    return { results, metadata: answer.next_cursor && results.length ? { cursor: answer.next_cursor } : undefined };
  }

  async data(path) {
    const answer = JSON.parse(await this.get(`${SITE}${path}/__data.json`));
    const node = (answer.nodes || []).filter((n) => n && n.type === 'data').pop();
    if (!node) throw new Error('LectorJPG: the page has no data');
    return devalue(node.data);
  }

  async getMangaDetails(mangaId) {
    const { serie } = await this.data(`/series/${encodeURIComponent(mangaId)}`);
    if (!serie) throw new Error('LectorJPG: this series is no longer on the site');
    const info = toManga(serie);
    delete info.mangaId;
    info.desc = String(serie.description || '').trim();
    info.status = STATUS[String(serie.status || '').toLowerCase()] || 'UNKNOWN';
    info.completed = info.status === 'COMPLETED';
    info.tags = genresOf(serie);
    if (serie.type) info.tags.unshift(serie.type.charAt(0).toUpperCase() + serie.type.slice(1));
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const { serie } = await this.data(`/series/${encodeURIComponent(mangaId)}`);
    if (!serie || !Array.isArray(serie.seasons)) throw new Error('LectorJPG: the series page has no chapter list');
    const many = serie.seasons.length > 1;
    const chapters = [];
    serie.seasons.forEach((season) => {
      (season.chapters || []).forEach((c) => {
        if (!c || c.status !== 'ready') return;
        const label = `Capítulo ${c.number}${c.name ? `: ${c.name}` : ''}`;
        const chapter = { id: String(c.id), name: many ? `Temporada ${season.number} - ${label}` : label, number: Number(c.number) };
        if (many) chapter.volume = String(season.number);
        const time = Date.parse(c.published_at || c.created_at || '');
        if (!Number.isNaN(time)) chapter.time = time;
        chapters.push(chapter);
      });
    });
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const data = await this.data(`/read/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`);
    const content = (data.currentChapter && data.currentChapter.content) || [];
    const pages = content.map((p) => (/^https?:/.test(p) ? p : `${MEDIA}/${p}`));
    if (!pages.length) throw new Error('LectorJPG returned no pages for this chapter');
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`LectorJPG: HTTP ${response.status}`);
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
