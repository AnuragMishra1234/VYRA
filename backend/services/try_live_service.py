"""VYRA TRY-LIVE Real-Time Smartphone Sensor Demonstration Service.

Manages sessions between mobile browser sensors and laptop research dashboard,
performs telemetry validation, GPS degradation and staleness detection,
and executes the VYRA multi-objective navigation decision policy.
"""

from __future__ import annotations

import asyncio
from collections import deque
from datetime import datetime, timezone
import json
import logging
import math
import secrets
import socket
import time
from typing import Any, Dict, List, Optional
from fastapi import WebSocket

from backend.schemas.try_live import (
    ConnectionUrls,
    CostBreakdown,
    CreateSessionResponse,
    PhoneTelemetryPayload,
    SessionHistorySummary,
    SessionStatusResponse,
    TimelineEvent,
    VyraDecisionSnapshot,
)

logger = logging.getLogger("vyra.try_live")


def get_local_lan_ips() -> List[str]:
    """Discover host machine local LAN IPv4 addresses, prioritizing primary Wi-Fi/LAN adapters."""
    ips: List[str] = []
    virtual_ips: List[str] = []

    def _classify_and_add(ip: str):
        if not ip or ip.startswith("127.") or ip.startswith("169.254."):
            return
        # Deprioritize common virtual adapter subnets (VirtualBox Host-Only, Docker bridge)
        if ip.startswith("192.168.56.") or ip.startswith("172.17."):
            if ip not in virtual_ips and ip not in ips:
                virtual_ips.append(ip)
        elif ip not in ips:
            ips.append(ip)

    # 1. Primary outgoing interface probe (UDP connect to public resolver; no packets sent)
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.5)
        s.connect(("8.8.8.8", 80))
        primary_ip = s.getsockname()[0]
        s.close()
        _classify_and_add(primary_ip)
    except Exception:
        pass

    # 2. Hostname addresses
    try:
        hostname = socket.gethostname()
        for ip in socket.gethostbyname_ex(hostname)[2]:
            _classify_and_add(ip)
    except Exception:
        pass

    combined = ips + virtual_ips
    if not combined:
        combined.append("127.0.0.1")
    return combined


