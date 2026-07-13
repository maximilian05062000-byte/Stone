const DEVELOPER_TON_WALLET = "UQBfn2i3oh6FVAWDFRD1EspqW53zLFIouVP_YGKX2l5WcPS1"; // User's real TON address
const PEBBLES_PER_TON = 50000;
const SERVER_API_URL = "https://stone-fva7.onrender.com"; // Deployed URL in production (e.g. Render/Vercel)

// --- STATE MANAGEMENT ---
let state = {
    playerId: null, // Generated dynamically
    username: 'Anonymous',
    usernameSet: false, // Flag to check if they have set a custom username on startup
    pebbles: 0,
    totalObservedTime: 0,
    activeSkin: 'granite',
    purchasedSkins: ['granite'],
    speedBoosterEndTime: 0, // Timestamp
    autoclickerEndTime: 0,  // Timestamp
    soundEnabled: true,
    walletConnected: false,
    walletAddress: null,
    highestRank: 9999
};

// SHA-256 state signature for anti-cheat protection
async function calculateHash(stateObj) {
    const payload = {
        pebbles: stateObj.pebbles,
        totalObservedTime: stateObj.totalObservedTime,
        purchasedSkins: stateObj.purchasedSkins.slice().sort(),
        activeSkin: stateObj.activeSkin
    };
    const salt = "stone_secret_salt_1337_obs";
    const dataString = JSON.stringify(payload) + salt;
    const encoder = new TextEncoder();
    const data = encoder.encode(dataString);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// Default Leaderboard Entries
let leaderboardEntries = [
    { id: 'rocky', name: "Dwayne 'The Rock' Johnson", avatar: "💪", baseScore: 125000000, baseTime: 125000000, rate: 0, desc: "The hardest man alive" },
    { id: 'medusa', name: "Medusa", avatar: "🐍", baseScore: 5000000, baseTime: 5000000, rate: 0, desc: "Petrifies with a glance" },
    { id: 'patrick', name: "Patrick Star", avatar: "⭐", baseScore: 1500000, baseTime: 1500000, rate: 0, desc: "Owner of Rocky the Rock" },
    { id: 'austin', name: "Steve 'Stone Cold' Austin", avatar: "🍻", baseScore: 800000, baseTime: 800000, rate: 0, desc: "Wrestling Legend" },
    { id: 'boulder', name: "Sisyphus's Boulder", avatar: "🪨", baseScore: 350000, baseTime: 350000, rate: 0, desc: "Just rolls down" },
    { id: 'geodude', name: "Geodude", avatar: "✊", baseScore: 120000, baseTime: 120000, rate: 0, desc: "Rock-type Pokemon" },
    { id: 'rocky_pet', name: "Rocky the Pet Rock", avatar: "💎", baseScore: 40000, baseTime: 40000, rate: 0, desc: "Snail race winner" },
    { id: 'paper', name: "Paper", avatar: "📄", baseScore: 8000, baseTime: 8000, rate: 0, desc: "The stone's weakness" },
    { id: 'scissors', name: "Scissors", avatar: "✂️", baseScore: 1500, baseTime: 1500, rate: 0, desc: "Easy prey" }
];

// --- WEB AUDIO SYNTHESIZER ---
const AudioEngine = {
    ctx: null,

    init() {
        if (!this.ctx) {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    },

    play(freq, type, duration, vol = 0.1) {
        if (!state.soundEnabled) return;
        this.init();
        try {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            
            osc.type = type;
            osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
            
            gain.gain.setValueAtTime(vol, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);
            
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            
            osc.start();
            osc.stop(this.ctx.currentTime + duration);
        } catch (e) {
            console.error("Audio error", e);
        }
    },

    playClick() {
        this.play(800, 'sine', 0.08, 0.15);
    },

    playAlert() {
        this.play(440, 'sawtooth', 0.2, 0.1);
        setTimeout(() => this.play(330, 'sawtooth', 0.2, 0.1), 150);
    },

    playSuccess() {
        // Upward chime
        const now = this.ctx ? this.ctx.currentTime : 0;
        this.play(523.25, 'triangle', 0.1, 0.15); // C5
        setTimeout(() => this.play(659.25, 'triangle', 0.1, 0.15), 80); // E5
        setTimeout(() => this.play(783.99, 'triangle', 0.15, 0.15), 160); // G5
        setTimeout(() => this.play(1046.50, 'triangle', 0.3, 0.2), 240); // C6
    },

    playFailure() {
        // Downward buzz
        this.play(220, 'sawtooth', 0.3, 0.2);
        setTimeout(() => this.play(147, 'sawtooth', 0.5, 0.2), 150);
    },

    playPurchase() {
        // Happy ding
        this.play(587.33, 'sine', 0.1, 0.15); // D5
        setTimeout(() => this.play(880.00, 'sine', 0.25, 0.2), 100); // A5
    }
};

// --- GAME STATE PERSISTENCE ---
async function loadGame() {
    const saved = localStorage.getItem('stone_simulator_save');
    const savedHash = localStorage.getItem('stone_simulator_hash');
    if (saved) {
        try {
            const data = JSON.parse(saved);
            
            // Validate hash (Anti-Cheat)
            if (data.pebbles > 0 || data.totalObservedTime > 0) {
                const expectedHash = await calculateHash(data);
                if (savedHash !== expectedHash) {
                    console.warn("Anti-Cheat: Save file tamper detected!");
                    showToast("⚠️ Save file corrupted! Score reset.");
                    state.pebbles = 0;
                    state.totalObservedTime = 0;
                    state.activeSkin = 'granite';
                    state.purchasedSkins = ['granite'];
                    await saveGame();
                    return;
                }
            }
            
            state = {
                ...state,
                ...data,
                username: data.username || state.username || 'Anonymous',
                playerId: data.playerId || state.playerId || ('player_' + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15)),
                usernameSet: data.usernameSet || state.usernameSet || false
            };
            
            // Adjust skin classes on load
            const stone = document.getElementById('stone-element');
            if (stone) stone.className = `stone ${state.activeSkin}`;
        } catch (e) {
            console.error("Failed to load save", e);
        }
    }
}

// Ask for name once on startup
async function checkUsernameOnStartup() {
    if (!state.usernameSet || state.username === "Anonymous") {
        let name = prompt("Welcome to The Stone Simulator!\n\nEnter your name for the Order of Stone Keepers:", "");
        if (name) {
            name = name.trim().substring(0, 20);
            if (name) {
                state.username = name;
                state.usernameSet = true;
                await saveGame();
                showToast(`Welcome, ${name}!`);
            }
        } else {
            state.username = "Anonymous";
            state.usernameSet = true;
            await saveGame();
        }
    }
}

async function saveGame() {
    if (!state.playerId) {
        state.playerId = 'player_' + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
    }
    localStorage.setItem('stone_simulator_save', JSON.stringify(state));
    const currentHash = await calculateHash(state);
    localStorage.setItem('stone_simulator_hash', currentHash);
    
    // Post score to global leaderboard
    submitScoreToServer();
}

async function submitScoreToServer() {
    if (!state.playerId) return;
    try {
        await fetch(`${SERVER_API_URL}/api/leaderboard`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                playerId: state.playerId,
                username: state.username,
                pebbles: state.pebbles,
                timeObserved: state.totalObservedTime,
                avatar: state.activeSkin === 'gold' ? '👑' : (state.activeSkin === 'cyberpunk' ? '👾' : (state.activeSkin === 'void' ? '🌌' : '👁️')),
                desc: `Хранитель (${state.activeSkin})`
            })
        });
    } catch (e) {
        console.error("Failed to submit score to server", e);
    }
}

