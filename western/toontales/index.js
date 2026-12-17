const SITE = 'https://www.toontales.net';
const ART = SITE + '/art/ep/';

const SERIES = [
  ['looney-tunes', 'Looney Tunes', 'looney-tunes-wild-and-woolly-hare.jpg', 'Warner Bros. shorts: Bugs Bunny, Daffy Duck, Porky Pig, Sylvester, Road Runner and the rest.'],
  ['merrie-melodies', 'Merrie Melodies', 'merrie-melodies-whats-opera-doc.jpg', 'The second Warner Bros. shorts series, from the early musical cartoons to the late classics.'],
  ['tom-and-jerry', 'Tom and Jerry', 'tom-and-jerry-the-cat-concerto.jpg', 'The cat and mouse theatrical shorts.'],
  ['the-pink-panther-show', 'The Pink Panther Show', 'the-pink-panther-show-the-pink-phink.jpg', 'The Pink Panther shorts by DePatie and Freleng.'],
  ['disney', 'Disney Shorts', 'disney-steamboat-willie.jpg', 'Mickey Mouse, Donald Duck, Goofy, Pluto and the Silly Symphonies.'],
  ['popeye-the-sailor', 'Popeye the Sailor', 'popeye-the-sailor-spinach-packin-popeye.jpg', 'Popeye, Olive Oyl and Bluto.'],
];

const CHARACTERS = [
  ['bugs-bunny', 'Bugs Bunny'], ['daffy-duck', 'Daffy Duck'], ['porky-pig', 'Porky Pig'], ['elmer-fudd', 'Elmer Fudd'], ['sylvester', 'Sylvester'], ['tweety', 'Tweety'],
  ['foghorn-leghorn', 'Foghorn Leghorn'], ['road-runner', 'Road Runner'], ['wile-e-coyote', 'Wile E. Coyote'], ['speedy-gonzales', 'Speedy Gonzales'], ['yosemite-sam', 'Yosemite Sam'],
  ['pepe-le-pew', 'Pepe Le Pew'], ['marvin-the-martian', 'Marvin the Martian'], ['mickey-mouse', 'Mickey Mouse'], ['minnie-mouse', 'Minnie Mouse'], ['donald-duck', 'Donald Duck'],
  ['goofy', 'Goofy'], ['pluto', 'Pluto'], ['tom', 'Tom'], ['jerry', 'Jerry'], ['pink-panther', 'Pink Panther'], ['popeye', 'Popeye'],
];

const DATED = ['coal-black-and-de-sebben-dwarfs', 'angel-puss', 'tokio-jokio', 'bugs-bunny-nips-the-nips', 'all-this-and-rabbit-stew', 'tin-pan-alley-cats', 'mickeys-mellerdrammer'];
const DATED_NOTE = 'Content note: this short is built on racist caricatures of its time.';

const FEEDS = [{ id: 'series', name: 'Series' }].concat(SERIES.map((s) => ({ id: s[0], name: s[1] })));

