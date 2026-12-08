const SITE = 'https://hachirumi.com';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const NAME = 'Hachirumi Scans';
const PAGE_SIZE = 30;
const CACHE_MS = 600000;

const FEEDS = [
  { id: 'latest', name: 'Recently Updated', path: '/' },
  { id: 'series', name: 'Series', path: '/series/' },
  { id: 'oneshots', name: 'Oneshots', path: '/oneshots/' },
  { id: 'az', name: 'A to Z', path: '/' },
  { id: 'nsfw', name: 'NSFW', path: '/nsfw/' },
];

const SUGGESTIVE = /\b(ecchi|lewd|sex|sexy|sexual|sexuality|erotic\w*|boobs?|oppai|breasts?|tits|nude|naked|underwear|panties|bikini|fetish|seduc\w*|succubus|virgin|dick|milf|hentai|bdsm|porn\w*|horny|lust\w*)\b/i;
const SOCIAL = /(twitter|pixiv|fanbox|fantia|booth|website|instagram|youtube|bsky|bluesky|skeb|patreon|ci-en|linktree|tumblr|facebook|\bx\b)/i;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '...', ldquo: '"', rdquo: '"', lsquo: "'", rsquo: "'", ndash: '-', mdash: '-' };

function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function codePoint(n) {
  try {
    return String.fromCodePoint(n);
  } catch (e) {
    return '';
  }
}

function plain(text) {
  return String(text || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (m, n) => codePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => codePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => (ENTITIES[n.toLowerCase()] !== undefined ? ENTITIES[n.toLowerCase()] : m))
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function oneLine(text) {
  return plain(text).replace(/\s+/g, ' ').trim();
}

function cleanDescription(html) {
  let s = String(html || '');
  s = s.replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, (m, inner) => {
    const t = oneLine(inner);
    return t.length < 40 && SOCIAL.test(t) ? '' : m;
  });
  s = s.replace(/<img\b[^>]*>/gi, '').replace(/\r/g, '');
  return plain(s).length ? s.trim() : undefined;
}

function encodePiece(piece) {
  let p = String(piece);
  let query = '';
  const q = p.indexOf('?');
  if (q >= 0) {
    query = p.slice(q);
    p = p.slice(0, q);
  }
  try {
    p = decodeURIComponent(p);
  } catch (e) {
  }
  return encodeURIComponent(p) + query;
}

function coverUrl(path) {
  const m = /^(\/media\/manga\/.+\/)([^\/]+?)(?:_blur)?\.(?:png|jpe?g|gif|webp)$/i.exec(String(path || ''));
  if (!m) return path ? SITE + path : '';
  const name = m[2];
  return SITE + m[1] + (/^(\d{4,6}|\d{1,2})$/.test(name) ? name + '_shrunk.webp' : name + '.webp');
}

function ageOf(title, nsfw) {
  if (nsfw) return 18;
  return SUGGESTIVE.test(title) ? 16 : 0;
}

function parseCards(html) {
  const text = String(html || '');
  const parts = text.split('<div class="card h-100 text-center">');
  const cards = [];
  for (let i = 1; i < parts.length; i++) {
    const chunk = parts[i];
    const slug = /href="\/read\/manga\/([^\/"]+)\/"/.exec(chunk);
    if (!slug) continue;
    const cover = /(?:data-src|src)="(\/media\/manga\/[^"]+)"/.exec(chunk);
    const titleTag = /<h7 class="card-title">\s*<a [^>]*>([\s\S]*?)<\/a>/.exec(chunk);
    const alt = /alt="Cover for ([^"]*)"/.exec(chunk);
    const title = oneLine(titleTag ? titleTag[1] : alt ? alt[1] : '');
    if (!title) continue;
    cards.push({ slug: slug[1], title, key: title.toLowerCase(), cover: cover ? cover[1] : '', nsfw: /badge-danger[^>]*>\s*NSFW/i.test(chunk) });
  }
  if (parts.length > 1 && cards.length < (parts.length - 1) / 2) throw new Error(`${NAME}: the list page changed and its titles could not be read`);
  return cards;
}

