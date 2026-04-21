export const OVERVIEW_INSPECTOR_TWEAK_ROWS_SCRIPT = String.raw`
    function buildXYRow() {
      var wrap = document.createElement('div');
      wrap.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px;';

      function makeAxisRow(axis) {
        var row = makeEl('div');
        var lbl = makeEl('label');
        lbl.style.cssText = 'display:flex;justify-content:space-between;font-size:11px;color:var(--bw-fg-muted);';
        lbl.appendChild(makeEl('span', null, axis.toUpperCase()));
        var val = makeEl('span', 'val');
        val.textContent = String(Math.round(axis === 'x' ? tweakTarget.dx : tweakTarget.dy));
        lbl.appendChild(val);
        row.appendChild(lbl);

        var input = document.createElement('input');
        input.type = 'range';
        input.min = '-500';
        input.max = '500';
        input.step = '1';
        input.value = String(Math.round(axis === 'x' ? tweakTarget.dx : tweakTarget.dy));
        input.style.width = '100%';
        input.addEventListener('input', function () {
          var v = Number(input.value);
          if (axis === 'x') tweakTarget.dx = v;
          else tweakTarget.dy = v;
          val.textContent = String(v);
          applyTransformState();
        });
        row.appendChild(input);

        if (axis === 'x') { tweakTarget.xInput = input; tweakTarget.xValSpan = val; }
        else { tweakTarget.yInput = input; tweakTarget.yValSpan = val; }
        return row;
      }

      wrap.appendChild(makeAxisRow('x'));
      wrap.appendChild(makeAxisRow('y'));
      return wrap;
    }

    function buildTweakRow(propDef) {
      var row = makeEl('div', 'ctl-row');
      var label = makeEl('label');
      var nameSpan = makeEl('span', null, propDef.name);
      var valSpan = makeEl('span', 'val');
      label.appendChild(nameSpan);
      label.appendChild(valSpan);
      row.appendChild(label);

      var current = tweakTarget.current[propDef.name];
      var input;
      if (propDef.kind === 'color') {
        input = document.createElement('input');
        input.type = 'color';
        input.value = rgbToHex(current);
        valSpan.textContent = rgbToHex(current);
        input.addEventListener('input', function () {
          tweakTarget.element.style[propDef.name] = input.value;
          tweakTarget.current[propDef.name] = input.value;
          valSpan.textContent = input.value;
        });
      } else if (propDef.kind === 'len') {
        var parsed = parseLen(current);
        input = document.createElement('input');
        input.type = 'range';
        input.min = String(propDef.min);
        input.max = String(propDef.max);
        input.step = String(propDef.step);
        input.value = String(parsed ? parsed.num : propDef.min);
        valSpan.textContent = current || '';
        input.addEventListener('input', function () {
          var v = Number(input.value) + 'px';
          tweakTarget.element.style[propDef.name] = v;
          tweakTarget.current[propDef.name] = v;
          valSpan.textContent = v;
        });
      } else if (propDef.kind === 'num') {
        var numVal = Number(String(current).replace(/[^\d.-]/g, '')) || propDef.min;
        input = document.createElement('input');
        input.type = 'range';
        input.min = String(propDef.min);
        input.max = String(propDef.max);
        input.step = String(propDef.step);
        input.value = String(numVal);
        valSpan.textContent = String(numVal);
        input.addEventListener('input', function () {
          tweakTarget.element.style[propDef.name] = input.value;
          tweakTarget.current[propDef.name] = input.value;
          valSpan.textContent = input.value;
        });
      } else if (propDef.kind === 'select') {
        input = document.createElement('select');
        input.style.cssText = 'background:var(--bw-bg-2);color:var(--bw-fg);border:1px solid var(--bw-line);' +
          'border-radius:var(--bw-r-xs);padding:4px 6px;font-size:12px;width:100%;';
        for (var si = 0; si < propDef.options.length; si++) {
          var opt = document.createElement('option');
          opt.value = propDef.options[si];
          opt.textContent = propDef.options[si];
          if (String(current).indexOf(propDef.options[si]) !== -1) opt.selected = true;
          input.appendChild(opt);
        }
        valSpan.textContent = String(current || '');
        input.addEventListener('change', function () {
          tweakTarget.element.style[propDef.name] = input.value;
          tweakTarget.current[propDef.name] = input.value;
          valSpan.textContent = input.value;
        });
      } else {
        input = document.createElement('input');
        input.type = 'text';
        input.value = String(current || '');
        valSpan.textContent = '';
        input.addEventListener('change', function () {
          tweakTarget.element.style[propDef.name] = input.value;
          tweakTarget.current[propDef.name] = input.value;
          // Typing width/height = "frame-only" resize (doesn't touch scale).
          // Reseed baseW/baseH so the next handle-drag computes scale factors
          // against the updated frame.
          if (propDef.name === 'width' || propDef.name === 'height') {
            var px = parseFloat(input.value);
            if (!isNaN(px)) {
              if (propDef.name === 'width') tweakTarget.baseW = px;
              else tweakTarget.baseH = px;
            }
          }
        });
        if (propDef.name === 'width') tweakTarget.widthInput = input;
        if (propDef.name === 'height') tweakTarget.heightInput = input;
      }
      row.appendChild(input);
      return row;
    }

    function buildRotRow() {
      var row = makeEl('div', 'ctl-row');
      var label = makeEl('label');
      label.appendChild(makeEl('span', null, 'rotation'));
      var val = makeEl('span', 'val');
      val.textContent = Math.round(tweakTarget.baseRot) + '°';
      label.appendChild(val);
      row.appendChild(label);

      var input = document.createElement('input');
      input.type = 'range';
      input.min = '-180';
      input.max = '180';
      input.step = '1';
      input.value = String(Math.round(tweakTarget.baseRot + tweakTarget.drot));
      input.style.width = '100%';
      input.addEventListener('input', function () {
        var v = Number(input.value);
        tweakTarget.drot = v - tweakTarget.baseRot;
        val.textContent = v + '°';
        applyTransformState();
      });
      row.appendChild(input);
      tweakTarget.rotInput = input;
      tweakTarget.rotValSpan = val;
      return row;
    }
`;
