const CONFIG = {
  "name": "DarkRoom Fansub",
  "origin": "https://lector-darkroomfansub.blogspot.com",
  "seriesLabel": "Series",
  "chapterLabel": "Chapter"
};
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const PAGE_SIZE = 20;
const KIND_WORDS = ['series', 'manga', 'manhwa', 'manhua', 'project', 'proyecto', 'chapter', 'capitulo', 'capítulo', 'oneshot', 'one shot', 'doujinshi', 'update', 'slider', 'nuevo', 'estreno', 'novela', 'novel'];
const STATUS = [
  [/^(ongoing|en emision|en emisión|en curso|emision|emisión|activo|publicandose|publicándose)$/i, 'ONGOING'],
  [/^(completed|completo|completado|finalizado|terminado|end|finished)$/i, 'COMPLETED'],
  [/^(hiatus|pausa|en pausa|pausado)$/i, 'HIATUS'],
  [/^(cancelled|canceled|cancelado|abandonado|dropped)$/i, 'CANCELLED'],
];
const ADULT = /^(\+18|18\+|adulto|adultos|hentai|smut|erotico|erótico|nsfw|sexual)$/i;
const SUGGESTIVE = /^(ecchi|maduro|mature|gore)$/i;

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function postId(entry) {
  return String((/post-(\d+)/.exec(entry.id.$t) || [])[1] || '');
}

function terms(entry) {
  return (entry.category || []).map((c) => String(c.term || '').trim()).filter(Boolean);
}

function link(entry) {
  const found = (entry.link || []).find((l) => l.rel === 'alternate');
  return found ? found.href : undefined;
}

function bigImage(url) {
  return String(url || '')
    .replace(/\/(s\d+(-c)?|w\d+-h\d+[^/]*)\/([^/]+)$/, '/s1600/$3')
    .replace(/=(s\d+(-c)?|w\d+-h\d+[^&]*)$/, '=s1600');
}

function cover(entry) {
  const thumb = entry.media$thumbnail && entry.media$thumbnail.url;
  if (thumb) return bigImage(thumb).replace('/s1600/', '/s400/').replace(/=s1600$/, '=s400');
  const html = (entry.content && entry.content.$t) || '';
  const img = /<img[^>]+src="([^"]+)"/.exec(html);
  return img ? bigImage(img[1]).replace('/s1600/', '/s400/') : undefined;
}

function rating(tags) {
  if (CONFIG.adult || tags.some((t) => ADULT.test(t))) return 18;
  if (tags.some((t) => SUGGESTIVE.test(t))) return 16;
  return undefined;
}

