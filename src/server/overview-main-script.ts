// Main browser script for the overview canvas.
// It is kept as raw template string fragments so user canvases stay zero-build.

import { buildOverviewBootScript } from './overview-client/boot.js';
import { OVERVIEW_COMMAND_PALETTE_SCRIPT } from './overview-client/command-palette.js';
import { OVERVIEW_INSPECTOR_SCRIPT } from './overview-client/inspector.js';
import { OVERVIEW_PANEL_ASSETS_SCRIPT } from './overview-client/panel-assets.js';
import { OVERVIEW_PANEL_EVENTS_SCRIPT } from './overview-client/panel-events.js';
import { OVERVIEW_RULERS_SCRIPT } from './overview-client/rulers.js';
import { OVERVIEW_SELECTION_CORE_SCRIPT } from './overview-client/selection-core.js';
import { OVERVIEW_SELECTION_TOOLS_SCRIPT } from './overview-client/selection-tools.js';
import { OVERVIEW_SIDE_PANES_SCRIPT } from './overview-client/side-panes.js';

export function buildOverviewMainScript(initialBoardsJson: string): string {
  return [
    buildOverviewBootScript(initialBoardsJson),
    OVERVIEW_PANEL_ASSETS_SCRIPT,
    OVERVIEW_SELECTION_CORE_SCRIPT,
    OVERVIEW_SELECTION_TOOLS_SCRIPT,
    OVERVIEW_COMMAND_PALETTE_SCRIPT,
    OVERVIEW_INSPECTOR_SCRIPT,
    OVERVIEW_SIDE_PANES_SCRIPT,
    OVERVIEW_PANEL_EVENTS_SCRIPT,
    OVERVIEW_RULERS_SCRIPT,
  ].join('\n');
}
