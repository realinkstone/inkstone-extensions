const SITE_BASE = 'https://m.qidian.com';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const LOCKED_CHAPTER_TEXT =
  '本章为订阅（VIP）章节，暂无法在此阅读完整内容，请前往起点中文网或起点读书App订阅解锁。\n\nThis chapter is a Qidian VIP (paid) chapter and cannot be unlocked here. Read it on qidian.com or in the official Qidian Reader app.';

const GENRE_LABELS = {
  catid21: 'Xuanhuan (Eastern Fantasy)',
  catid1: 'Fantasy',
  catid2: 'Wuxia',
  catid22: 'Xianxia',
  catid4: 'Urban',
  catid15: 'Realistic Fiction',
  catid6: 'Military',
  catid5: 'Historical',
  catid7: 'Games',
  catid8: 'Sports',
  catid9: 'Sci-Fi',
  catid10: 'Mystery/Supernatural',
  catid20109: 'Infinite Worlds',
  catid12: 'Light Novel',
  catid20076: 'Short Stories',
};

const FEED_PATHS = {
  bestsell: 'bestsell',
  newbook: 'newbook',
  free: 'free',
  finish: 'finish',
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

function absoluteImage(src) {
  if (!src) return '';
  const trimmed = String(src).trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.indexOf('//') === 0) return `https:${trimmed}`;
  return trimmed;
}

function coverUrl(bookId) {
  if (!bookId) return '';
  return `https://bookcover.yuewen.com/qdbimg/349573/${encodeURIComponent(String(bookId))}/300`;
}

function extractBookId(href) {
  if (!href) return '';
  const path = String(href).split('?')[0].split('#')[0];
  const m = path.match(/\/(?:book|chapter)\/(\d+)/);
  return m ? m[1] : '';
}

