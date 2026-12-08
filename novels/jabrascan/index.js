const SITE = 'https://jabrascan.net';
const IMAGES = 'https://img.jabrascan.net';
const BOOKS = 'https://books.jabrascan.net';
const STATUS = { activo: 'ONGOING', 'en emisión': 'ONGOING', finalizado: 'COMPLETED', completado: 'COMPLETED', pausado: 'HIATUS', 'en pausa': 'HIATUS', cancelado: 'CANCELLED', abandonado: 'CANCELLED' };

function dateOf(text) {
  const m = /^(\d{1,2})-(\d{1,2})-(\d{4})/.exec(String(text || ''));
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : undefined;
}

function isAdult(work) {
  return String(work.adulto || '').trim().toLowerCase() === 'adulto';
}

function toManga(work) {
  const manga = {
    mangaId: work.obra_id,
    title: work.nombreobra || work.obra_id,
    image: work.imagen && work.imagen[0] ? `${IMAGES}/${work.imagen[0]}` : undefined,
    webURL: `${SITE}/#${work.obra_id}`,
    medium: 'novel',
  };
  if (isAdult(work)) manga.ageRating = 18;
  return manga;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.works = null;
  }

  async allWorks() {
    if (!this.works) {
      const list = JSON.parse(await this.get(`${SITE}/obras/carrousel`));
      this.works = list
        .filter((w) => w && w.obra_id && String(w.visible || '').toLowerCase() === 'si' && w.tipoobra !== 'test')
        .sort((a, b) => String(b.UltimoCapFecha || '').localeCompare(String(a.UltimoCapFecha || '')));
    }
    return this.works;
  }

  async work(mangaId) {
    const found = (await this.allWorks()).find((w) => w.obra_id === mangaId);
    if (!found) throw new Error('JabraScan: this novel is no longer listed');
    return found;
  }

  async getSearchResults(request) {
    if (request && request.medium && request.medium !== 'novel') return { results: [] };
    const query = ((request && request.title) || '').trim().toLowerCase();
    const results = (await this.allWorks())
      .filter((w) => [w.nombreobra].concat(w.nombresAlternativos || []).some((t) => String(t || '').toLowerCase().includes(query)))
      .map(toManga);
    return { results };
  }

  async getMangaDetails(mangaId) {
    const w = await this.work(mangaId);
    const info = toManga(w);
    delete info.mangaId;
    const synopsis = Array.isArray(w.sinopsis) ? w.sinopsis.join('\n\n') : String(w.sinopsis || '');
    const alt = (w.nombresAlternativos || []).filter(Boolean);
    info.desc = [synopsis.trim(), alt.length ? `Otros nombres: ${alt.join(', ')}` : '', w.traductor ? `Traducción: ${w.traductor}` : ''].filter(Boolean).join('\n\n') || info.title;
    info.author = w.autor || undefined;
    info.status = STATUS[String(w.estado || '').trim().toLowerCase()] || 'UNKNOWN';
    info.completed = info.status === 'COMPLETED';
    info.tags = []
      .concat(w.tipoobra ? [w.tipoobra] : [])
      .concat(...(w.categoria || []).map((c) => String(c).split(',')))
      .map((t) => t.trim())
      .filter(Boolean);
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const index = JSON.parse(await this.get(`${SITE}/capitulos.json`));
    const path = index[mangaId];
    if (!path) return [];
    const rows = (JSON.parse(await this.get(`${SITE}/${path}`))[mangaId] || []).filter((c) => /\.pdf$/i.test(String(c.NombreArchivo || '')));
    const now = Date.now();
    return rows
      .map((c) => {
        const time = dateOf(c.Fecha);
        const number = parseFloat(c.numCapitulo);
        const chapter = { id: `${c.numCapitulo}/${c.NombreArchivo}`, name: c.nombreCapitulo ? `Capítulo ${c.numCapitulo}: ${c.nombreCapitulo}` : `Capítulo ${c.numCapitulo}` };
        if (Number.isFinite(number)) chapter.number = number;
        if (time !== undefined) chapter.time = time;
        return chapter;
      })
      .filter((c) => c.time === undefined || c.time <= now);
  }

  async getChapterDetails(mangaId, chapterId) {
    const at = chapterId.indexOf('/');
    const number = chapterId.slice(0, at);
    const file = chapterId.slice(at + 1);
    const whole = String(number).split('.')[0];
    const folder = mangaId + (Number(whole) > 999 ? whole.slice(0, -3) : '');
    const url = `${BOOKS}/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`;
    return { id: chapterId, mangaId, pages: [], text: `Este capítulo es un PDF: ${url}`, book: { url } };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`JabraScan: HTTP ${response.status}`);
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
