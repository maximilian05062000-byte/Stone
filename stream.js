// --- CONFIGURATION ---
const DEVELOPER_TON_WALLET = "EQD4_yHwV6Dwt-uV41mX7C9n-s2mN9b0K7G9fL3aV8uW3xYz";
const PEBBLES_PER_TON = 50000;
const SERVER_API_URL = "https://stone-fva7.onrender.com";

// --- STATE MANAGEMENT ---
let state = {
    playerId: 'streamer_24_7',
    username: 'Stone Streamer 24/7',
    pebbles: 0,
    totalObservedTime: 0,
    activeSkin: 'cyberpunk', // Starts with neon cyberpunk skin for better stream visuals
    purchasedSkins: ['granite', 'cyberpunk'],
    speedBoosterEndTime: 0,
    autoclickerEndTime: 0,
    soundEnabled: false, // Default to false to satisfy browser autoplay policy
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

// --- AUDIO ENGINE ---
const AudioEngine = {
    ctx: null,
    init() {
        if (!this.ctx) {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        }
    },
    playOsc(freq, type, duration, vol) {
        if (!state.soundEnabled) return;
        this.init();
        if (this.ctx.state === 'suspended') this.ctx.resume();
        const osc = this.ctx.createOscillator();
        const gainNode = this.ctx.createGain();
        osc.connect(gainNode);
        gainNode.connect(this.ctx.destination);
        osc.type = type;
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
        gainNode.gain.setValueAtTime(vol, this.ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);
        osc.start();
        osc.stop(this.ctx.currentTime + duration);
    },
    playClick() { this.playOsc(400, 'sine', 0.05, 0.1); },
    playSuccess() {
        this.playOsc(523.25, 'triangle', 0.15, 0.15); // C5
        setTimeout(() => this.playOsc(659.25, 'triangle', 0.25, 0.15), 100); // E5
    },
    playFail() {
        this.playOsc(150, 'sawtooth', 0.4, 0.2);
    },
    playWarning() {
        this.playOsc(880, 'sine', 0.2, 0.15);
    }
};

// --- GAME STATE PERSISTENCE ---
async function loadGame() {
    const saved = localStorage.getItem('stone_simulator_stream_save');
    const savedHash = localStorage.getItem('stone_simulator_stream_hash');
    if (saved) {
        try {
            const data = JSON.parse(saved);
            
            // Validate hash (Anti-Cheat)
            if (data.pebbles > 0 || data.totalObservedTime > 0) {
                const expectedHash = await calculateHash(data);
                if (savedHash !== expectedHash) {
                    console.warn("Anti-Cheat: Save file tamper detected on stream!");
                    state.pebbles = 0;
                    state.totalObservedTime = 0;
                    state.activeSkin = 'cyberpunk';
                    state.purchasedSkins = ['granite', 'cyberpunk'];
                    await saveGame();
                    return;
                }
            }
            
            state = { ...state, ...data };
            
            // Adjust skin classes on load
            const stone = document.getElementById('stone-element');
            if (stone) stone.className = `stone ${state.activeSkin}`;
        } catch (e) {
            console.error("Failed to load save", e);
        }
    }
}

async function saveGame() {
    localStorage.setItem('stone_simulator_stream_save', JSON.stringify(state));
    const currentHash = await calculateHash(state);
    localStorage.setItem('stone_simulator_stream_hash', currentHash);
    
    // Post score to global leaderboard
    submitScoreToServer();
}

async function submitScoreToServer() {
    try {
        await fetch(`${SERVER_API_URL}/api/leaderboard`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                playerId: state.playerId,
                username: state.username,
                pebbles: state.pebbles,
                timeObserved: state.totalObservedTime,
                avatar: '👾', // Neon icon for stream bot
                desc: '🔴 24/7 Live Stream'
            })
        });
    } catch (e) {
        console.error("Failed to submit score to server", e);
    }
}

// --- HELPERS ---
function formatTime(seconds) {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

function showToast(message) {
    const toast = document.getElementById('toast');
    const toastMsg = document.getElementById('toast-message');
    if (!toast || !toastMsg) return;
    toastMsg.innerText = message;
    toast.classList.remove('hidden');
    toast.classList.add('show');
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.classList.add('hidden'), 500);
    }, 3000);
}

// --- DYNAMIC LEADERBOARD ENGINE ---
let activeLeaderboardTab = 'pebbles';
let cachedLeaderboardData = null;

