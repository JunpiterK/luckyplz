/* 랜덤뽑기 공용 설정 화면 — 이름 넣기 (2026-12-23)
   운영자: "사람 이름을 넣거나 설정하는 것이 더 직관적이고 사용하기 편하게" + "나머지 랜덤뽑기 게임도 같이".

   이름은 큰 입력칸 하나에 쓰고 Enter — 쉼표·줄바꿈·엑셀에서 복사한 표도 한 번에 나눠 넣는다. 넣은 이름은 캡슐 모양 칩이 되고
   칩을 누르면 바로 고친다. 비어 있는 칩('참가자 1')은 이름을 넣기 시작하면 사라지고, 사람 수를 − + 로 직접 정했으면 남는다.

   게임 쪽 약속(방 어댑터·저장 그룹이 그대로 쓴다): 한 사람 = box 안의 .{rowClass} 하나, 그 안에 input[type=text](+게임이 넣은 select 등).
   const N=LpSetup.names({box, top, foot, rowClass, max, min, def, lang, ph:i=>'참가자 1', dot:i=>'#ef4136', extra:(row,i)=>{}, onChange:()=>{}, onSound:k=>{}})
     N.count  N.names()  N.add(['민준',…]|'민준, 서연')  N.set([{name,…}],fill)  N.setCount(n)  N.refresh()  N.relabel() */
