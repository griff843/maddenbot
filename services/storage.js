const fs = require('fs');
const path = require('path');

const STORAGE_DIR = path.join(__dirname, '..', 'storage');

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

function saveConfig(filename, data) {
  try {
    const filePath = path.join(STORAGE_DIR, `${filename}.json`);
    const tempPath = `${filePath}.tmp`;
    
    // Atomic write
    fs.writeFileSync(tempPath, JSON.stringify(data, null, 2));
    fs.renameSync(tempPath, filePath);
    
    return true;
  } catch (error) {
    console.error(`Error saving config ${filename}:`, error);
    return false;
  }
}

function loadData(filename) {
  return loadConfig(filename);
}

function saveData(filename, data) {
  return saveConfig(filename, data);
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

module.exports = {
  loadConfig,
  saveConfig,
  loadData,
  saveData,
  initializeStorage
};