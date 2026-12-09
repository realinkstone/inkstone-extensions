const SITE = 'https://timelesstoons.net';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const PROXY = 'https://wsrv.nl/?url=';
const MAX_SLUG = 200;

const FEEDS = [
  { id: 'latest', name: 'Latest Updates', sort: '' },
  { id: 'trending', name: 'Trending', sort: 'trending' },
  { id: 'popular', name: 'Popular', sort: 'popular' },
  { id: 'views', name: 'Most Viewed', sort: 'views' },
  { id: 'rating', name: 'Top Rated', sort: 'rating' },
  { id: 'az', name: 'Title A-Z', sort: 'az' },
  { id: 'za', name: 'Title Z-A', sort: 'za' },
];

const FALLBACK_TAGS = [
  'action', 'adventure', 'comedy', 'drama', 'ecchi', 'fantasy', 'harem', 'historical', 'horror', 'isekai', 'josei', 'magic', 'martial arts', 'mature', 'music', 'mystery',
  'psychological', 'reincarnation', 'romance', 'school life', 'sci-fi', 'seinen', 'shoujo', 'shounen', 'slice of life', 'sports', 'supernatural', 'thriller', 'tragedy', 'villainess',
];

const ADULT_TAGS = ['smut', 'erotica', 'hentai', 'adult', 'explicit'];
const MATURE_TAGS = ['ecchi', 'mature', 'taboo', 'gore'];

const STATUS = { ongoing: 'ONGOING', completed: 'COMPLETED', dropped: 'CANCELLED', cancelled: 'CANCELLED', hiatus: 'HIATUS' };

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function absolute(url) {
  const s = oneLine(url);
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return s.charAt(0) === '/' ? SITE + s : `${SITE}/${s}`;
}

