const SITE = 'https://www.megacartoons.net';
const MIRROR = 'ww.funniermoments.net';
const UPLOADS = SITE + '/wp-content/uploads/';

const FEEDS = [
  { id: 'series', name: 'All Series' },
  { id: 'recent', name: 'Recently Updated' },
];

const SERIES = [
  ['baby-looney-tunes', "Baby Looney Tunes", 'Baby-Looney-Tunes-Firehouse-Frolics-520x293.jpg'],
  ['batman-beyond', "Batman Beyond", 'Rbirth-Part-1.jpg'],
  ['batman-the-animated-series', "Batman: The Animated Series", 'Batman-The-Animated-Series-On-Leather-Wings-520x293.jpg'],
  ['batman-the-brave-and-the-bold', "Batman: The Brave and the Bold", 'Batman-The-Brave-and-the-Bold-The-Rise-Of-The-Blue-Beetle-520x293.jpg'],
  ['be-cool-scooby-doo', "Be Cool, Scooby-Doo!", 'Be-Cool-Scooby-Doo-The-Curse-of-Half-Beards-Booty-520x293.jpg'],
  ['ben-10', "Ben 10", 'And-Then-There-Was-Ben.jpg'],
  ['ben-10-alien-force', "Ben 10: Alien Force", 'Ben-10-Returns-Part-1Part-2.jpg'],
  ['ben-10-ultimate-alien', "Ben 10: Ultimate Alien", 'Fame.jpg'],
  ['courage-the-cowardly-dog', "Courage the Cowardly Dog", 'Cajun-Granny-Stew.jpg'],
  ['cow-and-chicken', "Cow and Chicken", 'Cow-And-Chicken-The-Girls-Bathroom.jpg'],
  ['dexters-laboratory', "Dexter's Laboratory", 'Dexters-Assistant.jpg'],
  ['duck-dodgers', "Duck Dodgers", 'Duck-Dodgers-In-Space-No-One-Can-Hear-You-Rock-520x293.jpg'],
  ['fosters-home-for-imaginary-friends', "Foster's Home for Imaginary Friends", 'Dinner-Is-Swerved.jpg'],
  ['i-am-weasel', "I Am Weasel", 'This-Bridge-Not-Weasel-Bridge.jpg'],
  ['johnny-bravo', "Johnny Bravo", 'Bungled-in-the-Jungle-1.jpg'],
  ['samurai-jack', "Samurai Jack", 'Samurai-Jack-Episode-I-The-Beginning.jpg'],
  ['scooby-doo-where-are-you', "Scooby Doo, Where Are You!", 'Scooby-Doo-Where-are-You-Dont-Fool-with-a-Phantom-520x293.jpg'],
  ['scooby-doo-mystery-incorporated', "Scooby-Doo! Mystery Incorporated", 'The-Creeping-Creatures.jpg'],
  ['spider-man-the-animated-series', "Spider-Man: The Animated Series", 'Spider-Man-The-Animated-Series-Farewell-Spider-Man-520x293.jpg'],
  ['spongebob-squarepants', "SpongeBob SquarePants", 'Home-Sweet-Pineapple.jpg'],
  ['superman-the-animated-series', "Superman: The Animated Series", 'Superman-The-Animated-Series-Legacy-Part-2-520x293.jpg'],
  ['teen-titans', "Teen Titans", 'Teen-Titans-Things-Change-520x293.jpg'],
  ['the-avengers-earths-mightiest-heroes', "The Avengers: Earth's Mightiest Heroes", 'Iron-Man-Is-Born.jpg'],
  ['the-batman', "The Batman", 'The-Batman-Lost-Heroes-Part-2-520x293.jpg'],
  ['the-looney-tunes-show', "The Looney Tunes Show", 'The-Looney-Tunes-Show-Super-Rabbit-520x293.jpg'],
  ['the-new-batman-adventures', "The New Batman Adventures", 'The-New-Batman-Adventures-Holiday-Knights-520x293.jpg'],
  ['the-powerpuff-girls', "The Powerpuff Girls", 'Insect-Inside.jpg'],
  ['the-spectacular-spider-man', "The Spectacular Spider-Man", 'Survival-Of-The-Fittest.jpg'],
  ['the-tom-and-jerry-show', "The Tom and Jerry Show", 'The-Tom-and-Jerry-Show-Say-Cheese-520x293.jpg'],
  ['tom-and-jerry-tales', "Tom and Jerry Tales", 'Tom-and-Jerry-Tales-Game-of-Mouse-Cat-520x293.jpg'],
];

