const SITE = 'https://www.cuevana3.eu';

const BROWSER = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Accept-Language': 'es' };

const LANGUAGES = [['latino', 'Latino', 'Dub'], ['spanish', 'Castellano', 'Dub'], ['english', 'Inglés', 'Sub'], ['japanese', 'Japonés', 'Sub']];

const GENRES = [
  ['accion', 'Acción'], ['aventura', 'Aventura'], ['animacion', 'Animación'], ['ciencia-ficcion', 'Ciencia Ficción'],
  ['comedia', 'Comedia'], ['crimen', 'Crimen'], ['documental', 'Documentales'], ['drama', 'Drama'], ['familia', 'Familia'],
  ['fantasia', 'Fantasía'], ['misterio', 'Misterio'], ['romance', 'Romance'], ['suspense', 'Suspenso'], ['terror', 'Terror'],
];

const PAGE_ONLY = /^(streamwish|dood)/;

const SERVERS = [
  ['vidara', 'Vidara'],
  ['vidhide', 'VidHide'],
  ['voe', 'VOE'],
  ['streamwish', 'StreamWish'],
  ['filelions', 'FileLions'],
  ['filemoon', 'Filemoon'],
  ['streamtape', 'StreamTape'],
  ['uqload', 'Uqload'],
  ['dood', 'DoodStream'],
  ['mixdrop', 'MixDrop'],
  ['goodstream', 'GoodStream'],
  ['vidoza', 'Vidoza'],
];

const VOE_MARKERS = ['@$', '^^', '~@', '%?', '*~', '!!', '#&'];

function rot13(text) {
  return text.replace(/[a-zA-Z]/g, (ch) => {
    const base = ch <= 'Z' ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + 13) % 26) + base);
  });
}

function unpack(source) {
  const match = /\}\s*\(\s*'([\s\S]*?)',\s*(\d+),\s*(\d+),\s*'([\s\S]*?)'\.split\('\|'\)/.exec(source);
  if (!match) return '';
  const radix = +match[2];
  const words = match[4].split('|');
  const digits = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const decode = (word) => word.split('').reduce((n, ch) => n * radix + digits.indexOf(ch), 0);
  return match[1].replace(/\b\w+\b/g, (word) => words[decode(word)] || word);
}

function voeSource(payload) {
  const clean = VOE_MARKERS.reduce((text, marker) => text.split(marker).join(''), rot13(payload));
  const shifted = App.base64Decode(clean).split('').map((ch) => String.fromCharCode(ch.charCodeAt(0) - 3)).join('');
  return JSON.parse(App.base64Decode(shifted.split('').reverse().join(''))).source;
}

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

function pageProps(html) {
  const data = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  if (!data) throw new Error('Cuevana: the page has no __NEXT_DATA__');
  return JSON.parse(data[1]).props.pageProps;
}

function poster(images, size) {
  const src = images && images.poster;
  return src ? src.replace('/original/', `/${size}/`) : undefined;
}

function pageOf(mangaId) {
  const [, kind, slug] = /^(serie|pelicula)-(.+)$/.exec(mangaId) || [];
  if (!kind) throw new Error(`Cuevana: unknown title id ${mangaId}`);
  return { kind, url: `${SITE}/${kind === 'serie' ? 'ver-serie' : 'ver-pelicula'}/${encodeURIComponent(slug)}` };
}

