/**
 * Data Persistence Module
 * Handles automatic saving, loading, and backup of bot data
 */

const fs = require('fs').promises;
const path = require('path');

class DataPersistence {
    constructor() {
        this.dataDir = path.join(process.cwd(), 'data', 'storage');
        this.mainFile = path.join(this.dataDir, 'botdata.json');
        this.backupDir = path.join(this.dataDir, 'backups');
        this.seasonArchiveDir = path.join(this.dataDir, 'seasons');
        this.autoSaveInterval = null;
        this.saveInProgress = false;
    }

    /**
     * Initialize persistence system
     */
    async initialize() {
        try {
            // Create necessary directories
            await this.ensureDirectories();
            
            // Load existing data
            const data = await this.load();
            
            // Start auto-save
            this.startAutoSave();
            
            console.log('✅ Data persistence initialized');
            return data;
        } catch (error) {
            console.error('Failed to initialize persistence:', error);
            return null;
        }
    }

    /**
     * Ensure all required directories exist
     */
    async ensureDirectories() {
        const dirs = [this.dataDir, this.backupDir, this.seasonArchiveDir];
        
        for (const dir of dirs) {
            try {
                await fs.mkdir(dir, { recursive: true });
            } catch (error) {
                // Directory might already exist
            }
        }
    }

    /**
     * Save data to file
     */
    async save(data) {
        if (this.saveInProgress) {
            console.log('⏳ Save already in progress, skipping...');
            return false;
        }

        this.saveInProgress = true;
        
        try {
            // Create backup before saving
            await this.createBackup();
            
            // Prepare data for saving
            const saveData = {
                version: '2.0',
                timestamp: new Date().toISOString(),
                data: data
            };
            
            // Write to temporary file first
            const tempFile = `${this.mainFile}.tmp`;
            await fs.writeFile(tempFile, JSON.stringify(saveData, null, 2));
            
            // Rename temp file to main file (atomic operation)
            await fs.rename(tempFile, this.mainFile);
            
            console.log('💾 Data saved successfully');
            return true;
        } catch (error) {
            console.error('Failed to save data:', error);
            return false;
        } finally {
            this.saveInProgress = false;
        }
    }

    /**
     * Load data from file
     */
    async load() {
        try {
            const fileData = await fs.readFile(this.mainFile, 'utf8');
            const parsed = JSON.parse(fileData);
            
            // Check version compatibility
            if (parsed.version !== '2.0') {
                console.warn('⚠️ Data version mismatch, may need migration');
            }
            
            console.log(`📂 Data loaded from ${parsed.timestamp}`);
            return parsed.data;
        } catch (error) {
            if (error.code === 'ENOENT') {
                console.log('📝 No existing data file, starting fresh');
                return null;
            }
            console.error('Failed to load data:', error);
            
            // Try to load from latest backup
            return await this.loadFromBackup();
        }
    }

    /**
     * Create backup of current data
     */
    async createBackup() {
        try {
            // Check if main file exists
            await fs.access(this.mainFile);
            
            // Create timestamped backup
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const backupFile = path.join(this.backupDir, `backup-${timestamp}.json`);
            
            await fs.copyFile(this.mainFile, backupFile);
            
            // Clean old backups (keep last 10)
            await this.cleanOldBackups();
            
            return true;
        } catch (error) {
            // No file to backup yet
            return false;
        }
    }

    /**
     * Clean old backup files (keep last 10)
     */
    async cleanOldBackups() {
        try {
            const files = await fs.readdir(this.backupDir);
            const backupFiles = files
                .filter(f => f.startsWith('backup-'))
                .sort()
                .reverse();
            
            // Delete old backups
            for (let i = 10; i < backupFiles.length; i++) {
                await fs.unlink(path.join(this.backupDir, backupFiles[i]));
            }
        } catch (error) {
            console.error('Failed to clean backups:', error);
        }
    }

