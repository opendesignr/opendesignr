// Browser-side overview assets split out of overview.ts.
// Keep these as raw template strings: tsup inlines them into dist/cli.js.

import { OVERVIEW_CANVAS_CSS } from './overview-assets/css-canvas.js';
import { OVERVIEW_CHROME_CSS } from './overview-assets/css-chrome.js';
import { OVERVIEW_MODAL_CSS } from './overview-assets/css-modals.js';
import { EXPORT_MODAL_JS } from './overview-assets/export-modal-script.js';
import { IMPORT_MODAL_JS } from './overview-assets/import-modal-script.js';
import { EXPORT_MODAL_HTML, IMPORT_MODAL_HTML } from './overview-assets/modal-html.js';

export { EXPORT_MODAL_HTML, EXPORT_MODAL_JS, IMPORT_MODAL_HTML, IMPORT_MODAL_JS };

export const OVERVIEW_CSS = [
  OVERVIEW_CANVAS_CSS,
  OVERVIEW_MODAL_CSS,
  OVERVIEW_CHROME_CSS,
].join('\n');
