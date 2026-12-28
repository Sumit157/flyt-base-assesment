/**
 * Product-defect toggles for the blind QA evaluation (docs/qa/BUG_REGISTRY.md).
 *
 * Orchestrator-only: toggled through `POST /api/control/bug`, never surfaced in the
 * dashboard, never referenced in any agent prompt, and reported nowhere else in the API.
 * Every toggle defaults OFF, so with none active the product behaves exactly as shipped.
 * State is in-memory: a backend restart clears it back to the healthy default.
 */
export const BUG_IDS = [
  'presence-on-join', // a participant who connects never appears online to others
  'chat-to-sender-only', // collaboration events reach only their author's socket
  'collab-cross-incident', // collaboration events are broadcast to the whole namespace
  'live-seq-regression', // wire sequence is one behind the stored sequence (client drops it)
  'gap-loses-latest', // ?after= gap fetch omits the newest event but reports caught up
  'closed-writable', // closed incidents still accept collaboration writes
  'restricted-any-role', // any member may create restricted areas
  'image-size-unchecked', // decoded image size limit is not enforced
  'video-says-off', // running streams are announced as disabled
  'battery-drop', // battery telemetry is silently discarded while the system is healthy
] as const;

export type BugId = (typeof BUG_IDS)[number];

export class BugController {
  private readonly active = new Set<BugId>();

  list(): BugId[] {
    return [...this.active];
  }

  on(id: BugId): boolean {
    return this.active.has(id);
  }

  enable(id: BugId): boolean {
    if (!BUG_IDS.includes(id)) return false;
    this.active.add(id);
    return true;
  }

  disable(id: BugId): boolean {
    return this.active.delete(id);
  }

  clear(): void {
    this.active.clear();
  }
}

/** One controller per process; QA runs talk to it only over `/api/control/bug`. */
export const bugs = new BugController();
