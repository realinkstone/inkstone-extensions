const SITE = 'https://lectortmo.vip';
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const STATUS = { 'en emisión': 'ONGOING', finalizado: 'COMPLETED', 'en pausa': 'HIATUS', descontinuado: 'CANCELLED', 'no publicado': 'UNKNOWN' };
const ADULT = ['erotica', 'erótica', 'hentai', 'smut', 'adulto', '+18'];
const SUGGESTIVE = ['ecchi', 'maduro', 'mature', 'gore'];

function form(params) {
  return Object.keys(params)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function slugOf(href, kind) {
  const m = new RegExp(`/${kind}/([^/?#]+)`).exec(href || '');
  return m ? m[1] : '';
}

function seg(piece) {
  let text = String(piece);
  try {
    text = decodeURIComponent(text);
  } catch (e) {
  }
  return encodeURIComponent(text);
}

function ageOf(tags) {
  const low = tags.map((t) => t.toLowerCase());
  if (low.some((t) => ADULT.includes(t))) return 18;
  if (low.some((t) => SUGGESTIVE.includes(t))) return 16;
  return undefined;
}

function dateOf(text) {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text || '');
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : undefined;
}

function image(src) {
  const url = String(src || '').trim();
  return url.replace(/^https:\/\/myanimelist\.net\/images\//, 'https://cdn.myanimelist.net/images/');
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.nonce = null;
    this.genres = null;
  }

  getSourceFeeds() {
    return [
      { id: 'views', name: 'Popular' },
      { id: 'date', name: 'Latest' },
      { id: 'title', name: 'A-Z' },
    ];
  }

  async getSearchTags() {
    if (!this.genres) {
      const $ = cheerio.load(await this.get(`${SITE}/manga/`));
      this.genres = $('#filter-genre option')
        .map((i, el) => {
          const value = String($(el).attr('value') || '');
          if (!value) return null;
          let id = value;
          try {
            id = decodeURIComponent(value);
          } catch (e) {
          }
          return { id, label: $(el).text().trim() };
        })
        .get()
        .filter(Boolean);
    }
    return this.genres;
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    const feed = request && request.feed && request.feed !== 'recent' ? request.feed : query ? 'views' : 'date';
    let genre = '';
    if (tags.length) {
      const known = await this.getSearchTags();
      const wanted = tags[0];
      const match = known.find((g) => g.id === wanted.id || g.label === wanted.label || g.label === wanted.id);
      genre = match ? match.id : wanted.id;
    }
    const params = { paged: page, orderby: feed, search: query, genre, media_type: '', demographic: '', status: '' };
    const data = await this.archive(params);
    const $ = cheerio.load(`<div>${data.html}</div>`);
    const seen = new Set();
    const results = [];
    $('div.manga-card-wrapper > a').each((i, el) => {
      const card = $(el);
      const mangaId = slugOf(card.attr('href'), 'manga');
      if (!mangaId || seen.has(mangaId)) return;
      seen.add(mangaId);
      results.push({
        mangaId,
        title: card.find('h3.manga-title').first().text().trim() || mangaId,
        image: image(card.find('.manga-cover-wrap img').first().attr('src')),
        webURL: `${SITE}/manga/${mangaId}/`,
        medium: 'comics',
      });
    });
    const more = $('#manga-pagination a.next').length > 0;
    return { results, metadata: more && results.length ? { page: page + 1 } : undefined };
  }

  async archive(params) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!this.nonce || attempt > 0) {
        const page = await this.get(`${SITE}/manga/`);
        const m = /nonce:\s*"(\w+)"/.exec(page);
        if (!m) throw new Error('LectorTMO: the catalog page has no search key');
        this.nonce = m[1];
      }
      const response = await this.requests.schedule(
        App.createRequest({
          url: `${SITE}/wp-admin/admin-ajax.php`,
          method: 'POST',
          headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Referer: `${SITE}/manga/` },
          body: form(Object.assign({ action: 'mn_archive_filter', nonce: this.nonce }, params)),
        }),
      );
      if (response.status === 403 && attempt === 0) continue;
      if (response.status < 200 || response.status >= 300) throw new Error(`LectorTMO: HTTP ${response.status}`);
      const json = JSON.parse(response.data);
      if (!json || !json.data || typeof json.data.html !== 'string') throw new Error('LectorTMO: the catalog answer changed');
      return json.data;
    }
    throw new Error('LectorTMO: the catalog refused the search key');
  }

  async page(mangaId) {
    return cheerio.load(await this.get(`${SITE}/manga/${seg(mangaId)}/`));
  }

  async getMangaDetails(mangaId) {
    const $ = await this.page(mangaId);
    const head = $('main h1').first();
    const badges = head.parent().children('div').first().children('span').map((i, el) => $(el).text().trim()).get();
    const status = badges.map((b) => STATUS[b.toLowerCase()]).find(Boolean) || 'UNKNOWN';
    const tags = badges
      .filter((b) => !(b.toLowerCase() in STATUS))
      .concat($('main a[href*="/manga-genre/"]').map((i, el) => $(el).text().trim()).get())
      .filter((t, i, all) => t && all.indexOf(t) === i);
    const synopsis = $('main h2').filter((i, el) => /^Sinopsis/.test($(el).text().trim())).first().next('div');
    const full = synopsis.find('[data-syn-full]').first();
    const desc = (full.length ? full : synopsis)
      .find('p')
      .map((i, el) => $(el).text().trim())
      .get()
      .filter(Boolean)
      .join('\n\n');
    const info = {
      title: head.text().trim() || mangaId,
      image: image($('main section img').first().attr('src')),
      desc,
      status,
      completed: status === 'COMPLETED',
      tags,
      author: $('a[href^="/grupo/"] p.font-bold, a[href*="/grupo/"] p.font-bold').first().text().trim() || undefined,
      webURL: `${SITE}/manga/${mangaId}/`,
      medium: 'comics',
    };
    const age = ageOf(tags);
    if (age) info.ageRating = age;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const $ = await this.page(mangaId);
    const group = $('a[href*="/grupo/"] p.font-bold').first().text().trim();
    const seen = new Set();
    const chapters = [];
    $('#mn-chapters-list a.chapter-card').each((i, el) => {
      const row = $(el);
      const id = slugOf(row.attr('href'), 'manga-chapter');
      if (!id || seen.has(id)) return;
      seen.add(id);
      const name = row.find('span.font-bold').first().text().trim() || id;
      const chapter = { id, name };
      const num = /(\d+(?:\.\d+)?)/.exec(name);
      if (num) chapter.number = parseFloat(num[1]);
      const time = dateOf(row.children('div').last().find('span').first().text());
      if (time !== undefined) chapter.time = time;
      if (group) chapter.group = group;
      chapters.push(chapter);
    });
    if (chapters.length === 0 && $('#mn-chapters-list').length === 0) throw new Error('LectorTMO: the title page has no chapter list');
    return chapters.reverse();
  }

  async getChapterDetails(mangaId, chapterId) {
    const $ = cheerio.load(await this.get(`${SITE}/manga-chapter/${seg(chapterId)}/`));
    const pages = $('main#reader-strip img, #reader-strip img')
      .map((i, el) => String($(el).attr('data-src') || $(el).attr('src') || '').trim())
      .get()
      .filter((src) => /^https?:\/\//.test(src));
    if (pages.length === 0) throw new Error('LectorTMO returned no pages for this chapter');
    return { id: chapterId, mangaId, pages: pages.filter((src, i) => pages.indexOf(src) === i) };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA, Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`LectorTMO: HTTP ${response.status}`);
    return String(response.data);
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
