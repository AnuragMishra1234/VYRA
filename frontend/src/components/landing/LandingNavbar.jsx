import React, { useState, useEffect } from 'react';
import {
  Compass,
  LayoutDashboard,
  ChevronRight,
  FileText,
  Smartphone,
  Menu,
  X,
  Table,
} from 'lucide-react';

export default function LandingNavbar({ activeView, onViewChange, onOpenResearchModal }) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 40);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const navLinks = [
    { label: 'Overview', href: '#hero' },
    { label: 'The Problem', href: '#problem' },
    { label: '3 Paths', href: '#branches' },
    { label: 'Mechanism', href: '#mechanism' },
    { label: 'Simulator', href: '#simulator' },
    { label: 'Results', href: '#results' },
    { label: 'Stack', href: '#stack' },
    { label: 'FAQ', href: '#faq' },
  ];

  const handleAnchorClick = (e, href) => {
    e.preventDefault();
    setMobileMenuOpen(false);
    const id = href.replace('#', '');
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <nav
      className={`fixed top-0 left-0 right-0 z-40 transition-all duration-300 ${
        scrolled || activeView === 'prototype' || mobileMenuOpen
          ? 'bg-[#060911]/95 backdrop-blur-md border-b border-slate-800/80 shadow-2xl py-2.5'
          : 'bg-[#060911]/60 backdrop-blur-sm border-b border-white/5 py-3'
      }`}
    >
      <div className="max-w-[1600px] mx-auto px-3 sm:px-6 flex items-center justify-between gap-2">
        {/* Brand Logo */}
        <button
          onClick={() => {
            setMobileMenuOpen(false);
            onViewChange('landing');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="flex items-center gap-2 text-left group shrink-0"
        >
          <img
            src="/vyra-logo.png"
            alt="VYRA Logo"
            className="h-8 sm:h-9 w-auto object-contain filter drop-shadow group-hover:scale-105 transition shrink-0"
          />
          <div className="whitespace-nowrap">
            <div className="flex items-center gap-1.5">
              <span className="text-sm sm:text-base font-bold tracking-tight text-white group-hover:text-cyan-400 transition font-mono">
                VYRA
              </span>
              <span className="hidden min-[400px]:inline-block text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-blue-950/80 border border-blue-800/80 text-blue-400">
                Adaptive
              </span>
            </div>
            <span className="hidden 2xl:block text-[10px] text-slate-400 tracking-wider uppercase font-mono">
              GNSS / DR Resilience
            </span>
          </div>
        </button>

        {/* Center Links (Desktop xl+) */}
        {activeView === 'landing' && (
          <div className="hidden xl:flex items-center gap-2 2xl:gap-3.5 text-xs font-medium shrink-0">
            {navLinks.map((link) => (
              <a
                key={link.label}
                href={link.href}
                onClick={(e) => handleAnchorClick(e, link.href)}
                className="whitespace-nowrap px-1 py-1 rounded text-slate-300 hover:text-cyan-400 transition tracking-wide"
              >
                {link.label}
              </a>
            ))}
          </div>
        )}

        {/* Action Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <a
            href="/VYRA_COMPLETE_PROJECT_DETAILS.txt"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden 2xl:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-mono text-cyan-300 hover:text-white bg-blue-950/40 hover:bg-blue-900/40 border border-blue-900/60 transition whitespace-nowrap shrink-0"
            title="Read 6-Page Technical Reference (.txt)"
          >
            <FileText className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>Tech Spec</span>
          </a>

          <button
            onClick={onOpenResearchModal}
            className="hidden xl:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-slate-900/80 hover:bg-slate-800 border border-slate-800 transition whitespace-nowrap shrink-0"
          >
            <span>Research Tables</span>
          </button>

          <button
            onClick={() => onViewChange('live-navigation')}
            className="hidden md:inline-flex items-center gap-1.5 h-9 px-2.5 2xl:px-3 rounded-lg text-xs font-bold font-mono bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white shadow-lg shadow-emerald-600/25 transition border border-emerald-400/40 whitespace-nowrap shrink-0"
            title="Open Live Navigation Demonstration Suite"
          >
            <Compass className="w-3.5 h-3.5 text-white shrink-0" />
            <span>LIVE NAVIGATION</span>
          </button>

          <button
            onClick={() => onViewChange('try-live')}
            className="hidden sm:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-bold font-mono bg-cyan-950/80 hover:bg-cyan-900 text-cyan-200 shadow-lg shadow-cyan-950/40 transition border border-cyan-500/50 whitespace-nowrap shrink-0"
            title="Connect your Android smartphone as a live sensor device"
          >
            <Smartphone className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>TRY-LIVE</span>
          </button>

          {activeView === 'landing' ? (
            <button
              onClick={() => onViewChange('prototype')}
              className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-bold font-mono bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/30 transition whitespace-nowrap shrink-0"
            >
              <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
              <span>LIVE PROTOTYPE</span>
              <ChevronRight className="w-3.5 h-3.5 text-blue-200 hidden 2xl:inline shrink-0" />
            </button>
          ) : (
            <button
              onClick={() => onViewChange('landing')}
              className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-bold font-mono bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition whitespace-nowrap shrink-0"
            >
              <Compass className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span>OVERVIEW PAGE</span>
            </button>
          )}

          {/* Responsive Menu Toggle (< 2xl) */}
          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="2xl:hidden inline-flex items-center justify-center h-9 w-9 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-200 transition shrink-0"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile & Tablet Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="2xl:hidden border-t border-slate-800/80 bg-[#060911]/98 backdrop-blur-xl px-4 sm:px-6 py-4 space-y-4 max-h-[calc(100vh-4rem)] overflow-y-auto">
          {activeView === 'landing' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {navLinks.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  onClick={(e) => handleAnchorClick(e, link.href)}
                  className="px-3 py-2.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-slate-200 hover:text-cyan-300 transition text-center whitespace-nowrap"
                >
                  {link.label}
                </a>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-800/80">
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                onViewChange('live-navigation');
              }}
              className="flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-xs font-bold font-mono bg-gradient-to-r from-emerald-600 to-teal-500 text-white border border-emerald-400/40"
            >
              <Compass className="w-4 h-4" />
              <span>LIVE NAVIGATION</span>
            </button>

            <button
              onClick={() => {
                setMobileMenuOpen(false);
                onViewChange('try-live');
              }}
              className="flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-xs font-bold font-mono bg-cyan-950/80 text-cyan-200 border border-cyan-500/50"
            >
              <Smartphone className="w-4 h-4 text-cyan-400" />
              <span>TRY-LIVE (PHONE)</span>
            </button>

            <button
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenResearchModal();
              }}
              className="flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-xs font-mono text-slate-200 bg-slate-900 border border-slate-800"
            >
              <Table className="w-4 h-4 text-blue-400" />
              <span>Research Tables</span>
            </button>

            <a
              href="/VYRA_COMPLETE_PROJECT_DETAILS.txt"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-xs font-mono text-cyan-300 bg-blue-950/50 border border-blue-900/60"
            >
              <FileText className="w-4 h-4 text-cyan-400" />
              <span>Tech Spec (.txt)</span>
            </a>
          </div>
        </div>
      )}
    </nav>
  );
}
