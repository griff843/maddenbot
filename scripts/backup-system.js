const fs = require('fs').promises;
const path = require('path');
const { execSync } = require('child_process');

/**
 * Complete Backup & Rollback System for Payment Testing
 * 
 * Creates full backups before testing and provides instant rollback
 */
class BackupSystem {
    constructor() {
        this.backupDir = path.join(__dirname, '..', 'backups');
        this.timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        this.backupPath = path.join(this.backupDir, `backup-${this.timestamp}`);
    }

    async createFullBackup() {
        console.log('🛡️ Creating full system backup...');
        
        try {
            // Create backup directory
            await fs.mkdir(this.backupPath, { recursive: true });
            
            // Critical files to backup
            const criticalFiles = [
                'storage/prizepool.json',
                'storage/orders.json',
                'data/transactions.json',
                'data/teams.json',
                'data/settings.json',
                '.env'
            ];
            
            // Backup critical files
            for (const file of criticalFiles) {
                const source = path.join(__dirname, '..', file);
                const dest = path.join(this.backupPath, file);
                
                try {
                    await fs.mkdir(path.dirname(dest), { recursive: true });
                    const data = await fs.readFile(source, 'utf8');
                    await fs.writeFile(dest, data);
                    console.log(`✅ Backed up: ${file}`);
                } catch (err) {
                    if (err.code !== 'ENOENT') {
                        console.log(`⚠️  Warning: Could not backup ${file}: ${err.message}`);
                    } else {
                        console.log(`ℹ️  File does not exist (will be created): ${file}`);
                        // Create empty file structure for new files
                        if (file.endsWith('.json')) {
                            await fs.writeFile(dest, '{}');
                        }
                    }
                }
            }
            
            // Create git backup if possible
            try {
                const gitStatus = execSync('git status --porcelain', { cwd: path.join(__dirname, '..') });
                if (gitStatus.length > 0) {
                    // Create git stash
                    execSync('git stash push -m "Pre-testing backup"', { cwd: path.join(__dirname, '..') });
                    console.log('✅ Created git stash backup');
                }
                
                // Record current commit
                const currentCommit = execSync('git rev-parse HEAD', { cwd: path.join(__dirname, '..') }).toString().trim();
                await fs.writeFile(path.join(this.backupPath, 'git-commit.txt'), currentCommit);
                console.log(`✅ Recorded git commit: ${currentCommit.substring(0, 8)}`);
            } catch (err) {
                console.log('ℹ️  Git backup not available');
            }
            
            // Create backup manifest
            const manifest = {
                timestamp: this.timestamp,
                created: new Date().toISOString(),
                purpose: 'payment-system-testing',
                files: criticalFiles,
                notes: 'Full system backup before payment testing'
            };
            
            await fs.writeFile(
                path.join(this.backupPath, 'manifest.json'),
                JSON.stringify(manifest, null, 2)
            );
            
            console.log(`\n✅ BACKUP COMPLETE!`);
            console.log(`📁 Backup location: ${this.backupPath}`);
            console.log(`🕒 Backup timestamp: ${this.timestamp}`);
            
            return this.backupPath;
            
        } catch (error) {
            console.error('❌ Backup failed:', error);
            throw error;
        }
    }
    
    async rollback(backupPath = null) {
        const targetBackup = backupPath || this.backupPath;
        console.log(`🔄 Rolling back from: ${targetBackup}`);
        
        try {
            // Read manifest
            const manifest = JSON.parse(
                await fs.readFile(path.join(targetBackup, 'manifest.json'), 'utf8')
            );
            
            console.log(`📋 Rolling back to backup from ${manifest.created}`);
            
            // Restore all backed up files
            for (const file of manifest.files) {
                const source = path.join(targetBackup, file);
                const dest = path.join(__dirname, '..', file);
                
                try {
                    const data = await fs.readFile(source, 'utf8');
                    await fs.mkdir(path.dirname(dest), { recursive: true });
                    await fs.writeFile(dest, data);
                    console.log(`✅ Restored: ${file}`);
                } catch (err) {
                    console.log(`⚠️  Could not restore ${file}: ${err.message}`);
                }
            }
            
            // Try to restore git state
            try {
                const gitCommit = await fs.readFile(path.join(targetBackup, 'git-commit.txt'), 'utf8');
                execSync('git stash pop', { cwd: path.join(__dirname, '..') });
                console.log('✅ Restored git stash');
            } catch (err) {
                console.log('ℹ️  Git restore not available');
            }
            
            console.log('\n✅ ROLLBACK COMPLETE!');
            console.log('🔄 System restored to pre-testing state');
            
        } catch (error) {
            console.error('❌ Rollback failed:', error);
            throw error;
        }
    }
    
    async listBackups() {
        try {
            const backups = await fs.readdir(this.backupDir);
            console.log('\n📋 Available Backups:');
            
            for (const backup of backups.filter(b => b.startsWith('backup-'))) {
                try {
                    const manifestPath = path.join(this.backupDir, backup, 'manifest.json');
                    const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
                    console.log(`  📁 ${backup}`);
                    console.log(`     📅 Created: ${manifest.created}`);
                    console.log(`     📝 Purpose: ${manifest.purpose}`);
                    console.log('');
                } catch (err) {
                    console.log(`  📁 ${backup} (manifest unavailable)`);
                }
            }
        } catch (err) {
            console.log('No backups found');
        }
    }
}

// CLI interface
if (require.main === module) {
    const backup = new BackupSystem();
    const command = process.argv[2];
    
    switch (command) {
        case 'create':
            backup.createFullBackup().catch(console.error);
            break;
        case 'rollback':
            const backupPath = process.argv[3];
            backup.rollback(backupPath).catch(console.error);
            break;
        case 'list':
            backup.listBackups().catch(console.error);
            break;
        default:
            console.log(`
🛡️ Backup System for Payment Testing

Usage:
  node scripts/backup-system.js create          # Create full backup
  node scripts/backup-system.js rollback [path] # Rollback to backup
  node scripts/backup-system.js list           # List available backups

The system backs up:
  • All JSON storage files (prizepool, orders, transactions, teams, settings)
  • Environment configuration
  • Git state (if available)
  • Complete manifest with metadata
            `);
    }
}

module.exports = BackupSystem;