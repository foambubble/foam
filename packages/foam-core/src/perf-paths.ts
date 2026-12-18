// Paths for the perf benchmark JSON, shared by the bench config
// (vitest.bench.config.ts) and the regression gate (perf-regression.test.ts).
// Kept in src/ so the type-checked test imports neither across the rootDir
// boundary nor into an ESM-only config.
export const PERF_DIR = 'out/perf';
export const PERF_CURRENT = `${PERF_DIR}/perf-current.json`;
export const PERF_BASELINE = `${PERF_DIR}/perf-baseline.json`;
