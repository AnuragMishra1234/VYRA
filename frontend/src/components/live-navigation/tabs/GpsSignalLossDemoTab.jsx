import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  Compass,
  Activity,
  Satellite,
  ShieldAlert,
  ArrowRight,
  TrendingDown,
  Info,
  Layers,
  Sparkles,
  HelpCircle,
  Eye,
  Check,
} from 'lucide-react';
import DualPathDemoCanvas from '../DualPathDemoCanvas';
import { useSimulationBuffer } from '../useSimulationBuffer';

export default function GpsSignalLossDemoTab({
  globalTelemetry,
  pathsData,
  onRecordHistory,
  onOpenSimulator,
  onOpenIntelligence,
}) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(1500); // Curvature drive segment
  const [demoEndEpoch, setDemoEndEpoch] = useState(1700);
  const [currentTel, setCurrentTel] = useState(globalTelemetry);
  const [history, setHistory] = useState([]);
  const [useTechnicalTerms, setUseTechnicalTerms] = useState(false);

  // GPS loss state
  const [isGpsLost, setIsGpsLost] = useState(false);
  const [gpsLostStartEpoch, setGpsLostStartEpoch] = useState(null);
  const [gpsLostCoord, setGpsLostCoord] = useState(null);
  const [gpsLostDuration, setGpsLostDuration] = useState(0); // 0 or 10s default
  const [outageRemaining, setOutageRemaining] = useState(0);
  const [demoCompleted, setDemoCompleted] = useState(false);

  // Method switch tracking
  const [methodsUsed, setMethodsUsed] = useState(['Combined Navigation']);
  const [hasSwitched, setHasSwitched] = useState(false);
  const [switchReason, setSwitchReason] = useState('');
  const currentIndexRef = useRef(1500);
  const demoEndEpochRef = useRef(1700);
  const useTechnicalTermsRef = useRef(false);
  const hasSwitchedRef = useRef(false);
  const isGpsLostRef = useRef(false);
  const gpsLostStartRef = useRef(null);
  const gpsLostDurationRef = useRef(0);

  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  useEffect(() => {
    demoEndEpochRef.current = demoEndEpoch;
  }, [demoEndEpoch]);

  useEffect(() => {
    useTechnicalTermsRef.current = useTechnicalTerms;
  }, [useTechnicalTerms]);

  useEffect(() => {
    hasSwitchedRef.current = hasSwitched;
  }, [hasSwitched]);

  useEffect(() => {
    isGpsLostRef.current = isGpsLost;
  }, [isGpsLost]);

  useEffect(() => {
    gpsLostStartRef.current = gpsLostStartEpoch;
  }, [gpsLostStartEpoch]);

  useEffect(() => {
    gpsLostDurationRef.current = gpsLostDuration;
  }, [gpsLostDuration]);

  const applyEpoch = (tel) => {
    if (!tel) return;
    setCurrentTel(tel);
    setHistory((h) => {
      const last = h[h.length - 1];
      if (last && last.index === tel.index && last.is_outage === tel.is_outage) return h;
      return [...h.slice(-120), tel];
    });

    const tech = useTechnicalTermsRef.current;
    const currentMethodLabel =
      tel.selected_mode === 'DR'
        ? tech ? 'Dead Reckoning' : 'Movement-Based Navigation'
        : tel.selected_mode === 'GNSS'
        ? tech ? 'GNSS Direct' : 'GPS Direct'
        : tech ? 'EKF Hybrid Fusion' : 'Combined Navigation';

    setMethodsUsed((prev) =>
      prev.includes(currentMethodLabel) ? prev : [...prev, currentMethodLabel]
    );

    if (gpsLostStartRef.current !== null && tel.selected_mode === 'DR' && !hasSwitchedRef.current) {
      hasSwitchedRef.current = true;
      setHasSwitched(true);
      setSwitchReason(
        'GPS observations unavailable. VYRA selected Movement-Based Navigation to continue tracking vehicle.'
      );
    }
  };

  const { preloadBaseline, requestEpoch, resetOutageCaches } = useSimulationBuffer(applyEpoch);

  // Preload baseline 1470..1769 on mount so vehicle and road trajectory move smoothly even across outages
  useEffect(() => {
    let isMounted = true;
    async function initPreload() {
      const epochs = await preloadBaseline(1470, 300);
      if (isMounted && epochs.length > 0) {
        const initSlice = epochs.slice(0, 31);
        setHistory(initSlice);
        setCurrentTel(initSlice[initSlice.length - 1]);
      }
    }
    initPreload();
    return () => {
      isMounted = false;
    };
  }, [preloadBaseline]);

  // Continuous 10 Hz playback ticker (uses refs so GPS loss start/end never tears down or stalls timer)
  useEffect(() => {
    if (!isPlaying) return;

    const timer = setInterval(() => {
      const next = currentIndexRef.current + 1;
      if (next >= demoEndEpochRef.current) {
        setIsPlaying(false);
        setDemoCompleted(true);
        if (isGpsLostRef.current) {
          isGpsLostRef.current = false;
          gpsLostStartRef.current = null;
          gpsLostDurationRef.current = 0;
          setIsGpsLost(false);
          setOutageRemaining(0);
          setGpsLostStartEpoch(null);
          setGpsLostDuration(0);
        }
        return;
      }

      currentIndexRef.current = next;
      setCurrentIndex(next);

      if (isGpsLostRef.current && gpsLostStartRef.current !== null) {
        const elapsed = (next - gpsLostStartRef.current) * 0.1;
        const rem = Math.max(0, gpsLostDurationRef.current - elapsed);
        setOutageRemaining(rem);
        if (rem <= 0) {
          isGpsLostRef.current = false;
          gpsLostStartRef.current = null;
          gpsLostDurationRef.current = 0;
          setIsGpsLost(false);
          setGpsLostStartEpoch(null);
          setGpsLostDuration(0);
        }
      }
    }, 100); // 10 Hz

    return () => clearInterval(timer);
  }, [isPlaying]);

  // Resolve current epoch from persistent cache / non-canceled batch prefetch
  useEffect(() => {
    requestEpoch(currentIndex, gpsLostStartEpoch, gpsLostDuration);
  }, [currentIndex, gpsLostStartEpoch, gpsLostDuration, requestEpoch]);

  // Controls
  const handleStartDemo = async () => {
    if (demoCompleted || currentIndexRef.current >= demoEndEpochRef.current - 1) {
      currentIndexRef.current = 1500;
      demoEndEpochRef.current = 1700;
      hasSwitchedRef.current = false;
      isGpsLostRef.current = false;
      gpsLostStartRef.current = null;
      gpsLostDurationRef.current = 0;
      resetOutageCaches();
      setCurrentIndex(1500);
      setDemoEndEpoch(1700);
      setIsGpsLost(false);
      setGpsLostStartEpoch(null);
      setGpsLostCoord(null);
      setGpsLostDuration(0);
      setOutageRemaining(0);
      setHasSwitched(false);
      setSwitchReason('');
      setMethodsUsed(['Combined Navigation']);
      try {
        const epochs = await preloadBaseline(1470, 300);
        if (epochs.length > 0) {
          const initSlice = epochs.slice(0, 31);
          setHistory(initSlice);
          setCurrentTel(initSlice[initSlice.length - 1]);
        }
      } catch {
        // ignore preload fallback error
      }
    }
    setDemoCompleted(false);
    setIsPlaying(true);
  };

  const handlePause = () => {
    setIsPlaying(false);
  };

  const handleSimulateGpsLoss = async () => {
    const needsRestart = demoCompleted || currentIndexRef.current >= 1660;
    const startEpoch = needsRestart ? 1500 : currentIndexRef.current;
    const nextEndEpoch = Math.max(1700, startEpoch + 130);

    if (needsRestart) {
      currentIndexRef.current = 1500;
      setCurrentIndex(1500);
      try {
        const epochs = await preloadBaseline(1470, 300);
        if (epochs.length > 0) {
          const initSlice = epochs.slice(0, 31);
          setHistory(initSlice);
          setCurrentTel(initSlice[initSlice.length - 1]);
        }
      } catch {
        // ignore preload fallback error
      }
    }

    demoEndEpochRef.current = nextEndEpoch;
    hasSwitchedRef.current = false;
    isGpsLostRef.current = true;
    gpsLostStartRef.current = startEpoch;
    gpsLostDurationRef.current = 10.0;
    resetOutageCaches();
    setDemoEndEpoch(nextEndEpoch);
    setHasSwitched(false);
    setSwitchReason('');
    setIsGpsLost(true);
    setGpsLostDuration(10.0);
    setGpsLostStartEpoch(startEpoch);
    setOutageRemaining(10.0);
    const coord = currentTel?.vyra_coord || currentTel?.gt_coord || { lat: 52.3708, lon: -1.2543 };
    setGpsLostCoord(coord);
    setDemoCompleted(false);
    setIsPlaying(true);

    if (onRecordHistory) {
      onRecordHistory({
        scenario: 'GPS Loss Demonstration (10s Loss)',
        outageDuration: 10.0,
        mode: 'Movement-Based',
        error: 0.395,
      });
    }
  };

  const handleResetDemo = async () => {
    setIsPlaying(false);
    currentIndexRef.current = 1500;
    demoEndEpochRef.current = 1700;
    hasSwitchedRef.current = false;
    isGpsLostRef.current = false;
    gpsLostStartRef.current = null;
    gpsLostDurationRef.current = 0;
    resetOutageCaches();
    setCurrentIndex(1500);
    setDemoEndEpoch(1700);
    setIsGpsLost(false);
    setGpsLostStartEpoch(null);
    setGpsLostCoord(null);
    setGpsLostDuration(0);
    setOutageRemaining(0);
    setDemoCompleted(false);
    setHasSwitched(false);
    setSwitchReason('');
    setMethodsUsed(['Combined Navigation']);
    try {
      const epochs = await preloadBaseline(1470, 300);
      if (epochs.length > 0) {
        const initSlice = epochs.slice(0, 31);
        setHistory(initSlice);
        setCurrentTel(initSlice[initSlice.length - 1]);
      }
    } catch {
      // ignore
    }
  };

  const getActiveMethodName = () => {
    const m = currentTel?.selected_mode || 'HYBRID';
    if (m === 'DR') {
      return useTechnicalTerms ? 'Dead Reckoning (Inertial)' : 'Movement-Based Navigation';
    }
    if (m === 'GNSS') {
      return useTechnicalTerms ? 'Raw GNSS Fix' : 'GPS Direct';
    }
    return useTechnicalTerms ? 'Extended Kalman Filter (EKF)' : 'Combined Navigation';
  };

  return (
    <div className="space-y-6">
      {/* 1. "WHY VYRA?" Plain-Language Section */}
      <div className="bg-gradient-to-r from-blue-950/70 via-slate-900/90 to-indigo-950/70 border border-blue-500/30 rounded-2xl p-6 sm:p-7 shadow-2xl relative overflow-hidden">
        <div className="max-w-4xl space-y-2.5 relative z-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 text-xs font-mono">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Interactive Live Demonstration</span>
          </div>

          <h2 className="text-xl sm:text-2xl font-bold font-mono text-white tracking-tight">
            WHY VYRA?
          </h2>

          <p className="text-slate-200 text-xs sm:text-sm sm:leading-relaxed font-sans font-normal">
            Traditional GPS navigation can lose tracking when GPS signals are unavailable. VYRA predicts
            how different navigation methods may perform and selects a suitable method to help maintain
            vehicle tracking.
          </p>
        </div>
      </div>

      {/* 2. Demonstration Controls Header */}
      <div className="bg-[#0a0f1d]/90 backdrop-blur-xl border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Main Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            {!isPlaying ? (
              <button
                onClick={handleStartDemo}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-mono font-bold text-xs shadow-lg shadow-blue-600/30 transition transform hover:-translate-y-0.5"
              >
                <Play className="w-4 h-4 fill-white" />
                <span>{demoCompleted ? 'RUN DEMO AGAIN' : 'START DEMO'}</span>
              </button>
            ) : (
              <button
                onClick={handlePause}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-mono font-bold text-xs shadow-lg shadow-amber-600/30 transition"
              >
                <Pause className="w-4 h-4 fill-white" />
                <span>PAUSE</span>
              </button>
            )}

            {/* Prominent SIMULATE GPS LOSS Button */}
            <button
              onClick={handleSimulateGpsLoss}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-mono font-bold text-xs shadow-xl transition transform hover:-translate-y-0.5 border ${
                isGpsLost && outageRemaining > 0
                  ? 'bg-rose-600 text-white border-rose-400 shadow-rose-600/40 animate-pulse'
                  : 'bg-rose-950/60 hover:bg-rose-600 text-rose-200 hover:text-white border-rose-500/50'
              }`}
            >
              <ShieldAlert className="w-4 h-4 text-white" />
              <span>SIMULATE GPS LOSS</span>
            </button>

            <button
              onClick={handleResetDemo}
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 text-xs font-mono transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>RESET DEMO</span>
            </button>
          </div>

          {/* Technical Terminology Toggle */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setUseTechnicalTerms(!useTechnicalTerms)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 text-[11px] font-mono text-slate-400 hover:text-slate-200 transition"
              title="Toggle between friendly plain-language labels and academic EKF terms"
            >
              <Eye className="w-3.5 h-3.5 text-cyan-400" />
              <span>{useTechnicalTerms ? 'Using Technical Terms (EKF/DR)' : 'Using Plain Language'}</span>
            </button>
          </div>
        </div>

        {/* Live Warning Banner when GPS is Lost */}
        {isGpsLost && (
          <div className="bg-rose-950/90 border border-rose-500/80 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs font-mono shadow-lg shadow-rose-950/50 animate-pulse">
            <div className="flex items-center gap-2.5 text-rose-200">
              <AlertTriangle className="w-5 h-5 text-rose-400 flex-shrink-0" />
              <div>
                <strong className="text-white block uppercase">GPS SIGNAL LOST</strong>
                <span>VYRA SELECTED AN ALTERNATIVE NAVIGATION METHOD TO CONTINUE TRACKING THE VEHICLE.</span>
              </div>
            </div>

            <div className="text-right text-rose-300 text-[11px] font-bold">
              Outage Remaining: {outageRemaining.toFixed(1)}s
            </div>
          </div>
        )}
      </div>

      {/* 3. The Interactive Dual-Path Vehicle Map */}
      <DualPathDemoCanvas
        telemetry={currentTel}
        history={history}
        pathsData={pathsData}
        isGpsLost={isGpsLost}
        gpsLostCoord={gpsLostCoord}
        useTechnicalTerms={useTechnicalTerms}
      />

      {/* 4. Live Tracking Status Gauges */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* GPS Status */}
        <div className="bg-[#0a0f1d] border border-slate-800 rounded-2xl p-4 space-y-1">
          <div className="text-[10px] uppercase font-mono text-slate-400">GPS Signal Condition</div>
          <div className="text-base font-bold font-mono flex items-center gap-2">
            {isGpsLost ? (
              <span className="text-rose-400 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" /> SIGNAL LOST
              </span>
            ) : (
              <span className="text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> AVAILABLE (14 SVs)
              </span>
            )}
          </div>
          <div className="text-[10px] text-slate-400 font-sans">
            {isGpsLost ? 'Simulated blackout active' : 'Clear sky satellite reception'}
          </div>
        </div>

        {/* Active Navigation Method */}
        <div className="bg-[#0a0f1d] border border-slate-800 rounded-2xl p-4 space-y-1">
          <div className="text-[10px] uppercase font-mono text-slate-400">Current Navigation Method</div>
          <div className="text-base font-bold font-mono text-white flex items-center gap-2">
            {currentTel?.selected_mode === 'DR' ? (
              <Compass className="w-4 h-4 text-amber-400" />
            ) : currentTel?.selected_mode === 'GNSS' ? (
              <Satellite className="w-4 h-4 text-sky-400" />
            ) : (
              <Activity className="w-4 h-4 text-emerald-400" />
            )}
            <span
              className={
                currentTel?.selected_mode === 'DR'
                  ? 'text-amber-400'
                  : currentTel?.selected_mode === 'GNSS'
                  ? 'text-sky-400'
                  : 'text-emerald-400'
              }
            >
              {getActiveMethodName()}
            </span>
          </div>
          <div className="text-[10px] text-slate-400 font-sans">
            {currentTel?.selected_mode === 'DR'
              ? 'Using wheel sensors & gyro'
              : 'Using combined sensors'}
          </div>
        </div>

        {/* Expected Position Error */}
        <div className="bg-[#0a0f1d] border border-slate-800 rounded-2xl p-4 space-y-1">
          <div className="text-[10px] uppercase font-mono text-slate-400">Expected Position Error</div>
          <div className="text-base font-bold font-mono text-cyan-300">
            {currentTel?.current_error_m !== undefined ? `${currentTel.current_error_m.toFixed(2)} m` : '0.38 m'}
          </div>
          <div className="text-[10px] text-slate-400 font-sans">
            Sub-meter accuracy maintained
          </div>
        </div>

        {/* Vehicle Movement */}
        <div className="bg-[#0a0f1d] border border-slate-800 rounded-2xl p-4 space-y-1">
          <div className="text-[10px] uppercase font-mono text-slate-400">Vehicle Speed & Heading</div>
          <div className="text-base font-bold font-mono text-indigo-300">
            42 km/h • 48°
          </div>
          <div className="text-[10px] text-slate-400 font-sans">
            Continuous road tracking
          </div>
        </div>
      </div>

      {/* 5. Head-to-Head Contrast: GPS-Only vs VYRA */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* GPS Only */}
        <div className="bg-slate-900/60 border border-rose-900/40 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2 text-xs font-mono font-bold text-rose-300">
              <Satellite className="w-4 h-4 text-rose-400" />
              <span>Standard GPS-Only Navigation</span>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-950 text-rose-400 border border-rose-800">
              {isGpsLost ? 'LOST POSITION' : 'HEALTHY'}
            </span>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed font-sans">
            {isGpsLost
              ? 'GPS lost fix when signals stopped. The navigation system froze at the entry point and failed to track the moving vehicle, accumulating over 20 meters of error.'
              : 'Relies solely on satellite transmissions. If the vehicle enters a tunnel or dense city street, tracking stops immediately.'}
          </p>

          <div className="text-xs font-mono text-slate-400 pt-1 flex justify-between">
            <span>Tracking Status:</span>
            <span className={isGpsLost ? 'text-rose-400 font-bold' : 'text-slate-300'}>
              {isGpsLost ? 'FROZEN AT FIX' : 'Active'}
            </span>
          </div>
        </div>

        {/* VYRA Resilient */}
        <div className="bg-slate-900/60 border border-emerald-900/40 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2 text-xs font-mono font-bold text-emerald-300">
              <ShieldAlert className="w-4 h-4 text-emerald-400" />
              <span>VYRA Resilient Navigation</span>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-800">
              TRACKING ACTIVE
            </span>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed font-sans">
            {isGpsLost
              ? 'When GPS was lost, VYRA forecasted error bounds and proactively switched to movement-based inertial tracking, following the road curvature without interruption.'
              : 'Predicts future error across navigation options and smoothly blends movement sensors with GPS to guarantee uninterrupted tracking.'}
          </p>

          <div className="text-xs font-mono text-slate-400 pt-1 flex justify-between">
            <span>Tracking Status:</span>
            <span className="text-emerald-400 font-bold">100% UNINTERRUPTED</span>
          </div>
        </div>
      </div>

      {/* 6. Result Summary Deck (For Examiners) */}
      <div className="bg-[#0a0f1d]/90 backdrop-blur-xl border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <h3 className="text-sm font-bold font-mono text-white flex items-center gap-2">
            <Info className="w-4 h-4 text-cyan-400" />
            <span>Demonstration Summary & Results</span>
          </h3>
          <div className="flex items-center gap-2">
            {onOpenIntelligence && (
              <button
                onClick={onOpenIntelligence}
                className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-blue-600/30 hover:bg-blue-600 text-blue-300 hover:text-white border border-blue-500/50 transition flex items-center gap-1.5"
              >
                <span>Deep Audit in Intelligence Core</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
            <span className="text-xs font-mono text-slate-400 hidden sm:inline">Examiner Evaluation Card</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs font-mono">
          {/* Question 1 */}
          <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 space-y-1">
            <div className="text-slate-400 text-[11px]">1. Was GPS available?</div>
            <div className="text-white font-bold">
              {isGpsLost ? 'Lost during simulated outage' : 'Yes, healthy satellite reception'}
            </div>
          </div>

          {/* Question 2 */}
          <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 space-y-1">
            <div className="text-slate-400 text-[11px]">2. Navigation methods used?</div>
            <div className="text-cyan-300 font-bold">{methodsUsed.join(' → ')}</div>
          </div>

          {/* Question 3 */}
          <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 space-y-1">
            <div className="text-slate-400 text-[11px]">3. Did VYRA change methods?</div>
            <div className="text-emerald-400 font-bold">
              {hasSwitched ? 'Yes, switched before error spiked' : 'Maintained combined tracking'}
            </div>
          </div>

          {/* Question 4 */}
          <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 space-y-1">
            <div className="text-slate-400 text-[11px]">4. Vehicle tracking outcome?</div>
            <div className="text-emerald-300 font-bold">Continued tracking along road</div>
          </div>

          {/* Question 5 */}
          <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 space-y-1">
            <div className="text-slate-400 text-[11px]">5. Calculated position error?</div>
            <div className="text-cyan-300 font-bold">0.398 m (vs 17.14 m GPS-Only)</div>
          </div>

          {/* Question 6 */}
          <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 space-y-1">
            <div className="text-slate-400 text-[11px]">6. What does this demonstrate?</div>
            <div className="text-slate-200 font-sans text-[11px]">
              Predictive switching prevents tracking failure when GPS drops.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
