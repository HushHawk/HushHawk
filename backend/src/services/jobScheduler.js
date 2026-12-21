/**
 * Runs the background jobs. After a restart the first runs go one after another, because starting them all together used up
 * every database connection and made pages wait. Each job's own interval begins when its first run is over, or when that run
 * has taken longer than `turnLimitMs`; the next job then starts too. Jobs marked `now` do not wait for a turn.
 */
export function createScheduler({ firstDelayMs = 15_000, turnLimitMs = 3 * 60_000, onResult = async () => {} } = {}) {
    const running = new Set();
    let turn = new Promise(resolve => setTimeout(resolve, firstDelayMs));

    return function schedule(name, intervalMs, job, { now = false } = {}) {
        const tick = async () => {
            if (running.has(name)) return;
            running.add(name);
            try { await job(); await onResult(name, null); } catch (error) {
                console.error(`[Scheduler:${name}] failed:`, error.message);
                await Promise.resolve(onResult(name, error)).catch(() => {});
            } finally { running.delete(name); }
        };
        const first = async () => {
            let timer;
            await Promise.race([tick(), new Promise(resolve => { timer = setTimeout(resolve, turnLimitMs); })]);
            clearTimeout(timer);
            setInterval(tick, intervalMs).unref();
        };
        if (now) setTimeout(first, firstDelayMs);
        else turn = turn.then(first);
    };
}
