const express = require('express');
const cors = require('cors');
const Database = require('better-sqlite3');
const path = require('path');

const app = express();
const PORT = 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Database Connection
const dbPath = path.resolve(__dirname, '../database.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL'); // Highly recommended for concurrent reads/writes

const VALID_CATEGORIES = [
    'deactivation', 'commission_change', 'payment_delay', 'account_issue', 'other'
];

// Helper function to fetch a record by ID
const getGrievanceById = (id) => {
    return db.prepare('SELECT * FROM grievances WHERE id = ?').get(id);
};

// 1. GET /grievances
app.get('/grievances', (req, res) => {
    try {
        const { worker_id } = req.query;
        let rows;

        if (worker_id) {
            const stmt = db.prepare('SELECT * FROM grievances WHERE worker_id = ? ORDER BY created_at DESC');
            rows = stmt.all(worker_id);
        } else {
            const stmt = db.prepare('SELECT * FROM grievances ORDER BY created_at DESC');
            rows = stmt.all();
        }

        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// 2. POST /grievances
app.post('/grievances', (req, res) => {
    try {
        const { worker_id, platform, category, description } = req.body;

        if (!worker_id || !platform || !category || !description) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        if (!VALID_CATEGORIES.includes(category)) {
            return res.status(400).json({ 
                error: `Invalid category. Must be one of: ${VALID_CATEGORIES.join(', ')}` 
            });
        }

        const stmt = db.prepare(`
            INSERT INTO grievances (worker_id, platform, category, description, status, tag, created_at)
            VALUES (?, ?, ?, ?, 'open', NULL, datetime('now'))
        `);
        
        const info = stmt.run(worker_id, platform, category, description);
        const newRecord = getGrievanceById(info.lastInsertRowid);
        
        res.status(201).json(newRecord);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// 3. PATCH /grievances/:id/escalate
app.patch('/grievances/:id/escalate', (req, res) => {
    try {
        const stmt = db.prepare(`UPDATE grievances SET status = 'escalated' WHERE id = ?`);
        const info = stmt.run(req.params.id);

        if (info.changes === 0) return res.status(404).json({ error: 'Grievance not found' });
        
        res.json(getGrievanceById(req.params.id));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// 4. PATCH /grievances/:id/resolve
app.patch('/grievances/:id/resolve', (req, res) => {
    try {
        const stmt = db.prepare(`UPDATE grievances SET status = 'resolved' WHERE id = ?`);
        const info = stmt.run(req.params.id);

        if (info.changes === 0) return res.status(404).json({ error: 'Grievance not found' });
        
        res.json(getGrievanceById(req.params.id));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// 5. PATCH /grievances/:id/tag
app.patch('/grievances/:id/tag', (req, res) => {
    try {
        const { tag } = req.body;

        if (typeof tag !== 'string') {
            return res.status(400).json({ error: 'Tag must be a string' });
        }

        const stmt = db.prepare(`UPDATE grievances SET tag = ? WHERE id = ?`);
        const info = stmt.run(tag, req.params.id);

        if (info.changes === 0) return res.status(404).json({ error: 'Grievance not found' });
        
        res.json(getGrievanceById(req.params.id));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Start Server
app.listen(PORT, () => {
    console.log(`FairGig Grievance Service running on http://localhost:${PORT}`);
});

// Graceful shutdown for database connection
process.on('SIGINT', () => {
    db.close();
    process.exit();
});