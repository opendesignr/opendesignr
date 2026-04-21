export const OVERVIEW_INSPECTOR_SAVE_HINTS_SCRIPT = String.raw`
    // Derive a hint text that's likely to match the JSX source as a single
    // literal. Picked element's OWN direct text nodes (not descendants) —
    // avoids "concat-of-children" strings that never appear in source.
    // Fallback: walk descendants for the first meaningful text-leaf.
    function getSaveHintText(el, fallbackText) {
      function directText(node) {
        var s = '';
        for (var i = 0; i < node.childNodes.length; i++) {
          var n = node.childNodes[i];
          if (n.nodeType === 3) s += n.textContent;
        }
        return s.replace(/\s+/g, ' ').trim();
      }
      var own = directText(el);
      if (own.length >= 2) return own;
      // No direct text → find first descendant with non-trivial direct text.
      var stack = [];
      for (var j = 0; j < el.childNodes.length; j++) stack.push(el.childNodes[j]);
      while (stack.length) {
        var node = stack.shift();
        if (node.nodeType !== 1) continue;
        var t = directText(node);
        if (t.length >= 2) return t;
        for (var k = 0; k < node.childNodes.length; k++) stack.push(node.childNodes[k]);
      }
      return (fallbackText || '').replace(/\s+/g, ' ').trim();
    }

    // Build a style-save hint for a pick. Routing depends on which
    // override flavor applies (checked in this order):
    //   (a) repeated-instance override — pick is one of N DOM copies of
    //       a keyed JSX tag. We patch the keyed tag's own loc and let
    //       the server write a key-conditional spread. The clicked
    //       DOM node may be a descendant (e.g. a Text inside a Card),
    //       so we use info.instanceLoc (the loc of the keyed ancestor)
    //       not info.loc (the clicked element's own stamp).
    //   (b) shared-component override — pick lives inside a component
    //       file. Patch at info.callerLoc (the <Component /> call in
    //       the board entry) so only this usage picks up the style.
    //   (c) default — just the element's own loc/text.
    // Text is cleared in (a)/(b) because targeting a JSX call-site via
    // text-match would match the wrong element.
    function buildSaveHint(pick) {
      if (!pick || !pick.info) return { text: null, loc: null };
      if (pick.overrideInstance) {
        if (pick.info.repeatedInstance && pick.info.instanceKey != null && pick.info.instanceLoc) {
          return { text: null, loc: pick.info.instanceLoc };
        }
        if (pick.info.callerLoc) {
          return { text: null, loc: pick.info.callerLoc };
        }
      }
      return {
        text: getSaveHintText(pick.element, pick.info.text),
        loc: pick.info.loc || null,
      };
    }
    // Return the instanceKey the save should be keyed on, if any. Fires
    // only when override is on AND the pick is a repeated instance AND
    // we found both a fiber.key and its owner-tag loc.
    function buildInstanceKey(pick) {
      if (!pick || !pick.info) return null;
      if (!pick.overrideInstance) return null;
      if (!pick.info.repeatedInstance) return null;
      if (!pick.info.instanceLoc) return null;
      var k = pick.info.instanceKey;
      if (k == null || k === '') return null;
      return k;
    }
`;