function clean(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

function slugOf(mangaId) {
  const slug = String(mangaId || '').trim();
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Error('MegaCartoons: unknown title id ' + mangaId);
  return slug;
}

function simple(text) {
  return String(text || '').toLowerCase().replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 6 } });
    this.pages = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async html(url) {
    const hit = this.pages.get(url);
    if (hit && Date.now() - hit.at < 300000) return hit.html;
    let response = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html' } }));
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        if (attempt) throw e;
        continue;
      }
      if (response.status < 500 && response.status !== 429) break;
    }
    if (response.status === 404) throw new Error('MegaCartoons: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`MegaCartoons: HTTP ${response.status}`);
    const html = String(response.data || '');
    this.pages.set(url, { at: Date.now(), html });
    if (this.pages.size > 30) this.pages.delete(this.pages.keys().next().value);
    return html;
  }

  cards(html) {
    const $ = cheerio.load(html);
    const out = [];
    $('div.video-item[id^="post-"]').each((_, el) => {
      const item = $(el);
      const id = parseInt(String(item.attr('id') || '').replace('post-', ''), 10);
      const link = item.find('a[href^="http"]').first();
      const m = /\.net\/([a-z0-9-]+)\/?$/.exec(String(link.attr('href') || ''));
      if (!id || !m) return;
      const title = clean(item.find('h3').first().text()) || clean(link.attr('title'));
      const series = /video-series-([a-z0-9-]+)/.exec(String(item.attr('class') || ''));
      out.push({ id, slug: m[1], title, image: String(item.find('img').first().attr('src') || ''), series: series ? series[1] : '' });
    });
    return out;
  }

  card(slug, name, image) {
    return { mangaId: slug, title: name, image, summary: 'Cartoon series', ageRating: 0, medium: 'anime' };
  }

  known(slug) {
    const row = SERIES.find((s) => s[0] === slug);
    return row ? this.card(row[0], row[1], UPLOADS + row[2]) : null;
  }

  async getSearchResults(request, metadata) {
    const query = simple(request && request.title);
    if (query) {
      const words = query.split(' ');
      const seen = new Set();
      const results = [];
      for (const row of SERIES) {
        const name = simple(row[1]);
        if (words.every((w) => name.indexOf(w) >= 0)) {
          seen.add(row[0]);
          results.push(this.known(row[0]));
        }
      }
      const html = await this.html(`${SITE}/?s=${encodeURIComponent(clean(request.title))}`);
      for (const c of this.cards(html)) {
        if (!c.series || seen.has(c.series) || !this.known(c.series)) continue;
        seen.add(c.series);
        results.push(this.known(c.series));
      }
      return { results };
    }
    if (request && request.feed === 'recent') {
      const seen = new Set();
      const results = [];
      const lists = await Promise.all([SITE + '/', `${SITE}/page/2/`, `${SITE}/page/3/`].map((u) => this.html(u)));
      for (const html of lists) {
        for (const c of this.cards(html)) {
          if (!c.series || seen.has(c.series)) continue;
          seen.add(c.series);
          results.push(this.known(c.series) || this.card(c.series, c.series.replace(/-/g, ' '), c.image));
        }
      }
      return { results };
    }
    const results = SERIES.map((row) => this.known(row[0]));
    try {
      const $ = cheerio.load(await this.html(SITE + '/'));
      const seen = new Set(SERIES.map((s) => s[0]));
      const added = [];
      $('a[href*="/video-serie/"]').each((_, el) => {
        const m = /\/video-serie\/([a-z0-9-]+)\/?$/.exec(String($(el).attr('href') || ''));
        const name = clean($(el).text());
        if (m && name && !seen.has(m[1])) {
          seen.add(m[1]);
          added.push([m[1], name]);
        }
      });
      for (const [slug, name] of added.slice(0, 6)) {
        const first = this.cards(await this.html(`${SITE}/video-serie/${slug}/`))[0];
        results.push(this.card(slug, name, first ? first.image : ''));
      }
    } catch (e) {
      console.error('MegaCartoons: the menu failed:', e && e.message);
    }
    return { results };
  }

  async episodes(slug) {
    const first = await this.html(`${SITE}/video-serie/${slug}/`);
    const m = /"maxPages":"(\d+)"/.exec(first);
    const pages = Math.min(40, m ? parseInt(m[1], 10) : 1);
    const urls = [];
    for (let p = 2; p <= pages; p++) urls.push(`${SITE}/video-serie/${slug}/page/${p}/`);
    const rest = await Promise.all(urls.map((u) => this.html(u)));
    const seen = new Set();
    const all = [];
    for (const html of [first].concat(rest)) {
      for (const c of this.cards(html)) {
        if (c.series !== slug || seen.has(c.slug)) continue;
        seen.add(c.slug);
        all.push(c);
      }
    }
    if (!all.length) throw new Error('MegaCartoons: this series has no episodes');
    return all.sort((a, b) => a.id - b.id);
  }

  async getMangaDetails(mangaId) {
    const slug = slugOf(mangaId);
    const row = SERIES.find((s) => s[0] === slug);
    const first = await this.html(`${SITE}/video-serie/${slug}/`);
    const cards = this.cards(first);
    const name = row ? row[1] : slug.replace(/-/g, ' ');
    return {
      mangaInfo: {
        title: name,
        image: row ? UPLOADS + row[2] : (cards[0] && cards[0].image) || '',
        desc: `${name}, episode by episode.`,
        status: 'COMPLETED',
        completed: true,
        tags: ['Cartoon'],
        webURL: `${SITE}/video-serie/${slug}/`,
        medium: 'anime',
        ageRating: 0,
      },
    };
  }

  async getChapters(mangaId) {
    const slug = slugOf(mangaId);
    const all = await this.episodes(slug);
    return all
      .map((c, i) => ({ id: c.slug, chapterId: c.slug, name: c.title || `Episode ${i + 1}`, number: i + 1, thumbnail: c.image || undefined }))
      .reverse();
  }

  async getVideos(mangaId, chapterId) {
    const episode = slugOf(chapterId);
    const html = await this.html(`${SITE}/${episode}/`);
    const m = /https:\/\/ww\.megacartoons\.net\/[^"'<>\s]+\.mp4/.exec(html);
    if (!m) throw new Error('MegaCartoons: this episode has no video file');
    return [
      { url: m[0], type: 'mp4', quality: 'Auto', server: 'MegaCartoons' },
      { url: m[0].replace('ww.megacartoons.net', MIRROR), type: 'mp4', quality: 'Auto', server: 'FunnierMoments' },
    ];
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      hosts: ['www.megacartoons.net'],
      match: (u) => /-\d{2,4}x\d{2,4}\.(jpe?g|png|webp)(\?.*)?$/i.test(u),
      high: (u) => u.replace(/-\d{2,4}x\d{2,4}(\.(jpe?g|png|webp))(\?.*)?$/i, '$1$3'),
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
