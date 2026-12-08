const SITE = 'https://cineplus123.org';

const BROWSER = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Accept-Language': 'es' };

const GENRES = [
  ['accion', 'Acción'], ['animacion', 'Animación'], ['aventura', 'Aventura'],
  ['ciencia-ficcion', 'Ciencia Ficción'], ['comedia', 'Comedia'], ['crimen', 'Crimen'],
  ['documental', 'Documental'], ['drama', 'Drama'], ['familia', 'Familia'],
  ['fantasia', 'Fantasía'], ['historia', 'Historia'], ['misterio', 'Misterio'],
  ['musica', 'Música'], ['pelicula-de-la-television', 'Película de TV'],
  ['romance', 'Romance'], ['suspense', 'Suspenso'], ['terror', 'Terror'], ['western', 'Western'],
];

const SERVERS = ['Uqload', 'Vidara', 'VOE', 'OK.ru', 'Streamtape'];
const BYSE_HOST = /^(?:www\.)?byse[a-z0-9]{4,}\.com$/i;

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

function fullSize(url) {
  return url
    .replace(/\/([A-Za-z0-9]{25,})-\d+x\d+(\.(?:jpe?g|png|webp))(?:\.webp)?$/i, '/$1$2')
    .replace(/(image\.tmdb\.org\/t\/p\/)w\d+\//, '$1w342/');
}

function hostLabel(url) {
  const host = ((/^https?:\/\/([^/]+)/.exec(String(url)) || [])[1] || '').replace(/^www\./, '');
  const parts = host.split('.');
  const name = parts.length > 1 ? parts[parts.length - 2] : parts[0];
  const known = { ok: 'OK.ru', yourupload: 'YourUpload', mixdroop: 'MixDrop', mixdrop: 'MixDrop', voe: 'VOE', vgfplay: 'VGFPlay', mp4upload: 'Mp4Upload', streamtape: 'Streamtape', mail: 'Mail.ru' };
  if (known[name]) return known[name];
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : 'Server';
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
      { id: 'tendencias', name: 'Tendencias' },
      { id: 'peliculas', name: 'Películas' },
      { id: 'series', name: 'Series' },
    ];
  }

  async getSearchTags() {
    return GENRES.map(([id, label]) => ({ id, label }));
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    const feed = (request && request.feed) || 'tendencias';

    const tag = tags[0] && (typeof tags[0] === 'string' ? tags[0] : tags[0].id);

    let url = '';
    if (query) {
      url = `${SITE}/${page > 1 ? `page/${page}/` : ''}?s=${encodeURIComponent(query)}`;
    } else if (tag) {
      url = `${SITE}/genero/${encodeURIComponent(tag)}/${page > 1 ? `page/${page}/` : ''}`;
    } else if (feed === 'peliculas') {
      url = `${SITE}/peliculas/${page > 1 ? `page/${page}/` : ''}`;
    } else if (feed === 'series') {
      url = `${SITE}/serie-de-tv/${page > 1 ? `page/${page}/` : ''}`;
    } else {
      url = `${SITE}/tendencias/${page > 1 ? `page/${page}/` : ''}`;
    }

    const html = await this.get(url);
    const $ = cheerio.load(html);
    const seen = new Set();
    const results = [];

    const selector = query ? 'div.search-page .result-item' : 'div.items article.item';
    $(selector).each((i, el) => {
      const a = $(el).find('div.title a, div.image a, .poster a, a').first();
      const href = a.attr('href') || '';
      const match = /\/(peliculas|serie-de-tv)\/([^/?#]+)/.exec(href);
      if (!match) return;
      const mangaId = `${match[1]}/${match[2]}`;
      if (seen.has(mangaId)) return;
      seen.add(mangaId);

      const title = $(el).find('div.title a, h3, h2, .title').first().text().trim() || a.text().trim();
      const img = $(el).find('img').attr('data-src') || $(el).find('img').attr('src') || '';
      const image = fullSize(img && img.startsWith('//') ? `https:${img}` : img);
      if (title && image && !image.startsWith('data:')) {
        results.push({ mangaId, title, image });
      }
    });

    const hasNext = Boolean($('a.next, .pagination a:contains("»"), .pagination a:contains("Sig")').length);
    return { results, metadata: hasNext ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const html = await this.get(`${SITE}/${mangaId}/`);
    const $ = cheerio.load(html);
    const title = $('h1').first().text().trim();
    const desc = $('div.wp-content p, div.desc p')
      .filter((i, el) => !$(el).find('strong').length)
      .first()
      .text()
      .trim() || undefined;
    const genres = $('div.sgeneros a, span.genres a')
      .map((i, el) => $(el).text().trim())
      .get()
      .filter((g) => g && !/(bajalogratis|torrent|pelis|repelis|xdede)/i.test(g));

    return {
      mangaInfo: {
        title,
        desc,
        genres: genres.length ? genres : undefined,
        status: mangaId.startsWith('peliculas/') ? 'COMPLETED' : 'ONGOING',
      },
    };
  }

  async getChapters(mangaId) {
    if (mangaId.startsWith('peliculas/')) {
      return [{ id: `${mangaId}/single`, name: 'Película', number: 1 }];
    }
    const html = await this.get(`${SITE}/${mangaId}/`);
    const $ = cheerio.load(html);
    const chapters = [];
    $('#seasons .episodios li').each((i, el) => {
      const a = $(el).find('.numerando a, .episodiotitle a, a').first();
      const href = a.attr('href') || '';
      const match = /\/capitulo\/([^/?#]+)/.exec(href);
      if (!match) return;
      const chapterId = `capitulo/${match[1]}`;
      const title = $(el).find('.episodiotitle a').text().trim().replace(/^Episodio\s*\d+\s*[-–:]?\s*/i, '');
      const numMatch = /(\d+)\s*-\s*(\d+)/.exec($(el).find('.numerando').text().trim());
      if (!numMatch) {
        chapters.push({ id: chapterId, name: title || `Episodio ${i + 1}`, number: i + 1 });
        return;
      }
      const season = +numMatch[1];
      const number = +numMatch[2];
      chapters.push({
        id: chapterId,
        name: title ? `Episodio ${number}: ${title}` : `Episodio ${number}`,
        number,
        season: String(season),
        seasonName: season === 0 ? 'Especiales' : `Temporada ${season}`,
      });
    });
    return chapters;
  }

  async getVideos(mangaId, chapterId) {
    const pageUrl = chapterId.endsWith('/single')
      ? `${SITE}/${mangaId}/`
      : `${SITE}/${chapterId}/`;

    const html = await this.get(pageUrl);
    const $ = cheerio.load(html);
    const options = $('li.dooplay_player_option, li[id^="player-option-"]').map((i, el) => {
      return {
        post: $(el).attr('data-post'),
        nume: $(el).attr('data-nume'),
        type: $(el).attr('data-type'),
        title: $(el).find('.title').text().trim() || `Servidor ${i + 1}`,
      };
    }).get();

    const embeds = await Promise.all(options.map(async (opt) => {
      try {
        const body = `action=doo_player_ajax&post=${encodeURIComponent(opt.post)}&nume=${encodeURIComponent(opt.nume)}&type=${encodeURIComponent(opt.type)}`;
        const jsonText = await this.post(`${SITE}/wp-admin/admin-ajax.php`, body, {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest',
          Referer: pageUrl,
        });
        const json = JSON.parse(jsonText);
        let embed = json.embed_url || '';
        const iframe = /src=["']([^"']+)["']/.exec(embed);
        if (iframe) embed = iframe[1];
        return embed ? { url: embed, title: opt.title } : null;
      } catch (err) {
        return null;
      }
    }));

    const validEmbeds = embeds.filter(Boolean);
    const gone = new Set();
    const found = await Promise.all(
      validEmbeds.map((e) =>
        this.extract(e.url, e.title).catch((err) => {
          if (err && err.gone) gone.add(e.url);
          return null;
        })
      )
    );
    const videos = found
      .filter((v) => v && /^https?:\/\//.test(v.url))
      .sort((a, b) => SERVERS.indexOf(a.server) - SERVERS.indexOf(b.server))
      .map((v) => ({ ...v, headers: { ...v.headers, ...BROWSER } }));

    const seen = new Set();
    const pageOf = (url) => String(url).replace(/^\/\//, 'https://').replace(/^http:/, 'https:');
    const NEVER_PLAYS = /(^|\.)(netu\.ac|netu\.tv|hqq\.to|hqq\.tv|waaw\.tv|sbface\.com|cvid\.lat)$/i;
    const embedEntries = validEmbeds
      .filter((e, i) => !gone.has(e.url) && !(found[i] && /^https?:\/\//.test(found[i].url)) && /^https?:\/\//.test(pageOf(e.url)) && !NEVER_PLAYS.test((/^https?:\/\/([^/]+)/.exec(pageOf(e.url)) || [])[1] || '') && !seen.has(pageOf(e.url)) && seen.add(pageOf(e.url)))
      .map((e) => {
        const entry = { url: pageOf(e.url), type: 'embed', quality: e.title || hostLabel(e.url), server: hostLabel(pageOf(e.url)) };
        if (BYSE_HOST.test((/^https?:\/\/([^/:?#]+)/i.exec(entry.url) || [])[1] || '')) entry.headers = { Referer: pageUrl };
        return entry;
      });
    if (!videos.length && !embedEntries.length) throw new Error(`CinePlus123: none of the ${validEmbeds.length} servers gave a playable video`);
    return videos.concat(embedEntries);
  }

  async extract(rawUrl, title) {
    const url = rawUrl
      .replace(/^http:/, 'https:')
      .replace(/^\/\//, 'https://');
    const host = (/^https?:\/\/([^/]+)/.exec(url) || [])[1] || '';
    const origin = `https://${host}/`;

    if (/(^|\.)uqload\.\w+$/.test(host)) {
      const html = await this.get(url, { Referer: `${SITE}/` });
      if (/File is no longer available as it expired or has been deleted/i.test(html)) {
        const dead = new Error('CinePlus123: that Uqload file was deleted');
        dead.gone = true;
        throw dead;
      }
      const code = unpack(html) || html;
      const match = /sources\s*:\s*\[\s*\{\s*file\s*:\s*["']([^"']+\.m3u8[^"']*)["']/.exec(code)
        || /https?:\/\/[^"'\s]+\.m3u8[^"'\s]*/.exec(code);
      if (!match) return null;
      return { url: match[1] || match[0], server: 'Uqload', quality: `Uqload ${title}`, headers: { Referer: origin } };
    }

    if (/(^|\.)(vidara\.to|sugbaioug\.com)$/.test(host)) {
      const codeMatch = /\/e\/([^/?#]+)/.exec(url);
      if (!codeMatch) return null;
      const body = JSON.stringify({ filecode: codeMatch[1], device: 'web' });
      const resText = await this.post('https://vidara.to/api/stream', body, {
        'Content-Type': 'application/json',
        Referer: `https://vidara.to/e/${codeMatch[1]}`,
      });
      const data = JSON.parse(resText);
      if (!data || !data.streaming_url) return null;
      return { url: data.streaming_url, server: 'Vidara', quality: `Vidara ${title}`, headers: { Referer: 'https://vidara.to/' } };
    }

    if (/(^|\.)voe\.sx$/.test(host)) {
      let html = await this.get(url);
      const redirect = /window\.location\.href\s*=\s*'([^']+)'/.exec(html);
      if (redirect) html = await this.get(redirect[1]);
      const json = /<script type="application\/json">([\s\S]*?)<\/script>/.exec(html);
      return { url: voeSource(JSON.parse(json[1])[0]), server: 'VOE', quality: `VOE ${title}` };
    }

    if (/(^|\.)ok\.ru$/.test(host)) {
      const html = await this.get(url, { Referer: `${SITE}/` });
      const $ = cheerio.load(html);
      const options = JSON.parse($('[data-options]').first().attr('data-options') || '{}');
      const raw = options.flashvars && options.flashvars.metadata;
      const metadata = typeof raw === 'string' ? JSON.parse(raw) : raw;
      const stream = metadata && (metadata.hlsManifestUrl || metadata.ondemandHls);
      if (!stream) return null;
      return { url: stream, server: 'OK.ru', quality: `OK.ru ${title}`, headers: { Referer: origin } };
    }

    if (/(^|\.)(streamtape\.com|shavetape\.cash)$/.test(host)) {
      const html = await this.get(url, { Referer: `${SITE}/` });
      const part = streamtapeAddress(html);
      if (!part) return null;
      return { url: part, type: 'mp4', server: 'Streamtape', quality: `Streamtape ${title}`, headers: { Referer: origin } };
    }

    return this.extractExtra(url, title);
  }

  async extractExtra(cleanUrl, suffix = '') {
    const host = ((/^https?:\/\/([^/]+)/.exec(cleanUrl) || [])[1] || '').toLowerCase();
    if (!host) return null;
    const origin = `https://${host}/`;
    const tag = (name) => (suffix ? `${name} ${suffix}` : name);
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
      const data = JSON.parse(String(res.data || '{}'));
      return data && /^https?:\/\//.test(data.streaming_url)
        ? { url: data.streaming_url, quality: tag('Vidara'), server: 'Vidara', headers: { Referer: origin } }
        : null;
    }
    const isHlsHost = /(^|\.)(vidhide\w*\.com|filelions\.|earnvids\.|mivalyo\.|dingtezuni\.|movearnpre\.|smoothpre\.|dhtpre\.|peytonepre\.|ryderjet\.|morencius\.|minochinos\.|vibuxer\.|savefiles\.|streamwish\.|strwish\.|wishembed\.|filemoon\w*\.|filemooon\.|moonplayer\.)/.test(host);
    const isTape = /(^|\.)(streamtape\.|stp\.|stape\.|shavetape\.)/.test(host);
    const isUqload = /(^|\.)uqload\./.test(host);
    const isMp4 = /(^|\.)mp4upload\.com$/.test(host);
    const isMixDrop = /(^|\.)mi?xdrop\./.test(host);
    const isDood = /(^|\.)(dood\w*\.|ds2play\.|ds2video\.|d000\w*\.|playmogo\.)/.test(host);
    const isVidoza = /(^|\.)vidoza\./.test(host);
    const isGood = /(^|\.)goodstream\./.test(host);
    if (!(isHlsHost || isTape || isUqload || isMp4 || isMixDrop || isDood || isVidoza || isGood)) return null;
    const html = await this.get(cleanUrl);
    if (isHlsHost) {
      const code = (typeof unpack === 'function' ? unpack(html) : '') || html;
      const hls =
        /"hls4"\s*:\s*"([^"]+)"/.exec(code) ||
        /"hls2"\s*:\s*"(https?:[^"]+)"/.exec(code) ||
        /"hls3"\s*:\s*"(https?:[^"]+)"/.exec(code) ||
        /file\s*:\s*"(https?:[^"]+\.m3u8[^"]*)"/.exec(code);
      if (!hls) return null;
      const stream = hls[1].replace(/\\\//g, '/');
      const label = /filelions/.test(host) ? 'FileLions' : /filemoon|filemooon/.test(host) ? 'Filemoon' : /wish/.test(host) ? 'StreamWish' : 'VidHide';
      return { url: stream.startsWith('/') ? `https://${host}${stream}` : stream, quality: tag(label), server: label, headers: { Referer: origin } };
    }
    if (isTape) {
      const part = streamtapeAddress(html);
      return part ? { url: part, type: 'mp4', quality: tag('StreamTape'), server: 'StreamTape', headers: { Referer: origin } } : null;
    }
    if (isUqload) {
      const code = (typeof unpack === 'function' ? unpack(html) : '') || html;
      const src = /file\s*:\s*"(https?:[^"]+\.m3u8[^"]*)"/.exec(code) || /sources\s*:\s*\[\s*(?:\{\s*file\s*:\s*)?"(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/.exec(code);
      return src ? { url: src[1], quality: tag('Uqload'), server: 'Uqload', headers: { Referer: origin } } : null;
    }
    if (isMp4) {
      const src = /src\s*:\s*"([^"]+\.mp4[^"]*)"/.exec(html) || /<video[^>]*\ssrc="(https?:[^"]+\.mp4[^"]*)"/.exec(html);
      return src ? { url: src[1], quality: tag('Mp4Upload'), server: 'Mp4Upload', headers: { Referer: origin } } : null;
    }
    if (isMixDrop) {
      const code = (typeof unpack === 'function' ? unpack(html) : '') || html;
      const wurl = /MDCore\.wurl\s*=\s*"([^"]+)"/.exec(code);
      return wurl ? { url: wurl[1].replace(/^\/\//, 'https://'), quality: tag('MixDrop'), server: 'MixDrop', headers: { Referer: origin } } : null;
    }
    if (isDood) {
      const pass = /\/pass_md5\/([^']+)'/.exec(html);
      if (!pass) return null;
      const token = pass[1].split('/').pop();
      const base = String(await this.get(`${origin}pass_md5/${pass[1]}`)).trim();
      return /^https?:\/\//.test(base) ? { url: `${base}1234567890?token=${token}&expiry=${Date.now()}`, quality: tag('DoodStream'), server: 'DoodStream', headers: { Referer: origin } } : null;
    }
    if (isVidoza) {
      const src = /sourcesCode\s*:\s*\[\s*\{\s*src\s*:\s*"(https?:[^"]+\.mp4[^"]*)"/.exec(html) || /<source[^>]+src="(https?:[^"]+\.mp4[^"]*)"/.exec(html);
      return src ? { url: src[1], quality: tag('Vidoza'), server: 'Vidoza', headers: { Referer: origin } } : null;
    }
    if (isGood) {
      const src = /file\s*:\s*"(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/.exec(html);
      return src ? { url: src[1], quality: tag('GoodStream'), server: 'GoodStream', headers: { Referer: origin } } : null;
    }
    return null;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async get(url, extraHeaders = {}) {
    const response = await this.requests.schedule(
      App.createRequest({ url, method: 'GET', headers: { ...BROWSER, ...extraHeaders } })
    );
    if (response.status < 200 || response.status >= 300) throw new Error(`CinePlus123: HTTP ${response.status} from ${url}`);
    return String(response.data);
  }

  async post(url, body, extraHeaders = {}) {
    const response = await this.requests.schedule(
      App.createRequest({ url, method: 'POST', body, headers: { ...BROWSER, ...extraHeaders } })
    );
    if (response.status < 200 || response.status >= 300) throw new Error(`CinePlus123: HTTP ${response.status} from ${url}`);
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
