/**
 * Permission utility functions
 */

/**
 * Check if a member has any of the specified roles
 * @param {Object} member - Discord guild member object
 * @param {Array} roles - Array of role names to check for
 * @returns {boolean} - True if member has any of the roles
 */
function hasRole(member, roles) {
    if (!member || !member.roles || !member.roles.cache) {
        return false;
    }

    // Convert single role to array for consistency
    if (typeof roles === 'string') {
        roles = [roles];
    }

    // Check if member has any of the specified roles
    return member.roles.cache.some(role => roles.includes(role.name));
}

/**
 * Check if a member has a specific role by ID
 * @param {Object} member - Discord guild member object
 * @param {string} roleId - Role ID to check for
 * @returns {boolean} - True if member has the role
 */
function hasRoleById(member, roleId) {
    if (!member || !member.roles || !member.roles.cache) {
        return false;
    }

    return member.roles.cache.has(roleId);
}

/**
 * Check if a member is a commissioner
 * @param {Object} member - Discord guild member object
 * @returns {boolean} - True if member is a commissioner
 */
function isCommissioner(member) {
    return hasRole(member, ['Commissioner', 'Admin', 'Administrator']);
}

/**
 * Check if a member has administrative permissions
 * @param {Object} member - Discord guild member object
 * @returns {boolean} - True if member has admin permissions
 */
function isAdmin(member) {
    if (!member || !member.permissions) {
        return false;
    }

    return member.permissions.has('Administrator') || hasRole(member, ['Admin', 'Administrator']);
}

module.exports = {
    hasRole,
    hasRoleById,
    isCommissioner,
    isAdmin
};