function plainText(text) {
  return String(text || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .split('\n')
    .map((line) => line.replace(/^[\s　]+/, '').replace(/[\s　]+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function contentToText(html) {
  if (!html) return '';
  const $ = cheerio.load(html);
  const paragraphs = [];
  $('p').each((_, el) => {
    const raw = $(el).text();
    const t = raw.replace(/^[\s　]+/, '').replace(/[\s　]+$/, '');
    if (t) paragraphs.push(t);
  });
  if (paragraphs.length > 0) return paragraphs.join('\n\n');
  return plainText(html);
}

function parseBeijingTimestamp(str) {
  const m = String(str || '').match(/(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2}):(\d{2})/);
  if (!m) return undefined;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const h = Number(m[4]);
  const mi = Number(m[5]);
  const s = Number(m[6]);
  return Date.UTC(y, mo - 1, d, h, mi, s) - 8 * 60 * 60 * 1000;
}

function extractPageData(html) {
  const marker = '"vite-plugin-ssr_pageContext"';
  const markerIdx = html.indexOf(marker);
  if (markerIdx === -1) return null;
  const tagEnd = html.indexOf('>', markerIdx);
  if (tagEnd === -1) return null;
  const scriptEnd = html.indexOf('</script>', tagEnd);
  if (scriptEnd === -1) return null;
  const raw = html.slice(tagEnd + 1, scriptEnd);
  try {
    const parsed = JSON.parse(raw);
    return (parsed && parsed.pageContext && parsed.pageContext.pageProps && parsed.pageContext.pageProps.pageData) || null;
  } catch (e) {
    console.error('Qidian: failed to parse embedded pageData JSON', e);
    return null;
  }
}

function parseBookCards($) {
  const results = [];
  const seen = {};
  $('a[data-bid]').each((_, el) => {
    const $a = $(el);
    const bookId = String($a.attr('data-bid') || '').trim() || extractBookId($a.attr('href'));
    if (!bookId || seen[bookId]) return;
    seen[bookId] = true;

    const $img = $a.find('img').first();
    const image = absoluteImage($img.attr('data-src') || $img.attr('src'));

    let $title = $a.find('h2').first();
    if (!$title.length) $title = $a.siblings('figcaption').find('h2').first();
    if (!$title.length) $title = $a.closest('li').find('h2').first();
    const title = cleanText($title.text()) || bookId;

    let author = cleanText($a.find('p[class*="Author" i]').first().text());
    if (!author) author = cleanText($a.find('p[class*="bookTip" i]').first().text());
    if (!author) author = cleanText($a.siblings('p').first().text());
    if (!author) {
      const subtitle = cleanText($a.find('p[class*="subTitle" i]').first().text());
      if (subtitle) author = subtitle.split('·')[0].trim();
    }

    let summary = cleanText($a.find('p[class*="Desc" i]').first().text());
    if (!summary && $a.find('p[class*="bookTip" i]').length) {
      summary = cleanText($a.find('p[class*="subTitle" i]').first().text());
    }

    const manga = {
      mangaId: bookId,
      title,
      image,
      webURL: `${SITE_BASE}/book/${bookId}/`,
      medium: 'novel',
    };
    if (author) manga.author = author;
    if (summary) manga.summary = summary;
    results.push(manga);
  });
  return results;
}

function mapSearchRecord(raw) {
  const bookId = String((raw && raw.bid) || '');
  if (!bookId) return null;
  const manga = {
    mangaId: bookId,
    title: cleanText(raw.bName) || bookId,
    image: absoluteImage(raw.imgUrl) || coverUrl(bookId),
    webURL: `${SITE_BASE}/book/${bookId}/`,
    medium: 'novel',
  };
  if (raw.bAuth) manga.author = cleanText(raw.bAuth);
  const summary = plainText(raw.desc);
  if (summary) manga.summary = summary;
  if (raw.cat) manga.tags = [cleanText(raw.cat)];
  if (typeof raw.state === 'string') manga.completed = raw.state.indexOf('完') !== -1;
  return manga;
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'bestsell', name: 'Bestsellers' },
      { id: 'newbook', name: 'New Releases' },
      { id: 'free', name: 'Free' },
      { id: 'finish', name: 'Completed' },
      { id: 'catid21', name: 'Xuanhuan (Eastern Fantasy)' },
      { id: 'catid2', name: 'Wuxia' },
      { id: 'catid22', name: 'Xianxia' },
      { id: 'catid4', name: 'Urban' },
      { id: 'catid9', name: 'Sci-Fi' },
      { id: 'catid10', name: 'Mystery/Supernatural' },
    ];
  }

  async getSearchTags() {
    try {
      const html = await this.requestHTML(`${SITE_BASE}/category/`);
      const $ = cheerio.load(html);
      const seen = {};
      const tags = [];
      $('a[href*="/category/catid"]').each((_, el) => {
        const $a = $(el);
        const href = $a.attr('href') || '';
        const m = href.match(/catid(\d+)/);
        if (!m) return;
        const id = `catid${m[1]}`;
        if (seen[id]) return;
        const nativeLabel = cleanText($a.find('h3 span').first().text());
        if (!nativeLabel) return;
        seen[id] = true;
        tags.push({ id, label: GENRE_LABELS[id] || nativeLabel });
      });
      return tags;
    } catch (e) {
      console.error('Qidian getSearchTags failed:', e);
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') {
      return { results: [] };
    }

    const query = ((request && request.title) || '').trim();
    const page = (metadata && metadata.page) || 1;

    try {
      if (query) {
        const base = `${SITE_BASE}/soushu/${encodeURIComponent(query)}.html`;
        const url = page > 1 ? `${base}?${qs({ pageNum: page })}` : base;
        const html = await this.requestHTML(url);
        const pageData = extractPageData(html);
        const bi = pageData && pageData.bookInfo;
        const records = bi && Array.isArray(bi.records) ? bi.records : [];
        const results = records.map(mapSearchRecord).filter(Boolean);
        return {
          results,
          metadata: results.length > 0 ? { page: page + 1 } : undefined,
        };
      }

      const tagId = request && request.includedTags && request.includedTags[0] && request.includedTags[0].id;
      const feed = (request && request.feed) || 'bestsell';
      const effectiveId = tagId || feed;
      const path = FEED_PATHS[effectiveId] || (/^catid\d+$/.test(effectiveId) ? `category/${effectiveId}` : 'bestsell');
      const html = await this.requestHTML(`${SITE_BASE}/${path}/`);
      const $ = cheerio.load(html);
      return { results: parseBookCards($), metadata: undefined };
    } catch (e) {
      console.error('Qidian getSearchResults failed:', e);
      throw e;
    }
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/book/${encodeURIComponent(mangaId)}/`;
    const html = await this.requestHTML(url);
    const pageData = extractPageData(html);
    const info = pageData && pageData.bookInfo;
    if (!info) {
      throw new Error('Qidian: book data not found (page structure may have changed)');
    }
    const bookId = String(info.bookId || mangaId);

    const tags = [];
    if (info.chanName) tags.push(cleanText(info.chanName));
    if (info.subCateName) {
      const t = cleanText(info.subCateName);
      if (t && tags.indexOf(t) === -1) tags.push(t);
    }
    if (info.bookTag && info.bookTag.tagName) {
      const t = cleanText(info.bookTag.tagName);
      if (t && tags.indexOf(t) === -1) tags.push(t);
    }

    const status = info.bookStatus === '完本' ? 'COMPLETED' : info.bookStatus ? 'ONGOING' : 'UNKNOWN';

    const mangaInfo = {
      mangaId: bookId,
      title: cleanText(info.bookName) || mangaId,
      image: coverUrl(bookId),
      desc: plainText(info.desc),
      status,
      tags,
      webURL: url,
      medium: 'novel',
    };
    mangaInfo.completed = status === 'COMPLETED';
    if (info.authorName) mangaInfo.author = cleanText(info.authorName);
    if (typeof info.vipClickAll === 'number' && info.vipClickAll > 0) {
      mangaInfo.views = info.vipClickAll;
    }

    return { mangaInfo };
  }

  async getChapters(mangaId) {
    try {
      const url = `${SITE_BASE}/book/${encodeURIComponent(mangaId)}/catalog/`;
      const html = await this.requestHTML(url);
      const $ = cheerio.load(html);
      const chapters = [];
      let order = 0;
      $('a[class*="chapterItem"]').each((_, el) => {
        const $a = $(el);
        const chapterId = String($a.attr('data-cid') || '').trim();
        if (!chapterId) return;
        order += 1;
        const name = cleanText($a.find('h2').first().text()) || `Chapter ${order}`;
        const chapter = { id: chapterId, chapterId, name, number: order };
        const altText = $a.attr('alt') || '';
        const timeMatch = altText.match(/首发时间[:：]\s*(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2})/);
        const time = timeMatch ? parseBeijingTimestamp(timeMatch[1]) : undefined;
        if (time !== undefined) chapter.time = time;
        chapters.push(chapter);
      });
      return chapters;
    } catch (e) {
      console.error('Qidian getChapters failed:', e);
      throw e;
    }
  }

  async getChapterDetails(mangaId, chapterId) {
    try {
      const url = `${SITE_BASE}/chapter/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}/`;
      const html = await this.requestHTML(url);
      const pageData = extractPageData(html);
      const info = pageData && pageData.chapterInfo;
      if (!info) {
        throw new Error('Qidian: chapter data not found (page structure may have changed)');
      }

      const isLocked = typeof info.vipStatus === 'number' && info.vipStatus !== 0 && info.isBuy !== 1;
      const text = isLocked ? LOCKED_CHAPTER_TEXT : contentToText(info.content);
      return { id: chapterId, mangaId, pages: [], text };
    } catch (e) {
      console.error('Qidian getChapterDetails failed:', e);
      throw e;
    }
  }

  async requestHTML(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`Qidian HTTP ${response.status}`);
    }
    return response.data;
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /bookcover\.yuewen\.com\/qdbimg\/.*\/(150|180|300|600)(\.webp)?$/.test(u),
      low: (u) => u.replace(/\/(150|180|300|600)(\.webp)?$/, '/150$2'),
      high: (u) => u.replace(/\/(150|180|300|600)(\.webp)?$/, '/600$2'),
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
