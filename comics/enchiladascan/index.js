const ORIGIN = 'https://enchiladascan.github.io';
const SITE = `${ORIGIN}/enchiladaweb`;
const STATUS = { 'en publicación': 'ONGOING', 'en publicacion': 'ONGOING', 'en emisión': 'ONGOING', finalizado: 'COMPLETED', pausado: 'HIATUS', cancelado: 'CANCELLED' };

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return undefined;
  if (/^https?:\/\//.test(u)) return u;
  if (u.indexOf('/enchiladaweb/') === 0) return ORIGIN + u;
  return SITE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function sectionPath(item) {
  return String(item.post_url || '').replace(/^\/+|\/+$/g, '');
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.catalog = null;
  }

  async items() {
    if (!this.catalog) {
      const data = JSON.parse(await this.get(`${SITE}/catalogo.json`, 'application/json'));
      if (!data || !Array.isArray(data.items)) throw new Error('EnchiladaScan: the catalog changed');
      this.catalog = data.items;
    }
    return this.catalog;
  }

  async getSearchTags() {
    const seen = new Map();
    (await this.items()).forEach((item) =>
      (item.tags || []).forEach((t) => {
        const key = String(t).toLowerCase();
        if (!seen.has(key)) seen.set(key, { id: key, label: String(t) });
      }),
    );
    return Array.from(seen.values());
  }

  async getSearchResults(request) {
    const query = ((request && request.title) || '').trim().toLowerCase();
    const tags = ((request && request.includedTags) || []).map((t) => String(t.id).toLowerCase());
    const results = (await this.items())
      .filter((item) => String(item.title || '').toLowerCase().includes(query))
      .filter((item) => tags.every((t) => (item.tags || []).some((x) => String(x).toLowerCase() === t)))
      .map((item) => ({
        mangaId: sectionPath(item),
        title: item.title,
        image: absolute(item.portada),
        tags: item.tags || [],
        completed: item.seccion === 'terminados',
        webURL: `${SITE}/${sectionPath(item)}/`,
        medium: 'comics',
      }));
    return { results };
  }

  async page(mangaId) {
    return cheerio.load(await this.get(`${SITE}/${mangaId}/`));
  }

  async getMangaDetails(mangaId) {
    const $ = await this.page(mangaId);
    const meta = (label) => {
      const li = $('.manga-meta-list > li').filter((i, el) => $(el).text().indexOf(label) >= 0).first();
      return li.clone().children('strong').remove().end().text().trim();
    };
    const status = STATUS[meta('Estado').toLowerCase()] || 'UNKNOWN';
    const tags = meta('Género')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const people = [meta('Autor'), meta('Arte')].filter((p, i, all) => p && all.indexOf(p) === i);
    const info = {
      title: $('.manga-title').first().text().trim() || mangaId,
      image: absolute($('.manga-cover img').first().attr('src')),
      desc: $('.manga-sinopsis').first().text().trim(),
      author: people.join(', ') || undefined,
      status,
      completed: status === 'COMPLETED',
      tags,
      webURL: `${SITE}/${mangaId}/`,
      medium: 'comics',
    };
    if (tags.some((t) => /ecchi/i.test(t))) info.ageRating = 16;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const $ = await this.page(mangaId);
    if (!$('ul#chaptersList').length) throw new Error('EnchiladaScan: the series page has no chapter list');
    const seen = new Set();
    const chapters = [];
    $('ul#chaptersList > li a').each((i, el) => {
      const href = String($(el).attr('href') || '');
      const id = href.replace(/^https?:\/\/[^/]+/, '').replace(/\/$/, '');
      if (!id || seen.has(id)) return;
      seen.add(id);
      const name = $(el).find('.cap-title').first().text().trim() || id;
      const chapter = { id, name };
      const num = /(\d+(?:\.\d+)?)/.exec($(el).find('.cap-number').first().text() || name);
      if (num) chapter.number = parseFloat(num[1]);
      chapters.push(chapter);
    });
    return chapters.reverse();
  }

  async getChapterDetails(mangaId, chapterId) {
    const parts = chapterId.split('/').filter(Boolean);
    const chapter = parts.pop();
    const series = parts.pop();
    const pages = JSON.parse(await this.get(`${SITE}/assets/mangas/${encodeURIComponent(series)}/${encodeURIComponent(chapter)}/images.json`, 'application/json'));
    if (!Array.isArray(pages) || !pages.length) throw new Error('EnchiladaScan returned no pages for this chapter');
    return { id: chapterId, mangaId, pages: pages.map(absolute) };
  }

  async get(url, accept) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: accept || 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`EnchiladaScan: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
