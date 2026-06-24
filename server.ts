import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import multer from 'multer';
import { query, initDB } from './db.js';
import crypto from 'crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.join(__dirname, 'uploads');

// Ensure directories exist
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR);
}


async function startServer() {
  // Initialize Database
  try {
    await initDB();
  } catch (err) {
    console.error('Failed to initialize database:', err);
  }

  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: { origin: "*" }
  });

  app.use(express.json());
  app.use('/uploads', express.static(UPLOADS_DIR));

  // Multer config
  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, UPLOADS_DIR);
    },
    filename: (req, file, cb) => {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
      cb(null, uniqueSuffix + '-' + file.originalname);
    }
  });
  const upload = multer({ storage });

  // Request logger
  app.use((req, res, next) => {
    console.log(`${req.method} ${req.url}`);
    next();
  });

  // API Routes
  app.post('/api/auth/login', async (req, res) => {
    const { familyName, password } = req.body;
    try {
      const result = await query('SELECT * FROM families WHERE name = $1', [familyName]);
      const family = result.rows[0];
      
      if (family && family.password === password) {
        const { password: _, ...safeFamily } = family;
        res.json({ success: true, family: safeFamily });
      } else {
        res.status(401).json({ error: 'Invalid family name or password' });
      }
    } catch (err) {
      res.status(500).json({ error: 'Database error' });
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    const { familyName, password, settings } = req.body;
    try {
      const checkResult = await query('SELECT id FROM families WHERE name = $1', [familyName]);
      if (checkResult.rows.length > 0) {
        return res.status(400).json({ error: 'Family name already taken' });
      }

      const insertResult = await query(
        'INSERT INTO families (name, password, settings) VALUES ($1, $2, $3) RETURNING id',
        [familyName, password, settings ? JSON.stringify(settings) : JSON.stringify({ parentPin: '1234' })]
      );
      const familyId = insertResult.rows[0].id;

      // Add default head of house
      await query(
        'INSERT INTO family_members (family_id, name, role) VALUES ($1, $2, $3)',
        [familyId, 'Head of House', 'admin']
      );

      res.json({ success: true });
    } catch (err) {
      console.error('Registration error:', err);
      res.status(500).json({ error: 'Database error' });
    }
  });

  app.get('/api/data/:familyName', async (req, res) => {
    const { familyName } = req.params;
    try {
      const familyResult = await query('SELECT * FROM families WHERE name = $1', [familyName]);
      const family = familyResult.rows[0];
      
      if (!family) {
        return res.status(404).json({ error: 'Family not found' });
      }

      const familyId = family.id;

      // Fetch all related data
      const [chores, groceries, meals, budget, documents, members] = await Promise.all([
        query('SELECT * FROM chores WHERE family_id = $1', [familyId]),
        query('SELECT * FROM groceries WHERE family_id = $1', [familyId]),
        query('SELECT * FROM meals WHERE family_id = $1', [familyId]),
        query('SELECT * FROM budget WHERE family_id = $1', [familyId]),
        query('SELECT * FROM documents WHERE family_id = $1', [familyId]),
        query('SELECT * FROM family_members WHERE family_id = $1', [familyId])
      ]);

      res.json({
        name: family.name,
        settings: family.settings,
        chores: chores.rows,
        groceries: groceries.rows,
        meals: meals.rows,
        budget: budget.rows,
        documents: documents.rows,
        family: members.rows
      });
    } catch (err) {
      res.status(500).json({ error: 'Database error' });
    }
  });

  app.post('/api/update/:familyName', async (req, res) => {
    const { key, value } = req.body;
    const { familyName } = req.params;
    
    try {
      const familyResult = await query('SELECT id FROM families WHERE name = $1', [familyName]);
      const family = familyResult.rows[0];
      
      if (!family) {
        return res.status(400).json({ error: 'Invalid family' });
      }

      const familyId = family.id;

      if (key === 'settings') {
        await query('UPDATE families SET settings = $1 WHERE id = $2', [value, familyId]);
      } else if (key === 'chores') {
        await query('DELETE FROM chores WHERE family_id = $1', [familyId]);
        for (const item of value) {
          await query(
            'INSERT INTO chores (id, family_id, title, completed, assignee_id, due_date, category) VALUES ($1, $2, $3, $4, $5, $6, $7)',
            [item.id || crypto.randomUUID(), familyId, item.title, item.completed || false, item.assigneeId || null, item.dueDate || null, item.category || null]
          );
        }
      } else if (key === 'groceries') {
        await query('DELETE FROM groceries WHERE family_id = $1', [familyId]);
        for (const item of value) {
          await query(
            'INSERT INTO groceries (id, family_id, text, bought, date) VALUES ($1, $2, $3, $4, $5)',
            [item.id || crypto.randomUUID(), familyId, item.text, item.bought || false, item.date || null]
          );
        }
      } else if (key === 'meals') {
        await query('DELETE FROM meals WHERE family_id = $1', [familyId]);
        for (const item of value) {
          await query(
            'INSERT INTO meals (id, family_id, type, data) VALUES ($1, $2, $3, $4)',
            [item.id || crypto.randomUUID(), familyId, item.type, item.data || null]
          );
        }
      } else if (key === 'budget') {
        await query('DELETE FROM budget WHERE family_id = $1', [familyId]);
        for (const item of value) {
          await query(
            'INSERT INTO budget (id, family_id, title, amount, category, date, member_id) VALUES ($1, $2, $3, $4, $5, $6, $7)',
            [item.id || crypto.randomUUID(), familyId, item.title, item.amount, item.category || null, item.date || null, item.memberId || null]
          );
        }
      } else if (key === 'family') {
        await query('DELETE FROM family_members WHERE family_id = $1', [familyId]);
        for (const item of value) {
          await query(
            'INSERT INTO family_members (id, family_id, name, role, photo_url, birthday) VALUES ($1, $2, $3, $4, $5, $6)',
            [item.id || crypto.randomUUID(), familyId, item.name || '', item.role || 'member', item.photo_url || item.photoUrl || null, item.birthday || null]
          );
        }
      }

      io.emit(`data-updated-${familyName}`, { key, value });
      res.json({ success: true });
    } catch (err) {
      console.error('Update error:', err);
      res.status(500).json({ error: 'Database error' });
    }
  });

  app.post('/api/upload/:familyName', upload.single('file'), (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    const fileUrl = `/uploads/${req.file.filename}`;
    res.json({ success: true, fileUrl, originalName: req.file.originalname });
  });

  // Socket logic
  io.on('connection', (socket) => {
    console.log('Client connected');
    socket.on('disconnect', () => console.log('Client disconnected'));
  });

  // Vite middleware
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
