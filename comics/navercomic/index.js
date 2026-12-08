function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

const BASE = 'https://m.comic.naver.com';
const SITE_BASE = 'https://comic.naver.com';
const IMAGE_REFERER = 'https://m.comic.naver.com/';

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const WEEKDAYS = [
  { id: 'mon', name: 'Monday' },
  { id: 'tue', name: 'Tuesday' },
  { id: 'wed', name: 'Wednesday' },
  { id: 'thu', name: 'Thursday' },
  { id: 'fri', name: 'Friday' },
  { id: 'sat', name: 'Saturday' },
  { id: 'sun', name: 'Sunday' },
  { id: 'dailyPlus', name: 'Daily+' },
];
const WEEKDAY_IDS = WEEKDAYS.map((d) => d.id);

const GENRES = [
  { id: 'EPISODE', label: '에피소드' },
  { id: 'OMNIBUS', label: '옴니버스' },
  { id: 'STORY', label: '스토리' },
  { id: 'DAILY', label: '일상' },
  { id: 'COMIC', label: '개그' },
  { id: 'FANTASY', label: '판타지' },
  { id: 'ACTION', label: '액션' },
  { id: 'DRAMA', label: '드라마' },
  { id: 'PURE', label: '로맨스' },
  { id: 'SENSIBILITY', label: '감성' },
  { id: 'THRILL', label: '스릴러' },
  { id: 'HISTORICAL', label: '무협/사극' },
  { id: 'SPORTS', label: '스포츠' },
];

function normalizeWhitespace(str) {
  return (str || '').replace(/\s+/g, ' ').trim();
}

