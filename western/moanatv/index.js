const SITE = 'https://moanatv.lfmx.app';
const API = 'https://stream.lfmx.app/api';
const IMG = 'https://image.tmdb.org/t/p/';
const SITE_HEADERS = { Origin: SITE, Referer: `${SITE}/` };
const GRACE_MS = 4000;
const QUICK_MS = 1500;
const SKIP_SERVERS = ['XbNlZQ', '2Ap3RH', 'Xhya9t', 'ufebLW', 'drgYQh', 'KNQkyN', '2RAHBL', 'i7My6U', '0ROiNP', 'wmbOJV', 'vyE84U', 'L2XXTD'];
const SKIP_FAMILIES = /^https:\/\/(anigato\.lol\/api\/stream\/proxy|relay\.lfmx\.app\/|stream\.lfmx\.app\/api\/v\/p\/)/;

const FEEDS = [
  { id: 'movies-popular', name: 'Movies: Popular', kind: 'movie', path: '/movie/popular' },
  { id: 'movies-trending', name: 'Movies: Trending', kind: 'movie', path: '/trending/movie/week' },
  { id: 'movies-rated', name: 'Movies: Top rated', kind: 'movie', path: '/movie/top_rated' },
  { id: 'movies-now', name: 'Movies: Now playing', kind: 'movie', path: '/movie/now_playing' },
  { id: 'tv-popular', name: 'TV: Popular', kind: 'tv', path: '/tv/popular' },
  { id: 'tv-trending', name: 'TV: Trending', kind: 'tv', path: '/trending/tv/week' },
  { id: 'tv-rated', name: 'TV: Top rated', kind: 'tv', path: '/tv/top_rated' },
  { id: 'tv-air', name: 'TV: On the air', kind: 'tv', path: '/tv/on_the_air' },
  { id: 'tv-today', name: 'TV: Airing today', kind: 'tv', path: '/tv/airing_today' },
];

const GENRES = [
  { id: 'action', label: 'Action', movie: 28, tv: 10759 },
  { id: 'adventure', label: 'Adventure', movie: 12, tv: 10759 },
  { id: 'animation', label: 'Animation', movie: 16, tv: 16 },
  { id: 'comedy', label: 'Comedy', movie: 35, tv: 35 },
  { id: 'crime', label: 'Crime', movie: 80, tv: 80 },
  { id: 'documentary', label: 'Documentary', movie: 99, tv: 99 },
  { id: 'drama', label: 'Drama', movie: 18, tv: 18 },
  { id: 'family', label: 'Family', movie: 10751, tv: 10751 },
  { id: 'fantasy', label: 'Fantasy', movie: 14, tv: 10765 },
  { id: 'history', label: 'History', movie: 36 },
  { id: 'horror', label: 'Horror', movie: 27 },
  { id: 'kids', label: 'Kids', tv: 10762 },
  { id: 'music', label: 'Music', movie: 10402 },
  { id: 'mystery', label: 'Mystery', movie: 9648, tv: 9648 },
  { id: 'reality', label: 'Reality', tv: 10764 },
  { id: 'romance', label: 'Romance', movie: 10749 },
  { id: 'scifi', label: 'Sci-Fi', movie: 878, tv: 10765 },
  { id: 'thriller', label: 'Thriller', movie: 53 },
  { id: 'war', label: 'War', movie: 10752, tv: 10768 },
  { id: 'western', label: 'Western', movie: 37, tv: 37 },
];

const EXPLICIT = /\b(porn\w*|hentai|erotic\w*|softcore|orgy|orgies|nympho\w*|fetish\w*|bdsm|incest\w*|nudity|sex(?:ual)? (?:scenes?|tape|slave|videos?)|sexually explicit|adult film)\b/i;
const EXPLICIT_TITLE = /\b(emmanuelle|playboy|penthouse|milf|hotwife|cuckold|gangbang|threesome)\b/i;
const SUGGESTIVE = /\b(sex|sexual\w*|sexy|seduc\w*|stripper\w*|strip club|prostitut\w*|lust\w*|mistress\w*|affair|rape\w*|kinky)\b/i;

