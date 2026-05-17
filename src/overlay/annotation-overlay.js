/* Annotation overlay — injected at serve-time. Zero dependencies. */
(function() {
   'use strict';

   const planId = window.__afPlanId;
   const contentHash = window.__afContentHash;
   const readOnly = window.__afReadOnly;
   let annotations = [];
   let showStale = false;

   // ── XPath helpers ──────────────────────────────────────────
   function getXPath(node) {
      if (node.nodeType === Node.TEXT_NODE) {
         const parent = node.parentElement;
         if (!parent) return '';
         const siblings = Array.from(parent.childNodes).filter(n => n.nodeType === Node.TEXT_NODE);
         const idx = siblings.indexOf(node) + 1;
         return getXPath(parent) + '/text()[' + idx + ']';
      }

      if (node === document.body) return '/html/body';

      const parent = node.parentElement;
      if (!parent) return '';
      const siblings = Array.from(parent.children).filter(el => el.tagName === node.tagName);
      const idx = siblings.indexOf(node) + 1;
      const tag = node.tagName.toLowerCase();
      return getXPath(parent) + '/' + tag + '[' + idx + ']';
   }

   function resolveXPath(xpath) {
      try {
         const result = document.evaluate(
            xpath, document, null,
            XPathResult.FIRST_ORDERED_NODE_TYPE, null
         );
         return result.singleNodeValue;
      } catch { return null; }
   }

   function getTextNodesInRange(range) {
      const ancestor = range.commonAncestorContainer;
      if (ancestor.nodeType === Node.TEXT_NODE) return [ancestor];

      const walker = document.createTreeWalker(ancestor, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walker.nextNode()) {
         if (range.intersectsNode(walker.currentNode)) {
            nodes.push(walker.currentNode);
         }
      }
      return nodes;
   }

   function buildAnchors(range) {
      const textNodes = getTextNodesInRange(range);
      const anchors = [];

      for (let i = 0; i < textNodes.length; i++) {
         const node = textNodes[i];
         const xpath = getXPath(node);
         const nodeLen = (node.textContent || '').length;
         let startOffset = 0;
         let endOffset = nodeLen;

         if (i === 0) startOffset = (node === range.startContainer) ? range.startOffset : 0;
         if (i === textNodes.length - 1) endOffset = (node === range.endContainer) ? range.endOffset : nodeLen;
         if (startOffset === endOffset) continue;

         anchors.push({ xpath, startOffset, endOffset });
      }
      return anchors;
   }

   // ── Highlight overlay container ───────────────────────────────
   var highlightContainer = null;

   function getHighlightContainer() {
      if (!highlightContainer) {
         highlightContainer = document.createElement('div');
         highlightContainer.id = 'af-highlight-container';
         document.body.appendChild(highlightContainer);
      }
      return highlightContainer;
   }

   // ── Highlight rendering (overlay divs) ───────────────────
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
         annotation.anchors.forEach(function(a) {
            allRects = allRects.concat(rectsForAnchor(a));
         });
         return allRects;
      }
      if (annotation.xpath) return rectsForLegacy(annotation);
      return [];
   }

   function createHighlightDiv(rect, idx, annotation, extraClass) {
      var div = document.createElement('div');
      div.className = 'af-highlight' + (extraClass ? ' ' + extraClass : '');
      div.dataset.afIdx = String(idx);
      div.title = annotation.comment || '';
      div.style.top = (window.scrollY + rect.top) + 'px';
      div.style.left = (window.scrollX + rect.left) + 'px';
      div.style.width = rect.width + 'px';
      div.style.height = rect.height + 'px';

      var isStale = annotation.contentHash !== contentHash;
      if (isStale) {
         div.classList.add('af-stale');
         if (showStale) div.classList.add('af-show-stale');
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
      annotations.forEach(function(a, i) {
         var rects = rectsForAnnotation(a);
         rects.forEach(function(r) {
            container.appendChild(createHighlightDiv(r, i, a, ''));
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

   // Reposition overlays on scroll/resize
   var repositionTimer = null;
   function scheduleReposition() {
      clearTimeout(repositionTimer);
      repositionTimer = setTimeout(renderAllHighlights, 100);
   }
   window.addEventListener('scroll', scheduleReposition, { passive: true });
   window.addEventListener('resize', scheduleReposition);

   // ── Popup ──────────────────────────────────────────────────
   let popup = null;

   function createPopup() {
      const div = document.createElement('div');
      div.id = 'af-popup';
      div.innerHTML = [
         '<div class="af-popup-quote"></div>',
         '<textarea placeholder="Add your comment…"></textarea>',
         '<div class="af-popup-actions">',
         '  <button class="af-delete-btn" style="display:none">Delete</button>',
         '  <button class="af-cancel-btn">Cancel</button>',
         '  <button class="af-save-btn">Save</button>',
         '</div>',
      ].join('');
      document.body.appendChild(div);
      return div;
   }

   let pendingAnnotation = null;

   function showPopup(annotation, idx, positionRect) {
      if (!popup) popup = createPopup();

      const quote = popup.querySelector('.af-popup-quote');
      const textarea = popup.querySelector('textarea');
      const deleteBtn = popup.querySelector('.af-delete-btn');
      const saveBtn = popup.querySelector('.af-save-btn');
      const cancelBtn = popup.querySelector('.af-cancel-btn');

      quote.textContent = annotation.quote ? ('"' + annotation.quote + '"') : '(General comment)';
      textarea.value = annotation.comment || '';
      deleteBtn.style.display = (idx !== null) ? 'inline-block' : 'none';

      popup.style.top = (window.scrollY + positionRect.bottom + 8) + 'px';
      popup.style.left = Math.max(8, positionRect.left) + 'px';
      popup.classList.add('visible');
      textarea.focus();

      const cleanup = () => {
         popup.classList.remove('visible');
         saveBtn.replaceWith(saveBtn.cloneNode(true));
         cancelBtn.replaceWith(cancelBtn.cloneNode(true));
         deleteBtn.replaceWith(deleteBtn.cloneNode(true));
      };

      popup.querySelector('.af-save-btn').addEventListener('click', () => {
         const comment = popup.querySelector('textarea').value.trim();
         if (!comment) {
            if (idx === null) removeTempHighlights();
            pendingAnnotation = null;
            cleanup();
            return;
         }

         if (idx !== null) {
            annotations[idx].comment = comment;
         } else {
            annotation.comment = comment;
            annotations.push(annotation);
         }
         pendingAnnotation = null;
         cleanup();
         renderAllHighlights();
         renderSidebar();
         debouncedSave();
      }, { once: true });

      popup.querySelector('.af-cancel-btn').addEventListener('click', () => {
         if (idx === null) removeTempHighlights();
         pendingAnnotation = null;
         cleanup();
      }, { once: true });

      popup.querySelector('.af-delete-btn').addEventListener('click', () => {
         if (idx !== null) {
            annotations.splice(idx, 1);
            cleanup();
            renderAllHighlights();
            renderSidebar();
            debouncedSave();
         }
      }, { once: true });
   }

   function showNewAnnotationPopup(selection) {
      if (readOnly) return;

      const range = selection.getRangeAt(0);
      const quote = selection.toString().trim();
      if (!quote) return;

      const anchors = buildAnchors(range);
      if (anchors.length === 0) return;

      const annotation = { quote, comment: '', anchors, contentHash, createdAt: new Date().toISOString() };

      var allRects = Array.from(range.getClientRects());
      if (allRects.length === 0) allRects = [range.getBoundingClientRect()];
      renderTempHighlights(allRects);

      pendingAnnotation = annotation;
      var lastRect = allRects[allRects.length - 1];
      showPopup(annotation, null, lastRect);
   }

   function onHighlightClick(idx) {
      if (readOnly) {
         scrollSidebarToComment(idx);
         return;
      }

      const annotation = annotations[idx];
      if (!annotation) return;

      var rects = rectsForAnnotation(annotation);
      if (rects.length === 0) return;
      var lastRect = rects[rects.length - 1];
      showPopup(annotation, idx, lastRect);
   }

   // ── Selection listeners ────────────────────────────────────
   document.addEventListener('contextmenu', (e) => {
      if (readOnly) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.toString().trim()) return;
      e.preventDefault();
      showNewAnnotationPopup(sel);
   });

   document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
         if (popup && popup.classList.contains('visible')) {
            const textarea = popup.querySelector('textarea');
            if (!textarea.value.trim()) {
               if (pendingAnnotation) {
                  removeTempHighlights();
                  pendingAnnotation = null;
               }
               popup.classList.remove('visible');
            }
         }
         return;
      }

      if (readOnly) return;
      if (e.key !== 'c' && e.key !== 'C') return;
      if (e.target.closest('textarea, input, [contenteditable]')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.toString().trim()) return;
      e.preventDefault();
      showNewAnnotationPopup(sel);
   });

   document.addEventListener('click', (e) => {
      if (popup && popup.classList.contains('visible')) {
         if (e.target.closest('#af-overlay-bar, #af-sidebar, .af-fab')) return;
         if (!popup.contains(e.target) && !e.target.closest('.af-highlight')) {
            if (pendingAnnotation) {
               removeTempHighlights();
               pendingAnnotation = null;
            }
            popup.classList.remove('visible');
         }
      }
   });

   // ── Sidebar ────────────────────────────────────────────────
   let sidebar = null;
   let sidebarOpen = false;

   function createSidebar() {
      const div = document.createElement('div');
      div.id = 'af-sidebar';
      div.innerHTML = '<div class="af-sidebar-header">' +
         '<span>Comments <span id="af-comment-count" class="af-count-badge">0</span></span>' +
         '</div><div id="af-sidebar-list"></div>';
      document.body.appendChild(div);
      return div;
   }

   function renderSidebar() {
      if (!sidebar) sidebar = createSidebar();

      const list = sidebar.querySelector('#af-sidebar-list');
      const count = sidebar.querySelector('#af-comment-count');
      const active = annotations.filter(a => a.contentHash === contentHash);
      count.textContent = String(active.length);

      const anchored = active.filter(a => a.quote);
      const general = active.filter(a => !a.quote);
      const ordered = [...anchored, ...general];

      list.innerHTML = ordered.map(a => {
         const realIdx = annotations.indexOf(a);
         const quoteHtml = a.quote
            ? '<div class="af-sb-quote af-sb-quote-link" data-idx="' + realIdx + '" title="Scroll to highlight">"' + escapeHtml(a.quote.slice(0, 120)) + (a.quote.length > 120 ? '…' : '') + '"</div>'
            : '<div class="af-sb-quote af-sb-general">Comment</div>';

         const deleteBtn = readOnly
            ? ''
            : '<button class="af-sb-delete" data-idx="' + realIdx + '" title="Delete">×</button>';

         const textareaHtml = readOnly
            ? '<textarea class="af-sb-comment" readonly data-idx="' + realIdx + '">' + escapeHtml(a.comment) + '</textarea>'
            : '<textarea class="af-sb-comment" data-idx="' + realIdx + '">' + escapeHtml(a.comment) + '</textarea>';

         return '<div class="af-sb-card" data-idx="' + realIdx + '">' +
            '<div class="af-sb-card-header">' + quoteHtml +
            '<div class="af-sb-actions">' + deleteBtn + '</div></div>' +
            textareaHtml + '</div>';
      }).join('');

      list.querySelectorAll('.af-sb-quote-link').forEach(q => {
         q.addEventListener('click', () => {
            const idx = parseInt(q.dataset.idx, 10);
            scrollToHighlight(idx);
         });
      });

      list.querySelectorAll('.af-sb-delete').forEach(btn => {
         btn.addEventListener('click', () => {
            const idx = parseInt(btn.dataset.idx, 10);
            annotations.splice(idx, 1);
            renderAllHighlights();
            renderSidebar();
            debouncedSave();
         });
      });

      list.querySelectorAll('.af-sb-comment').forEach(textarea => {
         autoResizeTextarea(textarea);
         if (!readOnly) {
            textarea.addEventListener('input', () => autoResizeTextarea(textarea));
            textarea.addEventListener('blur', () => {
               const idx = parseInt(textarea.dataset.idx, 10);
               const newComment = textarea.value.trim();
               if (annotations[idx] && newComment !== annotations[idx].comment) {
                  annotations[idx].comment = newComment;
                  renderAllHighlights();
                  debouncedSave();
               }
            });
            textarea.addEventListener('keydown', (e) => {
               if (e.key === 'Escape' && !textarea.value.trim()) {
                  const idx = parseInt(textarea.dataset.idx, 10);
                  annotations.splice(idx, 1);
                  renderAllHighlights();
                  renderSidebar();
                  debouncedSave();
               }
            });
         }
      });
   }

   function toggleSidebar() {
      if (!sidebar) sidebar = createSidebar();
      sidebarOpen = !sidebarOpen;
      sidebar.classList.toggle('open', sidebarOpen);
      document.body.classList.toggle('af-sidebar-open', sidebarOpen);
   }

   function openSidebar() {
      if (!sidebar) sidebar = createSidebar();
      if (!sidebarOpen) {
         sidebarOpen = true;
         sidebar.classList.add('open');
         document.body.classList.add('af-sidebar-open');
      }
   }

   function scrollToHighlight(idx) {
      var divs = document.querySelectorAll('.af-highlight[data-af-idx="' + idx + '"]');
      if (divs.length > 0) {
         divs[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
         divs.forEach(function(d) { d.classList.add('af-flash'); });
         setTimeout(function() { divs.forEach(function(d) { d.classList.remove('af-flash'); }); }, 1200);
      }
   }

   function scrollSidebarToComment(idx) {
      openSidebar();
      renderSidebar();
      setTimeout(() => {
         const card = sidebar.querySelector('.af-sb-card[data-idx="' + idx + '"]');
         if (card) {
            card.scrollIntoView({ behavior: 'smooth', block: 'center' });
            card.classList.add('af-flash');
            setTimeout(() => card.classList.remove('af-flash'), 1200);
         }
      }, 100);
   }

   function autoResizeTextarea(el) {
      el.style.height = 'auto';
      el.style.height = el.scrollHeight + 'px';
   }

   function escapeHtml(str) {
      return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
   }

   // ── FABs (floating action buttons) ─────────────────────────
   function createFABs() {
      const menuBtn = document.createElement('button');
      menuBtn.id = 'af-fab-menu';
      menuBtn.className = 'af-fab';
      menuBtn.innerHTML = '<span class="af-fab-icon">☰</span>';
      menuBtn.title = 'Toggle comments sidebar';
      menuBtn.addEventListener('click', () => {
         toggleSidebar();
         renderSidebar();
         menuBtn.classList.toggle('af-fab-open', sidebarOpen);
      });
      document.body.appendChild(menuBtn);

      if (!readOnly) {
         const addBtn = document.createElement('button');
         addBtn.id = 'af-fab-add';
         addBtn.className = 'af-fab';
         addBtn.innerHTML = '+';
         addBtn.title = 'Add general comment';
         addBtn.addEventListener('click', () => {
            const annotation = {
               quote: '', comment: '', anchors: [],
               contentHash, createdAt: new Date().toISOString(),
            };
            annotations.push(annotation);
            openSidebar();
            renderSidebar();
            debouncedSave();
            const lastTextarea = sidebar.querySelector('.af-sb-card:last-child .af-sb-comment');
            if (lastTextarea) lastTextarea.focus();
         });
         document.body.appendChild(addBtn);
      }
   }

   // ── Debounced auto-save ────────────────────────────────────
   let saveTimer = null;

   function debouncedSave() {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(saveAnnotations, 800);
   }

   function saveAnnotations() {
      fetch('/plans/' + planId + '/annotations', {
         method: 'PUT',
         headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify({ annotations }),
      }).catch(() => {});
   }

   // ── Load annotations on init ───────────────────────────────
   async function loadAnnotations() {
      try {
         const res = await fetch('/plans/' + planId + '/annotations');
         if (res.ok) {
            const data = await res.json();
            annotations = data.annotations || [];
            renderAllHighlights();
            renderSidebar();
         }
      } catch {}
   }

   // ── History toggle ─────────────────────────────────────────
   function setupHistoryToggle() {
      const btn = document.getElementById('af-history-toggle');
      if (!btn) return;

      btn.addEventListener('click', () => {
         showStale = !showStale;
         btn.classList.toggle('active', showStale);
         btn.textContent = showStale ? 'Hide stale notes' : 'Show stale notes';
         document.querySelectorAll('.af-highlight.af-stale').forEach(el => {
            el.classList.toggle('af-show-stale', showStale);
         });
      });
   }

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
         if (el.type === 'checkbox') { data[key] = el.checked; }
         else if (el.type === 'radio') { if (el.checked) data[key] = el.value; }
         else { data[key] = el.value; }
      });
      try { localStorage.setItem(INPUT_STORAGE_KEY, JSON.stringify(data)); } catch {}
   }

   function restoreInputsFromStorage() {
      var raw;
      try { raw = localStorage.getItem(INPUT_STORAGE_KEY); } catch { return; }
      if (!raw) return;
      var data;
      try { data = JSON.parse(raw); } catch { return; }

      document.querySelectorAll('input, select, textarea').forEach(function(el) {
         var key = getInputSelector(el);
         if (!key || !(key in data) || el.closest('#af-overlay-bar, #af-popup, #af-sidebar')) return;
         if (el.type === 'checkbox') { el.checked = !!data[key]; }
         else if (el.type === 'radio') { el.checked = (el.value === data[key]); }
         else { el.value = data[key]; }
      });
   }

   function setupInputPersistence() {
      restoreInputsFromStorage();
      document.addEventListener('input', function(e) {
         if (e.target.closest('#af-popup, #af-sidebar')) return;
         saveInputsToStorage();
      });
      document.addEventListener('change', function(e) {
         if (e.target.closest('#af-popup, #af-sidebar')) return;
         saveInputsToStorage();
      });
   }

   function captureInputValues() {
      var values = {};
      document.querySelectorAll('input, select, textarea').forEach(function(el) {
         var name = el.name || el.id;
         if (!name || el.closest('#af-overlay-bar, #af-popup, #af-sidebar')) return;
         if (el.type === 'checkbox') { values[name] = el.checked; }
         else if (el.type === 'radio') { if (el.checked) values[name] = el.value; }
         else { values[name] = el.value; }
      });
      return values;
   }

   // ── Submit feedback ────────────────────────────────────────
   window.__afSubmitFeedback = async function() {
      const payload = {
         annotations: annotations.filter(a => a.contentHash === contentHash),
         inputValues: captureInputValues(),
         submittedAt: new Date().toISOString(),
      };

      const res = await fetch('/plans/' + planId + '/feedback', {
         method: 'POST',
         headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify(payload),
      });

      if (res.ok) {
         const btn = document.getElementById('af-submit-btn');
         if (btn) btn.remove();

         const bar = document.getElementById('af-overlay-bar');
         if (bar) {
            const badge = document.createElement('span');
            badge.id = 'af-submitted-badge';
            badge.textContent = '✓ Feedback submitted';
            bar.appendChild(badge);
         }
      }
   };

   // ── Init ───────────────────────────────────────────────────
   function init() {
      createFABs();
      loadAnnotations();
      setupHistoryToggle();
      setupInputPersistence();
   }

   if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
   } else {
      init();
   }
})();
