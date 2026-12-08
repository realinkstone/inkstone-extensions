const SITE = 'https://retroflix.org';
const API = SITE + '/wp-json/wp/v2';
const PAGE_SIZE = 24;
const FIELDS = 'slug,title,acf,class_list,yoast_head_json.og_image';

const FEEDS = [
  { id: 'movies', name: 'Movies', query: 'watch-type=46358' },
  { id: 'cartoons', name: 'Cartoons', query: 'watch-type=46413' },
  { id: 'anime', name: 'Early Anime', query: 'collection=89844' },
  { id: 'history', name: 'Cinema History', query: 'collection=89843' },
  { id: 'all', name: 'Recently Added', query: '' },
];

const GENRES = [
  [47823, 'Action'], [46425, 'Adventure'], [46403, 'Animation'], [55296, 'Biography'], [46405, 'Comedy'], [47832, 'Crime'], [46352, 'Documentary'], [46534, 'Drama'], [46404, 'Family'],
  [46426, 'Fantasy'], [50485, 'Film Noir'], [46543, 'History'], [47436, 'Horror'], [47621, 'Music'], [46427, 'Musical'], [47862, 'Mystery'], [46535, 'Romance'], [47824, 'Sci-Fi'],
  [46353, 'Short'], [47461, 'Sport'], [47839, 'Thriller'], [46676, 'War'], [47285, 'Western'],
];

const ADULT = ['la-montagna-del-dio-cannibale', 'eva-la-venere-selvaggia'];
const SUGGESTIVE = ['sex-madness', 'slaves-in-bondage', 'reefer-madness', 'the-naked-kiss', 'marihuana', 'maniac'];

