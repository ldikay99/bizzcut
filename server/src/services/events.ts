import { EventEmitter } from 'node:events';
import type { Edl, JobInfo, Plan, Revs, Word } from '../types.js';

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
}

export type ServerEvent = JobEvent | ProjectEvent;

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
