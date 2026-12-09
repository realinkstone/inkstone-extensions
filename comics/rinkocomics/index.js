const SITE = 'https://rinkocomics.com';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'latest', name: 'Latest Updates', sort: 'updated' },
  { id: 'popular', name: 'Most Viewed', sort: 'views' },
  { id: 'newest', name: 'Newest Series', sort: 'new' },
  { id: 'az', name: 'A-Z', sort: '' },
];

const GENRES = [
  ['Academy', 'academy'], ['Action', 'action'], ['Adventure', 'adventure'], ['Comedy', 'comedy'], ['Drama', 'drama'], ['Family', 'family'],
  ['Fantasy', 'fantasy'], ['Historical', 'historical'], ['Horror', 'horror'], ['Isekai', 'isekai'], ['Josei', 'josei'], ['Magic', 'magic'],
  ['Mystery', 'mystery'], ['Parenthood', 'parenthood'], ['Reincarnation', 'reincarnation'], ['Revenge', 'revenge'], ['Romance', 'romance'],
  ['School Life', 'school-life'], ['Shoujo', 'shoujo'], ['Slice of Life', 'slice-of-life'], ['Sports', 'sports'], ['Supernatural', 'supernatural'],
  ['Survival Game', 'survival-game'], ['Tragedy', 'tragedy'],
];

const STATUS = { ongoing: 'ONGOING', completed: 'COMPLETED', hiatus: 'HIATUS', 'season end': 'HIATUS', dropped: 'CANCELLED' };

const MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };

