# VYRA Stability, Layout & Functionality Audit Report

**Audit Date:** 2026-12-24  
**Scope:** Full-stack inspection, bug-fixing, responsive layout refinement, Three.js 3D repair, and TRY-LIVE end-to-end restoration without altering existing research content, equations, ML models, or visual identity.

---

## 1. Issues Discovered & Root Causes

### A. TRY-LIVE Connectivity & Sensor Pipeline (Critical)
1. **Hardcoded same-origin WebSocket URL (`frontend/src/services/api.js`)**: `createTryLiveWebSocket()` ignored `VITE_API_URL` and `VITE_WS_URL` and always connected to `window.location.host`. On a Vercel deployment, both desktop and mobile attempted to open WebSockets against the Vercel static host instead of the Render FastAPI backend.
2. **Broken QR & Mobile Client URLs (`frontend/src/components/try-live/TryLiveDashboard.jsx`)**: `generateQr()` and `activeMobileUrl` always built `http://${host}:${port}/try-live/mobile?session=${sid}` with a fallback port of `8000` and `http://`. On Vercel HTTPS (`window.location.port === ""`), QR codes pointed to `http://<render-internal-ip>:8000/...`, which was unreachable from a smartphone and lacked a Secure Context (`https://`) for browser geolocation/motion APIs.
3. **Fabricated Client-Side Session Fallback (`frontend/src/services/api.js`)**: When `createTryLiveSession()` failed to reach the backend, it silently fabricated a random client-only session ID (`SES-...`), masking backend unavailability and preventing real phone-to-desktop pairing.
4. **Stale GPS Replay & Missing Outage Detection (`TryLiveMobile.jsx` + `try_live_service.py`)**:
   - The mobile 5 Hz motion ticker resent `latestCoordsRef.current` (the old cached GPS fix) inside every motion packet.
   - `try_live_service.py` updated `session.last_gps_fix_time = now` whenever `payload.gps` was non-null without checking `timestamp_ms`, preventing the 2.5s / 6.0s GPS staleness detector (`UPDATE_DELAYED` / `UNAVAILABLE`) from triggering when GPS updates stopped.
5. **False Zero-Value Dropping & Unverified Motion/Packet Counters (`TryLiveMobile.jsx`)**:
   - `handleDeviceMotion` and `handleDeviceOrientation` used truthy checks (`acc?.x ? ...`), dropping legitimate `0` sensor readings.
   - `recordPacketTransmission()` incremented `packetCount` even when `ws.send()` returned `false` and HTTP POST failed.
   - `startMotionSensors()` marked `motionStatus` as `ACTIVE` immediately upon `'ondevicemotion' in window` even if no motion events actually fired, and did not request `DeviceOrientationEvent.requestPermission()` on iOS.
   - Session ID extraction failed for hash-routed `#try-live/mobile?session=...` URLs.
6. **Backend Session State & Control Gaps (`backend/services/try_live_service.py`)**:
   - `process_telemetry` did not transition a reconnected `"DISCONNECTED"` session back to `"STREAMING"`.
   - `handle_phone_control` did not forward `start`/`pause`/`stop` commands to `session.phone_ws` and did not implement `simulate_gps_outage`.
   - `_staleness_loop` did not broadcast the transition from `UPDATE_DELAYED` to `UNAVAILABLE`.
   - `get_local_lan_ips()` did not deprioritize VirtualBox/Docker virtual bridge subnets (`192.168.56.*`, `172.17.*`) or filter `169.254.*` link-local addresses.

### B. Navigation Bar & Mobile Drawer Defects
1. **`LandingNavbar.jsx`**: Contained 14 items inside `max-w-7xl` without `whitespace-nowrap` or `shrink-0`, causing multi-line text wrapping (`The Problem`, `3 Paths`, `Tech Spec`, `Research Tables`, `LIVE NAVIGATION`, `TRY-LIVE`, `LIVE PROTOTYPE`), inconsistent button heights (`46px`–`50px`), brand/link collisions on desktop (`1280px`–`1536px`), right-edge clipping on mobile (`390px`), and had no mobile navigation menu.
2. **`Header.jsx` (Prototype)**: Status badges and header buttons wrapped onto 2–3 lines on smaller viewports (`390x844`).
3. **`LiveNavigationPage.jsx`**: Sub-tab bar clipped `"Report Generator"` off-screen at `1440x900`, header badges wrapped on mobile, and the mobile drawer omitted the `TRY-LIVE` button.
4. **Anchor Scroll Offsets (`index.css`)**: Missing `scroll-padding-top`, causing sticky header overlap when jumping to `#section` anchors.

