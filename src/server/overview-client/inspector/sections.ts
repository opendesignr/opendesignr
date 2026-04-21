export const OVERVIEW_INSPECTOR_SECTIONS_SCRIPT = String.raw`
    // ---- Inspector sections (Figma-style grouped panels) ----------------
    // Each collapsible section renders the TWEAK_PROPS rows for its prop
    // list, plus optional extras (token picker button, 4-corner radius
    // split, shadow stack preview). Section open/closed state persists to
    // localStorage so the panel remembers the user's preferred layout.

    function readSectionOpen(id) {
      try {
        var raw = localStorage.getItem('bw:inspector:open:' + id);
        return raw === null ? true : raw === '1';
      } catch (_) { return true; }
    }
    function writeSectionOpen(id, open) {
      try { localStorage.setItem('bw:inspector:open:' + id, open ? '1' : '0'); } catch (_) {}
    }

    function buildInspectorSection(sec, propDefByName) {
      var wrap = document.createElement('div');
      wrap.setAttribute('data-bw-section', sec.id);
      wrap.style.cssText = 'margin-top:12px;border-top:1px solid var(--bw-line-subtle);padding-top:10px;';

      var headerBar = document.createElement('div');
      headerBar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;cursor:pointer;user-select:none;padding:2px 0;';
      var titleEl = document.createElement('div');
      titleEl.textContent = sec.title;
      titleEl.style.cssText = 'font-size:10px;letter-spacing:1.4px;text-transform:uppercase;color:var(--bw-fg-muted);font-weight:600;';
      var chevron = document.createElement('span');
      chevron.style.cssText = 'color:var(--bw-fg-subtle);font-size:10px;transition:transform 0.15s;';
      headerBar.appendChild(titleEl);
      headerBar.appendChild(chevron);
      wrap.appendChild(headerBar);

      var body = document.createElement('div');
      body.style.cssText = 'margin-top:6px;';
      wrap.appendChild(body);

      var open = readSectionOpen(sec.id);
      function applyOpen() {
        body.style.display = open ? '' : 'none';
        chevron.textContent = open ? '▾' : '▸';
      }
      applyOpen();
      headerBar.addEventListener('click', function () {
        open = !open;
        writeSectionOpen(sec.id, open);
        applyOpen();
      });

      // Section-specific extras go BEFORE the default rows.
      if (sec.id === 'fill') {
        body.appendChild(buildTokenPickerRow('backgroundColor'));
        body.appendChild(buildGradientBuilder());
      }
      if (sec.id === 'radius') body.appendChild(buildRadiusExtras());
      if (sec.id === 'effects') {
        body.appendChild(buildShadowPresetRow());
        body.appendChild(buildShadowStack());
      }
      if (sec.id === 'autolayout') body.appendChild(buildAutoLayoutExtras());

      for (var i = 0; i < sec.props.length; i++) {
        var pd = propDefByName[sec.props[i]];
        if (!pd) continue;
        // Radius section handles borderRadius itself via the extras widget;
        // show the uniform slider too but skip per-corner rows (they're in
        // extras).
        body.appendChild(buildTweakRow(pd));
      }
      return wrap;
    }
`;
