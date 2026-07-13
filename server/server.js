const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'db.json');

app.use(cors());
app.use(express.json());

// Epoch start for Sisyphus dynamic score (fixed to July 13, 2026)
const SISYPHUS_EPOCH = Date.parse("2026-07-13T00:00:00Z");
const SISYPHUS_BASE = 9900000;
const SISYPHUS_RATE = 15; // pebbles per second

// Default bots/celebrities
const defaultEntries = [
    { id: 'rocky', name: "Dwayne 'The Rock' Johnson", avatar: "💪", baseScore: 125000000, baseTime: 125000000, desc: "The hardest man alive" },
    { id: 'medusa', name: "Medusa Gorgon", avatar: "🐍", baseScore: 5000000, baseTime: 5000000, desc: "Turns gaze to stone" },
    { id: 'patrick', name: "Patrick Star", avatar: "⭐", baseScore: 1500000, baseTime: 1500000, desc: "Rocky the Stone's owner" },
    { id: 'austin', name: "Steve 'Stone Cold' Austin", avatar: "🍻", baseScore: 800000, baseTime: 800000, desc: "Wrestling legend" },
    { id: 'boulder', name: "Sisyphus's Boulder", avatar: "🪨", baseScore: 350000, baseTime: 350000, desc: "Just rolls down" },
    { id: 'geodude', name: "Geodude", avatar: "✊", baseScore: 120000, baseTime: 120000, desc: "Rock-type Pokemon" },
    { id: 'rocky_pet', name: "Rocky's Pet Rock", avatar: "💎", baseScore: 40000, baseTime: 40000, desc: "Pet snail race winner" },
    { id: 'paper', name: "Paper", avatar: "📄", baseScore: 8000, baseTime: 8000, desc: "Stone's weakness" },
    { id: 'scissors', name: "Scissors", avatar: "✂️", baseScore: 1500, baseTime: 1500, desc: "Easy prey" }
];

// Load Database
let db = { players: {}, payments: {} };
if (fs.existsSync(DB_FILE)) {
    try {
        db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    } catch (e) {
        console.error("Error reading database file, starting fresh", e);
    }
}
if (!db.players) db.players = {};
if (!db.payments) db.payments = {};

function saveDb() {
    try {
        fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
    } catch (e) {
        console.error("Failed to save database file", e);
    }
}

// Generate Sisyphus data on the fly
function getDynamicSisyphus() {
    const elapsedSeconds = Math.max(0, Math.floor((Date.now() - SISYPHUS_EPOCH) / 1000));
    const currentScore = SISYPHUS_BASE + (elapsedSeconds * SISYPHUS_RATE);
    // Sisyphus time matches his score rate/seconds
    const currentTime = Math.floor(elapsedSeconds);
    
    return {
        id: 'sisyphus',
        name: "Sisyphus",
        avatar: "🧗",
        score: currentScore,
        timeObserved: currentTime,
        desc: "Endlessly rolls the stone up",
        rate: SISYPHUS_RATE
    };
}

// Leaderboard fetch endpoint
app.get('/api/leaderboard', (req, res) => {
    // 1. Build list of human players
    const humanPlayers = Object.values(db.players).map(p => ({
        id: p.id,
        name: p.username || "Anonymous",
        avatar: p.avatar || "👁️",
        score: p.pebbles || 0,
        timeObserved: p.timeObserved || 0,
        desc: p.desc || "Stone Keeper",
        isPlayer: false
    }));

    // 2. Add Sisyphus
    const sisyphus = getDynamicSisyphus();
    
    // 3. Add other default entries
    const bots = defaultEntries.map(b => ({
        id: b.id,
        name: b.name,
        avatar: b.avatar,
        score: b.baseScore,
        timeObserved: b.baseTime,
        desc: b.desc,
        isPlayer: false
    }));

    const allEntries = [...humanPlayers, sisyphus, ...bots];

    // Leaderboard by Pebbles
    const listByPebbles = [...allEntries];
    listByPebbles.sort((a, b) => b.score - a.score);
    const topPebbles = listByPebbles.slice(0, 50);

    // Leaderboard by Time
    const listByTime = [...allEntries];
    listByTime.sort((a, b) => b.timeObserved - a.timeObserved);
    const topTime = listByTime.slice(0, 50);

    res.json({
        byPebbles: topPebbles,
        byTime: topTime
    });
});