function getOfflineLeaderboard(tab) {
    const sisyphusScore = Math.floor(9900000 + (state.totalObservedTime * 15));
    const sisyphusTime = state.totalObservedTime;
    
    const sisyphusEntry = { id: 'sisyphus', name: "Sisyphus", avatar: "🧗", score: sisyphusScore, timeObserved: sisyphusTime, desc: "Endlessly rolling a boulder", rate: 15 };
    const playerEntry = { id: state.playerId, name: state.username, avatar: "👾", score: state.pebbles, timeObserved: state.totalObservedTime, desc: "🔴 24/7 Live Stream" };
    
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
    
    if (!cachedLeaderboardData) {
        cachedLeaderboardData = {
            byPebbles: getOfflineLeaderboard('pebbles'),
            byTime: getOfflineLeaderboard('time')
        };
    }
    
    const list = activeLeaderboardTab === 'pebbles' ? cachedLeaderboardData.byPebbles : cachedLeaderboardData.byTime;
    listContainer.innerHTML = '';
    
    list.forEach((item, index) => {
        const rank = index + 1;
        const isPlayer = item.id === state.playerId;
        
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

// --- AFK VERIFICATION ENGINE ---
const AFK_STATE = {
    OBSERVING: 'observing',
    WARNING: 'warning',
    SLEEPING: 'sleeping'
};

let afkStatus = AFK_STATE.OBSERVING;
let afkCheckTimeoutId = null;
let afkIntervalId = null;

function scheduleNextAFKCheck() {
    if (afkStatus !== AFK_STATE.OBSERVING) return;
    
    // Spawn check every 10-50 seconds (average 30s)
    const delay = Math.floor(Math.random() * 40000) + 10000;
    
    afkCheckTimeoutId = setTimeout(() => {
        triggerAFKCheck();
    }, delay);
}

function triggerAFKCheck() {
    afkStatus = AFK_STATE.WARNING;
    
    // Update status dot and text
    const statusDot = document.getElementById('status-pulse');
    statusDot.className = 'status-dot warning-amber';
    document.getElementById('status-text').innerText = "Checking streamer activity...";
    
    // Show AFK overlay warning and Rune hotspot
    document.getElementById('afk-warning').classList.remove('hidden');
    document.getElementById('afk-rune').classList.remove('hidden');
    
    // Play warning sound loop
    AudioEngine.playWarning();
    let soundTicker = 0;
    const warningSoundInterval = setInterval(() => {
        if (afkStatus !== AFK_STATE.WARNING) {
            clearInterval(warningSoundInterval);
            return;
        }
        soundTicker++;
        if (soundTicker < 5) AudioEngine.playWarning();
        else clearInterval(warningSoundInterval);
    }, 1000);

    // 5-second countdown timer animation
    const progressFill = document.getElementById('afk-progress');
    progressFill.style.width = '100%';
    
    // Trigger CSS transition reflow
    void progressFill.offsetWidth;
    progressFill.style.transition = 'width 5s linear';
    progressFill.style.width = '0%';

    // STREAM BOT BEHAVIOR:
    // 1% chance to sleep (skip check).
    const willFallAsleep = Math.random() < 0.01;
    
    if (willFallAsleep) {
        console.log("Streamer fell asleep!");
        afkCheckTimeoutId = setTimeout(() => {
            if (afkStatus === AFK_STATE.WARNING) {
                failAFKCheck();
            }
        }, 5000);
    } else {
        // Human-like response time: click rune between 1.5s and 4.0s
        const reactionTime = Math.random() * 2500 + 1500;
        afkCheckTimeoutId = setTimeout(() => {
            if (afkStatus === AFK_STATE.WARNING) {
                passAFKCheck();
            }
        }, reactionTime);
    }
}

function passAFKCheck() {
    if (afkCheckTimeoutId) clearTimeout(afkCheckTimeoutId);
    
    document.getElementById('afk-warning').classList.add('hidden');
    document.getElementById('afk-rune').classList.add('hidden');
    
    // Reset warning countdown style
    const progressFill = document.getElementById('afk-progress');
    progressFill.style.transition = 'none';
    progressFill.style.width = '100%';
    
    const statusDot = document.getElementById('status-pulse');
    statusDot.className = 'status-dot pulsing-green';
    document.getElementById('status-text').innerText = "Bot is contemplating the stone...";
    
    showToast("Check passed! (+100 pebbles)");
    AudioEngine.playSuccess();
    
    state.pebbles += 100;
    saveGame();
    
    afkStatus = AFK_STATE.OBSERVING;
    scheduleNextAFKCheck();
}

function failAFKCheck() {
    afkStatus = AFK_STATE.SLEEPING;
    if (afkCheckTimeoutId) clearTimeout(afkCheckTimeoutId);
    
    // Reset warning countdown style
    const progressFill = document.getElementById('afk-progress');
    progressFill.style.transition = 'none';
    progressFill.style.width = '100%';
    
    document.getElementById('afk-warning').classList.add('hidden');
    document.getElementById('afk-rune').classList.add('hidden');
    
    const statusDot = document.getElementById('status-pulse');
    statusDot.className = 'status-dot sleeping-red';
    document.getElementById('status-text').innerHTML = "Streamer fell asleep... <span class='time-left' id='sleep-timer'></span>";
    
    AudioEngine.playFail();
    showToast("Streamer fell asleep! Contemplation suspended.");
    
    // Schedule wake up after 5-10 minutes (300 to 600 seconds)
    const sleepDurationSeconds = Math.floor(Math.random() * 300) + 300;
    let secondsLeft = sleepDurationSeconds;
    
    const timerSpan = document.getElementById('sleep-timer');
    if (timerSpan) timerSpan.innerText = `(Awakening in ${secondsLeft}s)`;
    
    const sleepIntervalId = setInterval(() => {
        if (afkStatus !== AFK_STATE.SLEEPING) {
            clearInterval(sleepIntervalId);
            return;
        }
        
        secondsLeft--;
        const curTimer = document.getElementById('sleep-timer');
        if (curTimer) curTimer.innerText = `(Awakening in ${secondsLeft}s)`;
        
        if (secondsLeft <= 0) {
            clearInterval(sleepIntervalId);
            wakeUp();
        }
    }, 1000);
}

function wakeUp() {
    if (afkStatus !== AFK_STATE.SLEEPING) return;
    
    showToast("Streamer woke up!");
    AudioEngine.playSuccess();
    
    afkStatus = AFK_STATE.OBSERVING;
    
    const statusDot = document.getElementById('status-pulse');
    statusDot.className = 'status-dot pulsing-green';
    document.getElementById('status-text').innerText = "Bot is contemplating the stone...";
    
    saveGame();
    scheduleNextAFKCheck();
}

// --- ACTIVE TIME BOOSTERS & MULTIPLIERS ---
function getSpeedMultiplier() {
    const now = Date.now();
    let multiplier = 1.0;
    if (now < state.speedBoosterEndTime) {
        multiplier *= 2.0;
    }
    return multiplier;
}

function updateVisuals() {
    document.getElementById('pebble-count').innerText = state.pebbles.toLocaleString();
    document.getElementById('time-observed').innerText = formatTime(state.totalObservedTime);
    
    // Multiplier badge
    const mult = getSpeedMultiplier();
    const multBadge = document.getElementById('speed-multiplier');
    if (multBadge) {
        multBadge.innerText = `Speed: ${mult.toFixed(1)}x`;
        if (mult > 1.0) {
            multBadge.className = 'stat-badge badge-yellow';
        } else {
            multBadge.className = 'stat-badge badge-cyan';
        }
    }
}

// --- GAME LOOP ---
function startGameLoop() {
    setInterval(() => {
        // If sleeping, passive generation halts!
        if (afkStatus === AFK_STATE.SLEEPING) return;
        
        // 1. Passive Pebble generation (multiplied by time dilation)
        const mult = getSpeedMultiplier();
        state.pebbles += mult;
        
        // 2. Increment observed time (does NOT speed up with boosters - raw clock time)
        state.totalObservedTime += 1;
        
        // 3. Render
        updateVisuals();
        updateBoostersUI();
        
        // 4. Periodically save state and post to server (every 10 seconds)
        if (state.totalObservedTime % 10 === 0) {
            saveGame();
        }
        
        // 5. Live ticking on leaderboard if it is open
        if (!document.getElementById('leaderboard-modal').classList.contains('hidden')) {
            tickLeaderboardLive();
        }
    }, 1000);
}

// --- SHOP LOGIC ---
function updateShopUI() {
    const skins = ['granite', 'cyberpunk', 'gold', 'void'];
    skins.forEach(skin => {
        const itemEl = document.querySelector(`.shop-item[data-skin="${skin}"]`);
        if (!itemEl) return;
        const btn = itemEl.querySelector('.buy-skin-btn');
        if (!btn) return;
        
        const price = parseInt(btn.getAttribute('data-price'));
        const ton = btn.getAttribute('data-ton');
        
        if (state.activeSkin === skin) {
            btn.innerText = "Equipped";
            btn.className = "btn buy-skin-btn";
            btn.disabled = true;
        } else if (state.purchasedSkins.includes(skin)) {
            btn.innerText = "Equip";
            btn.className = "btn btn-primary buy-skin-btn";
            btn.disabled = false;
        } else {
            btn.innerText = `${price.toLocaleString()} pebbles or ${ton} TON`;
            btn.disabled = false;
        }
    });
}

function updateBoostersUI() {
    const now = Date.now();
    
    // Speed booster
    const speedTimer = document.getElementById('speed-booster-timer');
    if (speedTimer) {
        if (now < state.speedBoosterEndTime) {
            const secsLeft = Math.ceil((state.speedBoosterEndTime - now) / 1000);
            speedTimer.innerText = `Active: ${formatTime(secsLeft)}`;
            speedTimer.className = "active-booster-status text-yellow";
        } else {
            speedTimer.innerText = "Inactive";
            speedTimer.className = "active-booster-status";
        }
    }
    
    // Autoclicker
    const autoTimer = document.getElementById('autoclicker-timer');
    if (autoTimer) {
        if (now < state.autoclickerEndTime) {
            const secsLeft = Math.ceil((state.autoclickerEndTime - now) / 1000);
            autoTimer.innerText = `Active: ${formatTime(secsLeft)}`;
            autoTimer.className = "active-booster-status text-cyan";
        } else {
            autoTimer.innerText = "Inactive";
            autoTimer.className = "active-booster-status";
        }
    }
}

function initShopFlow() {
    // Tab switching
    const tabs = document.querySelectorAll('.tab-btn');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            const targetTab = tab.getAttribute('data-tab') || (tab.innerText.includes('Skins') ? 'skins' : 'boosters');
            
            if (targetTab === 'skins') {
                document.getElementById('tab-skins').classList.add('active');
            } else {
                document.getElementById('tab-boosters').classList.add('active');
            }
            AudioEngine.playClick();
        });
    });

    // Buying Skins
    const skinButtons = document.querySelectorAll('.buy-skin-btn');
    skinButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const skin = btn.getAttribute('data-skin');
            const price = parseInt(btn.getAttribute('data-price'));
            
            if (state.purchasedSkins.includes(skin)) {
                // Equip
                state.activeSkin = skin;
                const stone = document.getElementById('stone-element');
                if (stone) stone.className = `stone ${skin}`;
                showToast("Skin equipped successfully!");
                AudioEngine.playSuccess();
                saveGame();
                updateShopUI();
            } else if (state.pebbles >= price) {
                // Buy
                state.pebbles -= price;
                state.purchasedSkins.push(skin);
                state.activeSkin = skin;
                const stone = document.getElementById('stone-element');
                if (stone) stone.className = `stone ${skin}`;
                showToast("Skin purchased successfully!");
                AudioEngine.playSuccess();
                saveGame();
                updateShopUI();
            } else {
                showToast("Not enough pebbles!");
                AudioEngine.playFail();
            }
        });
    });

    // Buying Boosters
    const boosterButtons = document.querySelectorAll('.buy-booster-btn');
    boosterButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const booster = btn.getAttribute('data-booster');
            const price = parseInt(btn.getAttribute('data-price'));
            
            if (state.pebbles >= price) {
                state.pebbles -= price;
                activateBooster(booster, 600000); // 10 minutes duration
                showToast("Booster activated successfully!");
                AudioEngine.playSuccess();
                saveGame();
                updateBoostersUI();
            } else {
                showToast("Not enough pebbles!");
                AudioEngine.playFail();
            }
        });
    });
}

