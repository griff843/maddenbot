/**
 * Enhanced Teams Module
 * Manages team data, tier assignments, and team operations
 */

// Team data organized by tier with proper classification per requirements
// Tier 1: bid-only, start $50, min increment $5, 2h timeout
// Tier 2: $40, Tier 3: $30, Tier 4: $15 (straight claim if uncontested)
const teams = {
    T1: [
        'Eagles', 'Ravens', 'Chiefs', 'Lions'
    ],
    T2: [
        'Steelers', 'Cowboys', '49ers', 'Seahawks',
        'Chargers', 'Bills', 'Commanders', 'Buccaneers', 'Dolphins'
    ],
    T3: [
        'Packers', 'Falcons', 'Browns', 'Vikings',
        'Broncos', 'Giants', 'Texans', 'Jets',
        'Bengals', 'Rams', 'Raiders'
    ],
    T4: [
        'Bears', 'Patriots', 'Titans', 'Jaguars',
        'Colts', 'Cardinals', 'Panthers', 'Saints'
    ]
};

// Tier pricing structure per requirements
const tierPrices = {
    T1: 50, // Bid-only start price (Eagles, Ravens, Chiefs, Lions)
    T2: 40, // Steelers, Cowboys, 49ers, Seahawks, Chargers, Bills, Commanders, Bucs, Dolphins
    T3: 30, // Packers, Falcons, Browns, Vikings, Broncos, Giants, Texans, Jets, Bengals, Rams, Raiders
    T4: 15  // Bears, Pats, Titans, Jags, Colts, Cards, Panthers, Saints
};

// Tier configuration for bidding
const tierConfig = {
    T1: {
        bidOnly: true,
        startPrice: 50,
        minIncrement: 5,
        timeoutHours: 2
    },
    T2: {
        bidOnly: false,
        startPrice: 40,
        minIncrement: 5,
        timeoutHours: 1
    },
    T3: {
        bidOnly: false,
        startPrice: 30,
        minIncrement: 5,
        timeoutHours: 1
    },
    T4: {
        bidOnly: false,
        startPrice: 15,
        minIncrement: 5,
        timeoutHours: 1
    }
};