### C. Layout, Proportions, Overflow & Component Overlap
1. **Restricted Content Widths & Small Typography**: Landing sections used `max-w-6xl`/`max-w-5xl` (1152px/1024px) leaving large empty gutters on `1536x864` and `1920x1080` displays, with small `text-xs` body copy.
2. **Mobile Horizontal Overflow (`PrototypeView` at `390x844`)**: `scrollWidth` reached `529px` due to non-wrapping speed pills in `TransportBar.jsx` and non-wrapping workspace tabs in `PrototypeView.jsx`.
3. **Map & Canvas Overlay Collisions**:
   - `MapView.jsx`: Top-left `Map Style / Trajectory Layers` panel overlapped the top-right `Tracking Vehicle` button at `390x844`.
   - `DualPathDemoCanvas.jsx` & `TrajectoryMapCanvas.jsx`: Top-right `Navigation Mode` legend overlapped top-left `GPS AVAILABLE` pill at `390x844`, and window resize cleared canvases without redrawing.
4. **Grid Misalignment (`FaultInjectionLabPanel.jsx` & `ExperimentHistoryTab.jsx`)**: 4 severity buttons in `grid-cols-3` orphaned `CRITICAL` on a second row; comparison modal used `grid-cols-2` on narrow phones.

### D. Overview 3D Visualization (`Hero3D.jsx`)
1. Camera `(0, 18, 38)` looked nearly straight down the Z axis, collapsing trajectories into a thin vertical line behind the text/HUD; satellites (`y = 28..34`) sat outside the camera frustum; `LineBasicMaterial` `linewidth` is ignored (`1px`) in WebGL; heavy dark vignette masked the scene.
2. Missing `ResizeObserver`, off-screen/hidden pause (`IntersectionObserver` + `visibilitychange`), and explicit Three.js geometry/material disposal on unmount.

### E. Feature & Build Bugs
1. **Table 2 Blank Columns (`ValidatedResultsSection.jsx`)**: Looked up `row['Duration T (s)']` and `row['Violations > 5m (%)']` instead of the actual keys `"Outage Duration (s)"` and `"Violation Rate (%)"` in `table2_outage_duration_sweep.json`, rendering `—` and `—%`.
2. **10 Hz HTTP Polling Flood (`GpsSignalLossDemoTab.jsx` & `LiveSimulatorTab.jsx`)**: Fired 1-epoch `/api/live-navigation/simulate` requests on every 100 ms tick instead of buffering slices.
3. **Plotly 10 Hz Purge/Recreate (`PlotsView.jsx`)**: `Plotly.purge()` ran in the `[history]` cleanup on every 10 Hz frame instead of only on unmount.
4. **Prototype Seek/Reset State (`App.jsx`)**: `handleSeek` and `handleReset` overwrote state with fallback data and ignored `res.telemetry` returned by `/api/playback/control` when paused.
5. **Report Sync & PDF XML Escaping (`ReportGeneratorTab.jsx` & `live_navigation_service.py`)**: `ReportGeneratorTab` did not update state if `activeExperiment` changed after mount; ReportLab `Paragraph` did not XML-escape `&`/`<`/`>` in user notes/titles.
6. **Monolithic 6.07 MB Bundle (`vite.config.js`)**: `plotly.js-dist-min`, `three`, `leaflet`, and `react` were bundled into a single chunk.

---

## 2. Fixes Implemented