function cleanText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function ageOf(item) {
  if (!item) return 0;
  if (item.adult === true || item.softcore === true) return 18;
  const text = `${item.title || item.name || ''} ${item.overview || ''}`;
  if (EXPLICIT.test(text) || EXPLICIT_TITLE.test(item.title || item.name || '')) return 18;
  if (SUGGESTIVE.test(text)) return 16;
  return 0;
}

function ageOfCertificate(raw) {
  const rating = cleanText(raw).toUpperCase();
  if (!rating || rating === 'N/A' || rating === 'NR' || rating === 'UNRATED') return undefined;
  if (/^(NC-?17|X|XXX|AO|R18|18\+?)$/.test(rating)) return 18;
  if (/^(R|TV-?MA|MA|16\+?)$/.test(rating)) return 16;
  return 0;
}

function certificateOf(d, kind) {
  try {
    if (kind === 'movie') {
      const us = ((d.release_dates && d.release_dates.results) || []).find((r) => r.iso_3166_1 === 'US');
      const hit = us && (us.release_dates || []).find((r) => cleanText(r.certification));
      return hit ? ageOfCertificate(hit.certification) : undefined;
    }
    const us = ((d.content_ratings && d.content_ratings.results) || []).find((r) => r.iso_3166_1 === 'US');
    return us ? ageOfCertificate(us.rating) : undefined;
  } catch (e) {
    return undefined;
  }
}

function posterOf(path, size) {
  return path ? `${IMG}${size || 'w500'}${path}` : '';
}

function yearOf(date) {
  const m = /^(\d{4})/.exec(String(date || ''));
  return m ? m[1] : '';
}

function idOf(kind, tmdb) {
  return `${kind}:${tmdb}`;
}

function parseId(mangaId) {
  const m = /^(movie|tv):(\d+)$/.exec(String(mangaId || ''));
  if (!m) throw new Error('moanatv: unknown title id ' + mangaId);
  return { kind: m[1], tmdb: m[2] };
}

function card(item, forcedKind) {
  const kind = forcedKind || item.media_type;
  if ((kind !== 'movie' && kind !== 'tv') || !item || !item.id) return null;
  const title = cleanText(item.title || item.name || item.original_title || item.original_name);
  if (!title) return null;
  return {
    mangaId: idOf(kind, item.id),
    title,
    image: posterOf(item.poster_path, 'w500'),
    medium: 'anime',
    ageRating: ageOf(item),
  };
}