// Team metadata for enhanced features
const teamMetadata = {
    // Conference assignments
    conferences: {
        AFC: [
            'Chiefs', 'Bills', 'Bengals', 'Ravens', 'Dolphins',
            'Jets', 'Jaguars', 'Chargers', 'Browns', 'Patriots',
            'Steelers', 'Broncos', 'Raiders', 'Titans', 'Colts', 'Texans'
        ],
        NFC: [
            'Eagles', 'Cowboys', '49ers', 'Vikings', 'Lions',
            'Packers', 'Seahawks', 'Rams', 'Saints', 'Buccaneers',
            'Falcons', 'Bears', 'Commanders', 'Giants', 'Cardinals', 'Panthers'
        ]
    },
    
    // Division assignments
    divisions: {
        'AFC East': ['Bills', 'Dolphins', 'Jets', 'Patriots'],
        'AFC North': ['Ravens', 'Bengals', 'Browns', 'Steelers'],
        'AFC South': ['Titans', 'Colts', 'Texans', 'Jaguars'],
        'AFC West': ['Chiefs', 'Chargers', 'Broncos', 'Raiders'],
        'NFC East': ['Eagles', 'Cowboys', 'Giants', 'Commanders'],
        'NFC North': ['Lions', 'Packers', 'Vikings', 'Bears'],
        'NFC South': ['Saints', 'Buccaneers', 'Falcons', 'Panthers'],
        'NFC West': ['49ers', 'Rams', 'Seahawks', 'Cardinals']
    },
    
    // Team colors for embeds
    colors: {
        // Tier 1
        'Chiefs': 0xE31837,
        'Bills': 0x00338D,
        'Eagles': 0x004C54,
        'Cowboys': 0x003594,
        '49ers': 0xAA0000,
        'Bengals': 0xFB4F14,
        'Ravens': 0x241773,
        'Dolphins': 0x008E97,
        
        // Tier 2
        'Jets': 0x125740,
        'Jaguars': 0x006778,
        'Chargers': 0x0080C6,
        'Vikings': 0x4F2683,
        'Lions': 0x0076B6,
        'Browns': 0xFF3C00,
        'Packers': 0x203731,
        'Seahawks': 0x002244,
        
        // Tier 3
        'Steelers': 0xFFB612,
        'Broncos': 0xFB4F14,
        'Rams': 0x003594,
        'Saints': 0xD3BC8D,
        'Buccaneers': 0xD50A0A,
        'Falcons': 0xA71930,
        'Patriots': 0x002244,
        'Raiders': 0x000000,
        
        // Tier 4
        'Titans': 0x0C2340,
        'Colts': 0x002C5F,
        'Texans': 0x03202F,
        'Bears': 0x0B162A,
        'Commanders': 0x5A1414,
        'Giants': 0x0B2265,
        'Cardinals': 0x97233F,
        'Panthers': 0x0085CA
    },
    
    // Team logos (using reliable public URLs)
    logos: {
        // Tier 1
        'Chiefs': 'https://a.espncdn.com/i/teamlogos/nfl/500/kc.png',
        'Bills': 'https://a.espncdn.com/i/teamlogos/nfl/500/buf.png',
        'Eagles': 'https://a.espncdn.com/i/teamlogos/nfl/500/phi.png',
        'Cowboys': 'https://a.espncdn.com/i/teamlogos/nfl/500/dal.png',
        '49ers': 'https://a.espncdn.com/i/teamlogos/nfl/500/sf.png',
        'Ravens': 'https://a.espncdn.com/i/teamlogos/nfl/500/bal.png',
        'Lions': 'https://a.espncdn.com/i/teamlogos/nfl/500/det.png',
        'Dolphins': 'https://a.espncdn.com/i/teamlogos/nfl/500/mia.png',
        
        // Tier 2
        'Bengals': 'https://a.espncdn.com/i/teamlogos/nfl/500/cin.png',
        'Texans': 'https://a.espncdn.com/i/teamlogos/nfl/500/hou.png',
        'Packers': 'https://a.espncdn.com/i/teamlogos/nfl/500/gb.png',
        'Jaguars': 'https://a.espncdn.com/i/teamlogos/nfl/500/jax.png',
        'Chargers': 'https://a.espncdn.com/i/teamlogos/nfl/500/lac.png',
        'Steelers': 'https://a.espncdn.com/i/teamlogos/nfl/500/pit.png',
        'Browns': 'https://a.espncdn.com/i/teamlogos/nfl/500/cle.png',
        'Falcons': 'https://a.espncdn.com/i/teamlogos/nfl/500/atl.png',
        
        // Tier 3  
        'Buccaneers': 'https://a.espncdn.com/i/teamlogos/nfl/500/tb.png',
        'Rams': 'https://a.espncdn.com/i/teamlogos/nfl/500/lar.png',
        'Colts': 'https://a.espncdn.com/i/teamlogos/nfl/500/ind.png',
        'Seahawks': 'https://a.espncdn.com/i/teamlogos/nfl/500/sea.png',
        'Raiders': 'https://a.espncdn.com/i/teamlogos/nfl/500/lv.png',
        'Saints': 'https://a.espncdn.com/i/teamlogos/nfl/500/no.png',
        'Vikings': 'https://a.espncdn.com/i/teamlogos/nfl/500/min.png',
        'Titans': 'https://a.espncdn.com/i/teamlogos/nfl/500/ten.png',
        
        // Tier 4
        'Jets': 'https://a.espncdn.com/i/teamlogos/nfl/500/nyj.png',
        'Broncos': 'https://a.espncdn.com/i/teamlogos/nfl/500/den.png',
        'Commanders': 'https://a.espncdn.com/i/teamlogos/nfl/500/wsh.png',
        'Bears': 'https://a.espncdn.com/i/teamlogos/nfl/500/chi.png',
        'Giants': 'https://a.espncdn.com/i/teamlogos/nfl/500/nyg.png',
        'Panthers': 'https://a.espncdn.com/i/teamlogos/nfl/500/car.png',
        'Cardinals': 'https://a.espncdn.com/i/teamlogos/nfl/500/ari.png',
        'Patriots': 'https://a.espncdn.com/i/teamlogos/nfl/500/ne.png'
    },
    
    
    // Team abbreviations
    abbreviations: {
        'Chiefs': 'KC',
        'Bills': 'BUF',
        'Eagles': 'PHI',
        'Cowboys': 'DAL',
        '49ers': 'SF',
        'Bengals': 'CIN',
        'Ravens': 'BAL',
        'Dolphins': 'MIA',
        'Jets': 'NYJ',
        'Jaguars': 'JAX',
        'Chargers': 'LAC',
        'Vikings': 'MIN',
        'Lions': 'DET',
        'Browns': 'CLE',
        'Packers': 'GB',
        'Seahawks': 'SEA',
        'Steelers': 'PIT',
        'Broncos': 'DEN',
        'Rams': 'LAR',
        'Saints': 'NO',
        'Buccaneers': 'TB',
        'Falcons': 'ATL',
        'Patriots': 'NE',
        'Raiders': 'LV',
        'Titans': 'TEN',
        'Colts': 'IND',
        'Texans': 'HOU',
        'Bears': 'CHI',
        'Commanders': 'WAS',
        'Giants': 'NYG',
        'Cardinals': 'AZ',
        'Panthers': 'CAR'
    },
    
    // Team emojis for enhanced display
    emojis: {
        // Tier 1
        'Chiefs': '🏈', 'Bills': '🏈', 'Eagles': '🏈', 'Cowboys': '🏈',
        '49ers': '🏈', 'Ravens': '🏈', 'Lions': '🏈', 'Dolphins': '🏈',
        
        // Tier 2  
        'Bengals': '🏈', 'Texans': '🏈', 'Packers': '🏈', 'Jaguars': '🏈',
        'Chargers': '🏈', 'Steelers': '🏈', 'Browns': '🏈', 'Falcons': '🏈',
        'Buccaneers': '🏈', 'Rams': '🏈', 'Colts': '🏈', 'Seahawks': '🏈',
        'Raiders': '🏈', 'Saints': '🏈', 'Vikings': '🏈', 'Titans': '🏈',
        
        // Tier 3
        'Jets': '🏈', 'Broncos': '🏈', 'Commanders': '🏈', 'Bears': '🏈',
        'Giants': '🏈', 'Panthers': '🏈', 'Cardinals': '🏈', 'Patriots': '🏈'
    }
};

