const rules = {
    ingame: {
        title: '🎮 In-Game Rules',
        rules: [
            '• No nano blitzes or glitch plays',
            '• 4th down rules: Own 40 or closer = go for it anytime. 41+ to 50 = down by 14+ only',
            '• No excessive onside kicks (max 2 per game)',
            '• Must rush 3+ on defense',
            '• No repetitive play calling (same play 3+ times in a row)',
            '• Chew clock allowed only in 4th quarter when up by 21+',
            '• No griefing or intentional delays',
            '• QB scrambling limited to designed runs or broken plays'
        ]
    },
    positions: {
        title: '🔄 Position Change Rules',
        rules: [
            '• WR → TE: Allowed if 85+ blocking',
            '• TE → WR: Allowed if 85+ speed',
            '• Safety → LB: Allowed if 85+ tackle',
            '• LB → Safety: Allowed if 85+ coverage',
            '• CB → Safety: Always allowed',
            '• OL position changes: Free within OL',
            '• No HB/FB at WR',
            '• No WR/TE at HB',
            '• DL → LB: Only 3-4 scheme edges'
        ]
    },
    sim: {
        title: '📅 Sim Rules',
        rules: [
            '• Advance every 48 hours @ 10 PM EST',
            '• Must play user games or risk sim',
            '• Playoffs: 24 hour advances',
            '• Contact opponent within 12 hours',
            '• Stream/record all user games',
            '• Report scores in #game-results',
            '• No restarting games without approval',
            '• Injuries ON, 50 slider'
        ]
    },
    trades: {
        title: '💱 Trade Rules',
        rules: [
            '• All trades need 3 commissioner approvals',
            '• No trading draft picks 2+ years out',
            '• Trade deadline: Week 10',
            '• Max 3 trades per season with same team',
            '• Must post trade details in #trades',
            '• CPU trades require commissioner approval',
            '• No salary dump trades',
            '• Star players (90+) need fair compensation'
        ]
    },
    streaming: {
        title: '📺 Streaming Rules',
        rules: [
            '• All user games must be streamed or recorded',
            '• Upload to YouTube/Twitch if requested',
            '• No music/copyright content during streams',
            '• Commentary encouraged but not required',
            '• Archive streams for 1 week minimum',
            '• Report stream issues before game',
            '• Failure to stream = warning → suspension',
            '• Playoff games MUST be streamed live'
        ]
    }
};

module.exports = { rules };