- **TRY-LIVE Connectivity & Sensor Pipeline**:
  - Updated `getWsBaseUrl()`, `createPlaybackWebSocket()`, `createTryLiveWebSocket()` (adding 20s heartbeat `ping` and exponential backoff), and `createTryLiveSession()` (returning honest `{ offline: true, error }` instead of fake sessions) in `frontend/src/services/api.js`.
  - Updated `TryLiveDashboard.jsx` to generate `${window.location.origin}/try-live/mobile?session=${sid}` on public HTTPS origins (Vercel) and LAN IP URLs locally, auto-retry backend session creation during cold starts, deduplicate `historyTrail`, display all session states accurately, poll REST only while WS is reconnecting, and invoke `map.invalidateSize()` via `ResizeObserver`. Preserved the existing TRY-LIVE UI, styling, layout, and controls.
  - Updated `TryLiveMobile.jsx` to parse session IDs from both search and hash query params, handle `0` sensor values accurately, request iOS orientation + motion permissions, probe real `devicemotion` delivery, transmit `gps: null` on the 5 Hz motion-only ticker (preserving real GPS staleness detection), and increment packet counters only after confirmed WS/HTTP delivery.
  - Updated `backend/services/try_live_service.py` to prioritize real LAN IPs over virtual adapters, track `last_gps_sensor_ts_ms`, transition `"DISCONNECTED"` -> `"STREAMING"`, handle `simulate_gps_outage`, forward `start`/`pause`/`stop` to `phone_ws`, and broadcast `UPDATE_DELAYED` -> `UNAVAILABLE` transitions.
- **Navigation Bars & Mobile Menus**:
  - Rebuilt `LandingNavbar.jsx` with uniform `h-9` heights, `whitespace-nowrap`, responsive breakpoint visibility, and a full `< 2xl` drawer containing all 8 section links + Tech Spec + Research Tables + Live Navigation + TRY-LIVE + Live Prototype.
  - Added `scroll-padding-top: 5.5rem` and `overflow-x: clip` in `frontend/src/index.css`.
  - Fixed badge/button wrapping in `Header.jsx` and `LiveNavigationPage.jsx` (wrapped 8-tab desktop bar + `TRY-LIVE` in mobile drawer).
- **Responsive Layout & Typography**:
  - Expanded landing containers to `max-w-[1480px]` / `max-w-[1600px]` with responsive padding and upgraded body/table typography proportions across all landing sections without modifying any research text, equations, or metrics.
  - Fixed `TransportBar.jsx`, `PrototypeView.jsx`, `MapView.jsx` (collapsible mobile layer control + `ResizeObserver`), `DualPathDemoCanvas.jsx`, `TrajectoryMapCanvas.jsx`, `FaultInjectionLabPanel.jsx`, and `ExperimentHistoryTab.jsx`.
- **Hero 3D Visualization (`Hero3D.jsx` & `NavigationHUD.jsx`)**:
  - Repositioned camera to diagonal 3/4 view `(16, 13, 27)` looking at `(-3, 1.5, 1)`, replaced 1px lines with `TubeGeometry` trajectories, added animated forecast probe spheres, brought satellites (`y = 10.5..13`) with solar wings and range rings into view, added lighting, `ResizeObserver`, `IntersectionObserver`/`visibilitychange` pause, and full WebGL resource disposal.
- **Feature & Build Fixes**:
  - Fixed Table 2 keys in `ValidatedResultsSection.jsx`, added 60-epoch slice buffering in `GpsSignalLossDemoTab.jsx` and `LiveSimulatorTab.jsx`, fixed `PlotsView.jsx` unmount-only purge + `ResizeObserver`, synced `App.jsx` `handleSeek`/`handleReset` with backend telemetry, added `useEffect` sync in `ReportGeneratorTab.jsx`, added XML escaping in `backend/services/live_navigation_service.py`, and configured `manualChunks` in `frontend/vite.config.js`.

---

## 3. Files Modified

