(function () {
  'use strict';

  var widget = document.querySelector('[data-search-widget]');
  if (!widget) return;

  var form = widget.querySelector('[data-search-form]');
  var input = widget.querySelector('[data-search-input]');
  var clearBtn = widget.querySelector('[data-search-clear]');
  var panel = widget.querySelector('[data-search-panel]');
  var recBlock = widget.querySelector('[data-rec-block]');
  var recChips = widget.querySelector('[data-rec-chips]');
  var resultsBlock = widget.querySelector('[data-results-block]');
  var relatedBlock = widget.querySelector('[data-related-block]');
  var relatedChips = widget.querySelector('[data-related-chips]');
  var resultCount = widget.querySelector('[data-result-count]');
  var resultList = widget.querySelector('[data-search-results]');
  var emptyBlock = widget.querySelector('[data-empty-block]');
  var emptyQ = widget.querySelector('[data-empty-q]');
  var emptyChips = widget.querySelector('[data-empty-chips]');

  var RECOMMENDED = ['육아휴직', '연말정산', '부가세', '계산기', '인터넷', '정책자금', '근로계약서', '실비'];
  var FALLBACK = ['육아휴직', '연말정산', '부가세', '인터넷', '계산기', '정책자금'];
  var SUGGEST_STOP = ['인쇄', 'pdf', '워드', '엑셀', 'word', 'excel', '다운로드', '양식'];
  var CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'.split('');

  var items = [];
  var results = [];

  function normalize(value) {
    return String(value || '')
      .toLowerCase()
      .normalize('NFC')
      .replace(/[\s\u00a0]+/g, '')
      .replace(/[·•‐‑‒–—―\-_.,\/\\()\[\]{}'"“”‘’`~!?%:;<>|]/g, '');
  }

  function toChosung(value) {
    var s = String(value || '').toLowerCase();
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      var code = s.charCodeAt(i);
      if (code >= 0xac00 && code <= 0xd7a3) {
        out += CHO[Math.floor((code - 0xac00) / 588)];
      } else if (/[a-z0-9ㄱ-ㅎ]/.test(ch)) {
        out += ch;
      }
    }
    return out;
  }

  function prepare(item) {
    var keywords = Array.isArray(item.keywords) ? item.keywords : [];
    var tags = Array.isArray(item.tags) ? item.tags : [];
    var normKeywords = keywords.map(normalize).filter(Boolean);
    var normTags = tags.map(normalize).filter(Boolean);
    var title = item.title || '';
    var summary = item.summary || '';
    var category = item.category || '';
    return {
      item: item,
      n: {
        title: normalize(title),
        summary: normalize(summary),
        category: normalize(category),
        keywords: normKeywords,
        keywordsJoined: normKeywords.join('|'),
        tags: normTags,
        tagsJoined: normTags.join('|')
      },
      c: {
        title: toChosung(title),
        summary: toChosung(summary),
        category: toChosung(category),
        keywords: toChosung(keywords.join(' ')),
        tags: toChosung(tags.join(' '))
      }
    };
  }

  function matchToken(entry, token, isChosung) {
    var score = 0;
    if (isChosung) {
      if (entry.c.title.indexOf(token) !== -1) score += 12;
      if (entry.c.keywords.indexOf(token) !== -1) score += 7;
      if (entry.c.tags.indexOf(token) !== -1) score += 4;
      if (entry.c.category.indexOf(token) !== -1) score += 3;
      if (entry.c.summary.indexOf(token) !== -1) score += 2;
      return score;
    }
    var n = entry.n;
    if (n.title.indexOf(token) !== -1) score += 12;
    if (n.keywords.indexOf(token) !== -1) score += 10;
    else if (n.keywordsJoined.indexOf(token) !== -1) score += 6;
    if (n.tags.indexOf(token) !== -1) score += 5;
    else if (n.tagsJoined.indexOf(token) !== -1) score += 3;
    if (n.category.indexOf(token) !== -1) score += 3;
    if (n.summary.indexOf(token) !== -1) score += 2;
    return score;
  }

  function parseTokens(query) {
    var tokens = String(query || '').trim().split(/\s+/).filter(Boolean);
    var out = [];
    for (var i = 0; i < tokens.length; i++) {
      var t = normalize(tokens[i]);
      if (!t) continue;
      out.push({ t: t, cho: /^[ㄱ-ㅎ]+$/.test(t) });
    }
    return out;
  }

  function search(query) {
    var tokens = parseTokens(query);
    if (!tokens.length) return [];
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var entry = items[i];
      var total = 0;
      var ok = true;
      for (var j = 0; j < tokens.length; j++) {
        var s = matchToken(entry, tokens[j].t, tokens[j].cho);
        if (s <= 0) { ok = false; break; }
        total += s;
      }
      if (ok) out.push({ entry: entry, score: total });
    }
    out.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.entry.item.title.length - b.entry.item.title.length;
    });
    return out;
  }

  function buildSuggestions(matches, query) {
    var qNorm = normalize(query);
    var tokensNorm = parseTokens(query).map(function (x) { return x.t; });
    var scores = {};
    var labels = {};

    function add(term, weight) {
      var display = String(term || '').replace(/\s+/g, ' ').trim();
      if (!display) return;
      var n = normalize(display);
      if (!n || n === qNorm) return;
      if (tokensNorm.indexOf(n) !== -1) return;
      if (SUGGEST_STOP.indexOf(n) !== -1) return;
      if (display.length < 2 || display.length > 20) return;
      if (/^[\d.,%]+$/.test(display)) return;
      if (!labels[n]) labels[n] = display;
      scores[n] = (scores[n] || 0) + weight;
    }

    matches.forEach(function (m, idx) {
      var item = m.entry.item;
      var base = 1 + m.score / 24 + (idx === 0 ? 0.8 : 0);
      (item.keywords || []).forEach(function (k) {
        var nk = normalize(k);
        var boost = (qNorm && nk.indexOf(qNorm) !== -1) ? 3.2 : 0;
        add(k, base + boost);
      });
      // 같은 카테고리(섹션) 라벨도 연관검색어 후보로 더한다 (계산기 섹션 제외).
      if (item.section && item.section !== '계산기') {
        add(item.section, base * 0.5);
      }
    });

    var list = Object.keys(scores).map(function (n) {
      return { n: n, label: labels[n], score: scores[n] };
    });
    list.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.label.length - b.label.length;
    });

    var out = [];
    var used = {};
    for (var i = 0; i < list.length && out.length < 6; i++) {
      var c = list[i];
      if (used[c.n]) continue;
      if (!search(c.label).length) continue;
      used[c.n] = true;
      out.push(c.label);
    }
    return out;
  }

  function showBlock(el, on) {
    if (el) el.hidden = !on;
  }

  function renderChips(container, terms) {
    if (!container) return;
    container.textContent = '';
    var frag = document.createDocumentFragment();
    terms.forEach(function (term) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-chip';
      btn.setAttribute('data-search-chip', '');
      btn.setAttribute('data-term', term);
      btn.textContent = term;
      frag.appendChild(btn);
    });
    container.appendChild(frag);
  }

  function renderResults() {
    if (!resultList) return;
    resultList.textContent = '';
    var frag = document.createDocumentFragment();
    results.forEach(function (m) {
      var item = m.entry.item;
      var li = document.createElement('li');
      li.className = 'search-result';

      var a = document.createElement('a');
      a.className = 'search-result-link';
      a.setAttribute('data-search-result-link', '');
      a.href = item.url;
      if (item.type === 'calculator') a.classList.add('is-calc');

      var meta = document.createElement('span');
      meta.className = 'search-result-meta';
      var cat = document.createElement('span');
      cat.className = 'search-result-cat';
      cat.textContent = item.type === 'calculator' ? (item.note || item.category) : (item.category || '');
      meta.appendChild(cat);
      if (item.type === 'calculator') {
        var badge = document.createElement('span');
        badge.className = 'search-result-type';
        badge.textContent = '계산기';
        meta.appendChild(badge);
      }

      var title = document.createElement('strong');
      title.className = 'search-result-title';
      title.textContent = item.title || '';

      var summary = document.createElement('span');
      summary.className = 'search-result-summary';
      summary.textContent = item.summary || '';

      a.appendChild(meta);
      a.appendChild(title);
      a.appendChild(summary);
      li.appendChild(a);
      frag.appendChild(li);
    });
    resultList.appendChild(frag);
    if (resultCount) resultCount.textContent = '검색 결과 ' + results.length + '건';
  }

  function update() {
    var q = input ? input.value.trim() : '';
    if (clearBtn) clearBtn.hidden = q.length === 0;

    if (!q) {
      results = [];
      showBlock(recBlock, true);
      showBlock(resultsBlock, false);
      showBlock(emptyBlock, false);
      renderChips(recChips, RECOMMENDED);
      return;
    }

    results = search(q);

    if (!results.length) {
      showBlock(recBlock, false);
      showBlock(resultsBlock, false);
      showBlock(emptyBlock, true);
      if (emptyQ) emptyQ.textContent = q;
      renderChips(emptyChips, FALLBACK);
      return;
    }

    showBlock(recBlock, false);
    showBlock(resultsBlock, true);
    showBlock(emptyBlock, false);
    renderResults();

    var suggestions = buildSuggestions(results, q);
    if (suggestions.length) {
      showBlock(relatedBlock, true);
      renderChips(relatedChips, suggestions);
    } else {
      showBlock(relatedBlock, false);
      renderChips(relatedChips, []);
    }
  }

  function openPanel() {
    if (!panel) return;
    panel.hidden = false;
    if (input) input.setAttribute('aria-expanded', 'true');
  }

  function closePanel() {
    if (!panel) return;
    panel.hidden = true;
    if (input) input.setAttribute('aria-expanded', 'false');
  }

  function panelIsOpen() {
    return panel && !panel.hidden;
  }

  function focusFirstResult() {
    if (!resultList) return;
    var first = resultList.querySelector('.search-result-link');
    if (first) first.focus();
  }

  function handleChipClick(event) {
    event.stopPropagation();
    var term = this.getAttribute('data-term') || this.textContent || '';
    if (!input) return;
    input.value = term;
    openPanel();
    update();
    input.focus();
    try { input.setSelectionRange(term.length, term.length); } catch (err) { /* noop */ }
  }

  function bindChipClick(container) {
    if (!container) return;
    container.addEventListener('click', function (event) {
      var target = event.target && event.target.closest ? event.target.closest('[data-search-chip]') : null;
      if (!target || !container.contains(target)) return;
      handleChipClick.call(target, event);
    });
  }

  function clearAll() {
    if (!input) return;
    input.value = '';
    openPanel();
    update();
    input.focus();
  }

  if (input) {
    input.addEventListener('input', function () {
      openPanel();
      update();
    });

    input.addEventListener('focus', function () {
      openPanel();
    });

    input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (results.length) focusFirstResult();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        if (panelIsOpen()) {
          closePanel();
        } else if (input.value) {
          clearAll();
        }
        return;
      }
      if (event.key === 'ArrowDown') {
        if (panelIsOpen() && results.length) {
          event.preventDefault();
          focusFirstResult();
        }
      }
    });
  }

  if (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (results.length) focusFirstResult();
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', function (event) {
      event.stopPropagation();
      clearAll();
    });
  }

  if (resultList) {
    resultList.addEventListener('keydown', function (event) {
      var links = Array.prototype.slice.call(resultList.querySelectorAll('.search-result-link'));
      var idx = links.indexOf(document.activeElement);
      if (idx === -1) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        (links[idx + 1] || links[0]).focus();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (idx === 0) input.focus();
        else links[idx - 1].focus();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        closePanel();
        input.focus();
      } else if (event.key === 'Home') {
        event.preventDefault();
        links[0].focus();
      } else if (event.key === 'End') {
        event.preventDefault();
        links[links.length - 1].focus();
      }
    });
  }

  bindChipClick(recChips);
  bindChipClick(relatedChips);
  bindChipClick(emptyChips);

  document.addEventListener('click', function (event) {
    if (widget.contains(event.target)) return;
    if (panelIsOpen()) closePanel();
  });

  function initFromUrl() {
    var q = '';
    try {
      q = new URLSearchParams(window.location.search).get('q') || '';
    } catch (err) {
      q = '';
    }
    q = q.trim();
    if (q && input) input.value = q;
    openPanel();
    update();
  }

  fetch('search-index.json')
    .then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then(function (data) {
      var list = Array.isArray(data) ? data : (data.items || []);
      items = list.map(prepare);
      initFromUrl();
    })
    .catch(function () {
      if (recChips) {
        recChips.textContent = '';
        var p = document.createElement('p');
        p.className = 'search-load-error';
        p.textContent = '검색 데이터를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.';
        recChips.appendChild(p);
      }
    });
})();
