const SITE = 'https://animenix.com';
const MONTHS = { enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5, julio: 6, agosto: 7, septiembre: 8, setiembre: 8, octubre: 9, noviembre: 10, diciembre: 11 };
const STATUS = { 'en emisión': 'ONGOING', 'en emision': 'ONGOING', ongoing: 'ONGOING', finalizado: 'COMPLETED', completed: 'COMPLETED', 'próximamente': 'UNKNOWN' };
const ADULT = ['hentai', 'ecchi'];

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function slugOf(href) {
  const m = /^https?:\/\/animenix\.com\/([^/?#]+)\/?$/.exec(String(href || '').trim());
  return m && !/^(anime|ver|season|page|feed|wp-content)$/.test(m[1]) ? m[1] : '';
}

function dateOf(text) {
  const m = /(\d{1,2}) de ([a-záéíóú]+),? (\d{4})/i.exec(String(text || ''));
  if (!m || MONTHS[m[2].toLowerCase()] === undefined) return undefined;
  return Date.UTC(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
}

const VOE_MARKERS = ['@$', '^^', '~@', '%?', '*~', '!!', '#&'];

function unpack(source) {
  const match = /\}\s*\(\s*'([\s\S]*?)',\s*(\d+),\s*(\d+),\s*'([\s\S]*?)'\.split\('\|'\)/.exec(source || '');
  if (!match) return '';
  const radix = +match[2];
  const words = match[4].split('|');
  const digits = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const decode = (word) => word.split('').reduce((n, ch) => n * radix + digits.indexOf(ch), 0);
  return match[1].replace(/\b\w+\b/g, (word) => words[decode(word)] || word);
}

function rot13(text) {
  return text.replace(/[a-zA-Z]/g, (ch) => {
    const base = ch <= 'Z' ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + 13) % 26) + base);
  });
}

function voeSource(payload) {
  const clean = VOE_MARKERS.reduce((text, marker) => text.split(marker).join(''), rot13(payload));
  const shifted = App.base64Decode(clean).split('').map((ch) => String.fromCharCode(ch.charCodeAt(0) - 3)).join('');
  return JSON.parse(App.base64Decode(shifted.split('').reverse().join(''))).source;
}

