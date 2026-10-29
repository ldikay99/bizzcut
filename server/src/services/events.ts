import { EventEmitter } from 'node:events';
import type { Edl, JobInfo, Plan, Revs, Word } from '../types.js';
import type { AssetMedia } from './media.js';
import type { SoundtrackEvent } from './soundtrack.js';

export type ProjectChange = 'plan' | 'edl' | 'words' | 'timeline' | 'media' | 'created' | 'versions';

export interface JobEvent {
  type: 'job';
  job: Omit<JobInfo, 'log'>;
}

export interface ProjectEvent {
  type: 'project';
  id: string;
  /** current plan (always sent, so editors can simply replace their copy) */
  plan: Plan | null;
  source: 'file' | 'api';
  changed: ProjectChange;
  /** current plan revision (history cursor) */
  rev: number | null;
  /** current revisions of plan / words / edl, for optimistic saves */
  revs: Revs;
  /** active version id */
  version: string;
  /** sent when the version list changed (create, rename, activate, delete, new final or thumbnail) */
  versions?: { active: string; items: unknown[] };
  edl?: Edl | null;
  words?: Word[] | null;
  /** the editor tab whose save this is (its X-Reel-Client): that tab ignores the echo of its own change */
  client?: string;
  /** who made an API change: editor, mcp, cli, revert, ... (X-Reel-Source) */
  origin?: string;
}

/** A project went to the trash, came back, or was purged for good. */
export interface TrashEvent {
  type: 'trash';
  action: 'deleted' | 'restored' | 'purged';
  /** project id */
  id: string;
  trashId: string;
  name: string;
}

/** A file of a project got more of its media ready (probe, proxy progress, waveform, filmstrip): services/media.ts. */
export interface AssetEvent {
  type: 'assets';
  /** project id */
  id: string;
  name: string;
  path: string;
  media: AssetMedia;
}

export type ServerEvent = JobEvent | ProjectEvent | TrashEvent | AssetEvent | SoundtrackEvent;

/** In-process event bus: jobs and project changes, fanned out to WebSocket clients and MCP sessions. */
export class EventBus {
  private ee = new EventEmitter();

  constructor() {
    this.ee.setMaxListeners(0);
  }

  emit(e: ServerEvent): void {
    this.ee.emit('event', e);
  }

  on(fn: (e: ServerEvent) => void): () => void {
    this.ee.on('event', fn);
    return () => this.ee.off('event', fn);
  }
}
