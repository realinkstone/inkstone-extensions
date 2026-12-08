const SITE = 'https://comics18.org';
const API = `${SITE}/wp-json/wp/v2`;
const PAGE_SIZE = 24;
const HIDDEN_TAGS = ['vip', 'lolicon', 'shotacon'];
const LIST = { _fields: 'slug,title,content,tags,_links,_embedded', _embed: 'wp:featuredmedia' };

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function unescape(text) {
  return cheerio.load(`<p>${text || ''}</p>`)('p').text().trim();
}

function imagesOf(html) {
  const $ = cheerio.load(`<div>${html || ''}</div>`);
  const pages = [];
  $('img').each((i, el) => {
    const src = String($(el).attr('data-src') || $(el).attr('src') || '').trim();
    if (/^https?:\/\//.test(src) && !pages.includes(src)) pages.push(src);
  });
  return pages;
}

function coverOf(post) {
  const media = post._embedded && post._embedded['wp:featuredmedia'];
  const item = media && media[0];
  if (item && item.source_url) {
    const sizes = item.media_details && item.media_details.sizes;
    const medium = sizes && (sizes.medium_large || sizes.medium);
    return (medium && medium.source_url) || item.source_url;
  }
  return imagesOf(post.content && post.content.rendered)[0];
}

function toManga(post) {
  return {
    mangaId: post.slug,
    title: unescape(post.title && post.title.rendered) || post.slug,
    image: coverOf(post),
    webURL: `${SITE}/${post.slug}/`,
    medium: 'comics',
    ageRating: 18,
  };
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.tags = null;
    this.hidden = undefined;
  }

  getSourceFeeds() {
    return [{ id: 'latest', name: 'Latest' }];
  }

  async getSearchTags() {
    if (!this.tags) {
      const list = JSON.parse((await this.request(`${API}/tags?${qs({ per_page: 60, orderby: 'count', order: 'desc', _fields: 'id,name,slug' })}`)).data);
      this.tags = list.filter((t) => HIDDEN_TAGS.indexOf(t.slug) < 0).map((t) => ({ id: String(t.id), label: unescape(t.name) }));
    }
    return this.tags;
  }

  async hiddenTags() {
    if (this.hidden === undefined) {
      const found = JSON.parse((await this.request(`${API}/tags?${qs({ slug: HIDDEN_TAGS.join(','), _fields: 'id' })}`)).data);
      this.hidden = found.map((t) => t.id);
    }
    return this.hidden;
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = ((request && request.title) || '').trim();
    const chosen = (request && request.includedTags) || [];
    const params = Object.assign({ page, per_page: PAGE_SIZE, tags_exclude: (await this.hiddenTags()).join(',') }, LIST);
    if (query) Object.assign(params, { search: query, orderby: 'relevance' });
    if (chosen.length) {
      const known = await this.getSearchTags();
      params.tags = chosen
        .map((t) => {
          const found = known.find((k) => k.id === t.id || k.label === t.label || k.label === t.id);
          return found ? found.id : t.id;
        })
        .join(',');
    }
    const response = await this.request(`${API}/posts?${qs(params)}`, true);
    if (response.status === 400 && page > 1) return { results: [] };
    if (response.status < 200 || response.status >= 300) throw new Error(`Comics18: HTTP ${response.status}`);
    const last = Number(response.headers['x-wp-totalpages'] || response.headers['X-WP-TotalPages'] || 0);
    const posts = JSON.parse(response.data);
    const hidden = await this.hiddenTags();
    const shown = posts.filter((p) => !(p.tags || []).some((t) => hidden.indexOf(t) >= 0));
    return { results: shown.map(toManga), metadata: page < last ? { page: page + 1 } : undefined };
  }

  async post(slug, fields, embed) {
    const posts = JSON.parse((await this.request(`${API}/posts?${qs({ slug, _fields: `${fields},tags`, _embed: embed })}`)).data);
    if (!posts.length) throw new Error('Comics18: this comic is no longer on the site');
    const hidden = await this.hiddenTags();
    if ((posts[0].tags || []).some((t) => hidden.indexOf(t) >= 0)) throw new Error('Comics18: this comic is not available');
    return posts[0];
  }

  async getMangaDetails(mangaId) {
    const post = await this.post(mangaId, 'slug,title,content,_links,_embedded', 'wp:featuredmedia,wp:term');
    const terms = [].concat(...((post._embedded && post._embedded['wp:term']) || []));
    const names = (taxonomy) => terms.filter((t) => t.taxonomy === taxonomy).map((t) => unescape(t.name));
    const info = toManga(post);
    delete info.mangaId;
    info.tags = names('post_tag').filter((t) => t !== 'VIP');
    info.author = names('category').join(', ') || undefined;
    info.desc = [info.author ? `Artista: ${info.author}` : '', info.tags.length ? `Etiquetas: ${info.tags.join(', ')}` : ''].filter(Boolean).join('\n') || info.title;
    info.status = 'COMPLETED';
    info.completed = true;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const post = await this.post(mangaId, 'slug,date_gmt');
    const chapter = { id: post.slug, name: 'Capítulo único', number: 1 };
    const time = Date.parse(`${post.date_gmt}Z`);
    if (!Number.isNaN(time)) chapter.time = time;
    return [chapter];
  }

  async getChapterDetails(mangaId, chapterId) {
    const post = await this.post(chapterId, 'slug,content');
    const pages = imagesOf(post.content && post.content.rendered);
    if (!pages.length) throw new Error('Comics18 returned no pages for this comic');
    return { id: chapterId, mangaId, pages };
  }

  async request(url, tolerant) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json' } }));
    if (!tolerant && (response.status < 200 || response.status >= 300)) throw new Error(`Comics18: HTTP ${response.status}`);
    return response;
  }
}

module.exports = { Source };

;(function () {
  var Source = module.exports && module.exports.Source;
  if (typeof Source !== 'function') return;

  var FLAGS = {"check":true,"explicit":true};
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
