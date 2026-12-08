const SITE_BASE = 'https://anime-sama.to';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.includes('cours')) return 'ONGOING';
  if (s.includes('termin') || s.includes('complet') || s.includes('fini')) return 'COMPLETED';
  if (s.includes('pause') || s.includes('hiatus')) return 'HIATUS';
  if (s.includes('annul') || s.includes('abandon') || s.includes('arrêt') || s.includes('arret')) return 'CANCELLED';
  return 'UNKNOWN';
}

function masterSlugFromHref(href) {
  const parts = (href || '').split('/').filter(Boolean);
  const idx = parts.indexOf('catalogue');
  if (idx === -1 || idx + 1 >= parts.length) return '';
  return parts[idx + 1].trim();
}

function hasNextPage(html, currentPage) {
  const start = html.indexOf('id="list_pagination"');
  if (start === -1) return false;
  const navEnd = html.indexOf('</nav>', start);
  const end = navEnd === -1 ? html.indexOf('</div>', start) : navEnd;
  const section = html.slice(start, end === -1 ? html.length : end);
  if (/rel="next"/.test(section)) return true;
  let max = 0;
  const re = /page=(\d+)/g;
  let m;
  while ((m = re.exec(section)) !== null) {
    const n = parseInt(m[1], 10);
    if (n > max) max = n;
  }
  return max > currentPage;
}

function fieldValue($, labels) {
  const wanted = Array.isArray(labels) ? labels : [labels];
  let found = '';
  $('dl.oe-infos').each((_, dl) => {
    if (found) return;
    const heading = cleanText($(dl).prev('.oe-sous-titre').text());
    if (/^anime/i.test(heading)) return;
    $(dl)
      .find('dt')
      .each((__, dt) => {
        if (found) return;
        if (wanted.includes(cleanText($(dt).text()))) {
          found = cleanText($(dt).next('dd').text());
        }
      });
  });
  return found;
}

function parseCatalogCards($) {
  const results = [];
  const seen = new Set();
  $('.as-carte').each((_, el) => {
    const card = $(el);
    const mangaId = masterSlugFromHref(card.attr('data-url') || card.find('a').first().attr('href'));
    if (!mangaId || seen.has(mangaId)) return;

    const title = cleanText(card.find('.as-carte-titre').first().text()) || cleanText(card.attr('data-nom'));
    if (!title) return;

    const image = (card.find('.as-carte-image img').first().attr('src') || card.attr('data-img') || '').trim();
    if (!image) return;

    const badges = cleanText(card.find('.as-badge').text());
    if (badges && !/Scans|Webtoon|Manga/.test(badges)) return;

    seen.add(mangaId);
    results.push({
      mangaId,
      title,
      image,
      webURL: `${SITE_BASE}/catalogue/${mangaId}/`,
      medium: 'comics',
    });
  });
  return results;
}

