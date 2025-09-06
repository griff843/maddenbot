/**
 * Role Manager Service
 * Handles Discord role management with tier-based hierarchy
 */

const { teamUtils, getTierColor } = require('../data/teams');
const { TEST_MODE } = require('../config');

class RoleManager {
    constructor() {
        this.client = null;
        this.roleCache = new Map();
    }

    /**
     * Initialize with Discord client
     */
    initialize(client) {
        this.client = client;
        console.log('👑 Role manager initialized');
    }

    /**
     * Create or get team role with tier-based styling
     */
    async createTeamRole(guild, teamName) {
        if (TEST_MODE) {
            console.log(`[TEST] Would create role for ${teamName}`);
            return null;
        }

        const tier = teamUtils.getTeamTier(teamName);
        const color = teamUtils.getTeamColor(teamName);
        const abbr = teamUtils.getTeamAbbreviation(teamName);
        
        // Generate role name with tier emoji
        const tierEmojis = {
            tier1: '👑',
            tier2: '⭐',
            tier3: '🔥',
            tier4: '🎯'
        };
        
        const roleName = `${tierEmojis[tier]} ${teamName}`;
        
        // Check if role already exists
        let role = guild.roles.cache.find(r => r.name === roleName);
        
        if (!role) {
            try {
                role = await guild.roles.create({
                    name: roleName,
                    color: color,
                    reason: `Auto-created ${tier} team role`,
                    hoist: true, // Show separately in member list
                    mentionable: true
                });
                
                console.log(`✅ Created role: ${roleName}`);
            } catch (error) {
                console.error(`Failed to create role for ${teamName}:`, error);
                return null;
            }
        }
        
        // Cache the role
        this.roleCache.set(teamName, role.id);
        
        return role;
    }

    /**
     * Assign team role to user
     */
    async assignTeamRole(guild, userId, teamName) {
        if (TEST_MODE) {
            console.log(`[TEST] Would assign ${teamName} role to ${userId}`);
            return true;
        }

        try {
            const member = guild.members.cache.get(userId);
            if (!member) {
                console.error(`Member ${userId} not found in guild`);
                return false;
            }

            // Create role if it doesn't exist
            const role = await this.createTeamRole(guild, teamName);
            if (!role) return false;

            // Remove any existing team roles
            await this.removeAllTeamRoles(guild, userId);

            // Assign new team role
            await member.roles.add(role);
            
            console.log(`✅ Assigned ${teamName} role to ${member.displayName}`);
            return true;
        } catch (error) {
            console.error(`Failed to assign role:`, error);
            return false;
        }
    }

    /**
     * Remove team role from user
     */
    async removeTeamRole(guild, userId, teamName) {
        if (TEST_MODE) {
            console.log(`[TEST] Would remove ${teamName} role from ${userId}`);
            return true;
        }

        try {
            const member = guild.members.cache.get(userId);
            if (!member) return false;

            // Find the role
            const tier = teamUtils.getTeamTier(teamName);
            const tierEmojis = {
                tier1: '👑',
                tier2: '⭐',
                tier3: '🔥',
                tier4: '🎯'
            };
            
            const roleName = `${tierEmojis[tier]} ${teamName}`;
            const role = guild.roles.cache.find(r => r.name === roleName);
            
            if (role && member.roles.cache.has(role.id)) {
                await member.roles.remove(role);
                console.log(`✅ Removed ${teamName} role from ${member.displayName}`);
            }
            
            return true;
        } catch (error) {
            console.error(`Failed to remove role:`, error);
            return false;
        }
    }

    /**
     * Remove all team roles from user
     */
    async removeAllTeamRoles(guild, userId) {
        if (TEST_MODE) return true;

        try {
            const member = guild.members.cache.get(userId);
            if (!member) return false;

            const tierEmojis = ['👑', '⭐', '🔥', '🎯'];
            const teamRoles = member.roles.cache.filter(role => 
                tierEmojis.some(emoji => role.name.startsWith(emoji))
            );

            for (const role of teamRoles.values()) {
                await member.roles.remove(role);
                console.log(`✅ Removed ${role.name} from ${member.displayName}`);
            }

            return true;
        } catch (error) {
            console.error(`Failed to remove team roles:`, error);
            return false;
        }
    }

