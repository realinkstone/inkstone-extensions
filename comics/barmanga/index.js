const SITE = 'https://archiviumbar.com';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function abs(u) {
  if (!u) return undefined;
  const s = String(u).trim();
  if (!s || /^data:/i.test(s)) return undefined;
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('//')) return 'https:' + s;
  return SITE + (s.startsWith('/') ? '' : '/') + s;
}

function pickImg(img) {
  const srcset = (img.attr('data-srcset') || img.attr('srcset') || '').trim();
  if (srcset) {
    const entries = srcset
      .split(',')
      .map((part) => {
        const m = /^\s*(\S+)(?:\s+(\d+)w)?/.exec(part);
        return m ? { url: abs(m[1]), w: m[2] ? +m[2] : 9999 } : null;
      })
      .filter((x) => x && x.url)
      .sort((a, b) => a.w - b.w);
    const medium = entries.find((e) => e.w >= 180 && e.w <= 450) || entries[0];
    if (medium) return medium.url;
  }
  return abs(img.attr('data-src') || img.attr('data-lazy-src') || img.attr('src'));
}

function slugOf(href) {
  const m = /\/manga\/([^/?#]+)/i.exec(href || '');
  return m ? decodeURIComponent(m[1]) : null;
}

function parseStatus(text) {
  const s = String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (/en curso|en emision|ongoing|publicandose/.test(s)) return 'ONGOING';
  if (/finalizado|completado|completed|terminado/.test(s)) return 'COMPLETED';
  if (/pausa|hiatus|en espera/.test(s)) return 'HIATUS';
  if (/cancelado|cancelled|dropped/.test(s)) return 'CANCELLED';
  return 'UNKNOWN';
}

function parseChapterNumber(name, slug) {
  const m = /(?:cap(?:itulo)?|ch(?:apter)?|ep(?:isodio)?|#|num(?:ero)?)\s*[-._:\s]*(\d+(?:\.\d+)?)/i.exec(name || '') || /(\d+(?:\.\d+)?)/.exec(name || '') || /(\d+(?:\.\d+)?)/.exec(slug || '');
  return m ? parseFloat(m[1]) : 0;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 3 } });
  }

  getSourceFeeds() {
    return [
      { id: 'latest', name: 'Últimos' },
      { id: 'trending', name: 'Tendencias' },
      { id: 'rating', name: 'Mejor valorados' },
      { id: 'alphabet', name: 'A-Z' },
    ];
  }

  async getSearchTags() {
    if (this.tags) return this.tags;
    const $ = cheerio.load(await this.get(`${SITE}/manga/`));
    const tags = [];
    const seen = new Set();
    $('input[name="genre[]"], a[href*="/manga-genre/"]').each((i, el) => {
      const node = $(el);
      let id, label;
      if (node.is('input')) {
        id = (node.attr('value') || '').trim();
        label = node.closest('label').text().trim() || node.next('label').text().trim();
      } else {
        const m = /\/manga-genre\/([^/?#]+)/i.exec(node.attr('href') || '');
        id = m ? decodeURIComponent(m[1]) : '';
        label = node.text().replace(/\(\d+\)\s*$/, '').trim();
      }
      if (id && label && !seen.has(id)) {
        seen.add(id);
        tags.push({ id, label });
      }
    });
    this.tags = tags;
    return tags;
  }

  async getSearchResults(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    const page = (metadata && metadata.page) || 1;
    let url;
    const order = ['latest', 'trending', 'rating', 'alphabet'].includes(request && request.feed) ? request.feed : 'latest';
    const base = page > 1 ? `${SITE}/page/${page}/` : `${SITE}/`;
    if (query) {
      url = `${base}?s=${encodeURIComponent(query)}&post_type=wp-manga`;
    } else if (tags.length) {
      const genre = encodeURIComponent(tags[0].id);
      url = `${base}?s=&post_type=wp-manga&genre[]=${genre}&m_orderby=${order}`;
    } else {
      url = `${base}?s=&post_type=wp-manga&m_orderby=${order}`;
    }
    const $ = cheerio.load(await this.get(url));
    const results = [];
    const seen = new Set();
    if ($('.sr-card').length) {
      $('.sr-card').each((i, el) => {
        const card = $(el);
        const link = card.find('.sr-card-title a, .sr-card-img a').first();
        const mangaId = slugOf(link.attr('href'));
        const title = card.find('.sr-card-title').first().text().trim() || link.attr('title') || '';
        const image = pickImg(card.find('img').first());
        if (mangaId && title && !seen.has(mangaId)) {
          seen.add(mangaId);
          results.push({ mangaId, title, image, medium: 'comics', referer: `${SITE}/` });
        }
      });
    } else {
      $('#loop-content a[href*="/manga/"], .mp-grid a[href*="/manga/"]').each((i, el) => {
        const a = $(el);
        const img = a.find('img').first();
        if (!img.length) return;
        const mangaId = slugOf(a.attr('href'));
        const infoBox = a.children('div').eq(1).clone();
        infoBox.find('.mp-metarow, time, svg').remove();
        const title = (infoBox.text() || a.attr('title') || img.attr('alt') || '').replace(/\s+/g, ' ').trim();
        const image = pickImg(img);
        if (mangaId && title && !seen.has(mangaId)) {
          seen.add(mangaId);
          results.push({ mangaId, title, image, medium: 'comics', referer: `${SITE}/` });
        }
      });
    }
    const hasNext = $(`a[href*="/page/${page + 1}/"]`).length > 0 || $('a.next.page-numbers, a.nextpostslink').length > 0;
    return { results, metadata: results.length && hasNext ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE}/manga/${encodeURIComponent(mangaId)}/`;
    const $ = cheerio.load(await this.get(url));
    const title = $('h1').first().text().trim() || mangaId;
    const image = abs($('meta[property="og:image"]').attr('content')) || pickImg($('img.wp-post-image').first());
    const desc = $('.summary__content p, .description-summary p')
      .map((i, el) => $(el).text().replace(/\s+/g, ' ').trim())
      .get()
      .filter(Boolean)
      .join('\n\n');
    const tags = [];
    const seen = new Set();
    $('a[href*="/manga-genre/"]').each((i, el) => {
      const t = $(el).text().trim();
      if (t && !seen.has(t.toLowerCase())) {
        seen.add(t.toLowerCase());
        tags.push(t);
      }
    });
    const statusText = $('.post-status .summary-content, .sr-badge span').first().text().trim() || $('.summary-heading:contains("Estado")').next('.summary-content').text().trim();
    const author = $('a[href*="/manga-author/"]').map((i, el) => $(el).text().trim()).get().filter(Boolean).join(', ') || undefined;
    const artist = $('a[href*="/manga-artist/"]').map((i, el) => $(el).text().trim()).get().filter(Boolean).join(', ') || undefined;
    return {
      mangaInfo: {
        title,
        image,
        desc,
        author,
        artist,
        status: parseStatus(statusText),
        tags,
        webURL: url,
        medium: 'comics',
        referer: `${SITE}/`,
      },
    };
  }

  async getChapters(mangaId) {
    const mangaUrl = `${SITE}/manga/${encodeURIComponent(mangaId)}/`;
    let html = await this.post(`${mangaUrl}ajax/chapters/`, '', { Referer: mangaUrl }).catch(() => '');
    if (!html || !/wp-manga-chapter/.test(html)) html = await this.get(mangaUrl);
    const $ = cheerio.load(html);
    const chapters = [];
    const seen = new Set();
    $('li.wp-manga-chapter a[href]').each((i, el) => {
      const a = $(el);
      const href = a.attr('href') || '';
      const m = /\/manga\/[^/]+\/([^?#]+?)\/?$/i.exec(href);
      const chapSlug = m ? decodeURIComponent(m[1]).replace(/^\/+|\/+$/g, '') : '';
      if (!chapSlug || seen.has(chapSlug)) return;
      seen.add(chapSlug);
      const name = a.text().replace(/\s+/g, ' ').trim() || chapSlug;
      chapters.push({
        id: chapSlug,
        chapterId: chapSlug,
        name,
        number: parseChapterNumber(name, chapSlug),
      });
    });
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE}/manga/${encodeURIComponent(mangaId)}/${chapterId.split('/').map(encodeURIComponent).join('/')}/`;
    const $ = cheerio.load(await this.get(url));
    const pages = [];
    const seen = new Set();
    $('img.wp-manga-chapter-img, .reading-content img').each((i, el) => {
      const img = $(el);
      const u = abs(img.attr('data-src') || img.attr('data-lazy-src') || img.attr('src'));
      if (u && !seen.has(u)) {
        seen.add(u);
        pages.push(u);
      }
    });
    if (!pages.length) throw new Error('BarManga: chapter returned no pages');
    return { id: chapterId, mangaId, pages, referer: `${SITE}/` };
  }

  async get(url, headers = {}) {
    const res = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA, Referer: `${SITE}/`, ...headers } }));
    if (res.status < 200 || res.status >= 300) throw new Error(`BarManga: HTTP ${res.status} from ${url}`);
    return String(res.data);
  }

  async post(url, body, headers = {}) {
    const res = await this.requests.schedule(App.createRequest({ url, method: 'POST', body, headers: { 'User-Agent': UA, Referer: `${SITE}/`, 'X-Requested-With': 'XMLHttpRequest', ...headers } }));
    if (res.status < 200 || res.status >= 300) throw new Error(`BarManga: HTTP ${res.status} from ${url}`);
    return String(res.data);
  }
}

module.exports = { Source };