function activateBooster(type, durationMs) {
    const now = Date.now();
    if (type === 'time_dilation') {
        state.speedBoosterEndTime = Math.max(state.speedBoosterEndTime, now) + durationMs;
    } else if (type === 'autoclicker') {
        state.autoclickerEndTime = Math.max(state.autoclickerEndTime, now) + durationMs;
    }
}

// --- MODAL HANDLERS ---
function closeAllModals() {
    document.querySelectorAll('.modal-overlay').forEach(el => el.classList.add('hidden'));
}

function initModalHandlers() {
    const modalButtons = [
        { btn: 'leaderboard-btn', modal: 'leaderboard-modal', onOpen: async () => {
            await fetchLeaderboardData();
            updateLeaderboardUI();
        }},
        { btn: 'shop-btn', modal: 'shop-modal', onOpen: updateShopUI },
        { btn: 'donate-btn', modal: 'donate-modal', onOpen: () => {} }
    ];

    modalButtons.forEach(config => {
        const btnEl = document.getElementById(config.btn);
        if (btnEl) {
            btnEl.addEventListener('click', async () => {
                closeAllModals();
                const modal = document.getElementById(config.modal);
                if (modal) modal.classList.remove('hidden');
                AudioEngine.playClick();
                if (config.onOpen) await config.onOpen();
            });
        }
    });

    document.querySelectorAll('.close-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            closeAllModals();
            AudioEngine.playClick();
        });
    });

    document.querySelectorAll('.modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                closeAllModals();
                AudioEngine.playClick();
            }
        });
    });

    // Leaderboard tabs hook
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
}

