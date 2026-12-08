const SITE = 'https://novelasmaschafas.blogspot.com';
const LIST = '/p/mangas.html';
const POST = /^\/(\d{4})\/(\d{2})\/[^/]+\.html$/;

function original(url) {
  return String(url || '').replace(/\/[swh]\d+[^/]*\/(?=[^/]+$)/, '/s0/');
}

function thumb(url) {
  return String(url || '').replace(/\/[swh]\d+[^/]*\/(?=[^/]+$)/, '/s400/') || undefined;
}

function pathOf(href) {
  const m = /^https?:\/\/([^/]+)(\/[^?#]*)/.exec(String(href || ''));
  return m && m[1] === 'novelasmaschafas.blogspot.com' ? m[2] : null;
}

function plain(text) {
  let t = String(text || '').toLowerCase();
  try {
    t = t.normalize('NFD').replace(/[̀-ͯ]/g, '');
  } catch (e) {
  }
  return t;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  async list() {
    const $ = cheerio.load(await this.get(`${SITE}${LIST}?m=1`));
    const seen = new Set();
    return $('.post-body a.tarjeta-novel')
      .map((i, el) => {
        const id = pathOf($(el).attr('href'));
        if (!id || seen.has(id)) return null;
        seen.add(id);
        return { mangaId: id, title: $(el).find('.titulo-novel').first().text().trim() || id, image: thumb($(el).find('img').first().attr('src')), webURL: SITE + id, medium: 'comics' };
      })
      .get()
      .filter(Boolean);
  }

  async getSearchResults(request) {
    const query = plain((request && request.title) || '').trim();
    return { results: (await this.list()).filter((m) => plain(m.title).includes(query)) };
  }

  async page(mangaId) {
    return cheerio.load(await this.get(`${SITE}${mangaId}?m=1`));
  }

  async getMangaDetails(mangaId) {
    const $ = await this.page(mangaId);
    const body = $('.post-body').first();
    const text = body.text();
    const tag = /#(finalizado|en emisi[oó]n|en traducci[oó]n)/i.exec(text);
    const status = !tag ? 'UNKNOWN' : /finalizado/i.test(tag[1]) ? 'COMPLETED' : 'ONGOING';
    const synopsis = body.clone();
    synopsis.find('script, style, a').remove();
    const desc = synopsis
      .text()
      .replace(/\s*\**cap[ií]tulos:?\**\s*$/i, '')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return {
      mangaInfo: {
        title: $('.post-title').first().text().trim() || mangaId,
        image: thumb(body.find('img').first().attr('src')),
        desc: desc || $('.post-title').first().text().trim(),
        status,
        completed: status === 'COMPLETED',
        webURL: SITE + mangaId,
        medium: 'comics',
      },
    };
  }

  async getChapters(mangaId) {
    const $ = await this.page(mangaId);
    if (!$('.post-body').length) throw new Error('Novelas Chafas: the series page changed');
    const seen = new Set();
    const chapters = [];
    $('.post-body a[href]').each((i, el) => {
      const path = pathOf($(el).attr('href'));
      const m = path && POST.exec(path);
      const label = $(el).text().trim();
      if (!m || !label || seen.has(path)) return;
      seen.add(path);
      const chapter = { id: path, name: /^\d+(\.\d+)?$/.test(label) ? `Capítulo ${label}` : label, time: Date.UTC(+m[1], +m[2] - 1, 1) };
      const n = /(\d+(?:\.\d+)?)/.exec(label);
      if (n) chapter.number = parseFloat(n[1]);
      chapters.push(chapter);
    });
    return chapters.reverse();
  }

  async getChapterDetails(mangaId, chapterId) {
    const data = JSON.parse(await this.get(`${SITE}/feeds/posts/default?alt=json&path=${encodeURIComponent(chapterId)}`));
    const entry = data && data.feed && data.feed.entry && data.feed.entry[0];
    if (!entry) throw new Error('Novelas Chafas: this chapter is no longer on the blog');
    const $ = cheerio.load(`<div>${entry.content.$t}</div>`);
    const pages = [];
    $('img').each((i, el) => {
      const src = String($(el).attr('src') || '');
      const link = $(el).closest('a[href]').attr('href');
      const host = (s) => (/^https?:\/\/([^/]+)/.exec(s || '') || [])[1];
      if (!/^https?:\/\//.test(src) || (link && host(link) !== host(src))) return;
      const big = original(src);
      if (!pages.includes(big)) pages.push(big);
    });
    if (!pages.length) throw new Error('Novelas Chafas returned no pages for this chapter');
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html, application/json' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`Novelas Chafas: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
