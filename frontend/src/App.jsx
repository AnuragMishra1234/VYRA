import React, { useState, useEffect, useRef } from 'react';
import LandingPage from './components/landing/LandingPage';
import PrototypeView from './components/prototype/PrototypeView';
import LiveNavigationPage from './components/live-navigation/LiveNavigationPage';
import TryLiveDashboard from './components/try-live/TryLiveDashboard';
import TryLiveMobile from './components/try-live/TryLiveMobile';
import ErrorBoundary from './components/ErrorBoundary';
import {
  fetchPlaybackState,
  sendPlaybackControl,
  fetchTrajectoryPaths,
  createPlaybackWebSocket,
} from './services/api';
import { getFallbackTelemetry } from './services/fallbackData';

export default function App() {
  // View mode: 'landing', 'prototype', 'live-navigation', 'try-live', or 'try-live-mobile'
  const [activeView, setActiveView] = useState(() => {
    const hash = window.location.hash;
    const path = window.location.pathname;
    if (hash.startsWith('#try-live/mobile') || path.startsWith('/try-live/mobile')) return 'try-live-mobile';
    if (hash === '#try-live' || path === '/try-live') return 'try-live';
    if (hash === '#live-navigation' || path === '/live-navigation') return 'live-navigation';
    if (hash === '#prototype' || path === '/prototype') return 'prototype';
    return 'landing';
  });

  const [telemetry, setTelemetry] = useState(null);
  const [status, setStatus] = useState('paused');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [totalEpochs, setTotalEpochs] = useState(24621);
  const [speedMultiplier, setSpeedMultiplier] = useState(1.0);
  const [pathsData, setPathsData] = useState(null);
  const [history, setHistory] = useState([]);
  const [isConnected, setIsConnected] = useState(false);
  const [isResearchModalOpen, setIsResearchModalOpen] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [streamStalled, setStreamStalled] = useState(false);

  const wsRef = useRef(null);
  const desiredStatusRef = useRef(null);
  const desiredStatusTimerRef = useRef(null);
  const isConnectedRef = useRef(false);
  const statusRef = useRef('paused');
  const currentIndexRef = useRef(0);
  const speedMultiplierRef = useRef(1.0);
  const totalEpochsRef = useRef(24621);
  const hasUserInteractedRef = useRef(false);
  const hasConnectedOnceRef = useRef(false);
  const awaitingReconnectSyncRef = useRef(false);
  const lastStreamProgressAtRef = useRef(Date.now());
  const streamStalledRef = useRef(false);

  statusRef.current = status;
  currentIndexRef.current = currentIndex;
  speedMultiplierRef.current = speedMultiplier;
  totalEpochsRef.current = totalEpochs;
  isConnectedRef.current = isConnected;
  streamStalledRef.current = streamStalled;

  const setPendingDesiredStatus = (nextStatus) => {
    desiredStatusRef.current = nextStatus;
    if (desiredStatusTimerRef.current) clearTimeout(desiredStatusTimerRef.current);
    desiredStatusTimerRef.current = setTimeout(() => {
      desiredStatusRef.current = null;
      desiredStatusTimerRef.current = null;
    }, 2500);
  };

  const dispatchPlaybackAction = async (action, targetIndex = null, speed = null) => {
    if (wsRef.current?.isOpen()) {
      const wsPayload = { action };
      if (targetIndex !== null) wsPayload.target_index = targetIndex;
      if (speed !== null) wsPayload.speed_multiplier = speed;
      wsRef.current.send(wsPayload);
    }
    return sendPlaybackControl(action, targetIndex, speed);
  };

  // Sync hash with view state in both directions
  useEffect(() => {
    const handleHash = () => {
      const hash = window.location.hash;
      const path = window.location.pathname;
      if (hash.startsWith('#try-live/mobile') || path.startsWith('/try-live/mobile')) {
        setActiveView('try-live-mobile');
      } else if (hash === '#try-live' || path === '/try-live') {
        setActiveView('try-live');
      } else if (hash === '#live-navigation' || path === '/live-navigation') {
        setActiveView('live-navigation');
      } else if (hash === '#prototype' || path === '/prototype') {
        setActiveView('prototype');
      } else {
        setActiveView('landing');
      }
    };
    window.addEventListener('hashchange', handleHash);
    window.addEventListener('popstate', handleHash);
    return () => {
      window.removeEventListener('hashchange', handleHash);
      window.removeEventListener('popstate', handleHash);
    };
  }, []);

  // Initial Data Fetch
  useEffect(() => {
    async function init() {
      try {
        setApiError(null);
        // 1. Initial State
        const state = await fetchPlaybackState();
        if (state && !hasUserInteractedRef.current) {
          setStatus(state.status || 'paused');
          setCurrentIndex(state.current_index || 0);
          setTotalEpochs(state.total_epochs || 24621);
          setSpeedMultiplier(state.speed_multiplier || 1.0);
          if (state.telemetry) {
            setTelemetry(state.telemetry);
            setHistory([state.telemetry]);
          }
        }

        // 2. Trajectory Paths for Map
        const paths = await fetchTrajectoryPaths('V-S3a', 25);
        if (paths) {
          setPathsData(paths);
        }
      } catch (err) {
        console.warn('Initial load warning: Backend may still be spinning up.', err);
      }
    }

    init();

    // 3. Connect WebSocket for 10 Hz Telemetry Stream
    const ws = createPlaybackWebSocket(
      (data) => {
        if (awaitingReconnectSyncRef.current && hasUserInteractedRef.current) {
          awaitingReconnectSyncRef.current = false;
          const backendIdx = data.current_index ?? 0;
          const clientIdx = currentIndexRef.current;
          const clientPlaying = statusRef.current === 'playing';
          const outOfSync =
            (clientPlaying && data.status !== 'playing') ||
            (clientIdx > 0 && Math.abs(backendIdx - clientIdx) > 25);
          if (outOfSync) {
            if (clientPlaying) {
              setPendingDesiredStatus('playing');
              lastStreamProgressAtRef.current = Date.now();
              dispatchPlaybackAction('play', clientIdx, speedMultiplierRef.current);
            } else if (clientIdx > 0) {
              dispatchPlaybackAction('seek', clientIdx, speedMultiplierRef.current);
            }
            return;
          }
        }

        if (data.status) {
          const pending = desiredStatusRef.current;
          if (pending && data.status !== pending) {
            // Ignore stale in-flight WS frames arriving right after user clicked Play/Pause/Reset
            return;
          }
          if (pending && data.status === pending) {
            desiredStatusRef.current = null;
            if (desiredStatusTimerRef.current) {
              clearTimeout(desiredStatusTimerRef.current);
              desiredStatusTimerRef.current = null;
            }
          }
          setStatus(data.status);
        }
        if (data.current_index !== undefined) {
          if (data.current_index !== currentIndexRef.current) {
            lastStreamProgressAtRef.current = Date.now();
            if (streamStalledRef.current) setStreamStalled(false);
          }
          setCurrentIndex(data.current_index);
        }
        if (data.total_epochs !== undefined) setTotalEpochs(data.total_epochs);
        if (data.speed_multiplier !== undefined) setSpeedMultiplier(data.speed_multiplier);
        if (data.telemetry) {
          setTelemetry(data.telemetry);
          setHistory((prev) => [...prev.slice(-150), data.telemetry]);
        }
      },
      () => {
        setIsConnected(true);
        isConnectedRef.current = true;
        setApiError(null);
        lastStreamProgressAtRef.current = Date.now();
        if (hasConnectedOnceRef.current && hasUserInteractedRef.current) {
          awaitingReconnectSyncRef.current = true;
        }
        hasConnectedOnceRef.current = true;
      },
      () => {
        setIsConnected(false);
        isConnectedRef.current = false;
      },
      (err) => {
        // Suppress noisy logs
      }
    );

    wsRef.current = ws;

    return () => {
      if (desiredStatusTimerRef.current) clearTimeout(desiredStatusTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  // Watchdog: if playing over WebSocket and stream stalls >2.2s, re-kick backend and fall back seamlessly after >3.2s
  useEffect(() => {
    if (status !== 'playing' || !isConnected) return;

    lastStreamProgressAtRef.current = Date.now();
    let rekickedAt = 0;
    const watchdog = setInterval(() => {
      if (currentIndexRef.current >= totalEpochsRef.current - 1) return;
      const idleMs = Date.now() - lastStreamProgressAtRef.current;
      if (idleMs > 2200 && Date.now() - rekickedAt > 3000 && !streamStalledRef.current) {
        rekickedAt = Date.now();
        dispatchPlaybackAction('play', currentIndexRef.current, speedMultiplierRef.current);
      }
      if (idleMs > 3200 && !streamStalledRef.current) {
        setStreamStalled(true);
      }
    }, 1000);

    return () => clearInterval(watchdog);
  }, [status, isConnected, totalEpochs]);

  // Standalone offline / stall-recovery replay ticker when WS is disconnected or stalled
  useEffect(() => {
    if ((isConnected && !streamStalled) || status !== 'playing') return;

    const speed = Math.max(0.1, Number(speedMultiplier) || 1.0);
    const tickMs = Math.max(50, Math.min(200, Math.round(100 / speed)));
    let epochAcc = 0;
    let lastWall = performance.now();
    let lastResyncWall = Date.now();

    const timer = setInterval(() => {
      const nowWall = performance.now();
      const elapsedS = Math.min(0.5, Math.max(0.01, (nowWall - lastWall) / 1000));
      lastWall = nowWall;

      epochAcc += (elapsedS / 0.1) * speed;
      const step = epochAcc >= 1 ? Math.max(1, Math.floor(epochAcc)) : 0;
      if (step === 0) return;
      epochAcc -= step;

      const cur = currentIndexRef.current;
      const next = Math.min(totalEpochsRef.current - 1, cur + step);
      if (next <= cur) {
        setStatus('paused');
        return;
      }

      currentIndexRef.current = next;
      const simTel = getFallbackTelemetry(next);
      setCurrentIndex(next);
      setTelemetry(simTel);
      setHistory((h) => [...h.slice(-150), simTel]);

      if (next >= totalEpochsRef.current - 1) {
        setStatus('paused');
      }

      if (isConnectedRef.current && streamStalledRef.current && Date.now() - lastResyncWall > 5000) {
        lastResyncWall = Date.now();
        wsRef.current?.send({
          action: 'play',
          target_index: next,
          speed_multiplier: speed,
        });
      }
    }, tickMs);

    return () => clearInterval(timer);
  }, [isConnected, streamStalled, status, speedMultiplier, totalEpochs]);

  const handlePlay = async () => {
    hasUserInteractedRef.current = true;
    const atEnd = currentIndexRef.current >= totalEpochsRef.current - 1;
    const targetIdx = atEnd ? 0 : streamStalledRef.current ? currentIndexRef.current : null;
    if (atEnd) {
      currentIndexRef.current = 0;
      setCurrentIndex(0);
    }
    lastStreamProgressAtRef.current = Date.now();
    if (streamStalledRef.current) setStreamStalled(false);

    setPendingDesiredStatus('playing');
    setStatus('playing');
    if (isConnected) {
      try {
        const res = await dispatchPlaybackAction('play', targetIdx, speedMultiplierRef.current);
        if (
          res?.status &&
          !res.is_fallback &&
          (desiredStatusRef.current === null || desiredStatusRef.current === res.status)
        ) {
          setStatus(res.status);
        }
      } catch (err) {
        console.warn(err);
      }
    }
  };

  const handlePause = async () => {
    hasUserInteractedRef.current = true;
    setPendingDesiredStatus('paused');
    setStatus('paused');
    if (streamStalledRef.current) setStreamStalled(false);
    if (isConnected) {
      try {
        const res = await dispatchPlaybackAction('pause');
        if (
          res?.status &&
          !res.is_fallback &&
          (desiredStatusRef.current === null || desiredStatusRef.current === res.status)
        ) {
          setStatus(res.status);
        }
      } catch (err) {
        console.warn(err);
      }
    }
  };

  const handleStepForward = async () => {
    hasUserInteractedRef.current = true;
    setPendingDesiredStatus('paused');
    setStatus('paused');
    if (streamStalledRef.current) setStreamStalled(false);
    if (!isConnected) {
      const next = Math.min(totalEpochs - 1, currentIndex + 1);
      setCurrentIndex(next);
      const tel = getFallbackTelemetry(next);
      setTelemetry(tel);
      setHistory((prev) => [...prev.slice(-150), tel]);
      return;
    }
    try {
      const res = await dispatchPlaybackAction('step');
      if (res?.current_index !== undefined) setCurrentIndex(res.current_index);
      if (res?.telemetry) {
        setTelemetry(res.telemetry);
        setHistory((prev) => [...prev.slice(-150), res.telemetry]);
      }
    } catch (err) {
      console.warn(err);
    }
  };

  const handleStepBack = async () => {
    hasUserInteractedRef.current = true;
    setPendingDesiredStatus('paused');
    setStatus('paused');
    if (streamStalledRef.current) setStreamStalled(false);
    if (!isConnected) {
      const prevIdx = Math.max(0, currentIndex - 1);
      setCurrentIndex(prevIdx);
      const tel = getFallbackTelemetry(prevIdx);
      setTelemetry(tel);
      setHistory((prev) => [...prev.slice(-150), tel]);
      return;
    }
    try {
      const res = await dispatchPlaybackAction('step_back');
      if (res?.current_index !== undefined) setCurrentIndex(res.current_index);
      if (res?.telemetry) {
        setTelemetry(res.telemetry);
        setHistory((prev) => [...prev.slice(-150), res.telemetry]);
      }
    } catch (err) {
      console.warn(err);
    }
  };

  const handleReset = async () => {
    hasUserInteractedRef.current = true;
    setPendingDesiredStatus('paused');
    setStatus('paused');
    setCurrentIndex(0);
    currentIndexRef.current = 0;
    if (streamStalledRef.current) setStreamStalled(false);
    if (!isConnected) {
      const tel = getFallbackTelemetry(0);
      setTelemetry(tel);
      setHistory([tel]);
      return;
    }
    try {
      const res = await dispatchPlaybackAction('reset');
      if (res?.current_index !== undefined) setCurrentIndex(res.current_index);
      if (res?.telemetry) {
        setTelemetry(res.telemetry);
        setHistory([res.telemetry]);
      }
    } catch (err) {
      console.warn(err);
    }
  };

  const handleSeek = async (idx) => {
    hasUserInteractedRef.current = true;
    setCurrentIndex(idx);
    currentIndexRef.current = idx;
    lastStreamProgressAtRef.current = Date.now();
    if (!isConnected || streamStalledRef.current) {
      const tel = getFallbackTelemetry(idx);
      setTelemetry(tel);
      setHistory((prev) => [...prev.slice(-150), tel]);
      if (!isConnected) return;
    }
    try {
      const res = await dispatchPlaybackAction('seek', idx);
      if (res?.current_index !== undefined) setCurrentIndex(res.current_index);
      if (res?.telemetry) {
        setTelemetry(res.telemetry);
        setHistory((prev) => [...prev.slice(-150), res.telemetry]);
      }
    } catch (err) {
      console.warn(err);
    }
  };

  const handleSpeedChange = async (speed) => {
    hasUserInteractedRef.current = true;
    setSpeedMultiplier(speed);
    speedMultiplierRef.current = speed;
    lastStreamProgressAtRef.current = Date.now();
    if (isConnected) {
      try {
        await dispatchPlaybackAction(statusRef.current === 'playing' ? 'play' : 'pause', null, speed);
      } catch (err) {
        console.warn(err);
      }
    }
  };

  const launchPrototype = () => {
    setActiveView('prototype');
    window.location.hash = '#prototype';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const launchLiveNavigation = () => {
    setActiveView('live-navigation');
    window.location.hash = '#live-navigation';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const launchTryLive = () => {
    setActiveView('try-live');
    window.location.hash = '#try-live';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const backToLanding = () => {
    setActiveView('landing');
    window.location.hash = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      {activeView === 'try-live-mobile' ? (
        <ErrorBoundary>
          <TryLiveMobile />
        </ErrorBoundary>
      ) : activeView === 'try-live' ? (
        <ErrorBoundary>
          <TryLiveDashboard
            onBackToLanding={backToLanding}
            onLaunchPrototype={launchPrototype}
            onLaunchLiveNavigation={launchLiveNavigation}
          />
        </ErrorBoundary>
      ) : activeView === 'landing' ? (
        <LandingPage
          onLaunchPrototype={launchPrototype}
          onLaunchLiveNavigation={launchLiveNavigation}
          onLaunchTryLive={launchTryLive}
          isResearchModalOpen={isResearchModalOpen}
          onOpenResearchModal={() => setIsResearchModalOpen(true)}
          onCloseResearchModal={() => setIsResearchModalOpen(false)}
        />
      ) : activeView === 'prototype' ? (
        <PrototypeView
          telemetry={telemetry}
          status={status}
          currentIndex={currentIndex}
          totalEpochs={totalEpochs}
          speedMultiplier={speedMultiplier}
          pathsData={pathsData}
          history={history}
          isConnected={isConnected}
          isResearchModalOpen={isResearchModalOpen}
          apiError={apiError}
          onPlay={handlePlay}
          onPause={handlePause}
          onStepForward={handleStepForward}
          onStepBack={handleStepBack}
          onReset={handleReset}
          onSeek={handleSeek}
          onSpeedChange={handleSpeedChange}
          onOpenResearchModal={() => setIsResearchModalOpen(true)}
          onCloseResearchModal={() => setIsResearchModalOpen(false)}
          onBackToLanding={backToLanding}
          onLaunchLiveNavigation={launchLiveNavigation}
          onLaunchTryLive={launchTryLive}
        />
      ) : (
        <ErrorBoundary>
          <LiveNavigationPage
            telemetry={telemetry}
            pathsData={pathsData}
            isConnected={isConnected}
            onBackToLanding={backToLanding}
            onLaunchPrototype={launchPrototype}
            onLaunchTryLive={launchTryLive}
          />
        </ErrorBoundary>
      )}
    </>
  );
}
