const SITE = 'https://kissasia.cam';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const SERVER = 'KissAsia';
const PAGE_SIZE = 20;

const FEEDS = [
  { id: 'latest', name: 'Latest Updates', path: '/series/' },
  { id: 'trending', name: 'Trending', path: '/trending/' },
  { id: 'movies', name: 'Movies', path: '/movies/' },
  { id: 'korean', name: 'Korean Drama', path: '/genre/korean-drama/' },
  { id: 'chinese', name: 'Chinese Drama', path: '/genre/chinese-drama/' },
  { id: 'thai', name: 'Thai Drama', path: '/genre/thai-drama/' },
  { id: 'japan', name: 'Japan Drama', path: '/genre/japan-drama/' },
  { id: 'taiwan', name: 'Taiwan Drama', path: '/genre/taiwan-drama/' },
  { id: 'philippines', name: 'Philippines', path: '/genre/philippines/' },
];

const EXPLICIT_GENRE_SLUGS = ['vivamax', 'channel-18', '18', 'tbonx'];
const HIDDEN_GENRES = ['vivamax', 'channel 18+', '18+', 'tbonx'];
const SUGGESTIVE_TITLE = /\b(sex|sexy|sexual|erotic|erotica|nympho|seduce|seducing|seduction|porn|xxx)\b/i;

const DEAD_STREAM_HOSTS = ['vidmmo.com'];
const DEAD_SUBTITLE_HOSTS = ['sub.wyzie.ru'];
const NEEDS_AGENT_HOSTS = ['zudrama.top', 'dramasub.top'];
const NOTICE_HOSTS = ['dramasub.top'];

const LANGUAGE_CODES = {
  english: 'en', khmer: 'km', arabic: 'ar', filipino: 'fil', tagalog: 'fil', french: 'fr', hindi: 'hi', malay: 'ms', indonesian: 'id', indonesia: 'id',
  german: 'de', spanish: 'es', portuguese: 'pt', vietnamese: 'vi', thai: 'th', korean: 'ko', chinese: 'zh', japanese: 'ja', turkish: 'tr',
  russian: 'ru', italian: 'it', burmese: 'my', bengali: 'bn', tamil: 'ta', telugu: 'te', urdu: 'ur', persian: 'fa', hebrew: 'he', dutch: 'nl',
  polish: 'pl', romanian: 'ro', greek: 'el', swedish: 'sv', czech: 'cs', hungarian: 'hu', nepali: 'ne', sinhala: 'si', mongolian: 'mn',
};

