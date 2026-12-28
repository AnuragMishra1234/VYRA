import { useRef, useEffect, useCallback } from 'react';
import { fetchSimulationSlice } from '../../services/api';
import { getFallbackSimulationSlice } from '../../services/liveNavFallback';

const MAX_CACHE_KEYS = 8;
const CHUNK_SIZE = 240;

/**
 * Shared buffered telemetry fetcher for VYRA Live Navigation playback tabs.
 *
 * - Never cancels in-flight `fetchSimulationSlice` requests across 10 Hz / 5x ticks
 * - Quantizes baseline fetches into aligned 240-epoch chunks so slow networks never spam requests
 * - Immediately serves smoothly interpolated V-S3a checkpoint frames whenever a live chunk is still loading
 * - Preserves the baseline `"none-0"` cache across injected outage transitions
 */
export function useSimulationBuffer(onEpochResolved) {
  const cachesRef = useRef(new Map()); // key -> Map<index, epoch>
  const inFlightRef = useRef(new Set()); // `${key}:${batchStart}`
  const fallbackCooldownRef = useRef(new Map()); // batchId -> timestamp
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
    const clampedStart = Math.max(0, Math.min(24620, startIdx));
    const safeCount = Math.max(1, Math.min(450, count));
    const key = makeKey(outageStart, outageDuration);
    const batchId = `${key}:${clampedStart}`;

    if (inFlightRef.current.has(batchId)) return;
    const prevFallbackAt = fallbackCooldownRef.current.get(batchId);
    if (prevFallbackAt && Date.now() - prevFallbackAt < 10000) return;

    inFlightRef.current.add(batchId);

    fetchSimulationSlice(clampedStart, safeCount, outageStart, outageDuration)
      .then((slice) => {
        if (!slice?.epochs || slice.epochs.length === 0) return;
        if (slice.is_fallback) {
          fallbackCooldownRef.current.set(batchId, Date.now());
          return;
        }
        fallbackCooldownRef.current.delete(batchId);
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
        fallbackCooldownRef.current.set(batchId, Date.now());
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
        if (!slice.is_fallback) {
          const baseMap = getOrCreateCache('none-0');
          slice.epochs.forEach((ep) => baseMap.set(ep.index, ep));
        }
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
        callbackRef.current?.(exact);
      } else if (outageStart !== null && outageDuration > 0 && baseCache.has(idx)) {
        const overlay = buildOutageOverlay(baseCache.get(idx), idx, outageStart, outageDuration);
        if (overlay) callbackRef.current?.(overlay);
      } else if (!outageStart && baseCache.has(idx)) {
        callbackRef.current?.(baseCache.get(idx));
      } else {
        // Immediate smooth interpolated fallback frame so vehicle pointer never stalls waiting for WAN/cache miss
        const instant = getFallbackSimulationSlice(idx, 1, outageStart, outageDuration);
        if (instant?.epochs?.[0]) {
          callbackRef.current?.(instant.epochs[0]);
        }
      }

      // Quantized chunk prefetch (aligned 240-epoch blocks, 120-epoch lookahead)
      const lookaheadIdx = Math.min(24620, idx + 120);
      if (!cache.has(idx)) {
        if (outageStart !== null && outageDuration > 0) {
          const span = Math.max(180, Math.min(450, Math.round(outageDuration * 10) + 80));
          fetchBatch(idx, span, outageStart, outageDuration);
        } else {
          const alignedStart = Math.floor(idx / CHUNK_SIZE) * CHUNK_SIZE;
          fetchBatch(alignedStart, CHUNK_SIZE, null, 0);
        }
      } else if (!cache.has(lookaheadIdx)) {
        if (outageStart !== null && outageDuration > 0) {
          fetchBatch(lookaheadIdx, CHUNK_SIZE, outageStart, outageDuration);
        } else {
          const alignedLookahead = Math.floor(lookaheadIdx / CHUNK_SIZE) * CHUNK_SIZE;
          fetchBatch(alignedLookahead, CHUNK_SIZE, null, 0);
        }
      }

      if (outageStart !== null && outageDuration > 0 && !baseCache.has(lookaheadIdx)) {
        const alignedBase = Math.floor(lookaheadIdx / CHUNK_SIZE) * CHUNK_SIZE;
        fetchBatch(alignedBase, CHUNK_SIZE, null, 0);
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