// --- HELPERS ---
function formatTime(sec) {
    const hrs = Math.floor(sec / 3600).toString().padStart(2, '0');
    const mins = Math.floor((sec % 3600) / 60).toString().padStart(2, '0');
    const secs = (sec % 60).toString().padStart(2, '0');
    return `${hrs}:${mins}:${secs}`;
}

function showToast(message) {
    const toast = document.getElementById('toast');
    document.getElementById('toast-message').innerText = message;
    toast.classList.add('visible');
    toast.classList.remove('hidden');
    
    // Clear previous timeouts if any
    if (toast.timeoutId) clearTimeout(toast.timeoutId);
    
    toast.timeoutId = setTimeout(() => {
        toast.classList.remove('visible');
        setTimeout(() => toast.classList.add('hidden'), 300);
    }, 2500);
}

// --- DYNAMIC LEADERBOARD ENGINE ---
let activeLeaderboardTab = 'pebbles';
let cachedLeaderboardData = null;

// Offline fallback leaderboard generator
function getOfflineLeaderboard(tab) {
    const sisyphusScore = Math.floor(9900000 + (state.totalObservedTime * 15));
    const sisyphusTime = state.totalObservedTime;
    
    const sisyphusEntry = { id: 'sisyphus', name: "Sisyphus", avatar: "🧗", score: sisyphusScore, timeObserved: sisyphusTime, desc: "Endlessly rolling a boulder", rate: 15 };
    const playerEntry = { id: state.playerId || 'player', name: state.username || "Anonymous", avatar: "👁️", score: state.pebbles, timeObserved: state.totalObservedTime, desc: "Loyal stone keeper" };
    
    const bots = leaderboardEntries.map(b => ({
        id: b.id,
        name: b.name,
        avatar: b.avatar,
        score: b.baseScore,
        timeObserved: b.baseTime,
        desc: b.desc
    }));
    
    const list = [playerEntry, sisyphusEntry, ...bots];
    
    if (tab === 'pebbles') {
        list.sort((a, b) => b.score - a.score);
    } else {
        list.sort((a, b) => b.timeObserved - a.timeObserved);
    }
    return list.slice(0, 50);
}

async function fetchLeaderboardData() {
    try {
        const response = await fetch(`${SERVER_API_URL}/api/leaderboard`);
        cachedLeaderboardData = await response.json();
    } catch (e) {
        console.error("Failed to fetch online leaderboard, using offline mock", e);
        cachedLeaderboardData = {
            byPebbles: getOfflineLeaderboard('pebbles'),
            byTime: getOfflineLeaderboard('time')
        };
    }
}

