(function () {
  'use strict';

  var SVGNS = 'http://www.w3.org/2000/svg';
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, props, kids) {
    var e = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      if (k === 'class') e.className = props[k];
      else if (k === 'text') e.textContent = props[k];
      else if (k === 'style') e.style.cssText = props[k];
      else e.setAttribute(k, props[k]);
    });
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function sv(tag, attrs, text) {
    var e = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function pct(v, d) { return v == null || !isFinite(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d == null ? 1 : d) + '%'; }

  var H = window.HOUSING_DATA;
  if (!H || !Array.isArray(H.dates) || !H.series) {
    $('hs-status').textContent = '주택가격 데이터 파일(data-housing.js)을 불러오지 못했습니다. 자동 갱신 상태를 확인하세요.';
    $('hs-status').className = 'status warn';
    return;
  }
  var D = H.dates.filter(function (d) { return /^\d{6}$/.test(d); }), N = D.length;
  function lbl(i) { return D[i].slice(0, 4) + '.' + D[i].slice(4, 6); }
  function idxOf(ym) { for (var i = 0; i < N; i++) if (D[i] >= ym) return i; return N - 1; }

  var cache = {};
  function raw(c) {
    if (!cache[c]) {
      var a = H.series[c];
      cache[c] = Array.isArray(a) ? a.slice(0, N).map(function (v) { return typeof v === 'number' && v > 0 ? v : null; }) : [];
    }
    return cache[c];
  }
  // group index: chain of the simple average of member monthly changes
  function group(codes) {
    var g = [null];
    for (var i = 1; i < N; i++) {
      var s = 0, k = 0;
      codes.forEach(function (c) { var a = raw(c); if (a[i] && a[i - 1]) { s += a[i] / a[i - 1] - 1; k++; } });
      g.push(k ? (g[i - 1] == null ? 100 : g[i - 1]) * (1 + s / k) : g[i - 1]);
    }
    return g;
  }
  function yoy(a) { return a.map(function (v, i) { return i >= 12 && v && a[i - 12] ? 100 * Math.log(v / a[i - 12]) : null; }); }

  var GU = Object.keys(H.series).filter(function (c) { return /^11\d{8}$/.test(c) && c !== '1100000000'; });
  var G3 = ['1165000000', '1168000000', '1171000000'];
  var MYS = ['1144000000', '1117000000', '1120000000'];
  var NDG = ['1135000000', '1132000000', '1130500000'];
  var notIn = function (list) { return GU.filter(function (c) { return list.indexOf(c) < 0; }); };

  var REGION = [
    { id: 'seoul', name: '서울', idx: raw('1100000000'), color: '#1B2430', on: true },
    { id: 'gg', name: '경기', idx: raw('4100000000'), color: '#1F7A8C', on: true },
    { id: 'ic', name: '인천', idx: raw('2800000000'), color: '#8A94A3', on: true },
    { id: 'gc', name: '과천', idx: raw('4129000000'), color: '#5B3FB5', on: true },
    { id: 'm5', name: '5개광역시', idx: raw('2B0000'), color: '#2E8B57', on: false },
    { id: 'etc', name: '기타지방', idx: raw('4A0000'), color: '#A8650F', on: false }
  ];
  var SEOUL = [
    { id: 'g3', name: '강남3구', idx: group(G3), color: '#1B2430', on: true },
    { id: 'mys', name: '마용성', idx: group(MYS), color: '#5B3FB5', on: true },
    { id: 'ndg', name: '노도강', idx: group(NDG), color: '#2E8B57', on: true },
    { id: 'o16', name: '그 외 16개구', idx: group(notIn(G3.concat(MYS, NDG))), color: '#1F7A8C', on: true },
    { id: 'o22', name: '그 외 22개구', idx: group(notIn(G3)), color: '#8A94A3', on: false }
  ];
  REGION.concat(SEOUL).forEach(function (s) { s.y = yoy(s.idx); });

  var PERIODS = [{ y: '2000', label: '2000~' }, { y: '2010', label: '2010~' }, { y: '2017', label: '2017~' }, { y: '2020', label: '2020~' }];
  var state = { period: '2017' };
  try { var sp = localStorage.getItem('hsPeriod'); if (PERIODS.some(function (p) { return p.y === sp; })) state.period = sp; } catch (e) { /* defaults */ }

  // ---- status / meta ----
  (function () {
    $('hs-meta').textContent = lbl(N - 1) + ' 기준';
    var upd = new Date(H.updatedAt), st = $('hs-status');
    var kb = /^\d{8}$/.test(H.kbUpdated || '') ? H.kbUpdated.slice(0, 4) + '.' + H.kbUpdated.slice(4, 6) + '.' + H.kbUpdated.slice(6, 8) : '–';
    var txt = '마지막 업데이트 ' + (isNaN(upd) ? '알 수 없음' : upd.toLocaleString('ko-KR')) + '. KB 발표 ' + kb + ', 최신 데이터 ' + lbl(N - 1);
    var days = isNaN(upd) ? 99 : (Date.now() - upd.getTime()) / 864e5;
    if (days > 3) { st.className = 'status warn'; txt += ' — 업데이트가 ' + Math.floor(days) + '일째 없습니다. 자동 갱신 상태를 확인하세요.'; }
    st.textContent = txt;
  })();

  // ---- KPI cards (latest YoY) ----
  (function () {
    function row(boxId, list) {
      var box = $(boxId); clear(box);
      list.forEach(function (s) {
        var v = s.y[N - 1], prev = s.y[N - 2];
        box.appendChild(el('div', { class: 'kpi' }, [
          el('span', { class: 'k-l' }, [el('i', { class: 'sw', style: 'background:' + s.color }), s.name]),
          el('span', { class: 'k-v ' + (v > 0 ? 'pos' : v < 0 ? 'neg' : ''), text: pct(v) }),
          el('span', { class: 'k-s', text: '전월엔 ' + pct(prev) + (v != null && prev != null ? (v > prev ? ', 확대' : v < prev ? ', 둔화' : '') : '') })
        ]));
      });
    }
    row('hs-kpi-region', REGION);
    row('hs-kpi-seoul', SEOUL.filter(function (s) { return s.id !== 'o22'; }));

    // jeonse: same regions, from the KB jeonse monthly set (its own date list)
    var J = H.jeonse && H.jeonse.monthly, box = $('hs-kpi-jeonse');
    if (!J || !Array.isArray(J.dates) || !J.series) { box.textContent = '전세 데이터를 불러오지 못했습니다.'; return; }
    var jn = J.dates.length - 1, CODE = { seoul: '1100000000', gg: '4100000000', ic: '2800000000', gc: '4129000000', m5: '2B0000', etc: '4A0000' };
    function jy(a, i) { return a && a[i] > 0 && a[i - 12] > 0 ? 100 * Math.log(a[i] / a[i - 12]) : null; }
    clear(box);
    REGION.forEach(function (s) {
      var a = J.series[CODE[s.id]], v = jy(a, jn), prev = jy(a, jn - 1);
      box.appendChild(el('div', { class: 'kpi' }, [
        el('span', { class: 'k-l' }, [el('i', { class: 'sw', style: 'background:' + s.color }), s.name]),
        el('span', { class: 'k-v ' + (v > 0 ? 'pos' : v < 0 ? 'neg' : ''), text: pct(v) }),
        el('span', { class: 'k-s', text: '전월엔 ' + pct(prev) + (v != null && prev != null ? (v > prev ? ', 확대' : v < prev ? ', 둔화' : '') : '') })
      ]));
    });
    if (/^\d{6}$/.test(J.dates[jn])) $('hs-kpi-jeonse-label').textContent = '지역별 전세 1년 상승률 (' + J.dates[jn].slice(0, 4) + '년 ' + Number(J.dates[jn].slice(4)) + '월)';
  })();

  // ---- line chart ----
  function lineChart(svgId, tipId, list, start) {
    var svg = $(svgId), tip = $(tipId); clear(svg);
    var W = 1000, Hh = 420, ml = 46, mr = 14, mt = 16, mb = 32;
    var on = list.filter(function (s) { return s.on; });
    var vals = [];
    on.forEach(function (s) { for (var i = start; i < N; i++) if (s.y[i] != null) vals.push(s.y[i]); });
    if (!vals.length) return;
    var lo = Math.min(0, Math.min.apply(null, vals)), hi = Math.max(0, Math.max.apply(null, vals)), pad = (hi - lo) * 0.06 || 1;
    lo -= pad; hi += pad;
    var X = function (i) { return ml + (i - start) / Math.max(1, N - 1 - start) * (W - ml - mr); };
    var Y = function (v) { return mt + (hi - v) / (hi - lo) * (Hh - mt - mb); };
    var range = hi - lo, step = range > 60 ? 10 : range > 25 ? 5 : range > 10 ? 2 : 1;
    for (var g = Math.ceil(lo / step) * step; g <= hi; g += step) {
      var z = Math.abs(g) < 1e-9;
      svg.appendChild(sv('line', { x1: ml, x2: W - mr, y1: Y(g), y2: Y(g), stroke: z ? '#9AA4AF' : '#E3E8ED', 'stroke-width': z ? 1.3 : 1 }));
      svg.appendChild(sv('text', { x: ml - 6, y: Y(g) + 4, 'text-anchor': 'end', 'font-size': 12, fill: '#5D6878' }, g + '%'));
    }
    var years = (N - start) / 12, every = years > 16 ? 4 : years > 8 ? 2 : 1;
    for (var i = start; i < N; i++) {
      if (D[i].slice(4) !== '01' || Number(D[i].slice(0, 4)) % every) continue;
      svg.appendChild(sv('line', { x1: X(i), x2: X(i), y1: Hh - mb, y2: Hh - mb + 5, stroke: '#9AA4AF' }));
      svg.appendChild(sv('text', { x: X(i), y: Hh - mb + 20, 'text-anchor': 'middle', 'font-size': 12, fill: '#5D6878' }, D[i].slice(0, 4)));
    }
    on.forEach(function (s) {
      var d = '', pen = false;
      for (var i = start; i < N; i++) {
        var v = s.y[i];
        if (v == null) { pen = false; continue; }
        d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); pen = true;
      }
      svg.appendChild(sv('path', { d: d, fill: 'none', stroke: s.color, 'stroke-width': s.id === 'seoul' || s.id === 'g3' ? 3 : 2.2, 'stroke-linejoin': 'round' }));
    });
    var cross = sv('line', { y1: mt, y2: Hh - mb, stroke: '#1B2430', opacity: 0 });
    svg.appendChild(cross);
    function move(evt) {
      var box = svg.getBoundingClientRect(), vx = (evt.clientX - box.left) / box.width * W;
      var i = Math.round(start + (vx - ml) / (W - ml - mr) * (N - 1 - start));
      if (i < start || i >= N) { leave(); return; }
      cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); cross.setAttribute('opacity', 0.3);
      clear(tip);
      tip.appendChild(el('b', { text: lbl(i) }));
      on.slice().sort(function (a, b) { return (b.y[i] == null ? -1e9 : b.y[i]) - (a.y[i] == null ? -1e9 : a.y[i]); }).forEach(function (s) {
        tip.appendChild(el('div', {}, [el('span', { text: '■ ', style: 'color:' + s.color }), s.name + ' ' + pct(s.y[i])]));
      });
      tip.style.left = Math.min(Math.max(X(i) / W * 100, 12), 88) + '%';
      tip.hidden = false;
    }
    function leave() { tip.hidden = true; cross.setAttribute('opacity', 0); }
    svg.onpointermove = move; svg.onpointerleave = leave;
    // keyboard: focus the chart, then ←/→ (1 month), PageUp/PageDown (1 year), Home/End
    var ki = N - 1;
    svg.setAttribute('tabindex', '0');
    function showAt() { var box = svg.getBoundingClientRect(); move({ clientX: box.left + X(ki) / W * box.width }); }
    svg.onfocus = function () { if (ki < start || ki > N - 1) ki = N - 1; showAt(); };
    svg.onblur = leave;
    svg.onkeydown = function (e) {
      var step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -12, PageDown: 12 }[e.key];
      if (step == null && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      ki = e.key === 'Home' ? start : e.key === 'End' ? N - 1 : Math.min(N - 1, Math.max(start, ki + step));
      showAt();
    };
  }

  // ---- cross-correlation: corr(leader_t, follower_{t+k}) ----
  var LAGS = []; for (var k = -6; k <= 12; k++) LAGS.push(k);
  function corrAt(a, b, k, start) {
    var xs = [], ys = [];
    for (var i = start; i < N; i++) { var j = i + k; if (j < start || j >= N) continue; if (a[i] != null && b[j] != null) { xs.push(a[i]); ys.push(b[j]); } }
    var n = xs.length; if (n < 36) return null;
    var mx = 0, my = 0, t; for (t = 0; t < n; t++) { mx += xs[t]; my += ys[t]; } mx /= n; my /= n;
    var c = 0, vx = 0, vy = 0;
    for (t = 0; t < n; t++) { var p = xs[t] - mx, q = ys[t] - my; c += p * q; vx += p * p; vy += q * q; }
    return vx && vy ? c / Math.sqrt(vx * vy) : null;
  }
  function xcorr(svgId, noteId, leader, followers, start) {
    var svg = $(svgId); clear(svg);
    var W = 1000, Hh = 300, ml = 46, mr = 14, mt = 18, mb = 40;
    var res = followers.map(function (f) {
      var cs = LAGS.map(function (k) { return corrAt(leader.y, f.y, k, start); });
      var best = null; cs.forEach(function (c, t) { if (c != null && (best === null || c > cs[best])) best = t; });
      return { f: f, cs: cs, best: best };
    });
    var all = []; res.forEach(function (r) { r.cs.forEach(function (c) { if (c != null) all.push(c); }); });
    if (!all.length) { $(noteId).textContent = '선택한 기간이 짧아 교차상관을 계산할 수 없습니다.'; return; }
    var lo = Math.min(0, Math.floor(Math.min.apply(null, all) * 10) / 10), hi = 1;
    var X = function (k) { return ml + (k - LAGS[0]) / (LAGS[LAGS.length - 1] - LAGS[0]) * (W - ml - mr); };
    var Y = function (v) { return mt + (hi - v) / (hi - lo) * (Hh - mt - mb); };
    for (var g = lo; g <= hi + 1e-9; g += 0.2) {
      svg.appendChild(sv('line', { x1: ml, x2: W - mr, y1: Y(g), y2: Y(g), stroke: Math.abs(g) < 1e-9 ? '#9AA4AF' : '#E3E8ED' }));
      svg.appendChild(sv('text', { x: ml - 6, y: Y(g) + 4, 'text-anchor': 'end', 'font-size': 12, fill: '#5D6878' }, g.toFixed(1)));
    }
    svg.appendChild(sv('line', { x1: X(0), x2: X(0), y1: mt, y2: Hh - mb, stroke: '#9AA4AF', 'stroke-dasharray': '4 4' }));
    LAGS.forEach(function (k) {
      if (k % 2) return;
      svg.appendChild(sv('text', { x: X(k), y: Hh - mb + 18, 'text-anchor': 'middle', 'font-size': 12, fill: '#5D6878' }, (k > 0 ? '+' : '') + k));
    });
    svg.appendChild(sv('text', { x: X(-6), y: Hh - 4, 'font-size': 12, fill: '#5D6878' }, '← ' + leader.name + '보다 먼저'));
    svg.appendChild(sv('text', { x: W - mr, y: Hh - 4, 'text-anchor': 'end', 'font-size': 12, fill: '#5D6878' }, leader.name + '보다 늦게 (개월) →'));
    res.forEach(function (r) {
      var d = '', pen = false;
      r.cs.forEach(function (c, t) { if (c == null) { pen = false; return; } d += (pen ? 'L' : 'M') + X(LAGS[t]).toFixed(1) + ' ' + Y(c).toFixed(1); pen = true; });
      svg.appendChild(sv('path', { d: d, fill: 'none', stroke: r.f.color, 'stroke-width': 2.4 }));
      if (r.best != null) {
        svg.appendChild(sv('circle', { cx: X(LAGS[r.best]), cy: Y(r.cs[r.best]), r: 5.5, fill: r.f.color, stroke: '#fff', 'stroke-width': 2 }));
      }
    });
    var parts = res.filter(function (r) { return r.best != null; }).map(function (r) {
      var k = LAGS[r.best];
      return r.f.name + ' ' + (k > 0 ? k + '개월 늦게' : k < 0 ? (-k) + '개월 먼저' : '같은 달') + '(' + r.cs[r.best].toFixed(2) + ', 같은 달 ' + (r.cs[6] == null ? '–' : r.cs[6].toFixed(2)) + ')';
    });
    $(noteId).textContent = lbl(start) + '~' + lbl(N - 1) + ' 기준, ' + leader.name + '과 가장 비슷하게 움직이는 시점: ' + parts.join(', ') + '. 점이 오른쪽(+)에 있을수록 ' + leader.name + '을 늦게 따라간다는 뜻이다.';
  }

  // ---- upturn table ----
  function upturn(s) {
    for (var i = N - 1; i > 12; i--) if (s.y[i] != null && s.y[i] > 0 && s.y[i - 1] != null && s.y[i - 1] <= 0) return i;
    return null;
  }
  function peak36(s) {
    var b = null; for (var i = Math.max(0, N - 36); i < N; i++) if (s.y[i] != null && (b === null || s.y[i] > s.y[b])) b = i; return b;
  }
  function turnTable(tblId, leader, list) {
    var t = $(tblId); clear(t);
    var lu = upturn(leader);
    t.appendChild(el('thead', {}, [el('tr', {}, ['지역', '최근 상승 전환', leader.name + ' 대비', '최근 3년 상승률 고점', '현재'].map(function (h) { return el('th', { scope: 'col', text: h }); }))]));
    var body = el('tbody');
    list.forEach(function (s) {
      var u = upturn(s), p = peak36(s), cur = s.y[N - 1];
      var lag = s === leader ? '기준' : u == null ? '–' : lu == null ? '–' : (u - lu > 0 ? (u - lu) + '개월 늦게' : u - lu < 0 ? (lu - u) + '개월 먼저' : '같은 달');
      body.appendChild(el('tr', {}, [
        el('td', {}, [el('span', { text: '■ ', style: 'color:' + s.color }), s.name]),
        el('td', { text: cur != null && cur <= 0 ? '아직 마이너스' : u == null ? '–' : lbl(u) }),
        el('td', { text: cur != null && cur <= 0 ? '–' : lag }),
        el('td', { text: p == null ? '–' : pct(s.y[p]) + ' (' + lbl(p) + ')' }),
        el('td', { class: cur > 0 ? 'pos' : cur < 0 ? 'neg' : '', text: pct(cur) })
      ]));
    });
    t.appendChild(body);
  }

  // ---- region-picker table (used for ③ monthly and ④ weekly) ----
  function regionTable(cfg) {
    var NAMES = H.names || {};
    var codes = Object.keys(H.series).filter(function (c) { return /^[0-9A-Z]{4,10}$/.test(c); });
    function nm(c) { return typeof NAMES[c] === 'string' && NAMES[c] ? NAMES[c] : c; }
    function kids(prefix, total) { return codes.filter(function (c) { return c.indexOf(prefix) === 0 && c !== total; }).sort(); }
    var GROUPS = [
      { id: 'agg', label: '권역·시도', items: [
        { key: 'c:1100000000', name: '서울' }, { key: 'c:4100000000', name: '경기' }, { key: 'c:2800000000', name: '인천' },
        { key: 'c:1T0000', name: '수도권' }, { key: 'g:g3', name: '강남3구 평균' }, { key: 'g:mys', name: '마용성 평균' }, { key: 'g:ndg', name: '노도강 평균' }
      ] },
      { id: 'seoul', label: '서울', items: kids('11', '1100000000').map(function (c) { return { key: 'c:' + c, name: nm(c) }; }) },
      { id: 'gg', label: '경기', items: kids('41', '4100000000').map(function (c) { return { key: 'c:' + c, name: nm(c) }; }) },
      { id: 'ic', label: '인천', items: kids('28', '2800000000').map(function (c) { return { key: 'c:' + c, name: nm(c) }; }) }
    ];
    var GROUP_CODES = { g3: G3, mys: MYS, ndg: NDG };
    var ITEM = {}; GROUPS.forEach(function (g) { g.items.forEach(function (it) { it.grp = g.label; ITEM[it.key] = it; }); });
    var MAX = 20, DEFAULT = ['g:g3', 'c:1168000000', 'c:1165000000', 'c:1171000000'];
    var PRESETS = [
      { label: '강남3구', keys: ['g:g3', 'c:1168000000', 'c:1165000000', 'c:1171000000'] },
      { label: '마용성', keys: ['g:mys', 'c:1144000000', 'c:1117000000', 'c:1120000000'] },
      { label: '노도강', keys: ['g:ndg', 'c:1135000000', 'c:1132000000', 'c:1130500000'] },
      { label: '서울·경기·인천', keys: ['c:1100000000', 'c:4100000000', 'c:2800000000', 'c:1T0000'] }
    ];
    var KIND_NAME = { sale: '매매', jeonse: '전세' };
    var st = { sel: DEFAULT.slice(), tab: 'seoul', period: cfg.defPeriod, kind: 'sale' };
    try {
      var saved = JSON.parse(localStorage.getItem(cfg.store) || 'null');
      if (saved && Array.isArray(saved.sel)) st.sel = saved.sel.filter(function (k) { return ITEM[k]; }).slice(0, MAX);
      if (saved && GROUPS.some(function (g) { return g.id === saved.tab; })) st.tab = saved.tab;
      if (saved && cfg.kinds[saved.kind]) st.kind = saved.kind;
    } catch (e) { /* defaults */ }
    if (!st.sel.length) st.sel = DEFAULT.slice();
    function save() { try { localStorage.setItem(cfg.store, JSON.stringify({ sel: st.sel, tab: st.tab, kind: st.kind })); } catch (e) { /* ignore */ } }
    function cur() { return cfg.kinds[st.kind] || cfg.kinds.sale; }   // { D: dates, raw: code -> values }

    function mom(key, i) {
      var K = cur();
      if (key.indexOf('g:') === 0) {
        var s = 0, k = 0; (GROUP_CODES[key.slice(2)] || []).forEach(function (c) { var a = K.raw(c); if (a[i] && a[i - 1]) { s += 100 * (a[i] / a[i - 1] - 1); k++; } });
        return k ? s / k : null;
      }
      var a = K.raw(key.slice(2)); return a[i] && a[i - 1] ? 100 * (a[i] / a[i - 1] - 1) : null;
    }
    function renderKinds() {
      var seg = $(cfg.pfx + '-kind'); clear(seg);
      ['sale', 'jeonse'].forEach(function (k) {
        if (!cfg.kinds[k]) return;
        var b = el('button', { type: 'button', 'aria-pressed': String(k === st.kind), text: KIND_NAME[k] });
        b.addEventListener('click', function () { st.kind = k; save(); renderKinds(); renderTable(); });
        seg.appendChild(b);
      });
      if (!cfg.kinds.jeonse) $(cfg.pfx + '-msg').textContent = '전세 데이터를 불러오지 못해 매매만 표시합니다.';
    }
    function shade(v) {
      if (v == null) return '';
      var t = Math.min(Math.abs(v) / cfg.scale, 1) * 0.28;
      return 'background:' + (v > 0 ? 'rgba(215,38,61,' : 'rgba(31,95,191,') + t.toFixed(3) + ')';
    }

    function renderYears() {
      var seg = $(cfg.pfx + '-period'); clear(seg);
      cfg.periods.forEach(function (p) {
        var b = el('button', { type: 'button', 'aria-pressed': String(p.key === st.period), text: p.label });
        b.addEventListener('click', function () { st.period = p.key; renderYears(); renderTable(); });
        seg.appendChild(b);
      });
    }
    function renderTabs() {
      var seg = $(cfg.pfx + '-tabs'); clear(seg);
      GROUPS.forEach(function (g) {
        var n = g.items.filter(function (it) { return st.sel.indexOf(it.key) >= 0; }).length;
        var b = el('button', { type: 'button', 'aria-pressed': String(g.id === st.tab), text: g.label + (n ? ' (' + n + ')' : '') });
        b.addEventListener('click', function () { st.tab = g.id; save(); renderTabs(); renderPicker(); });
        seg.appendChild(b);
      });
    }
    function toggle(key) {
      var at = st.sel.indexOf(key);
      if (at >= 0) st.sel.splice(at, 1);
      else if (st.sel.length < MAX) st.sel.push(key);
      else { $(cfg.pfx + '-msg').textContent = '최대 ' + MAX + '개 지역까지 선택할 수 있습니다.'; return; }
      $(cfg.pfx + '-msg').textContent = '';
      save(); renderTabs(); renderPicker(); renderTable();
    }
    function renderPicker() {
      var box = $(cfg.pfx + '-pick'); clear(box);
      var g = GROUPS.filter(function (x) { return x.id === st.tab; })[0];
      g.items.forEach(function (it) {
        var b = el('button', { type: 'button', 'aria-pressed': String(st.sel.indexOf(it.key) >= 0), text: it.name });
        b.addEventListener('click', function () { toggle(it.key); });
        box.appendChild(b);
      });
    }
    function renderPresets() {
      var box = $(cfg.pfx + '-presets'); clear(box);
      PRESETS.forEach(function (p) {
        var b = el('button', { class: 'btn', type: 'button', text: p.label });
        b.addEventListener('click', function () { st.sel = p.keys.slice(); $(cfg.pfx + '-msg').textContent = ''; save(); renderTabs(); renderPicker(); renderTable(); });
        box.appendChild(b);
      });
      var c = el('button', { class: 'btn', type: 'button', text: '선택 지우기' });
      c.addEventListener('click', function () { st.sel = []; save(); renderTabs(); renderPicker(); renderTable(); });
      box.appendChild(c);
    }
    function renderTable() {
      var t = $(cfg.pfx); clear(t);
      var K = cur();
      $(cfg.pfx + '-title').textContent = KIND_NAME[st.kind] + ' ' + cfg.title(st.period, K.D);
      var months = cfg.cols(st.period, K.D);
      if (!st.sel.length) { t.appendChild(el('tbody', {}, [el('tr', {}, [el('td', { text: '위에서 지역을 선택하세요.' })])])); return; }
      t.appendChild(el('thead', {}, [el('tr', {}, [el('th', { scope: 'col', text: '지역' })]
        .concat(months.map(function (i) { return el('th', { scope: 'col', text: cfg.colLabel(i, K.D) }); }))
        .concat([el('th', { scope: 'col', text: cfg.cumLabel(st.period) })]))]));
      var body = el('tbody');
      st.sel.forEach(function (key) {
        var it = ITEM[key]; if (!it) return;
        var cum = 1, ok = false;
        var cells = months.map(function (i) {
          var v = mom(key, i);
          if (v != null) { cum *= 1 + v / 100; ok = true; }
          var r = v == null ? null : Math.round(v * 100) / 100;
          return el('td', { class: r > 0 ? 'pos' : r < 0 ? 'neg' : '', style: shade(v), text: r == null ? '–' : (r > 0 ? '+' : '') + (r === 0 ? 0 : r).toFixed(2) });
        });
        var c = ok ? (cum - 1) * 100 : null;
        var rm = el('button', { class: 'rm', type: 'button', 'aria-label': it.name + ' 빼기', text: '×' });
        rm.addEventListener('click', function () { toggle(key); });
        body.appendChild(el('tr', {}, [el('th', { scope: 'row' }, [rm, el('span', { text: it.name }), el('small', { text: it.grp === '권역·시도' ? '' : ' ' + it.grp })])]
          .concat(cells).concat([el('td', { class: 'cum ' + (c > 0 ? 'pos' : c < 0 ? 'neg' : ''), text: c == null ? '–' : (c > 0 ? '+' : '') + c.toFixed(2) })])));
      });
      t.appendChild(body);
    }
    renderKinds(); renderYears(); renderTabs(); renderPicker(); renderPresets(); renderTable();
  }

  // a KB index set { dates, series } -> { D, raw } with validated dates and cached arrays
  function indexSet(obj, datePattern) {
    if (!obj || !Array.isArray(obj.dates) || !obj.series) return null;
    var Dk = obj.dates.filter(function (d) { return datePattern.test(d); }), c = {};
    if (Dk.length < 24) return null;
    return {
      D: Dk,
      raw: function (code) {
        if (!c[code]) { var a = obj.series[code]; c[code] = Array.isArray(a) ? a.slice(0, Dk.length).map(function (v) { return typeof v === 'number' && v > 0 ? v : null; }) : []; }
        return c[code];
      }
    };
  }
  var JEONSE = H.jeonse || {};

  // ③ monthly
  (function () {
    var years = []; D.forEach(function (d) { var y = d.slice(0, 4); if (years.indexOf(y) < 0) years.push(y); });
    years = years.slice(-3);
    regionTable({
      pfx: 'hs-mom', store: 'hsMom', scale: 1.5,
      kinds: { sale: { D: D, raw: raw }, jeonse: indexSet(JEONSE.monthly, /^\d{6}$/) },
      periods: years.map(function (y) { return { key: y, label: y + '년' }; }), defPeriod: years[years.length - 1],
      cols: function (y, Dk) { var o = []; for (var i = 1; i < Dk.length; i++) if (Dk[i].slice(0, 4) === y) o.push(i); return o; },
      colLabel: function (i, Dk) { return Number(Dk[i].slice(4)) + '월'; },
      title: function (y) { return y + '년 전월 대비 상승률'; },
      cumLabel: function () { return '연초 대비'; }
    });
  })();

  // ④ weekly
  (function () {
    var sale = indexSet(H.weekly, /^\d{8}$/);
    if (!sale) { $('hs-wk-title').textContent = '주간 데이터를 불러오지 못했습니다'; return; }
    function md(i, Dk) { return Number(Dk[i].slice(4, 6)) + '/' + Number(Dk[i].slice(6, 8)); }
    regionTable({
      pfx: 'hs-wk', store: 'hsWk', scale: 0.3,
      kinds: { sale: sale, jeonse: indexSet(JEONSE.weekly, /^\d{8}$/) },
      periods: [{ key: 8, label: '최근 8주' }, { key: 12, label: '최근 12주' }, { key: 26, label: '최근 26주' }], defPeriod: 12,
      cols: function (n, Dk) { var o = []; for (var i = Math.max(1, Dk.length - n); i < Dk.length; i++) o.push(i); return o; },
      colLabel: md,
      title: function (n, Dk) { var l = Dk.length - 1; return '최근 ' + n + '주 전주 대비 상승률 (' + Dk[l].slice(0, 4) + '.' + md(l, Dk).replace('/', '.') + ' 기준)'; },
      cumLabel: function (n) { return n + '주 누적'; }
    });
  })();

  // ---- toggles / period ----
  function chips(boxId, list, redraw) {
    var box = $(boxId); clear(box);
    list.forEach(function (s) {
      var b = el('button', { type: 'button', 'aria-pressed': String(s.on) }, [el('i', { class: 'sw', style: 'background:' + s.color }), s.name]);
      b.addEventListener('click', function () {
        if (s.on && list.filter(function (x) { return x.on; }).length === 1) return;
        s.on = !s.on; b.setAttribute('aria-pressed', String(s.on)); redraw();
      });
      box.appendChild(b);
    });
  }
  function renderRegion() {
    var st = idxOf(state.period + '01');
    lineChart('hs-line-region', 'hs-tip-region', REGION, st);
    xcorr('hs-xc-region', 'hs-xc-region-note', REGION[0], REGION.slice(1).filter(function (s) { return s.on; }), st);
  }
  function renderSeoul() {
    var st = Math.max(idxOf(state.period + '01'), idxOf('200301'));
    lineChart('hs-line-seoul', 'hs-tip-seoul', SEOUL, st);
    xcorr('hs-xc-seoul', 'hs-xc-seoul-note', SEOUL[0], SEOUL.slice(1).filter(function (s) { return s.on; }), st);
  }
  function renderPeriod() {
    var seg = $('hs-period'); clear(seg);
    PERIODS.forEach(function (p) {
      var b = el('button', { type: 'button', 'aria-pressed': String(p.y === state.period), text: p.label });
      b.addEventListener('click', function () {
        state.period = p.y; try { localStorage.setItem('hsPeriod', p.y); } catch (e) { /* ignore */ }
        renderPeriod(); renderRegion(); renderSeoul();
      });
      seg.appendChild(b);
    });
  }
  chips('hs-chips-region', REGION, renderRegion);
  chips('hs-chips-seoul', SEOUL, renderSeoul);
  renderPeriod(); renderRegion(); renderSeoul();
  turnTable('hs-turn-region', REGION[0], REGION);
  turnTable('hs-turn-seoul', SEOUL[0], SEOUL.filter(function (s) { return s.id !== 'o22'; }));
})();
