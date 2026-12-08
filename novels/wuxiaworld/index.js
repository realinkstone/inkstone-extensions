const SITE_BASE = 'https://lite.wuxiaworld.com';
const CANONICAL_BASE = 'https://www.wuxiaworld.com';
const GRPC_BASE = 'https://api2.wuxiaworld.com';
const GRPC_PAGE = 24;
const GRPC_SORTS = { popular: [1, 1], new: [2, 1], chapters: [3, 1], name: [4, 0], rating: [6, 1] };

const CHAPTER_PAGE_LIMIT = 80;
const CHAPTER_BATCH = 5;

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function normalizeForCompare(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function blockText($, $el) {
  if (!$el || !$el.length) return '';
  const clone = $el.clone();
  clone.find('script, style').remove();
  clone.find('br').replaceWith('\n');

  let text = '';
  clone.contents().each((_, node) => {
    if (node.type === 'text') {
      text += node.data;
    } else {
      const inner = $(node).text();
      text += inner.trim() ? `${inner}\n\n` : '\n';
    }
  });

  return text
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.includes('ongoing')) return 'ONGOING';
  if (s.includes('complet')) return 'COMPLETED';
  if (s.includes('hiatus')) return 'HIATUS';
  if (s.includes('cancel') || s.includes('dropped')) return 'CANCELLED';
  return 'UNKNOWN';
}