const KNOWN = new Set((
  '28-youth a-beast-swallowed-by-a-flower a-child-who-looks-like-me a-fragrant-contractual-relationship a-girl-clumsy-with-her-words ' +
  'a-king-is-born-on-the-road a-life-for-a-lie a-marriage-alliance-for-revenge a-punk-devoted-to-pure-love ' +
  'a-secretly-capable-child-is-seeking-for-her-dad a-very-personal-space a-vile-marriage a-villains-pure-love a-wicked-husband violets-one-line ' +
  'about-things-that-havent-occurred-yet adjusting-the-intensity-level-of-the-gangster-male-lead ' +
  'after-reincarnation-my-nemesis-loves-me-too-much-and-its-a-problem after-resignation-i-refuse-the-obsession-from-the-male-leads ' +
  'after-ten-years-my-slave-returned-to-me after-the-possessor-left aiming-for-the-alimony all-i-want-is-my-dream-home an-extra-stole-the-male-leads ' +
  'another-typical-fantasy-romance anyone-can-beat-the-original anything-but-marriage-mr-villain ' +
  'are-you-saying-im-going-to-become-the-favorite-daughter-in-law arelyn-is-sick-and-tired as-the-heart-leads asha-of-the-border ' +
  'baby-lynx-of-the-tiger-family baby-prisoner-of-the-winter-castle baroness-goes-on-strike bear-with-me-forever beastly-things ' +
  'became-the-owner-of-a-poor-estate behind-her-highnesss-smile being-loved-for-the-first-time being-raised-by-villains ' +
  'between-the-devil-and-the-deep-sea between-your-letter-and-my-reply bite-tear-deceive black-killer-whale-baby blind-obedience bottom-tier-romance ' +
  'boyfriends-wedding can-i-cry-now cant-get-enough-of-you chat-with-me cherry-highness-would-you-like-to-try-this-tonight ' +
  'chick-class-hunter-is-doing-the-duty cold-revenge counterattack-marriage country-life-with-his-sexy-majesty cry-or-better-yet-beg daddy-daddy ' +
  'dating-hell dawn-of-vengeance dear-my-perfect-duke death-cant-sleep debt-between-lovers depaysement devoted-love-kills-the-saintess-twice dirt-cheap ' +
  'do-your-best-and-regret dont-look-for-the-resurrected-villainess dont-pretend-its-the-first-time dont-tame-it ' +
  'dr-shin-seonhan-the-doctor-who-sees-the-future duchess-in-ruins electrifying-confession elegant-aubrey emergency-blind-date ' +
  'en-travesti-i-became-a-fake-prince enemies-meet-at-the-engagement-ceremony erica-when-a-friend-is-obsessed-with-me error-d-echo ' +
  'even-though-i-know-i-shouldnt-act-like-this-in-front-of-the-duke everyone-was-obsessed-with-me-after-i-became-the-youngest-princess-favourite ' +
  'ex-love-review fifty-ways-of-escaping-my-engagement-to-a-psychopathic-mastermind first-love-reversal-the-detective-returns-to-square-one ' +
  'for-my-husbands-new-wife for-the-beautiful-juliet for-your-murder forget-my-husband-ill-go-make-money fortune-telling-lady four-options frost ' +
  'gangnam-sink garden-of-may gentle-intruder girl-savior-for-hire girls-baduk glow-up-first-love go-deok-chuns-food-truck goddess-of-fortune ' +
  'goodbye-my-cheating-fiance-ill-find-happiness-in-the-next-game hate-girl have-a-nice-day hide-of-the-perfect-senior hiding-my-identity-from-my-husband ' +
  'high-class-society honey-why-cant-we-get-a-divorce how-about-grocery-shopping-together how-to-change-angst-into-a-feel-good ' +
  'how-to-get-on-the-main-characters-flower-path how-to-love-ma-do-ae how-to-send-your-husband-to-hell how-to-survive-in-the-horror-novel-i-wrote hug-us ' +
  'humiliation-game husband-thief hush-now-saintess i-accidentally-resurrected-my-dead-husband i-am-the-5-year-old-spy-who-kidnapped-the-villain ' +
  'i-am-the-youngest-disciple-of-the-martial-arts-worlds-mastermind i-became-a-married-man-in-another-world i-became-a-squirrel-seeking-for-the-villain ' +
  'i-became-a-wretched-extra-in-a-healing-story i-became-the-dukes-male-servant i-became-the-dukes-trashy-affair-partner ' +
  'i-became-the-tyrants-dishonest-adviser i-became-the-youngest-sister-in-law-of-the-ruined-reverse-harems-male-leads i-bought-the-villains-with-money ' +
  'i-dont-want-to-break-up i-dont-want-to-play-matchmaker i-ended-up-raising-my-younger-self i-faked-a-pregnancy-but-my-husband-returned ' +
  'i-found-a-family-that-wasnt-in-my-adoption-plan i-got-engaged-to-the-blind-duke i-killed-my-husband-and-inherited-the-mansion ' +
  'i-married-my-husbands-younger-brother i-need-to-raise-my-sister-properly i-only-need-the-dukes-child i-only-see-you ' +
  'i-quit-being-the-convenient-empress i-received-a-request-from-the-villain-boss ' +
  'i-regressed-so-im-entering-a-fake-engagement-with-my-favorite-grand-duke i-reincarnated-as-the-daughter-of-a-runaway-sub-heroine ' +
  'i-saved-my-favorite-from-exile-now-im-trapped-in-his-doting-route i-still-dont-know-about-my-favourite-characters-unwavering-obsession ' +
  'i-think-i-married-the-wrong-guy i-think-ive-touched-the-lions-whiskers i-was-meant-to-die-in-six-months-but-i-made-the-tyrant-emperor-fall-for-me ' +
  'i-was-ordered-to-marry-and-bear-an-heir i-was-supposed-to-be-a-stalker-lady-but-somehow-im-being-adored-instead i-will-become-the-ex-wife-of-the-beast ' +
  'i-will-become-the-villains-poison-taster i-will-raise-my-child-as-another-mans i-will-remarry-the-ex-husband-i-killed i-will-try-to-save-my-dad ' +
  'i-wont-pick-up-the-tash-i-threw-away-again ill-quit-as-the-empress im-a-homebody-but-i-transmigrated-into-a-dark-captivity-novel ' +
  'ill-be-the-matriarch-in-this-life ill-give-you-the-most-rotten-one im-a-former-office-worker-reborn-as-the-villainess-of-the-apocalypse ' +
  'im-a-villainess-who-has-made-an-enemy-of-the-tyrant-but-i-will-turn-things-around im-going-to-change-my-husband-with-a-predatory-marriage ' +
  'im-stuck-in-a-crazy-drama im-stuck-on-a-remote-island-with-the-male-leads ' +
  'im-the-male-leads-biological-daughter-but-i-want-to-live-with-the-second-male-lead im-the-only-one-who-doesnt-know-that-villainess-is-a-man ' +
  'im-trying-to-become-part-of-the-dark-dukes-family im-trying-to-end-this-possession illusion-blind-date imperfect-sisters imperial-maid in-between ' +
  'salute-for-laurel in-return-i-will-ask-you-to-marry-me in-this-life-youre-the-dog into-the-wolfs-forest lee-seops-romance ' +
  'it-feels-like-im-about-to-be-divorced-but-my-husband-is-my-favorite ' +
  'it-was-supposed-to-be-just-a-contract-marriage-but-the-cold-hearted-duke-with-only-one-year-to-live-dotes-on-me its-just-business job-change-log ' +
  'last-bosss-daughter-refuses-fate-of-death lemon-tree-forest lets-make-saving-a-habit lets-raise-the-villain-properly lie-boldly lingering-pain ' +
  'little-did-we-know looking-for-my-fiances-lover looking-for-the-villainesss-contract-husband lord-baby-runs-a-romance-fantasy-with-cash ' +
  'lord-blackwood-promised-me-death lord-prestons-secret-tutor love-by-mistake love-makes-you-dumb loved-by-the-villains lovers-walking-on-clockwork ' +
  'marchioness-maron marked-as-the-tyrants-daughter-in-law marriage-starts-with-an-interview marriage-with-a-suspiciously-demure-husband miss-pendleton ' +
  'miyeon moral-less-scandal mothers-contract-marriage must-be-romantic my-bias-gets-on-the-last-train my-boyfriend-ten-years-younger-is-my-elite-boss ' +
  'my-childhood-friends-are-trying-to-kill-me my-daddy-hid-his-power my-favorite-idol-will-be-protected-by-his-strongest-fiancee my-husband-hid-our-child ' +
  'my-twin-stole-my-place-as-wife my-immortal-boyfriend my-life-was-but-a-play after-i-died-my-boy-groom my-love-advisor my-mad-fake-marriage-to-maddie ' +
  'my-possession-became-a-ghost-story my-sexy-little-snail n-years-of-unrequited-love noble-in-name-vulgar-at-heart now-its-your-turn-to-regret ' +
  'obsessed-with-shuelina on-your-knees-your-highness one-day-i-became-a-hatchling one-day-the-male-lead-fell-from-the-sky one-husband-is-enough ' +
  'operation-true-love our-contract-marriage-ends-here our-family-head-is-only-eight-years-old our-guilds-idol out-of-my-body parenting-first-love-later ' +
  'park-su-jin-and-baek-seo-jeong pawprints-on-her-heart peach-heart phantom-whispers philomel-the-fake pining-endlessly ' +
  'please-give-me-the-pacifier-manga poison-the-poisoned-princess post-possession-damage-control premeditated-heartbeat pretty-jerk pushed-into-love ' +
  'raised-with-love rebellious-yet-pure-love reforming-the-villain-family reincarnated-as-the-scariest-stepmother-in-history revenge-of-reborn-villainess ' +
  'revenge-with-my-new-husband rita-of-the-divine-oracle roxana rules-for-dating-trash save-the-sunfish-princess seasons-of-lovesome secret-garden ' +
  'selling-it-because-we-broke-up serena serims-iron-rules serpent-of-paradise shall-i-love-you ' +
  'she-is-my-mother-in-law-but-i-dont-want-any-conflicts-between-us she-is-the-daughter-of-the-villainess-in-a-ridiculous-novel she-wasnt-my-daugther ' +
  'shes-not-a-saint-but-a-fairy sister-i-am-the-queen-in-this-life sister-in-law-of-the-heroine-in-a-childcare-novel sonnet-of-the-dawn spooky-in-love ' +
  'star-coin starting-the-villainess-life-with-0-gold summers-sweetness surviving-among-heirs swan-of-the-lake tamed-the-monster-prince taming-a-munchkin ' +
  'that-piece-of-trash-was-me thats-how-i-became-a-villainess the-100-curses-of-illeston-mansion the-abduction-of-the-empress the-ancestors-are-watching ' +
  'the-archdukes-adopted-saint the-archvillains-dying-nanny the-baby-dragon-only-wants-to-live-alone-with-the-princess the-baby-raising-a-devil ' +
  'the-baby-sprout-who-bloomed-in-the-villain-dukes-family the-baddest-villainess-is-back the-beginning-of-revenge-starts-with-marriage ' +
  'the-beloved-incompetent-stepmom the-bondservant the-bored-duke-and-the-iron-divorcee the-butterfly-that-swallowed-the-fog ' +
  'the-calamity-prince-wants-the-fake-princess the-cannon-fodder-concubines-daughter-just-wants-to-survive-by-being-adorable the-caregiving-alliance ' +
  'the-circumstances-of-being-chosen-as-the-villainesss-favorite the-counts-secret-maid the-cowardly-lady-of-the-frontier-never-gives-up-on-revenge ' +
  'the-crazy-young-masters-daily-life-is-a-scheme the-crown-i-will-take-from-you the-cruelty-of-salvation the-cursed-attendant-of-the-dukes-castle ' +
  'the-delinquents-first-love he-demon-i-raised-was-abandoned-and-he-wont-let-the-saintess-escape the-disposable-bride-knows-her-husbands-secret ' +
  'the-dukes-wife-obsession the-dutiful-kid-who-saved-the-villainous-family the-dying-emperors-personal-physician ' +
  'the-eldest-daughter-of-the-tang-clan-of-sacheon-protects-the-family the-eldest-daughter-walks-down-the-flower-path ' +
  'the-emperor-is-annoyed-by-his-court-lady the-emperors-lover-was-mrdered the-empresss-time-reversed-abducted-marriage the-end-of-an-imperfect-divorce ' +
  'the-end-of-an-unrequited-love the-extra-wants-to-escape-from-the-obsessive-male-lead the-father-and-the-daughter the-final-boss-wants-to-die ' +
  'the-foreign-object-was-me the-forgotten-field the-future-changed-when-i-paid-the-prince the-golden-handed-baby-fixes-everything ' +
  'the-good-daughter-in-law-is-gone the-grand-duke-has-awakened-in-a-strange-place the-grand-duke-of-the-north ' +
  'the-grand-dukes-new-daughter-is-a-little-fierce the-guard-dogs-obsession-wont-stop the-guide the-hashtag-is-first-love ' +
  'the-hated-stepmother-begins-her-second-life the-heroine-takes-everything the-killer-guy-next-door the-lady-only-deals-with-the-real-ones ' +
  'the-law-of-immutability the-little-daughter-in-law-is-doing-everything the-lowest-ranking-nis-agent the-maid-with-a-child ' +
  'the-male-lead-i-raised-is-obsessed-with-me the-male-lead-is-trying-to-tame-me-with-money the-mansion-awaits-spring ' +
  'the-marriage-life-in-the-grand-duke-family-is-too-easy ' +
  'the-marriage-policy-of-a-divorced-princess-to-get-back-at-my-ex-husband-ill-enter-the-strongest-political-marriage the-marriage-protection-scandal ' +
  'the-merman-trapped-in-my-lake the-nerd-next-door-turned-out-to-be-the-magic-tower-master the-night-at-the-crossroads ' +
  'the-notorious-villainess-becomes-a-cat-and-learns-to-love the-obsessive-male-leads-want-to-eat-me-alive the-oracle-of-the-villainous-baby ' +
  'the-peaceful-life-of-a-maid-who-hides-her-power-and-enjoys-it the-perks-of-being-a-villainess the-price-is-your-everything the-princess-goes-to-school ' +
  'the-princess-goes-to-the-gym the-princess-in-the-henhouse the-princess-maid the-problematic-prince the-queen-who-deserves-to-be-tainted ' +
  'the-rebels-quack-doctor the-saint-with-one-year-to-live the-scandal-maker-has-returned the-scarred-young-masters-maid ' +
  'the-search-for-the-duchesss-husband the-secret-that-made-you-cry the-simp-villainess-is-getting-a-divorce ' +
  'the-snow-leopard-baby-of-the-black-leopard-family the-sponsors-mark the-squirrel-will-raise-the-baby-tiger the-strongest-family-has-arrived ' +
  'the-substitute-bride-is-doted-on-by-the-cold-blooded-emperor the-sword-bearing-flower ' +
  'the-time-limited-baby-doctor-doesnt-hide-the-fact-that-shes-a-genius the-trash-lady-who-stole-the-dukes-first-night the-tyrant-brother-is-a-bonus ' +
  'the-tyrant-daddys-group-doted-little-milk-bun the-tyrants-overprotective-contract-mother the-ultimate-weapon-dominates-100-million-years-later ' +
  'the-unfilial-heir-who-tries-to-kill-me-tempts-me the-unrequited-love-club the-unseen-one the-vegetative-bigshot-cant-pretend-anymore ' +
  'the-villain-went-crazy-over-me the-villains-daughter-plans-to-run-away the-villainess-directs-rofan the-villainess-duke-lady-hides-her-identity ' +
  'the-villainess-gets-her-sponsorship the-villainess-is-a-millionaire-solver the-villainess-just-wants-to-live-in-peace the-villainess-makes-amends ' +
  'the-viridescent-tiara the-white-tiger-clans-baby-cotton-ball the-youngest-daughter-of-the-snake-family the-youngest-has-much-to-hide ' +
  'the-youngest-member-filming-a-parenting-show-is-adorable this-cant-be-love this-emperor-is-running-a-marriage-scam ' +
  'this-retired-saintess-will-raise-your-property-value this-young-lady-hates-being-productive ' +
  'though-im-a-damaged-noble-lady-i-became-a-stepmother-and-won-my-familys-love thought-it-was-the-end-only-to-return-to-a-changed-genre ' +
  'through-my-worst-relatives-eyes time-healer-ceres to-live-as-an-immortal to-my-beloved-scoundrel to-my-beloved-thief to-my-da-jeong ' +
  'to-my-husbands-mistress to-the-me-who-doesnt-love-you to-you-who-killed-me-let-us-play-the-final-dance-with-the-villainess to-your-wingman ' +
  'too-late-for-regrets trapped-at-home-with-the-male-leads man-and-a-woman-in-a-locked-room tsunami-warning ugly-duckling-complex ' +
  'unbeknownst-to-me-i-am-secretly-dating-the-emperor undercover-at-chaebol-high unofficial-campus-couple unrefined-love villain-familys-strongest-butler ' +
  'villainess-streamer vote-for-your-knight wasnt-i-the-female-lead-of-a-regret-novel we-dont-know-each-other-anymore were-not-a-couple ' +
  'welcome-to-the-cafe-of-the-dark-guilds-successor welcome-to-the-rose-mansion when-i-married-the-impotent-duke-i-wanted-to-protect-the-child ' +
  'when-my-pet-became-the-villain when-the-bitter-wind-blows when-the-main-protagonist-broke-up where-my-wife-waited ' +
  'while-others-became-female-leads-in-romantic-fantasy-novels-i-became-a-closet-monster why-the-villainess-wields-the-sword why-yuria-hid-her-wealth ' +
  'won-the-marriage-housing-lottery you-are-at-the-end-of-the-downfall your-throne zeros-temperature '
).split(' ').filter(Boolean));
const SUGGESTIVE = new Set((
  'a-punk-devoted-to-pure-love after-the-possessor-left anything-but-marriage-mr-villain cherry-highness-would-you-like-to-try-this-tonight ' +
  'counterattack-marriage country-life-with-his-sexy-majesty death-cant-sleep even-though-i-know-i-shouldnt-act-like-this-in-front-of-the-duke ' +
  'fifty-ways-of-escaping-my-engagement-to-a-psychopathic-mastermind honey-why-cant-we-get-a-divorce i-accidentally-resurrected-my-dead-husband ' +
  'i-only-need-the-dukes-child ill-give-you-the-most-rotten-one my-twin-stole-my-place-as-wife my-sexy-little-snail roxana the-counts-secret-maid ' +
  'the-grand-duke-has-awakened-in-a-strange-place the-male-lead-is-trying-to-tame-me-with-money ' +
  'the-substitute-bride-is-doted-on-by-the-cold-blooded-emperor the-trash-lady-who-stole-the-dukes-first-night the-tyrants-overprotective-contract-mother ' +
  'the-unfilial-heir-who-tries-to-kill-me-tempts-me the-villain-went-crazy-over-me unbeknownst-to-me-i-am-secretly-dating-the-emperor ' +
  'where-my-wife-waited while-others-became-female-leads-in-romantic-fantasy-novels-i-became-a-closet-monster '
).split(' ').filter(Boolean));
const EXPLICIT_WORDS = /\b(smut\w*|erotic\w*|porn\w*|nsfw|explicit|hentai|lewd|sex|rape[ds]?|raping|molest\w*|nude|bdsm|aphrodisiacs?|r-?18|18\+)\b/i;
const SUGGESTIVE_WORDS = /\b(sexy|sexual\w*|seduc\w*|sensual\w*|lust(?:ed|ful|s|ing)?|pleasure goods|first night|wedding night|passionate night|one-night|naked|brothel|risqu[eé]\w*|steamy|spicy|r-?15|sleep together|tempt(?:s|ed|ing|ation)?|forbidden items)\b/i;

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function absolute(url) {
  const s = oneLine(url);
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return s.charAt(0) === '/' ? SITE + s : `${SITE}/${s}`;
}

