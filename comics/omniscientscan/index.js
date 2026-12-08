const SITE = 'https://omniscan.site';
const ADULT = ['+18', 'adulto', 'hentai', 'smut', 'erotico', 'erótico'];
const SUGGESTIVE = ['ecchi', 'maduro', 'gore'];

function plain(text) {
  let t = String(text || '').toLowerCase();
  try {
    t = t.normalize('NFD').replace(/[̀-ͯ]/g, '');
  } catch (e) {
  }
  return t.trim();
}

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return undefined;
  return /^https?:\/\//.test(u) ? u : SITE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function slugOf(href) {
  const m = /\/obra\/([^/?#]+)/.exec(href || '');
  return m ? m[1] : '';
}

function dateOf(text) {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text || '');
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : undefined;
}

function ageOf(tags) {
  const low = tags.map(plain);
  if (low.some((t) => ADULT.map(plain).includes(t))) return 18;
  if (low.some((t) => SUGGESTIVE.includes(t))) return 16;
  return undefined;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  getSourceFeeds() {
    return [
      { id: 'recent', name: 'Latest' },
      { id: 'visits', name: 'Popular' },
      { id: 'chapters', name: 'Most chapters' },
    ];
  }

  async getSearchTags() {
    const $ = cheerio.load(await this.get(`${SITE}/biblioteca`));
    const seen = new Set();
    return $('[data-set=genero][data-v]')
      .map((i, el) => {
        const id = $(el).attr('data-v');
        if (!id || id === 'all' || seen.has(id)) return null;
        seen.add(id);
        return { id, label: $(el).text().trim() || id };
      })
      .get()
      .filter(Boolean);
  }

  async getSearchResults(request) {
    const query = plain(request && request.title);
    const tags = ((request && request.includedTags) || []).map((t) => t.id);
    const feed = (request && request.feed) || 'recent';
    const $ = cheerio.load(await this.get(`${SITE}/biblioteca`));
    const num = (el, name) => Number($(el).attr(name)) || 0;
    const cards = $('article.lbx-card[data-kind=serie]')
      .get()
      .filter((el) => plain($(el).attr('data-title')).includes(query))
      .filter((el) => tags.every((t) => String($(el).attr('data-genres') || '').includes(`|${t}|`)));
    const order = { visits: 'data-visits', chapters: 'data-caps' }[feed];
    cards.sort((a, b) => (order ? num(b, order) - num(a, order) : 0) || num(b, 'data-ts') - num(a, 'data-ts'));
    const results = cards
      .map((el) => {
        const card = $(el);
        const link = card.find('.lbx-info h3 a').first();
        const mangaId = slugOf(link.attr('href'));
        if (!mangaId) return null;
        return { mangaId, title: link.text().trim() || mangaId, image: absolute(card.find('.lbx-cover img').first().attr('src')), webURL: `${SITE}/obra/${mangaId}`, medium: 'comics' };
      })
      .filter(Boolean);
    return { results };
  }

  async page(mangaId) {
    return cheerio.load(await this.get(`${SITE}/obra/${encodeURIComponent(mangaId)}`));
  }

  async getMangaDetails(mangaId) {
    const $ = await this.page(mangaId);
    const detail = (label) =>
      $('.fx-dl div')
        .filter((i, el) => $(el).find('dt').first().text().includes(label))
        .first()
        .find('dd')
        .first()
        .text()
        .trim();
    const tags = detail('Género')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const badge = $('.fx-dl div').filter((i, el) => $(el).find('dt').first().text().includes('Estado')).find('.ok').first();
    let status = 'UNKNOWN';
    if (badge.length) status = badge.hasClass('end') ? 'COMPLETED' : badge.hasClass('pause') ? 'HIATUS' : 'ONGOING';
    const alt = $('p.fx-alt').first().text().trim();
    const info = {
      title: $('h1.fx-title').first().text().trim() || mangaId,
      image: absolute($('.fx-cover img.cover').first().attr('src')),
      desc: [$('#fxSynText').text().trim(), alt ? `Otros nombres: ${alt}` : ''].filter(Boolean).join('\n\n'),
      status,
      completed: status === 'COMPLETED',
      tags: [detail('Tipo')].filter(Boolean).concat(tags),
      webURL: `${SITE}/obra/${mangaId}`,
      medium: 'comics',
    };
    const age = ageOf(tags);
    if (age) info.ageRating = age;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const $ = await this.page(mangaId);
    if (!$('#chapterList').length) throw new Error('OmniscientScan: the title page has no chapter list');
    const seen = new Set();
    const chapters = [];
    $('#chapterList a.chapter').each((i, el) => {
      const row = $(el);
      const href = String(row.attr('href') || '');
      const id = href.replace(/^https?:\/\/[^/]+/, '');
      if (!id || seen.has(id)) return;
      seen.add(id);
      const title = row.find('.chapter-copy strong').first().text().trim() || id;
      const chapter = { id, name: row.hasClass('is-locked') ? `${title} (Locked)` : title };
      const number = parseFloat(row.attr('data-number'));
      if (Number.isFinite(number)) chapter.number = number;
      const time = dateOf(row.find('.chapter-date').first().attr('title'));
      if (time !== undefined) chapter.time = time;
      const by = row.find('.chapter-by').first().text().replace('◈', '').trim();
      if (by) chapter.group = by;
      chapters.push(chapter);
    });
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const $ = cheerio.load(await this.get(absolute(chapterId)));
    const pages = $('#readerImages img[data-file]')
      .map((i, el) => absolute($(el).attr('src') || $(el).attr('data-file')))
      .get()
      .filter(Boolean);
    if (!pages.length) throw new Error('OmniscientScan returned no pages for this chapter (it may be locked)');
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`OmniscientScan: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