// --- STAGE DECORATIVE CLICK EFFECTS ---
function createClickEffect(x, y, text) {
    const container = document.getElementById('click-effects-container');
    if (!container) return;
    const effect = document.createElement('div');
    effect.className = 'click-effect-value font-mono';
    effect.innerText = text;
    effect.style.left = `${x}px`;
    effect.style.top = `${y}px`;
    container.appendChild(effect);
    setTimeout(() => effect.remove(), 1000);
}

function initInteraction() {
    const stone = document.getElementById('stone-element');
    const soundBtn = document.getElementById('sound-btn');

    if (soundBtn) {
        soundBtn.addEventListener('click', () => {
            state.soundEnabled = !state.soundEnabled;
            document.getElementById('sound-text').innerText = `Sound: ${state.soundEnabled ? 'On' : 'Off'}`;
            if (state.soundEnabled) {
                document.getElementById('sound-icon').innerHTML = `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>`;
                AudioEngine.init();
                AudioEngine.playClick();
            } else {
                document.getElementById('sound-icon').innerHTML = `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>`;
            }
            saveGame();
        });
    }

    if (stone) {
        stone.addEventListener('click', (e) => {
            if (afkStatus === AFK_STATE.SLEEPING) {
                wakeUp();
                return;
            }
            if (afkStatus === AFK_STATE.WARNING) {
                // If warning is active, clicking on the stone helps click the rune
                passAFKCheck();
                return;
            }
            
            const bounds = stone.getBoundingClientRect();
            const clickX = e.clientX || (bounds.left + bounds.width/2);
            const clickY = e.clientY || (bounds.top + bounds.height/2);
            
            const messages = ["+0 Pebbles", "Just a stone...", "Silence...", "Contemplate...", "Nothing...", "Stone...", "Ommm...", "Zen..."];
            const randomMsg = messages[Math.floor(Math.random() * messages.length)];
            createClickEffect(clickX, clickY, randomMsg);
        });
    }
}

