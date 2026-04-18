from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import List, Dict, Any, Literal
import sqlite3
import statistics
import datetime

# --- CONFIGURATION ---
DB_PATH = "../database.db"

app = FastAPI(title="FairGig Service")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- DATABASE DEPENDENCY ---
def get_db():
    """Yields a configured SQLite connection and ensures it closes."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()

# --- PYDANTIC MODELS ---
class ShiftCreate(BaseModel):
    worker_id: int
    platform: str
    shift_date: str
    hours_worked: float
    gross_earned: float
    platform_deduction: float
    net_received: float

class ShiftStatusUpdate(BaseModel):
    status: Literal['unverified', 'pending', 'verified', 'flagged']

class ShiftInput(BaseModel):
    id: int
    shift_date: str
    hours_worked: float
    gross_earned: float
    platform_deduction: float
    net_received: float

class AnomalyDetectRequest(BaseModel):
    worker_id: int
    shifts: List[ShiftInput]

# --- ENDPOINTS ---

@app.get("/shifts/{worker_id}")
def get_worker_shifts(worker_id: int, db: sqlite3.Connection = Depends(get_db)):
    shifts = db.execute("SELECT * FROM shifts WHERE worker_id = ?", (worker_id,)).fetchall()
    return [dict(row) for row in shifts]

@app.post("/shifts")
def create_shift(shift: ShiftCreate, db: sqlite3.Connection = Depends(get_db)):
    cursor = db.cursor()
    cursor.execute("""
        INSERT INTO shifts (worker_id, platform, shift_date, hours_worked, gross_earned, platform_deduction, net_received, verification_status)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'unverified')
        RETURNING *
    """, (shift.worker_id, shift.platform, shift.shift_date, shift.hours_worked, 
          shift.gross_earned, shift.platform_deduction, shift.net_received))
    new_shift = cursor.fetchone()
    db.commit()
    return dict(new_shift)

@app.patch("/shifts/{shift_id}/status")
def update_shift_status(shift_id: int, update: ShiftStatusUpdate, db: sqlite3.Connection = Depends(get_db)):
    cursor = db.cursor()
    cursor.execute("""
        UPDATE shifts 
        SET verification_status = ? 
        WHERE id = ? 
        RETURNING *
    """, (update.status, shift_id))
    updated_shift = cursor.fetchone()
    if not updated_shift:
        raise HTTPException(status_code=404, detail="Shift not found")
    db.commit()
    return dict(updated_shift)

@app.get("/analytics/worker/{worker_id}")
def get_worker_analytics(worker_id: int, db: sqlite3.Connection = Depends(get_db)):
    # 1. Weekly Totals (Last 8 weeks)
    weekly = db.execute("""
        SELECT date(shift_date, 'weekday 0', '-6 days') as week_start,
               SUM(net_received) as total_net,
               SUM(hours_worked) as hours
        FROM shifts
        WHERE worker_id = ? AND shift_date >= date('now', '-8 weeks')
        GROUP BY week_start
        ORDER BY week_start DESC
    """, (worker_id,)).fetchall()

    # 2. Effective Hourly Rate
    rates = db.execute("""
        SELECT shift_date, (net_received * 1.0 / NULLIF(hours_worked, 0)) as rate
        FROM shifts
        WHERE worker_id = ? AND hours_worked > 0
        ORDER BY shift_date DESC
    """, (worker_id,)).fetchall()

    # 3. Platform Breakdown
    platforms = db.execute("""
        SELECT platform,
               SUM(net_received) as total_net,
               AVG((platform_deduction * 100.0) / NULLIF(gross_earned, 0)) as avg_commission_pct
        FROM shifts
        WHERE worker_id = ?
        GROUP BY platform
    """, (worker_id,)).fetchall()

    # 4. City Median Net (Complex Window Function SQL Calculation)
    median_row = db.execute("""
        WITH WorkerCategory AS (
            SELECT category FROM users WHERE id = ?
        ),
        CategoryShifts AS (
            SELECT s.net_received,
                   ROW_NUMBER() OVER (ORDER BY s.net_received) as rn,
                   COUNT(*) OVER () as cnt
            FROM shifts s
            JOIN users u ON s.worker_id = u.id
            WHERE u.category = (SELECT category FROM WorkerCategory)
        )
        SELECT AVG(net_received) as median_net
        FROM CategoryShifts
        WHERE rn IN ((cnt + 1) / 2, (cnt + 2) / 2)
    """, (worker_id,)).fetchone()

    return {
        "weekly_totals": [dict(r) for r in weekly],
        "effective_hourly_rate": [dict(r) for r in rates],
        "platform_breakdown": {r["platform"]: {"total_net": r["total_net"], "avg_commission_pct": r["avg_commission_pct"]} for r in platforms},
        "city_median_net": median_row["median_net"] if median_row and median_row["median_net"] is not None else 0.0
    }

@app.get("/analytics/advocate")
def get_advocate_analytics(db: sqlite3.Connection = Depends(get_db)):
    # 1. Commission Trends (Last 6 Months)
    trends = db.execute("""
        SELECT platform,
               strftime('%Y-%m', shift_date) as month,
               AVG((platform_deduction * 100.0) / NULLIF(gross_earned, 0)) as avg_commission_pct
        FROM shifts
        WHERE shift_date >= date('now', '-6 months')
        GROUP BY platform, month
        ORDER BY month DESC, platform
    """).fetchall()

    # 2. Vulnerability Flags (Drop > 20% MoM)
    flags = db.execute("""
        WITH MonthlyStats AS (
            SELECT worker_id,
                   SUM(CASE WHEN strftime('%Y-%m', shift_date) = strftime('%Y-%m', 'now') THEN net_received ELSE 0 END) as this_month,
                   SUM(CASE WHEN strftime('%Y-%m', shift_date) = strftime('%Y-%m', 'now', '-1 month') THEN net_received ELSE 0 END) as last_month
            FROM shifts
            GROUP BY worker_id
        )
        SELECT m.worker_id, u.name, m.this_month, m.last_month,
               ((m.last_month - m.this_month) * 100.0 / m.last_month) as drop_pct
        FROM MonthlyStats m
        JOIN users u ON m.worker_id = u.id
        WHERE m.last_month > 0 AND m.this_month < (0.8 * m.last_month)
    """).fetchall()

    return {
        "commission_trends": [dict(r) for r in trends],
        "vulnerability_flags": [dict(r) for r in flags],
        "top_complaint_count": 0
    }

@app.post("/anomaly/detect")
def detect_anomalies(request: AnomalyDetectRequest):
    shifts = request.shifts
    if not shifts:
        return {"anomalies": []}

    anomalies = []
    
    # Pre-calculate distributions
    commissions = [(s.platform_deduction / s.gross_earned * 100) if s.gross_earned > 0 else 0 for s in shifts]
    rates = [(s.net_received / s.hours_worked) if s.hours_worked > 0 else 0 for s in shifts]

    mean_comm = statistics.mean(commissions) if commissions else 0
    stdev_comm = statistics.stdev(commissions) if len(commissions) > 1 else 0
    mean_rate = statistics.mean(rates) if rates else 0

    # Rule A & B evaluation
    for idx, s in enumerate(shifts):
        comm_pct = commissions[idx]
        rate = rates[idx]

        if stdev_comm > 0 and comm_pct > (mean_comm + 2 * stdev_comm):
            anomalies.append({
                "shift_id": s.id,
                "shift_date": s.shift_date,
                "type": "HIGH_DEDUCTION",
                "explanation": f"Your deduction on {s.shift_date} was {comm_pct:.1f}%, which is unusually high compared to your average of {mean_comm:.1f}%."
            })

        if mean_rate > 0 and rate < (0.5 * mean_rate):
            anomalies.append({
                "shift_id": s.id,
                "shift_date": s.shift_date,
                "type": "LOW_INCOME_HOURS",
                "explanation": f"Your hourly earnings on {s.shift_date} dropped to {rate:.2f}/hr, less than half of your usual {mean_rate:.2f}/hr."
            })

    # Rule C evaluation (Income Drop logic)
    sorted_shifts = sorted(shifts, key=lambda x: x.shift_date, reverse=True)
    if len(sorted_shifts) >= 8:
        recent_4 = sorted_shifts[:4]
        prev_4 = sorted_shifts[4:8]
        
        recent_net = sum(s.net_received for s in recent_4)
        prev_net = sum(s.net_received for s in prev_4)

        if prev_net > 0 and recent_net < (0.8 * prev_net):
            drop_pct = ((prev_net - recent_net) / prev_net) * 100
            target_shift = recent_4[0]
            anomalies.append({
                "shift_id": target_shift.id,
                "shift_date": target_shift.shift_date,
                "type": "INCOME_DROP",
                "explanation": f"Your total net income plummeted by {drop_pct:.1f}% across your last 4 shifts compared to the 4 before them."
            })

    return {"anomalies": anomalies}

@app.get("/certificate/{worker_id}")
def generate_certificate(worker_id: int, from_date: str, to_date: str, db: sqlite3.Connection = Depends(get_db)):
    data = db.execute("""
        SELECT u.name as worker_name,
               SUM(s.gross_earned) as total_gross,
               SUM(s.platform_deduction) as total_deductions,
               SUM(s.net_received) as total_net,
               COUNT(s.id) as shift_count
        FROM shifts s
        JOIN users u ON s.worker_id = u.id
        WHERE s.worker_id = ? AND s.verification_status = 'verified'
          AND s.shift_date BETWEEN ? AND ?
        GROUP BY u.name
    """, (worker_id, from_date, to_date)).fetchone()

    if not data:
        raise HTTPException(status_code=404, detail="No verified shifts found for the given criteria.")

    result = dict(data)
    result.update({
        "date_range_from": from_date,
        "date_range_to": to_date
    })
    return result

"""
--- README ---
FairGig Microservice
This FastAPI application acts as the backend engine for the FairGig platform. It exposes RESTful 
endpoints for logging shifts, querying complex worker analytics, computing systemic advocate 
trends, and detecting financial anomalies without external ML dependencies. It connects to a 
shared SQLite database and leverages native SQL features like Common Table Expressions (CTEs) 
and Window Functions to execute robust statistical aggregations instantly. To run: install the 
requirements, ensure the database schema exists at `../database.db`, and execute 
`uvicorn main:app --reload --port 8000`.
"""