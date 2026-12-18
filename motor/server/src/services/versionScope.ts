// The version a call works on, carried through one request (REST, MCP tool call) or one job.
//
// A project has several versions (same cut, different plans) and ONE default version (versions.json `active`, what
// opens when no version is named; plan.json mirrors it). Every client names the version it works on: the editor tab
// sends `X-Reel-Version` (or `?version=`), MCP tools take `version`, jobs keep the version they were queued for.
// Nothing a client does changes what another client edits: only "set as default" changes the default.
//
// ProjectStore resolves a version as: the explicit argument, else the scope set here, else the default.
import { AsyncLocalStorage } from 'node:async_hooks';
import { HttpError } from '../types.js';
import { isVersionId } from './versions.js';

const scope = new AsyncLocalStorage<string | undefined>();

/** Run `fn` working on `version` (undefined: the project's default version, whatever the caller's scope was). */
export function withVersion<T>(version: string | undefined, fn: () => T): T {
  return scope.run(version, fn);
}

/** The version of the current request / job, if it named one. */
export function scopedVersion(): string | undefined {
  return scope.getStore();
}

/** A version id from a request (query, header or body), checked; undefined when none is given. */
export function parseVersion(v: unknown): string | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string' || !isVersionId(v)) throw new HttpError(400, `bad version id ${JSON.stringify(v)} (a, b, ... from list_versions)`);
  return v;
}
