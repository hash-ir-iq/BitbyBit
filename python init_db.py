import sqlite3
import os
from datetime import datetime, timedelta

# --- CONFIGURATION ---
DB_PATH = './database.db'

# 1 & 2. EXACT SQL SCHEMA
SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('worker','verifier','advocate')),
    city_zone TEXT NOT NULL DEFAULT 'Lahore-Central',
    category TEXT NOT NULL DEFAULT 'ride-hailing'
);

CREATE TABLE IF NOT EXISTS shifts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    worker_id INTEGER NOT NULL REFERENCES users(id),
    platform TEXT NOT NULL,
    shift_date TEXT NOT NULL,
    hours_worked REAL NOT NULL,
    gross_earned REAL NOT NULL,
    platform_deduction REAL NOT NULL,
    net_received REAL NOT NULL,
    verification_status TEXT NOT NULL DEFAULT 'unverified'
        CHECK(verification_status IN ('unverified','pending','verified','flagged'))
);

CREATE TABLE IF NOT EXISTS grievances (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    worker_id INTEGER NOT NULL,
    platform TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    tag TEXT DEFAULT NULL,
    status TEXT NOT NULL DEFAULT 'open'
        CHECK(status IN ('open','escalated','resolved')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
"""

def init_database():
    # Setup dynamic dates for a realistic 6-week spread
    now = datetime.now()
    def get_date(days_ago):
        return (now - timedelta(days=days_ago)).strftime('%Y-%m-%d')

    # --- SEED DATA ---
    users_data = [
        (1, 'Ali', 'worker', 'Lahore-Central', 'ride-hailing'),
        (2, 'Sara', 'worker', 'Lahore-Central', 'ride-hailing'),
        (3, 'Umar', 'verifier', 'Lahore-Central', 'ride-hailing'),
        (4, 'Fatima', 'advocate', 'Lahore-Central', 'ride-hailing')
    ]

    # Shift Data constraints met:
    # a) Shifts 5 & 6 have >28% deduction
    # b) Ali (id=1) has a massive income drop in recent 4 vs prior 4
    # c) Shifts 1, 2, 3 are verified
    shifts_data = [
        # Worker 1 (Ali) - Prior 4 Shifts: High income baseline (Net: 8800)
        (1, 1, 'Careem', get_date(40), 8.0, 3000.0, 600.0, 2400.0, 'verified'),
        (2, 1, 'Bykea', get_date(35), 8.0, 2800.0, 560.0, 2240.0, 'verified'),
        (3, 1, 'Foodpanda', get_date(30), 8.0, 3200.0, 640.0, 2560.0, 'verified'), 
        (4, 1, 'Bykea', get_date(28), 6.0, 2000.0, 400.0, 1600.0, 'unverified'),
        
        # Worker 1 (Ali) - Recent 4 Shifts: Severe income drop + Anomalies (Net: 3360)
        (5, 1, 'Careem', get_date(20), 8.0, 2000.0, 700.0, 1300.0, 'pending'),     # Anomaly: 35% deduction
        (6, 1, 'Foodpanda', get_date(15), 5.0, 1000.0, 300.0, 700.0, 'flagged'),   # Anomaly: 30% deduction
        (7, 1, 'Bykea', get_date(10), 4.0, 800.0, 160.0, 640.0, 'unverified'),
        (8, 1, 'Careem', get_date(2), 5.0, 900.0, 180.0, 720.0, 'unverified'),
        
        # Worker 2 (Sara) - 4 Normal baseline shifts
        (9, 2, 'Bykea', get_date(25), 8.0, 2500.0, 500.0, 2000.0, 'unverified'),
        (10, 2, 'Careem', get_date(18), 7.0, 2200.0, 440.0, 1760.0, 'pending'),
        (11, 2, 'Foodpanda', get_date(12), 6.5, 2000.0, 400.0, 1600.0, 'unverified'),
        (12, 2, 'Bykea', get_date(5), 8.0, 2600.0, 520.0, 2080.0, 'unverified'),
    ]

    grievances_data = [
        (1, 1, 'Careem', 'commission_change', 'Deduction jumped to 35% without notice.', 'urgent', 'escalated', get_date(19)),
        (2, 1, 'Foodpanda', 'payment_delay', 'Last week payment is completely missing from ledger.', None, 'open', get_date(14)),
        (3, 2, 'Bykea', 'deactivation', 'Account suspended randomly during peak hours.', 'critical', 'resolved', get_date(22)),
        (4, 2, 'Careem', 'account_issue', 'Cannot update my registered phone number.', None, 'open', get_date(10)),
        (5, 1, 'Bykea', 'other', 'The routing algorithm is calculating incorrect distances.', 'bug', 'resolved', get_date(5))
    ]

    # --- EXECUTION ---
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.cursor()
        
        # Build schema
        cursor.executescript(SCHEMA_SQL)
        
        # Insert data
        cursor.executemany(
            "INSERT OR IGNORE INTO users (id, name, role, city_zone, category) VALUES (?, ?, ?, ?, ?)", 
            users_data
        )
        cursor.executemany(
            "INSERT OR IGNORE INTO shifts (id, worker_id, platform, shift_date, hours_worked, gross_earned, platform_deduction, net_received, verification_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", 
            shifts_data
        )
        cursor.executemany(
            "INSERT OR IGNORE INTO grievances (id, worker_id, platform, category, description, tag, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 
            grievances_data
        )
        
        conn.commit()

    # 4. Success Output
    print("Database initialized successfully.")

if __name__ == "__main__":
    init_database()