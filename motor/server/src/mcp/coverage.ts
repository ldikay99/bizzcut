// The tools that close the gaps between the editor UI and MCP (docs/COVERAGE.md): big uploads, keyframes, user
// presets, sound (beds, voice, music, piece voice), framing, words, duplicates, download links, export presets, fonts
// (catalogue, user fonts), caption files and the brand kit.
// One registration call from createMcpServer keeps server.ts small.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Studio } from '../services/studio.js';
import type { Actor } from '../services/scope.js';
import { AUDIO_TOOL_NAMES, registerAudioTools } from './audioTools.js';
import { BRAND_TOOL_NAMES, registerBrandTools } from './brandTools.js';
import { EXTRA_TOOL_NAMES, registerExtraTools } from './editExtraTools.js';
import { FONT_TOOL_NAMES, registerFontTools } from './fontTools.js';
import { KEYFRAME_TOOL_NAMES, registerKeyframeTools } from './keyframeTools.js';
import { OUTPUT_TOOL_NAMES, registerOutputTools } from './outputTools.js';
import { PRESET_TOOL_NAMES, registerPresetTools } from './presetTools.js';
import type { ScopedSafe } from './trimTools.js';
import { registerUploadTools, UPLOAD_TOOL_NAMES } from './uploadTools.js';

export const COVERAGE_TOOL_NAMES = [...UPLOAD_TOOL_NAMES, ...KEYFRAME_TOOL_NAMES, ...PRESET_TOOL_NAMES, ...AUDIO_TOOL_NAMES, ...EXTRA_TOOL_NAMES, ...OUTPUT_TOOL_NAMES, ...FONT_TOOL_NAMES, ...BRAND_TOOL_NAMES];

export function registerCoverageTools(server: McpServer, studio: Studio, h: { safe: ScopedSafe; actor: Actor }): void {
  registerUploadTools(server, studio, { safe: h.safe as never, actor: h.actor });
  registerKeyframeTools(server, studio, h);
  registerPresetTools(server, studio, h);
  registerAudioTools(server, studio, h);
  registerExtraTools(server, studio, h);
  registerOutputTools(server, studio, h);
  registerFontTools(server, studio, h);
  registerBrandTools(server, studio, h);
}
