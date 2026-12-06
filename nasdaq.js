(function () {
  'use strict';

  var Y1 = '2018', Y2 = '2026';
  var C1 = '#A8650F', C2 = '#5B3FB5';
  var EVENTS = [
    { d: '2026-11-12', t: '젠슨 황 사임 11.12', c: C2, yr: Y2 },
    { d: '2018-12-01', t: '화웨이 CFO 체포 12.1', c: C1, yr: Y1 }
  ];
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
  function setText(id, t) { var n = $(id); if (n) n.textContent = t; }

  var D = window.NASDAQ_DATA;
  if (!D || !D.series || !D.series.NASDAQCOM) {
    setText('nq-status', '나스닥 데이터 파일(data-nasdaq.js)을 불러오지 못했습니다. 자동 갱신 상태를 확인하세요.');
    $('nq-status').className = 'status warn';
    return;
  }

  // ---- data helpers ----
  function rows(id) {
    return (D.series[id] || []).filter(function (r) {
      return Array.isArray(r) && typeof r[0] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r[0]) && isFinite(Number(r[1]));
    }).map(function (r) { return { d: r[0], v: Number(r[1]) }; })
      .sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
  }
  function yearRows(id, y) { return rows(id).filter(function (r) { return r.d.slice(0, 4) === y; }); }
  function doy(d) {
    var y = Number(d.slice(0, 4));
    return Math.round((Date.UTC(y, Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) - Date.UTC(y, 0, 1)) / 864e5);
  }
  function md(d) { return Number(d.slice(5, 7)) + '/' + Number(d.slice(8, 10)); }
  function ymd(d) { return d.slice(0, 4) + '.' + d.slice(5, 7) + '.' + d.slice(8, 10); }
  function pct(v, dg) { return v == null || !isFinite(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(dg == null ? 1 : dg) + '%'; }
  function num(v, dg) { return v == null ? '–' : v.toLocaleString('en-US', { minimumFractionDigits: dg, maximumFractionDigits: dg }); }
  function maxBy(a, f) { var b = null; a.forEach(function (x) { if (b === null || f(x) > f(b)) b = x; }); return b; }
  function minBy(a, f) { var b = null; a.forEach(function (x) { if (b === null || f(x) < f(b)) b = x; }); return b; }

  function drawdown(r) {
    var peak = r[0], best = { dd: 0, peak: r[0], trough: r[0] };
    r.forEach(function (x) {
      if (x.v > peak.v) peak = x;
      var dd = x.v / peak.v - 1;
      if (dd < best.dd) best = { dd: dd, peak: peak, trough: x };
    });
    var hi = maxBy(r, function (x) { return x.v; }), last = r[r.length - 1];
    best.current = last.v / hi.v - 1;
    best.hi = hi;
    best.ongoing = best.trough.d >= hi.d && last.v < hi.v;
    return best;
  }
  function pearson(xs, ys) {
    var n = xs.length; if (n < 20) return null;
    var mx = 0, my = 0, i; for (i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; } mx /= n; my /= n;
    var c = 0, vx = 0, vy = 0;
    for (i = 0; i < n; i++) { var a = xs[i] - mx, b = ys[i] - my; c += a * b; vx += a * a; vy += b * b; }
    return vx && vy ? c / Math.sqrt(vx * vy) : null;
  }

  var N1 = yearRows('NASDAQCOM', Y1), N2 = yearRows('NASDAQCOM', Y2);
  if (N1.length < 50 || N2.length < 20) {
    setText('nq-status', '나스닥 데이터가 부족합니다. 자동 갱신 상태를 확인하세요.');
    return;
  }
  var b1 = N1[0].v, b2 = N2[0].v;
  N1.forEach(function (r) { r.i = r.v / b1 * 100; r.x = doy(r.d); });
  N2.forEach(function (r) { r.i = r.v / b2 * 100; r.x = doy(r.d); });
  var last1 = N1[N1.length - 1], last2 = N2[N2.length - 1];

  // 2018 value on any day-of-year (last trading day on or before it)
  var ff1 = []; (function () { var j = 0, cur = null; for (var x = 0; x <= 365; x++) { while (j < N1.length && N1[j].x <= x) cur = N1[j++]; ff1[x] = cur; } })();

  var DD1 = drawdown(N1), DD2 = drawdown(N2);
  DD1.ongoing = false; // 2018 is a finished year

  // ---- header / status ----
  (function () {
    setText('nq-meta', ymd(last2.d) + ' 종가 기준');
    var upd = new Date(D.updatedAt), st = $('nq-status');
    var txt = '마지막 업데이트 ' + (isNaN(upd) ? '알 수 없음' : upd.toLocaleString('ko-KR')) + '. 최신 나스닥 종가 ' + ymd(last2.d) + ' ' + num(last2.v, 2);
    var yd = Array.isArray(D.yahooDates) ? D.yahooDates.filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); }) : [];
    if (yd.length) txt += ' (' + yd.map(md).join(', ') + ' 종가는 Yahoo Finance 잠정치, FRED 발표 후 자동 교체)';
    var days = isNaN(upd) ? 99 : (Date.now() - upd.getTime()) / 864e5;
    if (days > 3) { st.className = 'status warn'; txt += ' — 업데이트가 ' + Math.floor(days) + '일째 없습니다. 자동 갱신 상태를 확인하세요.'; }
    st.textContent = txt;
  })();

  // ---- similarity ----
  var xs = [], ys = [], xs3 = [], ys3 = [], cut = N2.length - 63;
  N2.forEach(function (r, k) {
    var a = ff1[r.x]; if (!a) return;
    xs.push(a.i); ys.push(r.i);
    if (k >= cut) { xs3.push(a.i); ys3.push(r.i); }
  });
  var rAll = pearson(xs, ys), r3 = pearson(xs3, ys3);

  // ---- KPI cards ----
  (function () {
    var box = $('nq-kpis'); clear(box);
    function card(cls, label, value, sub) {
      box.appendChild(el('div', { class: 'kpi ' + cls }, [
        el('span', { class: 'k-l', text: label }), el('span', { class: 'k-v', text: value }), el('span', { class: 'k-s', text: sub })
      ]));
    }
    card('k18', '2018 최대 낙폭', pct(DD1.dd * 100), md(DD1.peak.d) + ' → ' + md(DD1.trough.d));
    card('k26', '2026 최대 낙폭', pct(DD2.dd * 100), md(DD2.peak.d) + ' → ' + md(DD2.trough.d) + (DD2.ongoing ? ', 진행 중' : ''));
    card('k26', '2026 고점 대비 현재', pct(DD2.current * 100), md(last2.d) + ' 종가 ' + num(last2.v, 2));
    card('', '두 경로 닮은 정도', rAll == null ? '–' : rAll.toFixed(2), '연초 이후 상관계수, 최근 3개월 ' + (r3 == null ? '–' : r3.toFixed(2)));
    card('', '연초 대비', pct(last2.i - 100), '2018년 같은 날 ' + pct((ff1[last2.x] ? ff1[last2.x].i : NaN) - 100));
  })();

  // ---- overlay chart ----
  var ctx = null;
  (function () {
    var svg = $('nq-chart'); clear(svg);
    var W = 1000, H = 480, ml = 44, mr = 16, mt = 56, mb = 32;
    var all = N1.concat(N2).map(function (r) { return r.i; });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), pad = (hi - lo) * 0.06;
    lo -= pad; hi += pad;
    var X = function (x) { return ml + x / 365 * (W - ml - mr); };
    var Y = function (v) { return mt + (hi - v) / (hi - lo) * (H - mt - mb); };

    var o1 = doy('2018-10-01'), o2 = doy('2018-11-01');
    svg.appendChild(sv('rect', { x: X(o1), y: mt, width: X(o2) - X(o1), height: H - mt - mb, fill: '#D7263D', opacity: 0.08 }));
    svg.appendChild(sv('text', { x: X(o1) + 4, y: H - mb - 8, 'font-size': 12, fill: '#C21F35', 'font-weight': 700 }, '10월 금리 급등'));

    var step = (hi - lo) > 40 ? 10 : 5;
    for (var g = Math.ceil(lo / step) * step; g <= hi; g += step) {
      var base = Math.abs(g - 100) < 1e-9;
      svg.appendChild(sv('line', { x1: ml, x2: W - mr, y1: Y(g), y2: Y(g), stroke: base ? '#9AA4AF' : '#E3E8ED', 'stroke-dasharray': base ? '4 5' : '' }));
      svg.appendChild(sv('text', { x: ml - 6, y: Y(g) + 4, 'text-anchor': 'end', 'font-size': 12, fill: '#5D6878' }, String(g)));
    }
    for (var m = 0; m < 12; m++) {
      var mx = X(doy('2018-' + (m < 9 ? '0' : '') + (m + 1) + '-01'));
      svg.appendChild(sv('line', { x1: mx, x2: mx, y1: H - mb, y2: H - mb + 5, stroke: '#9AA4AF' }));
      if (m % (window.innerWidth < 640 ? 3 : 1) === 0) svg.appendChild(sv('text', { x: mx, y: H - mb + 20, 'font-size': 12, fill: '#5D6878' }, (m + 1) + '월'));
    }
    function path(r) { return r.map(function (p, k) { return (k ? 'L' : 'M') + X(p.x).toFixed(1) + ' ' + Y(p.i).toFixed(1); }).join(''); }
    svg.appendChild(sv('path', { d: path(N1), fill: 'none', stroke: C1, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }));
    svg.appendChild(sv('path', { d: path(N2), fill: 'none', stroke: C2, 'stroke-width': 3, 'stroke-linejoin': 'round' }));
    svg.appendChild(sv('circle', { cx: X(last2.x), cy: Y(last2.i), r: 5.5, fill: C2 }));
    svg.appendChild(sv('circle', { cx: X(last2.x), cy: Y(last2.i), r: 12, fill: 'none', stroke: C2, 'stroke-width': 2, opacity: 0.4 }));

    EVENTS.forEach(function (e, k) {
      var src = e.yr === Y1 ? N1 : N2, x = doy(e.d);
      var p = minBy(src, function (r) { return Math.abs(r.x - x); });
      if (!p || Math.abs(p.x - x) > 4) return;
      var ty = 16 + k * 20;
      svg.appendChild(sv('line', { x1: X(x), x2: X(x), y1: ty + 6, y2: Y(p.i) - 8, stroke: e.c, 'stroke-dasharray': '3 4' }));
      svg.appendChild(sv('circle', { cx: X(x), cy: Y(p.i), r: 4, fill: '#FACC15', stroke: '#854D0E', 'stroke-width': 1.5 }));
      svg.appendChild(sv('text', { x: X(x) + 4, y: ty, 'text-anchor': 'end', 'font-size': 13, 'font-weight': 700, fill: e.c }, e.t));
    });

    var halo = { stroke: '#FFFFFF', 'stroke-width': 5, 'paint-order': 'stroke', 'stroke-linejoin': 'round' };
    function label(x, y, fill, t) {
      var a = { x: x, y: y, 'text-anchor': 'end', 'font-size': 15, 'font-weight': 900, fill: fill };
      Object.keys(halo).forEach(function (k) { a[k] = halo[k]; });
      svg.appendChild(sv('text', a, t));
    }
    label(X(last1.x) - 6, Y(last1.i) + 24, C1, '2018 ' + pct(last1.i - 100));
    label(X(last2.x) - 18, Y(last2.i) - 16, C2, '2026 ' + pct(last2.i - 100));

    var cross = sv('line', { y1: mt, y2: H - mb, stroke: '#1B2430', opacity: 0 });
    var d1 = sv('circle', { r: 4.5, fill: C1, opacity: 0 }), d2 = sv('circle', { r: 4.5, fill: C2, opacity: 0 });
    svg.appendChild(cross); svg.appendChild(d1); svg.appendChild(d2);
    ctx = { W: W, ml: ml, mr: mr, X: X, Y: Y, cross: cross, d1: d1, d2: d2 };
  })();

  var byX2 = {}; N2.forEach(function (r) { byX2[r.x] = r; });
  function hover(evt) {
    var svg = $('nq-chart'), box = svg.getBoundingClientRect();
    var vx = (evt.clientX - box.left) / box.width * ctx.W;
    var x = Math.round((vx - ctx.ml) / (ctx.W - ctx.ml - ctx.mr) * 365);
    if (x < 0 || x > 365) { hide(); return; }
    var a = ff1[x], b = null;
    if (x <= last2.x) for (var k = x; k >= 0 && !b; k--) b = byX2[k] || null;
    var px = ctx.X(x), tip = $('nq-tip');
    ctx.cross.setAttribute('x1', px); ctx.cross.setAttribute('x2', px); ctx.cross.setAttribute('opacity', 0.3);
    if (a) { ctx.d1.setAttribute('cx', ctx.X(a.x)); ctx.d1.setAttribute('cy', ctx.Y(a.i)); ctx.d1.setAttribute('opacity', 1); } else ctx.d1.setAttribute('opacity', 0);
    if (b) { ctx.d2.setAttribute('cx', ctx.X(b.x)); ctx.d2.setAttribute('cy', ctx.Y(b.i)); ctx.d2.setAttribute('opacity', 1); } else ctx.d2.setAttribute('opacity', 0);
    clear(tip);
    var dt = new Date(Date.UTC(2018, 0, 1) + x * 864e5);
    tip.appendChild(el('b', { text: (dt.getUTCMonth() + 1) + '/' + dt.getUTCDate() }));
    tip.appendChild(el('div', { text: '2018  ' + (a ? num(a.i, 1) + ' (' + pct(a.i - 100) + ')' : '–') }));
    tip.appendChild(el('div', { text: '2026  ' + (b ? num(b.i, 1) + ' (' + pct(b.i - 100) + ')' : '–') }));
    tip.style.left = Math.min(Math.max(px / ctx.W * 100, 12), 88) + '%';
    tip.hidden = false;
  }
  function hide() {
    $('nq-tip').hidden = true;
    ['cross', 'd1', 'd2'].forEach(function (k) { ctx[k].setAttribute('opacity', 0); });
  }
  $('nq-chart').addEventListener('pointermove', hover);
  $('nq-chart').addEventListener('pointerleave', hide);
  // keyboard: focus the chart, then ←/→ (1 day), PageUp/PageDown (1 month), Home/End
  (function () {
    var svg = $('nq-chart'), x = null;
    svg.setAttribute('tabindex', '0');
    function showAt() { var box = svg.getBoundingClientRect(); hover({ clientX: box.left + ctx.X(x) / ctx.W * box.width }); }
    svg.addEventListener('focus', function () { if (x == null) x = last2.x; showAt(); });
    svg.addEventListener('blur', hide);
    svg.addEventListener('keydown', function (e) {
      var step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -30, PageDown: 30 }[e.key];
      if (step == null && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      if (x == null) x = last2.x;
      x = e.key === 'Home' ? 0 : e.key === 'End' ? 365 : Math.min(365, Math.max(0, x + step));
      showAt();
    });
  })();

  // ---- chart note: what happened in 2018 after the same date ----
  (function () {
    var same = ff1[last2.x];
    var after = N1.filter(function (r) { return r.x > last2.x; });
    var txt = '2026년은 ' + md(last2.d) + ' 기준 연초 대비 ' + pct(last2.i - 100) + ', 2018년 같은 날은 ' + (same ? pct(same.i - 100) : '–') + '.';
    if (same && after.length) {
      var low = minBy(after, function (r) { return r.v; });
      txt += ' 2018년엔 이 시점 이후 ' + md(low.d) + ' 저점까지 ' + pct((low.v / same.v - 1) * 100) + ', 연말까지 ' + pct((last1.v / same.v - 1) * 100) + ' 움직였다.';
    }
    txt += ' 차트 위에 마우스를 올리면 같은 날짜의 두 해 값을 비교할 수 있다.';
    setText('nq-note', txt);
  })();

  // ---- year cards: rates, 10y, drawdown ----
  function rateChanges(y) {
    var r = yearRows('DFEDTARU', y); if (!r.length) return [];
    var out = [{ d: r[0].d, v: r[0].v, first: true }];
    for (var k = 1; k < r.length; k++) if (r[k].v !== r[k - 1].v) out.push({ d: r[k].d, v: r[k].v });
    return out;
  }
  [Y1, Y2].forEach(function (y) {
    var col = y === Y1 ? C1 : C2, ch = rateChanges(y), box = $('nq-rates-' + y); clear(box);
    ch.forEach(function (c, k) {
      var lastOne = k === ch.length - 1;
      box.appendChild(el('div', { class: 'rate' }, [
        el('span', { class: 'd', text: c.first ? '1월' : md(c.d) }),
        el('div', { class: 'bar', style: 'width:' + Math.min(100, c.v / 5.5 * 100).toFixed(1) + '%;background:' + col + ';opacity:' + (lastOne ? 1 : 0.45 + 0.4 * k / Math.max(1, ch.length - 1)).toFixed(2) }),
        el('span', { class: 'v', text: c.v.toFixed(2) + '%', style: lastOne ? 'font-weight:700' : '' })
      ]));
    });
    var ups = 0, downs = 0;
    for (var k = 1; k < ch.length; k++) { if (ch[k].v > ch[k - 1].v) ups++; else downs++; }
    var sub = '기준금리 목표범위 상단, ' + (ups ? '인상 ' + ups + '회' : '') + (ups && downs ? ', ' : '') + (downs ? '인하 ' + downs + '회' : '') + (!ups && !downs ? '변동 없음' : '');
    if (y === Y2) sub += '. 9월 인상은 2023년 이후 처음이고, 점도표는 연내 1회 추가를 시사했다(11.24 기준)';
    setText('nq-ratesub-' + y, sub);

    var t = yearRows('DGS10', y);
    if (t.length) {
      var tHi = maxBy(t, function (r) { return r.v; }), tl = t[t.length - 1];
      var s = t[0].v.toFixed(2) + '% → ' + tHi.v.toFixed(2) + '% (' + md(tHi.d) + ' 고점)';
      if (y === Y2) s += ', 최근 ' + tl.v.toFixed(2) + '% (' + md(tl.d) + ')';
      setText('nq-10y-' + y, s);
    }
    var dd = y === Y1 ? DD1 : DD2;
    setText('nq-ddl-' + y, '나스닥 최대낙폭 (' + md(dd.peak.d) + ' → ' + md(dd.trough.d) + (dd.ongoing ? ', 진행 중' : '') + ')');
    setText('nq-dd-' + y, pct(dd.dd * 100));

    // parallels 01 & 06
    var last = ch[ch.length - 1];
    setText('nq-p1-' + y, (y === Y1 ? '연준 ' + ups + '회 인상 → ' : '현재 ') + (last ? last.v.toFixed(2) + '%' : '–') + ', 10년물 고점 ' + (t.length ? maxBy(t, function (r) { return r.v; }).v.toFixed(2) + '%' : '–'));
    var w = yearRows('DCOILWTICO', y);
    if (w.length) {
      var wHi = maxBy(w, function (r) { return r.v; });
      var afterHi = w.filter(function (r) { return r.d >= wHi.d; });
      var end = y === Y1 ? minBy(afterHi, function (r) { return r.v; }) : w[w.length - 1];
      setText('nq-p6-' + y, 'WTI ' + Math.round(wHi.v) + ' → ' + Math.round(end.v) + '달러 (' + md(wHi.d) + ' 고점 → ' + md(end.d) + (y === Y1 ? ' 저점)' : ' 최신)'));
    }
  });
})();
