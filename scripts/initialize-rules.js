/**
 * Initialize Rules System
 * Sets up the rules storage system and seeds with initial data
 */

const rulesStore = require('../services/rules/store');

async function initializeRules() {
    try {
        console.log('🔧 Initializing rules system...');
        
        // Initialize storage
        await rulesStore.initialize();
        console.log('✅ Rules storage initialized');

        // Check if rules are already seeded
        const currentSections = rulesStore.getAllSections();
        const sectionCount = Object.keys(currentSections).length;
        
        if (sectionCount > 0) {
            console.log(`📋 Found ${sectionCount} existing rule sections`);
            console.log('✅ Rules system ready');
            return;
        }

        console.log('📝 No existing rules found, seeding with initial data...');

        // The rules have already been seeded via storage/rules.json
        // Load and verify they exist
        await rulesStore.loadRules(true); // Force reload
        const newSections = rulesStore.getAllSections();
        const newSectionCount = Object.keys(newSections).length;
        
        if (newSectionCount > 0) {
            console.log(`✅ Successfully loaded ${newSectionCount} rule sections:`);
            Object.entries(newSections)
                .sort(([, a], [, b]) => (a.order || 999) - (b.order || 999))
                .forEach(([key, section]) => {
                    console.log(`  📄 ${section.order || '?'}. ${section.title} (${key})`);
                });
        } else {
            console.error('❌ Failed to load rules sections');
        }

        // Log initial setup
        await rulesStore.logChange({
            action: 'initialize',
            section: 'system',
            sectionTitle: 'System Initialization',
            newContent: `Initialized rules system with ${newSectionCount} sections`,
            user: 'System',
            userId: 'system',
            reason: 'Initial system setup',
            timestamp: new Date().toISOString()
        });

        console.log('✅ Rules system initialization complete');

        // Display statistics
        const stats = await rulesStore.getStats();
        if (stats) {
            console.log(`📊 Stats: ${stats.sectionCount} sections, ${stats.totalWords} words, ${stats.totalCharacters} characters`);
        }

    } catch (error) {
        console.error('❌ Failed to initialize rules system:', error);
        process.exit(1);
    }
}

// Run if called directly
if (require.main === module) {
    initializeRules().then(() => {
        process.exit(0);
    });
}

module.exports = { initializeRules };