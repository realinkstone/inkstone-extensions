const SITE_BASE = 'https://s1.komikindo.cv';
const BROWSE_URL = `${SITE_BASE}/daftar-manga/`;
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function seg(piece) {
  let text = String(piece);
  try {
    text = decodeURIComponent(text);
  } catch (e) {
  }
  return encodeURIComponent(text);
}

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function extractMangaId(href) {
  const m = (href || '').match(/\/komik\/([^/?#]+)\/?$/);
  return m ? m[1] : '';
}

function lastPathSegment(href) {
  const parts = (href || '').split('/').filter(Boolean);
  return parts[parts.length - 1] || '';
}

function parseChapterNumber(text) {
  const cleaned = (text || '').replace(/end/i, '').trim();
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

const ID_UNIT_MS = {
  detik: 1000,
  menit: 60000,
  jam: 3600000,
  hari: 86400000,
  minggu: 604800000,
  bulan: 2592000000,
  tahun: 31536000000,
};
function parseRelativeDate(text) {
  if (!text) return undefined;
  const m = text
    .trim()
    .toLowerCase()
    .match(/^(\d+)\s+(detik|menit|jam|hari|minggu|bulan|tahun)(?:\s+yang)?\s+lalu$/);
  if (!m) return undefined;
  const n = parseInt(m[1], 10);
  const unitMs = ID_UNIT_MS[m[2]];
  if (!unitMs) return undefined;
  return Date.now() - n * unitMs;
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.includes('berjalan') || s.includes('ongoing')) return 'ONGOING';
  if (s.includes('tamat') || s.includes('complet')) return 'COMPLETED';
  if (s.includes('hiatus')) return 'HIATUS';
  if (s.includes('batal') || s.includes('cancel') || s.includes('drop')) return 'CANCELLED';
  return 'UNKNOWN';
}

function fieldText($, label) {
  let result = '';
  $('.infox .spe > span').each((_, el) => {
    const b = $(el).find('b').first();
    const bLabel = cleanText(b.text()).replace(/:\s*$/, '');
    if (bLabel === label) {
      const clone = $(el).clone();
      clone.find('b').remove();
      result = cleanText(clone.text());
      return false;
    }
  });
  return result;
}

function parseListingCards($) {
  const results = [];
  $('article.k3-card').each((_, el) => {
    const card = $(el);
    const titleLink = card.find('h3 a').first();
    const mangaId = extractMangaId(titleLink.attr('href') || '');
    if (!mangaId) return;
    const image = (card.find('.k3-pic img').first().attr('src') || '').trim();
    if (!image) return;
    const manga = { mangaId, title: cleanText(titleLink.text()) || mangaId, image, webURL: `${SITE_BASE}/komik/${seg(mangaId)}/`, medium: 'comics' };
    const rating = parseFloat(cleanText(card.find('.k3-score').first().text()));
    if (Number.isFinite(rating)) manga.rating = rating;
    results.push(manga);
  });
  if (results.length) return results;
  $('.animepost').each((_, el) => {
    const card = $(el);
    const titleLink = card.find('.bigors .tt h3 a').first();
    const href = titleLink.attr('href') || '';
    const mangaId = extractMangaId(href);
    if (!mangaId) return;

    const title = cleanText(titleLink.text()) || mangaId;
    const image = (card.find('.animposx .limit img').first().attr('src') || '').trim();
    if (!image) return;

    const manga = {
      mangaId,
      title,
      image,
      webURL: `${SITE_BASE}/komik/${seg(mangaId)}/`,
      medium: 'comics',
    };

    const ratingText = cleanText(card.find('.rating i').first().text());
    const rating = parseFloat(ratingText);
    if (Number.isFinite(rating)) manga.rating = rating;

    results.push(manga);
  });
  return results;
}

function fixMojibake(text) {
  if (typeof text !== 'string' || !/[\u00c2-\u00f4][\u0080-\u00bf]/.test(text)) return text;
  try {
    return decodeURIComponent(escape(text));
  } catch (e) {
    return text;
  }
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'update', name: 'Latest Update' },
      { id: 'latest', name: 'Latest Added' },
      { id: 'popular', name: 'Popular' },
      { id: 'title', name: 'A-Z' },
      { id: 'titlereverse', name: 'Z-A' },
    ];
  }

  async getSearchTags() {
    if (this._tags) return this._tags;
    try {
      const html = await this.requestHTML(BROWSE_URL);
      const $ = cheerio.load(html);
      const seen = {};
      const tags = [];
      const read = (name, prefix, suffix) => {
        $(`input[name="${name}"]`).each((_, el) => {
          const value = ($(el).attr('value') || '').trim();
          const label = cleanText($(el).next('label').text());
          if (!value || !label) return;
          if (/shotacon|lolicon/i.test(value) || /shotacon|lolicon/i.test(label)) return;
          const id = `${prefix}:${value}`;
          if (seen[id]) return;
          seen[id] = true;
          tags.push({ id, label: label + suffix });
        });
      };
      read('genre[]', 'genre', '');
      read('tema[]', 'tema', ' (Tema)');
      if (tags.length > 0) this._tags = tags;
      return tags;
    } catch (e) {
      console.error('Komikindo getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') {
      return { results: [] };
    }

    const page = (metadata && metadata.page) || 1;
    const feedId = (request && request.feed) || 'update';
    const feed = ['update', 'latest', 'popular', 'title', 'titlereverse'].indexOf(feedId) !== -1 ? feedId : 'update';
    const query = (request && request.title) || '';
    const includedTags = (request && request.includedTags) || [];

    const params = [`order=${encodeURIComponent(feed)}`];
    if (query) params.push(`title=${encodeURIComponent(query)}`);

    includedTags.forEach((t) => {
      const id = t && t.id;
      if (typeof id !== 'string') return;
      if (id.indexOf('genre:') === 0) {
        params.push(`genre[]=${encodeURIComponent(id.slice(6))}`);
      } else if (id.indexOf('tema:') === 0) {
        params.push(`tema[]=${encodeURIComponent(id.slice(5))}`);
      }
    });

    const path = page > 1 ? `${BROWSE_URL}page/${page}/` : BROWSE_URL;
    const url = `${path}?${params.join('&')}`;

    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const results = parseListingCards($);
    const hasNext = $('a.next.page-numbers').length > 0;

    return { results, metadata: results.length > 0 && hasNext ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/komik/${seg(mangaId)}/`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const rawTitle = cleanText($('h1.entry-title').first().text());
    const title = rawTitle.replace(/^Komik\s+/, '') || rawTitle || mangaId;

    const ogImage = $('meta[property="og:image"]').attr('content');
    const thumbImage = $('.thumb img').first().attr('src');
    const image = (ogImage || thumbImage || '').trim();

    const ksFact = (label) => {
      let out = '';
      $('.ks-facts > span').each((_, el) => {
        if (cleanText($(el).find('b').first().text()).replace(/:\s*$/, '') === label) {
          const clone = $(el).clone();
          clone.find('b').remove();
          out = cleanText(clone.text());
          return false;
        }
      });
      return out;
    };
    const writer = fieldText($, 'Pengarang') || ksFact('Pengarang');
    const artist = fieldText($, 'Ilustrator') || ksFact('Ilustrator');
    const author = [writer, artist].filter(Boolean).join(', ');

    const status = mapStatus(fieldText($, 'Status') || ksFact('Status'));

    const descParts = [];
    $('.entry-content-single p').each((_, el) => {
      const t = cleanText($(el).text());
      if (t) descParts.push(t);
    });
    const ksDesc = cleanText($('p[itemprop="description"]').first().text());
    const desc = ksDesc || (descParts.length > 0 ? descParts.join(' ') : cleanText($('.entry-content-single').text()));

    const tags = [];
    $('.genre-info a[rel="tag"], .ks-genres a[rel="tag"]').each((_, el) => {
      const t = cleanText($(el).text());
      if (t) tags.push(t);
    });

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

    const ratingText = cleanText($('.ratingmanga [itemprop="ratingValue"]').first().text());
    const rating = parseFloat(ratingText);
    if (Number.isFinite(rating)) mangaInfo.rating = rating;

    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const url = `${SITE_BASE}/komik/${seg(mangaId)}/`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const raw = [];
    $('#chapter_list ul li').each((_, el) => {
      const item = $(el);
      const link = item.find('.lchx a').first();
      const href = link.attr('href') || '';
      const chapterId = lastPathSegment(href);
      if (!chapterId) return;

      const numText = link.find('chapter').text().trim();
      const number = parseChapterNumber(numText);
      const nameLink = link.clone();
      nameLink.find('small').remove();
      const name = cleanText(nameLink.text()) || `Chapter ${number}`;
      const dateText = cleanText(item.find('.dt a').first().text());
      const time = parseRelativeDate(dateText);

      raw.push({ chapterId, name, number, time });
    });

    raw.reverse();

    return raw.map((r) => {
      const chapter = { id: r.chapterId, chapterId: r.chapterId, name: r.name, number: r.number };
      if (r.time !== undefined) chapter.time = r.time;
      return chapter;
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE_BASE}/${seg(chapterId)}/`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const pages = [];
    $('#Baca_Komik img').each((_, el) => {
      const src = ($(el).attr('src') || '').trim();
      if (src && /\/(?:data|media)\/\d+\/[^/]+\//.test(src)) pages.push(src);
    });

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
    return fixMojibake(response.data);
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      hosts: ['komikindo.ch'],
      match: (u) => /\/(wp-content\/uploads|WP-manga|uploads)\/.*-\d{2,4}x\d{2,4}\.(jpe?g|png|webp|gif)(\?.*)?$/i.test(u),
      high: (u) => (/\.gif(\?|$)/i.test(u) ? u : u.replace(/-\d{2,4}x\d{2,4}(\.(jpe?g|png|webp))(\?.*)?$/i, '$1$3')),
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
