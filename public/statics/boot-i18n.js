/* Localizes the boot splash and static document metadata before Vue mounts. */
(function () {
  var HTML_LANG = {"en":"en","es":"es","fr":"fr","de":"de","pt":"pt-BR","ja":"ja","ko":"ko","zh":"zh-Hans","ru":"ru","uk":"uk","tr":"tr","id":"id","it":"it","nl":"nl","pl":"pl","vi":"vi"}
  var ALIASES = {"en":"en","es":"es","fr":"fr","de":"de","pt":"pt","ja":"ja","ko":"ko","zh":"zh","ru":"ru","uk":"uk","tr":"tr","id":"id","in":"id","it":"it","nl":"nl","pl":"pl","vi":"vi"}
  var UNSIMPLIFIED_CHINESE = ['zh-hant', 'zh-tw', 'zh-hk', 'zh-mo']
  var KEY = 'banksia_locale'
  function supportedLocale (value) {
    var tag = String(value || '').trim().toLowerCase().replace(/_/g, '-')
    if (!tag) return ''
    if (UNSIMPLIFIED_CHINESE.indexOf(tag) !== -1 || tag.indexOf('zh-hant') === 0 || tag.indexOf('zh-tw') === 0 || tag.indexOf('zh-hk') === 0 || tag.indexOf('zh-mo') === 0) return 'en'
    if (ALIASES[tag]) return ALIASES[tag]
    var base = tag.split('-')[0]
    return ALIASES[base] || ''
  }
  function pickLocale () {
    try {
      var stored = window.localStorage.getItem(KEY)
      if (stored) return supportedLocale(stored) || 'en'
    } catch (error) {}
    var languages = window.navigator && window.navigator.languages && window.navigator.languages.length ? window.navigator.languages : [window.navigator && window.navigator.language]
    for (var i = 0; i < languages.length; i++) {
      var resolved = supportedLocale(languages[i])
      if (resolved) return resolved
    }
    return 'en'
  }
  var MESSAGES = {"en":{"boot.loading":"Loading Banksia…", "boot.poweredBy":"Powered by Hive", "meta.title":"Banksia — Hive block explorer", "meta.description":"A fast, local-first explorer, wallet and creator toolkit for the Hive blockchain: blocks, accounts, posts, communities, governance, markets, tokens and Lightning."},"es":{"boot.loading":"Cargando Banksia…", "boot.poweredBy":"Con tecnología de Hive", "meta.title":"Banksia — explorador de bloques de Hive", "meta.description":"Un explorador rápido y con prioridad local, billetera y kit de herramientas para creadores de la cadena de bloques Hive: bloques, cuentas, publicaciones, comunidades, gobernanza, mercados, tokens y Lightning."},"fr":{"boot.loading":"Chargement de Banksia…", "boot.poweredBy":"Propulsé par Hive", "meta.title":"Banksia — Explorateur de blocs Hive", "meta.description":"Un explorateur, un portefeuille et une boîte à outils de créateur rapides et pensés local-first pour la blockchain Hive : blocs, comptes, publications, communautés, gouvernance, marchés, jetons et Lightning."},"de":{"boot.loading":"Banksia wird geladen…", "boot.poweredBy":"Bereitgestellt von Hive", "meta.title":"Banksia — Hive-Block-Explorer", "meta.description":"Ein schneller, lokal-first Explorer, Wallet und Creator-Toolkit für die Hive-Blockchain: Blöcke, Konten, Beiträge, Communities, Governance, Märkte, Tokens und Lightning."},"pt":{"boot.loading":"Carregando o Banksia…", "boot.poweredBy":"Desenvolvido com a Hive", "meta.title":"Banksia — explorador de blocos da Hive", "meta.description":"Um explorador rápido, com prioridade local, carteira e conjunto de ferramentas para criadores da blockchain Hive: blocos, contas, publicações, comunidades, governança, mercados, tokens e Lightning."},"ja":{"boot.loading":"Banksia を読み込み中…", "boot.poweredBy":"Hive による提供", "meta.title":"Banksia — Hive ブロックエクスプローラー", "meta.description":"Hive ブロックチェーン向けの高速かつローカルファーストなエクスプローラー、ウォレット、クリエイターツールキット：ブロック、アカウント、投稿、コミュニティ、ガバナンス、マーケット、トークン、Lightning。"},"ko":{"boot.loading":"Banksia 불러오는 중…", "boot.poweredBy":"Hive 기반", "meta.title":"Banksia — Hive 블록 탐색기", "meta.description":"Hive 블록체인을 위한 빠르고 로컬 우선의 탐색기, 지갑 및 크리에이터 툴킷: 블록, 계정, 게시물, 커뮤니티, 거버넌스, 마켓, 토큰 및 Lightning."},"zh":{"boot.loading":"正在加载 Banksia…", "boot.poweredBy":"由 Hive 提供支持", "meta.title":"Banksia — Hive 区块浏览器", "meta.description":"面向 Hive 区块链的快速、本地优先的浏览器、钱包与创作者工具包：区块、账户、帖子、社区、治理、市场、代币和 Lightning。"},"ru":{"boot.loading":"Загрузка Banksia…", "boot.poweredBy":"Работает на Hive", "meta.title":"Banksia — обозреватель блоков Hive", "meta.description":"Быстрый локально-ориентированный обозреватель, кошелёк и инструментарий автора для блокчейна Hive: блоки, аккаунты, посты, сообщества, управление, рынки, токены и Lightning."},"uk":{"boot.loading":"Завантаження Banksia…", "boot.poweredBy":"Працює на Hive", "meta.title":"Banksia — оглядач блоків Hive", "meta.description":"Швидкий локальний оглядач, гаманець і набір інструментів для творців для блокчейну Hive: блоки, облікові записи, публікації, спільноти, управління, ринки, токени та Lightning."},"tr":{"boot.loading":"Banksia yükleniyor…", "boot.poweredBy":"Hive tarafından destekleniyor", "meta.title":"Banksia — Hive blok gezgini", "meta.description":"Hive blok zinciri için hızlı, yerel öncelikli bir gezgin, cüzdan ve içerik üretici araç seti: bloklar, hesaplar, gönderiler, topluluklar, yönetişim, piyasalar, tokenler ve Lightning."},"id":{"boot.loading":"Memuat Banksia…", "boot.poweredBy":"Didukung oleh Hive", "meta.title":"Banksia — Penjelajah blok Hive", "meta.description":"Penjelajah, dompet, dan perangkat kreator yang cepat dan mengutamakan lokal untuk blockchain Hive: blok, akun, postingan, komunitas, tata kelola, pasar, token, dan Lightning."},"it":{"boot.loading":"Caricamento di Banksia…", "boot.poweredBy":"Powered by Hive", "meta.title":"Banksia — Esploratore di blocchi Hive", "meta.description":"Un esploratore, wallet e toolkit per creatori veloce e local-first per la blockchain Hive: blocchi, account, post, community, governance, mercati, token e Lightning."},"nl":{"boot.loading":"Banksia laden…", "boot.poweredBy":"Mogelijk gemaakt door Hive", "meta.title":"Banksia — Hive-blokverkenner", "meta.description":"Een snelle, local-first verkenner, wallet en toolkit voor makers voor de Hive-blockchain: blokken, accounts, posts, communities, governance, markten, tokens en Lightning."},"pl":{"boot.loading":"Wczytywanie Banksia…", "boot.poweredBy":"Obsługiwane przez Hive", "meta.title":"Banksia — eksplorator bloków Hive", "meta.description":"Szybki eksplorator, portfel i zestaw narzędzi dla twórców w blockchainie Hive, działające przede wszystkim lokalnie: bloki, konta, posty, społeczności, zarządzanie, rynki, tokeny i Lightning."},"vi":{"boot.loading":"Đang tải Banksia…", "boot.poweredBy":"Được cung cấp bởi Hive", "meta.title":"Banksia — Trình khám phá khối Hive", "meta.description":"Trình khám phá, ví và bộ công cụ nhà sáng tạo nhanh, ưu tiên cục bộ cho blockchain Hive: khối, tài khoản, bài viết, cộng đồng, quản trị, thị trường, token và Lightning."}}
  var DEFAULT_TITLE = "Banksia — Hive block explorer"
  var DEFAULT_DESCRIPTION = "A fast, local-first explorer, wallet and creator toolkit for the Hive blockchain: blocks, accounts, posts, communities, governance, markets, tokens and Lightning."
  function setMeta (selector, value) {
    var node = document.querySelector(selector)
    if (node) node.setAttribute('content', value)
  }
  function apply () {
    var locale = pickLocale()
    var dict = MESSAGES[locale] || MESSAGES.en
    document.documentElement.lang = HTML_LANG[locale] || 'en'
    var nodes = document.querySelectorAll('[data-i18n]')
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute('data-i18n')
      if (dict[key] !== undefined) nodes[i].textContent = dict[key]
    }
    if (locale !== 'en') {
      if (!document.title || document.title === DEFAULT_TITLE) document.title = dict['meta.title']
      var description = dict['meta.description']
      var meta = document.querySelector('meta[name="description"]')
      if (meta && meta.getAttribute('content') === DEFAULT_DESCRIPTION) setMeta('meta[name="description"]', description)
      var ogTitle = document.querySelector('meta[property="og:title"]')
      if (ogTitle && ogTitle.getAttribute('content') === DEFAULT_TITLE) setMeta('meta[property="og:title"]', dict['meta.title'])
      var ogDescription = document.querySelector('meta[property="og:description"]')
      if (ogDescription && ogDescription.getAttribute('content') === DEFAULT_DESCRIPTION) setMeta('meta[property="og:description"]', description)
      var ogAlt = document.querySelector('meta[property="og:image:alt"]')
      if (ogAlt && ogAlt.getAttribute('content') === DEFAULT_TITLE) setMeta('meta[property="og:image:alt"]', dict['meta.title'])
      var twitterTitle = document.querySelector('meta[name="twitter:title"]')
      if (twitterTitle && twitterTitle.getAttribute('content') === DEFAULT_TITLE) setMeta('meta[name="twitter:title"]', dict['meta.title'])
      var twitterDescription = document.querySelector('meta[name="twitter:description"]')
      if (twitterDescription && twitterDescription.getAttribute('content') === DEFAULT_DESCRIPTION) setMeta('meta[name="twitter:description"]', description)
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply)
  else apply()
})()