function genresOf(entry, chapterLabel) {
  return terms(entry).filter((t) => {
    const low = t.toLowerCase();
    if (KIND_WORDS.includes(low) || t === chapterLabel || t === entry.title.$t.trim()) return false;
    if (STATUS.some(([re]) => re.test(t))) return false;
    return !/^[\d.]+$/.test(t) && !/^[A-Z#]$/.test(t) && !/^(JP|KR|CN)$/.test(t);
  });
}

function textOf(html) {
  const $ = cheerio.load(`<div>${html}</div>`);
  $('script, style').remove();
  const synopsis = $('#synopsis, #syn_bod, .synopsis').first();
  const text = (synopsis.length ? synopsis : $('div').first()).text();
  return text.replace(/\s*Leer más »\s*$/, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

function chapterLabelIn(html) {
  const m = /clwd\.run\(\s*['"]([^'"]+)['"]\s*\)/.exec(html) || /data-labelchapter="([^"]+)"/.exec(html) || /\blabel\s*=\s*'([^']+)'/.exec(html);
  return m ? m[1].replace(/&amp;/g, '&').trim() : null;
}

function numberOf(title) {
  const m = /(\d+(?:\.\d+)?)/.exec(String(title).replace(/^.*?(cap[ií]tulo|cap\.?|chapter|ch\.?|episodio|ep\.?)\s*/i, ''));
  return m ? parseFloat(m[1]) : undefined;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.labels = new Map();
  }

  getSourceFeeds() {
    return [
      { id: 'updated', name: 'Latest' },
      { id: 'published', name: 'New' },
    ];
  }

  async getSearchResults(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const page = (metadata && metadata.page) || 1;
    const orderby = request && request.feed === 'published' ? 'published' : 'updated';
    const path = query ? '/feeds/posts/summary' : `/feeds/posts/summary/-/${encodeURIComponent(CONFIG.seriesLabel)}`;
    const url = `${CONFIG.origin}${path}?${qs({
      alt: 'json',
      q: query ? `label:"${CONFIG.seriesLabel}" ${query}` : undefined,
      orderby: query ? undefined : orderby,
      'max-results': PAGE_SIZE,
      'start-index': (page - 1) * PAGE_SIZE + 1,
    })}`;
    const feed = (await this.json(url)).feed;
    const entries = feed.entry || [];
    const results = entries.filter((entry) => terms(entry).includes(CONFIG.seriesLabel)).map((entry) => {
      const tags = terms(entry);
      const manga = {
        mangaId: postId(entry),
        title: entry.title.$t.trim(),
        image: cover(entry),
        webURL: link(entry),
        medium: 'comics',
      };
      const age = rating(tags);
      if (age) manga.ageRating = age;
      return manga;
    });
    const total = Number(feed.openSearch$totalResults && feed.openSearch$totalResults.$t) || 0;
    return { results, metadata: page * PAGE_SIZE < total && entries.length ? { page: page + 1 } : undefined };
  }

  async entry(mangaId) {
    return (await this.json(`${CONFIG.origin}/feeds/posts/default/${encodeURIComponent(mangaId)}?alt=json`)).entry;
  }

  async chapterLabel(mangaId, entry) {
    if (this.labels.has(mangaId)) return this.labels.get(mangaId);
    let label = chapterLabelIn((entry.content && entry.content.$t) || '');
    if (!label && link(entry)) label = chapterLabelIn(await this.text(link(entry)));
    if (!label) throw new Error(`${CONFIG.name}: this series does not say which label its chapters use`);
    this.labels.set(mangaId, label);
    return label;
  }

  async getMangaDetails(mangaId) {
    const entry = await this.entry(mangaId);
    const tags = terms(entry);
    let label = null;
    try {
      label = await this.chapterLabel(mangaId, entry);
    } catch (e) {
      label = null;
    }
    const desc = textOf((entry.content && entry.content.$t) || '');
    const said = /Estado\s*:?\s*(en emisi[oó]n|en curso|emisi[oó]n|activo|finalizado|completado|completo|terminado|pausado|en pausa|cancelado|abandonado)/i.exec(cheerio.load(`<div>${(entry.content && entry.content.$t) || ''}</div>`)('div').first().text());
    const status = (STATUS.find(([re]) => tags.some((t) => re.test(t)) || (said && re.test(said[1]))) || [])[1] || 'UNKNOWN';
    const genres = genresOf(entry, label);
    const info = {
      title: entry.title.$t.trim(),
      image: cover(entry),
      desc,
      status,
      completed: status === 'COMPLETED',
      tags: genres,
      webURL: link(entry),
      medium: 'comics',
    };
    const age = rating(genres);
    if (age) info.ageRating = age;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const label = await this.chapterLabel(mangaId, await this.entry(mangaId));
    const path = `${CONFIG.origin}/feeds/posts/summary/-/${encodeURIComponent(CONFIG.chapterLabel)}/${encodeURIComponent(label)}`;
    const size = 150;
    const first = (await this.json(`${path}?${qs({ alt: 'json', 'max-results': size, 'start-index': 1 })}`)).feed;
    const total = Number(first.openSearch$totalResults.$t) || 0;
    const rest = [];
    for (let start = size + 1; start <= total; start += size) {
      rest.push(this.json(`${path}?${qs({ alt: 'json', 'max-results': size, 'start-index': start })}`).then((r) => r.feed.entry || []));
    }
    const entries = (first.entry || []).concat(...(await Promise.all(rest)));
    if (entries.length < total) throw new Error(`${CONFIG.name}: got ${entries.length} of ${total} chapters`);
    const seen = new Set();
    return entries
      .filter((entry) => {
        const id = postId(entry);
        if (!id || seen.has(id) || id === String(mangaId)) return false;
        seen.add(id);
        return true;
      })
      .map((entry) => {
        const chapter = { id: postId(entry), name: entry.title.$t.trim() };
        const number = numberOf(chapter.name);
        if (number !== undefined) chapter.number = number;
        const time = Date.parse(entry.published.$t);
        if (!Number.isNaN(time)) chapter.time = time;
        return chapter;
      });
  }

  async getChapterDetails(mangaId, chapterId) {
    const entry = await this.entry(chapterId);
    const content = (entry.content && entry.content.$t) || '';
    const cut = /href="[^"]*#more"/.test(content) && link(entry);
    const $ = cheerio.load(cut ? await this.text(link(entry)) : `<div>${content}</div>`);
    const pages = [];
    $(cut ? 'div.separator img' : 'img').each((i, el) => {
      const src = ($(el).attr('src') || $(el).attr('data-src') || '').trim();
      if (/^https?:\/\//.test(src) && /blogger\.googleusercontent\.com|bp\.blogspot\.com|googleusercontent\.com/.test(src)) {
        const big = bigImage(src);
        if (!pages.includes(big)) pages.push(big);
      }
    });
    if (pages.length === 0) throw new Error(`${CONFIG.name} returned no pages for this chapter`);
    return { id: chapterId, mangaId, pages };
  }

  async json(url) {
    return JSON.parse(await this.text(url, 'application/json'));
  }

  async text(url, accept) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA, Accept: accept || 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`${CONFIG.name}: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
