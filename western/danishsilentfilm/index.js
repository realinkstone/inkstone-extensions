const SITE = 'https://www.stumfilm.dk';
const BASE = SITE + '/en/stumfilm';
const FILM = BASE + '/streaming/film/';
const PAGE_SIZE = 24;
const SEARCH_PAGE = 12;
const CACHE_MS = 10 * 60 * 1000;

const FEEDS = [
  { id: 'english', name: 'English Intertitles' },
  { id: 'recent', name: 'Recently Added', page: 'films/all-titles' },
  { id: 'feature', name: 'Feature Films', page: 'films/feature-films' },
  { id: 'short', name: 'Short Films', page: 'films/short-films' },
  { id: 'incomplete', name: 'Incomplete Films', page: 'films/incomplete-films' },
  { id: 'oldest', name: 'Oldest First', page: 'films/all-titles' },
  { id: 'newest', name: 'Newest First', page: 'films/all-titles' },
];

const BLANK_TITLES = {
  '13345': 'Jernmixturen',
  '20925': 'Mirakeltjeneren',
  '14217': 'The Mystery of the Crown Jewels',
  '42790': 'Nordisk Films Co. Animation Film',
  '10860': 'Mockery',
  '13518': 'La Sylphide',
  '13516': "The Tarantella from 'Napoli'",
  '13517': "The Gypsy Dance from 'Il Trovatore'",
  '13519': 'Orpheus and Eurydice',
  '33011': 'On special commission',
};

const ENGLISH_TEXT = new Set([
  '10860', '12660', '13296', '14220', '16039', '19430', '20365', '20460', '32661', '33991', 'afgrunden', 'atlantis', 'balletdanserinden', 'ballettens-datter', 'cirkusdjaevlen',
  'den-hvide-slavehandels-sidste-offer', 'den-sorte-drom', 'den-sorte-haette', 'den-sorte-kansler', 'der-var-engang', 'det-hemmelighedsfulde-x', 'dr-nicholson-og-den-blaa-diamant',
  'evangeliemandens-liv', 'flugten-fra-seraillet', 'fra-fyrste-til-knejpevaert', 'fra-piazza-del-popolo', 'haevnens-nat', 'himmelskibet', 'ildfluen', 'jokeren', 'kaerlighedsvalsen',
  'klovnen', 'lasse-mansson-fra-skaane', 'lille-dorrit', 'nattens-datter-iv', 'ned-med-vaabnene', 'nedbrudte-nerver', 'pat-corner', 'praesidenten', 'solskinsdalen', 'tyvepak',
  'under-mollevingen', 'ved-faengslets-port', 'vennerne-fra-officersskolen', 'verdens-undergang',
]);

const EROTIC_FILMS = new Set([
  '12924', '15852', '20140', '20512', '32881', 'afgrunden', 'de-dodes-o', 'de-guldgravere', 'den-farlige-alder-0', 'den-hvide-slavehandels-sidste-offer', 'det-berygtede-hus',
  'ekspeditricen', 'elskovsleg', 'erdgeist', 'expressens-mysterium', 'flugten-fra-seraillet', 'hendes-aere', 'katastrofen-i-dokken', 'mod-lyset', 'rivalinder', 'rovedderkoppen',
  'stakkels-karin',
]);

const MATURE_WORDS = /\b(erotic\w*|nude|nudity|naked|brothel\w*|prostitut\w*|white slave\w*|rape[ds]?|sexual\w*)\b/i;

