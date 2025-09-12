const fs = require('fs');
const path = require('path');
const lockfile = require('proper-lockfile');

const STORAGE_DIR = path.join(__dirname, '..', 'storage');
const MAX_RETRIES = 3;
const RETRY_DELAY = 100; // ms

// Ensure storage directory exists
if (!fs.existsSync(STORAGE_DIR)) {
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
}

function loadConfig(filename) {
  try {
    const filePath = path.join(STORAGE_DIR, `${filename}.json`);
    if (!fs.existsSync(filePath)) {
      return null;
    }
    const data = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error(`Error loading config ${filename}:`, error);
    return null;
  }
}

async function saveConfig(filename, data) {
  const filePath = path.join(STORAGE_DIR, `${filename}.json`);
  const tempPath = `${filePath}.tmp`;
  let release = null;
  
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      // Create file if it doesn't exist
      if (!fs.existsSync(filePath)) {
        fs.writeFileSync(filePath, '{}');
      }
      
      // Acquire lock with retry
      release = await lockfile.lock(filePath, { 
        retries: { retries: 2, minTimeout: 50, maxTimeout: 200 },
        stale: 5000 // Consider lock stale after 5 seconds
      });
      
      // Atomic write
      fs.writeFileSync(tempPath, JSON.stringify(data, null, 2));
      fs.renameSync(tempPath, filePath);
      
      // Release lock
      await release();
      return true;
      
    } catch (error) {
      if (release) {
        try { await release(); } catch (e) {}
      }
      
      if (attempt === MAX_RETRIES - 1) {
        console.error(`Error saving config ${filename} after ${MAX_RETRIES} attempts:`, error);
        return false;
      }
      
      // Wait before retry
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAY));
    }
  }
  
  return false;
}

function loadData(filename) {
  return loadConfig(filename);
}

async function saveData(filename, data) {
  return await saveConfig(filename, data);
}

// Initialize default data structures if they don't exist
function initializeStorage() {
  const defaults = {
    teams: {},
    users: {},
    bids: {},
    purchases: [],
    strikes: {},
    trades: [],
    prizepool: { total: 0, contributions: [] },
    audit: []
  };

  Object.keys(defaults).forEach(key => {
    if (!loadData(key)) {
      saveData(key, defaults[key]);
    }
  });
}

// Sync wrapper for legacy code (will be phased out)
function saveDataSync(filename, data) {
  const filePath = path.join(STORAGE_DIR, `${filename}.json`);
  const tempPath = `${filePath}.tmp`;
  
  try {
    fs.writeFileSync(tempPath, JSON.stringify(data, null, 2));
    fs.renameSync(tempPath, filePath);
    return true;
  } catch (error) {
    console.error(`Error saving ${filename}:`, error);
    return false;
  }
}

module.exports = {
  loadConfig,
  saveConfig,
  loadData,
  saveData,
  saveDataSync, // For backward compatibility
  initializeStorage
};