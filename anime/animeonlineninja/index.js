const SITE = 'https://veranime.ninja';

const BROWSER = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Accept-Language': 'es' };

const SERVERS = ['VidHide', 'StreamWish', 'Filemoon', 'VOE', 'Zilla', 'YourUpload', 'MixDrop', 'Uqload', 'WolfStream', 'Mp4Upload', 'StreamTape', 'DoodStream'];

const VOE_MARKERS = ['@$', '^^', '~@', '%?', '*~', '!!', '#&'];

const GENRES = [
  ['accion', 'Acción'],
  ['aventura', 'Aventura'],
  ['ciencia-ficcion', 'Ciencia Ficción'],
  ['comedia', 'Comedia'],
  ['deportes', 'Deportes'],
  ['drama', 'Drama'],
  ['ecchi', 'Ecchi'],
  ['escolares', 'Escolares'],
  ['fantasia', 'Fantasía'],
  ['gore', 'Gore'],
  ['harem', 'Harem'],
  ['historico', 'Histórico'],
  ['isekai', 'Isekai'],
  ['josei', 'Josei'],
  ['mecha', 'Mecha'],
  ['misterio', 'Misterio'],
  ['musica', 'Música'],
  ['psicologico', 'Psicológico'],
  ['romance', 'Romance'],
  ['seinen', 'Seinen'],
  ['shoujo', 'Shoujo'],
  ['shounen', 'Shounen'],
  ['slice-of-life', 'Slice of Life'],
  ['sobrenatural', 'Sobrenatural'],
  ['suspenso', 'Suspenso'],
  ['terror', 'Terror'],
  ['vampiros', 'Vampiros'],
  ['pelicula', 'Películas'],
];

function absolute(url) {
  if (!url) return undefined;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('//')) return `https:${url}`;
  return `${SITE}${url.startsWith('/') ? '' : '/'}${url}`;
}

function imageOf(img) {
  const candidates = [
    img.attr('data-src'),
    img.attr('data-lazy-src'),
    (img.attr('srcset') || '').split(' ')[0],
    img.attr('src'),
  ];
  const chosen = candidates.find((u) => u && !u.startsWith('data:'));
  return absolute(chosen);
}

function pathOf(href) {
  if (!href) return null;
  const clean = href.replace(/^https?:\/\/[^/]+/i, '').replace(/^\/+|\/+$/g, '');
  return clean || null;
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

function rot13(text) {
  return text.replace(/[a-zA-Z]/g, (ch) => {
    const base = ch <= 'Z' ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + 13) % 26) + base);
  });
}

function binaryFromBase64(text) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = String(text).replace(/[^A-Za-z0-9+/]/g, '');
  let out = '';
  let bits = 0;
  let value = 0;
  for (const ch of clean) {
    value = (value << 6) | abc.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((value >> bits) & 255);
    }
  }
  return out;
}