// Record submission endpoint with Anti-Cheat validation
app.post('/api/leaderboard', (req, res) => {
    const { playerId, username, pebbles, timeObserved, avatar, desc } = req.body;

    if (!playerId || typeof pebbles !== 'number' || typeof timeObserved !== 'number') {
        return res.status(400).json({ error: "Invalid request format" });
    }

    // Clean username
    const cleanUsername = (username || "Anonymous").substring(0, 25).trim();
    const cleanAvatar = (avatar || "👁️");
    const cleanDesc = (desc || "Stone Keeper").substring(0, 50).trim();

    // SERVER-SIDE ANTI-CHEAT
    const maxTheoreticalPebbles = (timeObserved * 15) + 5000;
    
    if (pebbles > maxTheoreticalPebbles) {
        console.warn(`[Anti-Cheat Triggered] Player ${cleanUsername} (${playerId}) submitted ${pebbles} pebbles for ${timeObserved} seconds observed.`);
        return res.status(403).json({ error: "Suspicious activity detected. Score rejected." });
    }

    // Update player record
    const existing = db.players[playerId] || {};
    
    // Only update if score or time is higher
    const newPebbles = Math.max(existing.pebbles || 0, pebbles);
    const newTime = Math.max(existing.timeObserved || 0, timeObserved);

    db.players[playerId] = {
        id: playerId,
        username: cleanUsername,
        avatar: cleanAvatar,
        desc: cleanDesc,
        pebbles: newPebbles,
        timeObserved: newTime,
        updatedAt: new Date().toISOString()
    };

    saveDb();

    res.json({ success: true });
});

// --- TON BLOCKCHAIN PAYMENT INTEGRATION ---
const WALLET_ADDRESS = "UQBfn2i3oh6FVAWDFRD1EspqW53zLFIouVP_YGKX2l5WcPS1";

async function checkTonBlockchain(expectedComment, expectedAmount) {
    try {
        // Fetch last 25 transactions from Toncenter
        const url = `https://toncenter.com/api/v2/getTransactions?address=${encodeURIComponent(WALLET_ADDRESS)}&limit=25`;
        const response = await fetch(url);
        if (!response.ok) {
            console.error("Toncenter API returned error status:", response.status);
            return false;
        }
        const data = await response.json();
        if (!data.ok || !data.result) {
            return false;
        }

        for (const tx of data.result) {
            const in_msg = tx.in_msg;
            if (!in_msg) continue;

            // 1. Check value (nanotons)
            const nanotonValue = parseFloat(in_msg.value);
            const expectedNanotons = expectedAmount * 1000000000;
            // Allow within 0.01 TON difference (rounding tolerance)
            const valueMatch = Math.abs(nanotonValue - expectedNanotons) < 10000000;

            if (!valueMatch) continue;

            // 2. Decode & check text message comment
            let comment = "";
            if (in_msg.message) {
                comment = in_msg.message;
            } else if (in_msg.msg_data && in_msg.msg_data.text) {
                try {
                    // Toncenter msg_data.text is base64 encoded for security/format
                    comment = Buffer.from(in_msg.msg_data.text, 'base64').toString('utf8');
                } catch (e) {
                    comment = in_msg.msg_data.text;
                }
            }

            if (comment.trim() === expectedComment.trim()) {
                console.log(`[TON Payment Confirmed] Found matching tx. Comment: "${comment}", Amount: ${expectedAmount} TON`);
                return true;
            }
        }
    } catch (e) {
        console.error("Error verifying TON payment on-chain:", e);
    }
    return false;
}

// 1. POST Create Payment Request
app.post('/api/payments/create', (req, res) => {
    const { playerId, amount, itemType, itemId } = req.body;
    if (!playerId || !amount || !itemType) {
        return res.status(400).json({ error: "Missing required parameters" });
    }

    // Generate unique payment ID and comment code
    const paymentId = 'pay_' + Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 10);
    const comment = 'stone_' + Math.random().toString(36).substring(2, 8); // e.g. stone_3f8da2

    db.payments[paymentId] = {
        paymentId,
        playerId,
        amount: parseFloat(amount),
        comment,
        itemType,
        itemId,
        status: 'pending',
        createdAt: new Date().toISOString()
    };
    saveDb();

    res.json({
        success: true,
        paymentId,
        comment,
        wallet: WALLET_ADDRESS,
        amount
    });
});

// 2. GET Payment Status / Verify Payment
app.get('/api/payments/status/:paymentId', async (req, res) => {
    const { paymentId } = req.params;
    const payment = db.payments[paymentId];

    if (!payment) {
        return res.status(404).json({ error: "Payment request not found" });
    }

    if (payment.status === 'completed') {
        return res.json({
            status: 'completed',
            itemType: payment.itemType,
            itemId: payment.itemId,
            pebblesAwarded: Math.floor(payment.amount * 50000)
        });
    }

    // Check TON blockchain
    const isPaid = await checkTonBlockchain(payment.comment, payment.amount);
    if (isPaid) {
        payment.status = 'completed';
        payment.completedAt = new Date().toISOString();
        saveDb();

        return res.json({
            status: 'completed',
            itemType: payment.itemType,
            itemId: payment.itemId,
            pebblesAwarded: Math.floor(payment.amount * 50000)
        });
    }

    res.json({ status: 'pending' });
});

app.listen(PORT, () => {
    console.log(`Rock Simulator Server running on port ${PORT}`);
});
