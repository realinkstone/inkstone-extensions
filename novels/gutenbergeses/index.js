const SITE = 'https://www.gutenberg.org';

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.books = new Map();
  }

  getSourceFeeds() {
    return [
      { id: 'downloads', name: 'Popular' },
      { id: 'release_date', name: 'Newest' },
      { id: 'title', name: 'A-Z' },
    ];
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') return { results: [] };
    const start = (metadata && metadata.start) || 1;
    const words = ((request && request.title) || '').trim();
    const sort = (request && request.feed && request.feed !== 'recent' ? request.feed : 'downloads');
    const url = `${SITE}/ebooks/search/?${qs({ query: `${words} l.es`.trim(), sort_order: sort, start_index: start > 1 ? start : '' })}`;
    const $ = cheerio.load(await this.get(url));
    const results = $('li.booklink a.link')
      .map((i, el) => {
        const id = (/\/ebooks\/(\d+)/.exec($(el).attr('href') || '') || [])[1];
        if (!id) return null;
        return {
          mangaId: id,
          title: clean($(el).find('.title').text()).replace(/\s*\(Spanish\)$/, ''),
          author: clean($(el).find('.subtitle').text()) || undefined,
          image: `${SITE}/cache/epub/${id}/pg${id}.cover.medium.jpg`,
          webURL: `${SITE}/ebooks/${id}`,
          medium: 'novel',
        };
      })
      .get()
      .filter(Boolean);
    const more = $(`a[href*="start_index=${start + results.length}"]`).length > 0;
    return { results, metadata: more && results.length ? { start: start + results.length } : undefined };
  }

  async getMangaDetails(mangaId) {
    const $ = cheerio.load(await this.get(`${SITE}/ebooks/${encodeURIComponent(mangaId)}`));
    const rows = (label) =>
      $('table.bibrec tr, table tr')
        .filter((i, el) => clean($(el).find('th').first().text()) === label)
        .map((i, el) => clean($(el).find('td').first().text()))
        .get()
        .filter(Boolean);
    const people = rows('Author').map((a) => {
      const name = a.replace(/,\s*-?\d{3,4}\??-?\d{0,4}\??\s*$/, '');
      const parts = name.split(', ');
      return parts.length === 2 ? `${parts[1]} ${parts[0]}` : name;
    });
    const subjects = rows('Subject');
    const summary = rows('Summary')[0];
    return {
      mangaInfo: {
        title: rows('Title')[0] || clean($('h1').first().text()) || mangaId,
        image: `${SITE}/cache/epub/${mangaId}/pg${mangaId}.cover.medium.jpg`,
        author: people.join(', ') || undefined,
        desc: summary || subjects.join(' · ') || rows('Title')[0] || mangaId,
        tags: subjects.slice(0, 12),
        status: 'COMPLETED',
        completed: true,
        webURL: `${SITE}/ebooks/${mangaId}`,
        medium: 'novel',
      },
    };
  }

  async parsed(mangaId) {
    const cached = this.books.get(mangaId);
    if (cached && Date.now() - cached.at < 600000) return cached.chapters;
    const $ = cheerio.load(await this.get(`${SITE}/cache/epub/${encodeURIComponent(mangaId)}/pg${encodeURIComponent(mangaId)}-images.html`));
    $('#pg-header, #pg-footer, section.pg-boilerplate, script, style').remove();
    const chapters = [];
    let part = '';
    let current = { title: 'Inicio', text: [] };
    $('body')
      .find('h1, h2, h3, p')
      .each((i, el) => {
        const tag = el.tagName || el.name;
        const text = clean($(el).text());
        if (!text) return;
        if (tag === 'p') {
          current.text.push(text);
          return;
        }
        if (current.text.length) chapters.push(current);
        if (tag === 'h2' || tag === 'h1') part = text;
        current = { title: tag === 'h3' && part ? `${part} - ${text}` : text, text: [] };
      });
    if (current.text.length) chapters.push(current);
    if (!chapters.length) throw new Error('Project Gutenberg: this book has no readable text in HTML');
    this.books.set(mangaId, { at: Date.now(), chapters });
    return chapters;
  }

  async getChapters(mangaId) {
    const chapters = await this.parsed(mangaId);
    return chapters.map((c, i) => ({ id: String(i), name: c.title.slice(0, 120), number: i + 1 })).reverse();
  }

  async getChapterDetails(mangaId, chapterId) {
    const chapter = (await this.parsed(mangaId))[Number(chapterId)];
    if (!chapter) throw new Error('Project Gutenberg: this chapter is no longer in the book');
    return { id: chapterId, mangaId, pages: [], text: chapter.text.join('\n\n') };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`Project Gutenberg: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
