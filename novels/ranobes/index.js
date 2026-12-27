const SITE_BASE = 'https://ranobes.top';
const CHAPTER_PAGE_LIMIT = 500;
const CHAPTER_BATCH = 5;

const RATE_LIMIT = { requestsPerSecond: 0.5 };

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function absolute(path) {
  if (!path) return '';
  const trimmed = path.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return `${SITE_BASE}${trimmed.charAt(0) === '/' ? '' : '/'}${trimmed}`;
}

function decodeEntities(text) {
  if (!text) return text;
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function withPage(baseUrl, page) {
  if (!page || page <= 1) return baseUrl;
  return `${baseUrl}page/${page}/`;
}

function slugFromNovelHref(href) {
  const path = (href || '').split('?')[0].split('#')[0];
  const parts = path.split('/').filter(Boolean);
  const last = parts[parts.length - 1] || '';
  return last.replace(/\.html$/i, '');
}

function splitMangaId(mangaId) {
  const m = String(mangaId || '').match(/^(\d+)-(.+)$/);
  if (!m) return { numericId: String(mangaId || ''), slug: '' };
  return { numericId: m[1], slug: m[2] };
}

function chapterDirSlug(mangaId) {
  const { numericId, slug } = splitMangaId(mangaId);
  return slug ? `${slug}-${numericId}` : numericId;
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.includes('complet')) return 'COMPLETED';
  if (s.includes('drop') || s.includes('cancel') || s.includes('abandon')) return 'CANCELLED';
  if (s.includes('hiatus') || s.includes('paus') || s.includes('frozen')) return 'HIATUS';
  if (s.includes('active') || s.includes('ongoing')) return 'ONGOING';
  return 'UNKNOWN';
}

function parseTime(dateStr) {
  if (!dateStr) return undefined;
  const iso = dateStr.trim().replace(' ', 'T');
  const t = Date.parse(iso);
  return isFinite(t) ? t : undefined;
}

function chapterNumberFromTitle(title) {
  const m = String(title || '').match(/Chapter\s+(\d+(?:\.\d+)?)/i);
  return m ? parseFloat(m[1]) : undefined;
}