function piece(value) {
  let s = oneLine(value).replace(/^\/+/, '').split(/[?#]/)[0];
  try {
    s = decodeURIComponent(s);
  } catch (e) {
  }
  return /^[^/\\]+$/.test(s) ? encodeURIComponent(s) : '';
}

function slugOfHref(href) {
  const s = oneLine(href).replace(/^https?:\/\/[^/]+/i, '');
  const m = /^\/([^/?#]+)\/?(?:[?#].*)?$/.exec(s);
  return m ? m[1] : '';
}

function coverOf(src) {
  const s = oneLine(src);
  if (!s) return '';
  let target = '';
  const m = /[?&]url=([^&]+)/.exec(s);
  if (m) {
    try {
      target = decodeURIComponent(m[1]);
    } catch (e) {
      target = m[1];
    }
  } else if (/^https?:\/\/cdn\.meowing\.org\//i.test(s)) {
    target = s.replace(/^https?:\/\//i, '');
  }
  if (!target) return absolute(s);
  return `${PROXY}${target}&w=300&output=webp&q=70`;
}

function titleCase(text) {
  return String(text).replace(/(^|[\s/(-])([a-z])/g, (all, a, b) => a + b.toUpperCase());
}

function ageOf(tags) {
  const low = tags.map((t) => oneLine(t).toLowerCase()).filter(Boolean);
  if (!low.length) return 18;
  if (low.some((t) => ADULT_TAGS.indexOf(t) >= 0)) return 18;
  if (low.some((t) => MATURE_TAGS.indexOf(t) >= 0)) return 16;
  return 0;
}

function numberOf(tail, label) {
  if (/^\d+(?:\.\d+)?$/.test(tail)) return Number(tail);
  const m = /(\d+(?:\.\d+)?)/.exec(String(label || ''));
  return m ? Number(m[1]) : undefined;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 1.5 } });
    this.pending = new Map();
    this.tags = null;
    this.tagsBuild = null;
    this.ratings = null;
    this.ratingsBuild = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async fetchText(path) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.requests.schedule(App.createRequest({ url: SITE + path, method: 'GET', headers: { 'User-Agent': UA, Accept: '*/*' } }));
        if (response.status !== 429 && (response.status < 502 || response.status > 504)) {
          if (response.status < 200 || response.status >= 300) throw new Error(`Timeless Toons: HTTP ${response.status} for ${path.split('?')[0]}`);
          return String(response.data || '');
        }
        last = response;
      } catch (e) {
        if (attempt === 1 || /Timeless Toons/.test(String(e && e.message)) || (e && e.kind === 'challenge')) throw e;
      }
      await new Promise((resolve) => setTimeout(resolve, last && last.status === 429 ? 2500 : 700));
    }
    if (last && last.status === 429) throw new Error('Timeless Toons: the site asked for a pause (HTTP 429), try again in a minute');
    throw new Error(`Timeless Toons: HTTP ${last ? last.status : 0} for ${path.split('?')[0]}`);
  }

  async json(path) {
    const text = await this.fetchText(path);
    try {
      return JSON.parse(text);
    } catch (e) {
      throw new Error('Timeless Toons: the site answered something other than its list data');
    }
  }

  once(key, make) {
    const hit = this.pending.get(key);
    if (hit && Date.now() - hit.at < 120000) return hit.promise;
    const promise = make();
    this.pending.set(key, { at: Date.now(), promise });
    promise.catch(() => {
      if (this.pending.get(key) && this.pending.get(key).promise === promise) this.pending.delete(key);
    });
    return promise;
  }

  async tagList() {
    if (this.tags && Date.now() - this.tags.at < 1800000) return this.tags.list;
    if (!this.tagsBuild) {
      this.tagsBuild = (async () => {
        try {
          const $ = cheerio.load(await this.fetchText('/?browse=1'));
          const seen = new Set();
          const list = [];
          $('a[href*="tag%5B%5D="], a[href*="tag[]="]').each((_, a) => {
            const m = /tag(?:%5B%5D|\[\])=([^&"]+)/i.exec($(a).attr('href') || '');
            if (!m) return;
            let id = m[1];
            try {
              id = decodeURIComponent(id.replace(/\+/g, ' '));
            } catch (e) {
            }
            id = oneLine(id).toLowerCase();
            if (id && !seen.has(id)) {
              seen.add(id);
              list.push(id);
            }
          });
          if (list.length < 10) throw new Error('Timeless Toons: tag list not found');
          this.tags = { at: Date.now(), list };
          return list;
        } catch (e) {
          if (e && e.kind === 'challenge') throw e;
          return FALLBACK_TAGS;
        }
      })().finally(() => {
        this.tagsBuild = null;
      });
    }
    return this.tagsBuild;
  }

  async getSearchTags() {
    const list = await this.tagList();
    return list.map((id) => ({ id, label: titleCase(id) }));
  }

  parseCards(html) {
    const $ = cheerio.load(`<div id="root">${String(html || '')}</div>`);
    const out = [];
    let all = 0;
    $('#root > a[data-type]').each((_, el) => {
      all += 1;
      const a = $(el);
      if (oneLine(a.attr('data-type')).toLowerCase() === 'novel') return;
      const mangaId = slugOfHref(a.attr('href'));
      const title = oneLine(a.find('h2').first().text());
      if (!mangaId || !title || mangaId.length > MAX_SLUG) return;
      const tags = a
        .find('span.uppercase')
        .map((_, s) => oneLine($(s).text()))
        .get()
        .filter(Boolean);
      const image = coverOf(a.find('img').first().attr('data-src'));
      out.push({ mangaId, title, image, tags, medium: 'comics', ageRating: 0 });
    });
    return { cards: out, all };
  }

  async ratingIndex() {
    if (this.ratings && Date.now() - this.ratings.at < 1800000) return this.ratings.map;
    if (!this.ratingsBuild) {
      this.ratingsBuild = (async () => {
        const list = await this.tagList();
        const map = new Map();
        const wanted = [];
        ADULT_TAGS.forEach((t) => list.indexOf(t) >= 0 && wanted.push([t, 18]));
        MATURE_TAGS.forEach((t) => list.indexOf(t) >= 0 && wanted.push([t, 16]));
        await Promise.all(
          wanted.map(async ([tag, age]) => {
            let offset = 0;
            for (let guard = 0; guard < 30; guard++) {
              const data = await this.json(`/?_ajax=search&tag%5B%5D=${encodeURIComponent(tag)}&offset=${offset}`);
              const page = this.parseCards(data.html);
              page.cards.forEach((c) => {
                if ((map.get(c.mangaId) || 0) < age) map.set(c.mangaId, age);
              });
              if (!data.has_more || !page.all) break;
              offset = typeof data.next_offset === 'number' ? data.next_offset : offset + page.all;
            }
          }),
        );
        this.ratings = { at: Date.now(), map };
        return map;
      })().finally(() => {
        this.ratingsBuild = null;
      });
    }
    return this.ratingsBuild;
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const feed = FEEDS.find((f) => f.id === ((request && request.feed) || FEEDS[0].id)) || FEEDS[0];
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const wanted = included
      .map((t) => oneLine(t && typeof t === 'object' ? t.id || t.label : t).toLowerCase())
      .filter(Boolean);
    if (wanted.length) {
      const known = await this.tagList();
      if (wanted.some((t) => known.indexOf(t) < 0)) return { results: [], metadata: undefined };
    }
    let offset = (metadata && Number(metadata.offset)) || 0;
    if (!(offset > 0)) offset = 0;
    const ratings = await this.ratingIndex();
    for (let hop = 0; hop < 3; hop++) {
      const params = ['_ajax=search'];
      if (query) params.push(`q=${encodeURIComponent(query)}`);
      if (feed.sort) params.push(`sort=${feed.sort}`);
      wanted.forEach((t) => params.push(`tag%5B%5D=${encodeURIComponent(t)}`));
      params.push(`offset=${offset}`);
      const data = await this.json(`/?${params.join('&')}`);
      const page = this.parseCards(data.html);
      const next = data.has_more && page.all ? (typeof data.next_offset === 'number' ? data.next_offset : offset + page.all) : null;
      const results = page.cards.map((c) => {
        const listed = ratings.get(c.mangaId);
        const card = { mangaId: c.mangaId, title: c.title, image: c.image, medium: 'comics', ageRating: listed !== undefined ? listed : ageOf(c.tags) };
        if (c.tags.length) card.tags = c.tags;
        return card;
      });
      if (results.length || next === null) return { results, metadata: next === null ? undefined : { offset: next } };
      offset = next;
    }
    return { results: [], metadata: { offset } };
  }

  async getMangaDetails(mangaId) {
    const slug = piece(mangaId);
    if (!slug) throw new Error('Timeless Toons: unknown title id');
    const h = await this.once(`t:${slug}`, () => this.fetchText(`/${slug}`));
    const $ = cheerio.load(h);
    const title = oneLine($('h1.l3-title').first().text());
    if (!title) throw new Error('Timeless Toons: title not found');
    const tags = [];
    $('a[href*="tag%5B%5D="], a[href*="tag[]="]').each((_, a) => {
      const text = oneLine($(a).text());
      if (text && tags.indexOf(text) < 0 && !$(a).closest('#root, nav, header, form').length) tags.push(text);
    });
    const people = [];
    $('.l3-person').each((_, el) => {
      const name = oneLine($(el).find('.truncate').first().text());
      const role = oneLine($(el).find('.l3-role').first().text()).toLowerCase();
      if (name) people.push({ name, role });
    });
    const names = [];
    ['author', 'artist'].forEach((role) => {
      people.filter((p) => p.role === role).forEach((p) => names.indexOf(p.name) < 0 && names.push(p.name));
    });
    const facts = $('.l3-fact')
      .map((_, el) => oneLine($(el).text()))
      .get();
    const statusWord = (/(Ongoing|Completed|Dropped|Hiatus|Cancelled)\s+series/i.exec(facts.join(' | ')) || [])[1];
    const desc = $('#series-desc').first().text().replace(/\r/g, '').trim();
    const info = {
      title,
      image: coverOf($('#cover-zoom-btn img').first().attr('data-src')),
      desc: desc || undefined,
      status: STATUS[(statusWord || '').toLowerCase()] || 'UNKNOWN',
      tags,
      webURL: `${SITE}/${slug}`,
      medium: 'comics',
      ageRating: ageOf(tags),
    };
    if (names.length) info.author = names.join(', ');
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const slug = piece(mangaId);
    if (!slug) throw new Error('Timeless Toons: unknown title id');
    const data = await this.json(`/?_chapters_html=1&series_slug=${slug}`);
    if (!data || data.success === false) throw new Error('Timeless Toons: the chapter list could not be read');
    const $ = cheerio.load(`<div id="root">${String(data.rows_html || '')}</div>`);
    const rows = [];
    $('#root a.chapter-row').each((_, el) => {
      const a = $(el);
      const id = oneLine(a.attr('data-ch-url') || a.attr('href')).replace(/^\/+/, '').split(/[?#]/)[0];
      if (!id) return;
      const label = oneLine(a.attr('data-ch-label')) || oneLine(a.find('.ch-title').first().text());
      const date = Number(a.attr('data-ch-date'));
      const coins = Number(a.attr('data-ch-coins')) || 0;
      rows.push({ id, label, time: date > 0 ? date * 1000 : undefined, locked: a.attr('data-ch-locked') === '1', coins });
    });
    const total = rows.length;
    const seen = new Set();
    const kept = [];
    rows.forEach((row, index) => {
      if (seen.has(row.id)) return;
      seen.add(row.id);
      const tail = (/-chapter-(.+)$/.exec(row.id) || [])[1] || '';
      kept.push({ row, index, tail, parsed: numberOf(tail, row.label) });
    });
    const numbered = kept.filter((k) => k.parsed !== undefined).map((k) => k.parsed);
    const before = numbered.length ? Math.max(0, Math.min(...numbered) - 1) : undefined;
    const chapters = [];
    kept.forEach(({ row, index, tail, parsed }) => {
      const number = parsed !== undefined ? parsed : before !== undefined ? before : total - index;
      const base = row.label || (tail ? `Chapter ${tail}` : 'Chapter');
      const name = row.locked ? `${base} (Locked, ${row.coins > 0 ? `${row.coins} coins` : 'Coins'})` : base;
      const chapter = { id: row.id, name, number };
      if (row.time !== undefined) chapter.time = row.time;
      chapters.push(chapter);
    });
    chapters.sort((a, b) => b.number - a.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const path = piece(chapterId);
    if (!path) throw new Error('Timeless Toons: unknown chapter');
    const h = await this.fetchText(`/${path}`);
    const $ = cheerio.load(h);
    const pages = $('img.reader-page')
      .map((_, el) => absolute($(el).attr('src') || $(el).attr('data-src')))
      .get()
      .filter(Boolean);
    if (!pages.length) {
      if (/coin balance|buy coins/i.test(h)) throw new Error('Timeless Toons: this chapter is locked behind coins on the site. The free chapters open without an account.');
      throw new Error('Timeless Toons has no pages for this chapter');
    }
    return { id: String(chapterId), mangaId: String(mangaId), pages };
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
