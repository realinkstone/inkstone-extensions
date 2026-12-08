const SITE = 'https://onlyflix.to';
const PAGE_SIZE = 20;

const BROWSER = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Accept-Language': 'en' };

const GENRES = [
  ['animation', 'Animation'], ['adventure', 'Adventure'], ['action', 'Action'], ['biography', 'Biography'], ['comedy', 'Comedy'],
  ['crime', 'Crime'], ['documentary', 'Documentary'], ['drama', 'Drama'], ['family', 'Family'], ['fantasy', 'Fantasy'],
  ['history', 'History'], ['horror', 'Horror'], ['kids', 'Kids'], ['music', 'Music'], ['musical', 'Musical'], ['mystery', 'Mystery'],
  ['reality', 'Reality'], ['romance', 'Romance'], ['sci-fi', 'Sci-Fi'], ['sport', 'Sport'], ['thriller', 'Thriller'], ['war', 'War'],
  ['western', 'Western'],
];

const FEEDS = [
  { id: 'movies', name: 'Movies', path: 'movies' },
  { id: 'series', name: 'TV Shows', path: 'series' },
  { id: 'top-movies', name: 'Top Rated Movies', path: 'best/movies' },
];

const SUBTITLE_SERVICE = 'https://opensubtitles-v3.strem.io';
const SUBTITLE_BUDGET_MS = 2500;
const SUBTITLE_LANGUAGES = {
  eng: ['English', 'en'], spa: ['Spanish', 'es'], pob: ['Portuguese (Brazil)', 'pt-BR'], por: ['Portuguese', 'pt'], fre: ['French', 'fr'], fra: ['French', 'fr'], ger: ['German', 'de'],
  deu: ['German', 'de'], ita: ['Italian', 'it'], ara: ['Arabic', 'ar'], rus: ['Russian', 'ru'], tur: ['Turkish', 'tr'], ind: ['Indonesian', 'id'], jpn: ['Japanese', 'ja'], kor: ['Korean', 'ko'],
  chi: ['Chinese', 'zh'], zho: ['Chinese', 'zh'], hin: ['Hindi', 'hi'], dut: ['Dutch', 'nl'], nld: ['Dutch', 'nl'], pol: ['Polish', 'pl'], ell: ['Greek', 'el'], gre: ['Greek', 'el'],
  heb: ['Hebrew', 'he'], vie: ['Vietnamese', 'vi'], tha: ['Thai', 'th'], swe: ['Swedish', 'sv'], dan: ['Danish', 'da'], nor: ['Norwegian', 'no'], fin: ['Finnish', 'fi'], cze: ['Czech', 'cs'],
  ces: ['Czech', 'cs'], hun: ['Hungarian', 'hu'], rum: ['Romanian', 'ro'], ron: ['Romanian', 'ro'], bul: ['Bulgarian', 'bg'], hrv: ['Croatian', 'hr'], ukr: ['Ukrainian', 'uk'], per: ['Persian', 'fa'],
  fas: ['Persian', 'fa'], may: ['Malay', 'ms'], msa: ['Malay', 'ms'], ben: ['Bengali', 'bn'], tam: ['Tamil', 'ta'], tel: ['Telugu', 'te'],
};
const SUBTITLE_ORDER = ['spa', 'pob', 'por', 'fre', 'fra', 'ger', 'deu', 'ita', 'ara', 'rus', 'tur', 'ind', 'jpn', 'kor', 'chi', 'zho', 'hin', 'dut', 'nld', 'pol'];
const subtitleLists = new Map();

function releaseTag(release) {
  const m = /(WEB-?DL|WEB-?Rip|Blu-?Ray|BDRip|BRRip|HDRip|HDTV|DVDRip|AMZN|NF|DSNP|ATVP|HMAX)/i.exec(String(release || ''));
  if (!m) return '';
  return m[1].replace(/^web-?dl$/i, 'WEB-DL').replace(/^web-?rip$/i, 'WEBRip');
}