class TryLiveSession:
    """Represents an active or waiting TRY-LIVE real-time demonstration session."""

    def __init__(self, session_id: str, host_port: int = 8000, host_override: Optional[str] = None):
        self.session_id = session_id
        self.created_at = time.time()
        self.last_activity_time = self.created_at
        self.status = "WAITING_FOR_PHONE"  # WAITING_FOR_PHONE, CONNECTED, STREAMING, PAUSED, STOPPED
        self.host_port = host_port
        self.host_override = host_override

        # WebSockets
        self.laptop_ws: Optional[WebSocket] = None
        self.phone_ws: Optional[WebSocket] = None
        self.phone_connected = False
        self.laptop_connected = False

        # Telemetry & State
        self.latest_telemetry: Optional[Dict[str, Any]] = None
        self.history: deque = deque(maxlen=500)
        self.events: deque = deque(maxlen=100)
        self.packet_times: deque = deque(maxlen=30)
        self.accel_window: deque = deque(maxlen=40)  # for movement activity detection

        # GPS & Motion trackers
        self.last_gps_fix_time: Optional[float] = None
        self.last_gps_sensor_ts_ms: Optional[float] = None
        self.last_gps_coord: Optional[Dict[str, float]] = None
        self.last_reported_accuracy: Optional[float] = None
        self.gps_status = "UNAVAILABLE"  # AVAILABLE, WEAK, UPDATE_DELAYED, UNAVAILABLE
        self.motion_status = "IDLE"      # ACTIVE, IDLE, UNAVAILABLE
        self.motion_activity = "UNKNOWN" # STATIONARY, WALKING, IN_MOTION, UNKNOWN
        self.simulated_outage_until: float = 0.0

        # Experimental phone DR accumulator (relative step/integrated displacement)
        self.phone_dr_position: Optional[Dict[str, float]] = None
        self.last_step_time = 0.0

        # Current VYRA Decision
        self.current_decision: Optional[VyraDecisionSnapshot] = None
        self.previous_mode: str = "HYBRID"

        # Record initial creation event
        self.record_event(
            category="CONNECTION",
            level="info",
            title="Session Initialized",
            description=f"TRY-LIVE session {session_id} created on dashboard.",
            details={"session_id": session_id, "port": host_port},
        )

    def record_event(
        self,
        category: str,
        level: str,
        title: str,
        description: str,
        details: Optional[Dict[str, Any]] = None,
    ) -> TimelineEvent:
        """Append an auditable event to the session timeline."""
        now = time.time()
        iso = datetime.now(timezone.utc).strftime("%H:%M:%S")
        evt_id = f"EVT-{secrets.token_hex(4)}"
        event = TimelineEvent(
            id=evt_id,
            timestamp_iso=iso,
            timestamp_epoch=now,
            category=category,
            level=level,
            title=title,
            description=description,
            details=details,
        )
        self.events.append(event)
        return event

    def get_packet_rate(self) -> float:
        """Calculate rolling incoming packet rate in Hz."""
        if len(self.packet_times) < 2:
            return 0.0
        elapsed = self.packet_times[-1] - self.packet_times[0]
        if elapsed <= 0:
            return 0.0
        return round((len(self.packet_times) - 1) / elapsed, 1)

    def evaluate_gps_health(self) -> str:
        """Evaluate real GPS status based on timestamps and reported accuracy."""
        now = time.time()
        if now < self.simulated_outage_until:
            return "UNAVAILABLE"
        if self.last_gps_fix_time is None:
            return "UNAVAILABLE"

        age_s = now - self.last_gps_fix_time
        if age_s > 6.0:
            return "UNAVAILABLE"
        if age_s > 2.5:
            return "UPDATE_DELAYED"

        acc = self.last_reported_accuracy
        if acc is not None:
            if acc > 30.0:
                return "WEAK"
            if acc > 15.0:
                return "WEAK"

        return "AVAILABLE"

    def detect_motion_activity(self) -> str:
        """Estimate whether user is stationary or walking from accelerometer norm variance."""
        if len(self.accel_window) < 8:
            return "UNKNOWN"
        norms = [
            math.sqrt(x**2 + y**2 + z**2)
            for (x, y, z) in self.accel_window
            if None not in (x, y, z)
        ]
        if len(norms) < 8:
            return "UNKNOWN"

        mean = sum(norms) / len(norms)
        variance = sum((v - mean) ** 2 for v in norms) / len(norms)

        # Standard earth gravity ~ 9.8 m/s^2. Walking typically generates variance > 1.2
        if variance > 1.8:
            return "WALKING"
        elif variance > 0.4:
            return "IN_MOTION"
        else:
            return "STATIONARY"

    def compute_vyra_decision(self, gps_status: str, accuracy_m: Optional[float]) -> VyraDecisionSnapshot:
        """Execute VYRA Multi-Objective Adaptive Cost Equation J(A) on live phone telemetry."""
        acc = accuracy_m if accuracy_m is not None else 25.0

        if gps_status == "AVAILABLE":
            # GNSS: Direct GNSS observation cost based on reported accuracy variance
            c_gnss = round(acc * 0.35, 3)
            # HYBRID: Kalman filtering balances GNSS variance with smooth IMU kinematic propagation
            c_hybrid = round(acc * 0.22 + 0.15, 3)
            # DR: Movement sensing without absolute GPS bounds accumulates unbounded error over time
            c_dr = round(3.8 + (1.2 if self.motion_activity == "WALKING" else 0.4), 3)

            selected = "HYBRID" if c_hybrid <= c_gnss else "GNSS"
            reason = "maintain_optimal_mode"
            plain = "Phone GPS is actively tracking with high accuracy. VYRA maintains combined navigation."
            tech = f"J(Hybrid)={c_hybrid:.2f} < J(GNSS)={c_gnss:.2f} < J(DR)={c_dr:.2f}. GNSS innovation active."
            quality = min(1.0, max(0.1, 1.0 - (acc / 40.0)))

        elif gps_status in ("UPDATE_DELAYED", "WEAK"):
            # When GPS delays or degrades (e.g. entering doorway/covered walkway)
            c_gnss = round(acc * 1.5 + 8.5, 3)
            c_hybrid = round(acc * 0.8 + 4.2, 3)
            # DR remains stable over short horizons
            c_dr = round(2.5 + (0.5 if self.motion_activity == "WALKING" else 0.2), 3)

            selected = "DR"
            reason = "gps_degraded_switched_to_movement_sensing"
            plain = "GPS updates have become delayed or degraded. VYRA detects signal degradation and switches to Movement-Based Navigation."
            tech = f"GPS age/uncertainty surge: J(GNSS)={c_gnss:.2f}, J(Hybrid)={c_hybrid:.2f}. J(DR)={c_dr:.2f} optimal under outage."
            quality = 0.35

        else:  # UNAVAILABLE / LOST
            # Signal completely absent (e.g. deep indoors or simulated outage)
            c_gnss = 999.0
            c_hybrid = 120.0  # Hybrid diverges without GPS updates
            c_dr = round(3.2 + (0.8 if self.motion_activity == "WALKING" else 0.3), 3)

            selected = "DR"
            reason = "gps_unavailable_movement_dead_reckoning_engaged"
            plain = "GPS is unavailable. VYRA selected Movement-Based Navigation to continue tracking vehicle without satellite fixes."
            tech = f"Outage active. J(GNSS)=INF, J(Hybrid)={c_hybrid:.2f}. Minimum bounded cost J(DR)={c_dr:.2f} selected."
            quality = 0.0

        snapshot = VyraDecisionSnapshot(
            selected_mode=selected,
            plain_explanation=plain,
            technical_explanation=tech,
            costs=CostBreakdown(gnss=c_gnss, hybrid=c_hybrid, dr=c_dr),
            reason=reason,
            gps_quality_metric=quality,
            motion_activity=self.motion_activity,
        )
        return snapshot

    def to_status_response(self) -> SessionStatusResponse:
        """Convert session state into API response model."""
        return SessionStatusResponse(
            session_id=self.session_id,
            status=self.status,
            phone_connected=self.phone_connected,
            laptop_connected=self.laptop_connected,
            packet_count=len(self.history),
            packet_rate_hz=self.get_packet_rate(),
            gps_status=self.gps_status,
            motion_status=self.motion_status,
            current_mode=self.current_decision.selected_mode if self.current_decision else "HYBRID",
            decision=self.current_decision,
            latest_telemetry=self.latest_telemetry,
            recent_events=list(self.events)[-30:],
        )


