// PRINTING PRESS DEFUSER - ゲームロジック
(function () {
  "use strict";

  // ---------- 定数 ----------
  var TIME_LIMIT = 180;              // 秒
  var BOMB_COUNT = 6;
  var MAX_WRONG = 3;                 // 3回目の誤答で爆発
  var DIFFICULTY_PLAN = [1, 1, 2, 2, 3, 3]; // 前半初級→中盤中級→後半上級
  var DIFF_NAME = { 1: "初級", 2: "中級", 3: "上級" };
  var EXPLOSION_FRAMES = [1, 2, 3, 4].map(function (n) { return "assets/explosion_frame_" + n + ".png"; });

  // ---------- DOM ----------
  var $ = function (id) { return document.getElementById(id); };
  var stage = $("stage");
  var els = {
    timeVal: $("timeVal"), countVal: $("countVal"), bombs: $("bombs"),
    qmeta: $("qmeta"), qtext: $("qtext"), feedback: $("feedback"),
    statusMsg: $("statusMsg"), boom: $("boom"), flash: $("flash"),
    clearInfo: $("clearInfo"), overReason: $("overReason"), overDetail: $("overDetail")
  };
  var answerBtns = Array.prototype.slice.call(document.querySelectorAll(".ans"));

  // ---------- 状態 ----------
  // state: "title" | "playing" | "clear" | "gameover"
  var G = {
    state: "title",
    ending: false,     // 爆発演出中など、終了処理に入った
    locked: false,     // 回答後の二重判定防止
    endAt: 0,          // タイマー終了時刻(ms)
    timeLeft: TIME_LIMIT,
    current: 0,
    bombs: [],         // {status: "armed"|"defused"|"exploded", wrong, q}
    usedIds: [],       // 出題済み問題ID（1ゲーム内）
    runId: 0           // リトライ時に古いsetTimeoutを無効化する
  };

  // ---------- ユーティリティ ----------
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function later(ms, fn) {
    var id = G.runId;
    setTimeout(function () { if (id === G.runId) fn(); }, ms);
  }
  function fmtTime(sec) {
    var s = Math.max(0, Math.ceil(sec));
    return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2);
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }

  // 日本語を単語の途中で改行させない：BudouXで文節に分け、
  // 各文節を改行しない<span class="ph">で包み、文節の境界にだけ<wbr>を入れる。
  // BudouXが長すぎる1文節を返した場合は「・」の後でも区切る。
  // それでも1行に収まらない長い文節（PH_MAX字超）は通常の折り返しに任せる。
  var phraser = window.BudouxJa || null;
  var PH_MAX = 14;
  function splitPhrases(text) {
    var out = [];
    phraser.parse(text).forEach(function (seg) {
      if (seg.length <= PH_MAX) { out.push(seg); return; }
      seg.replace(/・/g, "・\n").split("\n").forEach(function (s) { if (s) out.push(s); });
    });
    return out;
  }
  function phrase(el) {
    if (!phraser || !el) return el;
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [], n;
    while ((n = walker.nextNode())) {
      if (n.parentNode.classList && n.parentNode.classList.contains("ph")) continue; // 処理済み
      if (n.nodeValue.trim()) nodes.push(n);
    }
    nodes.forEach(function (t) {
      var frag = document.createDocumentFragment();
      splitPhrases(t.nodeValue).forEach(function (seg, i) {
        if (i) frag.appendChild(document.createElement("wbr"));
        if (seg.length <= PH_MAX) {
          var sp = document.createElement("span");
          sp.className = "ph";
          sp.textContent = seg;
          frag.appendChild(sp);
        } else {
          frag.appendChild(document.createTextNode(seg));
        }
      });
      t.parentNode.replaceChild(frag, t);
    });
    return el;
  }
  function setText(el, text) { el.textContent = text; return phrase(el); }

  // 選択肢をシャッフルし、正解indexを追従させたコピーを返す
  function prepareQuestion(q) {
    var order = shuffle([0, 1, 2, 3]);
    return {
      id: q.id, question: q.question, category: q.category, difficulty: q.difficulty,
      explanation: q.explanation,
      options: order.map(function (i) { return q.options[i]; }),
      correctIndex: order.indexOf(q.correctIndex)
    };
  }

  // 難易度計画に沿って重複なしで出題
  function pickQuestions() {
    var pool = (window.QUESTIONS || []).filter(function (q) {
      return q && q.options && q.options.length === 4 && q.correctIndex >= 0 && q.correctIndex < 4;
    });
    var byDiff = {};
    pool.forEach(function (q) { (byDiff[q.difficulty] = byDiff[q.difficulty] || []).push(q); });
    Object.keys(byDiff).forEach(function (k) { byDiff[k] = shuffle(byDiff[k]); });
    var used = {};
    return DIFFICULTY_PLAN.map(function (d) {
      var list = byDiff[d] || [];
      var q = list.shift();
      if (!q) { // 該当難易度が足りない場合は未使用の問題から補充
        q = shuffle(pool).filter(function (x) { return !used[x.id]; })[0];
      }
      used[q.id] = true;
      return prepareQuestion(q);
    });
  }

  // ---------- 画面状態 ----------
  function setState(s) {
    G.state = s;
    if (s !== "playing") stage.classList.remove("busy");
    stage.classList.remove("state-title", "state-playing", "state-clear", "state-gameover");
    stage.classList.add("state-" + s);
  }

  // ---------- ゲーム開始/リトライ（全初期化） ----------
  function startGame() {
    G.runId++;
    G.ending = false;
    G.locked = false;
    G.current = 0;
    G.timeLeft = TIME_LIMIT;
    var qs = pickQuestions();
    G.usedIds = qs.map(function (q) { return q.id; });
    G.bombs = qs.map(function (q) { return { status: "armed", wrong: 0, q: q }; });
    G.endAt = performance.now() + TIME_LIMIT * 1000;

    stage.classList.remove("warn30", "warn10", "stopped", "safe-mode", "shake", "busy");
    els.boom.style.display = "none";
    els.feedback.className = "";
    els.feedback.innerHTML = "";
    setState("playing");
    renderHud();
    renderBombs();
    showQuestion();
    setStatus("爆弾 1 の解除を開始せよ");
  }

  function setStatus(msg) { setText(els.statusMsg, msg); }

  // ---------- 描画 ----------
  function renderHud() {
    els.timeVal.textContent = fmtTime(G.timeLeft);
    var n = G.bombs.filter(function (b) { return b.status === "defused"; }).length;
    els.countVal.textContent = n;
  }

  function renderBombs() {
    var html = "";
    G.bombs.forEach(function (b, i) {
      var cls = "bomb " + b.status + (i === G.current && b.status === "armed" && G.state === "playing" ? " current" : "");
      var tag = b.status === "defused" ? "SAFE" : b.status === "exploded" ? "BOOM" : (i === G.current ? "ACTIVE" : "ARMED");
      var pips = "";
      for (var k = 0; k < MAX_WRONG; k++) pips += '<span class="pip' + (k < b.wrong ? " on" : "") + '"></span>';
      html += '<div class="' + cls + '" data-i="' + i + '"><div class="img"></div>' +
        '<div class="label">BOMB ' + (i + 1) + '</div><div class="tag">' + tag + '</div>' +
        '<div class="pips" title="誤答数">' + pips + '</div></div>';
    });
    els.bombs.innerHTML = html;
  }

  function showQuestion() {
    var b = G.bombs[G.current];
    var q = b.q;
    els.qmeta.innerHTML = '<span class="diff d' + q.difficulty + '">' + DIFF_NAME[q.difficulty] + "</span>" +
      "BOMB " + (G.current + 1) + "/" + BOMB_COUNT + "　｜　" + esc(q.category);
    phrase(els.qmeta);
    setText(els.qtext, q.question);
    answerBtns.forEach(function (btn, i) {
      setText(btn.querySelector(".txt"), q.options[i]);
      btn.disabled = false;
      btn.classList.remove("wrong", "correct");
    });
    els.feedback.className = "";
    els.feedback.innerHTML = '<span class="head">誤答残り ' + (MAX_WRONG - 1 - b.wrong) + ' 回まで許容</span><br>正しい選択肢を選んで起爆回路を切断せよ。';
    phrase(els.feedback);
    G.locked = false;
    stage.classList.remove("busy");
  }

  // ---------- 回答処理 ----------
  function answer(i) {
    if (G.state !== "playing" || G.ending || G.locked) return;
    var btn = answerBtns[i];
    if (!btn || btn.disabled) return;
    G.locked = true; // 二重判定防止
    stage.classList.add("busy");

    var b = G.bombs[G.current];
    if (i === b.q.correctIndex) {
      onCorrect(b, btn);
    } else {
      onWrong(b, btn);
    }
  }

  function onCorrect(b, btn) {
    b.status = "defused";
    btn.classList.add("correct");
    answerBtns.forEach(function (x) { x.disabled = true; });
    els.feedback.className = "ok";
    els.feedback.innerHTML = '<span class="head">◎ 正解！ BOMB ' + (G.current + 1) + ' 解除</span><br>' + esc(b.q.explanation);
    phrase(els.feedback);
    setStatus("BOMB " + (G.current + 1) + " DEFUSED");
    renderHud();
    renderBombs();

    var allDone = G.bombs.every(function (x) { return x.status === "defused"; });
    if (allDone) {
      G.ending = true; // ここでタイマー停止
      later(1300, gameClear);
      return;
    }
    later(1700, function () {
      G.current++;
      renderBombs();
      showQuestion();
      setStatus("爆弾 " + (G.current + 1) + " の解除を開始せよ");
    });
  }

  function onWrong(b, btn) {
    b.wrong++;
    btn.disabled = true;
    btn.classList.add("wrong");
    flash("red");
    renderBombs();

    if (b.wrong >= MAX_WRONG) {
      // 3回目の誤答：爆発→即ゲームオーバー
      G.ending = true;
      b.status = "exploded";
      answerBtns.forEach(function (x) { x.disabled = true; });
      els.feedback.className = "ng";
      els.feedback.innerHTML = '<span class="head">× 3回目の誤答 ― 起爆！</span>';
      phrase(els.feedback);
      setStatus("BOMB " + (G.current + 1) + " EXPLODED");
      renderBombs();
      var bombEl = els.bombs.children[G.current];
      explodeAt(bombEl, 900, function () { gameOver("bomb"); });
      return;
    }
    els.feedback.className = "ng";
    els.feedback.innerHTML = '<span class="head">× 誤答 ' + b.wrong + '/' + MAX_WRONG + '</span><br>' +
      (b.wrong === MAX_WRONG - 1 ? "警告：次に間違えると爆発する！" : "起爆カウンターが進んだ。別の選択肢を試せ。");
    phrase(els.feedback);
    setStatus("WARNING: 誤答 " + b.wrong + "/" + MAX_WRONG);
    later(450, function () { G.locked = false; stage.classList.remove("busy"); });
  }

  // ---------- 演出 ----------
  function flash(kind) {
    els.flash.className = "";
    void els.flash.offsetWidth; // アニメーション再始動
    els.flash.className = kind;
  }

  function shake() {
    stage.classList.remove("shake");
    void stage.offsetWidth;
    stage.classList.add("shake");
  }

  // 指定要素の中心で爆発フレームを再生（画像が無くても色付き矩形で進行）
  function explodeAt(el, duration, done) {
    var sr = stage.getBoundingClientRect();
    var scale = sr.width / stage.offsetWidth; // 横960 / 縦540 どちらでも
    var r = el ? el.getBoundingClientRect() : sr;
    var size = Math.max(160, Math.min(380, (r.width / scale) * 1.3));
    var cx = (r.left - sr.left + r.width / 2) / scale;
    var cy = (r.top - sr.top + r.height / 2) / scale;
    var bm = els.boom;
    bm.style.width = bm.style.height = size + "px";
    bm.style.left = (cx - size / 2) + "px";
    bm.style.top = (cy - size / 2) + "px";
    bm.style.display = "block";
    flash("white");
    shake();
    var f = 0;
    var id = G.runId;
    var timer = setInterval(function () {
      if (id !== G.runId) { clearInterval(timer); return; }
      bm.style.backgroundImage = "url(" + EXPLOSION_FRAMES[f % EXPLOSION_FRAMES.length] + ")";
      f++;
    }, 110);
    later(duration, function () {
      clearInterval(timer);
      done && done();
    });
  }

  // ---------- 終了 ----------
  function gameClear() {
    G.ending = true;
    stage.classList.remove("warn30", "warn10");
    stage.classList.add("stopped", "safe-mode");
    setState("clear");
    renderBombs();
    var used = TIME_LIMIT - Math.max(0, G.timeLeft);
    var miss = G.bombs.reduce(function (s, b) { return s + b.wrong; }, 0);
    setText(els.clearInfo, "残り時間 " + fmtTime(G.timeLeft) + "（解除 " + Math.floor(used) + " 秒）／誤答 " + miss + " 回");
    setStatus("SYSTEM SAFE ― 全爆弾解除");
  }

  function gameOver(reason) {
    G.ending = true;
    els.boom.style.display = "none";
    setState("gameover");
    renderBombs();
    if (reason === "time") {
      setText(els.overReason, "TIME UP ― 印刷機が爆発した。（解除 " + G.bombs.filter(function (b) { return b.status === "defused"; }).length + "/6）");
    } else {
      setText(els.overReason, "BOMB " + (G.current + 1) + " が爆発した。（3回誤答）");
    }
    var q = G.bombs[G.current] && G.bombs[G.current].q;
    els.overDetail.innerHTML = q
      ? "Q. " + esc(q.question) + "<br>正解：<b>" + esc(q.options[q.correctIndex]) + "</b><br>" + esc(q.explanation)
      : "";
    phrase(els.overDetail);
    setStatus("GAME OVER");
  }

  function timeUp() {
    G.ending = true;
    G.timeLeft = 0;
    renderHud();
    answerBtns.forEach(function (x) { x.disabled = true; });
    G.bombs.forEach(function (b) { if (b.status === "armed") b.status = "exploded"; });
    renderBombs();
    els.feedback.className = "ng";
    els.feedback.innerHTML = '<span class="head">TIME UP ― 印刷機 臨界！</span>';
    phrase(els.feedback);
    explodeAt(document.getElementById("press"), 1200, function () { gameOver("time"); });
  }

  // ---------- メインループ（タイマー） ----------
  function loop(now) {
    if (G.state === "playing" && !G.ending) {
      G.timeLeft = (G.endAt - now) / 1000;
      if (G.timeLeft <= 0) {
        timeUp();
      } else {
        stage.classList.toggle("warn30", G.timeLeft <= 30);
        stage.classList.toggle("warn10", G.timeLeft <= 10);
        renderHud();
      }
    }
    requestAnimationFrame(loop);
  }

  // ---------- 入力 ----------
  answerBtns.forEach(function (btn) {
    btn.addEventListener("click", function () { answer(Number(btn.dataset.i)); });
  });
  $("btnStart").addEventListener("click", startGame);
  Array.prototype.forEach.call(document.querySelectorAll("[data-retry]"), function (b) {
    b.addEventListener("click", startGame);
  });
  document.addEventListener("keydown", function (e) {
    if (e.repeat) return;
    if (G.state === "playing") {
      var n = "1234".indexOf(e.key);
      if (n >= 0) { e.preventDefault(); answer(n); }
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      startGame();
    }
  });
  // ボタンにフォーカスが残ったままSpace/Enterで二重発火しないようにする
  document.addEventListener("mousedown", function (e) {
    if (e.target.closest && e.target.closest("button")) e.preventDefault();
  });

  // クリック時にカーソルを「切断」に切り替える（短いクリックでも見えるよう最低250ms表示）
  var PRESS_MIN_MS = 250;
  var pressStart = 0, pressTimer = 0;
  stage.addEventListener("pointerdown", function (e) {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    clearTimeout(pressTimer);
    pressStart = performance.now();
    stage.classList.add("pressing");
  });
  function releasePress() {
    if (!stage.classList.contains("pressing")) return;
    var rest = Math.max(0, PRESS_MIN_MS - (performance.now() - pressStart));
    clearTimeout(pressTimer);
    pressTimer = setTimeout(function () { stage.classList.remove("pressing"); }, rest);
  }
  window.addEventListener("pointerup", releasePress);
  window.addEventListener("pointercancel", releasePress);
  window.addEventListener("blur", releasePress);

  // ---------- レスポンシブ拡縮：横長 960x540 / 縦長 540x960 を自動切替 ----------
  function fit() {
    var portrait = window.innerHeight > window.innerWidth;
    stage.classList.toggle("portrait", portrait);
    var W = portrait ? 540 : 960, H = portrait ? 960 : 540;
    var s = Math.min(window.innerWidth / W, window.innerHeight / H);
    stage.style.setProperty("--scale", s);
  }
  window.addEventListener("resize", fit);
  fit();

  // ---------- 初期化 ----------
  Array.prototype.forEach.call(document.querySelectorAll(".lead, .rules li, .help, .help-touch, #screen-clear > p, #screen-over > p"), phrase);
  setState("title");
  G.bombs = []; for (var i = 0; i < BOMB_COUNT; i++) G.bombs.push({ status: "armed", wrong: 0, q: null });
  renderBombs();
  requestAnimationFrame(loop);

  // テスト・デバッグ用（ゲーム進行には不使用）
  window.__PPD = {
    G: G, answer: answer, start: startGame, phrase: phrase,
    setTimeLeft: function (sec) { G.endAt = performance.now() + sec * 1000; }
  };
})();
