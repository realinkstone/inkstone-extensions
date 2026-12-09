const SITE = 'https://mangayi.com';
const COVER = 'https://scp.keterfoundation.com/cover/';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const PAGE_SIZE = 24;

const FEEDS = [
  { id: 'latest', name: 'Latest Updates' },
  { id: 'trending', name: 'Trending', list: 'Trending' },
  { id: 'popular', name: 'Most Popular', list: 'Most Popular' },
];

const GENRES = [
  ['4-Koma', '4-koma'], ['Action', 'action'], ['Adult', 'adult'], ['Adventure', 'adventure'], ['Artbook', 'artbook'], ['Award Winning', 'award-winning'], ['Comedy', 'comedy'],
  ['Cooking', 'cooking'], ['Doujinshi', 'doujinshi'], ['Drama', 'drama'], ['Ecchi', 'ecchi'], ['Erotica', 'erotica'], ['Fantasy', 'fantasy'], ['Gender Bender', 'gender-bender'],
  ['Gore', 'gore'], ['Harem', 'harem'], ['Historical', 'historical'], ['Horror', 'horror'], ['Isekai', 'isekai'], ['Josei', 'josei'], ['Manhua', 'manhua'], ['Manhwa', 'manhwa'],
  ['Martial Arts', 'martial-arts'], ['Mecha', 'mecha'], ['Medical', 'medical'], ['Music', 'music'], ['Mystery', 'mystery'], ['One Shot', 'one-shot'], ['Overpowered MC', 'overpowered-mc'],
  ['Psychological', 'psychological'], ['Reincarnation', 'reincarnation'], ['Romance', 'romance'], ['School Life', 'school-life'], ['Sci-Fi', 'sci-fi'], ['Seinen', 'seinen'],
  ['Sexual Violence', 'sexual-violence'], ['Shoujo Ai', 'shoujo-ai'], ['Shoujo', 'shoujo'], ['Shounen Ai', 'shounen-ai'], ['Shounen', 'shounen'], ['Slice of Life', 'slice-of-life'],
  ['Sports', 'sports'], ['Super Power', 'super-power'], ['Supernatural', 'supernatural'], ['Survival', 'survival'], ['Time Travel', 'time-travel'], ['Tragedy', 'tragedy'],
  ['Webtoon', 'webtoon'], ['Yaoi', 'yaoi'], ['Yuri', 'yuri'],
];

const ADULT_LABELS = ['adult', 'erotica', 'hentai', 'smut', 'sexual violence'];
const MATURE_LABELS = ['ecchi', 'gore', 'doujinshi', 'loli', 'shota'];
const NAME_18 = /\b(?:sex|sexual|porn\w*|hentai|erotic|erotica|orgy|slut|bdsm|rape|incest|nsfw|uncensored)\b/i;
const NAME_16 = /\b(?:sexy|lewd|naked|nude)\b/i;

const STATUS = { 1: 'ONGOING', 2: 'COMPLETED' };

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function slugOf(id) {
  const s = oneLine(id);
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) ? s : '';
}

function ageOf(genres, names) {
  const low = genres.map((g) => oneLine(g).toLowerCase());
  if (!low.length) return 18;
  let age = 0;
  if (low.some((g) => ADULT_LABELS.indexOf(g) >= 0)) age = 18;
  else if (low.some((g) => MATURE_LABELS.indexOf(g) >= 0)) age = 16;
  for (const name of names) {
    if (NAME_18.test(name)) return 18;
    if (NAME_16.test(name)) age = Math.max(age, 16);
  }
  return age;
}

function numberOf(id, name) {
  const parts = String(id).split('-');
  if (parts.every((p) => /^\d+$/.test(p))) {
    const n = Number(parts.length === 1 ? parts[0] : `${parts[0]}.${parts.slice(1).join('')}`);
    if (Number.isFinite(n)) return n;
  }
  const m = /Chapter\s+(\d+(?:\.\d+)?)/i.exec(String(name || ''));
  return m ? Number(m[1]) : NaN;
}

