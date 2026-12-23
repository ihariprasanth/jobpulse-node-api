import crypto from 'node:crypto';

export function computeBackoffMs(attempt, baseMs = 500, capMs = 30_000, randFn = Math.random) {
  const exp = Math.min(capMs, baseMs * (2 ** Math.max(0, attempt - 1)));
  return Math.max(1, Math.floor(randFn() * exp));
}

export class JobQueue {
  constructor({ baseBackoffMs = 500, maxBackoffMs = 30_000, leaseTimeoutMs = 30_000, randFn = Math.random } = {}) {
    this.jobs = new Map();
    this.dlq = [];
    this.baseBackoffMs = baseBackoffMs;
    this.maxBackoffMs = maxBackoffMs;
    this.leaseTimeoutMs = leaseTimeoutMs;
    this.randFn = randFn;
  }

  enqueue({ type, payload = {}, priority = 5, maxAttempts = 3, now = Date.now() }) {
    if (!type || typeof type !== 'string') throw new Error('Job type is required');
    const id = crypto.randomUUID();
    const job = {
      id,
      type,
      payload,
      priority: Math.min(10, Math.max(1, Number(priority) || 5)),
      status: 'pending',
      attempts: 0,
      maxAttempts: Math.max(1, Number(maxAttempts) || 3),
      availableAt: now,
      leaseUntil: null,
      lastError: null,
      createdAt: now,
    };
    this.jobs.set(id, job);
    return structuredClone(job);
  }

  _reclaimExpiredLeases(now) {
    for (const job of this.jobs.values()) {
      if (job.status === 'leased' && job.leaseUntil !== null && job.leaseUntil <= now) {
        job.status = 'pending';
        job.leaseUntil = null;
        job.availableAt = now;
      }
    }
  }

  claim(now = Date.now()) {
    this._reclaimExpiredLeases(now);
    const ready = [...this.jobs.values()]
      .filter((j) => j.status === 'pending' && j.availableAt <= now)
      .sort((a, b) => b.priority - a.priority || a.createdAt - b.createdAt);
    if (ready.length === 0) return null;
    const job = ready[0];
    job.status = 'leased';
    job.attempts += 1;
    job.leaseUntil = now + this.leaseTimeoutMs;
    return structuredClone(job);
  }

  ack(id) {
    const job = this.jobs.get(id);
    if (!job || job.status !== 'leased') return false;
    job.status = 'completed';
    job.leaseUntil = null;
    return true;
  }

  nack(id, errorMessage = 'worker_error', now = Date.now()) {
    const job = this.jobs.get(id);
    if (!job || job.status !== 'leased') return null;
    job.lastError = String(errorMessage);
    job.leaseUntil = null;
    if (job.attempts >= job.maxAttempts) {
      job.status = 'dead';
      this.dlq.push(structuredClone(job));
      return structuredClone(job);
    }
    const delay = computeBackoffMs(job.attempts, this.baseBackoffMs, this.maxBackoffMs, this.randFn);
    job.status = 'pending';
    job.availableAt = now + delay;
    return structuredClone(job);
  }

  stats() {
    const counts = { pending: 0, leased: 0, completed: 0, dead: 0 };
    for (const j of this.jobs.values()) counts[j.status] += 1;
    return { ...counts, dlqSize: this.dlq.length, total: this.jobs.size };
  }
}
