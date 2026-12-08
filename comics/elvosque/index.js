const SITE = 'https://elvosque.es';

function absolute(url) {
  let u = String(url || '').trim();
  if (!u) return undefined;
  if (!/^https?:\/\//.test(u)) u = SITE + (u.charAt(0) === '/' ? '' : '/') + u;
  u = u.replace(/^http:\/\//, 'https://');
  try {
    return encodeURI(decodeURI(u));
  } catch (e) {
    return encodeURI(u);
  }
}

function pathOf(href) {
  return String(href || '').replace(/^https?:\/\/[^/]+/, '');
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  async series() {
    const $ = cheerio.load(await this.get(`${SITE}/archive/`));
    return $('[id^=portadaserie]')
      .map((i, el) => {
        const cover = $(el);
        const about = $(`#contenido_serie${String(cover.attr('id')).replace('portadaserie', '')}`).first();
        const href = about.find('a[href*="/archive/"]').first().attr('href');
        const mangaId = pathOf(href).replace(/^\/archive\//, '').replace(/\/$/, '');
        if (!mangaId) return null;
        return {
          mangaId,
          title: cover.find('p').first().text().trim() || mangaId,
          image: absolute(cover.find('img').first().attr('src')),
          desc: about
            .children('p')
            .map((j, p) => $(p).text().trim())
            .get()
            .filter(Boolean)
            .join('\n\n'),
        };
      })
      .get()
      .filter(Boolean);
  }

  async getSearchResults(request) {
    const query = ((request && request.title) || '').trim().toLowerCase();
    const results = (await this.series())
      .filter((s) => s.title.toLowerCase().includes(query))
      .map((s) => ({ mangaId: s.mangaId, title: s.title, image: s.image, webURL: `${SITE}/archive/${s.mangaId}/`, medium: 'comics' }));
    return { results };
  }

  async getMangaDetails(mangaId) {
    const found = (await this.series()).find((s) => s.mangaId === mangaId);
    if (!found) throw new Error('El Vosque: this series is no longer in the archive');
    return {
      mangaInfo: {
        title: found.title,
        image: found.image,
        desc: found.desc || found.title,
        author: 'Morán, Laurielle',
        status: 'UNKNOWN',
        webURL: `${SITE}/archive/${mangaId}/`,
        medium: 'comics',
      },
    };
  }

  async getChapters(mangaId) {
    const $ = cheerio.load(await this.get(`${SITE}/archive/${encodeURIComponent(mangaId)}/`));
    const links = $('#content_div2 p > a[href*="/comic/"]').get();
    if (!$('#content_div2').length) throw new Error('El Vosque: the series page has no list of strips');
    const chapters = links.map((el, i) => {
      const link = $(el);
      const date = /(\d{4})-(\d{2})-(\d{2})/.exec(link.find('i').first().text());
      const chapter = {
        id: pathOf(link.attr('href')),
        name: link.clone().children().remove().end().text().replace(/^\s*-\s*/, '').trim() || `Tira ${i + 1}`,
        number: i + 1,
      };
      if (date) chapter.time = Date.UTC(+date[1], +date[2] - 1, +date[3]);
      return chapter;
    });
    return chapters.reverse();
  }

  async getChapterDetails(mangaId, chapterId) {
    const $ = cheerio.load(await this.get(absolute(chapterId)));
    const pages = $('.img_holder img')
      .map((i, el) => absolute($(el).attr('src')))
      .get()
      .filter(Boolean);
    if (!pages.length) throw new Error('El Vosque returned no image for this strip');
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`El Vosque: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
