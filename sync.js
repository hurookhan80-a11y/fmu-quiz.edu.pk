/* FMU Quiz — optional account sync (Supabase).
   Guest mode is untouched: if supabase-config.js is empty this file
   does nothing at all. When configured, students may optionally sign
   in by email link (or GitHub); their existing local progress (fmuQuizV1:
   mistakes, bookmarks, stats, FSRS revision queue, weak areas)
   syncs to their own row in public.user_progress (RLS protected).
   The quiz never waits for the network and never blocks on login. */
(function () {
  "use strict";

  var STORE_KEY = "fmuQuizV1";
  var SYNC_TS_KEY = "fmuQuizSyncTs";
  var RELOADED_KEY = "fmuQuizSyncReloaded";

  function isPlainObject(v) { return !!v && typeof v === "object" && !Array.isArray(v); }
  function unionArr(a, b) {
    var out = [], seen = {};
    (Array.isArray(a) ? a : []).concat(Array.isArray(b) ? b : []).forEach(function (k) {
      if (typeof k === "string" && !seen[k]) { seen[k] = true; out.push(k); }
    });
    return out;
  }
  function maxNum(a, b) {
    a = typeof a === "number" ? a : 0; b = typeof b === "number" ? b : 0;
    return Math.max(a, b);
  }
  /* Merge two saved-progress objects without losing either side:
     mistakes/bookmarks union, per-question attempts take the max,
     FSRS queue keeps the card reviewed most recently (later due wins
     only as a tiebreak), stats take max counters. */
  function mergeProgress(local, remote) {
    local = isPlainObject(local) ? local : {};
    remote = isPlainObject(remote) ? remote : {};
    var out = {};
    out.bank = local.bank || remote.bank;
    out.mistakes = unionArr(local.mistakes, remote.mistakes);
    out.bookmarks = unionArr(local.bookmarks, remote.bookmarks);
    out.picks = Object.assign({}, remote.picks || {}, local.picks || {});
    out.hashes = Object.assign({}, remote.hashes || {}, local.hashes || {});
    var ls = isPlainObject(local.stats) ? local.stats : {};
    var rs = isPlainObject(remote.stats) ? remote.stats : {};
    out.stats = Object.assign({}, rs, ls);
    ["attempted", "correct", "wrong"].forEach(function (k) { out.stats[k] = maxNum(ls[k], rs[k]); });
    var ld = isPlainObject(local.dash) ? local.dash : {};
    var rd = isPlainObject(remote.dash) ? remote.dash : {};
    var attempts = {};
    [rd.attempts, ld.attempts].forEach(function (src) {
      if (!isPlainObject(src)) return;
      Object.keys(src).forEach(function (k) {
        var v = src[k]; if (!isPlainObject(v)) return;
        var cur = attempts[k] || { seen: 0, right: 0, wrong: 0, last: "" };
        cur.seen = maxNum(cur.seen, v.seen);
        cur.right = maxNum(cur.right, v.right);
        cur.wrong = maxNum(cur.wrong, v.wrong);
        if (String(v.last || "") > String(cur.last || "")) cur.last = v.last;
        attempts[k] = cur;
      });
    });
    var queue = {};
    [rd.queue, ld.queue].forEach(function (src) {
      if (!isPlainObject(src)) return;
      Object.keys(src).forEach(function (k) {
        var v = src[k]; if (!isPlainObject(v)) return;
        var cur = queue[k];
        if (!cur) { queue[k] = v; return; }
        var curRev = typeof cur.lastReview === "number" ? cur.lastReview : 0;
        var newRev = typeof v.lastReview === "number" ? v.lastReview : 0;
        if (newRev > curRev || (newRev === curRev && (v.due || 0) > (cur.due || 0))) queue[k] = v;
      });
    });
    out.dash = {
      attempts: attempts,
      queue: queue,
      days: Object.assign({}, rd.days || {}, ld.days || {}),
      sessions: Array.isArray(ld.sessions) && ld.sessions.length ? ld.sessions : (rd.sessions || []),
      opens: maxNum(ld.opens, rd.opens)
    };
    if (typeof local.theme === "boolean") out.theme = local.theme;
    else if (typeof remote.theme === "boolean") out.theme = remote.theme;
    return out;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { mergeProgress: mergeProgress };
  }
  if (typeof window === "undefined" || typeof document === "undefined") return;

  var cfg = window.FMU_SUPABASE || {};
  if (!cfg.url || !cfg.anonKey) return; /* feature off: guest site unchanged */

  function readLocal() {
    try { return JSON.parse(window.localStorage.getItem(STORE_KEY) || "null"); }
    catch (e) { return null; }
  }
  function writeLocal(data) {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch (e) {}
  }

  var client = null, user = null, lastPushedHash = "", pushTimer = null;

  function setStatus(text) {
    var el = document.getElementById("syncStatus");
    if (el) el.textContent = text;
  }
  function renderCard() {
    var host = document.getElementById("viewDashboard");
    if (!host || document.getElementById("syncCard")) return;
    var card = document.createElement("div");
    card.id = "syncCard";
    card.style.cssText = "border:1px solid var(--line);border-radius:14px;background:var(--surface);padding:16px;margin:18px 0;";
    card.innerHTML =
      '<h3 style="margin:0 0 6px;font-size:18px;">Save progress on every device</h3>' +
      '<p style="margin:0 0 12px;color:var(--muted);font-size:14.5px;">Optional. Sign in to sync bookmarks, mistakes, weak areas and your revision queue on every device. The quiz works fully without signing in.</p>' +
      '<p id="syncStatus" style="margin:0 0 12px;font-size:14.5px;font-weight:600;"></p>' +
      '<div id="syncSignInBox">' +
      '<input id="syncEmail" type="email" placeholder="Your email" autocomplete="email" style="padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg,transparent);color:inherit;font-size:15px;max-width:100%;margin:0 8px 8px 0;">' +
      '<button class="btn primary" id="syncEmailBtn" type="button">Email me a sign-in link</button> ' +
      '<button class="btn" id="syncSignInBtn" type="button">Sign in with GitHub</button></div>' +
      '<button class="btn" id="syncSignOutBtn" type="button" hidden>Sign out</button>';
    var body = document.getElementById("dashboardBody");
    if (body && body.parentNode === host) host.insertBefore(card, body.nextSibling);
    else host.appendChild(card);
    document.getElementById("syncSignInBtn").addEventListener("click", signIn);
    document.getElementById("syncEmailBtn").addEventListener("click", signInEmail);
    document.getElementById("syncSignOutBtn").addEventListener("click", signOut);
    updateCard();
  }
  function updateCard() {
    var inBtn = document.getElementById("syncSignInBox");
    var outBtn = document.getElementById("syncSignOutBtn");
    if (!inBtn || !outBtn) return;
    if (user) {
      inBtn.hidden = true; outBtn.hidden = false;
      setStatus("Signed in" + (user.email ? " as " + user.email : "") + " — progress syncs automatically.");
    } else {
      inBtn.hidden = false; outBtn.hidden = true;
      setStatus("Not signed in. Your progress is saved on this device only.");
    }
  }
  function signIn() {
    if (!client) return;
    client.auth.signInWithOAuth({
      provider: "github",
      options: { redirectTo: window.location.origin + window.location.pathname }
    }).then(function (res) {
      if (res && res.error) setStatus("GitHub sign-in is not available yet. Please use the email link.");
    }).catch(function () { setStatus("GitHub sign-in is not available yet. Please use the email link."); });
  }
  function signInEmail() {
    if (!client) return;
    var el = document.getElementById("syncEmail");
    var email = el ? String(el.value || "").trim() : "";
    if (!email || email.indexOf("@") < 1) { setStatus("Please enter your email first."); return; }
    setStatus("Sending sign-in link...");
    client.auth.signInWithOtp({
      email: email,
      options: { emailRedirectTo: window.location.origin + window.location.pathname }
    }).then(function (res) {
      if (res && res.error) setStatus("Could not send the link. Please try again in a little while.");
      else setStatus("Check your email and tap the sign-in link. It opens this site signed in.");
    }).catch(function () { setStatus("Could not send the link. Please try again."); });
  }
  function signOut() {
    if (!client) return;
    client.auth.signOut().then(function () { user = null; updateCard(); });
  }
  function push() {
    if (!client || !user) return;
    var data = readLocal();
    if (!data) return;
    var hash = JSON.stringify(data);
    if (hash === lastPushedHash) return;
    client.from("user_progress").upsert({
      user_id: user.id,
      data: data,
      updated_at: new Date().toISOString()
    }).then(function (res) {
      if (!res.error) {
        lastPushedHash = hash;
        try { window.localStorage.setItem(SYNC_TS_KEY, String(Date.now())); } catch (e) {}
      }
    }).catch(function () { /* offline: next change retries */ });
  }
  function schedulePush() {
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(push, 2500);
  }
  function pullAndMerge() {
    if (!client || !user) return;
    client.from("user_progress").select("data,updated_at").eq("user_id", user.id).maybeSingle()
      .then(function (res) {
        if (res.error || !res.data || !isPlainObject(res.data.data)) { push(); return; }
        var local = readLocal() || {};
        var merged = mergeProgress(local, res.data.data);
        var changed = JSON.stringify(merged) !== JSON.stringify(local);
        if (changed) {
          writeLocal(merged);
          lastPushedHash = "";
          /* Reload once so the app picks up merged progress everywhere. */
          try {
            if (!window.sessionStorage.getItem(RELOADED_KEY)) {
              window.sessionStorage.setItem(RELOADED_KEY, "1");
              window.location.reload();
              return;
            }
          } catch (e) {}
        }
        push();
      }).catch(function () { /* offline: guest progress stays local */ });
  }
  function watchLocalChanges() {
    var last = "";
    try { last = window.localStorage.getItem(STORE_KEY) || ""; } catch (e) {}
    setInterval(function () {
      var cur = "";
      try { cur = window.localStorage.getItem(STORE_KEY) || ""; } catch (e) {}
      if (cur !== last) { last = cur; schedulePush(); }
    }, 4000);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") push();
    });
  }
  function boot() {
    var s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
    s.onload = function () {
      try {
        client = window.supabase.createClient(cfg.url, cfg.anonKey);
      } catch (e) { return; }
      renderCard();
      client.auth.getSession().then(function (res) {
        user = res && res.data && res.data.session ? res.data.session.user : null;
        updateCard();
        if (user) pullAndMerge();
      }).catch(function () {});
      client.auth.onAuthStateChange(function (_event, session) {
        var was = !!user;
        user = session ? session.user : null;
        updateCard();
        if (user && !was) pullAndMerge();
      });
      watchLocalChanges();
    };
    s.onerror = function () { /* CDN blocked: site keeps working as guest */ };
    document.head.appendChild(s);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
