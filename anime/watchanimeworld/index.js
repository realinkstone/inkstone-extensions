const SITE = 'https://watchanimeworld.one';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const FEEDS = [
  { id: 'series', name: 'Series', path: '/series/' },
  { id: 'movies', name: 'Movies', path: '/movies/' },
  { id: 'hindi', name: 'Hindi Dubbed', path: '/category/language/hindi/' },
  { id: 'tamil', name: 'Tamil Dubbed', path: '/category/language/tamil/' },
  { id: 'telugu', name: 'Telugu Dubbed', path: '/category/language/telugu/' },
  { id: 'english', name: 'English Dubbed', path: '/category/language/english/' },
  { id: 'ongoing', name: 'Ongoing', path: '/category/status/ongoing/' },
  { id: 'anime', name: 'Anime', path: '/category/anime/' },
  { id: 'cartoons', name: 'Cartoons', path: '/category/cartoon/' },
];

const GENRES = [
  ['action', 'Action'], ['fantasy', 'Fantasy'], ['adventure', 'Adventure'], ['comedy', 'Comedy'], ['sci-fi', 'Sci-Fi'], ['drama', 'Drama'], ['shounen', 'Shounen'], ['romance', 'Romance'],
  ['family', 'Family'], ['kids', 'Kids'], ['school', 'School'], ['slice-of-life', 'Slice of Life'], ['supernatural', 'Supernatural'], ['isekai', 'Isekai'], ['mystery', 'Mystery'],
  ['reincarnation', 'Reincarnation'], ['super-power', 'Super Power'], ['historical', 'Historical'], ['psychological', 'Psychological'], ['sports', 'Sports'], ['horror-genre', 'Horror'],
  ['mecha', 'Mecha'], ['suspense', 'Suspense'], ['thriller', 'Thriller'], ['martial-arts', 'Martial Arts'], ['military', 'Military'], ['gore', 'Gore'], ['ecchi', 'Ecchi'],
  ['musical', 'Musical'], ['video-game', 'Video Game'], ['superhero', 'Superhero'], ['time-travel', 'Time Travel'], ['sitcom', 'Sitcom'], ['urban', 'Urban'], ['medical', 'Medical'],
  ['parody', 'Parody'],
];

const DUBS = { hindi: 'Hindi', tamil: 'Tamil', telugu: 'Telugu', english: 'English', kannada: 'Kannada', malayalam: 'Malayalam', bengali: 'Bengali', marathi: 'Marathi' };

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function imageUrl(src) {
  const s = clean(src);
  if (!s) return '';
  return s.indexOf('//') === 0 ? `https:${s}` : s;
}

function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const SUBTITLE_LANGUAGES = {
  english: 'en', hindi: 'hi', telugu: 'te', tamil: 'ta', kannada: 'kn', malayalam: 'ml', bengali: 'bn', marathi: 'mr', urdu: 'ur', japanese: 'ja', korean: 'ko',
  spanish: 'es', portuguese: 'pt', french: 'fr', german: 'de', italian: 'it', russian: 'ru', arabic: 'ar', indonesian: 'id', thai: 'th', vietnamese: 'vi', chinese: 'zh',
};

