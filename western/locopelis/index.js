const SITE = 'https://www.locopelis.com';
const GENRES = [
  ['accion', 'Acción'],
  ['animacion-e-infantil', 'Animación e infantil'],
  ['anime', 'Anime'],
  ['aventura', 'Aventura'],
  ['ciencia-ficcion', 'Ciencia ficción'],
  ['comedia', 'Comedia'],
  ['crimen', 'Crimen'],
  ['documentales', 'Documentales'],
  ['drama', 'Drama'],
  ['fantasia', 'Fantasía'],
  ['romance', 'Romance'],
  ['suspenso', 'Suspenso'],
  ['terror', 'Terror'],
];

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function pathOf(href) {
  return String(href || '').replace(/^https?:\/\/[^/]+/, '');
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  async getSearchTags() {
    return GENRES.map(([id, label]) => ({ id, label }));
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    let url;
    if (query) url = `${SITE}/buscar/?q=${encodeURIComponent(query)}${page > 1 ? `&page=${page}` : ''}`;
    else if (tags.length) url = `${SITE}/categoria/${encodeURIComponent(tags[0].id)}/${page > 1 ? `page/${page}/` : ''}`;
    else url = `${SITE}/${page > 1 ? `page/${page}/` : ''}`;
    const $ = cheerio.load(await this.get(url));
    const seen = new Set();
    const results = [];
    $('.peliculas .peli_img a[href*="/pelicula/"]').each((i, el) => {
      if ($(el).closest('.swiper').length) return;
      const id = pathOf($(el).attr('href'));
      if (!/^\/pelicula\/\d+\//.test(id) || seen.has(id)) return;
      seen.add(id);
      results.push({ mangaId: id, title: clean($(el).attr('title')) || clean($(el).find('img').attr('alt')) || id, image: $(el).find('img').first().attr('src'), webURL: SITE + id, medium: 'anime' });
    });
    const more = $(`a[href*="page/${page + 1}"], a[href*="page=${page + 1}"]`).length > 0;
    return { results, metadata: more && results.length ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const $ = cheerio.load(await this.get(SITE + mangaId));
    return {
      mangaInfo: {
        title: clean($('h1').first().text()) || mangaId,
        image: $('meta[property="og:image"]').first().attr('content'),
        desc: clean($('.synopsis').first().text()) || clean($('meta[property="og:description"]').attr('content')),
        tags: $('a[href*="/categoria/"]')
          .map((i, el) => clean($(el).text()))
          .get()
          .filter((t, i, all) => t && all.indexOf(t) === i)
          .slice(0, 8),
        status: 'COMPLETED',
        webURL: SITE + mangaId,
        medium: 'anime',
      },
    };
  }

  async getChapters(mangaId) {
    return [{ id: mangaId, name: 'Película', number: 1 }];
  }

  async getVideos(mangaId, chapterId) {
    const $ = cheerio.load(await this.get(SITE + chapterId));
    const players = $('iframe[id^="player-iframe"]')
      .map((i, el) => String($(el).attr('src') || $(el).attr('data-src') || '').replace(/&amp;/g, '&'))
      .get()
      .filter((u) => /\/player\/index\.php\?h=/.test(u));
    if (!players.length) throw new Error('LocoPelis: this movie has no player');
    const videos = [];
    for (let i = 0; i < players.length; i++) {
      try {
        const page = await this.get(players[i], { Referer: SITE + chapterId });
        const m = /h:\s*"([^"]+)",\s*kt:\s*"([^"]+)",\s*ks:\s*"([^"]+)"/.exec(page);
        const url = m ? `${SITE}/player/index.php?h=${encodeURIComponent(m[1])}&ver=si&kt=${encodeURIComponent(m[2])}&ks=${encodeURIComponent(m[3])}` : players[i];
        videos.push({ url, type: 'embed', server: `LocoPelis ${i + 1}`, quality: `Opción ${i + 1}`, headers: { Referer: `${SITE}/` } });
      } catch (e) {
        console.error(`LocoPelis: option ${i + 1} failed: ${e && e.message}`);
      }
    }
    if (!videos.length) throw new Error('LocoPelis: no player of this movie answered');
    return videos;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async get(url, headers) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: Object.assign({ Accept: 'text/html' }, headers || {}) }));
    if (response.status < 200 || response.status >= 300) throw new Error(`LocoPelis: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
