const SITE_BASE = 'https://www.jjwxc.net';
const API_BASE = 'https://android.jjwxc.net/androidapi';
const SEARCH_URL = 'https://www.jjwxc.net/search/search_ajax.php';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const LOCKED_CHAPTER_TEXT =
  '该章节为付费或未公开章节，暂无法在此阅读，请前往晋江文学城官网或官方App订阅解锁。\n\nThis chapter is a paid or not-yet-public JJWXC chapter and cannot be shown here. Read it on jjwxc.net or in the official JJWXC app.';

const GENRE_LABELS = {
  '0': 'All',
  '1': 'Romance',
  '2': 'Wuxia',
  '3': 'Fantasy',
  '4': 'Xianxia',
  '5': 'Games',
  '6': 'Legend (Chuanqi)',
  '7': 'Sci-Fi',
  '8': 'Fairy Tale',
  '9': 'Thriller',
  '10': 'Mystery',
  '16': 'Drama',
  '17': 'Light Novel',
  '18': 'Eastern Fanfic',
  '19': 'Western Fanfic',
  '20': 'Classical Fanfic',
  '21': 'Other Fanfic',
  '22': "Children's Songs",
  '23': 'Prose',
  '24': 'Fable',
  '25': 'Nursery Rhyme',
  '27': "Children's Novel",
};

