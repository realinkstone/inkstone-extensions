const CONFIG = {
  "name": "Kokkokutei Scan KT",
  "origin": "https://kokkokuteisukyankt.blogspot.com",
  "seriesLabel": "Series",
  "chapterLabel": "Chapter"
};
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const PAGE_SIZE = 20;
const KIND_WORDS = ['series', 'manga', 'manhwa', 'manhua', 'project', 'proyecto', 'chapter', 'capitulo', 'capítulo', 'oneshot', 'one shot', 'doujinshi', 'update', 'slider', 'nuevo', 'estreno', 'novela', 'novel'];
const STATUS = [
  [/^(ongoing|en emision|en emisión|en curso|emision|emisión|activo|publicandose|publicándose)$/i, 'ONGOING'],
  [/^(completed|completo|completado|finalizado|terminado|end|finished)$/i, 'COMPLETED'],
  [/^(hiatus|pausa|en pausa|pausado)$/i, 'HIATUS'],
  [/^(cancelled|canceled|cancelado|abandonado|dropped)$/i, 'CANCELLED'],
];
const ADULT = /^(\+18|18\+|adulto|adultos|hentai|smut|erotico|erótico|nsfw|sexual)$/i;
const SUGGESTIVE = /^(ecchi|maduro|mature|gore)$/i;

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function postId(entry) {
  return String((/post-(\d+)/.exec(entry.id.$t) || [])[1] || '');
}

function terms(entry) {
  return (entry.category || []).map((c) => String(c.term || '').trim()).filter(Boolean);
}

function link(entry) {
  const found = (entry.link || []).find((l) => l.rel === 'alternate');
  return found ? found.href : undefined;
}

function bigImage(url) {
  return String(url || '')
    .replace(/\/(s\d+(-c)?|w\d+-h\d+[^/]*)\/([^/]+)$/, '/s1600/$3')
    .replace(/=(s\d+(-c)?|w\d+-h\d+[^&]*)$/, '=s1600');
}

function cover(entry) {
  const thumb = entry.media$thumbnail && entry.media$thumbnail.url;
  if (thumb) return bigImage(thumb).replace('/s1600/', '/s400/').replace(/=s1600$/, '=s400');
  const html = (entry.content && entry.content.$t) || '';
  const img = /<img[^>]+src="([^"]+)"/.exec(html);
  return img ? bigImage(img[1]).replace('/s1600/', '/s400/') : undefined;
}

function rating(tags) {
  if (CONFIG.adult || tags.some((t) => ADULT.test(t))) return 18;
  if (tags.some((t) => SUGGESTIVE.test(t))) return 16;
  return undefined;
}

