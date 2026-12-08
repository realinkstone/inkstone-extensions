const SITE = 'https://hmanga.asia';
const API = `${SITE}/wp-json`;
const PAGE_SIZE = 24;
const LIST_FIELDS = { _fields: 'slug,title,_links,_embedded', _embed: 'wp:featuredmedia' };

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function unescape(text) {
  return cheerio.load(`<p>${text || ''}</p>`)('p').text().trim();
}

function coverOf(post) {
  const media = post._embedded && post._embedded['wp:featuredmedia'];
  const item = media && media[0];
  if (!item) return undefined;
  const sizes = item.media_details && item.media_details.sizes;
  const medium = sizes && (sizes.medium_large || sizes.medium);
  return (medium && medium.source_url) || item.source_url;
}

function toManga(post) {
  return {
    mangaId: post.slug,
    title: unescape(post.title && post.title.rendered) || post.slug,
    image: coverOf(post),
    webURL: `${SITE}/${post.slug}/`,
    medium: 'comics',
    ageRating: 18,
  };
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.tags = null;
  }

  getSourceFeeds() {
    return [
      { id: 'latest', name: 'Latest' },
      { id: 'popular', name: 'Popular this week' },
    ];
  }

  async getSearchTags() {
    if (!this.tags) {
      const tags = [];
      for (let page = 1, last = 1; page <= last; page++) {
        const response = await this.request(`${API}/wp/v2/categories?${qs({ per_page: 100, page, hide_empty: 'true', _fields: 'id,name' })}`);
        last = Number(response.headers['x-wp-totalpages'] || response.headers['X-WP-TotalPages'] || 1);
        JSON.parse(response.data).forEach((t) => tags.push({ id: String(t.id), label: unescape(t.name) }));
      }
      this.tags = tags;
    }
    return this.tags;
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = ((request && request.title) || '').trim();
    const chosen = (request && request.includedTags) || [];
    if (!query && !chosen.length && request && request.feed === 'popular') {
      const url = `${API}/wordpress-popular-posts/v1/popular-posts?${qs(Object.assign({ range: 'last7days', limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }, LIST_FIELDS))}`;
      const posts = JSON.parse((await this.request(url)).data);
      return { results: posts.map(toManga), metadata: posts.length === PAGE_SIZE ? { page: page + 1 } : undefined };
    }
    let ids = [];
    if (chosen.length) {
      const known = await this.getSearchTags();
      ids = chosen.map((t) => {
        const found = known.find((k) => k.id === t.id || k.label === t.label || k.label === t.id);
        return found ? found.id : t.id;
      });
    }
    const params = Object.assign({ page, per_page: PAGE_SIZE }, LIST_FIELDS);
    if (query) Object.assign(params, { search: query, orderby: 'relevance' });
    if (ids.length) Object.assign(params, { 'categories[terms]': ids.join(','), 'categories[operator]': 'AND' });
    const response = await this.request(`${API}/wp/v2/posts?${qs(params)}`, true);
    if (response.status === 400 && page > 1) return { results: [] };
    if (response.status < 200 || response.status >= 300) throw new Error(`HManga: HTTP ${response.status}`);
    const last = Number(response.headers['x-wp-totalpages'] || response.headers['X-WP-TotalPages'] || 0);
    const posts = JSON.parse(response.data);
    return { results: posts.map(toManga), metadata: page < last ? { page: page + 1 } : undefined };
  }

  async post(slug, fields, embed) {
    const url = `${API}/wp/v2/posts?${qs({ slug, _fields: fields, _embed: embed })}`;
    const posts = JSON.parse((await this.request(url)).data);
    if (!posts.length) throw new Error('HManga: this title is no longer on the site');
    return posts[0];
  }

  async getMangaDetails(mangaId) {
    const post = await this.post(mangaId, 'slug,title,date_gmt,_links,_embedded', 'wp:featuredmedia,wp:term');
    const terms = [].concat(...((post._embedded && post._embedded['wp:term']) || []));
    const names = (taxonomy) => terms.filter((t) => t.taxonomy === taxonomy).map((t) => unescape(t.name));
    const info = toManga(post);
    delete info.mangaId;
    info.author = names('post_tag').join(', ') || undefined;
    info.tags = names('category');
    const series = names('series');
    info.desc = [series.length ? `Serie: ${series.join(', ')}` : '', info.author ? `Autor: ${info.author}` : '', info.tags.length ? `Etiquetas: ${info.tags.join(', ')}` : '']
      .filter(Boolean)
      .join('\n') || info.title;
    info.status = 'COMPLETED';
    info.completed = true;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const post = await this.post(mangaId, 'slug,title,date_gmt');
    const chapter = { id: post.slug, name: 'Capítulo único', number: 1 };
    const time = Date.parse(`${post.date_gmt}Z`);
    if (!Number.isNaN(time)) chapter.time = time;
    return [chapter];
  }

  async getChapterDetails(mangaId, chapterId) {
    const post = await this.post(chapterId, 'slug,content');
    const found = /pages=(\[[\s\S]*?\])/.exec((post.content && post.content.rendered) || '');
    const pages = found ? JSON.parse(found[1]) : [];
    if (!pages.length) throw new Error('HManga returned no pages for this chapter');
    return { id: chapterId, mangaId, pages };
  }

  async request(url, tolerant) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json' } }));
    if (!tolerant && (response.status < 200 || response.status >= 300)) throw new Error(`HManga: HTTP ${response.status}`);
    return response;
  }
}

module.exports = { Source };