function clean(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

function ageOf(key, genres, text) {
  if (EROTIC_FILMS.has(key)) return 16;
  if ((genres || []).some((g) => /erotic/i.test(g))) return 16;
  return MATURE_WORDS.test(String(text || '')) ? 16 : 0;
}

function keyOf(mangaId) {
  const key = String(mangaId || '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(key)) throw new Error('Danish Silent Film: unknown title id ' + mangaId);
  return key;
}

function jsonAt(text, at) {
  let depth = 0;
  let inString = false;
  for (let i = at; i < text.length; i++) {
    const c = text.charAt(i);
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return JSON.parse(text.slice(at, i + 1));
  }
  throw new Error('Danish Silent Film: the player page holds no readable configuration');
}

function minutesOf(text) {
  const m = /(\d+)\s*min/i.exec(String(text || ''));
  return m ? parseInt(m[1], 10) : 0;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager();
    this.pages = new Map();
    this.films = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async get(url, headers, attempts) {
    let response = null;
    for (let attempt = 0; attempt < (attempts || 2); attempt++) {
      try {
        response = await this.requests.schedule(
          App.createRequest({ url: attempt ? `${url}${url.indexOf('?') >= 0 ? '&' : '?'}r=${Date.now()}` : url, method: 'GET', headers: Object.assign({ Accept: 'text/html,application/xhtml+xml' }, headers || {}) })
        );
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        if (attempt + 1 >= (attempts || 2)) throw e;
        continue;
      }
      if (response.status < 500 && response.status !== 429) break;
    }
    return response;
  }

  async html(url, headers) {
    const response = await this.get(url, headers);
    if (response.status === 404) throw new Error('Danish Silent Film: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`Danish Silent Film: HTTP ${response.status}`);
    return String(response.data || '');
  }

  async cards(pagePath) {
    const hit = this.pages.get(pagePath);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.cards;
    const $ = cheerio.load(await this.html(`${BASE}/${pagePath}`));
    const cards = [];
    const seen = new Set();
    $('.grid__item[data-year]').each((_, el) => {
      const item = $(el);
      const href = String(item.find('a.stumfilm-card').first().attr('href') || '');
      const m = /\/streaming\/film\/([^/?#]+)/.exec(href);
      if (!m) return;
      const key = decodeURIComponent(m[1]);
      if (seen.has(key)) return;
      const title = clean(item.attr('data-title')) || clean(item.find('.stumfilm-card__title').first().text()) || BLANK_TITLES[key] || '';
      if (!title) return;
      seen.add(key);
      const year = clean(item.attr('data-year'));
      cards.push({
        key,
        title,
        year: /^\d{4}$/.test(year) ? year : '',
        minutes: minutesOf(item.find('.stumfilm-card__time').first().text()),
        text: clean(item.find('.stumfilm-card__more__wrapper__text').first().text()),
        image: String(item.find('img.picture__image').first().attr('src') || ''),
      });
    });
    if (!cards.length) throw new Error('Danish Silent Film: the list page holds no films');
    this.pages.set(pagePath, { at: Date.now(), cards });
    return cards;
  }

  card(c) {
    const bits = ['Silent film'];
    if (c.year) bits.push(c.year);
    if (c.minutes) bits.push(`${c.minutes} min`);
    if (ENGLISH_TEXT.has(c.key)) bits.push('English text');
    const out = { mangaId: c.key, title: c.title, image: c.image, summary: bits.join(', '), ageRating: ageOf(c.key, null, `${c.title} ${c.text}`), medium: 'anime' };
    if (c.year) out.year = c.year;
    return out;
  }

  slice(list, page) {
    const start = (page - 1) * PAGE_SIZE;
    const results = list.slice(start, start + PAGE_SIZE).map((c) => this.card(c));
    return { results, metadata: start + PAGE_SIZE < list.length ? { page: page + 1 } : undefined };
  }

  async getSearchTags() {
    if (this.genreTags) return this.genreTags;
    const $ = cheerio.load(await this.html(`${BASE}/films`));
    const tags = [];
    $('select[name="filters[Genres]"] option').each((_, el) => {
      const value = clean($(el).attr('value'));
      const label = clean($(el).text());
      if (value && value !== '_none' && label && !tags.some((t) => t.id === value)) tags.push({ id: value, label });
    });
    if (tags.length) this.genreTags = tags;
    return tags;
  }

  async byGenre(genres, title, page) {
    const params = [
      `query=${encodeURIComponent(title)}`,
      'additional%5Bgrouping%5D=stumfilm_film_en',
      'additional%5Ballow_empty_query%5D=true',
      `filters%5BGenres%5D=${encodeURIComponent(genres.join(','))}`,
    ];
    if (page > 1) params.push(`page=${page - 1}`);
    const $ = cheerio.load(await this.html(`${SITE}/en/search?${params.join('&')}`));
    const total = parseInt((/Films\s*\((\d+)\)/.exec($('.search__group h3').first().text()) || [])[1], 10) || 0;
    let known = new Map();
    try {
      known = new Map((await this.cards('films/all-titles')).map((c) => [c.key, c]));
    } catch (e) {
      console.error('Danish Silent Film: the all-titles page failed, using the search cards:', e && e.message);
    }
    const onlyErotic = genres.length > 0 && genres.every((g) => /erotic/i.test(g));
    const seen = new Set();
    const results = [];
    $('.search__result .list__item a.beside').each((_, el) => {
      const item = $(el);
      const m = /\/streaming\/film\/([^/?#]+)/.exec(String(item.attr('href') || ''));
      if (!m) return;
      const key = decodeURIComponent(m[1]);
      if (seen.has(key)) return;
      const title = clean(item.find('.beside__title').first().text());
      let c = known.get(key);
      if (!c) {
        if (!title) return;
        const year = /(\d{4})\s*$/.exec(clean(item.find('.beside__subtitle').first().text()));
        c = { key, title, year: year ? year[1] : '', minutes: 0, text: clean(item.find('.beside__text').first().text()), image: String(item.find('img.picture__image').first().attr('src') || '') };
      }
      seen.add(key);
      const out = this.card(c);
      if (onlyErotic) out.ageRating = Math.max(out.ageRating || 0, 16);
      results.push(out);
    });
    const more = results.length >= SEARCH_PAGE && page * SEARCH_PAGE < total;
    return { results, metadata: more ? { page: page + 1 } : undefined };
  }

  async getSearchResults(request, metadata) {
    const query = clean(request && request.title).toLowerCase();
    const feedId = (request && request.feed) || FEEDS[0].id;
    const page = Math.max(1, (metadata && metadata.page) || 1);
    const genres = ((request && request.includedTags) || []).map((tag) => tag && tag.id).filter(Boolean);
    if (genres.length) return this.byGenre(genres, clean(request && request.title), page);
    if (query) {
      const words = query.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      const all = await this.cards('films/all-titles');
      const scored = [];
      for (const c of all) {
        const title = c.title.toLowerCase();
        const rest = `${c.text} ${c.year}`.toLowerCase();
        let score = 0;
        let ok = true;
        for (const w of words) {
          if (title.indexOf(w) >= 0) score += 2;
          else if (rest.indexOf(w) >= 0) score += 1;
          else {
            ok = false;
            break;
          }
        }
        if (ok) scored.push({ c, score });
      }
      scored.sort((a, b) => b.score - a.score);
      return this.slice(scored.map((s) => s.c), page);
    }
    const feed = FEEDS.find((f) => f.id === feedId) || FEEDS[0];
    if (feed.id === 'english') {
      const all = await this.cards('films/all-titles');
      return this.slice(all.filter((c) => ENGLISH_TEXT.has(c.key)), page);
    }
    let list = await this.cards(feed.page);
    if (feed.id === 'oldest' || feed.id === 'newest') {
      const sign = feed.id === 'oldest' ? 1 : -1;
      list = list.slice().sort((a, b) => sign * ((parseInt(a.year, 10) || 9999) - (parseInt(b.year, 10) || 9999)) || a.title.localeCompare(b.title));
    }
    return this.slice(list, page);
  }

  async film(key) {
    const hit = this.films.get(key);
    if (hit && Date.now() - hit.at < 60000) return hit.value;
    const html = await this.html(FILM + encodeURIComponent(key));
    const $ = cheerio.load(html);
    const title = clean($('h1.header__hero__title').first().text());
    if (!title) throw new Error('Danish Silent Film: title not found');
    const hero = clean($('.header__hero__text').first().text());
    const m = /^(.*?),\s*(\d{4}),\s*(\d+)\s*min/i.exec(hero);
    const credits = {};
    $('.credits__item').each((_, el) => {
      const label = clean($(el).find('.credits__title').first().text());
      const names = [];
      $(el).find('.credits__list__item').each((__, li) => {
        const t = clean($(li).text());
        if (t) names.push(t);
      });
      if (label) credits[label] = names;
    });
    const summary = $('.text__summary').first();
    summary.find('br').replaceWith('\n');
    const plot = String(summary.text() || '').split('\n').map((l) => clean(l)).filter(Boolean).join('\n\n');
    const embed = (() => {
      const raw = $('[data-video]').first().attr('data-video');
      if (!raw) return '';
      try {
        const v = JSON.parse(raw);
        return /^https:\/\/player\.vimeo\.com\/video\/\d+/.test(String(v.embed || '')) ? String(v.embed) : '';
      } catch (e) {
        return '';
      }
    })();
    const art = /dfi-dam\.qonqord\.cloud\/preview\/([\w-]+)\//.exec(html);
    const value = {
      key,
      title,
      director: m ? clean(m[1]) : '',
      year: m ? m[2] : '',
      minutes: m ? parseInt(m[3], 10) : minutesOf(hero),
      plot,
      genres: credits.Genre || [],
      countries: credits['Production country'] || [],
      companies: credits['Production companies'] || [],
      cast: credits.Appearances || [],
      keywords: credits.Keywords || [],
      embed,
      image: art ? `https://dfi-dam.qonqord.cloud/preview/${art[1]}/previews/maxWidth_800_maxHeight_800.jpg/*/${art[1]}_micr.jpg?authcred=R3Vlc3Q6R3Vlc3Q=` : '',
    };
    this.films.set(key, { at: Date.now(), value });
    if (this.films.size > 30) this.films.delete(this.films.keys().next().value);
    return value;
  }

  async getMangaDetails(mangaId) {
    const key = keyOf(mangaId);
    const f = await this.film(key);
    const tags = f.genres.concat(f.countries).filter(Boolean);
    const info = {
      title: f.title,
      image: f.image,
      desc: f.plot || undefined,
      author: f.director && !/^unknown$/i.test(f.director) ? f.director : undefined,
      status: 'COMPLETED',
      completed: true,
      tags,
      webURL: FILM + encodeURIComponent(key),
      medium: 'anime',
      ageRating: ageOf(key, f.genres, `${f.plot} ${f.keywords.join(' ')}`),
    };
    if (f.year) info.year = f.year;
    if (f.cast.length) info.cast = f.cast.slice(0, 20).map((name) => ({ name }));
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const key = keyOf(mangaId);
    const f = await this.film(key);
    if (!f.embed) throw new Error('Danish Silent Film lists this film with no video');
    const row = { id: 'film', chapterId: 'film', name: f.minutes ? `Full film (${f.minutes} min)` : 'Full film', number: 1 };
    if (f.minutes >= 1) row.duration = f.minutes * 60;
    return [row];
  }

  async player(embed) {
    const response = await this.get(embed, { Referer: SITE + '/', Accept: 'text/html' });
    if (response.status === 403 || response.status === 404) throw new Error(`Danish Silent Film: Vimeo does not give this film out (HTTP ${response.status})`);
    if (response.status < 200 || response.status >= 300) throw new Error(`Danish Silent Film: Vimeo answered HTTP ${response.status}`);
    const text = String(response.data || '');
    const at = text.indexOf('window.playerConfig = ');
    if (at < 0) throw new Error('Danish Silent Film: the Vimeo player page holds no configuration');
    return jsonAt(text, text.indexOf('{', at));
  }

  async getVideos(mangaId, chapterId) {
    const key = keyOf(mangaId);
    const f = await this.film(key);
    if (!f.embed) throw new Error('Danish Silent Film lists this film with no video');
    const config = await this.player(f.embed);
    const hls = config && config.request && config.request.files && config.request.files.hls;
    const cdns = hls && hls.cdns && typeof hls.cdns === 'object' ? hls.cdns : {};
    const names = Object.keys(cdns);
    if (!names.length) throw new Error('Danish Silent Film: Vimeo gave no stream for this film');
    names.sort((a, b) => (a === hls.default_cdn ? -1 : 0) - (b === hls.default_cdn ? -1 : 0));
    const subtitles = [];
    for (const t of Array.isArray(config.request.text_tracks) ? config.request.text_tracks : []) {
      if (!t || !/^https?:\/\//.test(String(t.url || '')) || /ai_generated/i.test(String(t.provenance || '')) || /autogen/i.test(String(t.lang || ''))) continue;
      subtitles.push({ url: String(t.url), label: clean(t.label) || String(t.lang || 'Subtitles'), language: String(t.lang || '').split('-')[0] || 'en' });
    }
    const videos = [];
    for (const name of names.slice(0, 2)) {
      const url = String((cdns[name] && (cdns[name].url || cdns[name].avc_url)) || '');
      if (!/^https:\/\/.+\.m3u8/.test(url)) continue;
      const video = { url, quality: 'Auto', server: /^akfire/.test(name) ? 'Vimeo Akamai' : /fastly/.test(name) ? 'Vimeo Fastly' : 'Vimeo' };
      if (subtitles.length) video.subtitles = subtitles;
      videos.push(video);
    }
    if (!videos.length) throw new Error('Danish Silent Film: Vimeo gave no playlist for this film');
    return videos;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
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
