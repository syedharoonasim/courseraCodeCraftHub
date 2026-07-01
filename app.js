const express = require('express');
const { promises: fs } = require('fs');
const path = require('path');

const DATA_FILE = path.resolve(__dirname, 'courses.json');
const ALLOWED_STATUSES = ['Not Started', 'In Progress', 'Completed'];

const app = express();
app.use(express.json());

async function ensureDataFile() {
  try {
    await fs.access(DATA_FILE);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      await fs.writeFile(DATA_FILE, '[]', 'utf8');
      console.log(`Created new data file at ${DATA_FILE}`);
    } else {
      throw err;
    }
  }
}

async function readCourses() {
  try {
    const data = await fs.readFile(DATA_FILE, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      await ensureDataFile();
      return [];
    }
    throw err;
  }
}

async function writeCourses(courses) {
  const tmpPath = DATA_FILE + '.tmp';
  const data = JSON.stringify(courses, null, 2);
  await fs.writeFile(tmpPath, data, 'utf8');
  await fs.rename(tmpPath, DATA_FILE);
}

function isValidDateYYYYMMDD(dateStr) {
  if (typeof dateStr !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const d = new Date(dateStr);
  return !Number.isNaN(d.getTime()) && dateStr === d.toISOString().slice(0, 10);
}

function validateCoursePayload(payload, isCreate) {
  const errors = [];
  if (!payload || typeof payload !== 'object') {
    errors.push('Missing or invalid payload');
    return { ok: false, errors };
  }
  if (isCreate) {
    if (typeof payload.name !== 'string' || payload.name.trim() === '') errors.push('name is required');
    if (typeof payload.description !== 'string' || payload.description.trim() === '') errors.push('description is required');
    if (typeof payload.target_date !== 'string' || !isValidDateYYYYMMDD(payload.target_date)) errors.push('target_date is required and must be in YYYY-MM-DD format');
    if (typeof payload.status !== 'string' || !ALLOWED_STATUSES.includes(payload.status)) errors.push('status must be one of: Not Started, In Progress, Completed');
  } else {
    if (payload.name !== undefined && (typeof payload.name !== 'string' || payload.name.trim() === '')) errors.push('name is invalid');
    if (payload.description !== undefined && (typeof payload.description !== 'string' || payload.description.trim() === '')) errors.push('description is invalid');
    if (payload.target_date !== undefined && !isValidDateYYYYMMDD(payload.target_date)) errors.push('target_date must be in YYYY-MM-DD format');
    if (payload.status !== undefined && !ALLOWED_STATUSES.includes(payload.status)) errors.push('status must be one of: Not Started, In Progress, Completed');
  }
  return { ok: errors.length === 0, errors };
}

const router = express.Router();

// --- CRUD: CREATE ---
router.post('/courses', async (req, res) => {
  try {
    const payload = req.body;
    const { ok, errors } = validateCoursePayload(payload, true);
    if (!ok) return res.status(400).json({ error: 'Invalid course data', details: errors });

    const courses = await readCourses();
    const maxId = courses.reduce((m, c) => Math.max(m, c.id || 0), 0);
    const newCourse = {
      id: maxId + 1,
      name: payload.name,
      description: payload.description,
      target_date: payload.target_date,
      status: payload.status,
      created_at: new Date().toISOString()
    };
    courses.push(newCourse);
    await writeCourses(courses);
    res.status(201).json(newCourse);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// --- CRUD: READ ALL ---
router.get('/courses', async (req, res) => {
  try {
    const courses = await readCourses();
    res.json(courses);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// --- NEW ENDPOINT: GET STATS ---
// Note: This must sit ABOVE /courses/:id so Express doesn't treat 'stats' as an ID parameter.
router.get('/courses/stats', async (req, res) => {
  try {
    const courses = await readCourses();
    
    // Initialize our statistics tracker object
    const stats = {
      total_courses: courses.length,
      by_status: {
        'Not Started': 0,
        'In Progress': 0,
        'Completed': 0
      }
    };

    // Aggregate counts across data store array
    courses.forEach(course => {
      if (stats.by_status[course.status] !== undefined) {
        stats.by_status[course.status]++;
      }
    });

    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error compiling metrics' });
  }
});

// --- CRUD: READ INDIVIDUAL ---
router.get('/courses/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid course id' });
    const courses = await readCourses();
    const course = courses.find(c => c.id === id);
    if (!course) return res.status(404).json({ error: 'Course not found' });
    res.json(course);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// --- CRUD: UPDATE ---
router.put('/courses/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid course id' });
    const payload = req.body;
    const { ok, errors } = validateCoursePayload(payload, false);
    if (!ok) return res.status(400).json({ error: 'Invalid course data', details: errors });

    const courses = await readCourses();
    const idx = courses.findIndex(c => c.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Course not found' });

    const existing = courses[idx];
    if (payload.name !== undefined) existing.name = payload.name;
    if (payload.description !== undefined) existing.description = payload.description;
    if (payload.target_date !== undefined) existing.target_date = payload.target_date;
    if (payload.status !== undefined) existing.status = payload.status;

    courses[idx] = existing;
    await writeCourses(courses);
    res.json(existing);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// --- CRUD: DELETE ---
router.delete('/courses/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid course id' });
    const courses = await readCourses();
    const idx = courses.findIndex(c => c.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Course not found' });

    courses.splice(idx, 1);
    await writeCourses(courses);
    res.status(204).send();
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.use('/api', router);
app.get('/health', (req, res) => res.json({ status: 'ok' }));

const PORT = process.env.PORT || 5001;
(async () => {
  try {
    await ensureDataFile();
    app.listen(PORT, () => {
      console.log(`CodeCraftHub API is running on http://localhost:${PORT}/api`);
    });
  } catch (err) {
    process.exit(1);
  }
})();
