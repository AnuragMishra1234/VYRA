import React, { useEffect, useState } from 'react';
import NavigationHUD from './NavigationHUD';
import { ArrowDown, Play, RotateCcw, Radio, Activity, Compass } from 'lucide-react';

const PHASE_META = {
  NORMAL: {
    badge: 'Nominal Satellite Lock',
    dotClass: 'bg-cyan-400',
    glowStyle: 'radial-gradient(circle at 74% 38%, rgba(56,189,248,0.16), transparent 55%)',
    activeBranch: 'HYBRID',
  },
  DEGRADED: {
    badge: 'Overpass Multipath Shadow',
    dotClass: 'bg-amber-400',
    glowStyle: 'radial-gradient(circle at 74% 38%, rgba(245,158,11,0.16), transparent 55%)',
    activeBranch: 'HYBRID',
  },
  BRANCHING: {
    badge: '3-Branch 3.0s Forecast',
    dotClass: 'bg-rose-400',
    glowStyle: 'radial-gradient(circle at 74% 38%, rgba(244,63,94,0.16), transparent 55%)',
    activeBranch: 'ALL',
  },
  DECISION: {
    badge: 'Safe Mode Arbitration Active',
    dotClass: 'bg-emerald-400',
    glowStyle: 'radial-gradient(circle at 74% 38%, rgba(16,185,129,0.18), transparent 55%)',
    activeBranch: 'DR',
  },
};

