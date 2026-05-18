/* Annotation overlay — self-bootstrapping. Loads its own deps and DOM. */
(function() {
   'use strict';

   var cfg = window.__afConfig || {};
   var planId = cfg.planId;
   var contentHash = cfg.contentHash;
   var readOnly = cfg.readOnly;

   // ── Self-bootstrap: load dependencies ───────────────────────
   function loadCSS(href) {
      if (document.querySelector('link[href="' + href + '"]')) return;
      var link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      document.head.appendChild(link);
   }

   function loadScript(src, attrs) {
      if (document.querySelector('script[src="' + src + '"]')) {
         return Promise.resolve();
      }
      return new Promise(function(resolve, reject) {
         var s = document.createElement('script');
         s.src = src;
         if (attrs) {
            Object.keys(attrs).forEach(function(k) {
               s.setAttribute(k, attrs[k]);
            });
         }
         s.onload = resolve;
         s.onerror = reject;
         document.head.appendChild(s);
      });
   }

   function injectOverlayCSS() {
      var style = document.createElement('style');
      style.id = 'af-overlay-styles';
      style.textContent = [
         'body { padding-top: 2.25rem; }',
         '#af-highlight-container { position: absolute; top: 0; left: 0; width: 0; height: 0; pointer-events: none; z-index: 1; }',
         '.af-highlight { position: absolute; background: rgba(255, 230, 0, 0.25); border-radius: 2px; cursor: pointer; pointer-events: auto; }',
         '.af-highlight:hover { background: rgba(255, 230, 0, 0.45); }',
         '.af-highlight.af-stale { background: rgba(150, 150, 150, 0.12); display: none; }',
         '.af-highlight.af-stale.af-show-stale { display: block; }',
         '.af-highlight-temp { background: rgba(255, 230, 0, 0.2); pointer-events: none; }',
         '@keyframes af-flash-anim { 0%, 100% { background: rgba(255, 230, 0, 0.25); } 50% { background: rgba(255, 230, 0, 0.6); } }',
         '.af-highlight.af-flash { animation: af-flash-anim 0.4s ease 3; }',
         '@keyframes af-card-flash { 0%, 100% { background: transparent; } 50% { background: rgba(99, 102, 241, 0.15); } }',
         '.af-card-flash { animation: af-card-flash 0.4s ease 3; }',
         '#af-sidebar { resize: horizontal; direction: rtl; }',
         '#af-sidebar > * { direction: ltr; }',
         '.af-changed { border-left: 3px solid rgba(74, 222, 128, 0.4); padding-left: 6px; }',
         '.af-glow { animation: af-glow-pulse 4s ease forwards; }',
         '@keyframes af-glow-pulse { 0% { background: rgba(74, 222, 128, 0); box-shadow: none; } 6% { background: rgba(74, 222, 128, 0.08); box-shadow: 0 0 0 4px rgba(74, 222, 128, 0.15); } 70% { background: rgba(74, 222, 128, 0.08); box-shadow: 0 0 0 4px rgba(74, 222, 128, 0.15); } 100% { background: rgba(74, 222, 128, 0); box-shadow: none; } }',
         '[x-cloak] { display: none !important; }',
      ].join('\n');
      document.head.appendChild(style);
   }

   function applyTheme() {
      var saved = localStorage.getItem('af-theme');
      if (saved) {
         document.documentElement.setAttribute('data-theme', saved);
      } else if (
         window.matchMedia('(prefers-color-scheme: light)').matches
      ) {
         document.documentElement.setAttribute('data-theme', 'light');
      } else {
         document.documentElement.setAttribute('data-theme', 'dark');
      }
   }

   function escapeHtml(str) {
      return str
         .replace(/&/g, '&amp;')
         .replace(/</g, '&lt;')
         .replace(/>/g, '&gt;')
         .replace(/"/g, '&quot;');
   }

   function buildOverlayDOM() {
      var frag = document.createDocumentFragment();

      // ── Overlay bar ──
      var bar = document.createElement('div');
      bar.id = 'af-overlay-bar';
      bar.className = 'navbar bg-base-300 fixed top-0 left-0 right-0 z-[99999] min-h-0 h-9 px-3 gap-2 shadow-md font-mono text-xs';
      var barHTML = '<span class="text-base-content/60">'
         + escapeHtml(cfg.workspaceName || '') + '</span>'
         + '<span class="text-base-content/30">›</span>'
         + '<span class="text-base-content/80">'
         + escapeHtml(planId || '') + '</span>';

      if (cfg.versionOptions) {
         barHTML += cfg.versionOptions;
      }
      if (!readOnly) {
         barHTML += ' <button class="btn btn-xs btn-ghost font-mono" x-data'
            + ' x-on:click="$store.af.toggleStale()"'
            + ' x-text="$store.af.showStale'
            + " ? 'Hide stale notes' : 'Show stale notes'"
            + '"></button>';
      }
      if (readOnly) {
         barHTML += ' <span class="badge badge-neutral badge-sm">'
            + 'Read-only</span>';
      }
      if (cfg.feedbackMessage) {
         barHTML += ' <div class="badge badge-info badge-sm max-w-xs'
            + ' truncate">'
            + escapeHtml(cfg.feedbackMessage) + '</div>';
      }
      barHTML += ' <span x-data x-show="$store.af.submitted" x-cloak'
         + ' class="text-success font-bold">✓ Feedback submitted</span>';
      bar.innerHTML = barHTML;
      frag.appendChild(bar);

      // ── Popup ──
      var popup = document.createElement('div');
      popup.id = 'af-popup';
      popup.setAttribute('x-data', '');
      popup.setAttribute('x-show', '$store.af.popupVisible');
      popup.style.display = 'none';
      popup.className = 'card bg-base-200 border border-base-content/20'
         + ' shadow-xl fixed z-[100000] min-w-72 max-w-sm p-4';
      popup.setAttribute('x-bind:style',
         "'top:' + $store.af.popupTop + ';left:' + $store.af.popupLeft");

      var popupHTML = '<p class="text-xs text-base-content/50 italic'
         + ' border-l-2 border-base-content/20 pl-2 mb-2 max-h-10'
         + ' overflow-hidden" x-text="$store.af.popupQuote"></p>'
         + '<textarea class="textarea textarea-bordered textarea-sm'
         + ' w-full min-h-16" placeholder="Add your comment…"'
         + ' x-model="$store.af.popupComment"'
         + ' x-ref="popupTextarea"></textarea>'
         + '<div class="flex gap-2 mt-2 items-center">';

      if (!readOnly && cfg.sttEnabled) {
         popupHTML += '<button class="btn btn-sm btn-ghost" x-data'
            + ' x-on:click="$store.af.toggleMic($refs.popupTextarea)"'
            + ' x-bind:class="$store.af.micActive'
            + " ? 'text-error animate-pulse' : ''" + '"'
            + ' title="Voice comment (mic)">🎤</button>';
      }

      popupHTML += '<span class="flex-1"></span>'
         + '<button class="btn btn-sm btn-error"'
         + ' x-show="$store.af.popupIdx !== null"'
         + ' x-on:click="$store.af.deleteFromPopup()">Delete</button>'
         + '<button class="btn btn-sm btn-ghost"'
         + ' x-on:click="$store.af.cancelPopup()">Cancel</button>'
         + '<button class="btn btn-sm btn-success"'
         + ' x-on:click="$store.af.savePopup()">Save</button>'
         + '</div>';
      popup.innerHTML = popupHTML;
      frag.appendChild(popup);

      // ── Sidebar ──
      var sidebar = document.createElement('div');
      sidebar.id = 'af-sidebar';
      sidebar.setAttribute('x-data', '');
      sidebar.setAttribute('x-show', '$store.af.sidebarOpen');
      sidebar.style.display = 'none';
      sidebar.setAttribute('x-transition:enter',
         'transition ease-out duration-200');
      sidebar.setAttribute('x-transition:enter-start',
         'translate-x-full');
      sidebar.setAttribute('x-transition:enter-end', 'translate-x-0');
      sidebar.setAttribute('x-transition:leave',
         'transition ease-in duration-150');
      sidebar.setAttribute('x-transition:leave-start', 'translate-x-0');
      sidebar.setAttribute('x-transition:leave-end',
         'translate-x-full');
      sidebar.className = 'fixed top-0 right-0 w-80 h-screen z-[99998]'
         + ' bg-base-200/80 backdrop-blur-xl border-l'
         + ' border-base-content/10 overflow-y-auto pt-10 min-w-60'
         + ' max-w-xl';

      var sidebarHTML = '<div class="flex items-center justify-between'
         + ' px-4 py-3 border-b border-base-content/10">'
         + '<span class="font-semibold text-sm">Comments'
         + ' <span class="badge badge-primary badge-sm ml-1"'
         + ' x-text="$store.af.activeAnnotations.length"></span></span>'
         + '</div>'
         + '<template x-for="a in $store.af.orderedAnnotations"'
         + ' :key="$store.af.realIdx(a)">'
         + '<div class="af-sb-card border-b border-base-content/10'
         + ' px-4 py-3"'
         + ' x-bind:data-idx="$store.af.realIdx(a)">'
         + '<div class="flex items-start justify-between gap-2 mb-1">'
         + '<div x-show="a.quote" class="text-xs text-base-content/50'
         + ' italic border-l-2 border-base-content/20 pl-2 max-h-9'
         + ' overflow-hidden flex-1 cursor-pointer'
         + ' hover:text-base-content/70 hover:border-primary"'
         + ' x-on:click="$store.af.scrollToHighlight('
         + '$store.af.realIdx(a))"'
         + " x-text=\"'\\\"' + a.quote.slice(0, 120)"
         + " + (a.quote.length > 120 ? '…' : '') + '\\\"'\"></div>"
         + '<div x-show="!a.quote" class="text-xs text-primary italic'
         + ' border-l-2 border-primary pl-2">Comment</div>';

      if (!readOnly) {
         sidebarHTML += '<button class="btn btn-xs btn-ghost text-error'
            + ' opacity-60 hover:opacity-100"'
            + ' x-on:click="$store.af.deleteAnnotation('
            + '$store.af.realIdx(a))">✕</button>';
      }

      sidebarHTML += '</div>'
         + '<textarea class="textarea textarea-bordered textarea-sm'
         + ' w-full min-h-8 resize-none overflow-hidden leading-snug"'
         + (readOnly ? ' readonly' : '')
         + ' x-bind:data-idx="$store.af.realIdx(a)"'
         + ' x-text="a.comment"'
         + ' x-on:blur="$store.af.updateComment('
         + '$store.af.realIdx(a), $el.value)"'
         + " x-on:input=\"$el.style.height = 'auto';"
         + " $el.style.height = $el.scrollHeight + 'px'\""
         + " x-init=\"$nextTick(() => { $el.style.height = 'auto';"
         + " $el.style.height = $el.scrollHeight + 'px' })\">"
         + '</textarea></div></template>';
      sidebar.innerHTML = sidebarHTML;
      frag.appendChild(sidebar);

      // ── FABs ──
      var toggleBtn = document.createElement('button');
      toggleBtn.setAttribute('x-data', '');
      toggleBtn.className = 'btn btn-circle btn-sm bg-base-300'
         + ' border-base-content/20 shadow-lg fixed top-10 right-4'
         + ' z-[99999] text-lg';
      toggleBtn.setAttribute('x-on:click',
         '$store.af.sidebarOpen = !$store.af.sidebarOpen');
      toggleBtn.setAttribute('x-text',
         "$store.af.sidebarOpen ? '→' : '☰'");
      toggleBtn.title = 'Toggle comments sidebar';
      frag.appendChild(toggleBtn);

      if (!readOnly) {
         var addBtn = document.createElement('button');
         addBtn.setAttribute('x-data', '');
         addBtn.className = 'btn btn-circle btn-primary shadow-lg'
            + ' fixed bottom-6 right-6 z-[99999] text-2xl font-light';
         addBtn.setAttribute('x-on:click',
            '$store.af.addGeneralComment()');
         addBtn.title = 'Add general comment';
         addBtn.textContent = '+';
         frag.appendChild(addBtn);
      }

      if (cfg.feedbackPending && !readOnly) {
         var submitBtn = document.createElement('button');
         submitBtn.setAttribute('x-data', '');
         submitBtn.setAttribute('x-show', '!$store.af.submitted');
         submitBtn.className = 'btn btn-success shadow-lg fixed'
            + ' bottom-20 right-6 z-[99999]';
         submitBtn.setAttribute('x-on:click',
            '$store.af.submitFeedback()');
         submitBtn.textContent = 'Submit Feedback';
         frag.appendChild(submitBtn);
      }

      if (cfg.previousHtml !== undefined && cfg.previousHtml !== null) {
         var diffDiv = document.createElement('div');
         diffDiv.setAttribute('x-data', 'afDiff');
         diffDiv.setAttribute('x-cloak', '');
         diffDiv.setAttribute('x-on:keydown.left.window',
            "if (!['INPUT','TEXTAREA','SELECT']"
            + '.includes($event.target.tagName)) goToPrev()');
         diffDiv.setAttribute('x-on:keydown.right.window',
            "if (!['INPUT','TEXTAREA','SELECT']"
            + '.includes($event.target.tagName)) goToNext()');
         diffDiv.innerHTML = '<div x-show="clusters.length > 0"'
            + ' class="fixed bottom-6 left-6 z-[99999] flex flex-col'
            + ' items-center gap-1.5">'
            + '<span class="text-xs text-base-content/50"'
            + " x-text=\"clusters.length + ' changed'\"></span>"
            + '<button class="btn btn-circle btn-sm bg-base-300'
            + ' border-base-content/20 shadow-lg"'
            + ' x-on:click="goToPrev()"'
            + ' title="Previous change (←)">↑</button>'
            + '<button class="btn btn-circle btn-sm bg-base-300'
            + ' border-base-content/20 shadow-lg"'
            + ' x-on:click="goToNext()"'
            + ' title="Next change (→)">↓</button></div>';
         frag.appendChild(diffDiv);
      }

      document.body.appendChild(frag);
   }

   // ── Load deps, build DOM, then start Alpine ──
   injectOverlayCSS();
   applyTheme();
   loadCSS('https://cdn.jsdelivr.net/npm/daisyui@5');
   loadCSS('https://cdn.jsdelivr.net/npm/daisyui@5/themes.css');

   buildOverlayDOM();

   loadScript('https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4')
      .then(function() {
         return loadScript(
            'https://cdn.jsdelivr.net/npm/alpinejs@3.15.11/dist/cdn.min.js'
         );
      });

   if (cfg.sttEnabled) {
      import(
         'https://cdn.jsdelivr.net/npm/@moonshine-ai/moonshine-js@latest/dist/moonshine.min.js'
      ).then(function(m) {
         window.__afMoonshine = m;
      }).catch(function() {});
   }

   // ── XPath helpers ──────────────────────────────────────────
   function getXPath(node) {
      if (node.nodeType === Node.TEXT_NODE) {
         var parent = node.parentElement;
         if (!parent) return '';
         var siblings = Array.from(parent.childNodes).filter(function(n) { return n.nodeType === Node.TEXT_NODE; });
         var idx = siblings.indexOf(node) + 1;
         return getXPath(parent) + '/text()[' + idx + ']';
      }
      if (node === document.body) return '/html/body';
      var parent = node.parentElement;
      if (!parent) return '';
      var siblings = Array.from(parent.children).filter(function(el) { return el.tagName === node.tagName; });
      var idx = siblings.indexOf(node) + 1;
      return getXPath(parent) + '/' + node.tagName.toLowerCase() + '[' + idx + ']';
   }

   function resolveXPath(xpath) {
      try {
         var result = document.evaluate(xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
         return result.singleNodeValue;
      } catch (e) { return null; }
   }

   function getTextNodesInRange(range) {
      var ancestor = range.commonAncestorContainer;
      if (ancestor.nodeType === Node.TEXT_NODE) return [ancestor];
      var walker = document.createTreeWalker(ancestor, NodeFilter.SHOW_TEXT);
      var nodes = [];
      while (walker.nextNode()) {
         if (range.intersectsNode(walker.currentNode)) nodes.push(walker.currentNode);
      }
      return nodes;
   }

   function buildAnchors(range) {
      var textNodes = getTextNodesInRange(range);
      var anchors = [];
      for (var i = 0; i < textNodes.length; i++) {
         var node = textNodes[i];
         var xpath = getXPath(node);
         var nodeLen = (node.textContent || '').length;
         var startOffset = 0, endOffset = nodeLen;
         if (i === 0) startOffset = (node === range.startContainer) ? range.startOffset : 0;
         if (i === textNodes.length - 1) endOffset = (node === range.endContainer) ? range.endOffset : nodeLen;
         if (startOffset === endOffset) continue;
         anchors.push({ xpath: xpath, startOffset: startOffset, endOffset: endOffset });
      }
      return anchors;
   }

   // ── Highlight overlay container ────────────────────────────
   var highlightContainer = null;

   function getHighlightContainer() {
      if (!highlightContainer) {
         highlightContainer = document.createElement('div');
         highlightContainer.id = 'af-highlight-container';
         document.body.appendChild(highlightContainer);
      }
      return highlightContainer;
   }

   // ── Highlight rendering (overlay divs) ─────────────────────
   function rectsForAnchor(anchor) {
      var node = resolveXPath(anchor.xpath);
      if (!node || node.nodeType !== Node.TEXT_NODE) return [];
      var text = node.textContent || '';
      var start = Math.min(anchor.startOffset, text.length);
      var end = Math.min(anchor.endOffset, text.length);
      if (start >= end) return [];
      var range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, end);
      return Array.from(range.getClientRects());
   }

   function rectsForLegacy(annotation) {
      var node = resolveXPath(annotation.xpath);
      if (!node || node.nodeType !== Node.TEXT_NODE) return [];
      var text = node.textContent || '';
      var start = text.indexOf(annotation.quote);
      if (start === -1) return [];
      return rectsForAnchor({ xpath: annotation.xpath, startOffset: start, endOffset: start + annotation.quote.length });
   }

   function rectsForAnnotation(annotation) {
      if (annotation.anchors && annotation.anchors.length > 0) {
         var allRects = [];
         annotation.anchors.forEach(function(a) { allRects = allRects.concat(rectsForAnchor(a)); });
         return allRects;
      }
      if (annotation.xpath) return rectsForLegacy(annotation);
      return [];
   }

   function createHighlightDiv(rect, idx, annotation) {
      var div = document.createElement('div');
      div.className = 'af-highlight';
      div.dataset.afIdx = String(idx);
      div.title = annotation.comment || '';
      div.style.top = (window.scrollY + rect.top) + 'px';
      div.style.left = (window.scrollX + rect.left) + 'px';
      div.style.width = rect.width + 'px';
      div.style.height = rect.height + 'px';
      var isStale = annotation.contentHash !== contentHash;
      if (isStale) {
         div.classList.add('af-stale');
         if (window.__afStore && window.__afStore.showStale) div.classList.add('af-show-stale');
      }
      div.addEventListener('click', function(e) {
         e.stopPropagation();
         onHighlightClick(idx);
      });
      return div;
   }

   function renderAllHighlights() {
      var container = getHighlightContainer();
      container.innerHTML = '';
      var store = window.__afStore;
      var anns = store ? store.annotations : [];
      anns.forEach(function(a, i) {
         rectsForAnnotation(a).forEach(function(r) {
            container.appendChild(createHighlightDiv(r, i, a));
         });
      });
   }

   function removeTempHighlights() {
      document.querySelectorAll('.af-highlight-temp').forEach(function(el) { el.remove(); });
   }

   function renderTempHighlights(rects) {
      var container = getHighlightContainer();
      rects.forEach(function(r) {
         var div = document.createElement('div');
         div.className = 'af-highlight af-highlight-temp';
         div.style.top = (window.scrollY + r.top) + 'px';
         div.style.left = (window.scrollX + r.left) + 'px';
         div.style.width = r.width + 'px';
         div.style.height = r.height + 'px';
         container.appendChild(div);
      });
   }

   var repositionTimer = null;
   function scheduleReposition() {
      clearTimeout(repositionTimer);
      repositionTimer = setTimeout(renderAllHighlights, 100);
   }
   window.addEventListener('scroll', scheduleReposition, { passive: true });
   window.addEventListener('resize', scheduleReposition);

   // ── Popup helpers ──────────────────────────────────────────
   function showNewAnnotationPopup(selection) {
      if (readOnly) return;
      var store = window.__afStore;
      if (!store) return;

      var range = selection.getRangeAt(0);
      var quote = selection.toString().trim();
      if (!quote) return;

      var anchors = buildAnchors(range);
      if (anchors.length === 0) return;

      var annotation = { quote: quote, comment: '', anchors: anchors, contentHash: contentHash, createdAt: new Date().toISOString() };
      var allRects = Array.from(range.getClientRects());
      if (allRects.length === 0) allRects = [range.getBoundingClientRect()];
      renderTempHighlights(allRects);

      var lastRect = allRects[allRects.length - 1];
      store.openPopup(annotation, null, lastRect);
   }

   function onHighlightClick(idx) {
      var store = window.__afStore;
      if (!store) return;

      if (readOnly) {
         store.sidebarOpen = true;
         store.scrollToCard(idx);
         return;
      }

      var annotation = store.annotations[idx];
      if (!annotation) return;
      var rects = rectsForAnnotation(annotation);
      if (rects.length === 0) return;
      store.openPopup(annotation, idx, rects[rects.length - 1]);
   }

   // ── Selection listeners ────────────────────────────────────
   document.addEventListener('contextmenu', function(e) {
      if (readOnly) return;
      var sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.toString().trim()) return;
      e.preventDefault();
      showNewAnnotationPopup(sel);
   });

   document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape') {
         var store = window.__afStore;
         if (store && store.popupVisible && !store.popupComment.trim()) {
            store.cancelPopup();
         }
         return;
      }
      if (readOnly) return;
      if (e.key !== 'c' && e.key !== 'C') return;
      if (e.target.closest('textarea, input, [contenteditable]')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.toString().trim()) return;
      e.preventDefault();
      showNewAnnotationPopup(sel);
   });

   document.addEventListener('click', function(e) {
      var store = window.__afStore;
      if (!store || !store.popupVisible) return;
      if (e.target.closest('#af-overlay-bar, #af-sidebar, .af-fab, #af-popup')) return;
      if (!e.target.closest('.af-highlight')) {
         store.cancelPopup();
      }
   });

   // ── Input capture + localStorage persistence ──────────────
   var INPUT_STORAGE_KEY = 'af-inputs-' + planId;

   function getInputSelector(el) {
      return (el.name || el.id || el.getAttribute('data-af-key') || '');
   }

   function saveInputsToStorage() {
      var data = {};
      document.querySelectorAll('input, select, textarea').forEach(function(el) {
         var key = getInputSelector(el);
         if (!key || el.closest('#af-overlay-bar, #af-popup, #af-sidebar')) return;
         if (el.type === 'checkbox') data[key] = el.checked;
         else if (el.type === 'radio') { if (el.checked) data[key] = el.value; }
         else data[key] = el.value;
      });
      try { localStorage.setItem(INPUT_STORAGE_KEY, JSON.stringify(data)); } catch (e) {}
   }

   function restoreInputsFromStorage() {
      var raw;
      try { raw = localStorage.getItem(INPUT_STORAGE_KEY); } catch (e) { return; }
      if (!raw) return;
      var data;
      try { data = JSON.parse(raw); } catch (e) { return; }
      document.querySelectorAll('input, select, textarea').forEach(function(el) {
         var key = getInputSelector(el);
         if (!key || !(key in data) || el.closest('#af-overlay-bar, #af-popup, #af-sidebar')) return;
         if (el.type === 'checkbox') el.checked = !!data[key];
         else if (el.type === 'radio') el.checked = (el.value === data[key]);
         else el.value = data[key];
      });
   }

   function captureInputValues() {
      var values = {};
      document.querySelectorAll('input, select, textarea').forEach(function(el) {
         var name = el.name || el.id;
         if (!name || el.closest('#af-overlay-bar, #af-popup, #af-sidebar')) return;
         if (el.type === 'checkbox') values[name] = el.checked;
         else if (el.type === 'radio') { if (el.checked) values[name] = el.value; }
         else values[name] = el.value;
      });
      return values;
   }

   // ── Alpine.js store ────────────────────────────────────────
   document.addEventListener('alpine:init', function() {
      Alpine.store('af', {
         annotations: [],
         sidebarOpen: false,
         showStale: false,
         popupVisible: false,
         popupTop: '0px',
         popupLeft: '0px',
         popupQuote: '',
         popupComment: '',
         popupIdx: null,
         popupAnnotation: null,
         submitted: false,
         micActive: false,
         _transcriber: null,
         _micTarget: null,
         _committedText: '',

         get activeAnnotations() {
            return this.annotations.filter(function(a) { return a.contentHash === contentHash; });
         },
         get anchoredAnnotations() {
            return this.activeAnnotations.filter(function(a) { return a.quote; });
         },
         get generalAnnotations() {
            return this.activeAnnotations.filter(function(a) { return !a.quote; });
         },
         get orderedAnnotations() {
            return this.anchoredAnnotations.concat(this.generalAnnotations);
         },

         realIdx: function(a) { return this.annotations.indexOf(a); },

         openPopup: function(annotation, idx, rect) {
            this.popupAnnotation = annotation;
            this.popupIdx = idx;
            this.popupQuote = annotation.quote ? ('"' + annotation.quote + '"') : '(General comment)';
            this.popupComment = annotation.comment || '';

            var popupH = 180;
            var popupW = 384;
            var top = rect.bottom + 8;
            var left = rect.left;
            if (top + popupH > window.innerHeight) {
               top = Math.max(8, rect.top - popupH - 8);
            }
            left = Math.min(left, window.innerWidth - popupW - 8);
            left = Math.max(8, left);

            this.popupTop = top + 'px';
            this.popupLeft = left + 'px';
            this.popupVisible = true;
         },

         savePopup: function() {
            this.stopMic();
            var comment = this.popupComment.trim();
            if (!comment) {
               this.cancelPopup();
               return;
            }
            if (this.popupIdx !== null) {
               this.annotations[this.popupIdx].comment = comment;
            } else if (this.popupAnnotation) {
               this.popupAnnotation.comment = comment;
               this.annotations.push(this.popupAnnotation);
            }
            this.popupVisible = false;
            this.popupAnnotation = null;
            removeTempHighlights();
            renderAllHighlights();
            this._debouncedSave();
         },

         cancelPopup: function() {
            this.stopMic();
            if (this.popupIdx === null) removeTempHighlights();
            this.popupVisible = false;
            this.popupAnnotation = null;
         },

         deleteFromPopup: function() {
            if (this.popupIdx !== null) {
               this.annotations.splice(this.popupIdx, 1);
               this.popupVisible = false;
               this.popupAnnotation = null;
               renderAllHighlights();
               this._debouncedSave();
            }
         },

         deleteAnnotation: function(idx) {
            this.annotations.splice(idx, 1);
            renderAllHighlights();
            this._debouncedSave();
         },

         updateComment: function(idx, comment) {
            if (this.annotations[idx]) {
               this.annotations[idx].comment = comment;
               renderAllHighlights();
               this._debouncedSave();
            }
         },

         addGeneralComment: function() {
            this.annotations.push({
               quote: '', comment: '', anchors: [],
               contentHash: contentHash, createdAt: new Date().toISOString(),
            });
            this.sidebarOpen = true;
            this._debouncedSave();
         },

         scrollToHighlight: function(idx) {
            var divs = document.querySelectorAll('.af-highlight[data-af-idx="' + idx + '"]');
            if (divs.length > 0) {
               divs[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
               divs.forEach(function(d) { d.classList.add('af-flash'); });
               setTimeout(function() { divs.forEach(function(d) { d.classList.remove('af-flash'); }); }, 1200);
            }
         },

         scrollToCard: function(idx) {
            var self = this;
            self.sidebarOpen = true;
            setTimeout(function() {
               var card = document.querySelector('.af-sb-card[data-idx="' + idx + '"]');
               if (card) {
                  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  card.classList.add('af-card-flash');
                  setTimeout(function() { card.classList.remove('af-card-flash'); }, 1200);
               }
            }, 150);
         },

         toggleStale: function() {
            this.showStale = !this.showStale;
            document.querySelectorAll('.af-highlight.af-stale').forEach(function(el) {
               el.classList.toggle('af-show-stale', Alpine.store('af').showStale);
            });
         },

         submitFeedback: function() {
            var self = this;
            var payload = {
               annotations: self.activeAnnotations,
               inputValues: captureInputValues(),
               submittedAt: new Date().toISOString(),
            };
            fetch('/plans/' + planId + '/feedback', {
               method: 'POST',
               headers: { 'Content-Type': 'application/json' },
               body: JSON.stringify(payload),
            }).then(function(res) {
               if (res.ok) self.submitted = true;
            });
         },

         toggleMic: function(textarea) {
            if (this.micActive) {
               this.stopMic();
               return;
            }
            var Moonshine = window.__afMoonshine;
            if (!Moonshine) {
               console.error('MoonshineJS not loaded');
               return;
            }
            var self = this;
            self._micTarget = textarea;
            self._committedText = self.popupComment || '';

            try {
               self._transcriber = new Moonshine.MicrophoneTranscriber(
                  'model/base',
                  {
                     onTranscriptionCommitted: function(text) {
                        if (!text) return;
                        var sep = self._committedText ? ' ' : '';
                        self._committedText = self._committedText + sep + text;
                        self.popupComment = self._committedText;
                     },
                     onTranscriptionUpdated: function(text) {
                        if (!text) return;
                        var sep = self._committedText ? ' ' : '';
                        self.popupComment = self._committedText + sep + text;
                     },
                  },
                  false,
               );
               self._transcriber.start();
               self.micActive = true;
            } catch (e) {
               console.error('Failed to start mic transcriber:', e);
            }
         },

         stopMic: function() {
            if (this._transcriber) {
               try { this._transcriber.stop(); } catch (e) {}
               this._transcriber = null;
            }
            this.micActive = false;
            this._micTarget = null;
            this._committedText = '';
         },

         _saveTimer: null,
         _debouncedSave: function() {
            var self = this;
            clearTimeout(self._saveTimer);
            self._saveTimer = setTimeout(function() {
               fetch('/plans/' + planId + '/annotations', {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ annotations: self.annotations }),
               }).catch(function() {});
            }, 800);
         },

         loadAnnotations: function() {
            var self = this;
            fetch('/plans/' + planId + '/annotations').then(function(res) {
               if (res.ok) return res.json();
               return { annotations: [] };
            }).then(function(data) {
               self.annotations = data.annotations || [];
               renderAllHighlights();
            }).catch(function() {});
         },
      });

      window.__afStore = Alpine.store('af');
      Alpine.store('af').loadAnnotations();
      restoreInputsFromStorage();
      document.addEventListener('input', function(e) {
         if (e.target.closest('#af-popup, #af-sidebar')) return;
         saveInputsToStorage();
      });
      document.addEventListener('change', function(e) {
         if (e.target.closest('#af-popup, #af-sidebar')) return;
         saveInputsToStorage();
      });

      // ── STT keyboard shortcut ──
      if (cfg.sttEnabled && cfg.sttShortcut) {
         var parts = cfg.sttShortcut.split('+');
         var sttCode = parts[parts.length - 1];
         var sttMods = {
            ctrl: parts.indexOf('Ctrl') !== -1,
            alt: parts.indexOf('Alt') !== -1,
            shift: parts.indexOf('Shift') !== -1,
            meta: parts.indexOf('Meta') !== -1,
         };
         document.addEventListener('keydown', function(e) {
            if (e.code !== sttCode) return;
            if (e.ctrlKey !== sttMods.ctrl) return;
            if (e.altKey !== sttMods.alt) return;
            if (e.shiftKey !== sttMods.shift) return;
            if (e.metaKey !== sttMods.meta) return;
            e.preventDefault();

            var store = Alpine.store('af');
            if (!store) return;

            if (store.micActive) {
               store.stopMic();
               return;
            }

            if (!store.popupVisible) {
               store.addGeneralComment();
               setTimeout(function() {
                  var textarea = document.querySelector('#af-popup textarea');
                  store.toggleMic(textarea);
               }, 100);
            } else {
               var textarea = document.querySelector('#af-popup textarea');
               store.toggleMic(textarea);
            }
         });
      }

      // ── Diff navigation ────
      var DIFF_CLUSTER_GAP = 24;
      var BLOCK_TAGS = [
         'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
         'LI', 'TR', 'PRE', 'BLOCKQUOTE',
         'DT', 'DD', 'FIGCAPTION', 'SUMMARY', 'DETAILS',
      ];
      var OVERLAY_IGNORE = '#af-overlay-bar, #af-popup, #af-sidebar, [x-data="afDiff"]';

      function collectBlocks(root) {
         var results = [];
         var walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
            acceptNode: function(node) {
               return BLOCK_TAGS.indexOf(node.tagName) !== -1
                  ? NodeFilter.FILTER_ACCEPT
                  : NodeFilter.FILTER_SKIP;
            },
         });
         while (walker.nextNode()) results.push(walker.currentNode);
         return results;
      }

      function buildClusters(elements) {
         if (elements.length === 0) return [];
         var clusters = [];
         var group = [elements[0]];
         for (var i = 1; i < elements.length; i++) {
            var prevBottom = elements[i - 1].getBoundingClientRect().bottom;
            var curTop = elements[i].getBoundingClientRect().top;
            if (curTop - prevBottom <= DIFF_CLUSTER_GAP) {
               group.push(elements[i]);
            } else {
               clusters.push(group);
               group = [elements[i]];
            }
         }
         clusters.push(group);
         return clusters;
      }

      Alpine.data('afDiff', function() {
         return {
            changedEls: [],
            clusters: [],
            currentIdx: -1,
            _glowTimer: null,

            init: function() {
               var self = this;
               self.$nextTick(function() { self._computeDiff(); });
            },

            _computeDiff: function() {
               var prevHtml = cfg.previousHtml;
               if (!prevHtml) return;
               var self = this;

               var prevDoc = new DOMParser().parseFromString(prevHtml, 'text/html');
               var prevTexts = collectBlocks(prevDoc.body).map(function(el) {
                  return el.textContent.trim();
               });

               var changed = [];
               collectBlocks(document.body).forEach(function(el) {
                  if (el.closest(OVERLAY_IGNORE)) return;
                  var text = el.textContent.trim();
                  if (text && prevTexts.indexOf(text) === -1) {
                     el.classList.add('af-changed');
                     changed.push(el);
                  }
               });

               self.changedEls = changed;
               self.clusters = buildClusters(changed);
            },

            _clearGlow: function() {
               if (this._glowTimer) {
                  clearTimeout(this._glowTimer);
                  this._glowTimer = null;
               }
               this.changedEls.forEach(function(el) {
                  el.classList.remove('af-glow');
               });
            },

            _applyGlow: function(cluster) {
               var self = this;
               self._clearGlow();
               cluster.forEach(function(el) {
                  void el.offsetHeight;
                  el.classList.add('af-glow');
               });
               self._glowTimer = setTimeout(function() {
                  cluster.forEach(function(el) {
                     el.classList.remove('af-glow');
                  });
                  self._glowTimer = null;
               }, 4500);
            },

            goToNext: function() {
               if (this.clusters.length === 0) return;
               this.currentIdx = (this.currentIdx + 1) % this.clusters.length;
               this._navigateTo(this.currentIdx);
            },

            goToPrev: function() {
               if (this.clusters.length === 0) return;
               this.currentIdx = (this.currentIdx - 1 + this.clusters.length) % this.clusters.length;
               this._navigateTo(this.currentIdx);
            },

            _navigateTo: function(idx) {
               var self = this;
               self._clearGlow();
               var cluster = self.clusters[idx];
               if (!cluster || cluster.length === 0) return;

               var el = cluster[0];
               el.scrollIntoView({ behavior: 'smooth', block: 'center' });
               self._applyGlow(cluster);
            },
         };
      });
   });
})();
