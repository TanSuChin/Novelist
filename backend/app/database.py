import os
import sqlite3
from pathlib import Path

from .auth import hash_password

DB_PATH = Path(os.getenv("NOVELIST_DB_PATH", Path(__file__).resolve().parent.parent / "novelist.db"))
AUDIO_DIR = Path(os.getenv("NOVELIST_AUDIO_DIR", Path(__file__).resolve().parent.parent / "audio_storage"))


def get_db() -> sqlite3.Connection:
    """Return a SQLite connection with row_factory and foreign keys enabled."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db() -> None:
    """Initialize database tables and seed supportive messages and demo data."""
    conn = get_db()
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            user_id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            secret_access_password_hash TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS incidents (
            incident_id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            incident_type TEXT NOT NULL CHECK(incident_type IN ('psychological', 'physical')),
            description TEXT NOT NULL,
            notes TEXT DEFAULT '',
            detected_phrases TEXT DEFAULT '',
            incident_date TEXT NOT NULL,
            incident_time TEXT NOT NULL,
            severity TEXT NOT NULL DEFAULT 'medium',
            detection_confidence REAL NOT NULL DEFAULT 0.0,
            reporting_status TEXT NOT NULL DEFAULT 'private',
            is_demo INTEGER NOT NULL DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS audio_recordings (
            recording_id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            incident_id INTEGER,
            title TEXT NOT NULL,
            file_reference TEXT NOT NULL,
            duration TEXT NOT NULL DEFAULT '00:45',
            recording_date TEXT NOT NULL,
            recording_time TEXT NOT NULL,
            recording_status TEXT NOT NULL DEFAULT 'saved',
            transcription TEXT DEFAULT '',
            notes TEXT DEFAULT '',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
            FOREIGN KEY (incident_id) REFERENCES incidents(incident_id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS detection_indicators (
            indicator_id INTEGER PRIMARY KEY AUTOINCREMENT,
            incident_id INTEGER NOT NULL,
            indicator_type TEXT NOT NULL,
            indicator_description TEXT NOT NULL,
            confidence_score REAL NOT NULL,
            detected_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (incident_id) REFERENCES incidents(incident_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS reports (
            report_id INTEGER PRIMARY KEY AUTOINCREMENT,
            incident_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            submission_status TEXT NOT NULL DEFAULT 'prepared',
            submission_reference TEXT NOT NULL,
            submitted_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (incident_id) REFERENCES incidents(incident_id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS trusted_contacts (
            contact_id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            contact_name TEXT NOT NULL,
            phone_number TEXT NOT NULL,
            relationship TEXT NOT NULL,
            notification_preference TEXT NOT NULL DEFAULT 'sms',
            priority TEXT NOT NULL DEFAULT 'primary',
            exclude_abuser_linked INTEGER NOT NULL DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS emergency_notifications (
            notification_id INTEGER PRIMARY KEY AUTOINCREMENT,
            contact_id INTEGER NOT NULL,
            incident_id INTEGER NOT NULL,
            notification_status TEXT NOT NULL DEFAULT 'simulated_sent',
            sent_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (contact_id) REFERENCES trusted_contacts(contact_id) ON DELETE CASCADE,
            FOREIGN KEY (incident_id) REFERENCES incidents(incident_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS supportive_messages (
            message_id INTEGER PRIMARY KEY AUTOINCREMENT,
            message_content TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'general'
        );

        CREATE TABLE IF NOT EXISTS saved_messages (
            saved_message_id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            message_id INTEGER NOT NULL,
            UNIQUE(user_id, message_id),
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
            FOREIGN KEY (message_id) REFERENCES supportive_messages(message_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS daily_checkins (
            checkin_id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            checkin_date TEXT NOT NULL,
            mood TEXT NOT NULL CHECK(mood IN ('calm', 'hopeful', 'anxious', 'overwhelmed', 'hurt')),
            stress_level INTEGER NOT NULL CHECK(stress_level BETWEEN 0 AND 100),
            reflection_note TEXT DEFAULT '',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS user_safety_preferences (
            user_id INTEGER PRIMARY KEY,
            auto_alert_on_zero_hearts INTEGER NOT NULL DEFAULT 0,
            last_known_hearts INTEGER NOT NULL DEFAULT 5,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS ai_analyses (
            analysis_id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            incident_id INTEGER,
            recording_id INTEGER,
            model_used TEXT NOT NULL,
            ai_available INTEGER NOT NULL DEFAULT 1,
            overall_summary TEXT NOT NULL,
            findings_json TEXT NOT NULL,
            transcript TEXT NOT NULL,
            context TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
            FOREIGN KEY (incident_id) REFERENCES incidents(incident_id) ON DELETE SET NULL,
            FOREIGN KEY (recording_id) REFERENCES audio_recordings(recording_id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS iot_devices (
            device_id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            device_identifier TEXT UNIQUE NOT NULL,
            device_name TEXT NOT NULL DEFAULT 'Novelist Safety Band',
            firmware_version TEXT NOT NULL DEFAULT '1.2.0',
            mode TEXT NOT NULL DEFAULT 'simulation' CHECK(mode IN ('simulation', 'real')),
            monitoring_enabled INTEGER NOT NULL DEFAULT 1,
            fall_detection_enabled INTEGER NOT NULL DEFAULT 1,
            fall_countdown_seconds INTEGER NOT NULL DEFAULT 20,
            real_alerts_consented INTEGER NOT NULL DEFAULT 0,
            paired_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS iot_device_status (
            device_id INTEGER PRIMARY KEY,
            connection_status TEXT NOT NULL DEFAULT 'connected' CHECK(connection_status IN ('connected', 'disconnected', 'reconnecting')),
            ble_rssi INTEGER NOT NULL DEFAULT -58,
            battery_percent INTEGER NOT NULL DEFAULT 88 CHECK(battery_percent BETWEEN 0 AND 100),
            is_charging INTEGER NOT NULL DEFAULT 0,
            recording_state TEXT NOT NULL DEFAULT 'idle' CHECK(recording_state IN ('idle', 'recording', 'saved', 'failed')),
            sos_state TEXT NOT NULL DEFAULT 'inactive' CHECK(sos_state IN ('inactive', 'countdown', 'pending', 'awaiting_confirmation', 'sending', 'sent', 'failed', 'cancelled')),
            fall_state TEXT NOT NULL DEFAULT 'monitoring' CHECK(fall_state IN ('monitoring', 'possible_fall', 'cancelled', 'alert_triggered')),
            last_sync_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (device_id) REFERENCES iot_devices(device_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS iot_events (
            event_id INTEGER PRIMARY KEY AUTOINCREMENT,
            device_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            event_type TEXT NOT NULL,
            source_mode TEXT NOT NULL DEFAULT 'simulation' CHECK(source_mode IN ('simulation', 'real')),
            status TEXT NOT NULL DEFAULT 'pending',
            delivery_status TEXT NOT NULL DEFAULT 'pending',
            summary TEXT NOT NULL DEFAULT '',
            payload_json TEXT NOT NULL DEFAULT '{}',
            incident_id INTEGER,
            recording_id INTEGER,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (device_id) REFERENCES iot_devices(device_id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
            FOREIGN KEY (incident_id) REFERENCES incidents(incident_id) ON DELETE SET NULL,
            FOREIGN KEY (recording_id) REFERENCES audio_recordings(recording_id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS phone_pairings (
            pairing_id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            device_id INTEGER NOT NULL,
            pairing_code TEXT UNIQUE NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'paired', 'revoked', 'expired')),
            phone_name TEXT DEFAULT '',
            phone_platform TEXT DEFAULT 'mobile',
            remote_recording_enabled INTEGER NOT NULL DEFAULT 0,
            mic_permission_status TEXT NOT NULL DEFAULT 'unknown',
            last_connected_at TEXT,
            expires_at TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
            FOREIGN KEY (device_id) REFERENCES iot_devices(device_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS remote_recording_sessions (
            session_id TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL,
            device_id INTEGER NOT NULL,
            command_id TEXT UNIQUE NOT NULL,
            source TEXT NOT NULL DEFAULT 'website_3d_band',
            status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN ('requested', 'recording', 'stopping', 'uploading', 'transcribing', 'completed', 'failed', 'rejected')),
            error_message TEXT DEFAULT '',
            recording_id INTEGER,
            transcript TEXT DEFAULT '',
            ai_analysis_json TEXT DEFAULT '',
            duration_seconds INTEGER NOT NULL DEFAULT 0,
            started_at TEXT DEFAULT CURRENT_TIMESTAMP,
            stopped_at TEXT,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
            FOREIGN KEY (device_id) REFERENCES iot_devices(device_id) ON DELETE CASCADE,
            FOREIGN KEY (recording_id) REFERENCES audio_recordings(recording_id) ON DELETE SET NULL
        );
        """
    )

    # Seed supportive messages if empty
    if cur.execute("SELECT COUNT(*) FROM supportive_messages").fetchone()[0] == 0:
        messages = [
            ("You are not alone.", "comfort"),
            ("Abuse is never your fault.", "validation"),
            ("You deserve to feel safe.", "safety"),
            ("Being hurt by someone you love does not make the abuse acceptable.", "validation"),
            ("You do not need to justify your pain to anyone.", "validation"),
            ("You deserve respect, kindness, and dignity.", "dignity"),
            ("Healing takes time. Be patient with yourself.", "healing"),
            ("You are allowed to ask for help.", "empowerment"),
            ("Victims of abuse can be women or men.", "inclusivity"),
            ("Men can also experience domestic violence, emotional abuse, and physical abuse.", "inclusivity"),
            ("Being a man does not mean you must silently endure abuse.", "inclusivity"),
            ("Love should never require fear.", "safety"),
            ("You are not responsible for changing your abuser.", "empowerment"),
        ]
        cur.executemany(
            "INSERT INTO supportive_messages (message_content, category) VALUES (?, ?)",
            messages,
        )

    # Seed demo user and realistic simulated scenarios (A, B, D) if empty
    if cur.execute("SELECT COUNT(*) FROM users WHERE username = 'demo_reader'").fetchone()[0] == 0:
        cur.execute(
            """
            INSERT INTO users (name, email, username, password_hash, secret_access_password_hash)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                "Alex Tan (Demo)",
                "demo@novelist.example",
                "demo_reader",
                hash_password("ReaderPassword123!"),
                hash_password("safeplace"),
            ),
        )
        demo_uid = cur.lastrowid

        # Scenario A: Psychological Abuse
        cur.execute(
            """
            INSERT INTO incidents (user_id, incident_type, description, notes, detected_phrases,
                                   incident_date, incident_time, severity, detection_confidence, reporting_status, is_demo)
            VALUES (?, 'psychological', ?, ?, ?, '2026-11-28', '21:15', 'high', 0.86, 'private', 1)
            """,
            (
                demo_uid,
                "[SIMULATED DEMO - Scenario A] Repeated verbal humiliation and coercive control detected during evening argument.",
                "Kept as private documentation for now.",
                "worthless, useless, nobody wants you, you cannot do anything without me",
            ),
        )
        inc_a = cur.lastrowid
        cur.executemany(
            "INSERT INTO detection_indicators (incident_id, indicator_type, indicator_description, confidence_score) VALUES (?, ?, ?, ?)",
            [
                (inc_a, "humiliation_language", "Detected degrading terms: 'worthless', 'useless'", 0.88),
                (inc_a, "repeated_pattern", "Multiple harmful statements within 90 seconds", 0.84),
                (inc_a, "coercive_control", "Isolating phrase: 'nobody wants you'", 0.86),
            ],
        )
        cur.execute(
            """
            INSERT INTO audio_recordings (user_id, incident_id, title, file_reference, duration,
                                          recording_date, recording_time, recording_status, transcription, notes)
            VALUES (?, ?, ?, 'demo_scenario_a.wav', '01:12', '2026-11-28', '21:15', 'encrypted_demo', ?, ?)
            """,
            (
                demo_uid,
                inc_a,
                "Silent Session #101 (Demo)",
                "You are so useless and worthless. Nobody wants you, you cannot do anything without me.",
                "Simulated Scenario A transcript.",
            ),
        )

        # Scenario B: Physical Abuse Indicators
        cur.execute(
            """
            INSERT INTO incidents (user_id, incident_type, description, notes, detected_phrases,
                                   incident_date, incident_time, severity, detection_confidence, reporting_status, is_demo)
            VALUES (?, 'physical', ?, ?, ?, '2026-11-30', '23:40', 'critical', 0.92, 'prepared', 1)
            """,
            (
                demo_uid,
                "[SIMULATED DEMO - Scenario B] Sudden impact-like noise followed by screaming and explicit physical threat.",
                "Emergency report prepared; awaiting user confirmation.",
                "I will hurt you, you will regret this",
            ),
        )
        inc_b = cur.lastrowid
        cur.executemany(
            "INSERT INTO detection_indicators (incident_id, indicator_type, indicator_description, confidence_score) VALUES (?, ?, ?, ?)",
            [
                (inc_b, "sudden_impact_noise", "Sudden loud acoustic spike (+28 dB) consistent with impact", 0.91),
                (inc_b, "vocal_intensity_spike", "Sustained shouting / screaming pitch shift", 0.90),
                (inc_b, "violent_threat", "Threatening phrase: 'I will hurt you'", 0.95),
            ],
        )
        cur.execute(
            """
            INSERT INTO audio_recordings (user_id, incident_id, title, file_reference, duration,
                                          recording_date, recording_time, recording_status, transcription, notes)
            VALUES (?, ?, ?, 'demo_scenario_b.wav', '00:48', '2026-11-30', '23:40', 'encrypted_demo', ?, ?)
            """,
            (
                demo_uid,
                inc_b,
                "Silent Session #102 (Demo)",
                "[LOUD IMPACT SOUND] Stop! Don't come near me! — I will hurt you, you will regret this!",
                "Simulated Scenario B transcript.",
            ),
        )
        cur.execute(
            """
            INSERT INTO reports (incident_id, user_id, submission_status, submission_reference)
            VALUES (?, ?, 'prepared', 'NOV-DEMO-2026-002')
            """,
            (inc_b, demo_uid),
        )

        # Scenario D: Male Abuse Victim
        cur.execute(
            """
            INSERT INTO incidents (user_id, incident_type, description, notes, detected_phrases,
                                   incident_date, incident_time, severity, detection_confidence, reporting_status, is_demo)
            VALUES (?, 'psychological', ?, ?, ?, '2026-12-01', '09:10', 'high', 0.85, 'private', 1)
            """,
            (
                demo_uid,
                "[SIMULATED DEMO - Scenario D] Male victim experiencing verbal humiliation and threats of physical harm.",
                "Demonstrates gender-inclusive documentation and support.",
                "pathetic, nobody will believe a man, I will make you suffer",
            ),
        )

        # Trusted Contacts
        cur.executemany(
            """
            INSERT INTO trusted_contacts (user_id, contact_name, phone_number, relationship, notification_preference, priority, exclude_abuser_linked)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (demo_uid, "Sarah Lim (Demo)", "+6012-3456789", "Friend", "sms", "primary", 0),
                (demo_uid, "Daniel Tan (Demo)", "+6019-8765432", "Sibling", "call", "secondary", 0),
            ],
        )

    # Ensure demo_reader has seeded daily check-ins and safety preferences
    demo_row = cur.execute("SELECT user_id FROM users WHERE username = 'demo_reader'").fetchone()
    if demo_row:
        d_uid = demo_row[0]
        if cur.execute("SELECT COUNT(*) FROM daily_checkins WHERE user_id = ?", (d_uid,)).fetchone()[0] == 0:
            cur.executemany(
                """
                INSERT INTO daily_checkins (user_id, checkin_date, mood, stress_level, reflection_note)
                VALUES (?, ?, ?, ?, ?)
                """,
                [
                    (d_uid, "2026-11-28", "anxious", 68, "Argument with fiancé about checking my phone."),
                    (d_uid, "2026-11-29", "calm", 42, "Spent afternoon at sister's house; felt calmer."),
                    (d_uid, "2026-11-30", "hurt", 86, "Loud shouting and threats late at night."),
                    (d_uid, "2026-12-01", "overwhelmed", 78, "Still shaken after yesterday; kept notes private."),
                    (d_uid, "2026-12-02", "anxious", 64, "Trying to keep things quiet at home."),
                ],
            )
        cur.execute(
            """
            INSERT OR IGNORE INTO user_safety_preferences (user_id, auto_alert_on_zero_hearts, last_known_hearts)
            VALUES (?, 0, 2)
            """,
            (d_uid,),
        )

    conn.commit()
    conn.close()
