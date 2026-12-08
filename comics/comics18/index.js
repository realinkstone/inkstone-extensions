const SITE = 'https://comics18.org';
const API = `${SITE}/wp-json/wp/v2`;
const PAGE_SIZE = 24;
const HIDDEN_TAGS = ['vip', 'lolicon', 'shotacon'];
const LIST = { _fields: 'slug,title,content,tags,_links,_embedded', _embed: 'wp:featuredmedia' };

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function unescape(text) {
  return cheerio.load(`<p>${text || ''}</p>`)('p').text().trim();
}

function imagesOf(html) {
  const $ = cheerio.load(`<div>${html || ''}</div>`);
  const pages = [];
  $('img').each((i, el) => {
    const src = String($(el).attr('data-src') || $(el).attr('src') || '').trim();
    if (/^https?:\/\//.test(src) && !pages.includes(src)) pages.push(src);
  });
  return pages;
}

function coverOf(post) {
  const media = post._embedded && post._embedded['wp:featuredmedia'];
  const item = media && media[0];
  if (item && item.source_url) {
    const sizes = item.media_details && item.media_details.sizes;
    const medium = sizes && (sizes.medium_large || sizes.medium);
    return (medium && medium.source_url) || item.source_url;
  }
  return imagesOf(post.content && post.content.rendered)[0];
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
    this.hidden = undefined;
  }

  getSourceFeeds() {
    return [{ id: 'latest', name: 'Latest' }];
  }

  async getSearchTags() {
    if (!this.tags) {
      const list = JSON.parse((await this.request(`${API}/tags?${qs({ per_page: 60, orderby: 'count', order: 'desc', _fields: 'id,name,slug' })}`)).data);
      this.tags = list.filter((t) => HIDDEN_TAGS.indexOf(t.slug) < 0).map((t) => ({ id: String(t.id), label: unescape(t.name) }));
    }
    return this.tags;
  }

  async hiddenTags() {
    if (this.hidden === undefined) {
      const found = JSON.parse((await this.request(`${API}/tags?${qs({ slug: HIDDEN_TAGS.join(','), _fields: 'id' })}`)).data);
      this.hidden = found.map((t) => t.id);
    }
    return this.hidden;
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = ((request && request.title) || '').trim();
    const chosen = (request && request.includedTags) || [];
    const params = Object.assign({ page, per_page: PAGE_SIZE, tags_exclude: (await this.hiddenTags()).join(',') }, LIST);
    if (query) Object.assign(params, { search: query, orderby: 'relevance' });
    if (chosen.length) {
      const known = await this.getSearchTags();
      params.tags = chosen
        .map((t) => {
          const found = known.find((k) => k.id === t.id || k.label === t.label || k.label === t.id);
          return found ? found.id : t.id;
        })
        .join(',');
    }
    const response = await this.request(`${API}/posts?${qs(params)}`, true);
    if (response.status === 400 && page > 1) return { results: [] };
    if (response.status < 200 || response.status >= 300) throw new Error(`Comics18: HTTP ${response.status}`);
    const last = Number(response.headers['x-wp-totalpages'] || response.headers['X-WP-TotalPages'] || 0);
    const posts = JSON.parse(response.data);
    const hidden = await this.hiddenTags();
    const shown = posts.filter((p) => !(p.tags || []).some((t) => hidden.indexOf(t) >= 0));
    return { results: shown.map(toManga), metadata: page < last ? { page: page + 1 } : undefined };
  }

  async post(slug, fields, embed) {
    const posts = JSON.parse((await this.request(`${API}/posts?${qs({ slug, _fields: `${fields},tags`, _embed: embed })}`)).data);
    if (!posts.length) throw new Error('Comics18: this comic is no longer on the site');
    const hidden = await this.hiddenTags();
    if ((posts[0].tags || []).some((t) => hidden.indexOf(t) >= 0)) throw new Error('Comics18: this comic is not available');
    return posts[0];
  }

  async getMangaDetails(mangaId) {
    const post = await this.post(mangaId, 'slug,title,content,_links,_embedded', 'wp:featuredmedia,wp:term');
    const terms = [].concat(...((post._embedded && post._embedded['wp:term']) || []));
    const names = (taxonomy) => terms.filter((t) => t.taxonomy === taxonomy).map((t) => unescape(t.name));
    const info = toManga(post);
    delete info.mangaId;
    info.tags = names('post_tag').filter((t) => t !== 'VIP');
    info.author = names('category').join(', ') || undefined;
    info.desc = [info.author ? `Artista: ${info.author}` : '', info.tags.length ? `Etiquetas: ${info.tags.join(', ')}` : ''].filter(Boolean).join('\n') || info.title;
    info.status = 'COMPLETED';
    info.completed = true;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const post = await this.post(mangaId, 'slug,date_gmt');
    const chapter = { id: post.slug, name: 'Capítulo único', number: 1 };
    const time = Date.parse(`${post.date_gmt}Z`);
    if (!Number.isNaN(time)) chapter.time = time;
    return [chapter];
  }

  async getChapterDetails(mangaId, chapterId) {
    const post = await this.post(chapterId, 'slug,content');
    const pages = imagesOf(post.content && post.content.rendered);
    if (!pages.length) throw new Error('Comics18 returned no pages for this comic');
    return { id: chapterId, mangaId, pages };
  }

  async request(url, tolerant) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json' } }));
    if (!tolerant && (response.status < 200 || response.status >= 300)) throw new Error(`Comics18: HTTP ${response.status}`);
    return response;
  }
}

module.exports = { Source };
