const SITE = 'https://www.animelatinohd.com';
const API = 'https://api.animelatinohd.com';

const BROWSER = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Accept-Language': 'es' };

const SERVERS = ['FileLions', 'StreamWish', 'VidHide', 'Filemoon', 'VOE', 'OK.ru', 'Doodstream', 'StreamTape', 'YourUpload', 'Mp4Upload', 'SolidFiles', 'Od.lk', 'CldUp'];

const VOE_MARKERS = ['@$', '^^', '~@', '%?', '*~', '!!', '#&'];

const GENRES = [
  ['accion', 'Acción'], ['aliens', 'Aliens'], ['artes-marciales', 'Artes Marciales'], ['aventura', 'Aventura'],
  ['ciencia-ficcion', 'Ciencia Ficción'], ['comedia', 'Comedia'], ['cyberpunk', 'Cyberpunk'], ['demonios', 'Demonios'],
  ['deportes', 'Deportes'], ['detectives', 'Detectives'], ['drama', 'Drama'], ['ecchi', 'Ecchi'],
  ['escolar', 'Escolar'], ['espacio', 'Espacio'], ['fantasia', 'Fantasía'], ['gore', 'Gore'],
  ['harem', 'Harem'], ['historico', 'Histórico'], ['horror', 'Horror'], ['josei', 'Josei'],
  ['juegos', 'Juegos'], ['kodomo', 'Kodomo'], ['magia', 'Magia'], ['maho-shoujo', 'Maho Shoujo'],
  ['mecha', 'Mecha'], ['militar', 'Militar'], ['misterio', 'Misterio'], ['musica', 'Musica'],
  ['parodia', 'Parodia'], ['policial', 'Policial'], ['psicologico', 'Psicológico'], ['recuentos-de-la-vida', 'Recuentos De La Vida'],
  ['romance', 'Romance'], ['samurais', 'Samurais'], ['seinen', 'Seinen'], ['shoujo', 'Shoujo'],
  ['shoujo-ai', 'Shoujo Ai'], ['shounen', 'Shounen'], ['shounen-ai', 'Shounen Ai'], ['sobrenatural', 'Sobrenatural'],
  ['soft-hentai', 'Soft Hentai'], ['super-poderes', 'Super Poderes'], ['suspenso', 'Suspenso'], ['terror', 'Terror'],
  ['vampiros', 'Vampiros'], ['yaoi', 'Yaoi'], ['yuri', 'Yuri'],
];