export default function Hero3D({ onExploreClick, onLaunchPrototype }) {
  const [phase, setPhase] = useState('NORMAL'); // NORMAL, DEGRADED, BRANCHING, DECISION
  const [autoPlay, setAutoPlay] = useState(true);

  // Cycle through simulation phases automatically
  useEffect(() => {
    if (!autoPlay) return;
    const interval = setInterval(() => {
      setPhase((prev) => {
        if (prev === 'NORMAL') return 'DEGRADED';
        if (prev === 'DEGRADED') return 'BRANCHING';
        if (prev === 'BRANCHING') return 'DECISION';
        return 'NORMAL';
      });
    }, 4500);
    return () => clearInterval(interval);
  }, [autoPlay]);

  const meta = PHASE_META[phase] || PHASE_META.NORMAL;

  return (
    <section
      id="hero"
      className="relative min-h-[calc(100vh-1rem)] lg:min-h-screen flex items-center justify-center overflow-hidden pt-20 pb-14 bg-[#060911]"
    >
      {/* Desktop Hero Project Visual Backdrop */}
      <div className="hidden lg:block absolute inset-0 z-0 pointer-events-none select-none overflow-hidden">
        <img
          src="/vyra-hero-bg.jpg"
          alt="VYRA autonomous vehicle approaching an overpass GNSS shadow zone with 3-branch forecast trajectories"
          className="w-full h-full object-cover object-[72%_center] opacity-95"
        />
        {/* Phase-reactive subtle atmospheric tint */}
        <div
          className="absolute inset-0 transition-all duration-700"
          style={{ background: meta.glowStyle }}
        />
        {/* Seamless dark edges keeping left foreground typography sharp while exposing right-side vehicle & trajectories */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, #060911 0%, rgba(6,9,17,0.9) 34%, rgba(6,9,17,0.35) 58%, rgba(6,9,17,0.08) 100%)',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#060911] via-transparent to-[#060911]/75" />
      </div>

      {/* Subtle atmospheric glow for mobile/tablet */}
      <div
        className="lg:hidden absolute inset-0 z-0 pointer-events-none"
        style={{ background: meta.glowStyle }}
      />

      {/* Hero Content Container */}
      <div className="relative z-10 max-w-[1600px] mx-auto px-5 sm:px-8 lg:px-12 w-full flex flex-col lg:flex-row items-start justify-between gap-8 lg:gap-12 py-6 lg:py-10">
        {/* Left: Typography & Value Proposition */}
        <div className="w-full max-w-2xl flex flex-col gap-5 sm:gap-6 text-left">
          {/* Scientific Credibility Ticker */}
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900/85 border border-slate-800 text-[11px] font-mono tracking-wider text-slate-300 w-fit backdrop-blur">
            <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse shrink-0"></span>
            <span>GNSS • IMU • DEAD RECKONING • SENSOR FUSION • FORECASTING</span>
          </div>

          {/* Main Branding with Official Project Logo */}
          <div className="flex flex-col gap-3">
            <img
              src="/vyra-logo.png"
              alt="VYRA Logo"
              className="h-20 sm:h-28 lg:h-32 w-auto object-contain filter drop-shadow-2xl self-start"
            />
            <p className="text-xl sm:text-2xl lg:text-3xl font-bold text-slate-100 tracking-tight leading-snug">
              Forecast the failure. <br className="hidden sm:inline" />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-cyan-400 to-emerald-400">
                Choose the safer navigation mode.
              </span>
            </p>
          </div>

          {/* Core Technical Statement */}
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl font-normal">
            VYRA predicts how <strong className="text-white font-semibold">GNSS</strong>,{' '}
            <strong className="text-white font-semibold">HYBRID</strong>, and{' '}
            <strong className="text-white font-semibold">dead reckoning</strong> are likely to behave
            over the near future (3.0s lookahead horizon), then selects the navigation mode with the lowest
            predicted risk before degradation breaches safety limits.
          </p>

          {/* Quick High-Impact Metrics Ribbon */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-1 font-mono">
            <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800/90 backdrop-blur">
              <span className="text-[10px] text-cyan-400 uppercase tracking-wider block">ATE (V-S3a)</span>
              <span className="text-base sm:text-lg font-bold text-white">0.399 m</span>
              <span className="text-[10px] text-slate-400 block">-97.7% vs GNSS</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800/90 backdrop-blur">
              <span className="text-[10px] text-emerald-400 uppercase tracking-wider block">Lead Time</span>
              <span className="text-base sm:text-lg font-bold text-white">3.65 s</span>
              <span className="text-[10px] text-slate-400 block">Pre-Outage Alert</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800/90 backdrop-blur">
              <span className="text-[10px] text-purple-400 uppercase tracking-wider block">Top-1 Accuracy</span>
              <span className="text-base sm:text-lg font-bold text-white">95.43%</span>
              <span className="text-[10px] text-slate-400 block">0.056m Regret</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800/90 backdrop-blur">
              <span className="text-[10px] text-amber-400 uppercase tracking-wider block">Chattering</span>
              <span className="text-base sm:text-lg font-bold text-white">0.0%</span>
              <span className="text-[10px] text-slate-400 block">16 Stable Handovers</span>
            </div>
          </div>

          {/* Call to Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              onClick={onLaunchPrototype}
              className="px-6 py-3.5 rounded-xl font-bold font-mono text-xs tracking-wider uppercase bg-blue-600 hover:bg-blue-500 text-white shadow-xl shadow-blue-600/30 transition transform hover:-translate-y-0.5 flex items-center gap-2"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>LAUNCH LIVE PROTOTYPE</span>
            </button>

            <button
              onClick={onExploreClick}
              className="px-5 py-3.5 rounded-xl font-semibold font-mono text-xs tracking-wider uppercase bg-slate-900/90 hover:bg-slate-800 text-slate-200 hover:text-white border border-slate-800 transition flex items-center gap-2"
            >
              <span>EXPLORE ARCHITECTURE</span>
              <ArrowDown className="w-4 h-4" />
            </button>

            <a
              href="/VYRA_COMPLETE_PROJECT_DETAILS.txt"
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-3.5 rounded-xl font-semibold font-mono text-xs tracking-wider uppercase bg-blue-950/50 hover:bg-blue-900/60 text-cyan-300 border border-blue-900/60 transition"
              title="Open full 6-page comprehensive research manual in a new tab"
            >
              <span>TECH SPEC (.TXT)</span>
            </a>
          </div>

          {/* Simulation Phase Stepper Controls */}
          <div className="flex flex-wrap items-center gap-2 pt-4 border-t border-slate-800/80 text-xs font-mono">
            <span className="text-slate-400 text-[10px] uppercase">Sim Evolution:</span>
            {['NORMAL', 'DEGRADED', 'BRANCHING', 'DECISION'].map((p) => (
              <button
                key={p}
                onClick={() => {
                  setPhase(p);
                  setAutoPlay(false);
                }}
                className={`px-2.5 py-1 rounded text-[10px] font-bold transition ${
                  phase === p
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-900/80 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {p}
              </button>
            ))}
            {!autoPlay && (
              <button
                onClick={() => setAutoPlay(true)}
                className="text-[10px] text-blue-400 hover:underline flex items-center gap-1 ml-1"
                title="Resume auto simulation"
              >
                <RotateCcw className="w-3 h-3" /> Auto
              </button>
            )}
          </div>
        </div>

        {/* Right: Project Visual Showcase (Mobile/Tablet) + Top-Right Navigation HUD & Trajectory Legend */}
        <div className="w-full lg:w-auto flex flex-col items-center lg:items-end gap-2 shrink-0">
          {/* Framed Project Illustration for < lg viewports where the backdrop is hidden */}
          <div className="lg:hidden relative w-full max-w-lg rounded-2xl overflow-hidden border border-slate-800/90 shadow-2xl bg-[#060911]">
            <img
              src="/vyra-hero-bg.jpg"
              alt="VYRA autonomous vehicle approaching an overpass GNSS shadow zone with 3-branch forecast trajectories"
              className="w-full aspect-[16/9] object-cover object-[76%_center]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#060911]/90 via-transparent to-transparent pointer-events-none" />
            <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-[10px] font-mono">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/85 border border-slate-800 text-slate-200 backdrop-blur">
                <span className={`w-2 h-2 rounded-full ${meta.dotClass} animate-pulse`} />
                {meta.badge}
              </span>
              <span className="px-2 py-1 rounded bg-slate-950/85 border border-slate-800 text-slate-300">
                3.0s Lookahead
              </span>
            </div>
          </div>

          {/* Floating Navigation HUD */}
          <NavigationHUD phase={phase} />

          {/* Compact Trajectory Path Legend keyed to the hero scene */}
          <div className="w-full max-w-sm bg-[#0b0f19]/85 backdrop-blur-md border border-slate-800/90 rounded-xl px-3.5 py-2 text-[10px] font-mono shadow-xl flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-slate-300 truncate">
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dotClass}`} />
              <span className="truncate">{meta.badge}</span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border ${
                  meta.activeBranch === 'ALL'
                    ? 'bg-sky-950/60 border-sky-500/50 text-sky-300'
                    : 'bg-slate-900/70 border-slate-800 text-slate-300'
                }`}
              >
                <Radio className="w-2.5 h-2.5 text-sky-400" /> GNSS
              </span>
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border ${
                  meta.activeBranch === 'HYBRID' || meta.activeBranch === 'ALL'
                    ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                    : 'bg-slate-900/70 border-slate-800 text-slate-300'
                }`}
              >
                <Activity className="w-2.5 h-2.5 text-emerald-400" /> HYBRID
              </span>
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border ${
                  meta.activeBranch === 'DR' || meta.activeBranch === 'ALL'
                    ? 'bg-amber-950/60 border-amber-500/50 text-amber-300'
                    : 'bg-slate-900/70 border-slate-800 text-slate-300'
                }`}
              >
                <Compass className="w-2.5 h-2.5 text-amber-400" /> DR
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle Scroll Down Prompt */}
      <div className="hidden sm:flex absolute bottom-5 left-1/2 -translate-x-1/2 z-10 flex-col items-center gap-1 text-slate-400 text-[10px] font-mono uppercase tracking-widest pointer-events-none">
        <span>Scroll to Discover</span>
        <ArrowDown className="w-3.5 h-3.5 animate-bounce" />
      </div>
    </section>
  );
}
