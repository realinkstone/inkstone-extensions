const SITE = 'https://one-piece-fans2.com';
const LANG = 'es';
const COVER = `${SITE}/images/luffy.png`;

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  async folders() {
    const config = JSON.parse(await this.get(`${SITE}/fansubs-config.json`));
    return (config[LANG] || []).filter((f) => f && f.path);
  }

  async getSearchResults(request) {
    const query = ((request && request.title) || '').trim().toLowerCase();
    const results = (await this.folders())
      .map((f) => ({ mangaId: f.path, title: `One Piece (${f.title})`, image: COVER, webURL: `${SITE}/manga/${LANG}/${f.path}`, medium: 'comics' }))
      .filter((m) => m.title.toLowerCase().includes(query));
    return { results };
  }

  async getMangaDetails(mangaId) {
    const folder = (await this.folders()).find((f) => f.path === mangaId);
    if (!folder) throw new Error('One Piece Fans: this folder is no longer listed');
    return {
      mangaInfo: {
        title: `One Piece (${folder.title})`,
        image: COVER,
        desc: `Capítulos de One Piece en español de ${folder.title}, como los reúne One Piece Fans.`,
        author: 'Eiichiro Oda',
        status: 'ONGOING',
        webURL: `${SITE}/manga/${LANG}/${mangaId}`,
        medium: 'comics',
      },
    };
  }

  async getChapters(mangaId) {
    const numbers = JSON.parse(await this.get(`${SITE}/server.php?lang=${LANG}&folderName=${encodeURIComponent(mangaId)}`));
    if (!Array.isArray(numbers)) throw new Error('One Piece Fans: the chapter list changed');
    const seen = new Set();
    return numbers
      .map(String)
      .filter((n) => n && !seen.has(n) && seen.add(n))
      .map((n) => {
        const chapter = { id: n, name: `Capítulo ${n}` };
        const value = parseFloat(n);
        if (Number.isFinite(value)) chapter.number = value;
        return chapter;
      });
  }

  async getChapterDetails(mangaId, chapterId) {
    const files = JSON.parse(await this.get(`${SITE}/server.php?lang=${LANG}&folderName=${encodeURIComponent(mangaId)}&chapter=${encodeURIComponent(chapterId)}`));
    if (!Array.isArray(files) || !files.length) throw new Error('One Piece Fans returned no pages for this chapter');
    return { id: chapterId, mangaId, pages: files.map((f) => `${SITE}/mangafiles/${LANG}/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}/${encodeURIComponent(f)}`) };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`One Piece Fans: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
