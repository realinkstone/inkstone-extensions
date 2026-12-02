const SITE = 'https://zonatmo.org';

const PAGE_CACHE_MS = 5 * 60 * 1000;

function libraryPath(href) {
  const match = /\/library\/([^?#]+)/.exec(href || '');
  return match ? match[1] : null;
}

function dateOf(text) {
  const match = /(\d{2})\/(\d{2})\/(\d{4})/.exec(text || '');
  return match ? Date.UTC(+match[3], +match[2] - 1, +match[1]) : undefined;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.pages = new Map();
    this.genres = null;
  }

  getSourceFeeds() {
    return [
      { id: 'likes_count', name: 'Popular' },
      { id: 'creation', name: 'Newest' },
    ];
  }

  async getSearchTags() {
    if (!this.genres) {
      this.genres = (async () => {
        const $ = cheerio.load(await this.get(`${SITE}/biblioteca`));
        return $('input[name="genders[]"]')
          .map((i, el) => ({ id: $(el).attr('value'), label: $(`label[for="${$(el).attr('id')}"]`).text().trim() }))
          .get()
          .filter((tag) => tag.id && tag.label);
      })();
      this.genres.catch(() => {
        this.genres = null;
      });
    }
    return this.genres;
  }

  async getSearchResults(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    const page = (metadata && metadata.page) || 1;
    const order = request && request.feed === 'creation' && !query ? 'creation' : 'likes_count';
    const genres = tags.map((tag) => `&genders[]=${encodeURIComponent(tag.id)}`).join('');
    const url = `${SITE}/biblioteca?title=${encodeURIComponent(query)}&filter_by=title&order_item=${order}&order_dir=desc&_pg=1&page=${page}${genres}`;
    const html = JSON.parse(await this.get(url, { 'X-Requested-With': 'XMLHttpRequest', Referer: `${SITE}/biblioteca`, Accept: 'application/json' })).html;
    const $ = cheerio.load(html || '');
    const results = $('#library-grid .element')
      .map((i, el) => {
        const link = $(el).find('a[href*="/library/"]').first();
        const mangaId = libraryPath(link.attr('href'));
        const heading = link.find('.thumbnail-title h4');
        const title = (heading.attr('title') || heading.text()).trim();
        const image = link.find('img.cover-bg-img').attr('src') || link.find('.thumbnail.book').attr('data-bg');
        return mangaId && title ? { mangaId, title, image, medium: 'comics' } : null;
      })
      .get()
      .filter(Boolean);
    const next = $('a[rel="next"]').length || $('.pagination a').filter((i, el) => /Siguiente|›/.test($(el).text())).length;
    return { results, metadata: results.length && next ? { page: page + 1 } : undefined };
  }

  titlePage(mangaId) {
    const cached = this.pages.get(mangaId);
    if (cached && Date.now() - cached.at < PAGE_CACHE_MS) return cached.promise;
    const promise = this.get(`${SITE}/library/${mangaId}`);
    this.pages.set(mangaId, { at: Date.now(), promise });
    promise.catch(() => this.pages.delete(mangaId));
    return promise;
  }

  async getMangaDetails(mangaId) {
    const $ = cheerio.load(await this.titlePage(mangaId));
    const after = (label) => $('h5.element-subtitle').filter((i, el) => $(el).text().trim() === label).first().next();
    const fact = (label) => {
      const dd = $('dl.zt-hd__facts div').filter((i, el) => $(el).find('dt').first().text().trim().toLowerCase() === label).first().find('dd');
      return dd.find('a').map((i, el) => $(el).text().trim()).get().join(', ') || dd.text().trim();
    };
    const people = (label, newLabel) => fact(newLabel) || after(label).find('a').map((i, el) => $(el).text().trim()).get().join(', ') || undefined;
    const status = ($('.zt-hd__state').first().text() || after('Estado').text()).trim().toLowerCase();
    const title = $('h1.zt-hd__title').first().text().trim()
      || $('h1.element-title').first().contents().filter((i, node) => node.type === 'text').text().trim()
      || mangaId;
    let tags = $('.zt-hd__genre').map((i, el) => $(el).text().trim()).get().filter(Boolean);
    if (tags.length === 0) tags = $('.element-header-content-text a[href*="/tag/"]').map((i, el) => $(el).text().trim()).get().filter(Boolean);
    const info = {
      title,
      image: $('.zt-hd__cover img').attr('src') || $('meta[property="og:image"]').attr('content') || $('img.book-thumbnail').attr('src'),
      desc: $('#manga-synopsis').text().trim(),
      author: people('Autor/es', 'autor'),
      artist: people('Artista/s', 'artista'),
      status: /emisi|public[aá]ndose|publicando/.test(status) ? 'ONGOING' : /complet|finaliz/.test(status) ? 'COMPLETED' : /pausa|hiatus/.test(status) ? 'HIATUS' : /cancel/.test(status) ? 'CANCELLED' : 'UNKNOWN',
      tags,
      webURL: `${SITE}/library/${mangaId}`,
      medium: 'comics',
    };
    const plain = tags.map((t) => t.toLowerCase());
    if (plain.some((t) => /^(\+?18\+?|adulto|hentai|erotico|erotica|er\u00f3tico|smut)$/.test(t))) info.ageRating = 18;
    else if (plain.some((t) => /^(maduro|ecchi)$/.test(t))) info.ageRating = 16;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const $ = cheerio.load(await this.titlePage(mangaId));
    const chapters = $('li.upload-link')
      .map((i, row) => {
        const number = $(row).attr('data-chapter-number');
        const time = dateOf($(row).find('.text-muted.small').first().text());
        return $(row)
          .find('a[href*="/view_uploads/"]')
          .map((j, link) => {
            const id = /view_uploads\/(\d+)/.exec($(link).attr('href'))[1];
            const group = $(link).parent().find('a[href*="/groups/"]').first().text().trim();
            return { id, chapterId: id, name: `Capítulo ${number}`, number: Number.isFinite(+number) ? +number : undefined, group: group || undefined, time };
          })
          .get();
      })
      .get();
    return Array.from(new Map(chapters.map((chapter) => [chapter.id, chapter])).values());
  }

  async getChapterDetails(mangaId, chapterId) {
    const $ = cheerio.load(await this.get(`${SITE}/view_uploads/${encodeURIComponent(chapterId)}`));
    const pages = $('#reader-wrap img.reader-image')
      .map((i, el) => $(el).attr('src'))
      .get()
      .filter((src) => /^https?:\/\//.test(src));
    return { id: chapterId, mangaId, pages };
  }

  async get(url, headers) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: headers || { Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`ZonaTMO: HTTP ${response.status} from ${url}`);
    return String(response.data);
  }
}

module.exports = { Source };