    /**
     * Update team role hierarchy positions
     */
    async updateRoleHierarchy(guild) {
        if (TEST_MODE) return true;

        try {
            const roles = guild.roles.cache;
            const teamRoles = {
                tier1: [],
                tier2: [],
                tier3: [],
                tier4: []
            };

            // Categorize team roles by tier
            roles.forEach(role => {
                if (role.name.startsWith('👑')) teamRoles.tier1.push(role);
                else if (role.name.startsWith('⭐')) teamRoles.tier2.push(role);
                else if (role.name.startsWith('🔥')) teamRoles.tier3.push(role);
                else if (role.name.startsWith('🎯')) teamRoles.tier4.push(role);
            });

            // Set positions (higher number = higher in list)
            let position = 1;

            for (const [tier, roles] of Object.entries(teamRoles)) {
                for (const role of roles) {
                    try {
                        await role.setPosition(position++);
                    } catch (error) {
                        // Ignore permission errors for individual roles
                    }
                }
            }

            console.log('✅ Updated role hierarchy');
            return true;
        } catch (error) {
            console.error('Failed to update role hierarchy:', error);
            return false;
        }
    }

    /**
     * Create category roles
     */
    async createCategoryRoles(guild) {
        if (TEST_MODE) return true;

        const categories = [
            { name: '👑 TIER 1 ELITE', color: 0xFF0000 },
            { name: '⭐ TIER 2 COMPETITIVE', color: 0xFFA500 },
            { name: '🔥 TIER 3 WILD CARD', color: 0xFFFF00 },
            { name: '🎯 TIER 4 REBUILDING', color: 0x00FF00 }
        ];

        for (const category of categories) {
            try {
                const existing = guild.roles.cache.find(r => r.name === category.name);
                if (!existing) {
                    await guild.roles.create({
                        name: category.name,
                        color: category.color,
                        reason: 'Tier category role',
                        hoist: false,
                        mentionable: false,
                        permissions: []
                    });
                    console.log(`✅ Created category role: ${category.name}`);
                }
            } catch (error) {
                console.error(`Failed to create category role ${category.name}:`, error);
            }
        }

        return true;
    }

    /**
     * Verify user has correct team role
     */
    async verifyTeamRole(guild, userId, expectedTeam) {
        if (TEST_MODE) return true;

        try {
            const member = guild.members.cache.get(userId);
            if (!member) return false;

            const tier = teamUtils.getTeamTier(expectedTeam);
            const tierEmojis = {
                tier1: '👑',
                tier2: '⭐',
                tier3: '🔥',
                tier4: '🎯'
            };
            
            const expectedRoleName = `${tierEmojis[tier]} ${expectedTeam}`;
            const hasCorrectRole = member.roles.cache.some(role => role.name === expectedRoleName);

            if (!hasCorrectRole) {
                console.log(`⚠️ User ${member.displayName} missing ${expectedTeam} role, assigning...`);
                await this.assignTeamRole(guild, userId, expectedTeam);
            }

            return true;
        } catch (error) {
            console.error(`Failed to verify team role:`, error);
            return false;
        }
    }

    /**
     * Get team role statistics
     */
    async getRoleStats(guild) {
        if (TEST_MODE) return { message: 'Test mode - no role stats' };

        try {
            const roles = guild.roles.cache;
            const stats = {
                tier1: { roles: 0, members: 0 },
                tier2: { roles: 0, members: 0 },
                tier3: { roles: 0, members: 0 },
                tier4: { roles: 0, members: 0 }
            };

            roles.forEach(role => {
                if (role.name.startsWith('👑')) {
                    stats.tier1.roles++;
                    stats.tier1.members += role.members.size;
                } else if (role.name.startsWith('⭐')) {
                    stats.tier2.roles++;
                    stats.tier2.members += role.members.size;
                } else if (role.name.startsWith('🔥')) {
                    stats.tier3.roles++;
                    stats.tier3.members += role.members.size;
                } else if (role.name.startsWith('🎯')) {
                    stats.tier4.roles++;
                    stats.tier4.members += role.members.size;
                }
            });

            return stats;
        } catch (error) {
            console.error('Failed to get role stats:', error);
            return null;
        }
    }

    /**
     * Cleanup unused team roles
     */
    async cleanupUnusedRoles(guild) {
        if (TEST_MODE) return { removed: 0 };

        try {
            const roles = guild.roles.cache;
            const tierEmojis = ['👑', '⭐', '🔥', '🎯'];
            let removed = 0;

            for (const role of roles.values()) {
                // Check if it's a team role with no members
                if (tierEmojis.some(emoji => role.name.startsWith(emoji)) && role.members.size === 0) {
                    try {
                        await role.delete('Cleanup: No members');
                        console.log(`🗑️ Removed unused role: ${role.name}`);
                        removed++;
                    } catch (error) {
                        console.error(`Failed to remove role ${role.name}:`, error);
                    }
                }
            }

            return { removed };
        } catch (error) {
            console.error('Failed to cleanup roles:', error);
            return { removed: 0 };
        }
    }
}

// Singleton instance
const roleManager = new RoleManager();

module.exports = roleManager;