function clean(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

function idOf(mangaId) {
  const m = /^(series|short):([a-z0-9%_-]+)$/i.exec(String(mangaId || '').trim());
  if (!m) throw new Error('ToonTales: unknown title id ' + mangaId);
  return { kind: m[1], slug: m[2] };
}

function simple(text) {
  return String(text || '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 8 } });
    this.pages = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return CHARACTERS.map((c) => ({ id: `character:${c[0]}`, label: c[1] }));
  }

  async html(url) {
    const hit = this.pages.get(url);
    if (hit && Date.now() - hit.at < 600000) return hit.html;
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
    if (response.status === 404) return '';
    if (response.status < 200 || response.status >= 300) throw new Error(`ToonTales: HTTP ${response.status}`);
    const html = String(response.data || '');
    this.pages.set(url, { at: Date.now(), html });
    if (this.pages.size > 40) this.pages.delete(this.pages.keys().next().value);
    return html;
  }

  cards(html) {
    const $ = cheerio.load(html);
    const out = [];
    $('a.c[href*="/short/"]').each((_, el) => {
      const item = $(el);
      const m = /\/short\/([a-z0-9%_-]+)\/?$/i.exec(String(item.attr('href') || ''));
      if (!m) return;
      const title = clean(item.find('b').first().text());
      const art = /\/art\/ep\/([a-z0-9-]+?)(?:-(?:240|480))?\.jpg/i.exec(String(item.find('img').first().attr('src') || ''));
      const series = art ? SERIES.map((r) => r[0]).find((k) => art[1].indexOf(k + '-') === 0) || '' : '';
      out.push({ slug: m[1], title, image: art ? `${ART}${art[1]}-480.jpg` : '', series });
    });
    return out;
  }

  async everything() {
    if (this.all && Date.now() - this.all.at < 1800000) return this.all.cards;
    const seen = new Set();
    const cards = [];
    for (const row of SERIES) {
      for (const c of await this.shortsOf(row[0])) {
        if (seen.has(c.slug)) continue;
        seen.add(c.slug);
        cards.push(c);
      }
    }
    this.all = { at: Date.now(), cards };
    return cards;
  }

  lastPage(html) {
    let last = 1;
    const re = /(?:\/page\/|[?&;]paged=)(\d+)/g;
    let m = re.exec(html);
    while (m) {
      last = Math.max(last, parseInt(m[1], 10));
      m = re.exec(html);
    }
    return last;
  }

  short(c) {
    const row = SERIES.find((s) => s[0] === c.series);
    return { mangaId: `short:${c.slug}`, title: c.title, image: c.image, summary: row ? row[1] : 'Cartoon short', ageRating: DATED.indexOf(c.slug) >= 0 ? 16 : 0, medium: 'anime' };
  }

  seriesCard(row) {
    return { mangaId: `series:${row[0]}`, title: row[1], image: ART + row[2], summary: 'Cartoon series', ageRating: 0, medium: 'anime' };
  }

  async getSearchResults(request, metadata) {
    const title = clean(request && request.title);
    const page = Math.max(1, (metadata && metadata.page) || 1);
    const picked = ((request && request.includedTags) || []).map((t) => String((t && t.id) || ''));
    const character = picked.map((id) => /^character:([a-z0-9-]+)$/.exec(id)).find(Boolean);
    const feed = SERIES.find((s) => s[0] === (request && request.feed));
    let url;
    if (title) url = '';
    else if (character) url = `${SITE}/characters/${character[1]}/${page > 1 ? `page/${page}/` : ''}`;
    else if (feed) url = `${SITE}/series/${feed[0]}/${page > 1 ? `page/${page}/` : ''}`;
    else return { results: SERIES.map((row) => this.seriesCard(row)) };

    const results = [];
    if (title && page === 1) {
      const words = simple(title).split(' ').filter(Boolean);
      for (const row of SERIES) {
        const name = simple(row[1]);
        if (words.length && words.every((w) => name.indexOf(w) >= 0)) results.push(this.seriesCard(row));
      }
    }
    if (title) {
      const words = simple(title).split(' ').filter(Boolean);
      const hits = (await this.everything()).filter((c) => words.every((w) => simple(c.title).indexOf(w) >= 0));
      for (const c of hits.slice((page - 1) * 24, page * 24)) results.push(this.short(c));
      return { results, metadata: hits.length > page * 24 ? { page: page + 1 } : undefined };
    }
    const html = await this.html(url);
    const cards = this.cards(html);
    for (const c of cards) results.push(this.short(c));
    return { results, metadata: cards.length && page < this.lastPage(html) ? { page: page + 1 } : undefined };
  }

  async shortsOf(slug) {
    const base = `${SITE}/series/${slug}/`;
    const first = await this.html(base);
    const pages = Math.min(40, this.lastPage(first));
    const urls = [];
    for (let p = 2; p <= pages; p++) urls.push(`${base}page/${p}/`);
    const rest = await Promise.all(urls.map((u) => this.html(u)));
    const seen = new Set();
    const all = [];
    for (const html of [first].concat(rest)) {
      for (const c of this.cards(html)) {
        if (seen.has(c.slug)) continue;
        seen.add(c.slug);
        all.push(c);
      }
    }
    if (!all.length) throw new Error('ToonTales: this series has no shorts');
    return all.sort((a, b) => {
      const x = simple(a.title);
      const y = simple(b.title);
      return x < y ? -1 : x > y ? 1 : 0;
    });
  }

  async shortPage(slug) {
    const html = await this.html(`${SITE}/short/${slug}/`);
    if (!html) throw new Error('ToonTales: this short is gone (HTTP 404)');
    return html;
  }

  async getMangaDetails(mangaId) {
    const { kind, slug } = idOf(mangaId);
    if (kind === 'series') {
      const row = SERIES.find((s) => s[0] === slug);
      if (!row) throw new Error('ToonTales: unknown series');
      return {
        mangaInfo: {
          title: row[1],
          image: ART + row[2],
          desc: row[3],
          status: 'COMPLETED',
          completed: true,
          tags: ['Cartoon'],
          webURL: `${SITE}/series/${slug}/`,
          medium: 'anime',
          ageRating: 0,
        },
      };
    }
    const $ = cheerio.load(await this.shortPage(slug));
    const title = clean($('h1').first().text());
    if (!title) throw new Error('ToonTales: this page is not a short');
    const tags = ['Cartoon'];
    $('main a[href*="/characters/"], main a[href*="/series/"]').each((_, el) => {
      const name = clean($(el).text());
      const own = $(el).closest('.menu, header, footer, nav').length === 0;
      if (own && name && !/^All\b/.test(name) && tags.indexOf(name) < 0) tags.push(name);
    });
    const dated = DATED.indexOf(slug) >= 0;
    const desc = clean($('meta[property="og:description"]').attr('content'));
    return {
      mangaInfo: {
        title,
        image: (/"thumbnailUrl":"([^"]+)"/.exec(String($('script[type="application/ld+json"]').first().html() || '')) || [])[1] || '',
        desc: [dated ? DATED_NOTE : '', desc].filter(Boolean).join('\n\n') || undefined,
        status: 'COMPLETED',
        completed: true,
        tags,
        webURL: `${SITE}/short/${slug}/`,
        medium: 'anime',
        ageRating: dated ? 16 : 0,
      },
    };
  }

  async getChapters(mangaId) {
    const { kind, slug } = idOf(mangaId);
    if (kind === 'short') return [{ id: slug, chapterId: slug, name: 'Cartoon', number: 1 }];
    const all = await this.shortsOf(slug);
    return all
      .map((c, i) => ({ id: c.slug, chapterId: c.slug, name: c.title || `Short ${i + 1}`, number: i + 1, thumbnail: c.image || undefined }))
      .reverse();
  }

  async getVideos(mangaId, chapterId) {
    const slug = String(chapterId || '').trim();
    if (!/^[a-z0-9%_-]+$/i.test(slug)) throw new Error('ToonTales: unknown episode id ' + chapterId);
    const html = await this.shortPage(slug);
    const m = /https:\/\/(?:www|ww)\.toontales\.net\/[^"'<>\\]+?\.mp4/.exec(html);
    if (!m) throw new Error('ToonTales: this short has no video file');
    return [{ url: m[0].replace(/ /g, '%20'), type: 'mp4', quality: 'Auto', server: 'ToonTales' }];
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      hosts: ['www.toontales.net'],
      match: (u) => /-\d{2,4}x\d{2,4}\.(jpe?g|png|webp)(\?.*)?$/i.test(u),
      high: (u) => u.replace(/-\d{2,4}x\d{2,4}(\.(jpe?g|png|webp))(\?.*)?$/i, '$1$3'),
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