function parseLatestScanCards($) {
  const results = [];
  const seen = new Set();
  $('#containerAjoutsScans .as-carte').each((_, el) => {
    const card = $(el);
    const mangaId = masterSlugFromHref(card.attr('data-url') || card.find('a').first().attr('href'));
    if (!mangaId || seen.has(mangaId)) return;

    const title = cleanText(card.find('.as-carte-titre').first().text()) || cleanText(card.attr('data-nom'));
    if (!title) return;

    const image = (card.find('.as-carte-image img').first().attr('src') || card.attr('data-img') || '').trim();
    if (!image) return;

    seen.add(mangaId);

    const manga = {
      mangaId,
      title,
      image,
      webURL: `${SITE_BASE}/catalogue/${mangaId}/`,
      medium: 'comics',
    };

    const chapterText = cleanText(card.find('.as-carte-info > span:not(.as-carte-temps)').first().text());
    const numbers = chapterText.match(/\d+(?:\.\d+)?/g);
    if (numbers) manga.chapters = parseFloat(numbers[numbers.length - 1]);

    results.push(manga);
  });
  return results;
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'latest', name: 'Latest' },
      { id: 'catalogue', name: 'Catalogue' },
    ];
  }

  async getSearchTags() {
    try {
      const html = await this.requestHTML(`${SITE_BASE}/catalogue/`);
      const $ = cheerio.load(html);
      const tags = [];
      const seen = new Set();
      $('input[name="genre[]"]').each((_, el) => {
        const id = ($(el).attr('value') || '').trim();
        if (!id || seen.has(id)) return;
        seen.add(id);
        const label = cleanText($(el).closest('label').find('span').first().text()) || id;
        tags.push({ id, label });
      });
      return tags;
    } catch (e) {
      console.error('Anime-Sama getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') {
      return { results: [] };
    }

    const query = ((request && request.title) || '').trim();
    const feed = (request && request.feed) || 'latest';
    const includedTags = (request && request.includedTags) || [];
    const page = (metadata && metadata.page) || 1;

    if (!query && feed === 'latest') {
      const html = await this.requestHTML(`${SITE_BASE}/`);
      const $ = cheerio.load(html);
      const results = parseLatestScanCards($);
      return { results, metadata: undefined };
    }

    const params = ['type%5B0%5D=Scans'];
    if (query) params.push(`search=${encodeURIComponent(query)}`);
    includedTags.forEach((t, i) => {
      if (t && t.id) params.push(`genre%5B${i}%5D=${encodeURIComponent(t.id)}`);
    });
    params.push(`page=${page}`);

    const url = `${SITE_BASE}/catalogue/?${params.join('&')}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const results = parseCatalogCards($);
    const hasNext = results.length > 0 && hasNextPage(html, page);

    return { results, metadata: hasNext ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/catalogue/${encodeURIComponent(mangaId)}/`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const title = cleanText($('h1#titreOeuvre, h1.oe-titre').first().text()) || mangaId;
    const image = ($('meta[property="og:image"]').first().attr('content') || '').trim();

    const status = mapStatus(fieldValue($, 'Statut'));
    const author = fieldValue($, ['Auteur', 'Auteurs']);

    const desc = cleanText($('#synopsisText').text());

    const tags = [];
    $('.oe-genres .genre-pill').each((_, el) => {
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

    return { mangaInfo };
  }

  async resolveScanInfo(mangaId) {
    const masterUrl = `${SITE_BASE}/catalogue/${encodeURIComponent(mangaId)}/`;
    const masterHtml = await this.requestHTML(masterUrl);
    const scriptText = masterHtml.replace(/\/\*[\s\S]*?\*\//g, '');
    const editionMatch = scriptText.match(/panneauScan\(\s*"([^"]*)"\s*,\s*"([^"]*)"\s*\)/);
    if (!editionMatch) {
      throw new Error(`Anime-Sama: no scan edition found for "${mangaId}"`);
    }
    const scanPath = editionMatch[2];

    const scanUrl = `${SITE_BASE}/catalogue/${encodeURIComponent(mangaId)}/${scanPath}/`;
    const scanHtml = await this.requestHTML(scanUrl);
    const titleMatch = scanHtml.match(/<h([1-6]) id="titreOeuvre"[^>]*>([\s\S]*?)<\/h\1>/);
    const nomOeuvre = titleMatch ? titleMatch[2] : '';
    if (!nomOeuvre) {
      throw new Error(`Anime-Sama: could not read titreOeuvre for "${mangaId}"`);
    }

    return { nomOeuvre };
  }

  async getChapters(mangaId) {
    const { nomOeuvre } = await this.resolveScanInfo(mangaId);
    const data = await this.requestJSON(
      `${SITE_BASE}/s2/scans/get_nb_chap_et_img.php?oeuvre=${encodeURIComponent(nomOeuvre)}`,
    );

    const numbers = Object.keys(data || {})
      .map((k) => parseInt(k, 10))
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => a - b);

    return numbers.map((n) => ({
      id: String(n),
      chapterId: String(n),
      name: `Chapitre ${n}`,
      number: n,
    }));
  }

  async getChapterDetails(mangaId, chapterId) {
    const { nomOeuvre } = await this.resolveScanInfo(mangaId);
    const data = await this.requestJSON(
      `${SITE_BASE}/s2/scans/get_nb_chap_et_img.php?oeuvre=${encodeURIComponent(nomOeuvre)}`,
    );

    const nbImages = data ? data[chapterId] : undefined;
    if (!nbImages) {
      throw new Error(`Anime-Sama: chapter "${chapterId}" not found for "${mangaId}"`);
    }

    const pages = [];
    for (let i = 1; i <= nbImages; i++) {
      pages.push(`${SITE_BASE}/s2/scans/${encodeURIComponent(nomOeuvre)}/${chapterId}/${i}.jpg`);
    }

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

  async requestJSON(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'application/json' },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status}`);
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
