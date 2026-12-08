const SITE = 'https://lecturacelestialmoon.site';
const API = `${SITE}/api/index.php`;
const STATUS = { 'en emisión': 'ONGOING', finalizada: 'COMPLETED', finalizado: 'COMPLETED', 'en pausa': 'HIATUS', cancelada: 'CANCELLED' };

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return undefined;
  return /^https?:\/\//.test(u) ? u : SITE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function numberText(n) {
  return String(Number(n));
}

function timeOf(text) {
  const t = String(text || '').trim();
  if (!t) return undefined;
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(t) ? `${t.replace(' ', 'T')}-03:00` : t;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? undefined : ms;
}

function toManga(book) {
  const manga = { mangaId: book.id, title: book.title, image: absolute(book.cover), webURL: `${SITE}/obra/${book.id}`, medium: 'comics' };
  if (book.adult) manga.ageRating = 18;
  return manga;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.state = null;
    this.loadedAt = 0;
  }

  getSourceFeeds() {
    return [
      { id: 'week', name: 'Popular this week' },
      { id: 'latest', name: 'Latest' },
      { id: 'views', name: 'Most views' },
    ];
  }

  async catalog() {
    if (!this.state || Date.now() - this.loadedAt > 600000) {
      const data = JSON.parse(await this.get(`${API}?action=public`));
      if (!data || !data.state || !Array.isArray(data.state.books)) throw new Error('CelestialMoon: the catalog changed');
      this.state = data.state;
      this.loadedAt = Date.now();
    }
    return this.state;
  }

  chaptersOf(state, book) {
    const imported = (book.importedChapters || [])
      .filter((c) => c.status === 'Publicado')
      .map((c) => {
        const label = /^\d/.test(String(c.label || '')) ? `Capítulo ${String(c.label).replace(/^0+(?=\d)/, '')}` : String(c.label || `Capítulo ${numberText(c.number)}`);
        return { id: numberText(c.number), name: !c.title || label.toLowerCase().includes(String(c.title).toLowerCase()) ? label : `${label} - ${c.title}`, number: Number(c.number), time: timeOf(c.date) };
      });
    const uploaded = (state.chapters || [])
      .filter((c) => c.book === book.id && c.status === 'Publicado')
      .map((c) => ({ id: numberText(c.number), name: `Capítulo ${numberText(c.number)}${c.title ? ` - ${c.title}` : ''}`, number: Number(c.number), time: timeOf(c.date) }));
    const seen = new Set();
    return imported
      .concat(uploaded)
      .filter((c) => !seen.has(c.id) && seen.add(c.id))
      .map((c) => {
        if (c.time === undefined) delete c.time;
        return c;
      })
      .sort((a, b) => b.number - a.number);
  }

  async getSearchTags() {
    const seen = new Set();
    (await this.catalog()).books.forEach((b) => (b.genres || []).forEach((g) => seen.add(g)));
    return Array.from(seen).map((g) => ({ id: g, label: g }));
  }

  async getSearchResults(request) {
    const state = await this.catalog();
    const query = ((request && request.title) || '').trim().toLowerCase();
    const tags = ((request && request.includedTags) || []).map((t) => t.id);
    const feed = (request && request.feed) || 'week';
    let books = state.books
      .filter((b) => b.visibility === 'Publicada')
      .filter((b) => [b.title, b.alt].concat(b.genres || []).join(' ').toLowerCase().includes(query))
      .filter((b) => tags.every((t) => (b.genres || []).includes(t)));
    if (feed === 'latest') {
      const last = new Map(books.map((b) => [b.id, Math.max(0, ...this.chaptersOf(state, b).map((c) => c.time || 0))]));
      books = books.sort((a, b) => last.get(b.id) - last.get(a.id));
    } else if (feed === 'views') {
      books = books.sort((a, b) => (b.views || 0) - (a.views || 0));
    } else {
      books = books.sort((a, b) => ((b.periodViews && b.periodViews.week) || 0) - ((a.periodViews && a.periodViews.week) || 0));
    }
    return { results: books.map(toManga) };
  }

  async book(mangaId) {
    const state = await this.catalog();
    const found = state.books.find((b) => b.id === mangaId && b.visibility === 'Publicada');
    if (!found) throw new Error('CelestialMoon: this series is no longer published');
    return { state, book: found };
  }

  async getMangaDetails(mangaId) {
    const { book } = await this.book(mangaId);
    const info = toManga(book);
    delete info.mangaId;
    info.author = book.author || undefined;
    info.tags = (book.genres || []).concat(book.adult ? ['+18'] : []);
    info.status = STATUS[String(book.status || '').toLowerCase()] || 'UNKNOWN';
    info.completed = info.status === 'COMPLETED';
    info.desc = [book.ratingCount > 0 ? `★ ${book.rating}/10 · ${book.ratingCount} valoraciones` : '', String(book.synopsis || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim(), book.alt ? `Otros nombres: ${book.alt}` : '']
      .filter(Boolean)
      .join('\n\n') || info.title;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const { state, book } = await this.book(mangaId);
    return this.chaptersOf(state, book);
  }

  async getChapterDetails(mangaId, chapterId) {
    const data = JSON.parse(await this.get(`${API}?action=chapter&book=${encodeURIComponent(mangaId)}&number=${encodeURIComponent(chapterId)}`));
    const pages = ((data && data.chapter && data.chapter.pages) || []).map((p) => absolute(p && p.src)).filter(Boolean);
    if (!pages.length) throw new Error('CelestialMoon returned no pages for this chapter');
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`CelestialMoon: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