function streamtapeAddress(html) {
  const pattern = /getElementById\('robotlink'\)\.innerHTML\s*=\s*(['"])([^'"]*)\1\s*\+\s*(?:''\s*\+\s*)?\(\s*(['"])([^'"]+)\3\s*\)((?:\.substring\(\d+\))+)/g;
  let tape = null;
  let found;
  while ((found = pattern.exec(html))) tape = found;
  if (!tape) return '';
  const cut = (tape[5].match(/\d+/g) || []).reduce((sum, n) => sum + Number(n), 0);
  return (tape[2] + tape[4].slice(cut)).replace(/^\/\//, 'https://');
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 4 } });
  }

  getSourceFeeds() {
    return [
      { id: 'peliculas', name: 'Movies' },
      { id: 'series', name: 'Series' },
    ];
  }

  async getSearchTags() {
    return GENRES.map(([id, label]) => ({ id, label }));
  }

  async getSearchResults(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    const page = (metadata && metadata.page) || 1;
    let url = `${SITE}/${request && request.feed === 'series' ? 'series' : 'peliculas'}/estrenos/page/${page}`;
    if (tags.length) url = `${SITE}/genero/${encodeURIComponent(tags[0].id)}/page/${page}`;
    if (query) url = `${SITE}/search?q=${encodeURIComponent(query)}`;
    const props = pageProps(await this.get(url));
    const results = (props.movies || [])
      .filter((item) => item && item.slug && item.slug.name && item.titles)
      .map((item) => {
        const kind = /^series\//.test((item.url && item.url.slug) || '') ? 'serie' : 'pelicula';
        return { mangaId: `${kind}-${item.slug.name}`, title: item.titles.name, image: poster(item.images, 'w342'), medium: 'anime' };
      });
    return { results, metadata: !query && results.length && page < (props.pages || 0) ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const { kind, url } = pageOf(mangaId);
    const props = pageProps(await this.get(url));
    const item = (kind === 'serie' ? props.thisSerie : props.thisMovie) || {};
    return {
      mangaInfo: {
        title: (item.titles && item.titles.name) || mangaId,
        image: poster(item.images, 'w500'),
        banner: item.images && item.images.backdrop,
        desc: item.overview || '',
        artist: ((item.cast && item.cast.acting) || []).slice(0, 5).map((person) => person.name).join(', ') || undefined,
        status: 'UNKNOWN',
        tags: (item.genres || []).map((genre) => genre && genre.name).filter(Boolean),
        webURL: url,
        medium: 'anime',
      },
    };
  }

  async getChapters(mangaId) {
    const { kind, url } = pageOf(mangaId);
    if (kind === 'pelicula') return [{ id: 'pelicula', chapterId: 'pelicula', name: 'Película', number: 1 }];
    const serie = pageProps(await this.get(url)).thisSerie || {};
    return (serie.seasons || [])
      .flatMap((season) => (season.episodes || []).map((episode) => {
        const slug = episode.slug || {};
        const id = `${slug.name}-temporada-${slug.season}-episodio-${slug.episode}`;
        const time = Date.parse(episode.releaseDate);
        return {
          id,
          chapterId: id,
          name: `Episodio ${slug.episode}`,
          number: Number(slug.episode),
          season: Number(slug.season),
          seasonName: `Temporada ${slug.season}`,
          time: Number.isNaN(time) ? undefined : time,
        };
      }))
      .filter((episode) => episode.number)
      .sort((a, b) => b.season - a.season || b.number - a.number);
  }

  async getVideos(mangaId, chapterId) {
    const { kind, url } = pageOf(mangaId);
    const props = pageProps(await this.get(kind === 'pelicula' ? url : `${SITE}/episodio/${encodeURIComponent(chapterId)}`));
    const sources = ((kind === 'pelicula' ? props.thisMovie : props.episode) || {}).videos || {};
    const tmdb = Number(kind === 'pelicula' ? props.thisMovie && props.thisMovie.TMDbId : props.serie && props.serie.TMDbId);
    const season = Number(props.season && props.season.number);
    const episode = Number(props.episode && props.episode.number);
    const players = SERVERS.flatMap(([server, name]) => LANGUAGES.flatMap(([key, label, audio]) => (sources[key] || [])
      .filter((player) => (player.cyberlocker || '').toLowerCase().startsWith(server) && player.result)
      .map((player) => ({ server, url: player.result, quality: `${name} ${label} (${audio})` }))));
    const [found, subtitles] = await Promise.all([
      Promise.all(players.map((player) => (PAGE_ONLY.test(player.server) ? null : this.extract(player).catch(() => null)))),
      this.subtitlesOf(kind === 'pelicula' ? 'movie' : 'tv', tmdb, season, episode).catch(() => []),
    ]);
    const videos = found.filter((video) => video && /^https?:\/\//.test(video.url)).map((video) => withSubtitles({ ...video, headers: BROWSER }, subtitles));
    const embeds = players
      .filter((player, i) => !(found[i] && /^https?:\/\//.test(found[i].url)))
      .map((player) => withSubtitles({ url: player.url, type: 'embed', quality: player.quality, server: String(player.quality).split(' ')[0] }, subtitles));
    if (!videos.length && !embeds.length) throw new Error(`Cuevana: none of the ${players.length} servers gave a playable video`);
    return videos.concat(embeds);
  }

  async extract(player) {
    const embed = /var url = '([^']+)'/.exec(await this.get(player.url));
    if (!embed) return null;
    const cleanUrl = embed[1].replace(/^http:/, 'https:');
    const host = ((/^https?:\/\/([^/]+)/.exec(cleanUrl) || [])[1] || '').toLowerCase();
    if (!host) return null;
    const origin = `https://${host}/`;
    const hint = `${host} ${player.server}`.toLowerCase();
    if (/vidara|vabiou/.test(hint)) {
      const fc = /\/(?:e|v|d)\/([A-Za-z0-9_-]+)/.exec(cleanUrl);
      if (!fc) return null;
      const raw = await this.post(
        `https://${host}/api/stream`,
        JSON.stringify({ filecode: fc[1], device: 'desktop' }),
        { 'Content-Type': 'application/json', Origin: `https://${host}`, Referer: cleanUrl }
      );
      const data = JSON.parse(raw);
      return data && /^https?:\/\//.test(data.streaming_url) ? { url: data.streaming_url, quality: player.quality, server: 'Vidara', headers: { ...BROWSER, Referer: origin } } : null;
    }
    let html = await this.get(cleanUrl);
    if (/vidhide|filelions|earnvids|mivalyo|dingtezuni|movearnpre|smoothpre|dhtpre|peytonepre|ryderjet|morencius|minochinos|vibuxer|savefiles|streamwish|strwish|wishembed|hglink|streamhg|filemoon|filemooon|moonplayer/.test(hint)) {
      const code = unpack(html) || html;
      const hls =
        /"hls4"\s*:\s*"([^"]+)"/.exec(code) ||
        /"hls2"\s*:\s*"(https?:[^"]+)"/.exec(code) ||
        /"hls3"\s*:\s*"(https?:[^"]+)"/.exec(code) ||
        /file\s*:\s*"(https?:[^"]+\.m3u8[^"]*)"/.exec(code);
      if (!hls) return null;
      const stream = hls[1].replace(/\\\//g, '/');
      return { url: stream.startsWith('/') ? `https://${host}${stream}` : stream, quality: player.quality, headers: { ...BROWSER, Referer: origin } };
    }
    if (/streamtape|stp|stape|shavetape/.test(hint)) {
      const part = streamtapeAddress(html);
      return part ? { url: part, type: 'mp4', quality: player.quality, server: 'StreamTape', headers: { ...BROWSER, Referer: origin } } : null;
    }
    if (/uqload/.test(hint)) {
      const code = unpack(html) || html;
      const src = /sources\s*:\s*\[\s*(?:\{\s*file\s*:\s*)?"(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/.exec(code);
      return src ? { url: src[1], quality: player.quality, server: 'Uqload', headers: { ...BROWSER, Referer: origin } } : null;
    }
    if (/mixdrop|mxdrop/.test(hint)) {
      const wurl = /MDCore\.wurl\s*=\s*"([^"]+)"/.exec(unpack(html) || html);
      return wurl ? { url: wurl[1].replace(/^\/\//, 'https://'), quality: player.quality, server: 'MixDrop', headers: { ...BROWSER, Referer: origin } } : null;
    }
    if (/dood|ds2play|ds2video|d000|playmogo/.test(hint)) {
      const pass = /\/pass_md5\/([^']+)'/.exec(html);
      if (!pass) return null;
      const token = pass[1].split('/').pop();
      const base = String(await this.get(`${origin}pass_md5/${pass[1]}`)).trim();
      return /^https?:\/\//.test(base) ? { url: `${base}1234567890?token=${token}&expiry=${Date.now()}`, quality: player.quality, server: 'DoodStream', headers: { ...BROWSER, Referer: origin } } : null;
    }
    if (/vidoza/.test(hint)) {
      const src = /sourcesCode\s*:\s*\[\s*\{\s*src\s*:\s*"(https?:[^"]+\.mp4[^"]*)"/.exec(html) || /<source[^>]+src="(https?:[^"]+\.mp4[^"]*)"/.exec(html);
      return src ? { url: src[1], quality: player.quality, server: 'Vidoza', headers: { ...BROWSER, Referer: origin } } : null;
    }
    if (/goodstream/.test(hint)) {
      const src = /file\s*:\s*"(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/.exec(html);
      return src ? { url: src[1], quality: player.quality, server: 'GoodStream', headers: { ...BROWSER, Referer: origin } } : null;
    }
    const redirect = /window\.location\.href\s*=\s*'([^']+)'/.exec(html);
    if (redirect) html = await this.get(redirect[1]);
    const json = /<script type="application\/json">([\s\S]*?)<\/script>/.exec(html);
    return json ? { url: voeSource(JSON.parse(json[1])[0]), quality: player.quality, server: 'VOE' } : null;
  }

  async post(url, body, headers = {}) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'POST', body, headers: { ...BROWSER, ...headers } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`HTTP ${response.status} from ${url}`);
    return String(response.data);
  }

  async imdbOf(kind, tmdb) {
    const key = `${kind}~${tmdb}`;
    if (!this.imdbIds) this.imdbIds = new Map();
    if (this.imdbIds.has(key)) return this.imdbIds.get(key);
    let imdb = '';
    try {
      const answer = await Promise.race([
        this.requests.schedule(App.createRequest({ url: `https://cno.to/api/${kind === 'movie' ? 'movie' : 'tv'}/${tmdb}`, method: 'GET', headers: { Accept: 'application/json' } })),
        new Promise((resolve) => setTimeout(() => resolve(null), 2000)),
      ]);
      if (answer && answer.status === 200) imdb = String((JSON.parse(String(answer.data || '{}')) || {}).imdbId || '');
    } catch (e) {
      if (e && (e.kind === 'blocked' || /allowed hosts/i.test(String(e.message)))) throw e;
    }
    if (/^tt\d+$/.test(imdb)) this.imdbIds.set(key, imdb);
    return /^tt\d+$/.test(imdb) ? imdb : '';
  }

  async subtitlesOf(kind, tmdb, season, episode) {
    const imdb = await this.imdbOf(kind, tmdb);
    return imdbSubtitles(this.requests, kind === 'movie' ? 'movie' : 'series', imdb, season, episode);
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html', Referer: `${SITE}/`, ...BROWSER } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`Cuevana: HTTP ${response.status} from ${url}`);
    return String(response.data);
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
