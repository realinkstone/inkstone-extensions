const SITE = 'https://archive.org';
const SEARCH = SITE + '/advancedsearch.php';
const META = SITE + '/metadata/';
const PAGE_SIZE = 24;
const MAX_PAGE = 416;

const CURATED = 'feature_films OR silent_films OR Film_Noir OR SciFi_Horror OR film_scifi OR Comedy_Films OR short_films OR cliffhangers';

const NOT_ENGLISH_QUERY =
  'NOT language:(spa OR spanish OR ger OR german OR tur OR turkish OR jpn OR japanese OR fre OR french OR ita OR italian OR pol OR polish OR chi OR chinese OR hindi OR hin OR hun OR rus OR russian OR dut OR dutch OR kor OR korean OR gre OR greek OR por OR portuguese OR per OR persian OR arm OR cat OR swe OR swedish OR tha OR geo OR fin OR finnish OR ind OR heb OR ara OR arabic OR cze OR dan OR nor OR rum OR ukr OR bul OR srp OR hrv OR vie OR tam OR tel OR ben OR urd OR mal OR lat OR yid OR fil OR tgl)';

const EXPLICIT_QUERY =
  'NOT subject:(porn OR pornography OR pornographic OR xxx OR hardcore OR softcore OR erotica OR erotic OR erotism OR nsfw OR "adult film" OR "adults only" OR fetish OR bdsm OR femdom OR giantess OR macrophilia OR hentai OR "stag film" OR stag OR stripper OR strippers OR striptease OR sexploitation OR sexploition OR sexploit* OR nudist OR naturist OR nudie OR nudies OR nudity OR nude OR "peep show" OR peepshow OR orgy OR "blue movie" OR "blue movies" OR sexy) AND NOT title:(porn OR xxx OR sex OR sexy OR sexual OR nude OR erotic OR hardcore OR fetish OR hentai OR nudist OR nudity OR stripper OR strippers OR striptease OR nudie OR orgy OR naturist OR "peep show" OR "gang bang" OR gangbang OR bukkake OR blowjob OR cumshot OR milf OR handjob)';

const PLAYABLE_QUERY = 'format:("MPEG4" OR "h.264" OR "h.264 IA" OR "512Kb MPEG4") AND NOT access-restricted-item:true';

const FEEDS = [
  { id: 'popular', name: 'Popular Films', collections: CURATED, sort: 'downloads desc' },
  { id: 'feature', name: 'Feature Films', collections: 'feature_films', sort: 'downloads desc' },
  { id: 'silent', name: 'Silent Films', collections: 'silent_films', sort: 'downloads desc' },
  { id: 'noir', name: 'Film Noir', collections: 'Film_Noir', sort: 'downloads desc' },
  { id: 'scifi', name: 'Sci-Fi and Horror', collections: 'SciFi_Horror OR film_scifi', sort: 'downloads desc' },
  { id: 'comedy', name: 'Comedy Films', collections: 'Comedy_Films', sort: 'downloads desc' },
  { id: 'shorts', name: 'Short Films', collections: 'short_films', sort: 'downloads desc' },
  { id: 'serials', name: 'Cliffhanger Serials', collections: 'cliffhangers', sort: 'downloads desc' },
  {
    id: 'publicdomain',
    name: 'Public Domain',
    collections: CURATED,
    sort: 'downloads desc',
    extra: 'licenseurl:(*publicdomain* OR *zero*)',
  },
];

const GENRES = {
  comedy: ['Comedy', 'subject:(comedy OR comedies OR slapstick OR farce)'],
  drama: ['Drama', 'subject:(drama OR melodrama)'],
  horror: ['Horror', 'subject:(horror OR "monster movie" OR zombies OR vampire OR haunted)'],
  scifi: ['Sci-Fi', 'subject:("science fiction" OR sci-fi OR scifi OR robot OR aliens OR "outer space")'],
  western: ['Western', 'subject:(western OR cowboy OR cowboys OR "wild west")'],
  crime: ['Crime', 'subject:(crime OR gangster OR "film noir" OR detective OR mystery)'],
  war: ['War', 'subject:(war OR "world war" OR wwii OR military OR propaganda)'],
  romance: ['Romance', 'subject:(romance OR "love story" OR romantic)'],
  adventure: ['Adventure', 'subject:(adventure OR jungle OR pirates OR serial)'],
  musical: ['Musical', 'subject:(musical OR music OR songs OR "big band")'],
  animation: ['Animation', 'subject:(animation OR animated OR cartoon OR cartoons)'],
  documentary: ['Documentary', 'subject:(documentary OR newsreel OR "educational film")'],
  family: ['Family', 'subject:(family OR children OR kids OR "fairy tale")'],
  thriller: ['Thriller', 'subject:(thriller OR suspense OR spy)'],
};

