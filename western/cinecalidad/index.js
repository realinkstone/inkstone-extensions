const SITE = 'https://cinecalidad.org';
const API = `${SITE}/wp-api/v1`;
const UPLOADS = `${SITE}/wp-content/uploads`;
const PER_PAGE = 24;

const BROWSER = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
  'Accept-Language': 'es-MX',
};

const VIDEO_HEADERS = { 'User-Agent': BROWSER['User-Agent'] };

const VOE = /^https?:\/\/([a-z0-9-]+\.)*voe\.sx\//i;
const VIMEOS = /^https?:\/\/([a-z0-9-]+\.)*vimeos\.(net|zip)\//i;
const VOE_MARKERS = ['@$', '^^', '~@', '%?', '*~', '!!', '#&'];

function voePayload(payload) {
  const clean = VOE_MARKERS.reduce((text, marker) => text.split(marker).join(''), rot13(payload));
  const shifted = App.base64Decode(clean).split('').map((ch) => String.fromCharCode(ch.charCodeAt(0) - 3)).join('');
  return JSON.parse(App.base64Decode(shifted.split('').reverse().join('')));
}

const CAPTION_NAMES = { en: 'English', es: 'Spanish', pt: 'Portuguese', fr: 'French', de: 'German', it: 'Italian', ja: 'Japanese', ko: 'Korean', zh: 'Chinese', ar: 'Arabic', ru: 'Russian', tr: 'Turkish' };
const CAPTION_ORDER = ['en', 'es'];
const CAPTION_MIN_CUES = 100;
const CAPTION_BUDGET_MS = 3000;

function voeCaptions(captions, pageUrl) {
  const origin = (/^(https?:\/\/[^/]+)/i.exec(pageUrl) || [])[1] || '';
  const out = [];
  (Array.isArray(captions) ? captions : []).forEach((c) => {
    const file = c && typeof c.file === 'string' ? c.file : '';
    const code = ((/_([a-z]{2,3}(?:-[A-Za-z]+)?)\.(?:srt|vtt)$/i.exec(file) || [])[1] || '').toLowerCase();
    if (!file || !code) return;
    const url = /^https?:\/\//i.test(file) ? file : origin ? `${origin}${file.charAt(0) === '/' ? '' : '/'}${file}` : '';
    if (!url) return;
    const lang = code.split('-')[0];
    const label = CAPTION_NAMES[lang] || String((c.label || code).split(',')[0]).trim() || code;
    out.push({ url, label, language: code, format: /\.vtt$/i.test(file) ? 'vtt' : 'srt' });
  });
  const place = (t) => (CAPTION_ORDER.indexOf(t.language.split('-')[0]) < 0 ? 99 : CAPTION_ORDER.indexOf(t.language.split('-')[0]));
  return out.sort((a, b) => place(a) - place(b));
}

function tmdbOf(embeds) {
  for (const embed of embeds) {
    const m = /^https?:\/\/videoapp\.zip\/e\/(?:movie\/(\d+)|tv\/(\d+)\/(\d+)\/(\d+))/i.exec(String((embed && embed.url) || ''));
    if (m) return m[1] ? { kind: 'movie', id: Number(m[1]), season: 0, episode: 0 } : { kind: 'tv', id: Number(m[2]), season: Number(m[3]), episode: Number(m[4]) };
  }
  return null;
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

function rot13(text) {
  return text.replace(/[a-zA-Z]/g, (ch) => {
    const base = ch <= 'Z' ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + 13) % 26) + base);
  });
}

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

function unpack(source) {
  const match = /\}\s*\(\s*'([\s\S]*?)',\s*(\d+),\s*(\d+),\s*'([\s\S]*?)'\.split\('\|'\)/.exec(source);
  if (!match) return source;
  const radix = +match[2];
  const words = match[4].split('|');
  const decode = (word) => word.split('').reduce((n, ch) => n * radix + DIGITS.indexOf(ch), 0);
  return match[1].replace(/\b\w+\b/g, (word) => words[decode(word)] || word);
}

function poster(images) {
  const path = images && images.poster;
  return path ? `${UPLOADS}${path}` : undefined;
}

