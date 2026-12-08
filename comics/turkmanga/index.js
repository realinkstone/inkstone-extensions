const SITE_BASE = 'https://turkmanga.org';
const API_BASE = 'https://api.turkmanga.org';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const MANGALAR_PAGE_SIZE = 16;
const KATEGORI_PAGE_SIZE = 24;
const SEARCH_PAGE_SIZE = 16;

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function coverURL(slug) {
  return `${API_BASE}/api/media/manga/${encodeURIComponent(slug)}?width=600&height=900`;
}

function pageImageURL(mangaSlug, bolumSlug, idx) {
  return `${API_BASE}/api/media/${encodeURIComponent(mangaSlug)}/${encodeURIComponent(bolumSlug)}/${idx}`;
}

function mapStatus(finished) {
  return finished ? 'COMPLETED' : 'ONGOING';
}

function cleanName(s) {
  const cleaned = (s || '')
    .replace(/\s+/g, ' ')
    .replace(/,\s*$/, '')
    .trim();
  return cleaned === '---' ? '' : cleaned;
}

function cleanAbout(about, title) {
  if (!about) return '';
  let text = String(about);
  const prefix = `Özet ${(title || '').trim()}`;
  if (title && text.startsWith(prefix)) {
    text = text.slice(prefix.length);
  }
  text = text.replace(/Daha Fazla Göster\s*$/i, '');
  return text.replace(/\s+/g, ' ').trim();
}

function buildChapterName(rawName, number, mangaTitle) {
  const base = `Bölüm ${number}`;
  if (!rawName) return base;
  let text = String(rawName).trim();
  const titlePrefix = (mangaTitle || '').trim();
  if (titlePrefix && text.toLowerCase().startsWith(titlePrefix.toLowerCase())) {
    text = text.slice(titlePrefix.length).replace(/^[\s–—-]+/, '');
  }
  const m = /^Bölüm\s*\d+\s*(.*)$/i.exec(text);
  const subtitle = m ? m[1].replace(/\s+/g, ' ').trim() : '';
  return subtitle ? `${base} - ${subtitle}` : base;
}

function toPartialManga(r) {
  const manga = {
    mangaId: r.slug,
    title: (r.name || '').trim(),
    image: coverURL(r.slug),
    webURL: `${SITE_BASE}/manga/${r.slug}`,
    medium: 'comics',
  };
  const about = cleanAbout(r.about, r.name);
  if (about) manga.summary = about;
  if (typeof r.finished === 'boolean') manga.completed = r.finished;
  if (r.year && r.year !== '---') manga.releaseDate = String(r.year).trim();
  return manga;
}

