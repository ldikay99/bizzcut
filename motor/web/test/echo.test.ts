import { describe, expect, it } from 'vitest';
import { CLIENT_ID } from '../src/api/http';
import { externalLabel, isOwnEcho } from '../src/state/sync';

describe('own saves are not outside changes', () => {
  it('the echo of this tab is recognised by its client id', () => {
    expect(CLIENT_ID).toMatch(/^ed-[0-9a-f]{16}$/);
    expect(isOwnEcho({ client: CLIENT_ID })).toBe(true);
    expect(isOwnEcho({ client: 'ed-ffffffffffffffff' })).toBe(false); // another tab
    expect(isOwnEcho({})).toBe(false); // MCP, CLI, file edits
  });

  it('outside changes say where they came from', () => {
    expect(externalLabel('file')).toMatch(/file edit/);
    expect(externalLabel('api', 'mcp')).toMatch(/AI \(MCP\)/);
    expect(externalLabel('api', 'cli')).toMatch(/command line/);
    expect(externalLabel('api', 'editor')).toMatch(/another editor window/);
    expect(externalLabel('api')).toBe('Change from the AI / API');
  });
});
