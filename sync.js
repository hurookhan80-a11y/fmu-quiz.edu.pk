/* FMU Quiz — optional account sync (Supabase).
   Guest mode is untouched: if supabase-config.js is empty this file
   does nothing at all. When configured, students may optionally sign
   in with email + password or a magic email link; their existing local progress (fmuQuizV1:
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
  var authMode = "signin"; /* signin | signup | forgot | recovery | change */
  var busy = false;
  var EMAIL_KEY = "fmuQuizRememberEmail";

  function esc(v){return String(v||"").replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
  function $(id){return document.getElementById(id);}
  function setStatus(text, kind) {
    var el = $("syncStatus");
    if (!el) return;
    el.textContent = text || "";
    el.className = "sync-status" + (kind ? " sync-" + kind : "");
  }
  function rememberedEmail(){ try{return window.localStorage.getItem(EMAIL_KEY)||"";}catch(e){return"";} }
  function rememberEmail(email, on){
    try{ if(on && email) window.localStorage.setItem(EMAIL_KEY,email); else window.localStorage.removeItem(EMAIL_KEY);}catch(e){}
  }
  function validEmail(email){ return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); }
  function passwordScore(pw){
    var score=0;
    if(pw.length>=8)score++; if(pw.length>=12)score++;
    if(/[a-z]/.test(pw)&&/[A-Z]/.test(pw))score++;
    if(/\d/.test(pw))score++; if(/[^A-Za-z0-9]/.test(pw))score++;
    return score;
  }
  function friendlyError(error, fallback){
    var msg = String((error && error.message) || error || "").toLowerCase();
    if(msg.indexOf("invalid login credentials")>=0) return "Wrong email or password. Check both, or tap Forgot password.";
    if(msg.indexOf("email not confirmed")>=0) return "Your email is not confirmed yet. Open the confirmation email we sent, then sign in.";
    if(msg.indexOf("already registered")>=0 || msg.indexOf("already exists")>=0) return "This email already has an account. Sign in instead, or tap Forgot password.";
    if(msg.indexOf("password")>=0 && (msg.indexOf("short")>=0||msg.indexOf("weak")>=0||msg.indexOf("least")>=0)) return "Password is too short or too weak. Use at least 8 characters with letters and numbers.";
    if(msg.indexOf("rate limit")>=0 || msg.indexOf("too many")>=0) return "Too many tries. Please wait a few minutes, then try again.";
    if(msg.indexOf("network")>=0 || msg.indexOf("fetch")>=0) return "Network problem. Check your internet and try again.";
    if(msg.indexOf("expired")>=0 || msg.indexOf("invalid")>=0 && msg.indexOf("token")>=0) return "This link has expired. Please request a new one.";
    return fallback || "Something went wrong. Please try again.";
  }
  function setBusy(on, label){
    busy=on;
    ["syncPrimaryBtn","syncMagicBtn","syncForgotBtn","syncModeBtn","syncSignOutBtn"].forEach(function(id){
      var b=$(id); if(b) b.disabled=on;
    });
    var primary=$("syncPrimaryBtn");
    if(primary && label) primary.textContent=label;
    if(!on) updateCard();
  }
  function injectStyles(){
    if($("syncCardStyles")) return;
    var st=document.createElement("style"); st.id="syncCardStyles";
    st.textContent=[
      "#syncCard{border:1.5px solid var(--gold);border-radius:18px;background:var(--surface);padding:20px;margin:18px 0 22px;box-shadow:var(--shadow);}",
      "#syncCard h3{margin:0 0 6px;font-size:21px;line-height:1.25;}",
      ".sync-sub{margin:0 0 14px;color:var(--muted);font-size:14.5px;line-height:1.55;}",
      ".sync-badge{display:inline-block;background:var(--teal-soft);color:var(--teal);border-radius:999px;padding:4px 10px;font-size:12px;font-weight:800;margin-bottom:10px;}",
      "body.theme-dark .sync-badge{color:var(--gold-bright);}",
      ".sync-tabs{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 14px;}",
      ".sync-tab{font:inherit;font-weight:800;font-size:15px;padding:11px;border-radius:11px;border:1.5px solid var(--line);background:var(--surface-2);color:var(--muted);cursor:pointer;}",
      ".sync-tab.active{background:var(--teal);border-color:var(--teal);color:#fdf8ea;}",
      ".sync-field{margin:0 0 12px;} .sync-field label{display:block;font-size:13px;font-weight:800;color:var(--muted);margin:0 0 6px;}",
      ".sync-input{width:100%;font:inherit;font-size:16px;padding:13px 14px;border:1.5px solid var(--line);border-radius:11px;background:var(--bg);color:var(--ink);}",
      ".sync-input:focus{outline:2px solid var(--gold);outline-offset:1px;border-color:var(--gold);}",
      ".sync-pass-wrap{position:relative;} .sync-pass-wrap .sync-input{padding-right:74px;}",
      ".sync-show{position:absolute;right:6px;top:50%;transform:translateY(-50%);font:inherit;font-size:13px;font-weight:800;border:0;background:transparent;color:var(--teal);cursor:pointer;padding:8px;}",
      "body.theme-dark .sync-show{color:var(--gold-bright);}",
      ".sync-row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:2px 0 14px;font-size:14px;}",
      ".sync-remember{display:flex;align-items:center;gap:8px;color:var(--muted);font-weight:600;}",
      ".sync-link{font:inherit;font-size:14px;font-weight:800;border:0;background:transparent;color:var(--teal);cursor:pointer;padding:4px 0;text-decoration:underline;text-underline-offset:3px;}",
      "body.theme-dark .sync-link{color:var(--gold-bright);}",
      ".sync-actions{display:grid;gap:9px;} .sync-actions .btn{width:100%;}",
      ".sync-status{margin:12px 0 0;font-size:14.5px;font-weight:700;line-height:1.5;min-height:22px;}",
      ".sync-status.sync-ok{color:var(--good);} .sync-status.sync-err{color:var(--bad);}",
      ".sync-note{margin:12px 0 0;color:var(--muted);font-size:13px;line-height:1.55;}",
      ".sync-meter{height:7px;border-radius:99px;background:var(--surface-2);overflow:hidden;margin-top:8px;}",
      ".sync-meter-fill{height:100%;width:0%;background:var(--bad);transition:width .25s ease,background .25s ease;}",
      ".sync-strength{font-size:13px;color:var(--muted);margin-top:6px;font-weight:600;}",
      ".sync-signed{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;}",
      ".sync-avatar{width:42px;height:42px;border-radius:50%;background:var(--teal);color:#fdf8ea;display:grid;place-items:center;font-weight:800;font-size:18px;flex:0 0 auto;}",
      "@media(max-width:560px){#syncCard{padding:17px 14px;}}"
    ].join("\n");
    document.head.appendChild(st);
  }
  function cardHTML(){
    var email=esc(rememberedEmail());
    return ''+
    '<span class="sync-badge">Optional account</span>'+
    '<h3 id="syncTitle">Save progress on every device</h3>'+
    '<p class="sync-sub">Sign in to sync bookmarks, mistakes, weak areas and your revision queue. <strong>The quiz is free and works fully as a guest</strong> — no account needed.</p>'+
    '<div id="syncSignedBox" hidden></div>'+
    '<div id="syncAuthBox">'+
      '<div class="sync-tabs" role="tablist" aria-label="Account">'+
        '<button class="sync-tab" id="syncTabSignIn" type="button">Sign in</button>'+
        '<button class="sync-tab" id="syncTabSignUp" type="button">Create account</button>'+
      '</div>'+
      '<form id="syncForm" novalidate>'+
        '<div class="sync-field" id="syncEmailField"><label for="syncEmail">Email</label>'+
        '<input class="sync-input" id="syncEmail" type="email" placeholder="you@example.com" autocomplete="email" inputmode="email" value="'+email+'"></div>'+
        '<div class="sync-field" id="syncPassField"><label for="syncPassword" id="syncPassLabel">Password</label>'+
        '<div class="sync-pass-wrap"><input class="sync-input" id="syncPassword" type="password" placeholder="Your password" autocomplete="current-password">'+
        '<button class="sync-show" id="syncShowBtn" type="button" aria-label="Show password">Show</button></div>'+
        '<div id="syncStrengthBox" hidden><div class="sync-meter"><div class="sync-meter-fill" id="syncMeterFill"></div></div>'+
        '<div class="sync-strength" id="syncStrengthText">Use at least 8 characters, with letters and numbers.</div></div></div>'+
        '<div class="sync-field" id="syncConfirmField" hidden><label for="syncConfirm">Confirm new password</label>'+
        '<input class="sync-input" id="syncConfirm" type="password" placeholder="Type it again" autocomplete="new-password"></div>'+
        '<div class="sync-row" id="syncOptionsRow">'+
          '<label class="sync-remember"><input type="checkbox" id="syncRemember" '+(email?'checked':'checked')+'> Remember my email</label>'+
          '<button class="sync-link" id="syncForgotBtn" type="button">Forgot password?</button>'+
        '</div>'+
        '<div class="sync-actions">'+
          '<button class="btn primary" id="syncPrimaryBtn" type="submit">Sign in</button>'+
          '<button class="btn" id="syncMagicBtn" type="button">Email me a sign-in link instead</button>'+
        '</div>'+
      '</form>'+
      '<button class="sync-link" id="syncModeBtn" type="button" hidden>Back to sign in</button>'+
    '</div>'+
    '<p class="sync-status" id="syncStatus" role="status" aria-live="polite"></p>'+
    '<p class="sync-note">Security: never share your password or email sign-in link with anyone. Too many wrong tries are blocked for a few minutes automatically.</p>';
  }
  function renderCard() {
    if ($("syncCard")) return;
    injectStyles();
    var card = document.createElement("section");
    card.id = "syncCard";
    card.setAttribute("aria-label","Student account");
    card.innerHTML = cardHTML();
    var host = $("syncCardHost");
    var home = $("viewHome");
    if (host) host.appendChild(card);
    else if (home) home.insertBefore(card, home.children[3] || null);
    else return;
    $("syncTabSignIn").addEventListener("click",function(){setMode("signin");});
    $("syncTabSignUp").addEventListener("click",function(){setMode("signup");});
    $("syncForm").addEventListener("submit",function(ev){ev.preventDefault(); submitAuth();});
    $("syncMagicBtn").addEventListener("click", signInEmail);
    $("syncForgotBtn").addEventListener("click",function(){setMode("forgot");});
    $("syncModeBtn").addEventListener("click",function(){setMode(user?"change":"signin");});
    $("syncShowBtn").addEventListener("click",function(){
      var pw=$("syncPassword"); var show=pw.type==="password";
      pw.type=show?"text":"password"; this.textContent=show?"Hide":"Show";
      this.setAttribute("aria-label",show?"Hide password":"Show password");
    });
    $("syncPassword").addEventListener("input", updateStrength);
    updateCard();
  }
  function updateStrength(){
    var box=$("syncStrengthBox"); if(!box||box.hidden) return;
    var pw=$("syncPassword").value||""; var score=passwordScore(pw);
    var labels=["Too weak","Weak","Okay","Good","Strong","Very strong"];
    var colors=["var(--bad)","var(--bad)","var(--gold)","var(--gold)","var(--good)","var(--good)"];
    $("syncMeterFill").style.width=(score*20)+"%";
    $("syncMeterFill").style.background=colors[score];
    $("syncStrengthText").textContent=pw?("Password strength: "+labels[score]+". Use at least 8 characters, with letters and numbers."):"Use at least 8 characters, with letters and numbers.";
  }
  function setMode(mode){
    authMode=mode; setStatus(""); updateCard();
    var pw=$("syncPassword"); if(pw && mode!=="forgot") pw.focus({preventScroll:true});
  }
  function updateCard() {
    var authBox=$("syncAuthBox"), signedBox=$("syncSignedBox");
    if(!authBox||!signedBox) return;
    var title=$("syncTitle");
    if(user && authMode!=="recovery" && authMode!=="change"){
      authBox.hidden=true; signedBox.hidden=false;
      var initial=esc((user.email||"S").charAt(0).toUpperCase());
      signedBox.innerHTML='<div class="sync-signed"><div style="display:flex;align-items:center;gap:12px;min-width:0;">'+
        '<span class="sync-avatar" aria-hidden="true">'+initial+'</span><div style="min-width:0;">'+
        '<strong style="display:block;overflow-wrap:anywhere;">'+esc(user.email||"Signed in")+'</strong>'+
        '<span style="color:var(--muted);font-size:14px;">Progress syncs automatically on every device.</span></div></div>'+
        '<div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn" id="syncChangeBtn" type="button">Change password</button>'+
        '<button class="btn" id="syncSignOutBtn" type="button">Sign out</button></div></div>';
      $("syncChangeBtn").addEventListener("click",function(){setMode("change");});
      $("syncSignOutBtn").addEventListener("click",signOut);
      if(title) title.textContent="You are signed in";
      return;
    }
    signedBox.hidden=true; authBox.hidden=false;
    var tabs=document.querySelector(".sync-tabs");
    var emailField=$("syncEmailField"), passField=$("syncPassField"), confirmField=$("syncConfirmField");
    var options=$("syncOptionsRow"), magic=$("syncMagicBtn"), back=$("syncModeBtn");
    var primary=$("syncPrimaryBtn"), passLabel=$("syncPassLabel"), pw=$("syncPassword");
    $("syncTabSignIn").classList.toggle("active",authMode==="signin");
    $("syncTabSignUp").classList.toggle("active",authMode==="signup");
    tabs.hidden=!(authMode==="signin"||authMode==="signup");
    emailField.hidden=(authMode==="recovery"||authMode==="change");
    passField.hidden=(authMode==="forgot");
    confirmField.hidden=!(authMode==="recovery"||authMode==="change");
    options.hidden=!(authMode==="signin");
    magic.hidden=!(authMode==="signin");
    back.hidden=!(authMode==="forgot"||authMode==="change");
    back.textContent=authMode==="change"?"Cancel":"Back to sign in";
    $("syncStrengthBox").hidden=!(authMode==="signup"||authMode==="recovery"||authMode==="change");
    if(authMode==="signup"){title.textContent="Create your free account";primary.textContent="Create account";passLabel.textContent="Create a password";pw.autocomplete="new-password";pw.placeholder="At least 8 characters";}
    else if(authMode==="forgot"){title.textContent="Forgot your password?";primary.textContent="Email me a reset link";}
    else if(authMode==="recovery"){title.textContent="Set a new password";primary.textContent="Save new password";passLabel.textContent="New password";pw.autocomplete="new-password";pw.placeholder="At least 8 characters";}
    else if(authMode==="change"){title.textContent="Change your password";primary.textContent="Save new password";passLabel.textContent="New password";pw.autocomplete="new-password";pw.placeholder="At least 8 characters";}
    else{title.textContent="Save progress on every device";primary.textContent="Sign in";passLabel.textContent="Password";pw.autocomplete="current-password";pw.placeholder="Your password";}
    updateStrength();
  }
  function readEmail(){
    var email=String(($("syncEmail")||{}).value||"").trim().toLowerCase();
    if(!validEmail(email)){setStatus("Please enter a correct email address.","err");return "";}
    rememberEmail(email, $("syncRemember") ? $("syncRemember").checked : true);
    return email;
  }
  function readNewPassword(){
    var pw=String(($("syncPassword")||{}).value||"");
    var confirm=String(($("syncConfirm")||{}).value||"");
    if(pw.length<8){setStatus("Password must be at least 8 characters.","err");return "";}
    if(!/[A-Za-z]/.test(pw)||!/\d/.test(pw)){setStatus("Use letters and numbers in your password.","err");return "";}
    if((authMode==="recovery"||authMode==="change") && pw!==confirm){setStatus("Both passwords do not match. Type them again.","err");return "";}
    return pw;
  }
  function redirectUrl(){ return window.location.origin + window.location.pathname; }
  function submitAuth(){
    if(!client||busy) return;
    if(authMode==="forgot") return requestReset();
    if(authMode==="recovery"||authMode==="change") return saveNewPassword();
    var email=readEmail(); if(!email) return;
    var pw=String(($("syncPassword")||{}).value||"");
    if(authMode==="signup"){
      pw=readNewPassword(); if(!pw) return;
      setBusy(true,"Creating account...");
      client.auth.signUp({email:email,password:pw,options:{emailRedirectTo:redirectUrl()}})
      .then(function(res){
        setBusy(false);
        if(res.error){setStatus(friendlyError(res.error),"err");return;}
        var identities=res.data&&res.data.user?res.data.user.identities:null;
        if(identities&&identities.length===0){setStatus("This email already has an account. Sign in instead, or tap Forgot password.","err");setMode("signin");return;}
        if(res.data&&res.data.session){setStatus("Account created. You are signed in — progress will sync automatically.","ok");}
        else setStatus("Account created. Check your email and tap the confirmation link, then sign in here.","ok");
      }).catch(function(e){setBusy(false);setStatus(friendlyError(e),"err");});
      return;
    }
    if(!pw){setStatus("Please enter your password, or use the email sign-in link.","err");return;}
    setBusy(true,"Signing in...");
    client.auth.signInWithPassword({email:email,password:pw})
    .then(function(res){
      setBusy(false);
      if(res.error){setStatus(friendlyError(res.error),"err");return;}
      setStatus("Signed in. Your progress syncs automatically.","ok");
    }).catch(function(e){setBusy(false);setStatus(friendlyError(e),"err");});
  }
  function requestReset(){
    var email=readEmail(); if(!email) return;
    setBusy(true,"Sending reset link...");
    client.auth.resetPasswordForEmail(email,{redirectTo:redirectUrl()})
    .then(function(res){
      setBusy(false);
      if(res.error){setStatus(friendlyError(res.error),"err");return;}
      setStatus("Check your email and tap the reset link. It opens this site where you can set a new password.","ok");
    }).catch(function(e){setBusy(false);setStatus(friendlyError(e),"err");});
  }
  function saveNewPassword(){
    var pw=readNewPassword(); if(!pw) return;
    setBusy(true,"Saving password...");
    client.auth.updateUser({password:pw})
    .then(function(res){
      setBusy(false);
      if(res.error){setStatus(friendlyError(res.error,"Could not save the new password. Request a fresh reset link and try again."),"err");return;}
      authMode="signin";
      try{window.history.replaceState(null,"",window.location.pathname+window.location.search);}catch(e){}
      updateCard();
      setStatus("New password saved. You are signed in — use this password next time.","ok");
    }).catch(function(e){setBusy(false);setStatus(friendlyError(e),"err");});
  }
  function signInEmail() {
    if (!client||busy) return;
    var email=readEmail(); if(!email) return;
    setBusy(true,"Sending link...");
    client.auth.signInWithOtp({
      email: email,
      options: { emailRedirectTo: redirectUrl() }
    }).then(function (res) {
      setBusy(false);
      if (res && res.error) setStatus(friendlyError(res.error,"Could not send the link. Please try again in a little while."),"err");
      else setStatus("Check your email and tap the sign-in link. It opens this site signed in.","ok");
    }).catch(function (e) { setBusy(false); setStatus(friendlyError(e),"err"); });
  }
  function signOut() {
    if (!client||busy) return;
    setBusy(true);
    client.auth.signOut().then(function () {
      user=null; authMode="signin"; setBusy(false); updateCard();
      setStatus("Signed out. Your progress stays saved on this device.","ok");
    }).catch(function(){setBusy(false);});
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
    renderCard(); /* login preview is visible at the front of Home immediately */
    if (window.location.hash.indexOf("type=recovery") >= 0) {
      authMode = "recovery"; updateCard();
      setStatus("Reset link confirmed. Set your new password below.","ok");
    }
    var s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
    s.onload = function () {
      try {
        client = window.supabase.createClient(cfg.url, cfg.anonKey, {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
      } catch (e) { return; }
      renderCard();
      client.auth.getSession().then(function (res) {
        user = res && res.data && res.data.session ? res.data.session.user : null;
        updateCard();
        if (user && authMode !== "recovery") pullAndMerge();
      }).catch(function () {});
      if (window.location.hash.indexOf("type=recovery") >= 0) authMode = "recovery";
      client.auth.onAuthStateChange(function (event, session) {
        var was = !!user;
        user = session ? session.user : null;
        if (event === "PASSWORD_RECOVERY") {
          authMode = "recovery"; updateCard();
          setStatus("Reset link confirmed. Set your new password below.","ok");
          var card=$("syncCard"); if(card) card.scrollIntoView({behavior:"smooth",block:"start"});
          return;
        }
        updateCard();
        if (user && !was && authMode !== "recovery") pullAndMerge();
      });
      watchLocalChanges();
    };
    s.onerror = function () { /* CDN blocked: site keeps working as guest */ };
    document.head.appendChild(s);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