function familyOf(url) {
  const m = /^https?:\/\/([^\/?#:]+)/i.exec(String(url || ''));
  const host = m ? m[1].toLowerCase() : '';
  if (/(^|\.)lfmx\.app$/.test(host)) return 'Relay';
  if (/(^|\.)anigato\.lol$/.test(host)) return 'Anigato';
  if (/(^|\.)kaembed\.net$/.test(host)) return 'KaEmbed';
  if (/(^|\.)cookiebakers\d*blog\.xyz$/.test(host)) return 'Cookiebakers';
  return host || 'Unknown';
}

const SUB_LANGUAGES = [
  ['Albanian', 'sq', 'sqi', 'alb'], ['Arabic', 'ar', 'ara'], ['Bengali', 'bn', 'ben'], ['Bulgarian', 'bg', 'bul'], ['Cantonese', 'yue'],
  ['Catalan', 'ca', 'cat'], ['Chinese', 'zh', 'chi', 'zho'], ['Croatian', 'hr', 'hrv'], ['Czech', 'cs', 'cze', 'ces'], ['Danish', 'da', 'dan'],
  ['Dutch', 'nl', 'nld', 'dut'], ['English', 'en', 'eng'], ['Estonian', 'et', 'est'], ['Filipino', 'fil', 'tgl'], ['Finnish', 'fi', 'fin'],
  ['French', 'fr', 'fre', 'fra'], ['German', 'de', 'ger', 'deu'], ['Greek', 'el', 'ell', 'gre'], ['Hebrew', 'he', 'heb'], ['Hindi', 'hi', 'hin'],
  ['Hungarian', 'hu', 'hun'], ['Icelandic', 'is', 'ice', 'isl'], ['Indonesian', 'id', 'ind'], ['Italian', 'it', 'ita'], ['Japanese', 'ja', 'jpn'],
  ['Korean', 'ko', 'kor'], ['Latvian', 'lv', 'lav'], ['Lithuanian', 'lt', 'lit'], ['Macedonian', 'mk', 'mac', 'mkd'], ['Malay', 'ms', 'may', 'msa'],
  ['Norwegian', 'no', 'nor'], ['Norwegian Bokmål', 'nb', 'nob'], ['Norwegian Nynorsk', 'nn', 'nno'], ['Persian', 'fa', 'per', 'fas'],
  ['Polish', 'pl', 'pol'], ['Portuguese', 'pt', 'por'], ['Romanian', 'ro', 'rum', 'ron'], ['Russian', 'ru', 'rus'], ['Serbian', 'sr', 'srp'],
  ['Slovak', 'sk', 'slo', 'slk'], ['Slovenian', 'sl', 'slv'], ['Spanish', 'es', 'spa'], ['Swedish', 'sv', 'swe'], ['Tamil', 'ta', 'tam'],
  ['Telugu', 'te', 'tel'], ['Thai', 'th', 'tha'], ['Turkish', 'tr', 'tur'], ['Ukrainian', 'uk', 'ukr'], ['Urdu', 'ur', 'urd'], ['Vietnamese', 'vi', 'vie'],
];
const SUB_BY_CODE = {};
const SUB_BY_NAME = {};
SUB_LANGUAGES.forEach((entry) => {
  SUB_BY_NAME[entry[0].toLowerCase()] = entry;
  entry.slice(1).forEach((code) => {
    SUB_BY_CODE[code] = SUB_BY_CODE[code] || entry;
  });
});

function subtitleTrack(url, raw) {
  const text = cleanText(raw);
  const sdh = /\bsdh\b/i.test(text);
  const bracket = /\[([A-Za-z]{2,3})\]/.exec(text);
  let code = bracket ? bracket[1].toLowerCase() : '';
  let name = text.replace(/\s*\[[^\]]*\]\s*\d*\s*$/, '').replace(/\s*-\s*sdh\b/i, '').replace(/\s*-\s*$/, '').trim();
  const sub = /^sub\s+([a-z]{2,3})\b/i.exec(text);
  if (sub) {
    code = sub[1].toLowerCase();
    name = '';
  } else if (/^[a-z]{2,3}$/i.test(text)) {
    code = text.toLowerCase();
    name = '';
  }
  const file = /\/([a-z]+)\.(?:vtt|srt|ass)(?:[?#]|$)/i.exec(url);
  const known = SUB_BY_CODE[code] || SUB_BY_NAME[name.toLowerCase()] || (file && SUB_BY_NAME[file[1].toLowerCase()]);
  if (known) return { url, label: known[0] + (sdh ? ' (SDH)' : ''), language: known[1] };
  return { url, label: name && !/^undefined$/i.test(name) ? name : code ? code.toUpperCase() : 'Subtitles', language: code };
}

function subtitleList(list) {
  const tracks = [];
  (list || []).forEach((s) => {
    if (s && /^https?:\/\//i.test(s.url || '')) tracks.push(subtitleTrack(s.url, s.label || s.language || s.lang));
  });
  tracks.sort((a, b) => Number(b.language === 'en') - Number(a.language === 'en') || Number(/SDH/.test(a.label)) - Number(/SDH/.test(b.label)));
  const seen = {};
  tracks.forEach((t) => {
    seen[t.label] = (seen[t.label] || 0) + 1;
    if (seen[t.label] > 1) t.label = `${t.label} ${seen[t.label]}`;
  });
  return tracks;
}

function softsubLabel(names) {
  if (!names.length) return '';
  if (names.length <= 2) return `Softsub: ${names.join(', ')}`;
  return names.some((n) => /^english/i.test(n)) ? `Softsub: English and ${names.length - 1} more` : `Softsub: ${names.length} tracks`;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.meta = new Map();
    this.ages = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map((g) => ({ id: g.id, label: g.label }));
  }

  async getSearchResults(request, metadata) {
    const query = cleanText(request && request.title);
    const page = (metadata && metadata.page) || 1;
    if (page > 500) return { results: [] };
    let data;
    let kind = '';
    if (query) {
      data = await this.tmdb('/search/multi', { query, page, include_adult: 'false' });
    } else {
      const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
      kind = feed.kind;
      const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
      const tag = included.length ? GENRES.find((g) => g.id === String(included[0].id || included[0])) : null;
      if (tag) {
        const genre = tag[kind];
        if (!genre) return { results: [] };
        data = await this.tmdb(`/discover/${kind}`, { with_genres: genre, sort_by: 'popularity.desc', page });
      } else {
        data = await this.tmdb(feed.path, { page });
        if (!(data.results || []).length && page === 1) data = await this.tmdb(feed.path, { page, r: 1 });
      }
    }
    const results = [];
    const seen = new Set();
    (data.results || []).forEach((item) => {
      const c = card(item, kind || undefined);
      if (c && !seen.has(c.mangaId)) {
        seen.add(c.mangaId);
        results.push(c);
      }
    });
    if (query) await this.rate(results);
    const total = Math.min(Number(data.total_pages) || 1, 500);
    return page < total && (data.results || []).length ? { results, metadata: { page: page + 1 } } : { results };
  }

  async rate(results) {
    for (let i = 0; i < results.length; i += 10) {
      const batch = results.slice(i, i + 10);
      const ages = await Promise.all(batch.map((r) => this.certificate(r.mangaId)));
      batch.forEach((r, at) => {
        if (ages[at] !== undefined && ages[at] > r.ageRating) r.ageRating = ages[at];
      });
    }
  }

  async certificate(mangaId) {
    if (this.ages.has(mangaId)) return this.ages.get(mangaId);
    const { kind, tmdb } = parseId(mangaId);
    let age;
    try {
      if (kind === 'movie') age = certificateOf({ release_dates: await this.tmdb(`/movie/${tmdb}/release_dates`) }, 'movie');
      else age = certificateOf({ content_ratings: await this.tmdb(`/tv/${tmdb}/content_ratings`) }, 'tv');
    } catch (e) {
      if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
      age = undefined;
    }
    this.ages.set(mangaId, age);
    return age;
  }

  async getMangaDetails(mangaId) {
    const { kind, tmdb } = parseId(mangaId);
    const d = await this.details(kind, tmdb);
    const title = cleanText(d.title || d.name);
    if (!title) throw new Error('moanatv: title not found');
    const certificate = certificateOf(d, kind);
    const info = {
      title,
      image: posterOf(d.poster_path, 'w500'),
      desc: cleanText(d.overview),
      status: kind === 'movie' ? 'COMPLETED' : /ended|cancel/i.test(d.status || '') ? 'COMPLETED' : 'ONGOING',
      tags: (d.genres || []).map((g) => cleanText(g.name)).filter(Boolean),
      medium: 'anime',
      ageRating: Math.max(ageOf(d), certificate || 0),
    };
    info.completed = info.status === 'COMPLETED';
    if (d.backdrop_path) info.banner = posterOf(d.backdrop_path, 'w1280');
    const release = yearOf(d.release_date || d.first_air_date);
    if (release) info.releaseDate = release;
    let people = [];
    if (kind === 'movie') people = ((d.credits && d.credits.crew) || []).filter((c) => c.job === 'Director').map((c) => c.name);
    else people = (d.created_by || []).map((c) => c.name);
    people = people.filter(Boolean).filter((n, i, a) => a.indexOf(n) === i);
    if (people.length) info.author = people.join(', ');
    const cast = ((d.credits && d.credits.cast) || []).slice(0, 20).map((c) => {
      const person = { name: cleanText(c.name) };
      if (c.profile_path) person.image = posterOf(c.profile_path, 'w185');
      if (c.character) person.role = cleanText(c.character);
      return person;
    }).filter((p) => p.name);
    if (cast.length) info.cast = cast;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const { kind, tmdb } = parseId(mangaId);
    if (kind === 'movie') return [{ id: 'movie', chapterId: 'movie', name: 'Full movie', number: 1 }];
    const d = await this.details('tv', tmdb);
    const seasons = (d.seasons || []).filter((s) => s.season_number > 0).map((s) => s.season_number);
    if (!seasons.length) throw new Error('moanatv has no episodes for this show yet');
    const now = Date.now();
    const rows = [];
    for (let i = 0; i < seasons.length; i += 3) {
      const group = seasons.slice(i, i + 3);
      const loaded = await Promise.all(group.map((n) => this.tmdb(`/tv/${tmdb}/season/${n}`).then((s) => ({ n, s }))));
      loaded.forEach(({ n, s }) => {
        (s.episodes || []).forEach((e) => {
          const air = e.air_date ? Date.parse(e.air_date + 'T00:00:00Z') : NaN;
          if (Number.isFinite(air) && air > now + 86400000) return;
          const num = Number(e.episode_number);
          if (!Number.isFinite(num)) return;
          rows.push({ season: n, number: num, name: cleanText(e.name), time: Number.isFinite(air) ? air : undefined, still: e.still_path, runtime: e.runtime, summary: cleanText(e.overview) });
        });
      });
    }
    if (!rows.length) throw new Error('moanatv has no aired episodes for this show yet');
    rows.sort((x, y) => y.season - x.season || y.number - x.number);
    const many = new Set(rows.map((r) => r.season)).size > 1;
    return rows.map((r) => {
      const id = `s${r.season}e${r.number}`;
      const out = { id, chapterId: id, name: r.name ? `Episode ${r.number}: ${r.name}` : `Episode ${r.number}`, number: r.number };
      if (r.time !== undefined && r.time > 1e11) out.time = r.time;
      if (r.name) out.title = r.name;
      if (r.still) out.thumbnail = posterOf(r.still, 'w300');
      if (r.runtime > 0) out.duration = r.runtime * 60;
      if (r.summary) out.summary = r.summary;
      if (many) {
        out.season = String(r.season);
        out.seasonName = `Season ${r.season}`;
      }
      return out;
    });
  }

  async getVideos(mangaId, chapterId) {
    const { kind, tmdb } = parseId(mangaId);
    const d = await this.details(kind, tmdb);
    const query = [`t=${kind}`, `i=${tmdb}`];
    if (kind === 'tv') {
      const ep = /^s(\d+)e(\d+)$/.exec(String(chapterId || ''));
      if (!ep) throw new Error('moanatv: unknown episode id ' + chapterId);
      query.push(`se=${Number(ep[1])}`, `ep=${Number(ep[2])}`);
    }
    query.push(`ti=${encodeURIComponent(cleanText(d.title || d.name))}`);
    const plan = await this.api(`${API}/v/l?${query.join('&')}`);
    const ids = (Array.isArray(plan.order) && plan.order.length ? plan.order : Object.keys(plan.servers || {})).filter((id) => plan.servers && plan.servers[id] && SKIP_SERVERS.indexOf(id) < 0);
    if (!ids.length) throw new Error('moanatv lists no server for this title');

    const videos = [];
    const problems = [];
    await new Promise((resolve) => {
      let pending = ids.length;
      let timer = null;
      let quick = false;
      const finish = () => {
        pending -= 1;
        if (pending === 0) {
          if (timer) clearTimeout(timer);
          resolve();
        }
      };
      ids.forEach((id) => {
        this.server(id, plan.servers[id]).then(
          (list) => {
            list.forEach((video) => videos.push({ order: ids.indexOf(id), video }));
            if (list.length) {
              if (!timer) timer = setTimeout(resolve, GRACE_MS);
              if (videos.length >= 3 && !quick) {
                quick = true;
                clearTimeout(timer);
                timer = setTimeout(resolve, QUICK_MS);
              }
            }
            finish();
          },
          (error) => {
            problems.push(error);
            finish();
          }
        );
      });
    });
    if (!videos.length) {
      const challenged = problems.find((e) => e && e.kind === 'challenge');
      if (challenged) throw challenged;
      const limited = problems.find((e) => e && e.limited);
      if (limited) throw new Error(`moanatv: ${limited.message}`);
      const messages = problems.map((e) => (e && e.message ? e.message : String(e))).filter((m, i, a) => a.indexOf(m) === i);
      throw new Error(`moanatv has no stream for this title yet (${messages.slice(0, 3).join('; ') || 'no server answered'})`);
    }
    videos.sort((a, b) => Number(b.video.english) - Number(a.video.english) || a.order - b.order);
    return videos.map((v) => {
      const out = Object.assign({}, v.video);
      delete out.english;
      return out;
    });
  }

  async server(id, blob) {
    let answer = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      answer = await this.resolve(`${API}/v/${blob}?pre=1${attempt ? '&r=1' : ''}`);
      if (answer.status < 500) break;
    }
    const data = answer.data;
    if (answer.status !== 200 || !data || !Array.isArray(data.sources) || !data.sources.length) {
      throw new Error(`${id}: ${answer.status === 404 ? 'no stream for this title' : answer.status === 410 ? 'the answer expired' : answer.status >= 500 ? 'the server failed' : `HTTP ${answer.status}`}`);
    }
    const subtitles = subtitleList(data.subtitles);
    const out = [];
    for (const s of data.sources) {
      if (!s || !/^https:\/\//.test(s.url || '') || SKIP_FAMILIES.test(s.url)) continue;
      const family = familyOf(s.url);
      let entry;
      if (family === 'KaEmbed') entry = await this.kaembed(s.url, subtitles);
      else entry = this.entry(family, s, subtitles, data);
      if (entry && family === 'Anigato' && !(await this.playlistWorks(entry.url, entry.headers))) continue;
      if (entry) out.push(entry);
    }
    if (!out.length) throw new Error(`${id}: no stream this file can read`);
    return out;
  }

  entry(family, s, subtitles, data) {
    const hls = (s.type || 'hls') !== 'mp4';
    const parts = [family];
    parts.push(hls ? 'Auto' : cleanText(s.quality) || 'MP4');
    let english = false;
    const dub = /\/dub\//.test(s.url);
    if (family === 'Cookiebakers') {
      parts.push('English audio', 'Softsub: English [CC]');
      english = true;
    } else if (family === 'Anigato') {
      parts.push(dub ? 'English dub' : 'Sub');
      if (/\/m3\//.test(s.url)) parts.push('Mirror 2');
      const soft = softsubLabel(subtitles.map((x) => x.label));
      if (soft && !dub) parts.push(soft);
      english = dub;
    } else {
      const soft = softsubLabel(subtitles.map((x) => x.label));
      if (soft) parts.push(soft);
    }
    const video = { url: s.url, quality: parts.join(', '), type: hls ? 'hls' : 'mp4', server: family };
    if (family === 'Anigato') video.headers = SITE_HEADERS;
    if (subtitles.length) video.subtitles = subtitles;
    const skip = data && data.skip;
    if (skip && skip.intro && Number(skip.intro.end) > Number(skip.intro.start)) video.intro = { start: Math.round(skip.intro.start * 1000), end: Math.round(skip.intro.end * 1000) };
    if (skip && skip.outro && Number(skip.outro.end) > Number(skip.outro.start)) video.outro = { start: Math.round(skip.outro.start * 1000), end: Math.round(skip.outro.end * 1000) };
    video.english = english;
    return video;
  }

  async kaembed(url, subtitles) {
    if (!/^https:\/\/kaembed\.net\/embed-[a-z0-9]+\.html/.test(url)) return null;
    const html = await this.text(url);
    const master = (/https:\/\/[A-Za-z0-9.\-]+\/hls2\/[A-Za-z0-9_,\-\/.]+\.urlset\/master\.m3u8[^'"\s<]*/.exec(html) || /https:\/\/[A-Za-z0-9.\-]+\/[A-Za-z0-9_,\-\/.]+\/master\.m3u8[^'"\s<]*/.exec(html) || [])[0];
    if (!master) throw new Error('KaEmbed: the player page holds no stream');
    const parts = ['KaEmbed', 'Auto'];
    const soft = softsubLabel(subtitles.map((x) => x.label));
    if (soft) parts.push(soft);
    const video = { url: master.replace(/&amp;/g, '&'), quality: parts.join(', '), type: 'hls', server: 'KaEmbed', english: false };
    if (subtitles.length) video.subtitles = subtitles;
    return video;
  }

  async details(kind, tmdb) {
    const key = `${kind}:${tmdb}`;
    if (this.meta.has(key)) return this.meta.get(key);
    const extra = kind === 'movie' ? 'credits,external_ids,release_dates' : 'credits,external_ids,content_ratings';
    const d = await this.tmdb(`/${kind}/${tmdb}`, { append_to_response: extra });
    if (!d || (!d.title && !d.name)) throw new Error('moanatv: title not found');
    this.meta.set(key, d);
    return d;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async send(request) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await this.requests.schedule(App.createRequest(request));
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        last = e;
      }
    }
    throw last;
  }

  async tmdb(path, params) {
    const query = [`path=${path}`, 'language=en-US'];
    Object.keys(params || {}).forEach((k) => query.push(`${k}=${encodeURIComponent(params[k])}`));
    return this.json(`${API}/tmdb?${query.join('&')}`);
  }

  async api(url) {
    return this.json(url, SITE_HEADERS);
  }

  async resolve(url) {
    const response = await this.send({ url, method: 'GET', headers: Object.assign({ Accept: 'application/json' }, SITE_HEADERS) });
    let data = null;
    try {
      data = JSON.parse(String(response.data || ''));
    } catch (e) {
      data = null;
    }
    if (response.status === 429) {
      const error = new Error('the site allows 200 calls a minute and that is used up, try again in a minute');
      error.limited = true;
      throw error;
    }
    return { status: response.status, data };
  }

  async json(url, extraHeaders) {
    const response = await this.send({ url, method: 'GET', headers: Object.assign({ Accept: 'application/json' }, extraHeaders || {}) });
    const raw = String(response.data || '');
    let data = null;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      data = null;
    }
    if (response.status === 429) {
      const error = new Error('moanatv: the site allows 200 calls a minute and that is used up, try again in a minute');
      error.limited = true;
      throw error;
    }
    if (response.status === 404) throw new Error('moanatv: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) {
      const message = data && typeof data.error === 'string' ? data.error : '';
      throw new Error(`moanatv: HTTP ${response.status}${message ? ' ' + message : ''}`);
    }
    if (data === null) throw new Error('moanatv: the API answered something that is not JSON');
    return data;
  }

  async playlistWorks(url, headers) {
    try {
      const master = await this.text(url, headers);
      const variant = (master.split('\n').map((l) => l.trim()).filter((l) => l && l.charAt(0) !== '#')[0]) || '';
      if (!variant) return /#EXTINF/.test(master);
      const base = url.replace(/[?#].*$/, '').replace(/[^\/]*$/, '');
      const target = /^https?:/i.test(variant) ? variant : variant.charAt(0) === '/' ? url.replace(/^(https?:\/\/[^\/]+).*$/, '$1') + variant : base + variant;
      return /#EXTINF/.test(await this.text(target, headers));
    } catch (e) {
      if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
      return false;
    }
  }

  async text(url, extraHeaders) {
    const response = await this.send({ url, method: 'GET', headers: Object.assign({ Accept: 'text/html,*/*' }, extraHeaders || {}) });
    if (response.status < 200 || response.status >= 300) throw new Error(`moanatv: HTTP ${response.status}`);
    return String(response.data || '');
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
