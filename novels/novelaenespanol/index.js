const SITE = 'https://novelaenespanol.com';
const THEME = `${SITE}/wp-content/themes/ranobe-novels/template-parts`;
const TAG_AGE = { adult: 18, mature: 16, ecchi: 16 };

function slugOf(href) {
  const match = /\/novela-ligera\/([^/?#]+)\/?$/.exec(href || '');
  return match ? match[1] : null;
}

function statusOf(text) {
  const status = (text || '').toLowerCase();
  if (/terminad|complet/.test(status)) return 'COMPLETED';
  if (/proceso|curso|emisi/.test(status)) return 'ONGOING';
  return 'UNKNOWN';
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 0.25 } });
    this.tagList = null;
  }

  getSourceFeeds() {
    return [{ id: 'all', name: 'All novels' }];
  }

  async getSearchTags() {
    if (this.tagList) return this.tagList;
    const list = JSON.parse(await this.send(`${THEME}/queries/tags-select-query.php`, 'POST'));
    this.tagList = list
      .filter((item) => item && item.slug && item.name)
      .map((item) => ({ id: String(item.slug), label: String(item.name).trim() }));
    return this.tagList;
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') return { results: [] };
    const query = ((request && request.title) || '').trim().toLowerCase();
    const tagIds = ((request && request.includedTags) || []).map((tag) => tag && tag.id).filter(Boolean);
    if (tagIds.length) return this.searchByTags(tagIds, (metadata && metadata.page) || 1);
    if (query) {
      const all = JSON.parse(await this.send(`${THEME}/queries/categories-select-query.php`, 'POST'));
      const results = all
        .filter((item) => `${item.name} ${item.slug}`.toLowerCase().includes(query))
        .map((item) => ({ mangaId: item.slug, title: item.name.trim(), medium: 'novel' }));
      return { results };
    }
    const page = (metadata && metadata.page) || 1;
    return this.readListing(await this.send(`${SITE}/todas-las-novelas/page/${page}/`), page, 0);
  }

  async searchByTags(tagIds, page) {
    const slugs = tagIds.map((id) => (/^[A-Za-z0-9%_.-]+$/.test(String(id)) ? String(id) : encodeURIComponent(String(id))));
    const response = await this.call(`${SITE}/novelas-ligeras/${slugs.join('+')}/page/${page}/`, 'GET');
    if (response.status === 404) return { results: [] };
    if (response.status < 200 || response.status >= 300) throw new Error(`Novela en Español: HTTP ${response.status} from the genre list`);
    const age = Math.max(0, ...tagIds.map((id) => TAG_AGE[String(id).toLowerCase()] || 0));
    return this.readListing(String(response.data), page, age);
  }

  readListing(html, page, age) {
    const $ = cheerio.load(html);
    const results = $('article')
      .map((i, el) => {
        const link = $(el).find('.card-title a').first();
        const mangaId = slugOf(link.attr('href'));
        const title = link.text().trim();
        if (!mangaId || !title) return null;
        const card = { mangaId, title, image: $(el).find('img').first().attr('src'), medium: 'novel' };
        if (age) card.ageRating = age;
        return card;
      })
      .get()
      .filter(Boolean);
    const wanted = `/page/${page + 1}/`;
    const next = $('.pagination a').filter((i, el) => ($(el).attr('href') || '').endsWith(wanted)).length;
    return { results, metadata: results.length && next ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const $ = cheerio.load(await this.send(`${SITE}/novela-ligera/${mangaId}/`));
    return {
      mangaInfo: {
        title: $('.category-title').first().text().trim() || mangaId,
        image: $('img[itemprop="image"]').first().attr('src'),
        desc: $('.category-exerpt').first().text().trim(),
        author: $('.cat-author [itemprop="creator"]').first().text().trim() || undefined,
        status: statusOf($('.cat-status').first().text()),
        tags: $('.post_tags a').map((i, el) => $(el).text().trim()).get().filter(Boolean),
        webURL: `${SITE}/novela-ligera/${mangaId}/`,
        medium: 'novel',
      },
    };
  }

  async getChapters(mangaId) {
    const $ = cheerio.load(await this.send(`${SITE}/novela-ligera/${mangaId}/`));
    const data = $('.js-cat-data').first();
    const category = data.attr('data-category');
    const slug = data.attr('data-slug') || mangaId;
    const count = Number(data.attr('data-count')) || 5000;
    if (!category) throw new Error('Novela en Español: this novel has no chapter list');
    const body = `cat_id=${encodeURIComponent(category)}&limit=${count + 50}&offset=0`;
    const posts = JSON.parse(await this.send(`${THEME}/category/chapters-query.php`, 'POST', body)) || [];
    return posts.map((post, i) => {
      const found = /cap[ií]tulo\s+(\d+(?:\.\d+)?)/i.exec(post.post_title);
      const chapterId = `${slug}/novela-ligera/${post.post_name}`;
      return { id: chapterId, chapterId, name: post.post_title.trim(), number: found ? +found[1] : posts.length - i };
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const $ = cheerio.load(await this.send(`${SITE}/${chapterId}/`));
    const paragraphs = $('.js-full-content')
      .first()
      .find('p')
      .map((i, el) => $(el).text().replace(/\s+/g, ' ').trim())
      .get()
      .filter(Boolean);
    if (!paragraphs.length) throw new Error('Novela en Español: the chapter has no text');
    return { id: chapterId, mangaId, pages: [], text: paragraphs.join('\n\n') };
  }

  async call(url, method, body) {
    const headers = method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'XMLHttpRequest' } : { Accept: 'text/html' };
    return this.requests.schedule(App.createRequest({ url, method: method || 'GET', headers, body }));
  }

  async send(url, method, body) {
    const response = await this.call(url, method, body);
    if (response.status < 200 || response.status >= 300) throw new Error(`Novela en Español: HTTP ${response.status} from ${url}`);
    return String(response.data);
  }
}

module.exports = { Source };
