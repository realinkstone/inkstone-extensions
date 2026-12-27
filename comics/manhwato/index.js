const SITE = 'https://manhwato.com';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'latest', name: 'Latest Updates', path: '/' },
  { id: 'popular', name: 'Popular', path: '/top-manga' },
  { id: 'completed', name: 'Completed', path: '/completed-manhwa' },
  { id: 'az', name: 'A to Z', path: '/manhwa-list' },
];

const GENRES = [["action", "Action"], ["adaptation", "Adaptation"], ["adult", "Adult"], ["adventure", "Adventure"], ["boy-love", "Boy love"], ["comedy", "Comedy"], ["comic", "Comic"], ["cooking", "Cooking"], ["crime", "Crime"], ["doujinshi", "Doujinshi"], ["drama", "Drama"], ["ecchi", "Ecchi"], ["fantasy", "Fantasy"], ["full-color", "Full Color"], ["game", "Game"], ["gender-bender", "Gender Bender"], ["harem", "Harem"], ["historical", "Historical"], ["horror", "Horror"], ["isekai", "Isekai"], ["josei", "Josei"], ["magic", "Magic"], ["manga", "Manga"], ["manhua", "Manhua"], ["manhwa", "Manhwa"], ["martial-arts", "Martial Arts"], ["mature", "Mature"], ["mecha", "Mecha"], ["medical", "Medical"], ["mystery", "Mystery"], ["ntr", "NTR"], ["oneshot", "Oneshot"], ["psychological", "Psychological"], ["reincarnation", "Reincarnation"], ["romance", "Romance"], ["school-life", "School life"], ["sci-fi", "Sci-fi"], ["seinen", "Seinen"], ["shoujo", "Shoujo"], ["shoujo-ai", "Shoujo ai"], ["shounen", "Shounen"], ["shounen-ai", "Shounen ai"], ["slice-of-life", "Slice Of Life"], ["smut", "Smut"], ["soft-yaoi", "Soft Yaoi"], ["soft-yuri", "Soft Yuri"], ["sports", "Sports"], ["super-power", "Super Power"], ["supernatural", "Supernatural"], ["survival", "SURVIVAL"], ["time-travel", "Time travel"], ["tragedy", "Tragedy"], ["villainess", "Villainess"], ["webtoon", "Webtoon"], ["webtoons", "Webtoons"], ["yaoi", "Yaoi"]];

const EXPLICIT_GENRES = ['adult', 'hentai', 'smut', 'uncensored', 'yaoi', 'erotica', 'porn', 'pornographic', 'explicit', 'futanari'];
const MATURE_GENRES = ['mature', 'ecchi', 'ntr', 'doujinshi', 'soft-yaoi', 'boy-love'];
const STATUS = { ongoing: 'ONGOING', completed: 'COMPLETED', hiatus: 'HIATUS', dropped: 'CANCELLED' };

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text).replace(/<[^>]+>/g, ' ').replace(/&#8217;|&rsquo;/g, "'").replace(/&amp;/g, '&').replace(/&#039;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
}

function absolute(u) {
  const s = oneLine(u);
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return s.charAt(0) === '/' ? SITE + s : `${SITE}/${s}`;
}

function dayMs(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
}

function cardsOf(body) {
  const out = [];
  const seen = new Set();
  const add = (slug, title, image, kind, adult) => {
    if (!slug || seen.has(slug)) return;
    seen.add(slug);
    out.push({ slug, title, image, rawCard: kind === 'raw' || /-raw$/.test(slug), adultCard: !!adult });
  };
  const re = /<article class="mt-(?:update|card)"[^>]*>([\s\S]*?)<\/article>/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    const s = /href="\/manhwa\/([^"\/]+)"/.exec(m[1]);
    if (!s) continue;
    const t = /title="([^"]*)"/.exec(m[1]);
    const img = /<img[^>]+src="([^"]+)"/.exec(m[1]);
    const kinds = (m[1].match(/mt-kind--(\w+)/g) || []).map((k) => k.slice(10));
    add(s[1], oneLine(t ? t[1] : s[1]), img ? absolute(img[1]) : '', kinds.indexOf('raw') >= 0 ? 'raw' : '', /mt-adult/.test(m[1]));
  }
  const az = /<ul class="mt-azlist">([\s\S]*?)<\/ul>/.exec(body);
  if (az) {
    const row = /<li>\s*<a href="\/manhwa\/([^"\/]+)"[^>]*>([\s\S]*?)<\/a>/g;
    let r;
    while ((r = row.exec(az[1])) !== null) add(r[1], oneLine(r[2]), '', '', false);
  }
  return out;
}