function updateLeaderboardUI() {
    const listContainer = document.getElementById('leaderboard-entries');
    if (!listContainer) return;
    
    // Fallback if not loaded yet
    if (!cachedLeaderboardData) {
        cachedLeaderboardData = {
            byPebbles: getOfflineLeaderboard('pebbles'),
            byTime: getOfflineLeaderboard('time')
        };
    }
    
    const list = activeLeaderboardTab === 'pebbles' ? cachedLeaderboardData.byPebbles : cachedLeaderboardData.byTime;
    listContainer.innerHTML = '';
    
    let playerRank = 9999;
    
    list.forEach((item, index) => {
        const rank = index + 1;
        const isPlayer = item.id === state.playerId;
        if (isPlayer) {
            playerRank = rank;
        }
        
        let rankClass = '';
        if (rank === 1) rankClass = 'rank-gold';
        else if (rank === 2) rankClass = 'rank-silver';
        else if (rank === 3) rankClass = 'rank-bronze';
        
        const itemEl = document.createElement('div');
        itemEl.className = `leaderboard-item ${isPlayer ? 'player-rank' : ''} ${item.id === 'sisyphus' ? 'sisyphus-rank' : ''}`;
        itemEl.setAttribute('data-player-id', item.id);
        
        const scoreLabel = activeLeaderboardTab === 'pebbles' 
            ? `${item.score.toLocaleString()} pebbles` 
            : formatTime(item.timeObserved);
            
        const subLabel = item.id === 'sisyphus' && activeLeaderboardTab === 'pebbles'
            ? '<span class="rank-score-sub">+15/sec</span>' 
            : '';
        
        itemEl.innerHTML = `
            <div class="rank-number ${rankClass}">#${rank}</div>
            <div class="rank-avatar">${item.avatar}</div>
            <div class="rank-name-area">
                <span class="rank-name">${isPlayer ? `${state.username} (You)` : item.name}</span>
                <span class="rank-subtitle">${item.desc}</span>
            </div>
            <div class="rank-score">
                ${scoreLabel}
                ${subLabel}
            </div>
        `;
        
        listContainer.appendChild(itemEl);
    });
    
    // Check rank milestone change (only on Pebbles tab)
    if (activeLeaderboardTab === 'pebbles' && playerRank < state.highestRank) {
        if (state.highestRank !== 9999) {
            showToast(`🎉 You rose in the Order to rank #${playerRank}!`);
            AudioEngine.playSuccess();
        }
        state.highestRank = playerRank;
        saveGame();
    }
}

// Live ticking on open Leaderboard Modal
function tickLeaderboardLive() {
    // 1. Update Sisyphus
    const sisyphusEl = document.querySelector('[data-player-id="sisyphus"] .rank-score');
    if (sisyphusEl) {
        if (activeLeaderboardTab === 'pebbles') {
            const elapsed = Math.max(0, Math.floor((Date.now() - Date.parse("2026-07-13T00:00:00Z")) / 1000));
            const currentScore = 9900000 + (elapsed * 15);
            sisyphusEl.innerHTML = `${currentScore.toLocaleString()} pebbles <span class="rank-score-sub">+15/sec</span>`;
        } else {
            const elapsed = Math.max(0, Math.floor((Date.now() - Date.parse("2026-07-13T00:00:00Z")) / 1000));
            sisyphusEl.innerHTML = formatTime(elapsed);
        }
    }
    
    // 2. Update player's own score
    if (state.playerId) {
        const playerEl = document.querySelector(`[data-player-id="${state.playerId}"] .rank-score`);
        if (playerEl) {
            if (activeLeaderboardTab === 'pebbles') {
                playerEl.innerText = `${state.pebbles.toLocaleString()} pebbles`;
            } else {
                playerEl.innerText = formatTime(state.totalObservedTime);
            }
        }
    }
}

// --- BOOSTER SYSTEMS ---
function getSpeedMultiplier() {
    const now = Date.now();
    return now < state.speedBoosterEndTime ? 2.0 : 1.0;
}

function isAutoclickerActive() {
    const now = Date.now();
    return now < state.autoclickerEndTime;
}

function updateBoostersUI() {
    const now = Date.now();
    const speedTimer = document.getElementById('speed-booster-timer');
    const autoTimer = document.getElementById('autoclicker-timer');
    const speedBadge = document.getElementById('speed-multiplier');
    const pebblesPerSec = document.getElementById('pebbles-per-sec');
    
    const mult = getSpeedMultiplier();
    speedBadge.innerText = `Скорость: ${mult.toFixed(1)}x`;
    pebblesPerSec.innerText = mult;

    if (now < state.speedBoosterEndTime) {
        const left = Math.ceil((state.speedBoosterEndTime - now) / 1000);
        speedTimer.innerText = `Активно: ${left} сек`;
        speedTimer.classList.add('text-green');
    } else {
        speedTimer.innerText = "Не активно";
        speedTimer.classList.remove('text-green');
    }

    if (now < state.autoclickerEndTime) {
        const left = Math.ceil((state.autoclickerEndTime - now) / 1000);
        autoTimer.innerText = `Активно: ${left} сек`;
        autoTimer.classList.add('text-green');
    } else {
        autoTimer.innerText = "Не активно";
        autoTimer.classList.remove('text-green');
    }
}

