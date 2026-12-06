/* JOSH WORLD text editor.
   - Every visitor: loads content.json and replaces fixed wording with the saved edits.
   - Owner only (a GitHub token saved in this browser): an "편집 모드" toggle; clicking a
     fixed text opens an editor and saving commits content.json through the GitHub API,
     which redeploys the site for everyone in 1-2 minutes.
   Texts filled in by the data scripts (numbers, status lines, tables) are never editable. */
(function () {
  'use strict';

  var REPO = 'joshecon92/kospi-dashboard', FILE = 'content.json', TOKEN_KEY = 'jw_token';
  var SELECTOR = [
    '.brand-title', '.brand-sub', 'h1', 'h2', 'h3', '.lead', '.unit', '.sub', '.sub-h', '.note', '.kpi-label',
    '.reason b', '.reason span', '.caution b', 'footer', '.formula span',
    '.blk-h', '.ev', '.who b', '.who span', '.blk li', '.pt', '.prow span',
    '.ending .el', '.ending .et', '.ending .es', '.formula-note b', '.formula-note p', '.notes li'
  ].join(',');

  var overrides = {}, nodes = [], editing = false, pop = null;

  // ---- which elements are editable ----
  function plainText(el) {   // text with <br> as newlines and source whitespace collapsed
    var out = '';
    el.childNodes.forEach(function (n) {
      if (n.nodeType === 3) out += n.nodeValue.replace(/\s+/g, ' ');
      else if (n.nodeName === 'BR') out += '\n';
    });
    return out.split('\n').map(function (s) { return s.trim(); }).join('\n').trim();
  }
  function isStatic(el) {
    if (el.id || el.closest('[id^="hs-"],[id^="nq-"]:not(#nq-app),#signal,#kpis,#recent,table,.tip,.ed-pop,.ed-bar')) return false;
    if (el.querySelector('*:not(br)')) return false;          // has dynamic or nested parts
    return plainText(el).length > 0;
  }
  function hash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); }
  function collect() {
    Array.prototype.forEach.call(document.querySelectorAll(SELECTOR), function (el) {
      if (!isStatic(el)) return;
      var post = el.closest('.post'), orig = plainText(el);
      var key = (post ? post.id.replace('post-', '') : 'site') + '.' + el.tagName.toLowerCase() + '.' + hash(orig);
      el.setAttribute('data-edit', key);
      nodes.push({ el: el, key: key, orig: orig });
    });
  }
  function render(n) {
    var o = overrides[n.key];
    var text = o && typeof o.text === 'string' ? o.text : n.orig;
    if (o) { n.el.textContent = text; n.el.style.whiteSpace = 'pre-line'; }
    else if (n.el.textContent !== n.orig || n.el.style.whiteSpace) { n.el.textContent = n.orig; n.el.style.whiteSpace = 'pre-line'; }
  }
  function renderAll() { nodes.forEach(render); }

  // ---- load saved edits (everyone) ----
  collect();
  fetch(FILE, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : {}; })
    .then(function (j) { if (j && typeof j === 'object') { overrides = j; renderAll(); } })
    .catch(function () { /* keep original wording */ });

  // ---- owner tools ----
  function token() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } }
  function setToken(t) { try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ } }
  var wantsAdmin = /(^|[?&])admin(=|&|$)/.test(location.search);
  if (!token() && !wantsAdmin) return;

  var css = document.createElement('style');
  css.textContent =
    'body.editing [data-edit]{cursor:text;outline:1px dashed rgba(31,122,140,.55);outline-offset:3px;border-radius:2px;position:relative}' +
    'body.editing [data-edit]:hover{outline:2px solid #1F7A8C;background:rgba(31,122,140,.06)}' +
    'body.editing [data-edit]:hover::after{content:"수정";position:absolute;top:-11px;right:-6px;font:600 11px/1 "IBM Plex Sans KR",sans-serif;letter-spacing:0;color:#fff;background:#1F7A8C;padding:4px 6px;border-radius:3px;white-space:nowrap;z-index:5}' +
    '.ed-bar{position:fixed;right:16px;bottom:16px;z-index:50;display:flex;gap:8px;align-items:center;background:#1B2430;color:#fff;padding:8px;border-radius:6px;box-shadow:0 6px 24px rgba(27,36,48,.25);font:14px "IBM Plex Sans KR",sans-serif}' +
    '.ed-bar button,.ed-pop button{font:inherit;min-height:38px;padding:0 12px;border-radius:4px;border:1px solid #5D6878;background:#2E3846;color:#fff;cursor:pointer}' +
    '.ed-bar button[aria-pressed="true"]{background:#1F7A8C;border-color:#1F7A8C}' +
    '.ed-pop{position:absolute;z-index:60;width:min(560px,calc(100vw - 32px));background:#fff;border:1px solid #D5DBE1;border-radius:6px;box-shadow:0 10px 32px rgba(27,36,48,.22);padding:14px;display:flex;flex-direction:column;gap:10px;font:14px "IBM Plex Sans KR",sans-serif;color:#1B2430}' +
    '.ed-pop label{font-weight:600}' +
    '.ed-pop textarea{font:16px/1.6 "IBM Plex Sans KR",sans-serif;width:100%;min-height:90px;padding:10px;border:1px solid #9AA4AF;border-radius:4px;resize:vertical;color:#1B2430}' +
    '.ed-pop .row{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}' +
    '.ed-pop .orig{font-size:12.5px;color:#5D6878;white-space:pre-line}' +
    '.ed-pop button.primary{background:#1B2430;border-color:#1B2430}' +
    '.ed-pop button.ghost{background:#fff;color:#2E3846;border-color:#D5DBE1}' +
    '.ed-pop input{font:15px "IBM Plex Sans KR",sans-serif;padding:9px 10px;border:1px solid #9AA4AF;border-radius:4px;width:100%}' +
    '.ed-toast{position:fixed;left:50%;bottom:76px;transform:translateX(-50%);z-index:70;background:#1B2430;color:#fff;padding:10px 14px;border-radius:4px;font:14px "IBM Plex Sans KR",sans-serif;max-width:calc(100vw - 32px)}' +
    '.ed-toast.err{background:#C21F35}';
  document.head.appendChild(css);

  function toast(msg, err) {
    var t = document.createElement('div'); t.className = 'ed-toast' + (err ? ' err' : ''); t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, err ? 7000 : 4500);
  }

  // GitHub contents API (UTF-8 safe base64)
  function b64enc(s) { var b = new TextEncoder().encode(s), out = ''; b.forEach(function (x) { out += String.fromCharCode(x); }); return btoa(out); }
  function b64dec(s) { var bin = atob(s.replace(/\s/g, '')), b = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return new TextDecoder().decode(b); }
  function api(method, body) {
    return fetch('https://api.github.com/repos/' + REPO + '/contents/' + FILE, {
      method: method, cache: 'no-store',
      headers: { 'Authorization': 'Bearer ' + token(), 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      if (r.status === 401 || r.status === 403) throw new Error('토큰이 거부됐습니다. 토큰의 저장소 범위와 Contents 쓰기 권한을 확인하세요.');
      if (r.status === 409) throw new Error('다른 저장과 겹쳤습니다. 다시 저장해 주세요.');
      if (!r.ok) throw new Error('GitHub 응답 오류(' + r.status + ')');
      return r.json();
    });
  }
  function commit(mutate, message) {
    return api('GET').then(function (cur) {
      var data = {}; try { data = JSON.parse(b64dec(cur.content)) || {}; } catch (e) { data = {}; }
      mutate(data);
      var text = JSON.stringify(data, null, 2) + '\n';
      return api('PUT', { message: message, content: b64enc(text), sha: cur.sha }).then(function () { return data; });
    });
  }

  // ---- editor popover ----
  var returnTo = null;   // element that gets focus back when a popover closes
  function closePop() {
    if (!pop) return;
    pop.remove(); pop = null;
    if (returnTo && document.body.contains(returnTo)) returnTo.focus();
    returnTo = null;
  }
  function openEditor(n) {
    closePop();
    returnTo = n.el;
    var r = n.el.getBoundingClientRect();
    pop = document.createElement('div'); pop.className = 'ed-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', '문구 수정');
    var id = 'ed-ta-' + Date.now();
    var lab = document.createElement('label'); lab.htmlFor = id; lab.textContent = '문구 수정 (줄바꿈은 Enter)';
    var ta = document.createElement('textarea'); ta.id = id; ta.value = overrides[n.key] ? overrides[n.key].text : n.orig;
    var orig = document.createElement('p'); orig.className = 'orig'; orig.textContent = '원래 문구: ' + n.orig;
    var row = document.createElement('div'); row.className = 'row';
    function btn(label, cls, fn) { var b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (cls) b.className = cls; b.addEventListener('click', fn); row.appendChild(b); return b; }
    var busy = false, saveBtn = null, restoreBtn = null;
    function setBusy(on, label) {
      busy = on; ta.disabled = on;
      saveBtn.disabled = on; if (restoreBtn) restoreBtn.disabled = on;
      (label === 'restore' ? restoreBtn : saveBtn).textContent = on ? '저장 중…' : (label === 'restore' ? '원래 문구로' : '저장');
    }
    function save(remove) {
      if (busy) return;
      var val = ta.value.replace(/\r/g, '').split('\n').map(function (s) { return s.trim(); }).join('\n').trim();
      if (!remove && !val) { toast('빈 문구는 저장할 수 없습니다. 원래 문구로 돌리려면 [원래 문구로]를 누르세요.', true); return; }
      if (!remove && val === n.orig) remove = true;
      var which = remove && restoreBtn ? 'restore' : 'save';
      setBusy(true, which);
      commit(function (d) { if (remove) delete d[n.key]; else d[n.key] = { text: val, was: n.orig }; },
        (remove ? 'Restore text: ' : 'Edit text: ') + n.key)
        .then(function (d) { overrides = d; renderAll(); closePop(); toast(remove ? '원래 문구로 되돌렸습니다. 1~2분 뒤 모든 방문자에게 반영됩니다.' : '저장했습니다. 1~2분 뒤 모든 방문자에게 반영됩니다.'); })
        .catch(function (e) { setBusy(false, which); ta.focus(); toast(e.message + ' 다시 [저장]을 눌러 주세요.', true); });
    }
    if (overrides[n.key]) restoreBtn = btn('원래 문구로', 'ghost', function () { save(true); });
    btn('취소', 'ghost', closePop);
    saveBtn = btn('저장', 'primary', function () { save(false); });
    pop.appendChild(lab); pop.appendChild(ta); pop.appendChild(orig); pop.appendChild(row);
    document.body.appendChild(pop);
    var left = Math.min(Math.max(16, r.left + window.scrollX), window.scrollX + document.documentElement.clientWidth - pop.offsetWidth - 16);
    pop.style.left = left + 'px'; pop.style.top = (r.bottom + window.scrollY + 10) + 'px';
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.stopPropagation(); closePop(); }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save(false);
    });
    ta.focus(); ta.select();
  }

  // ---- token setup ----
  function tokenSetup() {
    closePop();
    pop = document.createElement('div'); pop.className = 'ed-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', '편집 토큰 등록');
    pop.style.position = 'fixed'; pop.style.right = '16px'; pop.style.bottom = '76px';
    var p = document.createElement('p'); p.style.margin = '0';
    p.textContent = '이 브라우저에서 문구를 수정하려면 GitHub 접근 토큰을 한 번 등록하세요. 토큰은 이 브라우저에만 저장됩니다.';
    var a = document.createElement('a'); a.href = 'https://github.com/settings/personal-access-tokens/new'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'GitHub에서 토큰 만들기';
    var id = 'ed-tok-' + Date.now();
    var lab = document.createElement('label'); lab.htmlFor = id; lab.textContent = '토큰';
    var inp = document.createElement('input'); inp.id = id; inp.type = 'password'; inp.autocomplete = 'off'; inp.placeholder = 'github_pat_…';
    var row = document.createElement('div'); row.className = 'row';
    var cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'ghost'; cancel.textContent = '취소'; cancel.addEventListener('click', closePop);
    var ok = document.createElement('button'); ok.type = 'button'; ok.className = 'primary'; ok.textContent = '토큰 등록';
    ok.addEventListener('click', function () {
      var t = inp.value.trim(); if (!t) return;
      setToken(t);
      api('GET').then(function () { closePop(); toast('토큰을 등록했습니다. [편집 모드]를 켜고 문구를 클릭하세요.'); buildBar(); })
        .catch(function (e) { setToken(''); toast(e.message, true); });
    });
    row.appendChild(cancel); row.appendChild(ok);
    [p, a, lab, inp, row].forEach(function (x) { pop.appendChild(x); });
    document.body.appendChild(pop); inp.focus();
  }

  // ---- toolbar ----
  var bar = null;
  function setEditing(on) {
    editing = on; document.body.classList.toggle('editing', on); closePop();
    // keyboard access: in edit mode every editable text is reachable with Tab and opens with Enter
    nodes.forEach(function (n) {
      if (on) {
        if (!n.el.hasAttribute('tabindex')) { n.el.setAttribute('tabindex', '0'); n.el.setAttribute('data-ed-tab', ''); }
        n.el.setAttribute('aria-label', '수정: ' + n.el.textContent.trim().slice(0, 60));
      } else {
        if (n.el.hasAttribute('data-ed-tab')) { n.el.removeAttribute('tabindex'); n.el.removeAttribute('data-ed-tab'); }
        n.el.removeAttribute('aria-label');
      }
    });
    if (bar) bar.querySelector('[data-act="mode"]').setAttribute('aria-pressed', String(on));
  }
  function buildBar() {
    if (bar) bar.remove();
    bar = document.createElement('div'); bar.className = 'ed-bar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', '문구 편집');
    if (!token()) {
      var reg = document.createElement('button'); reg.type = 'button'; reg.textContent = '편집 토큰 등록'; reg.addEventListener('click', tokenSetup); bar.appendChild(reg);
    } else {
      var mode = document.createElement('button'); mode.type = 'button'; mode.setAttribute('data-act', 'mode'); mode.setAttribute('aria-pressed', 'false'); mode.textContent = '편집 모드';
      mode.addEventListener('click', function () { setEditing(!editing); toast(editing ? '편집 모드: 바꿀 문구를 클릭하세요.' : '편집 모드를 껐습니다.'); });
      var out = document.createElement('button'); out.type = 'button'; out.textContent = '토큰 지우기';
      out.addEventListener('click', function () { setEditing(false); setToken(''); toast('이 브라우저에서 토큰을 지웠습니다.'); bar.remove(); bar = null; if (wantsAdmin) buildBar(); });
      bar.appendChild(mode); bar.appendChild(out);
    }
    document.body.appendChild(bar);
  }
  buildBar();

  document.addEventListener('click', function (e) {
    if (!editing) return;
    if (e.target.closest('.ed-pop,.ed-bar')) return;
    var el = e.target.closest('[data-edit]');
    if (!el) { closePop(); return; }
    e.preventDefault(); e.stopPropagation();
    var n = nodes.filter(function (x) { return x.el === el; })[0];
    if (n) openEditor(n);
  }, true);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && pop) { closePop(); return; }
    if (!editing || (e.key !== 'Enter' && e.key !== ' ')) return;
    var el = e.target.closest && e.target.closest('[data-edit]');
    if (!el || e.target.closest('.ed-pop')) return;
    e.preventDefault();
    var n = nodes.filter(function (x) { return x.el === el; })[0];
    if (n) openEditor(n);
  });
})();
