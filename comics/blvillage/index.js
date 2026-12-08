const SITE_BASE = 'https://blvillage.com';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const PAGE_SIZE = 24;

const MAX_CATEGORY_MATCHES = 3;
const MAX_CATEGORY_DICT_MATCHES = 20;

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function absolutize(url) {
  if (!url) return '';
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.indexOf('//') === 0) return `https:${trimmed}`;
  if (trimmed.indexOf('/') === 0) return `${SITE_BASE}${trimmed}`;
  return trimmed;
}

function mapStatus(status) {
  const s = (status || '').toLowerCase();
  if (s === 'completed') return 'COMPLETED';
  if (s === 'ongoing') return 'ONGOING';
  if (s === 'hiatus') return 'HIATUS';
  if (s === 'cancelled' || s === 'dropped') return 'CANCELLED';
  return 'UNKNOWN';
}

function decodeIslandValue(node) {
  if (Array.isArray(node)) {
    if (node.length === 2 && typeof node[0] === 'number') {
      const tag = node[0];
      const payload = node[1];
      if (tag === 1 && Array.isArray(payload)) {
        return payload.map(decodeIslandValue);
      }
      return decodeIslandValue(payload);
    }
    return node.map(decodeIslandValue);
  }
  if (node && typeof node === 'object') {
    const out = {};
    for (const key in node) {
      if (Object.prototype.hasOwnProperty.call(node, key)) {
        out[key] = decodeIslandValue(node[key]);
      }
    }
    return out;
  }
  return node;
}

function formatEpisodePage(format, n) {
  return (format || '').replace(/%0(\d)d/, (_, width) => String(n).padStart(parseInt(width, 10), '0'));
}

function totalFromText(html, re) {
  const m = html.match(re);
  return m ? parseInt(m[1], 10) : null;
}

function restoreCutTitle(title, mangaId) {
  if (!/\.\.\.$/.test(title) || mangaId.indexOf('series-') !== 0) return title;
  const rebuilt = mangaId
    .slice('series-'.length)
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('-');
  const head = title.slice(0, -3).toLowerCase();
  return head && rebuilt.toLowerCase().indexOf(head) === 0 ? rebuilt : title;
}

