export const OVERVIEW_RULERS_SCRIPT = String.raw`
    // Rulers + persistent canvas guides (global, world-space). ──────────────
    (function () {
      var RULER_SIZE = 24;
      var rulerTop = document.getElementById('ruler-top');
      var rulerLeft = document.getElementById('ruler-left');
      var rulerCornerEl = document.getElementById('ruler-corner');
      var rulerTopCanvas = document.getElementById('ruler-top-canvas');
      var rulerLeftCanvas = document.getElementById('ruler-left-canvas');
      var guideLayer = document.getElementById('guide-layer');
      var rulerBtn = document.getElementById('btn-rulers');
      if (!rulerTop || !rulerLeft || !rulerTopCanvas || !rulerLeftCanvas || !guideLayer) return;

      var rulersOn = false;
      try { rulersOn = localStorage.getItem('bw:rulers') === '1'; } catch (_) {}
      document.body.classList.toggle('bw-rulers-on', rulersOn);

      var guides = [];  // [{ axis: 'x'|'y', at: <worldCoord>, el: <div> }]
      var saveTimer = null;

      function loadGuides() {
        try {
          fetch('/__opendesignr/guides.json').then(function (r) { return r.json(); }).then(function (j) {
            var arr = (j && j.guides) || [];
            for (var i = 0; i < arr.length; i++) {
              if (arr[i] && (arr[i].axis === 'x' || arr[i].axis === 'y') && typeof arr[i].at === 'number') {
                addGuide(arr[i].axis, arr[i].at, { persist: false });
              }
            }
          }).catch(function () {});
        } catch (_) {}
      }

      function scheduleSave() {
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(function () {
          var payload = { guides: guides.map(function (g) { return { axis: g.axis, at: g.at }; }) };
          try {
            fetch('/__opendesignr/guides.json', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            }).catch(function () {});
          } catch (_) {}
        }, 250);
      }

      function addGuide(axis, at, opts) {
        var g = {
          axis: axis,
          at: at,
          el: document.createElement('div'),
        };
        g.el.className = 'bw-guide axis-' + axis;
        g.el.setAttribute('data-bw-guide', '1');
        guideLayer.appendChild(g.el);
        guides.push(g);
        positionGuide(g);
        attachGuideHandlers(g);
        if (!opts || opts.persist !== false) scheduleSave();
        return g;
      }

      function removeGuide(g) {
        var i = guides.indexOf(g);
        if (i >= 0) {
          guides.splice(i, 1);
          if (g.el && g.el.parentNode) g.el.parentNode.removeChild(g.el);
          scheduleSave();
        }
      }

      function positionGuide(g) {
        if (g.axis === 'x') {
          g.el.style.left = g.at + 'px';
          g.el.style.width = (1 / scale) + 'px';
        } else {
          g.el.style.top = g.at + 'px';
          g.el.style.height = (1 / scale) + 'px';
        }
      }

      function positionAllGuides() {
        for (var i = 0; i < guides.length; i++) positionGuide(guides[i]);
      }

      // Convert viewport-screen point to world coords using overview tx/ty/scale.
      function screenToWorldX(sx) { return (sx - tx) / scale; }
      function screenToWorldY(sy) { return (sy - ty) / scale; }

      function drawRulers() {
        if (!rulersOn) return;
        var dpr = window.devicePixelRatio || 1;

        var topW = rulerTop.clientWidth;
        var topH = rulerTop.clientHeight;
        rulerTopCanvas.width = Math.max(1, Math.floor(topW * dpr));
        rulerTopCanvas.height = Math.max(1, Math.floor(topH * dpr));
        var tc = rulerTopCanvas.getContext('2d');
        tc.setTransform(dpr, 0, 0, dpr, 0, 0);
        tc.clearRect(0, 0, topW, topH);
        tc.fillStyle = getComputedStyle(document.body).getPropertyValue('--bw-fg-muted') || '#888';
        tc.font = '9.5px ui-monospace, monospace';
        tc.textBaseline = 'alphabetic';
        paintTicks(tc, 'x', topW, topH);

        var leftW = rulerLeft.clientWidth;
        var leftH = rulerLeft.clientHeight;
        rulerLeftCanvas.width = Math.max(1, Math.floor(leftW * dpr));
        rulerLeftCanvas.height = Math.max(1, Math.floor(leftH * dpr));
        var lc = rulerLeftCanvas.getContext('2d');
        lc.setTransform(dpr, 0, 0, dpr, 0, 0);
        lc.clearRect(0, 0, leftW, leftH);
        lc.fillStyle = getComputedStyle(document.body).getPropertyValue('--bw-fg-muted') || '#888';
        lc.font = '9.5px ui-monospace, monospace';
        paintTicks(lc, 'y', leftW, leftH);
      }

      function paintTicks(c, axis, w, h) {
        var size = axis === 'x' ? w : h;
        // Pick a tick step that's ≥ 60px on screen.
        var targetPx = 60;
        var worldStep = targetPx / scale;
        var mags = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
        var step = mags[0];
        for (var i = 0; i < mags.length; i++) {
          if (mags[i] >= worldStep) { step = mags[i]; break; }
          step = mags[i];
        }
        var minorStep = step / 5;
        // Iterate screen pixels; compute world coord; place tick.
        var offset = axis === 'x' ? tx : ty;
        var firstWorld = Math.floor(-offset / scale / step) * step;
        var lastWorld = firstWorld + (size / scale) + step;
        c.strokeStyle = getComputedStyle(document.body).getPropertyValue('--bw-line') || '#ccc';
        c.lineWidth = 1;
        for (var wv = firstWorld; wv <= lastWorld; wv += minorStep) {
          var sp = wv * scale + offset;
          if (sp < 0 || sp > size) continue;
          var isMajor = Math.abs(wv % step) < 0.01;
          c.beginPath();
          if (axis === 'x') {
            c.moveTo(sp + 0.5, isMajor ? 10 : 16);
            c.lineTo(sp + 0.5, h);
          } else {
            c.moveTo(isMajor ? 10 : 16, sp + 0.5);
            c.lineTo(w, sp + 0.5);
          }
          c.stroke();
          if (isMajor) {
            var label = String(Math.round(wv));
            if (axis === 'x') {
              c.fillText(label, sp + 3, 10);
            } else {
              c.save();
              c.translate(2, sp + 10);
              c.fillText(label, 0, 0);
              c.restore();
            }
          }
        }
      }

      // Drag from ruler → create guide.
      function onRulerPointerDown(axis, ev) {
        if (!rulersOn) return;
        ev.preventDefault();
        var ghost = document.createElement('div');
        ghost.className = 'bw-guide-ghost axis-' + axis;
        document.body.appendChild(ghost);
        var readout = document.createElement('div');
        readout.className = 'bw-guide-readout';
        document.body.appendChild(readout);

        function move(e) {
          if (axis === 'x') {
            ghost.style.left = e.clientX + 'px';
            var wv = screenToWorldX(e.clientX - RULER_SIZE);
            readout.textContent = 'X ' + Math.round(wv);
            readout.style.left = (e.clientX + 8) + 'px';
            readout.style.top = '30px';
          } else {
            ghost.style.top = e.clientY + 'px';
            var wvy = screenToWorldY(e.clientY - RULER_SIZE);
            readout.textContent = 'Y ' + Math.round(wvy);
            readout.style.left = '30px';
            readout.style.top = (e.clientY + 8) + 'px';
          }
        }
        function up(e) {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
          if (readout.parentNode) readout.parentNode.removeChild(readout);
          // Only create guide if dropped outside the source ruler.
          var insideSource = (axis === 'x' && e.clientX < RULER_SIZE) ||
                             (axis === 'y' && e.clientY < RULER_SIZE);
          if (insideSource) return;
          var at = axis === 'x'
            ? screenToWorldX(e.clientX - RULER_SIZE)
            : screenToWorldY(e.clientY - RULER_SIZE);
          addGuide(axis, Math.round(at));
        }
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        move(ev);
      }

      function attachGuideHandlers(g) {
        g.el.addEventListener('pointerdown', function (ev) {
          ev.stopPropagation();
          ev.preventDefault();
          g.el.classList.add('is-active');
          var readout = document.createElement('div');
          readout.className = 'bw-guide-readout';
          document.body.appendChild(readout);

          function move(e) {
            var at;
            if (g.axis === 'x') {
              at = Math.round(screenToWorldX(e.clientX - (rulersOn ? RULER_SIZE : 0)));
              readout.textContent = 'X ' + at;
              readout.style.left = (e.clientX + 8) + 'px';
              readout.style.top = (e.clientY + 8) + 'px';
            } else {
              at = Math.round(screenToWorldY(e.clientY - (rulersOn ? RULER_SIZE : 0)));
              readout.textContent = 'Y ' + at;
              readout.style.left = (e.clientX + 8) + 'px';
              readout.style.top = (e.clientY + 8) + 'px';
            }
            g.at = at;
            positionGuide(g);
          }
          function up(e) {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            g.el.classList.remove('is-active');
            if (readout.parentNode) readout.parentNode.removeChild(readout);
            // Drag back onto source ruler = delete.
            var onSource = (g.axis === 'x' && e.clientY < RULER_SIZE) ||
                           (g.axis === 'y' && e.clientX < RULER_SIZE);
            if (onSource) removeGuide(g);
            else scheduleSave();
          }
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', up);
        });
      }

      rulerTop.addEventListener('pointerdown', function (e) { onRulerPointerDown('y', e); });
      rulerLeft.addEventListener('pointerdown', function (e) { onRulerPointerDown('x', e); });

      function setRulers(on) {
        rulersOn = !!on;
        document.body.classList.toggle('bw-rulers-on', rulersOn);
        try { localStorage.setItem('bw:rulers', rulersOn ? '1' : '0'); } catch (_) {}
        if (rulerBtn) rulerBtn.textContent = rulersOn ? '└' : '┌';
        drawRulers();
      }
      if (rulerBtn) {
        rulerBtn.addEventListener('click', function () { setRulers(!rulersOn); });
        rulerBtn.textContent = rulersOn ? '└' : '┌';
      }

      // Hook into the existing apply() loop — re-render rulers and reposition
      // guides every time the viewport transform changes.
      var originalApply = apply;
      apply = function () {
        originalApply.apply(this, arguments);
        drawRulers();
        positionAllGuides();
      };
      window.addEventListener('resize', drawRulers);
      loadGuides();
      drawRulers();

      // Expose for command palette / debugging.
      window.__bwRulers = {
        toggle: function () { setRulers(!rulersOn); },
        addGuide: function (axis, at) { return addGuide(axis, at); },
        clear: function () {
          while (guides.length) removeGuide(guides[0]);
        },
        list: function () { return guides.map(function (g) { return { axis: g.axis, at: g.at }; }); },
      };
    })();
  })();
`;
