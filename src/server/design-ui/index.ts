import { CORE_SCRIPT } from './core.js';
import { API_SCRIPT } from './api.js';
import { RENDER_INSTALLED_SCRIPT } from './render-installed.js';
import { RENDER_CATALOG_SCRIPT } from './render-catalog.js';
import { RENDER_CREATE_SCRIPT } from './render-create.js';
import { RENDER_EDITOR_SCRIPT } from './render-editor.js';

export const DESIGN_UI_SCRIPT = [
  '(function () {',
  "  var __bwWorkspaceFrame = new URLSearchParams(location.search).get('__workspace') === '1';",
  "  if (window.self !== window.top && !__bwWorkspaceFrame) return;",
  CORE_SCRIPT,
  API_SCRIPT,
  RENDER_INSTALLED_SCRIPT,
  RENDER_CATALOG_SCRIPT,
  RENDER_CREATE_SCRIPT,
  RENDER_EDITOR_SCRIPT,
  '})();',
].join('\n');