function unpack(source) {
  const match = /\}\s*\(\s*'([\s\S]*?)',\s*(\d+),\s*(\d+),\s*'([\s\S]*?)'\.split\('\|'\)/.exec(source);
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

function pageData(html) {
  const $ = cheerio.load(html);
  let data = null;
  $('script').each((_, el) => {
    const text = $(el).html() || '';
    if (text.includes('{"props":{"pageProps":')) {
      try {
        const parsed = JSON.parse(text);
        if (parsed && parsed.props && parsed.props.pageProps && parsed.props.pageProps.data) {
          data = parsed.props.pageProps.data;
        }
      } catch (_) {}
    }
  });
  const hasNext = $('#__next > main > div > div[class*="Animes_paginate"] a:last-child svg').length > 0;
  return { data, hasNext };
}

const SEASON_ORDINALS = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const SEASON_NOISE = /\b(sub|subs|subtitulado|subtitulada|espanol|latino|castellano|dub|dublado|doblado|hd|tv|uncensored|sin censura)\b/g;
const SEASON_MAX_SIBLINGS = 14;
const SEASON_SEP = '@@';
function splitSeasonId(mangaId, chapterId) {
  const text = String(chapterId === undefined || chapterId === null ? '' : chapterId);
  const at = text.indexOf(SEASON_SEP);
  return at > 0 ? { mangaId: text.slice(0, at), chapterId: text.slice(at + SEASON_SEP.length) } : { mangaId, chapterId };
}

function parseFranchise(title) {
  const folded = String(title || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ');
  let lang = '';
  if (/\blatino\b/.test(folded)) lang = 'latino';
  else if (/\bcastellano\b/.test(folded)) lang = 'castellano';
  else if (/\b(sub|subs|subtitulado|subtitulada)\b/.test(folded)) lang = 'sub';
  else if (/\b(dub|dublado|doblado)\b/.test(folded)) lang = 'dub';
  let t = folded
    .replace(SEASON_NOISE, ' ')
    .replace(/\b(?:19|20)\d{2}\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  let kind = 'main';
  if (/\b(ova|oad|ona|original video animation)\b/.test(t)) kind = 'ova';
  if (/\b(special|specials|recap|recaps|extra|extras|summary)\b/.test(t)) kind = 'special';
  if (/\b(movie|movies|pelicula|peliculas|film|gekijouban)\b/.test(t)) kind = 'movie';
  let season = null;
  let final = false;
  const take = (re, read) => {
    const m = re.exec(t);
    if (!m) return false;
    season = read(m);
    t = t.replace(re, ' ');
    return true;
  };
  if (/\bfinal season\b/.test(t)) {
    final = true;
    t = t.replace(/\bfinal season\b/, ' ');
  } else if (
    !take(/\b(\d{1,2})(?:st|nd|rd|th) season\b/, (m) => Number(m[1])) &&
    !take(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) season\b/, (m) => SEASON_ORDINALS[m[1]]) &&
    !take(/\b(?:season|temporada|staffel|saison)s? (\d{1,2})\b/, (m) => Number(m[1])) &&
    !take(/\bs(\d{1,2})\b/, (m) => Number(m[1])) &&
    !take(/\s([2-9])$/, (m) => Number(m[1]))
  ) {
    take(/\s(ii|iii|iv)$/, (m) => ({ ii: 2, iii: 3, iv: 4 })[m[1]]);
  }
  t = t.replace(/\b(?:part|cour|parte) \d{1,2}\b/g, ' ').replace(/\b(ova|oad|ona|special|specials|recap|movie|pelicula|film)\b/g, ' ');
  t = t.replace(/\s+/g, ' ').trim();
  return { base: t, kind, season, final, lang };
}

async function findFranchise(source, mangaId, ownTitle) {
  const own = parseFranchise(ownTitle);
  if (!own.base || own.base.length < 3) return [];
  const words = own.base.split(' ');
  const queries = [own.base];
  if (words.length > 4) queries.push(words.slice(0, 4).join(' '));
  const spelled = String(ownTitle || '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ');
  if (spelled && queries.indexOf(spelled) < 0) queries.push(spelled);
  const found = new Map();
  const readQuery = async (query) => {
    const hits = [];
    const local = new Set();
    let metadata;
    for (let pageNumber = 0; pageNumber < 2; pageNumber++) {
      let page;
      try {
        page = await source.getSearchResultsRaw({ title: query }, metadata);
      } catch (e) {
        break;
      }
      for (const r of (page && page.results) || []) {
        if (!r || !r.mangaId || local.has(r.mangaId)) continue;
        local.add(r.mangaId);
        const p = parseFranchise(r.title);
        const same = p.base === own.base || (p.kind !== 'main' && p.base.indexOf(own.base + ' ') === 0);
        if (same) hits.push({ mangaId: r.mangaId, title: r.title, image: r.image, kind: p.kind, season: p.season, final: p.final, base: p.base, lang: p.lang });
      }
      metadata = page && page.metadata;
      if (!metadata) break;
    }
    return hits;
  };
  const firstHits = await readQuery(queries[0]);
  for (const h of firstHits) if (!found.has(h.mangaId)) found.set(h.mangaId, h);
  if (found.size <= 1 && queries.length > 1) {
    const others = await Promise.all(queries.slice(1).map((q) => readQuery(q)));
    for (const hits of others) {
      for (const h of hits) if (!found.has(h.mangaId)) found.set(h.mangaId, h);
      if (found.size > 1) break;
    }
  }
  if (!found.has(mangaId)) found.set(mangaId, { mangaId, title: ownTitle, image: undefined, kind: own.kind, season: own.season, final: own.final, base: own.base, lang: own.lang });
  return found.size > 1 ? pickVariants(Array.from(found.values()), mangaId, own.lang) : [];
}

function pickVariants(members, mangaId, ownLang) {
  const keyOf = (m) => (m.kind === 'main' ? `main:${m.final ? 'final' : m.season || 1}` : `${m.kind}:${m.base}`);
  const score = (m) => (m.mangaId === mangaId ? 3 : m.lang && m.lang === ownLang ? 2 : !m.lang ? 1 : 0);
  const best = new Map();
  for (const m of members) {
    const key = keyOf(m);
    if (!best.has(key) || score(m) > score(best.get(key))) best.set(key, m);
  }
  const chosen = Array.from(best.values());
  const rank = (m) => (m.mangaId === mangaId ? 0 : m.kind === 'main' ? 1 : 2);
  return chosen
    .map((m, index) => ({ m, index }))
    .sort((a, b) => rank(a.m) - rank(b.m) || a.index - b.index)
    .slice(0, SEASON_MAX_SIBLINGS + 1)
    .sort((a, b) => a.index - b.index)
    .map((x) => x.m);
}

function numberSeasons(members) {
  const seasons = members.filter((m) => m.kind === 'main');
  let highest = 1;
  for (const m of seasons) if (m.season) highest = Math.max(highest, m.season);
  for (const m of seasons) {
    if (m.final) m.number = highest + 1;
    else m.number = m.season || 1;
  }
  return seasons;
}

const SEASON_GROUP_NAMES = { ova: 'OVAs', movie: 'Movies', special: 'Specials' };

async function connectSeasons(source, mangaId, ownTitle, composite) {
  const ownRead = source.getChaptersOfTitle(mangaId);
  ownRead.catch(() => {});
  let members = [];
  try {
    members = await findFranchise(source, mangaId, ownTitle);
  } catch (e) {
    members = [];
  }
  const own = parseFranchise(ownTitle);
  if (members.length < 2 || (own.kind !== 'main')) return ownRead;
  const seasons = numberSeasons(members);
  if (seasons.length < 2 && members.filter((m) => m.kind !== 'main').length === 0) return ownRead;
  const lists = new Array(members.length);
  const ownAt = members.findIndex((m) => m.mangaId === mangaId);
  if (ownAt >= 0) lists[ownAt] = await ownRead;
  const todo = members.map((m, i) => i).filter((i) => i !== ownAt);
  const readSibling = async (i) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const list = await source.getChaptersOfTitle(members[i].mangaId);
        if (list && list.length) return list;
      } catch (e) {
      }
    }
    return [];
  };
  let cursor = 0;
  await Promise.all(
    [0, 1, 2].map(async () => {
      while (cursor < todo.length) {
        const i = todo[cursor++];
        lists[i] = await readSibling(i);
      }
    })
  );
  const out = [];
  const seen = new Set();
  members.forEach((m, i) => {
    const group = m.kind === 'main' ? null : SEASON_GROUP_NAMES[m.kind];
    const name = m.final ? 'Final Season' : `Season ${m.number}`;
    for (const chapter of lists[i] || []) {
      if (!chapter) continue;
      const finalId = composite && m.mangaId !== mangaId ? m.mangaId + SEASON_SEP + chapter.id : chapter.id;
      if (seen.has(finalId)) continue;
      seen.add(finalId);
      const tagged = Object.assign({}, chapter);
      if (finalId !== chapter.id) {
        tagged.id = finalId;
        if (tagged.chapterId !== undefined) tagged.chapterId = finalId;
      }
      if (m.kind === 'main') {
        if (tagged.season === undefined || tagged.season === null) {
          tagged.season = String(m.number);
          tagged.seasonName = name;
        }
        if (m.image && !tagged.seasonCover) tagged.seasonCover = m.image;
      } else {
        delete tagged.season;
        tagged.seasonName = group;
      }
      out.push(tagged);
    }
  });
  const rank = (chapter) => {
    const s = chapter.season === undefined ? -1 : Number(chapter.season);
    return Number.isFinite(s) ? s : -1;
  };
  return out
    .map((chapter, index) => ({ chapter, index }))
    .sort((a, b) => rank(b.chapter) - rank(a.chapter) || a.index - b.index)
    .map((x) => x.chapter);
}

