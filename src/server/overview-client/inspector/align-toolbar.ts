export const OVERVIEW_INSPECTOR_ALIGN_TOOLBAR_SCRIPT = String.raw`
    // ---- Align / Distribute toolbar -------------------------------------
    // Surfaces when there's a primary + at least one secondary pick. Uses
    // the existing batch patch endpoint: builds a patches array where each
    // selection gets a style delta (transform: translate(...) relative to
    // its own origin) to align or distribute its gizmo rect.
    var alignToolbar = null;

    function rectsForSelection() {
      if (!tweakTarget) return [];
      var out = [];
      var pRect = tweakTarget.element.getBoundingClientRect();
      out.push({ pick: tweakTarget, rect: pRect, primary: true });
      for (var i = 0; i < additionalPicks.length; i++) {
        var ap = additionalPicks[i];
        out.push({ pick: ap, rect: ap.element.getBoundingClientRect(), primary: false });
      }
      return out;
    }

    function applyAlignDelta(entries, deltas) {
      // Build a batch patch: each selection gets a fresh transform that
      // nudges by the delta relative to its existing translate.
      var patches = [];
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        var el = e.pick.element;
        var cs = el.ownerDocument.defaultView.getComputedStyle(el);
        var parsed = parseTransform(cs.transform);
        var nx = parsed.tx + deltas[i].dx;
        var ny = parsed.ty + deltas[i].dy;
        var newT = composeTransform(nx, ny, parsed.rot, parsed.sx, parsed.sy, parsed.rest);
        el.style.transform = newT;
        // Mirror into tweakTarget/additionalPicks so undo snapshot holds.
        if (e.primary && tweakTarget) {
          tweakTarget.current.transform = newT;
          tweakTarget.dx = parsed.tx - tweakTarget.baseTx + deltas[i].dx;
          tweakTarget.dy = parsed.ty - tweakTarget.baseTy + deltas[i].dy;
        }
        patches.push({
          hint: buildSaveHint(e.pick),
          styles: { transform: newT },
          instanceKey: buildInstanceKey(e.pick),
        });
      }
      return patches;
    }

    async function commitAlignPatches(patches, label) {
      if (!tweakTarget) return;
      var resp;
      try {
        resp = await fetch('/__opendesignr/patch-style', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ board: tweakTarget.info.board, patches: patches }),
        });
        var body = await resp.json();
        if (body && body.ok) showToast('✓ ' + label + ' · ' + body.file, 'ok');
        else showToast(body && body.reason || (label + ' failed'), 'err');
      } catch (e) {
        showToast((e && e.message) || 'network error', 'err');
      }
    }

    function alignSelection(mode) {
      var entries = rectsForSelection();
      if (entries.length < 2) { showToast('Shift-click a second element first', 'err'); return; }
      var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (var i = 0; i < entries.length; i++) {
        var r = entries[i].rect;
        if (r.left < minX) minX = r.left;
        if (r.right > maxX) maxX = r.right;
        if (r.top < minY) minY = r.top;
        if (r.bottom > maxY) maxY = r.bottom;
      }
      var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
      var deltas = entries.map(function (e) {
        var r = e.rect;
        var erX = (r.left + r.right) / 2;
        var erY = (r.top + r.bottom) / 2;
        if (mode === 'left')   return { dx: minX - r.left,  dy: 0 };
        if (mode === 'right')  return { dx: maxX - r.right, dy: 0 };
        if (mode === 'center') return { dx: cx - erX,       dy: 0 };
        if (mode === 'top')    return { dx: 0, dy: minY - r.top };
        if (mode === 'bottom') return { dx: 0, dy: maxY - r.bottom };
        if (mode === 'middle') return { dx: 0, dy: cy - erY };
        return { dx: 0, dy: 0 };
      });
      // Account for zoom/scale: rect deltas are in screen pixels; transform
      // translate is in element-local pixels. The board frame is drawn with
      // the viewport's scale, so a screen px = scale × element px.
      for (var j = 0; j < deltas.length; j++) {
        deltas[j].dx = deltas[j].dx / scale;
        deltas[j].dy = deltas[j].dy / scale;
      }
      var patches = applyAlignDelta(entries, deltas);
      commitAlignPatches(patches, 'align ' + mode);
      applyTransformState();
    }

    function distributeSelection(axis) {
      var entries = rectsForSelection();
      if (entries.length < 3) { showToast('Distribute needs 3+ elements', 'err'); return; }
      var key = axis === 'h' ? 'left' : 'top';
      var sideKey = axis === 'h' ? 'right' : 'bottom';
      entries.sort(function (a, b) { return a.rect[key] - b.rect[key]; });
      var first = entries[0].rect[key];
      var last = entries[entries.length - 1].rect[sideKey];
      var totalGap = last - first;
      var widthSum = 0;
      for (var i = 0; i < entries.length; i++) {
        widthSum += (entries[i].rect[sideKey] - entries[i].rect[key]);
      }
      var gap = (totalGap - widthSum) / (entries.length - 1);
      var cursor = first;
      var deltas = [];
      for (var k = 0; k < entries.length; k++) {
        var r = entries[k].rect;
        var w = r[sideKey] - r[key];
        var target = cursor;
        var d = target - r[key];
        if (axis === 'h') deltas.push({ dx: d / scale, dy: 0 });
        else deltas.push({ dx: 0, dy: d / scale });
        cursor += w + gap;
      }
      // Re-map deltas into the ORIGINAL entries order (they were sorted).
      // We sorted in-place, so entries[] now matches deltas[]; rebuild a
      // parallel array indexed by the original primary-first order.
      var patches = applyAlignDelta(entries, deltas);
      commitAlignPatches(patches, 'distribute ' + (axis === 'h' ? 'horizontal' : 'vertical'));
      applyTransformState();
    }

    function ensureAlignToolbar() {
      if (alignToolbar) return alignToolbar;
      alignToolbar = document.createElement('div');
      alignToolbar.id = 'bw-align-toolbar';
      alignToolbar.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);' +
        'display:flex;gap:4px;padding:4px 6px;background:var(--bw-bg-0);border:1px solid var(--bw-line);' +
        'border-radius:var(--bw-r-md);box-shadow:var(--bw-sh-md);z-index:70;font-size:11px;' +
        'font-family:var(--bw-font-sans);color:var(--bw-fg);';
      var groups = [
        [{ mode: 'left', label: '⬅', title: 'Align left' },
         { mode: 'center', label: '↔', title: 'Align horizontal center' },
         { mode: 'right', label: '➡', title: 'Align right' }],
        [{ mode: 'top', label: '⬆', title: 'Align top' },
         { mode: 'middle', label: '↕', title: 'Align vertical middle' },
         { mode: 'bottom', label: '⬇', title: 'Align bottom' }],
        [{ mode: 'dist-h', label: '⇹', title: 'Distribute horizontally' },
         { mode: 'dist-v', label: '⇳', title: 'Distribute vertically' }],
      ];
      for (var gi = 0; gi < groups.length; gi++) {
        if (gi > 0) {
          var sep = document.createElement('div');
          sep.style.cssText = 'width:1px;background:var(--bw-line);margin:2px 2px;';
          alignToolbar.appendChild(sep);
        }
        for (var bi = 0; bi < groups[gi].length; bi++) {
          (function (cfg) {
            var b = document.createElement('button');
            b.textContent = cfg.label;
            b.title = cfg.title;
            b.style.cssText = 'padding:4px 8px;background:transparent;border:0;cursor:pointer;' +
              'font-size:13px;line-height:1;color:var(--bw-fg);border-radius:var(--bw-r-xs);';
            b.addEventListener('mouseenter', function () { b.style.background = 'var(--bw-bg-2)'; });
            b.addEventListener('mouseleave', function () { b.style.background = 'transparent'; });
            b.addEventListener('click', function () {
              if (cfg.mode === 'dist-h') distributeSelection('h');
              else if (cfg.mode === 'dist-v') distributeSelection('v');
              else alignSelection(cfg.mode);
            });
            alignToolbar.appendChild(b);
          })(groups[gi][bi]);
        }
      }
      document.body.appendChild(alignToolbar);
      return alignToolbar;
    }
    function updateAlignToolbarVisibility() {
      var show = !!tweakTarget && additionalPicks.length >= 1;
      if (show) {
        ensureAlignToolbar().style.display = 'flex';
      } else if (alignToolbar) {
        alignToolbar.style.display = 'none';
      }
    }
`;