// --- VISUAL CLICK EFFECTS ---
function createClickEffect(x, y, text) {
    const container = document.getElementById('click-effects-container');
    const effect = document.createElement('div');
    effect.className = 'floating-number';
    effect.innerText = text;
    
    // Position slightly offset from cursor
    effect.style.left = `${x - 15}px`;
    effect.style.top = `${y - 20}px`;
    
    container.appendChild(effect);
    
    // Spawn tiny decorative sparks
    for (let i = 0; i < 4; i++) {
        const spark = document.createElement('div');
        spark.style.position = 'absolute';
        spark.style.width = '6px';
        spark.style.height = '6px';
        spark.style.borderRadius = '50%';
        spark.style.left = `${x}px`;
        spark.style.top = `${y}px`;
        
        let color = 'var(--cyan-glow)';
        if (state.activeSkin === 'cyberpunk') color = 'var(--purple-glow)';
        else if (state.activeSkin === 'gold') color = 'var(--gold-glow)';
        else if (state.activeSkin === 'void') color = 'var(--pink-glow)';
        
        spark.style.backgroundColor = color;
        spark.style.boxShadow = `0 0 6px ${color}`;
        
        const angle = Math.random() * Math.PI * 2;
        const velocity = Math.random() * 30 + 10;
        const tx = Math.cos(angle) * velocity;
        const ty = Math.sin(angle) * velocity;
        
        spark.animate([
            { transform: 'translate(0, 0) scale(1)', opacity: 1 },
            { transform: `translate(${tx}px, ${ty}px) scale(0)`, opacity: 0 }
        ], {
            duration: 600,
            easing: 'cubic-bezier(0.1, 0.8, 0.3, 1)',
            fill: 'forwards'
        });
        
        container.appendChild(spark);
        setTimeout(() => spark.remove(), 600);
    }
    
    setTimeout(() => {
        effect.remove();
    }, 800);
}

// --- ANTI-AFK ENGINE ---
const AFK_STATE = {
    INACTIVE: 0,
    CHECKING: 1,
    SLEEPING: 2
};

let afkStatus = AFK_STATE.INACTIVE;
let afkTimerId = null;
let afkCheckTimeoutId = null;
let afkStartTimestamp = 0;
const AFK_CHECK_DURATION = 5000; // 5 seconds to respond

function scheduleNextAFKCheck() {
    if (afkStatus !== AFK_STATE.INACTIVE) return;
    
    // Random interval between 10 and 50 seconds
    const interval = Math.random() * 40000 + 10000;
    
    if (afkTimerId) clearTimeout(afkTimerId);
    
    afkTimerId = setTimeout(() => {
        triggerAFKCheck();
    }, interval);
}

function triggerAFKCheck() {
    if (isAutoclickerActive()) {
        // Automatically bypass check
        showToast("🛡️ Проверка AFK заблокирована автокликером!");
        AudioEngine.playSuccess();
        scheduleNextAFKCheck();
        return;
    }
    
    afkStatus = AFK_STATE.CHECKING;
    afkStartTimestamp = Date.now();
    
    // UI changes
    document.getElementById('afk-warning').classList.remove('hidden');
    document.getElementById('afk-rune').classList.remove('hidden');
    
    // Status dot changes to pulsing red
    const statusDot = document.getElementById('status-pulse');
    statusDot.className = 'status-dot pulsing-red';
    document.getElementById('status-text').innerText = "ВНИМАНИЕ: Проверка присутствия!";
    
    // Reposition AFK rune randomly on the stone
    const rune = document.getElementById('afk-rune');
    const rx = Math.random() * 50 + 25; // 25% to 75%
    const ry = Math.random() * 50 + 25; // 25% to 75%
    rune.style.left = `calc(${rx}% - 30px)`;
    rune.style.top = `calc(${ry}% - 30px)`;
    
    // Sound alert
    AudioEngine.playAlert();
    const alertInterval = setInterval(() => {
        if (afkStatus === AFK_STATE.CHECKING) {
            AudioEngine.playAlert();
        } else {
            clearInterval(alertInterval);
        }
    }, 1000);

    // Update progress bar
    function updateProgress() {
        if (afkStatus !== AFK_STATE.CHECKING) return;
        const elapsed = Date.now() - afkStartTimestamp;
        const percentage = Math.max(0, 100 - (elapsed / AFK_CHECK_DURATION * 100));
        document.getElementById('afk-progress').style.width = `${percentage}%`;
        
        if (elapsed < AFK_CHECK_DURATION) {
            requestAnimationFrame(updateProgress);
        }
    }
    requestAnimationFrame(updateProgress);

    // Timeout failure
    if (afkCheckTimeoutId) clearTimeout(afkCheckTimeoutId);
    afkCheckTimeoutId = setTimeout(() => {
        failAFKCheck();
    }, AFK_CHECK_DURATION);
}

function passAFKCheck() {
    if (afkStatus !== AFK_STATE.CHECKING) return;
    
    afkStatus = AFK_STATE.INACTIVE;
    if (afkCheckTimeoutId) clearTimeout(afkCheckTimeoutId);
    
    // Award bonus pebbles
    state.pebbles += 100;
    saveGame();
    
    // UI reset
    document.getElementById('afk-warning').classList.add('hidden');
    document.getElementById('afk-rune').classList.add('hidden');
    
    const statusDot = document.getElementById('status-pulse');
    statusDot.className = 'status-dot pulsing-green';
    document.getElementById('status-text').innerText = "Идет созерцание камня...";
    
    showToast("Проверка пройдена! (+100 камней)");
    AudioEngine.playSuccess();
    
    scheduleNextAFKCheck();
}

