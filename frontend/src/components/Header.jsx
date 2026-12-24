import React from 'react';
import { Activity, ShieldAlert, Satellite, Compass, BookOpen, Wifi, WifiOff, ArrowLeft, Smartphone } from 'lucide-react';

export default function Header({
  telemetry,
  isConnected,
  onOpenResearchModal,
  onBackToLanding,
  onLaunchLiveNavigation,
  onLaunchTryLive,
}) {
  const scenario = telemetry?.scenario || 'NORMAL';
  const selectedMode = telemetry?.selected_mode || 'HYBRID';
  const isOutage = telemetry?.is_outage || false;

  const getScenarioBadge = () => {
    switch (scenario) {
      case 'OUTAGE':
        return (
          <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-semibold bg-red-950/80 border border-red-500/80 text-red-300 animate-pulse shadow-sm shadow-red-950 whitespace-nowrap shrink-0">
            <span className="w-2 h-2 rounded-full bg-red-400 shrink-0"></span>
            OUTAGE (SIMULATED)
          </span>
        );
      case 'DEGRADED':
        return (
          <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-semibold bg-amber-950/80 border border-amber-500/80 text-amber-300 whitespace-nowrap shrink-0">
            <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0"></span>
            DEGRADED GNSS
          </span>
        );
      case 'RECOVERY':
        return (
          <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-semibold bg-purple-950/80 border border-purple-500/80 text-purple-300 whitespace-nowrap shrink-0">
            <span className="w-2 h-2 rounded-full bg-purple-400 shrink-0"></span>
            RECOVERY FILTERING
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-semibold bg-emerald-950/80 border border-emerald-500/80 text-emerald-300 whitespace-nowrap shrink-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"></span>
            NORMAL REGIME
          </span>
        );
    }
  };

  const getModeBadge = () => {
    switch (selectedMode) {
      case 'DR':
        return (
          <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-bold bg-amber-500/15 text-amber-300 border border-amber-500/40 whitespace-nowrap shrink-0">
            <Compass className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            MODE: PURE DR
          </span>
        );
      case 'GNSS':
        return (
          <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-bold bg-sky-500/15 text-sky-300 border border-sky-500/40 whitespace-nowrap shrink-0">
            <Satellite className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            MODE: GNSS-DIRECT
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 whitespace-nowrap shrink-0">
            <Activity className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            MODE: HYBRID (EKF)
          </span>
        );
    }
  };

  return (
    <header className="bg-[#080d1a]/90 backdrop-blur-xl border-b border-slate-800/80 px-4 sm:px-8 py-3 sticky top-0 z-30 shadow-2xl transition">
      <div className="max-w-[1720px] mx-auto flex flex-wrap items-center justify-between gap-3">
        {/* Left: Back button + Official Logo + Project Title */}
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          {onBackToLanding && (
            <button
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-mono text-slate-300 hover:text-white bg-slate-900/80 hover:bg-slate-800 border border-slate-800 transition whitespace-nowrap shrink-0"
              title="Return to 3D Overview"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span className="hidden sm:inline">3D Overview</span>
            </button>
          )}

          <div className="flex items-center gap-2.5 min-w-0">
            {/* Official Project Logo */}
            <img
              src="/vyra-logo.png"
              alt="VYRA Logo"
              className="h-8 sm:h-9 w-auto object-contain filter drop-shadow hover:scale-105 transition shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-bold text-white tracking-tight font-mono whitespace-nowrap">
                  VYRA RESEARCH REPLAY
                </h1>
                <span className="hidden xs:inline-block text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-blue-950/80 text-blue-400 border border-blue-800/60 whitespace-nowrap shrink-0">
                  Split V-S3a
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden xl:block truncate">
                Forecast-Driven Adaptive Navigation-Mode Selection for Resilient GNSS/Dead-Reckoning Localization
              </p>
            </div>
          </div>
        </div>

        {/* Right: Operational Status Badges + Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {getScenarioBadge()}
          {getModeBadge()}

          <button
            onClick={onOpenResearchModal}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium bg-slate-900/80 hover:bg-slate-800 text-slate-200 border border-slate-800 transition shadow hover:border-slate-700 whitespace-nowrap shrink-0"
            title="Inspect validated publication tables and figures"
          >
            <BookOpen className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            <span className="hidden sm:inline">Research Tables</span>
          </button>

          {onLaunchLiveNavigation && (
            <button
              onClick={onLaunchLiveNavigation}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-mono font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 border border-emerald-400/40 shadow-lg shadow-emerald-600/20 transition whitespace-nowrap shrink-0"
              title="Open Live Navigation Control Center"
            >
              <Compass className="w-3.5 h-3.5 text-white shrink-0" />
              <span className="hidden sm:inline">LIVE NAVIGATION</span>
            </button>
          )}

          {onLaunchTryLive && (
            <button
              onClick={onLaunchTryLive}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-mono font-bold text-cyan-200 bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-500/50 shadow-lg shadow-cyan-950/40 transition whitespace-nowrap shrink-0"
              title="Open Real-Time Mobile Sensor Demonstration"
            >
              <Smartphone className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="hidden sm:inline">TRY-LIVE</span>
            </button>
          )}

          <div className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-[11px] bg-slate-950 border border-slate-800/80 text-slate-400 whitespace-nowrap shrink-0">
            {isConnected ? (
              <>
                <Wifi className="w-3 h-3 text-emerald-400 shrink-0" />
                <span className="text-emerald-400 font-mono">10 Hz LIVE</span>
              </>
            ) : (
              <>
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse shrink-0"></span>
                <span className="text-cyan-400 font-mono">STANDALONE REPLAY</span>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