function parseNextData(html) {
  const $ = cheerio.load(html);
  const raw = $('#__NEXT_DATA__').first().html();
  if (!raw) throw new Error('__NEXT_DATA__ not found on page');
  return JSON.parse(raw);
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'tum-mangalar', name: 'Tüm Mangalar' },
      { id: 'haftalik', name: 'Haftanın En Çok Okunanları' },
      { id: 'aylik', name: 'Ayın En Çok Okunanları' },
    ];
  }

  async getSearchTags() {
    try {
      const html = await this.requestHTML(`${SITE_BASE}/mangalar`);
      const data = parseNextData(html);
      const list = (data.props && data.props.kategori_data && data.props.kategori_data.kategoriler) || [];
      return list
        .map((k) => ({ id: (k.slug || '').trim(), label: (k.kategori || '').trim() }))
        .filter((t) => t.id && t.label);
    } catch (e) {
      console.error('Turkmanga getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium === 'novel') return { results: [] };

    const query = ((request && request.title) || '').trim();
    const includedTags = (request && request.includedTags) || [];
    const feed = (request && request.feed) || 'tum-mangalar';
    const page = (metadata && metadata.page) || 1;

    if (query) return this.searchByTitle(query, page);
    if (includedTags[0] && includedTags[0].id) return this.fetchGenre(includedTags[0].id, page);
    if (feed === 'haftalik') return this.fetchPopular('week', page);
    if (feed === 'aylik') return this.fetchPopular('month', page);
    return this.fetchAllManga(page);
  }

  async getMangaDetails(mangaId) {
    const manga = await this.fetchMangaObject(mangaId);

    const author = cleanName(manga.author);
    const artist = cleanName(manga.artist);
    const authorField =
      author && artist && author.toLowerCase() === artist.toLowerCase()
        ? author
        : [author, artist].filter(Boolean).join(' / ');

    const tags = (manga.kategoriler || [])
      .map((k) => (k && k.name ? k.name.trim() : ''))
      .filter(Boolean);

    const slug = manga.slug || mangaId;
    return {
      mangaInfo: {
        title: (manga.name || '').trim() || String(mangaId),
        image: coverURL(slug),
        author: authorField || undefined,
        desc: cleanAbout(manga.about, manga.name),
        status: mapStatus(manga.finished),
        tags,
        webURL: `${SITE_BASE}/manga/${slug}`,
        medium: 'comics',
        publisher: cleanName(manga.ceviri) || undefined,
        releaseDate: manga.year && manga.year !== '---' ? String(manga.year).trim() : undefined,
      },
    };
  }

  async getChapters(mangaId) {
    const manga = await this.fetchMangaObject(mangaId);
    const episodes = manga.episodes || [];
    const group = cleanName(manga.ceviri) || undefined;
    const mangaTitle = manga.name || '';

    const chapters = episodes.map((e) => {
      const slug = e.slug || '';
      const slugMatch = /bolum-(\d+(?:\.\d+)?)/i.exec(slug);
      const nameMatch = /(\d+(?:\.\d+)?)/.exec(e.name || '');
      const parsed = slugMatch ? parseFloat(slugMatch[1]) : nameMatch ? parseFloat(nameMatch[1]) : NaN;
      const number = Number.isNaN(parsed) ? 0 : parsed;

      const chapter = {
        id: slug,
        chapterId: slug,
        name: buildChapterName(e.name, number, mangaTitle),
        number,
      };
      if (group) chapter.group = group;
      const t = e.date ? Date.parse(e.date) : NaN;
      if (!Number.isNaN(t)) chapter.time = t;
      return chapter;
    });

    chapters.sort((a, b) => a.number - b.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE_BASE}/manga/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`;
    const html = await this.requestHTML(url);
    const data = parseNextData(html);
    const bolum = data.props && data.props.pageProps && data.props.pageProps.datab && data.props.pageProps.datab.bolum;
    if (!bolum) throw new Error('chapter not found');

    const count = Array.isArray(bolum.images) ? bolum.images.length : 0;
    const pages = [];
    for (let i = 0; i < count; i++) {
      pages.push(pageImageURL(mangaId, chapterId, i));
    }

    return { id: chapterId, mangaId, pages };
  }

  async fetchMangaObject(mangaId) {
    const url = `${SITE_BASE}/manga/${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url);
    const data = parseNextData(html);
    const manga = data.props && data.props.pageProps && data.props.pageProps.data && data.props.pageProps.data.manga;
    if (!manga) throw new Error('manga not found');
    return manga;
  }

  async fetchAllManga(page) {
    const html = await this.requestHTML(`${SITE_BASE}/mangalar?${qs({ page })}`);
    const data = parseNextData(html);
    const pp = data.props && data.props.pageProps;
    const rows = (pp && pp.data && pp.data.mangalar) || [];
    const items = rows.filter((r) => !r.draft).map(toPartialManga);
    return {
      results: items,
      metadata: rows.length >= MANGALAR_PAGE_SIZE ? { page: page + 1 } : undefined,
    };
  }

  async fetchGenre(slug, page) {
    const html = await this.requestHTML(`${SITE_BASE}/kategori/${encodeURIComponent(slug)}?${qs({ page })}`);
    const data = parseNextData(html);
    const pp = data.props && data.props.pageProps;
    const rows = (pp && pp.mangalar) || [];
    const items = rows.filter((r) => !r.draft).map(toPartialManga);
    return {
      results: items,
      metadata: rows.length >= KATEGORI_PAGE_SIZE ? { page: page + 1 } : undefined,
    };
  }

  async searchByTitle(query, page) {
    const html = await this.requestHTML(`${SITE_BASE}/search?${qs({ input: query, page })}`);
    const data = parseNextData(html);
    const pp = data.props && data.props.pageProps;
    const rows = (pp && pp.data && pp.data.mangalar) || [];
    const items = rows.filter((r) => !r.draft).map(toPartialManga);
    return {
      results: items,
      metadata: rows.length >= SEARCH_PAGE_SIZE ? { page: page + 1 } : undefined,
    };
  }

  async fetchPopular(kind, page) {
    if (page > 1) return { results: [], metadata: undefined };
    const html = await this.requestHTML(`${SITE_BASE}/populer`);
    const data = parseNextData(html);
    const pp = data.props && data.props.pageProps;
    const rows = (pp && pp[kind]) || [];
    return { results: rows.map(toPartialManga), metadata: undefined };
  }

  async requestHTML(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status}`);
    }
    return response.data;
  }
}

module.exports = { Source };

;(function () {
  var Source = module.exports && module.exports.Source;
  if (typeof Source !== 'function') return;

  var FLAGS = {"check":true,"explicit":false};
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
