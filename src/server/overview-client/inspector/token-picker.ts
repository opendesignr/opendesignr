export const OVERVIEW_INSPECTOR_TOKEN_PICKER_SCRIPT = String.raw`
    // Quick token-swatch picker: reads window.TOKENS from the iframe doc so
    // the user can slap a brand-approved color onto the selected element in
    // one click. Uses the FIRST color.* token set found.
    function buildTokenPickerRow(propName) {
      var row = makeEl('div');
      row.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;margin:4px 0 10px;';
      var label = makeEl('div');
      label.textContent = 'Tokens';
      label.style.cssText = 'font-size:10px;color:var(--bw-fg-subtle);width:100%;margin-bottom:4px;letter-spacing:0.5px;';
      row.appendChild(label);

      var tokens = readTokenColors();
      if (!tokens.length) {
        var empty = makeEl('div');
        empty.style.cssText = 'font-size:11px;color:var(--bw-fg-subtle);font-style:italic;';
        empty.textContent = '(no color tokens in tokens.json)';
        row.appendChild(empty);
        return row;
      }
      for (var i = 0; i < tokens.length; i++) {
        (function (tok) {
          var sw = document.createElement('button');
          sw.title = tok.key + ' · ' + tok.value;
          sw.style.cssText = 'width:22px;height:22px;border-radius:4px;border:1px solid var(--bw-line);' +
            'cursor:pointer;padding:0;background:' + tok.value + ';';
          sw.addEventListener('click', function () {
            if (!tweakTarget) return;
            tweakTarget.element.style[propName] = tok.value;
            tweakTarget.current[propName] = tok.value;
            renderPanel();
            schedulePanelCommit();
          });
          row.appendChild(sw);
        })(tokens[i]);
      }
      return row;
    }

    function readTokenColors() {
      var out = [];
      try {
        if (!tweakTarget) return out;
        var win = tweakTarget.element.ownerDocument.defaultView;
        var t = win && win.TOKENS;
        if (!t) return out;
        function walk(obj, prefix) {
          for (var k in obj) {
            var v = obj[k];
            var key = prefix ? prefix + '.' + k : k;
            if (typeof v === 'string' && /^(#|rgb|hsl)/i.test(v)) {
              out.push({ key: key, value: v });
            } else if (v && typeof v === 'object') {
              walk(v, key);
            }
          }
        }
        walk(t, '');
      } catch (_) {}
      return out.slice(0, 32);  // clamp to a reasonable grid
    }
`;
