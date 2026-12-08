const SITE = 'https://d9comics.com';
const LANG = 'es';

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return undefined;
  return /^https?:\/\//.test(u) ? u : SITE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function local(map) {
  const values = map || {};
  return [values[LANG]].concat(Object.keys(values).map((k) => values[k])).find((v) => v && String(v).trim()) || '';
}

function dateOf(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(text || ''));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : undefined;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.data = null;
  }

  async catalogue() {
    if (!this.data) {
      const [series, comics] = await Promise.all([this.get(`${SITE}/api/series`), this.get(`${SITE}/api/comics`)]);
      this.data = {
        series: (JSON.parse(series).series || []).filter((s) => !s.langs || s.langs.includes(LANG)),
        comics: (JSON.parse(comics).comics || []).filter((c) => c.lang === LANG && !c.hidden),
      };
    }
    return this.data;
  }

  entries(data) {
    const series = data.series
      .map((s) => {
        const issues = data.comics.filter((c) => c.seriesId === s.id);
        if (!issues.length) return null;
        return { mangaId: `series:${s.id}`, title: local(s.titles) || s.id, image: absolute(s.cover), latest: Math.max(...issues.map((c) => dateOf(c.date) || 0)), webURL: `${SITE}/series/${s.id}.html?lang=${LANG}`, medium: 'comics' };
      })
      .filter(Boolean);
    const singles = data.comics
      .filter((c) => !c.seriesId)
      .map((c) => ({ mangaId: `comic:${c.url}`, title: c.title, image: absolute(c.cover), latest: dateOf(c.date) || 0, webURL: absolute(c.url), medium: 'comics' }));
    return series.concat(singles);
  }

  getSourceFeeds() {
    return [
      { id: 'all', name: 'All' },
      { id: 'latest', name: 'Latest' },
    ];
  }

  async getSearchResults(request) {
    const query = ((request && request.title) || '').trim().toLowerCase();
    let list = this.entries(await this.catalogue()).filter((e) => e.title.toLowerCase().includes(query));
    if (request && request.feed === 'latest') list = list.sort((a, b) => b.latest - a.latest);
    return { results: list.map((e) => ({ mangaId: e.mangaId, title: e.title, image: e.image, webURL: e.webURL, medium: e.medium })) };
  }

  async getMangaDetails(mangaId) {
    const data = await this.catalogue();
    if (mangaId.indexOf('series:') === 0) {
      const s = data.series.find((x) => x.id === mangaId.slice(7));
      if (!s) throw new Error('D9 Comics: this series is no longer listed');
      const status = { ongoing: 'ONGOING', completed: 'COMPLETED' }[s.status] || 'UNKNOWN';
      return {
        mangaInfo: { title: local(s.titles) || s.id, image: absolute(s.cover), desc: local(s.descriptions) || local(s.titles), author: (s.authors || []).join(', ') || undefined, tags: s.tags || [], status, completed: status === 'COMPLETED', webURL: `${SITE}/series/${s.id}.html?lang=${LANG}`, medium: 'comics' },
      };
    }
    const c = data.comics.find((x) => x.url === mangaId.slice(6));
    if (!c) throw new Error('D9 Comics: this comic is no longer listed');
    return { mangaInfo: { title: c.title, image: absolute(c.cover), desc: c.title, author: (c.authors || []).join(', ') || undefined, tags: c.tags || [], status: 'COMPLETED', completed: true, webURL: absolute(c.url), medium: 'comics' } };
  }

  async getChapters(mangaId) {
    const data = await this.catalogue();
    const list = mangaId.indexOf('series:') === 0 ? data.comics.filter((c) => c.seriesId === mangaId.slice(7)) : data.comics.filter((c) => c.url === mangaId.slice(6));
    return list
      .map((c) => {
        const chapter = { id: c.url, name: c.private ? `${c.title} (Locked, purchase)` : c.title };
        if (typeof c.issueNumber === 'number') chapter.number = c.issueNumber;
        const time = dateOf(c.date);
        if (time !== undefined) chapter.time = time;
        return chapter;
      })
      .sort((a, b) => (b.number || 0) - (a.number || 0) || (b.time || 0) - (a.time || 0));
  }

  async getChapterDetails(mangaId, chapterId) {
    if (chapterId.indexOf('/private/') === 0) return { id: chapterId, mangaId, pages: [] };
    const html = await this.get(absolute(chapterId));
    const m = /window\.DB=\{Comic:([\s\S]+?)\};/.exec(html);
    if (!m) throw new Error('D9 Comics: the reader page changed');
    const pages = (JSON.parse(m[1]).pages || []).map(absolute).filter(Boolean);
    if (!pages.length) throw new Error('D9 Comics returned no pages for this comic');
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json, text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`D9 Comics: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