    /**
     * Load from latest backup
     */
    async loadFromBackup() {
        try {
            const files = await fs.readdir(this.backupDir);
            const backupFiles = files
                .filter(f => f.startsWith('backup-'))
                .sort()
                .reverse();
            
            if (backupFiles.length === 0) {
                console.log('No backups available');
                return null;
            }
            
            const latestBackup = path.join(this.backupDir, backupFiles[0]);
            const fileData = await fs.readFile(latestBackup, 'utf8');
            const parsed = JSON.parse(fileData);
            
            console.log(`📂 Loaded from backup: ${backupFiles[0]}`);
            return parsed.data;
        } catch (error) {
            console.error('Failed to load from backup:', error);
            return null;
        }
    }

    /**
     * Archive current season data
     */
    async archiveSeason(seasonName) {
        try {
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const archiveFile = path.join(
                this.seasonArchiveDir, 
                `season-${seasonName}-${timestamp}.json`
            );
            
            await fs.copyFile(this.mainFile, archiveFile);
            console.log(`📦 Season archived: ${seasonName}`);
            return true;
        } catch (error) {
            console.error('Failed to archive season:', error);
            return false;
        }
    }

    /**
     * Start automatic save interval (every 5 minutes)
     */
    startAutoSave() {
        if (this.autoSaveInterval) {
            clearInterval(this.autoSaveInterval);
        }
        
        this.autoSaveInterval = setInterval(async () => {
            const { dataStore } = require('./store');
            await this.save(dataStore);
        }, 5 * 60 * 1000); // 5 minutes
        
        console.log('⏰ Auto-save enabled (every 5 minutes)');
    }

    /**
     * Stop automatic save
     */
    stopAutoSave() {
        if (this.autoSaveInterval) {
            clearInterval(this.autoSaveInterval);
            this.autoSaveInterval = null;
            console.log('⏹️ Auto-save disabled');
        }
    }

    /**
     * Manual save trigger
     */
    async forceSave() {
        const { dataStore } = require('./store');
        return await this.save(dataStore);
    }

    /**
     * Get backup list
     */
    async getBackupList() {
        try {
            const files = await fs.readdir(this.backupDir);
            return files
                .filter(f => f.startsWith('backup-'))
                .sort()
                .reverse()
                .map(f => ({
                    filename: f,
                    path: path.join(this.backupDir, f),
                    timestamp: f.replace('backup-', '').replace('.json', '').replace(/-/g, ':')
                }));
        } catch (error) {
            return [];
        }
    }

    /**
     * Restore from specific backup
     */
    async restoreFromBackup(backupFilename) {
        try {
            const backupPath = path.join(this.backupDir, backupFilename);
            const fileData = await fs.readFile(backupPath, 'utf8');
            const parsed = JSON.parse(fileData);
            
            // Backup current data before restore
            await this.createBackup();
            
            // Restore the backup
            await fs.writeFile(this.mainFile, JSON.stringify(parsed, null, 2));
            
            console.log(`✅ Restored from backup: ${backupFilename}`);
            return parsed.data;
        } catch (error) {
            console.error('Failed to restore backup:', error);
            return null;
        }
    }

    /**
     * Export data for external use
     */
    async exportData(exportPath) {
        try {
            const { dataStore } = require('./store');
            const exportData = {
                version: '2.0',
                exported: new Date().toISOString(),
                data: dataStore
            };
            
            await fs.writeFile(exportPath, JSON.stringify(exportData, null, 2));
            return true;
        } catch (error) {
            console.error('Failed to export data:', error);
            return false;
        }
    }

    /**
     * Get storage statistics
     */
    async getStorageStats() {
        try {
            const mainStats = await fs.stat(this.mainFile).catch(() => null);
            const backups = await this.getBackupList();
            
            let totalBackupSize = 0;
            for (const backup of backups) {
                const stats = await fs.stat(backup.path);
                totalBackupSize += stats.size;
            }
            
            return {
                mainFileSize: mainStats ? mainStats.size : 0,
                mainFileModified: mainStats ? mainStats.mtime : null,
                backupCount: backups.length,
                totalBackupSize,
                oldestBackup: backups[backups.length - 1]?.timestamp,
                newestBackup: backups[0]?.timestamp
            };
        } catch (error) {
            return null;
        }
    }
}

// Singleton instance
const persistence = new DataPersistence();

module.exports = persistence;