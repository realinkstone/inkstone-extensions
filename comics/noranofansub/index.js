const CONFIG = {
  "name": "Nora no Fansub",
  "origin": "https://www.noranofansub.com",
  "reader": "https://www.noranofansub.com/lector"
};
const API = `${CONFIG.reader}/api/reader`;

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function timeOf(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(String(text || ''));
  if (!m || m[1] === '0000') return undefined;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}

function toManga(comic) {
  const manga = { mangaId: String(comic.id), title: clean(comic.name) || comic.stub, image: comic.fullsized_thumb_url || comic.thumb_url || undefined, webURL: comic.href, medium: 'comics' };
  if (String(comic.adult) === '1') manga.ageRating = 18;
  return manga;
}

function chapterNumber(c) {
  const whole = Number(c.chapter) || 0;
  const sub = Number(c.subchapter) || 0;
  return sub ? parseFloat(`${whole}.${sub}`) : whole;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.comics = null;
  }

  getSourceFeeds() {
    return [
      { id: 'updated', name: 'Latest' },
      { id: 'name', name: 'A-Z' },
    ];
  }

  async all() {
    if (!this.comics) {
      const list = [];
      for (let page = 1; page <= 50; page++) {
        const response = await this.requests.schedule(App.createRequest({ url: `${API}/comics/page/${page}`, method: 'GET', headers: { Accept: 'application/json' } }));
        if (response.status === 404 && page > 1) break;
        if (response.status < 200 || response.status >= 300) throw new Error(`${CONFIG.name}: HTTP ${response.status}`);
        const data = JSON.parse(response.data);
        const comics = (data && data.comics) || [];
        comics.forEach((c) => list.push(c));
        if (comics.length === 0) break;
      }
      this.comics = list.filter((c) => String(c.hidden) !== '1');
    }
    return this.comics;
  }

  async getSearchResults(request) {
    const query = ((request && request.title) || '').trim().toLowerCase();
    const feed = (request && request.feed) || 'updated';
    const list = (await this.all()).filter((c) => clean(c.name).toLowerCase().includes(query));
    const sorted = feed === 'name' ? list.sort((a, b) => clean(a.name).localeCompare(clean(b.name))) : list.sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')));
    return { results: sorted.map(toManga) };
  }

  async comic(mangaId) {
    const data = JSON.parse(await this.get(`${API}/comic/id/${encodeURIComponent(mangaId)}`));
    if (!data || !data.comic) throw new Error(`${CONFIG.name}: this series is no longer on the site`);
    return data;
  }

  async getMangaDetails(mangaId) {
    const { comic } = await this.comic(mangaId);
    const info = toManga(comic);
    delete info.mangaId;
    const people = [comic.author, comic.artist].map(clean).filter((p, i, all) => p && all.indexOf(p) === i);
    info.author = people.join(', ') || undefined;
    info.desc = String(comic.description || '').trim() || info.title;
    info.status = 'UNKNOWN';
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const { chapters } = await this.comic(mangaId);
    const seen = new Set();
    return (chapters || [])
      .map((row) => {
        const c = row.chapter || row;
        if (!c || !c.id || String(c.hidden) === '1' || seen.has(c.id)) return null;
        seen.add(c.id);
        const chapter = { id: String(c.id), name: clean(c.title) || `Capítulo ${chapterNumber(c)}`, number: chapterNumber(c) };
        if (Number(c.volume)) chapter.volume = String(Number(c.volume));
        const team = (row.teams || []).map((t) => clean(t.name)).filter(Boolean).join(', ');
        if (team) chapter.group = team;
        const time = timeOf(c.created);
        if (time !== undefined) chapter.time = time;
        return chapter;
      })
      .filter(Boolean)
      .sort((a, b) => b.number - a.number);
  }

  async getChapterDetails(mangaId, chapterId) {
    const data = JSON.parse(await this.get(`${API}/chapter/id/${encodeURIComponent(chapterId)}`));
    const pages = ((data && data.pages) || []).map((p) => p && p.url).filter(Boolean);
    if (!pages.length) throw new Error(`${CONFIG.name} returned no pages for this chapter`);
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`${CONFIG.name}: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