function streamtapeAddress(html) {
  const pattern = /getElementById\('(?:no)?robotlink'\)\.innerHTML\s*=\s*(['"])([^'"]*)\1\s*\+\s*(?:''\s*\+\s*)?\(\s*(['"])([^'"]+)\3\s*\)((?:\.substring\(\d+\))+)/g;
  let tape = null;
  let found;
  while ((found = pattern.exec(html))) tape = found;
  if (!tape) return '';
  const cut = (tape[5].match(/\d+/g) || []).reduce((sum, n) => sum + Number(n), 0);
  return (tape[2] + tape[4].slice(cut)).replace(/^\/\//, 'https://');
}

const SERVER_UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

async function resolveServer(net, rawUrl, label) {
  const url = String(rawUrl || '').replace(/^\/\//, 'https://').replace(/^http:/, 'https:');
  const host = ((/^https?:\/\/([^/]+)/.exec(url) || [])[1] || '').toLowerCase();
  if (!host) return null;
  const origin = `https://${host}/`;
  const out = (stream, server, extra) => {
    const video = Object.assign({ url: stream, server, quality: label ? `${server}, ${label}` : server }, extra || {});
    video.headers = Object.assign({ 'User-Agent': SERVER_UA }, video.headers || {});
    return video;
  };
  if (/vidara|vabiou/.test(host)) {
    const fc = /\/(?:e|v|d)\/([A-Za-z0-9_-]+)/.exec(url);
    if (!fc) return null;
    const data = JSON.parse(await net.post(`https://${host}/api/stream`, JSON.stringify({ filecode: fc[1], device: 'desktop' }), { 'Content-Type': 'application/json', Origin: `https://${host}`, Referer: url, 'User-Agent': SERVER_UA }));
    return data && /^https?:\/\//.test(data.streaming_url) ? out(data.streaming_url, 'Vidara', { headers: { Referer: origin } }) : null;
  }
  if (/(^|\.)ok\.ru$/.test(host)) {
    const page = cheerio.load(await net.get(url, { 'User-Agent': SERVER_UA }));
    const raw = page('[data-options]').first().attr('data-options');
    const options = raw ? JSON.parse(raw) : null;
    const meta = options && options.flashvars && options.flashvars.metadata;
    const data = typeof meta === 'string' ? JSON.parse(meta) : meta;
    return data && data.hlsManifestUrl ? out(data.hlsManifestUrl, 'OK.ru', { headers: { 'User-Agent': SERVER_UA } }) : null;
  }
  const known = /voe|yourupload|mp4upload|vidhide|filelions|lion|earnvids|mivalyo|dingtezuni|movearnpre|smoothpre|dhtpre|peytonepre|ryderjet|morencius|minochinos|vibuxer|savefiles|streamwish|strwish|wishembed|hglink|streamhg|filemoon|filemooon|moonplayer|streamtape|stape|shavetape|uqload|mixdrop|mxdrop|dood|ds2play|ds2video|d000|playmogo|vidoza|goodstream/;
  if (!known.test(host)) return null;
  let html = await net.get(url, { Referer: origin, 'User-Agent': SERVER_UA });
  if (/voe/.test(host) || /window\.location\.href\s*=\s*'https?:\/\/[^']+\/e\//.test(html)) {
    const redirect = /window\.location\.href\s*=\s*'([^']+)'/.exec(html);
    if (redirect) html = await net.get(redirect[1], { Referer: origin, 'User-Agent': SERVER_UA });
    const json = /<script type="application\/json">([\s\S]*?)<\/script>/.exec(html);
    return json ? out(voeSource(JSON.parse(json[1])[0]), 'VOE', { headers: { Referer: origin } }) : null;
  }
  if (/yourupload/.test(host)) {
    const file = /file\s*:\s*'([^']+\.mp4[^']*)'/.exec(html) || /file\s*:\s*"([^"]+\.mp4[^"]*)"/.exec(html);
    return file ? out(file[1], 'YourUpload', { headers: { Referer: origin } }) : null;
  }
  if (/mp4upload/.test(host)) {
    const src = /src\s*:\s*"([^"]+\.mp4[^"]*)"/.exec(html) || /<video[^>]*\ssrc="(https?:[^"]+\.mp4[^"]*)"/.exec(html);
    return src ? out(src[1], 'Mp4Upload', { headers: { Referer: origin } }) : null;
  }
  if (/streamtape|stape|shavetape/.test(host)) {
    const part = streamtapeAddress(html);
    return part ? out(part, 'StreamTape', { type: 'mp4', headers: { Referer: origin } }) : null;
  }
  if (/dood|ds2play|ds2video|d000|playmogo/.test(host)) {
    const pass = /\/pass_md5\/([^']+)'/.exec(html);
    if (!pass) return null;
    const token = pass[1].split('/').pop();
    const base = String(await net.get(`${origin}pass_md5/${pass[1]}`, { Referer: origin, 'User-Agent': SERVER_UA })).trim();
    return /^https?:\/\//.test(base) ? out(`${base}1234567890?token=${token}&expiry=${Date.now()}`, 'DoodStream', { headers: { Referer: origin } }) : null;
  }
  if (/vidoza/.test(host)) {
    const src = /sourcesCode\s*:\s*\[\s*\{\s*src\s*:\s*"(https?:[^"]+\.mp4[^"]*)"/.exec(html) || /<source[^>]+src="(https?:[^"]+\.mp4[^"]*)"/.exec(html);
    return src ? out(src[1], 'Vidoza', { headers: { Referer: origin } }) : null;
  }
  const code = unpack(html) || html;
  if (/mixdrop|mxdrop/.test(host)) {
    const wurl = /MDCore\.wurl\s*=\s*"([^"]+)"/.exec(code);
    return wurl ? out(wurl[1].replace(/^\/\//, 'https://'), 'MixDrop', { headers: { Referer: origin } }) : null;
  }
  if (/uqload|goodstream/.test(host)) {
    const src = /file\s*:\s*"(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/.exec(code) || /sources\s*:\s*\[\s*(?:\{\s*file\s*:\s*)?"(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/.exec(code);
    return src ? out(src[1], /uqload/.test(host) ? 'Uqload' : 'GoodStream', { headers: { Referer: origin } }) : null;
  }
  const hls = /"hls4"\s*:\s*"([^"]+)"/.exec(code) || /"hls2"\s*:\s*"(https?:[^"]+)"/.exec(code) || /"hls3"\s*:\s*"(https?:[^"]+)"/.exec(code) || /file\s*:\s*"(https?:[^"]+\.m3u8[^"]*)"/.exec(code);
  if (!hls) return null;
  const stream = hls[1].replace(/\\\//g, '/');
  const name = /lion/.test(host) ? 'FileLions' : /moon/.test(host) ? 'Filemoon' : /wish|streamhg|hglink/.test(host) ? 'StreamWish' : 'VidHide';
  return out(stream.charAt(0) === '/' ? `https://${host}${stream}` : stream, name, { headers: { Referer: origin } });
}

async function resolveAll(net, entries, label) {
  const tried = await Promise.all(
    entries.map(async (e) => {
      try {
        return await resolveServer(net, e.url, e.label || label);
      } catch (err) {
        console.error(`server ${e.url} failed: ${err && err.message}`);
        return null;
      }
    }),
  );
  const videos = tried.filter((v) => v && /^https?:\/\//.test(v.url));
  entries.forEach((e) => {
    const host = (/^https?:\/\/([^/]+)/.exec(e.url) || [])[1];
    if (host && !/mega\.nz/.test(host)) videos.push({ url: e.url, type: 'embed', server: host, quality: `${e.name || host}${e.label || label ? `, ${e.label || label}` : ''}` });
  });
  return videos;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.net = { get: (url, headers) => this.get(url, headers), post: (url, body, headers) => this.post(url, body, headers) };
  }

  getSourceFeeds() {
    return [
      { id: 'update', name: 'Latest' },
      { id: 'popular', name: 'Popular' },
      { id: 'latest', name: 'New' },
      { id: 'title', name: 'A-Z' },
    ];
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = ((request && request.title) || '').trim();
    const order = request && request.feed && request.feed !== 'recent' ? request.feed : 'update';
    const url = query ? `${SITE}/${page > 1 ? `page/${page}/` : ''}?s=${encodeURIComponent(query)}` : `${SITE}/anime/${page > 1 ? `page/${page}/` : ''}?order=${order}`;
    const $ = cheerio.load(await this.get(url));
    const seen = new Set();
    const results = [];
    $('article.animenix-anime-card a.animenix-card-inner, article.bs a[itemprop=url]').each((i, el) => {
      const id = slugOf($(el).attr('href'));
      if (!id || seen.has(id)) return;
      seen.add(id);
      const img = $(el).find('img').first();
      const title = clean($(el).attr('title')) || clean(img.attr('alt')) || clean($(el).find('h2, h3').first().text()) || id;
      results.push({ mangaId: id, title, image: img.attr('src') || img.attr('data-src'), webURL: `${SITE}/${id}/`, medium: 'anime' });
    });
    const more = $(`a[href*="/page/${page + 1}/"]`).length > 0;
    return { results, metadata: more && results.length ? { page: page + 1 } : undefined };
  }

  async page(mangaId) {
    return cheerio.load(await this.get(`${SITE}/${encodeURIComponent(mangaId)}/`));
  }

  async getMangaDetails(mangaId) {
    const $ = await this.page(mangaId);
    const tags = $('.animenix-chip-genre').map((i, el) => clean($(el).text())).get().filter(Boolean);
    const cells = $('.animenix-grid-cell').map((i, el) => clean($(el).text())).get();
    const statusText = (cells.find((c) => /emisi|finaliz|complet|próxim/i.test(c)) || '').toLowerCase();
    const status = Object.keys(STATUS).find((k) => statusText.includes(k));
    const type = clean($('.animenix-meta-tp').first().text());
    const info = {
      title: clean($('h1.animenix-anime-main-title, h1').first().text()) || mangaId,
      image: $('meta[property="og:image"]').attr('content') || $('.animenix-details-poster img, .animenix-anime-poster img').first().attr('src'),
      desc: clean($('.animenix-anime-synopsis-text').first().text()) || clean($('meta[property="og:description"]').attr('content')),
      tags: [type].concat(tags).filter(Boolean),
      status: status ? STATUS[status] : 'UNKNOWN',
      webURL: `${SITE}/${mangaId}/`,
      medium: 'anime',
    };
    info.completed = info.status === 'COMPLETED';
    if (tags.some((t) => ADULT.includes(t.toLowerCase()))) info.ageRating = 16;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const $ = await this.page(mangaId);
    const seen = new Set();
    const list = [];
    $('a.animenix-table-row').each((i, el) => {
      const href = String($(el).attr('href') || '');
      const id = (/\/ver\/([^/?#]+)/.exec(href) || [])[1];
      if (!id || seen.has(id)) return;
      seen.add(id);
      const number = parseFloat(clean($(el).find('.row-num-text').first().text()));
      const title = clean($(el).find('.ep-row-title').first().text());
      const chapter = { id, name: title || `Episodio ${number}`, number: Number.isFinite(number) ? number : list.length + 1 };
      const time = dateOf($(el).find('.ep-row-date').first().text());
      if (time !== undefined) chapter.time = time;
      list.push(chapter);
    });
    if (!list.length && !$('.animenix-episodes-table-section').length) throw new Error('Animenix: the anime page has no episode list');
    return list;
  }

  async getVideos(mangaId, chapterId) {
    const $ = cheerio.load(await this.get(`${SITE}/ver/${encodeURIComponent(chapterId)}/`));
    const entries = [];
    $('[data-embed]').each((i, el) => {
      const frame = cheerio.load(String($(el).attr('data-embed') || ''))('iframe').attr('src');
      if (frame && /^https?:|^\/\//.test(frame)) entries.push({ url: frame.replace(/^\/\//, 'https://'), name: clean($(el).text()) });
    });
    if (!entries.length) throw new Error('Animenix: this episode has no servers yet');
    const videos = await resolveAll(this.net, entries, 'Sub');
    if (!videos.length) throw new Error('Animenix: this episode is only on MEGA, which no player opens');
    return videos;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async get(url, headers) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: Object.assign({ Accept: 'text/html' }, headers || {}) }));
    if (response.status < 200 || response.status >= 300) throw new Error(`Animenix: HTTP ${response.status}`);
    return String(response.data);
  }

  async post(url, body, headers) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'POST', body, headers: headers || {} }));
    if (response.status < 200 || response.status >= 300) throw new Error(`Animenix: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
