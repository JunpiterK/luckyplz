/* Site-wide friends and chat. The launcher stays in the physical viewport even
   when a game rotates its body or opens a native fullscreen dialog. */
(() => {
    if (window.LpMessengerBar) return;
    const version = new URL(document.currentScript.src).search;
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = '/css/lp-messenger.css' + version;
    document.head.append(style);

    const words = {
        en: ['Messenger','Friends','Message','Follow','Online','Offline','Do not disturb','Friend requests','That room is no longer open.','Connection failed. Try again.','Minimize','Back to friends','Send','Write a message','Invite to a game','No friends yet.','Add friends','Sign in to chat','Loading…','No messages yet.','This message was deleted.','Attachment','All messages','Accept','Retry','See older messages','New messages'],
        ko: ['메신저','친구','대화','따라가기','온라인','오프라인','방해 금지','친구 요청','지금은 이 방에 참가할 수 없어요.','연결하지 못했어요. 다시 시도해 주세요.','접기','친구 목록으로','보내기','메시지 입력','게임 초대','아직 추가한 친구가 없어요.','친구 추가','로그인하고 대화하기','불러오는 중…','첫 메시지를 보내 보세요.','삭제된 메시지예요.','첨부 파일','전체 메시지','수락','다시 시도','이전 메시지 보기','새 메시지'],
        ja: ['メッセンジャー','フレンド','チャット','ついていく','オンライン','オフライン','取り込み中','フレンド申請','現在、このルームには参加できません。','接続に失敗しました。もう一度お試しください。','最小化','フレンド一覧へ','送信','メッセージを入力','ゲームに招待','フレンドはまだいません。','フレンドを追加','ログインしてチャット','読み込み中…','最初のメッセージを送りましょう。','削除されたメッセージです。','添付ファイル','すべてのメッセージ','承認','再試行','以前のメッセージ','新着メッセージ'],
        zh: ['聊天','好友','发消息','跟随加入','在线','离线','请勿打扰','好友请求','当前无法加入这个房间。','连接失败，请重试。','收起','返回好友列表','发送','输入消息','邀请玩游戏','还没有好友。','添加好友','登录后聊天','正在加载…','发送第一条消息吧。','消息已删除。','附件','全部消息','接受','重试','查看更早的消息','新消息'],
        es: ['Mensajería','Amigos','Chat','Seguir','En línea','Sin conexión','No molestar','Solicitudes','Ya no se puede entrar en esta sala.','Error de conexión. Inténtalo de nuevo.','Minimizar','Volver a amigos','Enviar','Escribe un mensaje','Invitar a jugar','Todavía no tienes amigos.','Añadir amigos','Inicia sesión para chatear','Cargando…','Envía el primer mensaje.','Mensaje eliminado.','Archivo adjunto','Todos los mensajes','Aceptar','Reintentar','Ver mensajes anteriores','Mensajes nuevos'],
        pt: ['Mensagens','Amigos','Conversar','Seguir','Online','Offline','Não perturbe','Pedidos de amizade','Esta sala não está mais disponível.','Falha na conexão. Tente novamente.','Minimizar','Voltar aos amigos','Enviar','Escreva uma mensagem','Convidar para jogar','Você ainda não tem amigos.','Adicionar amigos','Entre para conversar','Carregando…','Envie a primeira mensagem.','Mensagem excluída.','Anexo','Todas as mensagens','Aceitar','Tentar de novo','Ver mensagens anteriores','Novas mensagens']
    };
    function locale() {
        const q = new URLSearchParams(location.search).get('lang');
        let saved;
        try { saved = localStorage.getItem('luckyplz_lang'); } catch (_) {}
        const code = (q || saved || document.documentElement.lang || navigator.language || 'en').toLowerCase().split('-')[0];
        return words[code] ? code : 'en';
    }
    const addCopy = {
        en:['BattleTag or nickname','Send request','Friend request sent.','Check the BattleTag or nickname and try again.'],
        ko:['배틀태그 또는 닉네임','요청 보내기','친구 요청을 보냈어요.','배틀태그나 닉네임을 확인하고 다시 시도해 주세요.'],
        ja:['バトルタグまたはニックネーム','申請する','フレンド申請を送りました。','バトルタグかニックネームを確認してもう一度お試しください。'],
        zh:['玩家标签或昵称','发送请求','好友请求已发送。','请确认玩家标签或昵称后重试。'],
        es:['BattleTag o apodo','Enviar solicitud','Solicitud enviada.','Comprueba el BattleTag o el apodo y vuelve a intentarlo.'],
        pt:['BattleTag ou apelido','Enviar pedido','Pedido enviado.','Confira a BattleTag ou o apelido e tente novamente.']
    };
    // Specific RPC errors from send_friend_request: not_found, ambiguous, cannot_friend_self, already_friends, already_requested, blocked.
    const addErrors = {
        en:{not_found:'No one matches that.',ambiguous:'Several people match. Use the full BattleTag.',cannot_friend_self:'That is you.',already_friends:'Already friends.',already_requested:'Request already sent.',blocked:'You cannot add this person.'},
        ko:{not_found:'찾을 수 없어요.',ambiguous:'같은 닉네임이 여럿이에요. 배틀태그를 입력해 주세요.',cannot_friend_self:'내 계정이에요.',already_friends:'이미 친구예요.',already_requested:'이미 요청을 보냈어요.',blocked:'추가할 수 없는 상대예요.'},
        ja:{not_found:'見つかりませんでした。',ambiguous:'同じ名前が複数います。バトルタグを入力してください。',cannot_friend_self:'自分のアカウントです。',already_friends:'すでにフレンドです。',already_requested:'申請済みです。',blocked:'追加できない相手です。'},
        zh:{not_found:'找不到这个玩家。',ambiguous:'有多个同名玩家，请输入完整标签。',cannot_friend_self:'这是你自己。',already_friends:'已经是好友。',already_requested:'已发送过请求。',blocked:'无法添加此人。'},
        es:{not_found:'No se encontró a nadie.',ambiguous:'Hay varias personas. Usa el BattleTag completo.',cannot_friend_self:'Eres tú.',already_friends:'Ya sois amigos.',already_requested:'Solicitud ya enviada.',blocked:'No puedes añadir a esta persona.'},
        pt:{not_found:'Ninguém encontrado.',ambiguous:'Há várias pessoas. Use a BattleTag completa.',cannot_friend_self:'Esse é você.',already_friends:'Vocês já são amigos.',already_requested:'Pedido já enviado.',blocked:'Não dá para adicionar esta pessoa.'}
    };
    const addFailure = result => addErrors[locale()][result?.error] || addCopy[locale()][3];
    // My presence: online, do not disturb, or appear offline (friends see me as offline).
    const statusCopy = {
        en:['My status','Online','Do not disturb','Appear offline'],
        ko:['내 상태','온라인','방해 금지','오프라인으로 표시'],
        ja:['ステータス','オンライン','取り込み中','オフライン表示'],
        zh:['我的状态','在线','请勿打扰','隐身'],
        es:['Mi estado','En línea','No molestar','Aparecer sin conexión'],
        pt:['Meu status','Online','Não perturbe','Aparecer offline']
    };
    const statusKeys = ['online','dnd','offline'];
    // One line under "Appear offline": hiding cannot cover a room you join (the roster shows you there).
    const statusHint = {
        en:'You are still visible to people in a room you join.',
        ko:'방에 들어가면 그 방 사람들에게는 보여요',
        ja:'部屋に入ると、その部屋の人には見えます。',
        zh:'进入房间后，房间里的人仍能看到你。',
        es:'Si entras en una sala, la gente de esa sala te verá.',
        pt:'Se você entrar numa sala, as pessoas da sala vão te ver.'
    };
    const t = i => words[locale()][i];
    const libraryCopy = {
        en: ['All','Direct','Groups','Friends','Search chats or friends','New group','Group name','Choose friends','Create group','Cancel','No matches','No group chats yet.','Choose a conversation','Members','Maximize','Restore','Conversations','Open full messenger','Chat with a friend','You','Up to 50 friends','Select a friend before creating a group.'],
        ko: ['전체','개인','단체','친구','대화방 또는 친구 검색','단체방 만들기','단체방 이름','함께할 친구','만들기','취소','검색 결과가 없어요.','아직 참여한 단체방이 없어요.','목록에서 대화를 선택하세요','참여 인원','최대화','이전 크기로','대화 목록','전체 메신저 열기','친구와 대화하기','나','친구 최대 50명','친구를 선택한 뒤 단체방을 만들어 주세요.'],
        ja: ['すべて','個人','グループ','フレンド','チャット・フレンドを検索','グループ作成','グループ名','フレンドを選択','作成','キャンセル','見つかりませんでした。','参加中のグループはありません。','会話を選んでください','参加人数','最大化','元のサイズ','チャット一覧','メッセンジャーを開く','フレンドとチャット','自分','最大50人','フレンドを選択してください。'],
        zh: ['全部','私聊','群聊','好友','搜索聊天或好友','新建群聊','群名','选择好友','创建','取消','没有搜索结果','暂时没有群聊','选择一个会话','成员','最大化','还原','会话列表','打开完整聊天页面','与好友聊天','我','最多50位好友','请先选择好友。'],
        es: ['Todo','Directos','Grupos','Amigos','Buscar chats o amigos','Nuevo grupo','Nombre del grupo','Elegir amigos','Crear','Cancelar','Sin resultados','Aún no tienes grupos.','Elige una conversación','Miembros','Maximizar','Restaurar','Conversaciones','Abrir mensajería','Chatear con un amigo','Tú','Hasta 50 amigos','Elige un amigo para crear el grupo.'],
        pt: ['Tudo','Diretas','Grupos','Amigos','Buscar conversas ou amigos','Novo grupo','Nome do grupo','Escolher amigos','Criar','Cancelar','Nenhum resultado','Você ainda não participa de grupos.','Escolha uma conversa','Participantes','Maximizar','Restaurar','Conversas','Abrir mensagens','Conversar com um amigo','Você','Até 50 amigos','Escolha um amigo para criar o grupo.']
    };
    const libraryKeys = ['all','dm','group','friends','search','newGroup','groupName','chooseFriends','create','cancel','noMatch','noGroups','chooseChat','members','maximize','restore','conversations','fullMessenger','startChat','you','memberLimit','chooseFirst'];
    const libraryLabel = key => libraryCopy[locale()][libraryKeys.indexOf(key)];
    function el(tag, cls, text) {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text) node.textContent = text;
        return node;
    }
    function btn(text, action, cls) {
        const b = el('button', cls, text);
        b.type = 'button';
        b.addEventListener('click', action);
        return b;
    }
    function link(text, url) {
        const a = el('a','lp-m-link',text);
        a.href = url;
        return a;
    }
    const sources = new Map();
    function script(path, available) {
        if (available()) return Promise.resolve();
        if (sources.has(path)) return sources.get(path);
        const found = Array.from(document.scripts).find(s => s.src && new URL(s.src).pathname === path);
        const s = found || el('script');
        const pending = new Promise((resolve,reject) => {
            s.addEventListener('load', () => available() ? resolve() : reject(new Error(path)), {once:true});
            s.addEventListener('error', () => reject(new Error(path)), {once:true});
            if (!found) { s.src = path + (path.startsWith('/js/') ? version : ''); document.head.append(s); }
        }).catch(err => { if (!found) s.remove(); sources.delete(path); throw err; });
        sources.set(path,pending);
        return pending;
    }
    async function standaloneSocial() {
        await script('/vendor/supabase.min.js', () => !!window.supabase);
        await script('/js/supabase-config.js', () => typeof getSupabase === 'function');
        await Promise.all(['LpSocial','LpGames','LpPresence','LpInvite'].map(name =>
            script('/js/' + name[0].toLowerCase() + name.slice(1) + '.js', () => !!window[name])));
    }
    window.lpGameSocialReady ??= standaloneSocial;
    async function ready() {
        if (window.lpMemberNotifyReady) await window.lpMemberNotifyReady();
        else {
            await standaloneSocial();
            await script('/js/lpNotify.js', () => !!window.LpNotify);
        }
        updateCounts(LpNotify.getCounts());
    }
    function hasSession() {
        try { return Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k)); } catch (_) { return false; }
    }

    const launcher = el('button','lp-m-launcher');
    launcher.type = 'button';
    launcher.id = 'lpMessengerLauncher';
    launcher.setAttribute('aria-controls','lpMessengerSheet');
    launcher.setAttribute('aria-haspopup','dialog');
    launcher.setAttribute('aria-expanded','false');
    const icon = el('span','lp-m-icon');
    icon.setAttribute('aria-hidden','true');
    const badge = el('span','lp-m-badge');
    launcher.append(icon,badge);
    const sheet = el('dialog','lp-m-sheet');
    sheet.id = 'lpMessengerSheet';
    sheet.setAttribute('aria-labelledby','lpMessengerTitle');
    const header = el('header','lp-m-head'), title = el('h2'), caption = el('small');
    title.id = 'lpMessengerTitle';
    const back = btn('‹', () => { openRevision++; selectedIntent = null; select(null); filterButtons.get(tab)?.focus({preventScroll:true}); }, 'lp-m-tool');
    const close = btn('−',collapse,'lp-m-tool');
    const maximize = btn('', () => {
        sheet.dataset.maximized = String(sheet.dataset.maximized !== 'true');
        try { sessionStorage.setItem('lp_messenger_maximized',sheet.dataset.maximized); } catch (_) {}
        paint(); updateViewport();
    }, 'lp-m-tool lp-m-size');
    maximize.id = 'lpMessengerMaximize';
    try { sheet.dataset.maximized = String(sessionStorage.getItem('lp_messenger_maximized') === 'true'); } catch (_) {}
    const brand = el('span','lp-m-brand');
    const brandIcon = el('span','lp-m-brand-icon');
    brandIcon.setAttribute('aria-hidden','true');
    brand.append(brandIcon);
    const heading = el('div','lp-m-title');
    // Status picker: one tap from the header opens three choices.
    const statusWrap = el('span','lp-m-mystatus');
    const statusBtn = el('button','lp-m-mystatus-btn'), statusDot = el('span','lp-m-dot'), statusText = el('span','lp-m-mystatus-text');
    statusBtn.type = 'button'; statusBtn.id = 'lpMessengerStatus';
    statusBtn.setAttribute('aria-haspopup','menu'); statusBtn.setAttribute('aria-expanded','false'); statusBtn.setAttribute('aria-controls','lpMessengerStatusMenu');
    statusDot.setAttribute('aria-hidden','true');
    statusBtn.append(statusDot,statusText);
    const statusMenu = el('div','lp-m-statusmenu');
    statusMenu.id = 'lpMessengerStatusMenu'; statusMenu.setAttribute('role','menu'); statusMenu.hidden = true;
    const statusItems = new Map();
    for (const key of statusKeys) {
        const item = el('button','lp-m-statusitem'), dot = el('span','lp-m-dot'), label = el('span'), box = el('span','lp-m-statusbox');
        item.type = 'button'; item.setAttribute('role','menuitemradio'); item.dataset.status = key; dot.dataset.status = key; dot.setAttribute('aria-hidden','true');
        box.append(label);
        if (key === 'offline') { const hint = el('small','lp-m-statushint'); box.append(hint); item.hint = hint; }
        item.label = label;
        item.append(dot,box); statusItems.set(key,item); statusMenu.append(item);
        item.addEventListener('click',()=>chooseStatus(key));
    }
    statusWrap.append(statusBtn,statusMenu); statusWrap.hidden = true;
    // Overflow menu in the thread header: the only place Report lives, kept off the Send row on purpose.
    const moreWrap = el('span','lp-m-mystatus lp-m-more'), moreBtn = btn('⋯',()=>{ if (moreMenu.hidden) openMoreMenu(); else closeMoreMenu(true); },'lp-m-tool lp-m-morebtn');
    const moreMenu = el('div','lp-m-statusmenu');
    moreBtn.id = 'lpMessengerMore'; moreBtn.setAttribute('aria-haspopup','menu'); moreBtn.setAttribute('aria-expanded','false'); moreBtn.setAttribute('aria-controls','lpMessengerMoreMenu');
    moreMenu.id = 'lpMessengerMoreMenu'; moreMenu.setAttribute('role','menu'); moreMenu.hidden = true;
    moreWrap.append(moreBtn,moreMenu); moreWrap.hidden = true;
    heading.append(title,caption); header.append(back,brand,heading,statusWrap,moreWrap,maximize,close);
    const workspace = el('div','lp-m-workspace');
    const library = el('aside','lp-m-library');
    const searchBox = el('label','lp-m-search'), search = el('input');
    search.type = 'search'; search.autocomplete = 'off'; search.maxLength = 100;
    searchBox.append(search);
    const filters = el('nav','lp-m-filters');
    const filterButtons = new Map();
    for (const type of ['all','dm','group','friends']) {
        const button = btn('', () => switchTab(type), 'lp-m-filter');
        button.dataset.lpTab = type;
        filters.append(button); filterButtons.set(type,button);
    }
    const list = el('section','lp-m-list');
    const libraryFoot = el('div','lp-m-library-foot');
    const newGroup = btn('', () => showGroupForm(), 'lp-m-new-group');
    newGroup.dataset.lpAction = 'create-group';
    const fullMessenger = link('', '/messages/');
    libraryFoot.append(newGroup,fullMessenger);
    const groupForm = el('form','lp-m-group-form');
    const groupTitle = el('h3'), roomLabel = el('label'), roomName = el('input');
    roomName.name = 'roomName'; roomName.maxLength = 60; roomName.required = true; roomName.autocomplete = 'off';
    const nameLabel = el('span'); roomLabel.append(nameLabel,roomName);
    const memberField = el('fieldset'), legend = el('legend'), memberPicker = el('div','lp-m-picker');
    memberField.append(legend,memberPicker);
    const createActions = el('div','lp-m-form-actions');
    const createRoom = el('button','lp-m-send'), cancelRoom = btn('',()=>{ endGroupForm(); paint(true); newGroup.focus(); });
    createRoom.type = 'submit'; createActions.append(cancelRoom,createRoom);
    groupForm.append(groupTitle,roomLabel,memberField,createActions); groupForm.hidden = true;
    library.append(searchBox,filters,list,groupForm,libraryFoot);
    const thread = el('section','lp-m-thread');
    const log = el('div','lp-m-history');
    log.tabIndex = 0;
    const composer = el('form','lp-m-compose'), input = el('textarea'), send = el('button','lp-m-send');
    input.rows = 1; input.maxLength = 2000; input.enterKeyHint = 'enter';
    send.type = 'submit';
    composer.append(input,send); thread.append(log,composer);
    const status = el('div','lp-m-status');
    status.setAttribute('role','status');
    workspace.append(library,thread);
    sheet.append(header,workspace,status);
    document.documentElement.append(sheet);
    let owner = null, friends = [], counts = {unread:0,requests:0}, inbox = new Map();
    let groups = new Map(), groupsReady = false, groupsVersion = 0, tab = 'all';
    let friendsFailed = false, groupsFailed = false;
    let creatingGroup = false, createBusy = false, pickerKey = '', openRevision = 0;
    let expanded = false, selected = null, rosterReady = false, selectedIntent = null;
    let rowsVersion = 0, gen = 0, stopActivity = null, stopThread = null, poll = null;
    let loading = null, again = false, lastRead = '', busyJoin = false;
    let composing = false, compositionEnd = -Infinity, previousFocus = null, rosterKey = '';
    const drafts = new Map();
    let messages = new Map(), pendingRead = false, followTail = true, sendAfterComposition = false;
    const addForm = el('form','lp-m-add');
    const tagField = el('input');
    tagField.autocomplete = 'off'; tagField.autocapitalize = 'none'; tagField.spellcheck = false;
    tagField.placeholder = 'NovaFox#100001'; tagField.maxLength = 64; tagField.required = true;
    const requestButton = el('button'); requestButton.type = 'submit';
    addForm.append(tagField,requestButton);
    addForm.addEventListener('submit',async event=>{
        event.preventDefault();
        const uid = owner, tag = tagField.value.trim();
        if (!uid || !tag || requestButton.disabled) return;
        requestButton.disabled = true;
        try {
            const result = await LpSocial.sendFriendRequest(tag,{expectedUserId:uid});
            if (owner !== uid) return;
            report(result.ok ? addCopy[locale()][2] : addFailure(result));
            if (result.ok) { tagField.value = ''; await refreshFriends(); }
        } catch (_) { if (owner === uid) report(t(9)); }
        finally { if (owner === uid) requestButton.disabled = false; }
    });
    // The home pages keep one entry: the Chat button in their header.
    const homeEntry = document.getElementById('lpHomeMsgsBtn');
    // A landing page plays its game in a frame: the page around it owns the only
    // button (the frame would add a second one). The panel itself still opens here.
    const framed = (() => {
        try {
            const host = window.parent !== window && window.parent.document;
            return !!host && (host.readyState === 'loading' || !!host.querySelector('script[src*="/js/siteFooter.js"]'));
        } catch (_) { return false; }
    })();
    const elsewhere = !!homeEntry || framed;
    document.documentElement.classList.toggle('lp-frames-game',!!document.querySelector('iframe[src^="/games/"]'));

    // The popover sits outside the game's transformed coordinate system. Track
    // the rendered quarter-turn, including games which simulate landscape.
    const launcherHints = {
        en:'Hold and drag to move. Use arrow keys when focused.',
        ko:'길게 눌러 원하는 위치로 옮기세요. 키보드에서는 방향키로 옮길 수 있어요.',
        ja:'長押ししてドラッグ、またはフォーカス時に矢印キーで移動できます。',
        zh:'长按拖动或聚焦后按方向键移动。',
        es:'Mantén pulsado y arrastra, o usa las flechas al enfocar.',
        pt:'Pressione e arraste, ou use as setas com o botão em foco.'
    };
    const positionKey = 'lp_messenger_position_v1_';
    const savedPositions = {};
    let modalStack = [];
    let gesture = null, skipPointerClick = false, geometryFrame = 0;
    let syncQueued = false, promotePending = false;
    const attachmentObserver = new MutationObserver(() => {
        if (!launcher.isConnected || !launcher.parentElement?.matches('dialog:modal,:fullscreen')) queueLayer();
    });
    function rotationOf(surface) {
        const transform = getComputedStyle(surface).transform;
        if (!transform || transform === 'none') return 0;
        const matrix = new DOMMatrixReadOnly(transform);
        const turn = Math.round(Math.atan2(matrix.b,matrix.a) / (Math.PI/2));
        return turn === -2 ? 2 : turn;
    }
    function readPosition(mode) {
        if (!(mode in savedPositions)) {
            let point;
            try { point = JSON.parse(localStorage.getItem(positionKey+mode)); } catch (_) {}
            // A slow tap used to save the untouched default spot. That is not a
            // place the player chose, so it must not switch off the free spots.
            const still = point => point[0] > .985 && Math.abs(point[1]-(innerHeight*.46-8)/(innerHeight-62)) < .015;
            savedPositions[mode] = Array.isArray(point) && point.length===2 &&
                point.every(v => Number.isFinite(v) && v>=0 && v<=1) && !still(point) ? point : null;
        }
        return savedPositions[mode];
    }
    function bounds() {
        const viewport = window.visualViewport;
        const width = viewport?.width ?? innerWidth, height = viewport?.height ?? innerHeight;
        const surface = launcher.parentElement?.matches('dialog:modal') ? launcher.parentElement : document.body;
        const turn = rotationOf(surface);
        const mode = (Math.abs(turn) === 1 ? height > width : width > height) ? 'landscape' : 'portrait';
        const css = getComputedStyle(launcher);
        const safe = side => Math.max(8,parseFloat(css.getPropertyValue('--lp-m-safe-'+side)) || 0);
        const left = safe('left'), top = safe('top');
        return { x:(viewport?.offsetLeft || 0)+left, y:(viewport?.offsetTop || 0)+top,
            dx:Math.max(0,width-left-safe('right')-launcher.offsetWidth),
            dy:Math.max(0,height-top-safe('bottom')-launcher.offsetHeight), turn, mode };
    }
    // Convert fractions between game coordinates and physical viewport coordinates.
    function rotatePoint(point, turn) {
        const [x,y] = point;
        if (turn === 1) return [1-y,x];
        if (turn === -1) return [y,1-x];
        if (Math.abs(turn) === 2) return [1-x,1-y];
        return point;
    }
    function place(point, box) {
        const [x,y] = rotatePoint(point,box.turn);
        launcher.style.inset = (box.y+y*box.dy)+'px auto auto '+(box.x+x*box.dx)+'px';
    }
    function placeAt(x,y,box) {
        const fraction = (value,start,range) => range ? Math.max(0,Math.min(1,(value-start)/range)) : 0;
        const point = rotatePoint([fraction(x,box.x,box.dx),fraction(y,box.y,box.dy)],-box.turn);
        place(point,box);
        return point;
    }
    // Game pages: lpChrome.js picks a spot that covers no board cell or button.
    // It only ever replaces the shared default anchor of lp-messenger.css. A
    // game's own CSS anchor and a position saved by dragging always win.
    let spot = null, spotKey = '';
    function clearSpot() {
        launcher.style.removeProperty('--lp-m-size');
        delete launcher.dataset.spot;
    }
    function onDefaultAnchor() {
        const css = getComputedStyle(launcher);
        if (css.display === 'none' || css.visibility === 'hidden') return false;
        const top = launcher.computedStyleMap?.().get('top');
        if (top) return top.unit === 'percent' && Math.abs(top.value-46) < .01;
        const y = launcher.getBoundingClientRect().top;   // Firefox has no computedStyleMap
        return [window.innerHeight,document.documentElement.clientHeight].some(h=>Math.abs(y-h*.46) < 2);
    }
    function applySpot() {
        if (!spot || !onDefaultAnchor()) return;
        launcher.dataset.spot = spot.kind;
        if (spot.kind === 'fold') return;
        launcher.style.setProperty('--lp-m-size',spot.size+'px');
        launcher.style.inset = spot.y+'px auto auto '+spot.x+'px';
    }
    const launcherSpot = {
        // The shared default rect. null: a game anchor, a saved position or the
        // home header owns the launcher. undefined: it cannot be measured now.
        base() {
            if (elsewhere) return null;
            if (expanded || launcher.hidden || !launcher.isConnected || gesture?.dragging) return undefined;
            if (readPosition(bounds().mode)) return null;
            const inset = launcher.style.inset, size = launcher.style.getPropertyValue('--lp-m-size'), kind = launcher.dataset.spot;
            clearSpot();
            launcher.style.removeProperty('inset');
            const free = onDefaultAnchor(), r = launcher.getBoundingClientRect();
            if (inset) launcher.style.inset = inset;
            if (size) launcher.style.setProperty('--lp-m-size',size);
            if (kind) launcher.dataset.spot = kind;
            return free ? {x:r.left,y:r.top,size:r.width} : null;
        },
        // null = default anchor, {kind:'fold'} = kept inside the dock handle,
        // {kind,x,y,size} = physical viewport pixels.
        set(next) {
            const key = next ? JSON.stringify(next) : '';
            if (key === spotKey) return;
            spotKey = key; spot = next;
            layoutLauncher();
        },
        count: () => badge.hidden ? '' : badge.textContent
    };
    function layoutLauncher() {
        if (expanded || !launcher.isConnected || gesture?.dragging) return;
        clearSpot();
        const box = bounds();
        launcher.style.setProperty('--lp-m-turn',(90*box.turn)+'deg');
        const point = readPosition(box.mode);
        if (point) {
            place(point,box);
        } else {
            launcher.style.removeProperty('inset');
            applySpot();
            const v = window.visualViewport;
            // Preserve game-specific CSS anchors; clamp only when the on-screen
            // keyboard or zoom actually moves them outside the visible viewport.
            if (v && launcher.dataset.spot !== 'fold') {
                const r = launcher.getBoundingClientRect();
                if (r.x < v.offsetLeft || r.y < v.offsetTop ||
                    r.right > v.offsetLeft+v.width || r.bottom > v.offsetTop+v.height) {
                    placeAt(r.left,r.top,box);
                }
            }
        }
    }
    function queueLayout() {
        if (!geometryFrame) geometryFrame = requestAnimationFrame(()=>{
            geometryFrame = 0;
            layoutLauncher();
        });
    }
    function savePosition(box, point) {
        savedPositions[box.mode] = point;
        try { localStorage.setItem(positionKey+box.mode,JSON.stringify(point)); } catch (_) {}
    }
    function updateModalOrder(dialog) {
        const prior = modalStack.indexOf(dialog);
        if (prior !== -1) modalStack.splice(prior,1);
        if (dialog !== sheet && dialog.matches(':modal')) modalStack.push(dialog);
    }
    function moveLauncher(promote = false) {
        if (expanded || elsewhere) return;
        const fullscreen = document.fullscreenElement || document.webkitFullscreenElement;
        const liveModals = Array.from(document.querySelectorAll('dialog:modal')).filter(d=>d!==sheet);
        modalStack = modalStack.filter(d=>liveModals.includes(d));
        const top = modalStack.at(-1) ||
            (liveModals.length && (document.elementFromPoint(1,1)?.closest('dialog:modal') || liveModals.at(-1)));
        const container = top || fullscreen || document.documentElement;
        if (launcher.parentElement !== container) {
            cancelGesture();
            attachmentObserver.disconnect();
            container.append(launcher);
            // Native dialogs can be removed without firing close. Only watch
            // their ancestors instead of observing every mutation in a game.
            if (top || fullscreen) for (let n=container.parentElement;n;n=n.parentElement) {
                attachmentObserver.observe(n,{childList:true});
            }
        }
        if (launcher.showPopover) {
            launcher.setAttribute('popover','manual');
            try {
                if (promote && launcher.matches(':popover-open')) launcher.hidePopover();
                if (!launcher.matches(':popover-open')) launcher.showPopover();
            } catch (_) {}
        }
        layoutLauncher();
    }
    function queueLayer(promote = false) {
        promotePending ||= promote;
        if (syncQueued) return;
        syncQueued = true;
        queueMicrotask(() => {
            syncQueued = false;
            const lift = promotePending; promotePending = false;
            moveLauncher(lift);
        });
    }
    function cancelGesture() {
        if (!gesture) return;
        const g = gesture;
        gesture = null;
        clearTimeout(g.timer);
        delete launcher.dataset.dragging;
        try { if (launcher.hasPointerCapture(g.id)) launcher.releasePointerCapture(g.id); } catch (_) {}
        queueLayout();
    }
    const ownsEvent = event => event.target?.nodeType && launcher.contains(event.target);
    function onLauncherPointer(event) {
        const down = event.type === 'pointerdown';
        const g = gesture;
        if (!ownsEvent(event) && (!g || event.pointerId !== g.id)) return;
        event.stopImmediatePropagation();
        if (down) {
            if (!event.isPrimary || event.button !== 0 || g || expanded) return;
            skipPointerClick = false;
            const rect = launcher.getBoundingClientRect();
            const next = gesture = {id:event.pointerId, startX:event.clientX,startY:event.clientY,
                offsetX:event.clientX-rect.left,offsetY:event.clientY-rect.top,dragging:false};
            try { launcher.setPointerCapture(next.id); } catch (_) {}
            next.timer = setTimeout(()=>{
                if (gesture !== next || expanded) return;
                next.dragging = true;
                skipPointerClick = true;
                launcher.dataset.dragging = 'true';
            },420);
            return;
        }
        if (!g || event.pointerId !== g.id) return;
        if (event.type === 'pointermove') {
            const away = Math.hypot(event.clientX-g.startX,event.clientY-g.startY)>10;
            if (g.dragging) {
                g.moved ||= away;
                if (g.moved) placeAt(event.clientX-g.offsetX,event.clientY-g.offsetY,bounds());
            } else if (away) {
                clearTimeout(g.timer);
                skipPointerClick = true;
            }
        } else {
            if (g.dragging && event.type === 'pointerup') {
                // Held but never moved: a slow tap, not a drag. Saving it would
                // pin the button to the spot this game happened to pick.
                if (g.moved) {
                    const box = bounds();
                    savePosition(box,placeAt(event.clientX-g.offsetX,event.clientY-g.offsetY,box));
                } else skipPointerClick = false;
            }
            if (event.type !== 'pointerup') skipPointerClick = true;
            cancelGesture();
        }
    }
    for (const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture']) {
        window.addEventListener(type,onLauncherPointer,true);
    }
    // Keep emulated mouse and native multitouch events out of the underlying
    // game's document listeners as well. Leave default tap-to-click intact.
    for (const type of ['mousedown','mouseup','touchstart','touchmove','touchend','touchcancel','contextmenu','dragstart']) {
        window.addEventListener(type,event=>{
            if (!ownsEvent(event)) return;
            event.stopImmediatePropagation();
            if (type==='contextmenu' || type==='dragstart') event.preventDefault();
        },{capture:true,passive:false});
    }
    window.addEventListener('click',event=>{
        if (!ownsEvent(event)) return;
        event.stopImmediatePropagation();
        if (!(skipPointerClick && event.detail !== 0)) open();
        skipPointerClick = false;
    },true);
    for (const type of ['keydown','keyup']) window.addEventListener(type,event=>{
        if (!ownsEvent(event)) return;
        event.stopImmediatePropagation();
        const moves = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
        const move = moves[event.key];
        if (!move) return; // Enter and Space retain native button activation.
        event.preventDefault();
        if (event.type === 'keydown') {
            const box = bounds(), rect = launcher.getBoundingClientRect();
            savePosition(box,placeAt(rect.left+16*move[0],rect.top+16*move[1],box));
        }
    },true);
    function onTopLayerChange(event) {
        const target = event.target;
        if (target === launcher || target === sheet || !target.matches?.('dialog,[popover]')) return;
        queueLayer(event.newState === 'open');
    }
    document.addEventListener('beforetoggle',onTopLayerChange,true);
    document.addEventListener('toggle',onTopLayerChange,true);
    document.addEventListener('fullscreenchange',()=>queueLayer(true));
    document.addEventListener('webkitfullscreenchange',()=>queueLayer(true));
    document.addEventListener('close',()=>queueLayer(),true);
    new MutationObserver(changes=>{
        for (const {target} of changes) if (target !== sheet && target.tagName === 'DIALOG') {
            updateModalOrder(target); queueLayer(target.open);
        }
    }).observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:['open']});
    const orientationObserver = new MutationObserver(queueLayout);
    for (const node of [document.documentElement,document.body]) orientationObserver.observe(node,
        {attributes:true,attributeFilter:['class','style']});
    if (window.ResizeObserver) new ResizeObserver(queueLayout).observe(launcher);
    window.addEventListener('resize',()=>{ cancelGesture(); queueLayout(); });
    window.visualViewport?.addEventListener('resize',queueLayout);
    window.visualViewport?.addEventListener('scroll',queueLayout);
    window.addEventListener('lp:messenger-visibility',event=>{ if (event.detail.open) cancelGesture(); });
    window.addEventListener('blur',cancelGesture);
    window.addEventListener('pagehide',cancelGesture);
    window.addEventListener('storage',event=>{
        if (event.key?.startsWith(positionKey)) {
            delete savedPositions[event.key.slice(positionKey.length)];
            queueLayout();
        }
    });
    function updateViewport() {
        const v = window.visualViewport;
        if (!expanded) return;
        const width = v?.width || window.innerWidth, height = v?.height || window.innerHeight;
        const touch = matchMedia('(pointer:coarse)').matches;
        const full = touch || sheet.dataset.maximized === 'true';
        const panelHeight = full ? height : Math.min(Math.max(1,height-24),650);
        // Keep a single portrait column. Where a mobile keyboard covers the
        // layout viewport, shorten only the visible part of the conversation.
        const editing = sheet.contains(document.activeElement) && document.activeElement.matches('input,textarea');
        const outerHeight = Math.max(height, window.innerHeight);
        const basis = editing && height < outerHeight * .83 ? outerHeight : panelHeight;
        const portraitWidth = touch && width <= outerHeight ? width : Math.min(width,Math.floor(basis * .84));
        const panelWidth = Math.min(portraitWidth, touch ? width : full ? 680 : 412);
        const right = full ? (width-panelWidth)/2 : Math.max(0,Math.min(14,width-panelWidth));
        const bottom = full ? 0 : Math.max(0,Math.min(14,height-panelHeight));
        sheet.style.width = panelWidth + 'px';
        sheet.style.height = panelHeight + 'px';
        sheet.style.left = (v?.offsetLeft || 0) + width-panelWidth-right + 'px';
        sheet.style.top = (v?.offsetTop || 0) + height-panelHeight-bottom + 'px';
        if (selected && followTail) log.scrollTop = log.scrollHeight;
    }
    function savedSelection() {
        try { return owner && sessionStorage.getItem('lp_chat_peer_' + owner); } catch (_) { return null; }
    }
    function remember() {
        if (!owner) return;
        try {
            if (selected) sessionStorage.setItem('lp_chat_peer_' + owner, selected);
            else sessionStorage.removeItem('lp_chat_peer_' + owner);
        } catch (_) {}
    }
    let orientationOwner = null;
    function releasePortrait(owner) {
        if (owner.lockRequested) { try { screen.orientation.unlock(); } catch (_) {} }
        if (owner.enteredFullscreen && document.fullscreenElement === document.documentElement) {
            document.exitFullscreen()?.catch(()=>{});
        }
    }
    async function holdPortrait(owner) {
        try {
            owner.lockRequested = true;
            await screen.orientation.lock('portrait');
        } catch (error) {
            if (orientationOwner !== owner) return;
            owner.lockRequested = false;
            // Some mobile browsers grant an orientation lock only in fullscreen.
            // Request it from the opening tap, and release only our own fullscreen.
            if (!['SecurityError','NotAllowedError'].includes(error?.name) || document.fullscreenElement ||
                !document.fullscreenEnabled || !navigator.userActivation?.isActive) return;
            try {
                await document.documentElement.requestFullscreen();
                owner.enteredFullscreen = true;
                if (orientationOwner !== owner) { releasePortrait(owner); return; }
                owner.lockRequested = true;
                await screen.orientation.lock('portrait');
            } catch (_) {
                if (orientationOwner === owner) {
                    releasePortrait(owner); owner.enteredFullscreen = false; owner.lockRequested = false;
                }
            }
            if (orientationOwner === owner) updateViewport();
        }
    }
    function topLayer(opened) {
        if (!opened && orientationOwner) { releasePortrait(orientationOwner); orientationOwner = null; }
        document.documentElement.toggleAttribute('data-lp-chat-open',opened);
        window.dispatchEvent(new CustomEvent('lp:messenger-visibility',{detail:{open:opened}}));
        if (opened && matchMedia('(pointer:coarse)').matches && screen.orientation?.lock) {
            orientationOwner = {lockRequested:false,enteredFullscreen:false};
            holdPortrait(orientationOwner);
        }
    }
    async function open(id) {
        selectedIntent = typeof id === 'string' ? id : selected || savedSelection();
        if (!expanded) {
            expanded = true;
            previousFocus = document.activeElement;
            if (launcher.hidePopover) try { launcher.hidePopover(); } catch (_) {}
            launcher.hidden = true;
            topLayer(true);
            const parent = document.fullscreenElement || document.webkitFullscreenElement || document.documentElement;
            if (sheet.parentElement !== parent) parent.append(sheet);
            if (!sheet.open) sheet.showModal();
            window.LpModeration?.refit?.();
            updateViewport();
            close.focus({preventScroll:true});
        }
        launcher.setAttribute('aria-expanded','true');
        const revision = ++openRevision;
        paint(true);
        try {
            if (hasSession() || owner || window.LpNotify) await ready();
            if (!expanded || revision !== openRevision) return;
            if (owner) {
                noticeOnce();
                await Promise.all([!rosterReady && refreshFriends(), !groupsReady && refreshGroups()]);
                if (!expanded || revision !== openRevision) return;
                if (selectedIntent && conversationAvailable(selectedIntent)) select(selectedIntent);
                else if (selected) startThread();
                selectedIntent = null;
            }
        } catch (_) { if (expanded) report(t(9)); }
    }
    function collapse() {
        if (!expanded) return;
        if (selected) drafts.set(selected,input.value);
        closeConfirm(false);
        expanded = false;
        openRevision++;
        stopConversation();
        selectedIntent = null;
        if (sheet.open) sheet.close();
        window.LpModeration?.refit?.();
        topLayer(false);
        launcher.hidden = false;
        launcher.setAttribute('aria-expanded','false');
        moveLauncher();
        const target = previousFocus?.isConnected && previousFocus !== document.body && previousFocus !== document.documentElement ? previousFocus : homeEntry || launcher;
        target.focus?.({preventScroll:true});
    }
    let myStatus = 'online', statusBusy = false, statusWired = false;
    function currentStatus() {
        const s = window.LpPresence?.getMyStatus?.();
        // 'unknown' = the own status has not been read yet: neutral dot, never drawn as online.
        return statusKeys.includes(s) ? s : (s === 'unknown' ? 'unknown' : 'online');
    }
    function closeStatusMenu(focusBack) {
        if (statusMenu.hidden) return;
        statusMenu.hidden = true; statusBtn.setAttribute('aria-expanded','false');
        if (focusBack) statusBtn.focus({preventScroll:true});
    }
    function openStatusMenu() {
        statusMenu.hidden = false; statusBtn.setAttribute('aria-expanded','true');
        statusItems.get(myStatus)?.focus({preventScroll:true});
    }
    function paintStatus() {
        const copy = statusCopy[locale()];
        statusWrap.hidden = !(owner && window.LpPresence?.setMyStatus) || (selected && (accepted(selected) || selected.startsWith('group:')));
        if (statusWrap.hidden) closeStatusMenu();
        statusDot.dataset.status = myStatus;
        statusText.textContent = myStatus === 'unknown' ? '…' : copy[1 + statusKeys.indexOf(myStatus)];
        statusBtn.title = statusBtn.ariaLabel = copy[0] + ': ' + statusText.textContent;
        statusMenu.setAttribute('aria-label',copy[0]);
        for (const [key,item] of statusItems) {
            item.label.textContent = copy[1 + statusKeys.indexOf(key)];
            if (item.hint) item.hint.textContent = statusHint[locale()] || statusHint.en;
            item.setAttribute('aria-checked',String(key === myStatus));
        }
    }
    async function chooseStatus(next) {
        if (statusBusy || !statusKeys.includes(next)) return;
        closeStatusMenu(true);
        if (next === myStatus) return;
        const uid = owner;
        statusBusy = true; myStatus = next; paintStatus();      // optimistic; rolled back below if the save fails
        try {
            const result = await window.LpPresence.setMyStatus(next);
            if (owner !== uid) return;
            if (!result?.ok) { myStatus = currentStatus(); report(t(9)); }
        } catch (_) { if (owner === uid) { myStatus = currentStatus(); report(t(9)); } }
        finally { statusBusy = false; if (owner === uid) paintStatus(); }
    }
    function syncStatus() {
        if (!statusWired && window.LpPresence?.onChange) { statusWired = true; window.LpPresence.onChange(() => { if (!statusBusy) { myStatus = currentStatus(); paintStatus(); } }); }
        if (!statusBusy) myStatus = currentStatus();
        paintStatus();
    }
    statusBtn.addEventListener('click',()=>{ if (statusMenu.hidden) openStatusMenu(); else closeStatusMenu(true); });
    statusBtn.addEventListener('keydown',e=>{ if (e.key === 'ArrowDown' && statusMenu.hidden) { e.preventDefault(); openStatusMenu(); } });
    statusMenu.addEventListener('keydown',e=>{
        const items = [...statusItems.values()], at = items.indexOf(document.activeElement);
        const go = n => { e.preventDefault(); items[(n + items.length) % items.length].focus({preventScroll:true}); };
        if (e.key === 'ArrowDown') go(at + 1);
        else if (e.key === 'ArrowUp') go(at - 1);
        else if (e.key === 'Home') go(0);
        else if (e.key === 'End') go(items.length - 1);
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeStatusMenu(true); }
        else if (e.key === 'Tab') closeStatusMenu();
    });
    sheet.addEventListener('click',e=>{ if (!statusWrap.contains(e.target)) closeStatusMenu(); });
    const moreWords = {
        ko:['더보기','신고','신고 · {name}'], en:['More','Report','Report · {name}'], ja:['その他','通報','通報 · {name}'],
        zh:['更多','举报','举报 · {name}'], es:['Más','Denunciar','Denunciar · {name}'], pt:['Mais','Denunciar','Denunciar · {name}']
    };
    const chatLocked = {
        ko:'지금은 채팅할 수 없어요.', en:'Chat is restricted right now.', ja:'現在チャットできません。',
        zh:'目前无法聊天。', es:'El chat está restringido ahora.', pt:'O chat está restrito agora.'
    };
    // Blocking: "Block" lives next to "Report" in a conversation's ⋯ menu and on friend rows; the people I blocked sit in a
    // collapsed section at the bottom of the Friends tab. A block ends the friendship; unblocking does not restore it.
    const blockCopy = {
        ko:{block:'차단',unblock:'차단 해제',blocked:'차단한 사람',cancel:'취소',confirm:'이 사람을 차단할까요? 서로 메시지와 초대를 보낼 수 없어요.',done:'차단했어요.',undone:'차단을 해제했어요. 다시 친구가 되려면 새로 요청해야 해요.'},
        en:{block:'Block',unblock:'Unblock',blocked:'Blocked people',cancel:'Cancel',confirm:'Block this person? Neither of you can send messages or invites.',done:'Blocked.',undone:'Unblocked. To be friends again, send a new request.'},
        ja:{block:'ブロック',unblock:'ブロック解除',blocked:'ブロックした人',cancel:'キャンセル',confirm:'この人をブロックしますか？お互いにメッセージや招待を送れなくなります。',done:'ブロックしました。',undone:'ブロックを解除しました。もう一度フレンドになるには、新しく申請してください。'},
        zh:{block:'屏蔽',unblock:'取消屏蔽',blocked:'已屏蔽的人',cancel:'取消',confirm:'要屏蔽这个人吗？你们将无法互相发送消息和邀请。',done:'已屏蔽。',undone:'已取消屏蔽。若要重新成为好友，请重新发送请求。'},
        es:{block:'Bloquear',unblock:'Desbloquear',blocked:'Personas bloqueadas',cancel:'Cancelar',confirm:'¿Bloquear a esta persona? Ninguno podrá enviar mensajes ni invitaciones.',done:'Bloqueado.',undone:'Desbloqueado. Para volver a ser amigos, envía una solicitud nueva.'},
        pt:{block:'Bloquear',unblock:'Desbloquear',blocked:'Pessoas bloqueadas',cancel:'Cancelar',confirm:'Bloquear esta pessoa? Nenhum dos dois poderá enviar mensagens nem convites.',done:'Bloqueado.',undone:'Desbloqueado. Para voltar a ser amigos, envie um novo pedido.'}
    };
    let blocks = [], blocksReady = false, blocksLoading = false, blocksFailed = false, blocksOpen = false;
    let blockTarget = null, blockBusy = false, blockReturn = null;
    const confirmLayer = el('div','lp-m-confirm'), confirmCard = el('div','lp-m-confirm-card');
    const confirmName = el('strong'), confirmText = el('p'), confirmActions = el('div','lp-m-confirm-actions');
    const confirmCancel = btn('', () => closeConfirm(true)), confirmOk = btn('', () => runBlock(), 'lp-m-danger');
    confirmName.id = 'lpMessengerConfirmName'; confirmText.id = 'lpMessengerConfirmText';
    confirmCard.setAttribute('role','alertdialog'); confirmCard.setAttribute('aria-modal','true');
    confirmCard.setAttribute('aria-labelledby',confirmName.id); confirmCard.setAttribute('aria-describedby',confirmText.id);
    confirmActions.append(confirmCancel,confirmOk); confirmCard.append(confirmName,confirmText,confirmActions);
    confirmLayer.append(confirmCard); confirmLayer.hidden = true; sheet.append(confirmLayer);
    confirmLayer.addEventListener('keydown',e=>{
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!blockBusy) closeConfirm(true); }
        else if (e.key === 'Tab') {
            const order = [confirmCancel,confirmOk].filter(b => !b.disabled), at = order.indexOf(document.activeElement);
            if (!order.length) { e.preventDefault(); return; }
            e.preventDefault(); order[(at + (e.shiftKey ? -1 : 1) + order.length) % order.length].focus({preventScroll:true});
        }
    });
    confirmLayer.addEventListener('click',e=>{ if (e.target === confirmLayer && !blockBusy) closeConfirm(true); });
    function closeConfirm(focusBack) {
        if (confirmLayer.hidden) return;
        confirmLayer.hidden = true; blockTarget = null;
        if (focusBack && blockReturn?.isConnected && !blockReturn.closest('[hidden]')) blockReturn.focus({preventScroll:true});
        blockReturn = null;
    }
    function askBlock(person, from) {
        if (!owner || !person?.id) return;
        const copy = blockCopy[locale()];
        blockTarget = {id:person.id,uid:owner}; blockReturn = from || document.activeElement;
        confirmName.textContent = person.name; confirmText.textContent = copy.confirm;
        confirmCancel.textContent = copy.cancel; confirmOk.textContent = copy.block;
        confirmLayer.hidden = false; confirmCancel.focus({preventScroll:true});
    }
    async function runBlock() {
        const target = blockTarget;
        if (!target || blockBusy) return;
        blockBusy = true; confirmOk.disabled = confirmCancel.disabled = true;
        try {
            const result = await LpSocial.blockUser(target.id,{expectedUserId:target.uid});
            if (owner !== target.uid) { closeConfirm(false); return; }
            if (!result.ok) { closeConfirm(true); report(t(9)); return; }
            closeConfirm(false);
            // Close the conversation, drop the person from the lists now, then re-read the truth.
            if (selected === target.id) { drafts.delete(target.id); select(null); }
            applyFriends(friends.filter(f => f.friend_id !== target.id));
            report(blockCopy[locale()].done);
            filterButtons.get(tab)?.focus({preventScroll:true});
            refreshFriends().catch(()=>{});
        } catch (_) { if (owner === target.uid) { closeConfirm(true); report(t(9)); } }
        finally { blockBusy = false; confirmOk.disabled = confirmCancel.disabled = false; }
    }
    async function refreshBlocks() {
        if (!owner || blocksLoading) return;
        const uid = owner;
        blocksLoading = true;
        try {
            const result = await LpSocial.listBlocked();
            if (owner !== uid) return;
            if (result.ok) { blocks = result.rows; blocksReady = true; blocksFailed = false; } else blocksFailed = true;
        } catch (_) { if (owner === uid) blocksFailed = true; }
        finally { blocksLoading = false; }
        if (owner === uid && expanded) paint(true);
    }
    async function runUnblock(person, button) {
        const uid = owner;
        button.disabled = true;
        try {
            const result = await LpSocial.unblockUser(person.friend_id,{expectedUserId:uid});
            if (owner !== uid) return;
            if (!result.ok) { button.disabled = false; report(t(9)); return; }
            blocks = blocks.filter(b => b.friend_id !== person.friend_id);
            report(blockCopy[locale()].undone);
            paint(true);
            (list.querySelector('.lp-m-blocked > summary') || tagField).focus({preventScroll:true});
        } catch (_) { if (owner === uid) { button.disabled = false; report(t(9)); } }
    }
    function blockedSection() {
        const copy = blockCopy[locale()];
        const box = el('details','lp-m-blocked'), head = el('summary','',copy.blocked+' ('+blocks.length+')');
        box.open = blocksOpen; box.addEventListener('toggle',()=>{ blocksOpen = box.open; });
        box.append(head);
        for (const b of blocks) {
            const row = el('div','lp-m-row'), text = el('span','lp-m-persontext');
            text.append(el('strong','',b.nickname));
            if (b.battle_tag) { const tag = el('small','',b.battle_tag); tag.dir = 'ltr'; text.append(tag); }
            const undo = btn(copy.unblock, () => runUnblock(b,undo), 'lp-m-unblock');
            undo.setAttribute('aria-label',copy.unblock+' · '+b.nickname);
            row.append(avatar(b.nickname,'dm',b.avatar_url),text,undo); box.append(row);
        }
        return box;
    }
    window.addEventListener('lp:blocks-changed',e=>{ if (owner && e.detail?.userId === owner) refreshBlocks(); });
    // lpModeration.js is loaded on first use only; its ?v= comes from this script's own URL (siteFooter stamps it).
    const moderation = () => script('/js/lpModeration.js', () => !!window.LpModeration).then(() => window.LpModeration);
    let noticeShown = false;
    function noticeOnce() {
        if (noticeShown || !owner) return;
        noticeShown = true;
        moderation().then(m => m.notice()).catch(() => { noticeShown = false; });
    }
    function closeMoreMenu(focusBack) {
        if (moreMenu.hidden) return;
        moreMenu.hidden = true; moreBtn.setAttribute('aria-expanded','false');
        if (focusBack) moreBtn.focus({preventScroll:true});
    }
    function reportTargets() {
        const room = groupRoom();
        if (room) return [...members].filter(([id]) => id !== owner).map(([id,name]) => ({id,name:name || String(id).slice(0,4),context:{conversation_id:room,source:'group'}}));
        const f = selected && accepted(selected);
        return f ? [{id:f.friend_id,name:f.nickname,context:{source:'dm'}}] : [];
    }
    // Only a one-to-one conversation can be blocked from here; shared groups are not touched by a block.
    function blockableFriend() {
        const f = selected && !selected.startsWith('group:') && accepted(selected);
        return f ? {id:f.friend_id,name:f.nickname} : null;
    }
    function openMoreMenu() {
        const copy = moreWords[locale()], targets = reportTargets(), blockWho = blockableFriend();
        if (!targets.length && !blockWho) { report(t(18)); return; }
        const items = targets.map(target => {
            const item = el('button','lp-m-statusitem');
            item.type = 'button'; item.setAttribute('role','menuitem');
            item.append(el('span','',targets.length > 1 || groupRoom() ? copy[2].replace('{name}',target.name) : copy[1]));
            item.addEventListener('click',()=>{
                closeMoreMenu(false);
                const uid = owner;
                moderation().then(m => owner === uid ? m.report({userId:target.id,name:target.name,context:target.context}) : null)
                    .catch(() => { if (owner === uid) report(t(9)); })
                    .then(() => { if (expanded && sheet.open && !moreWrap.hidden) moreBtn.focus({preventScroll:true}); });   // the menu item that opened the dialog is hidden now
            });
            return item;
        });
        if (blockWho) {
            const item = el('button','lp-m-statusitem lp-m-menu-danger');
            item.type = 'button'; item.setAttribute('role','menuitem');
            item.append(el('span','',blockCopy[locale()].block));
            item.addEventListener('click',()=>{ closeMoreMenu(false); askBlock(blockWho,moreBtn); });
            items.push(item);
        }
        moreMenu.replaceChildren(...items);
        moreMenu.setAttribute('aria-label',copy[0]);
        moreMenu.hidden = false; moreBtn.setAttribute('aria-expanded','true');
        moreMenu.firstElementChild?.focus({preventScroll:true});
    }
    function paintMore() {
        const copy = moreWords[locale()];
        moreWrap.hidden = !(owner && selected && conversationAvailable(selected));
        if (moreWrap.hidden) closeMoreMenu();
        moreBtn.title = moreBtn.ariaLabel = copy[0];
    }
    moreBtn.addEventListener('keydown',e=>{ if (e.key === 'ArrowDown' && moreMenu.hidden) { e.preventDefault(); openMoreMenu(); } });
    moreMenu.addEventListener('keydown',e=>{
        const items = [...moreMenu.children], at = items.indexOf(document.activeElement);
        const go = n => { e.preventDefault(); items[(n + items.length) % items.length].focus({preventScroll:true}); };
        if (e.key === 'ArrowDown') go(at + 1);
        else if (e.key === 'ArrowUp') go(at - 1);
        else if (e.key === 'Home') go(0);
        else if (e.key === 'End') go(items.length - 1);
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMoreMenu(true); }
        else if (e.key === 'Tab') closeMoreMenu();
    });
    sheet.addEventListener('click',e=>{ if (!moreWrap.contains(e.target)) closeMoreMenu(); });
    function report(text) { status.textContent = text || ''; }
    function accepted(id) { return friends.find(f => f.friend_id === id && f.direction === 'accepted'); }
    function activity(f) { return window.LpPresence?.getActivity?.(f.friend_id); }
    function detail(f) {
        const a = activity(f);
        const game = a?.game_id && window.LpGames?.name(a.game_id, locale());
        return [game, a?.status === 'dnd' ? t(6) : game ? '' : a ? t(4) : t(5)].filter(Boolean).join(' · ');
    }
    function sorted() {
        const rank = f => activity(f)?.can_join ? 0 : activity(f)?.game_id ? 1 : activity(f) ? 2 : 3;
        return friends.filter(f => f.direction === 'accepted').sort((a,b) => rank(a)-rank(b) || a.nickname.localeCompare(b.nickname,locale()));
    }
    async function invite(f) {
        const user = owner;
        try {
            if (window.lpMessengerInvitesReady) await window.lpMessengerInvitesReady();
            else { await standaloneSocial(); await script('/js/lpInviteButton.js', () => !!window.LpInviteButton); }
            if (user !== owner || !accepted(f.friend_id) || !expanded) return;
            collapse();
            await LpInviteButton.open({friendId:f.friend_id});
        } catch (_) { if (user === owner) { await open(); report(t(9)); } }
    }
    async function join(f, button, feedback) {
        if (busyJoin || !owner) return;
        const user = owner;
        busyJoin = true; button.disabled = true;
        try {
            const result = await LpPresence.joinFriend(f.friend_id, activity(f), user);
            if (owner === user && !result?.ok && result?.error !== 'cancelled') feedback.textContent = result?.error === 'network' ? t(9) : t(8);
        } catch (_) { if (owner === user) feedback.textContent = t(9); }
        finally { if (owner === user) { busyJoin = false; button.disabled = false; } }
    }
    function conversationAvailable(key) {
        if (!key) return false;
        return key.startsWith('group:') ? groups.has(key.slice(6)) : !!accepted(key);
    }
    function avatar(label, kind, picture, presence) {
        const shell = el('span','lp-m-avatar');
        shell.dataset.kind = kind; shell.setAttribute('aria-hidden','true');
        shell.textContent = kind === 'group' ? label : Array.from(label || '•').slice(0,2).join('').toLocaleUpperCase();
        if (picture) {
            try {
                const url = new URL(picture,location.origin);
                if (url.protocol === 'https:' || url.origin === location.origin) {
                    const img = el('img'); img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
                    img.addEventListener('error',()=>img.remove(),{once:true});
                    img.src = url.href; shell.append(img);
                }
            } catch (_) {}
        }
        if (presence) {
            const dot = el('i','lp-m-dot'); dot.dataset.status = presence; shell.append(dot);
        }
        return shell;
    }
    function countBadge(number) { return el('b','lp-m-counter',number > 99 ? '99+' : String(number)); }
    function friendRow(f, feedback) {
        const row = el('div','lp-m-row');
        const chat = btn('', () => open(f.friend_id), 'lp-m-person');
        chat.dataset.threadKey = f.friend_id;
        const text = el('span','lp-m-persontext');
        text.append(el('strong','',f.nickname),el('small','',detail(f)));
        chat.append(avatar(f.nickname,'dm',f.avatar_url,activity(f)?.status || 'offline'),text);
        chat.title = [f.battle_tag,t(2)].filter(Boolean).join(' · ');
        const unread = Number(inbox.get(f.friend_id)?.unread_count);
        if (unread) chat.append(countBadge(unread));
        row.append(chat);
        if (activity(f)?.can_join) {
            const b = btn(t(3),() => join(f,b,feedback),'lp-m-join');
            row.append(b);
        }
        const words = blockCopy[locale()];
        const block = btn(words.block,() => askBlock({id:f.friend_id,name:f.nickname},block),'lp-m-blockbtn');
        block.setAttribute('aria-label',words.block+' · '+f.nickname);
        row.append(block);
        return row;
    }
    function groupCaption(g) { return libraryLabel('group')+' · '+libraryLabel('members')+' '+g.member_count; }
    function entries() {
        const rows = [];
        if (tab !== 'group') {
            for (const f of friends) {
                if (f.direction !== 'accepted') continue;
                const dm = inbox.get(f.friend_id);
                rows.push({key:f.friend_id,kind:'dm',name:f.nickname,extra:f.battle_tag,friend:f,
                    preview:dm?.last_body ? (dm.last_from_me ? libraryLabel('you')+' · ' : '') +dm.last_body : detail(f),
                    date:dm?.last_created_at,unread:Number(dm?.unread_count)||0});
            }
        }
        if (tab !== 'dm') {
            for (const g of groups.values()) rows.push({key:'group:'+g.room_id,kind:'group',name:g.name,group:g,
                preview:g.last_body ? [g.last_from_id === owner ? libraryLabel('you') : g.last_from_nick,g.last_body].filter(Boolean).join(' · ') : groupCaption(g),
                date:g.last_message_at,unread:Number(g.unread_count)||0});
        }
        return rows.sort((a,b)=>(Date.parse(b.date)||0)-(Date.parse(a.date)||0) || a.name.localeCompare(b.name,locale()) || a.key.localeCompare(b.key));
    }
    function timeLabel(value) {
        const date = new Date(value);
        if (!Number.isFinite(+date)) return '';
        const today = new Date().toDateString() === date.toDateString();
        return today ? date.toLocaleTimeString(locale(),{hour:'2-digit',minute:'2-digit'})
                     : date.toLocaleDateString(locale(),{month:'short',day:'numeric'});
    }
    function conversationRow(item) {
        const row = el('div','lp-m-row');
        const b = btn('',()=>open(item.key),'lp-m-person');
        b.dataset.threadKey = item.key; b.dataset.kind = item.kind;
        const text = el('span','lp-m-persontext'), line = el('span','lp-m-rowtitle');
        line.append(el('strong','',item.name));
        if (item.kind === 'group') {
            const members = el('small','lp-m-members',String(item.group.member_count));
            members.title = groupCaption(item.group); line.append(members);
        }
        text.append(line,el('small','lp-m-preview',item.preview));
        const face = item.kind === 'group' ? avatar(item.group.icon_emoji || '♧','group') :
            avatar(item.name,'dm',item.friend.avatar_url,activity(item.friend)?.status || 'offline');
        b.append(face,text);
        const meta = el('span','lp-m-rowmeta');
        if (item.date) {
            const stamp = el('time','',timeLabel(item.date)); stamp.dateTime = item.date;
            meta.append(stamp);
        }
        if (item.unread) meta.append(countBadge(item.unread));
        b.append(meta);
        b.title = [libraryLabel(item.kind),item.name,item.preview].filter(Boolean).join(' · ');
        if (item.unread) b.dataset.unread = 'true';
        row.append(b);
        if (item.friend && activity(item.friend)?.can_join) {
            const joinBtn = btn(t(3),()=>join(item.friend,joinBtn,status),'lp-m-join');
            row.append(joinBtn);
        }
        return row;
    }
    function matchesSearch(name,tag) {
        const q = search.value.trim().normalize('NFKC').toLocaleLowerCase(locale());
        return !q || [name,tag].some(value => value && value.normalize('NFKC').toLocaleLowerCase(locale()).includes(q));
    }
    function switchTab(next) {
        openRevision++; selectedIntent = null; tab = next; blocksFailed = false; endGroupForm(); list.scrollTop = 0; select(null); paint(true);
    }
    function endGroupForm() {
        creatingGroup = false; pickerKey = ''; roomName.value = ''; memberPicker.replaceChildren();
    }
    function showGroupForm() {
        if (!owner) return;
        select(null); creatingGroup = true; pickerKey = ''; report(''); paint(true);
        roomName.focus();
    }
    function renderGroupForm(contacts) {
        groupTitle.textContent = libraryLabel('newGroup'); nameLabel.textContent = libraryLabel('groupName');
        legend.textContent = libraryLabel('chooseFriends');
        const signature = JSON.stringify([locale(),contacts.map(f=>[f.friend_id,f.nickname,f.battle_tag])]);
        if (signature !== pickerKey) {
            pickerKey = signature;
            const checked = new Set(Array.from(memberPicker.querySelectorAll(':checked'),b=>b.value));
            memberPicker.replaceChildren();
            for (const f of contacts) {
                const label = el('label'), box = el('input');
                box.type = 'checkbox'; box.value = f.friend_id; box.checked = checked.has(f.friend_id);
                label.append(box,el('span','',f.nickname));
                if (f.battle_tag) label.append(el('small','',f.battle_tag));
                memberPicker.append(label);
            }
            if (!contacts.length) memberPicker.append(el('p','lp-m-empty',t(15)));
        }
        cancelRoom.textContent = libraryLabel('cancel'); createRoom.textContent = libraryLabel('create');
        createRoom.disabled = createBusy || !roomName.value.trim() || !memberPicker.querySelector(':checked');
        cancelRoom.disabled = createBusy;
    }
    roomName.addEventListener('input',()=>renderGroupForm(sorted()));
    memberPicker.addEventListener('change',e=>{
        if (e.target.checked && memberPicker.querySelectorAll(':checked').length > 50) {
            e.target.checked = false; report(libraryLabel('memberLimit'));
        }
        renderGroupForm(sorted());
    });
    groupForm.addEventListener('submit',async e=>{
        e.preventDefault();
        const user = owner, name = roomName.value.trim();
        const members = Array.from(memberPicker.querySelectorAll(':checked'),b=>b.value);
        if (!user || !name || createBusy || !members.length || members.some(id=>!accepted(id))) return;
        createBusy = true; report(''); renderGroupForm(sorted());
        try {
            const result = await LpSocial.createGroupChat(name,members,'💬',{expectedUserId:user});
            if (owner !== user) return;
            if (!result.ok) { report(result.error === 'too_many_members' ? libraryLabel('memberLimit') : t(9)); return; }
            await refreshGroups(true);
            if (owner !== user || !creatingGroup) return;
            endGroupForm(); tab = 'group'; search.value = '';
            if (result.room_id && expanded) {
                const key = 'group:'+result.room_id;
                if (conversationAvailable(key)) select(key);
                else { selectedIntent = key; report(t(9)); }
            }
        } catch (_) { if (owner === user) report(t(9)); }
        finally { if (owner === user) { createBusy = false; paint(true); } }
    });
    search.addEventListener('input',()=>{ list.scrollTop = 0; drawFriends(); });
    function requestRow(f) {
        const row = el('div','lp-m-row'), user = owner;
        const accept = btn(t(23),async () => {
            if (owner !== user || accept.disabled) return;
            accept.disabled = true;
            try {
                const r = await LpSocial.acceptFriendRequest(f.friend_id,{expectedUserId:user});
                if (owner === user && !r.ok) report(t(9));
                if (owner === user) await refreshFriends();
            } catch (_) { if (owner === user) report(t(9)); }
            finally { accept.disabled = false; }
        });
        row.append(el('span','lp-m-persontext',f.nickname+' · '+t(7)),accept); return row;
    }
    function drawFriends() {
        const contacts = sorted(), requests = friends.filter(f=>f.direction === 'incoming-pending');
        if (!expanded || selected) return;
        const browse = !!owner && !creatingGroup;
        searchBox.hidden = !browse; filters.hidden = !browse; libraryFoot.hidden = !browse;
        groupForm.hidden = !creatingGroup; list.hidden = creatingGroup;
        if (creatingGroup) { renderGroupForm(contacts); return; }
        const relevant = tab === 'friends' ? [] : entries().filter(r=>matchesSearch(r.name,r.extra));
        const signature = JSON.stringify([owner,locale(),tab,search.value,rosterReady,groupsReady,friendsFailed,groupsFailed,requests,tab === 'friends' && blocks.map(b=>[b.friend_id,b.nickname,b.battle_tag]),
            tab === 'friends' ? contacts.map(f=>[f.friend_id,f.nickname,f.battle_tag,detail(f),activity(f)?.can_join,inbox.get(f.friend_id)?.unread_count])
                : relevant.map(r=>[r.key,r.name,r.preview,r.date,r.unread,r.group?.member_count,r.friend && detail(r.friend),r.friend && activity(r.friend)?.can_join])]);
        if (rosterKey === signature) return;
        rosterKey = signature;
        const oldScroll = list.scrollTop;
        const focusKey = list.contains(document.activeElement) && document.activeElement.dataset.threadKey;
        const previousInput = document.activeElement === tagField;
        list.replaceChildren();
        if (!owner) {
            const path = location.pathname+location.search+location.hash;
            list.append(link(t(17),'/auth/?return='+encodeURIComponent(path))); return;
        }
        const unavailable = (tab === 'friends' || tab === 'dm') ? !rosterReady : tab === 'group' ? !groupsReady : !rosterReady || !groupsReady;
        if (unavailable) {
            const failed = (tab !== 'group' && friendsFailed) || ((tab === 'group' || tab === 'all') && groupsFailed);
            list.append(failed ? btn(t(24),()=>Promise.all([refreshFriends(),refreshGroups(true)])) : el('p','lp-m-empty',t(18)));
        }
        if (tab === 'friends') {
            for (const f of requests.filter(f=>matchesSearch(f.nickname,f.battle_tag))) list.append(requestRow(f));
            for (const f of contacts.filter(f=>matchesSearch(f.nickname,f.battle_tag))) list.append(friendRow(f,status));
            if (!list.childElementCount) list.append(el('p','lp-m-empty',search.value ? libraryLabel('noMatch') : t(15)));
            tagField.setAttribute('aria-label',addCopy[locale()][0]); requestButton.textContent = addCopy[locale()][1];
            list.append(addForm);
            if (blocks.length) list.append(blockedSection());
            if (!blocksReady && !blocksLoading && !blocksFailed) refreshBlocks();
        } else {
            for (const item of relevant) list.append(conversationRow(item));
            if (!list.childElementCount) list.append(el('p','lp-m-empty',search.value ? libraryLabel('noMatch') :
                tab === 'group' ? libraryLabel('noGroups') : t(15)));
        }
        list.scrollTop = oldScroll;
        if (previousInput && tagField.isConnected) tagField.focus({preventScroll:true});
        else if (focusKey) Array.from(list.querySelectorAll('[data-thread-key]')).find(b=>b.dataset.threadKey === focusKey)?.focus({preventScroll:true});
    }
    function paint(force) {
        if (force) rosterKey = '';
        const total = (counts.unread||0) + (counts.requests||0);
        const moveHint = launcherHints[locale()];
        launcher.title = t(0)+' · '+moveHint;
        launcher.setAttribute('aria-description',moveHint);
        launcher.setAttribute('aria-label',t(0)+(total ? ' ('+total+')' : ''));
        badge.textContent = total > 99 ? '99+' : total ? String(total) : ''; badge.hidden = !total;
        const homeBtn = document.getElementById('lpHomeMsgsBtn'), homeBadge = document.getElementById('lpHomeMsgsBadge');
        if (homeBtn) homeBtn.style.display = 'inline-flex';
        if (homeBadge) { homeBadge.textContent = badge.textContent; homeBadge.style.display = total ? 'inline-flex' : 'none'; }
        const f = selected && accepted(selected), g = selected?.startsWith('group:') && groups.get(selected.slice(6));
        const active = !!(f || g);
        back.hidden = !active; brand.hidden = active;
        back.title = back.ariaLabel = libraryLabel('conversations');
        close.title = close.ariaLabel = t(10);
        const full = sheet.dataset.maximized === 'true';
        maximize.title = maximize.ariaLabel = libraryLabel(full ? 'restore' : 'maximize');
        maximize.setAttribute('aria-pressed',String(full));
        title.textContent = f ? f.nickname : g ? g.name : t(0);
        caption.textContent = f ? detail(f) : g ? groupCaption(g) : libraryLabel('conversations');
        library.hidden = active; thread.hidden = !active; inviteAction.hidden = !f;
        library.setAttribute('aria-label',libraryLabel('conversations'));
        filters.setAttribute('aria-label',libraryLabel('conversations')); search.placeholder = libraryLabel('search');
        search.setAttribute('aria-label',search.placeholder); newGroup.textContent = libraryLabel('newGroup');
        fullMessenger.textContent = libraryLabel('fullMessenger');
        const dmUnread = [...inbox.values()].reduce((n,r)=>n+Number(r.unread_count||0),0);
        const groupUnread = [...groups.values()].reduce((n,r)=>n+Number(r.unread_count||0),0);
        const unreadByTab = {all:dmUnread+groupUnread,dm:dmUnread,group:groupUnread,friends:counts.requests||0};
        for (const [type,b] of filterButtons) {
            b.setAttribute('aria-pressed',String(tab===type));
            const label = libraryLabel(type)+(unreadByTab[type] ? ' · '+(unreadByTab[type]>99?'99+':unreadByTab[type]) : '');
            if (b.textContent !== label) b.textContent = label;
        }
        input.placeholder = t(13); input.setAttribute('aria-label',t(13)); send.textContent = t(12);
        syncStatus(); paintMore();
        drawFriends();
    }
    async function refreshFriends() {
        if (!owner) return;
        const uid = owner, rev = rowsVersion;
        const result = await LpSocial.getFriends({force:true});
        if (owner !== uid || rev !== rowsVersion) return;
        if (result.ok) applyFriends(result.rows);
        else { friendsFailed = true; if (expanded) { report(t(9)); paint(); } }
    }
    async function refreshGroups(force=false) {
        if (!owner) return;
        const uid = owner, rev = groupsVersion;
        const result = await LpSocial.getGroupChats({force});
        if (owner !== uid || rev !== groupsVersion) return;
        if (result.ok) applyGroups(result.rows);
        else { groupsFailed = true; if (expanded) { report(t(9)); paint(); } }
    }
    function reconcileSelection() {
        if (selected && !conversationAvailable(selected)) {
            drafts.delete(selected); select(null);
        }
        if (expanded && selectedIntent && conversationAvailable(selectedIntent)) {
            const id = selectedIntent; selectedIntent = null; select(id);
        }
        paint();
    }
    function applyFriends(rows) { rowsVersion++; friends = rows; rosterReady = true; friendsFailed = false; reconcileSelection(); }
    function applyGroups(rows) {
        groupsVersion++; groups = new Map(rows.map(g=>[g.room_id,g])); groupsReady = true; groupsFailed = false; reconcileSelection();
    }
    function updateCounts(next) {
        if (!next) return;
        counts = next;
        if (owner !== next.userId) {
            stopActivity?.(); stopConversation();
            if (owner) { select(null); selectedIntent = null; }
            drafts.clear(); messages.clear(); input.value = ''; tagField.value = ''; requestButton.disabled = false; log.replaceChildren(); report('');
            owner = next.userId; selected = null; friends = []; inbox.clear(); rosterReady = false; rowsVersion++;
            groupsVersion++; groups.clear(); groupsReady = false; groupsFailed = friendsFailed = false; createBusy = false; endGroupForm(); search.value = ''; tab = 'all';
            closeConfirm(false); blocks = []; blocksReady = blocksFailed = false; blocksOpen = false;
            if (owner && expanded && !selectedIntent) selectedIntent = savedSelection();
            stopActivity = owner ? window.LpPresence?.watchFriendActivities?.(() => paint()) : null;
            if (owner && expanded) refreshFriends().catch(()=>{});
            if (owner && expanded) refreshGroups().catch(()=>{});
        }
        paint();
    }
    function select(id) {
        if (id && !conversationAvailable(id)) return;
        if (selected !== id) {
            if (selected && conversationAvailable(selected)) drafts.set(selected,input.value);
            stopConversation(); selected = id; remember(); messages = new Map(); log.replaceChildren();
            input.value = id ? drafts.get(id) || '' : '';
            if (id) endGroupForm();
            report(''); rosterKey = '';
        }
        buttonState(); paint(); if (id && expanded) startThread();
    }
    let members = new Map(), moreHistory = false, loadingOlder = false, firstPageLoaded = false;
    function groupRoom() { return selected?.startsWith('group:') ? selected.slice(6) : null; }
    function stopConversation() {
        gen++; stopThread?.(); stopThread = null; clearInterval(poll); poll = null;
        window._lpPanelThread = null;
        members.clear(); moreHistory = false; firstPageLoaded = false;
        loading = null; again = false; loadingOlder = false; lastRead = ''; pendingRead = false; composing = false; sendAfterComposition = false; followTail = true;
    }
    function startThread() {
        if (stopThread || !expanded || !owner || !selected) return;
        const epoch = gen, room = groupRoom();
        window._lpPanelThread = room ? selected : 'dm:'+selected;
        const receive = row => { if (epoch === gen) merge([row]); };
        const ready = () => { if (epoch === gen) history(); };
        stopThread = room ? LpSocial.subscribeToGroupRoom(room,receive,{onUpdate:receive,onReady:ready}) :
            LpSocial.subscribeToThread(selected,event => { if (event.row) receive(event.row); else ready(); });
        history();
        poll = setInterval(() => { if (!document.hidden) history(); },15000);
    }
    function orderedMessages() {
        return [...messages.values()].sort((a,b)=>a.created_at.localeCompare(b.created_at) ||
            String(a.id).localeCompare(String(b.id),'en',{numeric:true}));
    }
    function renderMessages(keepAnchor = false) {
        const oldHeight = log.scrollHeight, oldTop = log.scrollTop;
        const atEnd = !log.childElementCount || oldHeight-oldTop-log.clientHeight < 55;
        const ordered = orderedMessages(), room = groupRoom();
        const nodes = [];
        if (!ordered.length) nodes.push(el('p','lp-m-empty',t(19)));
        if (moreHistory) nodes.push(btn(t(25),olderMessages,'lp-m-older'));
        for (const row of ordered) {
            const mine = owner === row.from_id;
            const msg = el('p','lp-m-bubble');
            msg.dataset.mine = String(mine);
            msg.title = new Date(row.created_at).toLocaleString(locale());
            if (room && !mine) {
                const fallback = {ko:'참여자',en:'Member',ja:'メンバー',zh:'成员',es:'Miembro',pt:'Membro'};
                const name = members.get(row.from_id) || friends.find(f=>f.friend_id===row.from_id)?.nickname;
                msg.append(el('small','lp-m-sender',name || (fallback[locale()]+' · '+String(row.from_id).slice(0,4))));
            }
            nodes.push(msg);
            msg.append(el('span','lp-m-body',row.deleted_at ? t(20) : row.body || row.attachment_name || t(21)));
        }
        log.replaceChildren(...nodes);
        log.scrollTop = keepAnchor ? oldTop+log.scrollHeight-oldHeight : atEnd ? log.scrollHeight : oldTop;
    }
    function merge(rows, {redraw = false, keepAnchor = false} = {}) {
        const room = groupRoom();
        let dirty = redraw || !log.childElementCount;
        for (const r of rows) {
            if (!r?.id) continue;
            if (room ? r.room_id !== room :
                !((r.from_id === selected && r.to_id === owner) || (r.from_id === owner && r.to_id === selected))) continue;
            const key = String(r.id), previous = messages.get(key);
            const staleEdit = previous?.edited_at && (!r.edited_at || r.edited_at < previous.edited_at);
            // A read receipt, edit or deletion may beat a previous history request.
            const merged = {...previous,...r,read_at:r.read_at || previous?.read_at,deleted_at:r.deleted_at || previous?.deleted_at};
            if (staleEdit) { merged.body = previous.body; merged.edited_at = previous.edited_at; }
            if (!previous || previous.body !== merged.body || previous.deleted_at !== merged.deleted_at || previous.read_at !== merged.read_at) dirty = true;
            messages.set(key,merged);
        }
        if (dirty) renderMessages(keepAnchor);
        readVisible();
    }
    async function readVisible() {
        if (!expanded || document.hidden || !document.hasFocus() || !selected || !sheet.open || pendingRead || log.scrollHeight-log.scrollTop-log.clientHeight > 60) return;
        const room = groupRoom();
        const latest = [...messages.values()].filter(r=>room ? r.from_id !== owner && !r.deleted_at : r.from_id === selected && !r.read_at)
            .map(r=>r.created_at).sort().at(-1);
        if (!latest || latest <= lastRead) return;
        const epoch = gen;
        pendingRead = true;
        try {
            const opts = {through:latest,expectedUserId:owner};
            const r = room ? await LpSocial.markGroupRead(room,opts) : await LpSocial.markThreadRead(selected,opts);
            if (epoch === gen && r.ok) { lastRead = latest; queueMicrotask(readVisible); }
        } finally { if (epoch === gen) pendingRead = false; }
    }
    function fetchMessages(before) {
        const opts = {limit:50,before};
        const room = groupRoom();
        return room ? LpSocial.getGroupMessages(room,opts) : LpSocial.getThreadMessages(selected,opts);
    }
    async function olderMessages(event) {
        if (loadingOlder || !expanded || !selected) return;
        const first = orderedMessages()[0];
        if (!first) return;
        loadingOlder = true;
        const button = event.currentTarget, epoch = gen;
        button.disabled = true;
        try {
            const result = await fetchMessages(first.created_at);
            if (epoch !== gen) return;
            if (!result.ok) { report(t(9)); return; }
            moreHistory = result.rows.length === 50;
            merge(result.rows,{redraw:true,keepAnchor:true});
        } catch (_) { if (epoch === gen) report(t(9)); }
        finally { if (epoch === gen) { loadingOlder = false; button.disabled = false; } }
    }
    async function history() {
        if (!expanded || !selected || !owner) return;
        if (loading) { again = true; return loading; }
        const epoch = gen, room = groupRoom();
        loading = (async () => {
            do {
                again = false;
                const [result,roster] = await Promise.all([fetchMessages(null),
                    room ? LpSocial.getGroupMembers(room,{includeTags:false}) : null]);
                if (epoch !== gen) return;
                let redraw = false;
                if (roster?.ok) {
                    if (!roster.rows.some(m=>m.user_id===owner)) {
                        // The server's membership query also works when Realtime
                        // cannot deliver a DELETE to an already removed member.
                        const key = selected;
                        select(null); drafts.delete(key);
                        window.dispatchEvent(new CustomEvent('lp:groups-invalidated',{detail:{userId:owner}}));
                        return;
                    }
                    const names = new Map(roster.rows.map(m=>[m.user_id,m.nickname]));
                    redraw = names.size !== members.size || [...names].some(([id,nick])=>members.get(id)!==nick);
                    members = names;
                }
                if (result.ok) {
                    if (!firstPageLoaded) {
                        firstPageLoaded = true; moreHistory = result.rows.length === 50; redraw = true;
                    }
                    merge(result.rows,{redraw});
                } else report(t(9));
            } while (again);
        })().catch(()=>{ if (epoch === gen) report(t(9)); }).finally(()=>{ if (epoch === gen) loading = null; });
        return loading;
    }
    // Keep a send in flight when the panel is minimized or another thread opens.
    const pendingSends = new Set();
    function buttonState() { send.disabled = pendingSends.has(owner+'|'+selected) || !input.value.trim(); }
    input.addEventListener('input',buttonState);
    input.addEventListener('compositionstart',()=>{ composing = true; buttonState(); });
    input.addEventListener('compositionend',()=>{
        composing = false; compositionEnd = performance.now(); buttonState();
        if (sendAfterComposition) { sendAfterComposition = false; queueMicrotask(()=>composer.requestSubmit()); }
    });
    // Tapping Send commits the syllable still underlined by the mobile IME.
    // The Enter key used to choose a character never takes this path.
    send.addEventListener('click',event=>{
        if (!composing) return;
        event.preventDefault();
        sendAfterComposition = true; input.blur();
    });
    input.addEventListener('keydown',e => {
        if (e.key !== 'Enter' || e.isComposing || composing || e.keyCode === 229 || performance.now()-compositionEnd < 80) return;
        if (!e.shiftKey && (e.ctrlKey || e.metaKey || !matchMedia('(pointer: coarse)').matches)) {
            e.preventDefault(); composer.requestSubmit();
        }
    });
    composer.addEventListener('submit',async e => {
        e.preventDefault();
        const body = input.value.trim(), user = owner, peer = selected, original = input.value;
        const key = user+'|'+peer;
        if (!body || !conversationAvailable(peer) || composing || pendingSends.has(key) || !expanded) return;
        pendingSends.add(key); buttonState(); report('');
        try {
            const room = groupRoom();
            const r = room ? await LpSocial.sendGroupMessage(room,body,null,{expectedUserId:user}) :
                await LpSocial.sendMessage(peer,body,null,{expectedUserId:user});
            if (owner !== user) return;
            if (r.ok && drafts.get(peer) === original) drafts.delete(peer);
            if (selected !== peer) return;
            if (!r.ok) {
                if (expanded) {
                    // chat_muted comes back as the raw error text; show the specific reason (with the end time) instead of the generic failure.
                    if (/chat_muted|P0010/.test(String(r.error || ''))) {
                        report(chatLocked[locale()]);
                        moderation().then(m => { const why = m.chatBlockedReason({message:r.error}); if (why && owner === user && selected === peer) report(why); }).catch(()=>{});
                    } else report(t(9));
                }
                return;
            }
            if (input.value === original) input.value = '';
            if (!expanded) return;
            if (r.message && typeof r.message === 'object') merge([r.message]);
            log.scrollTop = log.scrollHeight;
            await history();
        } catch (_) { if (owner === user && selected === peer && expanded) report(t(9)); }
        finally { pendingSends.delete(key); buttonState(); }
    });
    const inviteAction = btn('',()=>{ const f = accepted(selected); if (f) invite(f); }, 'lp-m-invite');
    thread.prepend(inviteAction);
    // ui-ko: Korean lines break between words only (lp-messenger.css). <html lang> is always ko, so :lang() cannot tell.
    function updateLanguage() { sheet.classList.toggle('ui-ko',locale() === 'ko'); inviteAction.textContent = t(14); paint(true); }
    log.addEventListener('scroll',()=>{
        followTail = log.scrollHeight-log.scrollTop-log.clientHeight < 60;
        readVisible();
    },{passive:true});
    for (const event of ['keydown','keyup','keypress','pointerdown','pointerup','touchstart','touchend','click']) sheet.addEventListener(event,e=>e.stopPropagation());
    sheet.addEventListener('cancel',e => { e.preventDefault(); collapse(); });
    sheet.addEventListener('close',()=>{ if (expanded && !sheet.open) collapse(); });
    window.addEventListener('focus',()=>{ if (expanded && selected) history(); });
    document.addEventListener('visibilitychange',()=>{ if (!document.hidden && expanded && selected) history(); });
    window.addEventListener('lp:messenger-update',e=>updateCounts(e.detail));
    window.addEventListener('lp:friendships-changed',e=>{ if (owner && e.detail.userId === owner) applyFriends(e.detail.rows); });
    window.addEventListener('lp:messenger-groups',e=>{ if (owner && e.detail.userId === owner) applyGroups(e.detail.rows); });
    window.addEventListener('lp:messenger-inbox',e=>{
        if (!owner || e.detail.userId !== owner) return;
        inbox = new Map(e.detail.rows.map(r=>[r.friend_id,r]));
        paint();
    });
    window.addEventListener('storage',e=>{ if (e.newValue && /^sb-.+-auth-token$/.test(e.key || '')) ready().catch(()=>{}); });
    document.addEventListener('lp:langchanged',updateLanguage);
    window.addEventListener('resize',updateViewport);
    window.visualViewport?.addEventListener('resize', updateViewport);
    window.visualViewport?.addEventListener('scroll', updateViewport);
    // Guests go straight to the sign-in page and come back here afterwards.
    homeEntry?.addEventListener('click',e=>{
        e.preventDefault();
        if (owner || hasSession()) open();
        else location.href = '/auth/?return='+encodeURIComponent(location.pathname+location.search+location.hash);
    });
    window.LpMessengerPanel = {open,openChat:open,openGroup:id=>open('group:'+id),collapse,spot:launcherSpot};
    // The default anchor is measurable only once the stylesheet applies.
    style.addEventListener('load',()=>window.LpChrome?.refresh());
    window.LpMessengerBar = true;
    document.documentElement.classList.add('lp-has-messenger');
    updateLanguage(); buttonState(); moveLauncher();
    window.LpChrome?.refresh();
    if (hasSession() || window.LpNotify) ready().catch(()=>{});
    if (!window.lpMemberNotifyReady && window.supabase && typeof getSupabase === 'function') {
        getSupabase().auth.onAuthStateChange((_event,session)=>{ if (session) setTimeout(()=>ready().catch(()=>{}),0); });
    }
})();