function timeOf(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(text || ''));
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = [];
  for (let w = 0; w < Math.min(limit, items.length); w++) {
    workers.push(
      (async () => {
        while (next < items.length) {
          const i = next++;
          out[i] = await fn(items[i], i);
        }
      })(),
    );
  }
  await Promise.all(workers);
  return out;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 8 } });
    this.titles = new Map();
    this.home = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map(([label, id]) => ({ id, label }));
  }

  async send(url, method, body, accept) {
    let last = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const headers = { 'User-Agent': UA, Accept: accept };
        if (body !== undefined) headers['Content-Type'] = 'application/json';
        const options = { url, method, headers };
        if (body !== undefined) options.body = JSON.stringify(body);
        const response = await this.requests.schedule(App.createRequest(options));
        if (response.status !== 429 && (response.status < 502 || response.status > 504)) return response;
        last = response;
      } catch (e) {
        if (attempt === 2) throw e;
      }
      await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
    }
    throw new Error(`MangaYi: HTTP ${last ? last.status : 0} for ${url.replace(SITE, '')}`);
  }

  async api(body) {
    const response = await this.send(`${SITE}/api/search`, 'POST', body, 'application/json');
    if (response.status === 400) return { results: [], total: 0 };
    if (response.status === 204) return null;
    if (response.status < 200 || response.status >= 300) throw new Error(`MangaYi: HTTP ${response.status} for the title list`);
    try {
      return JSON.parse(String(response.data || ''));
    } catch (e) {
      return null;
    }
  }

  async titleInfo(slug) {
    const hit = this.titles.get(slug);
    if (hit) return hit;
    const d = await this.api({ m: slug });
    if (!d || !d.t) throw new Error('MangaYi: title not found');
    const genres = (Array.isArray(d.gn) ? d.gn : []).map((g) => oneLine(Array.isArray(g) ? g[0] : g)).filter(Boolean);
    const alt = (Array.isArray(d.n) ? d.n : []).map(oneLine).filter(Boolean);
    const info = {
      slug,
      title: oneLine(d.t),
      alt,
      genres,
      age: ageOf(genres, [oneLine(d.t)].concat(alt)),
      desc: (Array.isArray(d.d) ? d.d : [d.d]).map((p) => String(p === undefined || p === null ? '' : p).replace(/\r/g, '').trim()).filter(Boolean).join('\n\n'),
      author: (Array.isArray(d.a) ? d.a : []).map((a) => oneLine(Array.isArray(a) ? a[1] : a)).filter(Boolean).join(', '),
      status: STATUS[d.s] || 'UNKNOWN',
    };
    if (this.titles.size > 4000) this.titles.delete(this.titles.keys().next().value);
    this.titles.set(slug, info);
    return info;
  }

  async homeList(label) {
    if (!this.home || Date.now() - this.home.at > 600000) {
      const response = await this.send(`${SITE}/`, 'GET', undefined, 'text/html');
      if (response.status < 200 || response.status >= 300) throw new Error(`MangaYi: HTTP ${response.status} for the home page`);
      const $ = cheerio.load(String(response.data || ''));
      const lists = {};
      $('script[type="application/ld+json"]').each((_, el) => {
        try {
          const data = JSON.parse($(el).contents().text() || $(el).html() || '');
          if (data && data['@type'] === 'ItemList' && Array.isArray(data.itemListElement)) {
            lists[String(data.name || '')] = data.itemListElement
              .map((item) => ({ i: slugOf((/\/read\/([^/?#]+)/.exec(String(item.url || '')) || [])[1]), t: oneLine(item.name) }))
              .filter((item) => item.i && item.t);
          }
        } catch (e) {
        }
      });
      this.home = { at: Date.now(), lists };
    }
    const key = Object.keys(this.home.lists).find((name) => name.indexOf(label) === 0);
    return key ? this.home.lists[key] : [];
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const page = (metadata && Number(metadata.page)) || 1;
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const first = included[0];
    const genre = oneLine(first && typeof first === 'object' ? first.id || first.label : first).toLowerCase();
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    let cards;
    let more = false;
    if (query) {
      const d = await this.api({ s: query.toLowerCase(), p: page });
      cards = d && Array.isArray(d.results) ? d.results : [];
      more = !!d && page * PAGE_SIZE < Number(d.total);
    } else if (genre && GENRES.some((g) => g[1] === genre)) {
      const d = await this.api({ g: genre, p: page });
      cards = d && Array.isArray(d.results) ? d.results : [];
      more = !!d && page * PAGE_SIZE < Number(d.total);
    } else if (feed.list) {
      cards = page > 1 ? [] : await this.homeList(feed.list);
    } else {
      const d = await this.api({ t: 1, p: page });
      cards = d && Array.isArray(d.results) ? d.results : [];
      more = !!d && page * PAGE_SIZE < Number(d.total);
    }
    cards = cards.filter((c) => c && slugOf(c.i) && oneLine(c.t));
    const results = await mapLimit(cards, 4, async (c) => {
      let info = null;
      try {
        info = await this.titleInfo(c.i);
      } catch (e) {
        info = null;
      }
      const result = { mangaId: c.i, title: oneLine(c.t), image: `${COVER}${c.i}.jpg`, medium: 'comics', ageRating: info ? info.age : 16 };
      if (info && info.genres.length) result.tags = info.genres;
      return result;
    });
    return { results, metadata: more && results.length ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const slug = slugOf(mangaId);
    if (!slug) throw new Error('MangaYi: unknown title id');
    const info = await this.titleInfo(slug);
    const mangaInfo = {
      title: info.title,
      image: `${COVER}${slug}.jpg`,
      status: info.status,
      tags: info.genres,
      webURL: `${SITE}/read/${slug}/`,
      medium: 'comics',
      ageRating: info.age,
    };
    if (info.desc) mangaInfo.desc = info.desc;
    if (info.author) mangaInfo.author = info.author;
    if (info.alt.length) mangaInfo.altTitles = info.alt;
    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const slug = slugOf(mangaId);
    if (!slug) throw new Error('MangaYi: unknown title id');
    const response = await this.send(`${SITE}/api/chapters/${slug}?list=1`, 'GET', undefined, 'application/json');
    if (response.status === 404 || response.status === 204) return [];
    if (response.status < 200 || response.status >= 300) throw new Error(`MangaYi: HTTP ${response.status} for the chapter list`);
    let rows;
    try {
      rows = JSON.parse(String(response.data || '[]'));
    } catch (e) {
      throw new Error('MangaYi: the chapter list is not readable');
    }
    if (!Array.isArray(rows)) return [];
    const seen = new Set();
    const chapters = [];
    rows.forEach((row, index) => {
      if (!Array.isArray(row)) return;
      const id = oneLine(row[0]);
      if (!id || seen.has(id) || !/^[A-Za-z0-9._-]+$/.test(id)) return;
      seen.add(id);
      const name = oneLine(row[1]) || `Chapter ${id}`;
      const parsed = numberOf(id, name);
      const chapter = { id, name, number: Number.isFinite(parsed) ? parsed : index + 1 };
      const time = timeOf(row[2]);
      if (time !== undefined) chapter.time = time;
      chapters.push(chapter);
    });
    chapters.sort((a, b) => b.number - a.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const slug = slugOf(mangaId);
    const id = oneLine(chapterId);
    if (!slug || !/^[A-Za-z0-9._-]+$/.test(id)) throw new Error('MangaYi: unknown chapter');
    const response = await this.send(`${SITE}/read/${slug}/chapter/${id}/`, 'GET', undefined, 'text/html');
    if (response.status < 200 || response.status >= 300) throw new Error(`MangaYi: HTTP ${response.status} for this chapter`);
    const $ = cheerio.load(String(response.data || ''));
    const pages = [];
    $('img.l').each((_, img) => {
      const src = oneLine($(img).attr('src'));
      if (/^https:\/\/scp\.keterfoundation\.com\/image\//.test(src) && pages.indexOf(src) < 0) pages.push(src);
    });
    if (!pages.length) throw new Error('MangaYi has no pages for this chapter');
    return { id, mangaId: slug, pages };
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