function pickSubtitles(files) {
  const byLanguage = new Map();
  for (const f of Array.isArray(files) ? files : []) {
    if (!f || !/^https:\/\//.test(String(f.url || '')) || !SUBTITLE_LANGUAGES[f.lang]) continue;
    const code = SUBTITLE_LANGUAGES[f.lang][1];
    if (!byLanguage.has(code)) byLanguage.set(code, []);
    byLanguage.get(code).push(f);
  }
  byLanguage.forEach((list) => list.sort((a, b) => Number(b.SubEncoding === 'UTF-8') - Number(a.SubEncoding === 'UTF-8')));
  const out = [];
  const used = new Set();
  const add = (f, name) => {
    let label = name;
    for (let n = 2; used.has(label.toLowerCase()); n++) label = `${name} ${n}`;
    used.add(label.toLowerCase());
    out.push({ url: String(f.url), label, language: SUBTITLE_LANGUAGES[f.lang][1], format: 'srt' });
  };
  (byLanguage.get('en') || []).slice(0, 3).forEach((f) => {
    const tag = releaseTag(f.movieReleaseName || f.subtitleFileName);
    add(f, tag ? `English (${tag})` : 'English');
  });
  const others = [...byLanguage.keys()].filter((c) => c !== 'en');
  const place = (c) => {
    const at = SUBTITLE_ORDER.findIndex((l) => SUBTITLE_LANGUAGES[l][1] === c);
    return at < 0 ? 99 : at;
  };
  others.sort((a, b) => place(a) - place(b) || (a < b ? -1 : a > b ? 1 : 0));
  others.slice(0, 9).forEach((c) => add(byLanguage.get(c)[0], SUBTITLE_LANGUAGES[byLanguage.get(c)[0].lang][0]));
  return out;
}

async function imdbSubtitles(requests, type, imdb, season, episode) {
  if (!/^tt\d+$/.test(String(imdb || ''))) return [];
  const key = type === 'movie' ? `movie/${imdb}` : `series/${imdb}:${Number(season)}:${Number(episode)}`;
  const kept = subtitleLists.get(key);
  if (kept && Date.now() - kept.at < 2 * 60 * 1000) return kept.tracks;
  let list = null;
  try {
    const answer = await Promise.race([
      requests.schedule(App.createRequest({ url: `${SUBTITLE_SERVICE}/subtitles/${key}.json`, method: 'GET', headers: { Accept: 'application/json' } })),
      new Promise((resolve) => setTimeout(() => resolve(null), SUBTITLE_BUDGET_MS)),
    ]);
    if (answer && answer.status === 200) list = JSON.parse(String(answer.data || 'null'));
  } catch (e) {
    if (e && (e.kind === 'blocked' || /allowed hosts/i.test(String(e.message)))) throw e;
    list = null;
  }
  const tracks = list && Array.isArray(list.subtitles) ? pickSubtitles(list.subtitles) : [];
  if (list) {
    subtitleLists.set(key, { at: Date.now(), tracks });
    if (subtitleLists.size > 40) subtitleLists.delete(subtitleLists.keys().next().value);
  }
  return tracks;
}

function withSubtitles(entry, subtitles) {
  if (subtitles && subtitles.length) entry.subtitles = subtitles;
  return entry;
}

const CINEMETA = 'https://v3-cinemeta.strem.io';
const CINEMETA_BUDGET_MS = 2000;
const IMDB_PLAYER = /\/(movie|tv)\/(tt\d+)(?:\/(\d+)\/(\d+))?(?:[/?#]|$)/;

function wordsOf(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
}

function shareOf(needles, haystack) {
  return needles.length ? needles.filter((w) => haystack.indexOf(w) >= 0).length / needles.length : 0;
}

function clean(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function idOfUrl(url) {
  const path = String(url || '').replace(/^https?:\/\/[^/]+/i, '').replace(/^\/+|\/+$/g, '');
  const tv = /^series\/([^/]+)$/.exec(path);
  if (tv) return `tv~${tv[1]}`;
  return /^[^/]+$/.test(path) ? `movie~${path}` : '';
}

function pathOfId(id) {
  const m = /^(movie|tv)~(.+)$/.exec(String(id || ''));
  if (!m) throw new Error(`OnlyFlix: unknown title id ${id}`);
  return m[1] === 'tv' ? `series/${m[2]}` : m[2];
}

function absolute(url) {
  const text = String(url || '').trim();
  if (!text) return undefined;
  if (/^https?:\/\//i.test(text)) return text;
  return `${SITE}/${text.replace(/^\/+/, '')}`;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 6 } });
    this.metas = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((feed) => ({ id: feed.id, name: feed.name }));
  }

  async getSearchTags() {
    return GENRES.map(([id, label]) => ({ id, label }));
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = clean(request && request.title);
    const genre = request && Array.isArray(request.includedTags) && request.includedTags.length ? String(request.includedTags[0].id || request.includedTags[0]) : '';
    let url;
    if (query) url = page > 1 ? `${SITE}/page/${page}/?s=${encodeURIComponent(query)}` : `${SITE}/?s=${encodeURIComponent(query)}`;
    else if (genre) url = `${SITE}/genre/${encodeURIComponent(genre)}/${page > 1 ? `page/${page}/` : ''}`;
    else {
      const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
      url = `${SITE}/${feed.path}/${page > 1 ? `page/${page}/` : ''}`;
    }
    const html = await this.text(url);
    const $ = cheerio.load(html);
    const seen = new Set();
    const results = [];
    $('article.of-title-card-v2').each((_, el) => {
      const card = $(el);
      const mangaId = idOfUrl(card.attr('data-url') || card.find('a.of-title-card-v2__link').attr('href'));
      const title = clean(card.attr('data-title') || card.find('a.of-title-card-v2__link').attr('aria-label'));
      if (!mangaId || !title || seen.has(mangaId)) return;
      seen.add(mangaId);
      const genres = clean(card.attr('data-genres')).split(',').map(clean).filter(Boolean);
      results.push({
        mangaId,
        title,
        image: absolute(card.find('img.of-title-card-v2__poster').attr('src')),
        tags: genres,
        medium: 'anime',
      });
    });
    return { results, metadata: results.length >= PAGE_SIZE ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const path = pathOfId(mangaId);
    const html = await this.text(`${SITE}/${path}/`);
    const $ = cheerio.load(html);
    let info = null;
    $('script[type="application/ld+json"]').each((_, el) => {
      if (info) return;
      try {
        const data = JSON.parse($(el).contents().text());
        const list = Array.isArray(data) ? data : [data];
        info = list.find((d) => d && (d['@type'] === 'Movie' || d['@type'] === 'TVSeries')) || null;
      } catch (e) {
      }
    });
    if (!info) throw new Error('OnlyFlix: the title page has no details');
    const decode = (text) => clean(cheerio.load(`<i>${text || ''}</i>`)('i').text());
    const genres = (Array.isArray(info.genre) ? info.genre : [info.genre]).map(decode).filter(Boolean);
    const rating = info.aggregateRating && Number(info.aggregateRating.ratingValue);
    const ended = info.endDate && Date.parse(info.endDate) < Date.now();
    const poster = clean($('meta[property="og:image"]').attr('content')) || (Array.isArray(info.image) ? info.image[0] : info.image);
    return {
      mangaInfo: {
        title: decode(info.name),
        image: absolute(poster),
        desc: decode(info.description),
        status: info['@type'] === 'Movie' ? 'COMPLETED' : ended ? 'COMPLETED' : 'ONGOING',
        tags: genres,
        rating: rating > 0 ? rating : undefined,
        webURL: `${SITE}/${path}/`,
        medium: 'anime',
      },
    };
  }

  async ajax(html, referer, action, extra) {
    const nonce = (/"playerNonce":"([a-z0-9]+)"/i.exec(html) || [])[1];
    const postId = (/"current":\{"postId":(\d+)/.exec(html) || [])[1];
    if (!postId || !nonce) throw new Error('OnlyFlix: the page has no player');
    const response = await this.requests.schedule(
      App.createRequest({
        url: `${SITE}/wp-admin/admin-ajax.php`,
        method: 'POST',
        headers: { ...BROWSER, 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'XMLHttpRequest', Referer: referer },
        body: `action=${action}&nonce=${encodeURIComponent(nonce)}&${extra(postId)}`,
      })
    );
    if (response.status < 200 || response.status >= 300) throw new Error(`OnlyFlix: HTTP ${response.status} from the ${action} call`);
    try {
      return JSON.parse(String(response.data));
    } catch (e) {
      throw new Error('OnlyFlix: the page call answered no data');
    }
  }

  async getChapters(mangaId) {
    const path = pathOfId(mangaId);
    if (mangaId.indexOf('movie~') === 0) return [{ id: 'movie', chapterId: 'movie', name: 'Full movie', number: 1 }];
    const page = `${SITE}/${path}/`;
    const html = await this.text(page);
    const decode = (text) => clean(cheerio.load(`<i>${text || ''}</i>`)('i').text());
    const episodes = [];
    let json = null;
    try {
      json = await this.ajax(html, page, 'mcs_home_hero_tv_episodes', (postId) => `show_id=${encodeURIComponent(postId)}`);
    } catch (e) {
      json = null;
    }
    const seasons = json && json.success && json.data && Array.isArray(json.data.seasons) ? json.data.seasons : [];
    for (const season of seasons) {
      for (const ep of Array.isArray(season.episodes) ? season.episodes : []) {
        const id = String(ep.permalink || '').replace(/^https?:\/\/[^/]+/i, '').replace(/^\/+|\/+$/g, '');
        if (!/^episodes\/[^/]+$/.test(id)) continue;
        const number = Number(ep.episode);
        const seasonNumber = Number(ep.season !== undefined ? ep.season : season.season);
        const title = decode((/S\d+E\d+\s*(?:&#8211;|\u2013|-)\s*(.*)$/i.exec(String(ep.title || '')) || [])[1]);
        const label = Number.isFinite(number) ? `Episode ${number}` : 'Episode';
        const episode = { id, chapterId: id, name: title ? `${label}: ${title}` : label, number: Number.isFinite(number) ? number : undefined };
        if (Number.isFinite(seasonNumber)) {
          episode.season = String(seasonNumber);
          episode.seasonName = seasonNumber === 0 ? 'Specials' : `Season ${seasonNumber}`;
        }
        episodes.push(episode);
      }
    }
    if (!episodes.length) {
      const $ = cheerio.load(html);
      $('[id^="season-"][id$="-episodes"]').each((_, block) => {
        const season = Number((/^season-(\d+)-episodes$/.exec($(block).attr('id')) || [])[1]);
        $(block)
          .find('.episode-list-col')
          .each((__, col) => {
            const card = $(col);
            const href = card.find('a.episode-watch-link').attr('href');
            const id = String(href || '').replace(/^https?:\/\/[^/]+/i, '').replace(/^\/+|\/+$/g, '');
            if (!/^episodes\/[^/]+$/.test(id)) return;
            const number = Number((/(\d+(?:\.\d+)?)/.exec(card.find('.episode-card-kicker').text()) || [])[1]);
            const episode = { id, chapterId: id, name: `Episode ${Number.isFinite(number) ? number : ''}`.trim(), number: Number.isFinite(number) ? number : undefined };
            if (Number.isFinite(season)) {
              episode.season = String(season);
              episode.seasonName = season === 0 ? 'Specials' : `Season ${season}`;
            }
            episodes.push(episode);
          });
      });
    }
    if (!episodes.length) throw new Error('OnlyFlix: this series lists no episodes yet');
    return episodes.reverse();
  }

  async getVideos(mangaId, chapterId) {
    const isMovie = mangaId.indexOf('movie~') === 0;
    const path = isMovie ? pathOfId(mangaId) : String(chapterId || '').replace(/^\/+|\/+$/g, '');
    const page = `${SITE}/${path}/`;
    const html = await this.text(page);
    const json = await this.ajax(html, page, 'mcp_get_available_players', (postId) => `post_id=${encodeURIComponent(postId)}&type=${isMovie ? 'movie' : 'episode'}`);
    const players = json && json.success && json.data && Array.isArray(json.data.players) ? json.data.players : [];
    const seen = new Set();
    const DEAD = /cdnm|vidapi|balance|nontongo/i;
    const videos = players
      .filter((p) => p && /^https?:\/\/\S+$/i.test(String(p.url || '')) && !DEAD.test(`${p.name} ${String(p.url).split('/')[2]}`) && !seen.has(p.url) && seen.add(p.url))
      .map((p) => {
        const name = clean(p.name) || 'Server';
        return {
          url: String(p.url),
          type: 'embed',
          quality: clean(`${p.quality || ''} ${p.language || ''}`) || name,
          server: name,
        };
      });
    if (!videos.length) throw new Error('OnlyFlix: this title has no server yet');
    const subtitles = await this.subtitlesFor(mangaId, players).catch(() => []);
    videos.forEach((video) => withSubtitles(video, subtitles));
    const first = (v) => (/vidfast/i.test(v.server) ? 0 : 1);
    return videos.map((v, i) => ({ v, i })).sort((a, b) => first(a.v) - first(b.v) || a.i - b.i).map((x) => x.v);
  }

  async cinemeta(type, imdb) {
    const key = `${type}:${imdb}`;
    if (this.metas.has(key)) return this.metas.get(key);
    let meta = null;
    try {
      const answer = await Promise.race([
        this.requests.schedule(App.createRequest({ url: `${CINEMETA}/meta/${type}/${imdb}.json`, method: 'GET', headers: { Accept: 'application/json' } })),
        new Promise((resolve) => setTimeout(() => resolve(null), CINEMETA_BUDGET_MS)),
      ]);
      if (answer && answer.status === 200) meta = (JSON.parse(String(answer.data || 'null')) || {}).meta || null;
      else if (answer && answer.status === 404) meta = {};
    } catch (e) {
      meta = null;
    }
    if (meta !== null) this.metas.set(key, meta);
    return meta;
  }

  async subtitlesFor(mangaId, players) {
    const hit = players.map((p) => IMDB_PLAYER.exec(String((p && p.url) || ''))).find(Boolean);
    if (!hit) return [];
    const isMovie = hit[1] === 'movie';
    const season = Number(hit[3] || 0);
    const episode = Number(hit[4] || 0);
    const meta = await this.cinemeta(isMovie ? 'movie' : 'series', hit[2]);
    if (!meta || !meta.name) return [];
    const titleWords = wordsOf(meta.name);
    if (shareOf(titleWords, wordsOf(String(mangaId).replace(/^(movie|tv)~/, ''))) < 0.7) return [];
    if (!isMovie && !(Array.isArray(meta.videos) && meta.videos.some((v) => Number(v.season) === season && Number(v.episode) === episode))) return [];
    return imdbSubtitles(this.requests, isMovie ? 'movie' : 'series', hit[2], season, episode);
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async text(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { ...BROWSER, Accept: 'text/html,application/xhtml+xml' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`OnlyFlix: HTTP ${response.status} from ${url}`);
    return String(response.data);
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /\._V1_[^/]*SX\d+_?[^/]*\.(jpg|png)$/i.test(u),
      low: (u) => (Number(/SX(\d+)/.exec(u)[1]) <= 250 ? u : u.replace(/SX\d+/, 'SX250')),
      high: (u) => (Number(/SX(\d+)/.exec(u)[1]) >= 900 ? u : u.replace(/SX\d+/, 'SX900')),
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
