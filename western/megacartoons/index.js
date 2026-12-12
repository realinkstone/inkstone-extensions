const SITE = 'https://www.megacartoons.net';
const MIRROR = 'ww.funniermoments.net';
const PAGE_SIZE = 32;

const FEEDS = [{ id: 'series', name: 'All Series' }];

function clean(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

function slugOf(mangaId) {
  const slug = String(mangaId || '').trim();
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Error('MegaCartoons: unknown title id ' + mangaId);
  return slug;
}

function simple(text) {
  return String(text || '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function absolute(src) {
  const s = clean(src);
  if (!s) return '';
  if (/^https?:\/\//.test(s)) return s;
  return SITE + (s.charAt(0) === '/' ? '' : '/') + s;
}

function seconds(text) {
  const parts = clean(text).split(':').map((p) => parseInt(p, 10));
  if (!parts.length || parts.some((n) => !Number.isFinite(n))) return undefined;
  return parts.reduce((total, n) => total * 60 + n, 0);
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 6 } });
    this.pages = new Map();
    this.catalogPromise = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async html(url) {
    const hit = this.pages.get(url);
    if (hit && Date.now() - hit.at < 300000) return hit.html;
    let response = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html' } }));
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        if (attempt) throw e;
        continue;
      }
      if (response.status < 500 && response.status !== 429) break;
    }
    if (response.status === 404) throw new Error('MegaCartoons: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`MegaCartoons: HTTP ${response.status}`);
    const html = String(response.data || '');
    this.pages.set(url, { at: Date.now(), html });
    if (this.pages.size > 30) this.pages.delete(this.pages.keys().next().value);
    return html;
  }

  catalog() {
    if (!this.catalogPromise) {
      this.catalogPromise = this.html(`${SITE}/search/`)
        .then((html) => {
          const start = html.indexOf('const DATA = ');
          if (start < 0) throw new Error('MegaCartoons: the search page has no series list');
          const from = html.indexOf('{', start);
          let depth = 0;
          let end = -1;
          let inString = false;
          for (let i = from; i < html.length; i++) {
            const ch = html.charAt(i);
            if (inString) {
              if (ch === '\\') i++;
              else if (ch === '"') inString = false;
            } else if (ch === '"') inString = true;
            else if (ch === '{') depth++;
            else if (ch === '}' && --depth === 0) {
              end = i;
              break;
            }
          }
          if (end < 0) throw new Error('MegaCartoons: the series list on the search page is cut off');
          const data = JSON.parse(html.slice(from, end + 1));
          const rows = (data.series || [])
            .map((s) => {
              const m = /^\/video-serie\/([a-z0-9-]+)\/?$/.exec(String(s.u || ''));
              if (!m) return null;
              const pictures = Array.isArray(s.p) ? s.p : [];
              return { slug: m[1], name: clean(s.n) || m[1], count: parseInt(s.c, 10) || 0, seasons: Number(s.s) || 0, image: absolute(pictures[2] || '') };
            })
            .filter(Boolean);
          if (!rows.length) throw new Error('MegaCartoons: the series list on the search page is empty');
          return rows;
        })
        .catch((e) => {
          this.catalogPromise = null;
          throw e;
        });
    }
    return this.catalogPromise;
  }

  card(row) {
    return { mangaId: row.slug, title: row.name, image: row.image, summary: row.count ? `${row.count} episodes` : 'Cartoon series', ageRating: 0, medium: 'anime' };
  }

  cards(html) {
    const $ = cheerio.load(html);
    const out = [];
    $('a.card').each((_, el) => {
      const item = $(el);
      const m = /^\/([a-z0-9-]+)\/?$/.exec(String(item.attr('href') || ''));
      if (!m) return;
      const title = clean(item.find('.t').first().text());
      const label = clean(item.find('.s').first().text());
      const where = /^S(\d+)\s*\S\s*E(\d+)$/i.exec(label);
      out.push({
        slug: m[1],
        title,
        label,
        image: absolute(item.find('img').first().attr('src')),
        season: where ? parseInt(where[1], 10) : 0,
        episode: where ? parseInt(where[2], 10) : 0,
        duration: seconds(item.find('.dur').first().text()),
      });
    });
    return { items: out, next: $('a[rel="next"]').length > 0 };
  }

  async getSearchResults(request) {
    const rows = await this.catalog();
    const query = simple(request && request.title);
    if (!query) return { results: rows.map((r) => this.card(r)) };
    const words = query.split(' ');
    return { results: rows.filter((r) => words.every((w) => simple(r.name).indexOf(w) >= 0)).map((r) => this.card(r)) };
  }

  async episodes(slug, count) {
    const first = await this.html(`${SITE}/video-serie/${slug}/`);
    const firstCards = this.cards(first);
    const expected = count ? Math.ceil(count / PAGE_SIZE) : 1;
    const pages = [firstCards];
    if (expected > 1) {
      const urls = [];
      for (let p = 2; p <= Math.min(expected, 40); p++) urls.push(`${SITE}/video-serie/${slug}/page/${p}/`);
      (await Promise.all(urls.map((u) => this.html(u)))).forEach((html) => pages.push(this.cards(html)));
    }
    let last = pages[pages.length - 1];
    for (let p = pages.length + 1; last.next && p <= 40; p++) {
      last = this.cards(await this.html(`${SITE}/video-serie/${slug}/page/${p}/`));
      pages.push(last);
    }
    const seen = new Set();
    const all = [];
    pages.forEach((page) =>
      page.items.forEach((c) => {
        if (seen.has(c.slug)) return;
        seen.add(c.slug);
        all.push(c);
      }),
    );
    if (!all.length) throw new Error('MegaCartoons: this series has no episodes');
    return all;
  }

  async getMangaDetails(mangaId) {
    const slug = slugOf(mangaId);
    const rows = await this.catalog();
    const row = rows.find((r) => r.slug === slug);
    if (!row) throw new Error('MegaCartoons: this series is no longer on the site');
    const seasons = row.seasons ? ` in ${row.seasons} season${row.seasons === 1 ? '' : 's'}` : '';
    return {
      mangaInfo: {
        title: row.name,
        image: row.image,
        desc: `${row.name}: ${row.count} episodes${seasons}, episode by episode.`,
        status: 'COMPLETED',
        completed: true,
        tags: ['Cartoon'],
        webURL: `${SITE}/video-serie/${slug}/`,
        medium: 'anime',
        ageRating: 0,
      },
    };
  }

  async getChapters(mangaId) {
    const slug = slugOf(mangaId);
    const row = (await this.catalog()).find((r) => r.slug === slug);
    const all = await this.episodes(slug, row ? row.count : 0);
    const seasoned = all.some((c) => c.season > 0);
    let specials = 0;
    const chapters = all.map((c, i) => {
      const special = seasoned && c.season === 0;
      if (special) specials += 1;
      const chapter = {
        id: c.slug,
        chapterId: c.slug,
        name: c.season ? `S${c.season} E${c.episode}: ${c.title}` : c.title || c.label,
        number: !seasoned ? i + 1 : special ? specials : c.episode,
      };
      if (seasoned) {
        chapter.season = c.season;
        chapter.seasonName = special ? 'Specials' : `Season ${c.season}`;
      }
      if (c.image) chapter.thumbnail = c.image;
      if (c.duration) chapter.duration = c.duration;
      return chapter;
    });
    return chapters.sort((a, b) => (b.season || 0) - (a.season || 0) || b.number - a.number);
  }

  async getVideos(mangaId, chapterId) {
    const episode = slugOf(chapterId);
    const html = await this.html(`${SITE}/${episode}/`);
    const m = /https:\/\/www?\.megacartoons\.net\/[^"'<>\s\\]+\.mp4/.exec(html);
    if (!m) throw new Error('MegaCartoons: this episode has no video file');
    const file = m[0];
    return [
      { url: file, type: 'mp4', quality: 'Auto', server: 'MegaCartoons' },
      { url: file.replace(/^https:\/\/www?\.megacartoons\.net/, `https://${MIRROR}`), type: 'mp4', quality: 'Auto', server: 'FunnierMoments' },
    ];
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /\/art\/(series|ep)\/.+-(480|640)\.jpe?g(\?.*)?$/i.test(u),
      high: (u) => u.replace(/-(480|640)(\.jpe?g)(\?.*)?$/i, '$2$3'),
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