- `backend/services/try_live_service.py`
- `backend/services/live_navigation_service.py`
- `tests/backend/test_try_live.py`
- `frontend/vite.config.js`
- `frontend/src/index.css`
- `frontend/src/App.jsx`
- `frontend/src/services/api.js`
- `frontend/src/components/Header.jsx`
- `frontend/src/components/MapView.jsx`
- `frontend/src/components/PlotsView.jsx`
- `frontend/src/components/TransportBar.jsx`
- `frontend/src/components/prototype/PrototypeView.jsx`
- `frontend/src/components/try-live/TryLiveDashboard.jsx`
- `frontend/src/components/try-live/TryLiveMobile.jsx`
- `frontend/src/components/landing/LandingPage.jsx`
- `frontend/src/components/landing/LandingNavbar.jsx`
- `frontend/src/components/landing/Hero3D.jsx`
- `frontend/src/components/landing/NavigationHUD.jsx`
- `frontend/src/components/landing/ProblemSection.jsx`
- `frontend/src/components/landing/InteractiveSimulatorSection.jsx`
- `frontend/src/components/landing/ThreePossibilities3D.jsx`
- `frontend/src/components/landing/HowVyraThinks.jsx`
- `frontend/src/components/landing/DifferentiatorSection.jsx`
- `frontend/src/components/landing/ForecastVisualizer.jsx`
- `frontend/src/components/landing/ArchitectureSection.jsx`
- `frontend/src/components/landing/ValidatedResultsSection.jsx`
- `frontend/src/components/landing/OutageDemoSection.jsx`
- `frontend/src/components/landing/TechStackSection.jsx`
- `frontend/src/components/landing/FaqSection.jsx`
- `frontend/src/components/landing/LandingFooter.jsx`
- `frontend/src/components/live-navigation/LiveNavigationPage.jsx`
- `frontend/src/components/live-navigation/DualPathDemoCanvas.jsx`
- `frontend/src/components/live-navigation/TrajectoryMapCanvas.jsx`
- `frontend/src/components/live-navigation/intelligence/FaultInjectionLabPanel.jsx`
- `frontend/src/components/live-navigation/tabs/ExperimentHistoryTab.jsx`
- `frontend/src/components/live-navigation/tabs/GpsSignalLossDemoTab.jsx`
- `frontend/src/components/live-navigation/tabs/LiveSimulatorTab.jsx`
- `frontend/src/components/live-navigation/tabs/ReportGeneratorTab.jsx`

---

## 4. Tests Performed & Results

| Suite / Verification | Scope | Result |
|---|---|---|
| `python -m pytest tests/backend -v` | FastAPI REST, Playback WS, Results/Figures, Intelligence Core, Live Navigation, TRY-LIVE (incl. new `test_motion_only_and_simulated_outage`) | **29 passed** in 9.21s |
| `python -m pytest tests/evaluation tests/forecasting tests/gnss tests/models tests/navigation tests/policy tests/preprocessing tests/simulation -q` | Core research modules (EKF, DR, uncertainty, forecasting, policy, preprocessing, evaluation, simulation) | **110 passed** in 4.35s |
| `cd frontend && npm run build` | Production Vite build (`vite v6.4.4`) with `manualChunks` splitting | **Passed** in 35.42s (CSS 86.05 kB, react-vendor 141.74 kB, leaflet-vendor 149.58 kB, three-vendor 544.09 kB, index 549.04 kB, plotly-vendor 4,681.99 kB) |
| Playwright Viewport Audit (`verify_all.py`) | Landing page at `1920x1080`, `1536x864`, `1366x768`, `1280x720`, `1024x768`, `768x1024`, `430x932`, `390x844`, `360x800` | **All 9 passed**: `overflowX: false`, `wrappedNavItems: []`, `clippedNavItems: []`, `overlaps: []`, `console_errors: []`, `page_errors: []`, `http_errors: []`, WebGL canvas active, responsive drawer verified |
| Playwright Sub-Views & Feature Checks | Prototype (`1440x900`, `390x844`), Live Navigation (`1440x900`, `390x844`, all 8 tabs), Research Modal + 36 figure images, Table 2 data (`2` / `26.9%`), Deterministic Replay audit, VYRA-BOT query | **All passed** with zero console/page/HTTP errors |
| Playwright TRY-LIVE End-to-End | Dual browser contexts (`1440x900` desktop + `390x844` mobile with granted browser geolocation `52.406254, -1.481777`), real QR generation, WebSocket pairing, `START LIVE TRACKING`, live telemetry & map/timeline updates on desktop | **Passed** (`qr_generated: true`, `desktop_streaming: true`, `desktop_has_lat: true`, `desktop_has_lon: true`, `desktop_gps_available: true`, zero console errors) |
| Playwright WebGL-Disabled Fallback | Chromium launched with `--disable-webgl --disable-webgl2` | **Passed** (`svg_fallback_rendered: true`) |

---

## 5. Feature-Wise Verification Status