function failAFKCheck() {
    afkStatus = AFK_STATE.SLEEPING;
    if (afkCheckTimeoutId) clearTimeout(afkCheckTimeoutId);
    
    // Hide rune, but warning stays with new text
    document.getElementById('afk-rune').classList.add('hidden');
    document.getElementById('afk-warning').innerHTML = `
        <div class="afk-alert-box">
            <span class="afk-title">ВЫ ЗАСНУЛИ!</span>
            <p class="afk-subtitle">Генерация приостановлена. Нажмите на экран, чтобы проснуться!</p>
            <button id="wake-up-btn" class="btn btn-yellow btn-full" style="margin-top: 8px;">ПРОСНУТЬСЯ</button>
        </div>
    `;
    
    document.getElementById('status-text').innerText = "Вы уснули. Нажмите, чтобы проснуться.";
    
    AudioEngine.playFailure();
    
    // Attach wake up listener
    setTimeout(() => {
        const wakeBtn = document.getElementById('wake-up-btn');
        if (wakeBtn) {
            wakeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                wakeUp();
            });
        }
    }, 50);
}

function wakeUp() {
    if (afkStatus !== AFK_STATE.SLEEPING) return;
    
    afkStatus = AFK_STATE.INACTIVE;
    
    // Restore default AFK warning markup
    document.getElementById('afk-warning').innerHTML = `
        <div class="afk-alert-box">
            <span class="afk-title">ATTENTION! AFK CHECK</span>
            <p class="afk-subtitle">Click the glowing rune on the stone!</p>
            <div class="progress-bar-container">
                <div id="afk-progress" class="progress-bar-fill"></div>
            </div>
        </div>
    `;
    document.getElementById('afk-warning').classList.add('hidden');
    
    const statusDot = document.getElementById('status-pulse');
    statusDot.className = 'status-dot pulsing-green';
    document.getElementById('status-text').innerText = "Contemplating the stone...";
    
    showToast("You woke up!");
    AudioEngine.playSuccess();
    
    scheduleNextAFKCheck();
}

// --- DONATE & WALLET FLOWS ---
let activeDonationPreset = null; // Can hold a callback or item data if buying via TON

function initDonateFlow() {
    const walletBtn = document.getElementById('wallet-btn');
    const walletText = document.getElementById('wallet-btn-text');
    const confirmDonBtn = document.getElementById('confirm-donation-btn');
    const starsDonBtn = document.getElementById('stars-donation-btn');
    const backBtn = document.getElementById('back-to-donate-btn');
    const donateModal = document.getElementById('donate-modal');
    
    // Mock TON wallet connect
    walletBtn.addEventListener('click', () => {
        if (!state.walletConnected) {
            walletBtn.disabled = true;
            walletText.innerText = "Connecting...";
            
            setTimeout(() => {
                state.walletConnected = true;
                state.walletAddress = "EQD4_yH...uW3xYz";
                walletBtn.disabled = false;
                walletBtn.classList.add('connected');
                walletText.innerText = "EQD4_yH...uW3xYz";
                showToast("TON Wallet connected!");
                AudioEngine.playSuccess();
                saveGame();
            }, 1200);
        } else {
            // Disconnect
            state.walletConnected = false;
            state.walletAddress = null;
            walletBtn.classList.remove('connected');
            walletText.innerText = "Connect TON";
            showToast("Wallet disconnected");
            AudioEngine.playClick();
            saveGame();
        }
    });

    // Standard donation click
    confirmDonBtn.addEventListener('click', () => {
        const amountInput = document.getElementById('donate-amount');
        const amount = parseFloat(amountInput.value) || 1.0;
        
        generateTONPayment(amount, "Donation to Stone Simulator");
    });

    // Mock Telegram Stars donation
    starsDonBtn.addEventListener('click', () => {
        showToast("Purchasing 50 Stars...");
        AudioEngine.playClick();
        
        setTimeout(() => {
            // Show fake native transaction window
            const conf = confirm("Confirm payment of 50 Telegram Stars for the 'Premium Keeper' pack?");
            if (conf) {
                showToast("Stars donation received! Boost activated.");
                // Award premium pack
                state.pebbles += 1500000;
                // Add Cyberpunk and Gold skin
                if (!state.purchasedSkins.includes('cyberpunk')) state.purchasedSkins.push('cyberpunk');
                if (!state.purchasedSkins.includes('gold')) state.purchasedSkins.push('gold');
                // Give 20 mins speedup & 20 mins auto-clicker
                state.speedBoosterEndTime = Math.max(state.speedBoosterEndTime, Date.now()) + 1200000;
                state.autoclickerEndTime = Math.max(state.autoclickerEndTime, Date.now()) + 1200000;
                
                AudioEngine.playSuccess();
                saveGame();
                updateBoostersUI();
                closeAllModals();
            }
        }, 800);
    });

    backBtn.addEventListener('click', () => {
        document.getElementById('donate-step-connect').classList.remove('hidden');
        document.getElementById('donate-step-pay').classList.add('hidden');
        activeDonationPreset = null;
    });
}