(function(){
'use strict';
/* 첫 방문 — 고른 말이 없으면 브라우저 말로 시작한다(홈과 같은 규칙). 여기서 안 하면 빙고·제비·보드게임이 누구에게나 영어로 열린다 */
try{if(!localStorage.getItem('luckyplz_lang'))(navigator.languages||[navigator.language||'']).some(function(v){var c=String(v).toLowerCase().split(/[-_]/)[0];return ' en ko ja zh es pt de fr ru ar hi th id vi tr '.indexOf(' '+c+' ')>=0&&(localStorage.setItem('luckyplz_lang',c),true)})}catch(_){}
var X={
ko:['이름 입력 (쉼표로 여러 명)','추가','비우기','{n}명 추가했어요','되돌리기','최대 {n}명까지예요','{n}명','명단을 비웠어요','{t} 뺐어요','한 명 줄이기','한 명 늘리기','빼기'],
en:['Type names (comma for many)','Add','Clear','Added {n}','Undo','Up to {n} people','{n}','List cleared','Removed {t}','One fewer','One more','Remove'],
ja:['名前を入力（読点で複数）','追加','クリア','{n}人追加しました','元に戻す','最大{n}人まで','{n}人','名簿を空にしました','{t}を外しました','1人減らす','1人増やす','外す'],
zh:['输入名字（逗号分隔多人）','添加','清空','已添加{n}人','撤销','最多{n}人','{n}人','名单已清空','已移除{t}','减少一人','增加一人','移除'],
es:['Nombres (separa con comas)','Añadir','Vaciar','{n} añadidos','Deshacer','Máximo {n} personas','{n}','Lista vaciada','{t} fuera','Uno menos','Uno más','Quitar'],
pt:['Nomes (separe com vírgulas)','Adicionar','Limpar','{n} adicionados','Desfazer','Máximo de {n} pessoas','{n}','Lista limpa','{t} saiu','Um a menos','Um a mais','Remover'],
de:['Namen (mit Komma trennen)','Hinzufügen','Leeren','{n} hinzugefügt','Rückgängig','Maximal {n} Personen','{n}','Liste geleert','{t} entfernt','Einer weniger','Einer mehr','Entfernen'],
fr:['Noms (séparés par des virgules)','Ajouter','Vider','{n} ajoutés','Annuler','{n} personnes maximum','{n}','Liste vidée','{t} retiré','Un de moins','Un de plus','Retirer'],
ru:['Имена (через запятую)','Добавить','Очистить','Добавлено: {n}','Отменить','Не больше {n}','{n}','Список очищен','Убрано: {t}','Меньше','Больше','Убрать'],
ar:['اكتب الأسماء (افصل بفاصلة)','إضافة','مسح','تمت إضافة {n}','تراجع','{n} كحد أقصى','{n}','تم مسح القائمة','تمت إزالة {t}','أقل','أكثر','إزالة'],
hi:['नाम लिखें (कॉमा से अलग)','जोड़ें','खाली करें','{n} जोड़े गए','वापस लें','अधिकतम {n} लोग','{n}','सूची खाली की','{t} हटाया','एक कम','एक ज़्यादा','हटाएँ'],
th:['พิมพ์ชื่อ (คั่นด้วยจุลภาค)','เพิ่ม','ล้าง','เพิ่มแล้ว {n} คน','เลิกทำ','สูงสุด {n} คน','{n}','ล้างรายชื่อแล้ว','นำ {t} ออกแล้ว','ลดหนึ่งคน','เพิ่มหนึ่งคน','เอาออก'],
id:['Ketik nama (pisah dengan koma)','Tambah','Kosongkan','{n} ditambahkan','Urungkan','Maksimal {n} orang','{n}','Daftar dikosongkan','{t} dihapus','Kurangi satu','Tambah satu','Hapus'],
vi:['Nhập tên (cách bằng dấu phẩy)','Thêm','Xóa hết','Đã thêm {n}','Hoàn tác','Tối đa {n} người','{n}','Đã xóa danh sách','Đã bỏ {t}','Bớt một','Thêm một','Bỏ'],
tr:['İsim yaz (virgülle ayır)','Ekle','Temizle','{n} eklendi','Geri al','En fazla {n} kişi','{n}','Liste temizlendi','{t} çıkarıldı','Bir eksik','Bir fazla','Çıkar']};
/* 게임마다 같은 말 — LpSetup.t(언어,'again') */
var W={
ko:{none:'없음',again:'다시 하기',oneof:'{n}개 중 하나를 뽑아요',edit:'명단 바꾸기',opts:'옵션',watch:'같이 보기',wait:'방장이 시작하면 여기서 같이 봐요',people:'{n}명',sound:'효과음',shuffle:'순서 섞기',sort:'가나다순',names:'참가자'},
en:{none:'None',again:'Play again',oneof:'Picks 1 of {n}',edit:'Edit list',opts:'Options',watch:'Watch together',wait:'You’ll watch here when the host starts',people:'{n} people',sound:'Sound',shuffle:'Shuffle order',sort:'Sort A–Z',names:'Players'},
ja:{none:'なし',again:'もう一度',oneof:'{n}個から1つ選びます',edit:'名簿を編集',opts:'オプション',watch:'みんなで見る',wait:'ホストが開始するとここで一緒に見られます',people:'{n}人',sound:'効果音',shuffle:'順番をシャッフル',sort:'名前順',names:'参加者'},
zh:{none:'无',again:'再来一次',oneof:'从{n}个中抽1个',edit:'修改名单',opts:'选项',watch:'一起看',wait:'房主开始后在这里一起看',people:'{n}人',sound:'音效',shuffle:'打乱顺序',sort:'按名称排序',names:'参与者'},
es:{none:'Nada',again:'Otra vez',oneof:'Elige 1 de {n}',edit:'Editar lista',opts:'Opciones',watch:'Ver juntos',wait:'Lo verás aquí cuando empiece el anfitrión',people:'{n} personas',sound:'Sonido',shuffle:'Mezclar orden',sort:'Ordenar A–Z',names:'Jugadores'},
pt:{none:'Nada',again:'De novo',oneof:'Sorteia 1 de {n}',edit:'Editar lista',opts:'Opções',watch:'Ver juntos',wait:'Você verá aqui quando o anfitrião começar',people:'{n} pessoas',sound:'Som',shuffle:'Embaralhar ordem',sort:'Ordenar A–Z',names:'Jogadores'},
de:{none:'Ohne',again:'Nochmal',oneof:'Zieht 1 aus {n}',edit:'Liste ändern',opts:'Optionen',watch:'Zusammen ansehen',wait:'Hier siehst du zu, sobald der Host startet',people:'{n} Personen',sound:'Ton',shuffle:'Mischen',sort:'A–Z sortieren',names:'Spieler'},
fr:{none:'Sans',again:'Rejouer',oneof:'Tire 1 sur {n}',edit:'Modifier',opts:'Options',watch:'Regarder ensemble',wait:'Vous verrez ici dès que l’hôte lance',people:'{n} personnes',sound:'Son',shuffle:'Mélanger',sort:'Trier A–Z',names:'Joueurs'},
ru:{none:'Нет',again:'Ещё раз',oneof:'Выбор: 1 из {n}',edit:'Изменить',opts:'Настройки',watch:'Смотреть вместе',wait:'Всё появится здесь, когда ведущий начнёт',people:'{n} чел.',sound:'Звук',shuffle:'Перемешать',sort:'По алфавиту',names:'Участники'},
ar:{none:'بدون',again:'مرة أخرى',oneof:'اختيار 1 من {n}',edit:'تعديل القائمة',opts:'خيارات',watch:'شاهدوا معًا',wait:'ستشاهد هنا عندما يبدأ المضيف',people:'{n} أشخاص',sound:'الصوت',shuffle:'خلط الترتيب',sort:'ترتيب أبجدي',names:'المشاركون'},
hi:{none:'नहीं',again:'फिर से',oneof:'{n} में से 1',edit:'सूची बदलें',opts:'विकल्प',watch:'साथ देखें',wait:'होस्ट शुरू करेगा तो यहाँ दिखेगा',people:'{n} लोग',sound:'ध्वनि',shuffle:'क्रम मिलाएँ',sort:'नाम से क्रम',names:'खिलाड़ी'},
th:{none:'ไม่มี',again:'อีกครั้ง',oneof:'สุ่ม 1 จาก {n}',edit:'แก้รายชื่อ',opts:'ตัวเลือก',watch:'ดูด้วยกัน',wait:'เมื่อโฮสต์เริ่ม คุณจะดูได้ที่นี่',people:'{n} คน',sound:'เสียง',shuffle:'สลับลำดับ',sort:'เรียงตามชื่อ',names:'ผู้เล่น'},
id:{none:'Tanpa',again:'Main lagi',oneof:'Pilih 1 dari {n}',edit:'Ubah daftar',opts:'Opsi',watch:'Tonton bareng',wait:'Tampil di sini saat tuan rumah mulai',people:'{n} orang',sound:'Suara',shuffle:'Acak urutan',sort:'Urutkan A–Z',names:'Pemain'},
vi:{none:'Không',again:'Chơi lại',oneof:'Chọn 1 trong {n}',edit:'Sửa danh sách',opts:'Tùy chọn',watch:'Xem cùng nhau',wait:'Bạn sẽ xem ở đây khi chủ phòng bắt đầu',people:'{n} người',sound:'Âm thanh',shuffle:'Trộn thứ tự',sort:'Xếp A–Z',names:'Người chơi'},
tr:{none:'Yok',again:'Tekrar',oneof:'{n} içinden 1 seçilir',edit:'Listeyi düzenle',opts:'Seçenekler',watch:'Birlikte izle',wait:'Kurucu başlatınca burada izlersin',people:'{n} kişi',sound:'Ses',shuffle:'Karıştır',sort:'A–Z sırala',names:'Oyuncular'}};
/* 명단 저장·불러오기(groups.js) 글자 — 로그인 전이면 이 기기에, 로그인하면 계정에 */
var GL={
ko:['내 명단','저장','저장한 명단이 없어요','로그인하면 다른 기기에서도 보여요','명단 이름','이 명단을 지울까요?','이름을 먼저 넣어 주세요','저장했어요'],
en:['My lists','Save','No saved lists yet','Sign in to see them on other devices','List name','Delete this list?','Add names first','Saved'],
ja:['マイ名簿','保存','保存した名簿はありません','ログインすると他の端末でも見られます','名簿の名前','この名簿を削除しますか？','先に名前を入れてください','保存しました'],
zh:['我的名单','保存','还没有保存的名单','登录后可在其他设备查看','名单名称','删除这个名单？','请先添加名字','已保存'],
es:['Mis listas','Guardar','Aún no hay listas','Inicia sesión para verlas en otros dispositivos','Nombre de la lista','¿Borrar esta lista?','Añade nombres primero','Guardada'],
pt:['Minhas listas','Salvar','Nenhuma lista salva','Entre para ver em outros aparelhos','Nome da lista','Apagar esta lista?','Adicione nomes primeiro','Salva'],
de:['Listen','Speichern','Noch keine Listen','Anmelden, um sie auf anderen Geräten zu sehen','Name der Liste','Diese Liste löschen?','Erst Namen eingeben','Gespeichert'],
fr:['Mes listes','Garder','Aucune liste enregistrée','Connectez-vous pour les voir ailleurs','Nom de la liste','Supprimer cette liste ?','Ajoutez d’abord des noms','Enregistré'],
ru:['Списки','Сохранить','Нет сохранённых списков','Войдите, чтобы видеть их на других устройствах','Название списка','Удалить этот список?','Сначала добавьте имена','Сохранено'],
ar:['قوائمي','حفظ','لا توجد قوائم محفوظة','سجّل الدخول لرؤيتها على أجهزة أخرى','اسم القائمة','حذف هذه القائمة؟','أضف الأسماء أولًا','تم الحفظ'],
hi:['सूचियाँ','सहेजें','कोई सहेजी सूची नहीं','दूसरे डिवाइस पर देखने के लिए लॉग इन करें','सूची का नाम','यह सूची हटाएँ?','पहले नाम जोड़ें','सहेजा गया'],
th:['รายชื่อ','บันทึก','ยังไม่มีรายชื่อที่บันทึก','เข้าสู่ระบบเพื่อดูในเครื่องอื่น','ชื่อรายการ','ลบรายการนี้?','เพิ่มชื่อก่อน','บันทึกแล้ว'],
id:['Daftarku','Simpan','Belum ada daftar','Masuk untuk melihatnya di perangkat lain','Nama daftar','Hapus daftar ini?','Tambahkan nama dulu','Tersimpan'],
vi:['Danh sách','Lưu','Chưa có danh sách nào','Đăng nhập để xem trên thiết bị khác','Tên danh sách','Xóa danh sách này?','Hãy thêm tên trước','Đã lưu'],
tr:['Listelerim','Kaydet','Kayıtlı liste yok','Diğer cihazlarda görmek için giriş yap','Liste adı','Bu liste silinsin mi?','Önce isim ekle','Kaydedildi']};
var GW=null;
function glab(l){var a=GL[l]||GL.en;return{load:a[0],save:a[1],empty:a[2],loginCTA:a[3],prompt:a[4],confirmDelete:a[5],noMembers:a[6],saved:a[7]}}
/* LpSetup.groups({mount, lang:()=>lang, get:()=>['이름'], set:list=>{}, want:'names'|'pairs'}) */
function groups(o){
    if(!window.mountGroupsWidget||!o.mount)return null;
    try{var w=mountGroupsWidget({container:o.mount,labels:glab(o.lang()),want:o.want,getMembers:o.get,setMembers:o.set});GW={l:function(){w.setLabels(glab(o.lang()))}};return w}catch(e){return null}
}
function word(l,k,v){var t=(W[l]||W.en)[k]||W.en[k]||k;if(v)for(var x in v)t=t.replace('{'+x+'}',v[x]);return t}
var K={ph:0,add:1,clear:2,added:3,undo:4,max:5,n:6,cleared:7,removed:8,less:9,more:10,del:11};

/* 붙여 넣은 글을 이름으로 나눈다. 줄·쉼표·탭·세미콜론·가운뎃점은 늘 나누고, 빈칸은 전부 한글 2~4자일 때만('김 민준'·'Mary Ann' 은 한 이름) */
function split(s,len){
    s=String(s||'').replace(/[\u200b-\u200f\u2060\ufeff]/g,'');
    var a=s.split(/[\r\n\t,;，、；؛،|\/]+/),out=[];
    a.forEach(function(x){
        x=x.replace(/^\s*(?:\(?\d{1,3}\s*[.)\]:]|[-•*·▪●○☐✓]+)\s*/,'').replace(/[<>&"']/g,'').replace(/\s+/g,' ').trim();if(!x)return;
        var p=x.split(' ');
        if(p.length>1&&p.every(function(w){return/^[가-힣]{2,4}$/.test(w)}))p.forEach(function(w){out.push(w)});else out.push(x.slice(0,len||20));
    });
    return out;
}
var meas=null;
function width(el){
    try{meas=meas||document.createElement('canvas').getContext('2d');var c=getComputedStyle(el);meas.font=c.fontWeight+' '+c.fontSize+' '+c.fontFamily;
        return Math.ceil(meas.measureText(el.value||el.placeholder||'').width)+8}catch(e){return 60}
}
var toastEl=null,toastT=0;
function toast(msg,act,fn){
    if(!toastEl){toastEl=document.createElement('div');toastEl.className='st-toast';toastEl.setAttribute('role','status');document.body.appendChild(toastEl)}
    toastEl.textContent='';var s=document.createElement('span');s.textContent=msg;toastEl.appendChild(s);
    if(act){var b=document.createElement('button');b.type='button';b.textContent=act;b.onclick=function(){hide();fn()};toastEl.appendChild(b)}
    /* 단추를 가리지 않게 앞그림 쪽에 띄운다 — 폰은 카드 바로 위, 넓은 화면은 왼쪽 그림 아래 */
    var h=document.querySelector('.st-hero'),r=h&&h.getBoundingClientRect(),st=toastEl.style;
    if(r&&r.width){var wide=r.right<innerWidth*.75;st.left=(r.left+r.width/2)+'px';st.bottom=Math.round(innerHeight-r.bottom+(wide?18:8))+'px';st.maxWidth=Math.min(r.width-(wide?16:24),420)+'px'}
    else st.left=st.bottom=st.maxWidth='';
    clearTimeout(toastT);requestAnimationFrame(function(){toastEl.classList.add('on')});toastT=setTimeout(hide,act?4200:2200);
}
function hide(){clearTimeout(toastT);if(toastEl)toastEl.classList.remove('on')}

function names(o){
    var box=o.box,cls=o.rowClass||'player-row',MAX=o.max||40,MIN=o.min||2,LEN=o.len||20;
    var DOT=['#e23a2e','#f5820b','#f7b500','#1fa85b','#1f7fe0','#e4458c'];
    var auto=true;      /* 빈 칩은 이름을 넣으면 사라진다. − + 로 수를 정하면 false */
    var N={};
    function L(k,v){var t=(X[o.lang?o.lang():'en']||X.en)[K[k]];if(v)for(var x in v)t=t.replace('{'+x+'}',v[x]);return t}
    function rows(){return [].slice.call(box.querySelectorAll('.'+cls))}
    function inp(r){return r.querySelector('input[type="text"]')}
    function val(r){return inp(r).value.trim()}
    function mk(name){
        var r=document.createElement('div');r.className=cls+' st-chip';
        r.innerHTML='<span class="st-dot" aria-hidden="true"></span><input type="text" maxlength="'+LEN+'" enterkeyhint="next" autocomplete="off" spellcheck="false"><button type="button" class="st-x rm-btn" tabindex="-1"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8m0-8l-8 8" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button>';
        var i=inp(r);if(name)i.value=name;
        i.addEventListener('input',function(){look(r);changed(1)});
        i.addEventListener('focus',function(){hide()});
        i.addEventListener('blur',function(){cols();if(auto&&!i.value.trim()&&rows().some(val))setTimeout(function(){if(document.activeElement!==i&&!i.value.trim()){trim();changed()}},60)});
        i.addEventListener('paste',function(e){var t=(e.clipboardData||window.clipboardData).getData('text'),a=split(t,LEN);if(a.length<2)return;e.preventDefault();i.value='';if(auto)look(r);N.add(a)});
        r.querySelector('.st-x').addEventListener('click',function(){drop(r)});
        if(o.extra)o.extra(r);
        return r;
    }
    function look(r){r.classList.toggle('is-ghost',!inp(r).value.trim())}
    /* 열 수 = 가장 긴 이름이 다 보이는 만큼(2열까지). 칸 전체 크기는 그대로라 아래 단추는 움직이지 않는다 */
    function cols(){
        var W=box.clientWidth-6;if(W<60)return;var side=56+(typeof o.pad==="function"?o.pad():o.pad||0),base=Math.max(2,Math.floor((W+6)/(side+58+6))),need=58;
        rows().forEach(function(r){need=Math.max(need,width(inp(r)))});
        var c=Math.max(2,Math.min(base,Math.floor((W+6)/(side+need+6))));if(String(c)!==box.style.getPropertyValue('--cols'))box.style.setProperty('--cols',c);more()}
    function more(){box.classList.toggle('more',box.scrollHeight-box.clientHeight-box.scrollTop>12)}
    box.addEventListener('scroll',more,{passive:true});
    function snap(){return{a:auto,r:rows().map(function(r){return o.save?o.save(r,val(r)):{name:val(r)}})}}
    function back(s){auto=s.a;fill(s.r);changed()}
    function fill(list){box.textContent='';list.forEach(function(m){var r=mk(m.name||'');box.appendChild(r);if(o.load)o.load(r,m)})}
    /* 자동일 때: 이름이 하나라도 있으면 빈 칩을 걷는다(최소 인원만 남김) */
    function trim(){if(!auto)return;var rs=rows(),named=rs.filter(val).length;if(!named)return;var want=Math.max(MIN,named);
        for(var i=rs.length-1;i>=0&&rs.length>want;i--)if(!val(rs[i])){rs[i].remove();rs.splice(i,1)}
        while(rs.length<want){var r=mk('');box.appendChild(r);rs.push(r)}}
    function number(){rows().forEach(function(r,i){inp(r).placeholder=o.ph?o.ph(i):String(i+1);inp(r).setAttribute('aria-label',o.ph?o.ph(i):String(i+1));r.querySelector('.st-x').setAttribute('aria-label',L('del'));r.style.setProperty('--c',o.dot?o.dot(i):DOT[i%6]);look(r)});cols()}
    function changed(light){
        if(!light)number();
        var n=rows().length;N.count=n;
        if(cnt)cnt.textContent=L('n',{n:n});if(minus)minus.disabled=n<=MIN;if(plus)plus.disabled=n>=MAX;
        if(clr)clr.style.visibility=rows().some(val)?'':'hidden';
        if(o.onChange)o.onChange(n,!!light);
    }
    function drop(r){
        var s=snap(),nm=val(r);
        if(rows().length>MIN)r.remove();else{inp(r).value='';if(o.load)o.load(r,{name:''})}
        if(!rows().some(val)&&auto&&rows().length<(o.def||MIN)&&nm){fillGhosts()}
        changed();if(o.onSound)o.onSound('drop');if(nm)toast(L('removed',{t:nm}),L('undo'),function(){back(s)});
    }
    function fillGhosts(){while(rows().length<(o.def||MIN))box.appendChild(mk(''))}
    /* ── 위: 제목 줄의 − n + 와 이름 입력칸 ── */
    var cnt,minus,plus,clr,form,q,addB;
    if(o.step){o.step.className='st-step';o.step.innerHTML='<button type="button">−</button><b aria-live="polite"></b><button type="button">+</button>';
        minus=o.step.children[0];cnt=o.step.children[1];plus=o.step.children[2];
        minus.onclick=function(){var rs=rows();if(rs.length<=MIN)return;auto=false;var e=rs.filter(function(r){return!val(r)}).pop();if(e){e.remove();changed()}else drop(rs[rs.length-1]);if(o.onSound)o.onSound('drop')};
        plus.onclick=function(){if(rows().length>=MAX){toast(L('max',{n:MAX}));return}auto=false;var r=mk('');r.classList.add('is-new');box.appendChild(r);changed();box.scrollTop=1e6;if(o.onSound)o.onSound('add')}}
    if(o.top){form=document.createElement('form');form.className='st-add';form.setAttribute('autocomplete','off');form.innerHTML='<input type="text" class="st-q" enterkeyhint="done" autocomplete="off" autocapitalize="words" spellcheck="false"><button type="submit"></button>';o.top.appendChild(form);
        q=form.children[0];addB=form.children[1];
        form.addEventListener('submit',function(e){e.preventDefault();var t=q.value,a=split(t,LEN);q.value='';
            /* 조합 중 Enter: 마지막 글자가 다시 들어오는 브라우저가 있다 */
            setTimeout(function(){if(q.value&&t.slice(-q.value.length)===q.value)q.value=''},0);
            if(a.length)N.add(a);q.focus()});
        q.addEventListener('paste',function(e){var t=(e.clipboardData||window.clipboardData).getData('text'),a=split(t,LEN);if(a.length<2)return;e.preventDefault();N.add(a)})}
    if(o.foot&&o.tools){    /* 순서 섞기 · 정렬 — 이름과 딸린 값(실력 등)이 함께 움직인다 */
        var tool=function(k,d,fn){var b=document.createElement('button');b.type='button';b.className='st-tool';b.dataset.k=k;b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';b.onclick=function(){var s=snap();fn(s.r);auto=s.a;fill(s.r);changed();if(o.onSound)o.onSound('add')};o.foot.appendChild(b)},dir=-1;
        tool('shuffle','M3 7h3.5c5 0 6 10 11 10H21M3 17h3.5c1.700 0 2.900-1.100 3.900-2.600M14 9.500c.9-1.400 2-2.500 3.500-2.500H21M18.500 4.500L21 7l-2.500 2.500M18.500 14.500L21 17l-2.500 2.500',function(a){for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1)),t=a[i];a[i]=a[j];a[j]=t}});
        tool('sort','M7 4v16M3.500 16.500L7 20l3.500-3.500M13.500 6H21M13.500 12h5.500M13.500 18h3.500',function(a){dir=-dir;a.sort(function(x,y){if(!x.name||!y.name)return(x.name?0:1)-(y.name?0:1);return dir*x.name.localeCompare(y.name,undefined,{numeric:true,sensitivity:'base'})})});
        o.foot.querySelectorAll('.st-tool').forEach(function(b){b.lab=function(){var t=word(o.lang?o.lang():'en',b.dataset.k);b.title=t;b.setAttribute('aria-label',t)}})}
    if(o.foot){clr=document.createElement('button');clr.type='button';clr.className='st-link';o.foot.appendChild(clr);
        clr.onclick=function(){var s=snap();auto=true;fill([]);fillGhosts();changed();if(o.onSound)o.onSound('drop');toast(L('cleared'),L('undo'),function(){back(s)})}}
    /* ── 밖에서 쓰는 것 ── */
    N.rows=rows;N.input=q;N.toast=toast;
    N.names=function(){return rows().map(val).filter(Boolean)};
    N.add=function(list){
        if(typeof list==='string')list=split(list,LEN);if(!list.length)return 0;
        var s=snap(),k=0,full=false,last=null;
        list.forEach(function(nm){
            var e=rows().filter(function(r){return!val(r)})[0];
            if(e&&(!auto||rows().some(val)||k===0)){inp(e).value=nm;last=e;k++}
            else if(rows().length<MAX){last=mk(nm);box.appendChild(last);k++}else{full=true;return}
            if(auto)trim();last.classList.remove('is-new');void last.offsetWidth;last.classList.add('is-new');
        });
        changed();if(last){var b=box.getBoundingClientRect(),c=last.getBoundingClientRect();if(c.bottom>b.bottom||c.top<b.top)box.scrollTop+=c.bottom-b.bottom+8}
        if(o.onSound&&k)o.onSound('add');
        if(full)toast(L('max',{n:MAX}));else if(k>1)toast(L('added',{n:k}),L('undo'),function(){back(s)});
        return k;
    };
    N.has=function(nm){return rows().some(function(r){return val(r)===nm})};
    /* 명단 통째로 바꾸기(그룹·최근 명단·방). [{name,…}] 또는 ['이름'] */
    N.set=function(list){list=list.slice(0,MAX).map(function(m){return typeof m==='string'?{name:m}:m});auto=list.every(function(m){return m.name});fill(list);while(rows().length<MIN)box.appendChild(mk(''));changed()};
    /* 수만 맞춘다 — 기존 이름은 앞에서부터 남긴다 */
    N.setCount=function(n){n=Math.max(MIN,Math.min(MAX,n|0));var rs=rows();while(rs.length>n)rs.pop().remove();while(rows().length<n)box.appendChild(mk(''));changed()};
    N.refresh=function(){N.count=rows().length;changed()};
    N.relabel=function(){if(q){q.placeholder=L('ph');q.setAttribute('aria-label',L('ph'));addB.textContent=L('add')}if(clr)clr.textContent=L('clear');if(o.foot)o.foot.querySelectorAll('.st-tool').forEach(function(b){b.lab()});if(minus){minus.setAttribute('aria-label',L('less'));plus.setAttribute('aria-label',L('more'))}changed()};
    N.explicit=function(on){auto=!on};
    fillGhosts();N.relabel();
    N.cols=cols;if(document.fonts&&document.fonts.ready)document.fonts.ready.then(cols);
    window.addEventListener('resize',cols);if(window.ResizeObserver)new ResizeObserver(cols).observe(box);
    return N;
}
/* 언어 고르기 — 깃발 줄 대신 오른쪽 위 붙박이 하나(기기 기본 목록). 게임이 쓰던 .lang-btn 을 대신 눌러 주므로 게임 코드는 그대로다 */
var LN={en:'English',gb:'English (UK)',ko:'한국어',ja:'日本語',zh:'中文',es:'Español',pt:'Português',de:'Deutsch',fr:'Français',ru:'Русский',ar:'العربية',hi:'हिन्दी',th:'ไทย',id:'Indonesia',vi:'Tiếng Việt',tr:'Türkçe'};
function lang(bar,parent){
    if(!bar||document.querySelector('.st-lang'))return;
    var have=[].map.call(bar.querySelectorAll('.lang-btn'),function(b){return b.dataset.lang}),w=document.createElement('label'),s=document.createElement('select'),n=document.createElement('span');
    w.className='st-lang';w.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>';
    s.setAttribute('aria-label','Language');
    Object.keys(LN).forEach(function(k){if(have.indexOf(k)<0)return;var op=document.createElement('option');op.value=k;op.textContent=LN[k];s.appendChild(op)});
    w.appendChild(n);w.appendChild(s);parent.appendChild(w);
    function sync(){var a=bar.querySelector('.lang-btn.active');if(a){document.documentElement.dataset.stLang=a.dataset.lang;document.documentElement.style.setProperty('--st-f',(/^(ja|zh|th|hi|ar|vi|ru)$/.test(a.dataset.lang)?'':'Jua,')+'"Noto Sans KR","Hiragino Maru Gothic ProN","Yu Gothic UI","PingFang SC","Microsoft YaHei",system-ui,sans-serif');document.documentElement.style.setProperty('--st-fw',/^(ja|zh|th|hi|ar|vi|ru)$/.test(a.dataset.lang)?'700':'400');s.value=a.dataset.lang;n.textContent=LN[a.dataset.lang]||''}}
    s.addEventListener('change',function(){var b=bar.querySelector('.lang-btn[data-lang="'+s.value+'"]');if(b)b.click();n.textContent=LN[s.value]||'';setTimeout(sync,30)});
    new MutationObserver(sync).observe(bar,{subtree:true,attributes:true,attributeFilter:['class']});sync();
}
/* 설정 화면이 보이는 동안만 html.st-on — 떠 있는 사이트 단추(메신저 등)가 카드를 가리지 않게 비켜 둔다 */
function watch(wrap,res){
    fit(wrap);
    var H=document.documentElement;function seen(e){return!!e&&getComputedStyle(e).display!=='none'}function f(){H.classList.toggle('st-on',seen(wrap));H.classList.toggle('st-play',!seen(wrap)&&!seen(res))}
    if(res){var rf=function(){H.classList.toggle('st-res-on',seen(res));f()};new MutationObserver(rf).observe(res,{attributes:true,attributeFilter:['style','class','hidden']});rf()}
    new MutationObserver(f).observe(wrap,{attributes:true,attributeFilter:['style','class','hidden']});f();
    /* 폰 제목 줄: 홈 단추 폭을 재서 그만큼 비우고, 긴 제목은 글자를 줄인다 */
    var h=wrap.querySelector('.st-h1'),nav=document.querySelector('.lp-game-entry-nav');
    function title(){
        if(!h||!h.clientWidth)return;h.style.removeProperty('--h1');
        if(innerWidth>=900){   /* 넓은 화면: 홈 단추 줄과 겹치면 글자를 줄이고, 그래도 겹치면 한 줄 내린다 */
            h.style.fontSize=h.style.paddingTop='';if(!nav)return;
            var nr=0,nb=0;[nav].concat([].slice.call(nav.querySelectorAll('a,button'))).forEach(function(e){var r=e.getBoundingClientRect();if(r.width&&r.height&&r.top<40&&r.width<innerWidth*.5){nr=Math.max(nr,r.right);nb=Math.max(nb,r.bottom)}});
            var g=document.createRange();g.selectNodeContents(h);var hit=function(){var r=g.getBoundingClientRect();return r.left<nr+14&&r.top<nb},z=parseFloat(getComputedStyle(h).fontSize);
            while(hit()&&z>30)h.style.fontSize=(z-=2)+'px';
            if(hit())h.style.paddingTop=(nb-h.getBoundingClientRect().top+8)+'px';return;
        }
        h.style.fontSize=h.style.paddingTop='';
        var w=0,fs=26,L=h.getBoundingClientRect().left;if(nav)[nav].concat([].slice.call(nav.querySelectorAll('a,button'))).forEach(function(e){var r=e.getBoundingClientRect();if(r.width&&r.height&&r.top<30&&r.right<innerWidth*.7)w=Math.max(w,Math.ceil(r.right-L)+6)});h.style.setProperty('--nw',Math.max(0,w)+'px');
        while(fs>10&&(h.style.setProperty('--h1',fs+'px'),h.scrollWidth>h.clientWidth))fs--;
    }
    if(document.fonts&&document.fonts.addEventListener)document.fonts.addEventListener('loadingdone',title);
    function watch(){if(!nav)return;if(window.ResizeObserver)new ResizeObserver(title).observe(nav);new MutationObserver(title).observe(nav,{childList:true,subtree:true,characterData:true})}
    if(h){new MutationObserver(title).observe(h,{childList:true,characterData:true,subtree:true});window.addEventListener('resize',title);watch();if(!nav){var bo=new MutationObserver(function(){nav=document.querySelector('.lp-game-entry-nav');if(nav){bo.disconnect();watch();title()}});bo.observe(document.body,{childList:true})}if(document.fonts&&document.fonts.ready)document.fonts.ready.then(title);title()}
}
/* 방(같이 보기) — 방에 들어가면 공용 방 UI 의 명단 띠가 시작 줄 위 칸(.st-room)에 들어오고, '같이 보기' 단추는 '초대'가 된다 */
var INV={ko:'초대하기',en:'Invite',ja:'招待',zh:'邀请',es:'Invitar',pt:'Convidar',de:'Einladen',fr:'Inviter',ru:'Пригласить',ar:'دعوة',hi:'आमंत्रण',th:'เชิญ',id:'Undang',vi:'Mời',tr:'Davet et'};
/* 보기만 하는 추첨이 아니라 각자 폰으로 함께 하는 게임은 page({play:true}) */
var PLAY={ko:'같이 하기',en:'Play together',ja:'みんなで遊ぶ',zh:'一起玩',es:'Jugar juntos',pt:'Jogar juntos',de:'Zusammen spielen',fr:'Jouer ensemble',ru:'Играть вместе',ar:'العبوا معًا',hi:'साथ खेलें',th:'เล่นด้วยกัน',id:'Main bareng',vi:'Chơi cùng nhau',tr:'Birlikte oyna'};
var PLAYW={ko:'방장이 시작하면 같이 시작돼요',en:'The game begins when the host starts',ja:'ホストが始めると一緒に始まります',zh:'房主开始后大家一起开始',es:'Empieza cuando el anfitrión dé inicio',pt:'Começa quando o anfitrião iniciar',de:'Los geht’s, sobald der Host startet',fr:'La partie commence quand l’hôte lance',ru:'Начнётся, когда ведущий запустит игру',ar:'تبدأ اللعبة عندما يبدأ المضيف',hi:'होस्ट के शुरू करते ही खेल शुरू होगा',th:'เริ่มพร้อมกันเมื่อโฮสต์กดเริ่ม',id:'Mulai saat tuan rumah memulai',vi:'Bắt đầu khi chủ phòng bấm bắt đầu',tr:'Kurucu başlatınca oyun başlar'};
function room(o){
    var bar=o.bar,lab=o.label,slot=document.createElement('div'),n=0;slot.className='st-room';bar.insertBefore(slot,bar.firstChild);
    function sync(){var on=!!slot.querySelector('.lpr-strip');bar.classList.toggle('has-room',on);if(lab)lab.textContent=on?(INV[o.lang()]||INV.en):o.text();if(o.btn)o.btn.classList.toggle('on',on)}
    new MutationObserver(sync).observe(slot,{childList:true});
    var iv=setInterval(function(){if(window.LpRoomsUI&&LpRoomsUI.config){clearInterval(iv);LpRoomsUI.config({stripEl:function(){return slot}})}},300);
    return sync;
}
/* 선택 단추 글자가 칸보다 길면 글자를 줄인다 — 칸 크기는 그대로(자리 고정 규칙) */
function fit(root){
    var q='.st-seg button,.st-pick button,.st-pick small,.st-hd h2,.st-hd h3,.st-link,.st-ghost span,#startBtn,.st-lb,.st-opt .st-step b',w=0;
    function run(){w=0;root.querySelectorAll(q).forEach(function(b){if(!b.clientWidth)return;b.style.removeProperty('font-size');var c=getComputedStyle(b),fs=parseFloat(c.fontSize),n=0;
        while(n++<12&&fs>9.6&&(b.scrollWidth>b.clientWidth+1||b.scrollHeight>b.clientHeight+3)){fs-=.75;b.style.setProperty('font-size',fs+'px','important')}})}
    function later(){if(!w)w=requestAnimationFrame(run)}
    new MutationObserver(later).observe(root,{subtree:true,childList:true,characterData:true});window.addEventListener('resize',later);
    if(document.fonts&&document.fonts.ready){document.fonts.ready.then(later);if(document.fonts.addEventListener)document.fonts.addEventListener('loadingdone',later)}later();return later;
}
/* 한 번에 붙이기 — 언어 단추·화면 감시·방 단추·공통 낱말(data-st-t="again" 처럼 적힌 곳)·아래 요약 줄.
   const PG=LpSetup.page({lang:()=>lang, sum:()=>'6명 · 2팀'}); 값이 바뀌면 PG.sum()
   langs:['ko','en',…] = 깃발 줄이 없는 게임의 언어 목록 · res:'결과 화면 id'(기본 resultScreen)
   play:true = 방 단추 글이 '같이 하기' · row:true = 폰에서 게임 중 떠 있는 사이트 단추를 위쪽 한 줄로(게임판 왼쪽을 안 가린다). 게임은 위 96px 를 비워 둔다 */
function page(o){
    var $=function(i){return document.getElementById(i)},wrap=$('setupWrap'),bar=wrap.querySelector('.st-bar'),btn=bar.querySelector('[data-st-room]'),R=null;
    if(btn)R=room({bar:bar,btn:btn,label:btn.querySelector('span'),lang:o.lang,text:function(){return o.play?(PLAY[o.lang()]||PLAY.en):word(o.lang(),'watch')}});
    function sum(){var e=bar.querySelector('.st-sum');if(e&&o.sum)e.textContent=o.sum()}
    function relabel(){var l=o.lang();document.querySelectorAll('[data-st-t]').forEach(function(e){e.textContent=o.play&&e.dataset.stT==='wait'?(PLAYW[l]||PLAYW.en):word(l,e.dataset.stT)});if(R)R();if(GW)GW.l();if(o.relabel)o.relabel();sum()}
    new MutationObserver(relabel).observe(document.documentElement,{attributes:true,attributeFilter:['data-st-lang']});
    if(o.row)document.documentElement.classList.add('st-row1');
    var lb=$('langBar');
    if(!lb&&o.langs){   /* 깃발 줄이 없던 게임: 고를 말만 적으면 된다. 고르면 luckyplz_lang 을 바꾸고 lp:langchanged 를 알린다 */
        lb=document.createElement('div');lb.id='langBar';lb.hidden=true;
        var mark=function(){lb.querySelectorAll('.lang-btn').forEach(function(b){b.classList.toggle('active',b.dataset.lang===o.lang())})};
        o.langs.forEach(function(k){var b=document.createElement('button');b.type='button';b.className='lang-btn';b.dataset.lang=k;b.addEventListener('click',function(){try{localStorage.setItem('luckyplz_lang',k)}catch(_){}document.dispatchEvent(new CustomEvent('lp:langchanged',{detail:{lang:k}}));mark()});lb.appendChild(b)});
        wrap.appendChild(lb);mark();document.addEventListener('lp:langchanged',function(){setTimeout(mark,0)});window.addEventListener('storage',function(e){if(e.key==='luckyplz_lang')setTimeout(mark,30)});
    }
    lang(lb,wrap);watch(wrap,$(o.res||'resultScreen'));relabel();
    return{sum:sum,relabel:relabel};
}
/* − 값 + : 숨은 <input type="range" id="x"> 를 대신 움직인다. <div class="st-step" data-range="x"><button>−</button><b><span id="xValue"></span></b><button>+</button></div>
   길게 누르면 계속 바뀐다. 방·불러오기로 값이 바뀌어도 숫자가 바뀌는 것을 보고 끝값 단추를 맞춘다 */
function steps(root){
    root.querySelectorAll('.st-step[data-range]').forEach(function(w){
        var r=document.getElementById(w.dataset.range),b=w.querySelectorAll('button'),held=0,iv=0;
        function look(){b[0].disabled=+r.value<=+r.min;b[1].disabled=+r.value>=+r.max}
        function go(d){var v=r.value;if(d<0)r.stepDown();else r.stepUp();if(r.value!==v){r.dispatchEvent(new Event('input',{bubbles:true}));r.dispatchEvent(new Event('change',{bubbles:true}))}look()}
        [].forEach.call(b,function(e,i){var d=i?1:-1;
            e.addEventListener('click',function(){if(held){held=0;return}go(d)});
            e.addEventListener('pointerdown',function(){held=0;clearInterval(iv);iv=setTimeout(function(){iv=setInterval(function(){held=1;go(d);if(e.disabled){clearInterval(iv);held=0}},70)},400)});
            ['pointerup','pointerleave','pointercancel'].forEach(function(k){e.addEventListener(k,function(){clearTimeout(iv);clearInterval(iv)})})});
        new MutationObserver(look).observe(w.querySelector('b'),{childList:true,characterData:true,subtree:true});look();
    });
}
/* 한 줄 글자를 칸에 맞춘다(당첨 이름처럼 큰 글자) */
function fitText(e,max,min){var f=max;e.style.fontSize=f+'px';while(f>min&&e.scrollWidth>e.clientWidth)e.style.fontSize=--f+'px'}
document.documentElement.classList.add('st-kit');   /* 방 만들기·초대·대기실(lpRoomsUI.js)도 같은 카드 모양으로 */
window.LpSetup={t:word,steps:steps,groups:groups,page:page,fitText:fitText,fit:fit,names:names,split:split,toast:toast,lang:lang,watch:watch,room:room};
})();