function extractChaptersData(html) {
  const m = html.match(/window\.__DATA__\s*=\s*(\{[\s\S]*?\})\s*<\/script>/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch (e) {
    console.error('Ranobes: failed to parse window.__DATA__:', e);
    return null;
  }
}

function parseMangaList($) {
  const results = [];
  $('article.block.story.shortstory.mod-poster').each((_, el) => {
    const $el = $(el);
    const link = $el.find('h2.title a').first();
    const href = link.attr('href') || '';
    const mangaId = slugFromNovelHref(href);
    if (!mangaId) return;

    const title = cleanText(link.text()) || mangaId;

    const figure = $el.find('figure.cover').first();
    const coverImg = figure.find('img').first();
    const coverMatch = (figure.attr('style') || '').match(/url\(([^)]+)\)/);
    const coverSrc = coverImg.attr('data-src') || coverImg.attr('src') || (coverMatch ? coverMatch[1].replace(/^['"]|['"]$/g, '') : '');
    const image = coverSrc ? absolute(coverSrc) : '';

    const summary = cleanText($el.find('.cont-in > div').first().text());

    const tagsText = cleanText($el.find('.r-rate .grey.ellipses.small').first().text());
    const tags = tagsText ? tagsText.split(',').map((t) => t.trim()).filter(Boolean) : [];

    const ratingText = cleanText($el.find('.r-date.r-rate strong').first().text());
    const rating = ratingText ? parseFloat(ratingText) : undefined;

    const manga = {
      mangaId,
      title,
      image,
      referer: SITE_BASE,
      webURL: absolute(href) || `${SITE_BASE}/novels/${mangaId}.html`,
      medium: 'novel',
    };
    if (summary) manga.summary = summary;
    if (tags.length) manga.tags = tags;
    if (rating && isFinite(rating)) manga.rating = rating;
    results.push(manga);
  });
  return results;
}

function hasNextPage($) {
  return $('.page_next a[href]').length > 0;
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'novels', name: 'All Novels' },
      { id: 'completed', name: 'Completed' },
    ];
  }

  async getSearchTags() {
    try {
      const html = await this.requestHTML(`${SITE_BASE}/tags/genre/`);
      const $ = cheerio.load(html);
      const seen = {};
      const tags = [];
      $('a[href^="/tags/genre/"]').each((_, el) => {
        const href = $(el).attr('href') || '';
        const m = href.match(/^\/tags\/genre\/([^/]+)\/?$/);
        if (!m || !m[1] || seen[m[1]]) return;
        seen[m[1]] = true;
        const label = cleanText($(el).find('h3.title').first().text()) || cleanText($(el).text());
        if (label) tags.push({ id: m[1], label });
      });
      return tags;
    } catch (e) {
      console.error('Ranobes getSearchTags failed:', e);
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') {
      return { results: [] };
    }

    const query = (request && request.title) || '';
    const page = (metadata && metadata.page) || 1;
    const tagId =
      request && request.includedTags && request.includedTags[0] && request.includedTags[0].id;
    const feed = (request && request.feed) || 'novels';

    let baseUrl;
    if (query) {
      baseUrl = `${SITE_BASE}/search/${encodeURIComponent(query)}/`;
    } else if (tagId) {
      baseUrl = `${SITE_BASE}/tags/genre/${encodeURIComponent(tagId)}/`;
    } else if (feed === 'completed') {
      baseUrl = `${SITE_BASE}/tags/status-trs/Completed/`;
    } else {
      baseUrl = `${SITE_BASE}/novels/`;
    }

    const url = withPage(baseUrl, page);
    const html = await this.requestHTML(url, true);
    if (!html) return { results: [], metadata: undefined };
    const $ = cheerio.load(html);
    const results = parseMangaList($);

    return {
      results,
      metadata: results.length > 0 && hasNextPage($) ? { page: page + 1 } : undefined,
    };
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/novels/${encodeURIComponent(mangaId)}.html`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const titleEl = $('h1.title').first().clone();
    titleEl.find('span').remove();
    const title = cleanText(titleEl.text()) || mangaId;

    const posterStyle = $('.r-fullstory-poster figure.cover').first().attr('style') || '';
    const posterMatch = posterStyle.match(/url\(([^)]+)\)/);
    const image = posterMatch ? absolute(posterMatch[1].replace(/^['"]|['"]$/g, '')) : '';

    const descContainer = $('.moreless.cont-text.showcont-h').first();
    const descClone = descContainer.clone();
    descClone.find('script, style, iframe, .grey').remove();
    descClone.find('br').replaceWith('\n');
    const desc = descClone
      .text()
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .join('\n\n');

    const tags = [];
    $('#mc-fs-genre .links a').each((_, el) => {
      const t = cleanText($(el).text());
      if (t) tags.push(t);
    });

    let statusText = '';
    let author = '';
    let chapters;
    $('.r-fullstory-spec li').each((_, el) => {
      const liText = cleanText($(el).text());
      if (/^Translation:/i.test(liText)) {
        statusText = liText.replace(/^Translation:\s*/i, '');
      } else if (!statusText && /^Status in COO:/i.test(liText)) {
        statusText = liText.replace(/^Status in COO:\s*/i, '');
      } else if (/^Authors?:/i.test(liText)) {
        author = liText.replace(/^Authors?:\s*/i, '');
      } else if (/^Translated:/i.test(liText)) {
        const m = liText.match(/([\d,]+)\s*chapters?/i);
        if (m) chapters = parseInt(m[1].replace(/,/g, ''), 10);
      }
    });
    const status = mapStatus(statusText);

    const ratingText = cleanText($('.rate-stat-num .bold').first().text());
    const rating = ratingText ? parseFloat(ratingText) : undefined;

    const mangaInfo = {
      mangaId,
      title,
      image,
      referer: SITE_BASE,
      desc,
      status,
      tags,
      webURL: url,
      medium: 'novel',
    };
    if (author) mangaInfo.author = author;
    if (rating && isFinite(rating)) mangaInfo.rating = rating;
    if (chapters && isFinite(chapters)) mangaInfo.chapters = chapters;

    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const { numericId } = splitMangaId(mangaId);
    const baseUrl = `${SITE_BASE}/chapters/${encodeURIComponent(numericId)}/`;

    const firstHtml = await this.requestHTML(baseUrl);
    const firstData = extractChaptersData(firstHtml);
    if (!firstData) {
      throw new Error(`Ranobes: no chapters data found for ${mangaId}`);
    }

    const pagesCount = Math.min(
      parseInt(firstData.pages_count, 10) || 1,
      CHAPTER_PAGE_LIMIT
    );

    const dataByPage = { 1: firstData };
    let pending = [];
    for (let page = 2; page <= pagesCount; page += 1) pending.push(page);

    for (let round = 0; round < 3 && pending.length; round += 1) {
      const width = round === 0 ? CHAPTER_BATCH : 1;
      const failed = [];
      for (let i = 0; i < pending.length; i += width) {
        await Promise.all(
          pending.slice(i, i + width).map((page) =>
            this.requestHTML(withPage(baseUrl, page))
              .then((html) => {
                const data = extractChaptersData(html);
                if (!data || !Array.isArray(data.chapters)) {
                  throw new Error(`Ranobes: chapters page ${page} did not parse`);
                }
                dataByPage[page] = data;
              })
              .catch((e) => {
                console.error(`Ranobes chapters page ${page} failed:`, e);
                failed.push(page);
              })
          )
        );
      }
      pending = failed.sort((a, b) => a - b);
    }
    if (pending.length) {
      throw new Error(
        `Ranobes: ${pending.length} of ${pagesCount} chapter pages unavailable for ${mangaId} ` +
          `after retries (pages ${pending.join(', ')}), about ${pending.length * 25} chapters missing`
      );
    }

    const rawChapters = [];
    for (let page = 1; page <= pagesCount; page += 1) {
      const data = dataByPage[page];
      if (data && Array.isArray(data.chapters)) rawChapters.push(...data.chapters);
    }

    const seen = {};
    const chapters = [];
    for (const raw of rawChapters) {
      const id = String((raw && raw.id) || '');
      if (!id || seen[id]) continue;
      seen[id] = true;
      const name = decodeEntities(cleanText(raw.title)) || `Chapter ${id}`;
      const number = chapterNumberFromTitle(name);
      const chapter = { id, chapterId: id, name };
      if (number !== undefined) chapter.number = number;
      const time = parseTime(raw.date);
      if (time !== undefined) chapter.time = time;
      chapters.push(chapter);
    }

    chapters.sort((a, b) => parseInt(a.id, 10) - parseInt(b.id, 10));

    chapters.forEach((c, i) => {
      if (c.number === undefined) c.number = i + 1;
    });

    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    try {
      const url = `${SITE_BASE}/${chapterDirSlug(mangaId)}/${encodeURIComponent(chapterId)}.html`;
      const html = await this.requestHTML(url);
      const $ = cheerio.load(html);

      const paragraphs = [];
      $('#arrticle p').each((_, el) => {
        const t = cleanText($(el).text());
        if (t) paragraphs.push(t);
      });
      const text = paragraphs.join('\n\n');

      return { id: chapterId, mangaId, pages: [], text };
    } catch (e) {
      console.error('Ranobes getChapterDetails failed:', e);
      throw e;
    }
  }

  async requestHTML(url, softMissing) {
    const manager = App.createRequestManager({ rateLimit: RATE_LIMIT });
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' },
    });
    const response = await manager.schedule(request);
    if (/<title>\s*Just a moment/i.test(String(response.data || '').slice(0, 4000)) || (response.status === 403 && /cf-mitigated/i.test(JSON.stringify(response.headers || {})))) {
      throw { message: "Ranobes: Cloudflare's check page came back instead of the site", kind: 'challenge', origin: SITE_BASE };
    }
    if (softMissing && response.status === 404) return '';
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`Ranobes HTTP ${response.status}`);
    }
    return response.data;
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      hosts: ['ranobes.top'],
      match: (u) => /\/uploads\/posts\/.*\/thumbs\/[^/]+$/.test(u),
      high: (u) => u.replace(/\/thumbs\/([^/]+)$/, '/$1'),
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
