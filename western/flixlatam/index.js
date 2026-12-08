const SITE = 'https://flixlatam.com';
const FEEDS = [
  ['series', 'Series', '/series'],
  ['movies', 'Movies', '/peliculas'],
  ['anime', 'Anime', '/animes'],
  ['popular-series', 'Popular series', '/series/populares'],
  ['popular-movies', 'Popular movies', '/peliculas/populares'],
];
const GENRES = ['accion', 'animacion', 'aventura', 'ciencia-ficcion', 'comedia', 'crimen', 'documental', 'dorama', 'drama', 'familia', 'fantasia', 'guerra', 'historia', 'misterio', 'musica', 'romance', 'suspense', 'terror', 'western'];

function pathOf(href) {
  return String(href || '').replace(/^https?:\/\/[^/]+/, '').split(/[?#]/)[0];
}

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function label(slug) {
  return slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  getSourceFeeds() {
    return FEEDS.map(([id, name]) => ({ id, name }));
  }

  async getSearchTags() {
    return GENRES.map((g) => ({ id: g, label: label(g) }));
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    let base;
    if (query) base = `/search?s=${encodeURIComponent(query)}`;
    else if (tags.length) base = `/generos/${encodeURIComponent(tags[0].id)}`;
    else base = (FEEDS.find((f) => f[0] === (request && request.feed)) || FEEDS[0])[2];
    const url = `${SITE}${base}${page > 1 ? `${base.indexOf('?') < 0 ? '?' : '&'}page=${page}` : ''}`;
    const $ = cheerio.load(await this.get(url));
    const seen = new Set();
    const results = [];
    $('article.item').each((i, el) => {
      const link = $(el).find('.data a, .poster a').first();
      const id = pathOf(link.attr('href'));
      if (!/^\/(serie|pelicula|anime)\//.test(id) || seen.has(id)) return;
      seen.add(id);
      results.push({ mangaId: id, title: clean($(el).find('.data h2, .data h3').first().text()) || id, image: $(el).find('.poster img').first().attr('src'), webURL: SITE + id, medium: 'anime' });
    });
    if (!results.length) {
      $('a[href]').each((i, el) => {
        const id = pathOf($(el).attr('href'));
        if (!/^\/(serie|pelicula|anime)\/[^/]+$/.test(id) || seen.has(id)) return;
        seen.add(id);
        const img = $(el).find('img').first();
        results.push({ mangaId: id, title: clean(img.attr('alt')).replace(/^Ver\s+|\s+online$/gi, '') || id, image: img.attr('src'), webURL: SITE + id, medium: 'anime' });
      });
    }
    const more = $(`a[href*="page=${page + 1}"]`).length > 0;
    return { results, metadata: more && results.length ? { page: page + 1 } : undefined };
  }

  async page(mangaId) {
    return cheerio.load(await this.get(SITE + mangaId));
  }

  async getMangaDetails(mangaId) {
    const $ = await this.page(mangaId);
    let data = {};
    $('script[type="application/ld+json"]').each((i, el) => {
      try {
        const json = JSON.parse($(el).html());
        if (json && json.name && /Movie|Series|TVSeries/.test(String(json['@type']))) data = json;
      } catch (e) {
      }
    });
    const genres = [].concat(data.genre || []).map(clean).filter(Boolean);
    const info = {
      title: data.name || clean($('h1').first().text()) || mangaId,
      image: data.image || $('.poster img').first().attr('src'),
      desc: clean(data.description) || clean($('.wp-content p, .description').first().text()),
      tags: genres,
      status: 'UNKNOWN',
      webURL: SITE + mangaId,
      medium: 'anime',
    };
    if (data.datePublished) info.releaseDate = String(data.datePublished).slice(0, 4);
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    if (/^\/pelicula\//.test(mangaId)) return [{ id: mangaId, name: 'Película', number: 1 }];
    const $ = await this.page(mangaId);
    const list = [];
    $('[data-season]').each((i, panel) => {
      const season = Number($(panel).attr('data-season')) || i + 1;
      $(panel)
        .find('ul.episodios li')
        .each((j, li) => {
          const link = $(li).find('a.episode-link, a').first();
          const where = /#s(\d+)-e(\d+)/.exec(link.attr('href') || '');
          const episode = where ? Number(where[2]) : j + 1;
          const id = `${mangaId}/temporada/${where ? where[1] : season}/capitulo/${episode}`;
          const title = clean(link.text());
          list.push({ id, name: title && !/^episodio \d+$/i.test(title) ? `Episodio ${episode}: ${title}` : `Episodio ${episode}`, number: episode, season, seasonName: `Temporada ${season}` });
        });
    });
    if (!list.length) throw new Error('FlixLatam: this title lists no episodes yet');
    return list.sort((a, b) => b.season - a.season || b.number - a.number);
  }

  async getVideos(mangaId, chapterId) {
    const $ = cheerio.load(await this.get(SITE + chapterId));
    const names = $('#playerOptions li .title')
      .map((i, el) => clean($(el).text()))
      .get();
    const videos = [];
    $('.source-box iframe, .pframe iframe').each((i, el) => {
      const url = String($(el).attr('src') || $(el).attr('data-src') || '').replace(/^\/\//, 'https://');
      if (!/^https?:\/\//.test(url)) return;
      const host = (/^https?:\/\/([^/]+)/.exec(url) || [])[1];
      const server = names[i] || host;
      videos.push({ url, type: 'embed', server, quality: `${server}, Latino`, headers: { Referer: `${SITE}/` } });
    });
    if (!videos.length) throw new Error('FlixLatam: this episode has no player yet');
    return videos;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`FlixLatam: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