function generateTONPayment(amount, comment) {
    document.getElementById('donate-step-connect').classList.add('hidden');
    document.getElementById('donate-step-pay').classList.remove('hidden');
    
    // Determine item details from comment
    let itemType = 'donation';
    let itemId = null;
    if (comment.startsWith('buy_')) {
        const target = comment.substring(4);
        if (['cyberpunk', 'gold', 'void'].includes(target)) {
            itemType = 'skin';
            itemId = target;
        } else if (['time_dilation', 'autoclicker'].includes(target)) {
            itemType = 'booster';
            itemId = target;
        }
    }
    
    // Show loading state
    document.getElementById('pay-address').innerText = "Loading...";
    document.getElementById('pay-amount').innerText = `${amount.toFixed(2)} TON`;
    document.getElementById('pay-comment').innerText = "Generating...";
    const qrContainer = document.getElementById('qrcode');
    qrContainer.innerHTML = 'Generating...';

    // Call server to create a payment request
    fetch(`${SERVER_API_URL}/api/payments/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            playerId: state.playerId,
            amount: amount,
            itemType: itemType,
            itemId: itemId
        })
    })
    .then(response => {
        if (!response.ok) throw new Error("Server error");
        return response.json();
    })
    .then(payData => {
        const ref = payData.comment;
        const tonAddress = payData.wallet;
        
        // Fill text details
        document.getElementById('pay-address').innerText = tonAddress;
        document.getElementById('pay-amount').innerText = `${amount.toFixed(2)} TON`;
        document.getElementById('pay-comment').innerText = ref;

        // Generate TON Link: ton://transfer/address?amount=nanotons&text=comment
        const nanotons = Math.floor(amount * 1000000000);
        const tonUri = `ton://transfer/${tonAddress}?amount=${nanotons}&text=${encodeURIComponent(ref)}`;
        
        const tonLink = document.getElementById('ton-link');
        tonLink.href = tonUri;
        
        // Generate QR Code inside container
        qrContainer.innerHTML = '';
        new QRCode(qrContainer, {
            text: tonUri,
            width: 160,
            height: 160,
            colorDark: "#0a0e17",
            colorLight: "#ffffff",
            correctLevel: QRCode.CorrectLevel.M
        });

        // Set up polling interval (every 5 seconds)
        let pollCount = 0;
        const paymentCheckInterval = setInterval(async () => {
            pollCount++;
            // If modal was closed, cancel check
            if (document.getElementById('donate-modal').classList.contains('hidden') || activeDonationPreset === null) {
                clearInterval(paymentCheckInterval);
                return;
            }

            // Max poll time: 10 minutes (120 polls)
            if (pollCount > 120) {
                clearInterval(paymentCheckInterval);
                showToast("Payment timeout. Please try again.");
                closeAllModals();
                return;
            }

            try {
                const statusRes = await fetch(`${SERVER_API_URL}/api/payments/status/${payData.paymentId}`);
                if (statusRes.ok) {
                    const statusData = await statusRes.json();
                    if (statusData.status === 'completed') {
                        clearInterval(paymentCheckInterval);
                        confirmTONPurchaseSuccess(statusData);
                    }
                }
            } catch (e) {
                console.error("Error polling payment status:", e);
            }
        }, 5000);

        activeDonationPreset = {
            paymentId: payData.paymentId,
            intervalId: paymentCheckInterval
        };
        
        // Also support open wallet link
        tonLink.onclick = () => {
            showToast("Opening TON Wallet...");
        };
    })
    .catch(e => {
        console.error("Payment generation failed:", e);
        showToast("Error generating payment address");
        qrContainer.innerText = "[Payment Error]";
    });
}

function confirmTONPurchaseSuccess(statusData) {
    showToast(`💎 Payment detected successfully on TON blockchain!`);
    AudioEngine.playSuccess();
    
    if (statusData.itemType === 'skin') {
        unlockSkin(statusData.itemId);
    } else if (statusData.itemType === 'booster') {
        activateBooster(statusData.itemId, 600000); // 10 mins
    } else if (statusData.itemType === 'donation') {
        const reward = statusData.pebblesAwarded || 0;
        state.pebbles += reward;
        showToast(`You received ${reward.toLocaleString()} pebbles in appreciation!`);
    }

    saveGame();
    closeAllModals();
    activeDonationPreset = null;
}

function unlockSkin(skinId) {
    if (!state.purchasedSkins.includes(skinId)) {
        state.purchasedSkins.push(skinId);
    }
    state.activeSkin = skinId;
    document.getElementById('stone-element').className = `stone ${skinId}`;
    saveGame();
    updateShopUI();
    showToast(`Skin '${skinId}' equipped successfully!`);
}

function activateBooster(boosterId, durationMs) {
    const now = Date.now();
    if (boosterId === 'time_dilation') {
        state.speedBoosterEndTime = Math.max(state.speedBoosterEndTime, now) + durationMs;
    } else if (boosterId === 'autoclicker') {
        state.autoclickerEndTime = Math.max(state.autoclickerEndTime, now) + durationMs;
    }
    saveGame();
    updateBoostersUI();
}

