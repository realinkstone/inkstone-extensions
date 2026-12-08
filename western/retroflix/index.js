const SITE = 'https://retroflix.org';
const API = SITE + '/wp-json/wp/v2';
const PAGE_SIZE = 24;
const FIELDS = 'slug,title,acf,class_list,yoast_head_json.og_image';

const FEEDS = [
  { id: 'movies', name: 'Movies', query: 'watch-type=46358' },
  { id: 'cartoons', name: 'Cartoons', query: 'watch-type=46413' },
  { id: 'anime', name: 'Early Anime', query: 'collection=89844' },
  { id: 'history', name: 'Cinema History', query: 'collection=89843' },
  { id: 'all', name: 'Recently Added', query: '' },
];

const GENRES = [
  [47823, 'Action'], [46425, 'Adventure'], [46403, 'Animation'], [55296, 'Biography'], [46405, 'Comedy'], [47832, 'Crime'], [46352, 'Documentary'], [46534, 'Drama'], [46404, 'Family'],
  [46426, 'Fantasy'], [50485, 'Film Noir'], [46543, 'History'], [47436, 'Horror'], [47621, 'Music'], [46427, 'Musical'], [47862, 'Mystery'], [46535, 'Romance'], [47824, 'Sci-Fi'],
  [46353, 'Short'], [47461, 'Sport'], [47839, 'Thriller'], [46676, 'War'], [47285, 'Western'],
];

const ADULT = ['la-montagna-del-dio-cannibale', 'eva-la-venere-selvaggia'];
const SUGGESTIVE = ['sex-madness', 'slaves-in-bondage', 'reefer-madness', 'the-naked-kiss', 'marihuana', 'maniac'];

