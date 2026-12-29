(function () {
        "use strict";

        var LETTERS = ["A", "B", "C", "D", "E"];
        var CHECK_SVG =
          '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
        var CROSS_SVG =
          '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
        var QUESTION_SECONDS = 60;
        var SUBJECTS = ["Gross Anatomy", "Physiology", "Biochemistry"];
        var CHAPTER_SUBJECTS = ["General Anatomy", "Gross Anatomy", "Physiology", "Biochemistry", "Histology", "Embryology", "Community Medicine", "Pathology", "Pharmacology", "Forensic Medicine", "Microbiology"];
        var BOOK_SHORT = {
          "Guyton and Hall, 14th ed.": "Guyton",
          "Moore — Clinically Oriented Anatomy (KLM)": "KLM",
          "Lippincott Illustrated Reviews: Biochemistry (8th ed.)": "Lippincott",
          "Harper's Illustrated Biochemistry (32nd ed.)": "Harper's",
          "Laiq Hussain — Medical Histology (9th ed.)": "Laiq Hussain",
          "Moore — The Developing Human": "Developing Human",
          "Satyanarayana — Textbook of Biochemistry (6th ed.)": "Satyanarayana",
          "Park — Textbook of Preventive and Social Medicine (26th ed.)": "Park",
          "Langman's Medical Embryology (15th ed.)": "Langman",
          "Robbins Basic Pathology (10th ed.)": "Robbins",
          "Katzung — Basic & Clinical Pharmacology (15th ed.)": "Katzung",
          "Reddy — Essentials of Forensic Medicine and Toxicology (35th ed.)": "Reddy",
          "Ananthanarayan & Paniker — Textbook of Microbiology (10th ed.)": "Ananthanarayan"
        };
        /* Chapter label for one question. Anatomy is arranged by BD Chaurasia,
           with the KLM reference kept after it; otherwise "Book Ch. N: Title".
           Items whose chapter could not be confirmed are labelled, never guessed. */
        function chapterLabel(item) {
          if (item.chapter == null) return "Chapter not confirmed yet";
          if (item.subject === "Gross Anatomy" && item.chapter_bd) {
            return item.chapter_bd + (item.chapter_klm ? " · " + item.chapter_klm : "");
          }
          if (item.subject === "Gross Anatomy" && item.chapter_klm) {
            return item.chapter_klm;
          }
          var book = BOOK_SHORT[item.chapter_book] || item.chapter_book || "";
          return (book ? book + " " : "") + "Ch. " + item.chapter + (item.chapter_title ? ": " + item.chapter_title : "");
        }
        function parseBdRef(bd) {
          var m = String(bd || "").match(/^BD Chaurasia Vol\. (\d+), Ch\. (\d+):\s*(.*)$/);
          if (!m) return null;
          return { vol: Number(m[1]), chapter: Number(m[2]), title: m[3] };
        }
        /* "Past paper" for the per-chapter filter: a real paper label, not the
           "Send-up / Prof" original-bank label. Practice-bank items never count. */
        function isPastPaper(item, ref) {
          return ref.b === "m" && !!item.paper && item.paper !== "Send-up / Prof";
        }
        /* Chapter groups for one subject. Anatomy is grouped by its existing
           BD Chaurasia reference only; every other subject keeps the previous
           book/chapter grouping. Each group: {book, chapter, title, refs,
           paperRefs, unverified}. */
        function chapterGroups(subject) {
          var groups = {};
          var order = [];
          [["m", MCQ_BANK], ["p", PRACTICE_BANK]].forEach(function (pair) {
            pair[1].forEach(function (item, i) {
              if (item.subject !== subject) return;
              var ref = { b: pair[0], i: i };
              var bd = subject === "Gross Anatomy" && item.chapter != null ? parseBdRef(item.chapter_bd) : null;
              var key = item.chapter == null ? "unverified" : bd ? "BD|" + bd.vol + "|" + bd.chapter + "|" + bd.title : (item.chapter_book || "") + "|" + item.chapter;
              var g = groups[key];
              if (!g) {
                g = {
                  key: key,
                  book: bd ? "BD Chaurasia" : item.chapter_book,
                  chapter: bd ? bd.chapter : item.chapter,
                  title: bd ? bd.title : item.chapter_title,
                  anatomyBd: !!bd,
                  bdVol: bd ? bd.vol : null,
                  bdChapter: bd ? bd.chapter : null,
                  bdTitle: bd ? bd.title : null,
                  bdLabel: bd ? item.chapter_bd : null,
                  refs: [],
                  paperRefs: [],
                  unverified: item.chapter == null
                };
                groups[key] = g;
                order.push(g);
              }
              g.refs.push(ref);
              if (isPastPaper(item, ref)) g.paperRefs.push(ref);
            });
          });
          order.sort(function (a, b) {
            if (a.unverified !== b.unverified) return a.unverified ? 1 : -1;
            if (a.anatomyBd && b.anatomyBd) {
              if (a.bdVol !== b.bdVol) return a.bdVol - b.bdVol;
              return a.bdChapter - b.bdChapter;
            }
            if (a.book !== b.book) return a.book < b.book ? -1 : 1;
            return a.chapter - b.chapter;
          });
          return order;
        }
        /* Distinct BD Chaurasia references inside one KLM chapter, as a short
           "Vol. 1 Ch. 2–11" style summary (one KLM chapter spans several BD
           chapters, so a single BD reference would mislead). */
        function bdSummary(group) {
          var seen = {};
          var vols = {};
          group.refs.forEach(function (ref) {
            var bd = itemOf(ref).chapter_bd;
            if (!bd || seen[bd]) return;
            seen[bd] = true;
            var m = bd.match(/Vol\. (\d+), Ch\. (\d+)/);
            if (!m) return;
            var v = m[1];
            (vols[v] = vols[v] || []).push(Number(m[2]));
          });
          var parts = Object.keys(vols).sort(function (a, b) { return a - b; }).map(function (v) {
            var chs = vols[v].sort(function (a, b) { return a - b; });
            return "Vol. " + v + " Ch. " + (chs.length === 1 ? chs[0] : chs[0] + "–" + chs[chs.length - 1]);
          });
          return parts.length ? "BD Chaurasia " + parts.join("; ") : "";
        }
        function distinctBdRefs(group) {
          var seen = {};
          var out = [];
          group.refs.forEach(function (ref) {
            var bd = itemOf(ref).chapter_bd;
            if (bd && !seen[bd]) { seen[bd] = true; out.push(bd); }
          });
          return out;
        }
        function distinctKlmRefs(group) {
          var seen = {};
          var out = [];
          group.refs.forEach(function (ref) {
            var klm = itemOf(ref).chapter_klm;
            if (klm && !seen[klm]) { seen[klm] = true; out.push(klm); }
          });
          return out;
        }

        var els = {};
        [
          "viewWelcome", "welcomeStep1", "welcomeStep2", "welcomeStep3", "welcomeNextOne", "welcomeNextTwo",
          "welcomeSkipOne", "welcomeSkipTwo", "welcomeSkipThree", "welcomeStartBtn", "viewHome", "viewTiming", "viewQuiz", "viewResult", "viewReview", "viewMistakes",
          "viewStats", "viewSend", "viewDashboard", "dashboardBody", "dashboardBtn", "dashboardHomeBtn", "homeBtn", "themeToggle", "themeLabel", "themeIcon", "searchInput", "searchResults",
          "timingQuizTitle", "timingImmediate", "timingEnd", "timingContinueBtn",
          "pastTotal", "pastList", "practiceTotal", "practiceList", "overviewQuestions", "overviewPapers",
          "paperSelect", "subjectSelect", "timerOptions", "filteredCount", "startFilteredBtn", "paperList", "paperBrowseCount",
          "chapterSubjects", "chapterPanel", "chapterSearchInput", "chapterSearchResults",
          "resumeCard", "resumeTitle", "resumeMeta", "resumeBtn", "resumeDiscardBtn",
          "bookmarksCard", "bookmarksCount", "mistakesCard", "mistakesCount", "statsCard", "statsSummary", "reviewCard",
          "pillTimer", "timerText", "pillCorrect", "pillWrong", "pillAttempted",
          "progressFill", "finishEarly", "focusModeBtn", "quizTopic", "qCard", "qTimeoutBanner", "qNum", "qText", "qOptions",
          "bookmarkBtn", "bookmarkLabel", "qExplain", "eAns", "eText", "qTimeout", "qSource", "qChapter", "qRefKey", "qPaper", "prevBtn", "nextBtn",
          "resultTopic", "resultPct", "resultPctLabel", "statTotal", "statAttempted", "statCorrect",
          "statWrong", "statAccuracy", "statSkipped", "resultMsg", "resultBreakdown", "fullReview", "reviewBtn", "retryResultMistakesBtn",
          "downloadResultMistakesBtn", "downloadNoteResult",
          "restartBtn", "changeTopicBtn", "reviewSub", "rNum", "rText",
          "rOptions", "rAns", "rText2", "rSource", "rChapter", "rRefKey", "rPaper", "rPrevBtn", "rNextBtn",
          "backToResultBtn", "mistakesSub", "mistakesList", "retryMistakesBtn",
          "downloadMistakesBtn", "downloadNoteMistakes", "clearMistakesBtn", "mistakesHomeBtn", "stAttempted", "stCorrect",
          "stWrong", "stAccuracy", "statsBySubject", "statsByPaper", "resetStatsBtn", "statsHomeBtn",
          "reviewName", "reviewText", "copyReviewBtn", "copyNote", "sendHomeBtn",
          "copyEmailBtn", "emailCopyNote", "quizMateLauncher", "quizMatePanel", "quizMateClose", "quizMateMessages", "quizMateForm", "quizMateInput"
        ].forEach(function (id) { els[id] = document.getElementById(id); });

        
        // Reference Key (Deep-Link Textbook Index): verified book/chapter per permanent ID.
        // No entry = nothing extra shown. Never invent a section or page number.
        function referenceFor(item) {
          try {
            var data = (typeof REFERENCE_KEY !== "undefined") ? REFERENCE_KEY : window.REFERENCE_KEY;
            if (!data || !data.entries || !item || !item.id) return null;
            return data.entries[item.id] || null;
          } catch (e) { return null; }
        }
        function referenceText(ref) {
          var parts = [ref.book, "Chapter " + ref.chapter + ": " + ref.chapterTitle];
          if (ref.section) parts.push("Section: " + ref.section);
          if (ref.bdRef) {
            parts.push("Also in " + ref.bdRef);
            if (ref.bdPage) parts.push("BD Page " + ref.bdPage);
          } else if (ref.page) {
            parts.push("Page " + ref.page);
          }
          return parts.join(" — ");
        }
        function renderReferenceKey(container, item) {
          if (!container) return;
          container.innerHTML = "";
          var ref = referenceFor(item);
          if (!ref) { container.hidden = true; return; }
          container.hidden = false;
          var btn = document.createElement("button");
          btn.type = "button"; btn.className = "refkey-btn";
          btn.textContent = "📖 Reference Key — where to read this";
          btn.setAttribute("aria-expanded", "false");
          var detail = document.createElement("div");
          detail.className = "refkey-detail";
          var strong = document.createElement("strong");
          strong.textContent = "Read: ";
          detail.appendChild(strong);
          detail.appendChild(document.createTextNode(referenceText(ref)));
          var note = document.createElement("div");
          note.className = "refkey-read";
          note.textContent = (ref.page || ref.bdPage) ? "Open this chapter at the page shown and read the topic around it." : "Open this chapter in your book and read the topic of this question.";
          detail.appendChild(note);
          btn.addEventListener("click", function () {
            var open = detail.classList.toggle("open");
            btn.setAttribute("aria-expanded", open ? "true" : "false");
          });
          container.appendChild(btn);
          container.appendChild(detail);
        }
        function referenceKeyHtml(item) {
          var ref = referenceFor(item);
          if (!ref) return "";
          return '<div class="refkey"><div class="refkey-detail open"><strong>📖 Reference Key — Read:</strong> ' + escapeHtml(referenceText(ref)) + "</div></div>";
        }

        var VIEW_IDS = ["viewWelcome", "viewHome", "viewTiming", "viewQuiz", "viewResult", "viewReview", "viewMistakes", "viewStats", "viewSend", "viewDashboard"];
        var selectedSeconds = QUESTION_SECONDS;
        var selectedFeedbackMode = "immediate";
        var pendingQuiz = null;
        var currentViewId = "viewWelcome";

        function setTheme(isDark) {
          document.body.classList.toggle("theme-dark", isDark);
          document.body.classList.toggle("theme-light", !isDark);
          document.documentElement.style.colorScheme = isDark ? "dark" : "light";
          els.themeToggle.setAttribute("aria-pressed", isDark ? "true" : "false");
          els.themeToggle.title = isDark ? "Switch to Sunlight mode" : "Switch to Dark mode";
          els.themeLabel.textContent = isDark ? "Dark" : "Sunlight";
          els.themeIcon.innerHTML = isDark
            ? '<path d="M21 12.8A8.5 8.5 0 1 1 11.2 3 6.7 6.7 0 0 0 21 12.8z"/>'
            : '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.66 6.34l1.41-1.41"/>';
        }
        els.themeToggle.addEventListener("click", function () {
          setTheme(!document.body.classList.contains("theme-dark"));
          saveProgress();
        });
        setTheme(false);

        function setFocusMode(on) {
          document.body.classList.toggle("focus-mode", !!on);
          if (els.focusModeBtn) {
            els.focusModeBtn.setAttribute("aria-pressed", on ? "true" : "false");
            els.focusModeBtn.textContent = on ? "Exit Focus Mode" : "Focus Mode";
          }
        }
        if (els.focusModeBtn) {
          els.focusModeBtn.addEventListener("click", function () {
            setFocusMode(!document.body.classList.contains("focus-mode"));
          });
          document.addEventListener("keydown", function (e) {
            if (e.key === "Escape" && document.body.classList.contains("focus-mode")) setFocusMode(false);
          });
        }

        function show(viewId) {
          if (viewId !== "viewQuiz") setFocusMode(false);
          stopTimer();
          currentViewId = viewId;
          VIEW_IDS.forEach(function (v) {
            els[v].classList.toggle("active", v === viewId);
          });
          document.body.classList.toggle("welcome-mode", viewId === "viewWelcome");
          els.homeBtn.style.display = (viewId === "viewHome" || viewId === "viewWelcome") ? "none" : "block";
          if (viewId === "viewHome") refreshHomeCounts();
          if (viewId === "viewDashboard") renderDashboard();
          window.scrollTo(0, 0);
        }

        /* ---------------- item access ---------------- */
        function bankOf(ref) { return ref.b === "p" ? PRACTICE_BANK : MCQ_BANK; }
        function itemOf(ref) { return bankOf(ref)[ref.i]; }
        /* Permanent question IDs (22 Dec 2026): every saved key (mistakes,
           bookmarks, attempts, revision queue, resume order) is the question's
           immutable id (fmu-000001 ...), never its position, so adding,
           removing or reordering questions cannot break a student's history.
           Legacy positional keys ("m:<index>" / "p:<index>") are translated
           on load (see migrateSavedKey) and the pre-ID store is kept untouched
           under a backup key. Design and features are unchanged. */
        function refKey(ref) {
          var item = itemOf(ref);
          return item && item.id ? item.id : ref.b + ":" + ref.i;
        }
        var REF_BY_ID = {};
        [["m", MCQ_BANK], ["p", PRACTICE_BANK]].forEach(function (pair) {
          pair[1].forEach(function (item, i) {
            if (item.id) REF_BY_ID[item.id] = { b: pair[0], i: i };
          });
        });
        function refFromKey(key) {
          if (REF_BY_ID[key]) return REF_BY_ID[key];
          var m = /^([mp]):(\d+)$/.exec(String(key || ""));
          return m ? { b: m[1], i: Number(m[2]) } : null;
        }
        function paperLineText(ref, item, full) {
          if (item.paper) {
            return full ? "\uD83D\uDCC4 This MCQ is from: " + item.paper : "From: " + item.paper;
          }
          if (ref && ref.b === "p") {
            return full
              ? "\u270D\uFE0F Practice MCQ \u2014 based on FMU past papers"
              : "From: Practice MCQ \u2014 based on FMU past papers";
          }
          return "";
        }
        function allRefs(bank) {
          var arr = bank === "p" ? PRACTICE_BANK : MCQ_BANK;
          return arr.map(function (_, i) { return { b: bank, i: i }; });
        }
        function subjectRefs(bank, subject) {
          var arr = bank === "p" ? PRACTICE_BANK : MCQ_BANK;
          var out = [];
          arr.forEach(function (item, i) {
            if (item.subject === subject) out.push({ b: bank, i: i });
          });
          return out;
        }
        function subjectClass(subject) {
          if (subject === "Gross Anatomy" || subject === "General Anatomy") return "subject-anatomy";
          return "subject-" + String(subject || "").toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
        }
        function paperNames(item) {
          return item.paper ? item.paper.split(" · ") : ["Other / Unlabeled"];
        }
        var PAPER_NAMES = [];
        MCQ_BANK.forEach(function (item) {
          paperNames(item).forEach(function (name) {
            if (PAPER_NAMES.indexOf(name) === -1) PAPER_NAMES.push(name);
          });
        });
        var PAPER_BATCH_ORDER = ["Batch 30", "Batch 29", "Batch 28", "Batch 27", "Other Papers"];
        function paperBatchName(paper) {
          var match = String(paper || "").match(/Batch\s*(30|29|28|27)\b/);
          return match ? "Batch " + match[1] : "Other Papers";
        }
        function groupedPaperNames() {
          var groups = {};
          PAPER_BATCH_ORDER.forEach(function (batch) { groups[batch] = []; });
          PAPER_NAMES.forEach(function (paper) { groups[paperBatchName(paper)].push(paper); });
          return PAPER_BATCH_ORDER.map(function (batch) {
            return { batch: batch, papers: groups[batch] };
          }).filter(function (group) { return group.papers.length; });
        }
        function paperRefs(paper, subject) {
          var out = [];
          MCQ_BANK.forEach(function (item, i) {
            var paperMatch = !paper || paperNames(item).indexOf(paper) !== -1;
            var subjectMatch = !subject || item.subject === subject;
            if (paperMatch && subjectMatch) out.push({ b: "m", i: i });
          });
          return out;
        }
        function paperDirectCount(paper, subject) {
          var count = 0;
          MCQ_BANK.forEach(function (item) {
            var exact = paper === "Other / Unlabeled" ? !item.paper : item.paper === paper;
            if (exact && (!subject || item.subject === subject)) count++;
          });
          return count;
        }
        function paperCountText(paper, subject) {
          var total = paperRefs(paper, subject).length;
          var direct = paperDirectCount(paper, subject);
          var merged = total - direct;
          return merged > 0
            ? direct + " PDF questions + " + merged + " merged matches"
            : total + (total === 1 ? " question" : " questions");
        }

        /* ---------------- progress store (this visit) ---------------- */
        var mistakeKeys = [];      // ordered unique permanent-ID keys
        var mistakeSet = {};       // key -> true
        var mistakePicks = {};     // key -> chosen option index (-1 = timed out / none)
        var bookmarkKeys = [];     // kept only for this open visit
        var bookmarkSet = {};
        var refHashes = {};        // permanent ID -> stem hash, guards against bank edits
        var stats = freshStats();
        /* Dashboard records (added 15 Dec 2026): per-question attempts,
           per-day activity, finished sessions, Leitner revision queue.
           Older saves simply have none of these; they are filled in as
           the student answers, and nothing already saved is removed. */
        var dashAttempts = {};   // permanent ID -> {seen,right,wrong,last}
        var dashDays = {};       // "YYYY-MM-DD" -> {attempted,correct,seconds}
        var dashSessions = [];   // newest first, capped at 50
        var dashQueue = {};      // permanent ID -> {due:ms, box:0..3}
        var dashOpens = { total: 0, byDay: {}, last: "" }; // site opens record, this device only
        function dashToday() { return new Date().toISOString().slice(0, 10); }
        function dashDayKey(offset) { return new Date(Date.now() - offset * 864e5).toISOString().slice(0, 10); }

        /* ---------------- persistence: bookmarks, mistakes, stats, theme ---------------- */
        /* Saved in localStorage under a versioned key. If storage is unavailable, blocked,
           full, or the bank changed size (old "b:i" keys would misalign), the quiz keeps
           working memory-only. Nothing sensitive is stored: only question keys, picks,
           aggregate stats, and the theme choice. No login, no server. */
        var STORE_KEY = "fmuQuizV1";
        var rawSavedStore = null; // untouched pre-migration copy, for backup
        function bankFingerprint() { return MCQ_BANK.length + ":" + PRACTICE_BANK.length; }
        function loadSaved() {
          try {
            if (typeof window === "undefined" || !window.localStorage) return null;
            var raw = window.localStorage.getItem(STORE_KEY);
            rawSavedStore = raw;
            if (!raw) return null;
            var data = JSON.parse(raw);
            if (!data || typeof data !== "object") return null;
            return data;
          } catch (e) { return null; }
        }
        function stemHash(item) {
          var text = String(item.q || "") + "|" + (item.options || []).join("|");
          var h = 5381;
          for (var i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
          return h.toString(36);
        }
        /* Dual-read migration: a permanent-ID key is kept as-is (wording
           corrections must not orphan history); a legacy positional key is
           translated to the ID only when the stem hash still matches, so a
           changed bank can never silently attach history to the wrong
           question. Returns the ID key, or null to drop the entry. */
        var migratedLegacyKeys = false;
        function migrateSavedKey(k) {
          k = String(k || "");
          if (REF_BY_ID[k]) return k;
          var ref = refFromKey(k);
          if (!ref) return null;
          var item = itemOf(ref);
          if (!item) return null;
          if (refHashes[k] && refHashes[k] !== stemHash(item)) return null;
          migratedLegacyKeys = true;
          return refKey(ref);
        }
        function saveProgress() {
          try {
            if (typeof window === "undefined" || !window.localStorage) return;
            window.localStorage.setItem(STORE_KEY, JSON.stringify({
              bank: bankFingerprint(),
              mistakes: mistakeKeys,
              picks: mistakePicks,
              bookmarks: bookmarkKeys,
              hashes: (function () {
                var out = {};
                mistakeKeys.concat(bookmarkKeys, Object.keys(dashAttempts), Object.keys(dashQueue)).forEach(function (k) {
                  var ref = refFromKey(k);
                  var item = ref ? itemOf(ref) : null;
                  if (item) out[k] = stemHash(item);
                });
                refHashes = out;
                return out;
              })(),
              stats: stats,
              dash: { attempts: dashAttempts, days: dashDays, sessions: dashSessions, queue: dashQueue, opens: dashOpens },
              theme: document.body.classList.contains("theme-dark")
            }));
          } catch (e) { /* storage blocked/full: quiz keeps working memory-only */ }
        }
        (function restoreProgress() {
          var data = loadSaved();
          if (!data) return;
          if (data.hashes && typeof data.hashes === "object") refHashes = data.hashes;
          if (Array.isArray(data.mistakes)) {
            data.mistakes.forEach(function (k) {
              var id = typeof k === "string" ? migrateSavedKey(k) : null;
              if (id && !mistakeSet[id]) { mistakeSet[id] = true; mistakeKeys.push(id); }
            });
          }
          if (data.picks && typeof data.picks === "object") {
            Object.keys(data.picks).forEach(function (k) {
              var id = migrateSavedKey(k);
              if (id && mistakeSet[id] && mistakePicks[id] === undefined) mistakePicks[id] = data.picks[k];
            });
          }
          if (Array.isArray(data.bookmarks)) {
            data.bookmarks.forEach(function (k) {
              var id = typeof k === "string" ? migrateSavedKey(k) : null;
              if (id && !bookmarkSet[id]) { bookmarkSet[id] = true; bookmarkKeys.push(id); }
            });
          }
          if (data.stats && typeof data.stats.attempted === "number") {
            var s = freshStats();
            s.attempted = data.stats.attempted; s.correct = data.stats.correct; s.wrong = data.stats.wrong;
            if (data.stats.bySubject && typeof data.stats.bySubject === "object") s.bySubject = data.stats.bySubject;
            if (data.stats.byPaper && typeof data.stats.byPaper === "object") s.byPaper = data.stats.byPaper;
            if (data.stats.byChapter && typeof data.stats.byChapter === "object") s.byChapter = data.stats.byChapter;
            stats = s;
          }
          if (data.dash && typeof data.dash === "object") {
            var dd = data.dash;
            if (dd.attempts && typeof dd.attempts === "object") {
              Object.keys(dd.attempts).forEach(function (k) {
                var v = dd.attempts[k];
                var id = migrateSavedKey(k);
                if (!id || !v || typeof v.seen !== "number") return;
                if (dashAttempts[id]) {
                  var cur = dashAttempts[id];
                  cur.seen += v.seen; cur.right += v.right || 0; cur.wrong += v.wrong || 0;
                  if (String(v.last || "") > String(cur.last || "")) cur.last = v.last;
                } else dashAttempts[id] = v;
              });
            }
            if (dd.queue && typeof dd.queue === "object") {
              Object.keys(dd.queue).forEach(function (k) {
                var v = dd.queue[k];
                var id = migrateSavedKey(k);
                if (id && v && typeof v.due === "number" && !dashQueue[id]) dashQueue[id] = fsrsSeedLegacy(v);
              });
            }
            if (dd.days && typeof dd.days === "object") {
              Object.keys(dd.days).forEach(function (k) {
                var v = dd.days[k];
                if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v && typeof v.attempted === "number") dashDays[k] = v;
              });
            }
            if (Array.isArray(dd.sessions)) {
              dashSessions = dd.sessions.filter(function (v) {
                return v && typeof v.title === "string" && typeof v.attempted === "number";
              }).slice(0, 50);
            }
          }
          if (data.dash && data.dash.opens && typeof data.dash.opens.total === "number") {
            dashOpens = { total: data.dash.opens.total, byDay: data.dash.opens.byDay || {}, last: data.dash.opens.last || "" };
          }
          if (data.theme === true) { setTheme(true); }
          if (migratedLegacyKeys) {
            try {
              if (rawSavedStore && typeof window !== "undefined" && window.localStorage &&
                  !window.localStorage.getItem(STORE_KEY + "BackupPreId")) {
                window.localStorage.setItem(STORE_KEY + "BackupPreId", rawSavedStore);
              }
            } catch (e) { /* backup is best-effort; migrated store still saves below */ }
            saveProgress();
          }
        })();


        /* Opens record: one visit = one open (session guard) */
        try {
          if (typeof window !== "undefined" && window.sessionStorage && !window.sessionStorage.getItem("fmuQuizOpened")) {
            window.sessionStorage.setItem("fmuQuizOpened", "1");
            dashOpens.total = (dashOpens.total || 0) + 1;
            dashOpens.byDay[dashToday()] = (dashOpens.byDay[dashToday()] || 0) + 1;
            dashOpens.last = dashToday();
            saveProgress();
          }
        } catch (e) {}
        function freshStats() {
          var s = { attempted: 0, correct: 0, wrong: 0, bySubject: {}, byPaper: {}, byChapter: {} };
          CHAPTER_SUBJECTS.forEach(function (sub) {
            s.bySubject[sub] = { attempted: 0, correct: 0, wrong: 0 };
          });
          PAPER_NAMES.forEach(function (paper) {
            s.byPaper[paper] = { attempted: 0, correct: 0, wrong: 0 };
          });
          return s;
        }


        /* Confetti celebration (16 Dec 2026): tiny canvas burst, no library,
           pointer-events none so it never blocks answering. Skipped when the
           student prefers reduced motion. No sound. */
        function fireConfetti(big) {
          try {
            if (typeof window === "undefined" || !document.body) return;
            if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
            var canvas = document.createElement("canvas");
            canvas.setAttribute("aria-hidden", "true");
            canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999";
            canvas.width = window.innerWidth; canvas.height = window.innerHeight;
            document.body.appendChild(canvas);
            var ctx = canvas.getContext("2d");
            var colours = ["#f59e0b", "#167447", "#2563eb", "#7c3aed", "#ea580c", "#0d6467"];
            var n = big ? 140 : 36;
            var parts = [];
            for (var i = 0; i < n; i++) {
              parts.push({
                x: canvas.width / 2 + (Math.random() - 0.5) * canvas.width * (big ? 0.9 : 0.35),
                y: big ? -20 - Math.random() * canvas.height * 0.3 : canvas.height * 0.42,
                vx: (Math.random() - 0.5) * (big ? 3 : 7),
                vy: big ? 2 + Math.random() * 3.5 : -(4 + Math.random() * 5),
                w: 6 + Math.random() * 6, h: 8 + Math.random() * 7,
                rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
                c: colours[i % colours.length]
              });
            }
            var start = Date.now(), dur = big ? 2600 : 1100;
            (function frame() {
              var t = Date.now() - start;
              ctx.clearRect(0, 0, canvas.width, canvas.height);
              parts.forEach(function (p) {
                p.x += p.vx; p.y += p.vy; p.vy += big ? 0.045 : 0.22; p.rot += p.vr;
                ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
                ctx.globalAlpha = Math.max(0, 1 - t / dur);
                ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
                ctx.restore();
              });
              if (t < dur) window.requestAnimationFrame(frame);
              else if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
            })();
          } catch (e) { /* celebration must never break the quiz */ }
        }


        /* ---------------- FSRS spaced repetition (29 Dec 2026) ----------------
           FSRS-6 algorithm with default weights, adapted from ts-fsrs
           (Open Spaced Repetition, MIT License). Wrong answer = Again,
           correct answer on a queued question = Good. Cards live inside
           the existing revision queue entries, keyed by permanent ID:
           {due, box, fsrs:{s:stability, d:difficulty, reps, lapses, last}}.
           Old Leitner entries keep their exact due date and are seeded
           with a stability matching their box, so no history is lost. */
        var FSRS_W = [0.212,1.2931,2.3065,8.2956,6.4133,0.8334,3.0194,0.001,1.8722,0.1666,0.796,1.4835,0.0614,0.2629,1.6483,0.6014,1.8729,0.5425,0.0912,0.0658,0.1542];
        function fsrsClamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
        function fsrsInitDifficulty(g) {
          return fsrsClamp(FSRS_W[4] - Math.exp((g - 1) * FSRS_W[5]) + 1, 1, 10);
        }
        function fsrsRetrievability(elapsedDays, stability) {
          var decay = -FSRS_W[20];
          var factor = Math.exp(Math.log(0.9) / decay) - 1;
          return Math.pow(1 + factor * elapsedDays / stability, decay);
        }
        function fsrsNextDifficulty(d, g) {
          var delta = -FSRS_W[6] * (g - 3) * (10 - d) / 9;
          var next = d + delta;
          return fsrsClamp(FSRS_W[7] * fsrsInitDifficulty(4) + (1 - FSRS_W[7]) * next, 1, 10);
        }
        function fsrsIntervalDays(stability) {
          var decay = -FSRS_W[20];
          var factor = Math.exp(Math.log(0.9) / decay) - 1;
          return Math.max(1, Math.round(stability / factor * (Math.pow(0.9, 1 / decay) - 1)));
        }
        /* Advance one card. grade: 1 = Again (wrong), 3 = Good (correct).
           Returns {due, box, fsrs} queue entry. */
        function fsrsReview(prev, grade, now) {
          now = now || Date.now();
          var card = prev && prev.fsrs ? prev.fsrs : null;
          if (!card) {
            card = { s: FSRS_W[grade - 1], d: fsrsInitDifficulty(grade), reps: 1, lapses: grade === 1 ? 1 : 0, last: now, relearn: grade === 1 };
          } else {
            var elapsed = Math.max(0, (now - (card.last || now)) / 864e5);
            var r = fsrsRetrievability(elapsed, card.s);
            var s;
            if (elapsed < 1) {
              var sinc = Math.pow(card.s, -FSRS_W[19]) * Math.exp(FSRS_W[17] * (grade - 3 + FSRS_W[18]));
              if (grade >= 2) sinc = Math.max(sinc, 1);
              s = card.s * sinc;
            } else if (grade === 1) {
              var sFail = FSRS_W[11] * Math.pow(card.d, -FSRS_W[12]) *
                (Math.pow(card.s + 1, FSRS_W[13]) - 1) * Math.exp((1 - r) * FSRS_W[14]);
              s = Math.min(sFail, card.s / Math.exp(FSRS_W[17] * FSRS_W[18]));
            } else {
              s = card.s * (1 + Math.exp(FSRS_W[8]) * (11 - card.d) * Math.pow(card.s, -FSRS_W[9]) *
                (Math.exp((1 - r) * FSRS_W[10]) - 1));
            }
            card = {
              s: fsrsClamp(s, 0.001, 36500),
              d: fsrsNextDifficulty(card.d, grade),
              reps: (card.reps || 0) + 1,
              lapses: (card.lapses || 0) + (grade === 1 ? 1 : 0),
              last: now, relearn: grade === 1
            };
          }
          var due;
          if (grade === 1) due = now + 10 * 60e3;               /* relearn in 10 minutes */
          else if (card.s < 0.5 && card.reps < 3) due = now + 30 * 60e3; /* same-day steps, then graduate */
          else if (card.s < 1.5 || (prev && prev.fsrs && prev.fsrs.relearn)) due = now + 864e5; /* tomorrow */
          else due = now + fsrsIntervalDays(card.s) * 864e5;     /* FSRS interval */
          return { due: due, box: grade === 1 ? 0 : Math.min(3, ((prev && prev.box) || 0) + 1), fsrs: card };
        }
        /* Seed an FSRS card for a pre-FSRS Leitner entry, due date untouched. */
        function fsrsSeedLegacy(entry) {
          if (!entry || entry.fsrs) return entry;
          var box = Math.min(3, Math.max(0, entry.box || 0));
          entry.fsrs = { s: [0.212, 1, 3, 7][box], d: 6, reps: box, lapses: box === 0 ? 1 : 0, last: (entry.due || Date.now()) - [0, 1, 3, 7][box] * 864e5 };
          return entry;
        }

        function recordResult(ref, ok, chosen) {
          var item = itemOf(ref);
          stats.attempted++;
          var ss = stats.bySubject[item.subject] || (stats.bySubject[item.subject] = { attempted: 0, correct: 0, wrong: 0 });
          ss.attempted++;
          var paperStats = ref.b === "m" ? paperNames(item) : [];
          paperStats.forEach(function (paper) {
            var ps = stats.byPaper[paper] || (stats.byPaper[paper] = { attempted: 0, correct: 0, wrong: 0 });
            ps.attempted++;
            if (ok) ps.correct++; else ps.wrong++;
          });
          if (!stats.byChapter) stats.byChapter = {};
          var chapterKey = item.subject + " · " + chapterLabel(item);
          var cs = stats.byChapter[chapterKey] || (stats.byChapter[chapterKey] = { attempted: 0, correct: 0, wrong: 0 });
          cs.attempted++;
          if (ok) cs.correct++; else cs.wrong++;
          var dKey = refKey(ref);
          var at = dashAttempts[dKey] || (dashAttempts[dKey] = { seen: 0, right: 0, wrong: 0, last: "" });
          at.seen++;
          if (ok) at.right++; else at.wrong++;
          at.last = dashToday();
          var dy = dashDays[dashToday()] || (dashDays[dashToday()] = { attempted: 0, correct: 0, seconds: 0 });
          dy.attempted++;
          if (ok) dy.correct++;
          /* FSRS revision queue: a wrong answer returns in 10 minutes;
             each correct answer extends the interval (30 minutes, then
             1 day, then FSRS-computed days) based on memory strength. */
          if (!ok) {
            dashQueue[dKey] = fsrsReview(fsrsSeedLegacy(dashQueue[dKey]), 1);
          } else if (dashQueue[dKey] || mistakeSet[dKey]) {
            dashQueue[dKey] = fsrsReview(fsrsSeedLegacy(dashQueue[dKey]), 3);
          }
          if (ok) {
            stats.correct++;
            ss.correct++;
          } else {
            stats.wrong++;
            ss.wrong++;
            var key = refKey(ref);
            if (!mistakeSet[key]) {
              mistakeSet[key] = true;
              mistakeKeys.push(key);
            }
            mistakePicks[key] = (typeof chosen === "number" ? chosen : -1);
          }
          saveProgress();
        }

        function refreshHomeCounts() {
          renderResumeCard();
          var n = mistakeKeys.length;
          var b = bookmarkKeys.length;
          els.bookmarksCount.textContent = b === 0
            ? "No questions bookmarked yet"
            : b + (b === 1 ? " question ready" : " questions ready");
          els.bookmarksCard.disabled = b === 0;
          els.mistakesCount.textContent = n === 0
            ? "Nothing saved yet"
            : n + (n === 1 ? " question" : " questions") + " to work on";
          els.statsSummary.textContent = stats.attempted === 0
            ? "No questions attempted yet"
            : stats.attempted + " attempted · " + stats.correct + " correct · " + stats.wrong + " wrong";
        }

        /* ---------------- home: quiz cards ---------------- */
        function makeTopicCard(name, count, goLabel, onClick) {
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "topic-card" + (CHAPTER_SUBJECTS.indexOf(name) !== -1 ? " " + subjectClass(name) : "");
          var left = document.createElement("span");
          var nm = document.createElement("span");
          nm.className = "tname";
          nm.textContent = name;
          var ct = document.createElement("span");
          ct.className = "tcount";
          ct.textContent = count;
          left.appendChild(nm);
          left.appendChild(ct);
          var go = document.createElement("span");
          go.className = "go";
          go.textContent = goLabel;
          btn.appendChild(left);
          btn.appendChild(go);
          btn.addEventListener("click", onClick);
          return btn;
        }

        els.pastTotal.textContent = MCQ_BANK.length + " questions";
        els.practiceTotal.textContent = PRACTICE_BANK.length + " questions";
        els.overviewQuestions.textContent = (MCQ_BANK.length + PRACTICE_BANK.length).toLocaleString("en-US");
        els.overviewPapers.textContent = PAPER_NAMES.length;
        els.paperBrowseCount.textContent = PAPER_NAMES.length + " options";

        function populatePaperSelect() {
          var current = els.paperSelect.value;
          var subject = els.subjectSelect.value;
          els.paperSelect.innerHTML = "";
          var allOpt = document.createElement("option");
          allOpt.value = "";
          allOpt.textContent = "All past papers (" + paperRefs("", subject).length + ")";
          els.paperSelect.appendChild(allOpt);
          groupedPaperNames().forEach(function (group) {
            var visible = group.papers.filter(function (paper) { return paperRefs(paper, subject).length; });
            if (!visible.length) return;
            var optGroup = document.createElement("optgroup");
            optGroup.label = group.batch === "Other Papers" ? "Other Papers" : group.batch + " Papers";
            visible.forEach(function (paper) {
              var opt = document.createElement("option");
              opt.value = paper;
              opt.textContent = paper + " (" + paperCountText(paper, subject) + ")";
              optGroup.appendChild(opt);
            });
            els.paperSelect.appendChild(optGroup);
          });
          if (current && Array.prototype.some.call(els.paperSelect.options, function (opt) { return opt.value === current; })) {
            els.paperSelect.value = current;
          }
        }
        function selectedFilterRefs() {
          return paperRefs(els.paperSelect.value, els.subjectSelect.value);
        }
        function updateFilteredCount() {
          var refs = selectedFilterRefs();
          var paper = els.paperSelect.value || "All past papers";
          var subject = els.subjectSelect.value || "all subjects";
          var detail = els.paperSelect.value ? paperCountText(els.paperSelect.value, els.subjectSelect.value) : (refs.length + " questions");
          els.filteredCount.textContent = refs.length + " selected · " + detail + " · " + paper + " · " + subject;
          els.startFilteredBtn.disabled = refs.length === 0;
        }
        populatePaperSelect();
        updateFilteredCount();
        els.subjectSelect.addEventListener("change", function () {
          populatePaperSelect();
          updateFilteredCount();
        });
        els.paperSelect.addEventListener("change", updateFilteredCount);
        els.startFilteredBtn.addEventListener("click", function () {
          var refs = selectedFilterRefs();
          var title = (els.paperSelect.value || "All Past Papers") + " · " + (els.subjectSelect.value || "All Subjects");
          startQuiz(title, refs);
        });
        Array.prototype.forEach.call(els.timerOptions.querySelectorAll(".timer-choice"), function (btn) {
          btn.addEventListener("click", function () {
            selectedSeconds = Number(btn.getAttribute("data-seconds"));
            Array.prototype.forEach.call(els.timerOptions.querySelectorAll(".timer-choice"), function (other) {
              other.classList.toggle("active", other === btn);
            });
          });
        });
        groupedPaperNames().forEach(function (group) {
          var heading = document.createElement("div");
          heading.className = "paper-batch-head";
          heading.style.gridColumn = "1 / -1";
          heading.style.fontWeight = "700";
          heading.style.marginTop = "10px";
          heading.textContent = (group.batch === "Other Papers" ? "Other Papers" : group.batch + " Papers") + " · " + group.papers.length + (group.papers.length === 1 ? " paper" : " papers");
          els.paperList.appendChild(heading);
          group.papers.forEach(function (paper) {
            var refs = paperRefs(paper, "");
            var card = document.createElement("button");
            card.type = "button";
            card.className = "paper-card";
            var name = document.createElement("strong");
            name.textContent = paper;
            var count = document.createElement("span");
            count.textContent = paperCountText(paper, "");
            card.appendChild(name);
            card.appendChild(count);
            card.addEventListener("click", function () { startQuiz(paper + " · All Subjects", refs); });
            els.paperList.appendChild(card);
          });
        });

        var pastAll = document.createElement("button");
        pastAll.type = "button";
        pastAll.className = "all-card";
        var paText = document.createElement("span");
        var paBig = document.createElement("span");
        paBig.className = "big";
        paBig.textContent = "All Subjects";
        var paSmall = document.createElement("span");
        paSmall.className = "small";
        paSmall.textContent = MCQ_BANK.length + " questions · every subject";
        paText.appendChild(paBig);
        paText.appendChild(paSmall);
        var paArrow = document.createElement("span");
        paArrow.className = "arrow";
        paArrow.setAttribute("aria-hidden", "true");
        paArrow.textContent = "→";
        pastAll.appendChild(paText);
        pastAll.appendChild(paArrow);
        pastAll.addEventListener("click", function () {
          startQuiz("Past Papers · All Subjects", allRefs("m"));
        });
        els.pastList.appendChild(pastAll);

        SUBJECTS.forEach(function (subject) {
          var refs = subjectRefs("m", subject);
          els.pastList.appendChild(makeTopicCard(subject, refs.length + " questions", "Start →", function () {
            startQuiz("Past Papers · " + subject, refs);
          }));
        });
        CHAPTER_SUBJECTS.forEach(function (subject) {
          if (SUBJECTS.indexOf(subject) !== -1) return;
          var refs = subjectRefs("m", subject);
          if (!refs.length) return;
          els.pastList.appendChild(makeTopicCard(subject, refs.length + " questions", "Start →", function () {
            startQuiz("Past Papers · " + subject, refs);
          }));
        });

        els.practiceList.appendChild(makeTopicCard("All Practice MCQs", PRACTICE_BANK.length + " questions", "Start →", function () {
          startQuiz("Practice MCQs · All Subjects", allRefs("p"));
        }));
        SUBJECTS.forEach(function (subject) {
          var refs = subjectRefs("p", subject);
          els.practiceList.appendChild(makeTopicCard(subject, refs.length + " questions", "Start →", function () {
            startQuiz("Practice MCQs · " + subject, refs);
          }));
        });
        CHAPTER_SUBJECTS.forEach(function (subject) {
          if (SUBJECTS.indexOf(subject) !== -1) return;
          var refs = subjectRefs("p", subject);
          if (!refs.length) return;
          els.practiceList.appendChild(makeTopicCard(subject, refs.length + " questions", "Start →", function () {
            startQuiz("Practice MCQs · " + subject, refs);
          }));
        });

        /* ---------------- home: browse by chapter ---------------- */
        function subjectTotal(subject) {
          var n = 0;
          [["m", MCQ_BANK], ["p", PRACTICE_BANK]].forEach(function (pair) {
            pair[1].forEach(function (item) { if (item.subject === subject) n++; });
          });
          return n;
        }
        function chapterCardLabel(group) {
          if (group.unverified) return "Chapter not confirmed yet";
          if (group.anatomyBd) {
            var klmRefs = distinctKlmRefs(group);
            return group.bdLabel + (klmRefs.length ? " · " + klmRefs.join("; ") : "");
          }
          var book = BOOK_SHORT[group.book] || group.book || "";
          return (book ? book + " " : "") + "Ch. " + group.chapter + (group.title ? ": " + group.title : "");
        }
        function renderChapterList(subject) {
          els.chapterPanel.innerHTML = "";
          var head = document.createElement("div");
          head.className = "subject-head serif";
          head.appendChild(document.createTextNode(subject));
          var tot = document.createElement("span");
          tot.className = "subject-total";
          tot.textContent = subjectTotal(subject) + " questions";
          head.appendChild(tot);
          els.chapterPanel.appendChild(head);
          var note = document.createElement("p");
          note.className = "section-note";
          note.textContent = subject === "Gross Anatomy"
            ? "Gross Anatomy chapters are arranged by BD Chaurasia; the KLM reference is shown with each chapter."
            : "Chapters are from the book the questions are based on.";
          els.chapterPanel.appendChild(note);
          chapterGroups(subject).forEach(function (group) {
            var label = chapterCardLabel(group);
            var countText = group.refs.length + (group.refs.length === 1 ? " question" : " questions") +
              (group.paperRefs.length ? " · " + group.paperRefs.length + " past-paper" : "");
            els.chapterPanel.appendChild(makeTopicCard(label, countText, "Open →", function () {
              renderChapterDetail(subject, group);
            }));
          });
          var back = document.createElement("button");
          back.type = "button";
          back.className = "btn back chapter-back";
          back.textContent = "← All subjects";
          back.addEventListener("click", function () {
            els.chapterPanel.innerHTML = "";
            renderChapterSubjects();
          });
          els.chapterPanel.appendChild(back);
        }
        function renderChapterDetail(subject, group) {
          els.chapterPanel.innerHTML = "";
          var head = document.createElement("div");
          head.className = "subject-head serif";
          head.appendChild(document.createTextNode(chapterCardLabel(group)));
          els.chapterPanel.appendChild(head);
          if (group.unverified) {
            var unNote = document.createElement("p");
            unNote.className = "section-note";
            unNote.textContent = "These questions could not be matched to a book chapter with confidence, so they are listed here instead of being guessed into a chapter.";
            els.chapterPanel.appendChild(unNote);
          } else if (group.anatomyBd) {
            var books = document.createElement("div");
            books.className = "chapter-books";
            distinctBdRefs(group).forEach(function (bd) {
              var line = document.createElement("div");
              var bStrong = document.createElement("strong");
              bStrong.textContent = "BD Chaurasia: ";
              line.appendChild(bStrong);
              line.appendChild(document.createTextNode(bd.replace(/^BD Chaurasia /, "")));
              books.appendChild(line);
            });
            distinctKlmRefs(group).forEach(function (klm) {
              var klmLine = document.createElement("div");
              var klmStrong = document.createElement("strong");
              klmStrong.textContent = "KLM: ";
              klmLine.appendChild(klmStrong);
              klmLine.appendChild(document.createTextNode(klm));
              books.appendChild(klmLine);
            });
            els.chapterPanel.appendChild(books);
          } else {
            var bookLine = document.createElement("p");
            bookLine.className = "section-note";
            bookLine.textContent = "Book: " + (group.book || "");
            els.chapterPanel.appendChild(bookLine);
          }
          var allBtn = document.createElement("button");
          allBtn.type = "button";
          allBtn.className = "btn primary chapter-choice";
          allBtn.textContent = "Start all " + group.refs.length + " MCQs";
          allBtn.addEventListener("click", function () {
            startQuiz(subject + " · " + chapterCardLabel(group), group.refs);
          });
          els.chapterPanel.appendChild(allBtn);
          if (group.paperRefs.length) {
            var paperBtn = document.createElement("button");
            paperBtn.type = "button";
            paperBtn.className = "btn gold chapter-choice";
            paperBtn.textContent = "Sirf past paper MCQs (" + group.paperRefs.length + ")";
            paperBtn.addEventListener("click", function () {
              startQuiz(subject + " · " + chapterCardLabel(group) + " · Past papers only", group.paperRefs);
            });
            els.chapterPanel.appendChild(paperBtn);
          } else {
            var none = document.createElement("p");
            none.className = "section-note";
            none.textContent = "No past-paper MCQs in this chapter yet — only practice questions.";
            els.chapterPanel.appendChild(none);
          }
          var back = document.createElement("button");
          back.type = "button";
          back.className = "btn back chapter-back";
          back.textContent = "← Back to " + subject + " chapters";
          back.addEventListener("click", function () { renderChapterList(subject); });
          els.chapterPanel.appendChild(back);
        }
        function renderChapterSubjects() {
          els.chapterSubjects.innerHTML = "";
          CHAPTER_SUBJECTS.forEach(function (subject) {
            var n = subjectTotal(subject);
            if (!n) return;
            els.chapterSubjects.appendChild(makeTopicCard(subject, n + " questions", "Chapters →", function () {
              renderChapterList(subject);
            }));
          });
        }
        renderChapterSubjects();

        /* ---------------- home: chapter search ---------------- */
        function normalizeSearchText(text) {
          return String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
        }
        function searchTokens(text) {
          var normalized = normalizeSearchText(text);
          return normalized ? normalized.split(" ") : [];
        }
        function stemToken(token) {
          var t = String(token || "");
          if (t.length > 5 && t.slice(-3) === "ies") t = t.slice(0, -3) + "y";
          if (t.length > 5 && t.slice(-3) === "ing") t = t.slice(0, -3);
          if (t.length > 4 && t.slice(-2) === "ed") t = t.slice(0, -2);
          if (t.length > 4 && t.slice(-2) === "es") t = t.slice(0, -2);
          if (t.length > 3 && t.slice(-1) === "s") t = t.slice(0, -1);
          return t;
        }
        function editDistance(a, b) {
          var la = a.length;
          var lb = b.length;
          if (Math.abs(la - lb) > 2) return 99;
          var prev = [];
          var curr = [];
          for (var j = 0; j <= lb; j++) prev[j] = j;
          for (var i = 1; i <= la; i++) {
            curr[0] = i;
            for (var k = 1; k <= lb; k++) {
              curr[k] = Math.min(prev[k] + 1, curr[k - 1] + 1, prev[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
            }
            var swap = prev;
            prev = curr;
            curr = swap;
          }
          return prev[lb];
        }
        function tokenMatchScore(queryToken, token) {
          if (!queryToken || !token) return 0;
          if (queryToken === token) return 10;
          if (queryToken.length < 3 || token.length < 3) return 0;
          var qStem = stemToken(queryToken);
          var tStem = stemToken(token);
          if (qStem === tStem) return 9;
          if (token.indexOf(queryToken) === 0 || queryToken.indexOf(token) === 0) return 7;
          if (token.indexOf(qStem) !== -1 || qStem.indexOf(tStem) !== -1) return 5;
          var allowed = queryToken.length >= 8 ? 2 : queryToken.length >= 5 ? 1 : 0;
          if (allowed && editDistance(queryToken, token) <= allowed) return 6;
          return 0;
        }
        var chapterSearchIndex = null;
        function buildChapterSearchIndex() {
          if (chapterSearchIndex) return chapterSearchIndex;
          chapterSearchIndex = [];
          CHAPTER_SUBJECTS.forEach(function (subject, subjectOrder) {
            chapterGroups(subject).forEach(function (group, groupOrder) {
              var label = chapterCardLabel(group);
              var metaText = [subject, label, group.book || "", group.chapter || "", group.title || "", group.bdLabel || ""].join(" ");
              var contentParts = [];
              group.refs.forEach(function (ref) {
                var item = itemOf(ref);
                contentParts.push(item.q + " " + item.options.join(" ") + " " + (item.source || "") + " " + chapterLabel(item));
              });
              chapterSearchIndex.push({
                subject: subject,
                subjectOrder: subjectOrder,
                groupOrder: groupOrder,
                group: group,
                label: label,
                metaText: normalizeSearchText(metaText),
                metaTokens: searchTokens(metaText),
                contentText: normalizeSearchText(contentParts.join(" "))
              });
            });
          });
          return chapterSearchIndex;
        }
        function scoreChapterSearchEntry(entry, queryText, queryTokens) {
          var score = 0;
          var matchedMeta = 0;
          if (entry.metaText.indexOf(queryText) !== -1) score += 45;
          queryTokens.forEach(function (qt) {
            var best = 0;
            entry.metaTokens.forEach(function (token) {
              var s = tokenMatchScore(qt, token);
              if (s > best) best = s;
            });
            if (best > 0) {
              matchedMeta++;
              score += best * 3;
            }
            if (/^\d+$/.test(qt) && Number(qt) === Number(entry.group.chapter)) score += 25;
            var stem = stemToken(qt);
            var contentCount = 0;
            entry.group.refs.forEach(function (ref) {
              var item = itemOf(ref);
              var text = normalizeSearchText(item.q + " " + item.options.join(" ") + " " + (item.source || ""));
              if (text.indexOf(qt) !== -1 || text.indexOf(stem) !== -1) contentCount++;
            });
            if (contentCount > 0) score += 8 + Math.min(20, contentCount * 2);
            else if (entry.contentText.indexOf(stem) !== -1) score += 5;
          });
          if (queryTokens.length > 1 && matchedMeta === queryTokens.length) score += 25;
          return score;
        }
        function renderChapterSearch() {
          if (!els.chapterSearchInput || !els.chapterSearchResults) return;
          var raw = els.chapterSearchInput.value.trim();
          var queryText = normalizeSearchText(raw);
          var queryTokens = searchTokens(raw);
          els.chapterSearchResults.innerHTML = "";
          if (queryText.length < 2) {
            els.chapterSearchResults.classList.remove("open");
            return;
          }
          var scored = buildChapterSearchIndex().map(function (entry) {
            return { entry: entry, score: scoreChapterSearchEntry(entry, queryText, queryTokens) };
          }).filter(function (row) { return row.score >= 18; });
          scored.sort(function (a, b) {
            if (b.score !== a.score) return b.score - a.score;
            if (a.entry.subjectOrder !== b.entry.subjectOrder) return a.entry.subjectOrder - b.entry.subjectOrder;
            return a.entry.groupOrder - b.entry.groupOrder;
          });
          var shown = scored.slice(0, 12);
          els.chapterSearchResults.classList.add("open");
          var count = document.createElement("p");
          count.className = "search-count";
          count.textContent = shown.length === 0
            ? "No chapter found for “" + raw + "”. Try a shorter word."
            : shown.length + (shown.length === 1 ? " chapter found" : " chapters found") + " — tap one to open it:";
          els.chapterSearchResults.appendChild(count);
          shown.forEach(function (row) {
            var entry = row.entry;
            var group = entry.group;
            var countText = group.refs.length + (group.refs.length === 1 ? " question" : " questions") +
              (group.paperRefs.length ? " · " + group.paperRefs.length + " past-paper" : "");
            var card = makeTopicCard(entry.subject + " · " + entry.label, countText, "Open →", function () {
              renderChapterDetail(entry.subject, group);
              if (els.chapterPanel.scrollIntoView) els.chapterPanel.scrollIntoView({ behavior: "smooth", block: "start" });
            });
            card.className += " " + subjectClass(entry.subject);
            els.chapterSearchResults.appendChild(card);
          });
        }
        var chapterSearchTimer = null;
        if (els.chapterSearchInput) {
          els.chapterSearchInput.addEventListener("input", function () {
            clearTimeout(chapterSearchTimer);
            chapterSearchTimer = setTimeout(renderChapterSearch, 120);
          });
        }

        els.bookmarksCard.addEventListener("click", function () {
          var refs = bookmarkKeys.map(refFromKey).filter(Boolean);
          startQuiz("Bookmarked questions", refs);
        });
        els.mistakesCard.addEventListener("click", function () {
          renderMistakes();
          show("viewMistakes");
        });
        els.statsCard.addEventListener("click", function () {
          renderStats();
          show("viewStats");
        });
        els.reviewCard.addEventListener("click", function () {
          show("viewSend");
        });

        /* ---------------- home: search ---------------- */
        var searchMatches = [];
        function renderSearch() {
          var raw = els.searchInput.value.trim().toLowerCase();
          els.searchResults.innerHTML = "";
          if (raw.length < 2) {
            els.searchResults.classList.remove("open");
            searchMatches = [];
            return;
          }
          var words = raw.split(/\s+/);
          searchMatches = [];
          [["m", MCQ_BANK], ["p", PRACTICE_BANK]].forEach(function (pair) {
            pair[1].forEach(function (item, i) {
              var hay = (item.q + " " + item.subject + " " + (item.paper || "") + " " + chapterLabel(item) + " " + item.options.join(" ")).toLowerCase();
              var ok = words.every(function (w) { return hay.indexOf(w) !== -1; });
              if (ok) searchMatches.push({ b: pair[0], i: i });
            });
          });
          els.searchResults.classList.add("open");

          var count = document.createElement("p");
          count.className = "search-count";
          count.textContent = searchMatches.length === 0
            ? "No questions match “" + els.searchInput.value.trim() + "”. Try another keyword."
            : searchMatches.length + (searchMatches.length === 1 ? " question matches" : " questions match") + " — tap one to jump straight to it:";
          els.searchResults.appendChild(count);
          /* Jarvis detail first: understand the topic, then practice MCQs */
          (function () {
            var box = document.createElement("div");
            box.style.cssText = "background:var(--surface);border:1.5px solid var(--line);border-left:5px solid var(--good);border-radius:12px;padding:14px 16px;margin:0 0 12px";
            if (!searchMatches.length) {
              box.style.borderLeftColor = "var(--gold)";
              box.innerHTML = "<strong>Not confirmed yet</strong><p style='margin:6px 0'>No matching detail was found in the question bank for this search. Nothing is guessed here.</p>"
                + "<p style='margin:6px 0;color:var(--muted)'>Roman Urdu: Is topic ki detail abhi bank mein confirm nahi hai, is liye jawab guess nahi kiya gaya. Online Jarvis answers will cover every topic after approval.</p>";
            } else {
              var top = searchMatches.slice(0, 5).map(function (ref) { return itemOf(ref); });
              var uniq = function (arr) { return arr.filter(function (v, i) { return v && arr.indexOf(v) === i; }); };
              var subjects = uniq(top.map(function (it) { return it.subject; }));
              var chapters = uniq(top.map(function (it) { return chapterLabel(it); })).slice(0, 3);
              var sources = uniq(top.map(function (it) { return it.source || it.chapter_book; })).slice(0, 3);
              var points = uniq(top.map(function (it) { return (it.explanation || "").trim(); })).slice(0, 3);
              var escH = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
              box.innerHTML = "<strong>First understand</strong>"
                + "<p style='margin:6px 0'><strong>Subject:</strong> " + escH(subjects.join(", ")) + "</p>"
                + "<p style='margin:6px 0'><strong>Chapter:</strong> " + escH(chapters.join(" · ")) + "</p>"
                + (points.length ? "<p style='margin:6px 0'><strong>Main points</strong></p><ul style='margin:6px 0;padding-left:20px'>" + points.map(function (pt) { return "<li>" + escH(pt) + "</li>"; }).join("") + "</ul>" : "")
                + (sources.length ? "<p style='margin:6px 0;color:var(--muted)'><strong>Source:</strong> " + escH(sources.join(" · ")) + "</p>" : "")
                + "<p style='margin:6px 0;color:var(--muted)'>Roman Urdu: Pehle ye main points samjho, phir neeche MCQs solve karo. Jawab recommended book ke source ke saath hai, guess nahi hai.</p>";
            }
            els.searchResults.appendChild(box);
          })();

          if (searchMatches.length > 0) {
            var startBtn = document.createElement("button");
            startBtn.type = "button";
            startBtn.className = "search-start";
            startBtn.textContent = "Start quiz with these " + searchMatches.length + " questions";
            startBtn.addEventListener("click", function () {
              startQuiz("Search: “" + els.searchInput.value.trim() + "”", searchMatches.slice());
            });
            els.searchResults.appendChild(startBtn);

            var shown = searchMatches.slice(0, 40);
            shown.forEach(function (ref, pos) {
              var item = itemOf(ref);
              var hit = document.createElement("button");
              hit.type = "button";
              hit.className = "search-hit";
              var hq = document.createElement("span");
              hq.className = "hq";
              hq.textContent = item.q;
              var htag = document.createElement("span");
              htag.className = "htag";
              htag.textContent = item.subject + (ref.b === "p" ? " · Practice" : " · Past paper");
              hit.appendChild(hq);
              hit.appendChild(htag);
              hit.addEventListener("click", function () {
                startQuiz("Search: “" + els.searchInput.value.trim() + "”", searchMatches.slice(), pos);
              });
              els.searchResults.appendChild(hit);
            });
            if (searchMatches.length > shown.length) {
              var more = document.createElement("p");
              more.className = "search-more";
              more.textContent = "Showing first " + shown.length + " of " + searchMatches.length + " matches.";
              els.searchResults.appendChild(more);
            }
          }
        }
        var searchTimer = null;
        els.searchInput.addEventListener("input", function () {
          clearTimeout(searchTimer);
          searchTimer = setTimeout(renderSearch, 120);
        });

        /* ---------------- quiz engine ---------------- */
        var quiz = null; // {title, order:[ref...], pos, chosen:{pos:optIdx|-1}, timeLeft:{pos:seconds}}
        var timerId = null;

        function shuffle(arr) {
          var a = arr.slice();
          for (var i = a.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var t = a[i]; a[i] = a[j]; a[j] = t;
          }
          return a;
        }

        function chooseFeedbackMode(mode) {
          selectedFeedbackMode = mode === "end" ? "end" : "immediate";
          [els.timingImmediate, els.timingEnd].forEach(function (btn) {
            var active = btn.getAttribute("data-mode") === selectedFeedbackMode;
            btn.classList.toggle("active", active);
            btn.setAttribute("aria-checked", active ? "true" : "false");
          });
        }

        function startQuiz(title, refs, startPos) {
          if (!refs.length) return;
          pendingQuiz = { title: title, refs: refs.slice(), startPos: startPos };
          chooseFeedbackMode("immediate");
          els.timingQuizTitle.textContent = title + " · " + refs.length + (refs.length === 1 ? " question" : " questions");
          show("viewTiming");
        }

        function launchQuiz(title, refs, startPos) {
          var requestedRef = typeof startPos === "number" ? refs[startPos] : null;
          var order = shuffle(refs);
          var firstPos = 0;
          if (requestedRef) {
            var wanted = refKey(requestedRef);
            order.some(function (ref, idx) {
              if (refKey(ref) === wanted) { firstPos = idx; return true; }
              return false;
            });
          }
          quiz = {
            title: title,
            order: order,
            pos: firstPos,
            chosen: {},
            timeLeft: {},
            timerSeconds: selectedSeconds,
            feedbackMode: selectedFeedbackMode,
            startedAt: Date.now()
          };
          pendingQuiz = null;
          show("viewQuiz");
          renderQuestion();
          persistResume();
        }

        /* ---------------- quiz resume ----------------
           The in-progress quiz is saved on every answer/navigation so leaving
           (back button, closing the tab, switching apps) never reshuffles or
           loses it. Stored under its own key: bookmarks, mistakes, stats and
           theme are never touched by resume save/clear. Each saved question
           carries its stem hash; if the bank changed under a saved quiz, the
           stale session is discarded gracefully instead of misaligning. */
        var RESUME_KEY = "fmuQuizResumeV1";
        function persistResume() {
          try {
            if (!quiz || typeof window === "undefined" || !window.localStorage) return;
            syncTimer();
            window.localStorage.setItem(RESUME_KEY, JSON.stringify({
              v: 1,
              title: quiz.title,
              order: quiz.order.map(function (ref) { return refKey(ref); }),
              hashes: quiz.order.map(function (ref) { return stemHash(itemOf(ref)); }),
              pos: quiz.pos,
              chosen: quiz.chosen,
              timeLeft: quiz.timeLeft,
              timerSeconds: quiz.timerSeconds,
              feedbackMode: quiz.feedbackMode,
              startedAt: quiz.startedAt || Date.now(),
              savedAt: Date.now()
            }));
          } catch (e) { /* storage blocked/full: quiz keeps working memory-only */ }
        }
        function clearResume() {
          try {
            if (typeof window !== "undefined" && window.localStorage) {
              window.localStorage.removeItem(RESUME_KEY);
            }
          } catch (e) {}
        }
        function loadResume() {
          try {
            if (typeof window === "undefined" || !window.localStorage) return null;
            var raw = window.localStorage.getItem(RESUME_KEY);
            if (!raw) return null;
            var d = JSON.parse(raw);
            if (!d || d.v !== 1 || typeof d.title !== "string" ||
                !Array.isArray(d.order) || !d.order.length ||
                !Array.isArray(d.hashes) || d.hashes.length !== d.order.length) {
              clearResume(); return null;
            }
            var order = [];
            var legacyOrder = false;
            for (var i = 0; i < d.order.length; i++) {
              var ref = refFromKey(d.order[i]);
              var item = ref ? itemOf(ref) : null;
              if (!item || stemHash(item) !== d.hashes[i]) { clearResume(); return null; }
              if (!REF_BY_ID[d.order[i]]) legacyOrder = true;
              order.push(ref);
            }
            if (legacyOrder) {
              try {
                if (!window.localStorage.getItem(RESUME_KEY + "BackupPreId")) {
                  window.localStorage.setItem(RESUME_KEY + "BackupPreId", raw);
                }
              } catch (e) { /* best-effort backup; resume itself still loads */ }
            }
            var chosen = {};
            if (d.chosen && typeof d.chosen === "object") {
              Object.keys(d.chosen).forEach(function (k) {
                var pos = Number(k), val = d.chosen[k];
                if (pos >= 0 && pos < order.length && typeof val === "number" &&
                    val >= -1 && val < itemOf(order[pos]).options.length) chosen[pos] = val;
              });
            }
            var timeLeft = {};
            if (d.timeLeft && typeof d.timeLeft === "object") {
              Object.keys(d.timeLeft).forEach(function (k) {
                var pos = Number(k), val = d.timeLeft[k];
                if (pos >= 0 && pos < order.length && typeof val === "number" && val >= 0) timeLeft[pos] = val;
              });
            }
            var pos = typeof d.pos === "number" ? Math.min(Math.max(0, d.pos), order.length - 1) : 0;
            return {
              title: d.title, order: order, pos: pos, chosen: chosen, timeLeft: timeLeft,
              timerSeconds: typeof d.timerSeconds === "number" ? d.timerSeconds : 0,
              feedbackMode: d.feedbackMode === "end" ? "end" : "immediate",
              startedAt: typeof d.startedAt === "number" ? d.startedAt : Date.now()
            };
          } catch (e) { return null; }
        }
        function renderResumeCard() {
          if (!els.resumeCard) return;
          var saved = loadResume();
          if (!saved) { els.resumeCard.hidden = true; return; }
          var answered = Object.keys(saved.chosen).length;
          els.resumeTitle.textContent = "Continue where you left off";
          els.resumeMeta.textContent = saved.title + " · Question " + (saved.pos + 1) + " of " +
            saved.order.length + " · " + answered + " answered";
          els.resumeCard.hidden = false;
        }
        function resumeQuiz() {
          var saved = loadResume();
          if (!saved) { renderResumeCard(); return; }
          quiz = saved;
          pendingQuiz = null;
          show("viewQuiz");
          renderQuestion();
          persistResume();
        }

        els.timingImmediate.addEventListener("click", function () { chooseFeedbackMode("immediate"); });
        els.timingEnd.addEventListener("click", function () { chooseFeedbackMode("end"); });
        els.timingContinueBtn.addEventListener("click", function () {
          if (!pendingQuiz) { show("viewHome"); return; }
          launchQuiz(pendingQuiz.title, pendingQuiz.refs, pendingQuiz.startPos);
        });

        function counts() {
          var correct = 0, wrong = 0;
          Object.keys(quiz.chosen).forEach(function (p) {
            var chosen = quiz.chosen[p];
            if (quiz.feedbackMode === "end" && chosen === -1) return;
            var item = itemOf(quiz.order[Number(p)]);
            if (chosen === item.answer) correct++; else wrong++;
          });
          return { correct: correct, wrong: wrong, attempted: correct + wrong };
        }

        function renderScore() {
          var c = counts();
          var examMode = quiz.feedbackMode === "end";
          els.pillCorrect.parentElement.hidden = examMode;
          els.pillWrong.parentElement.hidden = examMode;
          els.pillCorrect.textContent = "Correct " + c.correct;
          els.pillWrong.textContent = "Wrong " + c.wrong;
          els.pillAttempted.textContent = "Attempted " + c.attempted + " / " + quiz.order.length;
          els.progressFill.style.width =
            quiz.order.length ? (c.attempted / quiz.order.length) * 100 + "%" : "0%";
        }

        function fmtTime(s) {
          var m = Math.floor(s / 60);
          var r = s % 60;
          return m + ":" + (r < 10 ? "0" : "") + r;
        }

        function renderTimer() {
          var noTimer = !quiz.timerSeconds;
          els.pillTimer.hidden = noTimer;
          if (noTimer) return;
          var left = quiz.timeLeft[quiz.pos];
          if (left === undefined) left = quiz.timerSeconds;
          els.timerText.textContent = fmtTime(Math.max(0, Math.ceil(left)));
          els.pillTimer.classList.toggle("low", left <= 10.5);
        }

        var timerDeadline = 0;
        var timerPos = -1;
        function syncTimer() {
          if (timerId !== null && quiz && timerPos === quiz.pos) {
            quiz.timeLeft[quiz.pos] = Math.max(0, (timerDeadline - Date.now()) / 1000);
          }
        }
        function stopTimer() {
          syncTimer();
          if (timerId !== null) {
            clearInterval(timerId);
            timerId = null;
          }
        }

        function startTimer() {
          stopTimer();
          if (!quiz.timerSeconds || quiz.chosen[quiz.pos] !== undefined) return;
          if (quiz.timeLeft[quiz.pos] === undefined) quiz.timeLeft[quiz.pos] = quiz.timerSeconds;
          timerPos = quiz.pos;
          timerDeadline = Date.now() + quiz.timeLeft[quiz.pos] * 1000;
          renderTimer();
          timerId = setInterval(function () {
            if (!quiz || timerPos !== quiz.pos) { stopTimer(); return; }
            quiz.timeLeft[quiz.pos] = (timerDeadline - Date.now()) / 1000;
            if (quiz.timeLeft[quiz.pos] <= 0) {
              quiz.timeLeft[quiz.pos] = 0;
              onTimeout();
              return;
            }
            renderTimer();
          }, 250);
        }
        document.addEventListener("visibilitychange", function () {
          if (document.hidden || timerId === null || !quiz || timerPos !== quiz.pos) return;
          quiz.timeLeft[quiz.pos] = (timerDeadline - Date.now()) / 1000;
          if (quiz.timeLeft[quiz.pos] <= 0) {
            quiz.timeLeft[quiz.pos] = 0;
            onTimeout();
          } else {
            renderTimer();
          }
        });

        function advanceExamMode() {
          if (quiz.pos < quiz.order.length - 1) {
            quiz.pos++;
            renderQuestion();
            window.scrollTo(0, 0);
          } else {
            showResults();
          }
        }

        function onTimeout() {
          stopTimer();
          quiz.chosen[quiz.pos] = -1;
          if (quiz.feedbackMode === "end") {
            advanceExamMode();
          } else {
            recordResult(quiz.order[quiz.pos], false, -1);
            renderQuestion();
            renderScore();
          }
          persistResume();
        }

        function renderQuestion() {
          var ref = quiz.order[quiz.pos];
          var item = itemOf(ref);
          els.quizTopic.innerHTML = "";
          var subjectBadge = document.createElement("span");
          subjectBadge.className = "subject-badge " + subjectClass(item.subject);
          subjectBadge.textContent = item.subject;
          els.quizTopic.appendChild(subjectBadge);
          els.quizTopic.appendChild(document.createTextNode("  " + quiz.title + (ref.b === "p" ? " · Practice" : " · Past paper")));
          els.qCard.className = "qcard " + subjectClass(item.subject);
          els.progressFill.className = "fill " + subjectClass(item.subject);
          var bookmarked = !!bookmarkSet[refKey(ref)];
          els.bookmarkBtn.classList.toggle("active", bookmarked);
          els.bookmarkBtn.setAttribute("aria-pressed", bookmarked ? "true" : "false");
          els.bookmarkBtn.firstElementChild.textContent = bookmarked ? "★" : "☆";
          els.bookmarkLabel.textContent = bookmarked ? "Bookmarked" : "Bookmark";
          els.qNum.textContent = "Question " + (quiz.pos + 1) + " of " + quiz.order.length;
          els.qText.textContent = item.q;
          els.qOptions.innerHTML = "";

          var chosen = quiz.chosen[quiz.pos];
          var answered = chosen !== undefined;

          item.options.forEach(function (optText, oi) {
            var btn = document.createElement("button");
            btn.type = "button";
            btn.className = "opt";
            var chip = document.createElement("span");
            chip.className = "chip";
            chip.textContent = LETTERS[oi] || String(oi + 1);
            var label = document.createElement("span");
            label.textContent = optText;
            btn.appendChild(chip);
            btn.appendChild(label);
            var verdict = document.createElement("span");
            verdict.className = "verdict";
            btn.appendChild(verdict);

            if (answered) {
              btn.disabled = true;
              if (quiz.feedbackMode === "end") {
                if (oi === chosen) btn.classList.add("is-selected");
              } else {
                if (oi === item.answer) {
                  btn.classList.add("is-correct");
                  verdict.innerHTML = CHECK_SVG;
                }
                if (oi === chosen && chosen !== item.answer) {
                  btn.classList.add("is-wrong");
                  verdict.innerHTML = CROSS_SVG;
                }
              }
            } else {
              btn.addEventListener("click", function () {
                stopTimer();
                quiz.chosen[quiz.pos] = oi;
                recordResult(quiz.order[quiz.pos], oi === item.answer, oi);
                if (oi === item.answer && quiz.feedbackMode !== "end") fireConfetti(false);
                if (quiz.feedbackMode === "end") {
                  advanceExamMode();
                } else {
                  renderQuestion();
                  renderScore();
                }
                persistResume();
              });
            }
            els.qOptions.appendChild(btn);
          });

          if (answered && quiz.feedbackMode !== "end") {
            els.eAns.textContent =
              "Correct answer: " + (LETTERS[item.answer] || "") + ". " + item.options[item.answer] + " —";
            els.eText.textContent = item.explanation;
            els.qSource.innerHTML = "";
            var srcStrong = document.createElement("strong");
            srcStrong.textContent = "Source: ";
            els.qSource.appendChild(srcStrong);
            els.qSource.appendChild(document.createTextNode(item.source));
            els.qChapter.innerHTML = "";
            var qChStrong = document.createElement("strong");
            qChStrong.textContent = "Chapter: ";
            els.qChapter.appendChild(qChStrong);
            els.qChapter.appendChild(document.createTextNode(chapterLabel(item)));
            renderReferenceKey(els.qRefKey, item);
            els.qTimeout.hidden = chosen !== -1;
            els.qExplain.classList.add("show");
          } else {
            els.qExplain.classList.remove("show");
          }

          els.qTimeoutBanner.hidden = quiz.feedbackMode === "end" || chosen !== -1;

          var paperText = paperLineText(ref, item, true);
          els.qPaper.textContent = paperText;
          els.qPaper.hidden = !paperText;

          els.prevBtn.disabled = quiz.pos === 0;
          var isLast = quiz.pos === quiz.order.length - 1;
          els.nextBtn.textContent = isLast ? "See results" : "Next →";
          renderTimer();
          renderScore();
          startTimer();
        }

        els.prevBtn.addEventListener("click", function () {
          if (quiz.pos > 0) { quiz.pos--; renderQuestion(); persistResume(); window.scrollTo(0, 0); }
        });
        els.nextBtn.addEventListener("click", function () {
          if (quiz.pos < quiz.order.length - 1) {
            quiz.pos++;
            renderQuestion();
            persistResume();
            window.scrollTo(0, 0);
          } else {
            showResults();
          }
        });
        els.finishEarly.addEventListener("click", showResults);
        els.bookmarkBtn.addEventListener("click", function () {
          if (!quiz) return;
          var ref = quiz.order[quiz.pos];
          var key = refKey(ref);
          if (bookmarkSet[key]) {
            delete bookmarkSet[key];
            bookmarkKeys = bookmarkKeys.filter(function (saved) { return saved !== key; });
          } else {
            bookmarkSet[key] = true;
            bookmarkKeys.push(key);
          }
          saveProgress();
          renderQuestion();
        });

        /* ---------------- results ---------------- */
        function makeAccuracyRow(label, correct, attempted) {
          var row = document.createElement("div");
          row.className = "stat-row";
          var head = document.createElement("div");
          head.className = "sr-head";
          var name = document.createElement("span");
          name.className = "sr-name";
          name.textContent = label;
          var nums = document.createElement("span");
          nums.className = "sr-nums";
          nums.textContent = attempted
            ? correct + " / " + attempted + " correct · " + Math.round((correct / attempted) * 100) + "%"
            : "not attempted";
          head.appendChild(name);
          head.appendChild(nums);
          var track = document.createElement("div");
          track.className = "track";
          var fill = document.createElement("div");
          fill.className = "fill";
          fill.style.width = (attempted ? Math.round((correct / attempted) * 100) : 0) + "%";
          track.appendChild(fill);
          row.appendChild(head);
          row.appendChild(track);
          return row;
        }

        function renderExamBreakdown() {
          els.resultBreakdown.innerHTML = "";
          var title = document.createElement("h3");
          title.textContent = "Accuracy in this quiz";
          els.resultBreakdown.appendChild(title);
          var bySubject = {};
          var byPaper = {};
          quiz.order.forEach(function (ref, pos) {
            var chosen = quiz.chosen[pos];
            if (chosen === undefined || chosen === -1) return;
            var item = itemOf(ref);
            var ok = chosen === item.answer;
            var ss = bySubject[item.subject] || (bySubject[item.subject] = { attempted: 0, correct: 0 });
            ss.attempted++;
            if (ok) ss.correct++;
            if (ref.b === "m") {
              paperNames(item).forEach(function (paper) {
                var ps = byPaper[paper] || (byPaper[paper] = { attempted: 0, correct: 0 });
                ps.attempted++;
                if (ok) ps.correct++;
              });
            }
          });
          SUBJECTS.forEach(function (subject) {
            if (bySubject[subject]) {
              els.resultBreakdown.appendChild(makeAccuracyRow(subject, bySubject[subject].correct, bySubject[subject].attempted));
            }
          });
          Object.keys(byPaper).forEach(function (paper) {
            els.resultBreakdown.appendChild(makeAccuracyRow(paper, byPaper[paper].correct, byPaper[paper].attempted));
          });
        }

        function renderFullReview() {
          els.fullReview.innerHTML = "";
          var attempted = [];
          var notAttempted = [];

          quiz.order.forEach(function (ref, pos) {
            var entry = { ref: ref, pos: pos, item: itemOf(ref), chosen: quiz.chosen[pos] };
            if (entry.chosen === undefined || entry.chosen === -1) notAttempted.push(entry);
            else attempted.push(entry);
          });

          function makeSectionHead(titleText, countText, noteText) {
            var fragment = document.createDocumentFragment();
            var head = document.createElement("div");
            head.className = "review-section-head";
            var title = document.createElement("h3");
            title.textContent = titleText;
            var count = document.createElement("span");
            count.className = "review-count";
            count.textContent = countText;
            head.appendChild(title);
            head.appendChild(count);
            fragment.appendChild(head);
            var note = document.createElement("p");
            note.className = "review-section-note";
            note.textContent = noteText;
            fragment.appendChild(note);
            return fragment;
          }

          var attemptedSection = document.createElement("section");
          attemptedSection.className = "review-section";
          attemptedSection.appendChild(makeSectionHead(
            "Attempted",
            attempted.length + (attempted.length === 1 ? " question" : " questions"),
            "Your answer, the correct answer, and the explanation for every question you answered."
          ));

          if (!attempted.length) {
            var noneAttempted = document.createElement("div");
            noneAttempted.className = "empty-note";
            noneAttempted.textContent = "You did not answer any questions in this exam.";
            attemptedSection.appendChild(noneAttempted);
          }

          attempted.forEach(function (entry) {
            var ref = entry.ref;
            var pos = entry.pos;
            var item = entry.item;
            var chosen = entry.chosen;
            var card = document.createElement("article");
            card.className = "review-all-card";
            var num = document.createElement("div");
            num.className = "qnum";
            num.textContent = "Question " + (pos + 1) + " of " + quiz.order.length + " · " + item.subject;
            var question = document.createElement("p");
            question.className = "qtext";
            question.style.marginBottom = "10px";
            question.textContent = item.q;
            var yours = document.createElement("p");
            yours.className = "review-answer " + (chosen === item.answer ? "user-correct" : "user-wrong");
            var yourStrong = document.createElement("strong");
            yourStrong.textContent = "Your answer: ";
            yours.appendChild(yourStrong);
            yours.appendChild(document.createTextNode((LETTERS[chosen] || "") + ". " + item.options[chosen]));
            var correct = document.createElement("p");
            correct.className = "review-answer user-correct";
            var correctStrong = document.createElement("strong");
            correctStrong.textContent = "Correct answer: ";
            correct.appendChild(correctStrong);
            correct.appendChild(document.createTextNode((LETTERS[item.answer] || "") + ". " + item.options[item.answer]));
            var explain = document.createElement("div");
            explain.className = "explain show";
            var ehead = document.createElement("div");
            ehead.className = "ehead";
            ehead.textContent = "Explanation";
            var ebody = document.createElement("div");
            ebody.className = "ebody";
            ebody.textContent = item.explanation;
            var source = document.createElement("div");
            source.className = "source-line";
            var sourceStrong = document.createElement("strong");
            sourceStrong.textContent = "Source: ";
            source.appendChild(sourceStrong);
            source.appendChild(document.createTextNode(item.source));
            explain.appendChild(ehead);
            explain.appendChild(ebody);
            explain.appendChild(source);
            var chLine = document.createElement("div");
            chLine.className = "source-line";
            var chStrong = document.createElement("strong");
            chStrong.textContent = "Chapter: ";
            chLine.appendChild(chStrong);
            chLine.appendChild(document.createTextNode(chapterLabel(item)));
            explain.appendChild(chLine);
            var paperText = paperLineText(ref, item, false);
            card.appendChild(num);
            card.appendChild(question);
            card.appendChild(yours);
            card.appendChild(correct);
            card.appendChild(explain);
            if (paperText) {
              var paper = document.createElement("div");
              paper.className = "paper-line";
              paper.textContent = paperText;
              card.appendChild(paper);
            }
            attemptedSection.appendChild(card);
          });
          els.fullReview.appendChild(attemptedSection);

          var notAttemptedSection = document.createElement("section");
          notAttemptedSection.className = "review-section";
          notAttemptedSection.appendChild(makeSectionHead(
            "Not attempted",
            notAttempted.length + (notAttempted.length === 1 ? " question" : " questions"),
            notAttempted.length
              ? "Correct answers and explanations are hidden. Attempt these questions to reveal them in Learning Mode."
              : "You attempted every question in this exam."
          ));

          notAttempted.forEach(function (entry) {
            var card = document.createElement("article");
            card.className = "review-all-card not-attempted";
            var label = document.createElement("span");
            label.className = "not-attempted-label";
            label.textContent = "Not attempted";
            var question = document.createElement("p");
            question.className = "qtext";
            question.style.margin = "0";
            question.textContent = entry.item.q;
            card.appendChild(label);
            card.appendChild(question);
            notAttemptedSection.appendChild(card);
          });

          if (notAttempted.length) {
            var attemptNow = document.createElement("button");
            attemptNow.type = "button";
            attemptNow.className = "btn primary attempt-now-btn";
            attemptNow.textContent = "Attempt these now";
            attemptNow.addEventListener("click", function () {
              launchLearningReview(notAttempted.map(function (entry) { return entry.ref; }));
            });
            notAttemptedSection.appendChild(attemptNow);
          }
          els.fullReview.appendChild(notAttemptedSection);
        }

        function launchLearningReview(refs) {
          if (!refs.length) return;
          quiz = {
            title: "Not attempted · Learning review",
            order: refs.slice(),
            pos: 0,
            chosen: {},
            timeLeft: {},
            timerSeconds: 0,
            feedbackMode: "immediate",
            startedAt: Date.now()
          };
          pendingQuiz = null;
          show("viewQuiz");
          renderQuestion();
          persistResume();
        }

        function showResults() {
          clearResume();
          if (quiz && !quiz.sessionRecorded) {
            quiz.sessionRecorded = true;
            var sc = counts();
            if (sc.attempted > 0) {
              var secs = Math.max(0, Math.round((Date.now() - (quiz.startedAt || Date.now())) / 1000));
              dashSessions.unshift({
                ts: new Date().toISOString(), title: quiz.title,
                total: quiz.order.length, attempted: sc.attempted, correct: sc.correct, seconds: secs
              });
              dashSessions = dashSessions.slice(0, 50);
              var sdy = dashDays[dashToday()] || (dashDays[dashToday()] = { attempted: 0, correct: 0, seconds: 0 });
              sdy.seconds = (sdy.seconds || 0) + secs;
              saveProgress();
            }
          }
          var c = counts();
          var total = quiz.order.length;
          var pct = total ? Math.round((c.correct / total) * 100) : 0;
          var acc = c.attempted ? Math.round((c.correct / c.attempted) * 100) : 0;
          var examMode = quiz.feedbackMode === "end";
          els.resultTopic.textContent = quiz.title;
          els.resultPct.textContent = (examMode ? acc : pct) + "%";
          els.resultPctLabel.textContent = examMode
            ? "accuracy across attempted questions"
            : "of all questions in this quiz correct";
          els.statTotal.textContent = total;
          els.statAttempted.textContent = c.attempted;
          els.statCorrect.textContent = c.correct;
          els.statWrong.textContent = c.wrong;
          els.statAccuracy.textContent = acc + "%";
          els.statSkipped.textContent = total - c.attempted;
          var msg;
          if (c.attempted === 0) msg = "No questions attempted yet — give it a try!";
          else if (acc >= 90) msg = "Excellent work — keep it up!";
          else if (acc >= 70) msg = "Good going — review your mistakes to push higher.";
          else if (acc >= 50) msg = "Fair attempt — the mistakes review below will help.";
          else msg = "Don't give up — review each mistake and try again.";
          els.resultMsg.textContent = msg;
          els.resultBreakdown.hidden = !examMode;
          els.fullReview.hidden = !examMode;
          if (examMode) {
            renderExamBreakdown();
            renderFullReview();
          } else {
            els.resultBreakdown.innerHTML = "";
            els.fullReview.innerHTML = "";
          }
          var reviewable = mistakePositions().length;
          els.reviewBtn.disabled = reviewable === 0;
          els.reviewBtn.textContent = reviewable === 0
            ? "No mistakes to review"
            : "Review my mistakes (" + reviewable + ")";
          els.retryResultMistakesBtn.disabled = reviewable === 0;
          els.retryResultMistakesBtn.textContent = reviewable === 0
            ? "No mistakes to revise"
            : "Revise my mistakes as a quiz (" + reviewable + ")";
          if (els.downloadResultMistakesBtn) {
            els.downloadResultMistakesBtn.textContent = mistakeKeys.length
              ? "Download My Mistakes (" + mistakeKeys.length + ")"
              : "Download My Mistakes";
          }
          if (els.downloadNoteResult) els.downloadNoteResult.textContent = "";
          show("viewResult");
          if (c.attempted > 0) fireConfetti(true);
        }

        function mistakePositions() {
          var positions = [];
          quiz.order.forEach(function (ref, pos) {
            var chosen = quiz.chosen[pos];
            if (chosen === undefined) return;
            if (chosen === -1) {
              if (quiz.feedbackMode !== "end") positions.push(pos);
            } else if (chosen !== itemOf(ref).answer) {
              positions.push(pos);
            }
          });
          return positions;
        }
        els.retryResultMistakesBtn.addEventListener("click", function () {
          var refs = mistakePositions().map(function (pos) { return quiz.order[pos]; });
          startQuiz("My mistakes · Revise", refs);
        });
        els.restartBtn.addEventListener("click", function () {
          startQuiz(quiz.title, quiz.order.slice());
        });
        els.changeTopicBtn.addEventListener("click", function () {
          quiz = null;
          show("viewHome");
        });

        /* ---------------- review this quiz's mistakes ---------------- */
        var quizMistakes = []; // positions in quiz.order answered incorrectly
        var rPos = 0;

        els.reviewBtn.addEventListener("click", function () {
          quizMistakes = mistakePositions();
          quizMistakes.sort(function (a, b) { return a - b; });
          rPos = 0;
          show("viewReview");
          renderReview();
        });

        function renderReview() {
          var pos = quizMistakes[rPos];
          var ref = quiz.order[pos];
          var item = itemOf(ref);
          var chosen = quiz.chosen[pos];
          els.reviewSub.textContent =
            quiz.title + " · " + item.subject + (ref.b === "p" ? " · Practice" : " · Past paper");
          els.rNum.textContent = "Mistake " + (rPos + 1) + " of " + quizMistakes.length;
          els.rText.textContent = item.q;
          els.rOptions.innerHTML = "";
          item.options.forEach(function (optText, oi) {
            var btn = document.createElement("button");
            btn.type = "button";
            btn.className = "opt";
            btn.disabled = true;
            var chip = document.createElement("span");
            chip.className = "chip";
            chip.textContent = LETTERS[oi] || String(oi + 1);
            var label = document.createElement("span");
            label.textContent = optText;
            btn.appendChild(chip);
            btn.appendChild(label);
            var verdict = document.createElement("span");
            verdict.className = "verdict";
            btn.appendChild(verdict);
            if (oi === item.answer) {
              btn.classList.add("is-correct");
              verdict.innerHTML = CHECK_SVG;
            }
            if (oi === chosen && chosen !== item.answer) {
              btn.classList.add("is-wrong");
              verdict.innerHTML = CROSS_SVG;
            }
            els.rOptions.appendChild(btn);
          });
          els.rAns.textContent =
            (chosen === -1 ? "Timed out. " : "") +
            "Correct answer: " + (LETTERS[item.answer] || "") + ". " + item.options[item.answer] + " —";
          els.rText2.textContent = item.explanation;
          els.rSource.innerHTML = "";
          var srcStrong = document.createElement("strong");
          srcStrong.textContent = "Source: ";
          els.rSource.appendChild(srcStrong);
          els.rSource.appendChild(document.createTextNode(item.source));
          els.rChapter.innerHTML = "";
          var rChStrong = document.createElement("strong");
          rChStrong.textContent = "Chapter: ";
          els.rChapter.appendChild(rChStrong);
          els.rChapter.appendChild(document.createTextNode(chapterLabel(item)));
          renderReferenceKey(els.rRefKey, item);
          var reviewPaperText = paperLineText(ref, item, true);
          els.rPaper.textContent = reviewPaperText;
          els.rPaper.hidden = !reviewPaperText;
          els.rPrevBtn.disabled = rPos === 0;
          els.rNextBtn.disabled = rPos === quizMistakes.length - 1;
        }

        els.rPrevBtn.addEventListener("click", function () {
          if (rPos > 0) { rPos--; renderReview(); window.scrollTo(0, 0); }
        });
        els.rNextBtn.addEventListener("click", function () {
          if (rPos < quizMistakes.length - 1) { rPos++; renderReview(); window.scrollTo(0, 0); }
        });
        els.backToResultBtn.addEventListener("click", function () {
          show("viewResult");
        });

        /* ---------------- download my mistakes ---------------- */
        function escapeHtml(str) {
          return String(str == null ? "" : str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
        }

        function refsFromMistakeKeys() {
          return mistakeKeys.map(function (key) {
            var ref = refFromKey(key);
            return { b: ref.b, i: ref.i, key: key };
          });
        }

        function buildMistakesHTML() {
          var refs = refsFromMistakeKeys();
          var total = refs.length;
          var today = new Date();
          var dateStr = today.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
          var parts = [];
          parts.push("<!DOCTYPE html>");
          parts.push('<html lang="en"><head><meta charset="utf-8">');
          parts.push('<meta name="viewport" content="width=device-width, initial-scale=1">');
          parts.push("<title>FMU Past Papers Quiz — My Mistakes</title>");
          parts.push("<style>");
          parts.push("body{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;margin:0;background:#f5f2ea;color:#17322d;line-height:1.55;}");
          parts.push(".wrap{max-width:760px;margin:0 auto;padding:24px 16px 40px;}");
          parts.push("h1{font-family:Georgia,serif;font-size:26px;margin:0 0 4px;color:#07362f;}");
          parts.push(".credit{font-size:14px;color:#5d726b;margin:0 0 18px;}");
          parts.push(".credit strong{color:#17322d;}");
          parts.push(".meta{font-size:13.5px;color:#5d726b;margin:0 0 20px;}");
          parts.push("h2{font-family:Georgia,serif;font-size:20px;border-bottom:2px solid #d9ab2d;padding-bottom:6px;margin:26px 0 12px;color:#07362f;}");
          parts.push(".card{background:#fffdf7;border:1px solid #ddd3bd;border-radius:12px;padding:16px 16px 14px;margin:0 0 14px;}");
          parts.push(".tag{font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#0b4f47;margin:0 0 6px;}");
          parts.push(".q{font-size:16.5px;font-weight:600;margin:0 0 12px;}");
          parts.push(".opts{list-style:none;margin:0 0 12px;padding:0;}");
          parts.push(".opts li{border:1.5px solid #ddd3bd;border-radius:10px;padding:10px 12px;margin:0 0 8px;background:#fffdf7;font-size:15px;}");
          parts.push(".opts li.correct{border-color:#177245;background:#e0f1e4;}");
          parts.push(".opts li.wrong{border-color:#b02e26;background:#fbe7e2;}");
          parts.push(".badge{display:inline-block;font-size:12px;font-weight:700;border-radius:999px;padding:2px 8px;margin-left:8px;vertical-align:middle;}");
          parts.push(".badge.ok{background:#177245;color:#fff;}");
          parts.push(".badge.no{background:#b02e26;color:#fff;}");
          parts.push(".explain{background:#efe9db;border:1px solid #d9ab2d;border-left:5px solid #d9ab2d;border-radius:10px;padding:12px 14px;font-size:15px;}");
          parts.push(".explain h3{margin:0 0 6px;font-size:13px;letter-spacing:.05em;text-transform:uppercase;color:#b98a12;}");
          parts.push(".source{margin-top:10px;padding-top:8px;border-top:1px dashed #ddd3bd;font-size:13.5px;color:#5d726b;}");
          parts.push(".from{margin-top:10px;font-size:13.5px;color:#5d726b;}");
          parts.push(".your{font-size:14px;font-weight:600;color:#b02e26;margin:0 0 10px;}");
          parts.push("footer{margin-top:28px;padding-top:14px;border-top:1px solid #ddd3bd;font-size:13.5px;color:#5d726b;text-align:center;}");
          parts.push("@media print{body{background:#fff;}.wrap{max-width:none;padding:12px;}.card{break-inside:avoid;box-shadow:none;}}");
          parts.push("</style></head><body><div class=\"wrap\">");
          parts.push("<h1>FMU Past Papers Quiz &mdash; My Mistakes</h1>");
          parts.push('<p class="credit"><strong>Dr. Habib Ullah</strong> Batch 30 FMU</p>');
          parts.push('<p class="meta">' + escapeHtml(total + (total === 1 ? " question" : " questions") + " to revise &middot; Downloaded " + dateStr) + "</p>");

          SUBJECTS.forEach(function (subject) {
            var group = refs.filter(function (ref) { return itemOf(ref).subject === subject; });
            if (!group.length) return;
            parts.push("<h2>" + escapeHtml(subject) + " <span style=\"font-size:13px;color:#5d726b;font-weight:600;\">" + group.length + (group.length === 1 ? " question" : " questions") + "</span></h2>");
            group.forEach(function (ref, idx) {
              var item = itemOf(ref);
              var pick = mistakePicks[ref.key];
              if (typeof pick !== "number") pick = -1;
              var typeTag = (ref.b === "p" ? "Practice MCQ" : "Past paper");
              parts.push('<div class="card">');
              parts.push('<p class="tag">' + escapeHtml(subject + " · " + typeTag) + "</p>");
              parts.push('<p class="q">' + (idx + 1) + ". " + escapeHtml(item.q) + "</p>");
              if (pick === -1) {
                parts.push('<p class="your">Timed out &mdash; no answer selected.</p>');
              } else if (pick !== item.answer) {
                parts.push('<p class="your">Your answer: ' + escapeHtml((LETTERS[pick] || "") + ". " + (item.options[pick] || "")) + "</p>");
              }
              parts.push('<ul class="opts">');
              item.options.forEach(function (optText, oi) {
                var cls = "";
                var badge = "";
                if (oi === item.answer) { cls = "correct"; badge = '<span class="badge ok">&#10003; Correct</span>'; }
                else if (oi === pick) { cls = "wrong"; badge = '<span class="badge no">&#10007; Your answer</span>'; }
                parts.push("<li" + (cls ? ' class="' + cls + '"' : "") + "><strong>" + escapeHtml(LETTERS[oi] || String(oi + 1)) + ".</strong> " + escapeHtml(optText) + badge + "</li>");
              });
              parts.push("</ul>");
              parts.push('<div class="explain"><h3>Explanation</h3><p style="margin:0;"><strong>Correct answer: ' + escapeHtml((LETTERS[item.answer] || "") + ". " + (item.options[item.answer] || "")) + "</strong> &mdash; " + escapeHtml(item.explanation) + '</p><div class="source"><strong>Source:</strong> ' + escapeHtml(item.source) + "</div>" + referenceKeyHtml(item) + "</div>");
              var fromText = paperLineText(ref, item, false);
              if (fromText) parts.push('<div class="from">' + escapeHtml(fromText) + "</div>");
              parts.push("</div>");
            });
          });

          // Any subjects outside the main list (safety net)
          var extra = refs.filter(function (ref) { return SUBJECTS.indexOf(itemOf(ref).subject) === -1; });
          if (extra.length) {
            parts.push("<h2>Other</h2>");
            extra.forEach(function (ref, idx) {
              var item = itemOf(ref);
              var pick = mistakePicks[ref.key];
              if (typeof pick !== "number") pick = -1;
              parts.push('<div class="card">');
              parts.push('<p class="tag">' + escapeHtml(item.subject) + "</p>");
              parts.push('<p class="q">' + (idx + 1) + ". " + escapeHtml(item.q) + "</p>");
              if (pick === -1) parts.push('<p class="your">Timed out &mdash; no answer selected.</p>');
              parts.push('<ul class="opts">');
              item.options.forEach(function (optText, oi) {
                var cls = oi === item.answer ? "correct" : (oi === pick ? "wrong" : "");
                var badge = oi === item.answer ? '<span class="badge ok">&#10003; Correct</span>' : (oi === pick ? '<span class="badge no">&#10007; Your answer</span>' : "");
                parts.push("<li" + (cls ? ' class="' + cls + '"' : "") + "><strong>" + escapeHtml(LETTERS[oi] || String(oi + 1)) + ".</strong> " + escapeHtml(optText) + badge + "</li>");
              });
              parts.push("</ul>");
              parts.push('<div class="explain"><h3>Explanation</h3><p style="margin:0;"><strong>Correct answer: ' + escapeHtml((LETTERS[item.answer] || "") + ". " + (item.options[item.answer] || "")) + "</strong> &mdash; " + escapeHtml(item.explanation) + '</p><div class="source"><strong>Source:</strong> ' + escapeHtml(item.source) + "</div>" + referenceKeyHtml(item) + "</div>");
              var fromText = paperLineText(ref, item, false);
              if (fromText) parts.push('<div class="from">' + escapeHtml(fromText) + "</div>");
              parts.push("</div>");
            });
          }

          parts.push("<footer>FMU Past Papers Quiz &mdash; keep revising these until they stick.</footer>");
          parts.push("</div></body></html>");
          return parts.join("\n");
        }

        function downloadMyMistakes(noteEl) {
          if (!mistakeKeys.length) {
            if (noteEl) noteEl.textContent = "No mistakes yet in this visit \u2014 attempt a quiz first";
            return;
          }
          if (noteEl) noteEl.textContent = "Preparing your download\u2026";
          try {
            var html = buildMistakesHTML();
            var blob = new Blob([html], { type: "text/html;charset=utf-8" });
            var url = (window.URL && window.URL.createObjectURL) ? window.URL.createObjectURL(blob) : null;
            var a = document.createElement("a");
            a.download = "FMU-My-Mistakes.html";
            if (url) {
              a.href = url;
            } else {
              a.href = "data:text/html;charset=utf-8," + encodeURIComponent(html);
            }
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            if (url) {
              setTimeout(function () {
                try { window.URL.revokeObjectURL(url); } catch (e) {}
              }, 800);
            }
            if (noteEl) noteEl.textContent = "Downloaded \u2014 check your downloads folder for FMU-My-Mistakes.html";
          } catch (err) {
            if (noteEl) noteEl.textContent = "Download could not start in this browser \u2014 try again, or open My Mistakes and retry.";
          }
        }

        if (els.downloadResultMistakesBtn) {
          els.downloadResultMistakesBtn.addEventListener("click", function () {
            downloadMyMistakes(els.downloadNoteResult);
          });
        }
        if (els.downloadMistakesBtn) {
          els.downloadMistakesBtn.addEventListener("click", function () {
            downloadMyMistakes(els.downloadNoteMistakes);
          });
        }

        /* ---------------- my mistakes ---------------- */
        function renderMistakes() {
          var refs = mistakeKeys.map(refFromKey).filter(Boolean);
          els.mistakesSub.textContent = refs.length === 0
            ? "Questions you answer wrong — or run out of time on — collect here, grouped by subject, so you can focus on exactly what tripped you up."
            : refs.length + (refs.length === 1 ? " question" : " questions") + " saved from your quizzes, grouped by subject.";
          els.retryMistakesBtn.disabled = refs.length === 0;
          els.retryMistakesBtn.textContent = refs.length === 0
            ? "Retry these as a quiz"
            : "Retry these as a quiz (" + refs.length + ")";
          if (els.downloadMistakesBtn) {
            els.downloadMistakesBtn.textContent = refs.length === 0
              ? "Download My Mistakes"
              : "Download My Mistakes (" + refs.length + ")";
          }
          if (els.downloadNoteMistakes) els.downloadNoteMistakes.textContent = "";
          els.clearMistakesBtn.disabled = refs.length === 0;
          els.mistakesList.innerHTML = "";

          if (refs.length === 0) {
            var empty = document.createElement("div");
            empty.className = "empty-note";
            empty.textContent = "No mistakes saved yet. Start any quiz — anything you get wrong will appear here.";
            els.mistakesList.appendChild(empty);
            return;
          }

          SUBJECTS.forEach(function (subject) {
            var group = refs.filter(function (ref) { return itemOf(ref).subject === subject; });
            if (!group.length) return;
            var head = document.createElement("div");
            head.className = "subject-head serif";
            head.appendChild(document.createTextNode(subject));
            var tot = document.createElement("span");
            tot.className = "subject-total";
            tot.textContent = group.length + (group.length === 1 ? " question" : " questions");
            head.appendChild(tot);
            els.mistakesList.appendChild(head);

            group.forEach(function (ref) {
              var item = itemOf(ref);
              var card = document.createElement("div");
              card.className = "qcard mistake-item";
              var tag = document.createElement("div");
              tag.className = "mtag";
              tag.textContent = subject + (ref.b === "p" ? " · Practice MCQ" : " · Past paper");
              var qt = document.createElement("p");
              qt.className = "qtext";
              qt.style.marginBottom = "14px";
              qt.textContent = item.q;
              var opts = document.createElement("div");
              opts.className = "options";
              item.options.forEach(function (optText, oi) {
                var btn = document.createElement("button");
                btn.type = "button";
                btn.className = "opt";
                btn.disabled = true;
                var chip = document.createElement("span");
                chip.className = "chip";
                chip.textContent = LETTERS[oi] || String(oi + 1);
                var label = document.createElement("span");
                label.textContent = optText;
                btn.appendChild(chip);
                btn.appendChild(label);
                var verdict = document.createElement("span");
                verdict.className = "verdict";
                btn.appendChild(verdict);
                if (oi === item.answer) {
                  btn.classList.add("is-correct");
                  verdict.innerHTML = CHECK_SVG;
                }
                opts.appendChild(btn);
              });
              var ex = document.createElement("div");
              ex.className = "explain";
              var eh = document.createElement("div");
              eh.className = "ehead";
              eh.textContent = "Explanation";
              var eb = document.createElement("div");
              eb.className = "ebody";
              var ea = document.createElement("span");
              ea.className = "eans";
              ea.textContent = "Correct answer: " + (LETTERS[item.answer] || "") + ". " + item.options[item.answer] + " —";
              eb.appendChild(ea);
              eb.appendChild(document.createTextNode(" " + item.explanation));
              var sl = document.createElement("div");
              sl.className = "source-line";
              var ss2 = document.createElement("strong");
              ss2.textContent = "Source: ";
              sl.appendChild(ss2);
              sl.appendChild(document.createTextNode(item.source));
              ex.appendChild(eh);
              ex.appendChild(eb);
              ex.appendChild(sl);
              var chLine = document.createElement("div");
              chLine.className = "source-line";
              var chStrong = document.createElement("strong");
              chStrong.textContent = "Chapter: ";
              chLine.appendChild(chStrong);
              chLine.appendChild(document.createTextNode(chapterLabel(item)));
              ex.appendChild(chLine);
              var mistakePaperText = paperLineText(ref, item, false);
              if (mistakePaperText) {
                var paperLine = document.createElement("div");
                paperLine.className = "paper-line";
                paperLine.textContent = mistakePaperText;
                ex.appendChild(paperLine);
              }
              card.appendChild(tag);
              card.appendChild(qt);
              card.appendChild(opts);
              card.appendChild(ex);
              els.mistakesList.appendChild(card);
            });
          });
        }

        els.retryMistakesBtn.addEventListener("click", function () {
          var refs = mistakeKeys.map(refFromKey).filter(Boolean);
          startQuiz("My Mistakes · Retry", refs);
        });

        var clearArmed = false;
        els.clearMistakesBtn.addEventListener("click", function () {
          if (!clearArmed) {
            clearArmed = true;
            els.clearMistakesBtn.textContent = "Tap again to confirm clear";
            setTimeout(function () {
              clearArmed = false;
              els.clearMistakesBtn.textContent = "Clear all mistakes";
            }, 3000);
            return;
          }
          clearArmed = false;
          els.clearMistakesBtn.textContent = "Clear all mistakes";
          mistakeKeys = [];
          mistakeSet = {};
          mistakePicks = {};
          renderMistakes();
          saveProgress();
        });
        els.mistakesHomeBtn.addEventListener("click", function () { show("viewHome"); });

        /* ---------------- my stats ---------------- */
        function renderStats() {
          els.stAttempted.textContent = stats.attempted;
          els.stCorrect.textContent = stats.correct;
          els.stWrong.textContent = stats.wrong;
          els.stAccuracy.textContent = stats.attempted
            ? Math.round((stats.correct / stats.attempted) * 100) + "%"
            : "0%";
          els.statsBySubject.innerHTML = "";
          CHAPTER_SUBJECTS.forEach(function (subject) {
            var s = stats.bySubject[subject] || { attempted: 0, correct: 0, wrong: 0 };
            var acc = s.attempted ? Math.round((s.correct / s.attempted) * 100) : 0;
            var row = document.createElement("div");
            row.className = "stat-row " + subjectClass(subject);
            var head = document.createElement("div");
            head.className = "sr-head";
            var nm = document.createElement("span");
            nm.className = "sr-name";
            nm.textContent = subject;
            var nums = document.createElement("span");
            nums.className = "sr-nums";
            nums.textContent = s.attempted === 0
              ? "not attempted yet"
              : s.correct + " / " + s.attempted + " correct · " + acc + "%";
            head.appendChild(nm);
            head.appendChild(nums);
            var track = document.createElement("div");
            track.className = "track";
            var fill = document.createElement("div");
            fill.className = "fill " + subjectClass(subject);
            fill.style.width = acc + "%";
            track.appendChild(fill);
            row.appendChild(head);
            row.appendChild(track);
            els.statsBySubject.appendChild(row);
          });
          els.statsByPaper.innerHTML = "";
          PAPER_NAMES.forEach(function (paper) {
            var s = stats.byPaper[paper] || { attempted: 0, correct: 0, wrong: 0 };
            var acc = s.attempted ? Math.round((s.correct / s.attempted) * 100) : 0;
            var row = document.createElement("div");
            row.className = "stat-row";
            var head = document.createElement("div");
            head.className = "sr-head";
            var nm = document.createElement("span");
            nm.className = "sr-name";
            nm.textContent = paper;
            var nums = document.createElement("span");
            nums.className = "sr-nums";
            nums.textContent = s.attempted === 0 ? "not attempted yet" : s.correct + " / " + s.attempted + " · " + acc + "%";
            head.appendChild(nm);
            head.appendChild(nums);
            var track = document.createElement("div");
            track.className = "track";
            var fill = document.createElement("div");
            fill.className = "fill";
            fill.style.width = acc + "%";
            track.appendChild(fill);
            row.appendChild(head);
            row.appendChild(track);
            els.statsByPaper.appendChild(row);
          });
        }

        var resetArmed = false;
        els.resetStatsBtn.addEventListener("click", function () {
          if (!resetArmed) {
            resetArmed = true;
            els.resetStatsBtn.textContent = "Tap again to confirm reset";
            setTimeout(function () {
              resetArmed = false;
              els.resetStatsBtn.textContent = "Reset stats";
            }, 3000);
            return;
          }
          resetArmed = false;
          els.resetStatsBtn.textContent = "Reset stats";
          stats = freshStats();
          renderStats();
          saveProgress();
        });
        els.statsHomeBtn.addEventListener("click", function () { show("viewHome"); });

        /* ---------------- send a review ---------------- */
        function reviewPayload() {
          var name = els.reviewName.value.trim();
          var text = els.reviewText.value.trim();
          if (!text) return "";
          return (name ? "Name: " + name + "\n" : "") + "Review: " + text;
        }

        els.copyReviewBtn.addEventListener("click", function () {
          var text = reviewPayload();
          if (!text) {
            els.copyNote.textContent = "Write your review first, then copy it.";
            els.reviewText.focus();
            return;
          }
          function done() {
            els.copyNote.textContent = "Copied — now tap “Send via Instagram” and paste it in the chat.";
          }
          function fallback() {
            els.reviewText.focus();
            els.reviewText.select();
            try { document.execCommand("copy"); } catch (e) {}
            done();
          }
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done, fallback);
          } else {
            fallback();
          }
        });
        els.sendHomeBtn.addEventListener("click", function () { show("viewHome"); });

        els.copyEmailBtn.addEventListener("click", function () {
          var addr = "hurookhan80@gmail.com";
          function done() {
            els.emailCopyNote.textContent = "Email address copied — paste it in your Gmail/mail app";
          }
          function fallback() {
            var ta = document.createElement("textarea");
            ta.value = addr;
            ta.style.position = "fixed";
            ta.style.opacity = "0";
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand("copy"); } catch (e) {}
            document.body.removeChild(ta);
            done();
          }
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(addr).then(done, fallback);
          } else {
            fallback();
          }
        });


        /* ---------------- QuizMate helper ---------------- */
        function qmAddMessage(text, who, actions) {
          if (!els.quizMateMessages) return;
          var msg = document.createElement("div");
          msg.className = "qm-msg " + (who === "user" ? "user" : "bot");
          msg.textContent = text;
          if (actions && actions.length) {
            var wrap = document.createElement("div");
            wrap.className = "qm-actions";
            actions.forEach(function (action) {
              var btn = document.createElement("button");
              btn.type = "button";
              btn.className = "qm-action";
              btn.textContent = action.label;
              btn.addEventListener("click", function () {
                qmClose();
                action.run();
              });
              wrap.appendChild(btn);
            });
            msg.appendChild(wrap);
          }
          els.quizMateMessages.appendChild(msg);
          els.quizMateMessages.scrollTop = els.quizMateMessages.scrollHeight;
        }
        function qmOpen() {
          if (!els.quizMatePanel) return;
          els.quizMatePanel.classList.add("open");
          if (!els.quizMateMessages.childElementCount) {
            qmAddMessage("Hi! Ask me about chapters, MCQs, papers, mistakes, or stats. I answer from this quiz bank.", "bot");
          }
          setTimeout(function () { if (els.quizMateInput) els.quizMateInput.focus(); }, 50);
        }
        function qmClose() {
          if (els.quizMatePanel) els.quizMatePanel.classList.remove("open");
        }
        function qmGoHome() {
          show("viewHome");
        }
        function qmOpenPapers() {
          qmGoHome();
          var details = els.paperList && els.paperList.closest ? els.paperList.closest("details") : null;
          if (details) details.open = true;
          if (els.paperList) els.paperList.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        function qmOpenChapter(entry) {
          qmGoHome();
          renderChapterDetail(entry.subject, entry.group);
          if (els.chapterPanel) els.chapterPanel.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        function qmTopChapters(query) {
          var queryText = normalizeSearchText(query);
          var queryTokens = searchTokens(query);
          if (queryText.length < 2) return [];
          return buildChapterSearchIndex().map(function (entry) {
            return { entry: entry, score: scoreChapterSearchEntry(entry, queryText, queryTokens) };
          }).filter(function (row) { return row.score > 0; }).sort(function (a, b) {
            if (b.score !== a.score) return b.score - a.score;
            if (a.entry.subjectOrder !== b.entry.subjectOrder) return a.entry.subjectOrder - b.entry.subjectOrder;
            return a.entry.groupOrder - b.entry.groupOrder;
          }).slice(0, 3);
        }
        function qmBestMcq(query) {
          var tokens = searchTokens(query).filter(function (t) { return t.length > 2; });
          if (!tokens.length) return null;
          var best = null;
          [["m", MCQ_BANK], ["p", PRACTICE_BANK]].forEach(function (pair) {
            pair[1].forEach(function (item, i) {
              var text = normalizeSearchText(item.q + " " + item.options.join(" ") + " " + (item.explanation || "") + " " + (item.source || "") + " " + chapterLabel(item));
              var score = 0;
              tokens.forEach(function (t) { if (text.indexOf(t) !== -1) score += 2; });
              if (normalizeSearchText(item.q).indexOf(normalizeSearchText(query)) !== -1) score += 8;
              if (!best || score > best.score) best = { ref: { b: pair[0], i: i }, item: item, score: score };
            });
          });
          return best && best.score >= 4 ? best : null;
        }
        function qmCurrentItem() {
          if (!quiz || currentViewId !== "viewQuiz" || !quiz.order || !quiz.order[quiz.pos]) return null;
          return { ref: quiz.order[quiz.pos], item: itemOf(quiz.order[quiz.pos]), chosen: quiz.chosen[quiz.pos] };
        }
        function qmExplainItem(item) {
          return "Correct answer: " + (LETTERS[item.answer] || "") + ". " + item.options[item.answer] + "\n" + item.explanation + "\nSource: " + item.source + "\nChapter: " + chapterLabel(item);
        }
        function qmWeakTopicsText() {
          var parts = [];
          var subjects = SUBJECTS.map(function (subject) {
            var s = stats.bySubject[subject] || { attempted: 0, correct: 0, wrong: 0 };
            return { subject: subject, attempted: s.attempted, wrong: s.wrong, acc: s.attempted ? Math.round((s.correct / s.attempted) * 100) : 0 };
          }).filter(function (s) { return s.attempted >= 3; }).sort(function (a, b) { return a.acc - b.acc; });
          if (subjects.length) parts.push("Weakest subject: " + subjects[0].subject + " (" + subjects[0].acc + "% correct, " + subjects[0].wrong + " wrong).");
          var chapterCounts = {};
          mistakeKeys.forEach(function (key) {
            var item = itemOf(refFromKey(key));
            var label = item.subject + " · " + chapterLabel(item);
            chapterCounts[label] = (chapterCounts[label] || 0) + 1;
          });
          var topChapters = Object.keys(chapterCounts).sort(function (a, b) { return chapterCounts[b] - chapterCounts[a]; }).slice(0, 3);
          if (topChapters.length) parts.push("Revise these first: " + topChapters.map(function (label) { return label + " (" + chapterCounts[label] + " mistakes)"; }).join("; ") + ".");
          if (!parts.length) return "No weak topics yet. Attempt a quiz first, then I will use your mistakes and stats to guide revision.";
          return parts.join("\n");
        }
        function qmAnswer(raw) {
          var query = String(raw || "").trim();
          if (!query) return;
          qmAddMessage(query, "user");
          var q = normalizeSearchText(query);
          var current = qmCurrentItem();
          var examLocked = current && quiz.feedbackMode === "end" && current.chosen === undefined;
          if (examLocked && /(explain|answer|correct|why|mcq|question|chapter|topic|axilla|heart|epithelium)/.test(q)) {
            qmAddMessage("Exam Mode is on, so I will not reveal answers during the quiz. Finish the quiz, then ask me to explain it.", "bot");
            return;
          }
          if (/(past paper|paper|batch|send up|sendup|proff)/.test(q)) {
            qmAddMessage("Past papers are grouped by batch on the home page. Open Browse every Paper / Year, choose Batch 30, 29, 28, 27, or Other Papers, then tap a paper to start it.", "bot", [{ label: "Open papers", run: qmOpenPapers }]);
            return;
          }
          if (/(report|review|error in|wrong question|mistake in question|correction)/.test(q)) {
            qmAddMessage("Use Send a Review to report a wrong question, wrong answer, or correction. Write the question and the correct source if you know it.", "bot", [{ label: "Send a Review", run: function () { show("viewSend"); } }]);
            return;
          }
          if (/(mistake|download)/.test(q)) {
            qmAddMessage("My Mistakes collects questions you answered wrong or timed out on. You can retry them as a quiz or download them for revision. Saved mistakes now: " + mistakeKeys.length + ".", "bot", [{ label: "Open My Mistakes", run: function () { renderMistakes(); show("viewMistakes"); } }]);
            return;
          }
          if (/(weak|stats|accuracy|score|progress)/.test(q)) {
            qmAddMessage(qmWeakTopicsText(), "bot", [
              { label: "Open My Stats", run: function () { renderStats(); show("viewStats"); } },
              { label: "Revise mistakes", run: function () { renderMistakes(); show("viewMistakes"); } }
            ]);
            return;
          }
          if (/bookmark/.test(q)) {
            var bookmarkRefs = Object.keys(bookmarkSet).map(refFromKey).filter(Boolean);
            qmAddMessage(bookmarkRefs.length ? "You have " + bookmarkRefs.length + " bookmarked question(s). You can revise them as a quiz." : "No bookmarks yet. During a quiz, tap Bookmark on any question to save it for revision.", "bot", bookmarkRefs.length ? [{ label: "Revise bookmarks", run: function () { startQuiz("Bookmarks · Revise", bookmarkRefs); } }] : [{ label: "Go home", run: qmGoHome }]);
            return;
          }
          if (/(learning mode|exam mode|mode)/.test(q)) {
            qmAddMessage("Learning Mode shows the correct answer and explanation after each question. Exam Mode hides answers during the quiz and shows the review at the end.", "bot");
            return;
          }
          if (/(timer|time out|timeout|seconds)/.test(q)) {
            qmAddMessage("You can choose the time per question before starting. If time runs out in Learning Mode, that question is counted wrong and the explanation is shown.", "bot", [{ label: "Go home", run: qmGoHome }]);
            return;
          }
          if (/(chapter not confirmed|not confirmed|unverified)/.test(q)) {
            qmAddMessage("Chapter not confirmed yet means the question could not be matched to a book chapter with confidence, so it is kept separate instead of being guessed into a chapter.", "bot", [{ label: "Browse chapters", run: qmGoHome }]);
            return;
          }
          if (/(start|how to|begin|use)/.test(q) && q.length < 45) {
            qmAddMessage("Choose a paper and subject, set the timer, tap Start, then choose Learning Mode or Exam Mode.", "bot", [{ label: "Go home", run: qmGoHome }]);
            return;
          }
          if (/(explain|why|correct answer|this mcq|this question)/.test(q) && current) {
            if (quiz.feedbackMode !== "end" && current.chosen === undefined) {
              qmAddMessage("Answer this question first. In Learning Mode, I can explain it right after your attempt.", "bot");
              return;
            }
            qmAddMessage(qmExplainItem(current.item), "bot", [{ label: "Open chapter", run: function () { var rows = qmTopChapters(chapterLabel(current.item)); if (rows.length) qmOpenChapter(rows[0].entry); else qmGoHome(); } }]);
            return;
          }
          var chapters = qmTopChapters(query);
          var best = qmBestMcq(query);
          if (chapters.length) {
            var top = chapters[0].entry;
            var text = "Best match: " + top.subject + " · " + top.label + " (" + top.group.refs.length + " MCQs).";
            if (chapters.length > 1) text += "\nAlso related: " + chapters.slice(1).map(function (row) { return row.entry.subject + " · " + row.entry.label; }).join("; ") + ".";
            if (best) text += "\n\nClosest MCQ: " + best.item.q + "\n" + qmExplainItem(best.item);
            qmAddMessage(text, "bot", [{ label: "Open chapter", run: function () { qmOpenChapter(top); } }]);
            return;
          }
          if (best) {
            qmAddMessage("Closest MCQ I found:\n" + best.item.q + "\n" + qmExplainItem(best.item), "bot");
            return;
          }
          qmAddMessage("I could not find that in this quiz bank. Try a shorter topic, a chapter name, or words from the MCQ.", "bot");
        }
        if (els.quizMateLauncher) els.quizMateLauncher.addEventListener("click", qmOpen);
        if (els.quizMateClose) els.quizMateClose.addEventListener("click", qmClose);
        if (els.quizMateForm) els.quizMateForm.addEventListener("submit", function (event) {
          event.preventDefault();
          var value = els.quizMateInput.value;
          els.quizMateInput.value = "";
          qmAnswer(value);
        });
        Array.prototype.forEach.call(document.querySelectorAll("[data-qm-quick]"), function (btn) {
          btn.addEventListener("click", function () { qmAnswer(btn.getAttribute("data-qm-quick")); });
        });

        /* ---------------- welcome, home, and graceful exit ---------------- */
        var farewellBackdrop = document.getElementById("farewellBackdrop");
        var farewellReviewBtn = document.getElementById("farewellReviewBtn");
        var farewellLeaveBtn = document.getElementById("farewellLeaveBtn");
        var exitGuardArmed = false;
        var farewellShown = false;
        var leavingApproved = false;

        function armExitGuard() {
          if (exitGuardArmed) return;
          exitGuardArmed = true;
          try { window.history.pushState({ fmuQuizExitGuard: true }, ""); } catch (e) {}
        }
        function showFarewell() {
          if (farewellShown) return;
          farewellShown = true;
          farewellBackdrop.hidden = false;
          farewellReviewBtn.focus();
        }
        window.addEventListener("popstate", function () {
          if (leavingApproved) return;
          if (currentViewId === "viewHome" && !farewellShown) {
            try { window.history.pushState({ fmuQuizExitGuard: true }, ""); } catch (e) {}
            showFarewell();
          }
        });
        window.addEventListener("beforeunload", function (event) {
          if (leavingApproved) return;
          if (currentViewId !== "viewQuiz" || !quiz) return;
          event.preventDefault();
          event.returnValue = "";
        });
        function closeFarewell() {
          farewellBackdrop.hidden = true;
          farewellShown = false;
        }
        farewellReviewBtn.addEventListener("click", closeFarewell);
        farewellLeaveBtn.addEventListener("click", function () {
          leavingApproved = true;
          farewellBackdrop.hidden = true;
          farewellShown = false;
          try {
            if (exitGuardArmed) window.history.go(-2);
            else window.history.back();
          } catch (e) { window.history.back(); }
        });
        document.addEventListener("keydown", function (event) {
          if (farewellBackdrop.hidden) return;
          if (event.key === "Escape") { closeFarewell(); return; }
          if (event.key !== "Tab") return;
          var focusables = [farewellReviewBtn, farewellLeaveBtn];
          var idx = focusables.indexOf(document.activeElement);
          event.preventDefault();
          var next = event.shiftKey
            ? focusables[(idx <= 0 ? focusables.length : idx) - 1]
            : focusables[(idx + 1) % focusables.length];
          next.focus();
        });

        function setWelcomeStep(stepNumber) {
          [els.welcomeStep1, els.welcomeStep2, els.welcomeStep3].forEach(function (step, index) {
            var active = index === stepNumber - 1;
            step.classList.toggle("active", active);
            step.setAttribute("aria-hidden", active ? "false" : "true");
          });
          window.scrollTo(0, 0);
          var heading = document.getElementById("welcomeHeading" + stepNumber);
          if (heading) heading.focus({ preventScroll: true });
        }
        function enterQuizMenu() {
          show("viewHome");
          armExitGuard();
        }
        els.welcomeNextOne.addEventListener("click", function () { setWelcomeStep(2); });
        els.welcomeNextTwo.addEventListener("click", function () { setWelcomeStep(3); });
        els.welcomeSkipOne.addEventListener("click", enterQuizMenu);
        els.welcomeSkipTwo.addEventListener("click", enterQuizMenu);
        els.welcomeSkipThree.addEventListener("click", enterQuizMenu);
        els.welcomeStartBtn.addEventListener("click", enterQuizMenu);
        els.homeBtn.addEventListener("click", function () {
          persistResume();
          quiz = null;
          pendingQuiz = null;
          show("viewHome");
          armExitGuard();
        });
        if (els.resumeBtn) els.resumeBtn.addEventListener("click", resumeQuiz);
        if (els.resumeDiscardBtn) els.resumeDiscardBtn.addEventListener("click", function () {
          clearResume();
          renderResumeCard();
        });
        window.addEventListener("pagehide", persistResume);
        document.addEventListener("visibilitychange", function () {
          if (document.hidden) persistResume();
        });


        /* ---------------- student dashboard ----------------
           Ported from the premium test site and adapted to this site's
           data: stats by subject/paper/chapter, mistakes, bookmarks, plus
           the dashAttempts/dashDays/dashSessions/dashQueue records above.
           Every number shown comes from the student's own answers. */
        var dashTab = "subject";
        var DASH_GOAL = 20;
        function dashEsc(s) {
          return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
          });
        }
        function dashFmtTime(sec) {
          sec = sec || 0;
          if (sec < 60) return sec + "s";
          var m = Math.round(sec / 60);
          return m < 60 ? m + " min" : Math.floor(m / 60) + "h " + (m % 60) + "m";
        }
        function dashRefOfKey(k) { return refFromKey(k); }
        function dashAllRefs() { return allRefs("m").concat(allRefs("p")); }
        function dashWeakChapters() {
          var out = [];
          Object.keys(stats.byChapter || {}).forEach(function (k) {
            var v = stats.byChapter[k];
            if (v && v.attempted >= 5) {
              out.push({ k: k, attempted: v.attempted, correct: v.correct, acc: Math.round(100 * v.correct / v.attempted) });
            }
          });
          out.sort(function (a, b) { return a.acc - b.acc; });
          return out;
        }
        function dashQueueEntries() {
          var now = Date.now();
          var seen = {};
          var entries = [];
          Object.keys(dashQueue).forEach(function (k) {
            var ref = dashRefOfKey(k);
            if (!ref || !itemOf(ref)) return;
            seen[k] = true;
            entries.push({ key: k, ref: ref, due: dashQueue[k].due || now });
          });
          /* Saved mistakes from before the queue existed are due now. */
          mistakeKeys.forEach(function (k) {
            if (seen[k]) return;
            var ref = dashRefOfKey(k);
            if (ref && itemOf(ref)) entries.push({ key: k, ref: ref, due: now });
          });
          entries.sort(function (a, b) { return a.due - b.due; });
          return entries;
        }
        function dashDueRefs() {
          var now = Date.now();
          return dashQueueEntries().filter(function (e) { return e.due <= now; })
            .map(function (e) { return e.ref; });
        }
        function dashDrillRefs(refs, n) {
          var wrong = [], unseen = [], rest = [];
          refs.forEach(function (ref) {
            var k = refKey(ref);
            if (mistakeSet[k]) wrong.push(ref);
            else if (!dashAttempts[k]) unseen.push(ref);
            else rest.push(ref);
          });
          return shuffle(wrong).concat(shuffle(unseen), shuffle(rest)).slice(0, n || 20);
        }
        function dashTodaysMix() {
          var due = shuffle(dashDueRefs()).slice(0, 7);
          var dueKeys = {};
          due.forEach(function (r) { dueKeys[refKey(r)] = true; });
          var weakKeys = dashWeakChapters().slice(0, 3).map(function (x) { return x.k; });
          var weak = shuffle(dashAllRefs().filter(function (ref) {
            var item = itemOf(ref);
            return weakKeys.indexOf(item.subject + " · " + chapterLabel(item)) !== -1 && !dueKeys[refKey(ref)];
          })).slice(0, 7);
          var pickedKeys = {};
          due.concat(weak).forEach(function (r) { pickedKeys[refKey(r)] = true; });
          var unseen = shuffle(dashAllRefs().filter(function (ref) {
            return !dashAttempts[refKey(ref)] && !pickedKeys[refKey(ref)];
          }));
          var picked = due.concat(weak, unseen).slice(0, DASH_GOAL);
          if (picked.length < DASH_GOAL) {
            var have = {};
            picked.forEach(function (r) { have[refKey(r)] = true; });
            picked = picked.concat(shuffle(dashAllRefs().filter(function (r) {
              return !have[refKey(r)];
            })).slice(0, DASH_GOAL - picked.length));
          }
          return picked;
        }
        function dashAccRow(label, sub, attempted, correct, drillKind, drillValue, subject) {
          var p = attempted ? Math.round(100 * correct / attempted) : null;
          return '<div class="dash-row"><div class="dash-row-main">'
            + '<div class="dash-row-head"><strong>' + dashEsc(label) + '</strong>'
            + '<span class="dash-acc">' + (p === null ? "Not started" : p + "%") + '</span></div>'
            + '<div class="track"><div class="fill' + (subject ? " " + subjectClass(subject) : "") + '" style="width:' + (p || 0) + '%"></div></div>'
            + '<span class="dash-sub">' + dashEsc(sub) + '</span></div>'
            + '<button type="button" class="btn dash-drill" data-dash-drill="' + drillKind + '" data-dash-value="' + dashEsc(drillValue) + '">Drill 20</button></div>';
        }

        function dashStreak() {
          /* Consecutive days with at least one attempted question, ending
             today (or yesterday, so the streak is not lost before today's
             practice). From dashDays only — real records, no fake numbers. */
          function active(offset) {
            var d = dashDays[dashDayKey(offset)];
            return !!(d && d.attempted > 0);
          }
          var start = active(0) ? 0 : (active(1) ? 1 : -1);
          if (start < 0) return 0;
          var n = 0;
          while (active(start + n)) n++;
          return n;
        }
        function dashBestStreak() {
          var days = Object.keys(dashDays).filter(function (k) {
            return dashDays[k] && dashDays[k].attempted > 0;
          }).sort();
          var best = 0, run = 0, prev = null;
          days.forEach(function (k) {
            var t = Date.parse(k + "T00:00:00Z");
            run = (prev !== null && t - prev === 864e5) ? run + 1 : 1;
            if (run > best) best = run;
            prev = t;
          });
          return best;
        }

        function renderDashboard() {
          if (!els.dashboardBody) return;
          var today = dashDays[dashToday()] || { attempted: 0, correct: 0, seconds: 0 };
          var done = today.attempted || 0;
          var acc = stats.attempted ? Math.round(100 * stats.correct / stats.attempted) : 0;
          var totalSeconds = 0;
          Object.keys(dashDays).forEach(function (k) { totalSeconds += dashDays[k].seconds || 0; });
          var queue = dashQueueEntries();
          var now = Date.now();
          var dueNow = queue.filter(function (e) { return e.due <= now; }).length;
          var dueTomorrow = queue.filter(function (e) { return e.due > now && e.due <= now + 864e5; }).length;
          var dueLater = queue.length - dueNow - dueTomorrow;
          var ringPct = Math.min(100, Math.round(100 * done / DASH_GOAL));
          var ringC = 2 * Math.PI * 40;
          var html = "";
          /* Your record: opens + total practice */
          html += '<section class="dash-sec dash-record"><h3>Your record</h3>'
            + '<div class="dash-tiles">'
            + '<div class="dash-tile t-green"><strong>' + (dashOpens.total || 0).toLocaleString() + '</strong><span>Times opened</span></div>'
            + '<div class="dash-tile t-blue"><strong>' + (dashOpens.byDay[dashToday()] || 0) + '</strong><span>Opened today</span></div>'
            + '<div class="dash-tile t-teal"><strong>' + stats.attempted.toLocaleString() + '</strong><span>Total MCQs practiced</span></div>'
            + '</div><p class="dash-note">Last opened: ' + dashEsc(dashOpens.last || dashToday()) + ' · Record is stored on this device only.</p></section>';
          /* Streak, bank progress ring and badges (16 Dec 2026).
             All computed from the student's own saved records. */
          var streak = dashStreak();
          var bestStreak = dashBestStreak();
          var bankTotal = MCQ_BANK.length + PRACTICE_BANK.length;
          var seenCount = Object.keys(dashAttempts).length;
          var bankPct = bankTotal ? Math.min(100, Math.round(1000 * seenCount / bankTotal) / 10) : 0;
          var bankRingC = 2 * Math.PI * 40;
          var fullPapers = dashSessions.filter(function (s) {
            return s.total > 0 && s.attempted >= s.total;
          }).length;
          var perfectSessions = dashSessions.filter(function (s) {
            return s.attempted >= 20 && s.correct === s.attempted;
          }).length;
          var medals = [
            { icon: "🌱", name: "First steps", desc: "Practice 10 MCQs", earned: stats.attempted >= 10 },
            { icon: "💯", name: "Century", desc: "Practice 100 MCQs", earned: stats.attempted >= 100 },
            { icon: "🏅", name: "500 club", desc: "Practice 500 MCQs", earned: stats.attempted >= 500 },
            { icon: "🏆", name: "1000 club", desc: "Practice 1,000 MCQs", earned: stats.attempted >= 1000 },
            { icon: "🔥", name: "7 day streak", desc: "Practice 7 days in a row", earned: bestStreak >= 7 },
            { icon: "📄", name: "Paper finisher", desc: "Finish a full paper", earned: fullPapers >= 1 },
            { icon: "⭐", name: "Perfect score", desc: "20 of 20 correct in a quiz", earned: perfectSessions >= 1 },
            { icon: "🎯", name: "Sharp aim", desc: "80% accuracy over 100 MCQs", earned: stats.attempted >= 100 && acc >= 80 }
          ];
          var earnedCount = medals.filter(function (m) { return m.earned; }).length;
          html += '<section class="dash-sec dash-streak"><h3>Streak and badges</h3>'
            + '<div class="dash-flex"><div class="dash-ring bank-ring" role="img" aria-label="' + bankPct + ' percent of the question bank practiced">'
            + '<svg viewBox="0 0 96 96" width="96" height="96"><circle cx="48" cy="48" r="40" class="ring-bg"/>'
            + '<circle cx="48" cy="48" r="40" class="ring-fg" stroke-dasharray="' + bankRingC.toFixed(1) + '" stroke-dashoffset="' + (bankRingC * (1 - bankPct / 100)).toFixed(1) + '"/></svg>'
            + '<div class="dash-ring-text"><strong>' + bankPct + '%</strong><span>of bank</span></div></div>'
            + '<div class="dash-tiles">'
            + '<div class="dash-tile t-orange"><span class="flame" aria-hidden="true">🔥</span><strong>' + streak + ' day streak</strong><span>' + (streak ? "Keep it going" : "Practice today to start") + '</span></div>'
            + '<div class="dash-tile t-purple"><strong>' + seenCount.toLocaleString() + ' / ' + bankTotal.toLocaleString() + '</strong><span>Questions seen</span></div>'
            + '<div class="dash-tile t-green"><strong>' + earnedCount + ' / ' + medals.length + '</strong><span>Badges earned</span></div>'
            + '</div></div>'
            + '<div class="dash-medals" style="margin-top:14px">'
            + medals.map(function (m) {
                return '<div class="dash-medal ' + (m.earned ? "earned" : "locked") + '">'
                  + '<span class="medal-icon" aria-hidden="true">' + m.icon + '</span>'
                  + '<strong>' + dashEsc(m.name) + '</strong><span>' + dashEsc(m.desc) + (m.earned ? " · Earned" : "") + '</span></div>';
              }).join("")
            + '</div></section>';
          /* Today */
          html += '<section class="dash-sec dash-today"><h3>Today</h3>'
            + '<p class="dash-note">Your daily goal is ' + DASH_GOAL + ' questions. Small daily practice beats one long session.</p>';
          if (!stats.attempted) {
            html += '<p>Start your first quiz and your accuracy, weak chapters and revision queue will appear here. Nothing is shown until it is real.</p>'
              + '<div class="dash-actions"><button type="button" class="btn dash-gold" id="dashStart">Start today\'s ' + DASH_GOAL + '</button></div>';
          } else {
            html += '<div class="dash-flex"><div class="dash-ring" role="img" aria-label="' + done + ' of ' + DASH_GOAL + ' questions done today">'
              + '<svg viewBox="0 0 96 96" width="96" height="96"><circle cx="48" cy="48" r="40" class="ring-bg"/>'
              + '<circle cx="48" cy="48" r="40" class="ring-fg" stroke-dasharray="' + ringC.toFixed(1) + '" stroke-dashoffset="' + (ringC * (1 - ringPct / 100)).toFixed(1) + '"/></svg>'
              + '<div class="dash-ring-text"><strong>' + done + ' / ' + DASH_GOAL + '</strong><span>today</span></div></div>'
              + '<div class="dash-tiles">'
              + '<div class="dash-tile t-teal"><strong>' + stats.attempted.toLocaleString() + '</strong><span>Attempted</span></div>'
              + '<div class="dash-tile t-green"><strong>' + acc + '%</strong><span>Accuracy</span></div>'
              + '<div class="dash-tile t-blue"><strong>' + dashFmtTime(totalSeconds) + '</strong><span>Practice time</span></div>'
              + '</div></div>'
              + '<div class="dash-actions">'
              + '<button type="button" class="btn dash-gold" id="dashStart">Start today\'s ' + DASH_GOAL + '</button>'
              + '<button type="button" class="btn dash-orange" id="dashDue"' + (dueNow ? "" : " disabled") + '>Revise due (' + dueNow + ')</button>'
              + '</div>';
          }
          html += '</section>';

          /* Where you stand */
          html += '<section class="dash-sec dash-stand"><h3>Where you stand</h3>'
            + '<p class="dash-note">Accuracy from your own answers. Use Drill 20 to practise any row.</p>'
            + '<div class="dash-tabs" role="tablist">'
            + [["subject", "By subject"], ["chapter", "Weakest chapters"], ["paper", "By paper"]].map(function (pair) {
                return '<button type="button" role="tab" aria-selected="' + (dashTab === pair[0]) + '" class="' + (dashTab === pair[0] ? "active" : "") + '" data-dash-tab="' + pair[0] + '">' + pair[1] + '</button>';
              }).join("")
            + '</div>';
          if (dashTab === "subject") {
            CHAPTER_SUBJECTS.forEach(function (sub) {
              var bank = 0, seen = 0;
              dashAllRefs().forEach(function (ref) {
                if (itemOf(ref).subject === sub) { bank++; if (dashAttempts[refKey(ref)]) seen++; }
              });
              if (!bank) return;
              var v = stats.bySubject[sub] || { attempted: 0, correct: 0 };
              html += dashAccRow(sub, v.attempted + " answered · " + seen + " of " + bank + " questions seen",
                v.attempted, v.correct, "subject", sub, sub);
            });
          } else if (dashTab === "chapter") {
            var weak = dashWeakChapters().slice(0, 5);
            html += weak.length
              ? weak.map(function (w) {
                  return dashAccRow(w.k, w.attempted + " attempted · " + w.correct + " correct",
                    w.attempted, w.correct, "chapter", w.k, w.k.split(" · ")[0]);
                }).join("")
              : '<p class="dash-note">Weak chapters appear after at least 5 attempts in a chapter.</p>';
          } else {
            groupedPaperNames().forEach(function (group) {
              html += '<div class="dash-batch">' + dashEsc(group.batch) + ' Papers</div>';
              group.papers.forEach(function (paper) {
                var refs = paperRefs(paper, null);
                var seen = refs.filter(function (r) { return dashAttempts[refKey(r)]; }).length;
                var v = stats.byPaper[paper] || { attempted: 0, correct: 0 };
                html += dashAccRow(paper, seen + " of " + refs.length + " questions seen · " + v.attempted + " answered",
                  v.attempted, v.correct, "paper", paper, null);
              });
            });
          }
          html += '</section>';

          /* Revision queue */
          html += '<section class="dash-sec dash-queue"><h3>Revision queue</h3>'
            + '<p class="dash-note">Wrong answers come back in 10 minutes. Each correct answer pushes the question further out — 30 minutes, then 1 day, then longer — timed by FSRS spaced repetition so you revise just before you forget.</p>'
            + '<div class="dash-badges">'
            + '<span class="dash-badge b-now">Due now: ' + dueNow + '</span>'
            + '<span class="dash-badge b-tom">Due in 1 day: ' + dueTomorrow + '</span>'
            + '<span class="dash-badge b-later">Later: ' + dueLater + '</span></div>'
            + '<p>' + mistakeKeys.length + ' mistakes saved · ' + bookmarkKeys.length + ' bookmarks</p>';
          queue.slice(0, 5).forEach(function (e) {
            var item = itemOf(e.ref);
            html += '<div class="dash-qrow"><span>' + dashEsc(item.subject) + ' — '
              + dashEsc(item.q.slice(0, 90)) + (item.q.length > 90 ? "…" : "") + '</span>'
              + '<span class="dash-badge ' + (e.due <= now ? "b-now" : "b-tom") + '">'
              + (e.due <= now ? "due now" : (e.due - now < 36e5 ? "in " + Math.max(1, Math.round((e.due - now) / 6e4)) + " min" : e.due - now < 864e5 ? "in " + Math.round((e.due - now) / 36e5) + "h" : "in " + Math.max(1, Math.ceil((e.due - now) / 864e5)) + "d")) + '</span></div>';
          });
          html += '<div class="dash-actions">'
            + '<button type="button" class="btn dash-orange" id="dashClear"' + (dueNow ? "" : " disabled") + '>Clear the queue (' + dueNow + ')</button>'
            + '<button type="button" class="btn" id="dashMistakes">See my mistakes</button>'
            + '</div></section>';

          /* Last 14 days */
          var last14 = [];
          for (var i = 13; i >= 0; i--) {
            var dk = dashDayKey(i);
            var dv = dashDays[dk] || { attempted: 0, correct: 0 };
            last14.push({ d: dk, attempted: dv.attempted || 0, correct: dv.correct || 0 });
          }
          var accDays = last14.filter(function (d) { return d.attempted > 0; });
          html += '<section class="dash-sec dash-trend"><h3>Last 14 days</h3>';
          if (accDays.length >= 3) {
            var W = 320, H = 90, pad = 8;
            var pts = last14.map(function (d, idx) {
              return {
                x: pad + idx * (W - 2 * pad) / 13,
                a: d.attempted > 0 ? Math.round(100 * d.correct / d.attempted) : null,
                d: d.d, attempted: d.attempted
              };
            });
            var line = pts.filter(function (p) { return p.a !== null; }).map(function (p) {
              return p.x.toFixed(1) + "," + (H - 10 - (p.a / 100) * (H - 24)).toFixed(1);
            }).join(" ");
            var best = accDays.reduce(function (b, d) {
              var a = Math.round(100 * d.correct / d.attempted);
              return a > b.a ? { d: d.d, a: a } : b;
            }, { d: "", a: -1 });
            html += '<p class="dash-note">Accuracy per day</p>'
              + '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto" role="img" aria-label="Accuracy over the last 14 days. Best day ' + best.d + ' at ' + best.a + ' percent.">'
              + '<polyline points="' + line + '" fill="none" stroke="#2563eb" stroke-width="2.5" stroke-linejoin="round"/>'
              + pts.filter(function (p) { return p.a !== null; }).map(function (p) {
                  return '<circle cx="' + p.x.toFixed(1) + '" cy="' + (H - 10 - (p.a / 100) * (H - 24)).toFixed(1) + '" r="3.5" fill="#f59e0b"><title>' + p.d + ': ' + p.a + '% · ' + p.attempted + ' attempted</title></circle>';
                }).join("")
              + '</svg>'
              + '<div class="dash-row-head dash-sub"><span>' + last14[0].d + '</span><span>' + last14[13].d + '</span></div>'
              + '<p>Best day: <strong>' + best.d + '</strong> (' + best.a + '% accuracy)</p>';
          } else {
            var total14 = last14.reduce(function (a, d) { return a + d.attempted; }, 0);
            html += '<p class="dash-note">Your 14-day trend appears after 3 days of practice. Come back tomorrow — today counts.</p>'
              + '<p>' + total14 + ' questions attempted in the last 14 days.</p>';
          }
          if (dashSessions.length) {
            var ls = dashSessions[0];
            html += '<p class="dash-note">Last session: ' + dashEsc(ls.title) + ' · ' + ls.correct + '/' + ls.attempted
              + ' correct · ' + dashFmtTime(ls.seconds || 0) + '</p>';
          }
          html += '</section>';

          /* Your data */
          html += '<section class="dash-sec dash-data"><h3>Your data</h3>'
            + '<p class="dash-note">Progress lives in this browser only. Clearing site data erases it, so keep a backup file if your progress matters to you.</p>'
            + '<div class="dash-actions">'
            + '<button type="button" class="btn dash-blue" id="dashExport">Export progress</button>'
            + '<label class="btn dash-purple" for="dashImportFile" style="text-align:center;cursor:pointer">Import progress</label>'
            + '<input type="file" id="dashImportFile" accept="application/json" hidden>'
            + '<button type="button" class="btn dash-red" id="dashReset">Reset all progress</button>'
            + '</div><p class="copy-note" id="dashDataNote" role="status" aria-live="polite"></p></section>';

          els.dashboardBody.innerHTML = html;

          var startBtn = document.getElementById("dashStart");
          if (startBtn) startBtn.addEventListener("click", function () {
            startQuiz("Today's " + DASH_GOAL, dashTodaysMix());
          });
          ["dashDue", "dashClear"].forEach(function (id) {
            var b = document.getElementById(id);
            if (b) b.addEventListener("click", function () { startQuiz("Due for Review", dashDueRefs()); });
          });
          var mistakesBtn = document.getElementById("dashMistakes");
          if (mistakesBtn) mistakesBtn.addEventListener("click", function () {
            renderMistakes();
            show("viewMistakes");
          });
          Array.prototype.forEach.call(els.dashboardBody.querySelectorAll("[data-dash-tab]"), function (b) {
            b.addEventListener("click", function () { dashTab = b.getAttribute("data-dash-tab"); renderDashboard(); });
          });
          Array.prototype.forEach.call(els.dashboardBody.querySelectorAll("[data-dash-drill]"), function (b) {
            b.addEventListener("click", function () {
              var kind = b.getAttribute("data-dash-drill");
              var value = b.getAttribute("data-dash-value");
              var refs;
              if (kind === "subject") {
                refs = dashAllRefs().filter(function (r) { return itemOf(r).subject === value; });
              } else if (kind === "chapter") {
                refs = dashAllRefs().filter(function (r) {
                  var item = itemOf(r);
                  return item.subject + " · " + chapterLabel(item) === value;
                });
              } else {
                refs = paperRefs(value, null);
              }
              startQuiz("Drill · " + value, dashDrillRefs(refs));
            });
          });
          var exportBtn = document.getElementById("dashExport");
          if (exportBtn) exportBtn.addEventListener("click", function () {
            var payload = {
              bank: bankFingerprint(), mistakes: mistakeKeys, picks: mistakePicks,
              bookmarks: bookmarkKeys, stats: stats,
              dash: { attempts: dashAttempts, days: dashDays, sessions: dashSessions, queue: dashQueue, opens: dashOpens },
              theme: document.body.classList.contains("theme-dark")
            };
            var a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
            a.download = "fmu-quiz-progress.json";
            a.click();
            URL.revokeObjectURL(a.href);
          });
          var importFile = document.getElementById("dashImportFile");
          if (importFile) importFile.addEventListener("change", function () {
            var f = importFile.files && importFile.files[0];
            if (!f) return;
            f.text().then(function (text) {
              try {
                var data = JSON.parse(text);
                if (!data || typeof data !== "object" || !data.stats) throw new Error("bad file");
                window.localStorage.setItem(STORE_KEY, JSON.stringify(data));
                window.location.reload();
              } catch (e) {
                var note = document.getElementById("dashDataNote");
                if (note) note.textContent = "That file could not be imported.";
              }
            });
          });
          var resetBtn = document.getElementById("dashReset");
          if (resetBtn) resetBtn.addEventListener("click", function () {
            if (!window.confirm("Reset all progress on this device? Mistakes, bookmarks, stats and dashboard data will be erased. This cannot be undone.")) return;
            mistakeKeys = []; mistakeSet = {}; mistakePicks = {};
            bookmarkKeys = []; bookmarkSet = {}; refHashes = {};
            stats = freshStats();
            dashAttempts = {}; dashDays = {}; dashSessions = []; dashQueue = {};
            saveProgress();
            renderDashboard();
            refreshHomeCounts();
          });
        }
        if (els.dashboardBtn) els.dashboardBtn.addEventListener("click", function () { show("viewDashboard"); });
        if (els.dashboardHomeBtn) els.dashboardHomeBtn.addEventListener("click", function () { show("viewHome"); });

        refreshHomeCounts();
      })();
