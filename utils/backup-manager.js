/**
 * Simple backup manager for Madden bot
 * Creates daily backups and maintains them
 */

const fs = require('fs');
const path = require('path');

const STORAGE_DIR = path.join(__dirname, '..', 'storage');
const BACKUP_DIR = path.join(__dirname, '..', 'backups');
const MAX_BACKUPS = 7; // Keep 7 days of backups

class BackupManager {
  /**
   * Initialize backup system
   */
  static init() {
    // Ensure backup directory exists
    if (!fs.existsSync(BACKUP_DIR)) {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
    }
    
    // Schedule daily backups at 3 AM
    this.scheduleDailyBackup();
    
    console.log('📦 Backup system initialized');
  }
  
  /**
   * Create a backup of all storage files
   */
  static async createBackup(label = null) {
    try {
      const timestamp = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
      const backupName = label ? `${timestamp}_${label}` : timestamp;
      const backupPath = path.join(BACKUP_DIR, backupName);
      
      // Create backup directory
      if (!fs.existsSync(backupPath)) {
        fs.mkdirSync(backupPath, { recursive: true });
      }
      
      // Copy all JSON files from storage
      const storageFiles = fs.readdirSync(STORAGE_DIR);
      let copiedFiles = 0;
      
      for (const file of storageFiles) {
        if (file.endsWith('.json')) {
          const sourcePath = path.join(STORAGE_DIR, file);
          const destPath = path.join(backupPath, file);
          
          fs.copyFileSync(sourcePath, destPath);
          copiedFiles++;
        }
      }
      
      // Create backup info file
      const backupInfo = {
        created: new Date().toISOString(),
        files: copiedFiles,
        label: label,
        size: this.getDirectorySize(backupPath)
      };
      
      fs.writeFileSync(
        path.join(backupPath, '_backup_info.json'), 
        JSON.stringify(backupInfo, null, 2)
      );
      
      console.log(`📦 Backup created: ${backupName} (${copiedFiles} files)`);
      
      // Clean up old backups
      this.cleanupOldBackups();
      
      return { success: true, path: backupPath, files: copiedFiles };
      
    } catch (error) {
      console.error('❌ Backup creation failed:', error);
      return { success: false, error: error.message };
    }
  }
  
  /**
   * Restore from a backup
   */
  static async restoreBackup(backupName, confirmCode) {
    // Safety check - require confirmation code
    const expectedCode = `RESTORE_${backupName.toUpperCase()}`;
    if (confirmCode !== expectedCode) {
      return { success: false, error: 'Invalid confirmation code' };
    }
    
    try {
      const backupPath = path.join(BACKUP_DIR, backupName);
      
      if (!fs.existsSync(backupPath)) {
        return { success: false, error: 'Backup not found' };
      }
      
      // Create current backup before restore
      await this.createBackup('pre_restore');
      
      // Restore files
      const backupFiles = fs.readdirSync(backupPath);
      let restoredFiles = 0;
      
      for (const file of backupFiles) {
        if (file.endsWith('.json') && file !== '_backup_info.json') {
          const sourcePath = path.join(backupPath, file);
          const destPath = path.join(STORAGE_DIR, file);
          
          fs.copyFileSync(sourcePath, destPath);
          restoredFiles++;
        }
      }
      
      console.log(`🔄 Restored ${restoredFiles} files from backup: ${backupName}`);
      return { success: true, files: restoredFiles };
      
    } catch (error) {
      console.error('❌ Restore failed:', error);
      return { success: false, error: error.message };
    }
  }
  
  /**
   * List available backups
   */
  static listBackups() {
    try {
      const backups = [];
      const entries = fs.readdirSync(BACKUP_DIR);
      
      for (const entry of entries) {
        const backupPath = path.join(BACKUP_DIR, entry);
        const infoPath = path.join(backupPath, '_backup_info.json');
        
        if (fs.statSync(backupPath).isDirectory() && fs.existsSync(infoPath)) {
          const info = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
          backups.push({
            name: entry,
            created: info.created,
            files: info.files,
            label: info.label,
            size: info.size
          });
        }
      }
      
      return backups.sort((a, b) => new Date(b.created) - new Date(a.created));
      
    } catch (error) {
      console.error('❌ Failed to list backups:', error);
      return [];
    }
  }
  
  /**
   * Schedule daily backups
   */
  static scheduleDailyBackup() {
    const now = new Date();
    const next3AM = new Date();
    next3AM.setHours(3, 0, 0, 0);
    
    // If it's past 3 AM today, schedule for tomorrow
    if (now > next3AM) {
      next3AM.setDate(next3AM.getDate() + 1);
    }
    
    const msUntil3AM = next3AM - now;
    
    setTimeout(() => {
      this.createBackup('daily');
      
      // Schedule next backup (every 24 hours)
      setInterval(() => {
        this.createBackup('daily');
      }, 24 * 60 * 60 * 1000);
      
    }, msUntil3AM);
    
    console.log(`📅 Next backup scheduled for: ${next3AM.toLocaleString()}`);
  }
  
  /**
   * Clean up old backups
   */
  static cleanupOldBackups() {
    try {
      const backups = this.listBackups();
      
      if (backups.length > MAX_BACKUPS) {
        const toDelete = backups.slice(MAX_BACKUPS);
        
        for (const backup of toDelete) {
          const backupPath = path.join(BACKUP_DIR, backup.name);
          this.deleteDirectory(backupPath);
          console.log(`🗑️ Deleted old backup: ${backup.name}`);
        }
      }
    } catch (error) {
      console.error('❌ Backup cleanup failed:', error);
    }
  }
  
  /**
   * Get directory size in bytes
   */
  static getDirectorySize(dirPath) {
    let totalSize = 0;
    const files = fs.readdirSync(dirPath);
    
    for (const file of files) {
      const filePath = path.join(dirPath, file);
      const stats = fs.statSync(filePath);
      totalSize += stats.size;
    }
    
    return totalSize;
  }
  
  /**
   * Delete directory recursively
   */
  static deleteDirectory(dirPath) {
    if (fs.existsSync(dirPath)) {
      fs.rmSync(dirPath, { recursive: true, force: true });
    }
  }
}

module.exports = BackupManager;