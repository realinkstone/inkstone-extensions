const SITE = 'https://fokascans.pages.dev';
const API = 'https://fokascans-api.themadrefoka.workers.dev/';
const STATUS = { 'en emisión': 'ONGOING', 'en emision': 'ONGOING', finalizado: 'COMPLETED', completado: 'COMPLETED', pausado: 'HIATUS', cancelado: 'CANCELLED' };

function readable(entry) {
  return entry && entry.type === 'manga';
}

function chapterName(entry, c) {
  if (entry.type === 'sbs') return String(c.title || `SBS ${c.number || c.id}`);
  const base = `Capítulo ${c.number || c.id}`;
  return c.title ? `${base}: ${c.title}` : base;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.library = null;
    this.loadedAt = 0;
  }

  async entries() {
    if (!this.library || Date.now() - this.loadedAt > 600000) {
      const response = await this.requests.schedule(App.createRequest({ url: API, method: 'GET', headers: { Accept: 'application/json' } }));
      if (response.status < 200 || response.status >= 300) throw new Error(`FokaScans: HTTP ${response.status}`);
      const data = JSON.parse(response.data);
      if (!data || !Array.isArray(data.library)) throw new Error('FokaScans: the library answer changed');
      this.library = data.library.filter(readable);
      this.loadedAt = Date.now();
    }
    return this.library;
  }

  async entry(mangaId) {
    const found = (await this.entries()).find((e) => e.id === mangaId);
    if (!found) throw new Error('FokaScans: this series is no longer in the library');
    return found;
  }

  async getSearchResults(request) {
    const query = ((request && request.title) || '').trim().toLowerCase();
    const results = (await this.entries())
      .filter((e) => [e.title].concat(e.altTitles || []).some((t) => String(t).toLowerCase().includes(query)))
      .map((e) => ({ mangaId: e.id, title: e.title, image: e.cover, tags: e.tags || [], webURL: `${SITE}/${e.type === 'sbs' ? 'sbs' : 'manga'}/${e.id}`, medium: 'comics' }));
    return { results };
  }

  async getMangaDetails(mangaId) {
    const e = await this.entry(mangaId);
    const status = STATUS[String(e.status || '').toLowerCase()] || 'UNKNOWN';
    const alt = (e.altTitles || []).filter(Boolean);
    return {
      mangaInfo: {
        title: e.title,
        image: e.cover,
        desc: [String(e.synopsis || '').trim(), alt.length ? `Otros nombres: ${alt.join(', ')}` : ''].filter(Boolean).join('\n\n') || e.title,
        status,
        completed: status === 'COMPLETED',
        tags: e.tags || [],
        webURL: `${SITE}/${e.type === 'sbs' ? 'sbs' : 'manga'}/${e.id}`,
        medium: 'comics',
      },
    };
  }

  async getChapters(mangaId) {
    const e = await this.entry(mangaId);
    return (e.chapters || [])
      .filter((c) => c && c.id && Array.isArray(c.pages) && c.pages.length)
      .map((c) => {
        const chapter = { id: String(c.id), name: chapterName(e, c) };
        const n = parseFloat(c.number);
        if (Number.isFinite(n)) chapter.number = n;
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(c.releasedAt || '');
        if (m) chapter.time = Date.UTC(+m[1], +m[2] - 1, +m[3]);
        return chapter;
      });
  }

  async getChapterDetails(mangaId, chapterId) {
    const e = await this.entry(mangaId);
    const c = (e.chapters || []).find((x) => String(x.id) === String(chapterId));
    if (!c || !c.pages || !c.pages.length) throw new Error('FokaScans returned no pages for this chapter');
    return { id: chapterId, mangaId, pages: c.pages };
  }
}

module.exports = { Source };
