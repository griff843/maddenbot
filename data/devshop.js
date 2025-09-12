// Dev Shop catalog exactly as specified in requirements
const DEVSHOP_CATALOG = {
  "items": [
    { 
      "key": "QB_90_XF", 
      "label": "QB Package (90 OVR + X-Factor)", 
      "price": 25, 
      "perTeamPerSeason": 1 
    },
    { 
      "key": "XF_95", 
      "label": "95 X-Factor", 
      "price": 25, 
      "allow": { "T1": 0, "T2": 1, "T3": 1, "T4": 2 } 
    },
    { 
      "key": "SS_85", 
      "label": "85 Superstar", 
      "price": 15, 
      "allow": { "T1": 1, "T2": 1, "T3": 2, "T4": 2 } 
    },
    { 
      "key": "ROUTE_TECH_OR_ONE_STEP", 
      "label": "Route Tech or One Step Ability", 
      "price": 20, 
      "allow": { "T1": 1, "T2": 1, "T3": 1, "T4": 1 } 
    },
    { 
      "key": "X_FACTOR", 
      "label": "X-Factor", 
      "price": 10, 
      "allow": { "T1": 1, "T2": 1, "T3": 2, "T4": 2 } 
    },
    { 
      "key": "SS_ABILITIES", 
      "label": "2 Superstar Abilities", 
      "price": 5, 
      "allow": { "T1": 1, "T2": 1, "T3": 1, "T4": 1 } 
    },
    { 
      "key": "ROOKIE_SS", 
      "label": "Rookie Superstar", 
      "price": 10, 
      "allow": { "T1": 1, "T2": 1, "T3": 1, "T4": 1 } 
    },
    { 
      "key": "SPEED_PLUS3", 
      "label": "+3 Speed (2-player cap across team)", 
      "price": 10, 
      "perTeamSeasonMaxPlayersAffected": 2 
    },
    { 
      "key": "NP", 
      "label": "Normal Progression (NP)", 
      "price": 1, 
      "allow": { "T1": 10, "T2": 15, "T3": 20, "T4": 25 }, 
      "unitLabel": "point" 
    },
    { 
      "key": "KICKER_SS_85", 
      "label": "Kicker 85 Superstar", 
      "price": 5, 
      "allow": { "T1": 1, "T2": 1, "T3": 1, "T4": 1 } 
    },
    { 
      "key": "AGE_MINUS_1", 
      "label": "Age Reduction (per year)", 
      "price": 1, 
      "allow": { "T1": 20, "T2": 20, "T3": 20, "T4": 20 }, 
      "unitLabel": "year" 
    }
  ]
};

// Dev Shop validation and utility functions
class DevShopService {
  constructor() {
    this.catalog = DEVSHOP_CATALOG;
  }

  /**
   * Get all items available to a specific tier
   */
  getItemsForTier(tier) {
    return this.catalog.items.filter(item => {
      // Items with tier-specific allowances
      if (item.allow) {
        return item.allow[tier] > 0;
      }
      // Items with per-team/per-season limits (available to all tiers)
      if (item.perTeamPerSeason || item.perTeamSeasonMaxPlayersAffected) {
        return true;
      }
      // Items with unlimited allowance
      if (item.allow && Object.values(item.allow).some(val => val === 999)) {
        return true;
      }
      return false;
    });
  }

  /**
   * Get item by key (case-insensitive with alias support)
   */
  getItem(itemKey) {
    if (!itemKey) return null;
    
    // First try exact match for performance
    const exactMatch = this.catalog.items.find(item => item.key === itemKey);
    if (exactMatch) return exactMatch;
    
    // Try case-insensitive match
    const caseInsensitiveMatch = this.catalog.items.find(item => 
      item.key.toLowerCase() === itemKey.toLowerCase()
    );
    if (caseInsensitiveMatch) return caseInsensitiveMatch;
    
    // Try common aliases and variations
    const aliasMap = this.getItemAliases();
    const normalizedKey = itemKey.toUpperCase();
    
    if (aliasMap[normalizedKey]) {
      return this.catalog.items.find(item => item.key === aliasMap[normalizedKey]);
    }
    
    return null;
  }

  /**
   * Get common item aliases and variations
   */
  getItemAliases() {
    return {
      // QB Package variations
      'QB90XF': 'QB_90_XF',
      'QB_90_X_F': 'QB_90_XF',
      'QB90': 'QB_90_XF',
      'QUARTERBACK': 'QB_90_XF',
      'QB_PACKAGE': 'QB_90_XF',
      
      // Speed variations  
      'SPEED': 'SPEED_PLUS3',
      'SPEED_BOOST': 'SPEED_PLUS3',
      'SPEED_UPGRADE': 'SPEED_PLUS3',
      '+3_SPEED': 'SPEED_PLUS3',
      'SPEEDPLUS3': 'SPEED_PLUS3',
      
      // X-Factor variations
      'XF95': 'XF_95',
      'X_FACTOR_95': 'XF_95',
      'XFACTOR_95': 'XF_95',
      'XFACTOR': 'X_FACTOR',
      'X_FAC': 'X_FACTOR',
      
      // Superstar variations
      'SS85': 'SS_85',
      'SUPERSTAR_85': 'SS_85',
      'SUPERSTAR85': 'SS_85',
      'SS_ABILITIES_2': 'SS_ABILITIES',
      'ABILITIES': 'SS_ABILITIES',
      'SS_2': 'SS_ABILITIES',
      
      // Route Tech variations
      'ROUTE_TECH': 'ROUTE_TECH_OR_ONE_STEP',
      'ONE_STEP': 'ROUTE_TECH_OR_ONE_STEP',
      'ROUTE': 'ROUTE_TECH_OR_ONE_STEP',
      
      // Rookie variations
      'ROOKIE': 'ROOKIE_SS',
      'ROOKIE_SUPERSTAR': 'ROOKIE_SS',
      
      // Kicker variations
      'KICKER': 'KICKER_SS_85',
      'KICKER_85': 'KICKER_SS_85',
      'KICKER_SS': 'KICKER_SS_85',
      
      // Age variations
      'AGE': 'AGE_MINUS_1',
      'AGE_REDUCTION': 'AGE_MINUS_1',
      'AGE_REDUCE': 'AGE_MINUS_1',
      '-1_AGE': 'AGE_MINUS_1',
      
      // NP variations
      'NORMAL_PROGRESSION': 'NP',
      'PROGRESSION': 'NP',
      'NORMAL': 'NP'
    };
  }

