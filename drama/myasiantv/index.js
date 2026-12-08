const SITE = 'https://myasiantv.here';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'drama', name: 'Dramas', path: '/drama-10' },
  { id: 'movies', name: 'Movies', path: '/movies-2' },
  { id: 'shows', name: 'KShows', path: '/shows-3' },
  { id: 'korean', name: 'Korean', country: 'korean' },
  { id: 'japanese', name: 'Japanese', country: 'japanese' },
  { id: 'chinese', name: 'Chinese', country: 'chinese' },
  { id: 'thailand', name: 'Thai', country: 'thailand' },
  { id: 'taiwanese', name: 'Taiwanese', country: 'taiwanese' },
  { id: 'philippines', name: 'Filipino', country: 'philippines' },
  { id: 'hong-kong', name: 'Hong Kong', country: 'hong kong' },
  { id: 'malaysia', name: 'Malaysian', country: 'malaysia' },
  { id: 'singapore', name: 'Singaporean', country: 'singapore' },
];

const PAGE_SIZE = 30;
const EXPLICIT_TAGS = ['mature', 'erotic', 'hentai'];

const PLAYERS = [
  { name: 'Vidmoly', test: /(^|\.)vidmoly\.(org|biz|net|to|me)$/i },
  { name: 'Streamtape', test: /(^|\.)(streamtape\.(com|to|net|xyz)|streamta\.pe)$/i },
  { name: 'MixDrop', test: /(^|\.)(mixdrop\.[a-z]+|mxdrop\.[a-z]+)$/i },
];

function cleanText(text) {
  return String(text || '').replace(/­/g, '').replace(/\s+/g, ' ').trim();
}

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf('//') === 0) return 'https:' + u;
  return SITE + '/' + u.replace(/^(?:\.{1,2}\/)+/, '').replace(/^\/+/, '');
}

function slugOf(href) {
  const path = String(href || '').replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0];
  const parts = path.split('/').filter(Boolean);
  return parts.length ? parts[parts.length - 1].replace(/\.html$/i, '') : '';
}

