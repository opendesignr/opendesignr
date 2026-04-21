export const OVERVIEW_INSPECTOR_AUTO_LAYOUT_SCRIPT = String.raw`
    // One-click auto-layout toggle + direction icons. The display toggle
    // flips between 'flex' and empty ('' = unset) so the user can opt in
    // to flow layout without wrestling with the select underneath; the
    // direction icons mirror Figma's horizontal/vertical chips.
    function buildAutoLayoutExtras() {
      var row = makeEl('div');
      row.style.cssText = 'display:flex;gap:4px;margin-bottom:8px;flex-wrap:wrap;align-items:center;';

      function chip(label, title, onClick) {
        var b = document.createElement('button');
        b.textContent = label;
        b.title = title;
        b.style.cssText = 'flex:1;min-width:40px;padding:4px 6px;background:var(--bw-bg-2);' +
          'border:1px solid var(--bw-line);border-radius:var(--bw-r-xs);cursor:pointer;' +
          'font-size:12px;color:var(--bw-fg);font-family:var(--bw-font-mono);';
        b.addEventListener('click', onClick);
        return b;
      }

      function applyStyle(patch) {
        if (!tweakTarget) return;
        for (var k in patch) {
          tweakTarget.element.style[k] = patch[k];
          tweakTarget.current[k] = patch[k];
        }
        renderPanel();
        schedulePanelCommit();
      }

      row.appendChild(chip('Flex', 'Toggle display:flex', function () {
        if (!tweakTarget) return;
        var cur = tweakTarget.current.display || '';
        applyStyle({ display: (cur === 'flex' || cur === 'inline-flex') ? '' : 'flex' });
      }));
      row.appendChild(chip('→', 'flex-direction: row',    function () { applyStyle({ display: 'flex', flexDirection: 'row' }); }));
      row.appendChild(chip('↓', 'flex-direction: column', function () { applyStyle({ display: 'flex', flexDirection: 'column' }); }));
      row.appendChild(chip('⇔', 'justify-content: space-between', function () { applyStyle({ display: 'flex', justifyContent: 'space-between' }); }));
      row.appendChild(chip('⊙', 'center (both)', function () { applyStyle({ display: 'flex', justifyContent: 'center', alignItems: 'center' }); }));
      return row;
    }
`;
