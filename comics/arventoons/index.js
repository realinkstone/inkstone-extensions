const SITE = 'https://arventoons.com';
const API = 'https://api.arventoons.com';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'updated', name: 'Latest Updates' },
  { id: 'new', name: 'Newest Added' },
  { id: 'trending', name: 'Trending' },
  { id: 'most-read', name: 'Most Read' },
];

const GENRES = [
  ['action', 'Action'], ['adventure', 'Adventure'], ['comedy', 'Comedy'], ['drama', 'Drama'], ['fantasy', 'Fantasy'], ['romance', 'Romance'], ['horror', 'Horror'], ['mystery', 'Mystery'],
  ['slice-of-life', 'Slice of Life'], ['sports', 'Sports'], ['supernatural', 'Supernatural'], ['martial-arts', 'Martial Arts'], ['isekai', 'Isekai'], ['school', 'School'],
  ['system', 'System'], ['revenge', 'Revenge'], ['historical', 'Historical'],
];

const ADULT_LABELS = ['adult', 'smut', 'hentai', 'erotica', 'erotic', 'nsfw', 'porn', 'pornographic', 'lewd', 'uncensored', 'bdsm', 'incest', 'explicit', 'sexual content', 'sexual violence'];
const MATURE_LABELS = ['mature', 'ecchi', 'gore', 'suggestive', 'sexual themes'];
const EXPLICIT_TITLE = /\b(hentai|porn|porno|erotic|erotica|nsfw|xxx|smut|lewd|uncensored)\b|18\+|\br-?18\b/i;

const STATUS = { ongoing: 'ONGOING', completed: 'COMPLETED', hiatus: 'HIATUS' };

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text).replace(/[​-‏﻿]/g, '').replace(/\s+/g, ' ').trim();
}

function lower(text) {
  return oneLine(text).toLowerCase();
}

function pictureUrl(path, width) {
  const s = oneLine(path);
  if (!s) return '';
  const full = /^https?:\/\//i.test(s) ? s : API + (s.charAt(0) === '/' ? s : `/${s}`);
  return width && /\/uploads\/covers\//.test(full) ? `${full}?w=${width}` : full;
}

function timeOf(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(String(text || ''));
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])) : undefined;
}

function genreNames(item) {
  return (Array.isArray(item && item.genres) ? item.genres : []).map((g) => oneLine(g && (g.name_en || g.slug))).filter(Boolean);
}

function tagNames(item) {
  return (Array.isArray(item && item.tags) ? item.tags : []).map(oneLine).filter(Boolean);
}

function ageOf(item, genres) {
  const names = tagNames(item).concat(genres);
  if (!names.length) return 18;
  const folded = names.map(lower);
  const words = [item && item.title].concat(Array.isArray(item && item.alt_titles) ? item.alt_titles : []);
  if (folded.some((n) => ADULT_LABELS.indexOf(n) >= 0) || words.some((w) => EXPLICIT_TITLE.test(oneLine(w)))) return 18;
  if (folded.some((n) => MATURE_LABELS.indexOf(n) >= 0)) return 16;
  return 0;
}