const FEED_GENRES = ['0', '1', '2', '3', '4', '7', '9', '10', '16', '17'];

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function cleanText(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeEntities(text) {
  return String(text || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function decodeEntitiesDeep(text) {
  return decodeEntities(decodeEntities(text));
}

function plainIntro(text) {
  return decodeEntitiesDeep(text)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .split('\n')
    .map((line) => line.replace(/^[\s　]+/, '').replace(/[\s　]+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function parseChineseCount(value) {
  if (value === undefined || value === null) return undefined;
  const s = String(value).trim();
  const m = s.match(/^([\d,.]+)\s*(万|亿)?/);
  if (!m) return undefined;
  let n = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(n)) return undefined;
  if (m[2] === '万') n *= 10000;
  else if (m[2] === '亿') n *= 100000000;
  return Math.round(n);
}

function parseScore(value) {
  if (!value) return undefined;
  const m = String(value).match(/([\d.]+)/);
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : undefined;
}

function novelWebURL(novelId) {
  return `${SITE_BASE}/onebook.php?${qs({ novelid: novelId })}`;
}

function mapNovelInfo(info) {
  const novelId = String(info.novelId || '');
  const manga = {
    mangaId: novelId,
    title: cleanText(info.novelName) || novelId,
    image: info.novelCover || info.localImg || '',
    webURL: novelWebURL(novelId),
    medium: 'novel',
  };
  if (info.authorName) manga.author = cleanText(info.authorName);

  const introShort = plainIntro(info.novelIntroShort);
  const introFull = plainIntro(info.novelIntro);
  const summary = introFull || introShort;
  if (summary) manga.summary = summary;

  const tags = [];
  const seenTags = {};
  const addTag = (raw) => {
    const t = cleanText(raw);
    if (t && !seenTags[t]) {
      seenTags[t] = true;
      tags.push(t);
    }
  };
  String(info.novelClass || '')
    .split('-')
    .forEach(addTag);
  String(info.novelTags || '')
    .split(',')
    .forEach(addTag);
  if (tags.length > 0) manga.tags = tags;

  const step = String(info.novelStep || '');
  const status = step === '2' ? 'COMPLETED' : step === '1' ? 'ONGOING' : 'UNKNOWN';
  manga.status = status;
  manga.completed = status === 'COMPLETED';

  const chapters = Number(info.maxChapterId) || Number(info.novelChapterCount);
  if (Number.isFinite(chapters) && chapters > 0) manga.chapters = chapters;

  const rating = parseScore(info.novelReviewScore);
  if (rating !== undefined) manga.rating = rating;

  const views = parseChineseCount(info.novelbefavoritedcount);
  if (views !== undefined) manga.views = views;

  return manga;
}

const HYDRATE_POOL = 6;

const FIRST_SLICE = 12;
const SLICE_SIZE = 24;
const LISTING_TTL_MS = 5 * 60 * 1000;

async function settleInPool(items, worker, width) {
  const out = new Array(items.length);
  let next = 0;
  const lanes = Math.min(width, items.length);
  const runners = [];

  for (let lane = 0; lane < lanes; lane += 1) {
    runners.push(
      (async () => {
        for (;;) {
          const i = next;
          next += 1;
          if (i >= items.length) return;
          try {
            out[i] = { status: 'fulfilled', value: await worker(items[i]) };
          } catch (e) {
            out[i] = { status: 'rejected', reason: e };
          }
        }
      })()
    );
  }

  await Promise.all(runners);
  return out;
}

class Source {
  getSourceFeeds() {
    return FEED_GENRES.map((id) => ({ id, name: GENRE_LABELS[id] || id }));
  }

  async getSearchTags() {
    return Object.keys(GENRE_LABELS).map((id) => ({ id, label: GENRE_LABELS[id] }));
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') {
      return { results: [] };
    }

    const query = ((request && request.title) || '').trim();
    const page = (metadata && metadata.page) || 1;

    try {
      let novelIds = [];
      let hasMore = false;
      let moreInPage = false;
      let nextOffset = 0;

      if (query) {
        if (page > 1) return { results: [] };
        const url = `${SEARCH_URL}?${qs({ action: 'search', keywords: query, type: 1 })}`;
        const data = await this.requestJSON(url);
        const rows = Array.isArray(data && data.data) ? data.data : [];
        novelIds = rows.map((r) => String(r.novelid)).filter(Boolean);
        hasMore = false;
      } else {
        const tagId = request && request.includedTags && request.includedTags[0] && request.includedTags[0].id;
        const lx = tagId || (request && request.feed) || '0';
        const sliceStart = (metadata && metadata.offset) || 0;
        const key = `${lx}:${page}`;
        const now = Date.now();
        this.listings = this.listings || {};
        let allIds = this.listings[key] && now - this.listings[key].at < LISTING_TTL_MS ? this.listings[key].ids : null;
        if (!allIds) {
          const url = `${SITE_BASE}/bookbase.php?${qs({ lx, page })}`;
          const html = await this.requestHTML(url);
          const seen = {};
          allIds = [];
          const re = /novelid=(\d+)/g;
          let m;
          while ((m = re.exec(html))) {
            if (!seen[m[1]]) {
              seen[m[1]] = true;
              allIds.push(m[1]);
            }
          }
          this.listings[key] = { ids: allIds, at: now };
        }
        nextOffset = sliceStart === 0 ? FIRST_SLICE : sliceStart + SLICE_SIZE;
        novelIds = allIds.slice(sliceStart, nextOffset);
        moreInPage = nextOffset < allIds.length;
        hasMore = allIds.length > 0;
      }

      const settled = await settleInPool(novelIds, (id) => this.fetchNovelInfo(id), HYDRATE_POOL);

      const results = [];
      let lost = 0;
      for (const r of settled) {
        if (r.status === 'fulfilled' && r.value) {
          results.push(mapNovelInfo(r.value));
        } else {
          lost += 1;
          if (r.status === 'rejected') {
            console.error('JJWXC novel detail fetch failed:', r.reason);
          }
        }
      }
      if (lost) {
        console.warn(
          `JJWXC: ${lost} of ${novelIds.length} novel detail fetches failed, ` +
            `showing ${results.length} of ${novelIds.length} titles on page ${page}`
        );
      }

      const more = hasMore && lost === 0;
      if (!more) return { results, metadata: undefined };
      return { results, metadata: moreInPage ? { page, offset: nextOffset } : { page: page + 1 } };
    } catch (e) {
      console.error('JJWXC getSearchResults failed:', e);
      throw e;
    }
  }

  async getMangaDetails(mangaId) {
    const info = await this.fetchNovelInfo(mangaId);
    if (!info) {
      throw new Error('JJWXC: novel data not found (page structure may have changed)');
    }
    return { mangaInfo: mapNovelInfo(info) };
  }

  async getChapters(mangaId) {
    try {
      const url = `${API_BASE}/chapterlist?${qs({ novelId: mangaId })}`;
      const data = await this.requestJSON(url);
      const rows = Array.isArray(data && data.chapterlist) ? data.chapterlist : [];

      const nameById = {};
      rows.forEach((row) => {
        if (String(row.chaptertype) === '0' && row.chapterid) {
          const name = cleanText(row.chaptername);
          if (name) nameById[String(row.chapterid)] = name;
        }
      });

      let total = Number(data && data.count);
      if (!Number.isFinite(total) || total <= 0) {
        const info = await this.fetchNovelInfo(mangaId);
        total = (info && (Number(info.maxChapterId) || Number(info.novelChapterCount))) || 0;
      }

      const chapters = [];
      for (let i = 1; i <= total; i++) {
        const id = String(i);
        chapters.push({ id, chapterId: id, name: nameById[id] || `Chapter ${i}`, number: i });
      }
      return chapters;
    } catch (e) {
      console.error('JJWXC getChapters failed:', e);
      throw e;
    }
  }

  async getChapterDetails(mangaId, chapterId) {
    try {
      const url = `${API_BASE}/chaptercontent?${qs({ novelId: mangaId, chapterId })}`;
      const data = await this.requestJSON(url);
      const raw = data && typeof data.content === 'string' ? data.content : '';
      const text = raw ? decodeEntitiesDeep(raw) : LOCKED_CHAPTER_TEXT;
      return { id: chapterId, mangaId, pages: [], text };
    } catch (e) {
      console.error('JJWXC getChapterDetails failed:', e);
      throw e;
    }
  }

  async fetchNovelInfo(novelId) {
    const url = `${API_BASE}/novelbasicinfo?${qs({ novelId })}`;
    const data = await this.requestJSON(url);
    if (!data || !data.novelId) return null;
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
      throw new Error(`JJWXC HTTP ${response.status}`);
    }
    return response.data;
  }

  async requestJSON(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'application/json,text/plain' },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`JJWXC HTTP ${response.status}`);
    }
    return JSON.parse(response.data);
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
