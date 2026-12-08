const SITE = 'https://saycomic.com';
const LANG = 'es';
const BASE = `${SITE}/${LANG}`;

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return undefined;
  return /^https?:\/\//.test(u) ? u : SITE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function slugOf(href) {
  const m = /\/series\/([^/?#]+)/.exec(String(href || ''));
  return m ? m[1] : '';
}

function statusOf(text) {
  const t = String(text || '').toLowerCase();
  if (/curso|emisi|ongoing|publica/.test(t)) return 'ONGOING';
  if (/complet|finaliz|terminad/.test(t)) return 'COMPLETED';
  if (/pausa|hiatus/.test(t)) return 'HIATUS';
  if (/cancel|abandon/.test(t)) return 'CANCELLED';
  return 'UNKNOWN';
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.lastChapter = 0;
  }

  getSourceFeeds() {
    return [
      { id: 'popular', name: 'Popular' },
      { id: 'latest', name: 'Latest' },
    ];
  }

  async getSearchTags() {
    const $ = cheerio.load(await this.get(`${BASE}/series`));
    return $('select[name=genre] option')
      .map((i, el) => {
        const id = String($(el).attr('value') || '').trim();
        return id ? { id, label: $(el).text().trim() || id } : null;
      })
      .get()
      .filter(Boolean);
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    let url;
    if (tags.length) url = `${BASE}/genres/${encodeURIComponent(tags[0].id)}`;
    else if (query) url = `${BASE}/series`;
    else url = `${BASE}/${request && request.feed === 'latest' ? 'latest' : 'popular'}`;
    const params = [];
    if (query) params.push(`q=${encodeURIComponent(query)}`);
    if (page > 1) params.push(`page=${page}`);
    const $ = cheerio.load(await this.get(params.length ? `${url}?${params.join('&')}` : url));
    const results = $('article.series-card')
      .map((i, el) => {
        const link = $(el).find('.series-card-body h2 a').first();
        const mangaId = slugOf(link.attr('href'));
        if (!mangaId) return null;
        return { mangaId, title: link.text().trim() || mangaId, image: absolute($(el).find('.series-card-cover img, a img').first().attr('src')), webURL: `${BASE}/series/${mangaId}`, medium: 'comics' };
      })
      .get()
      .filter(Boolean);
    const more = $('nav.pagination > span + a').length > 0;
    return { results, metadata: more && results.length ? { page: page + 1 } : undefined };
  }

  async page(mangaId) {
    return cheerio.load(await this.get(`${BASE}/series/${encodeURIComponent(mangaId)}`));
  }

  async getMangaDetails(mangaId) {
    const $ = await this.page(mangaId);
    const rows = $('.series-v72-meta-row strong.series-creator-links');
    const people = [rows.eq(0), rows.eq(1)]
      .map((r) => r.find('a').map((i, a) => $(a).text().trim()).get().filter((n) => n && !/^updating$/i.test(n)).join(', '))
      .filter((p, i, all) => p && all.indexOf(p) === i);
    const type = $('.series-v72-meta-pair > div:nth-child(2) strong').first().text().trim();
    const tags = [type].concat($('.series-v72-genres a').map((i, a) => $(a).text().trim()).get()).filter((t, i, all) => t && all.indexOf(t) === i);
    const status = statusOf($('.series-v72-meta-pair > div:first-child strong').first().text());
    const alt = $('.series-v72-alt').first().text().trim();
    const info = {
      title: $('h1').first().clone().children().remove().end().text().trim() || mangaId,
      image: absolute($('.series-v72-cover img').first().attr('src')),
      desc: [$('.series-v72-description').first().text().trim(), alt && !/updating/i.test(alt) ? `Otros nombres: ${alt}` : ''].filter(Boolean).join('\n\n'),
      author: people.join(', ') || undefined,
      status,
      completed: status === 'COMPLETED',
      tags,
      webURL: `${BASE}/series/${mangaId}`,
      medium: 'comics',
    };
    if (tags.some((t) => /^(adulto|smut|hentai|\+18|mature|maduro)$/i.test(t))) info.ageRating = 18;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const $ = await this.page(mangaId);
    const seen = new Set();
    const chapters = [];
    $('.series-v72-chapter-list > a.series-v72-chapter-row').each((i, el) => {
      const row = $(el);
      const id = String(row.attr('href') || '').replace(/^https?:\/\/[^/]+/, '');
      if (!id || seen.has(id)) return;
      seen.add(id);
      const name = row.find('.series-chapter-number-text').first().text().trim() || id;
      const chapter = { id, name: row.find('.chapter-mini-lock').length ? `${name} (Locked, VIP)` : name };
      const number = parseFloat(row.attr('data-chapter-number'));
      if (Number.isFinite(number)) chapter.number = number;
      const time = Date.parse(row.find('time').first().attr('datetime') || '');
      if (!Number.isNaN(time)) chapter.time = time;
      chapters.push(chapter);
    });
    if (!chapters.length && !$('.series-v72-chapter-list').length) throw new Error('SayComic: the series page has no chapter list');
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const wait = this.lastChapter + 6000 - Date.now();
    this.lastChapter = Math.max(Date.now(), this.lastChapter + 6000);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    const $ = cheerio.load(await this.get(absolute(chapterId)));
    const pages = $('.reader-pages > img')
      .map((i, el) => absolute($(el).attr('src') || $(el).attr('data-src')))
      .get()
      .filter(Boolean);
    if (!pages.length) throw new Error('SayComic returned no pages for this chapter (it may be VIP)');
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`SayComic: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
