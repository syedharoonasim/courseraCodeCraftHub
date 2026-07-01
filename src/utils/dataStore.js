const fs = require('fs').promises;
const path = require('path');

const DATA_PATH = path.resolve(__dirname, '../../data/courses.json');

async function ensureFile() {
    const dir = path.dirname(DATA_PATH);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(DATA_PATH, '[]', 'utf8');
}

async function readCourses() {
    try {
        const text = await fs.readFile(DATA_PATH, 'utf8');
        return JSON.parse(text);
    } catch (err) {
        if (err.code === 'ENOENT') {
            await ensureFile();
            return [];
        }
        throw err;
    }
}

async function writeCourses(courses) {
    const tmpPath = DATA_PATH + '.tmp';
    await fs.writeFile(tmpPath, JSON.stringify(courses, null, 2), 'utf8');
    await fs.rename(tmpPath, DATA_PATH);
}

module.exports = { readCourses, writeCourses };
