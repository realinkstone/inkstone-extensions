const API = 'https://be.aryplus.tv';
const IMAGES = 'https://images.aryplus.tv/';
const CLIENT_KEY = 'ak_37515186786306625012043079404171';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const COUNTRY = 'PK';
const PAGE_SIZE = 20;
const CACHE_MS = 5 * 60 * 1000;
const DIGITAL = 'https://arydigital.tv';
const LONG_CACHE_MS = 6 * 60 * 60 * 1000;
const CAST_WAIT_MS = 2000;
const stopTimer = (timer) => {
  if (typeof clearTimeout === 'function') clearTimeout(timer);
};
const HEDGE_AFTER_MS = 4000;
const HEDGE_ATTEMPTS = 4;
const CAST_LATER = {};

const FEEDS = [
  { id: 'dramas', name: 'Dramas', category: 'dramas' },
  { id: 'latest', name: 'Latest on ARY Plus', category: 'latest on ary plus' },
  { id: 'telefilms', name: 'Telefilms', category: 'telefilms' },
];

const GENRES = [
  { id: 'romance', label: 'Romance' },
  { id: 'comedy', label: 'Comedy' },
  { id: 'suspense', label: 'Suspense' },
  { id: 'thriller', label: 'Thriller' },
  { id: 'crime', label: 'Crime' },
  { id: 'horror', label: 'Horror' },
  { id: 'tragedy', label: 'Tragedy' },
  { id: 'social', label: 'Social' },
  { id: 'religious', label: 'Religious' },
  { id: 'sports', label: 'Sports' },
  { id: 'evergreen', label: 'Evergreen' },
  { id: 'bingeworthy', label: 'Bingeworthy' },
  { id: 'gems', label: 'Gems' },
];