function novelSlugFromHref(href) {
  const m = (href || '').match(/^\/novel\/([^/?#]+)/);
  return m ? m[1] : '';
}

function chapterSlugFromHref(href) {
  const m = (href || '').match(/^\/novel\/[^/]+\/([^/?#]+)/);
  return m ? m[1] : '';
}

function parseListingTag(tagText) {
  const parts = (tagText || '').split('·').map((p) => cleanText(p));
  const status = parts[0] || '';
  const genres = parts[1]
    ? parts[1]
        .split(',')
        .map((g) => cleanText(g))
        .filter(Boolean)
    : [];
  return { status, genres };
}

function parseDetailMeta(mutedText) {
  const parts = (mutedText || '').split('·').map((p) => cleanText(p)).filter(Boolean);
  const result = { status: parts[0] || '', author: undefined, chapters: undefined };
  parts.forEach((part, i) => {
    if (i === 0) return;
    const authorMatch = part.match(/^Author:\s*(.+)$/i);
    if (authorMatch) {
      result.author = cleanText(authorMatch[1]);
      return;
    }
    const chapMatch = part.match(/^([\d,]+)\s*chapters?$/i);
    if (chapMatch) {
      result.chapters = parseInt(chapMatch[1].replace(/,/g, ''), 10);
    }
  });
  return result;
}

function parseNovelGrid($) {
  const results = [];
  $('table.novel-grid td.novel-cell').each((_, el) => {
    const $el = $(el);
    const href = $el.find('p.title a').first().attr('href') || $el.find('a.cover').first().attr('href') || '';
    const mangaId = novelSlugFromHref(href);
    if (!mangaId) return;

    const title = cleanText($el.find('p.title a').first().text()) || mangaId;
    const image = ($el.find('a.cover img').first().attr('src') || '').trim();
    const { status, genres } = parseListingTag(cleanText($el.find('p.tag').first().text()));
    const summary = cleanText($el.find('p.syn').first().text());

    const manga = {
      mangaId,
      title,
      image,
      webURL: `${CANONICAL_BASE}/novel/${mangaId}`,
      medium: 'novel',
    };
    if (summary) manga.summary = summary;
    if (genres.length) manga.tags = genres;
    if (/completed/i.test(status)) manga.completed = true;
    results.push(manga);
  });
  return results;
}

function nextAfterCursor($) {
  const href = $('.pager a.next').first().attr('href') || '';
  const m = href.match(/[?&]after=([^&]+)/);
  return m ? m[1] : undefined;
}

function totalTocPages($) {
  const text = cleanText($('.pager .small.muted').first().text());
  const m = text.match(/Page\s+\d+\s+of\s+(\d+)/i);
  return m ? parseInt(m[1], 10) : 1;
}

function withToc(url, page) {
  if (!page || page <= 1) return url;
  return `${url}?toc=${page}`;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64OfBytes(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64.charAt(a >> 2) + B64.charAt(((a & 3) << 4) | (b >> 4));
    out += i + 1 < bytes.length ? B64.charAt(((b & 15) << 2) | (c >> 6)) : '=';
    out += i + 2 < bytes.length ? B64.charAt(c & 63) : '=';
  }
  return out;
}

function bytesOfBase64(text) {
  const out = [];
  const runs = String(text || '').match(/[A-Za-z0-9+/]+={0,2}/g) || [];
  runs.forEach((run) => {
    const clean = run.replace(/=+$/, '');
    let acc = 0;
    let bits = 0;
    for (let i = 0; i < clean.length; i += 1) {
      acc = (acc << 6) | B64.indexOf(clean.charAt(i));
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out.push((acc >> bits) & 255);
        acc &= (1 << bits) - 1;
      }
    }
  });
  return out;
}

function utf8Bytes(text) {
  const out = [];
  const s = String(text);
  for (let i = 0; i < s.length; i += 1) {
    let c = s.charCodeAt(i);
    if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) {
      c = 0x10000 + ((c - 0xd800) << 10) + (s.charCodeAt(i + 1) - 0xdc00);
      i += 1;
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

function utf8Text(bytes, start, end) {
  let out = '';
  let i = start;
  while (i < end) {
    const b = bytes[i];
    let c;
    if (b < 0x80) {
      c = b;
      i += 1;
    } else if (b >= 0xf0) {
      c = ((b & 7) << 18) | ((bytes[i + 1] & 63) << 12) | ((bytes[i + 2] & 63) << 6) | (bytes[i + 3] & 63);
      i += 4;
    } else if (b >= 0xe0) {
      c = ((b & 15) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63);
      i += 3;
    } else {
      c = ((b & 31) << 6) | (bytes[i + 1] & 63);
      i += 2;
    }
    if (c >= 0x10000) {
      c -= 0x10000;
      out += String.fromCharCode(0xd800 + (c >> 10), 0xdc00 + (c & 1023));
    } else {
      out += String.fromCharCode(c);
    }
  }
  return out;
}

function pbVarint(n) {
  if (n < 0) return [255, 255, 255, 255, 255, 255, 255, 255, 255, 1];
  const out = [];
  let v = n;
  while (v >= 128) {
    out.push((v % 128) | 128);
    v = Math.floor(v / 128);
  }
  out.push(v);
  return out;
}

function pbField(no, wire, payload) {
  return pbVarint(no * 8 + wire).concat(payload);
}

function pbNumber(no, n) {
  return pbField(no, 0, pbVarint(n));
}

function pbBytes(no, bytes) {
  return pbField(no, 2, pbVarint(bytes.length).concat(bytes));
}

function pbString(no, text) {
  return pbBytes(no, utf8Bytes(text));
}

function pbRead(bytes, start, end) {
  const fields = [];
  let pos = start;
  const varint = () => {
    let value = 0;
    let scale = 1;
    while (pos < end) {
      const b = bytes[pos];
      pos += 1;
      value += (b & 127) * scale;
      scale *= 128;
      if (b < 128) break;
    }
    return value;
  };
  while (pos < end) {
    const tag = varint();
    const no = Math.floor(tag / 8);
    const wire = tag % 8;
    if (wire === 0) {
      fields.push({ no, wire, num: varint() });
    } else if (wire === 2) {
      const length = varint();
      fields.push({ no, wire, start: pos, end: pos + length });
      pos += length;
    } else if (wire === 1) {
      fields.push({ no, wire, start: pos, end: pos + 8 });
      pos += 8;
    } else if (wire === 5) {
      fields.push({ no, wire, start: pos, end: pos + 4 });
      pos += 4;
    } else {
      throw new Error('Wuxiaworld: unreadable answer from the genre API');
    }
  }
  return fields;
}

function pbWrappedText(bytes, field) {
  const inner = pbRead(bytes, field.start, field.end).find((f) => f.no === 1 && f.wire === 2);
  return inner ? utf8Text(bytes, inner.start, inner.end) : '';
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'popular', name: 'Popular' },
      { id: 'new', name: 'Newest' },
      { id: 'chapters', name: 'Most Chapters' },
      { id: 'name', name: 'Name' },
      { id: 'rating', name: 'Rating' },
    ];
  }

  async getSearchTags() {
    if (this.genreTags) return this.genreTags;
    try {
      const message = pbNumber(1, -1).concat(pbBytes(2, [1]));
      const bytes = await this.requestGrpc('wuxiaworld.api.v2.Genres/GetGenres', message);
      const tags = [];
      pbRead(bytes, 0, bytes.length).forEach((field) => {
        if (field.no !== 1 || field.wire !== 2) return;
        const name = pbRead(bytes, field.start, field.end).find((f) => f.no === 2 && f.wire === 2);
        const label = name ? utf8Text(bytes, name.start, name.end).trim() : '';
        if (label) tags.push({ id: label, label });
      });
      tags.sort((a, b) => a.label.localeCompare(b.label));
      if (tags.length) this.genreTags = tags;
      return tags;
    } catch (e) {
      console.error('Wuxiaworld getSearchTags failed:', e);
      return [];
    }
  }

  async searchByGenres(genres, query, feed, metadata) {
    const sort = GRPC_SORTS[feed] || GRPC_SORTS.popular;
    const after = metadata && metadata.grpcAfter;
    let message = [];
    if (query) message = message.concat(pbBytes(1, pbString(1, query)));
    message = message.concat(pbNumber(3, -1), pbNumber(4, sort[0]));
    if (sort[1]) message = message.concat(pbNumber(5, sort[1]));
    if (after) message = message.concat(pbBytes(6, pbNumber(1, after)));
    message = message.concat(pbNumber(7, GRPC_PAGE), pbBytes(10, [].concat(...genres.map((genre) => pbString(1, genre)))));

    const bytes = await this.requestGrpc('wuxiaworld.api.v2.Novels/SearchNovels', message);
    const results = [];
    let total = 0;
    let lastId = 0;
    pbRead(bytes, 0, bytes.length).forEach((field) => {
      if (field.no === 2 && field.wire === 0) total = field.num;
      if (field.no !== 1 || field.wire !== 2) return;
      const item = { status: 0, genres: [] };
      pbRead(bytes, field.start, field.end).forEach((f) => {
        if (f.no === 1 && f.wire === 0) item.id = f.num;
        else if (f.no === 2 && f.wire === 2) item.name = utf8Text(bytes, f.start, f.end);
        else if (f.no === 3 && f.wire === 2) item.slug = utf8Text(bytes, f.start, f.end);
        else if (f.no === 4 && f.wire === 0) item.status = f.num;
        else if (f.no === 9 && f.wire === 2) item.synopsis = pbWrappedText(bytes, f);
        else if (f.no === 10 && f.wire === 2) item.cover = pbWrappedText(bytes, f);
        else if (f.no === 16 && f.wire === 2) item.genres.push(utf8Text(bytes, f.start, f.end));
      });
      if (item.id) lastId = item.id;
      if (!item.slug || !item.name) return;
      const manga = {
        mangaId: item.slug,
        title: cleanText(item.name),
        image: item.cover || '',
        webURL: `${CANONICAL_BASE}/novel/${item.slug}`,
        medium: 'novel',
      };
      const summary = cleanText(item.synopsis);
      if (summary) manga.summary = summary.length > 160 ? `${summary.slice(0, 159)}…` : summary;
      if (item.genres.length) manga.tags = item.genres;
      if (item.status === 0) manga.completed = true;
      if (genres.includes('Mature') || item.genres.includes('Mature')) manga.ageRating = 16;
      results.push(manga);
    });

    const shown = ((metadata && metadata.shown) || 0) + results.length;
    const more = results.length >= GRPC_PAGE && shown < total && lastId && lastId !== after;
    return { results, metadata: more ? { grpcAfter: lastId, shown } : undefined };
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') {
      return { results: [] };
    }

    const query = (request && request.title) || '';
    const feed = (request && request.feed) || 'popular';
    const after = metadata && metadata.after;
    const genres = ((request && request.includedTags) || []).map((tag) => tag && tag.id).filter(Boolean);
    if (genres.length) return this.searchByGenres(genres, query, feed, metadata);

    const url = `${SITE_BASE}/novels?${qs({ q: query || undefined, sort: feed, after })}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const results = parseNovelGrid($);
    const nextAfter = nextAfterCursor($);

    const madeProgress = nextAfter !== undefined && nextAfter !== after;
    const nextMetadata = results.length > 0 && madeProgress ? { after: nextAfter } : undefined;

    return { results, metadata: nextMetadata };
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/novel/${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const title = cleanText($('.novel-head h1').first().text()) || mangaId;
    const image = ($('.novel-head .cover img').first().attr('src') || '').trim();
    const meta = parseDetailMeta(cleanText($('.novel-head .muted.small').first().text()));
    const desc = blockText($, $('.chapter-body').first());

    const mangaInfo = {
      mangaId,
      title,
      image,
      desc,
      status: mapStatus(meta.status),
      webURL: `${CANONICAL_BASE}/novel/${mangaId}`,
      medium: 'novel',
    };
    if (meta.author) mangaInfo.author = meta.author;
    if (meta.chapters && isFinite(meta.chapters)) mangaInfo.chapters = meta.chapters;

    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const baseUrl = `${SITE_BASE}/novel/${encodeURIComponent(mangaId)}`;
    const first = await this.requestHTML(baseUrl);
    const $first = cheerio.load(first);
    const lastPage = Math.min(totalTocPages($first), CHAPTER_PAGE_LIMIT);

    const htmlByPage = { 1: first };
    let pending = [];
    for (let page = 2; page <= lastPage; page += 1) pending.push(page);

    for (let round = 0; round < 3 && pending.length; round += 1) {
      const width = round === 0 ? CHAPTER_BATCH : 1;
      const failed = [];
      for (let i = 0; i < pending.length; i += width) {
        await Promise.all(
          pending.slice(i, i + width).map((page) =>
            this.requestHTML(withToc(baseUrl, page))
              .then((html) => {
                htmlByPage[page] = html;
              })
              .catch((e) => {
                console.error(`Wuxiaworld chapters page ${page} failed:`, e);
                failed.push(page);
              })
          )
        );
      }
      pending = failed.sort((a, b) => a - b);
    }
    if (pending.length) {
      throw new Error(
        `Wuxiaworld: ${pending.length} of ${lastPage} chapter-list pages for ${mangaId} ` +
          `still unavailable after retries (pages ${pending.join(', ')}); refusing to return a partial chapter list`
      );
    }

    const pageSize = $first('ul.toc a').length || 100;
    const chapters = [];
    const seen = {};
    for (let page = 1; page <= lastPage; page += 1) {
      const html = htmlByPage[page];
      if (!html) continue;
      const $$ = cheerio.load(html);
      const base = (page - 1) * pageSize;
      $$('ul.toc a').each((index, el) => {
        const $a = $$(el);
        const href = $a.attr('href') || '';
        const chapterId = chapterSlugFromHref(href);
        if (!chapterId || seen[chapterId]) return;
        seen[chapterId] = true;

        const name = cleanText($a.text()) || chapterId;
        chapters.push({ id: chapterId, chapterId, name, number: base + index });
      });
    }

    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    try {
      const url = `${SITE_BASE}/novel/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`;
      const html = await this.requestHTML(url);
      const $ = cheerio.load(html);

      const $body = $('#chapter-body').first();
      if ($body.length === 0) {
        const notice = cleanText($('.notice').first().text());
        return {
          id: chapterId,
          mangaId,
          pages: [],
          text: notice || 'This chapter requires a Wuxiaworld account. Sign in on the full website to continue reading.',
        };
      }

      const title = cleanText($('#chapter-title').first().text());
      const normalizedTitle = normalizeForCompare(title);
      if (normalizedTitle) {
        const $firstPara = $body.children('p').first();
        if ($firstPara.length && normalizeForCompare($firstPara.text()) === normalizedTitle) {
          $firstPara.remove();
        }
      }

      const text = blockText($, $body);
      return { id: chapterId, mangaId, pages: [], text };
    } catch (e) {
      console.error('Wuxiaworld getChapterDetails failed:', e);
      throw e;
    }
  }

  async requestGrpc(path, message) {
    const length = message.length;
    const frame = [0, (length >>> 24) & 255, (length >>> 16) & 255, (length >>> 8) & 255, length & 255].concat(message);
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url: `${GRPC_BASE}/${path}`,
      method: 'POST',
      headers: { 'User-Agent': UA, 'Content-Type': 'application/grpc-web-text', Accept: 'application/grpc-web-text', 'X-Grpc-Web': '1' },
      body: base64OfBytes(frame),
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`Wuxiaworld HTTP ${response.status} from the genre API`);
    }
    const bytes = bytesOfBase64(response.data);
    let data = [];
    let pos = 0;
    while (pos + 5 <= bytes.length) {
      const flag = bytes[pos];
      const size = bytes[pos + 1] * 16777216 + (bytes[pos + 2] << 16) + (bytes[pos + 3] << 8) + bytes[pos + 4];
      const payload = bytes.slice(pos + 5, pos + 5 + size);
      pos += 5 + size;
      if (flag & 128) {
        const trailer = utf8Text(payload, 0, payload.length);
        const status = /grpc-status:\s*(\d+)/i.exec(trailer);
        if (status && status[1] !== '0') {
          const note = /grpc-message:\s*([^\r\n]*)/i.exec(trailer);
          throw new Error(`Wuxiaworld: the genre API answered status ${status[1]}${note ? ` (${note[1]})` : ''}`);
        }
      } else {
        data = data.concat(payload);
      }
    }
    return data;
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
      throw new Error(`Wuxiaworld HTTP ${response.status}`);
    }
    return response.data;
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