function parseWorksGrid($, root) {
  const results = [];
  if (!root || root.length === 0) return results;
  root.find('a[href^="/works/"]').each((_, a) => {
    const $a = $(a);
    const href = ($a.attr('href') || '').trim();
    const m = href.match(/^\/works\/([^/?#]+)/);
    if (!m) return;
    const mangaId = decodeURIComponent(m[1]);
    const article = $a.find('article').first();
    const img = $a.find('img').first();
    const image = absolutize(img.attr('src') || '');
    const cardTitle = $a.find('.card-title').first();
    const wrap = cardTitle.length > 0 ? cardTitle.parent() : article.children('div').first();

    let title = '';
    let chapterCount;
    wrap.children('div').each((__, d) => {
      const $d = $(d);
      const cls = $d.attr('class') || '';
      if (cls.indexOf('badge-row') !== -1 || cls.indexOf('created-date') !== -1) return;
      const t = cleanText($d.text());
      if (!t) return;
      const chMatch = t.match(/^(\d+)\s+chapters?$/i);
      if (chMatch) {
        chapterCount = parseInt(chMatch[1], 10);
        return;
      }
      if (!title) title = t;
    });
    if (!title) title = cleanText(img.attr('alt') || '') || mangaId;
    title = restoreCutTitle(title, mangaId);

    const manga = {
      mangaId,
      title,
      image,
      webURL: `${SITE_BASE}/works/${mangaId}`,
      medium: 'comics',
    };
    if (typeof chapterCount === 'number') manga.chapters = chapterCount;
    results.push(manga);
  });
  return results;
}

function parsePopularStrip($) {
  const results = [];
  $('.popular-strip a.popular-card').each((_, a) => {
    const $a = $(a);
    const href = ($a.attr('href') || '').trim();
    const m = href.match(/^\/works\/([^/?#]+)/);
    if (!m) return;
    const mangaId = decodeURIComponent(m[1]);
    const image = absolutize($a.find('img').first().attr('src') || '');
    const title = cleanText($a.find('.popular-card-title').text()) || mangaId;
    results.push({
      mangaId,
      title,
      image,
      webURL: `${SITE_BASE}/works/${mangaId}`,
      medium: 'comics',
    });
  });
  return results;
}

const FEEDS = [
  { id: 'doujin', name: 'Doujin (All)' },
  { id: 'popular', name: 'Popular Doujin' },
  { id: 'original', name: 'Original' },
  { id: 'latest', name: 'Latest Updates' },
];
const DEFAULT_FEED = 'doujin';

let tagCache = null;

const BLOCKED_TAG = /loli|shota/i;

function safeDecode(text) {
  try {
    return decodeURIComponent(text);
  } catch (e) {
    return text;
  }
}

function parseTagIndex($) {
  const out = [];
  const seen = {};
  $('a.tag-button').each((_, a) => {
    const $a = $(a);
    const m = ($a.attr('href') || '').match(/^\/tag\/([^?#]+)/);
    if (!m) return;
    const name = safeDecode(m[1]);
    const label = cleanText($a.find('.tag-button-label').text() || $a.text()) || name;
    if (!name || seen[name] || BLOCKED_TAG.test(name) || BLOCKED_TAG.test(label)) return;
    seen[name] = true;
    out.push({ id: `tag/${name}`, label });
  });
  return out;
}

function parseCategoryDict($) {
  const out = [];
  const el = $('#category-dict').first();
  if (el.length === 0) return out;
  let dict = {};
  try {
    dict = JSON.parse(el.text() || '{}');
  } catch (e) {
    return out;
  }
  const seen = {};
  Object.keys(dict).forEach((key) => {
    const slug = String(dict[key] || '').trim();
    if (!slug || seen[slug] || BLOCKED_TAG.test(slug)) return;
    seen[slug] = true;
    out.push({ id: `category/${slug}`, label: `${slug} (category)` });
  });
  return out;
}

function fixUtf8(text) {
  if (typeof text !== 'string' || !/[\u00c2-\u00f4][\u0080-\u00bf]/.test(text)) return text;
  try {
    return decodeURIComponent(escape(text));
  } catch (e) {
    return text;
  }
}

class Source {
  getSourceFeeds() {
    return FEEDS;
  }

  async getSearchTags() {
    if (tagCache) return tagCache;
    const [tags, categories] = await Promise.all([
      this.requestHTML(`${SITE_BASE}/original`)
        .then((html) => parseTagIndex(cheerio.load(html)))
        .catch((e) => {
          console.warn('blvillage: tag index failed: ' + (e && e.message));
          return [];
        }),
      this.requestHTML(`${SITE_BASE}/search`)
        .then((html) => parseCategoryDict(cheerio.load(html)))
        .catch((e) => {
          console.warn('blvillage: category list failed: ' + (e && e.message));
          return [];
        }),
    ]);
    const all = tags.concat(categories);
    if (all.length > 0) tagCache = all;
    return all;
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium === 'novel') {
      return { results: [] };
    }

    const title = cleanText((request && request.title) || '');
    const page = (metadata && metadata.page) || 1;
    const tagIds = ((request && request.includedTags) || [])
      .map((t) => (t && t.id) || '')
      .filter(Boolean);

    if (tagIds.length > 0) {
      return this.filterResults(tagIds[0], page);
    }

    if (title) {
      return this.searchResults(title, page);
    }

    const requestedFeed = request && request.feed;
    const feedId = FEEDS.some((f) => f.id === requestedFeed) ? requestedFeed : DEFAULT_FEED;
    return this.browseFeed(feedId, page);
  }

  async filterResults(id, page) {
    const isCategory = id.indexOf('category/') === 0;
    const name = id.replace(/^(tag|category)\//, '');
    const path = `${SITE_BASE}/${isCategory ? 'category' : 'tag'}/${encodeURIComponent(name)}`;
    let html;
    try {
      html = await this.requestHTML(page > 1 ? `${path}?${qs({ page })}` : path);
    } catch (e) {
      if (isCategory && /HTTP (404|500)/.test(String(e && e.message))) return { results: [] };
      throw e;
    }
    const $ = cheerio.load(html);
    const results = parseWorksGrid($, $('.works-grid').first());
    const total = isCategory
      ? totalFromText(html, /(\d+)\s*works\s*\d+\s*[\u2013-]\s*\d+/)
      : totalFromText(html, /Total tagged works:\s*(\d+)/);
    const hasNext = results.length > 0 && total !== null && page * PAGE_SIZE < total;
    return { results, metadata: hasNext ? { page: page + 1 } : undefined };
  }

  async browseFeed(feedId, page) {
    if (feedId === 'popular') {
      if (page > 1) return { results: [] };
      const html = await this.requestHTML(`${SITE_BASE}/`);
      const $ = cheerio.load(html);
      return { results: parsePopularStrip($) };
    }

    if (feedId === 'original') {
      const html = await this.requestHTML(`${SITE_BASE}/original?${qs({ page })}`);
      const $ = cheerio.load(html);
      const results = parseWorksGrid($, $('.works-grid').first());
      const total = totalFromText(html, /Total works:\s*(\d+)/);
      const hasNext = total !== null && page * PAGE_SIZE < total;
      return { results, metadata: hasNext ? { page: page + 1 } : undefined };
    }

    if (feedId === 'latest') {
      const html = await this.requestHTML(`${SITE_BASE}/latest?${qs({ page })}`);
      const $ = cheerio.load(html);
      const results = parseWorksGrid($, $('.works-grid').first());
      const total = totalFromText(html, /Showing:\s*(\d+)/);
      const hasNext = total !== null && page * PAGE_SIZE < total;
      return { results, metadata: hasNext ? { page: page + 1 } : undefined };
    }

    const url = page === 1 ? `${SITE_BASE}/` : `${SITE_BASE}/?${qs({ page })}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const results = parseWorksGrid($, $('.works-grid').first());
    const total = totalFromText(html, /Total works:\s*(\d+)/);
    const hasNext = total !== null && page * PAGE_SIZE < total;
    return { results, metadata: hasNext ? { page: page + 1 } : undefined };
  }

  async searchResults(title, page) {
    const html = await this.requestHTML(`${SITE_BASE}/original?${qs({ q: title, page })}`);
    const $ = cheerio.load(html);
    let results = parseWorksGrid($, $('.works-grid').first());
    const total = totalFromText(html, /Search results:\s*(\d+)/);
    const hasNext = total !== null && page * PAGE_SIZE < total;

    if (page === 1) {
      const bonus = await this.searchCategoryBonus(title);
      if (bonus.length > 0) results = bonus.concat(results);
    }

    return { results, metadata: hasNext ? { page: page + 1 } : undefined };
  }

  async searchCategoryBonus(title) {
    try {
      const html = await this.requestHTML(`${SITE_BASE}/search`);
      const $ = cheerio.load(html);
      const dictEl = $('#category-dict').first();
      if (dictEl.length === 0) return [];

      const dict = JSON.parse(dictEl.text() || '{}');
      const normalizeForMatch = (s) => (s || '').toLowerCase().replace(/[\s_-]+/g, '');
      const needle = normalizeForMatch(title);
      const matches = needle
        ? Object.keys(dict).filter(
            (key) => normalizeForMatch(key).indexOf(needle) !== -1 || normalizeForMatch(String(dict[key])).indexOf(needle) !== -1
          )
        : [];
      if (matches.length === 0 || matches.length > MAX_CATEGORY_DICT_MATCHES) return [];

      const out = [];
      const seen = new Set();
      for (const key of matches.slice(0, MAX_CATEGORY_MATCHES)) {
        const slug = dict[key];
        try {
          const catHtml = await this.requestHTML(`${SITE_BASE}/category/${encodeURIComponent(slug)}`);
          const $$ = cheerio.load(catHtml);
          parseWorksGrid($$, $$('.works-grid').first()).forEach((item) => {
            if (seen.has(item.mangaId)) return;
            seen.add(item.mangaId);
            out.push(item);
          });
        } catch (e) {
        }
      }
      return out;
    } catch (e) {
      console.warn('blvillage: category search bonus failed: ' + (e && e.message));
      return [];
    }
  }

  async getMangaDetails(mangaId) {
    if (mangaId.indexOf('series-') === 0) {
      return this.getSeriesMangaDetails(mangaId);
    }
    return this.getDoujinMangaDetails(mangaId);
  }

  async getSeriesMangaDetails(mangaId) {
    const url = `${SITE_BASE}/works/${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const title = cleanText($('.series-hero-meta h2').first().text()) || mangaId;
    const image = absolutize($('.series-hero-thumb').first().attr('src') || '');
    const paragraphs = $('.series-hero-meta p');
    const desc = paragraphs.length > 1 ? cleanText(paragraphs.eq(1).text()) : '';
    const tags = [];
    $('a[href^="/tag/"]').each((_, el) => {
      const t = cleanText($(el).text());
      if (t) tags.push(t);
    });

    const mangaInfo = {
      title,
      image,
      desc,
      status: 'UNKNOWN',
      tags,
      webURL: url,
      medium: 'comics',
    };
    return { mangaInfo };
  }

  async getDoujinMangaDetails(mangaId) {
    const { $, work } = await this.fetchDoujinWork(mangaId);
    const title = cleanText(work.title) || cleanText($('h2.reader-title').first().text()) || mangaId;
    const image = absolutize(work.imageUrl || work.thumbnailUrl || '');
    let desc = cleanText(work.description || '');
    if (!desc) desc = cleanText($('meta[name="description"]').attr('content') || '');

    const tags = [];
    const seenTags = new Set();
    const addTag = (raw) => {
      const t = cleanText(raw);
      if (t && !seenTags.has(t)) {
        seenTags.add(t);
        tags.push(t);
      }
    };
    (Array.isArray(work.tags) ? work.tags : []).forEach(addTag);
    (Array.isArray(work.pairing) ? work.pairing : []).forEach(addTag);

    const status = mapStatus(work.status);
    const mangaInfo = {
      title,
      image,
      desc,
      status,
      tags,
      webURL: `${SITE_BASE}/works/${encodeURIComponent(mangaId)}`,
      medium: 'comics',
    };
    if (status === 'COMPLETED') mangaInfo.completed = true;
    return { mangaInfo };
  }

  async getChapters(mangaId) {
    if (mangaId.indexOf('series-') === 0) {
      const { chapters } = await this.fetchSeriesWork(mangaId);
      return chapters
        .filter((c) => c && c.slug)
        .map((c) => {
          const numMatch = String(c.slug).match(/(\d+)/);
          const number = numMatch ? parseInt(numMatch[1], 10) : 0;
          return { id: c.slug, name: `Chapter ${number}`, number };
        });
    }

    const { $, work } = await this.fetchDoujinWork(mangaId);
    const episodes = Array.isArray(work.episodes) ? work.episodes : [];
    if (episodes.length > 0) {
      const time = Date.parse(work.createdAt || '');
      return episodes.map((ep, idx) => {
        const chapter = {
          id: `episode-${idx + 1}`,
          name: cleanText(ep && ep.title) || `Episode ${idx + 1}`,
          number: idx + 1,
        };
        if (!Number.isNaN(time)) chapter.time = time;
        return chapter;
      });
    }

    const rawPages = this.rawReaderPages($);
    if (rawPages.length === 0) return [];
    return [{ id: 'episode-1', name: 'Episode 1', number: 1 }];
  }

  async getChapterDetails(mangaId, chapterId) {
    if (mangaId.indexOf('series-') === 0) {
      const { chapters } = await this.fetchSeriesWork(mangaId);
      const chapter = chapters.find((c) => c && c.slug === chapterId);
      const pages = chapter && Array.isArray(chapter.pages) ? chapter.pages.map(absolutize) : [];
      return { id: chapterId, mangaId, pages };
    }

    const { $, work } = await this.fetchDoujinWork(mangaId);
    const episodes = Array.isArray(work.episodes) ? work.episodes : [];
    const numMatch = String(chapterId || '').match(/(\d+)/);
    const idx = numMatch ? parseInt(numMatch[1], 10) - 1 : 0;

    if (episodes.length > 0 && episodes[idx]) {
      const format = work.episodeFormat || '';
      let offset = 0;
      for (let i = 0; i < idx; i++) {
        offset += typeof episodes[i].pageCount === 'number' ? episodes[i].pageCount : 0;
      }
      const count = typeof episodes[idx].pageCount === 'number' ? episodes[idx].pageCount : 0;
      const pages = [];
      for (let p = 1; p <= count; p++) {
        pages.push(formatEpisodePage(format, offset + p));
      }
      return { id: chapterId, mangaId, pages };
    }

    return { id: chapterId, mangaId, pages: this.rawReaderPages($) };
  }

  rawReaderPages($) {
    const found = [];
    $('.reader-inline img, #vertical-reader img').each((_, el) => {
      const src = ($(el).attr('src') || '').trim();
      if (/^https?:\/\//.test(src)) found.push(src);
    });
    return found;
  }

  async fetchSeriesWork(mangaId) {
    const url = `${SITE_BASE}/works/${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const scriptEl = $('#chapter-data-json').first();
    let chapters = [];
    if (scriptEl.length > 0) {
      try {
        chapters = JSON.parse(scriptEl.text() || '[]');
      } catch (e) {
        console.error('BLVillage: #chapter-data-json failed to parse for', mangaId, e);
        throw new Error(`BLVillage: unreadable chapter payload for ${mangaId}`);
      }
      if (!Array.isArray(chapters)) {
        console.error('BLVillage: #chapter-data-json was not an array for', mangaId);
        throw new Error(`BLVillage: unexpected chapter payload shape for ${mangaId}`);
      }
    }
    return { $, chapters };
  }

  async fetchDoujinWork(mangaId) {
    const url = `${SITE_BASE}/works/${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    let work = null;
    $('astro-island[props]').each((_, el) => {
      if (work) return false;
      const raw = $(el).attr('props');
      if (!raw || raw.indexOf('episodeFormat') === -1) return undefined;
      try {
        const decoded = decodeIslandValue(JSON.parse(raw));
        if (decoded && decoded.work) work = decoded.work;
      } catch (e) {
      }
      return undefined;
    });
    return { $, work: work || {} };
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
    return fixUtf8(response.data);
  }
}

module.exports = { Source };

;(function () {
  var Source = module.exports && module.exports.Source;
  if (typeof Source !== 'function') return;

  var FLAGS = {"check":true,"explicit":false};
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
