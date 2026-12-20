const SITE_BASE = 'https://mangafire.to';
const ALL_CONTENT_RATINGS = 'safe,suggestive,erotica,pornographic';
const PAGE_SIZE = 30;
const VOLUMES_SUFFIX = '~volumes';
const CHECK_MARK = 'MF_SECURITY_CHECK';

const LIST_TIMEOUT_MS = 60000;
const TITLE_TIMEOUT_MS = 250000;
const TITLE_WALK_BUDGET_MS = 200000;
const READER_TIMEOUT_MS = 100000;

const LISTING_TTL_MS = 60 * 1000;
const LISTING_MAX = 30;
const TITLE_TTL_MS = 10 * 60 * 1000;
const TITLE_MAX = 24;
const READER_TTL_MS = 5 * 60 * 1000;
const READER_MAX = 12;

function __mfTick() {
  return new Promise(function (resolve) {
    var channel = new MessageChannel();
    channel.port1.onmessage = function () {
      resolve();
    };
    channel.port2.postMessage(0);
  });
}

function __mfSleep(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

async function __mfUntil(check, timeoutMs) {
  var started = Date.now();
  for (;;) {
    var value = null;
    try {
      value = check();
    } catch (e) {}
    if (value) return value;
    var age = Date.now() - started;
    if (age >= timeoutMs) return null;
    if (age < 250) await __mfTick();
    else await __mfSleep(40);
  }
}

function __mfOnCheckPage() {
  var text = (document.title || '') + ' ' + (document.body ? document.body.innerText.slice(0, 300) : '');
  return /just a moment|security verification|verify you are human/i.test(text);
}

async function __mfWait(check, timeoutMs, what) {
  var checkSince = 0;
  var lastLook = 0;
  var tripped = false;
  var found = await __mfUntil(function () {
    var value = check();
    if (value) return value;
    var now = Date.now();
    if (now - lastLook >= 500) {
      lastLook = now;
      if (__mfOnCheckPage()) {
        if (!checkSince) checkSince = now;
        else if (now - checkSince > 10000) {
          tripped = true;
          return true;
        }
      } else {
        checkSince = 0;
      }
    }
    return null;
  }, timeoutMs);
  if (tripped) throw new Error('MF_SECURITY_CHECK');
  if (found) return found;
  if (__mfOnCheckPage()) throw new Error('MF_SECURITY_CHECK');
  throw new Error('the ' + what + ' did not appear within ' + Math.round(timeoutMs / 1000) + ' s');
}

function __mfText(root, selector) {
  var node = root.querySelector(selector);
  return node ? node.textContent.replace(/\s+/g, ' ').trim() : '';
}

function __mfSignature(items) {
  return items.length ? items[0].id + '|' + items.length + '|' + items[items.length - 1].id : '';
}

function __mfActivePage() {
  var node = document.querySelector('.chapters__panel nav.pagination [aria-current="page"]');
  return node ? parseInt(node.textContent, 10) || 0 : 0;
}

function __mfPagerTarget(wantPage) {
  var nav = document.querySelector('.chapters__panel nav.pagination');
  if (!nav) return null;
  var buttons = nav.querySelectorAll('button');
  var next = null;
  for (var i = 0; i < buttons.length; i++) {
    var b = buttons[i];
    if (b.disabled || b.getAttribute('aria-disabled') === 'true') continue;
    if (/^\s*\d+\s*$/.test(b.textContent) && parseInt(b.textContent, 10) === wantPage) return b;
    if (b.getAttribute('aria-label') === 'Next page') next = b;
  }
  return next;
}

function __mfHighestShown() {
  var top = 0;
  var nodes = document.querySelectorAll('.chapters__panel nav.pagination button');
  for (var i = 0; i < nodes.length; i++) {
    if (/^\s*\d+\s*$/.test(nodes[i].textContent)) top = Math.max(top, parseInt(nodes[i].textContent, 10));
  }
  return top;
}

function __mfPagerControl() {
  var nav = document.querySelector('.chapters__panel nav.pagination');
  if (!nav) return null;
  var key = null;
  for (var k in nav) {
    if (k.indexOf('__reactFiber') === 0) key = k;
  }
  if (!key) return null;
  var fiber = nav[key];
  for (var depth = 0; fiber && depth < 4; depth++, fiber = fiber.return) {
    var props = fiber.memoizedProps;
    if (props && typeof props.onChange === 'function' && typeof props.lastPage === 'number' && typeof props.page === 'number') return props;
  }
  return null;
}
function __mfBusy() {
  return !!document.querySelector('.chapters__panel [aria-busy="true"]');
}
async function __mfJumpWalk(readItems, budgetMs, batch) {
  var first = __mfPagerControl();
  if (!first || first.page !== 1 || __mfActivePage() !== 1 || !(first.lastPage >= 1)) return null;
  var last = first.lastPage;
  var all = [];
  var seen = {};
  var deadline = Date.now() + budgetMs;
  function take(items) {
    for (var i = 0; i < items.length; i++) {
      if (!seen[items[i].id]) {
        seen[items[i].id] = true;
        all.push(items[i]);
      }
    }
  }
  function jump(page) {
    var control = __mfPagerControl();
    if (!control) throw new Error('the pager went away at page ' + page);
    control.onChange(page);
  }
  take(readItems());
  for (var start = 2; start <= last; start += batch) {
    var current = __mfPagerControl();
    if (current && current.lastPage >= 1) last = current.lastPage;
    if (start > last) break;
    if (Date.now() > deadline) throw new Error('the pager was too slow (stopped before page ' + start + ' of ' + last + ')');
    var end = Math.min(last, start + batch - 1);
    for (var ask = start; ask <= end; ask++) {
      jump(ask);
      await __mfTick();
      await __mfSleep(0);
    }
    for (var want = start; want <= end; want++) {
      var shown = false;
      for (var attempt = 0; attempt < 2 && !shown; attempt++) {
        if (__mfActivePage() !== want || attempt) jump(want);
        shown = await __mfUntil(function () {
          return __mfActivePage() === want && !__mfBusy() && readItems().length ? true : null;
        }, 15000);
      }
      if (!shown) throw new Error('page ' + want + ' of ' + last + ' did not load');
      take(readItems());
    }
  }
  return { items: all, pages: last };
}
async function __mfWalk(readItems, budgetMs) {
  var fast = await __mfJumpWalk(readItems, budgetMs, 10);
  if (fast) return fast;
  return __mfClickWalk(readItems, budgetMs);
}
async function __mfClickWalk(readItems, budgetMs) {
  var all = [];
  var seen = {};
  var pages = 0;
  var deadline = Date.now() + budgetMs;
  for (;;) {
    var items = readItems();
    pages++;
    for (var i = 0; i < items.length; i++) {
      if (!seen[items[i].id]) {
        seen[items[i].id] = true;
        all.push(items[i]);
      }
    }
    var wantPage = pages + 1;
    var target = __mfPagerTarget(wantPage);
    if (!target) break;
    if (Date.now() > deadline) throw new Error('the pager was too slow (stopped at page ' + pages + ')');
    var before = __mfSignature(items);
    target.click();
    var moved = await __mfUntil(function () {
      var now = readItems();
      if (!now.length || __mfSignature(now) === before) return null;
      var active = __mfActivePage();
      return active === 0 || active === wantPage ? true : null;
    }, 12000);
    if (!moved) throw new Error('the pager did not move past page ' + pages);
  }
  var shown = __mfHighestShown();
  if (shown > pages) throw new Error('the pager shows page ' + shown + ' but only ' + pages + ' were read');
  var last = __mfActivePage();
  if (last && last !== pages) throw new Error('the pager ended on page ' + last + ' after reading ' + pages);
  return { items: all, pages: pages };
}

function __mfCards() {
  var out = [];
  var cards = document.querySelectorAll('a.manga-row');
  for (var i = 0; i < cards.length; i++) {
    var a = cards[i];
    var href = (a.getAttribute('href') || '').split('?')[0].split('#')[0];
    if (href.indexOf('/title/') !== 0) continue;
    var img = a.querySelector('img');
    var stats = a.querySelectorAll('.manga-row__stats span');
    var poster = img ? img.getAttribute('src') || '' : '';
    out.push({
      id: href.slice(7),
      title: __mfText(a, '.manga-row__title'),
      type: __mfText(a, '.manga-row__meta'),
      chapter: __mfText(a, '.manga-row__chapter'),
      time: stats.length ? stats[stats.length - 1].textContent.replace(/\s+/g, ' ').trim() : '',
      poster: /^https?:\/\//.test(poster) ? poster : '',
    });
  }
  return out;
}

async function __mfListing() {
  var bar = await __mfWait(
    function () {
      var count = document.querySelector('.results__count');
      if (!count || !/\d/.test(count.textContent)) return null;
      if (document.querySelector('a.manga-row') || document.querySelector('.results__empty')) return count;
      return null;
    },
    45000,
    'result list'
  );
  if (!document.querySelector('a.manga-row')) await __mfSleep(500);
  var total = parseInt(bar.textContent.replace(/[^\d]/g, ''), 10);
  return { items: __mfCards(), total: isNaN(total) ? null : total };
}

async function __mfOpenGenres() {
  var toggle = await __mfWait(
    function () {
      return document.querySelector('button[aria-label^="Genres"]');
    },
    30000,
    'genres filter'
  );
  if (toggle.getAttribute('aria-expanded') !== 'true') toggle.click();
  return __mfWait(
    function () {
      return document.querySelector('.genre-panel__group button.dropdown__option') ? document : null;
    },
    10000,
    'genres menu'
  );
}

async function __mfGenreList() {
  var root = await __mfOpenGenres();
  var out = [];
  var seen = {};
  var groups = root.querySelectorAll('.genre-panel__group');
  for (var g = 0; g < groups.length; g++) {
    var label = __mfText(groups[g], '.dropdown__group-label');
    if (/^tags$/i.test(label)) continue;
    var names = groups[g].querySelectorAll('button.dropdown__option .dropdown__option-name');
    for (var i = 0; i < names.length; i++) {
      var name = names[i].textContent.replace(/\s+/g, ' ').trim();
      if (name && !seen[name]) {
        seen[name] = true;
        out.push({ name: name, group: label });
      }
    }
  }
  return { tags: out };
}

function __mfCountText() {
  var count = document.querySelector('.results__count');
  return count ? count.textContent.replace(/\s+/g, ' ').trim() : '';
}

function __mfFilterString() {
  var params = new URLSearchParams(location.search);
  var skip = ['keyword', 'sort', 'page', 'content_rating'];
  for (var i = 0; i < skip.length; i++) params.delete(skip[i]);
  return params.toString();
}

async function __mfGenreSearch(args) {
  await __mfWait(
    function () {
      return /\d/.test(__mfCountText()) && (document.querySelector('a.manga-row') || document.querySelector('.results__empty')) ? true : null;
    },
    45000,
    'result list'
  );
  var root = await __mfOpenGenres();
  var buttons = root.querySelectorAll('.genre-panel__group button.dropdown__option');
  for (var n = 0; n < args.names.length; n++) {
    var want = args.names[n];
    var button = null;
    for (var b = 0; b < buttons.length; b++) {
      var nameEl = buttons[b].querySelector('.dropdown__option-name');
      if (nameEl && nameEl.textContent.replace(/\s+/g, ' ').trim() === want) button = buttons[b];
    }
    if (!button) throw new Error('the site has no genre called ' + want);
    var beforeFilter = __mfFilterString();
    var beforeCount = __mfCountText();
    button.click();
    var applied = await __mfUntil(function () {
      return __mfFilterString() !== beforeFilter ? true : null;
    }, 8000);
    if (!applied) throw new Error('the genre ' + want + ' did not apply');
    await __mfUntil(function () {
      return __mfCountText() !== beforeCount ? true : null;
    }, 5000);
    await __mfSleep(250);
  }
  var filter = __mfFilterString();
  if (!filter) throw new Error('the genre filter left nothing in the address');
  await __mfUntil(function () {
    return /\d/.test(__mfCountText()) ? true : null;
  }, 5000);
  var total = parseInt(__mfCountText().replace(/[^\d]/g, ''), 10);
  return { items: __mfCards(), total: isNaN(total) ? null : total, filter: filter };
}

function __mfHero() {
  var hero = document.querySelector('.hero');
  var badges = [];
  var badgeNodes = hero.querySelectorAll('.hero__badges .badge');
  for (var i = 0; i < badgeNodes.length; i++) {
    badges.push({ text: badgeNodes[i].textContent.replace(/\s+/g, ' ').trim(), dot: !!badgeNodes[i].querySelector('.badge__dot') });
  }
  var credits = [];
  var creditNodes = hero.querySelectorAll('.hero__credits > span');
  for (var j = 0; j < creditNodes.length; j++) {
    var names = [];
    var links = creditNodes[j].querySelectorAll('a');
    for (var k = 0; k < links.length; k++) names.push(links[k].textContent.replace(/\s+/g, ' ').trim());
    credits.push({ label: __mfText(creditNodes[j], '.hero__label'), names: names });
  }
  var alts = [];
  var altNode = hero.querySelector('.hero__alt-text');
  if (altNode) {
    var altCopy = altNode.cloneNode(true);
    var seps = altCopy.querySelectorAll('.hero__alt-separator');
    for (var s = 0; s < seps.length; s++) seps[s].textContent = '\n';
    var altLines = altCopy.textContent.split('\n');
    for (var a = 0; a < altLines.length; a++) {
      var alt = altLines[a].replace(/\s+/g, ' ').trim();
      if (alt && alts.indexOf(alt) === -1) alts.push(alt);
    }
  }
  var groups = [];
  var groupNodes = document.querySelectorAll('.chip-group');
  for (var g = 0; g < groupNodes.length; g++) {
    var chips = [];
    var chipNodes = groupNodes[g].querySelectorAll('a.chip');
    for (var c = 0; c < chipNodes.length; c++) chips.push(chipNodes[c].textContent.replace(/\s+/g, ' ').trim());
    groups.push({ label: __mfText(groupNodes[g], '.chip-group__label'), chips: chips });
  }
  var img = hero.querySelector('.hero__img');
  var synopsis = document.querySelector('.synopsis__text');
  var tabs = [];
  var tabNodes = document.querySelectorAll('.section-tabs__item');
  for (var t = 0; t < tabNodes.length; t++) tabs.push(tabNodes[t].textContent.replace(/\s+/g, ' ').trim());
  return {
    title: __mfText(hero, '.hero__title'),
    image: img ? img.getAttribute('src') || '' : '',
    badges: badges,
    credits: credits,
    rating: __mfText(hero, '.hero__stat.rating strong'),
    synopsisHtml: synopsis ? synopsis.innerHTML : '',
    groups: groups,
    tabs: tabs,
    alts: alts,
  };
}

function __mfRows() {
  var out = [];
  var rows = document.querySelectorAll('.chapters__panel .chapters__list .chapter');
  for (var i = 0; i < rows.length; i++) {
    var a = rows[i].querySelector('a[href*="/chapter/"]');
    if (!a) continue;
    var id = ((a.getAttribute('href') || '').split('/chapter/')[1] || '').split(/[?#\/]/)[0];
    if (!id) continue;
    var flag = a.querySelector('img.flag');
    out.push({
      id: id,
      flag: flag ? ((flag.getAttribute('src') || '').split('/').pop() || '').split('.')[0] : '',
      label: __mfText(rows[i], '.chapter__label'),
      vol: __mfText(rows[i], '.chapter__vol'),
      name: __mfText(rows[i], '.chapter__name'),
      time: __mfText(rows[i], '.chapter__time'),
    });
  }
  return out;
}

function __mfVolumeCards() {
  var out = [];
  var cards = document.querySelectorAll('.chapters__panel a.volume-card');
  for (var i = 0; i < cards.length; i++) {
    var id = ((cards[i].getAttribute('href') || '').split('/volume/')[1] || '').split(/[?#\/]/)[0];
    if (!id) continue;
    var img = cards[i].querySelector('img.card__img');
    out.push({ id: id, title: __mfText(cards[i], '.card__title'), cover: img ? img.getAttribute('src') || '' : '' });
  }
  return out;
}

async function __mfPickLanguage(name) {
  var toggle = null;
  var buttons = document.querySelectorAll('.chapters__panel button[aria-label^="Language"]');
  if (buttons.length) toggle = buttons[0];
  if (!toggle) return false;
  if ((toggle.getAttribute('aria-label') || '').indexOf(name) !== -1) return true;
  toggle.click();
  var option = await __mfUntil(function () {
    var options = document.querySelectorAll('[role="option"]');
    for (var i = 0; i < options.length; i++) {
      if (options[i].textContent.replace(/\s+/g, ' ').trim() === name) return options[i];
    }
    return null;
  }, 3000);
  if (!option) {
    toggle.click();
    return false;
  }
  var beforeRows = __mfSignature(__mfRows());
  var beforeControl = __mfPagerControl();
  var beforeLast = beforeControl ? beforeControl.lastPage : 0;
  function settled() {
    var now = document.querySelector('.chapters__panel button[aria-label^="Language"]');
    var label = now ? now.getAttribute('aria-label') || '' : '';
    return label.indexOf(name) !== -1 && !__mfBusy() && (__mfActivePage() === 1 || !document.querySelector('.chapters__panel nav.pagination'));
  }
  option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
  var changed = await __mfUntil(function () {
    if (!settled()) return null;
    var control = __mfPagerControl();
    var last = control ? control.lastPage : 0;
    return __mfSignature(__mfRows()) !== beforeRows || last !== beforeLast ? true : null;
  }, 4000);
  if (!changed) {
    var applied = await __mfUntil(function () {
      return settled() ? true : null;
    }, 8000);
    if (!applied) throw new Error('the chapter language ' + name + ' did not apply');
  }
  return true;
}
async function __mfTitle(args) {
  await __mfWait(
    function () {
      var node = document.querySelector('.hero .hero__title');
      return node && node.textContent.trim() ? node : null;
    },
    30000,
    'title page'
  );
  var hero = __mfHero();
  var panel = await __mfWait(
    function () {
      return document.querySelector('.chapters__panel');
    },
    10000,
    'chapter panel'
  );
  var chapters = [];
  var chapterPages = 0;
  if (args.chapters) {
    if (args.language) await __mfPickLanguage(args.language);
    var firstRows = await __mfUntil(function () {
      return __mfRows().length ? true : null;
    }, 9000);
    if (firstRows) {
      var walked = await __mfWalk(__mfRows, args.budgetMs);
      chapters = walked.items;
      chapterPages = walked.pages;
    } else if (!panel.querySelector('[class*="empty"]') && !/no chapters/i.test(panel.textContent)) {
      throw new Error('the chapter list did not load');
    }
  }
  var volumes = null;
  var volumePages = 0;
  var volumesComplete = false;
  if (args.volumes !== 'none') {
    var tabNodes = document.querySelectorAll('.section-tabs__item');
    var volumeTab = null;
    for (var i = 0; i < tabNodes.length; i++) {
      if (/^volumes$/i.test(tabNodes[i].textContent.trim())) volumeTab = tabNodes[i];
    }
    if (volumeTab) {
      volumeTab.click();
      var firstVolumes = await __mfUntil(function () {
        return __mfVolumeCards().length ? true : null;
      }, args.volumes === 'walk' ? 6000 : 2500);
      if (!firstVolumes) {
        volumes = [];
        volumesComplete = args.volumes === 'walk';
      } else if (args.volumes === 'walk') {
        var walkedVolumes = await __mfWalk(__mfVolumeCards, args.budgetMs);
        volumes = walkedVolumes.items;
        volumePages = walkedVolumes.pages;
        volumesComplete = true;
      } else {
        volumes = __mfVolumeCards();
        volumePages = 1;
        volumesComplete = !__mfPagerTarget(2);
      }
    }
  }
  return { hero: hero, chapters: chapters, chapterPages: chapterPages, volumes: volumes, volumePages: volumePages, volumesComplete: volumesComplete };
}

function __mfStripList(strip) {
  if (!strip.length) return null;
  var el = strip[0];
  var key = null;
  for (var k in el) {
    if (k.indexOf('__reactFiber') === 0) key = k;
  }
  if (!key) return null;
  function urlOf(item) {
    if (!item || typeof item !== 'object') return null;
    var url = null;
    for (var f in item) {
      var v = item[f];
      if (typeof v === 'string' && /^https:\/\//.test(v)) {
        if (url) return null;
        url = v;
      }
    }
    return url;
  }
  var fiber = el[key];
  for (var depth = 0; fiber && depth < 8; depth++, fiber = fiber.return) {
    var props = fiber.memoizedProps;
    if (!props || typeof props !== 'object') continue;
    for (var name in props) {
      var list = props[name];
      if (!Array.isArray(list) || list.length !== strip.length) continue;
      var urls = [];
      for (var i = 0; i < list.length; i++) {
        var u = urlOf(list[i]);
        if (!u) break;
        urls.push(u);
      }
      if (urls.length === list.length) return urls;
    }
  }
  return null;
}

async function __mfReader() {
  await __mfWait(
    function () {
      return document.querySelector('img.reader-page__image');
    },
    30000,
    'reader pages'
  );
  var total = 0;
  var labels = document.querySelectorAll('button[aria-label^="Page "]');
  for (var i = 0; i < labels.length; i++) {
    var ofMatch = /\bof (\d+)/.exec(labels[i].getAttribute('aria-label') || '');
    if (ofMatch) total = Math.max(total, parseInt(ofMatch[1], 10));
  }
  var found = {};
  function collect() {
    var images = document.querySelectorAll('img.reader-page__image');
    for (var n = 0; n < images.length; n++) {
      var m = /^Page (\d+)$/.exec(images[n].getAttribute('alt') || '');
      var src = images[n].getAttribute('src') || '';
      if (m && /^https?:\/\//.test(src) && !found[m[1]]) found[m[1]] = src;
    }
  }
  function missing(count) {
    var out = [];
    for (var p = 1; p <= count; p++) if (!found[p]) out.push(p);
    return out;
  }
  function highest() {
    var top = 0;
    for (var key in found) top = Math.max(top, parseInt(key, 10));
    return top;
  }
  collect();
  var holder = document.querySelector('.swiper');
  var swiper = holder ? holder.swiper : null;
  function slideNodes() {
    return holder ? holder.querySelectorAll('.swiper-slide') : [];
  }
  for (var pass = 0; pass < 2; pass++) {
    if (total && !missing(total).length) break;
    if (!swiper) break;
    var slideCount = slideNodes().length;
    for (var s = 0; s < slideCount; s++) {
      swiper.slideTo(s, 0);
      await __mfUntil(
        function () {
          var slide = slideNodes()[s];
          return slide && slide.querySelector('img.reader-page__image') ? true : null;
        },
        pass ? 1500 : 600
      );
      collect();
      if (total && !missing(total).length) break;
    }
  }
  var strip = document.querySelectorAll('.reader-page');
  if (strip.length && (!total || missing(total).length)) {
    if (!total) total = strip.length;
    collect();
    var listed = total === strip.length ? __mfStripList(strip) : null;
    if (listed) {
      var agrees = true;
      for (var drawn in found) {
        if (listed[parseInt(drawn, 10) - 1] !== found[drawn]) agrees = false;
      }
      if (agrees) {
        for (var li = 0; li < listed.length; li++) found[li + 1] = listed[li];
      }
    }
    for (var k = 0; k < strip.length; k++) {
      collect();
      var at = parseInt(strip[k].getAttribute('data-index') || '', 10);
      var number = isNaN(at) ? k + 1 : at + 1;
      if (found[number]) continue;
      strip[k].scrollIntoView({ block: 'center' });
      await __mfUntil(function () {
        collect();
        return found[number] ? true : null;
      }, 2000);
    }
    collect();
  }
  var count = total || highest();
  var gone = missing(count);
  if (!count || gone.length) {
    throw new Error('only ' + (count - gone.length) + ' of ' + count + ' pages could be read from the reader');
  }
  var pages = [];
  for (var q = 1; q <= count; q++) pages.push(found[q]);
  return { pages: pages, total: count };
}

const PAGE_FUNCTIONS = [
  __mfTick,
  __mfSleep,
  __mfUntil,
  __mfOnCheckPage,
  __mfWait,
  __mfText,
  __mfSignature,
  __mfActivePage,
  __mfPagerTarget,
  __mfHighestShown,
  __mfPagerControl,
  __mfBusy,
  __mfJumpWalk,
  __mfClickWalk,
  __mfWalk,
  __mfCards,
  __mfListing,
  __mfOpenGenres,
  __mfGenreList,
  __mfCountText,
  __mfFilterString,
  __mfGenreSearch,
  __mfHero,
  __mfRows,
  __mfVolumeCards,
  __mfPickLanguage,
  __mfTitle,
  __mfStripList,
  __mfReader,
];

function buildPageScript(entry, args) {
  return (
    PAGE_FUNCTIONS.map((fn) => fn.toString()).join('\n') +
    '\n(async function () { return ' +
    entry +
    '(' +
    JSON.stringify(args || {}) +
    '); })().then(__reportResult, function (e) { __reportError((e && e.message) || String(e)); });'
  );
}

function ageRatingFor(rating) {
  const r = String(rating || '').trim().toLowerCase();
  if (r === 'safe') return 0;
  if (r === 'suggestive') return 16;
  if (r === 'erotica' || r === 'pornographic') return 18;
  return undefined;
}

function mapStatus(status) {
  const s = (status || '').toLowerCase();
  if (s.includes('not yet') || s.includes('upcoming')) return 'UNKNOWN';
  if (s.includes('releas') || s.includes('ongoing')) return 'ONGOING';
  if (s.includes('complet') || s.includes('finish')) return 'COMPLETED';
  if (s.includes('hiatus')) return 'HIATUS';
  if (s.includes('cancel') || s.includes('drop') || s.includes('discontinu')) return 'CANCELLED';
  return 'UNKNOWN';
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
    if (name[0] === '#') {
      const hex = name[1] === 'x' || name[1] === 'X';
      const code = hex ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    const known = ENTITIES[name.toLowerCase()];
    return known === undefined ? whole : known;
  });
}

function stripHtml(html) {
  return decodeEntities(
    (html || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
      .replace(/<[^>]+>/g, '')
  ).trim();
}

const UNIT_MS = {
  sec: 1000,
  second: 1000,
  min: 60000,
  minute: 60000,
  hr: 3600000,
  hour: 3600000,
  day: 86400000,
  week: 604800000,
  wk: 604800000,
  month: 2592000000,
  mo: 2592000000,
  year: 31536000000,
  yr: 31536000000,
};

function relativeTime(text, now) {
  const t = String(text || '').trim().toLowerCase();
  if (!t) return undefined;
  const base = typeof now === 'number' ? now : Date.now();
  if (/^(just now|now)$/.test(t)) return base;
  if (t === 'yesterday') return base - UNIT_MS.day;
  const m = /^(?:about\s+)?(\d+|an?)\s*(sec|second|min|minute|hr|hour|day|week|wk|month|mo|year|yr)s?\.?\s+ago$/.exec(t);
  if (!m) return undefined;
  const n = m[1] === 'a' || m[1] === 'an' ? 1 : parseInt(m[1], 10);
  const unit = UNIT_MS[m[2]];
  if (!unit || !Number.isFinite(n)) return undefined;
  return base - n * unit;
}

function numberOf(text) {
  const m = /(\d+(?:\.\d+)?)/.exec(String(text || ''));
  return m ? parseFloat(m[1]) : undefined;
}

function posterFor(url, size) {
  if (!url) return undefined;
  return String(url).replace(/@\d+(\.\w+)$/, size ? '@' + size + '$1' : '$1');
}

function toPartialManga(card) {
  return {
    mangaId: card.id,
    title: card.title,
    image: posterFor(card.poster, 300),
    status: 'UNKNOWN',
    tags: [card.type ? card.type.split('\u00b7')[0].trim().toLowerCase() : undefined].filter(Boolean),
    chapters: numberOf(card.chapter),
    webURL: `${SITE_BASE}/title/${card.id}`,
    medium: 'comics',
  };
}

function splitId(mangaId) {
  const id = String(mangaId || '');
  return id.endsWith(VOLUMES_SUFFIX)
    ? { base: id.slice(0, -VOLUMES_SUFFIX.length), volumes: true }
    : { base: id, volumes: false };
}

const FLAG_LANGUAGES = { gb: 'en', us: 'en', fr: 'fr', br: 'pt-br' };
const PANEL_LANGUAGES = { en: 'English', fr: 'French', 'pt-br': 'Portuguese (Br)', es: 'Spanish' };
const PANEL_ALL_LANGUAGES = 'All languages';

function languageOf(row) {
  const flag = String(row.flag || '').toLowerCase();
  return FLAG_LANGUAGES[flag] || flag || undefined;
}

function settingList(key) {
  const raw = App.getSourceSetting(key);
  const text = raw === undefined || raw === null ? '' : String(raw).trim();
  let list = [];
  if (text.charAt(0) === '[') {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) list = parsed;
    } catch (e) {
      list = [];
    }
  } else {
    list = text.split(',');
  }
  const codes = [];
  for (const value of list) {
    if (typeof value !== 'string') continue;
    const code = value.trim().toLowerCase();
    if (code && !codes.includes(code)) codes.push(code);
  }
  return codes;
}

function wantedLanguages() {
  const codes = settingList('chapterLanguages');
  return !codes.length || codes.includes('all') ? null : codes;
}

const RATING_LEVELS = ['safe', 'suggestive', 'erotica', 'pornographic'];

const MINOR_THEME_IDS = ['268944', '268960'];
const HIDDEN_TTL_MS = 30 * 60 * 1000;
const HIDDEN_MAX_PAGES = 6;

function wantedRatings(onlyThese) {
  let picked = settingList('contentRatings').filter((r) => RATING_LEVELS.includes(r));
  if (!picked.length) picked = RATING_LEVELS.slice();
  if (onlyThese) {
    const narrowed = picked.filter((r) => onlyThese.includes(r));
    return narrowed.length ? narrowed.join(',') : onlyThese.join(',');
  }
  return picked.join(',');
}

function toChapter(row, now) {
  const number = numberOf(row.label);
  const volume = numberOf(row.vol);
  const chapter = {
    id: row.id,
    chapterId: row.id,
    name: row.name || (number !== undefined ? `Chapter ${number}` : row.label || 'Chapter'),
    number: number !== undefined ? number : 0,
  };
  const time = relativeTime(row.time, now);
  if (time !== undefined) chapter.time = time;
  if (volume !== undefined) chapter.volume = String(volume);
  const language = languageOf(row);
  if (language !== undefined) chapter.language = language;
  return chapter;
}

function toVolumeChapter(card) {
  const number = numberOf(card.title);
  const chapter = {
    id: card.id,
    chapterId: card.id,
    name: card.title || (number !== undefined ? `Volume ${number}` : 'Volume'),
    number: number !== undefined ? number : 0,
  };
  if (/^https?:\/\//.test(card.cover || '')) chapter.thumbnail = card.cover;
  return chapter;
}

function toDetails(hero, base, asVolumes) {
  const badges = hero.badges || [];
  let type;
  let status;
  let rating;
  for (const b of badges) {
    const text = b.text;
    if (ageRatingFor(text) !== undefined) rating = text;
    else if (b.dot) status = text;
    else if (/^\d{4}$/.test(text)) continue;
    else if (type === undefined) type = text;
  }
  const credits = hero.credits || [];
  const story = credits.filter((c) => /^(story|author)/i.test(c.label));
  const names = (story.length ? story : credits).reduce((all, c) => all.concat(c.names), []);
  const author = names.filter((name, i) => name && names.indexOf(name) === i).join(', ');
  const tags = [];
  for (const group of hero.groups || []) {
    if (/^(tags|trackers)$/i.test(group.label)) continue;
    for (const chip of group.chips) if (chip && !tags.includes(chip)) tags.push(chip);
  }
  const score = parseFloat(hero.rating);
  const info = {
    title: asVolumes ? `${hero.title} (Volumes)` : hero.title,
    image: posterFor(hero.image, 0),
    desc: stripHtml(hero.synopsisHtml),
    status: mapStatus(status),
    ageRating: ageRatingFor(rating),
    tags,
    author: author || undefined,
    communityRating: Number.isFinite(score) ? score : undefined,
    webURL: `${SITE_BASE}/title/${base}`,
    medium: 'comics',
  };
  const mainTitle = String(hero.title || '').toLowerCase();
  const alts = (hero.alts || []).filter((name) => name.toLowerCase() !== mainTitle).slice(0, 30);
  if (alts.length) info.altTitles = alts;
  return info;
}

const EXPLICIT_GENRES = ['hentai', 'smut', 'adult', 'incest'];
const SUGGESTIVE_GENRES = ['ecchi', 'mature'];
const MINOR_TAGS = ['loli', 'shota'];

const SORT_FEEDS = [
  { id: 'views_7d', name: 'Most viewed · 7 days', sort: 'views_7d:desc' },
  { id: 'views_30d', name: 'Most viewed · 30 days', sort: 'views_30d:desc' },
  { id: 'views_total', name: 'Most viewed · all time', sort: 'views_total:desc' },
  { id: 'score', name: 'Highest rated', sort: 'score:desc' },
  { id: 'rank', name: 'Rank', sort: 'rank:asc' },
  { id: 'follows', name: 'Most followed', sort: 'follows_total:desc' },
  { id: 'added', name: 'Recently added', sort: 'created_at:desc' },
  { id: 'year', name: 'Newest year', sort: 'year:desc' },
  { id: 'title', name: 'Title (A–Z)', sort: 'title:asc' },
];
const OPTION_TAGS = [
  ['type:manga', 'Type: Manga'], ['type:manhwa', 'Type: Manhwa'], ['type:manhua', 'Type: Manhua'], ['type:other', 'Type: Other'],
  ['status:releasing', 'Status: Releasing'], ['status:finished', 'Status: Finished'], ['status:on_hiatus', 'Status: On Hiatus'],
  ['status:discontinued', 'Status: Discontinued'], ['status:not_yet_released', 'Status: Not Yet Released'],
  ['language:en', 'Language: English'], ['language:fr', 'Language: French'], ['language:es', 'Language: Spanish'],
  ['language:es-la', 'Language: Spanish (LATAM)'], ['language:pt', 'Language: Portuguese'], ['language:pt-br', 'Language: Portuguese (Br)'],
  ['language:ja', 'Language: Japanese'],
  ['length:1-10', 'Length: 1–10 chapters'], ['length:10-50', 'Length: 10–50 chapters'], ['length:50-100', 'Length: 50–100 chapters'], ['length:100-', 'Length: 100+ chapters'],
];
for (let y = new Date().getUTCFullYear(); y >= 2000; y--) OPTION_TAGS.push([`year:${y}`, `Year: ${y}`]);
const OPTION_PARAM = { type: 'types', status: 'statuses', language: 'languages' };

function splitTags(names) {
  const genres = [];
  const groups = {};
  let years = null;
  let length = null;
  for (const name of names) {
    const m = /^(type|status|language|year|length):(.+)$/.exec(name);
    if (!m) {
      genres.push(name);
    } else if (OPTION_PARAM[m[1]]) {
      (groups[OPTION_PARAM[m[1]]] = groups[OPTION_PARAM[m[1]]] || []).push(m[2]);
    } else if (m[1] === 'year') {
      const y = parseInt(m[2], 10);
      years = years ? [Math.min(years[0], y), Math.max(years[1], y)] : [y, y];
    } else if (!length) {
      length = m[2].split('-');
    }
  }
  const parts = Object.keys(groups).map((k) => `${k}=${encodeURIComponent(groups[k].join(','))}`);
  if (years) parts.push(`year_from=${years[0]}`, `year_to=${years[1]}`);
  if (length) {
    if (length[0]) parts.push(`min_chap=${length[0]}`);
    if (length[1]) parts.push(`max_chap=${length[1]}`);
  }
  return { genres, extra: parts.join('&') };
}

function genreNames(request) {
  const list = request && Array.isArray(request.includedTags) ? request.includedTags : [];
  const out = [];
  for (const tag of list) {
    const id = String(tag && typeof tag === 'object' ? (tag.id !== undefined ? tag.id : tag.label) : tag || '').trim();
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

function ratingForGenres(names) {
  const lower = names.map((n) => n.toLowerCase());
  if (lower.some((n) => EXPLICIT_GENRES.includes(n))) return 18;
  if (lower.some((n) => SUGGESTIVE_GENRES.includes(n))) return 16;
  return undefined;
}

class Source {
  constructor() {
    this._titles = new Map();
    this._listings = new Map();
    this._hiddenIds = new Map();
    this._readers = new Map();
    this._tags = null;
    this._requests = null;
  }

  getSourceFeeds() {
    return [
      { id: 'trending', name: 'Trending' },
      { id: 'latest', name: 'Latest Updates' },
    ].concat(SORT_FEEDS.map((f) => ({ id: f.id, name: f.name })));
  }

  async _page(url, entry, args, timeoutMs) {
    const result = await App.executeInWebView({
      url,
      baseUrl: `${SITE_BASE}/`,
      script: buildPageScript(entry, args),
      timeoutMs,
      runBeforePageScripts: false,
    });
    if (result && 'error' in result) {
      const message = String(result.error);
      if (message.indexOf(CHECK_MARK) !== -1) {
        throw { message: "MangaFire: Cloudflare's check page came back instead of the site", kind: 'challenge', origin: SITE_BASE };
      }
      throw new Error(`MangaFire page failed: ${message}`);
    }
    return result && result.value;
  }

  async _pageTwice(url, entry, args, timeoutMs) {
    let failure;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await this._page(url, entry, args, timeoutMs);
      } catch (e) {
        if (e && e.kind === 'challenge') throw e;
        failure = e;
      }
    }
    throw failure;
  }

  _memo(map, key, ttl, max, make) {
    const hit = map.get(key);
    if (hit && Date.now() - hit.at < ttl) return hit.promise;
    if (map.size >= max) map.delete(map.keys().next().value);
    const entry = { at: Date.now(), promise: null };
    entry.promise = make().then(
      (value) => {
        entry.at = Date.now();
        return value;
      },
      (e) => {
        if (map.get(key) === entry) map.delete(key);
        throw e;
      }
    );
    map.set(key, entry);
    return entry.promise;
  }

  async _hidden() {
    try {
      return await this._memo(this._hiddenIds, 'hidden', HIDDEN_TTL_MS, 1, async () => {
        const ids = new Set();
        for (const theme of MINOR_THEME_IDS) {
          for (let page = 1; page <= HIDDEN_MAX_PAGES; page++) {
            const url = `${SITE_BASE}/browse?content_rating=erotica,pornographic&theme_ids=${theme}&sort=title:asc&page=${page}`;
            const listed = await this._listingRaw(url, page, '__mfListing', {}, url);
            listed.results.forEach((r) => ids.add(r.mangaId));
            if (!listed.metadata) break;
          }
        }
        return ids;
      });
    } catch (e) {
      return new Set();
    }
  }

  async _hide(results, ratings) {
    if (!/erotica|pornographic/.test(ratings === undefined ? wantedRatings() : ratings)) return results;
    const hidden = await this._hidden();
    return hidden.size ? results.filter((r) => !hidden.has(r.mangaId)) : results;
  }

  async _listing(url, page) {
    const listed = await this._listingRaw(url, page, '__mfListing', {}, url);
    return { results: await this._hide(listed.results), metadata: listed.metadata };
  }

  async _listingRaw(url, page, entry, args, key) {
    const value = await this._memo(this._listings, key, LISTING_TTL_MS, LISTING_MAX, () =>
      this._pageTwice(url, entry, args, LIST_TIMEOUT_MS)
    );
    const cards = Array.isArray(value && value.items) ? value.items : [];
    const total = value && typeof value.total === 'number' ? value.total : null;
    const hasNext = total !== null ? page * PAGE_SIZE < total : cards.length >= PAGE_SIZE;
    return {
      results: cards.map((card) => toPartialManga(card)),
      metadata: hasNext && cards.length ? { page: page + 1 } : undefined,
      filter: value && typeof value.filter === 'string' ? value.filter : '',
    };
  }

  async getSearchTags() {
    if (!this._tags) {
      this._tags = this._pageTwice(`${SITE_BASE}/browse?content_rating=${ALL_CONTENT_RATINGS}`, '__mfGenreList', {}, LIST_TIMEOUT_MS)
        .then((value) => {
          const tags = (value && Array.isArray(value.tags) ? value.tags : []).filter((t) => t && t.name).map((t) => ({ id: t.name, label: t.name }));
          if (!tags.length) throw new Error('MangaFire genres failed: the filter menu was empty');
          return tags.concat(OPTION_TAGS.map((t) => ({ id: t[0], label: t[1] })));
        })
        .catch((e) => {
          this._tags = null;
          throw e;
        });
    }
    return this._tags;
  }

  async _filtered(query, names, page, metadata, feed) {
    const split = splitTags(names);
    names = split.genres;
    const ratings = wantedRatings(names.some((n) => MINOR_TAGS.includes(n.toLowerCase())) ? ['safe', 'suggestive'] : null);
    const feedSort = SORT_FEEDS.find((f) => f.id === feed);
    const sort = query ? 'relevance:desc' : feedSort ? feedSort.sort : feed === 'trending' ? 'trending:desc' : 'chapter_updated_at:desc';
    const base = `${SITE_BASE}/browse?${query ? `keyword=${encodeURIComponent(query)}&` : ''}sort=${sort}`;
    const known = metadata && typeof metadata.filter === 'string' ? metadata.filter : '';
    let listed;
    if (!names.length) {
      const url = `${base}${split.extra ? `&${split.extra}` : ''}&page=${page}&content_rating=${ratings}`;
      const plain = await this._listingRaw(url, page, '__mfListing', {}, url);
      return { results: await this._hide(plain.results, ratings), metadata: plain.metadata };
    }
    if (known && page > 1) {
      const url = `${base}&${known}&page=${page}&content_rating=${ratings}`;
      listed = await this._listingRaw(url, page, '__mfListing', {}, url);
      listed.filter = known;
    } else {
      const url = `${base}${split.extra ? `&${split.extra}` : ''}&page=1&content_rating=${ratings}`;
      listed = await this._listingRaw(url, 1, '__mfGenreSearch', { names }, `g:${url}|${names.join('|')}`);
      if (!listed.filter) throw new Error('MangaFire genre filter failed: the page put no filter in its address');
    }
    const age = ratingForGenres(names);
    const shown = await this._hide(listed.results, ratings);
    const results = age === undefined ? shown : shown.map((r) => Object.assign({}, r, { ageRating: age }));
    return { results, metadata: listed.metadata ? { page: listed.metadata.page, filter: listed.filter } : undefined };
  }

  async getSearchResults(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const page = Math.max(1, (metadata && parseInt(metadata.page, 10)) || 1);

    const names = genreNames(request);
    if (names.length) return this._filtered(query, names, page, metadata, request && request.feed);

    if (!query && request && request.feed === 'latest') {
      return this._listing(
        `${SITE_BASE}/browse?sort=chapter_updated_at:desc&page=${page}&content_rating=${wantedRatings()}`,
        page
      );
    }

    const sortFeed = !query && request && SORT_FEEDS.find((f) => f.id === request.feed);
    if (sortFeed) {
      return this._listing(`${SITE_BASE}/browse?sort=${sortFeed.sort}&page=${page}&content_rating=${wantedRatings()}`, page);
    }

    if (!query) return this._trending(page);

    return this._listing(
      `${SITE_BASE}/browse?keyword=${encodeURIComponent(query)}&sort=relevance:desc&page=${page}&content_rating=${wantedRatings()}`,
      page
    );
  }

  async _trending(page) {
    return this._listing(`${SITE_BASE}/browse?sort=trending:desc&page=${page}&content_rating=${wantedRatings()}`, page);
  }

  _title(base, mode) {
    const args = {
      budgetMs: TITLE_WALK_BUDGET_MS,
      chapters: mode === 'chapters',
      volumes: mode === 'volumes' ? 'walk' : 'probe',
    };
    const wanted = mode === 'chapters' ? wantedLanguages() : null;
    const language = wanted && wanted.length === 1 ? PANEL_LANGUAGES[wanted[0]] : undefined;
    if (mode === 'chapters') args.language = language || PANEL_ALL_LANGUAGES;
    return this._memo(this._titles, `${base}|${mode}${language ? `|${language}` : ''}`, TITLE_TTL_MS, TITLE_MAX, () =>
      this._pageTwice(`${SITE_BASE}/title/${encodeURIComponent(base)}`, '__mfTitle', args, TITLE_TIMEOUT_MS).then((value) => {
        if (!value || !value.hero || !value.hero.title) throw new Error('MangaFire title failed: the page had no title');
        return value;
      })
    );
  }

  _recent(base, mode) {
    const prefix = `${base}|${mode}`;
    for (const [key, hit] of this._titles) {
      if ((key === prefix || key.startsWith(`${prefix}|`)) && Date.now() - hit.at < TITLE_TTL_MS) return hit.promise.catch(() => null);
    }
    return null;
  }

  async _reuse(base, modes, usable) {
    for (const mode of modes) {
      const recent = this._recent(base, mode);
      const value = recent && (await recent);
      if (value && usable(value)) return value;
    }
    return null;
  }

  async getMangaDetails(mangaId) {
    const id = splitId(mangaId);
    const loaded = (await this._reuse(id.base, ['chapters', 'volumes'], () => true)) || (await this._title(id.base, 'details'));
    const info = toDetails(loaded.hero, id.base, id.volumes);
    if (loaded.volumes && (loaded.volumes.length || !loaded.volumesComplete)) info.volumesId = id.base + VOLUMES_SUFFIX;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const id = splitId(mangaId);
    if (id.volumes) {
      const loaded =
        (await this._reuse(id.base, ['details', 'chapters'], (v) => v.volumes && v.volumesComplete)) || (await this._title(id.base, 'volumes'));
      if (!loaded.volumes) throw new Error('MangaFire volumes failed: the title page has no Volumes tab');
      return loaded.volumes.map((card) => toVolumeChapter(card));
    }
    const loaded = await this._title(id.base, 'chapters');
    const now = Date.now();
    const wanted = wantedLanguages();
    const chapters = (loaded.chapters || []).map((row) => toChapter(row, now));
    if (!wanted) return chapters;
    const kept = chapters.filter((c) => c.language === undefined || wanted.includes(c.language));
    return kept.length ? kept : chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const id = splitId(mangaId);
    const kind = id.volumes ? 'volume' : 'chapter';
    const safe = String(chapterId || '').replace(/[^A-Za-z0-9_-]/g, '');
    if (!safe) throw new Error('MangaFire reader failed: no chapter id');
    const url = `${SITE_BASE}/title/${encodeURIComponent(id.base)}/${kind}/${safe}`;
    const value = await this._memo(this._readers, `${kind}:${safe}`, READER_TTL_MS, READER_MAX, () =>
      this._pageTwice(url, '__mfReader', {}, READER_TIMEOUT_MS)
    );
    const pages = value && Array.isArray(value.pages) ? value.pages.filter(Boolean) : [];
    if (!pages.length) throw new Error(`MangaFire ${kind} failed: the reader gave no pages`);
    return {
      id: chapterId,
      mangaId,
      pages,
      referer: `${SITE_BASE}/`,
    };
  }

  async requestJSON(url) {
    if (!this._requests) this._requests = App.createRequestManager({});
    const request = App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json' } });
    const response = await this._requests.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status}`);
    }
    return JSON.parse(response.data);
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /\.mfcdn\.nl\/images\/poster\/.*@300\.webp/.test(u),
      high: (u) => u.replace(/@300\.webp/, '.webp'),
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