// --- AUTONOMOUS STREAMING LEADERBOARD LOOP ---
function startAutoLeaderboardCycle() {
    // Show leaderboard every 15-20 minutes
    const nextIntervalMinutes = Math.floor(Math.random() * 6) + 15; // 15 to 20 minutes
    setTimeout(async () => {
        if (afkStatus === AFK_STATE.SLEEPING) {
            // Wait if sleeping
            startAutoLeaderboardCycle();
            return;
        }
        
        closeAllModals();
        const modal = document.getElementById('leaderboard-modal');
        if (modal) {
            modal.classList.remove('hidden');
            AudioEngine.playClick();
            
            // Randomly switch between Pebbles and Time tab to show both
            const tabChance = Math.random() < 0.5 ? 'pebbles' : 'time';
            const pebblesTab = document.getElementById('leaderboard-tab-pebbles');
            const timeTab = document.getElementById('leaderboard-tab-time');
            
            if (tabChance === 'pebbles' && pebblesTab && timeTab) {
                pebblesTab.classList.add('active');
                timeTab.classList.remove('active');
                activeLeaderboardTab = 'pebbles';
            } else if (pebblesTab && timeTab) {
                timeTab.classList.add('active');
                pebblesTab.classList.remove('active');
                activeLeaderboardTab = 'time';
            }
            
            await fetchLeaderboardData();
            updateLeaderboardUI();
            
            // Keep open for 15 seconds, then close
            setTimeout(() => {
                closeAllModals();
                AudioEngine.playClick();
                // Schedule next cycle
                startAutoLeaderboardCycle();
            }, 15000);
        } else {
            startAutoLeaderboardCycle();
        }
    }, nextIntervalMinutes * 60 * 1000);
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

    // 3. Setup event listeners
    initModalHandlers();
    initShopFlow();
    initInteraction();

    // 4. Start loops
    startGameLoop();
    startAutoLeaderboardCycle();
    
    // 5. Schedule AFK checks
    scheduleNextAFKCheck();
});