function collapseSeasons(page, request) {
  if (!page || !Array.isArray(page.results)) return page;
  const parsed = page.results.map((r) => parseFranchise(r.title));
  const groups = new Map();
  parsed.forEach((p, index) => {
    if (p.kind !== 'main' || !p.base) return;
    const rank = p.final ? 99 : p.season || 1;
    const list = groups.get(p.base) || [];
    list.push({ index, rank });
    groups.set(p.base, list);
  });
  const drop = new Set();
  const heads = new Map();
  for (const [base, list] of groups) {
    const lowest = list.reduce((a, b) => (b.rank < a.rank ? b : a));
    heads.set(base, lowest.index);
    if (list.length < 2 || lowest.rank !== 1) continue;
    for (const x of list) if (x.index !== lowest.index) drop.add(x.index);
  }
  const headOf = (p) => {
    let best = '';
    for (const base of heads.keys()) {
      const sameName = p.kind !== 'main' && p.base === base;
      if ((sameName || p.base.indexOf(base + ' ') === 0) && base.length > best.length) best = base;
    }
    return best ? heads.get(best) : -1;
  };
  const deferred = new Map();
  const rest = [];
  page.results.forEach((r, index) => {
    if (drop.has(index)) return;
    const head = headOf(parsed[index]);
    if (head > index) {
      const list = deferred.get(head) || [];
      list.push(r);
      deferred.set(head, list);
    } else rest.push({ r, index });
  });
  let results = page.results;
  if (drop.size || deferred.size) {
    results = [];
    for (const x of rest) {
      results.push(x.r);
      for (const d of deferred.get(x.index) || []) results.push(d);
    }
  }
  const typed = request && request.title ? parseFranchise(request.title) : null;
  if (typed && typed.base.length >= 3) {
    const exact = results.filter((r) => {
      const p = parseFranchise(r.title);
      return p.kind === 'main' && p.base === typed.base;
    });
    if (exact.length && results[0] !== exact[0]) results = exact.concat(results.filter((r) => exact.indexOf(r) < 0));
  }
  return results === page.results ? page : Object.assign({}, page, { results });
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
      { id: 'popular', name: 'Popular' },
      { id: 'directory', name: 'Directory' },
      { id: 'latest', name: 'Latest' },
    ];
  }

  async getSearchTags() {
    return GENRES.map(([id, label]) => ({ id, label }));
  }

  async getSearchResultsRaw(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    const page = (metadata && metadata.page) || 1;
    let url;
    let isPopularFeed = false;
    if (query) {
      url = `${SITE}/animes?page=${page}&search=${encodeURIComponent(query)}`;
    } else if (tags.length) {
      url = `${SITE}/animes?page=${page}&genre=${encodeURIComponent(tags[0].id)}&status=&type=`;
    } else if (request && request.feed === 'latest') {
      url = `${SITE}/animes?page=${page}&status=1`;
    } else if (request && request.feed === 'directory') {
      url = `${SITE}/animes?page=${page}&genre=&status=&type=`;
    } else {
      url = `${SITE}/animes/populares`;
      isPopularFeed = true;
    }
    const { data, hasNext } = pageData(await this.get(url));
    if (!data) throw new Error('AnimeLatinoHD: page data could not be loaded');
    const items = isPopularFeed ? data.popular_today || [] : data.data || [];
    const results = items
      .map((item) => {
        const mangaId = item && item.slug ? String(item.slug) : null;
        const title = item && item.name ? String(item.name).trim() : '';
        const image = item && item.poster ? `https://image.tmdb.org/t/p/w200${item.poster}` : undefined;
        return mangaId && title ? { mangaId, title, image, medium: 'anime' } : null;
      })
      .filter(Boolean);
    return {
      results,
      metadata: !isPopularFeed && results.length && hasNext ? { page: page + 1 } : undefined,
    };
  }

  async getMangaDetails(mangaId) {
    const { data } = pageData(await this.get(`${SITE}/anime/${encodeURIComponent(mangaId)}`));
    if (!data) throw new Error('AnimeLatinoHD: anime details could not be loaded');
    const statusText = String(data.status ?? '');
    const tags = typeof data.genres === 'string'
      ? data.genres.split(',').map((g) => g.trim()).filter(Boolean)
      : Array.isArray(data.genres)
        ? data.genres.map((g) => String(g).trim()).filter(Boolean)
        : [];
    return {
      mangaInfo: {
        title: String(data.name || mangaId).trim(),
        image: data.poster ? `https://image.tmdb.org/t/p/w600_and_h900_bestv2${data.poster}` : undefined,
        desc: String(data.overview || '').trim(),
        status: statusText.includes('1') ? 'ONGOING' : statusText.includes('0') ? 'COMPLETED' : 'UNKNOWN',
        tags,
        webURL: `${SITE}/anime/${mangaId}`,
        medium: 'anime',
      },
    };
  }

  async getChapters(mangaId) {
    return connectSeasons(this, mangaId, await this.seasonTitleOf(mangaId), true);
  }

  async getSearchResults(request, metadata) {
    return collapseSeasons(await this.getSearchResultsRaw(request, metadata), request);
  }

  async seasonTitleOf(mangaId) {
    this.seasonTitles = this.seasonTitles || new Map();
    if (!this.seasonTitles.has(mangaId)) {
      let title = '';
      try {
        const details = await this.getMangaDetails(mangaId);
        title = String((details && details.mangaInfo && details.mangaInfo.title) || '');
      } catch (e) {
        title = '';
      }
      this.seasonTitles.set(mangaId, title || String(mangaId).split('/').pop().replace(/[-_]+/g, ' '));
    }
    return this.seasonTitles.get(mangaId);
  }

  async getChaptersOfTitle(mangaId) {
    const { data } = pageData(await this.get(`${SITE}/anime/${encodeURIComponent(mangaId)}`));
    if (!data || !Array.isArray(data.episodes)) throw new Error('AnimeLatinoHD: the anime page has no episode list');
    const slug = data.slug || mangaId;
    return data.episodes.map((item) => {
      const number = parseFloat(item.number);
      const id = `${slug}/${Number.isNaN(number) ? item.number : number}`;
      return {
        id,
        chapterId: id,
        name: `Episodio ${Number.isNaN(number) ? item.number : number}`,
        number: Number.isNaN(number) ? undefined : number,
      };
    });
  }

  async getVideos(mangaId, chapterId) {
    ({ mangaId, chapterId } = splitSeasonId(mangaId, chapterId));
    const path = chapterId.includes('/') ? chapterId : `${mangaId}/${chapterId}`;
    const { data } = pageData(await this.get(`${SITE}/ver/${path}`));
    if (!data || !data.players) throw new Error('AnimeLatinoHD: episode players could not be loaded');
    const groups = Array.isArray(data.players) ? data.players : Object.values(data.players);
    const entries = [];
    for (const group of groups) {
      if (!Array.isArray(group)) continue;
      for (const server of group) {
        if (server && server.id) {
          entries.push({
            id: String(server.id),
            lang: String(server.languaje) === '1' ? 'Dub' : 'Sub',
          });
        }
      }
    }
    const found = await Promise.all(entries.map((entry) => this.resolveStream(entry).catch(() => null)));
    const videos = found
      .flat()
      .filter((video) => video && /^https?:\/\//.test(video.url))
      .sort((a, b) => SERVERS.indexOf(a.server) - SERVERS.indexOf(b.server))
      .map(({ server, lang, ...video }) => ({
        ...video,
        quality: `${server} ${lang}`,
        headers: { ...video.headers, ...BROWSER },
      }));
    if (!videos.length) throw new Error(`AnimeLatinoHD: none of the ${entries.length} servers gave a playable video`);
    return videos;
  }

  async resolveStream({ id, lang }) {
    const response = await this.send({
      url: `${API}/stream/${encodeURIComponent(id)}`,
      method: 'GET',
      headers: {
        Referer: `${SITE}/`,
        'Upgrade-Insecure-Requests': '1',
      },
    });
    const text = [
      response.headers && (response.headers.location || response.headers.Location),
      String(response.data || ''),
    ].filter(Boolean).join('\n');
    const urls = Array.from(
      new Set(
        Array.from(
          text.matchAll(/https?:\/\/(?:www\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b[-a-zA-Z0-9()@:%_+.~#?&/=]*/g),
          (m) => m[0].replace(/["'\\]+$/, '')
        ).filter((u) => !u.includes('animelatinohd.com'))
      )
    );
    const direct = await this.extractHtml(String(response.data || ''), `${API}/`, lang).catch(() => null);
    if (direct) return [direct];
    const resolved = await Promise.all(urls.map((url) => this.extract(url, lang).catch(() => null)));
    return resolved.filter(Boolean);
  }

  async extract(url, lang) {
    const cleanUrl = url.replace(/^http:/, 'https:');
    const host = (/^https?:\/\/([^/]+)/.exec(cleanUrl) || [])[1] || '';
    const origin = `https://${host}/`;
    if (/(^|\.)od\.lk$/.test(host)) {
      return { url: cleanUrl, server: 'Od.lk', lang };
    }
    if (/(^|\.)cldup\.com$/.test(host)) {
      return { url: cleanUrl, server: 'CldUp', lang };
    }
    if (/vidara|vabiou/.test(host)) return this.extractExtra(cleanUrl, lang);
    const html = await this.get(cleanUrl, { Origin: `https://${host}`, Referer: origin });
    return (await this.extractHtml(html, origin, lang, host)) || this.extractExtra(cleanUrl, lang);
  }

  async extractHtml(html, origin, lang, host = '') {
    const lowerHost = host.toLowerCase();
    if (/filelions|lion/.test(lowerHost)) {
      const code = unpack(html) || html;
      const hls = /"hls4"\s*:\s*"([^"]+)"/.exec(code) || /"hls2"\s*:\s*"(https?:[^"]+)"/.exec(code) || /file:\s*"(https?:[^"]+\.m3u8[^"]*)"/.exec(code);
      if (hls) {
        const stream = hls[1].replace(/\\\//g, '/');
        return { url: stream.startsWith('/') ? `${origin.slice(0, -1)}${stream}` : stream, server: 'FileLions', lang, headers: { Referer: origin } };
      }
    }
    if (/streamwish|playerwish|wishonly|swhoi|swdyu|strwish|wishembed/.test(lowerHost)) {
      const code = unpack(html) || html;
      const hls = /"hls4"\s*:\s*"([^"]+)"/.exec(code) || /"hls2"\s*:\s*"(https?:[^"]+)"/.exec(code) || /file:\s*"(https?:[^"]+\.m3u8[^"]*)"/.exec(code);
      if (hls) {
        const stream = hls[1].replace(/\\\//g, '/');
        return { url: stream.startsWith('/') ? `${origin.slice(0, -1)}${stream}` : stream, server: 'StreamWish', lang, headers: { Referer: origin } };
      }
    }
    if (/vidhide|morencius|minochinos|dhtpre|peytonepre|smoothpre|earnvids|ryderjet/.test(lowerHost)) {
      const code = unpack(html) || html;
      const hls = /"hls4"\s*:\s*"([^"]+)"/.exec(code) || /"hls2"\s*:\s*"(https?:[^"]+)"/.exec(code) || /file:\s*"(https?:[^"]+\.m3u8[^"]*)"/.exec(code);
      if (hls) {
        const stream = hls[1].replace(/\\\//g, '/');
        return { url: stream.startsWith('/') ? `${origin.slice(0, -1)}${stream}` : stream, server: 'VidHide', lang, headers: { Referer: origin } };
      }
    }
    if (/filemoon|moonplayer/.test(lowerHost)) {
      const code = unpack(html) || html;
      const hls = /file:\s*"(https?:[^"]+\.m3u8[^"]*)"/.exec(code) || /"hls2"\s*:\s*"(https?:[^"]+)"/.exec(code);
      if (hls) return { url: hls[1].replace(/\\\//g, '/'), server: 'Filemoon', lang, headers: { Origin: origin.slice(0, -1), Referer: origin } };
    }
    if (/voe\.sx/.test(lowerHost)) {
      let page = html;
      const redirect = /window\.location\.href\s*=\s*'([^']+)'/.exec(page);
      if (redirect) page = await this.get(redirect[1], { Referer: origin });
      const json = /<script type="application\/json">([\s\S]*?)<\/script>/.exec(page);
      if (json) return { url: voeSource(JSON.parse(json[1])[0]), server: 'VOE', lang, headers: { Referer: origin } };
    }
    if (/ok\.ru|okru/.test(lowerHost) || html.includes('data-options=')) {
      const $ = cheerio.load(html);
      const rawOptions = $('[data-options]').first().attr('data-options');
      if (rawOptions) {
        const options = JSON.parse(rawOptions);
        const raw = options.flashvars.metadata;
        const metadata = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (metadata && metadata.hlsManifestUrl) return { url: metadata.hlsManifestUrl, server: 'OK.ru', lang };
      }
    }
    if (/dood|ds2play|d000|playmogo/.test(lowerHost)) {
      const pass = /\/pass_md5\/([^']+)'/.exec(html);
      if (pass) {
        const token = pass[1].split('/').pop();
        const ask = async (o) => {
          try {
            const answer = String(await this.get(`${o}pass_md5/${pass[1]}`, { Referer: o })).trim();
            return /^https?:\/\//.test(answer) ? { base: answer, origin: o } : null;
          } catch (e) {
            if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
            return null;
          }
        };
        const got = (await ask(origin)) || (origin !== 'https://playmogo.com/' ? await ask('https://playmogo.com/') : null);
        if (!got) return null;
        return { url: `${got.base}1234567890?token=${token}&expiry=${Date.now()}`, server: 'Doodstream', lang, headers: { Referer: got.origin } };
      }
    }
    if (/streamtape|shavetape/.test(lowerHost)) {
      const part = streamtapeAddress(html);
      if (part) {
        const stream = part;
        return { url: stream, type: 'mp4', server: 'StreamTape', lang, headers: { Referer: origin } };
      }
    }
    if (/solidfiles/.test(lowerHost) || html.includes('"downloadUrl":')) {
      const dl = /"downloadUrl"\s*:\s*"(https?:[^"]+)"/.exec(html);
      if (dl) return { url: dl[1], server: 'SolidFiles', lang };
    }
    if (/yourupload\.com/.test(lowerHost)) {
      const file = /file:\s*'([^']+\.mp4)'/.exec(html);
      if (file) return { url: file[1], server: 'YourUpload', lang, headers: { Referer: origin } };
    }
    if (/mp4upload\.com/.test(lowerHost)) {
      const src = /src:\s*"([^"]+\.mp4)"/.exec(html) || /<video[^>]*\ssrc="(https?:[^"]+\.mp4[^"]*)"/.exec(html);
      if (src) return { url: src[1], server: 'Mp4Upload', lang, headers: { Referer: origin } };
    }
    const unpacked = unpack(html);
    if (unpacked) {
      const hls = /"hls2"\s*:\s*"(https?:[^"]+)"/.exec(unpacked) || /file:\s*"(https?:[^"]+\.m3u8[^"]*)"/.exec(unpacked);
      if (hls) return { url: hls[1].replace(/\\\//g, '/'), server: 'FileLions', lang, headers: { Referer: origin } };
    }
    return null;
  }

  async extractExtra(rawUrl, suffix = '') {
    const cleanUrl = String(rawUrl || '').replace(/^http:/, 'https:');
    const host = ((/^https?:\/\/([^/]+)/.exec(cleanUrl) || [])[1] || '').toLowerCase();
    if (!host) return null;
    const origin = `https://${host}/`;
    const tag = (name) => (suffix ? `${name} ${suffix}` : name);
    const extra = suffix ? { lang: suffix } : {};
    if (/vidara|vabiou/.test(host)) {
      const fc = /\/(?:e|v|d)\/([A-Za-z0-9_-]+)/.exec(cleanUrl);
      if (!fc) return null;
      const res = await this.requests.schedule(
        App.createRequest({
          url: `https://${host}/api/stream`,
          method: 'POST',
          body: JSON.stringify({ filecode: fc[1], device: 'desktop' }),
          headers: { ...(typeof BROWSER === 'object' ? BROWSER : {}), 'Content-Type': 'application/json', Origin: `https://${host}`, Referer: cleanUrl },
        })
      );
      const data = JSON.parse(String(res.data || '{}'));
      return data && /^https?:\/\//.test(data.streaming_url)
        ? { url: data.streaming_url, quality: tag('Vidara'), server: 'Vidara', ...extra, headers: { Referer: origin } }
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
      return { url: stream.startsWith('/') ? `https://${host}${stream}` : stream, quality: tag(label), server: label, ...extra, headers: { Referer: origin } };
    }
    if (isTape) {
      const part = streamtapeAddress(html);
      return part ? { url: part, type: 'mp4', quality: tag('StreamTape'), server: 'StreamTape', ...extra, headers: { Referer: origin } } : null;
    }
    if (isUqload) {
      const code = (typeof unpack === 'function' ? unpack(html) : '') || html;
      const src = /file\s*:\s*"(https?:[^"]+\.m3u8[^"]*)"/.exec(code) || /sources\s*:\s*\[\s*(?:\{\s*file\s*:\s*)?"(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/.exec(code);
      return src ? { url: src[1], quality: tag('Uqload'), server: 'Uqload', ...extra, headers: { Referer: origin } } : null;
    }
    if (isMp4) {
      const src = /src\s*:\s*"([^"]+\.mp4[^"]*)"/.exec(html) || /<video[^>]*\ssrc="(https?:[^"]+\.mp4[^"]*)"/.exec(html);
      return src ? { url: src[1], quality: tag('Mp4Upload'), server: 'Mp4Upload', ...extra, headers: { Referer: origin } } : null;
    }
    if (isMixDrop) {
      const code = (typeof unpack === 'function' ? unpack(html) : '') || html;
      const wurl = /MDCore\.wurl\s*=\s*"([^"]+)"/.exec(code);
      return wurl ? { url: wurl[1].replace(/^\/\//, 'https://'), quality: tag('MixDrop'), server: 'MixDrop', ...extra, headers: { Referer: origin } } : null;
    }
    if (isDood) {
      const pass = /\/pass_md5\/([^']+)'/.exec(html);
      if (!pass) return null;
      const token = pass[1].split('/').pop();
      const base = String(await this.get(`${origin}pass_md5/${pass[1]}`)).trim();
      return /^https?:\/\//.test(base) ? { url: `${base}1234567890?token=${token}&expiry=${Date.now()}`, quality: tag('DoodStream'), server: 'DoodStream', ...extra, headers: { Referer: origin } } : null;
    }
    if (isVidoza) {
      const src = /sourcesCode\s*:\s*\[\s*\{\s*src\s*:\s*"(https?:[^"]+\.mp4[^"]*)"/.exec(html) || /<source[^>]+src="(https?:[^"]+\.mp4[^"]*)"/.exec(html);
      return src ? { url: src[1], quality: tag('Vidoza'), server: 'Vidoza', ...extra, headers: { Referer: origin } } : null;
    }
    if (isGood) {
      const src = /file\s*:\s*"(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/.exec(html);
      return src ? { url: src[1], quality: tag('GoodStream'), server: 'GoodStream', ...extra, headers: { Referer: origin } } : null;
    }
    return null;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async get(url, headers = {}) {
    return String((await this.send({ url, method: 'GET', headers: { Accept: 'text/html', ...headers } })).data);
  }

  async send(request) {
    const response = await this.requests.schedule(App.createRequest({ ...request, headers: { ...BROWSER, ...request.headers } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`AnimeLatinoHD: HTTP ${response.status} from ${request.url}`);
    return response;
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
    {
      match: (u) => /^https?:\/\/image\.tmdb\.org\/t\/p\/w\d+_and_h\d+_[a-z0-9]+\//.test(u),
      low: (u) => u.replace(/\/t\/p\/w\d+_and_h\d+_[a-z0-9]+\//, '/t/p/w342/'),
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
