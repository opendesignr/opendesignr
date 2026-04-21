// Boardwright canvas runtime served at /__boardwright/bw-runtime.js.
//
// This module exports the runtime as a single string so tsup bundles it
// into dist/cli.js. Serving it from the dev-server (not the user's cwd)
// means the runtime updates automatically when boardwright is upgraded,
// without requiring users to re-scaffold their canvas.
//
// Responsibilities:
//  1. Register a Babel plugin ("bw-loc") that stamps every
//     JSXOpeningElement with a `data-bw-loc="<src>:<line>:<col>"`
//     attribute at transform time. The overview uses these stamps to
//     map a DOM click back to an exact JSX source range — replacing the
//     fragile text-hint heuristic whenever a stamp is available.
//  2. Provide a transform helper (`window.__bw.transform`) that both the
//     initial loader here and the soft-reload loop (dev-server.ts
//     RELOAD_SCRIPT) use, guaranteeing the same plugin runs on every
//     evaluation.
//  3. Run scripts of type `text/bw-jsx` in declaration order.
//     `text/babel` is reserved for @babel/standalone's auto-loader,
//     which doesn't accept custom plugins/filenames; `text/bw-jsx`
//     tells the browser not to execute the script (wrong MIME) and
//     signals to us that it's ours to transform.

export const BW_RUNTIME_SCRIPT = `(function () {
  "use strict";

  if (typeof window.Babel === "undefined") {
    console.warn("[bw-runtime] @babel/standalone not loaded yet — aborting");
    return;
  }

  // --- Babel plugin: stamp every JSX opening tag with data-bw-loc ---
  function bwLocPlugin(babel) {
    var t = babel.types;
    return {
      visitor: {
        JSXOpeningElement: function (path, state) {
          var loc = path.node.loc && path.node.loc.start;
          if (!loc) return;
          // Skip if already stamped (idempotent on re-transform).
          var attrs = path.node.attributes || [];
          for (var i = 0; i < attrs.length; i++) {
            var a = attrs[i];
            if (
              a &&
              a.type === "JSXAttribute" &&
              a.name &&
              a.name.type === "JSXIdentifier" &&
              a.name.name === "data-bw-loc"
            ) {
              return;
            }
          }
          var file =
            (state.opts && state.opts.filename) ||
            (state.file && state.file.opts && state.file.opts.filename) ||
            "unknown";
          // Normalize: drop any leading "/" from the fetch URL so the
          // stamp is relative to the user's canvas root — matches how
          // config/board entries are stored (e.g. "boards/landing.jsx").
          if (file.charAt(0) === "/") file = file.slice(1);
          var value = file + ":" + loc.line + ":" + loc.column;
          attrs.push(
            t.jsxAttribute(t.jsxIdentifier("data-bw-loc"), t.stringLiteral(value))
          );
          path.node.attributes = attrs;
        },
      },
    };
  }

  try {
    window.Babel.registerPlugin("bw-loc", bwLocPlugin);
  } catch (err) {
    // registerPlugin throws on duplicate registration across soft reloads —
    // benign, the plugin is already resident.
    if (!/already registered/i.test(String(err))) {
      console.warn("[bw-runtime] plugin register failed:", err);
    }
  }

  function bwTransform(code, src) {
    return window.Babel.transform(code, {
      presets: ["react"],
      plugins: ["bw-loc"],
      filename: src || "unknown",
      sourceMaps: false,
    }).code;
  }

  window.__bw = window.__bw || {};
  window.__bw.transform = bwTransform;
  window.__bw.scriptType = "text/bw-jsx";
  window.__bw.version = 1;

  function loadScripts() {
    var list = Array.prototype.slice.call(
      document.querySelectorAll('script[type="text/bw-jsx"]')
    );
    if (list.length === 0) return Promise.resolve();
    var chain = Promise.resolve();
    list.forEach(function (s) {
      var src = s.getAttribute("src");
      if (!src) return;
      chain = chain.then(function () {
        return fetch(src, { cache: "no-store" })
          .then(function (r) {
            if (!r.ok) throw new Error("fetch " + src + " → " + r.status);
            return r.text();
          })
          .then(function (code) {
            var transformed;
            try {
              transformed = bwTransform(code, src);
            } catch (err) {
              console.error("[bw-runtime] transform failed for " + src, err);
              throw err;
            }
            // IIFE wrap so top-level const/let in distinct scripts don't
            // collide (matches RELOAD_SCRIPT semantics exactly).
            var el = document.createElement("script");
            el.textContent = "(function(){\\n" + transformed + "\\n})();";
            el.setAttribute("data-bw-src", src);
            try {
              document.body.appendChild(el);
            } catch (err) {
              console.error("[bw-runtime] eval failed for " + src, err);
              throw err;
            } finally {
              if (el.parentNode) el.parentNode.removeChild(el);
            }
          });
      });
    });
    return chain.catch(function (err) {
      console.error("[bw-runtime] initial load aborted:", err);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      loadScripts();
    });
  } else {
    loadScripts();
  }
})();
`;