function unique(cards) {
  const seen = new Set();
  return cards.filter((c) => (seen.has(c.slug) ? false : (seen.add(c.slug), true)));
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.pages = new Map();
    this.series = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return [];
  }

  async get(path, accept) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.requests.schedule(App.createRequest({ url: `${SITE}${path}`, method: 'GET', headers: { 'User-Agent': UA, Accept: accept } }));
        if (response.status < 502 || response.status > 504) {
          if (response.status === 404) throw new Error(`${NAME}: not found (HTTP 404)`);
          if (response.status < 200 || response.status >= 300) throw new Error(`${NAME}: HTTP ${response.status}`);
          return response.data;
        }
        last = response;
      } catch (e) {
        if (attempt === 1 || String(e && e.message).indexOf(NAME) === 0) throw e;
      }
      await pause(700);
    }
    throw new Error(`${NAME}: HTTP ${last ? last.status : 0}`);
  }

  listPage(path) {
    const hit = this.pages.get(path);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise;
    const promise = this.get(path, 'text/html').then(parseCards);
    this.pages.set(path, { at: Date.now(), promise });
    promise.catch(() => {
      if (this.pages.get(path) && this.pages.get(path).promise === promise) this.pages.delete(path);
    });
    return promise;
  }

  async nsfwSlugs() {
    const cards = await this.listPage('/nsfw/');
    return new Set(cards.map((c) => c.slug));
  }

  toResult(card, nsfw) {
    const flagged = card.nsfw || nsfw.has(card.slug);
    const result = { mangaId: card.slug, title: card.title, image: coverUrl(card.cover), medium: 'comics', ageRating: ageOf(card.title, flagged) };
    return result;
  }

  async cardsFor(query, feed) {
    if (query) {
      const [all, flagged] = await Promise.all([this.listPage('/'), this.listPage('/nsfw/')]);
      const words = query.split(/\s+/).filter(Boolean);
      return unique(all.concat(flagged)).filter((c) => {
        const hay = (c.title + ' ' + c.slug.replace(/[-_]+/g, ' ')).toLowerCase();
        return words.every((w) => hay.indexOf(w) >= 0);
      });
    }
    if (feed.id === 'az') {
      const [all, flagged] = await Promise.all([this.listPage('/'), this.listPage('/nsfw/')]);
      return unique(all.concat(flagged)).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    }
    return this.listPage(feed.path);
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title).toLowerCase();
    const page = (metadata && metadata.page) || 1;
    const feed = FEEDS.find((f) => f.id === ((request && request.feed) || FEEDS[0].id)) || FEEDS[0];
    const [nsfw, cards] = await Promise.all([this.nsfwSlugs(), this.cardsFor(query, feed)]);
    const start = (page - 1) * PAGE_SIZE;
    const slice = cards.slice(start, start + PAGE_SIZE);
    return { results: slice.map((c) => this.toResult(c, nsfw)), metadata: start + PAGE_SIZE < cards.length ? { page: page + 1 } : undefined };
  }

  seriesData(slug) {
    const hit = this.series.get(slug);
    if (hit && Date.now() - hit.at < 180000) return hit.promise;
    const promise = this.get(`/api/series/${encodeURIComponent(slug)}/`, 'application/json').then((body) => {
      let data;
      try {
        data = JSON.parse(body);
      } catch (e) {
        throw new Error(`${NAME} answered something that is not JSON`);
      }
      if (!data || typeof data.chapters !== 'object') throw new Error(`${NAME}: title not found`);
      return data;
    });
    this.series.set(slug, { at: Date.now(), promise });
    promise.catch(() => {
      if (this.series.get(slug) && this.series.get(slug).promise === promise) this.series.delete(slug);
    });
    return promise;
  }

  async getMangaDetails(mangaId) {
    const [d, nsfw] = await Promise.all([this.seriesData(mangaId), this.nsfwSlugs()]);
    const title = oneLine(d.title);
    if (!title) throw new Error(`${NAME}: title not found`);
    const author = oneLine(d.author);
    const artist = oneLine(d.artist);
    const info = {
      title,
      image: coverUrl(d.cover),
      status: 'UNKNOWN',
      webURL: `${SITE}/read/manga/${encodeURIComponent(mangaId)}/`,
      medium: 'comics',
      ageRating: ageOf(title, nsfw.has(mangaId)),
    };
    const desc = cleanDescription(d.description);
    const groups = Object.keys(d.groups || {}).map((id) => oneLine(d.groups[id])).filter(Boolean);
    if (desc) info.desc = desc;
    else if (groups.length) info.desc = `Scanlated by ${groups.join(', ')}.`;
    if (author || artist) info.author = author && artist && author !== artist ? `${author}, ${artist}` : author || artist;
    return { mangaInfo: info };
  }

  groupOf(d, chapter) {
    const groups = (chapter && chapter.groups) || {};
    for (const list of [chapter && chapter.preferred_sort, d && d.preferred_sort]) {
      for (const id of Array.isArray(list) ? list : []) if (groups[id] && groups[id].length) return String(id);
    }
    for (const id of Object.keys(groups)) if (groups[id] && groups[id].length) return String(id);
    return null;
  }

  async getChapters(mangaId) {
    const d = await this.seriesData(mangaId);
    const rows = [];
    for (const key of Object.keys(d.chapters)) {
      const c = d.chapters[key];
      if (!c || c.is_public === false) continue;
      const gid = this.groupOf(d, c);
      if (gid === null) continue;
      const number = Number(key);
      const title = oneLine(c.title);
      const row = { id: String(key), chapterId: String(key), name: title ? (key === '0' ? title : `Chapter ${key} - ${title}`) : `Chapter ${key}` };
      if (Number.isFinite(number)) row.number = number;
      const group = oneLine(d.groups && d.groups[gid]);
      if (group) row.group = group;
      const volume = String(c.volume === undefined || c.volume === null ? '' : c.volume).trim();
      if (volume && volume !== '0') row.volume = volume;
      const stamp = Number(c.release_date && c.release_date[gid]);
      if (Number.isFinite(stamp) && stamp > 0) row.time = stamp * 1000;
      rows.push(row);
    }
    if (!rows.length) throw new Error(`${NAME} has no chapters for this title yet`);
    rows.sort((a, b) => (b.number || 0) - (a.number || 0));
    return rows;
  }

  async getChapterDetails(mangaId, chapterId) {
    const d = await this.seriesData(mangaId);
    const c = d.chapters[chapterId];
    if (!c) throw new Error(`${NAME}: chapter not found`);
    if (c.is_public === false) throw new Error(`${NAME}: this chapter is not public`);
    const gid = this.groupOf(d, c);
    if (gid === null) throw new Error(`${NAME} has no pages for this chapter yet`);
    const base = `${SITE}/media/manga/${encodeURIComponent(mangaId)}/chapters/${encodePiece(c.folder)}/${encodeURIComponent(gid)}/`;
    const pages = c.groups[gid].map((f) => base + encodePiece(f));
    return { id: chapterId, mangaId, pages };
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