function parseTitle(slug, body) {
  const hs = body.indexOf('mt-dhero');
  const he = hs >= 0 ? body.indexOf('mt-dhero__teaser', hs) : -1;
  const hero = hs >= 0 && he > hs ? body.slice(hs, he) : '';
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(body);
  const alt = /<p class="mt-dhero__alt">([\s\S]*?)<\/p>/.exec(body);
  const by = /<p class="mt-dhero__by">[\s\S]*?<a [^>]*>([\s\S]*?)<\/a>/.exec(body);
  const genreBlock = /<ul class="mt-dhero__genres"[^>]*>([\s\S]*?)<\/ul>/.exec(body);
  const genres = [];
  if (genreBlock) {
    const g = /href="\/manhwa-genre\/([^"]+)"/g;
    let x;
    while ((x = g.exec(genreBlock[1])) !== null) if (genres.indexOf(x[1]) < 0) genres.push(x[1]);
  }
  const kinds = [];
  const k = /mt-kind--(\w+)/g;
  let y;
  while ((y = k.exec(hero)) !== null) if (['manga', 'manhwa', 'manhua', 'raw'].indexOf(y[1]) >= 0 && kinds.indexOf(y[1]) < 0) kinds.push(y[1]);
  const st = /mt-kind--(ongoing|completed|hiatus|dropped)/.exec(hero);
  const cover = /<figure class="mt-dhero__cover"[^>]*>\s*<img[^>]+src="([^"]+)"/.exec(body);
  const about = /<div class="mt-synopsis"[^>]*>\s*<div class="about">([\s\S]*?)<\/div>/.exec(body);
  const chapters = [];
  const cl = /<ol class="mt-clist[^"]*"[^>]*>([\s\S]*?)<\/ol>/.exec(body);
  if (cl) {
    for (const part of cl[1].split('<li data-ch="').slice(1)) {
      const href = /href="\/manhwa\/[^"\/]+\/([^"]+)"/.exec(part);
      const name = /mt-clist__name">([\s\S]*?)<\/span>/.exec(part);
      const when = /<time datetime="([^"]+)"/.exec(part);
      if (!href) continue;
      const label = oneLine(name ? name[1] : '');
      const num = /Chapter\s+([\d.]+)/i.exec(label);
      chapters.push({ id: href[1], name: label || 'Chapter', number: num ? Number(num[1]) : 0, time: dayMs(when ? when[1] : '') });
    }
  }
  const explicitBadge = /mt-adult/.test(hero);
  return {
    slug,
    title: oneLine(h1 ? h1[1] : slug),
    alt: oneLine(alt ? alt[1] : ''),
    author: oneLine(by ? by[1] : ''),
    image: cover ? absolute(cover[1]) : '',
    desc: oneLine(about ? about[1] : ''),
    genres,
    kinds,
    raw: kinds.indexOf('raw') >= 0 || /-raw$/.test(slug),
    status: st ? STATUS[st[1]] || 'UNKNOWN' : 'UNKNOWN',
    adultBadge: explicitBadge,
    chapters,
  };
}