  /**
   * Calculate remaining allowance for an item for a specific team/tier
   */
  getRemainingAllowance(itemKey, tier, teamId, purchases = []) {
    const item = this.getItem(itemKey);
    if (!item) return 0;

    // Filter purchases for this team and item
    const teamPurchases = purchases.filter(p => 
      p.teamId === teamId && p.itemKey === itemKey
    );

    // Handle per-team-per-season limits
    if (item.perTeamPerSeason) {
      return Math.max(0, item.perTeamPerSeason - teamPurchases.length);
    }

    // Handle per-team-season-max-players-affected (like Speed +3)
    if (item.perTeamSeasonMaxPlayersAffected) {
      const affectedPlayers = new Set(teamPurchases.map(p => p.playerName)).size;
      return Math.max(0, item.perTeamSeasonMaxPlayersAffected - affectedPlayers);
    }

    // Handle tier-based allowances
    if (item.allow && item.allow[tier] !== undefined) {
      return Math.max(0, item.allow[tier] - teamPurchases.length);
    }

    return 0;
  }

  /**
   * Validate purchase attempt
   */
  validatePurchase(itemKey, tier, teamId, playerName, purchases = [], currentAge = null) {
    const item = this.getItem(itemKey);
    if (!item) {
      return { valid: false, reason: 'Item not found' };
    }

    // Age reduction validation - must not reduce below 24
    if (itemKey === 'AGE_MINUS_1' && currentAge !== null) {
      if (currentAge <= 24) {
        return { valid: false, reason: 'Player cannot be reduced below age 24' };
      }
    }

    // Check if item is available to this tier
    const remainingAllowance = this.getRemainingAllowance(itemKey, tier, teamId, purchases);
    if (remainingAllowance <= 0) {
      return { valid: false, reason: `No remaining allowance for ${item.label}` };
    }

    // Special validation for QB 90 XF package
    if (itemKey === 'QB_90_XF') {
      const teamQBPurchases = purchases.filter(p => 
        p.teamId === teamId && p.itemKey === 'QB_90_XF'
      );
      if (teamQBPurchases.length >= 1) {
        return { valid: false, reason: 'QB 90 XF package limited to once per team per season' };
      }
    }

    // Special validation for Speed +3 (2 players max)
    if (itemKey === 'SPEED_PLUS3') {
      const speedPurchases = purchases.filter(p => 
        p.teamId === teamId && p.itemKey === 'SPEED_PLUS3'
      );
      const affectedPlayers = new Set(speedPurchases.map(p => p.playerName));
      
      if (affectedPlayers.size >= 2) {
        return { valid: false, reason: 'Speed +3 limited to 2 players per team per season' };
      }

      // Check if this specific player already has speed boost
      if (affectedPlayers.has(playerName)) {
        return { valid: false, reason: 'Player already has +3 Speed boost' };
      }
    }


    return { valid: true };
  }

  /**
   * Calculate buy-all price for a tier (25% discount)
   */
  calculateBuyAllPrice(tier, teamId, purchases = []) {
    const availableItems = this.getItemsForTier(tier);
    let totalPrice = 0;
    const itemList = [];

    availableItems.forEach(item => {
      const remaining = this.getRemainingAllowance(item.key, tier, teamId, purchases);
      if (remaining > 0) {
        // Buy only the remaining allowance, not the total allowance
        let quantity = remaining;
        
        // Calculate subtotal for this item
        const subtotal = item.price * quantity;
        totalPrice += subtotal;
        
        itemList.push({
          key: item.key,
          label: item.label,
          price: item.price,
          quantity: quantity,
          subtotal: subtotal
        });
      }
    });

    // Apply 25% discount
    const discountedPrice = Math.floor(totalPrice * 0.75);

    return {
      items: itemList,
      originalPrice: totalPrice,
      discountedPrice: discountedPrice,
      savings: totalPrice - discountedPrice
    };
  }

  /**
   * Format item display with remaining allowance
   */
  formatItemDisplay(itemKey, tier, teamId, purchases = []) {
    const item = this.getItem(itemKey);
    if (!item) return null;

    const remaining = this.getRemainingAllowance(itemKey, tier, teamId, purchases);
    const unitLabel = item.unitLabel || 'item';
    const allowanceText = remaining > 0 ? `${remaining} available` : 'SOLD OUT';

    return {
      key: item.key,
      label: item.label,
      price: item.price,
      remaining: remaining,
      allowanceText: allowanceText,
      unitLabel: unitLabel,
      available: remaining > 0
    };
  }
}

module.exports = {
  DEVSHOP_CATALOG,
  DevShopService
};