'use strict';

const { randomUUID } = require('node:crypto');
const STATES = new Set(['accepted', 'held', 'unknown', 'rejected', 'in-progress', 'missing']);

function createWorker({ delivery, enabled = false, logger = console, timers = globalThis,
    intervalMs = 60000 } = {}) {
    if (!delivery || typeof delivery.processPending !== 'function') throw new TypeError('Receipt delivery service is required');
    if (!Number.isInteger(intervalMs) || intervalMs < 15000 || intervalMs > 3600000)
        throw new RangeError('Receipt worker interval must be 15 seconds to one hour');
    let timer = null, running = false;
    async function runOnce() {
        if (!enabled) return { disabled: true };
        if (running) return { busy: true };
        running = true;
        const runId = randomUUID(), started = Date.now();
        try {
            const results = await delivery.processPending(10);
            if (!Array.isArray(results) || results.length > 10) throw new Error('Invalid receipt delivery batch');
            const states = {};
            for (const item of results) {
                const state = STATES.has(item?.state) ? item.state : 'unknown';
                states[state] = (states[state] || 0) + 1;
            }
            if (results.length) {
                const event = { event: 'receipt_delivery_batch', entryPoint: 'scheduler', runId,
                    processed: results.length, states, durationMs: Date.now() - started };
                const level = states.unknown || states.held || states.rejected ? 'warn' : 'info';
                logger[level](JSON.stringify(event));
            }
            return { processed: results.length, states };
        } catch (_) {
            logger.error(JSON.stringify({ event: 'receipt_delivery_batch_failed', entryPoint: 'scheduler',
                runId, durationMs: Date.now() - started, code: 'BATCH_FAILED' }));
            return { failed: true };
        } finally { running = false; }
    }
    function start() {
        if (!enabled || timer) return false;
        timer = timers.setInterval(() => { void runOnce(); }, intervalMs);
        timer.unref?.();
        return true;
    }
    function stop() {
        if (!timer) return false;
        timers.clearInterval(timer); timer = null;
        return true;
    }
    return { start, stop, runOnce };
}

module.exports = { createWorker };
