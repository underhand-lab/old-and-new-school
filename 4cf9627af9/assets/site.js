// 수식: 빌더가 span/div.math에 담아 둔 TeX를 KaTeX로 그린다. KaTeX는 수식이 있는 페이지에서만 불러온다.
window.rsRenderMath = function () {
  if (!window.katex) return;
  document.querySelectorAll('.math').forEach(function (el) {
    // $$...$$는 문단 안에 붙어 있어도(div.math.inline) 따로 한 줄 수식으로 그린다.
    var display = el.tagName === 'DIV';
    try {
      window.katex.render(el.textContent.trim(), el, { displayMode: display, throwOnError: false, output: 'htmlAndMathml' });
      el.classList.add('rendered');
    } catch (e) { /* 그리지 못하면 TeX 원문을 그대로 둔다 */ }
  });
};

// Mermaid: 빌더가 pre.mermaid에 담아 둔 원문을 그린다. Mermaid는 그런 블록이 있는 페이지에서만 불러온다.
// 테마를 바꾸면 원문으로 되돌려 그 테마 색으로 다시 그린다.
window.rsRenderMermaid = function () {
  if (!window.mermaid) return;
  var root = document.documentElement;
  var dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  var nodes = Array.prototype.slice.call(document.querySelectorAll('pre.mermaid'));
  nodes.forEach(function (el) {
    if (el.dataset.src === undefined) el.dataset.src = el.textContent;
    else { el.removeAttribute('data-processed'); el.textContent = el.dataset.src; }
  });
  document.querySelectorAll('.mermaid-print').forEach(function (el) { el.remove(); });
  // 차트 계열 색: 색각 이상에서도 이웃한 계열이 구분되도록 고른 순서의 8색(어두운 테마는 같은 색상을 어두운 배경에 맞춘 값)
  var setTheme = function (dark) {
    var palette = dark
      ? '#338ced, #e76624, #00a888, #d28e05, #e24d8b, #0aac23, #9887ef, #eb6263'
      : '#257de0, #f47230, #00b894, #f2a600, #ee7fac, #008a17, #6a4ce2, #ec4647';
    window.mermaid.initialize({
      startOnLoad: false, theme: dark ? 'dark' : 'default', securityLevel: 'strict',
      themeVariables: { xyChart: { plotColorPalette: palette, backgroundColor: 'transparent' } },
    });
  };
  var turn = window.rsRenderMermaid.turn = (window.rsRenderMermaid.turn || 0) + 1;
  setTheme(dark);
  window.mermaid.run({ nodes: nodes }).catch(function () { /* 그리지 못한 블록은 원문을 그대로 둔다 */ }).then(function () {
    // 어두운 테마면 인쇄용으로 밝은 그림도 그려 둔다. 인쇄가 시작된 뒤에는 새로 그릴 틈이 없다.
    if (!dark || turn !== window.rsRenderMermaid.turn) return;
    setTheme(false);
    nodes.forEach(function (el, i) {
      if (!el.querySelector('svg')) return;
      window.mermaid.render('mermaid-print-' + turn + '-' + i, el.dataset.src).then(function (r) {
        if (turn !== window.rsRenderMermaid.turn) return;
        var copy = document.createElement('div');
        copy.className = 'mermaid-print';
        copy.setAttribute('aria-hidden', 'true');
        copy.innerHTML = r.svg;
        el.after(copy);
      }).catch(function () { /* 없으면 화면의 그림을 찍는다 */ });
    });
  });
};

