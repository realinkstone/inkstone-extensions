const EMAC = 'https://api.arte.tv/api/emac/v4/en/web';
const PLAYER = 'https://api.arte.tv/api/player/v2';
const SITE = 'https://www.arte.tv/en';

const FEEDS = [
  { id: 'popular', name: 'Most Watched', page: 'MOST_VIEWED', paged: true },
  { id: 'recent', name: 'Newest', page: 'MOST_RECENT', paged: true },
  { id: 'lastchance', name: 'Last Chance', page: 'LAST_CHANCE', paged: true },
  { id: 'documentary', name: 'Documentaries', page: 'DOR' },
  { id: 'cinema', name: 'Cinema', page: 'CIN' },
  { id: 'series', name: 'Series', page: 'SER' },
  { id: 'science', name: 'Science', page: 'SCI' },
  { id: 'history', name: 'History', page: 'HIS' },
  { id: 'discovery', name: 'Discovery', page: 'DEC' },
];

function clean(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

function idOf(mangaId) {
  const id = String(mangaId || '').trim();
  if (!/^(RC-\d+|\d{6}-\d{3}-[A-Z])$/.test(id)) throw new Error('ARTE: unknown title id ' + mangaId);
  return id;
}

function sized(url, size) {
  const text = String(url || '');
  if (text.indexOf('__SIZE__') >= 0) return text.replace('__SIZE__', size);
  return text.replace(/\/\d+x\d+(?=($|\?))/, `/${size}`);
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 3 } });
    this.configs = new Map();
    this.playlists = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async json(url) {
    let response = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json' } }));
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        if (attempt === 2) throw e;
        continue;
      }
      if (response.status !== 429 && response.status < 500) break;
    }
    if (response.status === 429) throw new Error('ARTE asks to slow down (HTTP 429), try again in a minute');
    if (response.status === 404) throw new Error('ARTE: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`ARTE: HTTP ${response.status}`);
    try {
      return JSON.parse(String(response.data || ''));
    } catch (e) {
      throw new Error('ARTE: the answer was not data');
    }
  }

  cards(items, seen) {
    const out = [];
    for (const item of items || []) {
      const id = String((item && item.programId) || '');
      if (!/^(RC-\d+|\d{6}-\d{3}-[A-Z])$/.test(id) || seen.has(id)) continue;
      const collection = id.indexOf('RC-') === 0;
      if (!collection && item.availability && item.availability.hasVideoStreams === false) continue;
      const title = clean(item.title);
      if (!title) continue;
      seen.add(id);
      const subtitle = clean(item.subtitle);
      out.push({
        mangaId: id,
        title: subtitle && !collection ? `${title}: ${subtitle}` : title,
        image: sized(item.mainImage && item.mainImage.url, '300x450'),
        summary: clean(item.shortDescription),
        ageRating: Number(item.ageRating) || 0,
        medium: 'anime',
      });
    }
    return out;
  }

  zonePage(zoneId, content, page, query) {
    const pages = (content && content.pagination && content.pagination.pages) || 1;
    const results = this.cards(content && content.data, new Set());
    return { results, metadata: page < pages ? { page: page + 1, zone: zoneId, query } : undefined };
  }

  async getSearchResults(request, metadata) {
    const title = clean(request && request.title);
    const page = Math.max(1, (metadata && metadata.page) || 1);
    if (metadata && metadata.zone && page > 1) {
      const extra = metadata.query ? `&query=${encodeURIComponent(metadata.query)}` : '';
      const content = await this.json(`${EMAC}/zones/${metadata.zone}/content?page=${page}${extra}`);
      return this.zonePage(metadata.zone, content, page, metadata.query);
    }
    if (title) {
      const data = await this.json(`${EMAC}/pages/SEARCH?query=${encodeURIComponent(title)}`);
      const zone = ((data && data.zones) || []).find((z) => z && z.content && (z.content.data || []).length);
      return zone ? this.zonePage(zone.id, zone.content, 1, title) : { results: [] };
    }
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    const data = await this.json(`${EMAC}/pages/${feed.page}`);
    const zones = ((data && data.zones) || []).filter((z) => z && z.content && (z.content.data || []).length);
    if (feed.paged) {
      const zone = zones[0];
      return zone ? this.zonePage(zone.id, zone.content, 1) : { results: [] };
    }
    const seen = new Set();
    const results = [];
    for (const zone of zones) results.push(...this.cards(zone.content.data, seen));
    return { results };
  }

  async cached(map, url) {
    const hit = map.get(url);
    if (hit && Date.now() - hit.at < 60000) return hit.value;
    const value = await this.json(url);
    map.set(url, { at: Date.now(), value });
    if (map.size > 20) map.delete(map.keys().next().value);
    return value;
  }

  async config(id) {
    const data = await this.cached(this.configs, `${PLAYER}/config/en/${id}`);
    const attributes = data && data.data && data.data.attributes;
    if (!attributes) throw new Error('ARTE: this programme is not available');
    return attributes;
  }

  async playlist(id) {
    const data = await this.cached(this.playlists, `${PLAYER}/playlist/en/${id}`);
    const attributes = data && data.data && data.data.attributes;
    if (!attributes) throw new Error('ARTE: this series is not available');
    return attributes;
  }

  async getMangaDetails(mangaId) {
    const id = idOf(mangaId);
    const series = id.indexOf('RC-') === 0;
    const attributes = series ? await this.playlist(id) : await this.config(id);
    const meta = attributes.metadata || {};
    const title = clean(meta.title);
    if (!title) throw new Error('ARTE: title not found');
    const subtitle = clean(meta.subtitle);
    const picture = meta.images && meta.images[0] && meta.images[0].url;
    const age = String((attributes.restriction && attributes.restriction.ageRestriction) || '');
    const rated = parseInt(age.replace(/\D+/g, ''), 10) || 0;
    const info = {
      title: subtitle && !series ? `${title}: ${subtitle}` : title,
      image: sized(picture, '720x405'),
      banner: sized(picture, '1280x720'),
      desc: clean(meta.description) || undefined,
      status: 'COMPLETED',
      completed: true,
      tags: series ? ['Series'] : [],
      webURL: `${SITE}/videos/${id}/`,
      medium: 'anime',
    };
    if (rated) info.ageRating = rated;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const id = idOf(mangaId);
    if (id.indexOf('RC-') !== 0) {
      const attributes = await this.config(id);
      const meta = attributes.metadata || {};
      const row = { id, chapterId: id, name: 'Full programme', number: 1 };
      const seconds = meta.duration && meta.duration.seconds;
      if (seconds >= 60) row.duration = seconds;
      return [row];
    }
    const attributes = await this.playlist(id);
    const rows = [];
    for (const item of attributes.items || []) {
      const episode = String((item && item.providerId) || '');
      if (!/^\d{6}-\d{3}-[A-Z]$/.test(episode)) continue;
      const subtitle = clean(item.subtitle);
      const title = clean(item.title);
      const row = { id: episode, chapterId: episode, name: subtitle || title || `Episode ${rows.length + 1}`, number: rows.length + 1 };
      if (item.duration && item.duration.seconds >= 60) row.duration = item.duration.seconds;
      const picture = item.images && item.images[0] && item.images[0].url;
      if (picture) row.thumbnail = sized(picture, '720x405');
      if (clean(item.description)) row.summary = clean(item.description);
      rows.push(row);
    }
    if (!rows.length) throw new Error('ARTE: this series has no episodes available now');
    return rows.reverse();
  }

  async getVideos(mangaId, chapterId) {
    const id = idOf(chapterId);
    const attributes = await this.config(id);
    const found = [];
    const seen = new Set();
    for (const stream of attributes.streams || []) {
      const url = String((stream && stream.url) || '');
      if (!/^https:\/\/\S+\.m3u8/.test(url) || seen.has(url)) continue;
      seen.add(url);
      const version = (stream.versions && stream.versions[0]) || {};
      const label = clean(version.label);
      const code = String((version.eStat && version.eStat.ml5) || '');
      const dubbed = version.audioLanguage === 'en' && !/original/i.test(label);
      const subbed = version.audioLanguage !== 'en' && /\[ANG\]/.test(code);
      const rank = dubbed || (subbed && /^English/.test(label)) ? 0 : subbed ? 1 : /original\)?$/i.test(label) ? 2 : 3;
      found.push({ rank, video: { url, quality: dubbed ? 'Auto Dub' : subbed ? 'Auto Sub' : 'Auto', server: label.replace(/^Original \w+ version - (deaf )?closed captioning/i, 'Captions') || `ARTE ${found.length + 1}` } });
    }
    const videos = found.sort((a, b) => a.rank - b.rank).map((f) => f.video);
    if (!videos.length) {
      const geo = attributes.restriction && attributes.restriction.geoblocking;
      if (geo && geo.restrictedArea) throw new Error('ARTE does not offer this programme in your country');
      throw new Error('ARTE has no stream for this programme right now');
    }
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