/**
 * Team utility functions
 */
const teamUtils = {
    /**
     * Get tier for a specific team
     */
    getTeamTier(teamName) {
        for (const [tier, teamList] of Object.entries(teams)) {
            if (teamList.includes(teamName)) {
                return tier;
            }
        }
        return null;
    },
    
    /**
     * Get all teams in a tier
     */
    getTeamsByTier(tier) {
        return teams[tier] || [];
    },
    
    /**
     * Get team price
     */
    getTeamPrice(teamName) {
        const tier = this.getTeamTier(teamName);
        return tier ? tierPrices[tier] : null;
    },
    
    /**
     * Get team color for embeds
     */
    getTeamColor(teamName) {
        return teamMetadata.colors[teamName] || 0x0099FF;
    },
    
    /**
     * Get team conference
     */
    getTeamConference(teamName) {
        for (const [conference, teamList] of Object.entries(teamMetadata.conferences)) {
            if (teamList.includes(teamName)) {
                return conference;
            }
        }
        return null;
    },
    
    /**
     * Get team division
     */
    getTeamDivision(teamName) {
        for (const [division, teamList] of Object.entries(teamMetadata.divisions)) {
            if (teamList.includes(teamName)) {
                return division;
            }
        }
        return null;
    },
    
    /**
     * Get team abbreviation
     */
    getTeamAbbreviation(teamName) {
        return teamMetadata.abbreviations[teamName] || teamName.substring(0, 3).toUpperCase();
    },
    
    /**
     * Get team logo URL
     */
    getTeamLogo(teamName) {
        return teamMetadata.logos[teamName] || null;
    },
    
    /**
     * Get team emoji
     */
    getTeamEmoji(teamName) {
        return teamMetadata.emojis[teamName] || '🏈';
    },
    
    /**
     * Validate team name
     */
    isValidTeam(teamName) {
        return Object.values(teams).flat().includes(teamName);
    },
    
    /**
     * Get all teams
     */
    getAllTeams() {
        return Object.values(teams).flat();
    },
    
    /**
     * Get teams by conference
     */
    getTeamsByConference(conference) {
        return teamMetadata.conferences[conference] || [];
    },
    
    /**
     * Get teams by division
     */
    getTeamsByDivision(division) {
        return teamMetadata.divisions[division] || [];
    },
    
    /**
     * Search teams (fuzzy matching)
     */
    searchTeam(query) {
        const allTeams = this.getAllTeams();
        const lowerQuery = query.toLowerCase();
        
        // Exact match
        const exact = allTeams.find(team => team.toLowerCase() === lowerQuery);
        if (exact) return exact;
        
        // Starts with
        const startsWith = allTeams.find(team => team.toLowerCase().startsWith(lowerQuery));
        if (startsWith) return startsWith;
        
        // Contains
        const contains = allTeams.find(team => team.toLowerCase().includes(lowerQuery));
        if (contains) return contains;
        
        // Abbreviation match
        for (const [team, abbr] of Object.entries(teamMetadata.abbreviations)) {
            if (abbr.toLowerCase() === lowerQuery) {
                return team;
            }
        }
        
        return null;
    },
    
    /**
     * Get tier statistics
     */
    getTierStats() {
        const stats = {};
        for (const [tier, teamList] of Object.entries(teams)) {
            stats[tier] = {
                count: teamList.length,
                price: tierPrices[tier],
                totalValue: teamList.length * tierPrices[tier]
            };
        }
        return stats;
    },
    
    /**
     * Format team display with tier
     */
    formatTeamDisplay(teamName) {
        const tier = this.getTeamTier(teamName);
        const abbr = this.getTeamAbbreviation(teamName);
        const price = this.getTeamPrice(teamName);
        
        if (!tier) return teamName;
        
        return `${teamName} (${abbr}) - ${tier.toUpperCase()} - $${price}`;
    },
    
    /**
     * Get rival teams (same division)
     */
    getRivalTeams(teamName) {
        const division = this.getTeamDivision(teamName);
        if (!division) return [];
        
        return teamMetadata.divisions[division].filter(team => team !== teamName);
    },
    
    /**
     * Sort teams by tier and alphabetically
     */
    sortTeams(teamList) {
        return teamList.sort((a, b) => {
            const tierA = this.getTeamTier(a);
            const tierB = this.getTeamTier(b);
            
            // Sort by tier first (tier1 < tier2 < tier3 < tier4)
            if (tierA !== tierB) {
                const tierOrder = ['tier1', 'tier2', 'tier3', 'tier4'];
                return tierOrder.indexOf(tierA) - tierOrder.indexOf(tierB);
            }
            
            // Then alphabetically within same tier
            return a.localeCompare(b);
        });
    }
};