function cleanText(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function decodeEntities(text) {
  return String(text || '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

function titleOf(text) {
  return cleanText(decodeEntities(text));
}

function ratingOf(title, adult) {
  if (adult) return 18;
  return SUGGESTIVE_TITLE.test(String(title || '')) ? 16 : 0;
}

function makeId(type, slug) {
  return `${type === 'movie' ? 'movie' : 'tv'}~${slug}`;
}

function parseId(mangaId) {
  const id = String(mangaId || '');
  let m = /^(tv|movie)~(.+)$/.exec(id);
  if (!m) m = /^(tv|movie)-\d+-(.+)$/.exec(id);
  if (!m) throw new Error('KissAsian does not know this title id: ' + id);
  return { type: m[1], slug: m[2] };
}

function pageUrlOf(ref) {
  return `${SITE}/${ref.type === 'movie' ? 'movies' : 'series'}/${encodeURIComponent(ref.slug)}/`;
}

function slugOfLink(href) {
  const m = /\/(tvshows|series|movies)\/([^/?#]+)/.exec(String(href || ''));
  return m ? { type: m[1] === 'movies' ? 'movie' : 'tv', slug: m[2] } : null;
}

function languageOf(track) {
  const name = cleanText(track.label).toLowerCase();
  if (LANGUAGE_CODES[name]) return LANGUAGE_CODES[name];
  return /^[a-z]{2,3}(-[a-z]{2,4})?$/.test(name) ? name : name.replace(/[^a-z]/g, '').slice(0, 3);
}

function languageLabel(track) {
  const raw = cleanText(track.label);
  if (!raw) return 'Subtitles';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function hostOf(url) {
  const m = /^https?:\/\/([^/:?#]+)/i.exec(String(url || ''));
  return m ? m[1].toLowerCase() : '';
}

function hostIn(host, list) {
  return list.some((h) => host === h || host.endsWith('.' + h));
}

function checkVideo(raw) {
  const url = cleanText(raw)
    .replace(/^(https?:\/\/[^/]*\.rumble\.cloud)a(?=\/)/i, '$1')
    .replace(/\.mp44(?=$|[?#])/i, '.mp4');
  if (!/^https?:\/\/[^\s"'<>]+$/i.test(url)) return { error: 'KissAsian gave no usable video address for this episode' };
  const host = hostOf(url);
  if (!host || host.indexOf('..') !== -1) return { error: 'KissAsian gave a broken video address for this episode' };
  if (hostIn(host, DEAD_STREAM_HOSTS)) return { error: 'KissAsian plays this episode from ' + host + ', a host that no longer exists' };
  const path = url.split(/[?#]/)[0];
  if (/\.tar$/i.test(path)) return { error: 'KissAsian serves this episode as a chunk archive that no player opens' };
  return { url, host, isHls: /\.m3u8$/i.test(path) };
}

function playerData(html) {
  const marker = html.indexOf('var sbvpConfig');
  if (marker === -1) return null;
  const start = html.indexOf('{', marker);
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length; i++) {
    const ch = html.charAt(i);
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) {
      try {
        const config = JSON.parse(html.slice(start, i + 1));
        const sets = config && config.initialData ? Object.keys(config.initialData).map((k) => config.initialData[k]) : [];
        const first = sets.filter((s) => s && Array.isArray(s.videos))[0];
        return first || null;
      } catch (e) {
        return null;
      }
    }
  }
  return null;
}

function episodeKey(id) {
  const m = /^s(\d+)-ep-(\d+(?:\.\d+)?)$/i.exec(String(id || ''));
  return m ? { season: Number(m[1]), number: Number(m[2]) } : null;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.genres = null;
    this.notices = new Map();
    this.titles = new Map();
    this.adult = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    if (this.genres) return this.genres;
    try {
      const $ = cheerio.load(await this.requestHTML(`${SITE}/`));
      const seen = new Set();
      const list = [];
      $('a[href*="/genre/"]').each((_, el) => {
        const m = /\/genre\/([^/?#]+)/.exec($(el).attr('href') || '');
        const label = titleOf($(el).text());
        if (!m || !label || seen.has(m[1]) || EXPLICIT_GENRE_SLUGS.indexOf(m[1]) !== -1) return;
        seen.add(m[1]);
        list.push({ id: m[1], label });
      });
      if (list.length) this.genres = list;
      return list;
    } catch (e) {
      console.error('KissAsian getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async adultSlugs() {
    if (this.adult && Date.now() - this.adult.at < 30 * 60 * 1000) return this.adult.slugs;
    const slugs = new Set();
    try {
      const genres = await this.requestJSON(`${SITE}/wp-json/wp/v2/genres?slug=${EXPLICIT_GENRE_SLUGS.join(',')}&per_page=20&_fields=id`);
      const ids = (Array.isArray(genres) ? genres : []).map((g) => g.id).join(',');
      if (ids) {
        for (const type of ['movies', 'tvshows']) {
          const first = await this.send({ url: `${SITE}/wp-json/wp/v2/${type}?genres=${ids}&per_page=100&page=1&_fields=slug`, method: 'GET', headers: { 'User-Agent': UA, Accept: 'application/json' } });
          const pages = Math.min(Number(first.headers && (first.headers['x-wp-totalpages'] || first.headers['X-WP-TotalPages'])) || 1, 20);
          const read = (data) => {
            let rows = [];
            try {
              rows = JSON.parse(data);
            } catch (e) {
              rows = [];
            }
            (Array.isArray(rows) ? rows : []).forEach((r) => r && r.slug && slugs.add(type + '/' + r.slug));
          };
          read(first.data);
          const rest = [];
          for (let p = 2; p <= pages; p++) rest.push(this.requestJSON(`${SITE}/wp-json/wp/v2/${type}?genres=${ids}&per_page=100&page=${p}&_fields=slug`));
          (await Promise.all(rest.map((r) => r.catch(() => [])))).forEach((rows) => (Array.isArray(rows) ? rows : []).forEach((r) => r && r.slug && slugs.add(type + '/' + r.slug)));
        }
        this.adult = { at: Date.now(), slugs };
      }
    } catch (e) {
      if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
    }
    return slugs;
  }

  isAdult(slugs, ref) {
    return slugs.has((ref.type === 'movie' ? 'movies/' : 'tvshows/') + ref.slug);
  }

  async getSearchResults(request, metadata) {
    const query = cleanText(request && request.title);
    const tags = ((request && request.includedTags) || []).filter((t) => t && t.id);
    const feedId = (request && request.feed) || FEEDS[0].id;
    const page = (metadata && metadata.page) || 1;

    let path;
    let search = '';
    let genreAdult = false;
    if (query) {
      path = page > 1 ? `/page/${page}/` : '/';
      search = `?s=${encodeURIComponent(query)}`;
    } else if (tags.length) {
      path = `/genre/${encodeURIComponent(tags[0].id)}/` + (page > 1 ? `page/${page}/` : '');
    } else {
      const feed = FEEDS.filter((f) => f.id === feedId)[0] || FEEDS[0];
      path = feed.path + (page > 1 ? `page/${page}/` : '');
    }
    genreAdult = !query && tags.length > 0 && EXPLICIT_GENRE_SLUGS.indexOf(String(tags[0].id)) !== -1;

    let html;
    try {
      html = await this.requestHTML(`${SITE}${path}${search}`);
    } catch (e) {
      if (page > 1 && !(e && (e.kind === 'challenge' || e.kind === 'blocked'))) return { results: [], metadata: undefined };
      throw e;
    }
    const $ = cheerio.load(html);
    const slugs = await this.adultSlugs();
    const results = [];
    const seen = new Set();
    const add = (ref, title, image, label) => {
      if (!ref || !title) return;
      const mangaId = makeId(ref.type, ref.slug);
      if (seen.has(mangaId)) return;
      seen.add(mangaId);
      const result = {
        mangaId,
        title,
        image: image || undefined,
        tags: [],
        medium: 'anime',
        webURL: pageUrlOf(ref),
        ageRating: ratingOf(title, genreAdult || this.isAdult(slugs, ref)),
      };
      const year = /\((\d{4})\)\s*$/.exec(title);
      if (year) result.releaseDate = year[1];
      if (ref.type === 'tv') {
        const ep = /^(?:EP|E)\.?\s*(\d+)/i.exec(label || '');
        if (ep) result.chapters = Number(ep[1]);
        result.completed = /^END/i.test(label || '');
      }
      results.push(result);
    };
    $('article.item').each((_, el) => {
      const card = $(el);
      const link = card.find('.data h3 a').first();
      add(slugOfLink(link.attr('href')), titleOf(link.text()), card.find('.poster img').first().attr('src'), cleanText(card.find('.rating').first().text()));
    });
    $('.result-item').each((_, el) => {
      const card = $(el);
      const link = card.find('.title a').first();
      add(slugOfLink(link.attr('href')), titleOf(link.text()), card.find('.thumbnail img').first().attr('src'), '');
    });
    const more = html.indexOf(`/page/${page + 1}/`) !== -1;
    return { results, metadata: results.length > 0 && more ? { page: page + 1 } : undefined };
  }

  titlePage(ref) {
    const key = ref.type + '~' + ref.slug;
    const hit = this.titles.get(key);
    if (hit && Date.now() - hit.at < 180000) return hit.promise;
    const promise = this.requestHTML(pageUrlOf(ref)).then((html) => {
      if (!/<h1[^>]*>/.test(html)) throw new Error('KissAsian has no page for this title');
      return html;
    });
    this.titles.set(key, { at: Date.now(), promise });
    promise.catch(() => {
      const now = this.titles.get(key);
      if (now && now.promise === promise) this.titles.delete(key);
    });
    return promise;
  }

  async getMangaDetails(mangaId) {
    const ref = parseId(mangaId);
    const html = await this.titlePage(ref);
    const $ = cheerio.load(html);
    const title = titleOf($('.sheader h1').first().text());
    if (!title) throw new Error('KissAsian has no page for this title');
    const genres = [];
    $('.sgeneros a').each((_, el) => {
      const label = titleOf($(el).text());
      if (label && genres.indexOf(label) === -1) genres.push(label);
    });
    const adult = genres.some((g) => HIDDEN_GENRES.indexOf(g.toLowerCase()) !== -1);
    const synopsis = [];
    $('#info .wp-content > p, #info .dp-synopsis-body p').each((_, el) => {
      const text = cleanText($(el).text());
      if (text) synopsis.push(text);
    });
    const result = {
      title,
      desc: synopsis.join('\n\n'),
      tags: genres.filter((g) => HIDDEN_GENRES.indexOf(g.toLowerCase()) === -1),
      webURL: pageUrlOf(ref),
      medium: 'anime',
      ageRating: ratingOf(title, adult),
      status: ref.type === 'movie' ? 'COMPLETED' : 'UNKNOWN',
    };
    const poster = $('.sheader .poster img').first().attr('src');
    if (poster) result.image = poster;
    const backdrop = $('.backdrop-image').first().attr('src');
    if (backdrop) result.banner = backdrop;
    const original = cleanText($('.custom_fields').filter((_, el) => /original title/i.test($(el).text())).first().find('.valor').text());
    if (original && original !== title && original.toLowerCase() !== title.replace(/\s*\(\d{4}\)\s*$/, '').toLowerCase()) result.altTitles = [original];
    const year = /\((\d{4})\)\s*$/.exec(title);
    if (year) result.releaseDate = year[1];
    if (ref.type === 'tv') {
      const data = playerData(html);
      const videos = data ? data.videos : [];
      if (videos.some((v) => v && v.upcoming === true)) result.status = 'ONGOING';
    }
    return { mangaInfo: result };
  }

  async getChapters(mangaId) {
    const ref = parseId(mangaId);
    const html = await this.titlePage(ref);
    const data = playerData(html);
    const videos = (data ? data.videos : []).filter((v) => v && v.id && cleanText(v.videoUrl) && v.upcoming !== true);
    if (!videos.length) throw new Error('KissAsian lists no episodes for this title yet');
    if (ref.type === 'movie') return [{ id: String(videos[0].id), name: 'Movie', number: 1 }];
    const seasons = new Set();
    const rows = videos.map((v, i) => {
      const key = episodeKey(v.id) || { season: 1, number: i + 1 };
      seasons.add(key.season);
      return { id: String(v.id), name: `Episode ${key.number}`, number: key.number, season: key.season };
    });
    rows.sort((a, b) => b.season - a.season || b.number - a.number);
    return rows.map((row) => {
      const season = row.season;
      delete row.season;
      if (seasons.size > 1) {
        row.season = String(season);
        row.seasonName = `Season ${season}`;
      }
      return row;
    });
  }

  async getVideos(mangaId, chapterId) {
    const ref = parseId(mangaId);
    const html = await this.titlePage(ref);
    const data = playerData(html);
    const video = (data ? data.videos : []).filter((v) => v && String(v.id) === String(chapterId))[0];
    if (!video || !cleanText(video.videoUrl)) throw new Error('KissAsian has no video for this episode yet');

    const checked = checkVideo(video.videoUrl);
    if (checked.error) throw new Error(checked.error);

    const subtitles = [];
    const seen = new Set();
    (video.subtitles || []).forEach((t) => {
      const url = cleanText(t && (t.file || t.url));
      if (!/^https?:\/\//i.test(url) || seen.has(url) || hostIn(hostOf(url), DEAD_SUBTITLE_HOSTS)) return;
      seen.add(url);
      const entry = { url, label: languageLabel(t), language: languageOf(t) };
      const format = (/\.(vtt|srt|ass|ssa)(?:[?#]|$)/i.exec(url) || [])[1];
      if (format) entry.format = format.toLowerCase();
      subtitles.push(entry);
    });
    subtitles.sort((a, b) => (b.language === 'en' ? 1 : 0) - (a.language === 'en' ? 1 : 0));
    const usable = await this.withoutNotices(subtitles);

    const names = usable.map((t) => t.label);
    const soft = names.length ? ' Softsub: ' + (names.length <= 3 ? names.join(', ') : `${names[0]} and ${names.length - 1} more`) : '';
    const headers = { Referer: SITE + '/' };
    if (hostIn(checked.host, NEEDS_AGENT_HOSTS)) headers['User-Agent'] = UA;
    const entry = { url: checked.url, quality: (checked.isHls ? 'Auto' : 'Direct') + soft, type: checked.isHls ? 'hls' : 'mp4', server: SERVER, headers };
    if (usable.length) entry.subtitles = usable;
    return [entry];
  }

  async withoutNotices(subtitles) {
    const keep = [];
    const probed = new Map();
    for (const t of subtitles) {
      const host = hostOf(t.url);
      if (!hostIn(host, NOTICE_HOSTS)) {
        keep.push(t);
        continue;
      }
      if (!probed.has(host)) {
        const hit = this.notices.get(host);
        if (hit && Date.now() - hit.at < 30 * 60 * 1000) probed.set(host, hit.notice);
        else {
          let notice = false;
          try {
            const response = await this.send({ url: t.url, method: 'GET', headers: { 'User-Agent': UA } });
            notice = response.status === 200 && /surreptitiously using content from Kisskh/i.test(String(response.data || '').slice(0, 2000));
          } catch (e) {
            if (e && (e.kind === 'challenge' || e.kind === 'blocked' || /allowed hosts/i.test(String(e.message)))) throw e;
          }
          this.notices.set(host, { at: Date.now(), notice });
          probed.set(host, notice);
        }
      }
      if (!probed.get(host)) keep.push(t);
    }
    return keep;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async send(request) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const asked = attempt === 0 ? request : Object.assign({}, request, { url: request.url + (request.url.indexOf('?') === -1 ? '?' : '&') + '_r=1' });
        const response = await this.requests.schedule(App.createRequest(asked));
        if (response.status >= 500 && attempt === 0) {
          last = new Error(`KissAsian HTTP ${response.status}`);
          continue;
        }
        return response;
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        last = e;
      }
    }
    throw last;
  }

  async requestHTML(url) {
    const response = await this.send({ url, method: 'GET', headers: { 'User-Agent': UA } });
    if (response.status < 200 || response.status >= 300) throw new Error(`KissAsian HTTP ${response.status}`);
    return String(response.data || '');
  }

  async requestJSON(url) {
    const response = await this.send({ url, method: 'GET', headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (response.status < 200 || response.status >= 300) throw new Error(`KissAsian HTTP ${response.status}`);
    try {
      return JSON.parse(response.data);
    } catch (e) {
      throw new Error('KissAsian answered a page that is not data');
    }
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /^https?:\/\/image\.tmdb\.org\/t\/p\/(w\d+|original)\//.test(u),
      low: (u, kind) => {
        const have = /\/t\/p\/w(\d+)\//.exec(u);
        const want = kind === 'backdrop' ? 780 : 185;
        return have && Number(have[1]) <= want ? u : u.replace(/\/t\/p\/(w\d+|original)\//, '/t/p/w' + want + '/');
      },
      high: (u, kind) => {
        if (/\/t\/p\/original\//.test(u)) return u;
        const have = Number(/\/t\/p\/w(\d+)\//.exec(u)[1]);
        return kind === 'backdrop' || have >= 780 ? u : u.replace(/\/t\/p\/w\d+\//, '/t/p/w780/');
      },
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
