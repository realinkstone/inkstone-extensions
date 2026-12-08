const LOCALE = 'es_mx';
const SITE = `https://universe.leagueoflegends.com/${LOCALE}/comic/`;
const MEEPS = `https://universe-meeps.leagueoflegends.com/v1/${LOCALE}/comics`;
const COMICS = `https://universe-comics.leagueoflegends.com/comics/${LOCALE}`;

function pathOf(url) {
  return String(url || '').split('/comic/')[1] || '';
}

function cover(item) {
  const uri = item.background && item.background.uri;
  if (!uri) return undefined;
  return `${uri}${uri.indexOf('?') < 0 ? '?' : '&'}w=480`;
}

function text(html) {
  return cheerio
    .load(`<div>${String(html || '').replace(/<\/p>\s*/g, '</p>\n')}</div>`)('div')
    .text()
    .trim();
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.hub = null;
  }

  async comics() {
    if (!this.hub) {
      const data = JSON.parse(await this.get(`${MEEPS}/index.json`));
      const sections = (data && data.sections) || {};
      const series = ((sections.series && sections.series.data) || []).map((c) => Object.assign({ kind: 'series' }, c));
      const shots = ((sections['one-shots'] && sections['one-shots'].data) || []).map((c) => Object.assign({ kind: 'one-shot' }, c));
      this.hub = series.concat(shots).filter((c) => c.title && pathOf(c.url));
    }
    return this.hub;
  }

  async getSearchResults(request) {
    const query = ((request && request.title) || '').trim().toLowerCase();
    const results = (await this.comics())
      .filter((c) => [c.title, c.subtitle].concat((c['featured-champions'] || []).map((x) => x.name)).join(' ').toLowerCase().includes(query))
      .map((c) => ({ mangaId: pathOf(c.url), title: c.title, image: cover(c), webURL: SITE + pathOf(c.url), medium: 'comics' }));
    return { results };
  }

  async getMangaDetails(mangaId) {
    const c = (await this.comics()).find((x) => pathOf(x.url) === mangaId);
    if (!c) throw new Error('League of Legends: this comic is no longer listed');
    const champions = (c['featured-champions'] || []).map((x) => x.name).filter(Boolean);
    return {
      mangaInfo: {
        title: c.title,
        image: cover(c),
        desc: [text(c.description), c.subtitle ? `Serie: ${c.subtitle}` : '', champions.length ? `Campeones: ${champions.join(', ')}` : ''].filter(Boolean).join('\n\n') || c.title,
        author: 'Riot Games',
        tags: champions,
        status: 'UNKNOWN',
        webURL: SITE + mangaId,
        medium: 'comics',
      },
    };
  }

  async getChapters(mangaId) {
    if (mangaId.indexOf('/') >= 0) return [{ id: mangaId, name: 'One Shot', number: 1 }];
    const data = JSON.parse(await this.get(`${MEEPS}/${encodeURIComponent(mangaId)}/index.json`));
    const issues = (data && data.issues) || [];
    if (!issues.length) throw new Error('League of Legends: this series lists no issues');
    return issues
      .filter((i) => pathOf(i.url))
      .map((i, n) => ({ id: pathOf(i.url), name: i.title || `Número ${n + 1}`, number: typeof i.index === 'number' ? i.index : n + 1 }))
      .reverse();
  }

  async getChapterDetails(mangaId, chapterId) {
    const data = JSON.parse(await this.get(`${COMICS}/${chapterId.split('/').map(encodeURIComponent).join('/')}/index.json`));
    const pages = [].concat(...((data && data['desktop-pages']) || [])).map((p) => p && p.uri).filter(Boolean);
    if (!pages.length) throw new Error('League of Legends returned no pages for this issue');
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`League of Legends: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