function imageUrl(path) {
  const p = String(path || '').trim();
  if (!p) return '';
  if (/^https?:\/\//i.test(p)) return p;
  if (!/\.(?:webp|png|jpe?g|gif)$/i.test(p)) return '';
  let rest = p.replace(/^\/+/, '');
  try {
    rest = encodeURI(decodeURI(rest));
  } catch (e) {
    rest = rest.replace(/ /g, '%20');
  }
  return IMAGES + rest;
}

function cinematic(s) {
  const logo = imageUrl(s && s.logo);
  const backdrop = imageUrl(s && s.imageCoverDesktop);
  return logo && backdrop ? { logo, backdrop } : null;
}

function trailerUrl(s) {
  const t = String((s && s.trailer) || '').trim();
  return /^https:\/\/[^\s]+\.m3u8(\?[^\s]*)?$/i.test(t) ? t : null;
}

function ageOf(text) {
  const n = parseInt(String(text || '').replace(/[^0-9]/g, ''), 10);
  if (!Number.isFinite(n)) return 0;
  if (n >= 18) return 18;
  if (n >= 16) return 16;
  return 0;
}

function playable(s) {
  return s && s._id && s.drmEnabled !== true && s.isLive !== true;
}

const ACRONYMS = ['ARY', 'OST', 'TV', 'PTV', 'FM', 'DJ', 'UK', 'USA', 'UAE', 'PSL', 'CID', 'GM'];
function prettyTitle(raw) {
  const t = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!/[A-Za-z]/.test(t) || /[a-z]/.test(t)) return t;
  return t.replace(/[A-Za-z][A-Za-z']*/g, (w) => (ACRONYMS.indexOf(w) !== -1 ? w : w.charAt(0) + w.slice(1).toLowerCase()));
}

function minutesOf(value) {
  if (value === undefined || value === null || value === '') return 0;
  const text = String(value).trim();
  let seconds = 0;
  if (/^\d+(?::\d+){1,2}$/.test(text)) {
    const parts = text.split(':').map(Number);
    seconds = parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
  } else if (/^\d+(?:\.\d+)?$/.test(text)) seconds = parseFloat(text);
  return Math.round(seconds / 60);
}

function secondsOf(value) {
  if (value === undefined || value === null || value === '') return undefined;
  const text = String(value).trim();
  let seconds = 0;
  if (/^\d+(?::\d+){1,2}$/.test(text)) {
    const parts = text.split(':').map(Number);
    seconds = parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
  } else if (/^\d+(?:\.\d+)?$/.test(text)) seconds = parseFloat(text);
  return seconds > 0 ? Math.round(seconds) : undefined;
}

function createdOf(id) {
  const m = /^([0-9a-f]{8})[0-9a-f]{16}$/i.exec(String(id || ''));
  if (!m) return undefined;
  const ms = parseInt(m[1], 16) * 1000;
  return ms > Date.UTC(2020, 0, 1) && ms < Date.now() + 86400000 ? ms : undefined;
}

function squash(text) {
  let t = String(text || '').toLowerCase();
  if (typeof t.normalize === 'function') t = t.normalize('NFKD');
  return t.replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
}

function distance(a, b) {
  let row = [];
  for (let j = 0; j <= b.length; j++) row.push(j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length];
}

function sameTitle(a, b) {
  const x = squash(a);
  const y = squash(b);
  if (!x || !y) return false;
  if (x === y) return true;
  return x.length >= 12 && y.length >= 12 && x.replace(/\D/g, '') === y.replace(/\D/g, '') && distance(x, y) <= 1;
}

function samePerson(a, b) {
  const x = squash(a);
  const y = squash(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const wa = String(a).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const wb = String(b).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const small = wa.length <= wb.length ? wa : wb;
  const big = wa.length <= wb.length ? wb : wa;
  if (small.length >= 2 && small.every((w) => big.indexOf(w) !== -1)) return true;
  return x.length >= 8 && x[0] === y[0] && distance(x, y) <= 2;
}

function isClip(s) {
  if (/\bOST\b|teaser|trailer|promo/i.test(String(s && s.title))) return true;
  const mins = minutesOf(s && s.duration);
  return !!s && s.seriesType === 'singleVideo' && mins > 0 && mins < 20;
}

const LANGUAGE_NAMES = { en: 'English', ur: 'Urdu', ar: 'Arabic', hi: 'Hindi', pa: 'Punjabi', fr: 'French', es: 'Spanish', tr: 'Turkish' };

function describeMaster(text) {
  let height = 0;
  for (const m of String(text || '').matchAll(/RESOLUTION=\d+x(\d+)/g)) height = Math.max(height, parseInt(m[1], 10));
  const languages = [];
  for (const m of String(text || '').matchAll(/#EXT-X-MEDIA:TYPE=SUBTITLES[^\n]*/g)) {
    const code = (/LANGUAGE="([^"]+)"/i.exec(m[0]) || [])[1] || '';
    const name = LANGUAGE_NAMES[code.toLowerCase().slice(0, 2)] || (code ? code.toUpperCase() : 'Subtitles');
    if (languages.indexOf(name) === -1) languages.push(name);
  }
  return { height, languages };
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.ages = new Map();
    this.episodeCache = new Map();
    this.castCache = new Map();
    this.castPending = new Map();
    this.digital = null;
    this.digitalPending = null;
    this.catalogCache = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map((g) => ({ id: g.id, label: g.label }));
  }

  card(s) {
    const age = ageOf(s.ageRating);
    this.ages.set(s._id, age);
    const tags = Array.isArray(s.genreId) ? s.genreId.map((g) => (g && g.title) || g).filter((g) => typeof g === 'string') : [];
    const mins = minutesOf(s.duration);
    const count = Number(s.episodeCount);
    const what = s.seriesType === 'singleVideo' ? `Telefilm${mins ? `, ${mins} min` : ''}` : Number.isFinite(count) && count > 0 ? `${count} ${count === 1 ? 'episode' : 'episodes'}` : '';
    const rated = String(s.ageRating || '').trim();
    const summary = [what, rated ? `rated ${rated}` : ''].filter(Boolean).join(', ');
    return {
      mangaId: s._id,
      title: prettyTitle(s.title || s._id),
      image: (imageUrl(s.imagePoster) || imageUrl(s.imageCoverBig)),
      summary: summary || undefined,
      tags: tags.length ? tags : undefined,
      ageRating: age || undefined,
      webURL: `https://aryplus.tv/series/${s._id}`,
      medium: 'anime',
      ...(cinematic(s) || {}),
    };
  }

  async getSearchResults(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const feedId = (request && request.feed) || FEEDS[0].id;
    const page = (metadata && metadata.page) || 1;

    if (/^cast(?:name)?:/.test(feedId) && !query) return this.castTitles(feedId);

    if (query) {
      const data = await this.json(`${API}/api/v2/search`, { method: 'POST', body: { query }, repeatable: true });
      const list = Array.isArray(data && data.series) ? data.series : [];
      const results = [];
      const seen = new Set();
      for (const s of list) {
        if (!playable(s) || seen.has(s._id)) continue;
        seen.add(s._id);
        results.push(this.card(s));
      }
      return { results };
    }

    const category = included.length > 0 && included[0] && included[0].id ? String(included[0].id) : (FEEDS.find((f) => f.id === feedId) || FEEDS[0]).category;
    const data = await this.json(`${API}/api/series/byCatID/status/pg/${encodeURIComponent(category)}/${COUNTRY}?limit=${PAGE_SIZE}&page=${page}`);
    const results = [];
    const seen = new Set();
    for (const s of (data && data.series) || []) {
      if (!playable(s) || seen.has(s._id)) continue;
      seen.add(s._id);
      results.push(this.card(s));
    }
    const more = data && data.pagination && data.pagination.hasNextPage === true;
    return { results, metadata: more ? { page: page + 1 } : undefined };
  }

  async html(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA, Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`ARY Digital: HTTP ${response.status}`);
    return response.data;
  }

  async digitalSlugs() {
    if (this.digital && Date.now() - this.digital.at < LONG_CACHE_MS) return this.digital.list;
    if (!this.digitalPending) {
      this.digitalPending = this.html(`${DIGITAL}/drama.xml`).then(
        (xml) => {
          const list = [];
          for (const m of String(xml).matchAll(/<loc>\s*https:\/\/arydigital\.tv\/drama\/([a-z0-9-]+)\/?\s*<\/loc>/g)) if (list.indexOf(m[1]) === -1) list.push(m[1]);
          this.digital = { at: Date.now(), list };
          this.digitalPending = null;
          return list;
        },
        (e) => {
          this.digitalPending = null;
          throw e;
        }
      );
    }
    return this.digitalPending;
  }

  async digitalCast(title) {
    const slug = (await this.digitalSlugs()).find((x) => sameTitle(x.replace(/-/g, ' '), title));
    if (!slug) return [];
    const $ = cheerio.load(await this.html(`${DIGITAL}/drama/${slug}/`));
    const cards = [];
    $('article.cast-card').each((i, el) => {
      const card = $(el);
      const name = card.find('h4').first().text().replace(/\s+/g, ' ').trim();
      const path = card.find('a').first().attr('href') || '';
      const src = card.find('img').first().attr('src') || '';
      if (!name) return;
      cards.push({
        name,
        role: card.find('span').first().text().replace(/\s+/g, ' ').trim(),
        path: /^\/pakistani-(?:actors|actresses)\/[a-z0-9-]+\/?$/.test(path) ? path : '',
        image: /^\/_next\/image\/\?url=/.test(src) ? `${DIGITAL}${src}` : /^https:\/\//.test(src) ? src : '',
      });
    });
    return cards;
  }

  async castOf(mangaId, title, names) {
    const hit = this.castCache.get(mangaId);
    if (hit && Date.now() - hit.at < LONG_CACHE_MS) return hit.list;
    let running = this.castPending.get(mangaId);
    if (!running) {
      const promise = this.buildCast(mangaId, title, names).catch(() => undefined);
      running = { promise, at: Date.now() };
      this.castPending.set(mangaId, running);
      promise.then(() => this.castPending.delete(mangaId));
    }
    const pending = running.promise;
    const left = CAST_WAIT_MS - (Date.now() - running.at);
    let timer;
    const waited = new Promise((resolve) => {
      timer = setTimeout(() => resolve(CAST_LATER), Math.max(0, left));
    });
    const ready = await Promise.race([pending, waited]);
    if (ready !== CAST_LATER) {
      stopTimer(timer);
      return ready;
    }
    const bare = names.slice(0, 30).map((name) => ({ name, feed: `castname:${name}` }));
    return bare.length ? bare : undefined;
  }

  async buildCast(mangaId, title, names) {
    let cards = [];
    let failed = false;
    try {
      cards = await this.digitalCast(title);
    } catch (e) {
      cards = [];
      failed = true;
    }
    const used = new Set();
    const list = [];
    const entry = (card, name) => {
      const out = { name: card ? card.name : name };
      if (card && card.image) out.image = card.image;
      if (card && card.role) out.role = card.role;
      out.feed = card && card.path ? `cast:${card.path}` : `castname:${name}`;
      return out;
    };
    for (const name of names) {
      const i = cards.findIndex((c, k) => !used.has(k) && samePerson(c.name, name));
      if (i >= 0) used.add(i);
      list.push(entry(i >= 0 ? cards[i] : null, name));
    }
    cards.forEach((c, k) => {
      if (!used.has(k)) list.push(entry(c, c.name));
    });
    const result = list.slice(0, 30);
    if (!failed) this.castCache.set(mangaId, { at: Date.now(), list: result });
    return result.length ? result : undefined;
  }

  async catalog() {
    if (this.catalogCache && Date.now() - this.catalogCache.at < CACHE_MS * 6) return this.catalogCache.list;
    const url = (page) => `${API}/api/series/byCatID/status/pg/dramas/${COUNTRY}?limit=${PAGE_SIZE}&page=${page}`;
    const first = await this.json(url(1));
    const total = Math.min(Math.max(Number(first && first.pagination && first.pagination.totalPages) || 1, 1), 40);
    const pages = [first];
    for (let from = 2; from <= total; from += 4) {
      const batch = [];
      for (let page = from; page < from + 4 && page <= total; page++) batch.push(this.json(url(page)).catch(() => null));
      pages.push(...(await Promise.all(batch)));
    }
    const list = [];
    const seen = new Set();
    for (const data of pages) {
      for (const s of (data && data.series) || []) {
        if (!playable(s) || seen.has(s._id)) continue;
        seen.add(s._id);
        list.push(s);
      }
    }
    this.catalogCache = { at: Date.now(), list };
    return list;
  }

  async castTitles(feedId) {
    const found = new Map();
    let name = '';
    if (feedId.indexOf('cast:') === 0) {
      const path = feedId.slice(5);
      if (!/^\/pakistani-(?:actors|actresses)\/[a-z0-9-]+\/?$/.test(path)) throw new Error('ARY Plus: not a cast page');
      try {
        const $ = cheerio.load(await this.html(`${DIGITAL}${path}`));
        name = $('h1').first().text().replace(/\s+/g, ' ').trim();
        const slugs = [];
        $('a[href^="/drama/"]').each((i, el) => {
          const m = /^\/drama\/([a-z0-9-]+)\/?$/.exec($(el).attr('href') || '');
          if (m && slugs.indexOf(m[1]) === -1) slugs.push(m[1]);
        });
        const catalog = slugs.length ? await this.catalog() : [];
        for (const slug of slugs) {
          const s = catalog.find((c) => sameTitle(slug.replace(/-/g, ' '), c.title));
          if (s) found.set(s._id, s);
        }
      } catch (e) {
        found.clear();
      }
      if (!name) name = path.split('/').filter(Boolean).pop().replace(/-/g, ' ');
    } else {
      name = feedId.slice('castname:'.length).trim();
    }
    if (name) {
      try {
        const data = await this.json(`${API}/api/v2/search`, { method: 'POST', body: { query: name }, repeatable: true });
        for (const s of Array.isArray(data && data.series) ? data.series : []) {
          if (playable(s) && s.cast_match && !isClip(s) && !found.has(s._id)) found.set(s._id, s);
        }
      } catch (e) {
        if (!found.size) throw e;
      }
    }
    return { results: [...found.values()].map((s) => this.card(s)) };
  }

  async seriesOf(mangaId) {
    return this.json(`${API}/api/series/${encodeURIComponent(mangaId)}`);
  }

  async getMangaDetails(mangaId) {
    const s = await this.seriesOf(mangaId);
    const tags = (Array.isArray(s.genreId) ? s.genreId : []).map((g) => (g && g.title) || g).filter((g) => typeof g === 'string');
    const cast = (Array.isArray(s.cast) ? s.cast : []).filter((n) => typeof n === 'string' && n.trim());
    const age = s.ageRating !== undefined ? ageOf(s.ageRating) : this.ages.get(mangaId) || 0;
    return {
      mangaInfo: {
        title: prettyTitle(s.title || mangaId),
        image: (imageUrl(s.imagePoster) || imageUrl(s.imageCoverBig)),
        banner: imageUrl(s.imageCoverDesktop) || undefined,
        ...(cinematic(s) || {}),
        trailer: trailerUrl(s) || undefined,
        author: cast.join(', ') || undefined,
        cast: await this.castOf(mangaId, s.title, cast),
        desc: String(s.description || '').trim() || undefined,
        status: 'UNKNOWN',
        tags,
        ageRating: age,
        webURL: `https://aryplus.tv/series/${mangaId}`,
        medium: 'anime',
      },
    };
  }

  async episodesOf(mangaId) {
    const hit = this.episodeCache.get(mangaId);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.list;
    const data = await this.json(`${API}/api/cdn/${encodeURIComponent(mangaId)}`);
    const list = (Array.isArray(data && data.episode) ? data.episode : []).slice();
    await this.addMissing(list);
    this.episodeCache.set(mangaId, { at: Date.now(), list });
    return list;
  }

  async addMissing(list) {
    if (!list.length) return;
    const seen = new Set(list.map((e) => String(e && e._id)));
    const numbered = list.filter((e) => e && e._id && Number.isFinite(Number(e.videoEpNumber))).sort((a, b) => Number(a.videoEpNumber) - Number(b.videoEpNumber));
    const starts = [];
    for (let i = 0; i < numbered.length; i++) {
      const next = numbered[i + 1];
      if (!next || Number(next.videoEpNumber) - Number(numbered[i].videoEpNumber) > 1) starts.push(numbered[i]);
    }
    if (!numbered.length) starts.push(list[list.length - 1]);
    let budget = 80;
    for (const first of starts.slice(-20).reverse()) {
      if (budget <= 0) return;
      let nextId = '';
      try {
        budget--;
        const detail = await this.json(`${API}/api/cdn/ep/${encodeURIComponent(String(first._id))}`);
        nextId = String((detail && detail.episode && detail.episode.nextEpId) || '');
      } catch (e) {
        continue;
      }
      while (nextId && !seen.has(nextId) && budget > 0) {
        budget--;
        let episode = null;
        try {
          const detail = await this.json(`${API}/api/cdn/ep/${encodeURIComponent(nextId)}`);
          episode = detail && detail.episode && detail.episode._id ? detail.episode : null;
        } catch (e) {
          episode = null;
        }
        if (!episode) break;
        seen.add(nextId);
        list.push(episode);
        nextId = String(episode.nextEpId || '');
      }
    }
  }

  async getChapters(mangaId) {
    const s = await this.seriesOf(mangaId);
    if (s.seriesType === 'singleVideo') {
      if (s.drmEnabled === true) throw new Error('ARY Plus: this title is copy protected (DRM) and cannot be played here');
      return [{ id: 'main', chapterId: 'main', name: 'Full telefilm', number: 1, duration: secondsOf(s.duration) }];
    }
    const list = await this.episodesOf(mangaId);
    const rows = [];
    for (const e of list) {
      if (!e || !e._id || e.drmEnabled === true || !e.videoSource) continue;
      const number = Number(e.videoEpNumber);
      const created = Date.parse(e.createdAd || '') || createdOf(e._id);
      rows.push({
        id: String(e._id),
        chapterId: String(e._id),
        name: String(e.title || (Number.isFinite(number) ? `Episode ${number}` : 'Episode')).trim(),
        number: Number.isFinite(number) ? number : undefined,
        time: Number.isFinite(created) ? created : undefined,
        duration: secondsOf(e.videoLength),
      });
    }
    if (!rows.length) throw new Error('ARY Plus has no playable episodes for this title yet');
    rows.sort((a, b) => (b.number || 0) - (a.number || 0));
    return rows;
  }

  async getVideos(mangaId, chapterId) {
    let url = '';
    if (chapterId === 'main') {
      const s = await this.seriesOf(mangaId);
      if (s.drmEnabled === true) throw new Error('ARY Plus: this title is copy protected (DRM) and cannot be played here');
      url = String(s.seiresCDN || '');
    } else {
      const list = await this.episodesOf(mangaId);
      const e = list.find((x) => x && String(x._id) === String(chapterId));
      if (e && e.drmEnabled === true) throw new Error('ARY Plus: this episode is copy protected (DRM) and cannot be played here');
      url = e ? String(e.videoSource || '') : '';
    }
    if (!/^https?:\/\//i.test(url)) throw new Error('ARY Plus has no video for this episode yet');

    let info = { height: 0, languages: [] };
    try {
      const master = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA } }));
      if (master.status === 200) info = describeMaster(master.data);
    } catch (e) {
      info = { height: 0, languages: [] };
    }
    const parts = ['Auto'];
    if (info.height) parts.push(`up to ${info.height}p`);
    let label = parts.join(' ');
    if (info.languages.length) label += `, ${info.languages.join(' and ')} Softsub`;
    return [{ url, quality: label, type: 'hls', server: 'ARY Plus' }];
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  hedged(req) {
    return new Promise((resolve, reject) => {
      let started = 0;
      let open = 0;
      let done = false;
      let failure = null;
      let timer;
      const end = (settle, value) => {
        if (done) return;
        done = true;
        stopTimer(timer);
        settle(value);
      };
      const retry = () => {
        if (done) return;
        if (started < HEDGE_ATTEMPTS) launch();
        else if (open === 0) end(failure.error ? reject : resolve, failure.error || failure.response);
      };
      const launch = () => {
        if (done || started >= HEDGE_ATTEMPTS) return;
        started += 1;
        open += 1;
        stopTimer(timer);
        if (started < HEDGE_ATTEMPTS) timer = setTimeout(launch, HEDGE_AFTER_MS);
        this.requests.schedule(App.createRequest(req)).then(
          (response) => {
            open -= 1;
            if (response.status < 500) return end(resolve, response);
            failure = { response };
            retry();
          },
          (error) => {
            open -= 1;
            failure = { error };
            retry();
          }
        );
      };
      launch();
    });
  }

  async json(url, opts) {
    const headers = { 'User-Agent': UA, Accept: 'application/json', 'x-api-key': CLIENT_KEY };
    const req = { url, method: (opts && opts.method) || 'GET', headers };
    if (opts && opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      req.body = JSON.stringify(opts.body);
    }
    const response = req.method === 'GET' || (opts && opts.repeatable) ? await this.hedged(req) : await this.requests.schedule(App.createRequest(req));
    if (response.status === 404) throw new Error('ARY Plus: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`ARY Plus: HTTP ${response.status}`);
    try {
      return JSON.parse(response.data);
    } catch (e) {
      throw new Error('ARY Plus returned a page that is not data');
    }
  }
}

