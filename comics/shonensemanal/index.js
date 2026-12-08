const SITE = 'https://mangas.shonensemanal.cc';

function catalogOf(html) {
  const marker = /mangaDataJson\s*=\s*"/.exec(html);
  if (!marker) throw new Error('Shonen Semanal: the home page has no catalog');
  const start = marker.index + marker[0].length;
  const end = html.indexOf(']";', start);
  if (end < 0) throw new Error('Shonen Semanal: the catalog changed');
  return JSON.parse(JSON.parse(`"${html.slice(start, end)}]"`));
}

function toManga(item) {
  return { mangaId: item.slug, title: item.name || item.slug, image: item.card_image || item.cover, webURL: `${SITE}/manga/${item.slug}`, medium: 'comics' };
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  getSourceFeeds() {
    return [
      { id: 'latest', name: 'Latest' },
      { id: 'all', name: 'All' },
    ];
  }

  async getSearchTags() {
    return [
      { id: 'Shonen', label: 'Shonen' },
      { id: 'Seinen', label: 'Seinen' },
    ];
  }

  async home() {
    const html = await this.get(SITE);
    return { html, items: catalogOf(html) };
  }

  async getSearchResults(request) {
    const query = ((request && request.title) || '').trim().toLowerCase();
    const genres = ((request && request.includedTags) || []).map((t) => String(t.id).toLowerCase());
    const { html, items } = await this.home();
    if (!query && !genres.length && request && request.feed === 'latest') {
      const $ = cheerio.load(html);
      const bySlug = new Map(items.map((i) => [i.slug, i]));
      const seen = new Set();
      const results = $('#latestCarousel .carousel-item[data-manga-slug]')
        .map((i, el) => $(el).attr('data-manga-slug'))
        .get()
        .filter((slug) => bySlug.has(slug) && !seen.has(slug) && seen.add(slug))
        .map((slug) => toManga(bySlug.get(slug)));
      return { results };
    }
    const results = items
      .filter((i) => !genres.length || genres.includes(String(i.genre_name || '').toLowerCase()))
      .filter((i) => String(i.name || '').toLowerCase().includes(query))
      .map(toManga);
    return { results };
  }

  async getMangaDetails(mangaId) {
    const { items } = await this.home();
    const item = items.find((i) => i.slug === mangaId);
    if (!item) throw new Error('Shonen Semanal: this manga is no longer on the site');
    const manga = toManga(item);
    delete manga.mangaId;
    manga.author = item.author || undefined;
    manga.tags = [item.genre_name].concat(item.tags || []).filter(Boolean);
    manga.desc = [item.description, item.year ? `Año: ${item.year}` : ''].filter(Boolean).join('\n\n') || manga.title;
    manga.status = 'UNKNOWN';
    return { mangaInfo: manga };
  }

  async getChapters(mangaId) {
    const $ = cheerio.load(await this.get(`${SITE}/manga/${encodeURIComponent(mangaId)}`));
    const seen = new Set();
    const chapters = [];
    $('a.manga-chapter-card').each((i, el) => {
      const card = $(el);
      const id = String(card.attr('href') || '').replace(/^https?:\/\/[^/]+/, '');
      if (!id || seen.has(id)) return;
      seen.add(id);
      const label = String(card.attr('data-chapter') || '').trim();
      const title = String(card.attr('data-title') || '').trim();
      const chapter = { id, name: [label ? `Capítulo ${label}` : '', title].filter(Boolean).join(': ') || id };
      const number = parseFloat(card.attr('data-sort-order'));
      if (Number.isFinite(number)) chapter.number = number;
      chapters.push(chapter);
    });
    if (!chapters.length) throw new Error('Shonen Semanal: the manga page has no chapter list');
    return chapters.reverse();
  }

  async getChapterDetails(mangaId, chapterId) {
    const $ = cheerio.load(await this.get(SITE + chapterId));
    const pages = $('img.page-img')
      .map((i, el) => String($(el).attr('data-src') || $(el).attr('src') || '').trim())
      .get()
      .filter((src) => /^https?:\/\//.test(src));
    if (!pages.length) throw new Error('Shonen Semanal: this chapter is published on a partner site, open it in the browser to read it');
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`Shonen Semanal: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