// --- SHOP LOGIC ---
function updateShopUI() {
    const skinButtons = document.querySelectorAll('.buy-skin-btn');
    skinButtons.forEach(btn => {
        const skin = btn.dataset.skin;
        const price = parseInt(btn.dataset.price);
        const ton = parseFloat(btn.dataset.ton);
        
        if (state.activeSkin === skin) {
            btn.innerText = "Equipped";
            btn.className = "btn buy-skin-btn equipped";
            btn.disabled = true;
        } else if (state.purchasedSkins.includes(skin)) {
            btn.innerText = "Equip";
            btn.className = "btn btn-primary buy-skin-btn";
            btn.disabled = false;
        } else {
            // Needs purchase
            btn.innerText = `${price.toLocaleString()} pebbles or ${ton} TON`;
            btn.disabled = false;
        }
    });
}

function initShopFlow() {
    // Tab switching
    const tabs = document.querySelectorAll('.tab-btn');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            
            const target = tab.dataset.tab;
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            document.getElementById(`tab-${target}`).classList.add('active');
            AudioEngine.playClick();
        });
    });

    // Buy Skins Click
    const buySkinBtns = document.querySelectorAll('.buy-skin-btn');
    buySkinBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            const skin = btn.dataset.skin;
            const price = parseInt(btn.dataset.price);
            const ton = parseFloat(btn.dataset.ton);
            
            if (state.purchasedSkins.includes(skin)) {
                // Just equip
                state.activeSkin = skin;
                document.getElementById('stone-element').className = `stone ${skin}`;
                saveGame();
                updateShopUI();
                AudioEngine.playClick();
                showToast("The stone has transformed.");
            } else {
                // Prompt purchase options
                if (state.pebbles >= price) {
                    state.pebbles -= price;
                    state.purchasedSkins.push(skin);
                    state.activeSkin = skin;
                    document.getElementById('stone-element').className = `stone ${skin}`;
                    saveGame();
                    updateShopUI();
                    AudioEngine.playPurchase();
                    showToast("Skin purchased successfully!");
                } else {
                    // Offer TON pay
                    AudioEngine.playClick();
                    const conf = confirm(`Not enough pebbles! Would you like to buy this skin instantly for ${ton} TON?`);
                    if (conf) {
                        closeAllModals();
                        // Open donate modal preset
                        document.getElementById('donate-modal').classList.remove('hidden');
                        generateTONPayment(ton, `buy_${skin}`);
                    }
                }
            }
        });
    });

    // Buy Boosters Click
    const buyBoosterBtns = document.querySelectorAll('.buy-booster-btn');
    buyBoosterBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const booster = btn.dataset.booster;
            const price = parseInt(btn.dataset.price);
            const ton = parseFloat(btn.dataset.ton);
            
            if (state.pebbles >= price) {
                state.pebbles -= price;
                activateBooster(booster, 600000); // 10 minutes (600,000 ms)
                saveGame();
                updateBoostersUI();
                AudioEngine.playPurchase();
                showToast("Boost activated for 10 minutes!");
            } else {
                AudioEngine.playClick();
                const conf = confirm(`Not enough pebbles! Would you like to buy this boost for ${ton} TON?`);
                if (conf) {
                    closeAllModals();
                    document.getElementById('donate-modal').classList.remove('hidden');
                    generateTONPayment(ton, `buy_${booster}`);
                }
            }
        });
    });
}

// --- MODAL UTILITIES ---
function closeAllModals() {
    document.querySelectorAll('.modal-overlay').forEach(modal => {
        modal.classList.add('hidden');
    });
    if (activeDonationPreset && activeDonationPreset.intervalId) {
        clearInterval(activeDonationPreset.intervalId);
    }
    activeDonationPreset = null;
}

function initModalHandlers() {
    const modalButtons = [
        { btn: 'leaderboard-btn', modal: 'leaderboard-modal', onOpen: async () => {
            const nameInput = document.getElementById('username-input');
            if (nameInput) nameInput.value = state.username || "Anonymous";
            await fetchLeaderboardData();
            updateLeaderboardUI();
        }},
        { btn: 'shop-btn', modal: 'shop-modal', onOpen: updateShopUI },
        { btn: 'donate-btn', modal: 'donate-modal', onOpen: () => {
            document.getElementById('donate-step-connect').classList.remove('hidden');
            document.getElementById('donate-step-pay').classList.add('hidden');
        }}
    ];

    modalButtons.forEach(config => {
        document.getElementById(config.btn).addEventListener('click', async () => {
            closeAllModals();
            document.getElementById(config.modal).classList.remove('hidden');
            AudioEngine.playClick();
            if (config.onOpen) await config.onOpen();
        });
    });

    // Close on &times; click
    document.querySelectorAll('.close-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            closeAllModals();
            AudioEngine.playClick();
        });
    });

    // Close on overlay click
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                closeAllModals();
                AudioEngine.playClick();
            }
        });
    });

    // Leaderboard tabs hooks
    const pebblesTab = document.getElementById('leaderboard-tab-pebbles');
    const timeTab = document.getElementById('leaderboard-tab-time');
    if (pebblesTab && timeTab) {
        pebblesTab.addEventListener('click', () => {
            pebblesTab.classList.add('active');
            timeTab.classList.remove('active');
            activeLeaderboardTab = 'pebbles';
            updateLeaderboardUI();
            AudioEngine.playClick();
        });
        timeTab.addEventListener('click', () => {
            timeTab.classList.add('active');
            pebblesTab.classList.remove('active');
            activeLeaderboardTab = 'time';
            updateLeaderboardUI();
            AudioEngine.playClick();
        });
    }

    // Username save hook
    const saveUserBtn = document.getElementById('save-username-btn');
    const nameInput = document.getElementById('username-input');
    if (saveUserBtn && nameInput) {
        saveUserBtn.addEventListener('click', async () => {
            const newName = nameInput.value.trim().substring(0, 20);
            if (newName) {
                state.username = newName;
                await saveGame();
                showToast("Nickname updated!");
                AudioEngine.playSuccess();
                await fetchLeaderboardData();
                updateLeaderboardUI();
            }
        });
    }
}

