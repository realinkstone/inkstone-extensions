const SITE = 'https://traduccionesisekai.blogspot.com';

const NOVELS = [
  { mangaId: 'rezero-kara-hajimeru-isekai-seikatsu', title: 'Re:Zero Kara Hajimeru Isekai Seikatsu (Web Novel)', image: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhKCuxVJ_Iu5ZgmJdo44W072YnaD9bdO1yU3tF2GvBBYMELOP21HScK4-J5N_ws_9BHLNONgg1mGvwBKwG8Nlf3KWh6n_rwM1wM4msGgSf8i6oC33blEr1Dx8kvkuCI_dnVqwuxJebjqu98sLvVzrXV-iPVqddQOECLk8JU22CBuyYSsVYS29d9wFn24Aw/s16000/rezero.png', medium: 'novel' },
  { mangaId: 'extras-y-e', title: 'Extras y especiales de Re:Zero', image: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEi8SDj-QPWM1pQ9eFO76XhLSWOxyeqyzF1W9XYlIZtuKdpjYKc7EFf5Qt6ppwpIaSIqGTBVfF1rQDuge99-I2o3EdW5xB8bYTLmkuTJ7b5GVbt2d-Bdc9irG37vgvLEzZUcuFQuYao91Ng/s1600/Cool.jpg', medium: 'novel' },
  { mangaId: 'classroom-of-elite', title: 'Classroom of the Elite', image: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjsWBI-kx4s89ePG9tY3eiFLXMxjfnepG4qkDweNCKmSftVAuouibLCr3p9Cx8DDXNZzVoCEL9PWFZFfgVbECiQtf4XQJ05soyOIvN8a0hYUVNZhe6yoj7TAyqWyd3VyS8Fx0dhqJHO9gk/s1600/1217321-0-q80.jpg', medium: 'novel' },
  { mangaId: 'la-diosa-del-bano', title: 'La Diosa del Baño', image: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjSkkYTGBT88Qp1Y8ux2wQvWOiKvROd-EawuvqP-RFrmmM4ChCN5UBz96lboXFvsJlQbSotOGAoyly1uHvt_kGKDmbNG_KT9wlQLKbIFcP8TCvsMU7E0AhY55Jg8CQN7IQvR0Y1oVFAPZo/s1600/Portada2.jpg' },
  { mangaId: 'kono-subarashii-sekai-ni-shukufuku-o', title: 'Konosuba (PDF)', image: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEigxXUfhrW5Q5YK1LFoa35ajvgW-tI_TfDvoDhqkSbQAU6lCiTeXD3VsayA3gVqAY05xabNFzkxL1leuPsARXp62duIbsaBO0cuc-NWiTfzZqmbujnn25iatEhR10aBQABriVN6LW7vpVs/s1600/konosuba2.png' },
  { mangaId: 'overlord', title: 'Overlord (PDF)', image: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjvockoUj7AzKc_f3E32nJh0SW0Lbss8XwnVNoN0AUx1BDAwqgOAZCu7r1IgMNT86DUb-E0Xa3c1hN4dhMJ_DBex-zrYwv8CTCQctKPEsIHfr1yKz-rbrGx8zCPYdzFMIquNcmlATcYxvQ/s1600/Overlord+Anime+Characters.jpg' },
  { mangaId: 'tensei-shitara-slime-datta-ken', title: 'Tensei Shitara Slime Datta Ken (PDF)', image: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgKtIqX_5-VCBYS5ZXusWMEW7qb-C0PYFSs4vqGkIlr5yQdu234_g72Oy7QPbvqj45Bj2ZbW2wB87WL8nPkS26i9tRztuZbGc16zR-8YBIPLpm4yyH7H6J8wg9GkVl6vRt49oBpY7kak_E/s1600/tensei-shitara-slime-datta-ken.jpg' },
  { mangaId: 'no-game-no-life', title: 'No Game No Life (PDF)', image: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjBVYdX50u9scZ6_31A_YD4cHz6xdf7L59Zc07SKNfg_aDn10HDfasw6cJwtL5UsnUAO-Snbca7DctYG0DVJSe_h38U2dNesrkRMh05l5mCU3oPgCGZiTkChmZF8aVEzJ5auif_1WKXKjk/s1600/No-Game-No-Life-Anime-Visual.jpg' },
  { mangaId: 'seirei-tsukai-no-bladedance', title: 'Seirei Tsukai no Bladedance (PDF)', image: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjRwj3InpfEt9zvTqax5WaBp5-6fKIR8ZW5GaBzYvzk8ME1rZTSryVKVApfnnpBHlm5sC2AXVVyRQeDIYBgxXVElTCINSkoyjAahAOI6zqiX7Qi7644tT9iUV5gbzGkhj2wIWll2jSgidg/s640/STnBD_Nimura_Yuuji_visual.jpg' },
  { mangaId: 'mondaiji-tachi-ga-isekai-kara-kuru', title: 'Mondaiji-tachi ga Isekai kara Kuru Sou Desu yo? (PDF)', image: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhIxyp9-k_WgoewWrPcmVDG0lJMuwb8Z2BAViV0-my-WV4TmzoaGG7dR9rJfoIVK9lYtV_3Bw-5aUjo1B7SpJAAEqYdPSn3a7vpQPVuYmMThSVbNnqQwN_cPOBKBaD8GrTG6NF9ZFl_fVA/s640/Mondaiji_cover.jpg' },
];

function chapterPath(href) {
  const match = /traduccionesisekai\.blogspot\.[a-z.]+\/((?:\d{4}\/\d{2}|p)\/[^?#"]+\.html)/.exec(href || '');
  return match ? match[1] : null;
}

function driveIdOf(href) {
  const match = /drive\.google\.com\/(?:open\?id=|file\/d\/|uc\?(?:export=download&(?:amp;)?)?id=)([\w-]{20,})/.exec(href || '');
  return match ? match[1] : null;
}

function dateOf(path) {
  const match = /^(\d{4})\/(\d{2})\//.exec(path);
  return match ? Date.UTC(+match[1], +match[2] - 1, 1) : undefined;
}

function pageUrl(mangaId) {
  return `${SITE}/p/${mangaId}.html`;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 2 } });
  }

  getSourceFeeds() {
    return [{ id: 'novels', name: 'Novels' }];
  }

  async getSearchResults(request) {
    if (request && request.medium && request.medium !== 'novel') return { results: [] };
    const query = ((request && request.title) || '').trim().toLowerCase();
    return { results: NOVELS.filter((novel) => !query || novel.title.toLowerCase().includes(query)) };
  }

  async getMangaDetails(mangaId) {
    const novel = NOVELS.find((item) => item.mangaId === mangaId);
    if (!novel) throw new Error('Traducciones Isekai: unknown novel');
    return {
      mangaInfo: {
        title: novel.title,
        image: novel.image,
        desc: 'Traducción al español de Traducciones Isekai.',
        status: 'ONGOING',
        tags: [],
        webURL: pageUrl(mangaId),
        medium: 'novel',
      },
    };
  }

  async getChapters(mangaId) {
    const $ = cheerio.load(await this.get(pageUrl(mangaId)));
    const chapters = [];
    const seen = new Set();
    $('.post-body a[href]').each((i, el) => {
      const chapterId = chapterPath($(el).attr('href'));
      const name = $(el).text().replace(/\s+/g, ' ').trim();
      if (!chapterId || !name || seen.has(chapterId)) return;
      seen.add(chapterId);
      chapters.push({ id: chapterId, chapterId, name, time: dateOf(chapterId) });
    });
    $('.post-body a[href]').each((i, el) => {
      const file = driveIdOf($(el).attr('href'));
      const name = $(el).text().replace(/\s+/g, ' ').trim();
      if (!file || !name || seen.has(file)) return;
      seen.add(file);
      chapters.push({ id: `drive~${file}`, chapterId: `drive~${file}`, name });
    });
    return chapters.map((chapter, i) => ({ ...chapter, number: i + 1 })).reverse();
  }

  async getChapterDetails(mangaId, chapterId) {
    if (chapterId.startsWith('drive~')) {
      const file = chapterId.slice('drive~'.length);
      const url = `https://drive.usercontent.google.com/download?id=${file}&export=download&confirm=t`;
      return { id: chapterId, mangaId, pages: [], text: `Este capítulo es un libro en PDF, que este lector todavía no abre. Puedes descargarlo aquí: ${url}`, book: { url } };
    }
    const $ = cheerio.load(await this.get(`${SITE}/${chapterId}`));
    const body = $('.post-body').first();
    const picture = (img) => {
      const src = ($(img).attr('src') || '').trim();
      return /^https:\/\/blogger\.googleusercontent\.com\/img\//.test(src) ? `\n![](${src})\n` : '';
    };
    body.find('table.tr-caption-container').each((i, el) => {
      $(el).replaceWith($(el).find('img').map((j, img) => picture(img)).get().join(''));
    });
    body.find('img').each((i, el) => {
      $(el).replaceWith(picture(el));
    });
    body.find('script, style, noscript, ins').remove();
    body.find('br').replaceWith('\n');
    body.find('p, div, h1, h2, h3, h4, li, blockquote').append('\n');
    const paragraphs = body
      .text()
      .split('\n')
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter((line) => line && !/^(anterior|siguiente|índice)(\s*\/\/\s*(anterior|siguiente|índice))*$/i.test(line));
    if (!paragraphs.length) throw new Error('Traducciones Isekai: the chapter has no text');
    return { id: chapterId, mangaId, pages: [], text: paragraphs.join('\n\n') };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`Traducciones Isekai: HTTP ${response.status} from ${url}`);
    return String(response.data);
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /blogger\.googleusercontent\.com\/img\/.*\/s\d+\//.test(u),
      low: (u) => {
        const size = Number(/\/s(\d+)\//.exec(u)[1]);
        return size > 0 && size <= 400 ? u : u.replace(/\/s\d+\//, '/s400/');
      },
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