function clean(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

function decode(text) {
  const s = String(text == null ? '' : text);
  if (s.indexOf('&') < 0 && s.indexOf('<') < 0) return clean(s);
  return clean(cheerio.load(`<div id="t">${s}</div>`)('#t').text());
}

function slugOf(mangaId) {
  const slug = String(mangaId || '').trim();
  if (!/^[a-z0-9%_-]+$/i.test(slug)) throw new Error('RetroFlix: unknown title id ' + mangaId);
  return slug;
}

function words(slug) {
  return slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

function terms(item, prefix) {
  const list = (item && item.class_list) || [];
  return Object.keys(list)
    .map((k) => String(list[k]))
    .filter((c) => c.indexOf(prefix) === 0)
    .map((c) => c.slice(prefix.length));
}

function rating(slug, item) {
  const stem = slug.replace(/-[a-z0-9]{3}$/, '');
  if (ADULT.indexOf(stem) >= 0) return 18;
  return SUGGESTIVE.indexOf(stem) >= 0 || terms(item, 'genre-').indexOf('horror') >= 0 ? 16 : 0;
}

function cover(item) {
  const images = item && item.yoast_head_json && item.yoast_head_json.og_image;
  return (images && images[0] && images[0].url) || '';
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 5 } });
    this.items = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map((g) => ({ id: `genre:${g[0]}`, label: g[1] }));
  }

  async get(url, accept) {
    let response = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: accept || 'application/json' } }));
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        if (attempt) throw e;
        continue;
      }
      if (response.status < 500 && response.status !== 429) break;
    }
    if (response.status === 404) throw new Error('RetroFlix: not found (HTTP 404)');
    return { status: response.status, text: String(response.data || '') };
  }

  async json(url) {
    const { status, text } = await this.get(url);
    if (status === 400 && /invalid_page_number/.test(text)) return [];
    if (status < 200 || status >= 300) throw new Error(`RetroFlix: HTTP ${status}`);
    try {
      return JSON.parse(text);
    } catch (e) {
      throw new Error('RetroFlix: the catalog did not answer with data');
    }
  }

  card(item) {
    const slug = String(item.slug);
    const kind = terms(item, 'genre-').filter((g) => g !== 'short').slice(0, 3).map(words).join(', ');
    return { mangaId: slug, title: decode(item.title && item.title.rendered), image: cover(item), summary: kind || undefined, ageRating: rating(slug, item), medium: 'anime' };
  }

  async getSearchResults(request, metadata) {
    const title = clean(request && request.title);
    const page = Math.max(1, (metadata && metadata.page) || 1);
    const picked = ((request && request.includedTags) || []).map((t) => /^genre:(\d+)$/.exec(String((t && t.id) || ''))).filter(Boolean);
    const filters = [];
    if (title) filters.push(`search=${encodeURIComponent(title)}&orderby=relevance`);
    if (picked.length) filters.push(`genre=${picked.map((m) => m[1]).join(',')}`);
    let query = filters.join('&');
    if (!query) query = (FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0]).query;
    const items = await this.json(`${API}/watch?per_page=${PAGE_SIZE}&page=${page}&_fields=${FIELDS}${query ? `&${query}` : ''}`);
    const results = (Array.isArray(items) ? items : []).filter((i) => i && i.slug).map((i) => this.card(i));
    return { results, metadata: results.length === PAGE_SIZE ? { page: page + 1 } : undefined };
  }

  async item(slug) {
    const hit = this.items.get(slug);
    if (hit && Date.now() - hit.at < 300000) return hit.item;
    const list = await this.json(`${API}/watch?slug=${encodeURIComponent(slug)}&_fields=${FIELDS}`);
    const item = Array.isArray(list) ? list[0] : null;
    if (!item) throw new Error('RetroFlix: this title is gone');
    this.items.set(slug, { at: Date.now(), item });
    if (this.items.size > 30) this.items.delete(this.items.keys().next().value);
    return item;
  }

  async year(item) {
    const id = terms(item, 'year-released-')[0];
    if (!/^\d+$/.test(id || '')) return '';
    try {
      const list = await this.json(`${API}/year-released?include=${id}&_fields=name`);
      return (list && list[0] && clean(list[0].name)) || '';
    } catch (e) {
      console.error('RetroFlix: the year failed:', e && e.message);
      return '';
    }
  }

  async getMangaDetails(mangaId) {
    const slug = slugOf(mangaId);
    const item = await this.item(slug);
    const year = await this.year(item);
    const directors = terms(item, 'director-').map(words);
    const cast = terms(item, 'cast-').map(words).slice(0, 8);
    const tags = terms(item, 'genre-').map(words);
    if (terms(item, 'audio-')[0] === 'silent') tags.push('Silent');
    const story = decode(item.acf && item.acf.title_description);
    const info = {
      title: decode(item.title && item.title.rendered),
      image: cover(item),
      desc: [story, cast.length ? `Cast: ${cast.join(', ')}` : ''].filter(Boolean).join('\n\n') || undefined,
      author: directors.join(', ') || undefined,
      status: 'COMPLETED',
      completed: true,
      tags,
      webURL: `${SITE}/watch/${slug}/`,
      medium: 'anime',
      ageRating: rating(slug, item),
    };
    if (/^\d{4}$/.test(year)) info.year = year;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const slug = slugOf(mangaId);
    const item = await this.item(slug);
    return [{ id: 'film', chapterId: 'film', name: terms(item, 'watch-type-')[0] === 'cartoons' ? 'Cartoon' : 'Full film', number: 1 }];
  }

  async page(url) {
    const { status, text } = await this.get(url, 'text/html');
    if (status < 200 || status >= 300) throw new Error(`RetroFlix: HTTP ${status}`);
    return text;
  }

  async getVideos(mangaId, chapterId) {
    const slug = slugOf(mangaId);
    const watch = await this.page(`${SITE}/watch/${slug}/`);
    const players = watch.match(/\/player\/[0-9a-f-]{36}\//g) || [];
    const unique = players.filter((p, i) => players.indexOf(p) === i).slice(0, 4);
    const videos = [];
    for (let i = 0; i < unique.length; i++) {
      const $ = cheerio.load(await this.page(SITE + unique[i]));
      const player = $('video#playback-video').first();
      const url = String(player.attr('src') || player.find('source').first().attr('src') || '');
      if (!/^https:\/\/\S+$/.test(url) || videos.some((v) => v.url === url)) continue;
      const subtitles = [];
      player.find('track').each((_, el) => {
        const src = String($(el).attr('src') || '');
        const code = String($(el).attr('srclang') || 'en');
        if (/^https:\/\//.test(src)) subtitles.push({ url: src, label: clean($(el).attr('label')) || code, language: code, format: /\.srt(\?|$)/i.test(src) ? 'srt' : 'vtt' });
      });
      videos.push({ url, type: /\.m3u8(\?|$)/i.test(url) ? 'hls' : 'mp4', quality: 'Auto', server: unique.length > 1 ? `Internet Archive ${videos.length + 1}` : 'Internet Archive', subtitles });
    }
    if (!videos.length) {
      const file = await this.archived(watch);
      if (file) videos.push({ url: file, type: 'mp4', quality: 'Auto', server: 'Internet Archive' });
    }
    if (!videos.length) throw new Error('RetroFlix: this title has no video file');
    return videos;
  }

  async archived(watch) {
    const m = /archive\.org\/details\/([A-Za-z0-9._-]+)/.exec(watch);
    if (!m) return '';
    const data = await this.json(`https://archive.org/metadata/${m[1]}`);
    const files = ((data && data.files) || []).filter((f) => f && /\.mp4$/i.test(String(f.name || '')) && f.private !== 'true');
    const file = files.find((f) => f.source === 'original') || files[0];
    return file ? `https://archive.org/download/${m[1]}/${String(file.name).split('/').map(encodeURIComponent).join('/')}` : '';
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }
}

module.exports = { Source };
