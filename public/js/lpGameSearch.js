/* Name search for the game lists. Game pages don't load this script. */
(function () {
    'use strict';

    const form = document.querySelector('[data-lp-game-search]');
    if (!form) return;
    const searchButton = document.querySelector('.lp-list-search-button');
    const field = form.querySelector('input[type="search"]');
    const clear = form.querySelector('button');
    const status = document.querySelector('.lp-game-search-status');
    const home = document.getElementById('gameCards');
    const results = document.getElementById(field.getAttribute('aria-controls'));
    const groups = results.querySelectorAll('[data-game-group]');
    const namesByCard = new WeakMap();
    const copy = {
        en: ['Search by game name', 'Clear search', 'No games found.'],
        ko: ['게임 이름 검색', '검색어 지우기', '검색 결과가 없습니다.'],
        ja: ['ゲーム名で検索', '検索語を消去', '該当するゲームがありません。'],
        zh: ['按游戏名称搜索', '清除搜索', '未找到游戏。'],
        es: ['Busca por nombre', 'Borrar búsqueda', 'No se encontraron juegos.'],
        pt: ['Busque pelo nome do jogo', 'Limpar busca', 'Nenhum jogo encontrado.'],
        de: ['Spielnamen suchen', 'Suche leeren', 'Keine Spiele gefunden.'],
        fr: ['Rechercher par nom de jeu', 'Effacer la recherche', 'Aucun jeu trouvé.'],
        ru: ['Поиск по названию игры', 'Очистить поиск', 'Игры не найдены.'],
        ar: ['ابحث باسم اللعبة', 'امسح البحث', 'لم يتم العثور على ألعاب.'],
        hi: ['गेम के नाम से खोजें', 'खोज मिटाएँ', 'कोई गेम नहीं मिला।'],
        th: ['ค้นหาตามชื่อเกม', 'ล้างการค้นหา', 'ไม่พบเกม'],
        id: ['Cari berdasarkan nama game', 'Hapus pencarian', 'Game tidak ditemukan.'],
        vi: ['Tìm theo tên trò chơi', 'Xóa tìm kiếm', 'Không tìm thấy trò chơi.'],
        tr: ['Oyun adına göre ara', 'Aramayı temizle', 'Oyun bulunamadı.']
    };

    const style = document.createElement('style');
    style.textContent = [
        '.lp-game-search{display:grid;grid-template-columns:18px minmax(0,1fr) auto;align-items:center;gap:8px;',
        'width:min(100%,520px);min-height:44px;margin:0 auto;padding-inline:12px 0;border:1px solid #ffffff33;',
        'border-radius:10px;background:#14192c;color:#f8fafc}',
        '.lp-game-search:focus-within{border-color:#ffe66d;box-shadow:0 0 0 1px #ffe66d}',
        '.lp-game-search input{width:100%;min-width:0;min-height:42px;padding:0 4px 0 0;border:0;outline:0;',
        'appearance:none;background:transparent;color:inherit;font:500 1rem/1.25 system-ui,sans-serif}',
        '.lp-game-search input:focus-visible{outline:0}',
        '.lp-game-search input::placeholder{color:#b6bbcd}',
        '.lp-game-search input::-webkit-search-cancel-button{display:none}',
        '.lp-game-search button{width:44px;height:42px;border:0;border-radius:8px;background:transparent;color:inherit;',
        'font:500 23px/1 system-ui,sans-serif;cursor:pointer;touch-action:manipulation}',
        '.lp-game-search button:focus-visible{outline:2px solid #ffe66d;outline-offset:-3px}',
        '.lp-search-icon{position:relative;width:12px;height:12px;border:2px solid currentColor;border-radius:50%}',
        '.lp-search-icon::after{content:"";position:absolute;top:9px;left:8px;width:6px;height:2px;',
        'border-radius:2px;background:currentColor;transform:rotate(45deg);transform-origin:left}',
        '.lp-game-search .lp-search-icon{color:#bac2dd}',
        '.lp-list-search-button .lp-search-icon{margin:-3px 3px 0 0}',
        '.lp-game-search[hidden],.lp-game-search button[hidden],#gameCards .game-card[hidden],',
        '#directoryGameCards :is(.card,[data-game-group])[hidden]{display:none}',
        '.lp-game-search-status{width:100%;margin:0;color:#bac2dd;text-align:center;font-size:.875rem}',
        '.lp-game-search-status:empty{position:absolute}',
        '[data-lp-catalog-directory] .lp-game-search{margin-bottom:12px}',
        '[data-lp-catalog-directory] .lp-game-search-status:not(:empty){margin-bottom:12px}'
    ].join('');
    document.head.appendChild(style);

    function searchKey(text) {
        return text.normalize('NFKD').toLowerCase()
            .replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{M}\p{N}]/gu, '');
    }

    function namesFor(card) {
        if (!namesByCard.has(card)) {
            const title = card.querySelector('.game-name,.nm').textContent;
            const slug = card.pathname.split('/').filter(Boolean).pop();
            namesByCard.set(card, [title, card.dataset.searchName || '', slug].map(searchKey));
        }
        return namesByCard.get(card);
    }

    function applySearch() {
        const lang = document.documentElement.lang.toLowerCase().split('-')[0];
        const [label, clearLabel, empty] = copy[lang] || copy.en;
        form.setAttribute('aria-label', label);
        field.setAttribute('aria-label', label);
        field.placeholder = label;
        searchButton.setAttribute('aria-label', label);
        searchButton.title = label;
        clear.setAttribute('aria-label', clearLabel);
        form.hidden = !!home && home.dataset.cat !== 'all';
        clear.hidden = !field.value;
        if (form.hidden) {
            status.textContent = '';
            return;
        }

        const query = field.value.trim();
        const key = searchKey(query);
        const visible = [];
        results.querySelectorAll('a.game-card,a.card').forEach(card => {
            const matches = !query || (!!key && namesFor(card).some(name => name.includes(key)));
            if (card.hidden === matches) card.hidden = !matches;
            if (matches) visible.push(card);
        });
        if (home) window.centerGameCards(visible);
        groups.forEach(group => { group.hidden = !group.querySelector('.card:not([hidden])'); });
        status.textContent = query && !visible.length ? empty : '';
    }

    function syncFromAddress() {
        const query = new URLSearchParams(location.search).get(field.name) || '';
        if (field.value !== query) field.value = query.slice(0, field.maxLength);
        applySearch();
    }

    function updateSearch() {
        const url = new URL(location.href);
        const query = field.value.trim();
        if (query) {
            url.searchParams.set(field.name, query);
            if (home) url.hash = 'gamesGrid';
        } else {
            url.searchParams.delete(field.name);
        }
        if (url.href !== location.href) {
            try { history.replaceState(history.state, '', url); } catch (_) {}
        }
        applySearch();
    }

    function clearSearch() {
        field.value = '';
        updateSearch();
        field.focus({preventScroll:true});
    }

    searchButton.addEventListener('click', () => {
        if (home && home.dataset.cat !== 'all') {
            document.querySelector('#lpCats [data-cat="all"]').click();
        }
        if (!home && location.hash !== '#all-games') {
            const url = new URL(location.href);
            url.hash = 'all-games';
            try { history.replaceState(history.state, '', url); } catch (_) {}
            window.dispatchEvent(new Event('hashchange'));
        }
        form.scrollIntoView({block:'start', behavior:'instant'});
        // Focus during the tap so touch browsers can bring up the keyboard.
        field.focus({preventScroll:true});
    });

    form.addEventListener('submit', event => {
        event.preventDefault();
        updateSearch();
        if (matchMedia('(pointer:coarse)').matches) field.blur();
    });
    field.addEventListener('input', event => { if (!event.isComposing) updateSearch(); });
    field.addEventListener('compositionend', updateSearch);
    field.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || event.isComposing || !field.value) return;
        event.preventDefault();
        event.stopPropagation();
        clearSearch();
    });
    clear.addEventListener('click', clearSearch);
    document.addEventListener('lp:catalogrender', syncFromAddress);
    window.addEventListener('pageshow', syncFromAddress);
    if (!home) {
        document.querySelector('.lp-directory-cats').addEventListener('click', event => {
            if (!event.target.closest('a') || event.button !== 0 || event.ctrlKey || event.metaKey) return;
            field.value = '';
            updateSearch();
        });
        window.addEventListener('hashchange', syncFromAddress);
    }
    syncFromAddress();
    searchButton.hidden = false;
})();