// --- GENERAL INTERACTION SETUP ---
function initInteraction() {
    const stone = document.getElementById('stone-element');
    
    // Core Stone click handler
    stone.addEventListener('click', (e) => {
        AudioEngine.playClick();
        
        // If waking up is needed and clicked stone
        if (afkStatus === AFK_STATE.SLEEPING) {
            wakeUp();
            return;
        }

        // Spawn particles
        const bounds = stone.getBoundingClientRect();
        const clickX = e.clientX || (bounds.left + bounds.width/2);
        const clickY = e.clientY || (bounds.top + bounds.height/2);

        // Click reward - REMOVED per user request (only passive generation or AFK checks give pebbles)
        // const mult = getSpeedMultiplier();
        // state.pebbles += mult;
        // saveGame();
        
        // Render floater (shows funny silent observation message)
        const messages = ["+0 pebbles", "Just a stone...", "Silence...", "Contemplate...", "Nothing...", "Stone...", "Ommm...", "Zen..."];
        const randomMsg = messages[Math.floor(Math.random() * messages.length)];
        createClickEffect(clickX, clickY, randomMsg);
        
        // Stats do not update on click anymore
    });

    // AFK Rune click
    const rune = document.getElementById('afk-rune');
    rune.addEventListener('click', (e) => {
        e.stopPropagation(); // Avoid double click on stone
        passAFKCheck();
    });

    // Sound toggle
    const soundBtn = document.getElementById('sound-btn');
    soundBtn.addEventListener('click', () => {
        state.soundEnabled = !state.soundEnabled;
        document.getElementById('sound-text').innerText = `Sound: ${state.soundEnabled ? 'On' : 'Off'}`;
        
        const soundIcon = document.getElementById('sound-icon');
        if (state.soundEnabled) {
            soundIcon.innerHTML = `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>`;
            AudioEngine.playClick();
        } else {
            soundIcon.innerHTML = `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>`;
        }
        saveGame();
    });
}

// --- CORE TICK ENGINE ---
function startGameLoop() {
    let tickCount = 0;
    
    setInterval(() => {
        const now = Date.now();
        
        // Update boost timer displays
        updateBoostersUI();

        // If player is sleeping, halt passive accumulation
        if (afkStatus === AFK_STATE.SLEEPING) {
            return;
        }

        // 1. Passive Pebble generation (every second)
        const mult = getSpeedMultiplier();
        state.pebbles += mult;
        
        // 2. Increment observed time (only if active)
        state.totalObservedTime += 1;
        
        // Save game every 10 seconds
        if (state.totalObservedTime % 10 === 0) {
            saveGame();
        }

        // 3. Update HUD Display
        document.getElementById('pebble-count').innerText = state.pebbles.toLocaleString();
        document.getElementById('time-observed').innerText = formatTime(state.totalObservedTime);

        // 4. Update Sisyphus & player live ticker if leaderboard is open
        if (!document.getElementById('leaderboard-modal').classList.contains('hidden')) {
            tickLeaderboardLive();
        }
    }, 1000);
}

// --- INITIALIZATION ---
window.addEventListener('DOMContentLoaded', async () => {
    // 1. Load state
    await loadGame();
    
    // 2. Initialize HUD
    document.getElementById('pebble-count').innerText = state.pebbles.toLocaleString();
    document.getElementById('time-observed').innerText = formatTime(state.totalObservedTime);
    document.getElementById('sound-text').innerText = `Sound: ${state.soundEnabled ? 'On' : 'Off'}`;
    if (!state.soundEnabled) {
        document.getElementById('sound-icon').innerHTML = `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>`;
    }
    
    if (state.walletConnected) {
        const walletBtn = document.getElementById('wallet-btn');
        if (walletBtn) walletBtn.classList.add('connected');
        document.getElementById('wallet-btn-text').innerText = state.walletAddress;
    }

    // 3. Setup event listeners
    initModalHandlers();
    initShopFlow();
    initDonateFlow();
    initInteraction();

    // 4. Start loop
    startGameLoop();
    
    // 5. Schedule AFK checks
    scheduleNextAFKCheck();
    
    // Initial UI updates
    updateBoostersUI();

    // 6. Check username on startup
    await checkUsernameOnStartup();
});
