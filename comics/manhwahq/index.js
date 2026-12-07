const SITE_BASE = 'https://manhwahq.com';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEED_SORT = {
  latest: undefined,
  popular: 'popular',
  rating: 'rating',
  az: 'alphabetical',
};

const MONTHS = {
  Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
  Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
};

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.includes('ongoing')) return 'ONGOING';
  if (s.includes('complet')) return 'COMPLETED';
  if (s.includes('hiatus')) return 'HIATUS';
  if (s.includes('cancel') || s.includes('dropped')) return 'CANCELLED';
  return 'UNKNOWN';
}

function parseReleaseDate(text) {
  if (!text) return undefined;
  const m = text.trim().match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/);
  if (!m) return undefined;
  const mon = MONTHS[m[1]];
  if (mon === undefined) return undefined;
  const day = parseInt(m[2], 10);
  const year = parseInt(m[3], 10);
  return Date.UTC(year, mon, day);
}

function chapterIdToNumber(chapterId) {
  const m = (chapterId || '').match(/chapter-(\d+(?:\.\d+)?)/);
  return m ? parseFloat(m[1]) : 0;
}

function mangaIdFromHref(href) {
  const m = (href || '').match(/^\/title\/([^/?#]+)\/?(?:[?#]|$)/);
  return m ? m[1] : '';
}

function encodePiece(piece) {
  let raw = piece || '';
  try {
    raw = decodeURIComponent(raw);
  } catch (e) {
  }
  return encodeURIComponent(raw);
}

function isPlainNumberBasename(url) {
  const base = (url.split('/').pop() || '').replace(/\.[a-zA-Z0-9]+$/, '');
  return /^\d+$/.test(base);
}

function stripTrailingCreditImage(pages) {
  if (pages.length < 2) return pages;
  const allButLast = pages.slice(0, -1);
  if (allButLast.every(isPlainNumberBasename) && !isPlainNumberBasename(pages[pages.length - 1])) {
    return allButLast;
  }
  return pages;
}

function parseCards($, ratingHint) {
  const results = [];
  const seen = new Set();

  $('a[href^="/title/"]').each((_, el) => {
    const $el = $(el);
    const mangaId = mangaIdFromHref($el.attr('href'));
    if (!mangaId || seen.has(mangaId)) return;

    const box = $el.parent();
    const title = cleanText($el.attr('title') || $el.find('img').first().attr('alt') || box.attr('title') || '');
    if (!title) return;

    const image = ($el.find('img').first().attr('src') || '').trim();
    if (!image) return;

    seen.add(mangaId);

    const manga = {
      mangaId,
      title,
      image,
      webURL: `${SITE_BASE}/title/${mangaId}`,
      medium: 'comics',
    };

    if (ratingHint) manga.ageRating = ratingHint;

    const info = box.find('a[href^="/title/"]').filter((__, a2) => $(a2).attr('href') !== $el.attr('href')).first();
    let typeText = '';
    info.find('div').each((__, d) => {
      if ($(d).children().length > 0) return;
      const t = cleanText($(d).text());
      if (!t) return;
      const chapMatch = t.match(/^Ch(?:ap(?:ter)?)?\.?\s*(\d+(?:\.\d+)?)$/i);
      if (chapMatch && manga.chapters === undefined) manga.chapters = parseFloat(chapMatch[1]);
      else if (/^(Manga|Manhwa|Manhua|Webtoon|Comic|Novel|OEL|Doujinshi)$/i.test(t) && !typeText) typeText = t;
    });
    if (typeText) manga.tags = [typeText];

    results.push(manga);
  });

  return results;
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'latest', name: 'Latest Updates' },
      { id: 'popular', name: 'Most Popular' },
      { id: 'rating', name: 'Top Rated' },
      { id: 'az', name: 'A-Z' },
    ];
  }

  async getSearchTags() {
    try {
      const html = await this.requestHTML(`${SITE_BASE}/browse`);
      const $ = cheerio.load(html);
      const seen = new Set();
      const tags = [];
      $('select').each((_, sel) => {
        const options = $(sel).find('option');
        if (cleanText(options.first().text()) !== 'All Genres') return;
        options.each((__, o) => {
          const id = cleanText($(o).attr('value'));
          if (!id || seen.has(id)) return;
          seen.add(id);
          tags.push({ id, label: cleanText($(o).text()) || id });
        });
      });
      return tags;
    } catch (e) {
      console.error('ManhwaHQ getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') {
      return { results: [] };
    }

    const query = (request && request.title) || '';
    const feedId = (request && request.feed) || 'latest';
    const includedTags = (request && request.includedTags) || [];
    const page = (metadata && metadata.page) || 1;

    const params = { page };
    if (query) params.search = query;
    const sortParam = FEED_SORT[feedId];
    if (sortParam) params.sort = sortParam;
    if (includedTags.length > 0 && includedTags[0] && includedTags[0].id) {
      params.genre = includedTags[0].id;
    }

    const url = `${SITE_BASE}/browse?${qs(params)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const wanted = includedTags.map((t) => String((t && t.id) || '').toLowerCase());
    const hint = wanted.indexOf('adult') !== -1 ? 18 : wanted.indexOf('mature') !== -1 ? 16 : undefined;
    const results = parseCards($, hint);

    return { results, metadata: results.length > 0 ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/title/${encodePiece(mangaId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const title = cleanText($('h1').first().text()) || mangaId;
    const image = ($('meta[property="og:image"]').attr('content') || '').trim();

    const desc = this.extractDescription($);
    const series = this.readSeries($);
    const author = (series.author || [])
      .map((a) => cleanText(a && a.name))
      .filter(Boolean)
      .join(', ') || this.fieldValue($, 'Author');
    const status = mapStatus(series.creativeWorkStatus || this.fieldValue($, 'Status'));

    const tags = [];
    const seenTags = new Set();
    const addTag = (value) => {
      const t = cleanText(value);
      if (t && !seenTags.has(t)) {
        seenTags.add(t);
        tags.push(t);
      }
    };
    (Array.isArray(series.genre) ? series.genre : []).forEach(addTag);
    if (tags.length === 0) {
      $('a[href^="/browse?genre="][title^="Filter by "]').each((_, el) => addTag($(el).text()));
    }

    const mangaInfo = {
      title,
      image,
      desc,
      status,
      tags,
      webURL: url,
      medium: 'comics',
    };
    if (author) mangaInfo.author = author;

    if (tags.indexOf('Adult') !== -1) mangaInfo.ageRating = 18;
    else if (tags.indexOf('Mature') !== -1) mangaInfo.ageRating = 16;

    return { mangaInfo };
  }

  extractDescription($) {
    const comic = this.readSeries($);
    if (comic.description) return cleanText(String(comic.description).split(/\s-{3}\s/)[0]);
    return cleanText($('meta[name="description"]').attr('content') || '');
  }

  readSeries($) {
    let found = {};
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const parsed = JSON.parse($(el).html());
        const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed && parsed['@graph']) ? parsed['@graph'] : [parsed];
        const hit = list.find((x) => x && [].concat(x['@type'] || []).indexOf('ComicSeries') !== -1);
        if (hit) {
          found = hit;
          return false;
        }
      } catch (e) {
      }
    });
    return found;
  }

  fieldValue($, label) {
    let value = '';
    $('span').each((_, el) => {
      const t = cleanText($(el).text());
      if (t === label) {
        const next = $(el).next('span');
        value = cleanText(next.attr('title') || next.text());
        return false;
      }
    });
    return value;
  }

  async getChapters(mangaId) {
    const url = `${SITE_BASE}/title/${encodePiece(mangaId)}`;
    const html = await this.requestHTML(url);

    const raw = [];
    const seen = new Set();
    const re = /\{\\"id\\":\\"[^"\\]*\\",\\"mangaId\\":\\"[^"\\]*\\",\\"title\\":\\"((?:[^"\\]|\\\\.)*?)\\",\\"slug\\":\\"[^"\\]*\\",\\"urlCode\\":\\"(\d+)\\",\\"chapterNumber\\":(-?\d+(?:\.\d+)?),\\"releasedAt\\":(?:\\"([^"\\]*)\\"|null)/g;
    let m;
    while ((m = re.exec(html))) {
      const chapterId = `${m[2]}-chapter-${m[3]}`;
      if (seen.has(chapterId)) continue;
      seen.add(chapterId);
      let name = m[1];
      try {
        name = JSON.parse(`"${m[1]}"`);
      } catch (e) {
      }
      raw.push({ chapterId, name: cleanText(name), number: parseFloat(m[3]), date: m[4] });
    }

    if (raw.length > 0) {
      raw.sort((a, b) => a.number - b.number);
      return raw.map((r) => {
        const chapter = {
          id: r.chapterId,
          chapterId: r.chapterId,
          name: r.name || `Chapter ${r.number}`,
          number: r.number,
        };
        const time = r.date ? Date.parse(r.date) : NaN;
        if (!Number.isNaN(time)) chapter.time = time;
        return chapter;
      });
    }

    const $ = cheerio.load(html);
    const rows = [];
    $('a[href^="/title/"]').each((_, el) => {
      const mm = ($(el).attr('href') || '').match(/^\/title\/[^/?#]+\/([^/?#]+)/);
      if (!mm || seen.has(mm[1])) return;
      const label = cleanText($(el).find('span').first().text());
      if (!/^Ch\.?\s*\d/i.test(label)) return;
      seen.add(mm[1]);
      rows.push({ chapterId: mm[1], name: label });
    });
    rows.reverse();
    return rows.map((r) => ({ id: r.chapterId, chapterId: r.chapterId, name: r.name, number: chapterIdToNumber(r.chapterId) }));
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE_BASE}/title/${encodePiece(mangaId)}/${encodePiece(chapterId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const found = [];
    $('img[id^="page-"]').each((_, el) => {
      const src = ($(el).attr('src') || '').trim();
      if (/^https?:\/\//.test(src)) found.push(src);
    });
    const pages = stripTrailingCreditImage(found);
    if (pages.length === 0) throw new Error('ManhwaHQ: no pages found in this chapter');

    return { id: chapterId, mangaId, pages };
  }

  async requestHTML(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status}`);
    }
    return response.data;
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /\/uploads\/covers\/[^/]+_card\.webp/.test(u),
      high: (u) => u.replace(/_card\.webp/, '.webp'),
    },
  ];
  const hostOf = (u) => (/^https?:\/\/([^/?#]+)/i.exec(u) || [])[1];
  const made = new Set();
  const swap = (url, level, kind) => {
    if (typeof url !== 'string' || made.has(level + url)) return url;
    let out = url;
    for (const rule of RULES) {
      if (rule[level] && (!rule.hosts || rule.hosts.includes(hostOf(out))) && rule.match(out)) out = rule[level](out, kind);
    }
    if (out !== url) made.add(level + out);
    return out;
  };
  const resize = (item, level) => {
    if (!item) return item;
    const copy = Object.assign({}, item);
    if (copy.image) copy.image = swap(copy.image, level, 'image');
    if (copy.backdrop) copy.backdrop = swap(copy.backdrop, level, 'backdrop');
    return copy;
  };
  const wrap = (name, apply) => {
    const original = Source.prototype[name];
    Source.prototype[name] = async function (...args) {
      const result = await original.apply(this, args);
      const level = App.getSourceSetting('coverQuality');
      return result && (level === 'low' || level === 'high') ? apply(result, level) : result;
    };
  };
  wrap('getSearchResults', (result, level) =>
    Array.isArray(result.results) ? Object.assign({}, result, { results: result.results.map((item) => resize(item, level)) }) : result);
  wrap('getMangaDetails', (result, level) =>
    result.mangaInfo ? Object.assign({}, result, { mangaInfo: resize(result.mangaInfo, level) }) : result);
})();