function ageOf(info, adultCard) {
  const g = info.genres || [];
  if (adultCard || info.adultBadge || g.some((x) => EXPLICIT_GENRES.indexOf(x) >= 0)) return 18;
  if (g.some((x) => MATURE_GENRES.indexOf(x) >= 0)) return 16;
  return 0;
}

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.titles = new Map();
    this.adultCards = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map((g) => ({ id: g[0], label: g[1] }));
  }

  async page(path) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await this.requests.schedule(App.createRequest({ url: SITE + path, method: 'GET', headers: { 'User-Agent': UA, Accept: 'text/html' } }));
      if (response.status === 404) return null;
      if (response.status >= 200 && response.status < 300) return String(response.data || '');
      last = response.status;
      if (response.status !== 429 && response.status < 500) break;
    }
    throw new Error(`Manhwato: HTTP ${last}`);
  }

  titleInfo(slug) {
    if (!this.titles.has(slug)) {
      const promise = this.page(`/manhwa/${slug}`).then((body) => {
        if (body === null) throw new Error('Manhwato: title not found');
        return parseTitle(slug, body);
      });
      this.titles.set(slug, promise);
      promise.catch(() => this.titles.delete(slug));
    }
    return this.titles.get(slug);
  }

  async rateCards(cards) {
    const out = [];
    for (let i = 0; i < cards.length; i += 3) {
      const batch = cards.slice(i, i + 3);
      const infos = await Promise.all(batch.map((c) => this.titleInfo(c.slug).catch(() => null)));
      batch.forEach((c, j) => {
        const info = infos[j];
        if (!info) return;
        if (info.raw || c.rawCard) return;
        out.push({ card: c, info });
      });
    }
    return out;
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const genre = included.length ? oneLine(included[0] && typeof included[0] === 'object' ? included[0].id || included[0].label : included[0]) : '';
    const page = (metadata && Number(metadata.page)) || 1;
    const feed = FEEDS.find((f) => f.id === ((request && request.feed) || FEEDS[0].id)) || FEEDS[0];
    let path;
    if (query) path = `/search?${qs({ q: query })}`;
    else if (genre) path = `/manhwa-genre/${encodeURIComponent(genre)}`;
    else path = feed.path;
    if (page > 1) path += (path.indexOf('?') >= 0 ? '&' : '?') + `page=${page}`;
    const body = await this.page(path);
    if (body === null) return { results: [] };
    const cards = cardsOf(body);
    const rated = await this.rateCards(cards);
    const results = [];
    for (const { card, info } of rated) {
      if (query && genre && info.genres.indexOf(genre) < 0) continue;
      const item = { mangaId: card.slug, title: info.title, medium: 'comics', ageRating: ageOf(info, card.adultCard) };
      const cover = info.image || card.image;
      if (cover) item.image = cover;
      results.push(item);
    }
    const more = cards.length > 0 && (body.indexOf(`page=${page + 1}"`) >= 0 || body.indexOf('Next page') >= 0);
    return { results, metadata: more ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const info = await this.titleInfo(mangaId);
    if (info.raw) throw new Error('Manhwato: this title is a raw (untranslated) upload, not English');
    const tags = info.genres.map((g) => { const hit = GENRES.find((x) => x[0] === g); return hit ? hit[1] : g; });
    const mangaInfo = {
      title: info.title,
      image: info.image || undefined,
      desc: info.desc || undefined,
      status: info.status,
      tags,
      author: info.author || undefined,
      webURL: `${SITE}/manhwa/${mangaId}`,
      medium: 'comics',
      ageRating: ageOf(info, this.adultCards.get(mangaId)),
    };
    if (info.alt) mangaInfo.altTitle = info.alt;
    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const info = await this.titleInfo(mangaId);
    if (info.raw) throw new Error('Manhwato: this title is a raw (untranslated) upload, not English');
    const chapters = info.chapters.map((c) => {
      const row = { id: c.id, chapterId: c.id, name: c.name, number: c.number };
      if (c.time !== undefined) row.time = c.time;
      return row;
    });
    if (!chapters.length) throw new Error('Manhwato has no chapters for this title yet');
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const body = await this.page(`/manhwa/${mangaId}/${chapterId}`);
    if (body === null) throw new Error('Manhwato: chapter not found');
    const pages = [];
    const re = /<figure class="mt-page"[^>]*>\s*<img[^>]+src="([^"]+)"/g;
    let m;
    while ((m = re.exec(body)) !== null) pages.push(absolute(m[1]));
    if (!pages.length) throw new Error('Manhwato has no pages for this chapter yet');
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