// js run: 빌더가 div.js-run의 data-code에 담아 둔 코드를 모듈로 실행한다. 테마를 바꾸면 다시 실행한다.
// 코드 안에서 쓸 수 있는 것: el(결과 칸), display(값), csv(경로), json(경로), text(경로), load(이름), theme({dark, palette, fg, soft, bg, line}).
// load(이름)은 같은 문서의 python run 블록이 export(이름, 값)으로 내보낸 데이터다.
// 대체 그림(.run-fallback)은 처음부터 보이고, 실행이 끝나 ready가 붙으면 CSS가 숨긴다. 실패하면 그대로 남는다.
// import 문은 모듈 맨 위로 옮기고 나머지는 async 함수 안에서 실행하므로 await를 바로 쓸 수 있다.
window.rsJsRun = (function () {
  var modules = new Map();
  var IMPORT = /^[ \t]*import\s+(?:[\s\S]*?\sfrom\s*)?['"][^'"]+['"][ \t]*;?[ \t]*$/gm;

  function currentTheme() {
    var root = document.documentElement;
    var dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    var css = getComputedStyle(document.body);
    var v = function (name) { return css.getPropertyValue(name).trim(); };
    return {
      dark: dark,
      palette: dark
        ? ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263']
        : ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
      fg: v('--fg'), soft: v('--fg-soft'), bg: v('--bg'), line: v('--line'), accent: v('--accent'),
    };
  }

  function parseCsv(text) {
    var rows = [], row = [], cell = '', quoted = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') quoted = false;
        else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    var head = rows.shift() || [];
    return rows.filter(function (r) { return r.length > 1 || r[0] !== ''; }).map(function (r) {
      var o = {};
      head.forEach(function (h, k) {
        var s = r[k] === undefined ? '' : r[k];
        o[h] = s !== '' && !isNaN(s) ? Number(s) : s;
      });
      return o;
    });
  }

  function table(rows) {
    var cols = Object.keys(rows[0] || {});
    var t = document.createElement('table');
    t.innerHTML = '<thead><tr>' + cols.map(function (c) { return '<th></th>'; }).join('') + '</tr></thead><tbody></tbody>';
    cols.forEach(function (c, i) { t.tHead.rows[0].cells[i].textContent = c; });
    rows.forEach(function (r) {
      var tr = t.tBodies[0].insertRow();
      cols.forEach(function (c) { tr.insertCell().textContent = r[c] === undefined ? '' : r[c]; });
    });
    return t;
  }

  function helpers(box, out) {
    var base = new URL(box.dataset.base || './', location.href);
    var get = function (path) {
      return fetch(new URL(path, base)).then(function (r) {
        if (!r.ok) throw new Error(path + '을(를) 읽지 못했습니다(' + r.status + ')');
        return r;
      });
    };
    return {
      el: out,
      theme: currentTheme(),
      display: function () {
        Array.prototype.forEach.call(arguments, function (v) {
          if (v instanceof Node) out.appendChild(v);
          else if (Array.isArray(v) && v.length && typeof v[0] === 'object') out.appendChild(table(v));
          else {
            var p = document.createElement(typeof v === 'string' ? 'p' : 'pre');
            p.textContent = typeof v === 'string' ? v : JSON.stringify(v, null, 2);
            out.appendChild(p);
          }
        });
      },
      text: function (path) { return get(path).then(function (r) { return r.text(); }); },
      json: function (path) { return get(path).then(function (r) { return r.json(); }); },
      csv: function (path) { return get(path).then(function (r) { return r.text(); }).then(parseCsv); },
      load: function (name) {
        var files = JSON.parse(box.dataset.exports || '{}');
        if (!Object.prototype.hasOwnProperty.call(files, name)) return Promise.reject(new Error('export한 적 없는 데이터: ' + name));
        return fetch(new URL(files[name], location.href)).then(function (r) {
          if (!r.ok) throw new Error(name + ' 데이터를 읽지 못했습니다(' + r.status + ')');
          return r.json();
        });
      },
    };
  }

  function load(src) {
    if (!modules.has(src)) {
      var imports = (src.match(IMPORT) || []).join('\n');
      var body = src.replace(IMPORT, '');
      // 안쪽 중괄호: 저자가 load 같은 이름의 변수를 따로 만들어도 충돌하지 않는다.
      var code = imports + '\nexport default async function ({ el, display, csv, json, text, load, theme }) {{\n' + body + '\n}}\n';
      var url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      modules.set(src, import(url));
    }
    return modules.get(src);
  }

  return function () {
    document.querySelectorAll('.js-run').forEach(function (box) {
      var out = box.querySelector('.run-out');
      var fallback = box.querySelector('.run-fallback');
      var turn = box.rsTurn = (box.rsTurn || 0) + 1; // 테마를 바꿔 다시 실행했으면 앞 실행의 결과는 무시한다
      out.replaceChildren();
      box.classList.remove('ready');
      delete box.dataset.error; // 빌드(jssnap.py)가 ready와 이 값으로 실행이 끝났는지 안다
      box.querySelectorAll('.run-note').forEach(function (n) { n.remove(); });
      load(box.dataset.code)
        .then(function (m) { return m.default(helpers(box, out)); })
        .then(function () { if (turn === box.rsTurn) box.classList.add('ready'); })
        .catch(function (e) {
          if (turn !== box.rsTurn) return;
          box.dataset.error = e && e.message ? e.message : String(e);
          if (fallback) {
            console.error(e);
            out.replaceChildren();
            var note = document.createElement('p');
            note.className = 'run-note';
            note.textContent = '동적 그림을 실행하지 못해 정적 그림을 보여 줍니다. 실행 오류: ' + (e && e.message ? e.message : e);
            fallback.after(note);
            return;
          }
          var pre = document.createElement('pre');
          pre.className = 'run-error';
          pre.textContent = '실행 오류: ' + (e && e.message ? e.message : e);
          out.appendChild(pre);
        });
    });
  };
})();

