const SITE = 'https://animation.filmarchives.jp';
const STREAM = 'https://h10.cs.nii.ac.jp/stream/nfc/';

const FEEDS = [
  { id: 'all', name: 'All Films', query: '' },
  { id: 'oldest', name: 'Oldest First', query: 'orderby=year_asc' },
  { id: 'newest', name: 'Newest First', query: 'orderby=year_desc' },
  { id: 'talkie', name: 'With Sound', query: 'sound=talkie' },
  { id: 'silent', name: 'Silent', query: 'sound=silent' },
];

const CATEGORIES = [
  ['stories/6', 'Legend, Tale, Fable'], ['stories/1', 'Moral Story'], ['stories/7', 'War, Propaganda'], ['stories/3', 'Jidaigeki (Period Drama)'], ['stories/5', 'Musical'],
  ['stories/2', 'Teaching Material'], ['stories/4', 'Sports'], ['stories/8', 'Abstract Film'], ['techniques/2', 'Cutout'], ['techniques/3', 'Cutout (Chiyogami)'],
  ['techniques/1', 'Cutout (Silhouette)'], ['techniques/4', 'Cel'], ['techniques/5', 'Stop Motion'], ['characters/8', 'Monkeys'], ['characters/1', 'Dogs and Wolves'],
  ['characters/10', 'Raccoon Dogs'], ['characters/12', 'Birds'], ['characters/3', 'Marine Life'], ['characters/2', 'Rabbits'], ['characters/13', 'Cats'], ['characters/16', 'Goblins and Others'],
];

function clean(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

function idOf(mangaId) {
  const id = String(mangaId || '').trim();
  if (!/^\d+$/.test(id)) throw new Error('Japanese Animated Film Classics: unknown title id ' + mangaId);
  return id;
}

const art = (id) => `${SITE}/images/${id}_main.png`;

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 5 } });
    this.pages = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return CATEGORIES.map((c) => ({ id: c[0], label: c[1] }));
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
    if (response.status < 200 || response.status >= 300) throw new Error(`Japanese Animated Film Classics: HTTP ${response.status}`);
    const html = String(response.data || '');
    this.pages.set(url, { at: Date.now(), html });
    if (this.pages.size > 30) this.pages.delete(this.pages.keys().next().value);
    return html;
  }

  card(id, title, summary) {
    return { mangaId: id, title, image: art(id), summary: summary || undefined, ageRating: 0, medium: 'anime' };
  }

  films(html) {
    const $ = cheerio.load(html);
    const out = [];
    const seen = new Set();
    $('li.work-result, ul.categories li').each((_, el) => {
      const item = $(el);
      const m = /\/en\/works\/view\/(\d+)/.exec(String(item.find('a').first().attr('href') || ''));
      if (!m || seen.has(m[1])) return;
      const title = clean(item.find('h2.work-result-heading').first().text()) || clean(item.find('.category-title').first().text());
      if (!title) return;
      seen.add(m[1]);
      const year = /Prod\. Year\s*:\s*(\d{4})/.exec(item.text());
      out.push(this.card(m[1], title, year ? year[1] : ''));
    });
    return out;
  }

  async getSearchResults(request, metadata) {
    const title = clean(request && request.title);
    const page = Math.max(1, (metadata && metadata.page) || 1);
    const picked = ((request && request.includedTags) || []).map((t) => String((t && t.id) || ''));
    const category = CATEGORIES.find((c) => picked.indexOf(c[0]) >= 0);
    let url;
    if (title) url = `${SITE}/en/works?keyword=${encodeURIComponent(title)}&num=50&page=${page}`;
    else if (category) url = `${SITE}/en/categories/${category[0]}?page=${page}`;
    else {
      const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
      url = `${SITE}/en/works?${feed.query ? `${feed.query}&` : ''}num=50&page=${page}`;
    }
    const html = await this.html(url);
    const results = this.films(html);
    const more = results.length > 0 && new RegExp(`[?;&]page=${page + 1}(?!\\d)`).test(html);
    return { results, metadata: more ? { page: page + 1 } : undefined };
  }

  async facts(id) {
    const html = await this.html(`${SITE}/en/works/view/${id}`);
    if (!html) throw new Error('Japanese Animated Film Classics: this film is gone (HTTP 404)');
    const $ = cheerio.load(html);
    const rows = {};
    $('table.work-details tr').each((_, el) => {
      const key = clean($(el).find('th').first().text());
      if (key) rows[key] = clean($(el).find('td').first().text());
    });
    const title = clean($('h1.work-details-heading').first().text()) || rows['English Title'];
    if (!title) throw new Error('Japanese Animated Film Classics: the film page could not be read');
    return { title, rows };
  }

  async getMangaDetails(mangaId) {
    const id = idOf(mangaId);
    const { title, rows } = await this.facts(id);
    const original = rows['Original Title'];
    const lines = [
      rows.Description || rows.Plot,
      original ? `Original title: ${original}` : '',
      rows['Production Company'] ? `Production: ${rows['Production Company']}` : '',
    ];
    const tags = ['Animation'];
    if (rows.Sound) tags.push(/silent/i.test(rows.Sound) ? 'Silent' : 'Sound');
    if (rows.Color) tags.push(/b\/w/i.test(rows.Color) ? 'Black and White' : 'Color');
    const info = {
      title,
      image: art(id),
      desc: lines.filter(Boolean).join('\n\n') || undefined,
      author: rows.Author || undefined,
      status: 'COMPLETED',
      completed: true,
      tags,
      webURL: `${SITE}/en/works/view/${id}`,
      medium: 'anime',
      ageRating: 0,
    };
    const year = /\d{4}/.exec(rows['Production Date'] || '');
    if (year) info.year = year[0];
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const id = idOf(mangaId);
    const { rows } = await this.facts(id);
    const row = { id: 'film', chapterId: 'film', name: 'Full film', number: 1, thumbnail: art(id) };
    const minutes = parseInt(rows['Duration (minutes)'], 10);
    if (minutes > 0) row.duration = minutes * 60;
    return [row];
  }

  async fileName(path) {
    const m = /video_view\.php\?fileName=([A-Za-z0-9_-]+)/.exec(await this.html(SITE + path));
    return m ? m[1] : '';
  }

  async getVideos(mangaId, chapterId) {
    const id = idOf(mangaId);
    const [english, original] = await Promise.all([this.fileName(`/en/works/playen/${id}`), this.fileName(`/en/works/play/${id}`)]);
    const videos = [];
    if (/_en$/.test(english)) videos.push({ url: `${STREAM}${english}/hls/auto/master.m3u8`, quality: 'Auto', server: 'English Subtitles' });
    for (const name of [original, english]) {
      if (!name || /_en$/.test(name) || videos.some((v) => v.url.indexOf(`/${name}/`) >= 0)) continue;
      videos.push({ url: `${STREAM}${name}/hls/auto/master.m3u8`, quality: 'Auto', server: 'Original' });
    }
    if (!videos.length) throw new Error('Japanese Animated Film Classics: this film has no player');
    return videos;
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
