const SITE = 'https://mangade.io';
const API = 'https://api.mangade.io/api';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const FEEDS = [
  { id: 'latest', name: 'Latest Added', sort: 'newest' },
  { id: 'popular', name: 'Most Viewed', sort: 'most-viewed' },
  { id: 'top', name: 'Top Rated', sort: 'rating' },
  { id: 'az', name: 'A to Z', sort: 'a-z' },
];

const GENRES = [
  [380, 'romance', 'Romance'], [3, 'fantasy', 'Fantasy'], [2, 'drama', 'Drama'], [387, 'action', 'Action'], [1, 'comedy', 'Comedy'], [388, 'adventure', 'Adventure'],
  [4, 'manhwa', 'Manhwa'], [386, 'webtoons', 'Webtoons'], [401, 'shounen', 'Shounen'], [398, 'shoujo', 'Shoujo'], [406, 'school-life', 'School Life'],
  [409, 'slice-of-life', 'Slice of Life'], [385, 'manhwa-hot', 'Hot Manhwa'], [396, 'supernatural', 'Supernatural'], [383, 'historical', 'Historical'], [421, 'seinen', 'Seinen'],
  [390, 'josei', 'Josei'], [379, 'mature', 'Mature'], [397, 'manhua', 'Manhua'], [395, 'mystery', 'Mystery'], [381, 'adaptation', 'Adaptation'], [407, 'isekai', 'Isekai'],
  [392, 'martial-arts', 'Martial Arts'], [389, 'magic', 'Magic'], [412, 'harem', 'Harem'], [423, 'horror', 'Horror'], [400, 'tragedy', 'Tragedy'], [411, 'ecchi', 'Ecchi'],
  [432, 'sci-fi', 'Sci-Fi'], [428, 'shounen-ai', 'Shounen Ai'], [402, 'reincarnation', 'Reincarnation'], [384, 'smut', 'Smut'], [382, 'adult', 'Adult'],
  [405, 'office-workers', 'Office Workers'], [399, 'manga', 'Manga'], [450, 'shoujo-ai', 'Shoujo Ai'], [439, 'sports', 'Sports'], [434, 'monsters', 'Monsters'],
  [414, 'demons', 'Demons'], [444, 'thriller', 'Thriller'], [403, 'time-travel', 'Time Travel'], [408, 'one-shot', 'One Shot'], [455, 'survival', 'Survival'],
  [391, 'royal-family', 'Royal Family'], [429, 'philosophical', 'Philosophical'], [454, 'yuri', 'Yuri'], [404, 'cooking', 'Cooking'], [449, 'crime', 'Crime'],
  [473, 'mecha', 'Mecha'], [415, 'villainess', 'Villainess'], [453, 'military', 'Military'], [410, 'psychological', 'Psychological'], [448, 'music', 'Music'],
  [442, 'crossdressin', 'Crossdressing'], [393, 'yaoi', 'Yaoi'], [420, 'vampire', 'Vampire'], [427, 'reverse-harem', 'Reverse Harem'], [416, 'medical', 'Medical'],
  [475, 'delinquents', 'Delinquents'], [474, 'ghosts', 'Ghosts'], [460, 'zombies', 'Zombies'], [435, 'superhero', 'Superhero'], [445, 'game', 'Game'], [456, 'police', 'Police'],
  [418, 'super-power', 'Super Power'],
];

const RATE_18 = [382, 384, 488];
const RATE_16 = [379, 411, 458, 436, 483, 422];
const HIDDEN_TAGS = ['completed', 'comic', 'comics', 'man', 'liexing', 'ping-ping-jun', 'my-team-manga', 'moder'];

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '...', ldquo: '"', rdquo: '"', lsquo: "'", rsquo: "'", ndash: '-', mdash: '-' };

function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function ascii(ch) {
  const map = { '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u2026': '...', '\u2013': '-', '\u2014': '-', '\u00a0': ' ' };
  return map[ch] !== undefined ? map[ch] : ch;
}

function plain(text) {
  return String(text || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (m, n) => ascii(String.fromCharCode(Number(n))))
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => ascii(String.fromCharCode(parseInt(n, 16))))
    .replace(/&([a-z]+);/gi, (m, n) => (ENTITIES[n.toLowerCase()] !== undefined ? ENTITIES[n.toLowerCase()] : m))
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function oneLine(text) {
  return plain(text).replace(/\s+/g, ' ').trim();
}