module.exports = { Source };

;(function () {
  var Source = module.exports && module.exports.Source;
  if (typeof Source !== 'function') return;

  var FLAGS = {"check":false,"explicit":false};
  var REFUSAL = 'This title is blocked by the content filter.';

  var ALWAYS = /lolicon|lolikon|rorikon|shotacon|shotakon|toddlercon|toddlerkon|jailbait|child porn|pornografia infantil|boku no pico|kodomo no jikan|ロリコン|ショタコン|лоликон|шотакон|сётакон|萝莉控|蘿莉控|正太控|롤리콘|쇼타콘|لوليكون|شوتاكون/;
  var SPLIT = /\b(?:loli|shota|toddler) con\b/;
  var CHARACTER = /\blolis?\b|\bshotas?\b|ロリ|ショタ|萝莉|蘿莉|正太|로리|쇼타|лоли|шота|لولي|شوتا/;
  var NAMED = /\b(?:lolis?|lolita|shotas?)\b/;
  var PUPIL = /school ?girls?\b|school ?boys?\b|elementary school|middle school|junior high|high ?school (?:girl|boy|student)|primary school|colegial[a-z]*|escuela (?:primaria|secundaria)|de primaria|estudiantes? de (?:secundaria|preparatoria)|\bni[ñn][ao]s?\b|\bni[ñn]it[ao]s?\b|shou?gakusei|chuu?gakusei|\bj[kcs]\b|女子[小中高]|[小中]学生|초등학생|중학생|여고생/;
  var SHOWS = /\bben ?10\b|loud house|casa ruidosa|casa loud|gravity falls|phineas (?:and|y) ferb|powerpuff|chicas superpoderosas|dexter'?s lab|laboratorio de dexter|odd ?parents|padrinos magicos|steven universe|adventure time|hora de aventuras?|teen titans|jovenes titanes|kim possible|danny phantom|jimmy neutron|american dragon|amazing world of gumball|mundo de gumball|\brugrats\b|dora the explorer|dora la exploradora|lilo (?:and|y|&) stitch|the incredibles|los increibles|turning red|total drama|isla del drama|owl house|\bamphibia\b|star vs\.? (?:the )?(?:forces|las fuerzas)|miraculous|my hero academia|boku no hero|\bnaruto\b|pokemon|\bdigimon\b|doraemon|crayon shin|yotsuba|made in abyss|spy ?x ?family|ro ?kyu ?bu/;
  var BARE = new Set(['loli', 'lolis', 'lolita', 'shota', 'shotas', 'ロリ', 'ショタ', '萝莉', '蘿莉', '正太', '로리', '쇼타', 'лоли', 'шота', 'لولي', 'شوتا', 'underage', 'preteen', 'pre teen', 'pedophilia', 'paedophilia', 'pedofilia', 'child abuse', 'cub']);
  var EXPLICIT = new Set(['adult', 'adults', 'adulto', 'adultos', 'adulte', 'adultes', 'hentai', 'smut', 'erotic', 'erotica', 'erotico', 'erotique', 'erotik', 'pornographic', 'pornografico', 'pornografia', 'porn', 'porno', 'nsfw', '18+', '+18', '19+', '+19', 'r18', 'r 18', 'explicit', 'explicit sex', 'sexual content', 'sexual violence', 'uncensored', 'sin censura', 'dewasa', 'yetiskin', 'ผู้ใหญ่', '成人', 'エロ', '色情', '성인', 'بالغين', 'للبالغين']);

  var refused = new Set();
  var cleared = new Set();
  var pending = new Map();

  function fold(value) {
    var text = String(value === undefined || value === null ? '' : value).toLowerCase();
    if (text.normalize) text = text.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');
    return text.replace(/[_\-‐-―]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function words(value, out) {
    if (value === undefined || value === null) return out;
    if (Array.isArray(value)) {
      value.forEach(function (one) {
        words(one, out);
      });
    } else if (typeof value === 'object') {
      words(value.label || value.name || value.title || value.id, out);
      if (value.tags) words(value.tags, out);
    } else {
      out.push(fold(value));
    }
    return out;
  }

  function banned(word) {
    return ALWAYS.test(word) || SPLIT.test(word) || CHARACTER.test(word) || BARE.has(word) || (FLAGS.explicit && (SHOWS.test(word) || PUPIL.test(word)));
  }

  function blocks(item) {
    if (!item || typeof item !== 'object') return false;
    var names = words([item.title, item.titles, item.altTitles], []);
    var tags = words([item.tags, item.genres], []);
    var explicit = FLAGS.explicit || Number(item.ageRating) >= 18 || tags.some(function (tag) {
      return EXPLICIT.has(tag);
    });
    if (names.some(function (name) { return ALWAYS.test(name) || (explicit && NAMED.test(name)); })) return true;
    if (FLAGS.explicit && names.concat(tags).some(function (word) { return SHOWS.test(word) || PUPIL.test(word); })) return true;
    return tags.some(function (tag) {
      if (ALWAYS.test(tag) || SPLIT.test(tag)) return true;
      if (BARE.has(tag)) return explicit;
      return CHARACTER.test(tag);
    });
  }

  function keep(list) {
    return list.filter(function (item) {
      if (!item) return true;
      var id = String(item.mangaId);
      if (refused.has(id)) return false;
      if (!blocks(item)) return true;
      refused.add(id);
      return false;
    });
  }

  function refusedQuery(request) {
    if (!request) return false;
    var query = fold(request.title);
    if (ALWAYS.test(query) || (FLAGS.explicit && (NAMED.test(query) || SHOWS.test(query) || PUPIL.test(query)))) return true;
    return words(request.includedTags, []).some(banned);
  }

  function prune(list) {
    if (!Array.isArray(list)) return list;
    var out = [];
    list.forEach(function (entry) {
      if (entry && Array.isArray(entry.tags)) {
        out.push(Object.assign({}, entry, { tags: prune(entry.tags) }));
        return;
      }
      var said = words(entry, []);
      if (entry && typeof entry === 'object') said.push(fold(entry.id));
      if (!said.some(banned)) out.push(entry);
    });
    return out;
  }

  var proto = Source.prototype;
  function wrap(name, make) {
    var inner = proto[name];
    if (typeof inner === 'function') proto[name] = make(inner);
  }

  wrap('getSearchResults', function (inner) {
    return async function (request) {
      if (refusedQuery(request)) return { results: [] };
      var out = await inner.apply(this, arguments);
      var list = Array.isArray(out) ? out : out && out.results;
      if (!Array.isArray(list)) return out;
      var kept = keep(list);
      if (kept.length === list.length) return out;
      return Array.isArray(out) ? kept : Object.assign({}, out, { results: kept });
    };
  });

  wrap('getMangaDetails', function (inner) {
    return function (mangaId) {
      var self = this;
      var args = arguments;
      var id = String(mangaId);
      var work = (async function () {
        if (refused.has(id)) throw new Error(REFUSAL);
        var out = await inner.apply(self, args);
        var info = out && (out.mangaInfo || out);
        if (blocks(info)) {
          refused.add(id);
          throw new Error(REFUSAL);
        }
        cleared.add(id);
        if (info && Array.isArray(info.related)) info.related = keep(info.related);
        return out;
      })();
      pending.set(id, work);
      var done = function () {
        if (pending.get(id) === work) pending.delete(id);
      };
      work.then(done, done);
      return work;
    };
  });

  async function allow(self, id) {
    if (refused.has(id)) throw new Error(REFUSAL);
    if (!FLAGS.check || cleared.has(id) || typeof self.getMangaDetails !== 'function') return;
    try {
      await (pending.get(id) || self.getMangaDetails(id));
    } catch (error) {
      if (refused.has(id) || FLAGS.explicit) throw error;
    }
  }

  ['getChapters', 'getChapterDetails', 'getVideos', 'getChapterDates', 'getPageData'].forEach(function (name) {
    wrap(name, function (inner) {
      return async function (mangaId) {
        await allow(this, String(mangaId));
        return inner.apply(this, arguments);
      };
    });
  });

  wrap('getSearchTags', function (inner) {
    return async function () {
      return prune(await inner.apply(this, arguments));
    };
  });

  wrap('getSourceFeeds', function (inner) {
    return function () {
      var feeds = inner.apply(this, arguments);
      if (!Array.isArray(feeds)) return feeds;
      return feeds.filter(function (feed) {
        return !feed || !(banned(fold(feed.name)) || banned(fold(feed.id)));
      });
    };
  });
})();