function idOf(post) {
  return `${post.type === 'tvshows' ? 'series' : 'movies'}~${post._id}~${post.slug}`;
}

function partsOf(mangaId) {
  const [, kind, id, slug] = /^(movies|series)~(\d+)~(.+)$/.exec(mangaId) || [];
  if (!kind) throw new Error(`CineCalidad: unknown title id ${mangaId}`);
  return { kind, id, slug };
}

function toResult(post) {
  return { mangaId: idOf(post), title: post.title, image: poster(post.images), medium: 'anime' };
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
      { id: 'peliculas', name: 'Películas' },
      { id: 'series', name: 'Series' },
    ];
  }

  async getSearchTags() {
    if (!this.genres) {
      const items = [];
      let page = 1;
      let lastPage = 1;
      do {
        const data = await this.json(`${API}/listing/tax/genres?page=${page}`).catch(() => null);
        const box = (data && data.data) || {};
        items.push(...(box.items || []));
        lastPage = (box.pagination && box.pagination.last_page) || 1;
        page += 1;
      } while (page <= lastPage);
      this.genres = items.map((item) => ({ id: String(item.term_id), label: item.term_name }));
    }
    return this.genres;
  }

  async getSearchResults(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    const page = (metadata && metadata.page) || 1;
    const kind = request && request.feed === 'series' ? 'series' : 'movies';
    const filter = tags.length ? `&filter=${encodeURIComponent(JSON.stringify({ genres: [Number(tags[0].id)] }))}` : '';
    const url = query
      ? `${API}/search?postType=any&q=${encodeURIComponent(query.slice(0, 60))}&postsPerPage=${PER_PAGE}&page=${page}${filter}`
      : `${API}/listing/${kind}?postsPerPage=${PER_PAGE}&page=${page}${filter}`;
    const data = (await this.json(url)) || {};
    const box = data.data || {};
    const posts = (box.posts || []).filter((post) => post && post._id && post.title && post.slug);
    const lastPage = box.pagination && box.pagination.last_page;
    return {
      results: posts.map(toResult),
      metadata: lastPage && page < lastPage ? { page: page + 1 } : undefined,
    };
  }

  async getMangaDetails(mangaId) {
    const { kind, slug } = partsOf(mangaId);
    const data = await this.json(`${API}/single/${kind}?slug=${encodeURIComponent(slug)}&postType=${kind}`);
    const item = (data && data.data) || {};
    const genres = await this.getSearchTags().catch(() => []);
    const names = new Map(genres.map((genre) => [Number(genre.id), genre.label]));
    const year = (item.release_date || '').slice(0, 4);
    return {
      mangaInfo: {
        title: item.title || mangaId,
        image: poster(item.images),
        banner: item.images && item.images.backdrop ? `${UPLOADS}${item.images.backdrop}` : undefined,
        desc: item.overview || '',
        status: 'UNKNOWN',
        tags: (item.genres || []).map((id) => names.get(Number(id))).filter(Boolean).concat(year ? [year] : []),
        webURL: `${SITE}/${kind === 'series' ? 'series' : 'peliculas'}/${slug}/`,
        medium: 'anime',
      },
    };
  }

  async getChapters(mangaId) {
    const { kind, id } = partsOf(mangaId);
    if (kind === 'movies') return [{ id: 'pelicula', chapterId: 'pelicula', name: 'Película', number: 1 }];
    const first = await this.episodePage(id, 1, 1);
    const seasons = first.seasons || [];
    const lists = await Promise.all(seasons.map((season) => this.seasonEpisodes(id, season)));
    return lists
      .flat()
      .sort((a, b) => b.season - a.season || b.number - a.number);
  }

  async seasonEpisodes(seriesId, season) {
    const chapters = [];
    let page = 1;
    let lastPage = 1;
    do {
      const data = await this.episodePage(seriesId, season, page);
      (data.posts || []).forEach((item) => {
        const time = Date.parse(String(item.date || '').replace(' ', 'T'));
        chapters.push({
          id: String(item._id),
          chapterId: String(item._id),
          name: `Episodio ${item.episode_number}`,
          number: Number(item.episode_number),
          season: Number(item.season_number || season),
          seasonName: `Temporada ${item.season_number || season}`,
          time: Number.isNaN(time) ? undefined : time,
        });
      });
      lastPage = (data.pagination && data.pagination.last_page) || 1;
      page += 1;
    } while (page <= lastPage);
    return chapters;
  }

  async episodePage(seriesId, season, page) {
    const data = await this.json(`${API}/single/episodes/list?_id=${seriesId}&season=${season}&page=${page}&postsPerPage=100`);
    return (data && data.data) || {};
  }

  async getVideos(mangaId, chapterId) {
    const videos = await this.getVideosUnnamed(mangaId, chapterId);
    return videos.map((video) => (video.server ? video : Object.assign({}, video, { server: 'Vimeos' })));
  }

  async getVideosUnnamed(mangaId, chapterId) {
    const { kind, id } = partsOf(mangaId);
    const postId = kind === 'movies' ? id : String(chapterId);
    const data = await this.json(`${API}/player?postId=${encodeURIComponent(postId)}&demo=0`);
    const embeds = (data && data.data && data.data.embeds) || [];
    const usable = embeds.filter((embed) => embed && embed.url && /^https?:\/\//.test(embed.url));
    const players = usable.filter((embed) => VOE.test(embed.url)).concat(usable.filter((embed) => !VOE.test(embed.url)));
    const tmdb = tmdbOf(embeds);
    const [found, listed] = await Promise.all([
      Promise.all(players.map((embed) => (VOE.test(embed.url) ? this.extractVoe(embed) : this.extractAny(embed)).catch(() => null))),
      tmdb ? this.subtitlesOf(tmdb.kind, tmdb.id, tmdb.season, tmdb.episode).catch(() => []) : [],
    ]);
    const videos = found.flat().filter((video) => video && /^https?:\/\//.test(video.url));
    const fallbackEmbeds = !videos.length
      ? players
          .filter((embed) => !/videoapp\.zip/i.test(embed.url))
          .map((embed) => ({
            url: embed.url,
            type: 'embed',
            quality: [embed.lang, embed.quality].filter(Boolean).join(' ') || 'Online',
            server: embed.server || 'Embed',
          }))
      : [];
    const all = videos.length ? videos : fallbackEmbeds;
    if (!all.length) throw new Error(`CineCalidad: none of the ${embeds.length} servers gave a playable video`);
    const isEnglish = (track) => /^en/i.test(String(track.language));
    return all.map((video) => {
      const own = video.subtitles || [];
      const extra = own.length ? (own.some(isEnglish) ? [] : listed.filter(isEnglish)) : listed;
      return extra.length ? Object.assign({}, video, { subtitles: own.concat(extra) }) : video;
    });
  }

  async extractAny(embed) {
    if (VIMEOS.test(embed.url)) return this.extract(embed);
    const cleanUrl = embed.url.replace(/^http:/, 'https:');
    const host = ((/^https?:\/\/([^/]+)/.exec(cleanUrl) || [])[1] || '').toLowerCase();
    const origin = `https://${host}/`;
    const quality = [embed.lang, embed.quality].filter(Boolean).join(' ') || 'Online';
    if (/vidara|vabiou/.test(host)) {
      const fc = /\/(?:e|v|d)\/([A-Za-z0-9_-]+)/.exec(cleanUrl);
      if (!fc) return null;
      const res = await this.requests.schedule(
        App.createRequest({
          url: `https://${host}/api/stream`,
          method: 'POST',
          body: JSON.stringify({ filecode: fc[1], device: 'desktop' }),
          headers: { ...BROWSER, 'Content-Type': 'application/json', Origin: `https://${host}`, Referer: cleanUrl },
        })
      );
      const parsed = JSON.parse(String(res.data || '{}'));
      return parsed && /^https?:\/\//.test(parsed.streaming_url)
        ? [{ url: parsed.streaming_url, quality, server: 'Vidara', headers: { ...VIDEO_HEADERS, Referer: origin } }]
        : null;
    }
    if (/videoapp\.zip/.test(host)) return null;
    const html = await this.get(cleanUrl, 'text/html');
    const code = unpack(html) || html;
    const hls =
      /"hls4"\s*:\s*"([^"]+)"/.exec(code) ||
      /"hls2"\s*:\s*"(https?:[^"]+)"/.exec(code) ||
      /"hls3"\s*:\s*"(https?:[^"]+)"/.exec(code) ||
      /file\s*:\s*"(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/.exec(code) ||
      /sources\s*:\s*\[\s*(?:\{\s*file\s*:\s*)?"(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/.exec(code);
    if (hls) {
      const stream = hls[1].replace(/\\\//g, '/');
      return [{ url: stream.startsWith('/') ? `https://${host}${stream}` : stream, quality, server: embed.server || host, headers: { ...VIDEO_HEADERS, Referer: origin } }];
    }
    const tape = streamtapeAddress(html);
    if (tape) return [{ url: tape, type: 'mp4', quality, server: 'StreamTape', headers: { ...VIDEO_HEADERS, Referer: origin } }];
    return null;
  }

  async extract(embed) {
    const html = await this.get(embed.url, 'text/html');
    const code = unpack(html);
    const file = /sources\s*:\s*\[\s*\{\s*file\s*:\s*"([^"]+)"/.exec(code) || /"file"\s*:\s*"(https?:[^"]+?\.m3u8[^"]*)"/.exec(code);
    if (!file) throw new Error('CineCalidad: the player page has no video address');
    const url = file[1].replace(/\\\//g, '/');
    const quality = [embed.lang, embed.quality].filter(Boolean).join(' ') || 'Online';
    const master = await this.get(url, '*/*');
    const variant = master.split('\n').filter((line) => /^https?:\/\/\S*index-v\d+-a\d+/.test(line)).pop();
    const audios = Array.from(master.matchAll(/TYPE=AUDIO[^\n]*NAME="([^"]+)"[^\n]*URI="[^"]*index-(a\d+)\.m3u8/g));
    if (!variant || audios.length < 2) return [{ url, quality, headers: VIDEO_HEADERS }];
    return audios.map(([, name, track]) => ({ url: variant.replace(/index-(v\d+)-a\d+/, `index-$1-${track}`), quality: [name, embed.quality].filter(Boolean).join(' '), headers: VIDEO_HEADERS }));
  }

  async extractVoe(embed) {
    let html = await this.get(embed.url, 'text/html');
    let page = embed.url;
    const redirect = /window\.location\.href\s*=\s*'([^']+)'/.exec(html);
    if (redirect) {
      page = redirect[1];
      html = await this.get(page, 'text/html');
    }
    const json = /<script type="application\/json">([\s\S]*?)<\/script>/.exec(html);
    if (!json) throw new Error('CineCalidad: the VOE page has no player data');
    const data = voePayload(JSON.parse(json[1])[0]);
    const quality = [embed.lang, embed.quality].filter(Boolean).join(' ') || 'Online';
    const captions = await this.checkCaptions(voeCaptions(data.captions, page));
    const names = captions.map((track) => track.label);
    const softsub = names.length ? ` Softsub: ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}` : '';
    const entry = { url: data.source, quality: `${quality}${softsub}`, type: 'hls', server: 'VOE', headers: VIDEO_HEADERS };
    if (captions.length) entry.subtitles = captions;
    return [entry];
  }

  async checkCaptions(tracks) {
    const check = async (track) => {
      try {
        const res = await this.requests.schedule(App.createRequest({ url: track.url, method: 'GET', headers: { Accept: '*/*', ...VIDEO_HEADERS } }));
        const text = String(res.data || '');
        if (res.status < 200 || res.status >= 300 || /<html|<!doctype/i.test(text.slice(0, 300))) return false;
        return (text.match(/-->/g) || []).length >= CAPTION_MIN_CUES;
      } catch (e) {
        return true;
      }
    };
    const verdicts = await Promise.race([Promise.all(tracks.map(check)), new Promise((resolve) => setTimeout(() => resolve(tracks.map(() => true)), CAPTION_BUDGET_MS))]);
    return tracks.filter((track, i) => verdicts[i]);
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

  async get(url, accept) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: accept, Referer: `${SITE}/`, ...BROWSER } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`CineCalidad: HTTP ${response.status} from ${url}`);
    return String(response.data);
  }

  async json(url) {
    return JSON.parse(await this.get(url, 'application/json'));
  }
}

module.exports = { Source };
