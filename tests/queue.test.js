import assert from 'node:assert/strict';
import test from 'node:test';
import { computeBackoffMs, JobQueue } from '../src/queue.js';

test('priority ordering, lease expiry reclaim, and ack', () => {
  const q = new JobQueue({ leaseTimeoutMs: 1000, randFn: () => 0.5 });
  q.enqueue({ type: 'low', priority: 1, now: 10 });
  q.enqueue({ type: 'high', priority: 9, now: 20 });

  const first = q.claim(30);
  assert.equal(first.type, 'high');
  // Simulate worker crash: lease expires at 1030
  const reclaimed = q.claim(1500);
  assert.equal(reclaimed.id, first.id);
  assert.equal(reclaimed.attempts, 2);
  assert.equal(q.ack(reclaimed.id), true);
  assert.equal(q.stats().completed, 1);
});

test('exponential backoff full jitter and DLQ promotion', () => {
  assert.equal(computeBackoffMs(1, 100, 1000, () => 0.5), 50);
  assert.equal(computeBackoffMs(2, 100, 1000, () => 0.5), 100);
  const q = new JobQueue({ baseBackoffMs: 100, maxBackoffMs: 1000, randFn: () => 1.0 });
  const j = q.enqueue({ type: 'email', maxAttempts: 2, now: 0 });
  const c1 = q.claim(0);
  const retry = q.nack(c1.id, 'smtp_timeout', 0);
  assert.equal(retry.status, 'pending');
  assert.equal(retry.availableAt, 100);
  assert.equal(q.claim(50), null); // not yet eligible
  const c2 = q.claim(100);
  const dead = q.nack(c2.id, 'smtp_timeout', 100);
  assert.equal(dead.status, 'dead');
  assert.equal(q.dlq.length, 1);
  assert.equal(q.dlq[0].id, j.id);
});
