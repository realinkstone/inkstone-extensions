const SITE = 'https://anizone.to';

const FEEDS = [
  { id: 'added', name: 'Recently Added', sort: 'added-desc' },
  { id: 'release', name: 'Newest', sort: 'release-desc' },
  { id: 'az', name: 'A to Z', sort: 'title-asc' },
];

const TYPE_PREFIX = 'type:';
const TAG_PAGES_MAX = 40;
const FILTER_PAGES_MAX = 8;
const FILTER_WANTED = 10;
const ARCHETYPE_TAG = /^(loli|shota)$/i;
const EXPLICIT_TAG = /^(18 restricted|sex|rape|tentacle|bdsm|bondage|erotic torture|incest|sexual abuse\b.*)$/i;

function explicitArchetype(item, chosen) {
  const tags = Array.isArray(item.tags) ? item.tags : [];
  const archetype = tags.some((t) => t && chosen.has(t.slug) && ARCHETYPE_TAG.test(String(t.name || '').trim()));
  return archetype && tags.some((t) => t && EXPLICIT_TAG.test(String(t.name || '').trim()));
}

function htmlDecode(text) {
  return String(text || '')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function embeddedValues(html) {
  const out = [];
  const pattern = /JSON\.parse\('((?:[^'\\]|\\.)*)'\)/g;
  let match;
  while ((match = pattern.exec(html))) {
    try {
      out.push(JSON.parse(JSON.parse('"' + match[1].replace(/\\'/g, "'") + '"')));
    } catch (e) {
    }
  }
  return out;
}

function firstList(html, key) {
  return embeddedValues(html).find((value) => Array.isArray(value) && value.length && value[0] && value[0][key] !== undefined) || [];
}

function cursorOf(html) {
  const match = /nextCursor:\s*'([^']*)'/.exec(html);
  return match ? match[1] : null;
}

function snapshotOf(html, name) {
  const pattern = /wire:snapshot="([^"]+)"/g;
  let match;
  while ((match = pattern.exec(html))) {
    const snapshot = htmlDecode(match[1]);
    if (snapshot.indexOf('"name":"' + name + '"') !== -1) return snapshot;
  }
  return null;
}

function cookiesOf(headers) {
  if (!headers) return '';
  let raw = headers['set-cookie'] || headers['Set-Cookie'] || '';
  if (Array.isArray(raw)) raw = raw.join(', ');
  return String(raw)
    .split(/,\s*(?=[A-Za-z0-9_.-]+=)/)
    .map((part) => part.split(';')[0].trim())
    .filter(Boolean)
    .join('; ');
}

function toTitle(item) {
  return {
    mangaId: item.slug,
    title: item.main_title || item.slug,
    image: item.cover,
    status: item.is_ongoing ? 'ONGOING' : 'COMPLETED',
    tags: [item.type].filter(Boolean),
    medium: 'anime',
  };
}

function episodeName(item) {
  const names = item.title_list && typeof item.title_list === 'object' ? item.title_list : {};
  return names['1'] || names['5'] || Object.keys(names).map((k) => names[k]).find(Boolean) || '';
}

function toEpisode(item) {
  const number = parseFloat(item.slug);
  const name = episodeName(item);
  const time = item.air_date ? Date.parse(item.air_date + 'T00:00:00Z') : NaN;
  return {
    id: String(item.slug),
    chapterId: String(item.slug),
    name: name ? `Episode ${item.slug}: ${name}` : `Episode ${item.slug}`,
    number: Number.isFinite(number) ? number : undefined,
    time: Number.isFinite(time) ? time : undefined,
  };
}

