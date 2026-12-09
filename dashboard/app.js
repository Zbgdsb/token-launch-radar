// Token Radar (radar-2) — the dashboard.
//
// Renders the board from window.RADAR (data.js beside the page, written by
// main.ts from the same board.json). No fetch, no network, no framework.
// State lives in the URL hash so a view is a link: the board, a protocol's
// detail view and a filtered view are #detail=<slug> and the filter params.
//
//   #q=<text> &category=<name> &chain=<name> &watchlist=1 &sort=<key>
//   #detail=<slug> opens one protocol's detail view.

(function () {
  'use strict';

  var DATA = window.RADAR || null;
  var app = document.getElementById('app');
  var meta = document.getElementById('meta');

  function money(n) {
    if (n === null || n === undefined) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + String(n);
  }

  function moneyFull(n) {
    if (n === null || n === undefined) return '—';
    return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function pct(v) {
    if (v === null || v === undefined) return '—';
    return (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k === 'onclick') node.addEventListener('click', attrs[k]);
        else node.setAttribute(k, attrs[k]);
      }
    }
    (children || []).forEach(function (c) { if (c) node.appendChild(c); });
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    var params = new URLSearchParams(hash);
    return {
      q: params.get('q') || '',
      category: params.get('category') || 'all',
      chain: params.get('chain') || 'all',
      watchlist: params.get('watchlist') === '1',
      sort: params.get('sort') || 'rank',
      detail: params.get('detail') || '',
    };
  }

  function writeHash(state) {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.watchlist) params.set('watchlist', '1');
    if (state.sort !== 'rank') params.set('sort', state.sort);
    if (state.detail) params.set('detail', state.detail);
    var next = params.toString();
    var url = next ? '#' + next : window.location.pathname + window.location.search;
    window.history.replaceState(null, '', url);
  }

  var SORTS = {
    rank: function (a, b) { return a.rank - b.rank; },
    implied: function (a, b) { return b.implied_value_usd - a.implied_value_usd; },
    tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
    growth: function (a, b) { return (b.change_7d || 0) - (a.change_7d || 0); },
    age: function (a, b) { return (b.age_days || 0) - (a.age_days || 0); },
    name: function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; },
  };

  function isWatchlist(row) {
    return DATA.watchlistSlugs.has(row.slug);
  }

  function applyFilters(state) {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.watchlist && !isWatchlist(r)) return false;
      if (state.category !== 'all' && (r.category || 'Uncategorised') !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) === -1) return false;
      if (q && r.name.toLowerCase().indexOf(q) === -1 && r.slug.toLowerCase().indexOf(q) === -1) return false;
      return true;
    }).sort(SORTS[state.sort] || SORTS.rank);
  }

  function openDetail(slug) {
    var row = null;
    for (var i = 0; i < DATA.rows.length; i++) {
      if (DATA.rows[i].slug === slug) { row = DATA.rows[i]; break; }
    }
    var old = document.getElementById('detail');
    if (old) old.remove();
    if (!row) return;
    var base = row.tvl_usd * DATA.model.base_multiple;
    var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
    var body = el('div', { class: 'detail-body' });
    body.appendChild(el('h2', { id: 'detail-title', text: row.name }));
    body.appendChild(el('p', {
      class: 'sub',
      text: 'Rank ' + row.rank + ' · ' + (row.category || 'Uncategorised') + ' · ' +
        (row.chains.length ? row.chains.join(', ') : 'no chain listed') +
        (isWatchlist(row) ? ' · on the watchlist' : ' · found below the watchlist floor'),
    }));
    var facts = el('dl', { class: 'kv' });
    var add = function (k, v) {
      facts.appendChild(el('dt', { text: k }));
      facts.appendChild(el('dd', { text: v }));
    };
    add('Implied value', moneyFull(row.implied_value_usd));
    add('TVL', moneyFull(row.tvl_usd));
    add('7-day TVL change', pct(row.change_7d));
    add('Tracked since', row.listed_at || 'not reported');
    add('Age without a token', row.age_days === null ? 'not reported' : row.age_days + ' days');
    add('Token', 'records no token');
    body.appendChild(el('h3', { text: 'How the value is built' }));
    body.appendChild(facts);
    var formula = el('p', { class: 'formula', text:
      'TVL ' + moneyFull(row.tvl_usd) + ' × ' + DATA.model.base_multiple + '  =  ' + moneyFull(base) + '\n' +
      '× growth ' + row.growth_multiplier.toFixed(2) + '  × maturity ' + row.maturity_multiplier.toFixed(2) +
      '  × breadth ' + row.breadth_multiplier.toFixed(2) + '  =  ' + moneyFull(row.implied_value_usd) });
    body.appendChild(formula);
    body.appendChild(el('p', {
      text: 'Growth is the 7-day TVL change, clamped to ' + DATA.model.growth_floor + '% … ' +
        DATA.model.growth_cap + '%. Maturity rises with the days the protocol has run without a token, ' +
        'from ' + DATA.model.maturity_floor + ' to 1.00 over ' + DATA.model.maturity_days + ' days. ' +
        'Breadth adds ' + DATA.model.breadth_per_chain + ' per extra chain, up to ' +
        DATA.model.breadth_max_extra_chains + ' extra chains.',
    }));
    body.appendChild(el('h3', { text: 'How to farm it' }));
    var ol = el('ol', { class: 'steps' });
    row.farm_steps.forEach(function (s) { ol.appendChild(el('li', { text: s })); });
    body.appendChild(ol);
    body.appendChild(el('p', {
      text: 'An implied value is this radar\u2019s own claim, never the protocol\u2019s and never ' +
        'a promise a token is coming. Never pay anyone to claim an airdrop.',
    }));
    var row2 = el('div', { class: 'close-row' });
    row2.appendChild(el('button', {
      class: 'button primary', type: 'button', text: 'Close',
      onclick: function () { dialog.close(); },
    }));
    body.appendChild(row2);
    dialog.appendChild(body);
    dialog.addEventListener('close', function () {
      var s = readHash();
      s.detail = '';
      writeHash(s);
      dialog.remove();
    });
    document.body.appendChild(dialog);
    dialog.showModal();
  }

  function render() {
    var state = readHash();
    app.setAttribute('aria-busy', 'false');
    app.innerHTML = '';
    var total = DATA.rows.reduce(function (n, r) { return n + r.implied_value_usd; }, 0);
    var top = DATA.rows[0];

    var stats = el('section', { class: 'panel' });
    stats.appendChild(el('h2', { text: 'The board at a glance' }));
    var grid = el('div', { class: 'stats' });
    var stat = function (value, label) {
      var d = el('div', { class: 'stat' });
      d.appendChild(el('b', { text: value }));
      d.appendChild(el('span', { text: label }));
      grid.appendChild(d);
    };
    stat(String(DATA.board_size), 'protocols ranked');
    stat(String(DATA.watchlist_size), 'on the watchlist');
    stat(String(DATA.early_size), 'found below the floor');
    stat(money(total), 'combined implied value');
    stat(top ? top.name : '—', 'rank 1');
    stats.appendChild(grid);
    stats.appendChild(el('p', {
      text: 'The watchlist is the floor, never the ceiling: every protocol on it is ranked, ' +
        'and the board adds every other pre-token protocol below the $50,000,000 floor the ' +
        'snapshot drew. Live-token protocols are listed apart, at the market\u2019s own values.',
    }));
    app.appendChild(stats);

    var panel = el('section', { class: 'panel' });
    panel.appendChild(el('h2', { text: 'Ranked board' }));
    var controls = el('div', { class: 'controls' });
    var qField = el('label', { class: 'field', text: 'Search' });
    var qInput = el('input', { type: 'search', value: state.q, placeholder: 'Name or slug…', 'aria-label': 'Search by name or slug' });
    qInput.addEventListener('input', function () {
      var s = readHash();
      s.q = qInput.value;
      writeHash(s);
      render();
    });
    qField.appendChild(qInput);
    controls.appendChild(qField);

    var categories = [];
    DATA.rows.forEach(function (r) {
      var c = r.category || 'Uncategorised';
      if (categories.indexOf(c) === -1) categories.push(c);
    });
    categories.sort();
    var catField = el('label', { class: 'field', text: 'Category' });
    var catSel = el('select', { 'aria-label': 'Filter by category' });
    catSel.appendChild(el('option', { value: 'all', text: 'All categories' }));
    categories.forEach(function (c) {
      var o = el('option', { value: c, text: c + ' (' + DATA.rows.filter(function (r) { return (r.category || 'Uncategorised') === c; }).length + ')' });
      if (c === state.category) o.selected = true;
      catSel.appendChild(o);
    });
    catSel.addEventListener('change', function () {
      var s = readHash();
      s.category = catSel.value;
      writeHash(s);
      render();
    });
    catField.appendChild(catSel);
    controls.appendChild(catField);

    var chains = [];
    DATA.rows.forEach(function (r) {
      r.chains.forEach(function (ch) { if (chains.indexOf(ch) === -1) chains.push(ch); });
    });
    chains.sort();
    var chainField = el('label', { class: 'field', text: 'Chain' });
    var chainSel = el('select', { 'aria-label': 'Filter by chain' });
    chainSel.appendChild(el('option', { value: 'all', text: 'All chains' }));
    chains.forEach(function (ch) {
      var o = el('option', { value: ch, text: ch });
      if (ch === state.chain) o.selected = true;
      chainSel.appendChild(o);
    });
    chainSel.addEventListener('change', function () {
      var s = readHash();
      s.chain = chainSel.value;
      writeHash(s);
      render();
    });
    chainField.appendChild(chainSel);
    controls.appendChild(chainField);

    var check = el('label', { class: 'check' });
    var wlBox = el('input', { type: 'checkbox' });
    wlBox.checked = state.watchlist;
    wlBox.addEventListener('change', function () {
      var s = readHash();
      s.watchlist = wlBox.checked;
      writeHash(s);
      render();
    });
    check.appendChild(wlBox);
    check.appendChild(document.createTextNode('Watchlist only'));
    controls.appendChild(check);

    var rows = applyFilters(state);
    controls.appendChild(el('span', { class: 'count', text: rows.length + ' of ' + DATA.rows.length + ' rows' }));
    panel.appendChild(controls);

    if (rows.length === 0) {
      var empty = el('p', { class: 'empty', text: 'No protocol matches that filter.' });
      panel.appendChild(empty);
      panel.appendChild(el('button', {
        class: 'button primary', type: 'button', text: 'Clear filters',
        onclick: function () { writeHash({ q: '', category: 'all', chain: 'all', watchlist: false, sort: 'rank', detail: '' }); render(); },
      }));
    } else {
      var table = el('table');
      var head = el('thead');
      var hr = el('tr');
      var sortBtn = function (key, label) {
        var b = el('button', {
          type: 'button',
          text: label + (state.sort === key ? ' ↓' : ''),
          onclick: function () {
            var s = readHash();
            s.sort = key;
            writeHash(s);
            render();
          },
        });
        var th = el('th', { class: 'num', scope: 'col' });
        th.appendChild(b);
        return th;
      };
      hr.appendChild(el('th', { scope: 'col', text: '#' }));
      hr.appendChild(el('th', { scope: 'col', text: 'Protocol' }));
      hr.appendChild(el('th', { scope: 'col', text: 'Category' }));
      hr.appendChild(el('th', { scope: 'col', text: 'Chains' }));
      hr.appendChild(sortBtn('tvl', 'TVL'));
      hr.appendChild(sortBtn('growth', '7d'));
      hr.appendChild(sortBtn('age', 'Age'));
      hr.appendChild(sortBtn('implied', 'Implied value'));
      head.appendChild(hr);
      table.appendChild(head);
      var body = el('tbody');
      rows.forEach(function (r) {
        var tr = el('tr');
        tr.addEventListener('click', function () {
          var s = readHash();
          s.detail = r.slug;
          writeHash(s);
          openDetail(r.slug);
        });
        tr.appendChild(el('td', { class: 'rank', text: String(r.rank) }));
        var nameTd = el('td');
        nameTd.appendChild(el('strong', {}, [document.createTextNode(r.name)]));
        var sub = el('span', { class: 'sub', text: r.slug });
        nameTd.appendChild(sub);
        if (isWatchlist(r)) nameTd.appendChild(el('span', { class: 'badge', text: 'Watchlist' }));
        else nameTd.appendChild(el('span', { class: 'badge early', text: 'Early' }));
        tr.appendChild(nameTd);
        tr.appendChild(el('td', { text: r.category || '—' }));
        tr.appendChild(el('td', { text: r.chains.length ? r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') : '—' }));
        tr.appendChild(el('td', { class: 'num', text: money(r.tvl_usd) }));
        var chg = el('td', { class: 'num ' + ((r.change_7d || 0) >= 0 ? 'pos' : 'neg'), text: pct(r.change_7d) });
        tr.appendChild(chg);
        tr.appendChild(el('td', { class: 'num', text: r.age_days === null ? '—' : r.age_days + 'd' }));
        tr.appendChild(el('td', { class: 'num value', text: money(r.implied_value_usd) }));
        body.appendChild(tr);
      });
      table.appendChild(body);
      panel.appendChild(table);
      panel.appendChild(el('p', { text: 'Click a row for the protocol\u2019s detail view: its model breakdown and its farm plan.' }));
    }
    app.appendChild(panel);

    var live = el('section', { class: 'panel' });
    live.appendChild(el('h2', { text: 'Live tokens, kept apart' }));
    live.appendChild(el('p', {
      text: 'These protocols already trade. They are not ranked here: the board shows the market\u2019s ' +
        'own values for them, never a model\u2019s. The top ' + DATA.live.length + ' by market cap:',
    }));
    var liveTable = el('table');
    var liveHead = el('thead');
    var liveHr = el('tr');
    liveHr.appendChild(el('th', { scope: 'col', text: 'Protocol' }));
    liveHr.appendChild(el('th', { scope: 'col', text: 'Category' }));
    liveHr.appendChild(el('th', { class: 'num', scope: 'col', text: 'TVL' }));
    liveHr.appendChild(el('th', { class: 'num', scope: 'col', text: 'Market cap' }));
    liveHr.appendChild(el('th', { class: 'num', scope: 'col', text: '7d' }));
    liveHead.appendChild(liveHr);
    liveTable.appendChild(liveHead);
    var liveBody = el('tbody');
    DATA.live.forEach(function (r) {
      var tr = el('tr');
      tr.appendChild(el('td', { text: r.name }));
      tr.appendChild(el('td', { text: r.category || '—' }));
      tr.appendChild(el('td', { class: 'num', text: money(r.tvl_usd) }));
      tr.appendChild(el('td', { class: 'num', text: money(r.mcap_usd) }));
      tr.appendChild(el('td', { class: 'num ' + ((r.change_7d || 0) >= 0 ? 'pos' : 'neg'), text: pct(r.change_7d) }));
      liveBody.appendChild(tr);
    });
    liveTable.appendChild(liveBody);
    live.appendChild(liveTable);
    app.appendChild(live);

    var method = el('section', { class: 'panel method' });
    method.appendChild(el('h2', { text: 'How the radar works' }));
    method.appendChild(el('p', {
      html: 'Model <strong>radar-2</strong>. The implied value of a protocol is its TVL times ' +
        '<code>0.22</code>, times a growth multiplier from its 7-day TVL change (clamped to ' +
        '<code>-50% … +150%</code>, weight <code>0.6</code>), times a maturity multiplier that rises ' +
        'from <code>0.60</code> to <code>1.00</code> over <code>1095</code> days without a token ' +
        '(unknown listing date counts as <code>365</code> days), times a breadth multiplier of ' +
        '<code>+0.03</code> per extra chain, up to five extra chains.',
    }));
    method.appendChild(el('p', { class: 'formula', text:
      'implied = TVL × 0.22 × (1 + clamp(change_7d, -50, 150) / 100 × 0.6)\n' +
      '        × (0.60 + 0.40 × min(age_days, 1095) / 1095)\n' +
      '        × (1 + 0.03 × min(chains - 1, 5))' }));
    method.appendChild(el('p', {
      text: 'The snapshot is the sealed DefiLlama record as of ' + esc(DATA.as_of) + ': ' +
        DATA.rows.length + ' pre-token protocols ranked, ' + DATA.watchlist_size + ' of them on the ' +
        'watchlist, which names every protocol at or above $50,000,000 of TVL that records no token ' +
        'and is not a wrapped, staked or bridged product of one that trades. The board is the entry\u2019s ' +
        'own claim: it does not predict whether or when a token is issued.',
    }));
    method.appendChild(el('p', {
      text: 'Every farm plan is generated from the protocol\u2019s own record — its category, its chains, ' +
        'its TVL and its age — with a cost and a time on each step. Nothing here is a hand-kept list ' +
        'of names: run the program on a new snapshot and the board is rebuilt from that snapshot\u2019s figures.',
    }));
    app.appendChild(method);

    if (state.detail) openDetail(state.detail);
  }

  if (!DATA || !DATA.rows) {
    app.setAttribute('aria-busy', 'false');
    app.appendChild(el('p', { class: 'empty', text: 'No radar data found beside this page (data.js is missing or empty).' }));
  } else {
    DATA.watchlistSlugs = new Set(DATA.watchlist || []);
    if (meta) {
      meta.textContent = 'Snapshot ' + DATA.as_of + ' · ' + DATA.board_size + ' protocols ranked · ' +
        DATA.watchlist_size + ' on the watchlist · model ' + DATA.model_version +
        ' · source: ' + DATA.source;
    }
    window.addEventListener('hashchange', render);
    render();
  }
})();
