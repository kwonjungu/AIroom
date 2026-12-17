    // ===== 디자인 스위치 (예전 화면 old / 교무수첩 a) — 원본은 public/design/loader.inline.js, 두 SPA 에 같은 내용이 들어간다(npm run gate 가 비교) =====
    // 켜고 끄기는 서버 설정(settings.json design) 하나로 한다: 서버 현황 창 → 화면 디자인. 파일을 못 받거나 늦으면 예전 화면을 그대로 보여 준다.
    (function(){
        var H=document.documentElement,KEY='airoom_design',TTL=7*864e5;
        var pages=/(^|\.)github\.io$/.test(location.hostname);
        var BASE=pages?(location.pathname.indexOf('/public/')>=0?'design/':'public/design/'):'/design/';
        var API=pages?'https://a-iroom.vercel.app':'';
        var forced=window.IS_COPY&&(location.search.match(/[?&]design=(a|old)(&|$)/)||[])[1];
        var done=false,nodes=[];
        function cached(){try{var c=JSON.parse(localStorage.getItem(KEY)||'null');if(c&&Date.now()-c.at<TTL&&(c.v==='a'||c.v==='old'))return c.v;}catch(e){}return 'old';}
        function remember(v){try{localStorage.setItem(KEY,JSON.stringify({v:v,at:Date.now()}));}catch(e){}}
        function show(){H.classList.remove('dz-wait');}
        function ready(f){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',f);else f();}
        // 첫 화면이 바뀌어 보이지 않게 정해질 때까지만 잠깐 가린다(아래 시간 제한이 반드시 풀어 준다)
        var st=document.createElement('style');st.textContent='html.dz-wait{visibility:hidden}';document.head.appendChild(st);H.classList.add('dz-wait');
        function giveUp(){if(done)return;done=true;H.removeAttribute('data-design');nodes.forEach(function(n){n.remove();});show();}
        function add(tag,attrs){return new Promise(function(ok,no){var n=document.createElement(tag);for(var k in attrs)n[k]=attrs[k];n.onload=ok;n.onerror=no;nodes.push(n);document.head.appendChild(n);});}
        // 화면을 옮기다 멈추면 반쯤 바뀐 채 남지 않게 새로 열어 예전 화면으로 보여 준다(이 창에서 한 번만)
        function broken(v){try{if(v){sessionStorage.setItem('airoom_design_fail','1');return true;}return sessionStorage.getItem('airoom_design_fail')==='1';}catch(e){return false;}}
        function start(v){
            if(v!=='a'||broken()){done=true;show();return;}
            H.setAttribute('data-design','a');
            setTimeout(giveUp,4000);
            Promise.all([add('link',{rel:'stylesheet',href:BASE+'design.css'})].concat(['icons.js','month-list.js','design.js'].map(function(f){return add('script',{src:BASE+f,async:false});})))
                .then(function(){ready(function(){
                    if(done)return;
                    try{window.airDesign.start(BASE);done=true;show();}
                    catch(e){console.error('디자인 적용 실패 — 예전 화면으로 표시',e);try{window.airDesign.stop();}catch(e2){}if(broken(true))location.reload();else giveUp();}
                });}).catch(giveUp);
        }
        if(forced){start(forced);}
        else{
            var chosen=false,pick=function(v){if(chosen)return;chosen=true;start(v);};
            setTimeout(function(){pick(cached());},800);
            fetch(API+'/api/design',{cache:'no-store'}).then(function(r){if(!r.ok)throw 0;return r.json();}).then(function(d){
                var v=d&&d.design==='a'?'a':'old';remember(v);pick(v);
            }).catch(function(){pick(cached());});
        }
        // 서버 현황 창의 '화면 디자인' 칸(관리자만)
        window.dzSwitchHtml=function(role){
            if(window.IS_COPY||role!=='admin')return '';
            // 화면이 예전으로 되돌아온 장애 때도 서버 설정을 끌 수 있게 두 단추를 늘 함께 보여 준다
            var on=H.getAttribute('data-design')==='a',b=function(v,t){return '<button type="button" class="btn btn-secondary" style="font-size:13px;padding:6px 12px;" onclick="dzSwitch(\''+v+'\')">'+t+'</button>';};
            return '<div style="margin-top:14px;padding:12px;border:1px solid var(--border);border-radius:8px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:13px;"><b>화면 디자인</b><span>지금 이 창: '+(on?'교무수첩':'예전 화면')+'</span>'
                +b('a','교무수첩으로 바꾸기')+b('old','예전 화면으로 되돌리기')+'</div>';
        };
        window.dzSwitch=function(v){
            if(!confirm((v==='a'?'모든 선생님의 화면을 교무수첩 디자인으로 바꿀까요?':'모든 선생님의 화면을 예전 디자인으로 되돌릴까요?')+'\n각자 새로고침하면 바뀝니다.'))return;
            fetch(API+'/api/admin/design',{method:'POST',headers:{'Content-Type':'application/json','X-Auth-Token':localStorage.getItem('airoom_auth_token')||''},body:JSON.stringify({design:v})})
                .then(function(r){return r.json().then(function(d){if(!r.ok)throw new Error(d&&d.error||'실패');});})
                .then(function(){remember(v);try{sessionStorage.removeItem('airoom_design_fail');}catch(e){}location.reload();})
                .catch(function(e){alert('디자인을 바꾸지 못했습니다: '+e.message);});
        };
    })();