/**
 * Tier display configuration
 */
const tierDisplay = {
    T1: {
        emoji: '👑',
        name: 'Elite',
        description: 'Top-tier championship contenders (Bid Only)'
    },
    T2: {
        emoji: '⭐',
        name: 'Competitive',
        description: 'Strong playoff contenders'
    },
    T3: {
        emoji: '🔥',
        name: 'Wild Card',
        description: 'Solid teams with potential'
    },
    T4: {
        emoji: '🎯',
        name: 'Rebuilding',
        description: 'Teams in development'
    }
};

/**
 * Get tier display information
 */
function getTierDisplay(tier) {
    return tierDisplay[tier] || {
        emoji: '🏈',
        name: tier.toUpperCase(),
        description: 'Football team'
    };
}

/**
 * Generate team role name
 */
function generateTeamRoleName(teamName) {
    const abbr = teamUtils.getTeamAbbreviation(teamName);
    return `Team-${abbr}`;
}

/**
 * Validate tier
 */
function isValidTier(tier) {
    return Object.keys(teams).includes(tier);
}

/**
 * Get tier color for display
 */
function getTierColor(tier) {
    const colors = {
        T1: 0xFF0000, // Red - Elite
        T2: 0xFFA500, // Orange - Competitive
        T3: 0xFFFF00, // Yellow - Wild Card
        T4: 0x00FF00  // Green - Rebuilding
    };
    return colors[tier] || 0x0099FF;
}

module.exports = { 
    teams, 
    tierPrices, 
    tierConfig,
    teamMetadata,
    teamUtils,
    tierDisplay,
    getTierDisplay,
    generateTeamRoleName,
    isValidTier,
    getTierColor
};