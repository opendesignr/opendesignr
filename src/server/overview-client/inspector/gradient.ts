export const OVERVIEW_INSPECTOR_GRADIENT_SCRIPT = String.raw`
    // Linear-gradient builder with two color stops and an angle slider.
    // Writes the result into the "background" shorthand (not backgroundColor)
    // so it cleanly overrides a plain fill; "Clear" removes it. Keeps the
    // on-screen state in a tiny parse/compose loop since tweakTarget.current
    // mirrors that key for undo/commit.
    function parseLinearGradient(bg) {
      var s = String(bg || '').trim();
      var m = s.match(/^linear-gradient\s*\(\s*([^,]+),\s*([^,]+(?:\([^)]*\))?[^,]*)\s*,\s*([^)]+?)\s*\)$/i);
      if (!m) return null;
      var angle = parseFloat(m[1]) || 0;
      return { angle: angle, c1: m[2].trim(), c2: m[3].trim() };
    }
    function composeLinearGradient(angle, c1, c2) {
      return 'linear-gradient(' + angle + 'deg, ' + c1 + ', ' + c2 + ')';
    }
    function buildGradientBuilder() {
      var wrap = makeEl('div');
      wrap.style.cssText = 'display:grid;grid-template-columns:auto 1fr;gap:6px;align-items:center;margin:4px 0 10px;padding:6px;border:1px dashed var(--bw-line);border-radius:var(--bw-r-xs);';
      var title = makeEl('div');
      title.textContent = 'Gradient';
      title.style.cssText = 'grid-column:1 / -1;font-size:10px;color:var(--bw-fg-subtle);letter-spacing:0.5px;text-transform:uppercase;';
      wrap.appendChild(title);

      var parsed = tweakTarget ? parseLinearGradient(tweakTarget.current.background) : null;
      var angle = parsed ? parsed.angle : 180;
      var c1 = parsed ? parsed.c1 : '#ffffff';
      var c2 = parsed ? parsed.c2 : '#000000';

      function apply() {
        if (!tweakTarget) return;
        var bg = composeLinearGradient(angle, c1, c2);
        tweakTarget.element.style.background = bg;
        tweakTarget.current.background = bg;
        schedulePanelCommit();
      }
      function clear() {
        if (!tweakTarget) return;
        tweakTarget.element.style.background = '';
        tweakTarget.current.background = '';
        renderPanel();
        schedulePanelCommit();
      }

      function swatchInput(initial, onChange) {
        var i = document.createElement('input');
        i.type = 'color';
        try { i.value = initial && initial.charAt(0) === '#' ? initial : '#ffffff'; } catch (_) {}
        i.style.cssText = 'width:100%;height:22px;border:1px solid var(--bw-line);border-radius:var(--bw-r-xs);background:transparent;cursor:pointer;';
        i.addEventListener('input', function () { onChange(i.value); });
        return i;
      }

      var lab1 = makeEl('span'); lab1.textContent = 'From'; lab1.style.cssText = 'font-size:10px;color:var(--bw-fg-subtle);';
      var in1 = swatchInput(c1, function (v) { c1 = v; apply(); });
      wrap.appendChild(lab1); wrap.appendChild(in1);

      var lab2 = makeEl('span'); lab2.textContent = 'To'; lab2.style.cssText = 'font-size:10px;color:var(--bw-fg-subtle);';
      var in2 = swatchInput(c2, function (v) { c2 = v; apply(); });
      wrap.appendChild(lab2); wrap.appendChild(in2);

      var labA = makeEl('span'); labA.textContent = 'Angle'; labA.style.cssText = 'font-size:10px;color:var(--bw-fg-subtle);';
      var sl = document.createElement('input');
      sl.type = 'range'; sl.min = '0'; sl.max = '360'; sl.step = '1'; sl.value = String(angle);
      sl.style.cssText = 'width:100%;';
      sl.addEventListener('input', function () { angle = Number(sl.value); apply(); });
      wrap.appendChild(labA); wrap.appendChild(sl);

      var actions = makeEl('div');
      actions.style.cssText = 'grid-column:1 / -1;display:flex;gap:4px;margin-top:4px;';
      function btn(label, fn) {
        var b = document.createElement('button');
        b.textContent = label;
        b.style.cssText = 'flex:1;padding:4px;background:var(--bw-bg-2);border:1px solid var(--bw-line);' +
          'border-radius:var(--bw-r-xs);cursor:pointer;font-size:11px;color:var(--bw-fg);';
        b.addEventListener('click', fn);
        return b;
      }
      actions.appendChild(btn('Apply', apply));
      actions.appendChild(btn('Clear', clear));
      wrap.appendChild(actions);
      return wrap;
    }
`;