function cleanCookieValue(raw, name) {
  let v = String(raw || '').trim();
  const at = v.lastIndexOf(`${name}=`);
  if (at !== -1) v = v.slice(at + name.length + 1);
  v = v.split(';')[0].trim().replace(/^["']|["']$/g, '');
  return /^[\x21-\x7e]+$/.test(v) ? v : '';
}

function loginCookie() {
  const aut = cleanCookieValue(App.getSourceSetting('nidAut'), 'NID_AUT');
  const ses = cleanCookieValue(App.getSourceSetting('nidSes'), 'NID_SES');
  return aut && ses ? `NID_AUT=${aut}; NID_SES=${ses}` : '';
}

function isLoginPage(html) {
  return typeof html === 'string' && /nidlogin\.login/.test(html) && /id="pw"/.test(html);
}

function loginWallMessage(what) {
  return loginCookie()
    ? `Naver Webtoon: could not load ${what}. The saved NID_AUT and NID_SES cookies were not accepted (they expire; copy fresh ones from a signed-in browser), or the account is not age verified for 19+ titles.`
    : `Naver Webtoon: could not load ${what} (it may not exist, or it may be a 19+ title that needs a signed-in, age-verified Naver account: add the NID_AUT and NID_SES cookies in this source's settings).`;
}

function parseKoreanCount(text) {
  const t = (text || '').replace(/,/g, '').replace(/\+$/, '').trim();
  const m = t.match(/^([\d.]+)(천|만)?$/);
  if (!m) return undefined;
  let n = parseFloat(m[1]);
  if (Number.isNaN(n)) return undefined;
  if (m[2] === '천') n *= 1000;
  else if (m[2] === '만') n *= 10000;
  return Math.round(n);
}

function parseAgeRating(text) {
  const t = (text || '').trim();
  if (!t) return undefined;
  if (t.includes('전체')) return 0;
  const m = t.match(/(\d+)\s*세/);
  return m ? parseInt(m[1], 10) : undefined;
}

function parseListDate(text) {
  const m = (text || '').match(/^(\d{2})\.(\d{2})\.(\d{2})$/);
  if (!m) return undefined;
  const year = 2000 + parseInt(m[1], 10);
  const month = parseInt(m[2], 10) - 1;
  const day = parseInt(m[3], 10);
  const ms = Date.UTC(year, month, day);
  return Number.isNaN(ms) ? undefined : ms;
}

function hasAdultBadge($, root) {
  let adult = false;
  root.find('.area_badge .badge').each((_, el) => {
    const cls = $(el).attr('class') || '';
    if (/\badult/.test(cls)) adult = true;
  });
  return adult;
}

function hasNextPage($) {
  const btn = $('.paging_type2 .btn_next').first();
  if (btn.length === 0) return false;
  const cls = (btn.attr('class') || '').split(/\s+/);
  return !cls.includes('disabled');
}

function parseToonLstItem($, li, keepAdult) {
  const $li = $(li);
  const a = $li.find('a').first();
  const href = a.attr('href') || '';
  const m = href.match(/titleId=(\d+)/);
  if (!m) return null;
  const adult = hasAdultBadge($, a);
  if (adult && !keepAdult) return null;

  const titleId = m[1];
  const title = normalizeWhitespace(a.find('.toon_info .toon_name').first().text());
  if (!title) return null;
  const image = (a.find('img').first().attr('src') || '').trim();
  const author = normalizeWhitespace(a.find('.toon_info p.sub_info').first().text());
  const scoreText = normalizeWhitespace(a.find('.toon_info div.sub_info .txt_score').first().text());
  const rating = scoreText ? parseFloat(scoreText) : undefined;

  const item = {
    mangaId: titleId,
    title,
    image,
    referer: IMAGE_REFERER,
    author: author || undefined,
    rating: rating !== undefined && !Number.isNaN(rating) ? rating : undefined,
    webURL: `${SITE_BASE}/webtoon/list?titleId=${titleId}`,
    medium: 'comics',
  };
  if (adult) item.ageRating = 18;
  return item;
}

function parseListToonItem($, li, keepAdult) {
  const $li = $(li);
  const a = $li.find('a.link').first();
  const href = a.attr('href') || '';
  const m = href.match(/titleId=(\d+)/);
  if (!m) return null;
  const adult = hasAdultBadge($, a);
  if (adult && !keepAdult) return null;

  const titleId = m[1];
  const title = normalizeWhitespace(a.find('.info .title_box .title_text').first().text());
  if (!title) return null;
  const image = (a.find('img').first().attr('src') || '').trim();
  const author = normalizeWhitespace(a.find('.info .author').first().text());
  const favText = normalizeWhitespace(a.find('.info .favcount .count_num').first().text());
  const views = parseKoreanCount(favText);

  const item = {
    mangaId: titleId,
    title,
    image,
    referer: IMAGE_REFERER,
    author: author || undefined,
    views,
    webURL: `${SITE_BASE}/webtoon/list?titleId=${titleId}`,
    medium: 'comics',
  };
  if (adult) item.ageRating = 18;
  return item;
}

function parseEpisodeListPage($, byNo) {
  $('.section_episode_list li[data-no]').each((_, el) => {
    const $el = $(el);
    const no = $el.attr('data-no');
    if (!no || byNo.has(no)) return;

    const nameText = normalizeWhitespace($el.find('.info .title .name').first().text());
    const locked = ($el.attr('class') || '').split(/\s+/).includes('lock');
    const numMatch = nameText.match(/^(\d+(?:\.\d+)?)\s*화/);
    const number = numMatch ? parseFloat(numMatch[1]) : parseInt(no, 10);
    const dateText = normalizeWhitespace($el.find('.info .detail .date').first().text());
    const time = parseListDate(dateText);

    const chapter = {
      id: no,
      chapterId: no,
      name: (nameText || `Ep. ${no}`) + (locked ? ' (Locked, Paid)' : ''),
      number,
    };
    if (time !== undefined) chapter.time = time;
    byNo.set(no, chapter);
  });
}

class Source {
  getSourceFeeds() {
    return [...WEEKDAYS, { id: 'finish', name: 'Completed' }];
  }

  async getSearchTags() {
    return GENRES.map((g) => ({ id: g.id, label: g.label }));
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') {
      return { results: [] };
    }

    const page = (metadata && metadata.page) || 1;
    const query = (request && request.title) || '';
    const keepAdult = !!loginCookie();

    if (query) {
      const url = `${BASE}/search/result?${qs({ keyword: query, searchType: 'WEBTOON', page })}`;
      const html = await this.requestHTML(url);
      const $ = cheerio.load(html);
      const results = [];
      $('article.result_lst ul.toon_lst li').each((_, el) => {
        const item = parseToonLstItem($, el, keepAdult);
        if (item) results.push(item);
      });
      const hasNext = hasNextPage($);
      return { results, metadata: hasNext ? { page: page + 1 } : undefined };
    }

    const includedTags = (request && request.includedTags) || [];
    if (includedTags.length > 0 && includedTags[0] && includedTags[0].id) {
      const genreId = includedTags[0].id;
      const url = `${BASE}/webtoon/genre?${qs({ genre: genreId, sort: 'NEW', page })}`;
      const html = await this.requestHTML(url);
      const $ = cheerio.load(html);
      const results = [];
      $('ul.toon_lst.lst_genre li').each((_, el) => {
        const item = parseToonLstItem($, el, keepAdult);
        if (item) results.push(item);
      });
      const hasNext = hasNextPage($);
      return { results, metadata: hasNext ? { page: page + 1 } : undefined };
    }

    const feedId = (request && request.feed) || 'mon';

    if (feedId === 'finish') {
      const url = `${BASE}/webtoon/finish?${qs({ page, sort: 'UPDATE' })}`;
      const html = await this.requestHTML(url);
      const $ = cheerio.load(html);
      const results = [];
      $('ul.list_toon li.item').each((_, el) => {
        const item = parseListToonItem($, el, keepAdult);
        if (item) results.push(item);
      });
      const hasNext = hasNextPage($);
      return { results, metadata: hasNext ? { page: page + 1 } : undefined };
    }

    const week = WEEKDAY_IDS.includes(feedId) ? feedId : 'mon';
    const url = `${BASE}/webtoon/weekday?${qs({ week })}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const results = [];
    $('ul.list_toon li.item').each((_, el) => {
      const item = parseListToonItem($, el, keepAdult);
      if (item) results.push(item);
    });
    return { results };
  }

  async getMangaDetails(mangaId) {
    const titleId = mangaId;
    const url = `${BASE}/webtoon/list?${qs({ titleId })}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const infoArea = $('.area_info').first();
    const infoBack = $('.info_back').first();
    if (infoArea.length === 0 || infoBack.length === 0) {
      throw new Error(loginWallMessage('this title'));
    }

    const title = normalizeWhitespace(infoArea.find('.title').first().text()) || titleId;
    const author = normalizeWhitespace(infoArea.find('.author').first().text());
    const scoreText = normalizeWhitespace(infoArea.find('.detail .score').first().text());
    const rating = scoreText ? parseFloat(scoreText) : undefined;
    const image = ($('meta[property="og:image"]').attr('content') || '').trim();

    const tags = [];
    infoBack
      .find('.genre .length')
      .each((_, el) => {
        const t = normalizeWhitespace($(el).text());
        if (t) tags.push(t);
      });
    infoBack.find('.genre .property.list_detail li').each((_, el) => {
      const t = normalizeWhitespace($(el).text());
      if (t) tags.push(t);
    });

    const ageText = normalizeWhitespace(infoBack.find('.week_day .property.list_detail.age').first().text());
    let ageRating = parseAgeRating(ageText);
    const adultPage =
      /성인|청소년\s*(?:관람|이용)?\s*불가|청소년\s*유해/.test(ageText) ||
      $('.area_badge .badge')
        .toArray()
        .some((el) => /\badult/.test($(el).attr('class') || ''));
    if (adultPage && (ageRating === undefined || ageRating < 18)) ageRating = 18;

    const descLong = normalizeWhitespace(infoBack.find('.summary p').first().text());
    const descShort = normalizeWhitespace(infoArea.find('.summary').first().text());
    const desc = descLong || descShort;

    const finishedMatch = html.match(/finished:\s*(true|false)/);
    const status = finishedMatch ? (finishedMatch[1] === 'true' ? 'COMPLETED' : 'ONGOING') : 'UNKNOWN';

    const mangaInfo = {
      title,
      image,
      referer: IMAGE_REFERER,
      author: author || undefined,
      desc,
      status,
      tags,
      rating: rating !== undefined && !Number.isNaN(rating) ? rating : undefined,
      webURL: `${SITE_BASE}/webtoon/list?titleId=${titleId}`,
      medium: 'comics',
    };
    if (ageRating !== undefined) mangaInfo.ageRating = ageRating;
    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const titleId = mangaId;

    const firstHtml = await this.requestHTML(`${BASE}/webtoon/list?${qs({ titleId })}`);
    let $ = cheerio.load(firstHtml);
    const totalText = normalizeWhitespace($('.section_episode_count h3.title_count .count_num').first().text());
    const total = parseInt(totalText, 10) || 0;

    const byNo = new Map();
    parseEpisodeListPage($, byNo);

    if (total === 0 && byNo.size === 0) {
      throw new Error(loginWallMessage("this title's episode list"));
    }

    let noNewPages = 0;
    for (let page = 2; byNo.size < total && page <= 300; page++) {
      const sizeBefore = byNo.size;
      const html = await this.requestHTML(`${BASE}/webtoon/list?${qs({ titleId, page })}`);
      $ = cheerio.load(html);
      parseEpisodeListPage($, byNo);
      if (byNo.size === sizeBefore) {
        noNewPages += 1;
        if (noNewPages >= 2) break;
      } else {
        noNewPages = 0;
      }
    }

    const chapters = Array.from(byNo.values());
    chapters.sort((a, b) => parseInt(a.id, 10) - parseInt(b.id, 10));
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const titleId = mangaId;
    const no = chapterId;
    const url = `${BASE}/webtoon/detail?${qs({ titleId, no })}`;
    const html = await this.requestHTML(url);
    if (isLoginPage(html)) throw new Error(loginWallMessage('this episode'));
    const $ = cheerio.load(html);

    const pages = [];
    $('img.toon_image').each((_, el) => {
      const src = ($(el).attr('data-src') || '').trim();
      if (src && src.includes('/mobilewebimg/')) pages.push(src);
    });

    return { id: chapterId, mangaId, pages, referer: IMAGE_REFERER };
  }

  async requestHTML(url) {
    const manager = App.createRequestManager({});
    const headers = { 'User-Agent': UA };
    const cookie = loginCookie();
    if (cookie) headers.Cookie = cookie;
    const request = App.createRequest({
      url,
      method: 'GET',
      headers,
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status}`);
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
