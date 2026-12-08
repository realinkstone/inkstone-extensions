const SITE = 'https://www.lacartoons.com';
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const CHANNELS = [
  ['1', 'Nickelodeon'],
  ['2', 'Cartoon Network'],
  ['3', 'Fox Kids'],
  ['4', 'Hanna Barbera'],
  ['5', 'Disney'],
  ['6', 'Warner Channel'],
  ['7', 'Marvel'],
  ['8', 'Otros'],
];

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return undefined;
  return /^https?:\/\//.test(u) ? u : SITE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  async getSearchTags() {
    return CHANNELS.map(([id, label]) => ({ id, label }));
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    const params = [];
    if (query) params.push(`Titulo=${encodeURIComponent(query)}`);
    if (tags.length) {
      const found = CHANNELS.find(([id, label]) => id === tags[0].id || label === tags[0].label || label === tags[0].id);
      params.push(`Categoria_id=${encodeURIComponent(found ? found[0] : tags[0].id)}`);
    }
    if (page > 1) params.push(`page=${page}`);
    const $ = cheerio.load(await this.get(`${SITE}/${params.length ? `?${params.join('&')}` : ''}`));
    const seen = new Set();
    const results = [];
    $('.conjuntos-series a[href^="/serie/"]').each((i, el) => {
      const id = (/^\/serie\/(\d+)/.exec($(el).attr('href') || '') || [])[1];
      if (!id || seen.has(id)) return;
      seen.add(id);
      results.push({ mangaId: id, title: clean($(el).find('.nombre-serie').first().text()) || id, image: absolute($(el).find('img').first().attr('src')), webURL: `${SITE}/serie/${id}`, medium: 'anime' });
    });
    const more = $(`a[href*="page=${page + 1}"]`).length > 0;
    return { results, metadata: more && results.length ? { page: page + 1 } : undefined };
  }

  async page(mangaId) {
    return cheerio.load(await this.get(`${SITE}/serie/${encodeURIComponent(mangaId)}`));
  }

  async getMangaDetails(mangaId) {
    const $ = await this.page(mangaId);
    const heading = $('h2.subtitulo-serie-seccion').first();
    const channel = clean(heading.find('.marcador').first().text());
    const info = (label) =>
      clean(
        $('.informacion-serie-seccion p')
          .filter((i, el) => clean($(el).text()).indexOf(label) === 0)
          .first()
          .find('span')
          .first()
          .text(),
      );
    return {
      mangaInfo: {
        title: clean(heading.clone().children().remove().end().text()) || mangaId,
        image: absolute($('.imagen-serie img').first().attr('src')),
        desc: info('Reseña') || clean(heading.text()),
        tags: [channel, info('Idioma'), info('Año')].filter(Boolean),
        status: 'UNKNOWN',
        webURL: `${SITE}/serie/${mangaId}`,
        medium: 'anime',
      },
    };
  }

  async getChapters(mangaId) {
    const $ = await this.page(mangaId);
    const list = [];
    $('h4[data-temporada-id]').each((i, el) => {
      const season = Number($(el).attr('data-temporada-id')) || i + 1;
      $(el)
        .next('.episodio-panel')
        .find('a[href^="/serie/capitulo/"]')
        .each((j, a) => {
          const id = $(a).attr('href');
          const label = clean($(a).find('span').first().text()).replace(/-$/, '');
          const title = clean($(a).clone().children().remove().end().text());
          const number = Number((/(\d+)/.exec(label) || [])[1]) || j + 1;
          list.push({ id, name: title ? `Episodio ${number}: ${title}` : `Episodio ${number}`, number, season, seasonName: `Temporada ${season}` });
        });
    });
    if (!list.length) throw new Error('LACartoons: this series lists no episodes');
    return list.sort((a, b) => b.season - a.season || b.number - a.number);
  }

  async getVideos(mangaId, chapterId) {
    const $ = cheerio.load(await this.get(SITE + chapterId));
    const urls = $('iframe[src]')
      .map((i, el) => String($(el).attr('src')).replace(/^\/\//, 'https://'))
      .get()
      .filter((u) => /^https?:\/\//.test(u));
    if (!urls.length) throw new Error('LACartoons: this episode has no player');
    const videos = [];
    for (const url of urls) {
      const host = (/^https?:\/\/([^/]+)/.exec(url) || [])[1] || '';
      if (/ok\.ru/.test(host)) {
        try {
          const page = cheerio.load(await this.get(url, { 'User-Agent': UA }));
          const raw = page('[data-options]').first().attr('data-options');
          const options = raw ? JSON.parse(raw) : null;
          const meta = options && options.flashvars && options.flashvars.metadata;
          const data = typeof meta === 'string' ? JSON.parse(meta) : meta;
          if (data && data.hlsManifestUrl) videos.push({ url: data.hlsManifestUrl, server: 'OK.ru', quality: 'OK.ru, Latino', headers: { 'User-Agent': UA } });
        } catch (e) {
          console.error(`LACartoons: OK.ru failed: ${e && e.message}`);
        }
      }
      videos.push({ url, type: 'embed', server: host, quality: `${host}, Latino` });
    }
    return videos;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async get(url, headers) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: Object.assign({ Accept: 'text/html' }, headers || {}) }));
    if (response.status < 200 || response.status >= 300) throw new Error(`LACartoons: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
