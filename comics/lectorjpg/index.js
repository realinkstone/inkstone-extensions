const SITE = 'https://visorjpg.lat';
const API = 'https://api.visorjpg.lat';
const MEDIA = 'https://media.lectorjpg.com/images';
const STATUS = { 'on-going': 'ONGOING', ongoing: 'ONGOING', completed: 'COMPLETED', finished: 'COMPLETED', hiatus: 'HIATUS', 'on-hold': 'HIATUS', cancelled: 'CANCELLED', dropped: 'CANCELLED' };
const GENRES = [{ id: "bdsm", label: "BDSM" }, { id: "bebes", label: "Bebes" }, { id: "bestias", label: "Bestias" }, { id: "bl-sin-censura", label: "BL Sin Censura" }, { id: "boys-love", label: "Boys Love" }, { id: "che-tenete-un-poco-de-amor-propio", label: "Che Tenete Un Poco De Amor Propio" }, { id: "ciencia-ficcion", label: "Ciencia Ficción" }, { id: "comedia", label: "Comedia" }, { id: "crimen", label: "Crimen" }, { id: "del-campo", label: "Del Campo" }, { id: "demonios", label: "Demonios" }, { id: "deportes", label: "Deportes" }, { id: "drama", label: "Drama" }, { id: "escolar", label: "Escolar" }, { id: "espacial", label: "Espacial" }, { id: "fantasia", label: "Fantasía" }, { id: "furro", label: "Furro" }, { id: "harem", label: "Harem" }, { id: "harem-inverso", label: "Harem Inverso" }, { id: "historia", label: "Historia" }, { id: "josei", label: "Josei" }, { id: "juego", label: "Juego" }, { id: "mafia", label: "Mafia" }, { id: "magia", label: "Magia" }, { id: "manhwa-19", label: "Manhwa +19" }, { id: "militar", label: "Militar" }, { id: "moderno", label: "Moderno" }, { id: "morocho-hermoso", label: "Morocho Hermoso" }, { id: "mucho-gogogo", label: "Mucho Gogogo" }, { id: "musica", label: "Música" }, { id: "novela", label: "Novela" }, { id: "odio-amor", label: "Odio-Amor" }, { id: "omegaverse", label: "Omegaverse" }, { id: "psicologico", label: "Psicológico" }, { id: "reencarnacion", label: "Reencarnación" }, { id: "relacion-por-convivencia", label: "Relación Por Convivencia" }, { id: "romance", label: "Romance" }, { id: "smut", label: "Smut" }, { id: "telenovela", label: "Telenovela" }, { id: "teton", label: "Tetón" }, { id: "toxicidad", label: "Toxicidad" }, { id: "toxicidad-nivel-chernobil", label: "Toxicidad Nivel Chernóbil" }, { id: "universitario", label: "Universitario" }, { id: "venganza", label: "Venganza" }, { id: "Shoujo", label: "Shoujo" }, { id: "Shounen", label: "Shounen" }, { id: "Seinen", label: "Seinen" }, { id: "+ 18 Sin Censura", label: "+18 Sin Censura" }, { id: "nobl", label: "NoBL\uD83D\uDC8C" }, { id: "gl", label: "Girls Love" }, { id: "adulto", label: "Adulto" }, { id: "18", label: "+18" }, { id: "sistema", label: "Sistema" }, { id: "Acción", label: "Acción" }, { id: "Aventura", label: "Aventura" }, { id: "Sobrenatural", label: "Sobrenatural" }, { id: "Transmigración", label: "Transmigración" }, { id: "misterio", label: "Misterio" }, { id: "tragedia", label: "Tragedia" }, { id: "horror", label: "Horror" }, { id: "bl", label: "BL" }, { id: "thriller", label: "Thriller" }, ];
const ADULT = ['bl-sin-censura', 'hentai', 'smut', 'adulto', '18'];

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function devalue(values) {
  const done = new Map();
  const read = (i) => {
    if (i === -1) return undefined;
    if (done.has(i)) return done.get(i);
    const v = values[i];
    if (Array.isArray(v)) {
      const out = [];
      done.set(i, out);
      v.forEach((x) => out.push(read(x)));
      return out;
    }
    if (v && typeof v === 'object') {
      const out = {};
      done.set(i, out);
      Object.keys(v).forEach((k) => (out[k] = read(v[k])));
      return out;
    }
    done.set(i, v);
    return v;
  };
  return read(0);
}

