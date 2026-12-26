// 수식: 빌더가 span/div.math에 담아 둔 TeX를 KaTeX로 그린다. KaTeX는 수식이 있는 페이지에서만 불러온다.
window.rsRenderMath = function () {
  if (!window.katex) return;
  document.querySelectorAll('.math:not(.rendered)').forEach(function (el) {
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
// 지도, 그래프, 웹 페이지(data-preview="map|graph|page")는 코드 대신 옆의 링크가 가리키는 파일(지도는 data-geojson도)을 보인다.
// load(이름)은 같은 문서의 python run 블록이 export(이름, 값)으로 내보낸 데이터다.
// 대체 그림(.run-fallback)은 처음부터 보이고, 실행이 끝나 ready가 붙으면 CSS가 숨긴다. 실패하면 그대로 남는다.
// import 문은 모듈 맨 위로 옮기고 나머지는 async 함수 안에서 실행하므로 await를 바로 쓸 수 있다.
window.rsJsRun = (function () {
  var modules = new Map();
  var here = document.currentScript.src;
  var mapCode = null; // 지도(map.js)는 처음 그릴 때 불러온다
  function mapReady() {
    mapCode = mapCode || new Promise(function (done, fail) {
      var s = document.createElement('script');
      s.src = new URL('map.js' + new URL(here).search, here).href;
      s.onload = done;
      s.onerror = function () { s.remove(); mapCode = null; fail(new Error('지도 코드를 불러오지 못했습니다')); };
      document.head.appendChild(s);
    });
    return mapCode;
  }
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

  // 행마다 칸의 목록. 빈 줄은 뺀다.
  function csvRows(text, sep) {
    var rows = [], row = [], cell = '', quoted = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') quoted = false;
        else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.length > 1 || r[0] !== ''; });
  }
  window.rsCsvRows = csvRows;

  function parseCsv(text) {
    var rows = csvRows(text, ','), head = rows.shift() || [];
    return rows.map(function (r) {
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
    var theme = currentTheme();
    var base = new URL(box.dataset.base || './', location.href);
    var get = function (path) {
      return fetch(new URL(path, base)).then(function (r) {
        if (!r.ok) throw new Error(path + '을(를) 읽지 못했습니다(' + r.status + ')');
        return r;
      });
    };
    return {
      el: out,
      theme: theme,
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

  // out에 지도를 그리고 Leaflet 지도를 돌려준다. data는 GeoJSON이나 그것을 돌려주는 Promise다. 미리보기도 이것을 쓴다.
  window.rsMap = function (data, out, height) {
    var div = document.createElement('div');
    div.className = 'rs-map';
    div.style.height = height + 'px';
    out.appendChild(div);
    return Promise.all([data, mapReady()]).then(function (got) { return window.rsDrawMap(got[0], currentTheme(), div); });
  };

  // Vega-Lite. 그래프가 있을 때만 불러온다. 뒤의 것이 앞의 것을 쓰므로 차례대로 실행한다(async = false).
  var VEGA = [
    ['vega@6.4.5/build/vega.min.js', 'sha384-B5kbCD1VEbxXpZhusTtGNhVR0cYATrEurkjqj9/nMW5pWJ4WznOAA5yioL/Aac+z'],
    ['vega-lite@6.5.0/build/vega-lite.min.js', 'sha384-pV2l7nzmyxZh02knvUH7N8zvtyCYsYiGt+SsE/emG/dFiBI6G0YJZFZ2FzEX72P3'],
    ['vega-embed@8.0.1/build/vega-embed.min.js', 'sha384-dMEwTVB5mQmqlvej+yVMb2DLjzVCip3MCQ5w5FL5XWeyzBMEXt0TZF2d2CNVmZBW'],
  ];
  var vega = null;
  function vegaReady() {
    vega = vega || Promise.all(VEGA.map(function (f) {
      return new Promise(function (done, fail) {
        var s = document.createElement('script');
        s.async = false;
        s.src = 'https://cdn.jsdelivr.net/npm/' + f[0]; s.integrity = f[1]; s.crossOrigin = 'anonymous';
        s.onload = done;
        s.onerror = function () { s.remove(); vega = null; fail(new Error('그래프 라이브러리(Vega-Lite)를 불러오지 못했습니다')); };
        document.head.appendChild(s);
      });
    }));
    return vega;
  }
  // url의 Vega-Lite 그래프를 out에 그리고, 치우는 함수를 돌려준다. 색과 글꼴은 사이트에 맞추고, 그래프 파일의 config가 있으면 그것을 따른다.
  window.rsGraph = function (url, out) {
    var div = document.createElement('div');
    div.className = 'rs-graph';
    out.appendChild(div);
    return Promise.all([window.rsJson(url), vegaReady()]).then(function (got) {
      var spec = got[0], t = currentTheme(), failed = null;
      // 폭을 적지 않은 그래프는 본문 폭에 맞춘다. 여러 그래프를 나란히 놓은 것은 Vega-Lite가 이것을 지원하지 않는다.
      if (spec.width === undefined && (spec.mark || spec.layer) && !((spec.encoding || {}).row || (spec.encoding || {}).column || (spec.encoding || {}).facet)) spec.width = 'container';
      var words = { labelColor: t.fg, titleColor: t.fg };
      var loader = window.vega.loader({ baseURL: new URL('.', url).href }), get = loader.load;
      loader.load = function (uri, options) { return get.call(loader, uri, options).catch(function (e) { failed = uri; throw e; }); };
      return window.vegaEmbed(div, spec, {
        renderer: 'svg', actions: false, loader: loader, tooltip: { theme: t.dark ? 'dark' : 'light' },
        config: {
          background: 'transparent', font: getComputedStyle(document.body).fontFamily, view: { stroke: null },
          axis: Object.assign({ gridColor: t.line, domainColor: t.soft, tickColor: t.soft }, words), legend: words, header: words,
          title: { color: t.fg, subtitleColor: t.soft }, mark: { color: t.palette[0] }, text: { color: t.fg }, rule: { color: t.fg },
          range: { category: t.palette },
        },
      }).then(function (r) {
        if (failed) { r.finalize(); throw new Error('그래프의 데이터를 읽지 못했습니다: ' + failed); }
        return function () { r.finalize(); };
      });
    });
  };

  // 저장소의 HTML 파일을 틀(iframe)에 넣고, 내용이 자리 잡으면 치우는 함수를 돌려준다. height를 주면 높이를 고정한다.
  // 안쪽의 prefers-color-scheme은 틀의 color-scheme을 따르므로, 테마가 바뀌면 그것만 바꾼다(다시 열면 읽는 사람이 바꾼 값이 사라진다).
  window.rsPage = function (url, out, title, height) {
    var frame = document.createElement('iframe'), watch = null;
    frame.className = 'rs-page'; frame.title = title; frame.src = url;
    frame.style.colorScheme = currentTheme().dark ? 'dark' : 'light';
    if (height) frame.style.height = height + 'px';
    out.appendChild(frame);
    return new Promise(function (done) {
      frame.onload = function () {
        var stop = function () { if (watch) watch.disconnect(); };
        var finish = function () { done(stop); }, quiet = setTimeout(finish, 300), limit = setTimeout(finish, 5000);
        var root = null;
        try { root = frame.contentDocument.documentElement; } catch (e) { /* 다른 사이트로 넘어간 페이지는 높이를 알 수 없다 */ }
        if (!root) return;
        stop();
        var last = 0, step = 0, same = 0;
        watch = new ResizeObserver(function () {
          clearTimeout(quiet); quiet = setTimeout(function () { clearTimeout(limit); finish(); }, 300);
          if (height) return;
          var h = Math.ceil(root.getBoundingClientRect().height);
          if (!h || h === last) return;
          // 높이를 화면에 맞춘 페이지(100vh)는 틀을 키울 때마다 같은 만큼 더 커진다. 그러면 멈춘다.
          same = h - last === step ? same + 1 : 0;
          step = h - last; last = h;
          if (step > 0 && same >= 3) { stop(); h = 480; }
          frame.style.height = h + 'px';
        });
        watch.observe(root);
      };
    });
  };

  window.rsJson = function (url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('파일을 읽지 못했습니다(' + r.status + ')');
      return r.json();
    });
  };
  // 펼친 파일: 종류 → 결과 칸에 그리고, 치우는 함수를 돌려주는 함수
  var fileOf = function (box) { return box.querySelector('.file-tools a').href; };
  var EMBEDS = {
    map: function (box, out) {
      return window.rsMap(box.dataset.geojson ? JSON.parse(box.dataset.geojson) : window.rsJson(fileOf(box)), out, 420)
        .then(function (m) { return m && function () { m.remove(); }; });
    },
    graph: function (box, out) { return window.rsGraph(fileOf(box), out); },
    page: function (box, out) {
      var caption = box.parentNode.querySelector('figcaption');
      return window.rsPage(fileOf(box), out, caption ? caption.textContent : '');
    },
  };

  return function () {
    document.querySelectorAll('.js-run').forEach(function (box) {
      var out = box.querySelector('.run-out');
      var fallback = box.querySelector('.run-fallback');
      var embed = EMBEDS[box.dataset.preview], frame = out.querySelector('.rs-page');
      if (frame) { frame.style.colorScheme = currentTheme().dark ? 'dark' : 'light'; return; }
      var turn = box.rsTurn = (box.rsTurn || 0) + 1; // 테마를 바꿔 다시 실행했으면 앞 실행의 결과는 무시한다
      if (box.rsClear) box.rsClear();
      box.rsClear = null;
      out.replaceChildren();
      box.classList.remove('ready');
      delete box.dataset.error; // 빌드(jssnap.py)가 ready와 이 값으로 실행이 끝났는지 안다
      box.querySelectorAll('.run-note').forEach(function (n) { n.remove(); });
      (embed ? embed(box, out).then(function (clear) { if (turn === box.rsTurn) box.rsClear = clear; else if (clear) clear(); })
        : load(box.dataset.code).then(function (m) { return m.default(helpers(box, out)); }))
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
      if (out.querySelector('.rs-map') && out.parentNode.querySelector('.run-fallback')) return; // 지도는 대기 그림을 찍는다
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
  function setupFilters() { document.querySelectorAll('.csv-table').forEach(function (box) {
    if (box.dataset.ready) return;
    box.dataset.ready = '1';
    var tools = $('.file-tools', box), table = $('.csv-data', box);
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
  }); }
  setupFilters();

  // ------------------------------------------------------------ 미리보기
  // 각주 번호, [@이름] 참조, 저장소 안의 문서나 파일을 가리키는 링크에 마우스를 올리거나 키보드로 옮겨 가면 가리키는 내용을 그 자리에 보인다.
  // 다른 문서와 파일은 그때 받아 온다. 링크의 종류(data-preview)는 빌더가 붙인다(build.py의 resolve_links).
  // 터치 화면에서는 한 번 누르면 미리보기, 미리보기의 「본문에서 보기」나 한 번 더 누르면 그 자리로 간다. 문서 링크는 바로 그 문서로 간다.
  (function () {
    var LINKS = '.markdown .footnote-ref a, .markdown a.xref, .markdown a.ref-cite, .markdown a[data-preview]';
    var pop = null, owner = null, timer = 0, touch = false;
    var waiting = null, pages = {}; // 받는 중인 링크, 받아 둔 다른 문서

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
      // 지도와 웹 페이지는 복사해서 쓸 수 없으므로 정적 그림을 보인다.
      copy.querySelectorAll('.js-run:is(:has(.rs-map), [data-preview="page"]):has(> .run-fallback)').forEach(function (x) { x.classList.remove('ready'); x.querySelector('.run-out').remove(); });
      copy.querySelectorAll('.footnote-backref, .anchor, iframe, script, .run-note, .cited-by').forEach(function (x) { x.remove(); });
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
        var whole = target.tagName === 'H1'; // 문서 전체면 소제목을 지나서라도 첫 문단을 찾는다
        for (var el = target.nextElementSibling; el && (whole || !/^H[1-6]$/.test(el.tagName)); el = el.nextElementSibling) {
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
      waiting = null;
      if (!pop) return;
      pop.remove();
      owner.removeAttribute('aria-describedby');
      pop = owner = null;
    }

    function load(url) {
      return pages[url] = pages[url] || fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); }).then(function (text) {
        var doc = new DOMParser().parseFromString(text, 'text/html');
        // 그 문서를 기준으로 적은 주소를 여기서도 통하게 한다.
        doc.querySelectorAll('article.markdown a[href], article.markdown [src]').forEach(function (el) {
          var name = el.hasAttribute('src') ? 'src' : 'href';
          el.setAttribute(name, new URL(el.getAttribute(name), url).href);
        });
        return doc;
      }).catch(function (e) { delete pages[url]; throw e; });
    }

    // 파일의 앞부분만 받는다. 뒤가 잘렸으면 온전하지 않은 마지막 줄을 버린다.
    var HEAD = 65536;
    function head(url) {
      return fetch(url, { headers: { Range: 'bytes=0-' + (HEAD - 1) } }).then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.arrayBuffer();
      }).then(function (bytes) {
        var cut = bytes.byteLength >= HEAD, text;
        try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.slice(0, HEAD), { stream: cut }); }
        catch (e) { text = new TextDecoder('euc-kr').decode(bytes.slice(0, HEAD)); } // 한국어 엑셀이 저장한 CSV
        return { text: cut ? text.slice(0, text.lastIndexOf('\n') + 1) || text : text, cut: cut };
      });
    }
    function note(text) {
      var p = document.createElement('p');
      p.className = 'preview-note'; p.textContent = text;
      return p;
    }
    // 화면에 붙은 뒤에 그려야 크기를 잴 수 있는 미리보기
    function drawn(draw) {
      var div = document.createElement('div');
      div.className = 'preview-embed';
      setTimeout(function () {
        draw(div).catch(function (e) { div.replaceChildren(note('보이지 못했습니다: ' + e.message)); }).then(function () { if (div.isConnected) place(); });
        place();
      });
      return [div];
    }
    // 파일 종류(data-preview) → 주소를 받아 보일 요소들을 돌려주는 함수
    var FILES = {
      csv: function (url) {
        return head(url).then(function (file) {
          var rows = window.rsCsvRows(file.text, /\.tsv$/i.test(new URL(url).pathname) ? '\t' : ',');
          if (!rows.length) throw new Error('empty');
          var t = document.createElement('table'), SHOWN = 8;
          t.className = 'preview-table';
          rows.slice(0, SHOWN + 1).forEach(function (r, i) {
            var tr = i ? (t.tBodies[0] || t.createTBody()).insertRow() : t.createTHead().insertRow();
            rows[0].forEach(function (_, k) {
              var cell = document.createElement(i ? 'td' : 'th');
              cell.textContent = r[k] === undefined ? '' : r[k];
              tr.append(cell);
            });
          });
          var more = rows.length - 1 > SHOWN;
          return more ? [t, note((file.cut ? '' : '전체 ' + (rows.length - 1).toLocaleString() + '행 중 ') + '처음 ' + SHOWN + '행')] : [t];
        });
      },
      text: function (url) {
        return head(url).then(function (file) {
          var lines = file.text.replace(/\s+$/, '').split(/\r?\n/), pre = document.createElement('pre'), SHOWN = 15;
          pre.textContent = lines.slice(0, SHOWN).map(function (l) { return l.length > 300 ? l.slice(0, 300) + '…' : l; }).join('\n');
          return lines.length > SHOWN || file.cut ? [pre, note('처음 ' + Math.min(SHOWN, lines.length) + '줄')] : [pre];
        });
      },
      map: function (url) {
        return window.rsJson(url).then(function (data) { return drawn(function (div) { return window.rsMap(data, div, 240); }); });
      },
      graph: function (url) { return Promise.resolve(drawn(function (div) { return window.rsGraph(url, div); })); },
      page: function (url) { return Promise.resolve(drawn(function (div) { return window.rsPage(url, div, '미리보기', 300); })); },
      image: function (url) {
        return new Promise(function (done, fail) {
          var img = new Image();
          img.alt = '';
          img.onload = function () { done([img]); };
          img.onerror = fail;
          img.src = url;
        });
      },
    };
    var fileKind = function (link) { return Object.prototype.hasOwnProperty.call(FILES, link.dataset.preview) ? link.dataset.preview : ''; };
    var plain = function (url) { return url.split('#')[0]; };
    var elsewhere = function (link) { return link.dataset.preview === 'doc' && plain(link.href) !== plain(location.href); };

    function show(link) {
      clearTimeout(timer);
      if (owner === link || waiting === link) return;
      hide();
      var id = decodeURIComponent(link.hash.slice(1)), kind = fileKind(link);
      if (!kind && !elsewhere(link)) {
        var here = document.getElementById(id);
        if (here) open(link, [content(here)]);
        return;
      }
      if (new URL(link.href).origin !== location.origin) return; // 이전 판에서 GitHub의 파일로 이은 링크
      waiting = link;
      var ready = kind ? FILES[kind](link.href) : load(plain(link.href)).then(function (doc) {
        var target = id ? doc.getElementById(id) : doc.querySelector('article.markdown h1') || doc.querySelector('article.markdown p');
        if (!target) throw new Error('missing');
        return [content(target), doc];
      });
      ready.then(function (got) {
        if (waiting !== link) return;
        waiting = null;
        if (kind) open(link, got); else open(link, [got[0]], got[1]);
      }).catch(function () {
        if (waiting !== link) return;
        waiting = null;
        if (touch) location.href = link.href; // 터치 화면에서 미리보기를 띄우지 못하면 그 파일로 간다
      });
    }

    // 다른 문서의 수식을 그리는 데 필요한 KaTeX는 그 문서가 쓰는 것을 그대로 불러온다.
    function renderMath(doc) {
      if (!pop.querySelector('.math:not(.rendered)')) return;
      if (window.katex) { window.rsRenderMath(); return; }
      doc.querySelectorAll('link[href*="/katex"], script[src*="/katex"]').forEach(function (from) {
        var el = document.createElement(from.tagName), name = from.tagName === 'LINK' ? 'href' : 'src';
        if (document.querySelector(from.tagName + '[' + name + '="' + from.getAttribute(name) + '"]')) return;
        ['rel', 'integrity', 'crossorigin', name].forEach(function (a) { if (from.hasAttribute(a)) el.setAttribute(a, from.getAttribute(a)); });
        el.onload = function () { window.rsRenderMath(); place(); };
        document.head.appendChild(el);
      });
    }

    // 아래에 자리가 없고 위가 더 넓으면 위에 놓는다.
    function place() {
      if (!pop) return;
      var r = owner.getClientRects()[0] || owner.getBoundingClientRect();
      var w = pop.offsetWidth, h = pop.offsetHeight, gap = 6;
      var up = innerHeight - r.bottom < h + gap && r.top > innerHeight - r.bottom;
      pop.style.left = scrollX + Math.max(16, Math.min(r.left, document.documentElement.clientWidth - w - 16)) + 'px';
      pop.style.top = scrollY + (up ? r.top - h - gap : r.bottom + gap) + 'px';
    }

    // doc은 내용을 가져온 다른 문서다.
    function open(link, parts, doc) {
      pop = document.createElement('div');
      pop.className = 'preview markdown';
      pop.id = 'preview';
      pop.setAttribute('role', 'tooltip');
      pop.append.apply(pop, parts);
      if (touch) {
        var go = document.createElement('a');
        go.className = 'preview-go'; go.href = fileKind(link) ? link.href : link.hash; go.textContent = fileKind(link) ? '파일 열기' : '본문에서 보기';
        go.addEventListener('click', function () { setTimeout(hide); });
        pop.appendChild(go);
      }
      owner = link;
      link.setAttribute('aria-describedby', 'preview');
      if (doc) pop.querySelectorAll('pre.mermaid').forEach(function (el) { el.replaceWith(note('다이어그램은 그 문서에서 볼 수 있습니다.')); });
      body.appendChild(pop);
      if (doc) renderMath(doc);
      place();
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
      else { clearTimeout(timer); waiting = null; }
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
      var follow = link.dataset.preview === 'doc' && !link.matches('.xref');
      if (touch && owner !== link && !follow) { e.preventDefault(); show(link); } else hide();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
    addEventListener('resize', hide);
    $('[data-theme-toggle]').addEventListener('click', hide);
  })();

  // ------------------------------------------------------------ 모달(인용, 제안하기)
  // 닫기 버튼, 바깥 누르기, Esc로 닫는다. 닫을 때도 사라지는 움직임을 보여 준 뒤 닫는다.
  function modal(dialog, closeBtn) {
    var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    var timer = 0;
    function close() {
      if (!dialog.open) return;
      dialog.classList.remove('shown');
      if (reduced) { dialog.close(); return; }
      dialog.classList.add('closing');
      clearTimeout(timer);
      timer = setTimeout(function () { dialog.close(); dialog.classList.remove('closing'); }, 220);
    }
    closeBtn.addEventListener('click', close);
    // 안에서 글을 끌어 고르다 바깥에서 손을 떼도 닫히지 않게, 바깥에서 누르기 시작했을 때만 닫는다.
    var outside = false;
    dialog.addEventListener('pointerdown', function (e) { outside = e.target === dialog; });
    dialog.addEventListener('click', function (e) { if (e.target === dialog && outside) close(); });
    dialog.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    return {
      open: function () {
        if (dialog.open) return;
        dialog.classList.remove('closing');
        dialog.showModal();
        requestAnimationFrame(function () { dialog.classList.add('shown'); });
      },
      close: close,
    };
  }

  // ------------------------------------------------------------ 인용 정보
  $('[data-cite]').addEventListener('click', modal($('#cite'), $('#cite [data-close]')).open);
  $('[data-print]').addEventListener('click', function () { window.print(); });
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
  function setupSort() { document.querySelectorAll('.markdown table').forEach(function (table) {
    if (table.dataset.ready) return;
    table.dataset.ready = '1';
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
  }); }
  setupSort();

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

  // 소문자로 바꾸되 글자 수를 지킨다(찾은 위치를 원래 글에 그대로 쓴다).
  function fold(s) {
    var low = s.toLowerCase();
    return low.length === s.length ? low : s.replace(/[A-Z]/g, function (c) { return c.toLowerCase(); });
  }
  function split(q) {
    return fold(q).split(/\s+/).filter(function (t, i, all) { return t && all.indexOf(t) === i; });
  }
  // 글에서 찾은 말이 있는 곳들 [시작, 끝]. 겹치면 하나로 합친다.
  function spots(text, terms) {
    var low = fold(text), found = [];
    terms.forEach(function (t) {
      for (var i = low.indexOf(t); i >= 0; i = low.indexOf(t, i + t.length)) found.push([i, i + t.length]);
    });
    found.sort(function (a, b) { return a[0] - b[0]; });
    return found.reduce(function (out, s) {
      var last = out[out.length - 1];
      if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]); else out.push(s);
      return out;
    }, []);
  }
  function marked(el, text, terms) {
    var at = 0;
    spots(text, terms).forEach(function (s) {
      var m = document.createElement('mark'); m.textContent = text.slice(s[0], s[1]);
      el.append(text.slice(at, s[0]), m);
      at = s[1];
    });
    el.append(text.slice(at));
    return el;
  }
  function snippet(text, terms) {
    var first = spots(text, terms)[0];
    var s = first ? Math.max(0, first[0] - 30) : 0, e = (first ? first[1] : 30) + 50;
    return (s ? '…' : '') + text.slice(s, e) + (e < text.length ? '…' : '');
  }

  // 문서 하나에서 보여 줄 절을 고른다. 찾는 말이 문서 어딘가에 모두 있어야 한다.
  function searchDoc(d, terms) {
    var title = fold(d.t), whole = fold(d.x);
    var has = function (text) { return terms.filter(function (t) { return text.indexOf(t) >= 0; }); };
    if (has(title + '\n' + whole).length < terms.length) return null;
    var count = function (text) { return terms.reduce(function (n, t) { return n + text.split(t).length - 1; }, 0); };
    var parts = (d.s || [['', '', 0]]).map(function (s, i, all) {
      var text = d.x.slice(s[2], i + 1 < all.length ? all[i + 1][2] : undefined).trim();
      var name = i ? s[1] : d.t, low = fold(text);
      if (text === name || text.indexOf(name + ' ') === 0) text = text.slice(name.length).trim(); // 제목은 따로 보인다
      // 문서 제목에만 있는 말은 문서 첫머리에서만 센다.
      var own = has(i ? low : title + '\n' + low).length;
      return { id: s[0], name: s[1], text: text, own: own,
        all: own > 0 && has(title + '\n' + low).length === terms.length,
        score: count(low) + 10 * has(fold(name)).length };
    });
    var best = parts.filter(function (p) { return p.all; });
    // 찾는 말이 여러 절에 흩어져 있으면 가장 많이 나오는 절 하나를 보인다.
    if (!best.length) best = parts.filter(function (p) { return p.own; }).sort(function (a, b) { return b.own - a.own || b.score - a.score; }).slice(0, 1);
    best.sort(function (a, b) { return b.score - a.score; });
    return { d: d, parts: best.slice(0, 3), score: 10 * has(title).length + count(whole) };
  }

  var chosen = -1, shown = null; // 방향키로 고른 결과, 지금 목록을 만든 검색어
  function choose(n) {
    var all = results.querySelectorAll('[role="option"]');
    chosen = n;
    all.forEach(function (li, i) { li.setAttribute('aria-selected', i === n ? 'true' : 'false'); });
    if (all[n]) { input.setAttribute('aria-activedescendant', all[n].id); all[n].scrollIntoView({ block: 'nearest' }); }
    else input.removeAttribute('aria-activedescendant');
  }
  function toggle(open) {
    results.hidden = !open;
    input.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open) choose(-1);
  }

  function show(hits, q) {
    results.innerHTML = '';
    shown = q; choose(-1);
    var terms = split(q), n = 0;
    if (!terms.length) { toggle(false); return; }
    if (!hits.length) {
      var li = document.createElement('li');
      li.className = 'empty'; li.textContent = '찾은 문서가 없습니다.';
      results.append(li);
    }
    hits.slice(0, 12).forEach(function (h) {
      h.parts.forEach(function (part) {
        var li = document.createElement('li');
        li.id = 'search-' + n++; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', 'false');
        var a = document.createElement('a');
        a.tabIndex = -1;
        // find는 도착한 페이지가 읽고 주소에서 바로 지운다.
        a.href = ROOT + h.d.u + '?find=' + encodeURIComponent(q) + (part.id ? '#' + encodeURIComponent(part.id) : '');
        a.append(marked(document.createElement('strong'), h.d.t, terms));
        if (part.name) { var s = marked(document.createElement('span'), part.name, terms); s.className = 'sec'; a.append(s); }
        a.append(marked(document.createElement('span'), snippet(part.text, terms), terms));
        li.append(a); results.append(li);
      });
    });
    toggle(true);
  }

  function search() {
    loadIndex().then(function (docs) {
      var q = input.value.trim(), terms = split(q);
      if (q === shown) { toggle(!!terms.length); return; }
      show(terms.length ? docs.map(function (d) { return searchDoc(d, terms); }).filter(Boolean)
        .sort(function (a, b) { return b.score - a.score; }) : [], q);
    });
  }
  input.addEventListener('input', search);
  input.addEventListener('focus', function () { if (input.value.trim()) search(); });
  input.addEventListener('keydown', function (e) {
    if (e.isComposing) return; // 한글이나 한자를 조합하는 중에 누른 키
    if (e.key === 'Escape') { input.value = ''; show([], ''); closeSearch(true); return; }
    var links = results.hidden ? [] : results.querySelectorAll('a');
    if (!links.length) return;
    if (e.key === 'Enter') { e.preventDefault(); links[Math.max(chosen, 0)].click(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); choose((chosen + 1) % links.length); }
    if (e.key === 'ArrowUp') { e.preventDefault(); choose(chosen > 0 ? chosen - 1 : links.length - 1); }
  });
  // 지금 문서 안의 결과면 새로 열지 않고 그 자리로 간다(바꿔 둔 js run 값이 남는다). 이전 판을 보는 중이면 새로 연다.
  results.addEventListener('click', function (e) {
    var a = e.target.closest('a');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if (a.pathname !== location.pathname || body.classList.contains('tm-old')) return;
    e.preventDefault();
    var q = new URLSearchParams(a.search).get('find');
    history.pushState(null, '', location.pathname + a.hash);
    toggle(false); closeSearch(false); input.blur();
    findInPage(q);
  });

  // ------------------------------------------------------------ 찾은 말 칠하기
  // 본문을 고치지 않는 CSS Custom Highlight로 칠한다. 지원하지 않는 브라우저에서는 이동만 한다.
  var painted = window.Highlight && window.CSS && CSS.highlights;
  function clearFind() { if (painted) CSS.highlights.delete('rs-find'); }

  function findInPage(q) {
    var article = $('article.markdown'), terms = split(q || ''), nodes = [], text = '';
    clearFind();
    var walk = document.createTreeWalker(article, NodeFilter.SHOW_TEXT, { acceptNode: function (n) {
      return n.parentElement.closest('.anchor, .page-meta, .byline, .cited-by, dialog, script, style, svg, .math, .mermaid, [hidden]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    } });
    while (walk.nextNode()) { nodes.push({ node: walk.currentNode, at: text.length }); text += walk.currentNode.data; }
    var k = 0;
    var ranges = spots(text, terms).map(function (s) {
      var r = document.createRange();
      while (k + 1 < nodes.length && nodes[k + 1].at <= s[0]) k++;
      r.setStart(nodes[k].node, s[0] - nodes[k].at);
      while (k + 1 < nodes.length && nodes[k + 1].at < s[1]) k++;
      r.setEnd(nodes[k].node, s[1] - nodes[k].at);
      return r;
    });
    if (painted && ranges.length) {
      var paint = new Highlight();
      ranges.forEach(function (r) { paint.add(r); });
      CSS.highlights.set('rs-find', paint);
    }

    var id = decodeURIComponent(location.hash.slice(1));
    var start = id && document.getElementById(id);
    // 바로 옮긴다. 부드럽게 움직이는 동안에는 찾은 말의 위치를 잴 수 없다.
    if (start) start.scrollIntoView({ behavior: 'instant' }); else scrollTo({ top: 0, behavior: 'instant' });
    // 절이 길어 찾은 말이 화면 밖에 있으면 거기까지 내려간다. 접힌 「코드 보기」 안에만 있으면 편다.
    var heads = Array.prototype.slice.call(article.querySelectorAll('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id], .footnotes'));
    var next = heads.filter(function (h) {
      return start ? !h.contains(start) && start.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING : h.tagName !== 'H1';
    })[0];
    var inside = ranges.filter(function (r) {
      return (!start || r.comparePoint(start, 0) <= 0) && (!next || r.comparePoint(next, 0) > 0);
    });
    var seen = function (r) { return r.getClientRects().length > 0; };
    var target = inside.filter(seen)[0];
    if (!target && inside[0]) {
      var folded = inside[0].startContainer.parentElement.closest('details:not([open])');
      if (folded) { folded.open = true; target = seen(inside[0]) ? inside[0] : null; }
    }
    if (!target) return;
    var box = target.getBoundingClientRect();
    if (box.top < topbar.offsetHeight || box.bottom > innerHeight) scrollTo({ top: scrollY + box.top - innerHeight / 3, behavior: 'instant' });
  }

  (function () {
    var here = new URL(location.href), q = here.searchParams.get('find');
    if (q === null) return;
    // 복사하거나 인용할 주소에 검색어가 남지 않게 한다.
    here.searchParams.delete('find');
    history.replaceState(history.state, '', here);
    var moved = false, events = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    var stop = function () { moved = true; };
    events.forEach(function (n) { addEventListener(n, stop, { passive: true }); });
    var go = function () {
      events.forEach(function (n) { removeEventListener(n, stop); });
      if (!moved) findInPage(q); // 읽는 사람이 이미 움직였으면 화면을 옮기지 않는다
    };
    // 수식과 그림이 자리를 잡은 뒤에 옮긴다.
    if (document.readyState === 'complete') go(); else addEventListener('load', function () { setTimeout(go); });
  })();

  document.addEventListener('click', function (e) {
    if (e.target.closest('.search, [data-search-open]')) return;
    toggle(false);
    closeSearch(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') clearFind();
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

  // ------------------------------------------------------------ 타임머신
  // 판 목록과 판 데이터(_history/)는 버튼을 누르거나 ?v=<커밋> 주소로 들어왔을 때만 불러온다.
  // 이전 판을 볼 때 지금 본문은 떼어 두었다가 그대로 되돌린다(독자가 바꾼 js run 값도 남는다).
  (function () {
    var opener = $('[data-tm]');
    var wanted = new URLSearchParams(location.search).get('v');
    if (!opener) return;
    var article = $('article.markdown');
    var KEEP = '.byline, .page-meta, .cite, .tm-bar, .old-version';
    var RECENT = 30; // 목록에는 최근 판과 첫 판만 보인다. 나머지도 주소로는 열린다
    var LABEL = { major: '크게 재구성됨', minor: '작은 수정', first: '첫 판' };
    var index = null, panel = null, bar = null, live = null, current = null, diff = false, turn = 0, liveTheme = null;
    var changes = [], at = 0, nav = null, hold = null; // 바뀐 곳의 묶음, 지금 보는 곳, 막대의 이동 버튼
    var pageUrl = location.pathname;
    var make = function (tag, cls, text) { var el = document.createElement(tag); if (cls) el.className = cls; if (text) el.textContent = text; return el; };
    var themeNow = function () { return document.documentElement.dataset.theme || ''; };
    var getJson = function (name) {
      return fetch(new URL('_history/' + name, location.href)).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    };
    var getIndex = function () { return index ? Promise.resolve(index) : getJson('index.json?h=' + opener.dataset.tm).then(function (d) { return (index = d); }); };
    var find = function (v) { return index.versions.filter(function (x) { return v.length >= 7 && (x.v.indexOf(v) === 0 || v.indexOf(x.v) === 0); })[0]; };

    // 지금 문서에 수식이나 다이어그램이 없어도 이전 판에 있으면 그때 불러온다.
    var loading = {};
    function library(name) {
      return loading[name] = loading[name] || Promise.all(Object.keys(index.libs[name]).map(function (url) {
        return new Promise(function (done) {
          var css = /\.css$/.test(url), el = document.createElement(css ? 'link' : 'script');
          if (css) { el.rel = 'stylesheet'; el.href = url; } else el.src = url;
          el.integrity = index.libs[name][url]; el.crossOrigin = 'anonymous';
          el.onload = el.onerror = done;
          document.head.appendChild(el);
        });
      }));
    }
    function decorate() {
      setupFilters();
      setupSort();
      if ($('.math:not(.rendered)', article)) (window.katex ? Promise.resolve() : library('math')).then(window.rsRenderMath);
      if ($('pre.mermaid', article)) (window.mermaid ? Promise.resolve() : library('mermaid')).then(window.rsRenderMermaid);
    }

    function clear(into) {
      var top = true;
      Array.prototype.slice.call(article.childNodes).forEach(function (n) {
        if (n.nodeType === 1 && n.matches(KEEP)) { top = false; return; }
        if (into) (top ? into.head : into.tail).appendChild(n); else n.remove();
      });
    }
    function toc() {
      var html = live.toc;
      if (current) {
        var ul = make('ul');
        article.querySelectorAll('h2[id], h3[id]').forEach(function (h) {
          if (h.closest('del')) return;
          var copy = h.cloneNode(true);
          copy.querySelectorAll('.anchor, .footnote-ref, del').forEach(function (x) { x.remove(); });
          var li = make('li', 'l' + h.tagName[1]), a = make('a', '', copy.textContent.trim());
          a.href = '#' + h.id; li.append(a); ul.append(li);
        });
        html = ul.children.length ? '<p class="toc-title">이 문서의 목차</p>' + ul.outerHTML : '';
      }
      [$('.toc'), $('[data-fab-toc]')].forEach(function (el) { if (el) el.innerHTML = html; });
    }
    function checks() {
      document.querySelectorAll('[data-tm-diff]').forEach(function (c) { c.checked = diff; });
      if (panel) panel.querySelectorAll('[data-v]').forEach(function (b) {
        if (b.dataset.v === (current || index.versions[0]).v) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      });
    }
    function diffBox() {
      var label = make('label'), box = make('input');
      box.type = 'checkbox'; box.dataset.tmDiff = ''; box.checked = diff;
      box.addEventListener('change', function () { diff = box.checked; view(current || index.versions[0], false); });
      label.append(box, '변경 내용 표시');
      return label;
    }

    // 바뀐 곳: 같은 문단·항목·행 안의 표시는 한 곳이다. 사이에 그대로인 내용이 없으면
    // 같은 표나 목록에서 이어진 표시와, 뺀 글 바로 뒤에 더한 글도 한 곳으로 묶는다.
    function findChanges() {
      var UNIT = 'p, li, tr, figcaption, h1, h2, h3, h4, h5, h6', LIST = 'table, ul, ol', groups = [], last = null;
      article.querySelectorAll('ins, del').forEach(function (el) {
        if (el.closest(KEEP) || el.parentElement.closest('ins, del') || !(el.textContent.trim() || el.firstElementChild)) return;
        var joined = false;
        if (last) {
          var unit = el.closest(UNIT);
          joined = !!unit && unit === last.closest(UNIT);
          var list = el.closest(LIST);
          var replaced = el.tagName === 'INS' && groups[groups.length - 1].every(function (x) { return x.tagName === 'DEL'; });
          if (!joined && (replaced || (list && list === last.closest(LIST)))) {
            var range = document.createRange();
            range.setStartAfter(last); range.setEndBefore(el);
            var between = range.cloneContents();
            between.querySelectorAll(KEEP + ', .anchor, .footnote-backref').forEach(function (x) { x.remove(); });
            joined = !between.textContent.trim() && !between.querySelector('img, svg, hr');
          }
        }
        if (joined) groups[groups.length - 1].push(el); else groups.push([el]);
        last = el;
      });
      return groups;
    }
    function release() { if (hold) hold(); hold = null; }
    function go(i) {
      release();
      article.querySelectorAll('.tm-now').forEach(function (el) { el.classList.remove('tm-now'); });
      at = (i + changes.length) % changes.length;
      changes[at].forEach(function (el) { el.classList.add('tm-now'); });
      nav.firstChild.textContent = '변경 ' + changes.length + '곳 중 ' + (at + 1) + '번째';
      var target = changes[at][0];
      var show = function () {
        target.style.scrollMarginTop = bar.offsetHeight + 'px'; // 위에 붙는 막대에 가리지 않게
        target.scrollIntoView({ block: 'start', inline: 'nearest' });
      };
      show();
      // 다이어그램과 수식이 늦게 그려져 자리가 밀리면 다시 맞춘다. 독자가 움직이면 그만둔다.
      if (!window.ResizeObserver) return;
      var watch = new ResizeObserver(show), events = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
      var timer = setTimeout(release, 3000);
      hold = function () {
        watch.disconnect(); clearTimeout(timer);
        events.forEach(function (e) { removeEventListener(e, release, true); });
      };
      events.forEach(function (e) { addEventListener(e, release, { capture: true, passive: true }); });
      watch.observe(article);
    }
    function navBox() {
      var box = make('div', 'tm-nav'), text = make('span');
      text.setAttribute('role', 'status');
      box.append(text);
      [['이전', '↑', -1], ['다음', '↓', 1]].forEach(function (d) {
        var b = make('button', '', d[1] + ' ' + d[0]);
        b.type = 'button'; b.setAttribute('aria-label', d[0] + ' 변경');
        b.addEventListener('click', function () { go(at + d[2]); });
        box.append(b);
      });
      return box;
    }

    function address(v, push) {
      var url = new URL(location.href);
      if (v) url.searchParams.set('v', v); else url.searchParams.delete('v');
      if (push && url.href !== location.href) history.pushState(null, '', url);
    }
    function restore(push) {
      turn++;
      release();
      changes = [];
      address(null, push);
      if (live) {
        clear();
        article.prepend(live.head);
        article.append(live.tail);
        current = null;
        toc();
        // 이전 판을 보는 동안 테마가 바뀌었으면 테마 색으로 그리는 것을 다시 그린다.
        if (liveTheme !== themeNow()) { window.rsRenderMermaid(); if ($('.js-run')) window.rsJsRun(); }
        live = null;
      }
      if (bar) { bar.remove(); bar = null; }
      body.classList.remove('tm-old');
      checks();
    }

    // 최신 판은 살아 있는 본문을 그대로 보인다. 변경 내용을 표시할 때만 비교한 글로 바꾼다.
    function view(x, push) {
      var newest = x === index.versions[0];
      if (newest && !diff) return restore(push);
      var mine = ++turn;
      return getJson(x.v + '.json?h=' + x.h).then(function (d) {
        if (mine !== turn) return;
        release();
        if (!live) {
          live = { head: document.createDocumentFragment(), tail: document.createDocumentFragment(), toc: ($('.toc') || {}).innerHTML || '' };
          liveTheme = themeNow();
          clear(live);
        } else clear();
        var t = document.createElement('template');
        t.innerHTML = diff && d.diff ? d.diff : d.html;
        // 제목은 정보 줄 위에 둔다. 비교할 때는 지워진 옛 제목도 새 제목 바로 아래에 붙인다.
        var titles = document.createDocumentFragment();
        for (var h1 = t.content.firstElementChild; h1 && h1.tagName === 'H1' && (!titles.children.length || h1.querySelector(':scope > del:only-child')); h1 = t.content.firstElementChild) titles.append(h1);
        article.prepend(titles);
        current = x;
        if (!bar) {
          bar = make('div', 'tm-bar');
          var text = make('span'); text.setAttribute('role', 'status');
          var back = make('button', '', '최신 판으로'); back.type = 'button';
          back.addEventListener('click', function () { diff = false; restore(true); opener.focus({ preventScroll: true }); });
          nav = navBox();
          bar.append(text, nav, diffBox(), back);
          $('.page-meta', article).after(bar);
        }
        article.append(t.content);
        var note = !diff ? '' : x.label === 'major' ? ' · 크게 재구성되어 변경 내용을 색칠하지 않음' : x.label === 'first' ? ' · 첫 판이라 비교할 앞 판이 없음' : d.same ? ' · 화면에 보이는 글은 앞 판과 같음' : ' · 바로 앞 판과 비교';
        bar.firstChild.textContent = (newest ? '최신 판' : '이전 판을 보는 중') + ' · ' + x.date.slice(0, 10) + ' ' + x.date.slice(11, 16) + ' · ' + x.title + note;
        body.classList.toggle('tm-old', !newest);
        address(newest ? null : x.v, push);
        toc();
        checks();
        changes = diff && d.diff ? findChanges() : [];
        nav.hidden = !changes.length;
        decorate();
        if (!changes.length) return;
        // 좁은 화면에서는 판 목록이 본문을 덮으므로 닫고 이동 버튼으로 넘긴다.
        if (panel && !panel.hidden && matchMedia('(max-width: 860px)').matches) {
          close();
          nav.lastChild.focus({ preventScroll: true });
        }
        go(0);
      }).catch(function () { if (mine === turn) message('이 판을 불러오지 못했습니다.'); });
    }
    function message(text) {
      var p = make('p', 'tm-bar', text);
      p.setAttribute('role', 'alert');
      $('.page-meta', article).after(p);
      setTimeout(function () { p.remove(); }, 6000);
    }

    function build() {
      panel = make('aside', 'tm');
      panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', '타임머신: 문서의 이전 판');
      var head = make('div', 'tm-head'), shut = make('button', 'icon-btn', '✕');
      shut.type = 'button'; shut.setAttribute('aria-label', '타임머신 닫기'); shut.addEventListener('click', close);
      head.append(make('strong', '', '타임머신'), shut);
      var list = make('div', 'tm-list'), all = index.versions, day = '', ul = null;
      var skipped = all.length - RECENT - 1;
      all.forEach(function (x, i) {
        if (skipped > 0 && i >= RECENT && i < all.length - 1) {
          if (i === RECENT) {
            var more = make('p', 'tm-more'), a = make('a', '', '그 사이의 판 ' + skipped + '개는 GitHub 변경 이력에서 보기');
            a.href = 'https://github.com/' + REPO + '/commits/main/' + DOC.split('/').map(encodeURIComponent).join('/');
            a.target = '_blank'; a.rel = 'noopener'; more.append(a); list.append(more); day = '';
          }
          return;
        }
        if (x.date.slice(0, 10) !== day) {
          day = x.date.slice(0, 10);
          ul = make('ul'); list.append(make('h3', '', day), ul);
        }
        var li = make('li'), b = make('button', x.label === 'minor' ? 'minor' : '');
        b.type = 'button'; b.dataset.v = x.v;
        b.append(make('time', '', x.date.slice(11, 16)), x.title);
        if (i === 0) b.append(make('span', 'tm-tag', '최신'));
        if (LABEL[x.label]) b.append(make('span', 'tm-tag', LABEL[x.label]));
        b.addEventListener('click', function () { view(x, true); });
        li.append(b); ul.append(li);
      });
      list.addEventListener('keydown', function (e) {
        var step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        var items = Array.prototype.slice.call(list.querySelectorAll('[data-v]')), at = items.indexOf(document.activeElement);
        if (!step || at < 0) return;
        e.preventDefault();
        (items[at + step] || items[at]).focus();
      });
      panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
      panel.append(head, diffBox(), list);
      panel.hidden = true;
      body.append(panel);
    }
    function close() { panel.hidden = true; body.classList.remove('tm-open'); opener.setAttribute('aria-expanded', 'false'); opener.focus({ preventScroll: true }); }
    opener.addEventListener('click', function () {
      if (panel && !panel.hidden) return close();
      getIndex().then(function () {
        if (!panel) build();
        checks();
        panel.hidden = false;
        body.classList.add('tm-open');
        opener.setAttribute('aria-expanded', 'true');
        $('[aria-current]', panel).focus({ preventScroll: true });
      }).catch(function () { message('판 목록을 불러오지 못했습니다.'); });
    });

    function open(v, first) {
      getIndex().then(function () {
        var x = find(v.toLowerCase());
        if (x) return Promise.resolve(view(x, false)).then(function () {
          // 이전 판은 늦게 불러오므로 주소에 적힌 절(#…)로 직접 간다.
          var h = first && current && document.getElementById(decodeURIComponent(location.hash.slice(1)));
          if (h) { h.style.scrollMarginTop = bar.offsetHeight + 'px'; h.scrollIntoView(); }
        });
        restore(false);
        message('주소에 적힌 판(' + v.slice(0, 10) + ')이 없어 최신 판을 보입니다.');
      }).catch(function () { message('판 목록을 불러오지 못했습니다.'); });
    }
    addEventListener('popstate', function () {
      if (location.pathname !== pageUrl) return;
      var v = new URLSearchParams(location.search).get('v');
      if (v && !(current && current.v === v)) open(v); else if (!v && current && body.classList.contains('tm-old')) { diff = false; restore(false); }
    });
    if (wanted) open(wanted, true);
  })();

  // ------------------------------------------------------------ 제안하기
  var dialog = $('[data-fb]');
  if (!dialog) return; // 접수처가 없는 사이트
  var form = $('[data-fb-form]');
  var countBadges = document.querySelectorAll('[data-fb-count]'); // 제안하기 버튼과 접힌 버튼
  var issuesBox = $('[data-fb-issues]');
  var list = $('[data-fb-list]');
  var CACHE_KEY = 'rs-open-issues:' + REPO;
  var CACHE_MS = 5 * 60 * 1000;


  var box = modal(dialog, $('[data-fb-close]'));
  function openDialog() {
    box.open();
    if (!form.hidden) form.elements.body.focus();
  }

  // 문장을 골라 제안하기: 본문에서 글을 고르면 그 아래에 버튼을 띄우고, 고른 글을 폼의 인용 칸에 넣는다.
  // 인용문, 가까운 제목, 보고 있던 판은 보낼 때 제안 내용 앞에 붙이므로 접수처는 달라지지 않는다.
  var article = $('article.markdown');
  var quoteBox = $('[data-fb-quote]');
  var BODY_MAX = 10000; // 접수처의 한도(relay의 LIMITS.body)
  var QUOTE_MAX = 1000;
  var quote = null, picked = null;
  var picker = document.createElement('button');
  picker.type = 'button'; picker.className = 'pick'; picker.hidden = true; picker.textContent = '이 문장에 제안하기';
  body.append(picker);

  // 고른 글. 각주 번호, 제목의 # 링크, 그림, 비교 화면에서 뺀 글은 넣지 않고 수식은 TeX로 적는다.
  function plain(node, pre) {
    if (node.nodeType === 3) return pre ? node.data : node.data.replace(/\s+/g, ' ');
    if (node.nodeType === 1) {
      if (node.matches('.anchor, .cited-by, .footnote-ref, .footnote-backref, .byline, .page-meta, .tm-bar, .old-version, dialog, del, script, style, svg, input:not(.task input), select, textarea')) return '';
      if (node.matches('.task input')) return node.checked ? '[x] ' : '[ ] ';
      if (node.matches('br')) return '\n';
      if (node.matches('.katex')) {
        var tex = $('annotation', node);
        return tex ? '$' + tex.textContent + '$' : ($('.katex-html', node) || node).textContent;
      }
      pre = pre || node.matches('pre');
    }
    var text = Array.prototype.map.call(node.childNodes, function (n) { return plain(n, pre); }).join('');
    if (node.nodeType !== 1) return text;
    if (node.matches('td, th')) return text.trim() + (node.nextElementSibling ? ' | ' : '');
    return node.matches('p, li, tr, h1, h2, h3, h4, h5, h6, div, pre, blockquote, figcaption, ul, ol, table, section') ? '\n' + text + '\n' : text;
  }

  function pick() {
    var sel = getSelection();
    if (!sel.rangeCount || sel.isCollapsed) return null;
    var range = sel.getRangeAt(0), box = range.commonAncestorContainer;
    if (box.nodeType !== 1) box = box.parentElement;
    if (!box || !article.contains(box) || box.closest('dialog, .byline, .page-meta, .tm-bar, .old-version')) return null;
    var text = plain(range.cloneContents(), !!box.closest('pre')).split('\n').map(function (l) { return l.trim(); }).filter(Boolean).join('\n');
    if (!text) return null;
    if (text.length > QUOTE_MAX) text = text.slice(0, QUOTE_MAX).trim() + '…';
    // 고른 글을 담은 절의 제목. 비교 화면에서 지워진 제목은 id가 없어 걸리지 않는다.
    var heading = null;
    article.querySelectorAll('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]').forEach(function (h) {
      if (range.comparePoint(h, 0) <= 0) heading = h;
    });
    var meta = $('.page-meta', article), old = body.classList.contains('tm-old') && new URLSearchParams(location.search).get('v');
    var page = location.origin + location.pathname;
    return {
      range: range.cloneRange(),
      text: text,
      heading: heading ? plain(heading).trim() : document.title.split(' · ')[0],
      hash: heading ? '#' + encodeURIComponent(heading.id) : '',
      page: old ? page + '?v=' + old : page,
      version: old ? old.slice(0, 7) : meta.dataset.version,
      versionUrl: old ? page + '?v=' + old : meta.dataset.versionUrl
    };
  }

  function place() {
    var rects = picked.range.getClientRects(), r = rects[rects.length - 1];
    if (!r) { picker.hidden = true; return; }
    picker.hidden = false;
    // 손가락으로 고르면 글 아래에 손잡이가 나오므로 더 띄운다.
    var gap = matchMedia('(pointer: coarse)').matches ? 32 : 8;
    var top = Math.min(r.bottom + gap, innerHeight - picker.offsetHeight - 8);
    var left = Math.min(Math.max(r.right - picker.offsetWidth / 2, 8), document.documentElement.clientWidth - picker.offsetWidth - 8);
    picker.style.top = top + scrollY + 'px';
    picker.style.left = left + scrollX + 'px';
  }
  var dragging = false, pickTimer = 0;
  function refresh() {
    clearTimeout(pickTimer);
    pickTimer = setTimeout(function () {
      if (dragging || dialog.open) return;
      picked = pick();
      if (picked) place(); else picker.hidden = true;
    }, 200);
  }
  document.addEventListener('selectionchange', refresh);
  document.addEventListener('pointerdown', function (e) { if (e.pointerType === 'mouse' && e.target !== picker) dragging = true; });
  ['pointerup', 'pointercancel', 'dragend'].forEach(function (name) {
    document.addEventListener(name, function () { if (dragging) { dragging = false; refresh(); } });
  });
  addEventListener('resize', function () { if (!picker.hidden) place(); });
  picker.addEventListener('mousedown', function (e) { e.preventDefault(); }); // 누르는 동안 선택이 풀리지 않게
  // 버튼은 문서 맨 끝에 있으므로, 글을 고른 뒤 Tab을 누르면 바로 그리로 보낸다.
  document.addEventListener('keydown', function (e) {
    if (picker.hidden || dialog.open) return;
    if (e.key === 'Escape') picker.hidden = true;
    if (e.key === 'Tab' && !e.shiftKey && document.activeElement !== picker) { e.preventDefault(); picker.focus({ preventScroll: true }); }
  });

  // GitHub에서 서식, 태그, 목록으로 읽히지 않게 한다.
  function escapeMd(text) {
    return text.replace(/[\\`*_{}\[\]<>#|~$&]/g, '\\$&').replace(/^([-+=])/gm, '\\$1').replace(/^(\d+)([.)])/gm, '$1\\$2');
  }
  function mdLink(text, url) {
    return '[' + escapeMd(text) + '](' + url.replace(/[()@]/g, function (c) { return '%' + c.charCodeAt(0).toString(16); }) + ')';
  }
  function quoted() {
    if (!quote) return '';
    return escapeMd(quote.text).split('\n').map(function (l) { return '> ' + l; }).join('\n>\n')
      + '\n\n위치: ' + mdLink(quote.heading, quote.page + quote.hash)
      + (quote.version ? ' · 판 ' + mdLink(quote.version, quote.versionUrl + (/^https:\/\/github\.com\//.test(quote.versionUrl) ? '' : quote.hash)) : '') + '\n\n';
  }
  function setQuote(q) {
    quote = q;
    quoteBox.hidden = !q;
    form.elements.body.maxLength = BODY_MAX - quoted().length;
    if (!q) return;
    $('blockquote', quoteBox).textContent = q.text;
    $('.note', quoteBox).textContent = '「' + q.heading + '」' + (q.version ? ' · 판 ' + q.version : '');
  }
  $('[data-fb-unquote]').addEventListener('click', function () { setQuote(null); form.elements.body.focus(); });
  picker.addEventListener('click', function () {
    setQuote(picked);
    status.textContent = '';
    picker.hidden = true;
    openDialog();
  });

  $('[data-fb-open]').addEventListener('click', openDialog);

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
    // 인용문만 있는 제안이 되지 않게 한다.
    if (!form.elements.body.value.trim()) { status.textContent = '제안 내용을 적어 주세요.'; form.elements.body.focus(); return; }
    var payload = {
      repo: REPO,
      doc_path: DOC,
      page_url: location.origin + location.pathname,
      page_title: document.title.split(' · ')[0],
      body: quoted() + form.elements.body.value.trim(),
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
      setQuote(null);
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
