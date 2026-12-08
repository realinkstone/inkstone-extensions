const SITE = 'https://jabrascan.net';
const IMAGES = 'https://img.jabrascan.net';
const BOOKS = 'https://books.jabrascan.net';
const STATUS = { activo: 'ONGOING', 'en emisión': 'ONGOING', finalizado: 'COMPLETED', completado: 'COMPLETED', pausado: 'HIATUS', 'en pausa': 'HIATUS', cancelado: 'CANCELLED', abandonado: 'CANCELLED' };

function dateOf(text) {
  const m = /^(\d{1,2})-(\d{1,2})-(\d{4})/.exec(String(text || ''));
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : undefined;
}

function isAdult(work) {
  return String(work.adulto || '').trim().toLowerCase() === 'adulto';
}

function toManga(work) {
  const manga = {
    mangaId: work.obra_id,
    title: work.nombreobra || work.obra_id,
    image: work.imagen && work.imagen[0] ? `${IMAGES}/${work.imagen[0]}` : undefined,
    webURL: `${SITE}/#${work.obra_id}`,
    medium: 'novel',
  };
  if (isAdult(work)) manga.ageRating = 18;
  return manga;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.works = null;
  }

  async allWorks() {
    if (!this.works) {
      const list = JSON.parse(await this.get(`${SITE}/obras/carrousel`));
      this.works = list
        .filter((w) => w && w.obra_id && String(w.visible || '').toLowerCase() === 'si' && w.tipoobra !== 'test')
        .sort((a, b) => String(b.UltimoCapFecha || '').localeCompare(String(a.UltimoCapFecha || '')));
    }
    return this.works;
  }

  async work(mangaId) {
    const found = (await this.allWorks()).find((w) => w.obra_id === mangaId);
    if (!found) throw new Error('JabraScan: this novel is no longer listed');
    return found;
  }

  async getSearchResults(request) {
    if (request && request.medium && request.medium !== 'novel') return { results: [] };
    const query = ((request && request.title) || '').trim().toLowerCase();
    const results = (await this.allWorks())
      .filter((w) => [w.nombreobra].concat(w.nombresAlternativos || []).some((t) => String(t || '').toLowerCase().includes(query)))
      .map(toManga);
    return { results };
  }

  async getMangaDetails(mangaId) {
    const w = await this.work(mangaId);
    const info = toManga(w);
    delete info.mangaId;
    const synopsis = Array.isArray(w.sinopsis) ? w.sinopsis.join('\n\n') : String(w.sinopsis || '');
    const alt = (w.nombresAlternativos || []).filter(Boolean);
    info.desc = [synopsis.trim(), alt.length ? `Otros nombres: ${alt.join(', ')}` : '', w.traductor ? `Traducción: ${w.traductor}` : ''].filter(Boolean).join('\n\n') || info.title;
    info.author = w.autor || undefined;
    info.status = STATUS[String(w.estado || '').trim().toLowerCase()] || 'UNKNOWN';
    info.completed = info.status === 'COMPLETED';
    info.tags = []
      .concat(w.tipoobra ? [w.tipoobra] : [])
      .concat(...(w.categoria || []).map((c) => String(c).split(',')))
      .map((t) => t.trim())
      .filter(Boolean);
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const index = JSON.parse(await this.get(`${SITE}/capitulos.json`));
    const path = index[mangaId];
    if (!path) return [];
    const rows = (JSON.parse(await this.get(`${SITE}/${path}`))[mangaId] || []).filter((c) => /\.pdf$/i.test(String(c.NombreArchivo || '')));
    const now = Date.now();
    return rows
      .map((c) => {
        const time = dateOf(c.Fecha);
        const number = parseFloat(c.numCapitulo);
        const chapter = { id: `${c.numCapitulo}/${c.NombreArchivo}`, name: c.nombreCapitulo ? `Capítulo ${c.numCapitulo}: ${c.nombreCapitulo}` : `Capítulo ${c.numCapitulo}` };
        if (Number.isFinite(number)) chapter.number = number;
        if (time !== undefined) chapter.time = time;
        return chapter;
      })
      .filter((c) => c.time === undefined || c.time <= now);
  }

  async getChapterDetails(mangaId, chapterId) {
    const at = chapterId.indexOf('/');
    const number = chapterId.slice(0, at);
    const file = chapterId.slice(at + 1);
    const whole = String(number).split('.')[0];
    const folder = mangaId + (Number(whole) > 999 ? whole.slice(0, -3) : '');
    const url = `${BOOKS}/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`;
    return { id: chapterId, mangaId, pages: [], text: `Este capítulo es un PDF: ${url}`, book: { url } };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`JabraScan: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