function cover(item) {
  return item.cover_url || (item.cover ? `${MEDIA}/${item.cover}` : undefined);
}

function genresOf(item) {
  return (item.genres || item.limited_genres || []).map((g) => g && g.name).filter(Boolean);
}

function toManga(item) {
  const manga = { mangaId: item.slug, title: item.name || item.slug, image: cover(item), webURL: `${SITE}/series/${item.slug}`, medium: 'comics' };
  const slugs = (item.genres || item.limited_genres || []).map((g) => g && g.slug);
  if (item.is_nsfw || slugs.some((s) => ADULT.includes(s))) manga.ageRating = 18;
  return manga;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  getSourceFeeds() {
    return [
      { id: 'new', name: 'Latest' },
      { id: 'trending', name: 'Trending' },
    ];
  }

  async getSearchTags() {
    return GENRES;
  }

  async getSearchResults(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    if (!query && !tags.length && request && request.feed === 'trending') {
      const data = JSON.parse(await this.get(`${API}/home/trending`)).data || [];
      return { results: data.map(toManga) };
    }
    const genres = tags
      .map((t) => {
        const found = GENRES.find((g) => g.id === t.id || g.label === t.label || g.label === t.id);
        return found ? found.id : t.id;
      })
      .join(',');
    const params = { cursor: (metadata && metadata.cursor) || '', name: query };
    if (genres) params.genres = genres;
    const answer = JSON.parse(await this.get(`${API}/search?${qs(params)}`));
    const results = (answer.data || []).map(toManga);
    return { results, metadata: answer.next_cursor && results.length ? { cursor: answer.next_cursor } : undefined };
  }

  async data(path) {
    const answer = JSON.parse(await this.get(`${SITE}${path}/__data.json`));
    const node = (answer.nodes || []).filter((n) => n && n.type === 'data').pop();
    if (!node) throw new Error('LectorJPG: the page has no data');
    return devalue(node.data);
  }

  async getMangaDetails(mangaId) {
    const { serie } = await this.data(`/series/${encodeURIComponent(mangaId)}`);
    if (!serie) throw new Error('LectorJPG: this series is no longer on the site');
    const info = toManga(serie);
    delete info.mangaId;
    info.desc = String(serie.description || '').trim();
    info.status = STATUS[String(serie.status || '').toLowerCase()] || 'UNKNOWN';
    info.completed = info.status === 'COMPLETED';
    info.tags = genresOf(serie);
    if (serie.type) info.tags.unshift(serie.type.charAt(0).toUpperCase() + serie.type.slice(1));
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const { serie } = await this.data(`/series/${encodeURIComponent(mangaId)}`);
    if (!serie || !Array.isArray(serie.seasons)) throw new Error('LectorJPG: the series page has no chapter list');
    const many = serie.seasons.length > 1;
    const chapters = [];
    serie.seasons.forEach((season) => {
      (season.chapters || []).forEach((c) => {
        if (!c || c.status !== 'ready') return;
        const label = `Capítulo ${c.number}${c.name ? `: ${c.name}` : ''}`;
        const chapter = { id: String(c.id), name: many ? `Temporada ${season.number} - ${label}` : label, number: Number(c.number) };
        if (many) chapter.volume = String(season.number);
        const time = Date.parse(c.published_at || c.created_at || '');
        if (!Number.isNaN(time)) chapter.time = time;
        chapters.push(chapter);
      });
    });
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const data = await this.data(`/read/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`);
    const content = (data.currentChapter && data.currentChapter.content) || [];
    const pages = content.map((p) => (/^https?:/.test(p) ? p : `${MEDIA}/${p}`));
    if (!pages.length) throw new Error('LectorJPG returned no pages for this chapter');
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`LectorJPG: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
