/* 랜덤뽑기 공용 설정 화면 — 이름 넣기 (2026-12-23)
   운영자: "사람 이름을 넣거나 설정하는 것이 더 직관적이고 사용하기 편하게" + "나머지 랜덤뽑기 게임도 같이".

   이름은 큰 입력칸 하나에 쓰고 Enter — 쉼표·줄바꿈·엑셀에서 복사한 표도 한 번에 나눠 넣는다. 넣은 이름은 캡슐 모양 칩이 되고
   칩을 누르면 바로 고친다. 비어 있는 칩('참가자 1')은 이름을 넣기 시작하면 사라지고, 사람 수를 − + 로 직접 정했으면 남는다.

   게임 쪽 약속(방 어댑터·저장 그룹이 그대로 쓴다): 한 사람 = box 안의 .{rowClass} 하나, 그 안에 input[type=text](+게임이 넣은 select 등).
   const N=LpSetup.names({box, top, foot, rowClass, max, min, def, lang, ph:i=>'참가자 1', dot:i=>'#ef4136', extra:(row,i)=>{}, onChange:()=>{}, onSound:k=>{}})
     N.count  N.names()  N.add(['민준',…]|'민준, 서연')  N.set([{name,…}],fill)  N.setCount(n)  N.refresh()  N.relabel() */
(function(){
'use strict';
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
    N.relabel=function(){if(q){q.placeholder=L('ph');q.setAttribute('aria-label',L('ph'));addB.textContent=L('add')}if(clr)clr.textContent=L('clear');if(minus){minus.setAttribute('aria-label',L('less'));plus.setAttribute('aria-label',L('more'))}changed()};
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
    function sync(){var a=bar.querySelector('.lang-btn.active');if(a){s.value=a.dataset.lang;n.textContent=LN[a.dataset.lang]||''}}
    s.addEventListener('change',function(){var b=bar.querySelector('.lang-btn[data-lang="'+s.value+'"]');if(b)b.click();n.textContent=LN[s.value]||'';setTimeout(sync,30)});
    new MutationObserver(sync).observe(bar,{subtree:true,attributes:true,attributeFilter:['class']});sync();
}
/* 설정 화면이 보이는 동안만 html.st-on — 떠 있는 사이트 단추(메신저 등)가 카드를 가리지 않게 비켜 둔다 */
function watch(wrap,res){
    fit(wrap);
    function f(){document.documentElement.classList.toggle('st-on',getComputedStyle(wrap).display!=='none')}
    if(res){var rf=function(){document.documentElement.classList.toggle('st-res-on',getComputedStyle(res).display!=='none')};new MutationObserver(rf).observe(res,{attributes:true,attributeFilter:['style','class','hidden']});rf()}
    new MutationObserver(f).observe(wrap,{attributes:true,attributeFilter:['style','class','hidden']});f();
    /* 폰 제목 줄: 홈 단추 폭을 재서 그만큼 비우고, 긴 제목은 글자를 줄인다 */
    var h=wrap.querySelector('.st-h1'),nav=document.querySelector('.lp-game-entry-nav');
    function title(){
        if(!h||!h.clientWidth)return;h.style.removeProperty('--h1');
        if(innerWidth>=900)return;
        var r=nav&&nav.getBoundingClientRect(),w=r&&r.width&&r.top<30?Math.ceil(r.right-h.getBoundingClientRect().left)+6:0,fs=26;h.style.setProperty('--nw',Math.max(0,w)+'px');
        while(fs>13&&(h.style.setProperty('--h1',fs+'px'),h.scrollWidth>h.clientWidth))fs--;
    }
    if(h){new MutationObserver(title).observe(h,{childList:true,characterData:true,subtree:true});window.addEventListener('resize',title);if(nav&&window.ResizeObserver)new ResizeObserver(title).observe(nav);if(document.fonts&&document.fonts.ready)document.fonts.ready.then(title);title()}
}
/* 방(같이 보기) — 방에 들어가면 공용 방 UI 의 명단 띠가 시작 줄 위 칸(.st-room)에 들어오고, '같이 보기' 단추는 '초대'가 된다 */
var INV={ko:'초대하기',en:'Invite',ja:'招待',zh:'邀请',es:'Invitar',pt:'Convidar',de:'Einladen',fr:'Inviter',ru:'Пригласить',ar:'دعوة',hi:'आमंत्रण',th:'เชิญ',id:'Undang',vi:'Mời',tr:'Davet et'};
function room(o){
    var bar=o.bar,lab=o.label,slot=document.createElement('div'),n=0;slot.className='st-room';bar.insertBefore(slot,bar.firstChild);
    function sync(){var on=!!slot.querySelector('.lpr-strip');bar.classList.toggle('has-room',on);if(lab)lab.textContent=on?(INV[o.lang()]||INV.en):o.text();if(o.btn)o.btn.classList.toggle('on',on)}
    new MutationObserver(sync).observe(slot,{childList:true});
    var iv=setInterval(function(){if(window.LpRoomsUI&&LpRoomsUI.config){clearInterval(iv);LpRoomsUI.config({stripEl:function(){return slot}})}},300);
    return sync;
}
/* 선택 단추 글자가 칸보다 길면 글자를 줄인다 — 칸 크기는 그대로(자리 고정 규칙) */
function fit(root){
    var q='.st-seg button,.st-hd h2,.st-hd h3,.st-link,.st-ghost span,#startBtn,.st-lb',w=0;
    function run(){w=0;root.querySelectorAll(q).forEach(function(b){if(!b.clientWidth)return;b.style.removeProperty('font-size');var c=getComputedStyle(b),fs=parseFloat(c.fontSize),n=0;
        while(n++<12&&fs>9.6&&(b.scrollWidth>b.clientWidth+1||b.scrollHeight>b.clientHeight+3)){fs-=.75;b.style.setProperty('font-size',fs+'px','important')}})}
    function later(){if(!w)w=requestAnimationFrame(run)}
    new MutationObserver(later).observe(root,{subtree:true,childList:true,characterData:true});window.addEventListener('resize',later);
    if(document.fonts&&document.fonts.ready)document.fonts.ready.then(later);later();return later;
}
window.LpSetup={fit:fit,names:names,split:split,toast:toast,lang:lang,watch:watch,room:room};
})();
