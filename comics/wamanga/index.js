const SITE_BASE = 'https://wamanga.ru';
const API_BASE = 'https://wamanga.ru/api/v1';
const PAGE_SIZE = 20;

const GENRES = [
  '16+', '18+', 'Алхимия', 'Амнезия / Потеря памяти', 'Ангелы', 'Антигерой', 'Апокалипсис', 'Аристократия', 'Армия',
  'Артефакты', 'Безответная любовь', 'Безумие', 'Боги', 'Боевик', 'Боевые искусства', 'Бои на мечах',
  'Борьба за власть', 'Брат и сестра', 'Будущее', 'В цвете', 'Вампиры', 'Веб', 'Ведьма', 'Видеоигры',
  'Виртуальная реальность', 'Владыка демонов', 'Военное', 'Военные', 'Война', 'Волшебники / маги',
  'Волшебные существа', 'Воспоминания из другого мира', 'Выживание', 'Гарем', 'ГГ женщина', 'ГГ имба', 'ГГ мужчина',
  'Геймеры', 'Героическое фэнтези', 'Гильдии', 'Глупый ГГ', 'Гоблины', 'Горничные', 'Гяру', 'Демоны', 'Детектив',
  'Дзёсэй', 'Драки', 'Драконы', 'Драма', 'Дружба', 'Жестокий мир', 'Животные компаньоны', 'Зверолюди', 'Злые духи',
  'Зомби', 'Игра', 'Игровые элементы', 'Изгнание', 'Империи', 'Исекай', 'Исторические', 'История', 'Квесты',
  'Комедия', 'Космос', 'Кулинария', 'Культивация', 'Культивирование', 'Легендарное оружие', 'Лоли',
  'Магическая академия', 'Магия', 'Манга', 'Мафия', 'Медицина', 'Месть', 'Мистика', 'Монстры', 'Музыка', 'Мурим',
  'Навыки', 'Навыки / способности', 'Наёмники', 'Насилие', 'Насилие / жестокость', 'Научная фантастика',
  'Недопонимание', 'Нежить', 'Обмен телами', 'Огнестрельное оружие', 'Отношения', 'Офисные работники',
  'Повседневность', 'Подземелья', 'Политика', 'Полиция', 'Постапокалиптика', 'Преступники / Криминал',
  'Призраки / Духи', 'Приключения', 'Психология', 'Путешествие во времени', 'Работа', 'Рабы', 'Разумные расы',
  'Ранги силы', 'Регрессия', 'Реинкарнация', 'Романтика', 'Рыцари', 'Сверхъестественное', 'Сёдзё', 'Сёнэн',
  'Система', 'Скрытие личности', 'Современность', 'Спасение мира', 'Спорт', 'Спортивное тело', 'Средневековье',
  'Студенты', 'Супер сила', 'Сэйнэн', 'Трагедия', 'Триллер', 'Ужасы', 'Умный ГГ', 'Учебное заведение', 'Учитель',
  'Фантастика', 'Философия', 'Фэнтези', 'Хентай', 'Холодное оружие', 'Шантаж', 'Школа', 'Школьники', 'Экшен',
  'Элементы юмора', 'Эльфы', 'Эротика', 'Этти', 'Яндере', 'Япония',
];

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function absolute(path) {
  if (!path) return undefined;
  if (/^https?:\/\//i.test(path)) return path;
  return `${SITE_BASE}${path.startsWith('/') ? '' : '/'}${path}`;
}

function cleanList(arr) {
  return (arr || []).map((s) => (s || '').trim()).filter((s) => s && s.toUpperCase() !== 'N/A');
}

function mapStatus(statusTitle) {
  switch (String(statusTitle || '').toLowerCase()) {
    case 'ongoing':
      return 'ONGOING';
    case 'completed':
      return 'COMPLETED';
    case 'hiatus':
      return 'HIATUS';
    case 'abandoned':
      return 'CANCELLED';
    default:
      return 'UNKNOWN';
  }
}

function isCompletedStatus(statusTitle) {
  return String(statusTitle || '').toLowerCase() === 'completed';
}

function normalizeText(text) {
  if (!text) return '';
  return String(text).replace(/\r\n/g, '\n').trim();
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'catalog', name: 'Каталог' },
      { id: 'fresh', name: 'Новые главы' },
      { id: 'top', name: 'Топ дня' },
      { id: 'new', name: 'Новинки' },
      { id: 'random', name: 'Случайное' },
    ];
  }

  async getSearchTags() {
    return GENRES.map((g) => ({ id: g, label: g }));
  }

  async getSearchResults(request, metadata) {
    const query = (request && request.title) || '';
    const feed = (request && request.feed) || 'catalog';
    const page = (metadata && metadata.page) || 1;
    const tagIds = ((request && request.includedTags) || [])
      .map((t) => (t && t.id) || '')
      .filter(Boolean);

    try {
      if (query || tagIds.length || feed === 'catalog') {
        const offset = (page - 1) * PAGE_SIZE;
        let url = `${API_BASE}/manga?${qs({ query, offset, limit: PAGE_SIZE })}`;
        tagIds.forEach((g) => {
          url += `&genres=${encodeURIComponent(g)}`;
        });
        const json = await this.requestJSON(url);
        const list = Array.isArray(json) ? json : [];
        return {
          results: list.map((m) => this.toPartialManga(m)),
          metadata: list.length === PAGE_SIZE ? { page: page + 1 } : undefined,
        };
      }

      const key = { fresh: 'freshUpdates', top: 'dayTop', new: 'latestPublished', random: 'random' }[
        feed
      ];
      const json = await this.requestJSON(`${API_BASE}/manga/homepage`);
      const list = (key && Array.isArray(json[key]) && json[key]) || [];
      return { results: list.map((m) => this.toPartialManga(m)), metadata: undefined };
    } catch (e) {
      console.error('WaManga getSearchResults failed:', e);
      throw e;
    }
  }

  async getMangaDetails(mangaId) {
    const m = await this.requestJSON(`${API_BASE}/manga/${encodeURIComponent(mangaId)}`);
    if (!m || !m.id) throw new Error('manga not found');
    return { mangaInfo: this.toMangaFields(m, true) };
  }

  async getChapters(mangaId) {
    try {
      const json = await this.requestJSON(
        `${API_BASE}/manga/${encodeURIComponent(mangaId)}/chapters`
      );
      const list = Array.isArray(json) ? json : [];
      const chapters = list
        .filter((c) => !c.isProcessing)
        .map((c) => ({
          id: c.id,
          chapterId: c.id,
          name: `Глава ${c.position}`,
          number: Number(c.position),
          time: c.createdAt ? Date.parse(c.createdAt) : undefined,
        }));
      return chapters.sort((a, b) => b.number - a.number);
    } catch (e) {
      console.error('WaManga getChapters failed:', e);
      throw e;
    }
  }

  async getChapterDetails(mangaId, chapterId) {
    try {
      const c = await this.requestJSON(`${API_BASE}/chapters/${encodeURIComponent(chapterId)}`);
      const files = Array.isArray(c.files) ? c.files : [];
      const pages = files
        .slice()
        .sort((a, b) => parseFloat(a.position) - parseFloat(b.position))
        .map((f) => absolute(f.diskFile))
        .filter(Boolean);
      return { id: chapterId, mangaId, pages };
    } catch (e) {
      console.error('WaManga getChapterDetails failed:', e);
      throw e;
    }
  }

  toPartialManga(m) {
    const fields = this.toMangaFields(m, false);
    return { mangaId: m.id, ...fields };
  }

  toMangaFields(m, withDesc) {
    const author = [cleanList(m.authors).join(', '), cleanList(m.artists).join(', ')]
      .filter(Boolean)
      .join(' / ');
    const publisher = cleanList(m.publishers)[0];
    const fields = {
      title: m.title,
      image: absolute(m.coverUrl),
      author: author || undefined,
      publisher,
      tags: Array.isArray(m.genres) ? m.genres : [],
      webURL: m.type && m.slug ? `${SITE_BASE}/${m.type}/${m.slug}` : undefined,
      medium: 'comics',
      views: typeof m.views === 'number' ? m.views : undefined,
      completed: isCompletedStatus(m.statusTitle),
      releaseDate: m.year ? String(m.year) : undefined,
    };
    if (withDesc) {
      fields.desc = normalizeText(m.description);
      fields.status = mapStatus(m.statusTitle);
    } else {
      fields.summary = normalizeText(m.description);
    }
    return fields;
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
      throw new Error(`WaManga API HTTP ${response.status}`);
    }
    return JSON.parse(response.data);
  }
}

module.exports = { Source };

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