function clean(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

function decode(text) {
  const s = String(text == null ? '' : text);
  if (s.indexOf('&') < 0 && s.indexOf('<') < 0) return clean(s);
  return clean(cheerio.load(`<div id="t">${s}</div>`)('#t').text());
}

function slugOf(mangaId) {
  const slug = String(mangaId || '').trim();
  if (!/^[a-z0-9%_-]+$/i.test(slug)) throw new Error('RetroFlix: unknown title id ' + mangaId);
  return slug;
}

function words(slug) {
  return slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

function terms(item, prefix) {
  const list = (item && item.class_list) || [];
  return Object.keys(list)
    .map((k) => String(list[k]))
    .filter((c) => c.indexOf(prefix) === 0)
    .map((c) => c.slice(prefix.length));
}

function rating(slug, item) {
  const stem = slug.replace(/-[a-z0-9]{3}$/, '');
  if (ADULT.indexOf(stem) >= 0) return 18;
  return SUGGESTIVE.indexOf(stem) >= 0 || terms(item, 'genre-').indexOf('horror') >= 0 ? 16 : 0;
}

function cover(item) {
  const images = item && item.yoast_head_json && item.yoast_head_json.og_image;
  return (images && images[0] && images[0].url) || '';
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 5 } });
    this.items = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map((g) => ({ id: `genre:${g[0]}`, label: g[1] }));
  }

  async get(url, accept) {
    let response = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: accept || 'application/json' } }));
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        if (attempt) throw e;
        continue;
      }
      if (response.status < 500 && response.status !== 429) break;
    }
    if (response.status === 404) throw new Error('RetroFlix: not found (HTTP 404)');
    return { status: response.status, text: String(response.data || '') };
  }

  async json(url) {
    const { status, text } = await this.get(url);
    if (status === 400 && /invalid_page_number/.test(text)) return [];
    if (status < 200 || status >= 300) throw new Error(`RetroFlix: HTTP ${status}`);
    try {
      return JSON.parse(text);
    } catch (e) {
      throw new Error('RetroFlix: the catalog did not answer with data');
    }
  }

  card(item) {
    const slug = String(item.slug);
    const kind = terms(item, 'genre-').filter((g) => g !== 'short').slice(0, 3).map(words).join(', ');
    return { mangaId: slug, title: decode(item.title && item.title.rendered), image: cover(item), summary: kind || undefined, ageRating: rating(slug, item), medium: 'anime' };
  }

  async getSearchResults(request, metadata) {
    const title = clean(request && request.title);
    const page = Math.max(1, (metadata && metadata.page) || 1);
    const picked = ((request && request.includedTags) || []).map((t) => /^genre:(\d+)$/.exec(String((t && t.id) || ''))).filter(Boolean);
    const filters = [];
    if (title) filters.push(`search=${encodeURIComponent(title)}&orderby=relevance`);
    if (picked.length) filters.push(`genre=${picked.map((m) => m[1]).join(',')}`);
    let query = filters.join('&');
    if (!query) query = (FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0]).query;
    const items = await this.json(`${API}/watch?per_page=${PAGE_SIZE}&page=${page}&_fields=${FIELDS}${query ? `&${query}` : ''}`);
    const results = (Array.isArray(items) ? items : []).filter((i) => i && i.slug).map((i) => this.card(i));
    return { results, metadata: results.length === PAGE_SIZE ? { page: page + 1 } : undefined };
  }

  async item(slug) {
    const hit = this.items.get(slug);
    if (hit && Date.now() - hit.at < 300000) return hit.item;
    const list = await this.json(`${API}/watch?slug=${encodeURIComponent(slug)}&_fields=${FIELDS}`);
    const item = Array.isArray(list) ? list[0] : null;
    if (!item) throw new Error('RetroFlix: this title is gone');
    this.items.set(slug, { at: Date.now(), item });
    if (this.items.size > 30) this.items.delete(this.items.keys().next().value);
    return item;
  }

  async year(item) {
    const id = terms(item, 'year-released-')[0];
    if (!/^\d+$/.test(id || '')) return '';
    try {
      const list = await this.json(`${API}/year-released?include=${id}&_fields=name`);
      return (list && list[0] && clean(list[0].name)) || '';
    } catch (e) {
      console.error('RetroFlix: the year failed:', e && e.message);
      return '';
    }
  }

  async getMangaDetails(mangaId) {
    const slug = slugOf(mangaId);
    const item = await this.item(slug);
    const year = await this.year(item);
    const directors = terms(item, 'director-').map(words);
    const cast = terms(item, 'cast-').map(words).slice(0, 8);
    const tags = terms(item, 'genre-').map(words);
    if (terms(item, 'audio-')[0] === 'silent') tags.push('Silent');
    const story = decode(item.acf && item.acf.title_description);
    const info = {
      title: decode(item.title && item.title.rendered),
      image: cover(item),
      desc: [story, cast.length ? `Cast: ${cast.join(', ')}` : ''].filter(Boolean).join('\n\n') || undefined,
      author: directors.join(', ') || undefined,
      status: 'COMPLETED',
      completed: true,
      tags,
      webURL: `${SITE}/watch/${slug}/`,
      medium: 'anime',
      ageRating: rating(slug, item),
    };
    if (/^\d{4}$/.test(year)) info.year = year;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const slug = slugOf(mangaId);
    const item = await this.item(slug);
    return [{ id: 'film', chapterId: 'film', name: terms(item, 'watch-type-')[0] === 'cartoons' ? 'Cartoon' : 'Full film', number: 1 }];
  }

  async page(url) {
    const { status, text } = await this.get(url, 'text/html');
    if (status < 200 || status >= 300) throw new Error(`RetroFlix: HTTP ${status}`);
    return text;
  }

  async getVideos(mangaId, chapterId) {
    const slug = slugOf(mangaId);
    const watch = await this.page(`${SITE}/watch/${slug}/`);
    const players = watch.match(/\/player\/[0-9a-f-]{36}\//g) || [];
    const unique = players.filter((p, i) => players.indexOf(p) === i).slice(0, 4);
    const videos = [];
    for (let i = 0; i < unique.length; i++) {
      const $ = cheerio.load(await this.page(SITE + unique[i]));
      const player = $('video#playback-video').first();
      const url = String(player.attr('src') || player.find('source').first().attr('src') || '');
      if (!/^https:\/\/\S+$/.test(url) || videos.some((v) => v.url === url)) continue;
      const subtitles = [];
      player.find('track').each((_, el) => {
        const src = String($(el).attr('src') || '');
        const code = String($(el).attr('srclang') || 'en');
        if (/^https:\/\//.test(src)) subtitles.push({ url: src, label: clean($(el).attr('label')) || code, language: code, format: /\.srt(\?|$)/i.test(src) ? 'srt' : 'vtt' });
      });
      videos.push({ url, type: /\.m3u8(\?|$)/i.test(url) ? 'hls' : 'mp4', quality: 'Auto', server: unique.length > 1 ? `Internet Archive ${videos.length + 1}` : 'Internet Archive', subtitles });
    }
    if (!videos.length) {
      const file = await this.archived(watch);
      if (file) videos.push({ url: file, type: 'mp4', quality: 'Auto', server: 'Internet Archive' });
    }
    if (!videos.length) throw new Error('RetroFlix: this title has no video file');
    return videos;
  }

  async archived(watch) {
    const m = /archive\.org\/details\/([A-Za-z0-9._-]+)/.exec(watch);
    if (!m) return '';
    const data = await this.json(`https://archive.org/metadata/${m[1]}`);
    const files = ((data && data.files) || []).filter((f) => f && /\.mp4$/i.test(String(f.name || '')) && f.private !== 'true');
    const file = files.find((f) => f.source === 'original') || files[0];
    return file ? `https://archive.org/download/${m[1]}/${String(file.name).split('/').map(encodeURIComponent).join('/')}` : '';
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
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