function genresOf(entry, chapterLabel) {
  return terms(entry).filter((t) => {
    const low = t.toLowerCase();
    if (KIND_WORDS.includes(low) || t === chapterLabel || t === entry.title.$t.trim()) return false;
    if (STATUS.some(([re]) => re.test(t))) return false;
    return !/^[\d.]+$/.test(t) && !/^[A-Z#]$/.test(t) && !/^(JP|KR|CN)$/.test(t);
  });
}

function textOf(html) {
  const $ = cheerio.load(`<div>${html}</div>`);
  $('script, style').remove();
  const synopsis = $('#synopsis, #syn_bod, .synopsis').first();
  const text = (synopsis.length ? synopsis : $('div').first()).text();
  return text.replace(/\s*Leer más »\s*$/, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

function chapterLabelIn(html) {
  const m = /clwd\.run\(\s*['"]([^'"]+)['"]\s*\)/.exec(html) || /data-labelchapter="([^"]+)"/.exec(html) || /\blabel\s*=\s*'([^']+)'/.exec(html);
  return m ? m[1].replace(/&amp;/g, '&').trim() : null;
}

function numberOf(title) {
  const m = /(\d+(?:\.\d+)?)/.exec(String(title).replace(/^.*?(cap[ií]tulo|cap\.?|chapter|ch\.?|episodio|ep\.?)\s*/i, ''));
  return m ? parseFloat(m[1]) : undefined;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.labels = new Map();
  }

  getSourceFeeds() {
    return [
      { id: 'updated', name: 'Latest' },
      { id: 'published', name: 'New' },
    ];
  }

  async getSearchResults(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const page = (metadata && metadata.page) || 1;
    const orderby = request && request.feed === 'published' ? 'published' : 'updated';
    const path = query ? '/feeds/posts/summary' : `/feeds/posts/summary/-/${encodeURIComponent(CONFIG.seriesLabel)}`;
    const url = `${CONFIG.origin}${path}?${qs({
      alt: 'json',
      q: query ? `label:"${CONFIG.seriesLabel}" ${query}` : undefined,
      orderby: query ? undefined : orderby,
      'max-results': PAGE_SIZE,
      'start-index': (page - 1) * PAGE_SIZE + 1,
    })}`;
    const feed = (await this.json(url)).feed;
    const entries = feed.entry || [];
    const results = entries.filter((entry) => terms(entry).includes(CONFIG.seriesLabel)).map((entry) => {
      const tags = terms(entry);
      const manga = {
        mangaId: postId(entry),
        title: entry.title.$t.trim(),
        image: cover(entry),
        webURL: link(entry),
        medium: 'comics',
      };
      const age = rating(tags);
      if (age) manga.ageRating = age;
      return manga;
    });
    const total = Number(feed.openSearch$totalResults && feed.openSearch$totalResults.$t) || 0;
    return { results, metadata: page * PAGE_SIZE < total && entries.length ? { page: page + 1 } : undefined };
  }

  async entry(mangaId) {
    return (await this.json(`${CONFIG.origin}/feeds/posts/default/${encodeURIComponent(mangaId)}?alt=json`)).entry;
  }

  async chapterLabel(mangaId, entry) {
    if (this.labels.has(mangaId)) return this.labels.get(mangaId);
    let label = chapterLabelIn((entry.content && entry.content.$t) || '');
    if (!label && link(entry)) label = chapterLabelIn(await this.text(link(entry)));
    if (!label) throw new Error(`${CONFIG.name}: this series does not say which label its chapters use`);
    this.labels.set(mangaId, label);
    return label;
  }

  async getMangaDetails(mangaId) {
    const entry = await this.entry(mangaId);
    const tags = terms(entry);
    let label = null;
    try {
      label = await this.chapterLabel(mangaId, entry);
    } catch (e) {
      label = null;
    }
    const desc = textOf((entry.content && entry.content.$t) || '');
    const said = /Estado\s*:?\s*(en emisi[oó]n|en curso|emisi[oó]n|activo|finalizado|completado|completo|terminado|pausado|en pausa|cancelado|abandonado)/i.exec(cheerio.load(`<div>${(entry.content && entry.content.$t) || ''}</div>`)('div').first().text());
    const status = (STATUS.find(([re]) => tags.some((t) => re.test(t)) || (said && re.test(said[1]))) || [])[1] || 'UNKNOWN';
    const genres = genresOf(entry, label);
    const info = {
      title: entry.title.$t.trim(),
      image: cover(entry),
      desc,
      status,
      completed: status === 'COMPLETED',
      tags: genres,
      webURL: link(entry),
      medium: 'comics',
    };
    const age = rating(genres);
    if (age) info.ageRating = age;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const label = await this.chapterLabel(mangaId, await this.entry(mangaId));
    const path = `${CONFIG.origin}/feeds/posts/summary/-/${encodeURIComponent(CONFIG.chapterLabel)}/${encodeURIComponent(label)}`;
    const size = 150;
    const entries = [];
    const seen = new Set();
    let total = 0;
    let start = 1;
    let restarts = 1;
    for (;;) {
      const feed = (await this.json(`${path}?${qs({ alt: 'json', 'max-results': size, 'start-index': start })}`)).feed;
      total = Number(feed.openSearch$totalResults.$t) || 0;
      const page = feed.entry || [];
      let added = 0;
      for (const entry of page) {
        const id = postId(entry);
        if (id && !seen.has(id)) {
          seen.add(id);
          entries.push(entry);
          added += 1;
        }
      }
      start += page.length;
      if (seen.size >= total) break;
      if (added === 0) {
        if (restarts === 0) break;
        restarts -= 1;
        start = 1;
      }
    }
    if (seen.size < total) throw new Error(`${CONFIG.name}: got ${seen.size} of ${total} chapters`);
    return entries
      .filter((entry) => postId(entry) !== String(mangaId))
      .map((entry) => {
        const chapter = { id: postId(entry), name: entry.title.$t.trim() };
        const number = numberOf(chapter.name);
        if (number !== undefined) chapter.number = number;
        const time = Date.parse(entry.published.$t);
        if (!Number.isNaN(time)) chapter.time = time;
        return chapter;
      });
  }

  async getChapterDetails(mangaId, chapterId) {
    const entry = await this.entry(chapterId);
    const content = (entry.content && entry.content.$t) || '';
    const cut = /href="[^"]*#more"/.test(content) && link(entry);
    const $ = cheerio.load(cut ? await this.text(link(entry)) : `<div>${content}</div>`);
    const pages = [];
    $(cut ? 'div.separator img' : 'img').each((i, el) => {
      const src = ($(el).attr('src') || $(el).attr('data-src') || '').trim();
      if (/^https?:\/\//.test(src) && /blogger\.googleusercontent\.com|bp\.blogspot\.com|googleusercontent\.com/.test(src)) {
        const big = bigImage(src);
        if (!pages.includes(big)) pages.push(big);
      }
    });
    if (pages.length === 0) throw new Error(`${CONFIG.name} returned no pages for this chapter`);
    return { id: chapterId, mangaId, pages };
  }

  async json(url) {
    return JSON.parse(await this.text(url, 'application/json'));
  }

  async text(url, accept) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA, Accept: accept || 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`${CONFIG.name}: HTTP ${response.status}`);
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
