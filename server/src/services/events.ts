import { EventEmitter } from 'node:events';
import type { Edl, JobInfo, Plan, Revs, Word } from '../types.js';
import type { AssetMedia } from './media.js';
import type { SoundtrackEvent } from './soundtrack.js';
import type { UserFont } from './fonts.js';
import type { BrandKit } from './brand.js';

export type ProjectChange = 'plan' | 'edl' | 'words' | 'timeline' | 'media' | 'created' | 'versions';

export interface JobEvent {
  type: 'job';
  job: Omit<JobInfo, 'log'>;
}

export interface ProjectEvent {
  type: 'project';
  id: string;
  /** current plan of `version` (always sent, so editors on that version can simply replace their copy) */
  plan: Plan | null;
  source: 'file' | 'api';
  changed: ProjectChange;
  /** current plan revision of `version` (its history cursor) */
  rev: number | null;
  /** current revisions of plan (of `version`) / words / edl, for optimistic saves */
  revs: Revs;
  /**
   * the version this event is about: whose plan changed (`plan`, `rev` are its). An editor on another version takes
   * only what all versions share (edl, words, cut, media) and the version list.
   */
  version: string;
  /** the project's default version (what opens without a version) */
  default?: string;
  /** sent when the version list changed (create, rename, set default, delete, new final or thumbnail); active = default */
  versions?: { active: string; default?: string; items: unknown[] };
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

/** The user fonts of a project changed (added, removed): the whole list, so editors refresh their font picker. */
export interface FontsEvent {
  type: 'fonts';
  /** project id */
  id: string;
  fonts: UserFont[];
}

/** The brand kit of a project changed (set, cleared): the whole kit, so editors refresh their Brand panel. */
export interface BrandEvent {
  type: 'brand';
  /** project id */
  id: string;
  brand: BrandKit | null;
}

export type ServerEvent = JobEvent | ProjectEvent | TrashEvent | AssetEvent | SoundtrackEvent | FontsEvent | BrandEvent;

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
