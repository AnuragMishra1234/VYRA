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

  const wsRef = useRef(null);
  const desiredStatusRef = useRef(null);
  const desiredStatusTimerRef = useRef(null);

  const setPendingDesiredStatus = (nextStatus) => {
    desiredStatusRef.current = nextStatus;
    if (desiredStatusTimerRef.current) clearTimeout(desiredStatusTimerRef.current);
    desiredStatusTimerRef.current = setTimeout(() => {
      desiredStatusRef.current = null;
      desiredStatusTimerRef.current = null;
    }, 2500);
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
        if (state) {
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
        if (data.current_index !== undefined) setCurrentIndex(data.current_index);
        if (data.total_epochs !== undefined) setTotalEpochs(data.total_epochs);
        if (data.speed_multiplier !== undefined) setSpeedMultiplier(data.speed_multiplier);
        if (data.telemetry) {
          setTelemetry(data.telemetry);
          setHistory((prev) => [...prev.slice(-150), data.telemetry]);
        }
      },
      () => {
        setIsConnected(true);
        setApiError(null);
      },
      () => {
        setIsConnected(false);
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

  // Standalone offline replay ticker when backend is not connected
  useEffect(() => {
    if (isConnected || status !== 'playing') return;

    const intervalMs = Math.max(25, Math.round(100 / (speedMultiplier || 1.0)));
    const timer = setInterval(() => {
      setCurrentIndex((prev) => {
        const next = prev + 1;
        if (next >= totalEpochs) {
          setStatus('paused');
          return prev;
        }
        const simTel = getFallbackTelemetry(next);
        setTelemetry(simTel);
        setHistory((h) => [...h.slice(-150), simTel]);
        return next;
      });
    }, intervalMs);

    return () => clearInterval(timer);
  }, [isConnected, status, speedMultiplier, totalEpochs]);

  // Control Handlers (send over WebSocket immediately + REST fallback to prevent pause/play race)
  const dispatchPlaybackAction = async (action, targetIndex = null, speed = null) => {
    if (wsRef.current?.isOpen()) {
      const wsPayload = { action };
      if (targetIndex !== null) wsPayload.target_index = targetIndex;
      if (speed !== null) wsPayload.speed_multiplier = speed;
      wsRef.current.send(wsPayload);
    }
    return sendPlaybackControl(action, targetIndex, speed);
  };

  const handlePlay = async () => {
    setPendingDesiredStatus('playing');
    setStatus('playing');
    if (isConnected) {
      try {
        const res = await dispatchPlaybackAction('play');
        if (res?.status && !res.is_fallback) setStatus(res.status);
      } catch (err) {
        console.warn(err);
      }
    }
  };

  const handlePause = async () => {
    setPendingDesiredStatus('paused');
    setStatus('paused');
    if (isConnected) {
      try {
        const res = await dispatchPlaybackAction('pause');
        if (res?.status && !res.is_fallback) setStatus(res.status);
      } catch (err) {
        console.warn(err);
      }
    }
  };

  const handleStepForward = async () => {
    setPendingDesiredStatus('paused');
    setStatus('paused');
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
    setPendingDesiredStatus('paused');
    setStatus('paused');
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
    setPendingDesiredStatus('paused');
    setStatus('paused');
    setCurrentIndex(0);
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
    setCurrentIndex(idx);
    if (!isConnected) {
      const tel = getFallbackTelemetry(idx);
      setTelemetry(tel);
      setHistory((prev) => [...prev.slice(-150), tel]);
      return;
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
    setSpeedMultiplier(speed);
    if (isConnected) {
      try {
        await dispatchPlaybackAction(status === 'playing' ? 'play' : 'pause', null, speed);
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