const CORE_WORDS = /\b(porn\w*|xxx|hardcore|softcore|erotica|erotic\w*|nsfw|adults?[- ]only|adult films?|blue movies?|stag films?|sexploit\w*|nudist\w*|naturist\w*|nudie\w*|fetish\w*|bdsm|femdom|hentai|orgy|incest|giantess|macrophilia|gang ?bang\w*|bukkake|blowjob\w*|cumshot\w*|milf|handjob\w*|anal sex|oral sex|dildo\w*|masturbat\w*)\b/i;
const NUDITY_WORDS = /\b(nude|nudity|strippers?|striptease|peep ?show)\b/i;
const MILD_HEAD_WORDS = /\b(sex|sexy|sexual\w*|naked|topless|burlesque|lingerie|prostitut\w*|brothel|rape[ds]?|seduc\w*|exploitation|grindhouse|bikini(?! atoll)|gore|gory|splatter|slasher|torture|molest\w*|pedophil\w*|concentration camps?|holocaust|genocide|atrocit\w*|massacre|serial killers?|giallo|video nasty|cannibal\w*|necrophil\w*|snuff|sadis\w*|masochis\w*|mutilat\w*|decapitat\w*)\b/i;
const MILD_BODY_WORDS = /\b(sexual\w*|topless|prostitut\w*|brothel|rape[ds]?|torture|gore|gory|splatter|slasher|molest\w*|pedophil\w*|concentration camps?|genocide|atrocit\w*|serial killers?|giallo|video nasty|cannibal\w*|necrophil\w*|snuff|sadis\w*|masochis\w*|mutilat\w*|decapitat\w*)\b/i;