function slugOf(href) {
  const m = /\/comic\/([^/?#]+)/.exec(String(href || ''));
  return m ? m[1] : '';
}

function chapterSlugOf(href) {
  const m = /\/chapter\/([^/?#]+)/.exec(String(href || ''));
  return m ? m[1] : '';
}

function ageOfText(text) {
  const t = String(text || '').replace(/\bnot smut\b/gi, '');
  if (EXPLICIT_WORDS.test(t)) return 18;
  if (SUGGESTIVE_WORDS.test(t)) return 16;
  return 0;
}

function timeOf(text) {
  const m = /([A-Z][a-z]{2}) (\d{1,2}), (\d{4})/.exec(String(text || ''));
  if (!m || MONTHS[m[1]] === undefined) return undefined;
  return Date.UTC(Number(m[3]), MONTHS[m[1]], Number(m[2]));
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesOf(text) {
  const clean = String(text || '').replace(/[^A-Za-z0-9+/]/g, '');
  const out = [];
  let bits = 0;
  let acc = 0;
  for (let i = 0; i < clean.length; i++) {
    acc = (acc << 6) | B64.indexOf(clean.charAt(i));
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 255);
      acc &= (1 << bits) - 1;
    }
  }
  return out;
}

function pageUrlsOf(html) {
  const m = /<script[^>]*id="cwPages"[^>]*>([^<]*)<\/script>/.exec(String(html || ''));
  if (!m) return null;
  const raw = bytesOf(m[1]);
  if (raw.length <= 16) return [];
  let text = '';
  for (let i = 16; i < raw.length; i++) text += String.fromCharCode(raw[i] ^ raw[(i - 16) % 16]);
  try {
    text = decodeURIComponent(escape(text));
  } catch (e) {
  }
  const list = JSON.parse(text);
  return Array.isArray(list) ? list.map((u) => absolute(u)).filter(Boolean) : [];
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.pending = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map(([label, id]) => ({ id, label }));
  }

  async send(options) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.requests.schedule(App.createRequest(options));
        if (response.status !== 429 && (response.status < 502 || response.status > 504)) return response;
        last = response;
      } catch (e) {
        if (attempt === 1) throw e;
      }
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
    throw new Error(`Rinko Comics: HTTP ${last ? last.status : 0} for ${options.url}`);
  }

  async html(path, soft404) {
    const response = await this.send({ url: SITE + path, method: 'GET', headers: { 'User-Agent': UA, Accept: 'text/html' } });
    if (response.status === 404 && soft404) return '';
    if (response.status < 200 || response.status >= 300) throw new Error(`Rinko Comics: HTTP ${response.status} for ${path}`);
    return String(response.data || '');
  }

  once(key, make) {
    const hit = this.pending.get(key);
    if (hit && Date.now() - hit.at < 120000) return hit.promise;
    const promise = make();
    this.pending.set(key, { at: Date.now(), promise });
    promise.catch(() => {
      if (this.pending.get(key) && this.pending.get(key).promise === promise) this.pending.delete(key);
    });
    return promise;
  }

  titlePage(slug) {
    return this.once(`t:${slug}`, () => this.html(`/comic/${encodeURIComponent(slug)}/`));
  }

  cards(html) {
    const $ = cheerio.load(String(html || ''));
    const out = [];
    const seen = new Set();
    $('main ul li a[href*="/comic/"]').each((_, el) => {
      const a = $(el);
      const mangaId = slugOf(a.attr('href'));
      const title = oneLine(a.find('span.line-clamp-2').first().text());
      if (!mangaId || !title || seen.has(mangaId)) return;
      seen.add(mangaId);
      out.push({ mangaId, title, image: absolute(a.find('img').first().attr('src')), medium: 'comics', ageRating: 0 });
    });
    return out;
  }

  ageOfPage(html) {
    const $ = cheerio.load(String(html || ''));
    const title = oneLine($('h1').first().text());
    const synopsis = oneLine($('#cwSynopsis').text());
    const alt = oneLine($('p:contains("Also known as")').first().text());
    return ageOfText([title, synopsis, alt].join(' | '));
  }

  async rateCards(cards) {
    await Promise.all(
      cards.map(async (card) => {
        if (KNOWN.has(card.mangaId)) {
          card.ageRating = SUGGESTIVE.has(card.mangaId) ? 16 : 0;
          return;
        }
        try {
          card.ageRating = this.ageOfPage(await this.titlePage(card.mangaId));
        } catch (e) {
          card.ageRating = 16;
        }
      })
    );
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const feed = FEEDS.find((f) => f.id === ((request && request.feed) || FEEDS[0].id)) || FEEDS[0];
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const page = (metadata && Number(metadata.page)) || 1;
    const params = [];
    if (feed.sort) params.push(`sort=${feed.sort}`);
    if (query) params.push(`q=${encodeURIComponent(query)}`);
    included.forEach((tag) => {
      const raw = oneLine(tag && typeof tag === 'object' ? tag.id || tag.label : tag);
      const hit = GENRES.find((g) => g[1] === raw || g[0].toLowerCase() === raw.toLowerCase());
      if (hit) params.push(`genres%5B%5D=${hit[1]}`);
    });
    const path = `/comic/${page > 1 ? `page/${page}/` : ''}${params.length ? `?${params.join('&')}` : ''}`;
    const h = await this.html(path, page > 1);
    const results = this.cards(h);
    if (!results.length) return { results: [], metadata: undefined };
    await this.rateCards(results);
    const more = cheerio.load(h)('a.page-numbers.next').length > 0;
    return { results, metadata: more ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const slug = slugOf(`/comic/${mangaId}`);
    if (!slug) throw new Error('Rinko Comics: unknown title id');
    const h = await this.titlePage(slug);
    const $ = cheerio.load(h);
    const title = oneLine($('h1').first().text());
    if (!title) throw new Error('Rinko Comics: title not found');
    const genres = $('a[href*="/comics_genres/"]').map((_, a) => oneLine($(a).text())).get().filter(Boolean);
    const eyebrow = oneLine($('span.uppercase').first().text()).toLowerCase();
    const statusWord = oneLine(eyebrow.split('·')[1]);
    const desc = $('#cwSynopsis p').map((_, p) => oneLine($(p).text())).get().filter(Boolean).join('\n\n') || oneLine($('#cwSynopsis').text());
    const alt = oneLine($('p:contains("Also known as")').first().text()).replace(/^Also known as:?/i, '');
    const altTitles = alt ? alt.split('·').map(oneLine).filter(Boolean) : [];
    const info = {
      title,
      image: absolute($('aside img.wp-post-image').first().attr('src')),
      desc: desc || undefined,
      status: STATUS[statusWord] || 'UNKNOWN',
      tags: genres,
      webURL: `${SITE}/comic/${slug}/`,
      medium: 'comics',
      ageRating: this.ageOfPage(h),
    };
    if (altTitles.length) info.altTitles = altTitles;
    return { mangaInfo: info };
  }

  rowsOf(html, slug) {
    const $ = cheerio.load(String(html || ''));
    const rows = [];
    $('a.chapter-item').each((_, el) => {
      const a = $(el);
      const locked = a.hasClass('is-locked');
      const id = chapterSlugOf(locked ? a.attr('data-permalink') : a.attr('href'));
      if (!id) return;
      const label = oneLine(a.find('span.font-semibold').first().text());
      if (!label) return;
      const free = locked ? oneLine(a.find('.text-right').first().text()).replace(/^Free on\s*/i, '') : '';
      rows.push({ id, label, locked, free, time: timeOf(a.find('span.text-xs').first().text()) });
    });
    return rows;
  }

  async getChapters(mangaId) {
    const slug = slugOf(`/comic/${mangaId}`);
    if (!slug) throw new Error('Rinko Comics: unknown title id');
    const h = await this.titlePage(slug);
    const $ = cheerio.load(h);
    const rows = this.rowsOf(h, slug);
    const total = Number($('#tab-chapters span').first().text().replace(/\D/g, '')) || rows.length;
    const nonce = (/comicworld_ajax\s*=\s*\{[^}]*"nonce"\s*:\s*"([A-Za-z0-9]+)"/.exec(h) || [])[1];
    const comicId = $('#cwMoreChapters, #bookmarkComicBtn').first().attr('data-comic-id');
    if (rows.length < total && nonce && comicId) {
      const offsets = [];
      for (let offset = rows.length; offset < total; offset += 20) offsets.push(offset);
      const parts = new Array(offsets.length);
      let next = 0;
      const worker = async () => {
        while (next < offsets.length) {
          const at = next++;
          const body = `action=load_more_chapters&nonce=${nonce}&comic_id=${encodeURIComponent(comicId)}&offset=${offsets[at]}&order=desc&ui=v2`;
          const response = await this.send({
            url: `${SITE}/wp-admin/admin-ajax.php`,
            method: 'POST',
            headers: { 'User-Agent': UA, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'XMLHttpRequest' },
            body,
          });
          if (response.status < 200 || response.status >= 300) throw new Error(`Rinko Comics: HTTP ${response.status} for the chapter list`);
          const json = JSON.parse(String(response.data || '{}'));
          parts[at] = json && json.success && json.data ? this.rowsOf(json.data.html, slug) : [];
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      parts.forEach((p) => rows.push(...p));
    }
    const seen = new Set();
    const chapters = [];
    const count = rows.length;
    rows.forEach((row, index) => {
      if (seen.has(row.id)) return;
      seen.add(row.id);
      const num = /(\d+(?:\.\d+)?)/.exec(row.label);
      const number = num ? Number(num[1]) : count - index;
      const chapter = { id: row.id, name: row.locked ? `${row.label} (Locked${row.free ? `, free ${row.free}` : ''})` : row.label, number };
      if (row.time !== undefined) chapter.time = row.time;
      chapters.push(chapter);
    });
    chapters.sort((a, b) => b.number - a.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const slug = slugOf(`/comic/${mangaId}`);
    const id = chapterSlugOf(`/chapter/${chapterId}`);
    if (!id) throw new Error('Rinko Comics: unknown chapter');
    const h = await this.html(`/chapter/${encodeURIComponent(id)}/`);
    const pages = pageUrlsOf(h);
    if (pages === null) {
      const free = (/becomes free on ([A-Za-z]+ \d{1,2})/.exec(h) || [])[1];
      throw new Error(`Rinko Comics: this chapter is locked${free ? ` until ${free}` : ''} (paid early access)`);
    }
    if (!pages.length) throw new Error('Rinko Comics has no pages for this chapter');
    return { id: String(chapterId), mangaId: slug, pages };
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