function voeSource(payload) {
  const clean = VOE_MARKERS.reduce((text, marker) => text.split(marker).join(''), rot13(payload));
  const shifted = App.base64Decode(clean).split('').map((ch) => String.fromCharCode(ch.charCodeAt(0) - 3)).join('');
  return JSON.parse(App.base64Decode(shifted.split('').reverse().join(''))).source;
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

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 4 } });
  }

  getSourceFeeds() {
    return [
      { id: 'popular', name: 'Popular' },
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
    if (query) {
      url = `${SITE}/page/${page}/?s=${encodeURIComponent(query)}`;
    } else if (tags.length) {
      const tagId = tags[0].id;
      const base = tagId === 'pelicula' ? '/pelicula' : `/genero/${encodeURIComponent(tagId)}`;
      url = page > 1 ? `${SITE}${base}/page/${page}/` : `${SITE}${base}/`;
    } else if (request && request.feed === 'latest') {
      url = page > 1 ? `${SITE}/anime/page/${page}/` : `${SITE}/anime/`;
    } else {
      url = page > 1 ? `${SITE}/tendencias/page/${page}/` : `${SITE}/tendencias/`;
    }
    const $ = cheerio.load(await this.get(url));
    const selector = query ? 'div.result-item div.image a' : 'div.content article > div.poster';
    const results = $(selector)
      .map((i, el) => {
        const node = $(el);
        const href = node.is('a') ? node.attr('href') : node.find('a').first().attr('href');
        const mangaId = pathOf(href);
        const img = node.find('img').first();
        const title = (img.attr('alt') || node.parent().find('div.data h3, div.details div.title a').first().text() || '').trim();
        const image = imageOf(img);
        return mangaId && title ? { mangaId, title, image, medium: 'anime' } : null;
      })
      .get()
      .filter(Boolean);
    const lastPager = $('div.pagination > *').last();
    const hasNext = lastPager.length > 0 && !lastPager.is('span') && !lastPager.hasClass('current');
    return {
      results,
      metadata: results.length && hasNext ? { page: page + 1 } : undefined,
    };
  }

  async loadAnimeDoc(mangaId) {
    let $ = cheerio.load(await this.get(`${SITE}/${mangaId.replace(/^\/+|\/+$/g, '')}/`));
    const menu = $('div.pag_episodes div.item a[href] i.icon-bars, div.pag_episodes div.item a[href] i.fa-bars').first();
    if (menu.length) {
      const parentHref = menu.parent().attr('href');
      if (parentHref) {
        $ = cheerio.load(await this.get(absolute(parentHref)));
      }
    }
    return $;
  }

  async getMangaDetails(mangaId) {
    const $ = await this.loadAnimeDoc(mangaId);
    const sheader = $('div.sheader').first();
    const posterImg = sheader.find('div.poster > img').first();
    const title = (posterImg.attr('alt') || sheader.find('div.data > h1').first().text() || mangaId).trim();
    const image = imageOf(posterImg);
    const tags = sheader.find('div.data > div.sgeneros > a').map((i, el) => $(el).text().trim()).get().filter(Boolean);
    const paragraphs = $('div#info div.wp-content p').map((i, el) => $(el).text().trim()).get().filter(Boolean);
    const desc = paragraphs.join('\n\n') || $('div#info p').first().text().trim();
    const status = tags.some((t) => /emisi/i.test(t))
      ? 'ONGOING'
      : mangaId.startsWith('pelicula/')
        ? 'COMPLETED'
        : 'UNKNOWN';
    return {
      mangaInfo: {
        title,
        image,
        desc,
        status,
        tags: Array.from(new Set(tags)),
        webURL: `${SITE}/${mangaId.replace(/^\/+|\/+$/g, '')}/`,
        medium: 'anime',
      },
    };
  }

  async getChapters(mangaId) {
    return connectSeasons(this, mangaId, await this.seasonTitleOf(mangaId));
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
    const cleanId = mangaId.replace(/^\/+|\/+$/g, '');
    const $ = await this.loadAnimeDoc(cleanId);
    const seasons = $('div#seasons > div').get();
    if (!seasons.length) {
      return [{ id: cleanId, chapterId: cleanId, name: 'Película', number: 1 }];
    }
    const episodes = [];
    let counter = 1;
    for (const seasonEl of seasons.slice().reverse()) {
      const season = $(seasonEl);
      const seasonName = season.find('span.se-t').first().text().trim() || '1';
      const items = season.find('ul.episodios > li').get().reverse();
      for (const itemEl of items) {
        const item = $(itemEl);
        const numMatch = /(\d+(?:\.\d+)?)$/.exec(item.find('div.numerando').first().text().trim());
        const epNum = numMatch ? numMatch[1] : String(counter);
        const link = item.find('a[href]').first();
        const id = pathOf(link.attr('href'));
        if (!id) continue;
        const epTitle = link.clone().children().remove().end().text().trim();
        const number = parseFloat(epNum);
        episodes.push({
          id,
          chapterId: id,
          name: epTitle ? `Temporada ${seasonName} x ${epNum} - ${epTitle}` : `Temporada ${seasonName} x ${epNum}`,
          number: Number.isNaN(number) ? counter : number,
        });
        counter++;
      }
    }
    return episodes.reverse();
  }

  async getVideos(mangaId, chapterId) {
    const cleanChapter = chapterId.replace(/^\/+|\/+$/g, '');
    const $ = cheerio.load(await this.get(`${SITE}/${cleanChapter}/`));
    const options = $('ul#playeroptionsul li')
      .map((i, el) => {
        const item = $(el);
        return {
          name: item.find('span.title').first().text().trim() || 'SUB',
          type: item.attr('data-type') || '',
          id: item.attr('data-post') || '',
          num: item.attr('data-nume') || '',
        };
      })
      .get()
      .filter((opt) => opt.id && opt.num && opt.num !== 'trailer');
    const resolved = await Promise.all(
      options.map(async (opt) => {
        try {
          let body = await this.post(
            `${SITE}/wp-admin/admin-ajax.php`,
            `action=doo_player_ajax&post=${encodeURIComponent(opt.id)}&nume=${encodeURIComponent(opt.num)}&type=${encodeURIComponent(opt.type)}`,
            { Referer: `${SITE}/${cleanChapter}/` }
          ).catch(() => '');
          let match = /"embed_url"\s*:\s*"([^"]+)"/.exec(body);
          if (!match) {
            body = await this.get(`${SITE}/wp-json/dooplayer/v1/post/${encodeURIComponent(opt.id)}?type=${encodeURIComponent(opt.type)}&source=${encodeURIComponent(opt.num)}`);
            match = /"embed_url"\s*:\s*"([^"]+)"/.exec(body);
          }
          if (!match) return [];
          const embedUrl = match[1].replace(/\\/g, '');
          return await this.extractVideos(embedUrl, opt.name);
        } catch (_) {
          return [];
        }
      })
    );
    const videos = resolved
      .flat()
      .filter((video) => video && /^https?:\/\//.test(video.url))
      .sort((a, b) => SERVERS.indexOf(a.server) - SERVERS.indexOf(b.server))
      .map(({ server, lang, ...video }) => ({
        ...video,
        quality: `${server} ${lang}`.trim(),
        headers: { ...video.headers, ...BROWSER },
      }));
    if (!videos.length) throw new Error(`AnimeOnline.Ninja: none of the ${options.length} servers gave a playable video`);
    return videos;
  }

  async extractVideos(url, lang) {
    const cleanUrl = url.replace(/^http:/, 'https:');
    const lower = `${cleanUrl} ${lang}`.toLowerCase();
    if (/saidochesto|multiserver|darkanimes/.test(lower)) {
      const $ = cheerio.load(await this.get(cleanUrl));
      const mspRaw = $('#msp-data').text().trim();
      let items = [];
      if (mspRaw) {
        try {
          const msp = JSON.parse(mspRaw);
          const pk = String(msp.pk || '');
          const decode = (u) => {
            if (!u) return '';
            if (/^https?:\/\//i.test(u)) return u;
            if (!pk) return '';
            const bin = binaryFromBase64(u);
            let out = '';
            for (let i = 0; i < bin.length; i++) out += String.fromCharCode(bin.charCodeAt(i) ^ pk.charCodeAt(i % pk.length));
            return out;
          };
          for (const l of msp.langs || []) {
            const subLang = l.code || l.name || lang;
            for (const it of l.items || []) {
              const hosterUrl = decode(it.url);
              if (/^https?:\/\//i.test(hosterUrl)) items.push({ url: hosterUrl, lang: subLang });
            }
          }
        } catch (_) {}
      }
      if (!items.length) {
        items = $('div.ODDIV div > li')
          .map((i, el) => {
            const li = $(el);
            const onclick = li.attr('onclick') || '';
            const hosterUrl = (/\('([^']+)'\)/.exec(onclick) || [])[1];
            const parentClass = li.parent().attr('class') || '';
            const subLang = (/OD_([^\s]+)/.exec(parentClass) || [])[1] || lang;
            return hosterUrl ? { url: hosterUrl, lang: subLang } : null;
          })
          .get()
          .filter(Boolean);
      }
      const nested = await Promise.all(items.map((item) => this.extractSingle(item.url, item.lang).catch(() => null)));
      return nested.filter(Boolean);
    }
    const single = await this.extractSingle(cleanUrl, lang).catch(() => null);
    return single ? [single] : [];
  }

  async extractSingle(url, lang) {
    const cleanUrl = url.replace(/^http:/, 'https:');
    const host = (/^https?:\/\/([^/]+)/.exec(cleanUrl) || [])[1] || '';
    const lower = `${host} ${lang}`.toLowerCase();
    const origin = `https://${host}/`;
    const isVidHide = /ahvsh|streamhide|guccihide|streamvid|vidhide|kinoger|smoothpre|dhtpre|peytonepre|earnvids|ryderjet|morencius|minochinos|filelions|vibuxer|savefiles/.test(lower);
    const isStreamWish = /wishembed|streamwish|strwish|wish|kswplayer|swhoi|multimovies|uqloads|neko-stream|swdyu|iplayerhls|streamgg/.test(lower);
    const isFilemoon = /filemoon|filemooon|moonplayer|moviesm4u|files\.im/.test(lower);
    const isVoe = /voe\.sx/.test(lower);
    const isMixDrop = /mixdrop|mxdrop/.test(lower);
    const isUqload = /uqload/.test(lower);
    const isWolf = /wolfstream/.test(lower);
    const isMp4 = /mp4upload/.test(lower);
    const isTape = /streamtape|stp|stape|shavetape/.test(lower);
    const isDood = /dood|ds2play|ds2video|d000|playmogo/.test(lower);
    if (/zilla-networks/.test(host)) return { url: cleanUrl, server: 'Zilla', lang, type: 'hls', headers: { Referer: `${SITE}/` } };
    const isYourUpload = /yourupload/.test(lower);
    if (!(isYourUpload || isVidHide || isStreamWish || isFilemoon || isVoe || isMixDrop || isUqload || isWolf || isMp4 || isTape || isDood)) return null;
    let html = await this.get(cleanUrl, { Referer: `${SITE}/` });
    if (isVidHide || isStreamWish) {
      const code = unpack(html) || html;
      const hls = /"hls4"\s*:\s*"([^"]+)"/.exec(code) || /"hls2"\s*:\s*"(https?:[^"]+)"/.exec(code) || /file:\s*"(https?:[^"]+\.m3u8[^"]*)"/.exec(code);
      const stream = hls[1].replace(/\\\//g, '/');
      return { url: stream.startsWith('/') ? `https://${host}${stream}` : stream, server: isVidHide ? 'VidHide' : 'StreamWish', lang, headers: { Referer: origin } };
    }
    if (isFilemoon) {
      const code = unpack(html) || html;
      const hls = /file:\s*"(https?:[^"]+\.m3u8[^"]*)"/.exec(code) || /"hls2"\s*:\s*"(https?:[^"]+)"/.exec(code);
      return { url: hls[1].replace(/\\\//g, '/'), server: 'Filemoon', lang, headers: { Referer: origin } };
    }
    if (/voe\.sx/.test(lower)) {
      const redirect = /window\.location\.href\s*=\s*'([^']+)'/.exec(html);
      if (redirect) html = await this.get(redirect[1], { Referer: origin });
      const json = /<script type="application\/json">([\s\S]*?)<\/script>/.exec(html);
      return { url: voeSource(JSON.parse(json[1])[0]), server: 'VOE', lang, headers: { Referer: origin } };
    }
    if (/mixdrop|mxdrop/.test(lower)) {
      const wurl = /MDCore\.wurl\s*=\s*"([^"]+)"/.exec(unpack(html));
      return { url: wurl[1].replace(/^\/\//, 'https://'), server: 'MixDrop', lang, headers: { Referer: origin } };
    }
    if (/uqload/.test(lower)) {
      const code = unpack(html) || html;
      const src = /sources\s*:\s*\[\s*(?:\{\s*file\s*:\s*)?"(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/.exec(code);
      return { url: src[1], server: 'Uqload', lang, headers: { Referer: origin } };
    }
    if (/wolfstream/.test(lower)) {
      const file = /\{file\s*:\s*"(https?:[^"]+)"/.exec(html);
      return { url: file[1], server: 'WolfStream', lang, headers: { Referer: origin } };
    }
    if (isYourUpload) {
      const file = /file\s*:\s*'(https?:[^']+\.mp4[^']*)'/.exec(html);
      return { url: file[1], server: 'YourUpload', lang, headers: { Referer: origin } };
    }
    if (/mp4upload/.test(lower)) {
      const src = /src:\s*"([^"]+\.mp4)"/.exec(html) || /<video[^>]*\ssrc="(https?:[^"]+\.mp4[^"]*)"/.exec(html);
      return { url: src[1], server: 'Mp4Upload', lang, headers: { Referer: origin } };
    }
    if (/streamtape|stp|stape|shavetape/.test(lower)) {
      const part = /document\.getElementById\('(?:norobot|robot)link'\)\.innerHTML\s*=\s*'([^']+)'\s*\+\s*\('([^']+)'\)\.substring\((\d+)\)/.exec(html);
      return { url: `https:${part[1]}${part[2].substring(+part[3])}`, server: 'StreamTape', lang, headers: { Referer: origin } };
    }
    if (/dood|ds2play|ds2video|d000|playmogo/.test(lower)) {
      const pass = /\/pass_md5\/([^']+)'/.exec(html);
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
      return { url: `${got.base}1234567890?token=${token}&expiry=${Date.now()}`, server: 'DoodStream', lang, headers: { Referer: got.origin } };
    }
    return null;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async get(url, headers = {}) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html', Referer: `${SITE}/`, ...BROWSER, ...headers } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`AnimeOnline.Ninja: HTTP ${response.status} from ${url}`);
    return String(response.data);
  }

  async post(url, body, headers = {}) {
    const response = await this.requests.schedule(
      App.createRequest({
        url,
        method: 'POST',
        body,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json, text/plain, */*', Referer: `${SITE}/`, ...BROWSER, ...headers },
      })
    );
    if (response.status < 200 || response.status >= 300) throw new Error(`AnimeOnline.Ninja: HTTP ${response.status} from ${url}`);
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