function hostOf(url) {
  const m = /^(?:https?:)?\/\/([^/:?#]+)/i.exec(String(url || ''));
  return m ? m[1].toLowerCase() : '';
}

function detailUrlOf(mangaId) {
  return `${SITE}/series/${encodeURIComponent(mangaId)}.html`;
}

function episodeUrlOf(chapterId) {
  return `${SITE}/episode/${encodeURIComponent(chapterId)}.html`;
}

const PLAYER_KEY_PARTS = [140, 69, 81, 94, 56, 20, 193, 209, 156, 211, 111, 97, 3, 16, 55, 160, 226, 163, 190, 106, 103, 11, 78, 223, 199, 217, 136, 131, 98, 119, 7, 2];
const PLAYER_KEY_SALT = 229;
function openPlayerAddress(sealed) {
  try {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const text = String(sealed || '').replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
    const bytes = [];
    let bits = 0;
    let value = 0;
    for (let i = 0; i < text.length; i++) {
      const at = alphabet.indexOf(text.charAt(i));
      if (at < 0) return '';
      value = (value << 6) | at;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        bytes.push((value >> bits) & 255);
      }
    }
    if (bytes.length < 6 || bytes[0] !== 1) return '';
    const seed = PLAYER_KEY_PARTS.map((c, i) => (c ^ ((PLAYER_KEY_SALT + i * 29) & 255)) & 255).concat(bytes.slice(1, 5));
    let x = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      x ^= seed[i];
      x = Math.imul(x, 16777619) >>> 0;
    }
    x = x || 2654435769;
    let out = '';
    for (let i = 5; i < bytes.length; i++) {
      x = (x ^ (x << 13)) >>> 0;
      x = (x ^ (x >>> 17)) >>> 0;
      x = (x ^ (x << 5)) >>> 0;
      out += String.fromCharCode(bytes[i] ^ (x & 255));
    }
    return /^https?:\/\/[^\s"'<>]+$/i.test(out) ? out : '';
  } catch (e) {
    return '';
  }
}

function decodeEntities(text) {
  return String(text || '')
    .replace(/&amp;/g, '&')
    .replace(/&#8211;/g, '-')
    .replace(/&#8217;/g, "'")
    .replace(/&#038;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'");
}

function mapStatus(text) {
  const s = String(text || '').toLowerCase();
  if (s.indexOf('ongoing') !== -1) return 'ONGOING';
  if (s.indexOf('complet') !== -1) return 'COMPLETED';
  return 'UNKNOWN';
}

function parseCards($) {
  const results = [];
  const seen = new Set();
  $('li').each((_, el) => {
    const card = $(el);
    const link = card.children('a[href*="series/"]').first();
    if (!link.length || !link.find('img').length) return;
    const mangaId = slugOf(link.attr('href'));
    if (!mangaId || seen.has(mangaId)) return;
    const title = cleanText(decodeEntities(card.find('h2 a').first().text())) || cleanText(decodeEntities(link.attr('title')));
    if (!title) return;
    seen.add(mangaId);
    results.push({ mangaId, title, image: absolute(link.find('img').first().attr('src') || link.find('img').first().attr('data-src')), medium: 'anime', webURL: detailUrlOf(mangaId) });
  });
  return results;
}

function hasNext($) {
  return $('a.next, a.page-numbers.next').length > 0;
}

function ageFromGenres(genres) {
  return (Array.isArray(genres) ? genres : []).some((g) => EXPLICIT_TAGS.indexOf(String(g).trim().toLowerCase()) >= 0) ? 18 : 0;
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
    this.requests = App.createRequestManager({});
    this.catalogPromise = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    const catalog = await this.catalog();
    const counts = new Map();
    catalog.titles.forEach((t) => t.genres.forEach((g) => counts.set(g.toLowerCase(), (counts.get(g.toLowerCase()) || 0) + 1)));
    const seen = new Set();
    const tags = [];
    catalog.tags.forEach((name, index) => {
      const key = name.toLowerCase();
      if (!catalog.genreIndexes.has(index) || seen.has(key) || (counts.get(key) || 0) < 5 || !/[a-z]/i.test(name)) return;
      seen.add(key);
      tags.push({ id: name, label: name.charAt(0).toUpperCase() + name.slice(1), count: counts.get(key) });
    });
    tags.sort((x, y) => y.count - x.count);
    return tags.map((t) => ({ id: t.id, label: t.label }));
  }

  async catalog() {
    if (!this.catalogPromise) {
      this.catalogPromise = (async () => {
        const text = await this.requestHTML(`${SITE}/search-titles.js`);
        const start = text.indexOf('{');
        const end = text.lastIndexOf('}');
        let data;
        try {
          data = JSON.parse(text.slice(start, end + 1));
        } catch (e) {
          throw new Error('MyAsianTV: the catalog of the site could not be read');
        }
        const tags = Array.isArray(data.t) ? data.t.map((x) => String(x)) : [];
        const names = (list) => (Array.isArray(list) ? list : []).map((i) => tags[i]).filter(Boolean);
        const genreIndexes = new Set();
        const titles = (Array.isArray(data.r) ? data.r : [])
          .filter((r) => Array.isArray(r) && /^series\/[^/]+\.html$/i.test(String(r[0] || '')))
          .map((r) => {
            (Array.isArray(r[9]) ? r[9] : []).forEach((i) => genreIndexes.add(i));
            const genres = names(r[9]);
            const countries = names(r[10]);
            return {
              mangaId: slugOf(r[0]),
              title: cleanText(decodeEntities(r[1])),
              native: cleanText(decodeEntities(r[2])),
              image: absolute(r[3]),
              genres,
              countries,
              ageRating: ageFromGenres(genres),
            };
          });
        if (titles.length < 100) throw new Error('MyAsianTV: the catalog of the site came back almost empty');
        const ratings = new Map(titles.map((t) => [t.mangaId, t.ageRating]));
        return { tags, titles, genreIndexes, ratings };
      })().catch((e) => {
        this.catalogPromise = null;
        throw e;
      });
    }
    return this.catalogPromise;
  }

  async getSearchResultsRaw(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const tags = ((request && request.includedTags) || []).filter((t) => t && t.id);
    const feedId = (request && request.feed) || FEEDS[0].id;
    const feed = FEEDS.find((f) => f.id === feedId) || FEEDS[0];
    const page = (metadata && metadata.page) || 1;
    const catalog = await this.catalog();
    const card = (t) => ({ mangaId: t.mangaId, title: t.title, image: t.image, medium: 'anime', webURL: detailUrlOf(t.mangaId), ageRating: t.ageRating });

    if (query || tags.length || feed.country) {
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      const wanted = tags.map((t) => String(t.id).toLowerCase());
      let list = catalog.titles;
      if (feed.country && !query && !tags.length) list = list.filter((t) => t.countries.some((c) => c.toLowerCase() === feed.country));
      if (wanted.length) list = list.filter((t) => wanted.every((w) => t.genres.some((g) => g.toLowerCase() === w) || t.countries.some((c) => c.toLowerCase() === w)));
      if (words.length) {
        list = list.filter((t) => {
          const haystack = `${t.title} ${t.native} ${t.mangaId.replace(/-/g, ' ')}`.toLowerCase();
          return words.every((w) => haystack.indexOf(w) >= 0);
        });
      }
      const slice = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
      return { results: slice.map(card), metadata: list.length > page * PAGE_SIZE ? { page: page + 1 } : undefined };
    }

    let html;
    try {
      html = await this.requestHTML(`${SITE}${feed.path}${page > 1 ? `/page/${page}` : ''}.html`);
    } catch (e) {
      if (page > 1 && !(e && e.kind === 'challenge')) return { results: [], metadata: undefined };
      throw e;
    }
    const $ = cheerio.load(html);
    const results = parseCards($);
    results.forEach((r) => {
      r.ageRating = catalog.ratings.get(r.mangaId) || 0;
    });
    return { results, metadata: results.length > 0 && hasNext($) ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const url = detailUrlOf(mangaId);
    const $ = cheerio.load(await this.requestHTML(url));
    const labeled = (label) => {
      let value = '';
      $('p').each((_, p) => {
        const strong = $(p).children('strong').first();
        if (strong.length && cleanText(strong.text()).replace(/:$/, '').toLowerCase() === label.toLowerCase()) {
          value = cleanText(decodeEntities($(p).clone().children('strong').remove().end().text()));
          return false;
        }
      });
      return value;
    };
    const title = cleanText(decodeEntities($('h1').first().text())).replace(/\s*[-|]\s*Myasiantv.*$/i, '') || mangaId;
    const image = absolute($('img.poster').first().attr('src') || $('.cover img, .pic img').first().attr('src') || $('meta[property="og:image"]').attr('content'));
    const genres = labeled('Genre').split(/\s*,\s*/).filter(Boolean);
    const country = labeled('Country');
    const tags = genres.slice();
    if (country && tags.indexOf(country) === -1) tags.push(country);

    let plot = '';
    const alt = [];
    $('div.info p').each((_, p) => {
      const node = $(p);
      const t = cleanText(decodeEntities(node.text()));
      if (!t) return;
      const label = cleanText(node.children('strong').first().text()).replace(/:$/, '').toLowerCase();
      if (label === 'native title') {
        const v = cleanText(t.replace(/^[^:]*:/, ''));
        if (v) alt.push(v);
      } else if (label === 'also known as') {
        t.replace(/^[^:]*:/, '').split(/\s*,\s*/).forEach((n) => n && alt.push(cleanText(n)));
      } else if (t.length > plot.length) {
        plot = t;
      }
    });
    const tail = /\s*(?:Native Title|Also Known As)\s*:/i.exec(plot);
    if (tail) {
      const rest = plot.slice(tail.index);
      plot = plot.slice(0, tail.index).trim();
      (/Native Title\s*:\s*(.+?)(?=\s*Also Known As\s*:|$)/i.exec(rest) || []).slice(1).forEach((v) => v && alt.push(cleanText(v)));
      (/Also Known As\s*:\s*(.+)$/i.exec(rest) || []).slice(1).forEach((v) => v && v.split(/\s*,\s*/).forEach((n) => n && alt.push(cleanText(n))));
    }

    const status = mapStatus(labeled('Status'));
    const info = { title, image, desc: plot, status, completed: status === 'COMPLETED', tags, webURL: url, medium: 'anime' };
    if (alt.length) info.altTitles = alt;
    const year = /(\d{4})/.exec(labeled('Release year'));
    if (year) info.releaseDate = year[1];
    const catalog = await this.catalog();
    if (catalog.ratings.get(mangaId) || ageFromGenres(genres)) info.ageRating = 18;
    return { mangaInfo: info };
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
    const $ = cheerio.load(await this.requestHTML(detailUrlOf(mangaId)));
    const rows = [];
    const seen = new Set();
    $('ul.list-episode li').each((_, li) => {
      const link = $(li).find('h3 a, h2 a, a').first();
      const id = slugOf(link.attr('href'));
      if (!id || seen.has(id)) return;
      seen.add(id);
      const full = cleanText(decodeEntities(link.attr('title') || link.text()));
      const run = /\bEp(?:isode)?s?\.?\s*(\d+)\s*-\s*(\d+)\b/i.exec(full) || /-ep-(\d+)-(\d+)-/i.exec(id);
      const number = run ? null : /\bEp(?:isode)?\.?\s*(\d+(?:\.\d+)?)/i.exec(full) || /-ep-(\d+(?:\.\d+)?)/i.exec(id);
      const movie = /full[- ]?movie|movie/i.test(id) && !number && !run;
      const row = { id, chapterId: id, name: run ? `Episodes ${run[1]}-${run[2]} (full series)` : number ? `Episode ${number[1]}` : movie ? 'Full movie' : full || id };
      if (number) row.number = parseFloat(number[1]);
      else if (movie || run) row.number = 1;
      rows.push(row);
    });
    if (!rows.length) throw new Error('MyAsianTV lists no episodes for this title yet');
    return rows;
  }

  async getVideos(mangaId, chapterId) {
    const epUrl = episodeUrlOf(chapterId);
    const $ = cheerio.load(await this.requestHTML(epUrl));
    let frame = '';
    const TRACKERS = /(^|\.)(googletagmanager|google-analytics|doubleclick|facebook|googlesyndication)\.(com|net)$/i;
    $('iframe').each((_, f) => {
      const sealed = $(f).attr('data-e');
      const src = absolute($(f).attr('src') || $(f).attr('data-src') || (sealed ? openPlayerAddress(sealed) : ''));
      if (!/^https?:\/\//.test(src) || TRACKERS.test(hostOf(src))) return;
      if (!frame || (/\/embed\//.test(src) && !/\/embed\//.test(frame))) frame = src;
    });
    if (!frame) throw new Error('MyAsianTV shows no player for this episode yet');

    const $f = cheerio.load(await this.requestHTML(frame, epUrl));
    const servers = [];
    const seen = new Set();
    $f('.server-item').each((_, el) => {
      const url = absolute($f(el).attr('data-video') || '');
      if (url && !seen.has(url)) {
        seen.add(url);
        servers.push(url);
      }
    });
    const dflt = absolute($f('#embedvideo').attr('data-src') || '');
    if (dflt && !seen.has(dflt)) servers.unshift(dflt);
    if (!servers.length) throw new Error('MyAsianTV lists no server for this episode yet');

    const videos = [];
    const embeds = [];
    let vidmolyDone = false;
    for (const url of servers) {
      const player = PLAYERS.find((p) => p.test.test(hostOf(url)));
      if (player && player.name === 'Vidmoly' && !vidmolyDone) {
        const video = await this.vidmoly(url, epUrl);
        if (video) {
          videos.push(video);
          vidmolyDone = true;
          continue;
        }
      }
      embeds.push({ url, type: 'embed', quality: player ? player.name : hostOf(url), server: player ? player.name : hostOf(url) });
    }
    if (!videos.length && !embeds.length) throw new Error('MyAsianTV: no usable server for this episode');
    return videos.concat(embeds);
  }

  async vidmoly(url, referer) {
    try {
      const html = await this.requestHTML(url.replace(/^http:/, 'https:'), referer);
      const master = (/sources:\s*\[\s*\{\s*file:\s*'([^']+)'/.exec(html) || [])[1];
      if (!master || !/^https?:\/\//.test(master)) return null;
      const subtitles = [];
      for (const m of html.matchAll(/\{\s*file:\s*'([^']+)'\s*,\s*label:\s*'([^']*)'\s*,\s*kind:\s*'captions'/g)) {
        subtitles.push({ url: absolute(m[1]), label: cleanText(m[2]) || 'Subtitles', language: cleanText(m[2]).slice(0, 2).toLowerCase() });
      }
      const video = { url: master, type: 'hls', quality: 'Auto' + (subtitles.length ? ', Softsub: ' + subtitles.map((s) => s.label).slice(0, 3).join(', ') : ', Hardsub English'), server: 'Vidmoly' };
      if (subtitles.length) video.subtitles = subtitles;
      return video;
    } catch (e) {
      if (e && e.kind === 'challenge') throw e;
      return null;
    }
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
        if (e && e.kind === 'challenge') throw e;
        last = e;
      }
    }
    throw last;
  }

  async requestHTML(url, referer) {
    const headers = { 'User-Agent': UA };
    if (referer) headers.Referer = referer;
    const response = await this.send({ url, method: 'GET', headers });
    if (response.status < 200 || response.status >= 300) throw new Error(`MyAsianTV HTTP ${response.status}`);
    return String(response.data || '');
  }

  async requestJSON(url) {
    const response = await this.send({ url, method: 'GET', headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (response.status < 200 || response.status >= 300) throw new Error(`MyAsianTV HTTP ${response.status}`);
    try {
      return JSON.parse(response.data);
    } catch (e) {
      throw new Error('MyAsianTV answered a page that is not data');
    }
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
