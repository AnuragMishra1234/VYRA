import { useRef, useEffect, useCallback } from 'react';
import { fetchSimulationSlice } from '../../services/api';

const MAX_CACHE_KEYS = 8;

/**
 * Shared buffered telemetry fetcher for VYRA Live Navigation playback tabs.
 *
 * Eliminates the 10 Hz React cleanup cancellation race where incrementing
 * `currentIndex` canceled in-flight `fetchSimulationSlice` calls before they
 * could populate cache, and preserves the baseline `"none-0"` cache across
 * injected outage transitions so vehicle motion never freezes on outage start/end.
 */
export function useSimulationBuffer(onEpochResolved) {
  const cachesRef = useRef(new Map()); // key -> Map<index, epoch>
  const inFlightRef = useRef(new Set()); // `${key}:${batchStart}`
  const unmountedRef = useRef(false);
  const callbackRef = useRef(onEpochResolved);
  const activeQueryRef = useRef({ index: 1500, outageStart: null, outageDuration: 0 });

  callbackRef.current = onEpochResolved;

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  const makeKey = (outageStart, outageDuration) =>
    `${outageStart ?? 'none'}-${outageDuration || 0}`;

  const getOrCreateCache = (key) => {
    let map = cachesRef.current.get(key);
    if (!map) {
      if (cachesRef.current.size >= MAX_CACHE_KEYS) {
        for (const k of cachesRef.current.keys()) {
          if (k !== 'none-0') {
            cachesRef.current.delete(k);
            break;
          }
        }
      }
      map = new Map();
      cachesRef.current.set(key, map);
    }
    return map;
  };

  const buildOutageOverlay = (baseEpoch, idx, outageStart, outageDuration) => {
    if (!baseEpoch || outageStart === null || !outageDuration) return null;
    const outageEnd = outageStart + Math.round(outageDuration * 10);
    if (idx < outageStart || idx >= outageEnd) return baseEpoch;
    const elapsed = (idx - outageStart) * 0.1;
    const mode = elapsed >= 2.0 ? 'DR' : 'HYBRID';
    return {
      ...baseEpoch,
      index: idx,
      scenario: 'OUTAGE',
      is_outage: true,
      is_degraded: true,
      gnss_quality: 0.0,
      degradation_prob: 1.0,
      forecast_gnss: 50.0,
      selected_mode: mode,
      decision_reason: `GNSS masked due to injected ${outageDuration.toFixed(1)}s outage; selected ${mode} to minimize drift risk.`,
      current_error_m: Number((Number(baseEpoch.current_error_m || 0) + elapsed * 0.8).toFixed(4)),
    };
  };

  const fetchBatch = useCallback((startIdx, count, outageStart, outageDuration) => {
    const clampedStart = Math.max(0, startIdx);
    const safeCount = Math.max(1, Math.min(450, count));
    const key = makeKey(outageStart, outageDuration);
    const batchId = `${key}:${clampedStart}`;

    if (inFlightRef.current.has(batchId)) return;
    inFlightRef.current.add(batchId);

    fetchSimulationSlice(clampedStart, safeCount, outageStart, outageDuration)
      .then((slice) => {
        if (!slice?.epochs || slice.epochs.length === 0) return;
        const map = getOrCreateCache(key);
        slice.epochs.forEach((ep) => map.set(ep.index, ep));

        if (!unmountedRef.current) {
          const cur = activeQueryRef.current;
          if (makeKey(cur.outageStart, cur.outageDuration) === key) {
            const curEpoch = map.get(cur.index);
            if (curEpoch && callbackRef.current) {
              callbackRef.current(curEpoch);
            }
          }
        }
      })
      .catch(() => {
        // fetchSimulationSlice handles fallback internally; ignore unexpected rejections
      })
      .finally(() => {
        inFlightRef.current.delete(batchId);
      });
  }, []);

  const preloadBaseline = useCallback(
    async (startIdx = 1470, count = 300) => {
      const clampedStart = Math.max(0, startIdx);
      const safeCount = Math.max(1, Math.min(450, count));
      const slice = await fetchSimulationSlice(clampedStart, safeCount, null, 0);
      if (slice?.epochs && slice.epochs.length > 0) {
        const baseMap = getOrCreateCache('none-0');
        slice.epochs.forEach((ep) => baseMap.set(ep.index, ep));
        return slice.epochs;
      }
      return [];
    },
    []
  );

  const requestEpoch = useCallback(
    (idx, outageStart = null, outageDuration = 0) => {
      activeQueryRef.current = { index: idx, outageStart, outageDuration };
      const key = makeKey(outageStart, outageDuration);
      const cache = getOrCreateCache(key);
      const baseCache = getOrCreateCache('none-0');

      const exact = cache.get(idx);
      if (exact) {
        if (callbackRef.current) callbackRef.current(exact);
      } else if (outageStart !== null && outageDuration > 0 && baseCache.has(idx)) {
        // Seamlessly animate using cached trajectory + outage state while single backend slice loads
        const overlay = buildOutageOverlay(baseCache.get(idx), idx, outageStart, outageDuration);
        if (overlay && callbackRef.current) callbackRef.current(overlay);
      } else if (!outageStart && baseCache.has(idx)) {
        if (callbackRef.current) callbackRef.current(baseCache.get(idx));
      }

      // Proactive chunked prefetch: never blocks UI or gets canceled across 10 Hz / 5x ticks
      const lookaheadIdx = Math.min(24620, idx + 45);
      if (!cache.has(idx)) {
        const span =
          outageStart !== null && outageDuration > 0
            ? Math.max(180, Math.min(450, Math.round(outageDuration * 10) + 80))
            : 240;
        fetchBatch(idx, span, outageStart, outageDuration);
      } else if (!cache.has(lookaheadIdx)) {
        // Start next chunk from the first missing frontier around idx+1..idx+45
        let fetchFrom = idx + 1;
        while (fetchFrom <= lookaheadIdx && cache.has(fetchFrom)) {
          fetchFrom += 1;
        }
        if (fetchFrom < 24621) {
          fetchBatch(fetchFrom, 240, outageStart, outageDuration);
        }
      }

      // Also keep baseline 'none-0' warm so outage recovery is instantaneous
      if (outageStart !== null && outageDuration > 0 && !baseCache.has(lookaheadIdx)) {
        let baseFrom = idx;
        while (baseFrom <= lookaheadIdx && baseCache.has(baseFrom)) {
          baseFrom += 1;
        }
        if (baseFrom < 24621) {
          fetchBatch(baseFrom, 240, null, 0);
        }
      }
    },
    [fetchBatch]
  );

  const resetOutageCaches = useCallback(() => {
    for (const k of Array.from(cachesRef.current.keys())) {
      if (k !== 'none-0') cachesRef.current.delete(k);
    }
    inFlightRef.current.clear();
  }, []);

  return { preloadBaseline, requestEpoch, resetOutageCaches };
}
