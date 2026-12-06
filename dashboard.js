(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var SVGNS = 'http://www.w3.org/2000/svg';
  var MAX_LAG = 12;
  var PERIODS = [
    { y: 2001, label: '2001~ 전체' }, { y: 2006, label: '2006~' },
    { y: 2011, label: '2011~' }, { y: 2016, label: '2016~' }, { y: 2021, label: '2021~' }
  ];

  function el(tag, props, kids) {
    var e = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      if (k === 'class') e.className = props[k];
      else if (k === 'text') e.textContent = props[k];
      else e.setAttribute(k, props[k]);
    });
    (kids || []).forEach(function (c) {
      if (c == null) return;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return e;
  }
  function sv(tag, attrs, text) {
    var e = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  var D = window.DASH_DATA;
  if (!D || !Array.isArray(D.kospi) || !Array.isArray(D.apt)) {
    var app = $('app'); clear(app);
    app.appendChild(el('div', { class: 'error' }, [
      el('b', { text: '데이터 파일(data.js)이 없습니다. ' }),
      '같은 폴더의 update.bat을 더블클릭해 ECOS에서 데이터를 받아 오세요. 실패하면 update.log에 원인이 남습니다.'
    ]));
    return;
  }

  // ---- data ----
  function idx(t) { return Number(t.slice(0, 4)) * 12 + Number(t.slice(4, 6)) - 1; }
  function lbl(i) { var y = Math.floor(i / 12), m = i % 12 + 1; return y + '.' + (m < 10 ? '0' : '') + m; }
  function toMap(rows) {
    var m = {};
    rows.forEach(function (r) {
      if (!Array.isArray(r) || typeof r[0] !== 'string' || !/^\d{6}$/.test(r[0])) return;
      var v = Number(r[1]);
      if (isFinite(v) && v > 0) m[idx(r[0])] = v;
    });
    return m;
  }
  function yoy(m) {
    var o = {};
    Object.keys(m).forEach(function (k) { k = Number(k); if (m[k - 12]) o[k] = 100 * Math.log(m[k] / m[k - 12]); });
    return o;
  }
  function keysNum(o) { return Object.keys(o).map(Number).sort(function (a, b) { return a - b; }); }

  var KL = toMap(D.kospi), AL = toMap(D.apt);
  var KY = yoy(KL), AY = yoy(AL);
  var kKeys = keysNum(KY), aKeys = keysNum(AY);
  if (kKeys.length < 36 || aKeys.length < 36) {
    $('status').textContent = '데이터가 너무 적어 분석할 수 없습니다. update.bat을 다시 실행해 주세요.';
    return;
  }
  var lastK = kKeys[kKeys.length - 1], lastA = aKeys[aKeys.length - 1];

  function pairs(L, start) {
    var xs = [], ys = [];
    for (var i = 0; i < aKeys.length; i++) {
      var t = aKeys[i];
      if (t < start) continue;
      var x = KY[t - L];
      if (x === undefined) continue;
      xs.push(x); ys.push(AY[t]);
    }
    return { x: xs, y: ys };
  }
  function stats(p) {
    var n = p.x.length;
    if (n < 24) return null;
    var mx = 0, my = 0, i;
    for (i = 0; i < n; i++) { mx += p.x[i]; my += p.y[i]; }
    mx /= n; my /= n;
    var c = 0, vx = 0, vy = 0;
    for (i = 0; i < n; i++) { var dx = p.x[i] - mx, dy = p.y[i] - my; c += dx * dy; vx += dx * dx; vy += dy * dy; }
    if (vx === 0 || vy === 0) return null;
    var b = c / vx;
    return { r: c / Math.sqrt(vx * vy), a: my - b * mx, b: b, n: n };
  }
  function analyse(startYear) {
    var start = startYear * 12, res = [], best = null;
    for (var L = 0; L <= MAX_LAG; L++) {
      var s = stats(pairs(L, start));
      res.push(s);
      if (s && (best === null || s.r > res[best].r)) best = L;
    }
    return { start: start, lags: res, best: best };
  }

  // ---- formatting ----
  function f2(v) { return v == null ? '–' : v.toFixed(2); }
  function pct(v) { return v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(1) + '%'; }
  function num(v, d) { return v == null ? '–' : v.toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function lagName(L) { return L === 0 ? '같은 달' : 'KOSPI ' + L + '개월 선행'; }

  // ---- state ----
  var state = { period: 2016, lag: null };
  try {
    var saved = JSON.parse(localStorage.getItem('kospiDash') || '{}');
    if (PERIODS.some(function (p) { return p.y === saved.period; })) state.period = saved.period;
  } catch (e) { /* storage unavailable: defaults */ }
  function save() { try { localStorage.setItem('kospiDash', JSON.stringify({ period: state.period })); } catch (e) { /* ignore */ } }

  var A = analyse(state.period);
  state.lag = A.best;

  // ---- header / status ----
  function renderHeader() {
    var first = Math.max(A.start, aKeys[0]);
    $('meta').textContent = lbl(first) + '–' + lbl(Math.max(lastA, lastK)) + ' 월간 데이터';
    var lead = $('lead'); clear(lead);
    var b = A.lags[A.best];
    lead.appendChild(document.createTextNode(state.period + '년 이후 KOSPI의 1년 수익률은 '));
    lead.appendChild(el('em', { text: A.best === 0 ? '같은 달' : A.best + '개월 뒤' }));
    lead.appendChild(document.createTextNode(' 서울 아파트 가격 상승률과 가장 비슷하게 움직였다 (상관계수 ' + f2(b && b.r) + ').'));
  }
  function renderStatus() {
    var st = $('status');
    var upd = new Date(D.updatedAt);
    var txt = '마지막 업데이트 ' + (isNaN(upd) ? '알 수 없음' : upd.toLocaleString('ko-KR')) +
      '. 최신 데이터는 KOSPI ' + lbl(lastK) + ', 서울 아파트 ' + lbl(lastA) + '.';
    var fd = Array.isArray(D.kospiFromDaily) ? D.kospiFromDaily.filter(function (m) { return /^\d{6}$/.test(m); }) : [];
    if (fd.length) txt += ' KOSPI ' + fd.map(function (m) { return Number(m.slice(4)) + '월'; }).join(', ') + ' 값은 ECOS 월별 통계 발표 전이라 일별 종가의 한 달 평균으로 채웠다.';
    var days = isNaN(upd) ? 99 : (Date.now() - upd.getTime()) / 864e5;
    if (days > 3) {
      st.className = 'status warn';
      txt += ' — 업데이트가 ' + Math.floor(days) + '일째 없습니다. 자동 갱신 상태를 확인하세요.';
    } else st.className = 'status';
    st.textContent = txt;
  }

  // ---- controls ----
  function renderPeriodSeg() {
    var seg = $('periodSeg'); clear(seg);
    PERIODS.forEach(function (p) {
      var bt = el('button', { type: 'button', 'aria-pressed': String(p.y === state.period), text: p.label });
      bt.addEventListener('click', function () {
        if (state.period === p.y) return;
        state.period = p.y; save();
        A = analyse(state.period); state.lag = A.best;
        renderAll();
      });
      seg.appendChild(bt);
    });
  }
  $('lag').addEventListener('input', function (e) {
    var v = parseInt(e.target.value, 10);
    if (v >= 0 && v <= MAX_LAG) { state.lag = v; renderLag(); }
  });
  $('bestBtn').addEventListener('click', function () { state.lag = A.best; renderLag(); });

  // ---- KPI cards ----
  function renderKpis() {
    var box = $('kpis'); clear(box);
    [0, 3, 6, 9].forEach(function (L) {
      var s = A.lags[L], hi = L === A.best;
      box.appendChild(el('div', { class: 'kpi' + (hi ? ' hi' : '') }, [
        el('span', { class: 'k-l', text: lagName(L) }),
        el('span', { class: 'k-v', text: f2(s && s.r) }),
        el('span', { class: 'k-s', text: '상관계수' + (hi ? ', 최고' : '') })
      ]));
    });
    var b = A.lags[A.best];
    box.appendChild(el('div', { class: 'kpi hi' }, [
      el('span', { class: 'k-l', text: '최고 상관 시차' }),
      el('span', { class: 'k-v', text: A.best + '개월' }),
      el('span', { class: 'k-s', text: '상관계수 ' + f2(b && b.r) + ', 표본 ' + (b ? b.n : 0) + '개월' })
    ]));
  }

  // ---- line chart ----
  function niceStep(range) {
    var raw = range / 5, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
  }
  function alignedRanges(sets) {
    // zero sits at the same height on both axes
    var ext = sets.map(function (v) {
      var hi = Math.max(0, Math.max.apply(null, v)), lo = Math.min(0, Math.min.apply(null, v));
      return { hi: hi * 1.08 || 1, lo: lo * 1.08 };
    });
    var p = Math.max.apply(null, ext.map(function (e) { return e.hi / (e.hi - e.lo); }));
    p = Math.min(Math.max(p, 0.15), 0.9);
    return ext.map(function (e) {
      var R = Math.max(e.hi / p, -e.lo / (1 - p));
      return { top: p * R, bot: -(1 - p) * R };
    });
  }
  function pathFor(pts, X, Y) {
    var d = '', prev = null;
    pts.forEach(function (q) {
      d += (prev !== null && q[0] === prev + 1 ? 'L' : 'M') + X(q[0]).toFixed(1) + ' ' + Y(q[1]).toFixed(1);
      prev = q[0];
    });
    return d;
  }

  var chartCtx = null;
  function renderLine() {
    var L = state.lag, svg = $('lineChart'); clear(svg);
    var W = 1000, H = 440, ml = 54, mr = 54, mt = 18, mb = 34;
    var x0 = Math.max(A.start, aKeys[0]), x1 = Math.max(lastA, lastK + L);
    var aPts = aKeys.filter(function (t) { return t >= x0; }).map(function (t) { return [t, AY[t]]; });
    var kPts = kKeys.filter(function (t) { return t + L >= x0; }).map(function (t) { return [t + L, KY[t]]; });
    var kSolid = kPts.filter(function (q) { return q[0] <= lastA; });
    var kAhead = kPts.filter(function (q) { return q[0] >= lastA; });
    var rg = alignedRanges([kPts.map(function (q) { return q[1]; }), aPts.map(function (q) { return q[1]; })]);
    var X = function (t) { return ml + (t - x0) / Math.max(1, x1 - x0) * (W - ml - mr); };
    var YK = function (v) { return mt + (rg[0].top - v) / (rg[0].top - rg[0].bot) * (H - mt - mb); };
    var YA = function (v) { return mt + (rg[1].top - v) / (rg[1].top - rg[1].bot) * (H - mt - mb); };

    if (x1 > lastA) svg.appendChild(sv('rect', { x: X(lastA), y: mt, width: X(x1) - X(lastA), height: H - mt - mb, fill: '#EAEFF3' }));

    var stK = niceStep(rg[0].top - rg[0].bot), stA = niceStep(rg[1].top - rg[1].bot);
    for (var v = Math.ceil(rg[0].bot / stK) * stK; v <= rg[0].top; v += stK) {
      var yy = YK(v), zero = Math.abs(v) < 1e-9;
      svg.appendChild(sv('line', { x1: ml, x2: W - mr, y1: yy, y2: yy, stroke: zero ? '#9AA4AF' : '#E3E8ED', 'stroke-width': zero ? 1.2 : 1 }));
      svg.appendChild(sv('text', { x: ml - 8, y: yy + 4, 'text-anchor': 'end', 'font-size': 12, fill: '#1F7A8C' }, String(Math.round(v))));
    }
    for (v = Math.ceil(rg[1].bot / stA) * stA; v <= rg[1].top; v += stA) {
      svg.appendChild(sv('text', { x: W - mr + 8, y: YA(v) + 4, 'font-size': 12, fill: '#1B2430' }, String(Math.round(v * 10) / 10)));
    }
    var span = (x1 - x0) / 12, every = span > 14 ? 2 : 1;
    for (var y = Math.ceil(x0 / 12); y * 12 <= x1; y++) {
      if (y % every) continue;
      var xx = X(y * 12);
      svg.appendChild(sv('line', { x1: xx, x2: xx, y1: H - mb, y2: H - mb + 5, stroke: '#9AA4AF' }));
      svg.appendChild(sv('text', { x: xx, y: H - mb + 20, 'text-anchor': 'middle', 'font-size': 12, fill: '#5D6878' }, String(y)));
    }
    svg.appendChild(sv('path', { d: pathFor(kSolid, X, YK), fill: 'none', stroke: '#1F7A8C', 'stroke-width': 2.2, 'stroke-linejoin': 'round' }));
    if (kAhead.length > 1) svg.appendChild(sv('path', { d: pathFor(kAhead, X, YK), fill: 'none', stroke: '#1F7A8C', 'stroke-width': 2.2, 'stroke-dasharray': '6 5' }));
    svg.appendChild(sv('path', { d: pathFor(aPts, X, YA), fill: 'none', stroke: '#1B2430', 'stroke-width': 2.8, 'stroke-linejoin': 'round' }));
    if (x1 > lastA) svg.appendChild(sv('text', { x: X(lastA) + 6, y: mt + 14, 'font-size': 12, fill: '#5D6878' }, '앞선 구간'));

    var cross = sv('line', { y1: mt, y2: H - mb, stroke: '#1B2430', 'stroke-width': 1, opacity: 0 });
    var dotA = sv('circle', { r: 4.5, fill: '#1B2430', opacity: 0 });
    var dotK = sv('circle', { r: 4.5, fill: '#1F7A8C', opacity: 0 });
    svg.appendChild(cross); svg.appendChild(dotA); svg.appendChild(dotK);
    chartCtx = { W: W, ml: ml, mr: mr, x0: x0, x1: x1, X: X, YK: YK, YA: YA, L: L, cross: cross, dotA: dotA, dotK: dotK };
  }
  function hover(evt) {
    var c = chartCtx; if (!c) return;
    var box = $('lineChart').getBoundingClientRect();
    var vx = (evt.clientX - box.left) / box.width * c.W;
    var t = Math.round(c.x0 + (vx - c.ml) / (c.W - c.ml - c.mr) * (c.x1 - c.x0));
    if (t < c.x0 || t > c.x1) { hideTip(); return; }
    var a = AY[t], k = KY[t - c.L], tip = $('tip');
    var px = c.X(t);
    c.cross.setAttribute('x1', px); c.cross.setAttribute('x2', px); c.cross.setAttribute('opacity', 0.35);
    if (a !== undefined) { c.dotA.setAttribute('cx', px); c.dotA.setAttribute('cy', c.YA(a)); c.dotA.setAttribute('opacity', 1); } else c.dotA.setAttribute('opacity', 0);
    if (k !== undefined) { c.dotK.setAttribute('cx', px); c.dotK.setAttribute('cy', c.YK(k)); c.dotK.setAttribute('opacity', 1); } else c.dotK.setAttribute('opacity', 0);
    clear(tip);
    tip.appendChild(el('b', { text: lbl(t) }));
    tip.appendChild(el('div', { text: '서울 아파트 ' + pct(a) }));
    tip.appendChild(el('div', { text: 'KOSPI' + (c.L ? ' (' + lbl(t - c.L) + ')' : '') + ' ' + pct(k) }));
    var leftPct = Math.min(Math.max(px / c.W * 100, 12), 88);
    tip.style.left = leftPct + '%';
    tip.hidden = false;
  }
  function hideTip() {
    $('tip').hidden = true;
    if (chartCtx) ['cross', 'dotA', 'dotK'].forEach(function (k) { chartCtx[k].setAttribute('opacity', 0); });
  }
  $('lineChart').addEventListener('pointermove', hover);
  $('lineChart').addEventListener('pointerleave', hideTip);
  // keyboard: focus the chart, then ←/→ (1 month), PageUp/PageDown (1 year), Home/End
  (function () {
    var svg = $('lineChart'), t = null;
    svg.setAttribute('tabindex', '0');
    function showAt() {
      var c = chartCtx, box = svg.getBoundingClientRect();
      hover({ clientX: box.left + c.X(t) / c.W * box.width });
    }
    svg.addEventListener('focus', function () {
      var c = chartCtx; if (!c) return;
      if (t == null || t < c.x0 || t > c.x1) t = c.x1;
      showAt();
    });
    svg.addEventListener('blur', hideTip);
    svg.addEventListener('keydown', function (e) {
      var c = chartCtx; if (!c) return;
      var step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -12, PageDown: 12 }[e.key];
      if (step == null && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      if (t == null) t = c.x1;
      t = e.key === 'Home' ? c.x0 : e.key === 'End' ? c.x1 : Math.min(c.x1, Math.max(c.x0, t + step));
      showAt();
    });
  })();

  // ---- bar chart ----
  function renderBars() {
    var svg = $('barChart'); clear(svg);
    var W = 600, H = 300, ml = 38, mr = 8, mt = 24, mb = 44;
    var rs = A.lags.map(function (s) { return s ? s.r : 0; });
    var top = Math.max(0.2, Math.ceil(Math.max.apply(null, rs) * 10 + 0.5) / 10);
    var bot = Math.min(0, Math.floor(Math.min.apply(null, rs) * 10) / 10);
    var Y = function (v) { return mt + (top - v) / (top - bot) * (H - mt - mb); };
    var bw = (W - ml - mr) / rs.length;
    for (var g = bot; g <= top + 1e-9; g += 0.2) {
      svg.appendChild(sv('line', { x1: ml, x2: W - mr, y1: Y(g), y2: Y(g), stroke: Math.abs(g) < 1e-9 ? '#9AA4AF' : '#E3E8ED' }));
      svg.appendChild(sv('text', { x: ml - 6, y: Y(g) + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#5D6878' }, g.toFixed(1)));
    }
    rs.forEach(function (r, L) {
      var x = ml + L * bw + bw * 0.15, w = bw * 0.7, best = L === A.best, cur = L === state.lag;
      var y = Math.min(Y(r), Y(0)), h = Math.abs(Y(r) - Y(0));
      svg.appendChild(sv('rect', { x: x, y: y, width: w, height: Math.max(h, 1), rx: 3, fill: best ? '#1B2430' : cur ? '#1F7A8C' : '#C3CBD4' }));
      svg.appendChild(sv('text', { x: x + w / 2, y: y - 6, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': best ? 700 : 400, fill: best ? '#1B2430' : '#2E3846' }, A.lags[L] ? r.toFixed(2) : '–'));
      svg.appendChild(sv('text', { x: x + w / 2, y: H - mb + 18, 'text-anchor': 'middle', 'font-size': 12, fill: '#2E3846' }, String(L)));
    });
    svg.appendChild(sv('text', { x: (ml + W - mr) / 2, y: H - 6, 'text-anchor': 'middle', 'font-size': 12, fill: '#5D6878' }, 'KOSPI 선행 개월 수 (주황 = 최고, 파랑 = 차트 시차)'));
  }

  // ---- signal panel ----
  function renderSignal() {
    var box = $('signal'); clear(box);
    var L = A.best, s = A.lags[L];
    var kNow = KY[lastK], aNow = AY[lastA];
    var peakT = lastK;
    for (var t = lastK - 11; t <= lastK; t++) if (KY[t] !== undefined && KY[t] > KY[peakT]) peakT = t;
    var projT = lastK + L, proj = s && KY[lastK] !== undefined ? s.a + s.b * KY[lastK] : null;

    box.appendChild(el('div', { class: 'big' }, [
      el('div', {}, [el('span', { text: 'KOSPI 1년 수익률 (' + lbl(lastK) + ')' }), el('strong', { text: pct(kNow) })]),
      el('div', {}, [el('span', { text: '서울 아파트 1년 상승률 (' + lbl(lastA) + ')' }), el('strong', { text: pct(aNow) })]),
      el('div', {}, [el('span', { text: '아파트 추정 (' + lbl(projT) + ')' }), el('strong', { text: pct(proj) })])
    ]));

    var parts = [];
    if (peakT !== lastK) {
      parts.push('KOSPI 1년 수익률은 ' + lbl(peakT) + ' ' + pct(KY[peakT]) + '로 정점을 찍은 뒤 ' + lbl(lastK) + ' ' + pct(kNow) + '로 ' +
        (KY[peakT] - kNow).toFixed(1) + '%p 내려왔다.');
    } else {
      parts.push('KOSPI 1년 수익률은 ' + lbl(lastK) + ' ' + pct(kNow) + '로 최근 12개월 중 가장 높다.');
    }
    if (proj != null && L > 0) {
      var diff = proj - aNow;
      var dir = diff < -0.5 ? '둔화될' : diff > 0.5 ? '높아질' : '지금과 비슷할';
      parts.push('최고 상관 시차(' + L + '개월) 관계가 이어진다면 ' + lbl(projT) + ' 무렵 서울 아파트 1년 상승률은 지금(' + pct(aNow) +
        ')보다 ' + dir + ' 가능성이 있다(단순 회귀 추정 ' + pct(proj) + ').');
    } else if (L === 0) {
      parts.push('이 기간에는 시차 없이 같은 달에 가장 비슷하게 움직여, 선행 신호로 쓰기 어렵다.');
    }
    box.appendChild(el('p', { text: parts.join(' ') }));
    box.appendChild(el('p', { class: 'fine', text: '추정은 ' + state.period + '년 이후 데이터로 구한 선형회귀(아파트 = ' + (s ? s.a.toFixed(2) : '–') + ' + ' +
      (s ? s.b.toFixed(3) : '–') + ' × KOSPI ' + L + '개월 전, R² ' + (s ? (s.r * s.r).toFixed(2) : '–') + ') 결과로, 참고용 수치입니다.' }));
  }

  // ---- recent table ----
  function renderTable() {
    var tb = $('recent'); clear(tb);
    tb.appendChild(el('thead', {}, [el('tr', {}, ['월', 'KOSPI 월평균', 'KOSPI 1년', '서울 아파트 지수', '아파트 1년'].map(function (h) { return el('th', { scope: 'col', text: h }); }))]));
    var body = el('tbody'), end = Math.max(lastK, lastA);
    for (var t = end; t > end - 12; t--) {
      body.appendChild(el('tr', {}, [
        el('td', { text: lbl(t) }),
        el('td', { text: num(KL[t], 2) }),
        el('td', { class: KY[t] > 0 ? 'pos' : KY[t] < 0 ? 'neg' : '', text: pct(KY[t]) }),
        el('td', { text: num(AL[t], 3) }),
        el('td', { class: AY[t] > 0 ? 'pos' : AY[t] < 0 ? 'neg' : '', text: pct(AY[t]) })
      ]));
    }
    tb.appendChild(body);
  }

  // ---- caution ----
  function renderCaution() {
    var full = analyse(2001), fb = full.lags[full.best], b = A.lags[A.best];
    var txt = '시차는 시기마다 들쭉날쭉하다. ';
    if (state.period !== 2001 && fb && b) {
      txt += '2001년부터 보면 최고 상관은 ' + fb.r.toFixed(2) + '(' + full.best + '개월 선행)로, ' + state.period + '년 이후(' + b.r.toFixed(2) + ')보다 ' +
        (fb.r < b.r - 0.05 ? '약해진다. ' : '비슷하다. ');
    }
    txt += '상관관계일 뿐 인과는 아니며, 정책·공급·대출 규제가 흐름을 바꿀 수 있다. 차트의 점선 구간은 KOSPI를 시차만큼 앞당겨 그린 것으로, 확정된 아파트 가격이 아니다.';
    $('caution').textContent = txt;
  }

  // ---- lag-dependent ----
  function renderLag() {
    var L = state.lag, s = A.lags[L];
    $('lag').value = String(L);
    $('lagVal').textContent = L + '개월';
    $('chartTitle').textContent = L === 0 ? 'KOSPI와 서울 아파트 가격, 같은 달 비교' : 'KOSPI를 ' + L + '개월 뒤로 밀면, 아파트 가격 곡선과 겹친다';
    $('legK').textContent = 'KOSPI' + (L ? ', ' + L + '개월 뒤로 이동' : '') + ' (왼쪽 축)';
    $('chartNote').textContent = '이 시차의 상관계수는 ' + f2(s && s.r) + '. KOSPI가 ' + lbl(lastK) + '까지 나와 있어, 아파트 데이터(' + lbl(lastA) + ')보다 ' +
      Math.max(0, lastK + L - lastA) + '개월 앞선 구간을 미리 보여 준다. 차트 위에 마우스를 올리면 월별 값이 보인다.';
    hideTip();
    renderLine();
    renderBars();
  }

  function renderAll() {
    renderHeader(); renderStatus(); renderPeriodSeg(); renderKpis();
    renderSignal(); renderTable(); renderCaution(); renderLag();
  }
  renderAll();
})();
