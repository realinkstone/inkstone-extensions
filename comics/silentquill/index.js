const SITE = 'https://silentquill.net';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const PAGE_SIZE = 24;

const FEEDS = [
  { id: 'latest', name: 'Latest Updates', status: '' },
  { id: 'ongoing', name: 'Ongoing', status: 'ongoing' },
  { id: 'completed', name: 'Completed', status: 'completed' },
];

const GENRES = [
  ['action', 'Action'], ['adaptation', 'Adaptation'], ['adventure', 'Adventure'], ['adult', 'Adult'], ['aliens', 'Aliens'], ['comedy', 'Comedy'], ['completed', 'Completed'],
  ['delinquents', 'Delinquents'], ['demons', 'Demons'], ['drama', 'Drama'], ['ecchi', 'Ecchi'], ['erotica', 'Erotica'], ['fantasy', 'Fantasy'], ['full-color', 'Full Color'],
  ['gender-bender', 'Gender Bender'], ['genderswap', 'Genderswap'], ['ghosts', 'Ghosts'], ['girls-love', "Girls' Love"], ['gore', 'Gore'], ['gyaru', 'Gyaru'], ['harem', 'Harem'],
  ['hentai', 'Hentai'], ['historical', 'Historical'], ['horror', 'Horror'], ['isekai', 'Isekai'], ['josei', 'Josei'], ['magic', 'Magic'], ['martial-arts', 'Martial Arts'],
  ['mature', 'Mature'], ['mecha', 'Mecha'], ['monster-girls', 'Monster Girls'], ['monsters', 'Monsters'], ['mystery', 'Mystery'], ['one-shot', 'One-shot'], ['psychological', 'Psychological'],
  ['reincarnation', 'Reincarnation'], ['romance', 'Romance'], ['school-life', 'School Life'], ['sci-fi', 'Sci-fi'], ['seinen', 'Seinen'], ['sexual-violence', 'Sexual Violence'],
  ['shoujo', 'Shoujo'], ['shounen', 'Shounen'], ['slice-of-life', 'Slice of Life'], ['smut', 'Smut'], ['sports', 'Sports'], ['supernatural', 'Supernatural'], ['suggestive', 'Suggestive'],
  ['survival', 'Survival'], ['thriller', 'Thriller'], ['tragedy', 'Tragedy'], ['video-games', 'Video Games'], ['web-comic', 'Web Comic'], ['zombies', 'Zombies'],
];

const ADULT_GENRES = ['adult', 'erotica', 'hentai', 'smut'];
const MATURE_GENRES = ['ecchi', 'mature', 'suggestive', 'sexual-violence', 'gore'];

const UNTAGGED = [
  'a-parallel-world-with-a-139-male-to-female-ratio-is-unexpectedly-normal-r18', 'life-reversal-dungeon', 'zombie-vs-onimusume', 'break-new-world',
  'is-it-okay-for-a-delusional-sister-to-fall-in-love-with-a-young-monk', 'isekai-love-hotel-this-room-is-a-harem', 'the-fallen-hero-and-the-rikka-witches',
  'the-hidden-strongest-knight-executed-in-the-kingdom-as-a-traitor-the-true-strongest-one-went-through-regression-and-became-a-hero-on-the-imperial-route',
  'the-saint-that-the-childhood-friend-fell-in-darkness', 'three-sisters-in-love-with-you',
];

const EXPLICIT_NAME = /\b(?:r-?18|nsfw|18\+|uncensored|love hotel|hentai|erotica?|smut)\b/i;

const STATUS = { ongoing: 'ONGOING', completed: 'COMPLETED', cancelled: 'CANCELLED', hiatus: 'HIATUS', dropped: 'CANCELLED' };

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
  const s = String(value === undefined || value === null ? '' : value).trim();
  try {
    return encodeURIComponent(decodeURIComponent(s));
  } catch (e) {
    return encodeURIComponent(s);
  }
}

