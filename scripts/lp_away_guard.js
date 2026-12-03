/* LP 자리비움 소리 가드 (2026-12-03) — 원천 파일. scripts/inject-away-guard.py 가 각 게임 <head> 에 인라인한다.
 * 화면이 숨겨지거나(전화·앱 전환·잠금) 일시정지 창이 떠 있는 동안 게임 소리를 막고, 돌아오면 되살린다.
 * - WebAudio: 스피커(destination)로 가는 연결을 문맥마다 게이트 게인 하나로 모아 0/1 로 여닫는다.
 *   ctx.suspend() 를 쓰지 않는 이유 — 숨은 동안 타이머가 예약한 소리가 재개 순간 한꺼번에 터진다.
 * - HTMLAudio: 막는 동안 재생 중인 것은 멈췄다 되살리고, 막는 동안 새로 play() 하면 풀릴 때 시작한다.
 *   게임이 막는 동안 스스로 pause() 한 것은 되살리지 않는다.
 * - iOS 는 통화 중 AudioContext 가 'interrupted' 가 된다 — 다음 터치에 resume 해서 효과음을 되살린다.
 * - LpAway.hold(k)/release(k) — lpAutoPause 가 일시정지 창이 떠 있는 동안 'pause' 로 막는다.
 * 오프로드는 자체 처리(SND/BGM)가 있어 넣지 않는다.
 */
(function (W, D) {
    if (W.LpAway) return;
    var why = {}, ctxs = [], media = [], held = [];
    var AN = W.AudioNode, AD = W.AudioDestinationNode, OFF = W.OfflineAudioContext || W.webkitOfflineAudioContext;
    var oc, od;
    function on() { for (var k in why) if (why[k]) return true; return false; }
    function gate(c, d) {
        if (c.__lpG) return c.__lpG;
        var g = c.createGain();
        oc.call(g, d);
        c.__lpG = g;
        if (ctxs.length > 12) ctxs = ctxs.filter(function (x) { return x.state !== 'closed'; });
        ctxs.push(c);
        try { c.addEventListener('statechange', function () { if (c.state === 'interrupted') c.__lpI = 1; else if (c.state === 'running') c.__lpI = 0; }); } catch (e) {}
        if (on()) g.gain.value = 0;
        return g;
    }
    if (AN && AD) {
        oc = AN.prototype.connect; od = AN.prototype.disconnect;
        AN.prototype.connect = function (d) {
            if (d instanceof AD && !(OFF && d.context instanceof OFF)) {
                var a = [].slice.call(arguments); a[0] = gate(d.context, d);
                return oc.apply(this, a);
            }
            return oc.apply(this, arguments);
        };
        AN.prototype.disconnect = function (d) {
            if (d instanceof AD && d.context && d.context.__lpG) {
                var a = [].slice.call(arguments); a[0] = d.context.__lpG;
                return od.apply(this, a);
            }
            return od.apply(this, arguments);
        };
    }
    function level(v) {
        ctxs.forEach(function (c) {
            var g = c.__lpG; if (!g || c.state === 'closed') return;
            try { var t = c.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.setTargetAtTime(v, t, v ? 0.03 : 0.012); }
            catch (e) { try { g.gain.value = v; } catch (_) {} }
        });
    }
    var MP = W.HTMLMediaElement && W.HTMLMediaElement.prototype, mplay = MP && MP.play, mpause = MP && MP.pause;
    function track(el) {
        if (media.indexOf(el) < 0) media.push(el);
        if (media.length > 40) media = media.filter(function (m) { return !m.paused && !m.ended; });
    }
    function defer(el) { el.__lpH = 1; if (held.indexOf(el) < 0) held.push(el); }
    if (MP && mplay && mpause) {
        MP.play = function () {
            if (on() && !this.muted) { defer(this); return Promise.resolve(); }
            track(this);
            return mplay.apply(this, arguments);
        };
        MP.pause = function () { this.__lpH = 0; return mpause.apply(this, arguments); };
    }
    function wake() {
        ctxs.forEach(function (c) {
            if (c.state === 'interrupted' || (c.__lpI && c.state === 'suspended')) {
                try { var p = c.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
            }
        });
    }
    function hold(k) {
        var was = on(); why[k] = 1; if (was) return;
        level(0);
        media.forEach(function (m) { if (!m.paused && !m.ended && !m.muted) { try { mpause.call(m); } catch (e) {} defer(m); } });
    }
    function release(k) {
        if (!why[k]) return; why[k] = 0; if (on()) return;
        level(1);
        var h = held; held = [];
        h.forEach(function (m) {
            if (!m.__lpH) return; m.__lpH = 0; track(m);
            try { var p = mplay.call(m); if (p && p.catch) p.catch(function () {}); } catch (e) {}
        });
        wake();
    }
    ['pointerdown', 'touchend', 'keydown', 'click'].forEach(function (t) {
        D.addEventListener(t, function () { if (!on()) wake(); }, { capture: true, passive: true });
    });
    D.addEventListener('visibilitychange', function () { if (D.visibilityState === 'hidden') hold('hidden'); else release('hidden'); });
    D.addEventListener('freeze', function () { hold('hidden'); });
    W.addEventListener('pagehide', function () { hold('hidden'); });
    W.addEventListener('pageshow', function () { if (D.visibilityState !== 'hidden') release('hidden'); });
    if (D.visibilityState === 'hidden') why.hidden = 1;
    /* peek = 점검용(하네스·콘솔): 문맥별 [state, 게이트 값], 막힌 미디어 수 */
    W.LpAway = { hold: hold, release: release, held: on, wake: wake,
        peek: function () { return { why: why, ctx: ctxs.map(function (c) { return [c.state, c.__lpG ? +c.__lpG.gain.value.toFixed(3) : null]; }), media: media.length, held: held.length }; } };
})(window, document);