// 문서 사이트의 화면 동작: 테마, 목차 열기, 검색, 제안하기 모달과 이 문서에 들어온 제안 목록.
(function () {
  var body = document.body;
  var ROOT = body.dataset.root;
  var REPO = body.dataset.repo;
  var ENDPOINT = body.dataset.endpoint;
  var DOC = body.dataset.doc;
  var $ = function (sel, el) { return (el || document).querySelector(sel); };

  // ------------------------------------------------------------ 테마
  $('[data-theme-toggle]').addEventListener('click', function () {
    var root = document.documentElement;
    var dark = root.dataset.theme
      ? root.dataset.theme === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    localStorage.setItem('rs-theme', root.dataset.theme);
    if (window.rsRenderMermaid) window.rsRenderMermaid();
    if (document.querySelector('.js-run')) window.rsJsRun();
  });

  // ------------------------------------------------------------ 인쇄
  // 인쇄는 늘 밝은 색으로 한다. 어두운 테마면 print-dark로 표시하고, CSS가 다이어그램을 미리 그려 둔 밝은 그림으로 바꾼다.
  // js run 결과는 읽는 사람이 바꾼 값을 지키려고 다시 그리지 않는다. 글자, 축, 바탕 같은 무채색만 밝은 테마에 맞게 바꾸고
  // 데이터 색은 그대로 둔다. 인쇄가 끝나면 되돌린다.
  var PRINT_COLORS = { '--bg': '#ffffff', '--bg-soft': '#f6f7f9', '--fg': '#000000', '--fg-soft': '#444444', '--line': '#bbbbbb' };
  var recolored = [];

  function parseColor(text) {
    var hex = /^#([0-9a-f]{6})$/i.exec(text.trim());
    if (hex) return [0, 2, 4].map(function (i) { return parseInt(hex[1].substr(i, 2), 16); }).concat(1);
    var m = /^(rgba?|color)\((srgb )?([^)]+)\)$/.exec(text);
    if (!m || (m[1] === 'color' && !m[2])) return null;
    var n = m[3].split(/[\s,\/]+/).map(Number);
    var scale = m[1] === 'color' ? 255 : 1;
    return [n[0] * scale, n[1] * scale, n[2] * scale, n.length > 3 ? n[3] : 1];
  }

  function restoreColors() {
    recolored.forEach(function (r) { if (r.style === null) r.el.removeAttribute('style'); else r.el.setAttribute('style', r.style); });
    recolored = [];
    document.querySelectorAll('.print-as-is').forEach(function (el) { el.classList.remove('print-as-is'); });
    document.documentElement.classList.remove('print-dark');
  }

  addEventListener('beforeprint', function () {
    restoreColors();
    var root = document.documentElement;
    var css = getComputedStyle(root);
    // 인쇄 스타일이 강조색을 검게 바꾸기 전에, js run 결과에 쓸 화면의 강조색을 적어 둔다.
    ['accent', 'accent-soft'].forEach(function (name) { root.style.setProperty('--screen-' + name, css.getPropertyValue('--' + name)); });
    if (!(root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches)) return;
    root.classList.add('print-dark');

    var theme = Object.keys(PRINT_COLORS).map(function (name) { return { from: parseColor(css.getPropertyValue(name)), to: parseColor(PRINT_COLORS[name]) }; });
    var toPrint = function (text) {
      var c = parseColor(text);
      if (!c || !c[3] || Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) > 30) return null; // 투명하거나 데이터 색
      var known = theme.filter(function (t) { return t.from && [0, 1, 2].every(function (i) { return Math.abs(t.from[i] - c[i]) < 1.5; }); })[0];
      var gray = 255 - (c[0] + c[1] + c[2]) / 3;
      return 'rgba(' + (known ? known.to.slice(0, 3) : [gray, gray, gray]).map(Math.round).concat(c[3]).join(', ') + ')';
    };
    var changes = [];
    document.querySelectorAll('.run-out').forEach(function (out) {
      if (out.parentNode.querySelector('.run-fallback:not(.run-auto)')) return; // 저자가 정한 대체 그림을 찍는다
      // 캔버스는 안의 색을 가려 바꿀 수 없으므로 어두운 바탕째 찍는다.
      if (out.querySelector('canvas, iframe')) { out.classList.add('print-as-is'); return; }
      out.querySelectorAll('*').forEach(function (el) {
        if (el.matches('input, select, button, textarea, option, style, script')) return;
        var style = getComputedStyle(el);
        var names = el instanceof SVGElement
          ? ['fill', 'stroke', 'stop-color', 'color']
          : ['color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'];
        var set = names.map(function (name) { return [name, toPrint(style.getPropertyValue(name))]; }).filter(function (x) { return x[1]; });
        if (set.length) changes.push({ el: el, style: el.getAttribute('style'), set: set });
      });
    });
    // 모두 읽은 뒤에 바꾼다. 바꾸면서 읽으면 부모에게서 물려받은 색을 두 번 바꾸게 된다.
    changes.forEach(function (c) { c.set.forEach(function (x) { c.el.style.setProperty(x[0], x[1], 'important'); }); });
    recolored = changes;
  });
  addEventListener('afterprint', restoreColors);

  // ------------------------------------------------------------ 좁은 화면의 목차
  $('[data-nav-toggle]').addEventListener('click', function (e) {
    e.stopPropagation();
    body.classList.toggle('nav-open');
  });
  document.addEventListener('click', function (e) {
    if (body.classList.contains('nav-open') && !e.target.closest('.sidebar')) body.classList.remove('nav-open');
  });

  // ------------------------------------------------------------ CSV 표 필터
  // 빈칸으로 나눈 낱말이 모두 든 행만 보인다. 정렬은 본문 표와 같은 코드가 한다.
  document.querySelectorAll('.csv-table').forEach(function (box) {
    var tools = $('.csv-tools', box), table = $('.csv-data', box);
    if (!tools || !table) return;
    var rows = Array.prototype.slice.call(table.tBodies[0].rows);
    var texts = rows.map(function (r) { return Array.prototype.map.call(r.cells, function (c) { return c.textContent; }).join('\n').toLowerCase(); });
    var input = document.createElement('input');
    input.type = 'search'; input.placeholder = '표에서 찾기'; input.setAttribute('aria-label', '표에서 찾기');
    var count = document.createElement('span');
    count.setAttribute('role', 'status');
    var apply = function () {
      var words = input.value.toLowerCase().split(/\s+/).filter(Boolean), n = 0;
      rows.forEach(function (r, i) {
        r.hidden = !words.every(function (w) { return texts[i].indexOf(w) >= 0; });
        if (!r.hidden) n++;
      });
      count.textContent = (words.length ? n.toLocaleString() + ' / ' : '') + rows.length.toLocaleString() + '행';
    };
    input.addEventListener('input', apply);
    tools.prepend(input, count);
    apply();
  });

  // ------------------------------------------------------------ 미리보기
  // 각주 번호나 [@이름] 참조에 마우스를 올리거나 키보드로 옮겨 가면 가리키는 내용을 그 자리에 보인다.
  // 터치 화면에서는 한 번 누르면 미리보기, 미리보기의 「본문에서 보기」나 한 번 더 누르면 그 자리로 간다.
  (function () {
    var LINKS = '.markdown .footnote-ref a, .markdown a.xref, .markdown a.ref-cite';
    var pop = null, owner = null, timer = 0, touch = false;

    function copyOf(el) {
      var copy = el.cloneNode(true);
      var from = el.querySelectorAll('*'), to = copy.querySelectorAll('*');
      Array.prototype.forEach.call(from, function (a, i) {
        var b = to[i];
        if (a.tagName === 'CANVAS') { try { b.getContext('2d').drawImage(a, 0, 0); } catch (e) { /* 옮기지 못하면 빈 칸으로 둔다 */ } }
        if (b.matches('input, select, textarea, button')) {
          b.removeAttribute('name'); // 이름이 같은 라디오 단추가 본문의 선택을 풀지 않게 한다
          if (a.tagName === 'SELECT') b.value = a.value;
          b.disabled = true;
        }
        if (a.tagName === 'svg' && !a.hasAttribute('viewBox') && !a.closest('.katex')) {
          var box = a.getBoundingClientRect();
          if (box.width) b.setAttribute('viewBox', '0 0 ' + box.width + ' ' + box.height);
        }
      });
      copy.querySelectorAll('.footnote-backref, .anchor, iframe, script, .run-note').forEach(function (x) { x.remove(); });
      return copy;
    }

    // 이름(id)은 그대로 둔다. 그림 안의 스타일과 url(#…)이 이름을 쓰고, 문서에서 앞에 있는 본문의 것이 먼저 잡힌다.
    function content(target) {
      var div = document.createElement('div');
      var add = function (el) { if (el) div.appendChild(copyOf(el)); };
      if (/^H[1-6]$/.test(target.tagName)) {
        var title = document.createElement('strong');
        title.append.apply(title, copyOf(target).childNodes);
        div.appendChild(title);
        for (var el = target.nextElementSibling; el && !/^H[1-6]$/.test(el.tagName); el = el.nextElementSibling) {
          if (el.matches('p, ul, ol, blockquote')) { add(el); break; }
        }
      } else if (target.matches('.js-run')) {
        var caption = target.querySelector(':scope > figcaption');
        if (caption && caption === target.firstElementChild) add(caption);
        add(target.querySelector(target.classList.contains('ready') ? ':scope > .run-out' : ':scope > .run-fallback'));
        if (caption && caption !== target.firstElementChild) add(caption);
      } else if (target.tagName === 'LI') {
        div.append.apply(div, copyOf(target).childNodes);
      } else add(target);
      return div;
    }

    function hide() {
      clearTimeout(timer);
      if (!pop) return;
      pop.remove();
      owner.removeAttribute('aria-describedby');
      pop = owner = null;
    }

    function show(link) {
      clearTimeout(timer);
      if (owner === link) return;
      hide();
      var target = document.getElementById(decodeURIComponent(link.hash.slice(1)));
      if (!target) return;
      pop = document.createElement('div');
      pop.className = 'preview markdown';
      pop.id = 'preview';
      pop.setAttribute('role', 'tooltip');
      pop.appendChild(content(target));
      if (touch) {
        var go = document.createElement('a');
        go.className = 'preview-go'; go.href = link.hash; go.textContent = '본문에서 보기';
        go.addEventListener('click', function () { setTimeout(hide); });
        pop.appendChild(go);
      }
      owner = link;
      link.setAttribute('aria-describedby', 'preview');
      body.appendChild(pop);
      // 아래에 자리가 없고 위가 더 넓으면 위에 놓는다.
      var r = link.getClientRects()[0] || link.getBoundingClientRect();
      var w = pop.offsetWidth, h = pop.offsetHeight, gap = 6;
      var up = innerHeight - r.bottom < h + gap && r.top > innerHeight - r.bottom;
      pop.style.left = scrollX + Math.max(16, Math.min(r.left, document.documentElement.clientWidth - w - 16)) + 'px';
      pop.style.top = scrollY + (up ? r.top - h - gap : r.bottom + gap) + 'px';
    }

    var linkOf = function (e) { return e.target.closest ? e.target.closest(LINKS) : null; };
    var inside = function (el) { return !!(el && el.closest && el.closest('.preview')); };
    var later = function (f, ms) { clearTimeout(timer); timer = setTimeout(f, ms); };

    document.addEventListener('pointerover', function (e) {
      if (e.pointerType === 'touch') return;
      touch = false;
      if (inside(e.target)) { clearTimeout(timer); return; }
      var link = linkOf(e);
      if (link) later(function () { show(link); }, 200);
      else if (pop) later(hide, 250); // 미리보기로 마우스를 옮길 틈을 둔다
      else clearTimeout(timer);
    });
    document.addEventListener('focusin', function (e) {
      var link = linkOf(e);
      if (link && !inside(link) && link.matches(':focus-visible')) { touch = false; show(link); }
      else if (pop && !inside(e.target)) hide();
    });
    document.addEventListener('pointerdown', function (e) {
      touch = e.pointerType === 'touch';
      if (pop && !inside(e.target) && linkOf(e) !== owner) hide();
    });
    document.addEventListener('click', function (e) {
      var link = linkOf(e);
      if (!link || inside(link)) return;
      if (touch && owner !== link) { e.preventDefault(); show(link); } else hide();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
    addEventListener('resize', hide);
    $('[data-theme-toggle]').addEventListener('click', hide);
  })();

  // ------------------------------------------------------------ 인용 정보
  var citeBtn = $('[data-cite]');
  citeBtn.addEventListener('click', function () {
    var panel = $('#cite');
    panel.hidden = !panel.hidden;
    citeBtn.setAttribute('aria-expanded', String(!panel.hidden));
  });
  document.querySelectorAll('[data-copy]').forEach(function (button) {
    button.addEventListener('click', function () {
      var source = button.nextElementSibling;
      var done = function (label) {
        button.textContent = label;
        setTimeout(function () { button.textContent = '복사'; }, 1500);
      };
      // 클립보드를 쓸 수 없으면 직접 복사할 수 있게 글을 선택해 준다.
      var select = function () { getSelection().selectAllChildren(source); done('선택됨'); };
      if (!navigator.clipboard) return select();
      navigator.clipboard.writeText(source.textContent).then(function () { done('복사됨'); }, select);
    });
  });

  // ------------------------------------------------------------ 표 정렬
  // 본문 표의 머리글을 누르면 오름차순 → 내림차순 → 원래 순서로 바뀐다.
  // 열의 값이 모두 숫자로 시작하면(예: 0.193, −0.267, 9.65(안현민), 17\~30) 숫자로, 아니면 한국어 순서로 정렬한다.
  var NUM = /^[+\-−]?\d[\d,]*(\.\d+)?/;
  var cellNumber = function (text) {
    var m = text.trim().match(NUM);
    return m ? parseFloat(m[0].replace('−', '-').replace(/,/g, '')) : null;
  };
  document.querySelectorAll('.markdown table').forEach(function (table) {
    if (table.closest('.run-fallback')) return; // 곧 js run 결과로 바뀔 그림
    var tbody = table.tBodies[0];
    var heads = table.tHead ? table.tHead.rows[0].cells : [];
    if (!tbody || tbody.rows.length < 2 || !heads.length) return;
    var original = Array.prototype.slice.call(tbody.rows);
    var state = { col: -1, dir: 0 };
    Array.prototype.forEach.call(heads, function (th, col) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'sort-button';
      while (th.firstChild) button.appendChild(th.firstChild);
      th.appendChild(button);
      // 각주 링크는 버튼 밖에 둔다(누르면 정렬되지 않고 각주로 가게).
      button.querySelectorAll('.footnote-ref').forEach(function (ref) { th.appendChild(ref); });
      th.setAttribute('aria-sort', 'none');
      button.addEventListener('click', function () {
        state.dir = state.col === col ? (state.dir + 1) % 3 : 1;
        state.col = col;
        Array.prototype.forEach.call(heads, function (h, i) {
          h.setAttribute('aria-sort', i === col && state.dir ? (state.dir === 1 ? 'ascending' : 'descending') : 'none');
        });
        var rows = original.slice();
        if (state.dir) {
          var text = function (row) {
            if (!row.cells[col]) return '';
            var cell = row.cells[col].cloneNode(true);
            cell.querySelectorAll('.footnote-ref').forEach(function (ref) { ref.remove(); }); // 각주 번호는 값이 아니다
            return cell.textContent.trim();
          };
          var numeric = rows.every(function (row) { return text(row) === '' || cellNumber(text(row)) !== null; });
          var sign = state.dir === 1 ? 1 : -1;
          rows.sort(function (a, b) {
            var x = text(a), y = text(b);
            // 빈 칸은 방향과 관계없이 맨 뒤에 둔다.
            if (x === '' || y === '') return (x === '') - (y === '');
            var d = numeric ? cellNumber(x) - cellNumber(y) : x.localeCompare(y, 'ko', { numeric: true });
            return d * sign || original.indexOf(a) - original.indexOf(b);
          });
        }
        rows.forEach(function (row) { tbody.appendChild(row); });
      });
    });
  });

  // ------------------------------------------------------------ 오른쪽 목차: 지금 읽는 절 표시
  var tocLinks = Array.prototype.slice.call(document.querySelectorAll('.toc a'));
  if (tocLinks.length && 'IntersectionObserver' in window) {
    var heads = tocLinks.map(function (a) { return document.getElementById(decodeURIComponent(a.hash.slice(1))); }).filter(Boolean);
    var spy = new IntersectionObserver(function (entries) {
      var current = heads.filter(function (h) { return h.getBoundingClientRect().top < innerHeight * 0.35; }).pop() || heads[0];
      document.querySelectorAll('.toc a, .fab-toc a').forEach(function (a) { a.classList.toggle('active', decodeURIComponent(a.hash.slice(1)) === current.id); });
    }, { rootMargin: '0px 0px -60% 0px' });
    heads.forEach(function (h) { spy.observe(h); });
  }

  // ------------------------------------------------------------ 검색
  var input = $('[data-search]');
  var results = $('[data-search-results]');
  var index = null;
  var topbar = $('.topbar');
  var searchOpen = $('[data-search-open]'); // 좁은 화면에서만 보인다

  function openSearch() {
    topbar.classList.add('search-open');
    searchOpen.setAttribute('aria-expanded', 'true');
    input.focus();
  }
  function closeSearch(refocus) {
    if (!topbar.classList.contains('search-open')) return;
    topbar.classList.remove('search-open');
    searchOpen.setAttribute('aria-expanded', 'false');
    input.value = '';
    show([], '');
    if (refocus) searchOpen.focus();
  }
  searchOpen.addEventListener('click', openSearch);
  $('[data-search-close]').addEventListener('click', function () { closeSearch(true); });

  function loadIndex() {
    if (index) return Promise.resolve(index);
    return fetch(ROOT + 'assets/search.json?v=' + body.dataset.ver).then(function (r) { return r.json(); }).then(function (d) { return (index = d); });
  }

  function snippet(text, q) {
    var i = text.toLowerCase().indexOf(q);
    if (i < 0) return text.slice(0, 80);
    var s = Math.max(0, i - 30);
    return (s ? '…' : '') + text.slice(s, i + q.length + 50) + '…';
  }

  function show(items, q) {
    results.innerHTML = '';
    if (!q) { results.hidden = true; return; }
    if (!items.length) {
      var li = document.createElement('li');
      li.className = 'empty'; li.textContent = '찾은 문서가 없습니다.';
      results.append(li);
    }
    items.slice(0, 12).forEach(function (d) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = ROOT + d.u;
      var t = document.createElement('strong'); t.textContent = d.t;
      var p = document.createElement('span'); p.textContent = snippet(d.x, q);
      a.append(t, p); li.append(a); results.append(li);
    });
    results.hidden = false;
  }

  input.addEventListener('input', function () {
    var q = input.value.trim().toLowerCase();
    loadIndex().then(function (docs) {
      var terms = q.split(/\s+/).filter(Boolean);
      var hits = docs.map(function (d) {
        var hay = (d.t + ' ' + d.x).toLowerCase();
        if (!terms.every(function (t) { return hay.indexOf(t) >= 0; })) return null;
        var score = terms.reduce(function (s, t) { return s + (d.t.toLowerCase().indexOf(t) >= 0 ? 10 : 0) + hay.split(t).length - 1; }, 0);
        return { d: d, s: score };
      }).filter(Boolean).sort(function (a, b) { return b.s - a.s; }).map(function (h) { return h.d; });
      show(hits, terms[0] || '');
    });
  });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { input.value = ''; show([], ''); closeSearch(true); }
    if (e.key === 'Enter') { var a = $('a', results); if (a) location.href = a.href; }
  });
  document.addEventListener('click', function (e) {
    if (e.target.closest('.search, [data-search-open]')) return;
    results.hidden = true;
    closeSearch(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
      e.preventDefault();
      if (searchOpen.offsetParent) openSearch(); else input.focus();
    }
  });

  // ------------------------------------------------------------ 오른쪽 아래 버튼: 목차, 맨 위, 맨 아래
  var tocBtn = $('[data-fab-toc-btn]');
  var tocPanel = $('[data-fab-toc]');
  var pageToc = $('.toc');
  if (pageToc && pageToc.innerHTML.trim()) {
    tocPanel.innerHTML = pageToc.innerHTML;
    tocBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      tocPanel.hidden = !tocPanel.hidden;
      tocBtn.setAttribute('aria-expanded', String(!tocPanel.hidden));
    });
    tocPanel.addEventListener('click', function (e) {
      if (e.target.closest('a')) { tocPanel.hidden = true; tocBtn.setAttribute('aria-expanded', 'false'); }
    });
    document.addEventListener('click', function (e) {
      if (!tocPanel.hidden && !e.target.closest('.fab')) { tocPanel.hidden = true; tocBtn.setAttribute('aria-expanded', 'false'); }
    });
  } else {
    tocBtn.hidden = true;
  }

  // 좁은 화면: 버튼을 하나로 접어 두고 누르면 펼친다(넓은 화면에서는 CSS가 늘 펼쳐 둔다).
  var fab = $('[data-fab]');
  var menuBtn = $('[data-fab-menu]');
  function setFabOpen(open) {
    fab.classList.toggle('open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.title = open ? '버튼 닫기' : '버튼 열기';
    menuBtn.setAttribute('aria-label', menuBtn.title);
    if (!open) { tocPanel.hidden = true; tocBtn.setAttribute('aria-expanded', 'false'); }
  }
  menuBtn.addEventListener('click', function () { setFabOpen(!fab.classList.contains('open')); });
  document.addEventListener('click', function (e) {
    // 목차에서 고르거나 제안하기를 열거나 바깥을 누르면 접는다. 맨 위·맨 아래는 이어서 누를 수 있게 둔다.
    if (fab.classList.contains('open') && (!e.target.closest('.fab') || e.target.closest('.fab-toc a, .fb-open'))) setFabOpen(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !fab.classList.contains('open')) return;
    if (fab.contains(document.activeElement)) menuBtn.focus();
    setFabOpen(false);
  });

  var topBtn = $('[data-fab-top]');
  var bottomBtn = $('[data-fab-bottom]');
  topBtn.addEventListener('click', function () { scrollTo({ top: 0 }); });
  bottomBtn.addEventListener('click', function () { scrollTo({ top: document.documentElement.scrollHeight }); });
  function updateScrollButtons() {
    var y = scrollY, max = document.documentElement.scrollHeight - innerHeight;
    topBtn.classList.toggle('dim', y < 40);
    bottomBtn.classList.toggle('dim', y > max - 40);
  }
  addEventListener('scroll', updateScrollButtons, { passive: true });
  addEventListener('resize', updateScrollButtons);
  updateScrollButtons();

  // ------------------------------------------------------------ 제안하기
  var dialog = $('[data-fb]');
  if (!dialog) return; // 접수처가 없는 사이트
  var form = $('[data-fb-form]');
  var countBadges = document.querySelectorAll('[data-fb-count]'); // 제안하기 버튼과 접힌 버튼
  var issuesBox = $('[data-fb-issues]');
  var list = $('[data-fb-list]');
  var CACHE_KEY = 'rs-open-issues:' + REPO;
  var CACHE_MS = 5 * 60 * 1000;


  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function openDialog() {
    dialog.classList.remove('closing');
    dialog.showModal();
    requestAnimationFrame(function () { dialog.classList.add('shown'); });
    if (!form.hidden) form.elements.body.focus();
  }

  // 닫을 때도 사라지는 움직임을 보여 준 뒤 닫는다.
  function closeDialog() {
    if (!dialog.open) return;
    if (reduced) { dialog.classList.remove('shown'); dialog.close(); return; }
    dialog.classList.add('closing');
    dialog.classList.remove('shown');
    setTimeout(function () { dialog.close(); dialog.classList.remove('closing'); }, 220);
  }

  $('[data-fb-open]').addEventListener('click', openDialog);
  $('[data-fb-close]').addEventListener('click', closeDialog);
  dialog.addEventListener('click', function (e) { if (e.target === dialog) closeDialog(); });
  dialog.addEventListener('cancel', function (e) { e.preventDefault(); closeDialog(); });

  // 이 문서에 들어온 제안: 공개 저장소의 「제안」 이슈를 읽어 이 문서 것만 고른다.
  function pageUrls() {
    var here = location.origin + location.pathname;
    var decoded = here;
    try { decoded = decodeURI(here); } catch (e) { /* 그대로 */ }
    return [here, decoded];
  }

  function belongsHere(issue) {
    var text = issue.body || '';
    if (text.indexOf('<!-- doc: ' + DOC + ' -->') >= 0) return true;
    var decodedText = text;
    try { decodedText = decodeURI(text); } catch (e) { /* 그대로 */ }
    return pageUrls().some(function (u) {
      return text.indexOf('(' + u + ')') >= 0 || decodedText.indexOf('(' + u + ')') >= 0;
    });
  }

  function fetchIssues() {
    try {
      var c = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
      if (c && Date.now() - c.at < CACHE_MS) return Promise.resolve(c.issues);
    } catch (e) { /* 캐시 무시 */ }
    var url = 'https://api.github.com/repos/' + REPO + '/issues?labels=' + encodeURIComponent('제안') + '&state=open&per_page=100';
    return fetch(url, { headers: { Accept: 'application/vnd.github+json' } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (all) {
        var issues = all.filter(function (i) { return !i.pull_request; }).map(function (i) {
          return { n: i.number, t: i.title, s: i.state, u: i.html_url, d: i.created_at, b: i.body };
        });
        try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), issues: issues })); } catch (e) { /* 무시 */ }
        return issues;
      });
  }

  function renderIssues() {
    fetchIssues().then(function (issues) {
      var mine = issues.filter(function (i) { return belongsHere({ body: i.b }); });
      list.innerHTML = '';
      countBadges.forEach(function (b) { b.hidden = mine.length === 0; b.textContent = mine.length; });
      $('[data-fb-open]').classList.toggle('has-issues', mine.length > 0);
      issuesBox.hidden = mine.length === 0;
      mine.forEach(function (i) {
        var li = document.createElement('li');
        var a = document.createElement('a');
        a.href = i.u; a.target = '_blank'; a.rel = 'noopener';
        a.textContent = i.t.replace(/^\[(?:제안|지적)\]\s*/, '') + ' #' + i.n;
        var date = document.createElement('time');
        date.textContent = i.d.slice(0, 10);
        li.append(a, date);
        list.append(li);
      });
    }).catch(function () { /* 목록을 못 읽어도 폼은 그대로 쓴다 */ });
  }
  renderIssues();

  var consent = form.elements.consent;
  var contactBox = $('[data-fb-contact]');
  var noContact = $('[data-fb-no-contact]');
  var status = $('[data-fb-status]');
  var submit = $('button[type=submit]', form);

  consent.addEventListener('change', function () {
    contactBox.hidden = !consent.checked;
    noContact.hidden = consent.checked;
    if (!consent.checked) form.elements.contact.value = '';
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var payload = {
      repo: REPO,
      doc_path: DOC,
      page_url: location.origin + location.pathname,
      page_title: document.title.split(' · ')[0],
      body: form.elements.body.value,
      evidence: form.elements.evidence.value,
      consent: consent.checked,
      contact: consent.checked ? form.elements.contact.value : '',
      website: form.elements.website.value
    };
    submit.disabled = true;
    status.textContent = '보내는 중…';
    fetch(ENDPOINT + '/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) { return { ok: res.ok, data: data }; });
    }).then(function (r) {
      if (!r.ok) {
        status.textContent = r.data.error || '접수하지 못했습니다. 잠시 뒤에 다시 보내 주세요.';
        return;
      }
      form.reset();
      contactBox.hidden = true; noContact.hidden = false;
      status.textContent = '접수되었습니다. 고맙습니다. ';
      if (r.data.url) {
        var a = document.createElement('a');
        a.href = r.data.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = '등록된 이슈 보기';
        status.append(a);
      }
      sessionStorage.removeItem(CACHE_KEY);
      setTimeout(renderIssues, 1500);
    }).catch(function () {
      status.textContent = '접수처에 연결하지 못했습니다. 잠시 뒤에 다시 보내 주세요.';
    }).finally(function () {
      submit.disabled = false;
    });
  });
})();