function seriesSlug(href) {
  const m = /\/series\/([^/?#]+)/.exec(String(href || ''));
  if (!m) return '';
  try {
    return decodeURIComponent(m[1]);
  } catch (e) {
    return m[1];
  }
}

function ageOf(genreSlugs, name) {
  const has = (list) => genreSlugs.some((g) => list.indexOf(g) >= 0);
  if (has(ADULT_GENRES)) return 18;
  if (!genreSlugs.length || EXPLICIT_NAME.test(String(name || ''))) return 18;
  if (has(MATURE_GENRES)) return 16;
  return 0;
}

function flightOf(html) {
  const out = [];
  const re = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g;
  let m;
  while ((m = re.exec(html))) {
    try {
      out.push(JSON.parse(`"${m[1]}"`));
    } catch (e) {
    }
  }
  return out.join('');
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.pending = new Map();
    this.flagged = null;
    this.flaggedBuild = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map(([id, label]) => ({ id, label }));
  }

  async html(path) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.requests.schedule(App.createRequest({ url: SITE + path, method: 'GET', headers: { 'User-Agent': UA, Accept: 'text/html' } }));
        if (response.status !== 429 && (response.status < 502 || response.status > 504)) {
          if (response.status < 200 || response.status >= 300) throw new Error(`SilentQuill: HTTP ${response.status} for ${path}`);
          return String(response.data || '');
        }
        last = response;
      } catch (e) {
        if (attempt === 1 || /SilentQuill/.test(String(e.message))) throw e;
      }
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
    throw new Error(`SilentQuill: HTTP ${last ? last.status : 0} for ${path}`);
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

  cards(html) {
    const $ = cheerio.load(String(html || ''));
    const out = [];
    const seen = new Set();
    $('a.block[href^="/series/"]').each((_, el) => {
      const a = $(el);
      const mangaId = seriesSlug(a.attr('href'));
      const title = oneLine(a.find('h3').first().attr('title') || a.find('h3').first().text() || a.find('img').first().attr('alt'));
      if (!mangaId || !title || seen.has(mangaId)) return;
      seen.add(mangaId);
      out.push({ mangaId, title, image: absolute(a.find('img').first().attr('src')), medium: 'comics', ageRating: 0 });
    });
    return out;
  }

  totalOf(html) {
    const m = /(\d[\d,]*)\s+results/.exec(String(html || '').replace(/<!--.*?-->/g, ''));
    return m ? Number(m[1].replace(/,/g, '')) : 0;
  }

  searchPath(params, page) {
    const list = params.slice();
    if (page > 1) list.push(`page=${page}`);
    return '/search/' + (list.length ? `?${list.join('&')}` : '');
  }

  async flaggedSlugs() {
    if (this.flagged && Date.now() - this.flagged.at < 1800000) return this.flagged;
    if (!this.flaggedBuild) {
      this.flaggedBuild = (async () => {
        const eighteen = new Set(UNTAGGED);
        const sixteen = new Set();
        const jobs = [];
        ADULT_GENRES.forEach((g) => jobs.push([g, eighteen]));
        MATURE_GENRES.forEach((g) => jobs.push([g, sixteen]));
        await Promise.all(
          jobs.map(async ([genre, target]) => {
            for (let page = 1; page <= 10; page++) {
              const h = await this.html(this.searchPath([`genre=${encodeURIComponent(genre)}`], page));
              const cards = this.cards(h);
              cards.forEach((c) => target.add(c.mangaId));
              if (!cards.length || page * PAGE_SIZE >= this.totalOf(h)) break;
            }
          })
        );
        this.flagged = { at: Date.now(), eighteen, sixteen };
        return this.flagged;
      })().finally(() => {
        this.flaggedBuild = null;
      });
    }
    return this.flaggedBuild;
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const feed = FEEDS.find((f) => f.id === ((request && request.feed) || FEEDS[0].id)) || FEEDS[0];
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const first = included[0];
    const genre = oneLine(first && typeof first === 'object' ? first.id || first.label : first).toLowerCase().replace(/\s+/g, '-');
    const page = (metadata && Number(metadata.page)) || 1;
    const params = [];
    if (query) params.push(`q=${encodeURIComponent(query)}`);
    if (genre) params.push(`genre=${encodeURIComponent(genre)}`);
    if (feed.status) params.push(`status=${feed.status}`);
    const h = await this.html(this.searchPath(params, page));
    const results = this.cards(h);
    if (!results.length) return { results: [], metadata: undefined };
    const flagged = await this.flaggedSlugs();
    for (const r of results) {
      if (flagged.eighteen.has(r.mangaId) || EXPLICIT_NAME.test(r.title)) r.ageRating = 18;
      else if (flagged.sixteen.has(r.mangaId)) r.ageRating = 16;
    }
    const more = results.length > 0 && page * PAGE_SIZE < this.totalOf(h);
    return { results, metadata: more ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const slug = seriesSlug(`/series/${mangaId}`);
    if (!slug) throw new Error('SilentQuill: unknown title id');
    const h = await this.once(`t:${slug}`, () => this.html(`/series/${piece(slug)}/`));
    const $ = cheerio.load(h);
    const title = oneLine($('main h1').first().text());
    if (!title) throw new Error('SilentQuill: title not found');
    const genreSlugs = [];
    const genres = [];
    $('main a[href^="/search/?genre="]').each((_, a) => {
      const g = decodeURIComponent(String($(a).attr('href')).replace('/search/?genre=', '')).toLowerCase();
      const label = oneLine($(a).text());
      if (g && genreSlugs.indexOf(g) < 0) {
        genreSlugs.push(g);
        genres.push(label || g);
      }
    });
    let statusText = '';
    $('main dt').each((_, dt) => {
      if (/^status$/i.test(oneLine($(dt).text()))) statusText = oneLine($(dt).next('dd').text()).toLowerCase();
    });
    const desc = $('main .reader-content').first().text().replace(/\r/g, '').trim();
    const cover = $('main img[src^="/img/"]').first().attr('src') || '';
    const info = {
      title,
      image: cover ? `${absolute(cover)}${cover.indexOf('?') < 0 ? '?w=640' : ''}` : undefined,
      desc: desc || undefined,
      status: STATUS[statusText] || 'UNKNOWN',
      tags: genres,
      webURL: `${SITE}/series/${slug}/`,
      medium: 'comics',
      ageRating: ageOf(genreSlugs, `${title} ${slug}`),
    };
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const slug = seriesSlug(`/series/${mangaId}`);
    if (!slug) throw new Error('SilentQuill: unknown title id');
    const h = await this.once(`t:${slug}`, () => this.html(`/series/${piece(slug)}/`));
    const flight = flightOf(h);
    const m = /"chapters":(\[(?:\{"id":\d+,"slug":.*?\})?\]),"volumes":(\[.*?\]),"readDoneIds"/s.exec(flight);
    if (!m) {
      if (/has no chapters yet/i.test(flight)) return [];
      throw new Error('SilentQuill: the chapter list is missing from the title page');
    }
    let rows;
    let volumes;
    try {
      rows = JSON.parse(m[1]);
      volumes = JSON.parse(m[2]);
    } catch (e) {
      throw new Error('SilentQuill: the chapter list could not be read');
    }
    const volumeNumber = new Map();
    (Array.isArray(volumes) ? volumes : []).forEach((v) => {
      const n = /(\d+(?:\.\d+)?)/.exec(String(v && v.name));
      if (v && n) volumeNumber.set(v.id, n[1]);
    });
    const seen = new Set();
    const used = new Map();
    const chapters = [];
    (Array.isArray(rows) ? rows : []).forEach((row) => {
      const id = oneLine(row && row.slug);
      if (!id || seen.has(id)) return;
      seen.add(id);
      const label = oneLine(row.chapter_no);
      const sub = oneLine(row.subtitle);
      const lead = /^\d+(?:\.\d+)?/.exec(label);
      const number = Number.isFinite(Number(row.sort_key)) && row.sort_key !== null ? Number(row.sort_key) : lead ? Number(lead[0]) : chapters.length + 1;
      const repeats = used.get(number) || 0;
      used.set(number, repeats + 1);
      const chapter = { id, name: `Chapter ${label}${sub ? `: ${sub}` : ''}`, number: repeats ? number + repeats * 0.001 : number };
      if (row.volume_id !== null && row.volume_id !== undefined && volumeNumber.has(row.volume_id)) chapter.volume = String(volumeNumber.get(row.volume_id));
      chapters.push(chapter);
    });
    chapters.sort((a, b) => b.number - a.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const slug = seriesSlug(`/series/${mangaId}`);
    const chapter = oneLine(chapterId);
    if (!slug || !chapter) throw new Error('SilentQuill: unknown chapter');
    const h = await this.html(`/series/${piece(slug)}/${piece(chapter)}/`);
    const flight = flightOf(h);
    const m = /"pages":(\[\{"url":.*?\}\]),"chapterId"/s.exec(flight);
    if (!m) {
      const text = oneLine(cheerio.load(h)('main').text());
      const limit = /You have opened (\d+) chapters in the last hour/i.exec(text);
      if (limit) throw new Error(`SilentQuill: ${limit[1]} chapters were opened from this connection in the last hour, which is the site's limit without an account. Try again later.`);
      const cost = /This chapter costs (\d+) coins/i.exec(text);
      if (cost) throw new Error(`SilentQuill: this chapter costs ${cost[1]} coins on the site.`);
      throw new Error('SilentQuill has no pages for this chapter');
    }
    const protection = Number((/"protection":(\d+)/.exec(flight) || [])[1] || 0);
    if (protection > 0) throw new Error('SilentQuill: this chapter uses the site\'s page protection, which this source cannot open yet.');
    let list;
    try {
      list = JSON.parse(m[1]);
    } catch (e) {
      throw new Error('SilentQuill: the page list could not be read');
    }
    const pages = (Array.isArray(list) ? list : []).map((p) => absolute(p && p.url)).filter(Boolean);
    if (!pages.length) throw new Error('SilentQuill has no pages for this chapter');
    return { id: chapter, mangaId: slug, pages };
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
