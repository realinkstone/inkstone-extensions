const SITE = 'https://serieskao.top';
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

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (/^https?:\/\//.test(u)) return u;
  if (u.indexOf('//') === 0) return `https:${u}`;
  return SITE + (u.charAt(0) === '/' ? '' : '/') + u;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  getSourceFeeds() {
    return FEEDS.map(([id, name]) => ({ id, name }));
  }

  async getSearchTags() {
    return GENRES.map((g) => ({ id: g, label: g.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') }));
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    let base;
    if (query) base = `/search?s=${encodeURIComponent(query)}`;
    else if (tags.length) base = `/generos/${encodeURIComponent(tags[0].id)}`;
    else base = (FEEDS.find((f) => f[0] === (request && request.feed)) || FEEDS[0])[2];
    const $ = cheerio.load(await this.get(`${SITE}${base}${page > 1 ? `${base.indexOf('?') < 0 ? '?' : '&'}page=${page}` : ''}`));
    const seen = new Set();
    const results = [];
    $('article.card a.card__link, a.card__link').each((i, el) => {
      const id = pathOf($(el).attr('href'));
      if (!/^\/(serie|pelicula|anime)\/[^/]+$/.test(id) || seen.has(id)) return;
      seen.add(id);
      const img = $(el).find('img').first();
      results.push({ mangaId: id, title: clean(img.attr('alt')) || clean($(el).text()) || id, image: absolute(img.attr('src')) || undefined, webURL: SITE + id, medium: 'anime' });
    });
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
        [].concat(JSON.parse($(el).html())).forEach((json) => {
          if (json && json.name && /Movie|Series|TVSeries/.test(String(json['@type']))) data = json;
        });
      } catch (e) {
      }
    });
    const image = [].concat(data.image || [])[0];
    return {
      mangaInfo: {
        title: data.name || clean($('h1').first().text()) || mangaId,
        image: typeof image === 'string' ? image : image && image.url,
        desc: clean(data.description) || clean($('h1').first().text()),
        tags: [].concat(data.genre || []).map(clean).filter(Boolean),
        status: 'UNKNOWN',
        webURL: SITE + mangaId,
        medium: 'anime',
      },
    };
  }

  async getChapters(mangaId) {
    if (/^\/pelicula\//.test(mangaId)) return [{ id: mangaId, name: 'Película', number: 1 }];
    const $ = await this.page(mangaId);
    const seen = new Set();
    const list = [];
    $('a.episode-item[data-season][data-episode]').each((i, el) => {
      const season = Number($(el).attr('data-season'));
      const episode = Number($(el).attr('data-episode'));
      const key = `${season}/${episode}`;
      if (!season || !episode || seen.has(key)) return;
      seen.add(key);
      const title = clean($(el).find('.episode-item__title').first().text());
      list.push({ id: `${mangaId}|${key}`, name: title && !/^episodio \d+$/i.test(title) ? `Episodio ${episode}: ${title}` : `Episodio ${episode}`, number: episode, season, seasonName: `Temporada ${season}` });
    });
    if (!list.length) throw new Error('SeriesKao: this title lists no episodes yet');
    return list.sort((a, b) => b.season - a.season || b.number - a.number);
  }

  async getVideos(mangaId, chapterId) {
    let html;
    if (chapterId.indexOf('|') > 0) {
      const [path, where] = chapterId.split('|');
      const parts = path.split('/').filter(Boolean);
      const answer = JSON.parse(await this.get(`${SITE}/api/episodio/${parts[0]}/${encodeURIComponent(parts[1])}/${where}`, 'application/json'));
      if (!answer || !answer.html) throw new Error('SeriesKao: this episode has no player yet');
      html = answer.html;
    } else {
      html = await this.get(SITE + chapterId);
    }
    const $ = cheerio.load(html);
    const videos = [];
    const seen = new Set();
    $('.server-btn[data-url], #player-iframe[src]').each((i, el) => {
      const url = absolute($(el).attr('data-url') || $(el).attr('src'));
      if (!/^https?:\/\//.test(url) || seen.has(url)) return;
      seen.add(url);
      const server = clean($(el).is('button') ? $(el).text() : '') || (/^https?:\/\/([^/]+)/.exec(url) || [])[1];
      videos.push({ url, type: 'embed', server, quality: `${server}, Latino`, headers: { Referer: `${SITE}/` } });
    });
    if (!videos.length) throw new Error('SeriesKao: this episode has no player yet');
    return videos;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async get(url, accept) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: accept || 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`SeriesKao: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
