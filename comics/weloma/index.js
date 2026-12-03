const SITE = 'https://weloma.art';
const LIST = `${SITE}/l/0OYCn`;
const SEARCH_PAGE = `${SITE}/search`;
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'recent', name: 'Latest Updates', sort: 'last_update' },
  { id: 'popular', name: 'Most Viewed', sort: 'views' },
];

const BLOCKED_SLUGS = ['lolicon', 'shotacon'];
const BLOCKED_NAME = /(^|[^a-z])(loli|lolicon|shota|shotacon|toddlercon)([^a-z]|$)/i;
const EXPLICIT_18 = ['adult', 'smut', 'erotic', 'hardcore', 'ero-manga-meta-fiction'];
const SUGGESTIVE_16 = ['ecchi', 'mature', 'gore', 'gore-mild', 'yaoi', 'ecchi-light'];

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function slugOf(label) {
  return clean(label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function decode64(text) {
  const raw = clean(text);
  if (!raw) return '';
  try {
    return App.base64Decode(raw);
  } catch (e) {
    return '';
  }
}

function absolute(url) {
  const raw = String(url || '').trim();
  if (!raw || raw.startsWith('data:')) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('//')) return 'https:' + raw;
  return SITE + (raw.startsWith('/') ? '' : '/') + raw;
}

function relativeTime(text) {
  const m = /(\d+|an?)\s*(second|minute|hour|day|week|month|year)s?\s+ago/i.exec(String(text || ''));
  if (!m) return undefined;
  const n = /^an?$/i.test(m[1]) ? 1 : parseInt(m[1], 10);
  const unit = { second: 1000, minute: 60000, hour: 3600000, day: 86400000, week: 604800000, month: 2592000000, year: 31536000000 }[m[2].toLowerCase()];
  if (!Number.isFinite(n) || !unit) return undefined;
  return Date.now() - n * unit;
}

function statusOf(text) {
  const t = clean(text).toLowerCase();
  if (/going|ongoing/.test(t)) return 'ONGOING';
  if (/complete/.test(t)) return 'COMPLETED';
  if (/drop|cancel/.test(t)) return 'CANCELLED';
  return 'UNKNOWN';
}

function ageOfSlugs(slugs) {
  let age = 0;
  for (const s of slugs) {
    if (EXPLICIT_18.indexOf(s) >= 0) return 18;
    if (SUGGESTIVE_16.indexOf(s) >= 0) age = 16;
  }
  return age;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.tags = null;
    this.explicit = null;
    this.explicitPromise = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    if (this.tags) return this.tags;
    const $ = cheerio.load(await this.get(SEARCH_PAGE));
    const tags = [];
    const seen = new Set();
    $('#chontheloai li.item[data-genres]').each((_, li) => {
      const id = clean($(li).attr('data-genres')).toLowerCase();
      const label = clean($(li).text());
      if (!id || !label || seen.has(id) || BLOCKED_SLUGS.indexOf(id) >= 0 || BLOCKED_NAME.test(label)) return;
      seen.add(id);
      tags.push({ id, label });
    });
    if (!tags.length) throw new Error('Weloma: the genre list is empty');
    this.tags = tags;
    return tags;
  }

  parseList($) {
    const results = [];
    const seen = new Set();
    $('.thumb-item-flow').each((_, el) => {
      const card = $(el);
      const href = card.find('a[href^="/m/"]').first().attr('href') || '';
      const mangaId = (/^\/m\/([^/?#]+)/.exec(href) || [])[1];
      if (!mangaId || seen.has(mangaId)) return;
      const lastLink = card.find('.chapter-title a').first().attr('href');
      if (lastLink !== undefined && !/^\/c\/[^/?#]+/.test(lastLink)) return;
      const title = clean(card.find('.series-title a').first().attr('title')) || clean(card.find('.series-title a').first().text());
      const style = card.find('.img-in-ratio').first().attr('style') || '';
      const cover = (/url\(\s*['"]?([^'")]+)/.exec(style) || [])[1] || '';
      if (!title) return;
      seen.add(mangaId);
      results.push({
        mangaId,
        title,
        image: absolute(cover.replace(/\?imgmax=\d+$/, '')),
        webURL: `${SITE}/m/${mangaId}`,
        medium: 'comics',
      });
    });
    const m = /Page\s+(\d+)\s+of\s+(\d+)/i.exec($('.btn-group button[disabled]').text());
    const pager = m ? { page: parseInt(m[1], 10), pages: parseInt(m[2], 10) } : null;
    return { results, pager };
  }

  async explicitIds() {
    if (this.explicit) return this.explicit;
    if (this.explicitPromise) return this.explicitPromise;
    const url = (slug, page) => `${LIST}?genre=${slug}&ungenre=${BLOCKED_SLUGS.join(',')}${page > 1 ? `&page=${page}` : ''}`;
    this.explicitPromise = (async () => {
      const ids = new Set();
      const firsts = await Promise.all(['adult', 'smut', 'erotic', 'hardcore'].map(async (slug) => ({ slug, parsed: this.parseList(cheerio.load(await this.get(url(slug, 1)))) })));
      const rest = [];
      for (const { slug, parsed } of firsts) {
        parsed.results.forEach((r) => ids.add(r.mangaId));
        const pages = parsed.pager ? Math.min(parsed.pager.pages, 30) : 1;
        for (let page = 2; page <= pages; page++) rest.push({ slug, page });
      }
      const loaded = await Promise.all(rest.map(async ({ slug, page }) => this.parseList(cheerio.load(await this.get(url(slug, page))))));
      loaded.forEach((parsed) => parsed.results.forEach((r) => ids.add(r.mangaId)));
      this.explicit = ids;
      return ids;
    })();
    this.explicitPromise.catch(() => {
      this.explicitPromise = null;
    });
    return this.explicitPromise;
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') return { results: [] };
    const query = clean(request && request.title);
    const page = (metadata && metadata.page) || 1;
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    const tags = [];
    for (const t of (request && request.includedTags) || []) {
      const id = String(t && typeof t === 'object' ? (t.id !== undefined && t.id !== '' ? t.id : t.label) : t === undefined || t === null ? '' : t).trim().toLowerCase();
      if (id && /^[a-z0-9][a-z0-9/_-]*$/.test(id) && tags.indexOf(id) < 0) tags.push(id);
    }
    if (tags.some((t) => BLOCKED_SLUGS.indexOf(t) >= 0 || BLOCKED_NAME.test(t))) return { results: [] };

    const params = [];
    if (query) params.push(`name=${encodeURIComponent(query)}`);
    if (tags.length) params.push(`genre=${tags.map(encodeURIComponent).join(',')}`);
    params.push(`ungenre=${BLOCKED_SLUGS.join(',')}`);
    params.push(`sort=${feed.sort}`);
    if (page > 1) params.push(`page=${page}`);
    const parsed = this.parseList(cheerio.load(await this.get(`${LIST}?${params.join('&')}`)));
    let results = parsed.results;

    const asked = tags.slice();
    let age = ageOfSlugs(asked);
    if (age === 0 && results.length) {
      try {
        const explicit = await this.explicitIds();
        results = results.map((r) => (explicit.has(r.mangaId) ? { ...r, ageRating: 18 } : r));
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
      }
    } else if (age > 0) {
      results = results.map((r) => ({ ...r, ageRating: age }));
    }
    if (parsed.pager && parsed.pager.page !== page) return { results: [] };
    const more = parsed.pager ? page < parsed.pager.pages : results.length >= 20;
    return { results, metadata: more && results.length ? { page: page + 1 } : undefined };
  }

  async titlePage(mangaId) {
    const id = String(mangaId || '');
    if (!/^[A-Za-z0-9]+$/.test(id)) throw new Error('Weloma: unknown title id ' + id);
    return cheerio.load(await this.get(`${SITE}/m/${id}`));
  }

  async getMangaDetails(mangaId) {
    const $ = await this.titlePage(mangaId);
    const info = $('ul.manga-info').first();
    const rawTitle = clean(decode64(info.find('h3[data-enc]').first().attr('data-enc'))) || clean($('.breadcrumb-item.active').first().text());
    if (!rawTitle) throw new Error('Weloma: this title was not found');
    const title = rawTitle === rawTitle.toUpperCase() ? rawTitle.toLowerCase().replace(/(^|[\s(\-:\/])([a-z])/g, (m, a, b) => a + b.toUpperCase()) : rawTitle;
    const genres = [];
    const slugs = [];
    info.find('li').each((_, li) => {
      if (!/Genre\(s\)/i.test($(li).find('b').first().text())) return;
      $(li)
        .find('a')
        .each((__, a) => {
          const label = clean($(a).text());
          if (!label) return;
          genres.push(label);
          slugs.push(slugOf(label));
        });
    });
    if (genres.some((g) => BLOCKED_NAME.test(g)) || slugs.some((s) => BLOCKED_SLUGS.indexOf(s) >= 0)) {
      throw new Error('This title is not available in this source.');
    }
    const field = (label) => {
      let value = '';
      info.find('li').each((_, li) => {
        if (new RegExp(label, 'i').test($(li).find('b').first().text())) {
          const copy = $(li).clone();
          copy.find('b').remove();
          value = clean(copy.text()).replace(/^:\s*/, '');
        }
      });
      return value;
    };
    const author = [];
    info.find('li').each((_, li) => {
      if (/Author\(s\)/i.test($(li).find('b').first().text())) $(li).find('a').each((__, a) => author.push(clean($(a).text())));
    });
    const other = field('Other names');
    let desc = clean($('.summary-content p').first().text());
    if (!desc || /^updating\.?$/i.test(desc)) desc = other ? `Other names: ${other}` : title;
    const image = absolute($('.info-cover img.thumbnail').first().attr('src') || $('meta[property="og:image"]').attr('content'));
    return {
      mangaInfo: {
        title,
        image,
        author: author.filter(Boolean).join(', ') || undefined,
        desc,
        status: statusOf(field('Status')),
        tags: genres,
        ageRating: ageOfSlugs(slugs),
        webURL: `${SITE}/m/${mangaId}`,
        medium: 'comics',
      },
    };
  }

  async getChapters(mangaId) {
    const $ = await this.titlePage(mangaId);
    const chapters = [];
    const seen = new Set();
    $('ul.list-chapters a[href^="/c/"]').each((_, a) => {
      const link = $(a);
      const id = (/^\/c\/([^/?#]+)/.exec(link.attr('href') || '') || [])[1];
      if (!id || seen.has(id)) return;
      seen.add(id);
      const name = clean(link.attr('title')) || clean(link.find('.chapter-name').text()) || 'Chapter';
      const number = parseFloat((/(\d+(?:\.\d+)?)/.exec(name) || [])[1]);
      const row = { id, chapterId: id, name };
      if (Number.isFinite(number)) row.number = number;
      const time = relativeTime(link.find('.chapter-time').text());
      if (time !== undefined) row.time = time;
      chapters.push(row);
    });
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const id = String(chapterId || '');
    if (!/^[A-Za-z0-9]+$/.test(id)) throw new Error('Weloma: unknown chapter id ' + id);
    const $ = cheerio.load(await this.get(`${SITE}/c/${id}`));
    const pages = [];
    $('img.chapter-img').each((_, img) => {
      const url = decode64($(img).attr('data-img'));
      if (/^https?:\/\//i.test(url) && pages.indexOf(url) < 0) pages.push(url);
    });
    if (!pages.length) throw new Error('Weloma returned no pages for this chapter');
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' } }));
    if (response.status === 404) throw new Error('Weloma: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`Weloma: HTTP ${response.status}`);
    const body = String(response.data || '');
    if (/<title>\s*Just a moment/i.test(body)) throw { message: "Weloma: Cloudflare's check page came back instead of the site", kind: 'challenge', origin: SITE };
    return body;
  }
}

module.exports = { Source };
