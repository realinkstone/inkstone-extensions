const SITE = 'https://lectortmo.vip';
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const STATUS = { 'en emisión': 'ONGOING', finalizado: 'COMPLETED', 'en pausa': 'HIATUS', descontinuado: 'CANCELLED', 'no publicado': 'UNKNOWN' };
const ADULT = ['erotica', 'erótica', 'hentai', 'smut', 'adulto', '+18'];
const SUGGESTIVE = ['ecchi', 'maduro', 'mature', 'gore'];

function form(params) {
  return Object.keys(params)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function slugOf(href, kind) {
  const m = new RegExp(`/${kind}/([^/?#]+)`).exec(href || '');
  return m ? m[1] : '';
}

function seg(piece) {
  let text = String(piece);
  try {
    text = decodeURIComponent(text);
  } catch (e) {
  }
  return encodeURIComponent(text);
}

function ageOf(tags) {
  const low = tags.map((t) => t.toLowerCase());
  if (low.some((t) => ADULT.includes(t))) return 18;
  if (low.some((t) => SUGGESTIVE.includes(t))) return 16;
  return undefined;
}

function dateOf(text) {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text || '');
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : undefined;
}

function image(src) {
  const url = String(src || '').trim();
  return url.replace(/^https:\/\/myanimelist\.net\/images\//, 'https://cdn.myanimelist.net/images/');
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.nonce = null;
    this.genres = null;
  }

  getSourceFeeds() {
    return [
      { id: 'views', name: 'Popular' },
      { id: 'date', name: 'Latest' },
      { id: 'title', name: 'A-Z' },
    ];
  }

  async getSearchTags() {
    if (!this.genres) {
      const $ = cheerio.load(await this.get(`${SITE}/manga/`));
      this.genres = $('#filter-genre option')
        .map((i, el) => {
          const value = String($(el).attr('value') || '');
          if (!value) return null;
          let id = value;
          try {
            id = decodeURIComponent(value);
          } catch (e) {
          }
          return { id, label: $(el).text().trim() };
        })
        .get()
        .filter(Boolean);
    }
    return this.genres;
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    const feed = request && request.feed && request.feed !== 'recent' ? request.feed : query ? 'views' : 'date';
    let genre = '';
    if (tags.length) {
      const known = await this.getSearchTags();
      const wanted = tags[0];
      const match = known.find((g) => g.id === wanted.id || g.label === wanted.label || g.label === wanted.id);
      genre = match ? match.id : wanted.id;
    }
    const params = { paged: page, orderby: feed, search: query, genre, media_type: '', demographic: '', status: '' };
    const data = await this.archive(params);
    const $ = cheerio.load(`<div>${data.html}</div>`);
    const seen = new Set();
    const results = [];
    $('div.manga-card-wrapper > a').each((i, el) => {
      const card = $(el);
      const mangaId = slugOf(card.attr('href'), 'manga');
      if (!mangaId || seen.has(mangaId)) return;
      seen.add(mangaId);
      results.push({
        mangaId,
        title: card.find('h3.manga-title').first().text().trim() || mangaId,
        image: image(card.find('.manga-cover-wrap img').first().attr('src')),
        webURL: `${SITE}/manga/${mangaId}/`,
        medium: 'comics',
      });
    });
    const more = $('#manga-pagination a.next').length > 0;
    return { results, metadata: more && results.length ? { page: page + 1 } : undefined };
  }

  async archive(params) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!this.nonce || attempt > 0) {
        const page = await this.get(`${SITE}/manga/`);
        const m = /nonce:\s*"(\w+)"/.exec(page);
        if (!m) throw new Error('LectorTMO: the catalog page has no search key');
        this.nonce = m[1];
      }
      const response = await this.requests.schedule(
        App.createRequest({
          url: `${SITE}/wp-admin/admin-ajax.php`,
          method: 'POST',
          headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Referer: `${SITE}/manga/` },
          body: form(Object.assign({ action: 'mn_archive_filter', nonce: this.nonce }, params)),
        }),
      );
      if (response.status === 403 && attempt === 0) continue;
      if (response.status < 200 || response.status >= 300) throw new Error(`LectorTMO: HTTP ${response.status}`);
      const json = JSON.parse(response.data);
      if (!json || !json.data || typeof json.data.html !== 'string') throw new Error('LectorTMO: the catalog answer changed');
      return json.data;
    }
    throw new Error('LectorTMO: the catalog refused the search key');
  }

  async page(mangaId) {
    return cheerio.load(await this.get(`${SITE}/manga/${seg(mangaId)}/`));
  }

  async getMangaDetails(mangaId) {
    const $ = await this.page(mangaId);
    const head = $('main h1').first();
    const badges = head.parent().children('div').first().children('span').map((i, el) => $(el).text().trim()).get();
    const status = badges.map((b) => STATUS[b.toLowerCase()]).find(Boolean) || 'UNKNOWN';
    const tags = badges
      .filter((b) => !(b.toLowerCase() in STATUS))
      .concat($('main a[href*="/manga-genre/"]').map((i, el) => $(el).text().trim()).get())
      .filter((t, i, all) => t && all.indexOf(t) === i);
    const synopsis = $('main h2').filter((i, el) => /^Sinopsis/.test($(el).text().trim())).first().next('div');
    const full = synopsis.find('[data-syn-full]').first();
    const desc = (full.length ? full : synopsis)
      .find('p')
      .map((i, el) => $(el).text().trim())
      .get()
      .filter(Boolean)
      .join('\n\n');
    const info = {
      title: head.text().trim() || mangaId,
      image: image($('main section img').first().attr('src')),
      desc,
      status,
      completed: status === 'COMPLETED',
      tags,
      author: $('a[href^="/grupo/"] p.font-bold, a[href*="/grupo/"] p.font-bold').first().text().trim() || undefined,
      webURL: `${SITE}/manga/${mangaId}/`,
      medium: 'comics',
    };
    const age = ageOf(tags);
    if (age) info.ageRating = age;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const $ = await this.page(mangaId);
    const group = $('a[href*="/grupo/"] p.font-bold').first().text().trim();
    const seen = new Set();
    const chapters = [];
    $('#mn-chapters-list a.chapter-card').each((i, el) => {
      const row = $(el);
      const id = slugOf(row.attr('href'), 'manga-chapter');
      if (!id || seen.has(id)) return;
      seen.add(id);
      const name = row.find('span.font-bold').first().text().trim() || id;
      const chapter = { id, name };
      const num = /(\d+(?:\.\d+)?)/.exec(name);
      if (num) chapter.number = parseFloat(num[1]);
      const time = dateOf(row.children('div').last().find('span').first().text());
      if (time !== undefined) chapter.time = time;
      if (group) chapter.group = group;
      chapters.push(chapter);
    });
    if (chapters.length === 0 && $('#mn-chapters-list').length === 0) throw new Error('LectorTMO: the title page has no chapter list');
    return chapters.reverse();
  }

  async getChapterDetails(mangaId, chapterId) {
    const $ = cheerio.load(await this.get(`${SITE}/manga-chapter/${seg(chapterId)}/`));
    const pages = $('main#reader-strip img, #reader-strip img')
      .map((i, el) => String($(el).attr('data-src') || $(el).attr('src') || '').trim())
      .get()
      .filter((src) => /^https?:\/\//.test(src));
    if (pages.length === 0) throw new Error('LectorTMO returned no pages for this chapter');
    return { id: chapterId, mangaId, pages: pages.filter((src, i) => pages.indexOf(src) === i) };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA, Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`LectorTMO: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
