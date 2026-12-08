const SITE = 'https://nanaseproject.com';
const STATUS = { ongoing: 'ONGOING', publishing: 'ONGOING', 'en emisión': 'ONGOING', completed: 'COMPLETED', finished: 'COMPLETED', finalizado: 'COMPLETED', hiatus: 'HIATUS', paused: 'HIATUS', cancelled: 'CANCELLED', dropped: 'CANCELLED' };
const ADULT = ['hentai', 'smut', 'adulto', '+18', 'erotico', 'erótico'];

function flight(html) {
  const re = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g;
  let out = '';
  let m;
  while ((m = re.exec(html))) out += JSON.parse(`"${m[1]}"`);
  return out;
}

function valueAfter(text, key) {
  const at = text.indexOf(key);
  if (at < 0) return undefined;
  let i = at + key.length;
  while (text[i] === ' ') i++;
  const open = text[i];
  if (open !== '{' && open !== '[') {
    const m = /^-?\d+(\.\d+)?/.exec(text.slice(i));
    return m ? Number(m[0]) : undefined;
  }
  let depth = 0;
  let quoted = false;
  for (let j = i; j < text.length; j++) {
    const c = text[j];
    if (quoted) {
      if (c === '\\') j++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') {
      depth--;
      if (depth === 0) return JSON.parse(text.slice(i, j + 1));
    }
  }
  return undefined;
}

function cover(m) {
  if (m.coverImage) return m.coverImage;
  const list = m.coverImages || [];
  return list.length ? list[0].imageUrl : undefined;
}

function toManga(m) {
  const manga = { mangaId: m.slug, title: m.title || m.slug, image: cover(m), webURL: `${SITE}/manga/${m.slug}`, medium: 'comics' };
  if (m.isAdult) manga.ageRating = 18;
  return manga;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  getSourceFeeds() {
    return [
      { id: 'recent', name: 'Latest' },
      { id: 'rating', name: 'Top rated' },
      { id: 'title', name: 'A-Z' },
    ];
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = ((request && request.title) || '').trim();
    const sort = request && request.feed && request.feed !== 'recent' ? request.feed : query ? 'title' : 'recent';
    const genres = ((request && request.includedTags) || []).map((t) => `&genre=${encodeURIComponent(t.id)}`).join('');
    const data = flight(await this.get(`${SITE}/series?page=${page}&sort=${sort}${query ? `&q=${encodeURIComponent(query)}` : ''}${genres}`));
    const list = valueAfter(data, '"mangas":');
    if (!Array.isArray(list)) throw new Error('NanaseProject: the catalog page changed');
    const total = valueAfter(data, '"total":') || 0;
    const size = valueAfter(data, '"pageSize":') || list.length;
    return { results: list.map(toManga), metadata: page * size < total ? { page: page + 1 } : undefined };
  }

  async getSearchTags() {
    return ['Acción', 'Artes Marciales', 'Aventuras', 'Ciencia Ficción', 'Comedia', 'Deportes', 'Drama', 'Ecchi', 'Escolares', 'Fantasía', 'Gore', 'Harem', 'Isekai', 'Magia', 'Misterio', 'Psicológico', 'Recuentos de la vida', 'Romance', 'Seinen', 'Shoujo', 'Shounen', 'Sobrenatural', 'Terror', 'Tragedia'].map((g) => ({ id: g, label: g }));
  }

  async title(mangaId) {
    return flight(await this.get(`${SITE}/manga/${encodeURIComponent(mangaId)}`));
  }

  async getMangaDetails(mangaId) {
    const m = valueAfter(await this.title(mangaId), '"manga":');
    if (!m || !m.slug) throw new Error('NanaseProject: this series is no longer on the site');
    const info = toManga(m);
    delete info.mangaId;
    const tags = [m.type, m.demographic].concat(m.genres || []).filter((t) => typeof t === 'string' && t);
    info.tags = tags;
    info.desc = String(m.description || '').trim() || info.title;
    info.status = STATUS[String(m.status || '').toLowerCase()] || 'UNKNOWN';
    info.completed = info.status === 'COMPLETED';
    info.author = (m.scanGroups || []).map((g) => g.name).filter(Boolean).join(', ') || undefined;
    if (!info.ageRating && tags.some((t) => ADULT.includes(t.toLowerCase()))) info.ageRating = 18;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const list = valueAfter(await this.title(mangaId), '"chapters":');
    if (!Array.isArray(list)) throw new Error('NanaseProject: the series page has no chapter list');
    return list
      .filter((c) => c && c.slug && (!c.status || c.status === 'published'))
      .map((c) => {
        const chapter = { id: c.slug, name: c.title ? `Capítulo ${c.number}: ${c.title}` : `Capítulo ${c.number}` };
        if (typeof c.number === 'number') chapter.number = c.number;
        const time = Date.parse(c.publishedAt || c.createdAt || '');
        if (!Number.isNaN(time)) chapter.time = time;
        const group = (c.groupNames || []).join(', ') || c.groupName;
        if (group) chapter.group = group;
        return chapter;
      })
      .sort((a, b) => (b.number || 0) - (a.number || 0));
  }

  async getChapterDetails(mangaId, chapterId) {
    const data = flight(await this.get(`${SITE}/manga/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`));
    const at = data.indexOf('"pages":["');
    const pages = at >= 0 ? valueAfter(data.slice(at), '"pages":') : [];
    if (!Array.isArray(pages) || !pages.length) throw new Error('NanaseProject returned no pages for this chapter');
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`NanaseProject: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