function cueTimes(vtt) {
  const cues = [];
  const pattern = /(\d+):(\d+):(\d+)\.(\d+)\s*-->\s*(\d+):(\d+):(\d+)\.(\d+)\s*\n([^\n]*)/g;
  const ms = (h, m, s, f) => ((+h * 60 + +m) * 60 + +s) * 1000 + Math.round(+('0.' + f) * 1000);
  let match;
  while ((match = pattern.exec(vtt))) {
    cues.push({
      start: ms(match[1], match[2], match[3], match[4]),
      end: ms(match[5], match[6], match[7], match[8]),
      name: match[9].trim().toLowerCase(),
    });
  }
  const find = (words) => cues.find((cue) => words.some((word) => cue.name.indexOf(word) !== -1));
  const intro = find(['intro', 'opening']);
  const outro = find(['credits', 'outro', 'ending']);
  return {
    intro: intro && intro.end > intro.start ? { start: intro.start, end: intro.end } : undefined,
    outro: outro && outro.end > outro.start ? { start: outro.start, end: outro.end } : undefined,
  };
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
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 3 } });
  }

  getSourceFeeds() {
    return FEEDS.map((feed) => ({ id: feed.id, name: feed.name }));
  }

  async getSearchTags() {
    const tags = [];
    try {
      const rows = await this.loadTagIndex();
      for (const row of rows) {
        if (row.anime_count === undefined || Number(row.anime_count) > 0) tags.push({ id: String(row.slug), label: String(row.name) });
      }
    } catch (e) {
      console.error('AniZone getSearchTags (tags) failed:', e);
    }
    try {
      for (const type of await this.loadTypes()) tags.push(type);
    } catch (e) {
      console.error('AniZone getSearchTags (types) failed:', e);
    }
    return tags;
  }

  loadTagIndex() {
    if (!this.tagIndexRead) {
      this.tagIndexRead = this.readTagIndex().catch((e) => {
        this.tagIndexRead = null;
        throw e;
      });
    }
    return this.tagIndexRead;
  }

  async readTagIndex() {
    const url = `${SITE}/tag`;
    const page = await this.get(url);
    const rows = firstList(page.html, 'anime_count').slice();
    let cursor = cursorOf(page.html);
    const seen = new Set();
    while (cursor && !seen.has(cursor) && seen.size < TAG_PAGES_MAX) {
      seen.add(cursor);
      const next = await this.loadPage(url, 'pages.tag-index', cursor, {}, page);
      rows.push(...next.items);
      cursor = next.nextCursor;
    }
    const unique = new Map();
    for (const row of rows) if (row && row.slug && row.name && !unique.has(row.slug)) unique.set(row.slug, row);
    if (!unique.size) throw new Error('AniZone: the tag index has no tags');
    return Array.from(unique.values());
  }

  loadTypes() {
    if (!this.typesRead) {
      this.typesRead = this.readTypes().catch((e) => {
        this.typesRead = null;
        throw e;
      });
    }
    return this.typesRead;
  }

  async readTypes() {
    const page = await this.get(`${SITE}/anime`);
    const snapshot = snapshotOf(page.html, 'pages.anime-index');
    const data = snapshot ? JSON.parse(snapshot).data : null;
    const names = data && Array.isArray(data.typeOptions) && Array.isArray(data.typeOptions[0]) ? data.typeOptions[0] : [];
    const types = [];
    names.forEach((name, index) => {
      if (index > 0 && name) types.push({ id: TYPE_PREFIX + index, label: String(name) });
    });
    if (!types.length) throw new Error('AniZone: the type list is missing');
    return types;
  }

  async getFilteredResults(query, feed, picked, metadata) {
    const none = { results: [], metadata: undefined };
    const typeIds = picked.filter((id) => id.indexOf(TYPE_PREFIX) === 0);
    const slugs = picked.filter((id, i) => id.indexOf(TYPE_PREFIX) !== 0 && picked.indexOf(id) === i);
    let typeValue = '';
    if (typeIds.length) {
      let types = null;
      try {
        types = await this.loadTypes();
      } catch (e) {
        types = null;
      }
      if (types && !types.some((t) => t.id === typeIds[0])) return none;
      typeValue = typeIds[0].slice(TYPE_PREFIX.length);
      if (!/^\d{1,2}$/.test(typeValue)) return none;
    }
    let serverSlug = slugs.length ? slugs[0] : null;
    let rest = slugs.slice(1);
    if (rest.length) {
      let rows = null;
      try {
        rows = await this.loadTagIndex();
      } catch (e) {
        rows = null;
      }
      if (rows) {
        const counts = new Map(rows.map((r) => [r.slug, Number(r.anime_count) || 0]));
        if (slugs.some((s) => !counts.has(s))) return none;
        const ordered = slugs.slice().sort((a, b) => counts.get(a) - counts.get(b));
        serverSlug = ordered[0];
        rest = ordered.slice(1);
      }
    }
    const pageUrl = serverSlug ? `${SITE}/tag/${encodeURIComponent(serverSlug)}` : `${SITE}/anime`;
    const component = serverSlug ? 'pages.tag-show' : 'pages.anime-index';
    const updates = { sort: feed.sort };
    if (query) updates.search = query;
    if (typeValue) updates.type = typeValue;
    let page;
    try {
      page = await this.get(pageUrl);
    } catch (e) {
      if (e && e.status === 404) return none;
      throw e;
    }
    const chosen = new Set(slugs);
    const kept = [];
    let cursor = (metadata && metadata.cursor) || null;
    let next = null;
    for (let i = 0; i < FILTER_PAGES_MAX; i++) {
      const loaded = await this.loadPage(pageUrl, component, cursor, updates, page);
      for (const item of loaded.items) {
        const have = new Set((Array.isArray(item.tags) ? item.tags : []).map((t) => t && t.slug));
        if (!rest.every((s) => have.has(s))) continue;
        if (explicitArchetype(item, chosen)) continue;
        kept.push(item);
      }
      next = loaded.nextCursor;
      cursor = next;
      if (!next || !rest.length || kept.length >= FILTER_WANTED) break;
    }
    return { results: kept.map(toTitle), metadata: next ? { cursor: next } : undefined };
  }

  async getSearchResultsRaw(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    const picked = ((request && request.includedTags) || []).map((t) => String((t && t.id) || '')).filter(Boolean);
    if (picked.length) return this.getFilteredResults(query, feed, picked, metadata);
    const sort = query ? null : feed.sort;
    const pageUrl = query ? `${SITE}/anime?search=${encodeURIComponent(query)}` : `${SITE}/anime`;
    const cursor = metadata && metadata.cursor;
    let loaded;
    if (!cursor && !sort) {
      const page = await this.get(pageUrl);
      loaded = { items: firstList(page.html, 'main_title'), nextCursor: cursorOf(page.html) };
    } else {
      loaded = await this.loadPage(pageUrl, 'pages.anime-index', cursor || null, sort ? { sort } : {});
    }
    return {
      results: loaded.items.map(toTitle),
      metadata: loaded.nextCursor ? { cursor: loaded.nextCursor } : undefined,
    };
  }

  async getMangaDetails(mangaId) {
    const page = await this.get(`${SITE}/anime/${encodeURIComponent(mangaId)}`);
    const $ = cheerio.load(page.html);
    const heading = $('h1').first();
    const facts = heading.next().find('span > span').map((i, el) => $(el).text().trim()).get();
    const synopsis = $('h3').filter((i, el) => $(el).text().trim() === 'Synopsis').first().next();
    synopsis.find('br').replaceWith('\n');
    const status = facts.find((f) => /^(ongoing|completed|finished|upcoming)$/i.test(f)) || '';
    const title = $('title').text().replace(/\s*[\u2014-]\s*AniZone\s*$/, '').trim();
    return {
      mangaInfo: {
        title: title || mangaId,
        image: $('img[src*="/images/anime/"]').first().attr('src'),
        desc: synopsis.text().replace(/\n{3,}/g, '\n\n').trim(),
        status: /ongoing/i.test(status) ? 'ONGOING' : /completed|finished/i.test(status) ? 'COMPLETED' : 'UNKNOWN',
        tags: $('a[href*="/tag/"]').map((i, el) => $(el).text().trim()).get().filter(Boolean),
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
    const pageUrl = `${SITE}/anime/${encodeURIComponent(mangaId)}`;
    const page = await this.get(pageUrl);
    const episodes = firstList(page.html, 'air_date').slice();
    let cursor = cursorOf(page.html);
    const seen = new Set();
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      const next = await this.loadPage(pageUrl, 'pages.anime-detail', cursor, {}, page);
      episodes.push(...next.items);
      cursor = next.nextCursor;
    }
    const unique = new Map();
    for (const item of episodes) if (!unique.has(item.slug)) unique.set(item.slug, item);
    return Array.from(unique.values()).map(toEpisode).reverse();
  }

  async getVideos(mangaId, chapterId) {
    ({ mangaId, chapterId } = splitSeasonId(mangaId, chapterId));
    const page = await this.get(`${SITE}/anime/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`);
    const player = /vidstackPlayer\(JSON\.parse\('((?:[^'\\]|\\.)*)'\)/.exec(page.html);
    if (!player) throw new Error('AniZone: the episode page has no player');
    const data = JSON.parse(JSON.parse('"' + player[1].replace(/\\'/g, "'") + '"'));
    if (!data.src) throw new Error('AniZone: the episode has no video yet');
    let skips = {};
    if (data.chapter) {
      try {
        const vtt = await this.requests.schedule(App.createRequest({ url: data.chapter, method: 'GET' }));
        if (vtt.status >= 200 && vtt.status < 300) skips = cueTimes(String(vtt.data).replace(/\r/g, ''));
      } catch (e) {
      }
    }
    return [
      {
        url: data.src,
        quality: 'Auto',
        server: 'AniZone',
        headers: { Referer: `${SITE}/` },
        subtitles: (Array.isArray(data.subtitles) ? data.subtitles : [])
          .filter((s) => s && s.file)
          .map((s) => {
            const entry = { url: s.file, label: s.title || s.language || 'Subtitles', language: s.language };
            const format = (/\.(ass|ssa|srt|vtt)(?:[?#]|$)/i.exec(String(s.file)) || [])[1];
            if (format) entry.format = format.toLowerCase();
            return entry;
          }),
        intro: skips.intro,
        outro: skips.outro,
      },
    ];
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async send(options) {
    let response = await this.requests.schedule(App.createRequest(options));
    for (let attempt = 0; attempt < 3 && response.status === 429; attempt++) {
      const header = response.headers && (response.headers['retry-after'] || response.headers['Retry-After']);
      const seconds = Math.min(60, Math.max(1, parseInt(header, 10) || 15));
      await new Promise((resolve) => setTimeout(resolve, (seconds + 1) * 1000));
      response = await this.requests.schedule(App.createRequest(options));
    }
    return response;
  }

  async get(url) {
    const response = await this.send({ url, method: 'GET', headers: { Accept: 'text/html' } });
    if (response.status < 200 || response.status >= 300) {
      const error = new Error(`AniZone: HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return { html: String(response.data), cookie: cookiesOf(response.headers) };
  }

  async loadPage(pageUrl, component, cursor, updates, known) {
    const page = known || (await this.get(pageUrl));
    const csrf = /data-csrf="([^"]+)"/.exec(page.html);
    const snapshot = snapshotOf(page.html, component);
    if (!csrf || !snapshot) throw new Error('AniZone: the page changed and has no list to page through');
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Livewire': 'true',
      'X-CSRF-TOKEN': csrf[1],
      Referer: pageUrl,
      Origin: SITE,
    };
    if (page.cookie) headers.Cookie = page.cookie;
    const response = await this.send({
      url: `${SITE}/livewire/update`,
      method: 'POST',
      headers,
      body: JSON.stringify({ _token: csrf[1], components: [{ snapshot, updates, calls: [{ path: '', method: 'loadPage', params: [cursor] }] }] }),
    });
    if (response.status < 200 || response.status >= 300) throw new Error(`AniZone: HTTP ${response.status} while paging`);
    const json = JSON.parse(response.data);
    const component0 = json && json.components && json.components[0];
    const dispatches = (component0 && component0.effects && component0.effects.dispatches) || [];
    const loaded = dispatches.find((d) => d.name === 'items-loaded');
    const params = (loaded && loaded.params) || {};
    return { items: Array.isArray(params.items) ? params.items : [], nextCursor: params.hasMore ? params.nextCursor : null };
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
