const SITE = 'https://es.xkcd.com';
const COVER = 'https://es.xkcd.com/images/rebufo.png';

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  async getSearchResults(request) {
    const query = ((request && request.title) || '').trim().toLowerCase();
    if (query && !'xkcd en español'.includes(query) && !'xkcd'.includes(query)) return { results: [] };
    return { results: [{ mangaId: 'xkcd', title: 'xkcd en español', image: COVER, webURL: `${SITE}/`, medium: 'comics' }] };
  }

  async getMangaDetails() {
    return {
      mangaInfo: {
        title: 'xkcd en español',
        image: COVER,
        desc: 'Un webcómic sobre romance, sarcasmo, mates y lenguaje, de Randall Munroe, traducido al español. Cada tira es un capítulo.',
        author: 'Randall Munroe',
        status: 'ONGOING',
        webURL: `${SITE}/archive/`,
        medium: 'comics',
      },
    };
  }

  async getChapters() {
    const $ = cheerio.load(await this.get(`${SITE}/archive/`));
    const rows = $('.archive-entry')
      .map((i, el) => {
        const link = $(el).find('a').first();
        const id = String(link.attr('href') || '').replace(/^https?:\/\/[^/]+/, '');
        if (!id) return null;
        const date = /(\d{4})-(\d{2})-(\d{2})/.exec($(el).find('time').first().text());
        return { id, title: link.text().trim(), time: date ? Date.UTC(+date[1], +date[2] - 1, +date[3]) : undefined };
      })
      .get()
      .filter(Boolean);
    if (!rows.length) throw new Error('xkcd: the archive is empty');
    return rows
      .slice()
      .reverse()
      .map((r, i) => {
        const chapter = { id: r.id, name: `${i + 1} - ${r.title}`, number: i + 1 };
        if (r.time !== undefined) chapter.time = r.time;
        return chapter;
      })
      .reverse();
  }

  async getChapterDetails(mangaId, chapterId) {
    const $ = cheerio.load(await this.get(`${SITE}${chapterId}`));
    const img = $('#middleContent img.strip, img.strip').first();
    const src = String(img.attr('src') || '').trim();
    if (!src) throw new Error('xkcd: this strip is interactive, open it in the browser');
    const page = /^https?:\/\//.test(src) ? src : `${SITE}/${src.replace(/^\//, '')}`;
    return { id: chapterId, mangaId, pages: [encodeURI(decodeURI(page))] };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url: encodeURI(decodeURI(url)), method: 'GET', headers: { Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`xkcd: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