function upperFirst(text) {
  const s = oneLine(text);
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function ageOfGenres(ids) {
  if (ids.some((id) => RATE_18.indexOf(id) >= 0)) return 18;
  if (ids.some((id) => RATE_16.indexOf(id) >= 0)) return 16;
  return undefined;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.adult = null;
    this.adultAt = 0;
    this.mature = null;
    this.matureAt = 0;
    this.matureLoading = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map(([, slug, label]) => ({ id: slug, label }));
  }

  async api(path) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.requests.schedule(App.createRequest({ url: `${API}${path}`, method: 'GET', headers: { 'User-Agent': UA, Accept: 'application/json' } }));
        if (response.status !== 429 && (response.status < 502 || response.status > 504)) {
          if (response.status === 404) throw new Error('MangaDE: not found (HTTP 404)');
          if (response.status < 200 || response.status >= 300) throw new Error(`MangaDE: HTTP ${response.status}`);
          let body;
          try {
            body = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
          } catch (e) {
            throw new Error('MangaDE answered something that is not JSON');
          }
          if (!body || body.success === false) throw new Error(`MangaDE: ${oneLine(body && body.message) || 'the api refused the request'}`);
          return body.data;
        }
        last = response;
      } catch (e) {
        if (attempt === 1 || /MangaDE/.test(String(e.message))) throw e;
      }
      await pause(700);
    }
    throw new Error(`MangaDE: HTTP ${last ? last.status : 0}`);
  }

  async titlesOf(genreIds) {
    const filter = genreIds.map((id) => `genres[]=${id}`).join('&');
    const set = new Set();
    for (let page = 1; page <= 3; page++) {
      const data = await this.api(`/comics?page=${page}&size=1000&${filter}`);
      for (const it of Array.isArray(data && data.list) ? data.list : []) set.add(String(it.id));
      if (!data || page >= Number(data.totalPage || 1)) break;
    }
    return set;
  }

  async ratings() {
    const fresh = (at) => at && Date.now() - at < 1800000;
    if (!fresh(this.adultAt)) {
      let set = null;
      try {
        set = await this.titlesOf(RATE_18);
      } catch (e) {
        await pause(800);
        try {
          set = await this.titlesOf(RATE_18);
        } catch (e2) {
          console.error('MangaDE rating index failed: ' + (e2 && e2.message));
        }
      }
      if (set) {
        this.adult = set;
        this.adultAt = Date.now();
      }
    }
    if (!fresh(this.matureAt) && !this.matureLoading) {
      this.matureLoading = this.titlesOf(RATE_16)
        .then((set) => {
          this.mature = set;
          this.matureAt = Date.now();
        })
        .catch((e) => console.error('MangaDE 16 rating index failed: ' + (e && e.message)))
        .then(() => {
          this.matureLoading = null;
        });
    }
    return { adult: this.adult || new Set(), mature: this.mature || new Set() };
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const page = (metadata && metadata.page) || 1;
    const feed = FEEDS.find((f) => f.id === ((request && request.feed) || FEEDS[0].id)) || FEEDS[0];
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const tag = included.length ? GENRES.find((x) => x[1] === String((included[0] && included[0].id) || included[0])) : null;
    let path = `/comics?page=${page}&size=20&sort=${feed.sort}`;
    if (query) path += `&name=${encodeURIComponent(query)}`;
    if (tag) path += `&genres[]=${tag[0]}`;
    const [data, rated] = await Promise.all([this.api(path), this.ratings()]);
    const list = Array.isArray(data && data.list) ? data.list : [];
    const results = [];
    for (const it of list) {
      const title = oneLine(it && it.name);
      if (!it || !it.id || !title) continue;
      const id = String(it.id);
      const card = { mangaId: id, title, image: /^https?:\/\//.test(String(it.image || '')) ? it.image : '', medium: 'comics' };
      if (rated.adult.has(id)) card.ageRating = 18;
      else if (rated.mature.has(id)) card.ageRating = 16;
      results.push(card);
    }
    const total = Number((data && data.totalPage) || 1);
    return { results, metadata: results.length && page < total ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const d = await this.api(`/comics/${encodeURIComponent(mangaId)}/view`);
    const title = oneLine(d && d.name);
    if (!title) throw new Error('MangaDE: title not found');
    const genres = Array.isArray(d.genres) ? d.genres : [];
    const info = {
      title,
      image: /^https?:\/\//.test(String(d.image || '')) ? d.image : '',
      desc: plain(d.description) || undefined,
      status: 'UNKNOWN',
      tags: genres.filter((g) => g && HIDDEN_TAGS.indexOf(String(g.slug)) < 0).map((g) => oneLine(g.name)).filter(Boolean),
      webURL: d.slug ? `${SITE}/comic/${d.slug}-pid${d.id}` : SITE,
      medium: 'comics',
    };
    const age = ageOfGenres(genres.map((g) => Number(g && g.id)));
    if (age !== undefined) info.ageRating = age;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const d = await this.api(`/comics/${encodeURIComponent(mangaId)}/view`);
    const rows = [];
    const seen = new Set();
    for (const c of Array.isArray(d && d.news_chapters) ? d.news_chapters : []) {
      const slug = oneLine(c && c.slug);
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      const number = Number(c.chapter_number);
      const row = { id: slug, chapterId: slug, name: upperFirst(c.name) || `Chapter ${c.chapter_number}` };
      if (Number.isFinite(number)) row.number = number;
      const time = Date.parse(`${String(c.published_date || '').replace(' ', 'T')}Z`);
      if (Number.isFinite(time)) row.time = time;
      rows.push(row);
    }
    if (!rows.length) throw new Error('MangaDE has no chapters for this title yet');
    rows.sort((a, b) => (b.number || 0) - (a.number || 0) || (b.time || 0) - (a.time || 0));
    return rows;
  }

  async getChapterDetails(mangaId, chapterId) {
    const d = await this.api(`/chapters/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}/view`);
    const pages = (Array.isArray(d && d.chapter_images) ? d.chapter_images : []).map((x) => String((x && x.image) || '').trim()).filter((u) => /^https?:\/\//.test(u));
    if (!pages.length) throw new Error('MangaDE has no pages for this chapter yet');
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