function parseId(mangaId) {
  const m = /^(series|movies)~([a-z0-9][a-z0-9-]*)$/.exec(String(mangaId || ''));
  if (!m) throw new Error('Watch Anime World: unknown title id ' + mangaId);
  return { kind: m[1], slug: m[2] };
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 4 } });
    this.pages = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map(([id, label]) => ({ id, label }));
  }

  async send(url, options) {
    const o = options || {};
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.requests.schedule(
          App.createRequest({ url, method: o.method || 'GET', headers: Object.assign({ 'User-Agent': UA, Accept: o.accept || 'text/html,application/xhtml+xml' }, o.headers || {}), body: o.body })
        );
        if (response.status !== 429 && (response.status < 502 || response.status > 504)) return response;
        last = response;
      } catch (e) {
        if (attempt === 1) throw e;
      }
      await pause(700);
    }
    return last;
  }

  async text(url, options) {
    const response = await this.send(url, options);
    if (response.status === 404) throw new Error('Watch Anime World: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`Watch Anime World: HTTP ${response.status}`);
    const body = String(response.data || '');
    if (/<title>\s*Just a moment/i.test(body)) throw new Error('Watch Anime World answered a Cloudflare check; open the site in the web view and try again');
    return body;
  }

  async page(url) {
    const hit = this.pages.get(url);
    if (hit && Date.now() - hit.at < 60000) return hit.html;
    const html = await this.text(url);
    this.pages.set(url, { at: Date.now(), html });
    if (this.pages.size > 24) this.pages.delete(this.pages.keys().next().value);
    return html;
  }

  async ongoing() {
    if (this.ongoingSet && Date.now() - this.ongoingAt < 600000) return this.ongoingSet;
    const set = new Set();
    try {
      for (let page = 1; page <= 8; page++) {
        const html = await this.text(`${SITE}/category/status/ongoing/${page > 1 ? `page/${page}/` : ''}`);
        for (const card of this.cards(cheerio.load(html))) set.add(card.mangaId);
        if (html.indexOf(`/page/${page + 1}/`) < 0) break;
      }
    } catch (e) {
      if (!set.size) return set;
    }
    this.ongoingSet = set;
    this.ongoingAt = Date.now();
    return set;
  }

  cards($) {
    const results = [];
    const seen = new Set();
    $('li[id^="post-"]').each((i, li) => {
      const node = $(li);
      const href = node.find('a.lnk-blk').first().attr('href') || '';
      const m = /\/(series|movies)\/([a-z0-9][a-z0-9-]*)\/?$/.exec(href);
      if (!m) return;
      const title = clean(node.find('.entry-title').first().text());
      const mangaId = `${m[1]}~${m[2]}`;
      if (!title || seen.has(mangaId)) return;
      seen.add(mangaId);
      const classes = (node.attr('class') || '').split(/\s+/);
      const dubs = classes.filter((c) => c.indexOf('category-') === 0 && DUBS[c.slice(9)]).map((c) => DUBS[c.slice(9)]);
      const card = { mangaId, title, image: imageUrl(node.find('img').first().attr('src') || node.find('img').first().attr('data-src')).replace('/t/p/w500/', '/t/p/w342/'), medium: 'anime' };
      card.summary = [m[1] === 'movies' ? 'Movie' : 'Series'].concat(dubs.slice(0, 3)).join(', ');
      if (classes.indexOf('category-ecchi') >= 0) card.ageRating = 16;
      results.push(card);
    });
    return results;
  }

  async getSearchResults(request, metadata) {
    const query = clean(request && request.title);
    const page = (metadata && metadata.page) || 1;
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const tag = included.length ? String(included[0].id || included[0]) : '';
    const feed = FEEDS.find((f) => f.id === ((request && request.feed) || FEEDS[0].id)) || FEEDS[0];
    let url;
    if (query) url = page > 1 ? `${SITE}/page/${page}/?s=${encodeURIComponent(query)}` : `${SITE}/?s=${encodeURIComponent(query)}`;
    else if (tag) {
      if (!GENRES.some((g) => g[0] === tag)) return { results: [], metadata: undefined };
      url = `${SITE}/category/genre/${tag}/${page > 1 ? `page/${page}/` : ''}`;
    } else url = `${SITE}${feed.path}${page > 1 ? `page/${page}/` : ''}`;
    let html;
    try {
      html = await this.text(url);
    } catch (e) {
      if (/HTTP 404|not found/i.test(String(e.message))) return { results: [], metadata: undefined };
      throw e;
    }
    const results = this.cards(cheerio.load(html));
    return { results, metadata: results.length && html.indexOf(`/page/${page + 1}/`) >= 0 ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const { kind, slug } = parseId(mangaId);
    const html = await this.page(`${SITE}/${kind}/${slug}/`);
    const $ = cheerio.load(html);
    const title = clean($('h1.entry-title').first().text());
    if (!title) throw new Error('Watch Anime World: title not found');
    const poster = (/image\.tmdb\.org\/t\/p\/w185\/([^"'\s]+)/.exec(html) || [])[1];
    const genres = $('p.genres a').map((i, a) => clean($(a).text())).get().filter(Boolean);
    const languages = $('ul.cast-lst li')
      .filter((i, li) => /^Languages/i.test(clean($(li).find('span').first().text())))
      .find('a')
      .map((i, a) => clean($(a).text()))
      .get()
      .filter(Boolean);
    const info = {
      title,
      image: poster ? `https://image.tmdb.org/t/p/w500/${poster}` : '',
      desc: [clean($('.description').first().text()), languages.length ? `Audio: ${languages.join(', ')}` : ''].filter(Boolean).join('\n\n') || undefined,
      status: kind === 'movies' ? 'COMPLETED' : (await this.ongoing()).has(`series~${slug}`) ? 'ONGOING' : 'UNKNOWN',
      tags: genres,
      webURL: `${SITE}/${kind}/${slug}/`,
      medium: 'anime',
    };
    info.completed = info.status === 'COMPLETED';
    if (genres.some((g) => /^ecchi$/i.test(g))) info.ageRating = 16;
    return { mangaInfo: info };
  }

  episodesOf($, season) {
    const rows = [];
    $('li').each((i, li) => {
      const node = $(li);
      const href = node.find('a.lnk-blk').first().attr('href') || '';
      const m = /\/episode\/([a-z0-9][a-z0-9-]*)\/?$/.exec(href);
      if (!m) return;
      const num = /(\d+)x(\d+)/.exec(clean(node.find('.num-epi').first().text()));
      const s = num ? Number(num[1]) : season;
      const n = num ? Number(num[2]) : NaN;
      if (!Number.isFinite(n)) return;
      const row = { id: m[1], chapterId: m[1], name: `Episode ${n}`, number: n, season: s };
      const thumb = imageUrl(node.find('img').first().attr('src') || node.find('img').first().attr('data-src'));
      if (/^https?:\/\//.test(thumb)) row.thumbnail = thumb;
      rows.push(row);
    });
    return rows;
  }

  async getChapters(mangaId) {
    const { kind, slug } = parseId(mangaId);
    const html = await this.page(`${SITE}/${kind}/${slug}/`);
    if (kind === 'movies') {
      if (!this.firePlayer(html)) throw new Error('Watch Anime World has this movie only on players of other sites, which this extension does not open');
      return [{ id: 'movie', chapterId: 'movie', name: 'Full movie', number: 1 }];
    }
    const $ = cheerio.load(html);
    const shown = Number(clean($('.n_s').first().text())) || 1;
    const menu = $('.sel-temp a[data-season]')
      .map((i, a) => ({ season: Number($(a).attr('data-season')), post: $(a).attr('data-post') }))
      .get()
      .filter((s) => Number.isFinite(s.season));
    const rows = this.episodesOf($, shown);
    for (const s of menu) {
      if (s.season === shown && rows.length) continue;
      const body = await this.text(`${SITE}/wp-admin/admin-ajax.php?action=action_select_season&season=${s.season}&post=${encodeURIComponent(s.post)}`);
      rows.push(...this.episodesOf(cheerio.load(`<ul>${body}</ul>`), s.season));
    }
    const seen = new Set();
    const unique = rows.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
    if (!unique.length) throw new Error('Watch Anime World has no episodes for this series yet');
    unique.sort((a, b) => b.season - a.season || b.number - a.number);
    const many = new Set(unique.map((r) => r.season)).size > 1;
    return unique.map((r) => {
      const out = { id: r.id, chapterId: r.chapterId, name: r.name, number: r.number };
      if (r.thumbnail) out.thumbnail = r.thumbnail;
      if (many) {
        out.season = String(r.season);
        out.seasonName = `Season ${r.season}`;
      }
      return out;
    });
  }

  firePlayer(html) {
    const $ = cheerio.load(html);
    let found = null;
    $('iframe').each((i, f) => {
      if (found) return;
      const m = /^(https?:\/\/[^/]+)\/video\/([0-9a-f]{32})/.exec($(f).attr('data-src') || $(f).attr('src') || '');
      if (m) found = { origin: m[1], hash: m[2] };
    });
    return found;
  }

  async getVideos(mangaId, chapterId) {
    const { kind, slug } = parseId(mangaId);
    const pageUrl = kind === 'movies' ? `${SITE}/movies/${slug}/` : `${SITE}/episode/${encodeURIComponent(chapterId)}/`;
    let html;
    try {
      html = await this.page(pageUrl);
    } catch (e) {
      if (/HTTP 404|not found/i.test(String(e.message))) throw new Error('Watch Anime World has no such episode');
      throw e;
    }
    const player = this.firePlayer(html);
    if (!player) throw new Error('Watch Anime World has this title only on players of other sites, which this extension does not open');
    const pageRequest = this.text(`${player.origin}/video/${player.hash}`, { headers: { Referer: `${SITE}/` } }).catch(() => '');
    const answer = await this.text(`${player.origin}/player/index.php?data=${player.hash}&do=getVideo`, {
      method: 'POST',
      accept: '*/*',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Referer: `${player.origin}/video/${player.hash}`, Origin: player.origin },
      body: `hash=${player.hash}&r=${encodeURIComponent(pageUrl)}`,
    });
    let data = null;
    try {
      data = JSON.parse(answer);
    } catch (e) {
      throw new Error('Watch Anime World: its player did not answer a stream (try again in a minute)');
    }
    const master = clean(data && (data.securedLink || (/\.m3u8/.test(String(data.videoSource || '')) ? data.videoSource : '')));
    if (!/^https?:\/\//.test(master)) throw new Error('Watch Anime World: its player gave no stream for this one');
    const headers = { Referer: `${player.origin}/`, 'User-Agent': UA };
    const text = await this.text(master, { accept: '*/*' });
    if (text.indexOf('#EXTM3U') !== 0) throw new Error('Watch Anime World: its stream is not ready yet (try again in a minute)');
    if (!(await this.playable(master, text, headers))) throw new Error('Watch Anime World: its stream host refused the first segment (HTTP 403 or no answer), so it cannot play right now');
    let top = 0;
    for (const h of text.match(/RESOLUTION=\d+x(\d+)/g) || []) top = Math.max(top, Number(h.split('x')[1]) || 0);
    const audio = [];
    for (const line of text.split('\n')) {
      if (line.indexOf('#EXT-X-MEDIA') !== 0 || !/TYPE=AUDIO/.test(line)) continue;
      const name = clean((/NAME="([^"]+)"/.exec(line) || [])[1]);
      if (name && audio.indexOf(name) < 0) audio.push(name);
    }
    const rank = (n) => (n === 'Hindi' ? 0 : n === 'Japanese' ? 9 : 5);
    audio.sort((a, b) => rank(a) - rank(b));
    const subtitles = await this.subtitleTracks(await Promise.race([pageRequest, pause(8000).then(() => '')]), headers);
    const names = [];
    for (const t of subtitles) if (names.indexOf(t.label.replace(/ \d+$/, '')) < 0) names.push(t.label.replace(/ \d+$/, ''));
    const subtitleNote = names.length ? `, Subtitles: ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}` : '';
    return [
      {
        url: master,
        quality: `${top ? `Auto up to ${top}p` : 'Auto'}${audio.length ? `, Multi-Audio: ${audio.join(', ')}` : ''}${subtitleNote}`,
        type: 'hls',
        server: 'Multi-Audio',
        subtitles,
        headers,
      },
    ];
  }

  async subtitleTracks(html, headers) {
    const found = /var playerjsSubtitle\s*=\s*"([^"]*)"/.exec(String(html || ''));
    if (!found) return [];
    const rows = [];
    const seen = new Set();
    for (const part of found[1].split(/,(?=\[)/)) {
      const m = /^\[([^\]]*)\](https?:\/\/\S+)$/.exec(part.trim());
      if (!m || seen.has(m[2])) continue;
      seen.add(m[2]);
      rows.push({ name: clean(m[1]) || 'Subtitles', url: m[2] });
    }
    const probed = await Promise.all(
      rows.slice(0, 12).map(async (row) => {
        try {
          const got = await Promise.race([this.send(row.url, { accept: '*/*', headers: Object.assign({ Range: 'bytes=0-2047' }, headers) }), pause(6000).then(() => null)]);
          if (!got || got.status < 200 || got.status >= 300) return null;
          const range = Object.keys(got.headers || {}).find((k) => k.toLowerCase() === 'content-range');
          const body = String(got.data || '');
          const total = range ? Number((/\/(\d+)\s*$/.exec(String(got.headers[range])) || [])[1]) : body.length;
          if (/^\s*<(!doctype|html)/i.test(body)) return null;
          return { total: Number.isFinite(total) && total > 0 ? total : body.length, head: body.replace(/^\uFEFF/, '') };
        } catch (e) {
          if (e && (e.kind === 'blocked' || e.kind === 'challenge')) throw e;
          return null;
        }
      })
    );
    const tracks = [];
    const languages = new Set();
    let english = 0;
    rows.slice(0, 12).forEach((row, i) => {
      const info = probed[i];
      const isEnglish = row.name.toLowerCase() === 'english';
      if (!info || info.total < (isEnglish ? 6000 : 12000)) return;
      if (isEnglish ? english >= 3 : languages.has(row.name.toLowerCase())) return;
      if (isEnglish) english++;
      else languages.add(row.name.toLowerCase());
      const format = /^WEBVTT/.test(info.head) ? 'vtt' : /^\[Script Info\]/i.test(info.head) ? 'ass' : 'srt';
      const track = { url: row.url, label: isEnglish && english > 1 ? `${row.name} ${english}` : row.name, format };
      const code = SUBTITLE_LANGUAGES[row.name.toLowerCase()];
      if (code) track.language = code;
      tracks.push(track);
    });
    return tracks;
  }

  async playable(master, text, headers) {
    const absolute = (ref, base) => {
      if (/^https?:\/\//i.test(ref)) return ref;
      const origin = (/^(https?:\/\/[^/]+)/i.exec(base) || [])[1] || '';
      if (ref.charAt(0) === '/') return origin + ref;
      return base.replace(/[?#].*$/, '').replace(/[^/]*$/, '') + ref;
    };
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const lines = text.split('\n').map((l) => l.trim());
        const at = lines.findIndex((l) => l.indexOf('#EXT-X-STREAM-INF') === 0);
        if (at < 0 || !lines[at + 1]) return false;
        const variant = absolute(lines[at + 1], master);
        const plain = await this.send(variant, { accept: '*/*', headers });
        if (plain.status < 200 || plain.status >= 300) return false;
        const seg = String(plain.data || '').split('\n').map((l) => l.trim()).find((l) => l && l.charAt(0) !== '#');
        if (!seg) return false;
        const got = await this.send(absolute(seg, variant), { accept: '*/*', headers: Object.assign({ Range: 'bytes=0-1023' }, headers) });
        return got.status >= 200 && got.status < 400;
      } catch (e) {
      }
    }
    return false;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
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