- **Overview Page & 3D Visualization**: Verified (WebGL + 2D SVG fallback + Sim Evolution controls + HUD).
- **Navigation Bars & Mobile Menus**: Verified across all 9 viewports (`360px` to `1920px`).
- **Validated Results & Research Modal (Tables 1–8 + Figures)**: Verified (Table 2 columns fixed and populated; figures served from `/api/figures`).
- **Interactive DR Survivability Calculator / 3 Paths / Outage Stepper / FAQ / Tech Spec**: Verified.
- **Research Replay Dashboard (`#prototype`)**: Verified (Play/Pause/Step/Seek/Reset, Workspace tabs, Map layers, Plotly error chart).
- **Live Navigation Suite (`#live-navigation`)**: Verified across all 8 tabs (Live GPS Loss Demo, Intelligence Core + 5 sub-panels + Deterministic Replay, Advanced Simulator, What-If Lab, Algorithm Comparison, Technical Regimes, Experiment History, Report Generator, VYRA-BOT).
- **TRY-LIVE (`#try-live` & `/try-live/mobile`)**: Verified via dual-context browser geolocation + WebSocket end-to-end test and pytest integration suite. Physical Android smartphone hardware accelerometer/gyroscope and outdoor GPS walk test still require testing on a physical phone over HTTPS (Vercel + Render) or local Wi-Fi.

---

## 6. TRY-LIVE Connection Instructions & Deployment Requirements

### Cloud Production Deployment (Vercel + Render)
1. **Backend on Render**: Deploy `backend.main:app` using `render.yaml` (`uvicorn backend.main:app --host 0.0.0.0 --port $PORT`). Verify `https://<your-render-service>.onrender.com/api/health`.
2. **Frontend on Vercel**: Set Vercel Environment Variables **before building**:
   - `VITE_API_URL=https://<your-render-service>.onrender.com` (no trailing slash)
   - `VITE_WS_URL=wss://<your-render-service>.onrender.com` (optional; derived automatically from `VITE_API_URL`)
3. **Pairing**: Open `https://<your-vercel-app>/#try-live` on desktop. Once the Render backend responds and displays `SESSION: SES-XXXXXX`, scan the QR code with an Android phone. The QR points to `https://<your-vercel-app>/try-live/mobile?session=SES-XXXXXX` over HTTPS (providing a browser Secure Context for GPS & motion permissions), and both devices stream through the Render backend over WSS.
4. *Note on Render Free Tier*: Render free-tier services sleep after 15 minutes of inactivity (~30–50s cold start). The dashboard automatically retries session initialization every 4 seconds until the backend wakes up.

### Local Network Demonstration Method (Same Wi-Fi)
1. Build frontend (`cd frontend && npm run build`) and start backend on all interfaces:
   ```bash
   python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000
   ```
2. Open `http://localhost:8000/#try-live` on the laptop. Select the laptop's Wi-Fi LAN IP (`192.168.x.x` or `10.x.x.x`) in the Host IP selector and scan the QR code on an Android phone on the same Wi-Fi.
3. Because local LAN IP URLs use `http://`, Android Chrome may block `navigator.geolocation` unless accessed over HTTPS or explicitly allowed via `chrome://flags/#unsafely-treat-insecure-origin-as-secure` (instructions are built into the mobile security notice) or via a local HTTPS tunnel/deployed Vercel+Render setup.

---

## 7. Remaining Limitations

1. **Physical Smartphone Hardware Sensors**: End-to-end TRY-LIVE verification used real Chromium browser geolocation and live WebSocket/REST streaming between two browser contexts. Physical Android MEMS accelerometer/gyroscope (`DeviceMotionEvent`) rates and outdoor GNSS signal attenuation behavior require physical-device verification on an actual smartphone.
2. **In-Memory TRY-LIVE Sessions**: `TryLiveService` stores active sessions in memory on a single Uvicorn worker; restarting the backend clears active session history, and multi-worker deployments without sticky sessions/Redis would not share in-memory session state.
3. **Browser Geolocation Security Policy**: Plain `http://<LAN-IP>:8000` is treated as a non-secure origin by mobile browsers; full unprompted GPS/motion access without Chrome flags requires HTTPS (such as the Vercel + Render deployment).
