// Token Radar's dashboard: plain DOM, no framework, no network.
//
// It renders window.RADAR (written beside dashboard/ by main.ts): the ranked board of pre-token
// protocols, the live-token set kept apart, and the model's own constants. Every row opens a detail
// view with the model's inputs and the farm plan board.json already carries, so the page and the
// board show the same numbers from the same data.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;

  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', quick: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  // ---------- formatting ----------
  var whole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return whole.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtDays(days) {
    if (days === null || days === undefined) return 'an unknown age';
    return Math.round(days) + ' days';
  }
  function fmtMult(n) { return 'x' + Number(n).toFixed(2); }

  // ---------- charts: inline SVG, computed from the rows, no library ----------
  var SVG_NS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }
  function log10(n) { return Math.log(Math.max(n, 1)) / Math.LN10; }

  function histogram() {
    var values = DATA.rows.map(function (r) { return r.implied_value_usd; });
    var lo = Math.min.apply(null, values), hi = Math.max.apply(null, values);
    var bins = 18, counts = [];
    for (var i = 0; i < bins; i++) counts.push({ watch: 0, early: 0 });
    var span = log10(hi) - log10(lo) || 1;
    DATA.rows.forEach(function (r) {
      var at = Math.min(bins - 1, Math.max(0, Math.floor((log10(r.implied_value_usd) - log10(lo)) / span * bins)));
      if (r.in_watchlist) counts[at].watch++; else counts[at].early++;
    });
    var peak = counts.reduce(function (m, c) { return Math.max(m, c.watch + c.early); }, 1);
    var W = 640, H = 150, pad = 8, bw = (W - pad * 2) / bins;
    var chart = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Histogram of implied value across ' + DATA.rows.length + ' protocols, log scale' });
    counts.forEach(function (c, i) {
      var x = pad + i * bw + 1, w = bw - 2;
      var earlyH = (c.early / peak) * (H - 26);
      var watchH = (c.watch / peak) * (H - 26);
      if (watchH > 0) chart.appendChild(svg('rect', { x: x, y: H - 18 - watchH, width: w, height: watchH, rx: 2, class: 'c-watch' }));
      if (earlyH > 0) chart.appendChild(svg('rect', { x: x, y: H - 18 - watchH - earlyH, width: w, height: earlyH, rx: 2, class: 'c-early' }));
    });
    chart.appendChild(svg('line', { x1: pad, y1: H - 17.5, x2: W - pad, y2: H - 17.5, class: 'axis' }));
    [[pad, fmtUsd(lo), 'start'], [(W - pad) / 2, fmtUsd(Math.sqrt(lo * hi)), 'middle'], [W - pad, fmtUsd(hi), 'end']].forEach(function (t) {
      var label = svg('text', { x: t[0], y: H - 4, class: 'tick', 'text-anchor': t[2] });
      label.textContent = t[1];
      chart.appendChild(label);
    });
    return chart;
  }

  function scatter() {
    var W = 640, H = 260, left = 50, right = 12, top = 12, bottom = 26;
    var xs = DATA.rows.map(function (r) { return log10(r.tvl_usd); });
    var ys = DATA.rows.map(function (r) { return log10(r.implied_value_usd); });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    function px(v) { return left + (v - x0) / ((x1 - x0) || 1) * (W - left - right); }
    function py(v) { return H - bottom - (v - y0) / ((y1 - y0) || 1) * (H - bottom - top); }
    var chart = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Scatter of TVL against implied value, log scale, ' + DATA.rows.length + ' protocols' });
    for (var dx = Math.ceil(x0); dx <= Math.floor(x1); dx++) {
      chart.appendChild(svg('line', { x1: px(dx), y1: top, x2: px(dx), y2: H - bottom, class: 'grid' }));
      var tx = svg('text', { x: px(dx), y: H - 10, class: 'tick', 'text-anchor': 'middle' });
      tx.textContent = fmtUsd(Math.pow(10, dx));
      chart.appendChild(tx);
    }
    for (var dy = Math.ceil(y0); dy <= Math.floor(y1); dy++) {
      chart.appendChild(svg('line', { x1: left, y1: py(dy), x2: W - right, y2: py(dy), class: 'grid' }));
      var ty = svg('text', { x: left - 6, y: py(dy) + 4, class: 'tick', 'text-anchor': 'end' });
      ty.textContent = fmtUsd(Math.pow(10, dy));
      chart.appendChild(ty);
    }
    DATA.rows.slice().sort(function (a, b) { return (a.in_watchlist ? 1 : 0) - (b.in_watchlist ? 1 : 0); }).forEach(function (r) {
      chart.appendChild(svg('circle', {
        cx: px(log10(r.tvl_usd)), cy: py(log10(r.implied_value_usd)),
        r: r.in_watchlist ? 3.6 : 2.8, class: r.in_watchlist ? 'p-watch' : 'p-early'
      }));
    });
    return chart;
  }

  function charts() {
    return el('div', { class: 'charts' },
      el('figure', { class: 'chart' },
        el('figcaption', null, el('b', { text: 'Implied value distribution' }), el('span', { class: 'sub', text: 'log scale, ' + DATA.rows.length + ' protocols' })),
        histogram(),
        el('div', { class: 'legend' },
          el('span', { class: 'key watch', text: 'watchlist' }),
          el('span', { class: 'key early', text: 'early radar' })
        )
      ),
      el('figure', { class: 'chart' },
        el('figcaption', null, el('b', { text: 'TVL against implied value' }), el('span', { class: 'sub', text: 'each dot is a protocol, log-log' })),
        scatter()
      )
    );
  }

  // ---------- tiny DOM helper ----------
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // ---------- hash state ----------
  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    ['q', 'category', 'chain', 'quick'].forEach(function (k) { if (params.get(k)) state[k] = params.get(k); });
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.quick !== 'all') params.set('quick', state.quick);
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  // ---------- the board's rows, filtered and sorted ----------
  function passing(r) {
    if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
    if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
    if (state.quick === 'watchlist' && !r.in_watchlist) return false;
    if (state.quick === 'early' && r.in_watchlist) return false;
    if (state.quick === 'growth' && !(r.change_7d !== null && r.change_7d >= 10)) return false;
    if (state.quick === 'age' && !(r.age_days !== null && r.age_days >= 365)) return false;
    if (state.quick === 'tvl' && !(r.tvl_usd >= 1e9)) return false;
    var q = state.q.trim().toLowerCase();
    if (!q) return true;
    return [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
  }
  function rows() { return DATA.rows.filter(passing); }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'peer') { av = a.peer_multiple; bv = b.peer_multiple; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  // ---------- header ----------
  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function totalImplied() {
    return DATA.rows.reduce(function (sum, r) { return sum + r.implied_value_usd; }, 0);
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: 'The tokenless protocols worth watching, ranked' }),
        el('p', { text: 'A radar over DefiLlama\u2019s protocol index: every protocol with no token on record, ranked by what its launch would be worth. The watchlist (' + DATA.watchlist_size + ' protocols at $' + Math.round(DATA.floor_usd / 1e6) + 'M TVL and up) is the floor, never the ceiling \u2014 ' + DATA.early_size + ' smaller pre-token protocols ride along. Implied value is a model, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early below floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live tokens set aside' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }

  // ---------- controls ----------
  function option(value, label, selected) {
    return el('option', { value: value, text: label, selected: selected ? 'selected' : null });
  }
  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (all, r) { return all.concat(r.chains || []); }, []))).sort();

    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });

    var cat = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      option('all', 'All categories', state.category === 'all'),
      categories.map(function (c) { return option(c, c, c === state.category); })
    );
    cat.addEventListener('change', function () { state.category = cat.value; writeHash(); render(); });

    var chain = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      option('all', 'All chains', state.chain === 'all'),
      chains.map(function (c) { return option(c, c, c === state.chain); })
    );
    chain.addEventListener('change', function () { state.chain = chain.value; writeHash(); render(); });

    var quick = [
      ['all', 'All'], ['watchlist', 'Watchlist'], ['early', 'Early radar'],
      ['growth', '7d +10%'], ['age', 'Tokenless 1y+'], ['tvl', 'TVL $1B+']
    ];
    var chips = el('div', { class: 'chips' }, quick.map(function (pair) {
      return el('button', {
        type: 'button', class: 'chip', 'aria-pressed': state.quick === pair[0] ? 'true' : 'false', text: pair[1],
        onclick: function () { state.quick = pair[0]; writeHash(); render(); }
      });
    }));

    var pre = el('button', { type: 'button', class: 'chip', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
    var live = el('button', { type: 'button', class: 'chip', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; writeHash(); render(); } });

    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), cat),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chain),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Quick filters' }), chips),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'chips' }, pre, live)),
      el('span', { class: 'count', 'aria-live': 'polite', text: state.tab === 'pre-token' ? rows().length + ' of ' + DATA.rows.length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  // ---------- table ----------
  function sortHeader(key, label, numeric) {
    return el('th', {
      scope: 'col', class: numeric ? 'num' : null,
      'aria-sort': state.sort === key ? (state.dir < 0 ? 'descending' : 'ascending') : 'none'
    },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = numeric ? -1 : 1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' \u25BC' : ' \u25B2' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.quick = 'all'; writeHash(); render(); } })
      ));
    }
    var max = list.reduce(function (m, r) { return Math.max(m, r.implied_value_usd); }, 1);
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      tbody.appendChild(el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', null, el('span', { class: 'rank', text: String(r.rank) })),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' \u00B7 ' + (r.chains && r.chains.length ? r.chains.slice(0, 3).join(', ') : 'unnamed chain') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: fmtMult(r.peer_multiple) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'tag ' + (r.in_watchlist ? 'watch' : 'early'), text: r.in_watchlist ? 'watchlist' : 'early' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for the model behind it and its farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank', true),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL', true),
            sortHeader('growth', '7d', true),
            sortHeader('age', 'Tokenless', true),
            sortHeader('peer', 'Peer x', true),
            sortHeader('implied', 'Implied value', true),
            el('th', { scope: 'col', text: 'Source' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', { tabindex: '0' },
        el('td', null, el('span', { class: 'tag early', text: 'trades' })),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' \u00B7 ' + (r.chains && r.chains.length ? r.chains.slice(0, 3).join(', ') : 'unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'tag', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', class: 'num', text: 'TVL' }), el('th', { scope: 'col', class: 'num', text: '7d' }), el('th', { scope: 'col', class: 'num', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  // ---------- model panel ----------
  function modelPanel() {
    var m = DATA.model;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'peer      = median(mcap_usd / tvl_usd) over the same category\u2019s trading protocols\n' +
        'base      = tvl_usd \u00D7 clamp(peer, ' + m.peer_min + ', ' + m.peer_max + ')\n' +
        'growth    = 1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 \u00D7 ' + m.growth_weight + '\n' +
        'maturity  = ' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' \u00D7 ' + m.maturity_range + '\n' +
        'implied   = round(base \u00D7 growth \u00D7 maturity)'
      ),
      el('p', { class: 'sub', text: 'TVL, market cap and seven-day growth come from the snapshot. The peer multiple is what protocols in the same category already trade at, so a lending protocol is valued like lending protocols. Age is the time since the protocol was first listed \u2014 the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days. Categories with fewer than ' + m.min_peers + ' trading peers fall back to the median over every trading protocol (' + fmtMult(DATA.peer_global.multiple) + ' across ' + DATA.peer_global.peers + ' protocols).' }),
      el('div', { class: 'peers' }, DATA.peer_categories.slice(0, 24).map(function (p) {
        return el('div', { class: 'peer' }, el('span', { text: p.category }), el('b', { text: fmtMult(p.multiple) + ' \u00B7 ' + p.peers + ' peers' }));
      })),
      charts()
    );
  }

  // ---------- detail dialog ----------
  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';

    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'sub', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') }),
        el('span', { class: 'tag ' + (row.in_watchlist ? 'watch' : 'early'), text: row.in_watchlist ? 'on the watchlist' : 'early radar, below the floor' })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));

    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'The model behind this row' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Peer multiple' }), el('b', { text: fmtMult(row.peer_multiple) })),
        el('div', null, el('span', { text: '7d growth' }), el('b', { text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Growth x' }), el('b', { text: fmtMult(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Tokenless age' }), el('b', { text: fmtDays(row.age_days) })),
        el('div', null, el('span', { text: 'Maturity x' }), el('b', { text: fmtMult(row.maturity_multiplier) })),
        el('div', { class: 'total' }, el('span', { text: 'Implied value' }), el('b', { text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Listed ' + (row.listed_at || 'unknown') + '. Model ' + DATA.model_version + ': the same function scores every protocol, and board.json carries this exact number. This is an estimate, not a price.' })
    ));

    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan before the token' }),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s) {
        var costAt = s.indexOf(' Cost: ');
        var timeAt = s.indexOf(' Time: ', costAt);
        var action = costAt >= 0 ? s.slice(0, costAt) : s;
        var cost = costAt >= 0 ? s.slice(costAt + 7, timeAt >= 0 ? timeAt : s.length).replace(/\.$/, '') : '';
        var time = timeAt >= 0 ? s.slice(timeAt + 7).replace(/\.$/, '') : '';
        return el('li', null,
          el('b', { text: action }),
          el('span', { class: 'cost', text: (cost ? 'Cost: ' + cost + '. ' : '') + (time ? 'Time: ' + time + '.' : '') })
        );
      }))
    ));

    dialog.appendChild(el('div', { class: 'detail-foot', text: 'Snapshot ' + DATA.as_of + ' \u00B7 ' + DATA.source }));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  // ---------- render ----------
  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
    if (e.key === '/' && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) {
      var search = document.getElementById('q');
      if (search) { e.preventDefault(); search.focus(); }
    }
  });
})();
