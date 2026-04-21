export const OVERVIEW_INSPECTOR_RADIUS_EXTRAS_SCRIPT = String.raw`
    // 4-corner radius splitter. The uniform slider is below (from the
    // default row loop); this extras strip lets the user dial each corner
    // individually. Toggling "mix" on merges them back into a single
    // borderRadius shorthand.
    function buildRadiusExtras() {
      var row = makeEl('div');
      row.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-bottom:8px;';
      var corners = [
        { key: 'borderTopLeftRadius',     label: 'TL' },
        { key: 'borderTopRightRadius',    label: 'TR' },
        { key: 'borderBottomLeftRadius',  label: 'BL' },
        { key: 'borderBottomRightRadius', label: 'BR' },
      ];
      for (var i = 0; i < corners.length; i++) {
        (function (c) {
          var cell = makeEl('div');
          cell.style.cssText = 'display:flex;align-items:center;gap:4px;';
          var lab = makeEl('span');
          lab.textContent = c.label;
          lab.style.cssText = 'font-size:9px;color:var(--bw-fg-subtle);font-family:var(--bw-font-mono);width:18px;';
          cell.appendChild(lab);
          var input = document.createElement('input');
          input.type = 'number';
          input.min = '0';
          input.max = '200';
          input.step = '1';
          var cur = tweakTarget.current[c.key] || '';
          var num = parseFloat(String(cur).replace(/[^\d.-]/g, ''));
          input.value = isNaN(num) ? '' : String(num);
          input.style.cssText = 'width:100%;background:var(--bw-bg-2);border:1px solid var(--bw-line);' +
            'border-radius:var(--bw-r-xs);padding:2px 4px;font-size:11px;color:var(--bw-fg);';
          input.addEventListener('input', function () {
            if (!tweakTarget) return;
            var v = input.value === '' ? '' : (Number(input.value) + 'px');
            tweakTarget.element.style[c.key] = v;
            tweakTarget.current[c.key] = v;
          });
          cell.appendChild(input);
          row.appendChild(cell);
        })(corners[i]);
      }
      return row;
    }
`;