function clean(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

function first(value) {
  return Array.isArray(value) ? first(value[0]) : clean(value);
}

function listOf(value, split) {
  const out = [];
  for (const v of Array.isArray(value) ? value : [value]) {
    const text = clean(v);
    if (!text) continue;
    for (const part of split ? text.split(/\s*;\s*/) : [text]) if (clean(part)) out.push(clean(part));
  }
  return out;
}

function plain(html) {
  const raw = Array.isArray(html) ? html.join('\n\n') : String(html == null ? '' : html);
  if (!raw) return '';
  const $ = cheerio.load(`<div>${raw.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h\d)>/gi, '\n\n')}</div>`);
  return $('div')
    .first()
    .text()
    .split('\n')
    .map((l) => clean(l))
    .filter(Boolean)
    .join('\n\n');
}

function declaredAge(text) {
  const m = /age rating\s*:\s*([A-Za-z0-9+-]+)/i.exec(String(text || ''));
  if (!m) return undefined;
  const code = m[1].toUpperCase();
  if (/^(R\+|NC-?17|X|XXX|18\+?|ADULT|AO)$/.test(code)) return 18;
  if (/^(R|M|MA|MA15\+?|TV-?MA|16\+?|17\+?|15\+?)$/.test(code)) return 16;
  return 0;
}

function ageOf(title, subjects, description) {
  const bare = !clean(description) && !(subjects && subjects.length);
  if (bare) return undefined;
  const head = `${title || ''} ${(subjects || []).join(' ; ')}`;
  const body = String(description || '').slice(0, 1500);
  let age = 0;
  if (CORE_WORDS.test(head) || NUDITY_WORDS.test(head) || CORE_WORDS.test(body)) age = 18;
  else if (MILD_HEAD_WORDS.test(head) || MILD_BODY_WORDS.test(body) || NUDITY_WORDS.test(body)) age = 16;
  const said = declaredAge(body);
  return said !== undefined && said > age ? said : age;
}

function yearOf(value) {
  const m = /(\d{4})/.exec(first(value));
  return m && Number(m[1]) >= 1850 && Number(m[1]) <= 2100 ? m[1] : '';
}

function runtimeOf(value) {
  const t = first(value);
  let m = /^(\d+):(\d{2}):(\d{2})/.exec(t);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = /^(\d+)\s*(?:min|minutes|m)\b/i.exec(t);
  if (m) return Number(m[1]);
  m = /^(\d{1,3}):(\d{2})$/.exec(t);
  return m && Number(m[1]) > 0 ? Number(m[1]) : 0;
}

function lengthText(minutes) {
  if (!(minutes > 0)) return '';
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes} min`;
}

function encodePath(name) {
  return String(name).split('/').map(encodeURIComponent).join('/');
}

function idOf(mangaId) {
  const id = String(mangaId || '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) throw new Error('Internet Archive: unknown item id ' + mangaId);
  return id;
}

const FORMAT_RANK = { 'h.264': 1, 'h.264 IA': 2, 'h.264 HD': 2, MPEG4: 3, '512Kb MPEG4': 4 };

function stemOf(name) {
  return String(name).replace(/(\.ia|_512kb)?\.(mp4|m4v)$/i, '');
}

function groupsOf(files) {
  const map = new Map();
  for (const f of Array.isArray(files) ? files : []) {
    if (!f || typeof f.name !== 'string' || !/\.(mp4|m4v)$/i.test(f.name) || FORMAT_RANK[f.format] === undefined) continue;
    if (/^__ia_|\.thumbs\//.test(f.name)) continue;
    const stem = stemOf(f.name);
    if (!map.has(stem)) map.set(stem, []);
    map.get(stem).push(f);
  }
  const groups = [];
  for (const [stem, list] of map) {
    list.sort((a, b) => FORMAT_RANK[a.format] - FORMAT_RANK[b.format]);
    groups.push({ stem, files: list });
  }
  const key = (s) => s.replace(/\d+/g, (d) => d.padStart(8, '0')).toLowerCase();
  groups.sort((a, b) => (key(a.stem) < key(b.stem) ? -1 : key(a.stem) > key(b.stem) ? 1 : 0));
  return groups;
}

const CAPTION_LANGUAGES = [
  ['en', 'English', 'eng'], ['es', 'Spanish', 'spa', 'esp', 'espanol', 'castellano'], ['fr', 'French', 'fra', 'fre', 'francais'], ['de', 'German', 'deu', 'ger', 'deutsch'],
  ['it', 'Italian', 'ita', 'italiano'], ['pt', 'Portuguese', 'por', 'portugues'], ['ru', 'Russian', 'rus'], ['nl', 'Dutch', 'nld', 'dut'], ['sv', 'Swedish', 'swe'],
  ['ja', 'Japanese', 'jpn'], ['zh', 'Chinese', 'zho', 'chi'], ['ar', 'Arabic', 'ara'], ['hi', 'Hindi', 'hin'], ['ko', 'Korean', 'kor'], ['tr', 'Turkish', 'tur'],
  ['pl', 'Polish', 'pol'], ['da', 'Danish', 'dan'], ['no', 'Norwegian', 'nor'], ['fi', 'Finnish', 'fin'], ['el', 'Greek', 'ell', 'gre'], ['he', 'Hebrew', 'heb'],
  ['cs', 'Czech', 'ces', 'cze'], ['hu', 'Hungarian', 'hun'], ['ro', 'Romanian', 'ron', 'rum'], ['id', 'Indonesian', 'ind'], ['th', 'Thai', 'tha'], ['vi', 'Vietnamese', 'vie'],
  ['uk', 'Ukrainian', 'ukr'], ['bg', 'Bulgarian', 'bul'], ['hr', 'Croatian', 'hrv'], ['sr', 'Serbian', 'srp'], ['fa', 'Persian', 'fas', 'per'], ['bn', 'Bengali', 'ben'],
  ['ta', 'Tamil', 'tam'], ['te', 'Telugu', 'tel'], ['ur', 'Urdu', 'urd'],
];
const CAPTION_FLAGS = ['sdh', 'cc', 'forced', 'full', 'subs', 'sub', 'subtitles', 'captions', 'hans', 'hant'];

function captionLanguage(word) {
  const w = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return null;
  for (const row of CAPTION_LANGUAGES) {
    if (w === row[0] || w === row[1].toLowerCase() || row.indexOf(w, 2) >= 0) return [row[0], row[1]];
  }
  return null;
}

function captionLanguageOf(fileName, itemLanguages) {
  const words = String(fileName || '').replace(/\.(srt|vtt)$/i, '').split(/[^A-Za-z]+/).filter(Boolean);
  let at = words.length - 1;
  while (at > 0 && CAPTION_FLAGS.indexOf(words[at].toLowerCase()) >= 0) at -= 1;
  let named = words.length ? captionLanguage(words[at]) : null;
  if (!named && at > 0 && words[at].length === 2) named = captionLanguage(words[at - 1]);
  if (named) return named;
  const own = Array.isArray(itemLanguages) && itemLanguages.length === 1 ? captionLanguage(itemLanguages[0]) : null;
  return own && own[0] === 'en' ? own : null;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager();
    this.items = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return Object.keys(GENRES).map((id) => ({ id, label: GENRES[id][0] }));
  }

  async get(url) {
    let response = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const target = attempt ? `${url}${url.indexOf('?') >= 0 ? '&' : '?'}r=${Date.now()}` : url;
      try {
        response = await this.requests.schedule(App.createRequest({ url: target, method: 'GET', headers: { Accept: 'application/json' } }));
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        if (attempt === 1) throw e;
        continue;
      }
      if (response.status !== 429 && (response.status < 500 || response.status > 504 || response.status === 507)) break;
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    return response;
  }

  async json(url) {
    const response = await this.get(url);
    if (response.status === 404) throw new Error('Internet Archive: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`Internet Archive: HTTP ${response.status}`);
    try {
      return typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
    } catch (e) {
      throw new Error('Internet Archive answered something that is not JSON');
    }
  }

  async page(q, sort, page) {
    if (page > MAX_PAGE) return { docs: [], more: false };
    const fields = ['identifier', 'title', 'year', 'date', 'runtime', 'subject', 'description', 'creator', 'downloads'];
    const url =
      `${SEARCH}?q=${encodeURIComponent(q)}&${fields.map((f) => `fl%5B%5D=${f}`).join('&')}&sort%5B%5D=${encodeURIComponent(sort)}&rows=${PAGE_SIZE}&page=${page}&output=json`;
    const response = await this.get(url);
    if (response.status === 507) return { docs: [], more: false };
    if (response.status < 200 || response.status >= 300) throw new Error(`Internet Archive: HTTP ${response.status}`);
    let data;
    try {
      data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
    } catch (e) {
      throw new Error('Internet Archive answered something that is not JSON');
    }
    const found = data && data.response ? data.response : {};
    const docs = Array.isArray(found.docs) ? found.docs : [];
    return { docs, more: docs.length > 0 && page * PAGE_SIZE < Math.min(Number(found.numFound) || 0, PAGE_SIZE * MAX_PAGE) };
  }

  card(doc) {
    const id = first(doc.identifier);
    const title = first(doc.title);
    if (!id || !title || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) return null;
    const subjects = listOf(doc.subject, true);
    const age = ageOf(title, subjects, plain(doc.description));
    if (age === undefined) return null;
    const year = yearOf(doc.year) || yearOf(doc.date);
    const length = lengthText(runtimeOf(doc.runtime));
    const out = { mangaId: id, title, image: `${SITE}/services/img/${encodeURIComponent(id)}`, ageRating: age, medium: 'anime' };
    const bits = [year, length].filter(Boolean);
    if (bits.length) out.summary = bits.join(', ');
    if (year) out.year = year;
    const author = listOf(doc.creator, false).join(', ');
    if (author) out.author = author;
    if (subjects.length) out.tags = subjects.slice(0, 6);
    return out;
  }

  async fill(q, sort, page) {
    const results = [];
    const seen = new Set();
    let more = true;
    for (let fetched = 0; more && results.length < 10 && fetched < 3; fetched++) {
      let batch;
      try {
        batch = await this.page(q, sort, page);
      } catch (e) {
        if (results.length) break;
        throw e;
      }
      for (const doc of batch.docs) {
        const card = this.card(doc);
        if (card && !seen.has(card.mangaId)) {
          seen.add(card.mangaId);
          results.push(card);
        }
      }
      more = batch.more;
      if (more) page += 1;
    }
    return { results, metadata: more ? { page } : undefined };
  }

  async getSearchResults(request, metadata) {
    const query = clean(request && request.title);
    const page = Math.max(1, (metadata && metadata.page) || 1);
    const feed = FEEDS.find((f) => f.id === ((request && request.feed) || FEEDS[0].id)) || FEEDS[0];
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const genre = included.length ? GENRES[String(included[0].id || included[0])] : null;
    const parts = ['mediatype:movies', `collection:(${feed.collections})`, NOT_ENGLISH_QUERY, EXPLICIT_QUERY, PLAYABLE_QUERY];
    if (feed.extra) parts.push(feed.extra);
    if (genre) parts.push(genre[1]);
    let sort = feed.sort;
    if (query) {
      const words = query
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean)
        .slice(0, 8);
      if (!words.length) return { results: [], metadata: undefined };
      const all = words.join(' AND ');
      parts.push(`(title:(${all}) OR creator:(${all}) OR subject:(${all}))`);
      sort = 'downloads desc';
    }
    return this.fill(parts.join(' AND '), sort, page);
  }

  async item(id) {
    const hit = this.items.get(id);
    if (hit && Date.now() - hit.at < 60000) return hit.value;
    const value = await this.json(META + encodeURIComponent(id));
    if (!value || !value.metadata || value.is_dark) throw new Error('Internet Archive: this item is not available (removed or dark)');
    if (first(value.metadata.mediatype) !== 'movies') throw new Error('Internet Archive: this item is not a film');
    if (/^true$/i.test(first(value.metadata['access-restricted-item']))) throw new Error('Internet Archive: this film can only be borrowed on archive.org');
    this.items.set(id, { at: Date.now(), value });
    if (this.items.size > 20) this.items.delete(this.items.keys().next().value);
    return value;
  }

  async getMangaDetails(mangaId) {
    const id = idOf(mangaId);
    const { metadata: m } = await this.item(id);
    const title = first(m.title);
    if (!title) throw new Error('Internet Archive: title not found');
    const subjects = listOf(m.subject, true);
    const desc = plain(m.description);
    const age = ageOf(title, subjects, desc);
    const license = first(m.licenseurl);
    const publicDomain = /publicdomain|\/zero\//i.test(license);
    const tags = subjects.slice(0, 14);
    if (publicDomain) tags.push('Public Domain');
    const makers = listOf(m.director, false).concat(listOf(m.creator, false)).filter((v, i, a) => a.indexOf(v) === i);
    const info = {
      title,
      image: `${SITE}/services/img/${encodeURIComponent(id)}`,
      desc: desc ? desc.slice(0, 3000) : undefined,
      author: makers.length ? makers.slice(0, 3).join(', ') : undefined,
      status: 'COMPLETED',
      completed: true,
      tags,
      webURL: `${SITE}/details/${encodeURIComponent(id)}`,
      medium: 'anime',
      ageRating: age === undefined ? 16 : age,
    };
    const year = yearOf(m.year) || yearOf(m.date);
    if (year) info.year = year;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const id = idOf(mangaId);
    const { files } = await this.item(id);
    const groups = groupsOf(files);
    if (!groups.length) throw new Error('Internet Archive has no video file the Apple player can play for this item (only Ogg, Matroska or MPEG-2 files)');
    const rows = groups.map((g, at) => {
      const best = g.files[0];
      const seconds = Math.round(Number(best.length));
      const row = {
        id: g.stem,
        chapterId: g.stem,
        name: groups.length === 1 ? 'Full movie' : clean(best.title) || clean(g.stem.replace(/[_]+/g, ' ')) || `Part ${at + 1}`,
        number: at + 1,
      };
      if (seconds >= 1 && seconds < 86400) row.duration = seconds;
      return row;
    });
    rows.reverse();
    return rows;
  }

  async getVideos(mangaId, chapterId) {
    const id = idOf(mangaId);
    const { metadata, files } = await this.item(id);
    const groups = groupsOf(files);
    const group = groups.find((g) => g.stem === chapterId) || (groups.length === 1 ? groups[0] : null);
    if (!group) throw new Error('Internet Archive: this part is no longer in the item');
    const base = `${SITE}/download/${encodeURIComponent(id)}/`;
    const subtitles = [];
    for (const f of Array.isArray(files) ? files : []) {
      if (!f || typeof f.name !== 'string' || !/\.(srt|vtt)$/i.test(f.name)) continue;
      if (/\.asr\.(srt|vtt)$/i.test(f.name)) continue;
      const sameStem = f.name.indexOf(group.stem + '.') === 0 || f.name.indexOf(group.stem + '_') === 0;
      if (!sameStem && groups.length > 1) continue;
      const named = captionLanguageOf(f.name, listOf(metadata && metadata.language, true));
      const track = { url: base + encodePath(f.name), label: named ? named[1] : 'Subtitles', format: /\.vtt$/i.test(f.name) ? 'vtt' : 'srt' };
      if (named) track.language = named[0];
      subtitles.push(track);
    }
    const counts = {};
    for (const t of subtitles) counts[t.label] = (counts[t.label] || 0) + 1;
    const seenLabels = {};
    for (const t of subtitles) {
      seenLabels[t.label] = (seenLabels[t.label] || 0) + 1;
      if (counts[t.label] > 1 && seenLabels[t.label] > 1) t.label = `${t.label} ${seenLabels[t.label]}`;
    }
    const tracks = subtitles.slice(0, 6);
    const videos = [];
    const seen = new Set();
    for (const f of group.files) {
      const height = parseInt(f.height, 10);
      const label = height > 0 ? `${height}p` : 'Auto';
      if (seen.has(label)) continue;
      seen.add(label);
      const video = { url: base + encodePath(f.name), quality: label, server: 'Archive', type: 'mp4' };
      if (tracks.length) video.subtitles = tracks;
      videos.push(video);
    }
    if (!videos.length) throw new Error('Internet Archive: no playable video in this part');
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