class TryLiveService:
    """Singleton service orchestrating TRY-LIVE sessions and real-time sensor streams."""

    MAX_SESSION_HISTORY = 5

    def __init__(self):
        self.sessions: Dict[str, TryLiveSession] = {}
        self._background_task: Optional[asyncio.Task] = None

    def _flush_excess_sessions(self, keep_session_id: Optional[str] = None):
        """Retain at most MAX_SESSION_HISTORY (5) recent sessions, flushing older entries."""
        if len(self.sessions) <= self.MAX_SESSION_HISTORY:
            return
        candidates = sorted(
            self.sessions.values(),
            key=lambda s: (
                1 if s.session_id == keep_session_id else 0,
                1 if (s.phone_connected or s.laptop_connected) else 0,
                s.last_activity_time,
                s.created_at,
            ),
        )
        while len(self.sessions) > self.MAX_SESSION_HISTORY and candidates:
            victim = candidates.pop(0)
            if victim.session_id == keep_session_id:
                continue
            self.sessions.pop(victim.session_id, None)
            logger.info("Flushed old TRY-LIVE session %s (cap=%d)", victim.session_id, self.MAX_SESSION_HISTORY)

    def list_sessions(self) -> List[SessionHistorySummary]:
        """Return up to MAX_SESSION_HISTORY recent sessions sorted newest-first."""
        ordered = sorted(
            self.sessions.values(),
            key=lambda s: (s.last_activity_time, s.created_at),
            reverse=True,
        )[: self.MAX_SESSION_HISTORY]
        return [
            SessionHistorySummary(
                session_id=s.session_id,
                status=s.status,
                created_at=s.created_at,
                last_activity_time=s.last_activity_time,
                packet_count=len(s.history),
                phone_connected=s.phone_connected,
                laptop_connected=s.laptop_connected,
                gps_status=s.gps_status,
                current_mode=s.current_decision.selected_mode if s.current_decision else "HYBRID",
                last_coord=s.last_gps_coord,
            )
            for s in ordered
        ]

    def start_background_watcher(self):
        """Start the background GPS staleness and cleanup watcher loop."""
        if self._background_task is None or self._background_task.done():
            self._background_task = asyncio.create_task(self._staleness_loop())

    async def _staleness_loop(self):
        """Continuously check active sessions for GPS staleness or disconnect timeouts."""
        while True:
            try:
                await asyncio.sleep(1.0)
                now = time.time()
                for session in list(self.sessions.values()):
                    if session.status not in ("STREAMING", "CONNECTED"):
                        continue

                    # 1. Evaluate GPS Health change
                    prev_gps = session.gps_status
                    current_gps = session.evaluate_gps_health()
                    session.gps_status = current_gps

                    # Check if transitioned to UPDATE_DELAYED or UNAVAILABLE
                    if prev_gps in ("AVAILABLE", "WEAK") and current_gps in ("UPDATE_DELAYED", "UNAVAILABLE"):
                        session.record_event(
                            category="DEGRADATION",
                            level="warning",
                            title="GPS Signal Update Delayed",
                            description="No GPS fix received for > 2.5s. Signal may be blocked by indoor roof or structure.",
                            details={"previous_status": prev_gps, "current_status": current_gps},
                        )
                        # Re-evaluate VYRA decision under degradation
                        session.current_decision = session.compute_vyra_decision(
                            current_gps, session.last_reported_accuracy
                        )
                        session.previous_mode = session.current_decision.selected_mode
                        await self.broadcast_to_laptop(session)

                    elif prev_gps == "UPDATE_DELAYED" and current_gps == "UNAVAILABLE":
                        session.record_event(
                            category="DEGRADATION",
                            level="critical",
                            title="GPS Signal Unavailable",
                            description="No GPS fix received for > 6.0s. Relying on movement-based navigation.",
                            details={"previous_status": prev_gps, "current_status": current_gps},
                        )
                        session.current_decision = session.compute_vyra_decision(
                            current_gps, session.last_reported_accuracy
                        )
                        session.previous_mode = session.current_decision.selected_mode
                        await self.broadcast_to_laptop(session)

                    elif prev_gps in ("UPDATE_DELAYED", "UNAVAILABLE") and current_gps == "AVAILABLE":
                        session.record_event(
                            category="GPS_FIX",
                            level="success",
                            title="GPS Signal Recovered",
                            description="Fresh GPS fix received. High-accuracy satellite tracking resumed.",
                            details={"accuracy_m": session.last_reported_accuracy},
                        )
                        session.current_decision = session.compute_vyra_decision(
                            current_gps, session.last_reported_accuracy
                        )
                        session.previous_mode = session.current_decision.selected_mode
                        await self.broadcast_to_laptop(session)

            except asyncio.CancelledError:
                break
            except Exception as ex:
                logger.warning("Error in TryLive staleness watcher: %s", ex)

    def create_session(
        self,
        port: int = 8000,
        host_override: Optional[str] = None,
    ) -> CreateSessionResponse:
        """Create a new unique tracking session and return candidate connection URLs."""
        session_id = f"SES-{secrets.token_hex(3).upper()}"
        session = TryLiveSession(session_id, host_port=port, host_override=host_override)
        self.sessions[session_id] = session
        self._flush_excess_sessions(keep_session_id=session_id)

        # Ensure background loop is running
        self.start_background_watcher()

        local_ips = get_local_lan_ips()
        primary_ip = host_override if host_override else local_ips[0]

        primary_url = f"http://{primary_ip}:{port}/try-live/mobile?session={session_id}"
        localhost_url = f"http://localhost:{port}/try-live/mobile?session={session_id}"
        all_lan_urls = [
            f"http://{ip}:{port}/try-live/mobile?session={session_id}"
            for ip in local_ips
        ]

        logger.info("Created TRY-LIVE session %s. Primary URL: %s", session_id, primary_url)
        return CreateSessionResponse(
            session_id=session_id,
            status=session.status,
            created_at=session.created_at,
            local_ips=local_ips,
            connection_urls=ConnectionUrls(
                primary_lan=primary_url,
                localhost=localhost_url,
                all_lan=all_lan_urls,
            ),
        )

    def get_session(self, session_id: str) -> Optional[TryLiveSession]:
        """Fetch session by ID."""
        return self.sessions.get(session_id)

    async def delete_session(self, session_id: str) -> bool:
        """Delete a session and close any active WebSocket connections cleanly."""
        session = self.sessions.pop(session_id, None)
        if not session:
            return False
        for ws in (session.phone_ws, session.laptop_ws):
            if ws is not None:
                try:
                    await ws.close(code=1000, reason="Session deleted")
                except Exception:
                    pass
        logger.info("Deleted TRY-LIVE session %s", session_id)
        return True

    async def register_ws(self, session_id: str, role: str, websocket: WebSocket) -> TryLiveSession:
        """Register a WebSocket client (phone or laptop) for a session."""
        session = self.get_session(session_id)
        if not session:
            # Create session on-demand if connecting with an existing ID
            session = TryLiveSession(session_id)
            self.sessions[session_id] = session
            self._flush_excess_sessions(keep_session_id=session_id)
            self.start_background_watcher()

        await websocket.accept()

        if role == "laptop":
            session.laptop_ws = websocket
            session.laptop_connected = True
            session.record_event(
                category="CONNECTION",
                level="info",
                title="Laptop Dashboard Connected",
                description="Laptop browser successfully subscribed to telemetry stream.",
            )
            logger.info("Laptop connected to TRY-LIVE session %s", session_id)
            # Immediately send initial state snapshot
            await self.broadcast_to_laptop(session)

        elif role == "phone":
            session.phone_ws = websocket
            session.phone_connected = True
            session.status = "CONNECTED"
            session.record_event(
                category="CONNECTION",
                level="success",
                title="Phone Connected",
                description="Android smartphone paired with tracking session.",
            )
            logger.info("Phone connected to TRY-LIVE session %s", session_id)
            # Notify laptop of phone connection
            await self.broadcast_to_laptop(session)

        return session

    async def unregister_ws(self, session_id: str, role: str):
        """Unregister a disconnected WebSocket client."""
        session = self.get_session(session_id)
        if not session:
            return

        if role == "laptop":
            session.laptop_ws = None
            session.laptop_connected = False
            logger.info("Laptop disconnected from TRY-LIVE session %s", session_id)

        elif role == "phone":
            session.phone_ws = None
            session.phone_connected = False
            session.status = "DISCONNECTED" if session.status == "STREAMING" else session.status
            session.record_event(
                category="CONNECTION",
                level="warning",
                title="Phone Disconnected",
                description="Phone sensor socket closed. Waiting for reconnection.",
            )
            logger.info("Phone disconnected from TRY-LIVE session %s", session_id)
            await self.broadcast_to_laptop(session)

    async def process_telemetry(
        self,
        session_id: str,
        payload: PhoneTelemetryPayload,
    ) -> SessionStatusResponse:
        """Ingest, validate, and evaluate incoming smartphone telemetry."""
        session = self.get_session(session_id)
        if not session:
            session = TryLiveSession(session_id)
            self.sessions[session_id] = session
            self._flush_excess_sessions(keep_session_id=session_id)
            self.start_background_watcher()

        now = time.time()
        session.last_activity_time = now
        session.packet_times.append(now)

        # Transition to STREAMING if first packet or reconnected
        if session.status in ("WAITING_FOR_PHONE", "CONNECTED", "DISCONNECTED"):
            session.status = "STREAMING"

        # 1. Process GPS Data (ignore simulated outage window and stale duplicate sensor timestamps)
        gps_valid = False
        if (
            now >= session.simulated_outage_until
            and payload.gps
            and payload.gps.latitude is not None
            and payload.gps.longitude is not None
        ):
            lat = float(payload.gps.latitude)
            lon = float(payload.gps.longitude)
            # Coordinate range check (reject NaN/Inf/out-of-bounds/Null Island)
            is_finite = math.isfinite(lat) and math.isfinite(lon)
            if is_finite and -90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0 and not (lat == 0.0 and lon == 0.0):
                sensor_ts = payload.gps.timestamp_ms
                coord_changed = (
                    session.last_gps_coord is None
                    or lat != session.last_gps_coord.get("lat")
                    or lon != session.last_gps_coord.get("lon")
                )
                is_fresh_fix = (
                    coord_changed
                    or sensor_ts is None
                    or session.last_gps_sensor_ts_ms is None
                    or sensor_ts != session.last_gps_sensor_ts_ms
                )
                if is_fresh_fix:
                    gps_valid = True
                    session.last_gps_fix_time = now
                    session.last_gps_sensor_ts_ms = sensor_ts
                    session.last_reported_accuracy = payload.gps.accuracy_m
                    session.last_gps_coord = {"lat": lat, "lon": lon}

                    if session.gps_status in ("UNAVAILABLE", "UPDATE_DELAYED", "WEAK"):
                        # Check first fix event
                        if len([e for e in session.events if e.category == "GPS_FIX"]) == 0:
                            session.record_event(
                                category="GPS_FIX",
                                level="success",
                                title="First GPS Fix Received",
                                description=f"Lat {lat:.6f}, Lon {lon:.6f} with accuracy ±{payload.gps.accuracy_m or 5.0:.1f}m.",
                                details={"lat": lat, "lon": lon, "accuracy_m": payload.gps.accuracy_m},
                            )

        session.gps_status = session.evaluate_gps_health()

        # 2. Process Motion Data
        if payload.motion:
            session.motion_status = "ACTIVE"
            ax = payload.motion.accel_x
            ay = payload.motion.accel_y
            az = payload.motion.accel_z
            if ax is not None and ay is not None and az is not None:
                session.accel_window.append((ax, ay, az))
                session.motion_activity = session.detect_motion_activity()
        else:
            session.motion_status = "IDLE"

        # 3. Execute VYRA Multi-Objective Adaptive Decision
        decision = session.compute_vyra_decision(session.gps_status, session.last_reported_accuracy)
        session.current_decision = decision

        # Check for mode change event
        if decision.selected_mode != session.previous_mode:
            session.record_event(
                category="DECISION",
                level="info" if decision.selected_mode == "HYBRID" else "warning",
                title=f"Navigation Mode Switch: {decision.selected_mode}",
                description=decision.plain_explanation,
                details={
                    "previous_mode": session.previous_mode,
                    "new_mode": decision.selected_mode,
                    "costs": decision.costs.model_dump(),
                    "reason": decision.reason,
                },
            )
            session.previous_mode = decision.selected_mode

        # 4. Pack normalized telemetry snapshot
        telem_record = {
            "timestamp": now,
            "timestamp_ms": payload.timestamp_ms,
            "gps": payload.gps.model_dump() if payload.gps else None,
            "motion": payload.motion.model_dump() if payload.motion else None,
            "device": payload.device.model_dump() if payload.device else None,
            "gps_status": session.gps_status,
            "motion_status": session.motion_status,
            "motion_activity": session.motion_activity,
            "selected_mode": decision.selected_mode,
            "coord": session.last_gps_coord,
            "accuracy_m": session.last_reported_accuracy,
        }

        session.latest_telemetry = telem_record
        session.history.append(telem_record)

        # 5. Broadcast to subscribed laptop client
        await self.broadcast_to_laptop(session)

        return session.to_status_response()

    async def broadcast_to_laptop(self, session: TryLiveSession):
        """Send current session state update over WebSocket to laptop client."""
        if not session.laptop_ws:
            return

        try:
            status_data = session.to_status_response().model_dump()
            await session.laptop_ws.send_text(json.dumps(status_data))
        except Exception as ex:
            logger.debug("Failed sending WS frame to laptop: %s", ex)
            session.laptop_ws = None
            session.laptop_connected = False

    async def handle_phone_control(self, session_id: str, action: str) -> SessionStatusResponse:
        """Handle control action from phone or dashboard: start, pause, stop, clear_trail, simulate_gps_outage."""
        session = self.get_session(session_id)
        if not session:
            session = TryLiveSession(session_id)
            self.sessions[session_id] = session
            self._flush_excess_sessions(keep_session_id=session_id)
            self.start_background_watcher()

        if action in ("connect", "pair"):
            was_connected = session.phone_connected
            session.phone_connected = True
            if session.status in ("WAITING_FOR_PHONE", "DISCONNECTED", "STOPPED"):
                session.status = "CONNECTED"
            if not was_connected:
                session.record_event(
                    category="CONNECTION",
                    level="success",
                    title="Phone Connected",
                    description="Smartphone paired with tracking session via HTTP fallback.",
                )
        elif action == "start":
            session.phone_connected = True
            session.status = "STREAMING"
            session.record_event(
                category="CONNECTION",
                level="info",
                title="Tracking Started",
                description="Phone user initiated continuous sensor transmission.",
            )
        elif action == "pause":
            session.status = "PAUSED"
            session.record_event(
                category="CONNECTION",
                level="info",
                title="Tracking Paused",
                description="Phone user paused sensor streaming.",
            )
        elif action == "stop":
            session.status = "STOPPED"
            session.record_event(
                category="CONNECTION",
                level="info",
                title="Tracking Stopped",
                description="Phone tracking session terminated by user.",
            )
        elif action == "clear_trail":
            session.history.clear()
            session.record_event(
                category="CONNECTION",
                level="info",
                title="Map Trail Cleared",
                description="User cleared historical GPS breadcrumb path.",
            )
        elif action == "simulate_gps_outage":
            session.simulated_outage_until = time.time() + 10.0
            session.gps_status = "UNAVAILABLE"
            session.current_decision = session.compute_vyra_decision(
                session.gps_status, session.last_reported_accuracy
            )
            session.previous_mode = session.current_decision.selected_mode
            session.record_event(
                category="DEGRADATION",
                level="warning",
                title="Simulated GPS Outage (10s)",
                description="Operator triggered 10s GPS masking to verify VYRA DR fallback.",
            )

        elif action == "refresh_location":
            session.record_event(
                category="GPS_FIX",
                level="info",
                title="Location Refresh Requested",
                description="Desktop operator requested an immediate fresh GPS fix from the paired phone.",
            )

        # Forward start/pause/stop/refresh_location commands to connected phone WebSocket if present
        if action in ("start", "pause", "stop", "refresh_location") and session.phone_ws:
            try:
                await session.phone_ws.send_text(json.dumps({"type": "control", "action": action}))
            except Exception as ex:
                logger.debug("Failed forwarding control '%s' to phone: %s", action, ex)

        await self.broadcast_to_laptop(session)
        return session.to_status_response()


# Global Singleton Service Instance
try_live_service = TryLiveService()
