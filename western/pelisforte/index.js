const SITE = 'https://www2.pelisforte.se';

const BROWSER = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Accept-Language': 'es' };

const GENRES = [
  ['accion-p01', 'Acción'], ['animacion-p04', 'Animación'], ['aventura', 'Aventura'], ['belica', 'Bélicas'],
  ['ciencia-ficcion', 'Ciencia Ficción'], ['comedia', 'Comedia'], ['crimen', 'Crimen'], ['documental', 'Documentales'],
  ['drama', 'Drama'], ['familia-p01', 'Familia'], ['fantasia-p01', 'Fantasía'], ['historia', 'Historia'],
  ['horror', 'Horror'], ['misterio', 'Misterio'], ['musica', 'Música'], ['navidad', 'Navidad'],
  ['pelicula-de-tv', 'Película de TV'], ['romance', 'Romance'], ['suspense', 'Suspenso'], ['terror-p01', 'Terror'],
  ['western', 'Western'],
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

function idOf(href) {
  const match = /\/(pelicula|serie)\/([^/?#]+)/.exec(href || '');
  return match ? `${match[1]}-${match[2]}` : null;
}

function pageOf(mangaId) {
  const [, kind, slug] = /^(pelicula|serie)-(.+)$/.exec(mangaId) || [];
  if (!kind) throw new Error(`PelisForte: unknown title id ${mangaId}`);
  return { kind, url: `${SITE}/${kind}/${encodeURIComponent(slug)}` };
}

function coverOf($img) {
  const src = $img.attr('src') || $img.attr('data-src') || '';
  return src ? src.replace(/-\d+x\d+(?=\.\w+$)/, '') : undefined;
}

function audioLabel(text) {
  if (/castellano/i.test(text)) return 'Castellano (Dub)';
  if (/subtitulad/i.test(text)) return 'Subtitulado (Sub)';
  return 'Latino (Dub)';
}

function episodesFrom($) {
  return $('article.episodes')
    .map((i, el) => {
      const href = $(el).find('a.lnk-blk').attr('href') || '';
      const slug = (/\/episodio\/([^/?#]+)/.exec(href) || [])[1];
      const numText = $(el).find('.num-epi').text().trim();
      const [, s, e] = /^(\d+)x(\d+)$/.exec(numText) || [];
      if (!slug || !e) return null;
      const season = Number(s);
      const number = Number(e);
      return {
        id: slug,
        chapterId: slug,
        name: `Episodio ${number}`,
        number,
        season,
        seasonName: `Temporada ${season}`,
      };
    })
    .get()
    .filter(Boolean);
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
    const suffix = page > 1 ? `/page/${page}` : '';
    let url = `${SITE}/${request && request.feed === 'series' ? 'series-1746289646' : 'todas-las-peliculas'}${suffix}`;
    if (tags.length) url = `${SITE}/peliculas/${encodeURIComponent(tags[0].id)}${suffix}`;
    if (query) url = `${SITE}/page/${page}?s=${encodeURIComponent(query)}`;
    const $ = cheerio.load(await this.get(url));
    const results = $('#movies-a article.post')
      .map((i, el) => {
        const mangaId = idOf($(el).find('a.lnk-blk').attr('href'));
        const title = $(el).find('.entry-title').text().trim();
        if (!mangaId || !title) return null;
        return {
          mangaId,
          title,
          image: coverOf($(el).find('.post-thumbnail img').first()),
          medium: 'anime',
        };
      })
      .get()
      .filter(Boolean);
    const hasNext = $('.pagination .nav-links .current').nextAll('a.page-link').length > 0;
    return { results, metadata: results.length && hasNext ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const { url } = pageOf(mangaId);
    const $ = cheerio.load(await this.get(url));
    let author;
    let artist;
    $('.cast-lst li').each((i, el) => {
      const label = $(el).find('span').first().text();
      const names = $(el).find('p a').map((j, a) => $(a).text().trim()).get().filter(Boolean).slice(0, 5).join(', ');
      if (/director/i.test(label) && names) author = names;
      if (/actores/i.test(label) && names) artist = names;
    });
    const desc = $('.alg-cr .description p')
      .map((i, el) => $(el).text().trim())
      .get()
      .filter((text) => text && !/también conocida por los títulos/i.test(text))
      .join('\n\n');
    return {
      mangaInfo: {
        title: $('.alg-cr .entry-header .entry-title').first().text().trim() || mangaId,
        image: coverOf($('.alg-cr .post-thumbnail img').first()),
        desc: desc || $('.alg-cr .description').first().text().trim(),
        author,
        artist,
        status: 'UNKNOWN',
        tags: $('.genres a').map((i, el) => $(el).text().trim()).get().filter(Boolean),
        webURL: url,
        medium: 'anime',
      },
    };
  }

  async getChapters(mangaId) {
    const { kind, url } = pageOf(mangaId);
    if (kind === 'pelicula') return [{ id: 'pelicula', chapterId: 'pelicula', name: 'Película', number: 1 }];
    const html = await this.get(url);
    const $ = cheerio.load(html);
    const currentSeason = $('.choose-season .n_s').first().text().trim();
    const nonce = (/"content_nonce"\s*:\s*"([^"]+)"/.exec(html) || [])[1];
    const otherSeasons = $('.sel-temp a[data-post][data-season]')
      .map((i, el) => ({ post: $(el).attr('data-post'), season: $(el).attr('data-season') }))
      .get()
      .filter((item) => item.post && item.season && item.season !== currentSeason);
    const extraLists = nonce
      ? await Promise.all(
        otherSeasons.map((item) => this.post(`${SITE}/wp-admin/admin-ajax.php`, `action=action_select_season&nonce=${encodeURIComponent(nonce)}&season=${encodeURIComponent(item.season)}&post=${encodeURIComponent(item.post)}`)
          .then((frag) => episodesFrom(cheerio.load(frag)))
          .catch(() => []))
      )
      : [];
    const all = episodesFrom($).concat(...extraLists);
    const unique = new Map(all.map((ep) => [ep.id, ep]));
    return Array.from(unique.values()).sort((a, b) => b.season - a.season || b.number - a.number);
  }

  async getVideos(mangaId, chapterId) {
    const { kind, url } = pageOf(mangaId);
    const pageUrl = kind === 'pelicula' ? url : `${SITE}/episodio/${encodeURIComponent(chapterId)}`;
    const $ = cheerio.load(await this.get(pageUrl));
    const options = $('aside.video-player div.video[id]')
      .map((i, el) => {
        const id = $(el).attr('id');
        const iframe = $(el).find('iframe').first();
        const src = iframe.attr('data-src') || iframe.attr('src') || '';
        const key = src.split('/?h=')[1];
        const info = $(`a[href="#${id}"] .server`).text().replace(/\s+/g, ' ').trim();
        const serverName = (info.split('-')[0] || 'Server').trim();
        if (!key) return null;
        return {
          key,
          src,
          server: serverName,
          quality: `${serverName} ${audioLabel(info)}`,
          skipDirect: /^(byse|dood)/i.test(serverName),
        };
      })
      .get()
      .filter(Boolean);
    if (!options.length) throw new Error('PelisForte: no streaming servers found for this title');
    const directOptions = options.filter((o) => !o.skipDirect);
    const found = await Promise.all(directOptions.map((opt) => this.extract(opt).catch(() => null)));
    const videos = found.filter((video) => video && /^https?:\/\//.test(video.url));
    if (videos.length) return videos;
    const embeds = options
      .filter((o) => /^https?:\/\//.test(o.src))
      .map((o) => ({ url: o.src, type: 'embed', quality: o.quality, server: o.server }));
    if (embeds.length) return embeds;
    throw new Error(`PelisForte: none of the ${options.length} servers gave a playable video`);
  }

  async extract(option) {
    let html = await this.get(`https://mp4.nu/r.php?h=${option.key}`, option.src);
    const redirect = /window\.location\.href\s*=\s*'([^']+)'/.exec(html);
    const targetUrl = redirect ? redirect[1] : '';
    if (targetUrl && /vidara|vabiou/i.test(targetUrl)) {
      const host = ((/^https?:\/\/([^/]+)/.exec(targetUrl) || [])[1] || '').toLowerCase();
      const fc = /\/(?:e|v|d)\/([A-Za-z0-9_-]+)/.exec(targetUrl);
      if (host && fc) {
        const res = await this.requests.schedule(
          App.createRequest({
            url: `https://${host}/api/stream`,
            method: 'POST',
            body: JSON.stringify({ filecode: fc[1], device: 'desktop' }),
            headers: { ...BROWSER, 'Content-Type': 'application/json', Origin: `https://${host}`, Referer: targetUrl },
          })
        );
        const parsed = JSON.parse(String(res.data || '{}'));
        if (parsed && /^https?:\/\//.test(parsed.streaming_url)) {
          return { url: parsed.streaming_url, quality: option.quality, server: 'Vidara', headers: { ...BROWSER, Referer: `https://${host}/` } };
        }
      }
    }
    if (redirect) html = await this.get(redirect[1], option.src);
    const voeJson = /<script type="application\/json">([\s\S]*?)<\/script>/.exec(html);
    if (voeJson && /voe/i.test(option.server)) {
      return { url: voeSource(JSON.parse(voeJson[1])[0]), quality: option.quality, server: 'VOE', headers: BROWSER };
    }
    const tape = streamtapeAddress(html);
    if (tape) {
      return { url: tape, type: 'mp4', quality: option.quality, server: 'StreamTape', headers: BROWSER };
    }
    const code = unpack(html) || html;
    const file = /"hls4"\s*:\s*"(https?:[^"]+)"/.exec(code)
      || /file\s*:\s*["'](https?:[^"']+\.(?:m3u8|mp4)[^"']*)["']/.exec(code)
      || /"hls2"\s*:\s*"(https?:[^"]+)"/.exec(code)
      || /"hls3"\s*:\s*"(https?:[^"]+)"/.exec(code)
      || /sources\s*:\s*\[\s*(?:\{\s*file\s*:\s*)?"(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/.exec(code);
    if (!file) return null;
    const host = (/^https?:\/\/([^/]+)/.exec(file[1]) || [])[1] || '';
    const rootDomain = host.split('.').slice(-2).join('.');
    return {
      url: file[1].replace(/\\\//g, '/'),
      quality: option.quality,
      headers: { ...BROWSER, Referer: rootDomain ? `https://${rootDomain}/` : `${SITE}/` },
    };
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async get(url, referer = `${SITE}/`) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html', Referer: referer, ...BROWSER } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`PelisForte: HTTP ${response.status} from ${url}`);
    return String(response.data);
  }

  async post(url, body) {
    const headers = { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'XMLHttpRequest', Referer: `${SITE}/`, ...BROWSER };
    const response = await this.requests.schedule(App.createRequest({ url, method: 'POST', headers, body }));
    if (response.status < 200 || response.status >= 300) throw new Error(`PelisForte: HTTP ${response.status} from ${url}`);
    return String(response.data);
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