function numberText(n) {
  return String(Number(n));
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.members = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    try {
      const body = await this.json('/genres');
      const live = (Array.isArray(body && body.data) ? body.data : []).filter((g) => g && g.slug && Number(g.work_count) > 0).map((g) => ({ id: String(g.slug), label: oneLine(g.name_en || g.slug) }));
      if (live.length) return live;
    } catch (e) {
    }
    return GENRES.map(([id, label]) => ({ id, label }));
  }

  async json(path) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.requests.schedule(App.createRequest({ url: API + path, method: 'GET', headers: { 'User-Agent': UA, Accept: 'application/json' } }));
        if (response.status !== 429 && (response.status < 502 || response.status > 504)) {
          if (response.status === 404) throw new Error('Arven Toons: not found (HTTP 404)');
          if (response.status === 401 || response.status === 403) throw new Error(`Arven Toons: this needs a sign in or coins (HTTP ${response.status})`);
          if (response.status < 200 || response.status >= 300) throw new Error(`Arven Toons: HTTP ${response.status} for ${path}`);
          try {
            return typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
          } catch (e) {
            throw new Error('Arven Toons answered something that is not JSON');
          }
        }
        last = response;
      } catch (e) {
        if (attempt === 1 || /Arven Toons/.test(String(e.message))) throw e;
      }
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
    throw new Error(`Arven Toons: HTTP ${last ? last.status : 0} for ${path}`);
  }

  async genreMembers(slug) {
    const hit = this.members.get(slug);
    if (hit && Date.now() - hit.at < 1800000) return hit.ids;
    const ids = new Set();
    for (let page = 1; page <= 20; page++) {
      const body = await this.json(`/genres/${encodeURIComponent(slug)}/works?page=${page}&limit=100`);
      (Array.isArray(body && body.data) ? body.data : []).forEach((w) => w && w.id && ids.add(String(w.id)));
      const meta = (body && body.meta) || {};
      if (page >= Number(meta.total_pages || 1)) break;
    }
    this.members.set(slug, { at: Date.now(), ids });
    return ids;
  }

  card(item) {
    const id = oneLine(item && item.id);
    const title = oneLine(item && item.title);
    if (!id || !title) return null;
    if (!item.latest_chapter) return null;
    const out = { mangaId: id, title, image: pictureUrl(item.cover_url, 320), medium: 'comics', ageRating: ageOf(item, genreNames(item)) };
    if (oneLine(item.slug)) out.webURL = `${SITE}/series/${oneLine(item.slug)}`;
    return out;
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title).slice(0, 100);
    const feedId = (request && request.feed) || FEEDS[0].id;
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const genres = included.map((t) => oneLine(t && typeof t === 'object' ? t.id || t.label : t)).filter(Boolean);
    const page = (metadata && Number(metadata.page)) || 1;
    let body;
    let filters = genres;
    if (query) {
      body = await this.json(`/works?page=${page}&limit=24&sort=updated&search=${encodeURIComponent(query)}`);
    } else if (genres.length) {
      body = await this.json(`/genres/${encodeURIComponent(genres[0])}/works?page=${page}&limit=24`);
      filters = genres.slice(1);
    } else if (feedId === 'trending' || feedId === 'most-read') {
      if (page > 1) return { results: [], metadata: undefined };
      body = await this.json(`/works/${feedId}?limit=20`);
      const ranked = (Array.isArray(body && body.data) ? body.data : []).map((w) => this.card(w)).filter(Boolean);
      return { results: ranked, metadata: undefined };
    } else {
      body = await this.json(`/works?page=${page}&limit=24${feedId === 'updated' ? '&sort=updated' : ''}`);
    }
    let results = (Array.isArray(body && body.data) ? body.data : []).map((w) => this.card(w)).filter(Boolean);
    for (const slug of filters) {
      const ids = await this.genreMembers(slug);
      results = results.filter((r) => ids.has(r.mangaId));
    }
    const meta = (body && body.meta) || {};
    const next = Number(meta.current_page || page) < Number(meta.total_pages || 1) ? { page: page + 1 } : undefined;
    return { results, metadata: next };
  }

  async getMangaDetails(mangaId) {
    const id = oneLine(mangaId);
    if (!id) throw new Error('Arven Toons: unknown title id');
    const [work, genreBody] = await Promise.all([
      this.json(`/works/${encodeURIComponent(id)}`),
      this.json(`/works/${encodeURIComponent(id)}/genres`).catch(() => null),
    ]);
    const title = oneLine(work && work.title);
    if (!title) throw new Error('Arven Toons: title not found');
    const genres = (Array.isArray(genreBody && genreBody.data) ? genreBody.data : []).map((g) => oneLine(g && (g.name_en || g.slug))).filter(Boolean);
    const tags = [];
    tagNames(work).concat(genres).forEach((t) => {
      if (!tags.some((x) => lower(x) === lower(t))) tags.push(t);
    });
    const paragraphs = String((work && work.description) || '').replace(/\r/g, '').split(/\n\s*\n/);
    if (paragraphs.length > 1 && /^\s*You are reading\b/.test(paragraphs[0]) && /bookmark/i.test(paragraphs[0])) paragraphs.shift();
    const desc = paragraphs.join('\n\n').trim();
    const info = {
      title,
      image: pictureUrl(work.cover_url, 480),
      desc: desc || undefined,
      status: STATUS[lower(work.status)] || 'UNKNOWN',
      tags,
      medium: 'comics',
      ageRating: ageOf(work, genres),
    };
    if (oneLine(work.slug)) info.webURL = `${SITE}/series/${oneLine(work.slug)}`;
    const author = oneLine(work.author);
    if (author) info.author = author;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const id = oneLine(mangaId);
    if (!id) throw new Error('Arven Toons: unknown title id');
    const path = (page) => `/works/${encodeURIComponent(id)}/chapters?page=${page}&limit=100`;
    const first = await this.json(path(1));
    const rows = Array.isArray(first && first.data) ? first.data.slice() : [];
    const pages = Number(first && first.meta && first.meta.total_pages) || 1;
    for (let start = 2; start <= pages; start += 4) {
      const batch = [];
      for (let p = start; p < start + 4 && p <= pages; p++) batch.push(this.json(path(p)));
      const bodies = await Promise.all(batch);
      bodies.forEach((b) => (Array.isArray(b && b.data) ? b.data : []).forEach((c) => rows.push(c)));
    }
    const seen = new Set();
    const chapters = [];
    rows.forEach((c) => {
      const cid = oneLine(c && c.id);
      const number = Number(c && c.chapter_number);
      if (!cid || !Number.isFinite(number) || seen.has(cid)) return;
      seen.add(cid);
      const label = oneLine(c.title);
      const name = label && !/\bchapter\b/i.test(label) ? `Chapter ${numberText(number)} - ${label}` : `Chapter ${numberText(number)}`;
      const chapter = { id: cid, name, number };
      const time = timeOf(c.created_at);
      if (time !== undefined) chapter.time = time;
      if (Number(c.coins) > 0) chapter.name += ' (Locked)';
      chapters.push(chapter);
    });
    chapters.sort((a, b) => b.number - a.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const id = oneLine(chapterId);
    if (!id) throw new Error('Arven Toons: unknown chapter');
    const body = await this.json(`/chapters/${encodeURIComponent(id)}`);
    const pages = (Array.isArray(body && body.images) ? body.images : []).map((p) => pictureUrl(p)).filter(Boolean);
    if (!pages.length) throw new Error('Arven Toons has no pages for this chapter');
    return { id, mangaId: oneLine(mangaId) || oneLine(body && body.work_id), pages };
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
