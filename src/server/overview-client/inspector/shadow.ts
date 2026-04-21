export const OVERVIEW_INSPECTOR_SHADOW_SCRIPT = String.raw`
    // Shadow preset strip. Writes to boxShadow directly; the user can still
    // type a custom value in the Effects text row below.
    function buildShadowPresetRow() {
      var row = makeEl('div');
      row.style.cssText = 'display:flex;gap:4px;margin-bottom:8px;flex-wrap:wrap;';
      var presets = [
        { label: 'None', value: 'none' },
        { label: 'Sm',   value: '0 1px 2px rgba(12,10,8,0.08)' },
        { label: 'Md',   value: '0 4px 12px rgba(12,10,8,0.12)' },
        { label: 'Lg',   value: '0 12px 32px rgba(12,10,8,0.18)' },
        { label: 'Xl',   value: '0 24px 64px rgba(12,10,8,0.24)' },
      ];
      for (var i = 0; i < presets.length; i++) {
        (function (p) {
          var b = document.createElement('button');
          b.textContent = p.label;
          b.style.cssText = 'flex:1;min-width:40px;padding:4px 6px;background:var(--bw-bg-2);' +
            'border:1px solid var(--bw-line);border-radius:var(--bw-r-xs);cursor:pointer;' +
            'font-size:11px;color:var(--bw-fg);';
          b.addEventListener('click', function () {
            if (!tweakTarget) return;
            tweakTarget.element.style.boxShadow = p.value;
            tweakTarget.current.boxShadow = p.value;
            renderPanel();
            schedulePanelCommit();
          });
          row.appendChild(b);
        })(presets[i]);
      }
      return row;
    }

    // Shadow-stack editor. boxShadow accepts comma-separated layers; we parse
    // them into rows (x/y/blur/spread/color) and recompose on edit. Add
    // button pushes a new "0 4px 12px rgba(0,0,0,0.1)" layer; per-row × drops.
    function parseShadowStack(raw) {
      var s = String(raw || '').trim();
      if (!s || s === 'none') return [];
      // Split on top-level commas — shadow values rarely contain parens with
      // commas (rgba is the only common one). Simplest robust approach: walk
      // with a paren counter.
      var parts = [];
      var depth = 0, buf = '';
      for (var i = 0; i < s.length; i++) {
        var c = s[i];
        if (c === '(') depth++;
        else if (c === ')') depth--;
        if (c === ',' && depth === 0) { parts.push(buf.trim()); buf = ''; continue; }
        buf += c;
      }
      if (buf.trim()) parts.push(buf.trim());
      return parts.map(function (p) {
        var tokens = p.split(/\s+/);
        var color = '';
        // The color can be anywhere; if a token starts with rgb/hsl/hash, treat it as color.
        for (var j = 0; j < tokens.length; j++) {
          if (/^(rgb|hsl|#)/i.test(tokens[j])) { color = tokens[j]; tokens.splice(j, 1); break; }
        }
        return {
          x: tokens[0] || '0px',
          y: tokens[1] || '0px',
          blur: tokens[2] || '0px',
          spread: tokens[3] || '0px',
          color: color || 'rgba(0,0,0,0.1)',
        };
      });
    }
    function composeShadowStack(layers) {
      if (!layers.length) return '';
      return layers.map(function (l) {
        return [l.x, l.y, l.blur, l.spread, l.color].join(' ');
      }).join(', ');
    }
    function buildShadowStack() {
      var wrap = makeEl('div');
      wrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;margin:4px 0 10px;';
      var layers = tweakTarget ? parseShadowStack(tweakTarget.current.boxShadow) : [];

      function commit() {
        if (!tweakTarget) return;
        var v = composeShadowStack(layers) || 'none';
        tweakTarget.element.style.boxShadow = v;
        tweakTarget.current.boxShadow = v;
        schedulePanelCommit();
      }

      function row(idx) {
        var r = makeEl('div');
        r.style.cssText = 'display:grid;grid-template-columns:repeat(5, 1fr) auto;gap:3px;align-items:center;';
        function numInput(key, title) {
          var el = document.createElement('input');
          el.type = 'text';
          el.title = title;
          el.value = layers[idx][key];
          el.style.cssText = 'width:100%;background:var(--bw-bg-2);border:1px solid var(--bw-line);' +
            'border-radius:var(--bw-r-xs);padding:2px 3px;font-size:10px;color:var(--bw-fg);font-family:var(--bw-font-mono);';
          el.addEventListener('input', function () {
            layers[idx][key] = el.value;
            commit();
          });
          return el;
        }
        r.appendChild(numInput('x', 'x'));
        r.appendChild(numInput('y', 'y'));
        r.appendChild(numInput('blur', 'blur'));
        r.appendChild(numInput('spread', 'spread'));
        var cEl = document.createElement('input');
        cEl.type = 'text';
        cEl.value = layers[idx].color;
        cEl.title = 'color';
        cEl.style.cssText = 'width:100%;background:var(--bw-bg-2);border:1px solid var(--bw-line);' +
          'border-radius:var(--bw-r-xs);padding:2px 3px;font-size:10px;color:var(--bw-fg);font-family:var(--bw-font-mono);';
        cEl.addEventListener('input', function () {
          layers[idx].color = cEl.value;
          commit();
        });
        r.appendChild(cEl);
        var del = document.createElement('button');
        del.textContent = '×';
        del.title = 'Remove layer';
        del.style.cssText = 'width:20px;height:20px;padding:0;background:var(--bw-bg-2);' +
          'border:1px solid var(--bw-line);border-radius:var(--bw-r-xs);cursor:pointer;color:var(--bw-fg-muted);';
        del.addEventListener('click', function () {
          layers.splice(idx, 1);
          renderPanel();
          commit();
        });
        r.appendChild(del);
        return r;
      }

      for (var i = 0; i < layers.length; i++) wrap.appendChild(row(i));

      var addBtn = document.createElement('button');
      addBtn.textContent = '+ Add shadow';
      addBtn.style.cssText = 'padding:4px;background:var(--bw-bg-2);border:1px dashed var(--bw-line);' +
        'border-radius:var(--bw-r-xs);cursor:pointer;font-size:11px;color:var(--bw-fg-muted);';
      addBtn.addEventListener('click', function () {
        layers.push({ x: '0px', y: '4px', blur: '12px', spread: '0px', color: 'rgba(0,0,0,0.1)' });
        renderPanel();
        commit();
      });
      wrap.appendChild(addBtn);
      return wrap;
    }
`;
