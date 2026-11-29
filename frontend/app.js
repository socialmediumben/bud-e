// ==========================================================================
// BUD-E // CYBERNETIC WORKSHOP ASSISTANT - TOUCH DECK ENGINE
// ==========================================================================

const API_BASE = "http://127.0.0.1:8080/api";

let isRecordingPTT = false;
let currentVoiceMode = 'push_to_talk';
let activeParameters = [];
let selectedParamName = null;

// --- INITIALIZATION ---
window.addEventListener('DOMContentLoaded', () => {
    initClock();
    initArcReactor();
    initKeyboardHotkeys();
    initSpeechEngine();
    initStylusCanvas();
    restoreOrientation();
    loadVoicePreferences();
    initDragDropAndPaste();
    initHandoffPreview();
    initWorkspaceSystem();
    initDeckInput();
    
    // Initial fetches
    console.log("[BUD-E HUD] Touch Deck Engine initializing...");
    fetchStatus();
    fetchParameters();
    fetchClipboard();
    fetchMediaInfo();

    // Auto-dock on launch if URL parameter has ?dock or ?auto or #dock
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.has('dock') || urlParams.has('auto') || window.location.hash === '#dock') {
        console.log("[BUD-E HUD] Auto-dock requested on startup. Triggering dock in 1.2s...");
        setTimeout(() => {
            dockDualDeck(0.67);
        }, 1200);
    }

    // Polling intervals
    setInterval(fetchStatus, 3000);
    setInterval(fetchParameters, 4000);
    setInterval(fetchClipboard, 1500);
    setInterval(fetchMediaInfo, 3000);
    setInterval(pollBlueprintSync, 1500);
    console.log("[BUD-E HUD] System background polling active (Status, Params, Clipboard, Media).");
});

// --- CLOCK ---
function initClock() {
    const clockEl = document.getElementById('hud-clock');
    const update = () => {
        const d = new Date();
        clockEl.innerText = d.toTimeString().split(' ')[0];
    };
    update();
    setInterval(update, 1000);
}

// --- ARC REACTOR CANVAS VISUALIZER ---
let reactorAngle = 0;
let reactorSpeed = 0.015;

function initArcReactor() {
    const canvas = document.getElementById('reactor-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;

    function draw() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // Adjust speed based on state
        const targetSpeed = isRecordingPTT ? 0.08 : (currentVoiceMode === 'active_listen' ? 0.03 : 0.012);
        reactorSpeed += (targetSpeed - reactorSpeed) * 0.1;
        reactorAngle += reactorSpeed;

        const baseColor = isRecordingPTT ? '#00FF88' : (currentVoiceMode === 'mute_all' ? '#FF2A55' : '#00F0FF');

        // Outer notched ring
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(reactorAngle);
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.3)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 75, 0, Math.PI * 2);
        ctx.stroke();

        // Teeth on outer ring
        for (let i = 0; i < 12; i++) {
            const a = (i * Math.PI / 6);
            ctx.save();
            ctx.rotate(a);
            ctx.fillStyle = (i % 3 === 0) ? baseColor : 'rgba(0, 240, 255, 0.4)';
            ctx.fillRect(72, -3, 8, 6);
            ctx.restore();
        }
        ctx.restore();

        // Middle counter-rotating segment ring
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-reactorAngle * 1.5);
        ctx.strokeStyle = baseColor;
        ctx.lineWidth = 3;
        ctx.shadowBlur = 15;
        ctx.shadowColor = baseColor;

        for (let j = 0; j < 3; j++) {
            ctx.beginPath();
            const startA = j * (Math.PI * 2 / 3) + 0.2;
            const endA = startA + (Math.PI * 2 / 3) - 0.4;
            ctx.arc(0, 0, 55, startA, endA);
            ctx.stroke();
        }
        ctx.restore();

        // Inner glowing pulsing core
        ctx.save();
        ctx.translate(cx, cy);
        const pulse = Math.sin(Date.now() * 0.005) * 4;
        const radius = Math.max(15, 26 + pulse + (isRecordingPTT ? 6 : 0));

        const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, radius);
        grad.addColorStop(0, '#FFFFFF');
        grad.addColorStop(0.3, baseColor);
        grad.addColorStop(1, 'transparent');

        ctx.fillStyle = grad;
        ctx.shadowBlur = 25;
        ctx.shadowColor = baseColor;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();

        // Inner tech crosshairs
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-10, 0); ctx.lineTo(10, 0);
        ctx.moveTo(0, -10); ctx.lineTo(0, 10);
        ctx.stroke();

        ctx.restore();

        requestAnimationFrame(draw);
    }

    draw();
}

// --- FULL CHAT HISTORY LOG (ANTIGRAVITY STYLE) ---
let fullChatHistory = [];

function getTimestampStr() {
    const d = new Date();
    return d.toTimeString().split(' ')[0];
}

function addChatMessage(role, text, actions = [], thought = "", imageAttachment = null) {
    const timeStr = getTimestampStr();
    fullChatHistory.push({ role, text, actions, thought, imageAttachment, timestamp: timeStr });

    const container = document.getElementById('chat-messages-container');
    if (!container) return;

    const msgDiv = document.createElement('div');
    msgDiv.className = `chat-msg chat-msg-${role}`;

    let senderLabel = "USER";
    if (role === 'bude') senderLabel = "🤖 BUD-E";
    else if (role === 'user') senderLabel = "👤 YOU";
    else if (role === 'system') senderLabel = "SYSTEM";

    let attachmentHtml = "";
    if (imageAttachment) {
        attachmentHtml = `<div class="msg-attachment"><img src="${imageAttachment}" class="chat-attachment-img" onclick="openLightbox(this.src)" title="Click to view full size"></div>`;
    }

    let thoughtHtml = "";
    if (thought) {
        thoughtHtml = `
            <div class="antigravity-thought-card">
                <div class="thought-header" onclick="this.parentElement.classList.toggle('collapsed')">
                    <div class="thought-title-group">
                        <span class="thought-icon">🧠</span>
                        <span class="thought-title">Thinking Process</span>
                        <span class="thought-badge">✓ Analyzed</span>
                    </div>
                    <span class="thought-arrow">▼</span>
                </div>
                <div class="thought-body">${escapeHtml(thought)}</div>
            </div>
        `;
    }

    let actionsHtml = "";
    if (Array.isArray(actions) && actions.length > 0) {
        actionsHtml = `
            <div class="action-cards-deck">
                ${actions.map(act => `
                    <div class="tool-call-card">
                        <div class="tool-header" onclick="this.nextElementSibling.classList.toggle('hidden')">
                            <div class="tool-title-group">
                                <span class="tool-icon">⚡</span>
                                <span class="tool-name">${escapeHtml(act.name)}</span>
                            </div>
                            <span class="tool-status-pill">✓ COMPLETED</span>
                        </div>
                        <div class="tool-details">
                            <div class="tool-io">
                                <span class="io-lbl">ARGUMENTS:</span>
                                <pre class="io-code">${escapeHtml(JSON.stringify(act.args, null, 2))}</pre>
                            </div>
                            <div class="tool-io">
                                <span class="io-lbl">RESULT:</span>
                                <pre class="io-code">${escapeHtml(JSON.stringify(act.result, null, 2))}</pre>
                            </div>
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
    } else if (typeof actions === 'string' && actions) {
        actionsHtml = `<div class="action-badge">⚡ ACTION: ${escapeHtml(actions)}</div>`;
    }

    msgDiv.innerHTML = `
        <div class="msg-meta">
            <span class="msg-sender">${senderLabel}</span>
            <span class="msg-time">${timeStr}</span>
        </div>
        ${attachmentHtml}
        ${thoughtHtml}
        ${actionsHtml}
        <div class="msg-body">${escapeHtml(text)}</div>
    `;

    container.appendChild(msgDiv);
    // Smooth scroll to bottom on new message
    container.scrollTop = container.scrollHeight;
}

function showLiveProcessingCard(initialText = "Bud-E is thinking...") {
    removeLiveProcessingCard();
    const container = document.getElementById('chat-messages-container');
    if (!container) return;

    const procDiv = document.createElement('div');
    procDiv.id = 'live-processing-card';
    procDiv.className = 'chat-msg chat-msg-processing';
    procDiv.innerHTML = `
        <div class="processing-glow-bar"></div>
        <div class="processing-content">
            <div class="processing-spinner"></div>
            <div class="processing-meta">
                <span class="processing-status-title">BUD-E // PROCESSING COMMAND</span>
                <span class="processing-step-label" id="processing-step-desc">${escapeHtml(initialText)}</span>
            </div>
        </div>
    `;
    container.appendChild(procDiv);
    container.scrollTop = container.scrollHeight;
}

function updateLiveProcessingStep(stepText) {
    const el = document.getElementById('processing-step-desc');
    if (el) el.innerText = stepText;
}

function removeLiveProcessingCard() {
    const el = document.getElementById('live-processing-card');
    if (el) el.remove();
}

function escapeHtml(str) {
    if (!str) return "";
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function clearChatHistory() {
    fullChatHistory = [];
    const container = document.getElementById('chat-messages-container');
    if (container) {
        container.innerHTML = `
            <div class="chat-msg chat-msg-system">
                <div class="msg-meta"><span class="msg-sender">SYSTEM</span> <span class="msg-time">${getTimestampStr()}</span></div>
                <div class="msg-body">Chat history cleared. Bud-E Neural Core Online.</div>
            </div>
        `;
    }
    showNotification("CHAT HISTORY CLEARED");
}

async function copyFullChat() {
    if (fullChatHistory.length === 0) {
        showNotification("CHAT HISTORY IS EMPTY");
        return;
    }

    let transcript = `==================================================================\n`;
    transcript += `  BUD-E MAKERSYS // SESSION TRANSCRIPT LOG\n`;
    transcript += `  Generated: ${new Date().toLocaleString()}\n`;
    transcript += `==================================================================\n\n`;

    fullChatHistory.forEach(item => {
        const who = item.role === 'user' ? 'YOU' : (item.role === 'bude' ? 'BUD-E' : 'SYSTEM');
        transcript += `[${item.timestamp}] ${who}:\n`;
        if (item.imageAttachment) {
            transcript += `[ATTACHMENT: Reference Image]\n`;
        }
        if (item.thought) {
            transcript += `[THINKING PROCESS:\n${item.thought}\n]\n`;
        }
        if (Array.isArray(item.actions) && item.actions.length > 0) {
            item.actions.forEach(act => {
                transcript += `[ACTION: ${act.name} | ARGS: ${JSON.stringify(act.args)} | RESULT: ${JSON.stringify(act.result)}]\n`;
            });
        } else if (item.action) {
            transcript += `[ACTION: ${item.action}]\n`;
        }
        transcript += `${item.text}\n\n`;
    });

    // 1. Browser Clipboard API
    let copied = false;
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(transcript);
            copied = true;
        }
    } catch (e) {
        console.warn("Browser clipboard write failed, trying native clipboard fallback:", e);
    }

    // 2. Native Windows Clipboard Bridge via Bud-E Server
    try {
        await fetch(`${API_BASE}/clipboard/paste`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: transcript, simulate_paste: false })
        });
        copied = true;
    } catch (e) {
        console.warn("Backend clipboard sync failed:", e);
    }

    const btn = document.getElementById('copy-chat-btn');
    if (btn) {
        const origText = btn.innerText;
        btn.innerText = "✓ COPIED!";
        btn.style.color = "var(--accent-green)";
        setTimeout(() => {
            btn.innerText = origText;
            btn.style.color = "";
        }, 2200);
    }

    showNotification(copied ? "COPIED FULL CHAT TRANSCRIPT TO CLIPBOARD" : "COULD NOT COPY TO CLIPBOARD");
}

// --- VOICE RECOGNITION, SPEECH SYNTHESIS & AGENT DISPATCH ---
let speechRecognizer = null;
let voiceOutputEnabled = true;
let isSpeaking = false;
let isListening = false;
let isHoldingPTT = false;
let isDispatching = false;
let speechSilenceTimer = null;
let currentTranscriptBuffer = "";
let interimTranscriptBuffer = "";

function initSpeechEngine() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        addChatMessage("system", "Speech recognition not natively supported in this browser. You can type commands below!");
        return;
    }

    try {
        speechRecognizer = new SpeechRecognition();
        speechRecognizer.continuous = true;
        speechRecognizer.interimResults = true;
        speechRecognizer.lang = 'en-US';

        speechRecognizer.onstart = () => {
            isListening = true;
            updateMicUI(true);
        };

        speechRecognizer.onresult = (event) => {
            interimTranscriptBuffer = "";
            for (let i = event.resultIndex; i < event.results.length; i++) {
                const transcript = event.results[i][0].transcript;
                if (event.results[i].isFinal) {
                    currentTranscriptBuffer += transcript + " ";
                } else {
                    interimTranscriptBuffer += transcript;
                }
            }

            const liveText = (currentTranscriptBuffer + " " + interimTranscriptBuffer).trim();
            const interimEl = document.getElementById('live-interim-text');
            if (interimEl) {
                interimEl.innerText = liveText || "...";
            }

            // Smart Auto-Silence Detector: If user pauses for 2.2s after speaking, auto-transmit!
            if (liveText.length > 2) {
                if (speechSilenceTimer) clearTimeout(speechSilenceTimer);
                speechSilenceTimer = setTimeout(() => {
                    if (isListening && !isHoldingPTT) {
                        finishSpeakingAndSend();
                    }
                }, 2200);
            }
        };

        speechRecognizer.onerror = (event) => {
            console.warn("Speech error:", event.error);
            if (event.error === 'not-allowed') {
                addChatMessage("system", "MIC PERMISSION REQUIRED: Click the lock icon in your browser URL bar to allow microphone access.");
            }
            if (event.error !== 'no-speech') {
                updateMicUI(false);
            }
        };

        speechRecognizer.onend = () => {
            // If we are still supposed to be listening (e.g. continuous mode), restart unless user stopped
            if (isListening && currentVoiceMode === 'active_listen') {
                try { speechRecognizer.start(); } catch (e) {}
            } else {
                updateMicUI(false);
            }
        };
    } catch (e) {
        console.error("Speech init error:", e);
    }
}

function updateMicUI(listening) {
    const badge = document.getElementById('mic-indicator-badge');
    const pttBtn = document.getElementById('ptt-btn');
    const pttIcon = document.getElementById('ptt-icon');
    const pttLabel = document.getElementById('ptt-label');
    const doneBtn = document.getElementById('done-speaking-btn');
    const interimBox = document.getElementById('live-interim-box');
    const stateText = document.getElementById('ai-state-text');

    if (listening) {
        if (badge) { badge.innerText = "LISTENING 🎙️"; badge.classList.add('active'); }
        if (pttBtn) pttBtn.classList.add('recording');
        if (pttIcon) pttIcon.innerText = "🔴";
        if (pttLabel) pttLabel.innerText = "LISTENING (CLICK TO SEND)...";
        if (doneBtn) doneBtn.style.display = "flex";
        if (interimBox) interimBox.style.display = "flex";
        if (stateText) stateText.innerText = "RECORDING AUDIO // SPEAK NOW";
    } else {
        if (badge) { badge.innerText = "MIC READY"; badge.classList.remove('active'); }
        if (pttBtn) pttBtn.classList.remove('recording');
        if (pttIcon) pttIcon.innerText = "🎙️";
        if (pttLabel) pttLabel.innerText = "START SPEAKING // BUD-E";
        if (doneBtn) doneBtn.style.display = "none";
        if (interimBox) interimBox.style.display = "none";
        if (stateText) stateText.innerText = isSpeaking ? "BUD-E // SPEAKING" : "IDLE // STANDBY";
    }
}

function startListeningSession() {
    if (currentVoiceMode === 'mute_all') {
        showNotification("VOICE IS MUTED: Switch to PTT or Active Mode");
        return;
    }
    if (isDispatching) {
        showNotification("BUD-E IS CURRENTLY PROCESSING...");
        return;
    }

    currentTranscriptBuffer = "";
    interimTranscriptBuffer = "";
    isListening = true;
    updateMicUI(true);

    const interimEl = document.getElementById('live-interim-text');
    if (interimEl) interimEl.innerText = "Listening to your voice...";

    if (speechRecognizer) {
        try { speechRecognizer.start(); } catch (e) {}
    }
}

function finishSpeakingAndSend() {
    if (speechSilenceTimer) clearTimeout(speechSilenceTimer);

    const fullSpokenText = (currentTranscriptBuffer + " " + interimTranscriptBuffer).trim();
    currentTranscriptBuffer = "";
    interimTranscriptBuffer = "";
    isListening = false;
    isHoldingPTT = false;

    if (speechRecognizer) {
        try { speechRecognizer.stop(); } catch (e) {}
    }
    updateMicUI(false);

    if (fullSpokenText) {
        dispatchAgentCommand(fullSpokenText);
    }
}

function cancelSpeaking() {
    if (speechSilenceTimer) clearTimeout(speechSilenceTimer);
    currentTranscriptBuffer = "";
    interimTranscriptBuffer = "";
    isListening = false;
    isHoldingPTT = false;

    if (speechRecognizer) {
        try { speechRecognizer.stop(); } catch (e) {}
    }
    updateMicUI(false);
    showNotification("VOICE INPUT CANCELLED");
}

function handleMicButtonClick() {
    if (isListening) {
        finishSpeakingAndSend();
    } else {
        startListeningSession();
    }
}

function handleMicMouseDown(e) {
    if (e) e.preventDefault();
    isHoldingPTT = true;
    if (!isListening) {
        startListeningSession();
    }
}

function handleMicMouseUp(e) {
    if (e) e.preventDefault();
    if (isHoldingPTT) {
        isHoldingPTT = false;
        // Small delay so final words settle
        setTimeout(() => {
            if (isListening) finishSpeakingAndSend();
        }, 300);
    }
}

function toggleVoiceOutput() {
    voiceOutputEnabled = !voiceOutputEnabled;
    const el = document.getElementById('tts-toggle');
    if (el) {
        el.innerText = voiceOutputEnabled ? "🔊 VOICE: ON" : "🔇 VOICE: OFF";
        el.style.color = voiceOutputEnabled ? "var(--border-cyan)" : "var(--accent-red)";
    }
    showNotification(voiceOutputEnabled ? "BUD-E VERBAL RESPONSES ACTIVATED" : "BUD-E VERBAL RESPONSES MUTED");
}

function speakVerbalResponse(text) {
    if (!voiceOutputEnabled || !('speechSynthesis' in window)) return;

    window.speechSynthesis.cancel(); // Cancel any lingering speech

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = customRate || 1.05;
    utterance.pitch = customPitch || 0.95;

    // Pick chosen voice or preferred natural English voice
    const voices = window.speechSynthesis.getVoices();
    let selectedVoice = null;
    if (customVoiceName) {
        selectedVoice = voices.find(v => v.name === customVoiceName);
    }
    if (!selectedVoice) {
        selectedVoice = voices.find(v => v.lang.startsWith('en') && (v.name.includes('Natural') || v.name.includes('Google') || v.name.includes('David') || v.name.includes('Mark')));
    }
    if (selectedVoice) utterance.voice = selectedVoice;

    utterance.onstart = () => {
        isSpeaking = true;
        document.getElementById('ai-state-text').innerText = "BUD-E // SPEAKING";
    };

    utterance.onend = () => {
        isSpeaking = false;
        document.getElementById('ai-state-text').innerText = "IDLE // STANDBY";
    };

    window.speechSynthesis.speak(utterance);
}

// --- REFERENCE IMAGE UPLOAD & MULTIMODAL VISION ---
let attachedImageBase64 = null;
let attachedImageFileName = "";

function triggerImageUpload() {
    const fileInput = document.getElementById('image-file-input');
    if (fileInput) fileInput.click();
}

function handleImageFileSelected(e) {
    const file = e.target.files && e.target.files[0];
    if (file) {
        stageImageFile(file);
    }
}

function stageImageFile(file) {
    if (!file || !file.type.startsWith('image/')) {
        showNotification("PLEASE SELECT AN IMAGE FILE (PNG, JPG, WEBP)");
        return;
    }
    const reader = new FileReader();
    reader.onload = (evt) => {
        attachedImageBase64 = evt.target.result;
        attachedImageFileName = file.name || "reference.png";

        const strip = document.getElementById('attached-media-strip');
        const thumb = document.getElementById('attached-thumb-img');
        const nameEl = document.getElementById('attached-file-name');

        if (thumb) thumb.src = attachedImageBase64;
        if (nameEl) nameEl.innerText = attachedImageFileName;
        if (strip) strip.style.display = 'flex';

        showNotification(`REFERENCE IMAGE ATTACHED: ${attachedImageFileName}`);
    };
    reader.readAsDataURL(file);
}

function removeAttachedImage() {
    attachedImageBase64 = null;
    attachedImageFileName = "";
    const strip = document.getElementById('attached-media-strip');
    if (strip) strip.style.display = 'none';
    const input = document.getElementById('image-file-input');
    if (input) input.value = "";
    showNotification("REFERENCE IMAGE REMOVED");
}

function openLightbox(src) {
    const modal = document.getElementById('lightbox-modal');
    const img = document.getElementById('lightbox-img');
    if (img) img.src = src;
    if (modal) modal.classList.add('open');
}

function closeLightbox() {
    const modal = document.getElementById('lightbox-modal');
    if (modal) modal.classList.remove('open');
}

function initDragDropAndPaste() {
    // Drag and drop image files anywhere on window
    window.addEventListener('dragover', (e) => {
        e.preventDefault();
    });

    window.addEventListener('drop', (e) => {
        e.preventDefault();
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            const file = e.dataTransfer.files[0];
            if (file.type && file.type.startsWith('image/')) {
                stageImageFile(file);
            }
        }
    });

    // Clipboard paste (Ctrl+V) from Windows Snipping tool or copied image
    window.addEventListener('paste', (e) => {
        if (e.clipboardData && e.clipboardData.items) {
            for (let i = 0; i < e.clipboardData.items.length; i++) {
                const item = e.clipboardData.items[i];
                if (item.type && item.type.indexOf('image') !== -1) {
                    const blob = item.getAsFile();
                    if (blob) {
                        stageImageFile(blob);
                        showNotification("PASTED IMAGE FROM CLIPBOARD!");
                        break;
                    }
                }
            }
        }
    });
}

// Subtle Antigravity-style UI audio chime
function playCompletionChime() {
    try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.08);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.15);
    } catch (e) {}
}

// --- DISPATCH COMMAND TO BUD-E BRAIN WITH 429 DEFENSE & MULTIMODAL VISION ---
async function dispatchAgentCommand(commandText, imageBase64 = "") {
    if (!commandText && !imageBase64 && !attachedImageBase64) return;
    let cleanCmd = (commandText || "").trim();
    const imageToSend = imageBase64 || attachedImageBase64 || "";

    if (!cleanCmd && imageToSend) {
        cleanCmd = "Please analyze this reference image and tell me how we can model or fabricate it.";
    }

    // Clear staged reference image once consumed
    if (attachedImageBase64) {
        removeAttachedImage();
    }

    // Prevent concurrent request storm that triggers 429
    if (isDispatching) {
        showNotification("BUD-E IS CURRENTLY PROCESSING...");
        return;
    }
    isDispatching = true;

    // Add user message with thumbnail preview to chat log immediately
    addChatMessage('user', cleanCmd, [], "", imageToSend || null);
    document.getElementById('ai-state-text').innerText = "PROCESSING // BUD-E BRAIN";

    // Show Antigravity Live Processing Card with dynamic step animation
    showLiveProcessingCard("Bud-E is analyzing request & workshop parameters...");
    const stepMessages = [
        "Analyzing request & workshop dimensions...",
        "Querying Autodesk Fusion 360 parametric state...",
        "Synthesizing parametric CAD operations...",
        "Executing design operations in Fusion 360...",
        "Verifying geometry and preparing response..."
    ];
    let stepIdx = 0;
    const procInterval = setInterval(() => {
        stepIdx = (stepIdx + 1) % stepMessages.length;
        updateLiveProcessingStep(stepMessages[stepIdx]);
    }, 1600);

    try {
        const res = await fetch(`${API_BASE}/agent/command`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ command: cleanCmd, image: imageToSend })
        });
        const data = await res.json();

        // Stop live processing animation & remove card
        clearInterval(procInterval);
        removeLiveProcessingCard();

        const responseText = data.response || "Command processed.";
        let actionsTaken = [];
        if (Array.isArray(data.actions) && data.actions.length > 0) {
            actionsTaken = data.actions;
        } else if (data.action_taken) {
            actionsTaken = [{
                name: data.action_taken,
                args: data.action_details ? { details: data.action_details } : {},
                result: { status: "ok" }
            }];
        }
        const thoughtProcess = data.thought || "";

        // Add Bud-E response to chat log with Antigravity thoughts and action cards
        addChatMessage('bude', responseText, actionsTaken, thoughtProcess);

        // Visual and auditory confirmation
        playCompletionChime();
        const chatBox = document.getElementById('chat-log-box');
        if (chatBox) {
            chatBox.style.boxShadow = "0 0 20px rgba(0, 255, 136, 0.4)";
            setTimeout(() => { chatBox.style.boxShadow = ""; }, 600);
        }

        if (actionsTaken.length > 0) {
            showNotification(`✓ COMPLETED ${actionsTaken.length} ACTION(S) IN FUSION 360`);
        }

        // Speak aloud
        speakVerbalResponse(responseText);

        // Refresh telemetry & parameters immediately
        fetchParameters();
        fetchStatus();

    } catch (err) {
        clearInterval(procInterval);
        removeLiveProcessingCard();
        addChatMessage('system', `ERROR: Failed to connect to Bud-E Brain. (${err.message})`);
    } finally {
        isDispatching = false;
        if (!isSpeaking) {
            document.getElementById('ai-state-text').innerText = "IDLE // STANDBY";
        }
    }
}

function submitCommandInput() {
    const input = document.getElementById('cmd-input');
    const val = input ? input.value.trim() : "";
    if (val || attachedImageBase64) {
        dispatchAgentCommand(val);
        if (input) input.value = "";
    }
}

// --- VOICE & PTT CONTROLS ---
function setVoiceMode(mode) {
    currentVoiceMode = mode;
    ['mode-active', 'mode-push', 'mode-mute'].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) btn.classList.remove('active');
    });

    if (mode === 'active_listen') document.getElementById('mode-active').classList.add('active');
    if (mode === 'push_to_talk') document.getElementById('mode-push').classList.add('active');
    if (mode === 'mute_all') document.getElementById('mode-mute').classList.add('active');

    const stateText = document.getElementById('ai-state-text');
    if (mode === 'active_listen') {
        stateText.innerText = "ACTIVE LISTENING // 'BUD-E'";
        startListeningContinuous();
    } else if (mode === 'push_to_talk') {
        stateText.innerText = "STANDBY // PUSH-TO-TALK";
        stopListening();
    } else if (mode === 'mute_all') {
        stateText.innerText = "AUDIO MUTED // SENSORS OFF";
        stopListening();
    }

    fetch(`${API_BASE}/status/mode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: mode })
    }).catch(() => {});
}

function startListeningContinuous() {
    if (speechRecognizer) {
        try { speechRecognizer.start(); } catch (e) {}
    }
}

function stopListening() {
    if (speechRecognizer) {
        try { speechRecognizer.stop(); } catch (e) {}
    }
}

function startPTT() {
    startListeningSession();
}

function endPTT() {
    finishSpeakingAndSend();
}

function initKeyboardHotkeys() {
    window.addEventListener('keydown', (e) => {
        if (e.code === 'Space' && !e.repeat && document.activeElement.tagName !== 'INPUT') {
            e.preventDefault();
            if (isListening) {
                finishSpeakingAndSend();
            } else {
                startListeningSession();
            }
        }
        if (e.code === 'Enter' && isListening && document.activeElement.tagName !== 'INPUT') {
            e.preventDefault();
            finishSpeakingAndSend();
        }
        if (e.code === 'Escape' && isListening) {
            cancelSpeaking();
        }
    });
}

// --- TELEMETRY & STATUS ---
async function fetchStatus() {
    try {
        const res = await fetch(`${API_BASE}/status`);
        const data = await res.json();
        
        const fusionEl = document.getElementById('fusion-status-val');
        const syncBadge = document.getElementById('cad-sync-badge');
        const activeDocEl = document.getElementById('active-doc-name');
        const statusBadge = document.getElementById('status-fusion-badge');
        const statusDoc = document.getElementById('status-fusion-doc');
        const statusCount = document.getElementById('status-fusion-param-count');

        if (data.fusion_connected) {
            if (fusionEl) {
                fusionEl.innerText = "ONLINE (LIVE)";
                fusionEl.className = "t-val val-green";
            }
            if (syncBadge) {
                syncBadge.innerText = "LIVE SYNC ACTIVE";
                syncBadge.className = "sync-status live";
            }
            if (activeDocEl && data.fusion_info && data.fusion_info.active_document) {
                activeDocEl.innerText = data.fusion_info.active_document;
            }
            if (statusBadge) {
                statusBadge.innerText = "ONLINE (LIVE)";
                statusBadge.className = "device-badge badge-online";
            }
            if (statusDoc && data.fusion_info && data.fusion_info.active_document) {
                statusDoc.innerText = data.fusion_info.active_document;
            }
        } else {
            if (fusionEl) {
                fusionEl.innerText = "STANDBY (SHIFT+S)";
                fusionEl.className = "t-val val-amber";
            }
            if (syncBadge) {
                syncBadge.innerText = "LOCAL SIMULATION";
                syncBadge.className = "sync-status";
            }
            if (statusBadge) {
                statusBadge.innerText = "STANDBY";
                statusBadge.className = "device-badge badge-standby";
            }
        }

        if (statusCount && activeParameters) {
            statusCount.innerText = `${activeParameters.length} active`;
        }

        if (data.network) {
            currentLanUrl = data.network.lan_url || currentLanUrl;
            const lanHostEl = document.getElementById('status-lan-hostname');
            const lanUrlEl = document.getElementById('status-lan-url');
            const lanFusionEl = document.getElementById('status-lan-fusion');
            const stageLanUrlEl = document.getElementById('stage-cfg-lan-url');
            const cfgLanUrlEl = document.getElementById('cfg-lan-url');
            if (lanHostEl) lanHostEl.innerText = data.network.hostname || "--";
            if (lanUrlEl) lanUrlEl.innerText = data.network.lan_url || currentLanUrl;
            if (lanFusionEl) lanFusionEl.innerText = `${data.network.fusion_host || '127.0.0.1'}:${data.network.fusion_port || 49152}`;
            if (stageLanUrlEl) stageLanUrlEl.value = data.network.lan_url || currentLanUrl;
            if (cfgLanUrlEl) cfgLanUrlEl.value = data.network.lan_url || currentLanUrl;
        }
    } catch (err) {
        // Backend offline
    }
}

// --- LIVE PARAMETERS RIBBON ---
async function fetchParameters() {
    try {
        const res = await fetch(`${API_BASE}/fusion/parameters`);
        const data = await res.json();
        activeParameters = data.parameters || [];
        renderParameters();
    } catch (err) {}
}

function renderParameters() {
    const container = document.getElementById('parameters-container');
    if (!container) return;

    // Guard: Do not wipe or re-render if user is currently typing in an input or dragging a slider
    if (document.activeElement && (
        document.activeElement.classList.contains('param-text-input') ||
        document.activeElement.classList.contains('param-slider')
    )) {
        return;
    }

    container.innerHTML = "";
    activeParameters.forEach(p => {
        const card = document.createElement('div');
        card.className = "param-card";
        if (selectedParamName === p.name) card.style.borderColor = "#00FF88";

        const numVal = parseFloat(p.expression) || 10.0;
        const minVal = Math.max(0.1, Math.floor(numVal * 0.2));
        const maxVal = Math.ceil(numVal * 2.5);
        const stepVal = numVal < 5 ? 0.1 : 1.0;

        card.innerHTML = `
            <div class="param-header">
                <span class="param-name" onclick="selectParamForCalc('${escapeHtml(p.name)}')">${escapeHtml(p.name)}</span>
                <div class="param-input-wrap">
                    <input type="text" class="param-text-input" id="input-${p.name}" value="${escapeHtml(p.expression)}"
                           data-param="${p.name}" data-unit="${p.unit || 'mm'}"
                           onfocus="this.select()"
                           onchange="commitParamText('${p.name}', this.value, '${p.unit || 'mm'}')"
                           onkeydown="if(event.key==='Enter'){this.blur();}">
                </div>
            </div>
            <div class="param-slider-row">
                <button class="stepper-btn" onclick="stepParam('${p.name}', -${stepVal})">-</button>
                <input type="range" class="param-slider" id="slider-${p.name}"
                    min="${minVal}" max="${maxVal}" step="${stepVal}" value="${numVal}"
                    oninput="onSliderInput('${p.name}', this.value, '${p.unit || 'mm'}')"
                    onchange="commitParamSlider('${p.name}', this.value, '${p.unit || 'mm'}')">
                <button class="stepper-btn" onclick="stepParam('${p.name}', ${stepVal})">+</button>
            </div>
        `;
        container.appendChild(card);
    });
}

function onSliderInput(name, val, unit) {
    const input = document.getElementById(`input-${name}`);
    if (input) {
        input.value = `${parseFloat(val).toFixed(1)} ${unit}`.trim();
    }
}

async function commitParamSlider(name, val, unit) {
    const expr = `${parseFloat(val).toFixed(1)} ${unit}`.trim();
    const param = activeParameters.find(p => p.name === name);
    if (param) param.expression = expr;
    await commitParamChange(name, expr, unit);
}

async function commitParamText(name, rawValue, defaultUnit) {
    let cleanVal = (rawValue || '').trim();
    if (!cleanVal) return;

    // If pure number (e.g. "120" or "45.5"), append the parameter's default unit
    if (/^-?\d+(\.\d+)?$/.test(cleanVal)) {
        if (defaultUnit) cleanVal = `${cleanVal} ${defaultUnit}`;
    }

    // Update local cache
    const param = activeParameters.find(p => p.name === name);
    if (param) param.expression = cleanVal;

    // Bidirectional sync: update slider if number is parseable
    const parsedNum = parseFloat(cleanVal);
    const slider = document.getElementById(`slider-${name}`);
    if (slider && !isNaN(parsedNum)) {
        let min = parseFloat(slider.min);
        let max = parseFloat(slider.max);
        if (parsedNum < min) slider.min = Math.max(0.1, Math.floor(parsedNum * 0.5));
        if (parsedNum > max) slider.max = Math.ceil(parsedNum * 1.5);
        slider.value = parsedNum;
    }

    await commitParamChange(name, cleanVal, defaultUnit);
}

async function commitParamChange(name, expr, unit) {
    showNotification(`UPDATING FUSION: ${name} = ${expr}`);

    try {
        const res = await fetch(`${API_BASE}/fusion/parameters`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: name, expression: String(expr), unit: unit })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
            const param = activeParameters.find(p => p.name === name);
            if (param) param.expression = String(expr);
        }
    } catch (err) {
        console.error("Error committing parameter to Fusion:", err);
    }
}

function stepParam(name, delta) {
    const param = activeParameters.find(p => p.name === name);
    if (!param) return;
    const current = parseFloat(param.expression) || 10.0;
    const unit = param.unit || 'mm';
    const next = Math.max(0.1, current + delta);
    const expr = `${next.toFixed(1)} ${unit}`.trim();
    param.expression = expr;

    const input = document.getElementById(`input-${name}`);
    if (input) input.value = expr;

    const slider = document.getElementById(`slider-${name}`);
    if (slider) {
        if (next < parseFloat(slider.min)) slider.min = Math.max(0.1, Math.floor(next * 0.5));
        if (next > parseFloat(slider.max)) slider.max = Math.ceil(next * 1.5);
        slider.value = next;
    }

    commitParamChange(name, expr, unit);
}

function selectParamForCalc(name) {
    selectedParamName = name;
    showNotification(`LINKED PARAMETER: ${name} (Keypad ready to SEND)`);
    renderParameters();
}

// --- NEW PARAMETER MODAL ---
function openNewParamModal() {
    document.getElementById('new-param-modal').classList.add('open');
}

function closeNewParamModal() {
    document.getElementById('new-param-modal').classList.remove('open');
}

async function submitNewParam() {
    const name = document.getElementById('new-param-name').value.trim();
    const expr = document.getElementById('new-param-expr').value.trim();
    const unit = document.getElementById('new-param-unit').value;

    if (!name || !expr) {
        alert("Please enter both parameter name and expression.");
        return;
    }

    await fetch(`${API_BASE}/fusion/parameters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name, expression: expr, unit: unit })
    });

    closeNewParamModal();
    fetchParameters();
    showNotification(`NEW PARAMETER CREATED: ${name}`);
}

// --- FABRICATION ACTIONS ---
async function dispatchBambu() {
    showNotification("EXPORTING 3MF & PREPARING BAMBU H2D DISPATCH...");
    try {
        const res = await fetch(`${API_BASE}/fabrication/bambu`, { method: 'POST' });
        const data = await res.json();
        showNotification(`BAMBU EXPORT READY: ${data.file || 'bude_part.3mf'}`);
    } catch (err) {
        showNotification("BAMBU DISPATCH FAILED");
    }
}

async function dispatchXTool() {
    showNotification("GENERATING XTOOL P2S VECTOR WITH KERF (0.12mm)...");
    try {
        const res = await fetch(`${API_BASE}/fabrication/xtool`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ kerf: 0.12 })
        });
        const data = await res.json();
        showNotification("XTOOL SVG READY (RED: CUT | BLUE: SCORE | BLACK: ENGRAVE)");
    } catch (err) {
        showNotification("XTOOL DISPATCH FAILED");
    }
}

async function captureViewport() {
    showNotification("CAPTURING FUSION 360 3D VIEWPORT...");
    try {
        const res = await fetch(`${API_BASE}/fusion/viewport`, { method: 'POST' });
        const data = await res.json();
        if (data.result && data.result.image_path) {
            showNotification(`CANVAS SNAP SAVED: ${data.result.image_path}`);
        } else {
            showNotification("VIEWPORT CAPTURE READY");
        }
    } catch (err) {
        showNotification("VIEWPORT SNAP COMPLETE");
    }
}

// ==========================================================================
// DUAL-TIER WORKSPACE & WIDGET HIERARCHY (BUD-E v1.3.1)
// Modules (Main Toolbar) -> Widgets (Sub-Toolbar) -> Stages (Stage View)
// ==========================================================================

const DEFAULT_WORKSPACE_CONFIG = {
    version: "1.5.1",
    activeModule: "build",
    lastActiveWidgets: {
        "build": "cad",
        "notes": "notepad",
        "buttons": "macros",
        "system": "status"
    },
    modules: [
        {
            id: "build",
            name: "BUILD",
            icon: "📐",
            widgets: ["cad", "blueprint", "calc", "viewport", "cam"]
        },
        {
            id: "notes",
            name: "NOTES",
            icon: "📝",
            widgets: ["notepad"]
        },
        {
            id: "buttons",
            name: "BUTTONS",
            icon: "🎛️",
            widgets: ["macros", "deckinput", "media", "clipboard"]
        },
        {
            id: "system",
            name: "SYSTEM",
            icon: "⚙️",
            widgets: ["status", "assistant", "settings", "configure"]
        }
    ],
    widgetRegistry: {
        "cad": { name: "CAD", icon: "📐", stageId: "stage-cad" },
        "blueprint": { name: "BLUEPRINT", icon: "📋", stageId: "stage-blueprint" },
        "calc": { name: "CALC", icon: "🧮", stageId: "stage-calc" },
        "viewport": { name: "3D VIEW", icon: "📸", stageId: "stage-viewport" },
        "cam": { name: "DESK CAM", icon: "📹", stageId: "stage-camera" },
        "notepad": { name: "NOTEPAD", icon: "📝", stageId: "stage-notepad" },
        "macros": { name: "MACRO KEYPAD", icon: "⌨️", stageId: "stage-macros" },
        "deckinput": { name: "KEY & TRACK", icon: "⌨️", stageId: "stage-deckinput" },
        "media": { name: "MEDIA", icon: "🎵", stageId: "stage-media" },
        "clipboard": { name: "CLIP", icon: "📋", stageId: "stage-clipboard" },
        "status": { name: "STATUS", icon: "📊", stageId: "stage-status" },
        "assistant": { name: "ASSISTANT", icon: "🤖", stageId: "stage-assistant" },
        "settings": { name: "SETTINGS", icon: "⚙️", stageId: "stage-settings" },
        "configure": { name: "CONFIGURE", icon: "🧩", stageId: "stage-configure" }
    }
};

let workspaceConfig = null;

function loadWorkspaceConfig() {
    try {
        const stored = localStorage.getItem('bude_workspace_config');
        if (stored) {
            const parsed = JSON.parse(stored);
            if (parsed && (parsed.version === "1.3.5" || parsed.version === "1.3.6" || parsed.version === "1.4.0" || parsed.version === "1.4.2" || parsed.version === "1.5.0" || parsed.version === "1.5.1") && parsed.modules && parsed.modules[0].widgets.includes("cam")) {
                workspaceConfig = parsed;
                workspaceConfig.version = "1.5.1";
                workspaceConfig.widgetRegistry = { ...DEFAULT_WORKSPACE_CONFIG.widgetRegistry, ...(workspaceConfig.widgetRegistry || {}) };
                let migrated = false;
                // Ensure deckinput is included in buttons module
                const btnMod = workspaceConfig.modules.find(m => m.id === 'buttons');
                if (btnMod && !btnMod.widgets.includes('deckinput')) {
                    btnMod.widgets.splice(1, 0, 'deckinput');
                    migrated = true;
                }
                // Ensure blueprint is included in build module
                const buildMod = workspaceConfig.modules.find(m => m.id === 'build');
                if (buildMod && !buildMod.widgets.includes('blueprint')) {
                    buildMod.widgets.splice(1, 0, 'blueprint');
                    migrated = true;
                }
                if (migrated) {
                    saveWorkspaceConfig();
                }
                return;
            }
        }
    } catch (e) {
        console.warn("[WORKSPACE] Failed to parse stored workspace config:", e);
    }
    workspaceConfig = JSON.parse(JSON.stringify(DEFAULT_WORKSPACE_CONFIG));
    saveWorkspaceConfig();
}

function saveWorkspaceConfig() {
    try {
        localStorage.setItem('bude_workspace_config', JSON.stringify(workspaceConfig));
    } catch (e) {
        console.error("[WORKSPACE] Failed to save workspace config:", e);
    }
}

function initWorkspaceSystem() {
    loadWorkspaceConfig();
    renderMainModuleBar();
    renderSubWidgetBar();

    const activeMod = workspaceConfig.modules.find(m => m.id === workspaceConfig.activeModule) || workspaceConfig.modules[0];
    const activeWid = workspaceConfig.lastActiveWidgets[activeMod.id] || activeMod.widgets[0] || 'cad';
    activateWidgetStage(activeWid, activeMod.name);
}

function renderMainModuleBar() {
    const bar = document.getElementById('main-module-bar');
    if (!bar) return;
    if (!workspaceConfig) loadWorkspaceConfig();

    bar.innerHTML = workspaceConfig.modules.map(mod => {
        const isActive = mod.id === workspaceConfig.activeModule;
        return `
            <button class="module-tab-btn ${isActive ? 'active' : ''}" 
                    id="module-btn-${mod.id}" 
                    onclick="switchModule('${mod.id}')" 
                    title="Module: ${mod.name}">
                <span class="module-icon">${mod.icon}</span>
                <span class="module-label">${mod.name}</span>
            </button>
        `;
    }).join('');
}

function renderSubWidgetBar() {
    const bar = document.getElementById('sub-widget-bar');
    if (!bar) return;
    if (!workspaceConfig) loadWorkspaceConfig();

    const currentMod = workspaceConfig.modules.find(m => m.id === workspaceConfig.activeModule);
    if (!currentMod) return;

    const activeWidgetId = workspaceConfig.lastActiveWidgets[currentMod.id] || currentMod.widgets[0];

    bar.innerHTML = currentMod.widgets.map(wId => {
        const meta = workspaceConfig.widgetRegistry[wId] || { name: wId.toUpperCase(), icon: "📌" };
        const isActive = wId === activeWidgetId;
        return `
            <button class="widget-tab-btn ${isActive ? 'active' : ''}" 
                    id="widget-btn-${wId}" 
                    onclick="switchWidget('${wId}')" 
                    title="${meta.name}">
                <span class="tab-icon">${meta.icon}</span>
                <span class="tab-label">${meta.name}</span>
            </button>
        `;
    }).join('');
}

function switchModule(moduleId) {
    if (!workspaceConfig) loadWorkspaceConfig();
    const mod = workspaceConfig.modules.find(m => m.id === moduleId);
    if (!mod) return;

    workspaceConfig.activeModule = moduleId;
    
    let targetWidget = workspaceConfig.lastActiveWidgets[moduleId];
    if (!targetWidget || !mod.widgets.includes(targetWidget)) {
        targetWidget = mod.widgets[0] || 'cad';
    }
    workspaceConfig.lastActiveWidgets[moduleId] = targetWidget;
    saveWorkspaceConfig();

    renderMainModuleBar();
    renderSubWidgetBar();
    activateWidgetStage(targetWidget, mod.name);
}

function switchWidget(widgetId) {
    if (!workspaceConfig) loadWorkspaceConfig();
    const currentModuleId = workspaceConfig.activeModule;
    const currentMod = workspaceConfig.modules.find(m => m.id === currentModuleId);
    
    if (currentMod) {
        workspaceConfig.lastActiveWidgets[currentModuleId] = widgetId;
        saveWorkspaceConfig();
        renderSubWidgetBar();
        activateWidgetStage(widgetId, currentMod.name);
    }
}

// Global alias for backwards compatibility
function switchDockApp(appName) {
    if (!workspaceConfig) loadWorkspaceConfig();
    for (const mod of workspaceConfig.modules) {
        if (mod.widgets.includes(appName)) {
            workspaceConfig.activeModule = mod.id;
            workspaceConfig.lastActiveWidgets[mod.id] = appName;
            saveWorkspaceConfig();
            renderMainModuleBar();
            renderSubWidgetBar();
            activateWidgetStage(appName, mod.name);
            return;
        }
    }
    activateWidgetStage(appName, "DECK");
}

function activateWidgetStage(widgetId, moduleName) {
    // 1. Hide all stages and activate target
    document.querySelectorAll('.stage-view').forEach(view => view.classList.remove('active'));
    const meta = workspaceConfig?.widgetRegistry[widgetId] || { name: widgetId.toUpperCase() };
    const targetStageId = meta?.stageId || `stage-${widgetId}`;
    const stage = document.getElementById(targetStageId) || 
                  document.getElementById(`stage-${widgetId}`) || 
                  (widgetId === 'cam' ? document.getElementById('stage-camera') : null);
    if (stage) {
        stage.classList.add('active');
    }

    // 2. Update Breadcrumb & Report Active HUD State to Backend
    const bcMod = document.getElementById('bc-module-label');
    const bcWid = document.getElementById('bc-widget-label');

    const modName = (moduleName || workspaceConfig?.activeModule || "BUILD").toUpperCase();
    if (bcMod) bcMod.innerText = modName;
    if (bcWid) bcWid.innerText = meta.name || widgetId.toUpperCase();

    // Report active screen state for Antigravity Zero-Copy context
    fetch(`${API_BASE}/hud/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ module: modName, widget: widgetId })
    }).catch(() => {});

    // 3. Stage-specific activations
    if (widgetId === 'notepad') {
        setTimeout(resizeStylusCanvas, 60);
    } else if (widgetId === 'blueprint') {
        initBlueprintStage();
        setTimeout(initBlueprintMarkupCanvas, 80);
    } else if (widgetId === 'viewport') {
        refreshViewportView();
    } else if (widgetId === 'cad') {
        fetchParameters();
    } else if (widgetId === 'clipboard') {
        fetchClipboard();
    } else if (widgetId === 'media') {
        fetchMediaInfo();
    } else if (widgetId === 'status') {
        pollStatusDashboard();
    } else if (widgetId === 'settings') {
        loadSettingsIntoStage();
    } else if (widgetId === 'cam') {
        initDeskCam();
    } else if (widgetId === 'configure') {
        renderConfiguratorUI();
    }

    showNotification(`${moduleName || 'WORKSPACE'} // ${meta.name}`);
}

// Configurator UI
function renderConfiguratorUI() {
    const container = document.getElementById('config-modules-editor');
    if (!container) return;
    if (!workspaceConfig) loadWorkspaceConfig();

    const allWidgets = Object.keys(workspaceConfig.widgetRegistry);

    container.innerHTML = workspaceConfig.modules.map(mod => {
        const checkboxes = allWidgets.map(wId => {
            const meta = workspaceConfig.widgetRegistry[wId];
            const isChecked = mod.widgets.includes(wId);
            return `
                <label class="config-checkbox-label">
                    <input type="checkbox" 
                           data-module="${mod.id}" 
                           data-widget="${wId}" 
                           ${isChecked ? 'checked' : ''} 
                           onchange="onConfigCheckboxChange('${mod.id}', '${wId}', this.checked)">
                    <span>${meta.icon} ${meta.name}</span>
                </label>
            `;
        }).join('');

        return `
            <div class="config-module-row">
                <div class="config-module-title-bar">
                    <span class="config-module-title">${mod.icon} MODULE: ${mod.name}</span>
                    <span style="font-family: var(--font-mono); font-size: 10px; color: #6C92BF;">${mod.widgets.length} Widgets assigned</span>
                </div>
                <div class="config-widgets-checklist">
                    ${checkboxes}
                </div>
            </div>
        `;
    }).join('');
}

function onConfigCheckboxChange(moduleId, widgetId, isChecked) {
    if (!workspaceConfig) loadWorkspaceConfig();
    const mod = workspaceConfig.modules.find(m => m.id === moduleId);
    if (!mod) return;

    if (isChecked) {
        if (!mod.widgets.includes(widgetId)) mod.widgets.push(widgetId);
    } else {
        mod.widgets = mod.widgets.filter(w => w !== widgetId);
    }
    saveWorkspaceConfig();
    renderMainModuleBar();
    renderSubWidgetBar();
}

function saveWorkspaceConfigFromUI() {
    saveWorkspaceConfig();
    renderMainModuleBar();
    renderSubWidgetBar();
    showNotification("WORKSPACE LAYOUT APPLIED & SAVED");
}

function resetWorkspaceConfigToDefaults() {
    workspaceConfig = JSON.parse(JSON.stringify(DEFAULT_WORKSPACE_CONFIG));
    saveWorkspaceConfig();
    renderMainModuleBar();
    renderSubWidgetBar();
    renderConfiguratorUI();
    const activeMod = workspaceConfig.modules[0];
    activateWidgetStage(activeMod.widgets[0], activeMod.name);
    showNotification("WORKSPACE RESET TO FACTORY DEFAULTS");
}

let currentMacroTarget = 'fusion';
let currentDeckInputTarget = 'fusion';

function setMacroTarget(target) {
    currentMacroTarget = target;
    document.getElementById('macro-target-fusion')?.classList.toggle('active', target === 'fusion');
    document.getElementById('macro-target-active')?.classList.toggle('active', target === 'active');
    showNotification(`KEYPAD TARGET: ${target === 'fusion' ? 'AUTODESK FUSION 360' : 'ACTIVE WINDOW'}`);
}

function setDeckInputTarget(target) {
    currentDeckInputTarget = target;
    document.getElementById('deckinput-target-fusion')?.classList.toggle('active', target === 'fusion');
    document.getElementById('deckinput-target-active')?.classList.toggle('active', target === 'active');
    showNotification(`KEYBOARD TARGET: ${target === 'fusion' ? 'AUTODESK FUSION 360' : 'ACTIVE WINDOW'}`);
}

// Macro Execution
function triggerMacro(action) {
    showNotification(`MACRO: ${action.toUpperCase()} ➔ ${currentMacroTarget.toUpperCase()}`);
    try {
        const audio = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.connect(gain);
        gain.connect(audio.destination);
        osc.frequency.setValueAtTime(880, audio.currentTime);
        gain.gain.setValueAtTime(0.08, audio.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.08);
        osc.start();
        osc.stop(audio.currentTime + 0.08);
    } catch(e) {}

    if (action === 'reconnect_fusion') {
        fetchParameters();
        fetchStatus();
    } else {
        // Send full semantic macro name so server can dispatch via direct Fusion socket API or OS keystrokes
        sendMacroKey(action);
    }
}

async function sendMacroKey(macro) {
    try {
        await fetch(`${API_BASE}/system/macro`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ macro: macro, target: currentMacroTarget })
        });
    } catch(e) {
        console.warn("[MACRO] Failed to dispatch macro:", macro, e);
    }
}

// Telemetry Status Poller
async function pollStatusDashboard() {
    fetchStatus();
    fetchMediaInfo();
    const stCount = document.getElementById('status-fusion-param-count');
    if (stCount && activeParameters.length) {
        stCount.innerText = `${activeParameters.length} active`;
    }
}

// Settings Stage Functions
async function loadSettingsIntoStage() {
    try {
        const res = await fetch(`${API_BASE}/config`);
        const data = await res.json();
        const keyInput = document.getElementById('stage-cfg-gemini-key');
        const modelInput = document.getElementById('stage-cfg-model-select');
        const locInput = document.getElementById('stage-cfg-location');

        if (keyInput && data.masked_key) {
            keyInput.placeholder = `Current Key: ${data.masked_key}`;
        }
        if (modelInput && data.model) {
            modelInput.value = data.model;
        }
        if (locInput && data.location) {
            locInput.value = data.location;
        }
        const fHostInput = document.getElementById('stage-cfg-fusion-host');
        const fPortInput = document.getElementById('stage-cfg-fusion-port');
        if (fHostInput && data.fusion_host) fHostInput.value = data.fusion_host;
        if (fPortInput && data.fusion_port) fPortInput.value = data.fusion_port;
    } catch(e) {}
    populateStageVoiceSelect();
}

function copyLanUrl() {
    const targetUrl = currentLanUrl || window.location.origin;
    if (navigator.clipboard) {
        navigator.clipboard.writeText(targetUrl).then(() => {
            showNotification(`LAN URL COPIED: ${targetUrl}`);
        }).catch(() => {
            prompt("Copy this LAN URL for your laptop/tablet:", targetUrl);
        });
    } else {
        prompt("Copy this LAN URL for your laptop/tablet:", targetUrl);
    }
}

function populateStageVoiceSelect() {
    const select = document.getElementById('stage-cfg-voice-select');
    if (!select || !('speechSynthesis' in window)) return;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return;

    select.innerHTML = "";
    voices.forEach((v) => {
        if (v.lang.startsWith('en')) {
            const opt = document.createElement('option');
            opt.value = v.name;
            opt.innerText = `${v.name} (${v.lang})`;
            if (customVoiceName && v.name === customVoiceName) opt.selected = true;
            select.appendChild(opt);
        }
    });
}

async function saveSettingsFromStage() {
    const key = document.getElementById('stage-cfg-gemini-key').value.trim();
    const model = document.getElementById('stage-cfg-model-select').value;
    const loc = document.getElementById('stage-cfg-location').value.trim();
    const fHost = (document.getElementById('stage-cfg-fusion-host') || {}).value || "";
    const fPort = (document.getElementById('stage-cfg-fusion-port') || {}).value || "";

    const payload = { model: model, location: loc };
    if (key) payload.gemini_api_key = key;
    if (fHost.trim()) payload.fusion_host = fHost.trim();
    if (fPort.trim()) payload.fusion_port = fPort.trim();

    try {
        const res = await fetch(`${API_BASE}/config`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        showNotification(data.has_key ? "GEMINI BRAIN CONNECTED SUCCESSFULLY!" : "SETTINGS SAVED");
        if (data.has_key) {
            speakVerbalResponse("Gemini AI brain online and connected. Ready for your workshop instructions.");
        }
    } catch (e) {
        showNotification("FAILED TO SAVE SETTINGS");
    }
}

function testStageVoicePreview() {
    const select = document.getElementById('stage-cfg-voice-select');
    const pitch = parseFloat(document.getElementById('stage-cfg-pitch').value) || 0.95;
    const rate = parseFloat(document.getElementById('stage-cfg-rate').value) || 1.05;
    const voiceName = select ? select.value : "";

    customVoiceName = voiceName;
    customPitch = pitch;
    customRate = rate;

    localStorage.setItem('bud_e_voice_name', customVoiceName);
    localStorage.setItem('bud_e_voice_pitch', customPitch);
    localStorage.setItem('bud_e_voice_rate', customRate);

    speakVerbalResponse("Bud-E audio synthesizer configured. Ready for your workshop instructions.");
}

// --- ANTIGRAVITY LAUNCHER & HANDOFF ENGINE ---
let BUD_E_HANDOFF_INSTRUCTIONS = `# BUD-E WORKSHOP ASSISTANT // ANTIGRAVITY MASTER SETUP & PROTOCOL
**System Version:** v1.5.0  
**Target Environment:** Windows 10/11 Desktop & Touch Deck  
**Primary CAD Engine:** Autodesk Fusion 360 (Live Socket 127.0.0.1:49152)  
**Hardware Bridges:** Bambu Lab 3MF, xTool P2S Laser, NexiGo Overhead Desk Vision  

## 1. Persona & Operational Directives
You are Bud-E (pronounced Buddy), an expert cybernetic workshop co-pilot and precision mechanical CAD/CAM engineer. You design, measure, and fabricate physical objects using Autodesk Fusion 360, 3D printers (Bambu Lab), and laser cutters (xTool).

### Golden Rule: Precision Engineering Over Generic Code
- Never generate generic placeholder geometry when physical data is available.
- Never collapse contoured objects into simple bounding rectangles.
- Every model generated in Fusion 360 must be truly parametric, constrained, and adjustable from Bud-E touch deck sliders.

## 2. Core Directives for Vision-to-CAD
1. The "No Bounding Box Trap": Inspect the 1-inch cutting mat grid (1 square = 25.4 mm). Extract true corner fillet radii, perimeter tapers, draft angles, port cutouts (USB-C, switches), and fastener holes. Model asymmetric features faithfully.
2. Truly Parametric Sketches: In Fusion 360, userParameters.add() does not constrain sketches. You MUST instantiate SketchDimension objects and bind dim.parameter.expression = "param_name".
3. Fusion Unit Standard: Fusion's internal database standard is CENTIMETERS (cm). Parameter expressions use "mm" or "in" strings, but direct Point3D coordinates must be divided by 10 (10 mm = 1.0 cm).
4. 6-Sided Cube Mapping: Map multi-view photos to standard orthographic faces: TOP (XY ground), FRONT (XZ width/height), BACK (inverted XZ), LEFT/RIGHT (YZ depth/height), BOTTOM (underside XY for foot recesses and screw countersinks).

## 3. Intermediate Blueprint Specification Protocol
Before generating solid 3D geometry, provide an intermediate Blueprint Spec:
- Object identification and purpose.
- Parametric spec table (Parameter Name, Value mm, Tolerance, Feature).
- Orthographic face breakdown.
- Caliper verification checkpoints for user review.

## 4. Live System Architecture & Bridges
- Touch Deck Web HUD: http://127.0.0.1:8080
- Autodesk Fusion 360 Socket Server: 127.0.0.1:49152 (Actions: ping, get_all_parameters, set_parameter, execute_script, capture_viewport, export_3mf, run_macro)
- Local Python: Embedded Autodesk Fusion Python interpreter`;

async function initHandoffPreview() {
    const el = document.getElementById('handoff-preview-text');
    try {
        const res = await fetch(`${API_BASE}/setup-instructions`);
        const data = await res.json();
        if (data && data.status === 'ok' && data.instructions) {
            BUD_E_HANDOFF_INSTRUCTIONS = data.instructions;
            console.log("[BUD-E HUD] Loaded live ANTIGRAVITY_SETUP.md from backend.");
        }
    } catch (e) {
        console.warn("[BUD-E HUD] Could not fetch live ANTIGRAVITY_SETUP.md, using built-in standard:", e);
    }
    if (el) {
        el.innerText = BUD_E_HANDOFF_INSTRUCTIONS;
    }
}

async function dockDualDeck(ratio = 0.67) {
    const percent = Math.round(ratio * 100);
    console.log(`[BUD-E HUD] Docking dual deck with ratio ${ratio} (${percent}% HUD)...`);
    showNotification(`🖥️ DOCKING (${percent}% HUD / ${100 - percent}% AGY) & PINNING...`);
    try {
        const res = await fetch(`${API_BASE}/deck/dock`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ratio: ratio })
        });
        const data = await res.json();
        if (data.status === 'ok') {
            showNotification(`✓ DOCKED (${percent}% / ${100 - percent}%) & PINNED TO ALL DESKTOPS!`);
        } else {
            showNotification("⚠️ DOCK NOTICE: " + (data.error || "Check secondary screen"));
        }
    } catch (err) {
        console.error("[BUD-E HUD] Dock request error:", err);
        showNotification("⚠️ DOCK TRIGGER ERROR (Check backend)");
    }
}

function openAntigravity() {
    console.log("[BUD-E HUD] Opening Antigravity web controller in new tab...");
    showNotification("OPENING ANTIGRAVITY CONTROLLER...");
    window.open('https://antigravity.google.com', '_blank');
}

async function copyHandoffInstructions() {
    console.log("[BUD-E HUD] Copying Bud-E handoff instructions to clipboard...");
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(BUD_E_HANDOFF_INSTRUCTIONS);
        } else {
            await fetch(`${API_BASE}/clipboard`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: BUD_E_HANDOFF_INSTRUCTIONS })
            });
        }
        showNotification("📋 COPIED HANDOFF INSTRUCTIONS! Paste into new Antigravity session");
    } catch (e) {
        console.error("[BUD-E HUD] Failed to copy handoff instructions:", e);
        showNotification(`CLIPBOARD ERROR: ${e.message}`);
    }
}

async function refreshViewportView() {
    const img = document.getElementById('stage-viewport-img');
    const emptyNotice = document.getElementById('viewport-empty-notice');
    if (img) {
        console.log("[BUD-E HUD] Refreshing 3D Viewport canvas snapshot...");
        img.src = `${API_BASE}/fusion/viewport/image?t=${Date.now()}`;
        img.onload = () => {
            img.style.display = 'block';
            if (emptyNotice) emptyNotice.style.display = 'none';
        };
    }
}

async function setCameraOrientation(preset) {
    console.log(`[BUD-E HUD] Setting camera orientation preset: ${preset}`);
    showNotification(`SETTING CAMERA: ${preset.toUpperCase()}...`);
    try {
        const res = await fetch(`${API_BASE}/fusion/camera`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ preset: preset })
        });
        const data = await res.json();
        console.log(`[BUD-E HUD] Camera orientation response:`, data);
        showNotification(`CAMERA ORIENTED TO ${preset.toUpperCase()}`);
        setTimeout(refreshViewportView, 600);
    } catch (e) {
        console.error("[BUD-E HUD] Camera preset error:", e);
        showNotification(`CAMERA ERROR: ${e.message}`);
    }
}

// --- SPOTIFY & WINDOWS MEDIA REMOTE ---
function updateSpotifyUI(data) {
    if (!data) return;
    const titleEl = document.getElementById('spotify-track-title');
    const artistEl = document.getElementById('spotify-track-artist');
    const pillEl = document.getElementById('spotify-status-pill');

    if (titleEl && data.title) {
        titleEl.innerText = data.title;
    }
    if (artistEl && data.artist) {
        artistEl.innerText = `${data.artist}${data.album ? ' — ' + data.album : ''}`;
    }
    if (pillEl) {
        if (data.playback_status) {
            pillEl.innerText = data.playback_status.toUpperCase();
            const isPlaying = data.playback_status.toLowerCase() === 'playing';
            pillEl.style.background = isPlaying ? 'rgba(0,255,136,0.2)' : 'rgba(255,170,0,0.2)';
            pillEl.style.color = isPlaying ? 'var(--accent-green)' : '#FFAA00';
            pillEl.style.border = isPlaying ? '1px solid rgba(0,255,136,0.5)' : '1px solid rgba(255,170,0,0.5)';
        } else if (data.status === 'ok') {
            pillEl.innerText = 'ONLINE';
        }
    }

    // Telemetry Dashboard card sync
    const stTrack = document.getElementById('status-spotify-track');
    const stArtist = document.getElementById('status-spotify-artist');
    const stState = document.getElementById('status-spotify-state');
    const stBadge = document.getElementById('status-spotify-badge');

    if (stTrack && data.title) stTrack.innerText = data.title;
    if (stArtist && data.artist) stArtist.innerText = `${data.artist}${data.album ? ' — ' + data.album : ''}`;
    if (stState && data.playback_status) stState.innerText = data.playback_status.toUpperCase();
    if (stBadge && data.playback_status) {
        const isPlaying = data.playback_status.toLowerCase() === 'playing';
        stBadge.innerText = isPlaying ? 'PLAYING' : 'PAUSED';
        stBadge.className = isPlaying ? 'device-badge badge-online' : 'device-badge badge-standby';
    }
}

async function fetchMediaInfo() {
    try {
        const res = await fetch(`${API_BASE}/media/info`);
        const data = await res.json();
        if (data && data.status === 'ok') {
            updateSpotifyUI(data);
        }
    } catch (e) {
        // silent polling
    }
}

async function sendMediaControl(action) {
    console.log(`[BUD-E HUD] Dispatching Spotify / Media Action: ${action}`);
    try {
        const res = await fetch(`${API_BASE}/media/control`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: action })
        });
        const data = await res.json();
        console.log(`[BUD-E HUD] Media control API response:`, data);
        if (data && data.title) {
            updateSpotifyUI(data);
        } else {
            setTimeout(fetchMediaInfo, 300);
        }
        const labels = {
            'play_pause': 'SPOTIFY: PLAY / PAUSE ⏯',
            'next': 'SPOTIFY: NEXT TRACK ⏭',
            'prev': 'SPOTIFY: PREVIOUS TRACK ⏮',
            'vol_up': 'VOLUME + 🔊',
            'vol_down': 'VOLUME - 🔉',
            'mute': 'MUTE TOGGLED 🔇'
        };
        showNotification(labels[action] || `MEDIA: ${action.toUpperCase()}`);
    } catch (e) {
        console.error("[BUD-E HUD] Media control request failed:", e);
        showNotification(`MEDIA ERROR: ${e.message}`);
    }
}

// --- QUICK SCRATCHPAD FUNCTIONS ---
function copyQuickNotes() {
    const el = document.getElementById('quick-scratchpad-input');
    if (el && el.value) {
        navigator.clipboard.writeText(el.value);
        showNotification("SCRATCHPAD COPIED TO CLIPBOARD");
    }
}

function clearQuickNotes() {
    const el = document.getElementById('quick-scratchpad-input');
    if (el) {
        el.value = "";
        showNotification("SCRATCHPAD CLEARED");
    }
}

function pasteLastClipboardToNotes() {
    const el = document.getElementById('quick-scratchpad-input');
    if (clipboardHistory && clipboardHistory.length > 0 && el) {
        const lastClip = clipboardHistory[0];
        el.value = (el.value ? el.value + "\n" : "") + lastClip;
        showNotification("PASTED LATEST CLIPBOARD INTO SCRATCHPAD");
    } else {
        showNotification("NO CLIPBOARD HISTORY AVAILABLE");
    }
}

// --- UNIT CONVERSION FOR CALCULATOR ---
function calcConvert(fromUnit, toUnit) {
    const val = parseFloat(calcCurrent) || 0;
    let res = val;
    if (fromUnit === 'mm' && toUnit === 'in') res = val / 25.4;
    else if (fromUnit === 'in' && toUnit === 'mm') res = val * 25.4;
    else if (fromUnit === 'cm' && toUnit === 'in') res = val / 2.54;
    else if (fromUnit === 'in' && toUnit === 'cm') res = val * 2.54;
    else if (fromUnit === 'mm' && toUnit === 'cm') res = val / 10.0;
    else if (fromUnit === 'cm' && toUnit === 'mm') res = val * 10.0;

    calcCurrent = String(Math.round(res * 1000) / 1000);
    calcPrev = `${val} ${fromUnit} →`;
    updateCalcDisplay();
    showNotification(`CONVERTED: ${val} ${fromUnit} = ${calcCurrent} ${toUnit}`);
}

// --- NOTEPAD (DRAW / TEXT MODE) ---
let currentNotepadMode = 'draw';
function switchNotepadMode(mode) {
    currentNotepadMode = mode;
    const canvasWrap = document.getElementById('notepad-canvas-wrapper');
    const textWrap = document.getElementById('notepad-text-wrapper');
    const btnDraw = document.getElementById('btn-note-draw');
    const btnText = document.getElementById('btn-note-text');

    if (mode === 'draw') {
        if (canvasWrap) canvasWrap.style.display = 'flex';
        if (textWrap) textWrap.style.display = 'none';
        if (btnDraw) btnDraw.classList.add('active');
        if (btnText) btnText.classList.remove('active');
        resizeStylusCanvas();
    } else {
        if (canvasWrap) canvasWrap.style.display = 'none';
        if (textWrap) textWrap.style.display = 'flex';
        if (btnDraw) btnDraw.classList.remove('active');
        if (btnText) btnText.classList.add('active');
    }
}

function copyNotepadContent() {
    if (currentNotepadMode === 'text') {
        const textarea = document.getElementById('notepad-textarea');
        if (textarea && textarea.value) {
            navigator.clipboard.writeText(textarea.value);
            showNotification("TEXT NOTES COPIED TO CLIPBOARD");
        } else {
            showNotification("NO TEXT NOTES TO COPY");
        }
    } else {
        const canvas = document.getElementById('stylus-canvas');
        if (canvas) {
            canvas.toBlob((blob) => {
                if (blob && navigator.clipboard && navigator.clipboard.write) {
                    navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                    showNotification("DRAWING COPIED TO CLIPBOARD (IMAGE)");
                } else {
                    showNotification("CLIPBOARD IMAGE WRITE NOT SUPPORTED");
                }
            });
        }
    }
}

// Clipboard
async function fetchClipboard() {
    try {
        const res = await fetch(`${API_BASE}/clipboard`);
        const data = await res.json();
        renderClipboard(data.history || []);
    } catch (err) {}
}

function renderClipboard(items) {
    const container = document.getElementById('clipboard-items-container');
    if (!container) return;

    if (!items.length) {
        container.innerHTML = `<div class="empty-state">No recent clipboard items detected. Copy text to see it appear.</div>`;
        return;
    }

    container.innerHTML = "";
    items.forEach(text => {
        const card = document.createElement('div');
        card.className = "clipboard-card";
        const snippet = text.length > 36 ? text.substring(0, 36) + "..." : text;

        card.innerHTML = `
            <span class="clip-snippet" title="${text}">${snippet}</span>
            <button class="clip-paste-btn" onclick="triggerPaste('${encodeURIComponent(text)}')">PASTE</button>
        `;
        container.appendChild(card);
    });
}

async function triggerPaste(encodedText) {
    const text = decodeURIComponent(encodedText);
    showNotification(`PASTING TO ACTIVE WINDOW: "${text.substring(0, 20)}..."`);
    await fetch(`${API_BASE}/clipboard/paste`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text, simulate_paste: true })
    });
}

// Calculator
let calcCurrent = "0";
let calcPrev = "";
let calcOperator = null;

function calcNum(n) {
    if (calcCurrent === "0" && n !== ".") calcCurrent = n;
    else calcCurrent += n;
    updateCalcDisplay();
}

function calcOp(op) {
    if (calcCurrent === "") return;
    calcOperator = op;
    calcPrev = calcCurrent;
    calcCurrent = "";
    updateCalcDisplay();
}

function calcEquals() {
    if (!calcOperator || !calcPrev || calcCurrent === "") return;
    const a = parseFloat(calcPrev);
    const b = parseFloat(calcCurrent);
    let res = 0;
    if (calcOperator === '+') res = a + b;
    else if (calcOperator === '-') res = a - b;
    else if (calcOperator === '*') res = a * b;
    else if (calcOperator === '/') res = b !== 0 ? a / b : "ERR";

    calcCurrent = String(typeof res === 'number' ? Math.round(res * 1000) / 1000 : res);
    calcOperator = null;
    calcPrev = "";
    updateCalcDisplay();
}

function calcClear() {
    calcCurrent = "0";
    calcPrev = "";
    calcOperator = null;
    updateCalcDisplay();
}

function calcBackspace() {
    if (calcCurrent.length > 1) calcCurrent = calcCurrent.slice(0, -1);
    else calcCurrent = "0";
    updateCalcDisplay();
}

function calcFraction(fracStr) {
    const [num, den] = fracStr.split('/').map(Number);
    const inches = num / den;
    const mm = inches * 25.4;
    calcCurrent = String(Math.round(mm * 1000) / 1000);
    calcPrev = `${fracStr}" =`;
    updateCalcDisplay();
    showNotification(`FRACTION TO METRIC: ${fracStr}" = ${calcCurrent} mm`);
}

function setTapDrill(label) {
    const match = label.match(/\(([\d\.]+)mm\)/);
    if (match) {
        calcCurrent = match[1];
        calcPrev = label.split(' ')[0] + " Tap Drill =";
        updateCalcDisplay();
    }
}

function sendCalcToCAD() {
    const targetParam = selectedParamName || (activeParameters[0] ? activeParameters[0].name : 'box_width');
    commitParamChange(targetParam, calcCurrent, 'mm');
    showNotification(`CAD UPDATED: ${targetParam} = ${calcCurrent} mm`);
}

function updateCalcDisplay() {
    document.getElementById('calc-main-disp').innerText = calcCurrent;
    document.getElementById('calc-history-disp').innerText = calcPrev ? `${calcPrev} ${calcOperator || ''}` : "\u00A0";
}

// --- NOTIFICATION BANNER ---
let notifTimeout;
function showNotification(msg) {
    const el = document.getElementById('footer-notification');
    if (!el) return;
    el.innerText = `// ${msg}`;
    el.style.color = "#00FF88";
    clearTimeout(notifTimeout);
    notifTimeout = setTimeout(() => {
        el.innerText = "BUD-E ONLINE // READY TO MAKE";
        el.style.color = "#6C92BF";
    }, 4000);
}

// --- GEMINI SETTINGS MODAL ---
async function openSettingsModal() {
    try {
        const res = await fetch(`${API_BASE}/config`);
        const data = await res.json();
        if (data.masked_key) {
            document.getElementById('cfg-gemini-key').placeholder = `Current Key: ${data.masked_key}`;
        }
        if (data.model) document.getElementById('cfg-model-select').value = data.model;
        if (data.location) document.getElementById('cfg-location').value = data.location;
        const fHost = document.getElementById('cfg-fusion-host');
        const fPort = document.getElementById('cfg-fusion-port');
        if (fHost && data.fusion_host) fHost.value = data.fusion_host;
        if (fPort && data.fusion_port) fPort.value = data.fusion_port;
    } catch (e) {}
    const cfgLanEl = document.getElementById('cfg-lan-url');
    if (cfgLanEl) cfgLanEl.value = currentLanUrl || window.location.origin;
    document.getElementById('settings-modal').classList.add('open');
}

function closeSettingsModal() {
    document.getElementById('settings-modal').classList.remove('open');
}

async function saveSettings() {
    const key = document.getElementById('cfg-gemini-key').value.trim();
    const model = document.getElementById('cfg-model-select').value;
    const loc = document.getElementById('cfg-location').value.trim();
    const fHost = (document.getElementById('cfg-fusion-host') || {}).value || "";
    const fPort = (document.getElementById('cfg-fusion-port') || {}).value || "";

    const payload = { model: model, location: loc };
    if (key) payload.gemini_api_key = key;
    if (fHost.trim()) payload.fusion_host = fHost.trim();
    if (fPort.trim()) payload.fusion_port = fPort.trim();

    try {
        const res = await fetch(`${API_BASE}/config`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        closeSettingsModal();
        showNotification(data.has_key ? "GEMINI BRAIN CONNECTED SUCCESSFULLY!" : "SETTINGS SAVED");
        if (data.has_key) {
            speakVerbalResponse("Gemini AI brain online and connected. How can I help you in the workshop today?");
        }
    } catch (e) {
        showNotification("FAILED TO SAVE SETTINGS");
    }
}

// --- PORTRAIT ORIENTATION TOGGLE (720x2560 SIMULATION) ---
function toggleOrientation() {
    const container = document.querySelector('.deck-container');
    const isPortrait = container.classList.toggle('portrait-mode');
    const btn = document.getElementById('orient-toggle-btn');
    if (btn) btn.innerText = isPortrait ? "💻 WIDE DOCK" : "📱 PORTRAIT DOCK";
    localStorage.setItem('bud_e_orientation', isPortrait ? 'portrait' : 'wide');
    showNotification(isPortrait ? "ORIENTATION: 720x2560 PORTRAIT (LEFT-HAND TOUCH)" : "ORIENTATION: 2560x720 ULTRA-WIDE");
    setTimeout(resizeStylusCanvas, 100);
}

function restoreOrientation() {
    const saved = localStorage.getItem('bud_e_orientation');
    if (saved === 'portrait') {
        const container = document.querySelector('.deck-container');
        if (container) container.classList.add('portrait-mode');
        const btn = document.getElementById('orient-toggle-btn');
        if (btn) btn.innerText = "💻 WIDE DOCK";
    }
}

// --- LEFT-HANDED STYLUS DRAFTING NOTEPAD ---
let stylusCtx = null;
let isDrawing = false;
let lastX = 0;
let lastY = 0;

function initStylusCanvas() {
    const canvas = document.getElementById('stylus-canvas');
    if (!canvas) return;
    stylusCtx = canvas.getContext('2d');
    resizeStylusCanvas();

    window.addEventListener('resize', resizeStylusCanvas);

    canvas.addEventListener('pointerdown', (e) => {
        isDrawing = true;
        const rect = canvas.getBoundingClientRect();
        lastX = e.clientX - rect.left;
        lastY = e.clientY - rect.top;
    });

    canvas.addEventListener('pointermove', (e) => {
        if (!isDrawing) return;
        const rect = canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        stylusCtx.strokeStyle = "#00F0FF";
        stylusCtx.lineWidth = 2.5;
        stylusCtx.lineCap = "round";
        stylusCtx.shadowBlur = 6;
        stylusCtx.shadowColor = "#00F0FF";

        stylusCtx.beginPath();
        stylusCtx.moveTo(lastX, lastY);
        stylusCtx.lineTo(x, y);
        stylusCtx.stroke();

        lastX = x;
        lastY = y;
    });

    const stopDraw = () => { isDrawing = false; };
    canvas.addEventListener('pointerup', stopDraw);
    canvas.addEventListener('pointercancel', stopDraw);
}

function resizeStylusCanvas() {
    const canvas = document.getElementById('stylus-canvas');
    if (!canvas || !canvas.parentElement) return;
    canvas.width = canvas.parentElement.clientWidth || 300;
    canvas.height = canvas.parentElement.clientHeight || 280;
}

function clearNotepad() {
    const canvas = document.getElementById('stylus-canvas');
    if (canvas && stylusCtx) {
        stylusCtx.clearRect(0, 0, canvas.width, canvas.height);
        showNotification("STYLUS DRAFTING PAD CLEARED");
    }
}

function sendSketchToBudE() {
    const canvas = document.getElementById('stylus-canvas');
    if (!canvas) return;
    const b64 = canvas.toDataURL('image/jpeg', 0.85);
    showNotification("SENDING STYLUS SKETCH TO BUD-E GEMINI BRAIN...");
    dispatchAgentCommand("Look at this sketch I drew on my stylus notepad and tell me what you see or how to model it.", b64);
}

// --- VOICE PREFERENCES & CUSTOMIZATION ---
let customVoiceName = "";
let customPitch = 0.95;
let customRate = 1.05;

function loadVoicePreferences() {
    customVoiceName = localStorage.getItem('bud_e_voice_name') || "";
    customPitch = parseFloat(localStorage.getItem('bud_e_voice_pitch')) || 0.95;
    customRate = parseFloat(localStorage.getItem('bud_e_voice_rate')) || 1.05;

    if ('speechSynthesis' in window) {
        window.speechSynthesis.onvoiceschanged = populateVoiceSelect;
        populateVoiceSelect();
    }
}

function populateVoiceSelect() {
    const select = document.getElementById('cfg-voice-select');
    if (!select || !('speechSynthesis' in window)) return;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return;

    select.innerHTML = "";
    voices.forEach((v) => {
        if (v.lang.startsWith('en')) {
            const opt = document.createElement('option');
            opt.value = v.name;
            opt.innerText = `${v.name} (${v.lang})`;
            if (customVoiceName && v.name === customVoiceName) opt.selected = true;
            select.appendChild(opt);
        }
    });
}

function testVoicePreview() {
    const select = document.getElementById('cfg-voice-select');
    const pitch = parseFloat(document.getElementById('cfg-pitch').value) || 0.95;
    const rate = parseFloat(document.getElementById('cfg-rate').value) || 1.05;
    const voiceName = select ? select.value : "";

    customVoiceName = voiceName;
    customPitch = pitch;
    customRate = rate;

    localStorage.setItem('bud_e_voice_name', customVoiceName);
    localStorage.setItem('bud_e_voice_pitch', customPitch);
    localStorage.setItem('bud_e_voice_rate', customRate);

    speakVerbalResponse("Greetings. Bud-E audio synthesizer configured. Ready for your workshop instructions.");
}

// ==========================================================================
// OVERHEAD DESK CAMERA // VISION-TO-CAD ENGINE (BUD-E v1.3.0)
// Live Feed -> 4-Point Homography -> Crop & Markup -> Antigravity Handoff
// ==========================================================================

let deskCamStream = null;
let deskCamVideo = null;
let deskCamCalibCanvas = null;
let deskCamCalibCtx = null;
let isCalibratingCam = true;
let activeCalibDragIndex = -1;

// 4 Grid Corner Points (Normalized 0..1 coordinates relative to video frame)
let calibCorners = [
    { x: 0.18, y: 0.20 }, // Top-Left
    { x: 0.82, y: 0.20 }, // Top-Right
    { x: 0.88, y: 0.82 }, // Bottom-Right
    { x: 0.12, y: 0.82 }  // Bottom-Left
];

let calibGridInches = 10.0;     // Legacy fallback reference
const RECTIFIED_PPI = 100;      // 100 pixels per inch on rectified canvas

// Universal Calibration Targets (Paper Sheets & Cutting Mat Grids)
const TARGET_PRESETS = {
    'letter': { id: 'letter', name: 'Letter (8.5" × 11")', widthInches: 8.5, heightInches: 11.0, isPaper: true },
    'legal': { id: 'legal', name: 'Legal (8.5" × 14")', widthInches: 8.5, heightInches: 14.0, isPaper: true },
    'tabloid': { id: 'tabloid', name: 'Tabloid (11" × 17")', widthInches: 11.0, heightInches: 17.0, isPaper: true },
    'a4': { id: 'a4', name: 'A4 (210 × 297 mm)', widthInches: 8.27, heightInches: 11.69, isPaper: true },
    '10': { id: '10', name: 'Mat Grid 10" × 10"', widthInches: 10.0, heightInches: 10.0, isPaper: false },
    '12': { id: '12', name: 'Mat Grid 12" × 12"', widthInches: 12.0, heightInches: 12.0, isPaper: false },
    '8': { id: '8', name: 'Mat Grid 8" × 8"', widthInches: 8.0, heightInches: 8.0, isPaper: false },
    '6': { id: '6', name: 'Mat Grid 6" × 6"', widthInches: 6.0, heightInches: 6.0, isPaper: false }
};

let calibTarget = {
    id: 'letter',
    name: 'Letter (8.5" × 11")',
    widthInches: 8.5,
    heightInches: 11.0,
    isPaper: true,
    orientation: 'portrait' // 'portrait' or 'landscape'
};

function getCalibTargetWidth() {
    if (!calibTarget.isPaper) return calibTarget.widthInches;
    return calibTarget.orientation === 'landscape'
        ? Math.max(calibTarget.widthInches, calibTarget.heightInches)
        : Math.min(calibTarget.widthInches, calibTarget.heightInches);
}

function getCalibTargetHeight() {
    if (!calibTarget.isPaper) return calibTarget.heightInches;
    return calibTarget.orientation === 'landscape'
        ? Math.min(calibTarget.widthInches, calibTarget.heightInches)
        : Math.max(calibTarget.widthInches, calibTarget.heightInches);
}

function setCalibrationTarget(val) {
    const preset = TARGET_PRESETS[val];
    if (preset) {
        calibTarget = { ...preset, orientation: calibTarget.orientation || 'portrait' };
    } else {
        const num = parseFloat(val) || 10.0;
        calibTarget = {
            id: String(num),
            name: `Grid ${num}" × ${num}"`,
            widthInches: num,
            heightInches: num,
            isPaper: false,
            orientation: 'portrait'
        };
    }
    calibGridInches = getCalibTargetWidth();
    drawCalibrationOverlay();
    const w = getCalibTargetWidth().toFixed(1);
    const h = getCalibTargetHeight().toFixed(1);
    showNotification(`CALIBRATION TARGET: ${calibTarget.name} (${w}" × ${h}")`);
}

function togglePaperOrientation() {
    if (!calibTarget.isPaper) {
        showNotification("ORIENTATION TOGGLE ONLY APPLIES TO PAPER TARGETS");
        return;
    }
    calibTarget.orientation = (calibTarget.orientation === 'portrait') ? 'landscape' : 'portrait';
    calibGridInches = getCalibTargetWidth();
    drawCalibrationOverlay();
    const w = getCalibTargetWidth().toFixed(1);
    const h = getCalibTargetHeight().toFixed(1);
    showNotification(`PAPER ROTATED: ${calibTarget.orientation.toUpperCase()} (${w}" × ${h}")`);
}

// Digital Zoom & Pan Viewport State
let liveCamZoom = 1.0;          // 1.0x to 3.5x digital zoom
let liveCamPanX = 0.5;          // Normalized center X (0..1)
let liveCamPanY = 0.5;          // Normalized center Y (0..1)
let isDeskCamMirrored = false;  // Horizontal mirror toggle
let deskCamRotation = 0;        // 0, 90, 180, 270 degrees

try {
    isDeskCamMirrored = localStorage.getItem('bude_cam_mirrored') === 'true';
    deskCamRotation = parseInt(localStorage.getItem('bude_cam_rotation') || '0', 10);
    if (![0, 90, 180, 270].includes(deskCamRotation)) deskCamRotation = 0;
} catch(e) {}

function toggleCameraMirror() {
    isDeskCamMirrored = !isDeskCamMirrored;
    try {
        localStorage.setItem('bude_cam_mirrored', isDeskCamMirrored ? 'true' : 'false');
    } catch(e) {}
    const btn = document.getElementById('btn-mirror-cam');
    if (btn) btn.classList.toggle('active', isDeskCamMirrored);
    showNotification(`CAMERA MIRROR: ${isDeskCamMirrored ? 'ON (HORIZONTALLY FLIPPED)' : 'OFF (NORMAL)'}`);
}

function rotateCameraFeed() {
    deskCamRotation = (deskCamRotation + 90) % 360;
    try {
        localStorage.setItem('bude_cam_rotation', deskCamRotation.toString());
    } catch(e) {}
    updateRotateButtonLabel();
    showNotification(`CAMERA ROTATED: ${deskCamRotation}°`);
}

function updateRotateButtonLabel() {
    const btn = document.getElementById('btn-cam-rotate');
    if (btn) btn.innerText = `🔄 CAM ${deskCamRotation}°`;
}

// Desk Cam Display Canvas & Live Stream State
let deskCamDisplayCanvas = null;
let deskCamDisplayCtx = null;
let liveRenderAnimId = null;
let availableVideoDevices = [];
let activeVideoDeviceIndex = 0;
let lastBlackFrameCheckTime = 0;

function setCalibGridSize(val) {
    setCalibrationTarget(val);
}

function adjustDeskCamZoom(delta) {
    liveCamZoom = Math.max(1.0, Math.min(3.5, Math.round((liveCamZoom + delta) * 100) / 100));
    const lbl = document.getElementById('cam-zoom-display');
    if (lbl) lbl.innerText = `${liveCamZoom.toFixed(2)}x`;
    showNotification(`CAM ZOOM: ${liveCamZoom.toFixed(2)}x`);
}

function resetDeskCamZoom() {
    liveCamZoom = 1.0;
    liveCamPanX = 0.5;
    liveCamPanY = 0.5;
    const lbl = document.getElementById('cam-zoom-display');
    if (lbl) lbl.innerText = "1.0x";
    showNotification("CAM ZOOM RESET (1.0x)");
}

function panDeskCam(dx, dy) {
    if (liveCamZoom <= 1.0) {
        showNotification("ZOOM IN TO ENABLE PANNING");
        return;
    }
    liveCamPanX = Math.max(0, Math.min(1.0, liveCamPanX + dx));
    liveCamPanY = Math.max(0, Math.min(1.0, liveCamPanY + dy));
}

// Markup State
let markupCanvas = null;
let markupCtx = null;
let isDrawingMarkup = false;
let currentMarkupColor = '#00F0FF';
let markupTool = 'pen';
let lastMarkupX = 0;
let lastMarkupY = 0;

// Crop State
let isCropMode = false;
let cropBox = { x: 250, y: 250, w: 500, h: 500 };
let isDraggingCrop = false;
let isResizingCrop = false;
let activeCropHandle = null;
let cropDragStartX = 0;
let cropDragStartY = 0;
let cropBoxStart = null;

async function initDeskCam() {
    deskCamVideo = document.getElementById('desk-cam-video');
    deskCamDisplayCanvas = document.getElementById('desk-cam-display-canvas');
    deskCamCalibCanvas = document.getElementById('cam-calibration-canvas');
    if (!deskCamVideo || !deskCamCalibCanvas) return;

    if (deskCamDisplayCanvas) {
        deskCamDisplayCtx = deskCamDisplayCanvas.getContext('2d');
    }
    deskCamCalibCtx = deskCamCalibCanvas.getContext('2d');

    // Load saved calibration points if any
    try {
        const saved = localStorage.getItem('bude_cam_calib_pts');
        if (saved) calibCorners = JSON.parse(saved);
    } catch(e) {}

    const mirrorBtn = document.getElementById('btn-mirror-cam');
    if (mirrorBtn) mirrorBtn.classList.toggle('active', isDeskCamMirrored);
    updateRotateButtonLabel();

    // Setup interactive overlay listeners once
    setupCalibrationInteraction();
    setupCropInteraction();
    setupMarkupInteraction();

    // Tap feed container to ensure video plays if browser autoplay was delayed
    const feedContainer = document.getElementById('cam-feed-container');
    if (feedContainer) {
        feedContainer.onclick = () => {
            if (deskCamVideo && deskCamVideo.paused) {
                deskCamVideo.play().catch(e => console.warn(e));
            }
        };
    }

    window.removeEventListener('resize', resizeCalibrationCanvas);
    window.addEventListener('resize', resizeCalibrationCanvas);

    // Step 1: Start stream first (triggers browser permission dialog if needed)
    await startDeskCamStream();

    // Step 2: Now that permission is granted, enumerate actual device labels and IDs
    await populateCameraDevices();

    // Step 3: Begin live render loop to display canvas
    startLiveRenderLoop();
}

async function populateCameraDevices() {
    try {
        const select = document.getElementById('desk-cam-device-select');
        if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;

        const devices = await navigator.mediaDevices.enumerateDevices();
        availableVideoDevices = devices.filter(d => d.kind === 'videoinput');

        console.log("[DESK CAM] Enumerated video devices:", availableVideoDevices);

        if (select) {
            select.innerHTML = '';
            availableVideoDevices.forEach((dev, idx) => {
                const opt = document.createElement('option');
                opt.value = dev.deviceId;
                opt.innerText = dev.label ? `${idx + 1}: ${dev.label}` : `Camera ${idx + 1}`;
                select.appendChild(opt);
            });
        }

        // Smart Camera Selection:
        // Priority 1: Match 'nexigo', 'hd webcam', 'usb video', 'overhead', 'external'
        let preferredIndex = -1;
        preferredIndex = availableVideoDevices.findIndex(d => {
            const l = (d.label || "").toLowerCase();
            return l.includes('nexigo') || l.includes('hd webcam') || l.includes('usb camera') || l.includes('overhead');
        });

        // Priority 2: If we have multiple cameras and device 0 looks like a built-in laptop cam, prefer device 1
        if (preferredIndex === -1 && availableVideoDevices.length >= 2) {
            const dev0 = (availableVideoDevices[0].label || "").toLowerCase();
            if (dev0.includes('integrated') || dev0.includes('internal') || dev0.includes('pc camera') || dev0.includes('facetime')) {
                preferredIndex = 1;
            }
        }

        // If a preferred camera was identified and isn't currently active, switch to it
        if (preferredIndex !== -1 && preferredIndex !== activeVideoDeviceIndex) {
            activeVideoDeviceIndex = preferredIndex;
            if (select) select.selectedIndex = preferredIndex;
            console.log("[DESK CAM] Switching to preferred overhead camera:", availableVideoDevices[preferredIndex].label);
            await startDeskCamStream(availableVideoDevices[preferredIndex].deviceId);
        } else if (select && availableVideoDevices.length > 0) {
            select.selectedIndex = activeVideoDeviceIndex;
        }
    } catch (e) {
        console.warn("[DESK CAM] Error in populateCameraDevices:", e);
    }
}

async function startDeskCamStream(deviceId) {
    const statusPill = document.getElementById('cam-stream-status');
    const warningEl = document.getElementById('cam-black-warning');
    if (statusPill) statusPill.innerText = "CONNECTING TO CAMERA STREAM...";
    if (warningEl) warningEl.style.display = "none";

    if (deskCamStream) {
        try {
            deskCamStream.getTracks().forEach(t => t.stop());
        } catch(e) {}
        deskCamStream = null;
    }

    // Multi-tier constraints fallback to guarantee connection across any driver
    const constraintsList = [
        // Level 1: Preferred 1080p
        {
            video: deviceId 
                ? { deviceId: { ideal: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
                : { width: { ideal: 1920 }, height: { ideal: 1080 } },
            audio: false
        },
        // Level 2: 720p fallback
        {
            video: deviceId 
                ? { deviceId: { ideal: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
                : { width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false
        },
        // Level 3: Basic video capture
        {
            video: deviceId ? { deviceId: { ideal: deviceId } } : true,
            audio: false
        }
    ];

    let stream = null;
    let lastErr = null;

    for (const c of constraintsList) {
        try {
            console.log("[DESK CAM] Requesting getUserMedia:", c);
            stream = await navigator.mediaDevices.getUserMedia(c);
            if (stream) break;
        } catch(err) {
            console.warn("[DESK CAM] Constraint attempt failed:", err);
            lastErr = err;
        }
    }

    if (!stream) {
        console.error("[DESK CAM] All getUserMedia attempts failed:", lastErr);
        if (statusPill) statusPill.innerText = "CAMERA ACCESS FAILED // CHECK WINDOWS PERMISSIONS";
        showNotification("CAMERA FAILED TO START");
        return;
    }

    deskCamStream = stream;
    if (deskCamVideo) {
        deskCamVideo.srcObject = deskCamStream;
        deskCamVideo.setAttribute('playsinline', '');
        deskCamVideo.setAttribute('autoplay', '');
        deskCamVideo.muted = true;

        const onFrameReady = () => {
            console.log(`[DESK CAM] Frame ready: ${deskCamVideo.videoWidth}x${deskCamVideo.videoHeight}`);
            startLiveRenderLoop();
            resizeCalibrationCanvas();
            drawCalibrationOverlay();
        };

        deskCamVideo.onloadedmetadata = onFrameReady;
        deskCamVideo.oncanplay = onFrameReady;
        deskCamVideo.onplaying = onFrameReady;

        try {
            await deskCamVideo.play();
        } catch(playErr) {
            console.warn("[DESK CAM] video.play() error:", playErr);
        }

        // Safety poll to ensure canvas matches the rendered stream
        setTimeout(() => {
            if (deskCamVideo && deskCamVideo.videoWidth > 0) {
                onFrameReady();
            }
        }, 300);
    }
}

function startLiveRenderLoop() {
    if (liveRenderAnimId) {
        cancelAnimationFrame(liveRenderAnimId);
        liveRenderAnimId = null;
    }

    deskCamDisplayCanvas = document.getElementById('desk-cam-display-canvas');
    if (!deskCamDisplayCanvas || !deskCamVideo) return;
    deskCamDisplayCtx = deskCamDisplayCanvas.getContext('2d');

    const warningEl = document.getElementById('cam-black-warning');
    const statusPill = document.getElementById('cam-stream-status');

    function renderLoop(timestamp) {
        if (deskCamVideo && deskCamVideo.readyState >= 2 && deskCamVideo.videoWidth > 0) {
            const vW = deskCamVideo.videoWidth;
            const vH = deskCamVideo.videoHeight;

            const isSwapped = (deskCamRotation === 90 || deskCamRotation === 270);
            const targetW = isSwapped ? vH : vW;
            const targetH = isSwapped ? vW : vH;

            if (deskCamDisplayCanvas.width !== targetW || deskCamDisplayCanvas.height !== targetH) {
                deskCamDisplayCanvas.width = targetW;
                deskCamDisplayCanvas.height = targetH;
                resizeCalibrationCanvas();
            }

            // Digital Zoom & Pan Viewport Crop
            const cropW = vW / liveCamZoom;
            const cropH = vH / liveCamZoom;
            const maxOffsetX = vW - cropW;
            const maxOffsetY = vH - cropH;
            const srcX = Math.max(0, Math.min(maxOffsetX, maxOffsetX * liveCamPanX));
            const srcY = Math.max(0, Math.min(maxOffsetY, maxOffsetY * liveCamPanY));

            deskCamDisplayCtx.save();
            deskCamDisplayCtx.translate(targetW / 2, targetH / 2);
            deskCamDisplayCtx.rotate((deskCamRotation * Math.PI) / 180);
            if (isDeskCamMirrored) {
                deskCamDisplayCtx.scale(-1, 1);
            }
            deskCamDisplayCtx.drawImage(deskCamVideo, srcX, srcY, cropW, cropH, -vW / 2, -vH / 2, vW, vH);
            deskCamDisplayCtx.restore();

            // Periodically check for pure black frame (e.g. lens shutter closed or wrong cam)
            if (timestamp - lastBlackFrameCheckTime > 800) {
                lastBlackFrameCheckTime = timestamp;
                checkBlackFrameAndAlert(deskCamDisplayCtx, deskCamDisplayCanvas.width, deskCamDisplayCanvas.height, warningEl, statusPill);
            }
        }

        const camStage = document.getElementById('stage-camera') || document.getElementById('stage-cam');
        if (camStage && camStage.classList.contains('active')) {
            liveRenderAnimId = requestAnimationFrame(renderLoop);
        }
    }

    liveRenderAnimId = requestAnimationFrame(renderLoop);
}

function checkBlackFrameAndAlert(ctx, width, height, warningEl, statusPill) {
    if (!ctx || width < 20 || height < 20) return;
    try {
        const sampleW = 20;
        const sampleH = 20;
        const startX = Math.floor((width - sampleW) / 2);
        const startY = Math.floor((height - sampleH) / 2);
        const imgData = ctx.getImageData(startX, startY, sampleW, sampleH);
        const d = imgData.data;

        let totalBrightness = 0;
        const count = d.length / 4;
        for (let i = 0; i < d.length; i += 4) {
            totalBrightness += (d[i] + d[i+1] + d[i+2]) / 3;
        }
        const avgBrightness = totalBrightness / count;

        const devName = availableVideoDevices[activeVideoDeviceIndex] 
            ? (availableVideoDevices[activeVideoDeviceIndex].label || `CAMERA ${activeVideoDeviceIndex + 1}`) 
            : "DESK CAM";

        if (avgBrightness < 6.0) {
            // Dark / black frame detected
            if (warningEl) warningEl.style.display = "block";
            if (statusPill) {
                statusPill.innerText = `⚠️ BLANK FRAME (${width}x${height}) // ${devName.toUpperCase()}`;
                statusPill.style.borderColor = "#FF9900";
                statusPill.style.color = "#FFB300";
            }
        } else {
            // Optical light verified
            if (warningEl) warningEl.style.display = "none";
            if (statusPill) {
                statusPill.innerText = `LIVE // ${devName.toUpperCase()} // ${width}x${height} // 1" GRID READY`;
                statusPill.style.borderColor = "var(--accent-green)";
                statusPill.style.color = "var(--accent-green)";
            }
        }
    } catch (e) {
        console.warn("[DESK CAM] Black frame sample error:", e);
    }
}

async function cycleNextCamera() {
    if (!availableVideoDevices || availableVideoDevices.length === 0) {
        showNotification("NO CAMERAS DETECTED");
        return;
    }
    activeVideoDeviceIndex = (activeVideoDeviceIndex + 1) % availableVideoDevices.length;
    const nextDev = availableVideoDevices[activeVideoDeviceIndex];
    console.log(`[DESK CAM] Switching to camera [${activeVideoDeviceIndex + 1}/${availableVideoDevices.length}]:`, nextDev.label);

    const select = document.getElementById('desk-cam-device-select');
    if (select) select.value = nextDev.deviceId;

    showNotification(`CAM [${activeVideoDeviceIndex + 1}/${availableVideoDevices.length}]: ${nextDev.label || `CAM ${activeVideoDeviceIndex + 1}`}`);
    await startDeskCamStream(nextDev.deviceId);
}

function switchDeskCamera(deviceId) {
    if (availableVideoDevices && availableVideoDevices.length > 0) {
        const idx = availableVideoDevices.findIndex(d => d.deviceId === deviceId);
        if (idx !== -1) activeVideoDeviceIndex = idx;
    }
    startDeskCamStream(deviceId);
}

function resizeCalibrationCanvas() {
    if (!deskCamCalibCanvas) return;
    const displayCanvas = document.getElementById('desk-cam-display-canvas');
    const container = document.getElementById('cam-feed-container');

    if (displayCanvas && container) {
        const dRect = displayCanvas.getBoundingClientRect();
        const cRect = container.getBoundingClientRect();
        if (dRect.width > 20 && dRect.height > 20) {
            deskCamCalibCanvas.width = dRect.width;
            deskCamCalibCanvas.height = dRect.height;
            deskCamCalibCanvas.style.width = `${dRect.width}px`;
            deskCamCalibCanvas.style.height = `${dRect.height}px`;
            deskCamCalibCanvas.style.top = `${dRect.top - cRect.top}px`;
            deskCamCalibCanvas.style.left = `${dRect.left - cRect.left}px`;
            deskCamCalibCanvas.style.transform = 'none';
            drawCalibrationOverlay();
            return;
        }
    }

    const cRect = container ? container.getBoundingClientRect() : null;
    const w = cRect && cRect.width > 50 ? cRect.width : 640;
    const h = cRect && cRect.height > 50 ? cRect.height : 480;

    deskCamCalibCanvas.width = w;
    deskCamCalibCanvas.height = h;
    deskCamCalibCanvas.style.width = `${w}px`;
    deskCamCalibCanvas.style.height = `${h}px`;
    deskCamCalibCanvas.style.transform = 'translate(-50%, -50%)';
    deskCamCalibCanvas.style.top = '50%';
    deskCamCalibCanvas.style.left = '50%';

    drawCalibrationOverlay();
}

function toggleCameraCalibration() {
    isCalibratingCam = !isCalibratingCam;
    const btn = document.getElementById('btn-cam-calib-toggle');
    if (btn) btn.innerText = isCalibratingCam ? "📐 HIDE GRID" : "📐 CALIBRATE GRID";
    resizeCalibrationCanvas();
    drawCalibrationOverlay();
}

function resetCalibrationPoints() {
    calibCorners = [
        { x: 0.18, y: 0.20 },
        { x: 0.82, y: 0.20 },
        { x: 0.88, y: 0.82 },
        { x: 0.12, y: 0.82 }
    ];
    localStorage.removeItem('bude_cam_calib_pts');
    drawCalibrationOverlay();
    showNotification("CALIBRATION CORNERS RESET");
}

function drawCalibrationOverlay() {
    if (!deskCamCalibCtx || !deskCamCalibCanvas) return;
    const W = deskCamCalibCanvas.width;
    const H = deskCamCalibCanvas.height;

    deskCamCalibCtx.clearRect(0, 0, W, H);
    if (!isCalibratingCam) return;

    const pts = calibCorners.map(p => ({ x: p.x * W, y: p.y * H }));

    // Compute projective homography from unit square [0,1]^2 to screen quad
    const unitSquare = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    const H_grid = findHomography(unitSquare, pts);

    const targetW_in = getCalibTargetWidth();
    const targetH_in = getCalibTargetHeight();

    // Draw boundary quad
    deskCamCalibCtx.save();
    if (calibTarget.isPaper) {
        deskCamCalibCtx.strokeStyle = "#00FF88"; // Crisp neon green for paper sheet
        deskCamCalibCtx.lineWidth = 2.5;
        deskCamCalibCtx.fillStyle = "rgba(0, 255, 136, 0.08)";
    } else {
        deskCamCalibCtx.strokeStyle = "#00F0FF"; // Cyan for cutting mat
        deskCamCalibCtx.lineWidth = 2.5;
        deskCamCalibCtx.fillStyle = "rgba(0, 240, 255, 0.06)";
    }

    deskCamCalibCtx.beginPath();
    deskCamCalibCtx.moveTo(pts[0].x, pts[0].y);
    deskCamCalibCtx.lineTo(pts[1].x, pts[1].y);
    deskCamCalibCtx.lineTo(pts[2].x, pts[2].y);
    deskCamCalibCtx.lineTo(pts[3].x, pts[3].y);
    deskCamCalibCtx.closePath();
    deskCamCalibCtx.stroke();
    deskCamCalibCtx.fill();

    // Draw perspective-projected grid subdivisions (accounts for multi-axis tilt)
    if (H_grid) {
        deskCamCalibCtx.strokeStyle = calibTarget.isPaper ? "rgba(0, 255, 136, 0.3)" : "rgba(0, 240, 255, 0.35)";
        deskCamCalibCtx.lineWidth = 1.2;

        const numSubX = Math.max(2, Math.round(targetW_in));
        const numSubY = Math.max(2, Math.round(targetH_in));

        // Horizontal perspective grid lines (divided along height)
        for (let i = 1; i < numSubY; i++) {
            const t = i / numSubY;
            deskCamCalibCtx.beginPath();
            for (let s = 0; s <= 10; s++) {
                const pt = projectPoint(H_grid, { x: s / 10, y: t });
                if (s === 0) deskCamCalibCtx.moveTo(pt.x, pt.y);
                else deskCamCalibCtx.lineTo(pt.x, pt.y);
            }
            deskCamCalibCtx.stroke();
        }

        // Vertical perspective grid lines (divided along width)
        for (let i = 1; i < numSubX; i++) {
            const t = i / numSubX;
            deskCamCalibCtx.beginPath();
            for (let s = 0; s <= 10; s++) {
                const pt = projectPoint(H_grid, { x: t, y: s / 10 });
                if (s === 0) deskCamCalibCtx.moveTo(pt.x, pt.y);
                else deskCamCalibCtx.lineTo(pt.x, pt.y);
            }
            deskCamCalibCtx.stroke();
        }
    }

    // Draw corner pins with physical grid labels
    const cornerLabels = [
        "TL (0, 0)",
        `TR (${targetW_in.toFixed(1)}", 0)`,
        `BR (${targetW_in.toFixed(1)}", ${targetH_in.toFixed(1)}")`,
        `BL (0, ${targetH_in.toFixed(1)}")`
    ];

    pts.forEach((p, idx) => {
        deskCamCalibCtx.fillStyle = activeCalibDragIndex === idx ? "#FFF" : (calibTarget.isPaper ? "#00FF88" : "#00F0FF");
        deskCamCalibCtx.beginPath();
        deskCamCalibCtx.arc(p.x, p.y, 9, 0, Math.PI * 2);
        deskCamCalibCtx.fill();
        deskCamCalibCtx.strokeStyle = "#040916";
        deskCamCalibCtx.lineWidth = 2.5;
        deskCamCalibCtx.stroke();

        // Label with background pill for high contrast over physical grid
        deskCamCalibCtx.font = "bold 11px Rajdhani, monospace";
        const txt = cornerLabels[idx];
        const tw = deskCamCalibCtx.measureText(txt).width;
        deskCamCalibCtx.fillStyle = "rgba(4, 9, 22, 0.85)";
        deskCamCalibCtx.fillRect(p.x + 10, p.y - 12, tw + 8, 16);
        deskCamCalibCtx.fillStyle = calibTarget.isPaper ? "#00FF88" : "#00F0FF";
        deskCamCalibCtx.fillText(txt, p.x + 14, p.y);
    });

    // Target badge in center of quad
    if (H_grid) {
        const centerPt = projectPoint(H_grid, { x: 0.5, y: 0.5 });
        const badgeTxt = calibTarget.isPaper 
            ? `📄 ${calibTarget.name.toUpperCase()} [${calibTarget.orientation.toUpperCase()}]`
            : `📐 MAT GRID ${targetW_in}" × ${targetH_in}"`;
        deskCamCalibCtx.font = "bold 12px Rajdhani, monospace";
        const bw = deskCamCalibCtx.measureText(badgeTxt).width;
        deskCamCalibCtx.fillStyle = "rgba(4, 9, 22, 0.8)";
        deskCamCalibCtx.fillRect(centerPt.x - bw / 2 - 8, centerPt.y - 12, bw + 16, 22);
        deskCamCalibCtx.strokeStyle = calibTarget.isPaper ? "rgba(0, 255, 136, 0.7)" : "rgba(0, 240, 255, 0.7)";
        deskCamCalibCtx.lineWidth = 1;
        deskCamCalibCtx.strokeRect(centerPt.x - bw / 2 - 8, centerPt.y - 12, bw + 16, 22);
        deskCamCalibCtx.fillStyle = calibTarget.isPaper ? "#00FF88" : "#00F0FF";
        deskCamCalibCtx.fillText(badgeTxt, centerPt.x - bw / 2, centerPt.y + 4);
    }

    deskCamCalibCtx.restore();
}

function setupCalibrationInteraction() {
    if (!deskCamCalibCanvas) return;

    function getCanvasPos(e) {
        const rect = deskCamCalibCanvas.getBoundingClientRect();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        return {
            x: clientX - rect.left,
            y: clientY - rect.top,
            normX: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
            normY: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height))
        };
    }

    function onPointerDown(e) {
        if (!isCalibratingCam) return;
        const pos = getCanvasPos(e);
        const W = deskCamCalibCanvas.width;
        const H = deskCamCalibCanvas.height;

        let closestIdx = -1;
        let minDist = 30;
        calibCorners.forEach((p, idx) => {
            const dist = Math.hypot(p.x * W - pos.x, p.y * H - pos.y);
            if (dist < minDist) {
                minDist = dist;
                closestIdx = idx;
            }
        });

        if (closestIdx !== -1) {
            activeCalibDragIndex = closestIdx;
            e.preventDefault();
        }
    }

    function onPointerMove(e) {
        if (activeCalibDragIndex === -1) return;
        const pos = getCanvasPos(e);
        calibCorners[activeCalibDragIndex] = { x: pos.normX, y: pos.normY };
        drawCalibrationOverlay();
        e.preventDefault();
    }

    function onPointerUp() {
        if (activeCalibDragIndex !== -1) {
            activeCalibDragIndex = -1;
            drawCalibrationOverlay();
            localStorage.setItem('bude_cam_calib_pts', JSON.stringify(calibCorners));
        }
    }

    deskCamCalibCanvas.addEventListener('mousedown', onPointerDown);
    window.addEventListener('mousemove', onPointerMove);
    window.addEventListener('mouseup', onPointerUp);

    deskCamCalibCanvas.addEventListener('touchstart', onPointerDown, { passive: false });
    window.addEventListener('touchmove', onPointerMove, { passive: false });
    window.addEventListener('touchend', onPointerUp);
}

// ==========================================================================
// COMPUTER VISION HELPERS: OTSU THRESHOLDING & CONNECTED COMPONENTS
// ==========================================================================

// Otsu's Global Bimodal Thresholding
function otsuThreshold(data, count) {
    const hist = new Int32Array(256);
    for (let i = 0; i < count; i += 4) {
        const lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) | 0;
        hist[lum]++;
    }
    const total = count / 4;
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += i * hist[i];

    let sumB = 0, wB = 0, maxVar = 0, threshold = 140;
    for (let t = 0; t < 256; t++) {
        wB += hist[t];
        if (wB === 0) continue;
        const wF = total - wB;
        if (wF === 0) break;
        sumB += t * hist[t];
        const mB = sumB / wB;
        const mF = (sum - sumB) / wF;
        const betweenVar = wB * wF * (mB - mF) * (mB - mF);
        if (betweenVar > maxVar) {
            maxVar = betweenVar;
            threshold = t;
        }
    }
    return threshold;
}

// Connected Component Isolation: Keeps ONLY the single largest connected blob
function isolateLargestConnectedComponent(rawMask, W, H) {
    const visited = new Uint8Array(W * H);
    let maxComponent = [];
    let maxArea = 0;

    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const idx = y * W + x;
            if (rawMask[idx] === 1 && visited[idx] === 0) {
                const queue = [idx];
                visited[idx] = 1;
                const component = [idx];
                let head = 0;

                while (head < queue.length) {
                    const cIdx = queue[head++];
                    const cx = cIdx % W;
                    const cy = Math.floor(cIdx / W);

                    const neighbors = [
                        cx > 0 ? cIdx - 1 : -1,
                        cx < W - 1 ? cIdx + 1 : -1,
                        cy > 0 ? cIdx - W : -1,
                        cy < H - 1 ? cIdx + W : -1
                    ];

                    for (let n of neighbors) {
                        if (n !== -1 && rawMask[n] === 1 && visited[n] === 0) {
                            visited[n] = 1;
                            queue.push(n);
                            component.push(n);
                        }
                    }
                }

                if (component.length > maxArea) {
                    maxArea = component.length;
                    maxComponent = component;
                }
            }
        }
    }

    const cleanMask = new Uint8Array(W * H);
    for (let i = 0; i < maxComponent.length; i++) {
        cleanMask[maxComponent[i]] = 1;
    }
    return { cleanMask, area: maxArea };
}

// Moore-Neighbor Clockwise Contour Boundary Walk
function traceMooreNeighborBoundary(mask, W, H) {
    let startX = -1, startY = -1;
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            if (mask[y * W + x] === 1) {
                startX = x;
                startY = y;
                break;
            }
        }
        if (startX !== -1) break;
    }

    if (startX === -1) return [];

    // 8-connected neighborhood offsets (clockwise from West):
    const dx = [-1, -1,  0,  1, 1, 1, 0, -1];
    const dy = [ 0, -1, -1, -1, 0, 1, 1,  1];

    const boundary = [];
    let currX = startX;
    let currY = startY;
    boundary.push([currX, currY]);

    let bDir = 0; // West
    let maxSteps = W * H;
    let steps = 0;

    while (steps < maxSteps) {
        steps++;
        let foundNext = false;
        let searchDir = (bDir + 5) % 8;

        for (let i = 0; i < 8; i++) {
            const dir = (searchDir + i) % 8;
            const nx = currX + dx[dir];
            const ny = currY + dy[dir];

            if (nx >= 0 && nx < W && ny >= 0 && ny < H && mask[ny * W + nx] === 1) {
                currX = nx;
                currY = ny;
                bDir = dir;
                boundary.push([currX, currY]);
                foundNext = true;
                break;
            }
        }

        if (!foundNext) break;
        if (currX === startX && currY === startY && boundary.length > 4) {
            break;
        }
    }

    return boundary;
}

// ==========================================================================
// AUTOMATIC WHITE PAPER DETECTION & HOMOGRAPHY RECTIFICATION
// Uses Otsu's bimodal thresholding & largest connected blob isolation
// ==========================================================================
function autoDetectPaperSheet(quiet = false) {
    const sourceEl = (deskCamDisplayCanvas && deskCamDisplayCanvas.width > 0) ? deskCamDisplayCanvas : deskCamVideo;
    if (!sourceEl) {
        if (!quiet) showNotification("CAMERA NOT READY FOR PAPER DETECTION");
        return false;
    }
    const srcW = sourceEl.videoWidth || sourceEl.width || 0;
    const srcH = sourceEl.videoHeight || sourceEl.height || 0;
    if (srcW === 0 || srcH === 0) {
        if (!quiet) showNotification("CAMERA FEED NOT READY");
        return false;
    }

    const sampleW = 320;
    const sampleH = Math.round(320 * (srcH / srcW)) || 240;
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = sampleW;
    sampleCanvas.height = sampleH;
    const sampleCtx = sampleCanvas.getContext('2d');
    sampleCtx.drawImage(sourceEl, 0, 0, sampleW, sampleH);

    const imgData = sampleCtx.getImageData(0, 0, sampleW, sampleH);
    const data = imgData.data;

    // Use Otsu's thresholding to find optimal divider between paper and desk
    const otsuT = otsuThreshold(data, data.length);
    const paperMask = new Uint8Array(sampleW * sampleH);
    const marginX = Math.round(sampleW * 0.015);
    const marginY = Math.round(sampleH * 0.015);

    for (let y = marginY; y < sampleH - marginY; y++) {
        for (let x = marginX; x < sampleW - marginX; x++) {
            const idx = (y * sampleW + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];

            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const maxC = Math.max(r, g, b);
            const minC = Math.min(r, g, b);
            const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

            if (lum >= otsuT && sat < 0.28) {
                paperMask[y * sampleW + x] = 1;
            }
        }
    }

    // Isolate the single largest connected bright blob (the paper sheet)
    const { cleanMask: paperBlob, area: paperArea } = isolateLargestConnectedComponent(paperMask, sampleW, sampleH);

    if (paperArea < (sampleW * sampleH * 0.04)) {
        if (!quiet) showNotification("COULD NOT FIND WHITE PAPER (CHECK LIGHTING OR USE DARK MAT)");
        return false;
    }

    // Centroid of the paper blob
    let sumX = 0, sumY = 0;
    for (let y = 0; y < sampleH; y++) {
        for (let x = 0; x < sampleW; x++) {
            if (paperBlob[y * sampleW + x] === 1) {
                sumX += x;
                sumY += y;
            }
        }
    }
    const cx = sumX / paperArea;
    const cy = sumY / paperArea;

    // Find the 4 corners as farthest points in each quadrant
    const qTL = [], qTR = [], qBR = [], qBL = [];
    for (let y = 0; y < sampleH; y++) {
        for (let x = 0; x < sampleW; x++) {
            if (paperBlob[y * sampleW + x] === 1) {
                const distSq = (x - cx) * (x - cx) + (y - cy) * (y - cy);
                const p = { x, y };
                if (x < cx && y < cy) qTL.push({ p, distSq });
                else if (x >= cx && y < cy) qTR.push({ p, distSq });
                else if (x >= cx && y >= cy) qBR.push({ p, distSq });
                else if (x < cx && y >= cy) qBL.push({ p, distSq });
            }
        }
    }

    function getRobustExtreme(arr) {
        if (arr.length === 0) return null;
        arr.sort((a, b) => b.distSq - a.distSq);
        const idx = Math.min(arr.length - 1, Math.floor(arr.length * 0.02));
        return arr[idx].p;
    }

    const tlPt = getRobustExtreme(qTL);
    const trPt = getRobustExtreme(qTR);
    const brPt = getRobustExtreme(qBR);
    const blPt = getRobustExtreme(qBL);

    if (!tlPt || !trPt || !brPt || !blPt) {
        if (!quiet) showNotification("FAILED TO ISOLATE 4 PAPER CORNERS");
        return false;
    }

    const normTL = { x: Math.max(0.01, Math.min(0.99, tlPt.x / sampleW)), y: Math.max(0.01, Math.min(0.99, tlPt.y / sampleH)) };
    const normTR = { x: Math.max(0.01, Math.min(0.99, trPt.x / sampleW)), y: Math.max(0.01, Math.min(0.99, trPt.y / sampleH)) };
    const normBR = { x: Math.max(0.01, Math.min(0.99, brPt.x / sampleW)), y: Math.max(0.01, Math.min(0.99, brPt.y / sampleH)) };
    const normBL = { x: Math.max(0.01, Math.min(0.99, blPt.x / sampleW)), y: Math.max(0.01, Math.min(0.99, blPt.y / sampleH)) };

    // Auto-detect portrait vs landscape in REAL CAMERA PIXEL SPACE
    const topWidth = Math.hypot((normTR.x - normTL.x) * srcW, (normTR.y - normTL.y) * srcH);
    const bottomWidth = Math.hypot((normBR.x - normBL.x) * srcW, (normBR.y - normBL.y) * srcH);
    const leftHeight = Math.hypot((normBL.x - normTL.x) * srcW, (normBL.y - normTL.y) * srcH);
    const rightHeight = Math.hypot((normBR.x - normTR.x) * srcW, (normBR.y - normTR.y) * srcH);

    const avgWidth = (topWidth + bottomWidth) / 2;
    const avgHeight = (leftHeight + rightHeight) / 2;

    if (calibTarget.isPaper) {
        calibTarget.orientation = (avgWidth > avgHeight * 1.05) ? 'landscape' : 'portrait';
    }

    calibCorners = [normTL, normTR, normBR, normBL];
    try {
        localStorage.setItem('bude_cam_calib_pts', JSON.stringify(calibCorners));
    } catch(e) {}

    drawCalibrationOverlay();
    if (!quiet) {
        showNotification(`✓ AUTO-LOCKED ONTO WHITE PAPER (${calibTarget.orientation.toUpperCase()})`);
    }
    return true;
}

function autoDetectAndSnap() {
    showNotification("✨ SCANNING FOR WHITE PAPER TARGET...");
    const found = autoDetectPaperSheet(true);
    if (!found) {
        showNotification("AUTO-DETECT: Using current corner pins (paper not clearly distinguished)");
    } else {
        showNotification(`✓ PAPER LOCATED! WARPING TO 1:1 SCALE (${getCalibTargetWidth().toFixed(1)}" × ${getCalibTargetHeight().toFixed(1)}")...`);
    }
    setTimeout(() => {
        snapAndRectifyDeskCam();
    }, 150);
}

// Gaussian Elimination Solver for 8x8 Linear System
function solveGaussian(A, b) {
    const n = A.length;
    const M = [];
    for (let i = 0; i < n; i++) M.push([...A[i], b[i]]);
    for (let i = 0; i < n; i++) {
        let maxRow = i;
        for (let k = i + 1; k < n; k++) {
            if (Math.abs(M[k][i]) > Math.abs(M[maxRow][i])) maxRow = k;
        }
        const tmp = M[i]; M[i] = M[maxRow]; M[maxRow] = tmp;
        const pivot = M[i][i];
        if (Math.abs(pivot) < 1e-12) return null;
        for (let j = i; j <= n; j++) M[i][j] /= pivot;
        for (let k = 0; k < n; k++) {
            if (k === i) continue;
            const factor = M[k][i];
            for (let j = i; j <= n; j++) M[k][j] -= factor * M[i][j];
        }
    }
    const x = [];
    for (let i = 0; i < n; i++) x.push(M[i][n]);
    return x;
}

// Computes 3x3 Homography Matrix H such that dst ~ H * src
function findHomography(src, dst) {
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
        const sx = src[i].x, sy = src[i].y;
        const dx = dst[i].x, dy = dst[i].y;
        A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
        b.push(dx);
        A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
        b.push(dy);
    }
    const h = solveGaussian(A, b);
    if (!h) return null;
    return [
        [h[0], h[1], h[2]],
        [h[3], h[4], h[5]],
        [h[6], h[7], 1.0]
    ];
}

// Perspective Project Point through 3x3 Homography Matrix
function projectPoint(H, p) {
    const x = H[0][0] * p.x + H[0][1] * p.y + H[0][2];
    const y = H[1][0] * p.x + H[1][1] * p.y + H[1][2];
    const w = H[2][0] * p.x + H[2][1] * p.y + H[2][2];
    return { x: x / w, y: y / w };
}

// Pure 4-Point Homography Perspective Bilinear Unwarper
function warpPerspectiveHomography(srcCanvas, dstCanvas, srcQuad, outW, outH) {
    const srcCtx = srcCanvas.getContext('2d');
    const dstCtx = dstCanvas.getContext('2d');

    const srcW = srcCanvas.width;
    const srcH = srcCanvas.height;

    const srcImgData = srcCtx.getImageData(0, 0, srcW, srcH);
    const srcPixels = srcImgData.data;

    const dstImgData = dstCtx.createImageData(outW, outH);
    const dstPixels = dstImgData.data;

    const dstSquare = [
        { x: 0, y: 0 },
        { x: outW, y: 0 },
        { x: outW, y: outH },
        { x: 0, y: outH }
    ];

    // H_inv maps destination pixel (x, y) -> source image coordinate (u, v)
    const H_inv = findHomography(dstSquare, srcQuad);
    if (!H_inv) {
        console.error("[HOMOGRAPHY] Failed to compute inverse perspective matrix");
        return;
    }

    const m00 = H_inv[0][0], m01 = H_inv[0][1], m02 = H_inv[0][2];
    const m10 = H_inv[1][0], m11 = H_inv[1][1], m12 = H_inv[1][2];
    const m20 = H_inv[2][0], m21 = H_inv[2][1], m22 = H_inv[2][2];

    let dstIdx = 0;
    for (let y = 0; y < outH; y++) {
        for (let x = 0; x < outW; x++) {
            const w = m20 * x + m21 * y + m22;
            const invW = 1.0 / w;
            const u = (m00 * x + m01 * y + m02) * invW;
            const v = (m10 * x + m11 * y + m12) * invW;

            if (u >= 0 && u < srcW - 1 && v >= 0 && v < srcH - 1) {
                const u0 = u | 0, v0 = v | 0;
                const u1 = u0 + 1, v1 = v0 + 1;
                const fu = u - u0, fv = v - v0;
                const w00 = (1 - fu) * (1 - fv);
                const w10 = fu * (1 - fv);
                const w01 = (1 - fu) * fv;
                const w11 = fu * fv;

                const i00 = (v0 * srcW + u0) << 2;
                const i10 = (v0 * srcW + u1) << 2;
                const i01 = (v1 * srcW + u0) << 2;
                const i11 = (v1 * srcW + u1) << 2;

                dstPixels[dstIdx]     = (w00 * srcPixels[i00]     + w10 * srcPixels[i10]     + w01 * srcPixels[i01]     + w11 * srcPixels[i11]) | 0;
                dstPixels[dstIdx + 1] = (w00 * srcPixels[i00 + 1] + w10 * srcPixels[i10 + 1] + w01 * srcPixels[i01 + 1] + w11 * srcPixels[i11 + 1]) | 0;
                dstPixels[dstIdx + 2] = (w00 * srcPixels[i00 + 2] + w10 * srcPixels[i10 + 2] + w01 * srcPixels[i01 + 2] + w11 * srcPixels[i11 + 2]) | 0;
                dstPixels[dstIdx + 3] = 255;
            } else {
                dstPixels[dstIdx + 3] = 0;
            }
            dstIdx += 4;
        }
    }

    dstCtx.putImageData(dstImgData, 0, 0);
}

// 4-Point Homography Perspective Warp
function snapAndRectifyDeskCam() {
    const sourceEl = (deskCamDisplayCanvas && deskCamDisplayCanvas.width > 0) ? deskCamDisplayCanvas : deskCamVideo;
    const srcW = sourceEl ? (sourceEl.videoWidth || sourceEl.width || 0) : 0;
    const srcH = sourceEl ? (sourceEl.videoHeight || sourceEl.height || 0) : 0;

    if (!sourceEl || srcW === 0 || srcH === 0) {
        showNotification("CAMERA NOT READY");
        return;
    }

    // Offscreen raw snapshot canvas (captures current live view with digital zoom)
    const rawCanvas = document.createElement('canvas');
    rawCanvas.width = srcW;
    rawCanvas.height = srcH;
    const rawCtx = rawCanvas.getContext('2d');
    rawCtx.drawImage(sourceEl, 0, 0, rawCanvas.width, rawCanvas.height);

    // Corner positions in source display canvas pixels
    const srcQuad = calibCorners.map(p => ({
        x: p.x * rawCanvas.width,
        y: p.y * rawCanvas.height
    }));

    // Auto-sync orientation from physical corner pins in camera pixel space
    if (calibTarget.isPaper) {
        const pTopW = Math.hypot(srcQuad[1].x - srcQuad[0].x, srcQuad[1].y - srcQuad[0].y);
        const pBotW = Math.hypot(srcQuad[2].x - srcQuad[3].x, srcQuad[2].y - srcQuad[3].y);
        const pLeftH = Math.hypot(srcQuad[3].x - srcQuad[0].x, srcQuad[3].y - srcQuad[0].y);
        const pRightH = Math.hypot(srcQuad[2].x - srcQuad[1].x, srcQuad[2].y - srcQuad[1].y);
        const pAvgW = (pTopW + pBotW) / 2;
        const pAvgH = (pLeftH + pRightH) / 2;

        if (pAvgW > pAvgH * 1.05) {
            calibTarget.orientation = 'landscape';
        } else if (pAvgH > pAvgW * 1.05) {
            calibTarget.orientation = 'portrait';
        }
    }

    const targetWInches = getCalibTargetWidth();
    const targetHInches = getCalibTargetHeight();
    const outW = Math.round(targetWInches * RECTIFIED_PPI);
    const outH = Math.round(targetHInches * RECTIFIED_PPI);

    showNotification(`RECTIFYING PERSPECTIVE HOMOGRAPHY (1:1 SCALE // ${targetWInches.toFixed(1)}" × ${targetHInches.toFixed(1)}" ${calibTarget.orientation.toUpperCase()})...`);

    // Target rectified canvas
    const rectCanvas = document.getElementById('cam-rectified-canvas');
    rectCanvas.width = outW;
    rectCanvas.height = outH;

    // Pure Homography Bilinear Backward Mapping
    warpPerspectiveHomography(rawCanvas, rectCanvas, srcQuad, outW, outH);

    // Draw subtle 1-inch reference grid lines & scale ruler
    const rectCtx = rectCanvas.getContext('2d');
    drawRectifiedGridOverlay(rectCtx, outW, outH, RECTIFIED_PPI);

    // Switch Views to Markup Container
    document.getElementById('cam-feed-container').style.display = 'none';
    document.getElementById('cam-markup-container').style.display = 'flex';
    document.getElementById('cam-live-controls').style.display = 'none';
    document.getElementById('cam-markup-controls').style.display = 'flex';

    // Show top-bar live feed / retake shortcut button
    const returnLiveHeaderBtn = document.getElementById('btn-cam-return-live');
    if (returnLiveHeaderBtn) returnLiveHeaderBtn.style.display = 'inline-flex';

    // Reset copy button state
    const copyHandoffBtn = document.getElementById('btn-copy-handoff');
    if (copyHandoffBtn) {
        copyHandoffBtn.classList.remove('btn-copied-state');
        copyHandoffBtn.innerHTML = '<span class="action-icon">📋</span><span>COPY FOR ANTIGRAVITY</span>';
        copyHandoffBtn.onclick = copyVisionHandoff;
    }

    // Initialize Markup & Sketch Canvases with matching resolution
    initMarkupCanvas(outW, outH);
    initCropBox(outW, outH);
    initSketchCanvas(outW, outH);

    // Save into active multi-view face & extract line-art contours
    saveMultiViewFaceFromCanvas(multiViewSession.activeFace, rectCanvas);
    extractLineArtSketchFromCanvas(rectCanvas);

    showNotification("LINE-ART SKETCH GENERATED // VERIFY & ANNOTATE OVER PHOTO");
}

function drawRectifiedGridOverlay(ctx, W, H, ppi) {
    ctx.save();
    ctx.strokeStyle = calibTarget.isPaper ? "rgba(0, 255, 136, 0.18)" : "rgba(0, 240, 255, 0.2)";
    ctx.lineWidth = 1;
    ctx.font = "12px Share Tech Mono, monospace";
    ctx.fillStyle = calibTarget.isPaper ? "rgba(0, 255, 136, 0.75)" : "rgba(0, 240, 255, 0.7)";

    for (let x = ppi; x < W; x += ppi) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
        ctx.fillText(`${x / ppi}"`, x + 4, 14);
    }
    for (let y = ppi; y < H; y += ppi) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
        ctx.fillText(`${y / ppi}"`, 4, y - 4);
    }

    // Sheet boundary border
    if (calibTarget.isPaper) {
        ctx.strokeStyle = "rgba(0, 255, 136, 0.5)";
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, W - 2, H - 2);
    }
    ctx.restore();
}

// Markup System
function initMarkupCanvas(W, H) {
    markupCanvas = document.getElementById('cam-markup-canvas');
    if (!markupCanvas) return;
    markupCanvas.width = W;
    markupCanvas.height = H;
    markupCtx = markupCanvas.getContext('2d');
    markupCtx.clearRect(0, 0, W, H);
}

function setupMarkupInteraction() {
    const canvas = document.getElementById('cam-markup-canvas');
    if (!canvas) return;

    function getCoords(e) {
        const rect = canvas.getBoundingClientRect();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        return {
            x: (clientX - rect.left) * scaleX,
            y: (clientY - rect.top) * scaleY
        };
    }

    function handleStroke(p) {
        markupCtx.save();
        markupCtx.strokeStyle = currentMarkupColor;
        markupCtx.lineCap = 'round';
        markupCtx.lineJoin = 'round';

        if (markupTool === 'highlight') {
            markupCtx.globalAlpha = 0.35;
            markupCtx.lineWidth = 22;
        } else {
            markupCtx.globalAlpha = 1.0;
            markupCtx.lineWidth = 4;
        }

        markupCtx.beginPath();
        markupCtx.moveTo(lastMarkupX, lastMarkupY);
        markupCtx.lineTo(p.x, p.y);
        markupCtx.stroke();
        markupCtx.restore();
    }

    canvas.addEventListener('mousedown', (e) => {
        if (isCropMode) return;
        const p = getCoords(e);
        if (markupTool === 'callout') {
            const note = prompt("Enter feature label or note for this location:", "CLIP NOTCH");
            if (note) {
                drawCalloutBadge(markupCtx, p.x, p.y, note);
                showNotification(`CALLOUT ADDED: "${note}"`);
            }
            return;
        }
        isDrawingMarkup = true;
        lastMarkupX = p.x;
        lastMarkupY = p.y;
    });

    window.addEventListener('mousemove', (e) => {
        if (!isDrawingMarkup || isCropMode) return;
        const p = getCoords(e);
        handleStroke(p);
        lastMarkupX = p.x;
        lastMarkupY = p.y;
    });

    window.addEventListener('mouseup', () => { isDrawingMarkup = false; });

    canvas.addEventListener('touchstart', (e) => {
        if (isCropMode) return;
        const p = getCoords(e);
        if (markupTool === 'callout') {
            const note = prompt("Enter feature label or note for this location:", "CLIP NOTCH");
            if (note) {
                drawCalloutBadge(markupCtx, p.x, p.y, note);
                showNotification(`CALLOUT ADDED: "${note}"`);
            }
            return;
        }
        isDrawingMarkup = true;
        lastMarkupX = p.x;
        lastMarkupY = p.y;
    }, { passive: false });

    window.addEventListener('touchmove', (e) => {
        if (!isDrawingMarkup || isCropMode) return;
        const p = getCoords(e);
        handleStroke(p);
        lastMarkupX = p.x;
        lastMarkupY = p.y;
    }, { passive: false });

    window.addEventListener('touchend', () => { isDrawingMarkup = false; });
}

function setMarkupTool(tool) {
    markupTool = tool;
    if (isCropMode && tool !== 'crop') toggleCropMode();
    document.querySelectorAll('#cam-markup-controls .cyber-mini-btn').forEach(b => b.classList.remove('active'));
    if (tool === 'pen') document.getElementById('btn-tool-pen')?.classList.add('active');
    else if (tool === 'highlight') document.getElementById('btn-tool-highlight')?.classList.add('active');
    else if (tool === 'callout') document.getElementById('btn-tool-callout')?.classList.add('active');
    showNotification(`TOOL: ${tool.toUpperCase()}`);
}

function setMarkupColor(color) {
    currentMarkupColor = color;
    document.querySelectorAll('.markup-color-picker .color-dot').forEach(d => d.classList.remove('active'));
    if (color === '#00F0FF') document.querySelector('.dot-cyan')?.classList.add('active');
    else if (color === '#00FF88') document.querySelector('.dot-green')?.classList.add('active');
    else if (color === '#FFB300') document.querySelector('.dot-yellow')?.classList.add('active');
    else if (color === '#FF2D55') document.querySelector('.dot-red')?.classList.add('active');
}

function clearMarkup() {
    if (markupCtx && markupCanvas) {
        markupCtx.clearRect(0, 0, markupCanvas.width, markupCanvas.height);
    }
    const rectCanvas = document.getElementById('cam-rectified-canvas');
    if (originalUncroppedCanvas && rectCanvas && (rectCanvas.width !== originalUncroppedCanvas.width || rectCanvas.height !== originalUncroppedCanvas.height)) {
        rectCanvas.width = originalUncroppedCanvas.width;
        rectCanvas.height = originalUncroppedCanvas.height;
        const rCtx = rectCanvas.getContext('2d');
        rCtx.drawImage(originalUncroppedCanvas, 0, 0);
        initMarkupCanvas(rectCanvas.width, rectCanvas.height);
        initCropBox(rectCanvas.width, rectCanvas.height);
        initSketchCanvas(rectCanvas.width, rectCanvas.height);
        extractLineArtSketchFromCanvas(rectCanvas);
        showNotification("MARKUP CLEARED // FULL 1:1 PAPER VIEW RESTORED");
        return;
    }
    renderSketchOverlay();
    showNotification("MARKUP CLEARED");
}

// Crop Box Tool
function initCropBox(W, H) {
    cropBox = {
        x: Math.round(W * 0.2),
        y: Math.round(H * 0.2),
        w: Math.round(W * 0.6),
        h: Math.round(H * 0.6)
    };
    updateCropBoxDOM();
}

function toggleCropMode() {
    isCropMode = !isCropMode;
    const cropEl = document.getElementById('cam-crop-box');
    const cropBtn = document.getElementById('btn-tool-crop');
    if (cropEl) cropEl.style.display = isCropMode ? 'block' : 'none';
    if (cropBtn) cropBtn.classList.toggle('active', isCropMode);
    if (isCropMode) {
        updateCropBoxDOM();
        showNotification("CROP MODE: DRAG CORNERS OR BOX TO ISOLATE OBJECT");
    }
}

function updateCropBoxDOM() {
    const cropEl = document.getElementById('cam-crop-box');
    const rectCanvas = document.getElementById('cam-rectified-canvas');
    if (!cropEl || !rectCanvas) return;

    const rW = rectCanvas.clientWidth;
    const rH = rectCanvas.clientHeight;
    const scaleX = rW / rectCanvas.width;
    const scaleY = rH / rectCanvas.height;

    cropEl.style.left = `${cropBox.x * scaleX}px`;
    cropEl.style.top = `${cropBox.y * scaleY}px`;
    cropEl.style.width = `${cropBox.w * scaleX}px`;
    cropEl.style.height = `${cropBox.h * scaleY}px`;

    const dimTag = document.getElementById('crop-dim-tag');
    if (dimTag) {
        const inW = (cropBox.w / RECTIFIED_PPI).toFixed(2);
        const inH = (cropBox.h / RECTIFIED_PPI).toFixed(2);
        dimTag.innerText = `${inW}" × ${inH}"`;
    }
}

function setupCropInteraction() {
    const cropEl = document.getElementById('cam-crop-box');
    if (!cropEl) return;

    cropEl.addEventListener('mousedown', (e) => {
        if (e.target.classList.contains('crop-handle')) {
            isResizingCrop = true;
            activeCropHandle = e.target.className.split(' ').find(c => c.startsWith('handle-')).replace('handle-', '');
        } else {
            isDraggingCrop = true;
        }
        cropDragStartX = e.clientX;
        cropDragStartY = e.clientY;
        cropBoxStart = { ...cropBox };
        e.stopPropagation();
        e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
        if (!isDraggingCrop && !isResizingCrop) return;
        const rectCanvas = document.getElementById('cam-rectified-canvas');
        if (!rectCanvas) return;

        const scaleX = rectCanvas.width / rectCanvas.clientWidth;
        const scaleY = rectCanvas.height / rectCanvas.clientHeight;
        const dx = (e.clientX - cropDragStartX) * scaleX;
        const dy = (e.clientY - cropDragStartY) * scaleY;

        if (isDraggingCrop) {
            cropBox.x = Math.max(0, Math.min(rectCanvas.width - cropBox.w, cropBoxStart.x + dx));
            cropBox.y = Math.max(0, Math.min(rectCanvas.height - cropBox.h, cropBoxStart.y + dy));
        } else if (isResizingCrop) {
            if (activeCropHandle === 'br') {
                cropBox.w = Math.max(50, Math.min(rectCanvas.width - cropBox.x, cropBoxStart.w + dx));
                cropBox.h = Math.max(50, Math.min(rectCanvas.height - cropBox.y, cropBoxStart.h + dy));
            } else if (activeCropHandle === 'tl') {
                const newX = Math.max(0, Math.min(cropBoxStart.x + cropBoxStart.w - 50, cropBoxStart.x + dx));
                const newY = Math.max(0, Math.min(cropBoxStart.y + cropBoxStart.h - 50, cropBoxStart.y + dy));
                cropBox.w += cropBox.x - newX;
                cropBox.h += cropBox.y - newY;
                cropBox.x = newX;
                cropBox.y = newY;
            }
        }
        updateCropBoxDOM();
    });

    window.addEventListener('mouseup', () => {
        isDraggingCrop = false;
        isResizingCrop = false;
    });
}

function applyCrop() {
    const rectCanvas = document.getElementById('cam-rectified-canvas');
    if (!rectCanvas || !cropBox) return;

    if (!originalUncroppedCanvas) {
        originalUncroppedCanvas = document.createElement('canvas');
        originalUncroppedCanvas.width = rectCanvas.width;
        originalUncroppedCanvas.height = rectCanvas.height;
        originalUncroppedCanvas.getContext('2d').drawImage(rectCanvas, 0, 0);
    }

    const croppedCanvas = document.createElement('canvas');
    croppedCanvas.width = cropBox.w;
    croppedCanvas.height = cropBox.h;
    const cCtx = croppedCanvas.getContext('2d');
    cCtx.drawImage(rectCanvas, cropBox.x, cropBox.y, cropBox.w, cropBox.h, 0, 0, cropBox.w, cropBox.h);

    if (markupCanvas) {
        cCtx.drawImage(markupCanvas, cropBox.x, cropBox.y, cropBox.w, cropBox.h, 0, 0, cropBox.w, cropBox.h);
    }

    rectCanvas.width = cropBox.w;
    rectCanvas.height = cropBox.h;
    const rCtx = rectCanvas.getContext('2d');
    rCtx.drawImage(croppedCanvas, 0, 0);

    initMarkupCanvas(cropBox.w, cropBox.h);
    toggleCropMode();
    initCropBox(cropBox.w, cropBox.h);
    initSketchCanvas(cropBox.w, cropBox.h);
    saveMultiViewFaceFromCanvas(multiViewSession.activeFace, rectCanvas);
    extractLineArtSketchFromCanvas(rectCanvas);
    showNotification(`CROPPED & RE-EXTRACTED // TIP: Click 'CLEAR MARKUP' to undo crop`);
}

function returnToLiveCam() {
    // Reset crop mode if active
    if (isCropMode) toggleCropMode();

    // Reset markup layer
    if (markupCtx && markupCanvas) {
        markupCtx.clearRect(0, 0, markupCanvas.width, markupCanvas.height);
    }

    // Toggle container views back to live camera
    document.getElementById('cam-feed-container').style.display = 'flex';
    document.getElementById('cam-markup-container').style.display = 'none';
    document.getElementById('cam-live-controls').style.display = 'flex';
    document.getElementById('cam-markup-controls').style.display = 'none';

    // Hide top-bar retake button
    const returnLiveHeaderBtn = document.getElementById('btn-cam-return-live');
    if (returnLiveHeaderBtn) returnLiveHeaderBtn.style.display = 'none';

    // Reset copy button state
    const copyHandoffBtn = document.getElementById('btn-copy-handoff');
    if (copyHandoffBtn) {
        copyHandoffBtn.classList.remove('btn-copied-state');
        copyHandoffBtn.innerHTML = '<span class="action-icon">📋</span><span>COPY FOR ANTIGRAVITY</span>';
        copyHandoffBtn.onclick = copyVisionHandoff;
    }

    // Ensure live render loop is actively cycling frames
    if (deskCamVideo && deskCamVideo.paused) {
        deskCamVideo.play().catch(() => {});
    }
    startLiveRenderLoop();
    resizeCalibrationCanvas();
    drawCalibrationOverlay();
    showNotification("CAMERA RESET // LIVE OVERHEAD FEED ACTIVE");
}

// Vision Handoff to Antigravity
async function copyVisionHandoff() {
    const rectCanvas = document.getElementById('cam-rectified-canvas');
    if (!rectCanvas) return;

    showNotification("PACKAGING ORTHOPHOTO & PROMPT...");

    // 1. Composite rectified image + markup layer
    const compositeCanvas = document.createElement('canvas');
    compositeCanvas.width = rectCanvas.width;
    compositeCanvas.height = rectCanvas.height;
    const compCtx = compositeCanvas.getContext('2d');
    compCtx.drawImage(rectCanvas, 0, 0);
    if (markupCanvas) {
        compCtx.drawImage(markupCanvas, 0, 0);
    }

    const dataUrl = compositeCanvas.toDataURL('image/png');
    const inW = (compositeCanvas.width / RECTIFIED_PPI).toFixed(2);
    const inH = (compositeCanvas.height / RECTIFIED_PPI).toFixed(2);

    // 2. Send to backend server storage
    try {
        await fetch(`${API_BASE}/vision/capture`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                image: dataUrl,
                scale_ppi: RECTIFIED_PPI
            })
        });
    } catch(e) {
        console.warn("[VISION] Backend capture upload failed:", e);
    }

    const promptText = `Attached is the calibrated 1-inch grid orthophoto from my overhead desk camera (Scale: ${RECTIFIED_PPI} pixels = 1.0 inch, Crop area: ${inW}" × ${inH}").
CRITICAL DIRECTIVES:
1. Identify the physical object, purpose, and key functional features (fillets, cutouts, asymmetric ports, mounting holes). Do NOT simplify into a generic bounding rectangle.
2. Extract precise dimensions using the calibrated 1" grid squares (25.4 mm/in).
3. Output an Intermediate Blueprint Specification table (Parameter Name, Value mm, Tolerance, Feature) for caliper verification.
4. If building in Autodesk Fusion 360: Sketches MUST be truly parametric using SketchDimension objects linked to UserParameter expressions (e.g. dim.parameter.expression = "case_length"). Note Fusion's internal DB unit is cm (divide mm values by 10 for coordinates).`;

    // 3. Dual-Format Clipboard Item (Image + Text in one write call)
    try {
        compositeCanvas.toBlob(async (blob) => {
            if (blob && navigator.clipboard && navigator.clipboard.write) {
                try {
                    const item = new ClipboardItem({
                        'image/png': blob,
                        'text/plain': new Blob([promptText], { type: 'text/plain' })
                    });
                    await navigator.clipboard.write([item]);
                    console.log("[VISION] Dual-format ClipboardItem (Image + Text) written successfully!");
                    showNotification("COPIED IMAGE & PROMPT TO CLIPBOARD!");
                } catch(err) {
                    console.warn("[VISION] Dual clipboard write fallback:", err);
                    try {
                        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                        showNotification("COPIED IMAGE TO CLIPBOARD!");
                    } catch(e2) {
                        await navigator.clipboard.writeText(promptText);
                        showNotification("COPIED PROMPT TEXT TO CLIPBOARD");
                    }
                }
            }
        }, 'image/png');
    } catch(e) {}

    // 5. Audio click and notification
    try {
        const audio = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.connect(gain);
        gain.connect(audio.destination);
        osc.frequency.setValueAtTime(1050, audio.currentTime);
        gain.gain.setValueAtTime(0.12, audio.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.12);
        osc.start();
        osc.stop(audio.currentTime + 0.12);
    } catch(e) {}

    // 6. Update button to show success and offer instant one-click Next Photo reset
    const copyHandoffBtn = document.getElementById('btn-copy-handoff');
    if (copyHandoffBtn) {
        copyHandoffBtn.classList.add('btn-copied-state');
        copyHandoffBtn.innerHTML = '<span class="action-icon">📸</span><span>COPIED! [CLICK FOR NEXT PHOTO]</span>';
        copyHandoffBtn.title = "Click to return to live camera for the next photo";
        copyHandoffBtn.onclick = () => {
            returnToLiveCam();
        };
    }

    showNotification("ORTHOPHOTO & PROMPT READY! PASTE (CTRL+V) INTO ANTIGRAVITY // CLICK TO TAKE NEXT PHOTO");
}

function copyVisionImageOnly() {
    const rectCanvas = document.getElementById('cam-rectified-canvas');
    if (!rectCanvas) return;
    const compositeCanvas = document.createElement('canvas');
    compositeCanvas.width = rectCanvas.width;
    compositeCanvas.height = rectCanvas.height;
    const compCtx = compositeCanvas.getContext('2d');
    compCtx.drawImage(rectCanvas, 0, 0);
    if (markupCanvas) compCtx.drawImage(markupCanvas, 0, 0);

    compositeCanvas.toBlob(async (blob) => {
        try {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            showNotification("IMAGE COPIED TO CLIPBOARD (CTRL+V TO PASTE)");
        } catch(e) {
            showNotification("CLIPBOARD WRITE FAILED");
        }
    }, 'image/png');
}

function copyVisionPromptOnly() {
    const rectCanvas = document.getElementById('cam-rectified-canvas');
    const inW = rectCanvas ? (rectCanvas.width / RECTIFIED_PPI).toFixed(2) : "8.00";
    const inH = rectCanvas ? (rectCanvas.height / RECTIFIED_PPI).toFixed(2) : "8.00";
    const promptText = `Attached is the calibrated 1-inch grid orthophoto from my overhead desk camera (Scale: ${RECTIFIED_PPI} pixels = 1.0 inch, Crop area: ${inW}" × ${inH}").
CRITICAL DIRECTIVES:
1. Identify the physical object, purpose, and key functional features (fillets, cutouts, asymmetric ports, mounting holes). Do NOT simplify into a generic bounding rectangle.
2. Extract precise dimensions using the calibrated 1" grid squares (25.4 mm/in).
3. Output an Intermediate Blueprint Specification table (Parameter Name, Value mm, Tolerance, Feature) for caliper verification.
4. If building in Autodesk Fusion 360: Sketches MUST be truly parametric using SketchDimension objects linked to UserParameter expressions (e.g. dim.parameter.expression = "case_length"). Note Fusion's internal DB unit is cm (divide mm values by 10 for coordinates).`;
    navigator.clipboard.writeText(promptText).then(() => {
        showNotification("PROMPT TEXT COPIED TO CLIPBOARD");
    });
}

function downloadVisionImage() {
    const rectCanvas = document.getElementById('cam-rectified-canvas');
    if (!rectCanvas) return;
    const compositeCanvas = document.createElement('canvas');
    compositeCanvas.width = rectCanvas.width;
    compositeCanvas.height = rectCanvas.height;
    const compCtx = compositeCanvas.getContext('2d');
    compCtx.drawImage(rectCanvas, 0, 0);
    if (markupCanvas) compCtx.drawImage(markupCanvas, 0, 0);

    const link = document.createElement('a');
    link.download = `desk_vision_${Date.now()}.png`;
    link.href = compositeCanvas.toDataURL('image/png');
    link.click();
    showNotification("IMAGE DOWNLOADED SUCCESSFULLY");
}

// Global Keyboard Shortcut: ESC or 'R' to return to live camera feed when in review/markup mode
window.addEventListener('keydown', (e) => {
    const activeTag = (document.activeElement && document.activeElement.tagName) ? document.activeElement.tagName.toUpperCase() : '';
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

    const markupContainer = document.getElementById('cam-markup-container');
    if (markupContainer && markupContainer.style.display !== 'none') {
        if (e.key === 'Escape' || e.key === 'r' || e.key === 'R') {
            e.preventDefault();
            returnToLiveCam();
        }
    }
});

// ==========================================================================
// VIRTUAL KEYBOARD & TRACKPAD ENGINE (BUD-E v1.5.0)
// ==========================================================================

let currentKeyboardMode = 'qwerty';
let activeModifiers = new Set();
let trackpadSensitivity = 1.2;
let isDragLockActive = false;
let isTrackpadTracking = false;
let trackpadStartPos = { x: 0, y: 0 };
let lastTrackPos = { x: 0, y: 0 };
let trackpadStartTime = 0;
let trackpadHasMoved = false;
let accumulatedMouseDelta = { dx: 0, dy: 0 };
let mouseDispatchPending = false;
let isScrollTracking = false;
let lastScrollY = 0;

function playDeckClickSound(freq = 950, dur = 0.04) {
    try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
        osc.start();
        osc.stop(audioCtx.currentTime + dur);
    } catch (e) {}
}

async function sendDeckInput(payload) {
    try {
        if (payload.type === 'keyboard') {
            payload.params = payload.params || {};
            if (!payload.params.target) {
                payload.params.target = currentDeckInputTarget;
            }
        }
        await fetch(`${API_BASE}/system/input`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
    } catch (e) {
        console.warn("[DECK INPUT] API send failed:", e);
    }
}

function initDeckInput() {
    renderKeyboardMatrices();
    setupTrackpadInteraction();
    setupScrollZoneInteraction();
    
    // Load persisted sensitivity
    const savedSens = localStorage.getItem('bude_trackpad_sens');
    if (savedSens) {
        setTrackpadSensitivity(parseFloat(savedSens));
    }
}

function setKeyboardMode(mode) {
    currentKeyboardMode = mode;
    ['qwerty', 'numpad', 'shortcuts'].forEach(m => {
        const tab = document.getElementById(`tab-input-${m}`);
        const mat = document.getElementById(`kb-matrix-${m}`);
        if (tab) tab.classList.toggle('active', m === mode);
        if (mat) mat.style.display = (m === mode) ? 'flex' : 'none';
    });
    playDeckClickSound(1100, 0.03);
}

function toggleModifier(mod) {
    const btn = document.getElementById(`mod-${mod}`);
    if (activeModifiers.has(mod)) {
        activeModifiers.delete(mod);
        if (btn) btn.classList.remove('active');
        sendDeckInput({ type: 'keyboard', action: 'key_up', params: { key: mod } });
    } else {
        activeModifiers.add(mod);
        if (btn) btn.classList.add('active');
        sendDeckInput({ type: 'keyboard', action: 'key_down', params: { key: mod } });
    }
    playDeckClickSound(800, 0.05);
}

function clearModifiers() {
    activeModifiers.forEach(mod => {
        sendDeckInput({ type: 'keyboard', action: 'key_up', params: { key: mod } });
        const btn = document.getElementById(`mod-${mod}`);
        if (btn) btn.classList.remove('active');
    });
    activeModifiers.clear();
}

function sendKeyTap(key) {
    playDeckClickSound(1000, 0.04);
    const mods = Array.from(activeModifiers);
    sendDeckInput({
        type: 'keyboard',
        action: 'tap',
        params: { key: key, modifiers: mods }
    });
    // Auto-release Shift after tapping a character
    if (activeModifiers.has('shift')) {
        toggleModifier('shift');
    }
}

function sendDirectTextInput() {
    const input = document.getElementById('deckinput-text-input');
    if (!input || !input.value) return;
    const txt = input.value;
    playDeckClickSound(1200, 0.06);
    sendDeckInput({
        type: 'keyboard',
        action: 'text',
        params: { text: txt }
    });
    showNotification(`DISPATCHED TEXT: "${txt.substring(0, 20)}${txt.length > 20 ? '...' : ''}"`);
    input.value = '';
}

function clearDirectTextInput() {
    const input = document.getElementById('deckinput-text-input');
    if (input) input.value = '';
}

function renderKeyboardMatrices() {
    // 1. QWERTY Matrix
    const qwertyRows = [
        ['`', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', 'bksp'],
        ['tab', 'q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p', '[', ']', '\\'],
        ['capslock', 'a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';', "'", 'enter'],
        ['shift', 'z', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.', '/', 'up', 'del'],
        ['ctrl', 'win', 'alt', 'space', 'left', 'down', 'right']
    ];

    const qwertyContainer = document.getElementById('kb-matrix-qwerty');
    if (qwertyContainer) {
        qwertyContainer.innerHTML = qwertyRows.map(row => {
            const keys = row.map(k => {
                let label = k.toUpperCase();
                let cls = 'cyber-key';
                let clickHandler = `sendKeyTap('${k}')`;
                if (k === 'space') { label = 'SPACE'; cls += ' key-space key-action'; }
                else if (k === 'enter') { label = 'ENTER ⏎'; cls += ' key-wide key-accent'; }
                else if (k === 'bksp') { label = '⌫'; cls += ' key-wide key-action'; }
                else if (k === 'tab') { label = 'TAB ⇥'; cls += ' key-wide'; }
                else if (k === 'shift') { label = '⇧ SHIFT'; cls += ' key-wide'; clickHandler = `toggleModifier('shift')`; }
                else if (k === 'ctrl') { label = 'CTRL'; cls += ' key-wide'; clickHandler = `toggleModifier('ctrl')`; }
                else if (k === 'alt') { label = 'ALT'; cls += ' key-wide'; clickHandler = `toggleModifier('alt')`; }
                else if (k === 'win') { label = '⊞'; cls += ' key-wide'; clickHandler = `toggleModifier('win')`; }
                else if (k === 'capslock') { label = 'CAPS'; cls += ' key-wide'; }
                else if (k === 'up') label = '▲';
                else if (k === 'down') label = '▼';
                else if (k === 'left') label = '◀';
                else if (k === 'right') label = '▶';
                return `<button class="${cls}" onclick="${clickHandler}">${label}</button>`;
            }).join('');
            return `<div class="kb-row">${keys}</div>`;
        }).join('');
    }

    // 2. Numpad CAD Matrix
    const numpadContainer = document.getElementById('kb-matrix-numpad');
    if (numpadContainer) {
        const numKeys = [
            { k: 'esc', l: 'ESC', cls: 'key-action' },
            { k: 'clear', l: 'CLEAR', cls: 'key-action', click: 'clearDirectTextInput()' },
            { k: 'bksp', l: '⌫', cls: 'key-action' },
            { k: '/', l: '÷' },
            { k: '7', l: '7' }, { k: '8', l: '8' }, { k: '9', l: '9' }, { k: '*', l: '×' },
            { k: '4', l: '4' }, { k: '5', l: '5' }, { k: '6', l: '6' }, { k: '-', l: '−' },
            { k: '1', l: '1' }, { k: '2', l: '2' }, { k: '3', l: '3' }, { k: '+', l: '+' },
            { k: '0', l: '0' }, { k: '.', l: '.' },
            { k: 'text:mm', l: 'mm', cls: 'key-action', click: "sendDeckInput({type:'keyboard',action:'text',params:{text:'mm'}})" },
            { k: 'enter', l: 'ENTER ⏎', cls: 'key-accent' }
        ];
        numpadContainer.innerHTML = `<div class="numpad-grid">${numKeys.map(item => {
            const click = item.click || `sendKeyTap('${item.k}')`;
            return `<button class="cyber-key ${item.cls || ''}" onclick="${click}">${item.l}</button>`;
        }).join('')}</div>`;
    }

    // 3. Shortcuts Matrix
    const shortcutsContainer = document.getElementById('kb-matrix-shortcuts');
    if (shortcutsContainer) {
        const shortcutList = [
            { l: 'UNDO', sub: 'Ctrl + Z', click: "sendDeckInput({type:'keyboard',action:'tap',params:{key:'z',modifiers:['ctrl']}})" },
            { l: 'REDO', sub: 'Ctrl + Y', click: "sendDeckInput({type:'keyboard',action:'tap',params:{key:'y',modifiers:['ctrl']}})" },
            { l: 'SAVE', sub: 'Ctrl + S', click: "sendDeckInput({type:'keyboard',action:'tap',params:{key:'s',modifiers:['ctrl']}})" },
            { l: 'COPY', sub: 'Ctrl + C', click: "sendDeckInput({type:'keyboard',action:'tap',params:{key:'c',modifiers:['ctrl']}})" },
            { l: 'PASTE', sub: 'Ctrl + V', click: "sendDeckInput({type:'keyboard',action:'tap',params:{key:'v',modifiers:['ctrl']}})" },
            { l: 'SELECT ALL', sub: 'Ctrl + A', click: "sendDeckInput({type:'keyboard',action:'tap',params:{key:'a',modifiers:['ctrl']}})" },
            { l: 'SWITCH APP', sub: 'Alt + Tab', click: "sendDeckInput({type:'keyboard',action:'tap',params:{key:'tab',modifiers:['alt']}})" },
            { l: 'DESKTOP', sub: 'Win + D', click: "sendDeckInput({type:'keyboard',action:'tap',params:{key:'d',modifiers:['win']}})" },
            { l: 'SCREEN SNIP', sub: 'Win+Shift+S', click: "sendDeckInput({type:'keyboard',action:'tap',params:{key:'s',modifiers:['win','shift']}})" },
            { l: 'FUSION EXTRUDE', sub: 'Key: E', click: "sendKeyTap('e')" },
            { l: 'FUSION SKETCH', sub: 'Key: S', click: "sendKeyTap('s')" },
            { l: 'CAD 3D ORBIT', sub: 'Shift + Mid Click', click: "sendDeckInput({type:'keyboard',action:'tap',params:{key:'shift'}}); sendDeckInput({type:'mouse',action:'click',params:{button:'middle'}})" }
        ];
        shortcutsContainer.innerHTML = `<div class="shortcuts-grid">${shortcutList.map(item => {
            return `<button class="cyber-key key-action" onclick="${item.click}"><span class="key-maintext">${item.l}</span><span class="key-subtext">${item.sub}</span></button>`;
        }).join('')}</div>`;
    }
}

function setTrackpadSensitivity(val) {
    trackpadSensitivity = val;
    localStorage.setItem('bude_trackpad_sens', val.toString());
    document.querySelectorAll('.sens-pill').forEach(btn => {
        btn.classList.toggle('active', parseFloat(btn.dataset.sens) === val);
    });
    playDeckClickSound(1200, 0.03);
}

function setupTrackpadInteraction() {
    const pad = document.getElementById('deckinput-trackpad');
    const ripple = document.getElementById('trackpad-touch-ripple');
    if (!pad) return;

    pad.addEventListener('pointerdown', (e) => {
        isTrackpadTracking = true;
        pad.classList.add('tracking-active');
        trackpadStartPos = { x: e.clientX, y: e.clientY };
        lastTrackPos = { x: e.clientX, y: e.clientY };
        trackpadStartTime = Date.now();
        trackpadHasMoved = false;
        accumulatedMouseDelta = { dx: 0, dy: 0 };
        pad.setPointerCapture(e.pointerId);

        if (ripple) {
            const rect = pad.getBoundingClientRect();
            ripple.style.left = `${e.clientX - rect.left}px`;
            ripple.style.top = `${e.clientY - rect.top}px`;
            ripple.classList.add('active');
        }
    });

    pad.addEventListener('pointermove', (e) => {
        if (!isTrackpadTracking) return;
        const rawDx = e.clientX - lastTrackPos.x;
        const rawDy = e.clientY - lastTrackPos.y;
        lastTrackPos = { x: e.clientX, y: e.clientY };

        if (Math.hypot(e.clientX - trackpadStartPos.x, e.clientY - trackpadStartPos.y) > 4) {
            trackpadHasMoved = true;
            if (ripple) ripple.classList.remove('active');
        }

        const dist = Math.hypot(rawDx, rawDy);
        const accel = dist > 18 ? 1.4 : (dist > 8 ? 1.15 : 1.0);
        accumulatedMouseDelta.dx += rawDx * trackpadSensitivity * accel;
        accumulatedMouseDelta.dy += rawDy * trackpadSensitivity * accel;

        if (!mouseDispatchPending) {
            mouseDispatchPending = true;
            requestAnimationFrame(flushMouseDelta);
        }
    });

    const endTrack = (e) => {
        if (!isTrackpadTracking) return;
        isTrackpadTracking = false;
        pad.classList.remove('tracking-active');
        try { pad.releasePointerCapture(e.pointerId); } catch(err) {}
        if (ripple) ripple.classList.remove('active');

        const elapsed = Date.now() - trackpadStartTime;
        if (!trackpadHasMoved && elapsed < 260) {
            // Tap recognized as Left Click
            playDeckClickSound(1050, 0.05);
            sendDeckInput({
                type: 'mouse',
                action: 'click',
                params: { button: 'left', type: 'click' }
            });
            if (ripple) {
                ripple.classList.add('active');
                setTimeout(() => ripple.classList.remove('active'), 180);
            }
        }
    };

    pad.addEventListener('pointerup', endTrack);
    pad.addEventListener('pointercancel', endTrack);
}

function flushMouseDelta() {
    if (accumulatedMouseDelta.dx !== 0 || accumulatedMouseDelta.dy !== 0) {
        const dx = accumulatedMouseDelta.dx;
        const dy = accumulatedMouseDelta.dy;
        accumulatedMouseDelta = { dx: 0, dy: 0 };
        sendDeckInput({
            type: 'mouse',
            action: 'move',
            params: { dx, dy }
        });
    }
    mouseDispatchPending = false;
}

function setupScrollZoneInteraction() {
    const scrollZone = document.getElementById('deckinput-scroll-zone');
    if (!scrollZone) return;

    scrollZone.addEventListener('pointerdown', (e) => {
        isScrollTracking = true;
        scrollZone.classList.add('scrolling-active');
        lastScrollY = e.clientY;
        scrollZone.setPointerCapture(e.pointerId);
        e.stopPropagation();
    });

    scrollZone.addEventListener('pointermove', (e) => {
        if (!isScrollTracking) return;
        const dy = e.clientY - lastScrollY;
        if (Math.abs(dy) >= 6) {
            lastScrollY = e.clientY;
            const scrollDelta = dy > 0 ? -120 : 120;
            sendDeckInput({
                type: 'mouse',
                action: 'scroll',
                params: { delta: scrollDelta }
            });
            playDeckClickSound(1400, 0.02);
        }
        e.stopPropagation();
    });

    const endScroll = (e) => {
        if (!isScrollTracking) return;
        isScrollTracking = false;
        scrollZone.classList.remove('scrolling-active');
        try { scrollZone.releasePointerCapture(e.pointerId); } catch(err) {}
        e.stopPropagation();
    };

    scrollZone.addEventListener('pointerup', endScroll);
    scrollZone.addEventListener('pointercancel', endScroll);
}

function onMouseBtnDown(button) {
    playDeckClickSound(850, 0.04);
    const btn = document.getElementById(`btn-mouse-${button}`);
    if (btn) btn.classList.add('btn-pressed');
    sendDeckInput({
        type: 'mouse',
        action: 'click',
        params: { button: button, type: 'down' }
    });
}

function onMouseBtnUp(button) {
    const btn = document.getElementById(`btn-mouse-${button}`);
    if (btn) btn.classList.remove('btn-pressed');
    sendDeckInput({
        type: 'mouse',
        action: 'click',
        params: { button: button, type: 'up' }
    });
}

function toggleDragLock() {
    isDragLockActive = !isDragLockActive;
    const btn = document.getElementById('btn-drag-lock');
    const lbl = document.getElementById('drag-lock-label');
    if (btn) btn.classList.toggle('locked', isDragLockActive);
    if (lbl) lbl.innerText = isDragLockActive ? "DRAG LOCK: ON" : "DRAG LOCK: OFF";
    playDeckClickSound(isDragLockActive ? 1200 : 700, 0.08);

    sendDeckInput({
        type: 'mouse',
        action: 'click',
        params: { button: 'left', type: isDragLockActive ? 'down' : 'up' }
    });
    showNotification(isDragLockActive ? "MOUSE DRAG LOCKED (LEFT BUTTON HELD)" : "MOUSE DRAG RELEASED");
}




// ==========================================================================
// MULTI-VIEW 6-SIDED ORTHOGRAPHIC CUBE SYSTEM (BUD-E v1.5.0)
// ==========================================================================
let multiViewSession = {
    activeFace: 'top',
    views: {
        top: null,
        front: null,
        back: null,
        left: null,
        right: null,
        bottom: null
    }
};

function switchMultiViewFace(face) {
    if (!multiViewSession.views.hasOwnProperty(face)) return;
    multiViewSession.activeFace = face;

    // Update tab styling
    document.querySelectorAll('.mview-tab-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById(`tab-mview-${face}`)?.classList.add('active');

    const existing = multiViewSession.views[face];
    if (existing && existing.dataUrl) {
        // Load existing capture into rectified canvas
        const rectCanvas = document.getElementById('cam-rectified-canvas');
        if (rectCanvas) {
            const img = new Image();
            img.onload = () => {
                rectCanvas.width = img.width;
                rectCanvas.height = img.height;
                const ctx = rectCanvas.getContext('2d');
                ctx.drawImage(img, 0, 0);
                document.getElementById('cam-feed-container').style.display = 'none';
                document.getElementById('cam-markup-container').style.display = 'flex';
                document.getElementById('cam-live-controls').style.display = 'none';
                document.getElementById('cam-markup-controls').style.display = 'flex';
                initMarkupCanvas(img.width, img.height);
                initCropBox(img.width, img.height);
            };
            img.src = existing.dataUrl;
        }
        showNotification(`VIEWING [${face.toUpperCase()}] CAPTURE`);
    } else {
        // Return to live camera feed ready to snap this face
        returnToLiveCam();
        showNotification(`READY TO CAPTURE [${face.toUpperCase()}] VIEW ON CUTTING MAT`);
    }
}

function saveMultiViewFaceFromCanvas(face, canvas) {
    if (!canvas || canvas.width === 0) return;
    const dataUrl = canvas.toDataURL('image/png');
    const inW = (canvas.width / RECTIFIED_PPI).toFixed(2);
    const inH = (canvas.height / RECTIFIED_PPI).toFixed(2);

    multiViewSession.views[face] = {
        dataUrl: dataUrl,
        width: canvas.width,
        height: canvas.height,
        width_in: parseFloat(inW),
        height_in: parseFloat(inH),
        scale_ppi: RECTIFIED_PPI,
        timestamp: Date.now()
    };

    const badge = document.getElementById(`mview-badge-${face}`);
    const tab = document.getElementById(`tab-mview-${face}`);
    if (badge) badge.innerText = "✓ OK";
    if (tab) tab.classList.add('captured');

    updateMultiViewCountBadge();
    syncMultiViewSessionToBackend();
}

function clearActiveFaceCapture() {
    const face = multiViewSession.activeFace;
    multiViewSession.views[face] = null;
    const badge = document.getElementById(`mview-badge-${face}`);
    const tab = document.getElementById(`tab-mview-${face}`);
    if (badge) badge.innerText = "EMPTY";
    if (tab) tab.classList.remove('captured');
    updateMultiViewCountBadge();
    returnToLiveCam();
    syncMultiViewSessionToBackend();

    if (face === 'top') {
        currentSketchVector.parameters = {};
        currentSketchVector.outer = [];
        currentSketchVector.complexNotch = null;
        clearBlueprintSession();
    }
    showNotification(`CLEARED [${face.toUpperCase()}] VIEW & RESET BLUEPRINT`);
}

function updateMultiViewCountBadge() {
    const count = Object.values(multiViewSession.views).filter(v => v !== null).length;
    const badge = document.getElementById('mview-count-badge');
    if (badge) badge.innerText = `(${count}/6 CAPTURED)`;
}

async function syncMultiViewSessionToBackend() {
    try {
        const payload = { views: {} };
        for (const [face, v] of Object.entries(multiViewSession.views)) {
            if (v && v.dataUrl) {
                payload.views[face] = {
                    image: v.dataUrl,
                    scale_ppi: v.scale_ppi,
                    width_in: v.width_in,
                    height_in: v.height_in,
                    timestamp: v.timestamp
                };
            }
        }
        await fetch(`${API_BASE}/vision/multiview`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
    } catch(e) {
        console.warn("[VISION] Multi-view backend sync error:", e);
    }
}

function openBlueprintStage() {
    if (currentSketchVector && currentSketchVector.parameters && currentSketchVector.parameters.case_length) {
        convertSketchToBlueprint();
    } else {
        activateWidgetStage('blueprint', 'BUILD');
        initBlueprintStage();
    }
}

// ==========================================================================
// INTERACTIVE BLUEPRINT & SPECIFICATION ENGINE (BUD-E v1.5.0)
// ==========================================================================
let blueprintVersion = -1;
let blueprintState = {
    version: 0,
    drawMode: 'all',
    parameters: null,
    features: [],
    assembly: [],
    markup: null,
    complexCutout: null,
    notes: ''
};

let blueprintMarkupCanvas = null;
let blueprintMarkupCtx = null;
let isDrawingBlueprintMarkup = false;
let blueprintMarkupTool = 'none'; // 'pen', 'callout', 'none'
let lastBpMarkupX = 0, lastBpMarkupY = 0;
let bpMarkupStrokes = [];

async function initBlueprintStage() {
    initBlueprintMarkupCanvas();
    renderBlueprintParamTable();
    renderBlueprintSVG();
    initBlueprint3D();
    await pollBlueprintSync();
}

async function pollBlueprintSync() {
    try {
        const res = await fetch(`${API_BASE}/blueprint/state`);
        const data = await res.json();
        if (data && data.status === 'ok' && data.blueprint) {
            const bp = data.blueprint;
            if (bp.version !== blueprintVersion) {
                blueprintVersion = bp.version;
                blueprintState.version = bp.version;
                blueprintState.parameters = bp.parameters;
                blueprintState.features = bp.features || [];
                blueprintState.assembly = bp.assembly || [];
                blueprintState.complexCutout = bp.complexCutout || null;
                blueprintState.notes = bp.notes || '';
                renderBlueprintParamTable();
                renderBlueprintSVG();
                updateBlueprint3D();
                if (bp.parameters) {
                    const statusEl = document.getElementById('blueprint-status-text');
                    if (statusEl) statusEl.innerText = `ACTIVE SPEC // ${bp.notes || 'SYNCHRONIZED WITH ANTIGRAVITY'}`;
                }
            }
        }
    } catch(e) {}
}

function initBlueprintMarkupCanvas() {
    blueprintMarkupCanvas = document.getElementById('blueprint-markup-canvas');
    const wrap = document.getElementById('blueprint-canvas-wrap');
    if (!blueprintMarkupCanvas || !wrap) return;

    blueprintMarkupCanvas.width = wrap.clientWidth || 600;
    blueprintMarkupCanvas.height = wrap.clientHeight || 400;
    blueprintMarkupCtx = blueprintMarkupCanvas.getContext('2d');

    setupBlueprintMarkupInteraction();
}

function setBlueprintMarkupTool(tool) {
    if (blueprintMarkupTool === tool) {
        blueprintMarkupTool = 'none';
    } else {
        blueprintMarkupTool = tool;
    }

    document.querySelectorAll('.blueprint-markup-toggles .cyber-mini-btn').forEach(b => b.classList.remove('active'));
    if (blueprintMarkupTool === 'pen') document.getElementById('btn-bp-tool-pen')?.classList.add('active');
    else if (blueprintMarkupTool === 'callout') document.getElementById('btn-bp-tool-callout')?.classList.add('active');

    if (blueprintMarkupCanvas) {
        blueprintMarkupCanvas.classList.toggle('drawing-active', blueprintMarkupTool !== 'none');
    }
    showNotification(`BLUEPRINT MARKUP: ${blueprintMarkupTool.toUpperCase()}`);
}

function setupBlueprintMarkupInteraction() {
    if (!blueprintMarkupCanvas) return;

    function getCoords(e) {
        const rect = blueprintMarkupCanvas.getBoundingClientRect();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        return {
            x: clientX - rect.left,
            y: clientY - rect.top
        };
    }

    blueprintMarkupCanvas.addEventListener('mousedown', (e) => {
        if (blueprintMarkupTool === 'none') return;
        const p = getCoords(e);
        if (blueprintMarkupTool === 'callout') {
            const note = prompt("Enter feature note or annotation for Antigravity:", "CLIP NOTCH: Needs complex geometry");
            if (note) {
                drawCalloutBadge(blueprintMarkupCtx, p.x, p.y, note);
                bpMarkupStrokes.push({ type: 'callout', x: p.x, y: p.y, text: note });
                uploadBlueprintMarkup();
                showNotification(`ANNOTATION SAVED: "${note}"`);
            }
            return;
        }
        isDrawingBlueprintMarkup = true;
        lastBpMarkupX = p.x;
        lastBpMarkupY = p.y;
        bpMarkupStrokes.push({ type: 'stroke_start', x: p.x, y: p.y });
    });

    window.addEventListener('mousemove', (e) => {
        if (!isDrawingBlueprintMarkup || blueprintMarkupTool === 'none' || !blueprintMarkupCtx) return;
        const p = getCoords(e);
        blueprintMarkupCtx.save();
        blueprintMarkupCtx.strokeStyle = '#FFB300';
        blueprintMarkupCtx.lineWidth = 3;
        blueprintMarkupCtx.lineCap = 'round';
        blueprintMarkupCtx.beginPath();
        blueprintMarkupCtx.moveTo(lastBpMarkupX, lastBpMarkupY);
        blueprintMarkupCtx.lineTo(p.x, p.y);
        blueprintMarkupCtx.stroke();
        blueprintMarkupCtx.restore();
        bpMarkupStrokes.push({ type: 'stroke_point', x: p.x, y: p.y });
        lastBpMarkupX = p.x;
        lastBpMarkupY = p.y;
    });

    window.addEventListener('mouseup', () => {
        if (isDrawingBlueprintMarkup) {
            isDrawingBlueprintMarkup = false;
            uploadBlueprintMarkup();
        }
    });
}

async function uploadBlueprintMarkup() {
    if (!blueprintMarkupCanvas) return;
    try {
        const dataUrl = blueprintMarkupCanvas.toDataURL('image/png');
        await fetch(`${API_BASE}/blueprint/markup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                markup: {
                    dataUrl: dataUrl,
                    strokes: bpMarkupStrokes,
                    updated_at: Date.now()
                }
            })
        });
        showNotification("✓ BLUEPRINT ANNOTATIONS SYNCED TO ANTIGRAVITY");
    } catch(e) {
        console.warn("[BLUEPRINT] Markup upload error:", e);
    }
}

async function clearBlueprintMarkup() {
    if (blueprintMarkupCtx && blueprintMarkupCanvas) {
        blueprintMarkupCtx.clearRect(0, 0, blueprintMarkupCanvas.width, blueprintMarkupCanvas.height);
    }
    bpMarkupStrokes = [];
    try {
        await fetch(`${API_BASE}/blueprint/markup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ markup: null })
        });
    } catch(e) {}
    showNotification("BLUEPRINT MARKUP CLEARED");
}

async function clearBlueprintSession() {
    try {
        await fetch(`${API_BASE}/blueprint/clear`, { method: 'POST' });
        blueprintState.parameters = null;
        blueprintState.features = [];
        blueprintState.assembly = [];
        blueprintState.complexCutout = null;
        blueprintState.notes = '';
        clearBlueprintMarkup();
        renderBlueprintParamTable();
        renderBlueprintSVG();
        updateBlueprint3D();
        showNotification("✓ BLUEPRINT CLEARED TO FRESH DRAFTING SHEET");
    } catch(e) {
        console.warn("[BLUEPRINT] Clear error:", e);
    }
}

async function runVisionAutoAnalysis() {
    showNotification("EXTRACTING CONTOUR FEATURES VIA OPENCV...");
    try {
        const res = await fetch(`${API_BASE}/vision/analyze`);
        const data = await res.json();
        if (data && data.status === 'ok' && data.parameters) {
            for (const [k, p] of Object.entries(data.parameters)) {
                if (blueprintState.parameters[k]) {
                    blueprintState.parameters[k].value = p.value;
                    blueprintState.parameters[k].override = p.value;
                } else {
                    blueprintState.parameters[k] = {
                        value: p.value,
                        override: p.value,
                        unit: p.unit || "mm",
                        comment: p.comment || "Detected feature"
                    };
                }
            }
            if (data.features) {
                blueprintState.features = data.features;
            }
            renderBlueprintParamTable();
            renderBlueprintSVG();
            updateBlueprint3D();
            showNotification("✓ CONTOURS & MEASUREMENTS UPDATED");
        }
    } catch(e) {
        console.warn("[BLUEPRINT] Auto analysis fallback:", e);
    }
}

function setBlueprintDrawMode(mode) {
    blueprintState.drawMode = mode;
    document.querySelectorAll('.blueprint-view-toggles .cyber-mini-btn').forEach(b => b.classList.remove('active'));
    document.getElementById(`btn-bp-view-${mode}`)?.classList.add('active');
    renderBlueprintSVG();
}

function renderBlueprintParamTable() {
    const tbody = document.getElementById('blueprint-param-tbody');
    if (!tbody) return;

    if (!blueprintState.parameters || Object.keys(blueprintState.parameters).length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:rgba(255,255,255,0.4); padding:24px; font-family:monospace;">TECHNICAL DRAFTING GRID READY // PROMPT ANTIGRAVITY IN CHAT</td></tr>`;
        return;
    }

    tbody.innerHTML = Object.entries(blueprintState.parameters).map(([key, p]) => {
        const val = typeof p.value === 'number' ? p.value.toFixed(1) : p.value;
        const ovr = typeof p.override === 'number' ? p.override.toFixed(1) : (p.override || val);
        const unit = p.unit || 'mm';
        const cmt = p.comment || 'Specification';
        return `
            <tr>
                <td style="font-weight:700; color:#00F0FF;">${key}</td>
                <td style="color:rgba(255,255,255,0.7);">${val} ${unit}</td>
                <td>
                    <input type="number" step="0.1" class="blueprint-override-input" 
                           value="${ovr}" 
                           onchange="onBlueprintParamChange('${key}', this.value)" />
                    <span style="font-size:10px; color:rgba(255,255,255,0.5);">${unit}</span>
                </td>
                <td style="color:#FFB300; font-size:10px;">${cmt}</td>
            </tr>
        `;
    }).join('');
}

function onBlueprintParamChange(key, val) {
    const num = parseFloat(val);
    if (!isNaN(num) && blueprintState.parameters && blueprintState.parameters[key]) {
        blueprintState.parameters[key].override = num;
        renderBlueprintSVG();
        updateBlueprint3D();
        const statusEl = document.getElementById('blueprint-status-text');
        if (statusEl) statusEl.innerText = `CALIPER OVERRIDE: ${key} = ${num.toFixed(1)}mm`;
    }
}

function resetParametricDefaults() {
    if (!blueprintState.parameters) return;
    for (const p of Object.values(blueprintState.parameters)) {
        p.override = p.value;
    }
    renderBlueprintParamTable();
    renderBlueprintSVG();
    updateBlueprint3D();
    showNotification("RESET PARAMETERS TO DETECTED CONTOURS");
}

function addNewBlueprintParam() {
    if (!blueprintState.parameters) blueprintState.parameters = {};
    const name = prompt("Enter parameter name (e.g. wall_thickness):");
    if (!name) return;
    const cleanName = name.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const val = parseFloat(prompt("Enter value in mm:", "3.0")) || 3.0;
    const comment = prompt("Enter feature purpose (e.g. Shell wall thickness):", "Custom user parameter") || "Custom";
    blueprintState.parameters[cleanName] = {
        value: val,
        override: val,
        unit: "mm",
        comment: comment
    };
    renderBlueprintParamTable();
    renderBlueprintSVG();
    updateBlueprint3D();
    showNotification(`ADDED PARAMETER: ${cleanName} = ${val}mm`);
}

function renderBlueprintSVG() {
    const svg = document.getElementById('blueprint-svg');
    if (!svg) return;

    if (!blueprintState.parameters || Object.keys(blueprintState.parameters).length === 0) {
        svg.innerHTML = `
            <pattern id="eng-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(0, 240, 255, 0.05)" stroke-width="0.5"/>
            </pattern>
            <rect width="600" height="400" fill="url(#eng-grid)" />
            <circle cx="300" cy="200" r="45" fill="none" stroke="rgba(0, 240, 255, 0.2)" stroke-dasharray="4,4" />
            <line x1="240" y1="200" x2="360" y2="200" stroke="rgba(0, 240, 255, 0.3)" />
            <line x1="300" y1="140" x2="300" y2="260" stroke="rgba(0, 240, 255, 0.3)" />
            <text x="300" y="195" fill="#00F0FF" font-family="monospace" font-size="12" font-weight="700" text-anchor="middle">TECHNICAL DRAFTING SHEET READY</text>
            <text x="300" y="215" fill="rgba(255, 255, 255, 0.5)" font-family="monospace" font-size="10" text-anchor="middle">PROMPT ANTIGRAVITY IN CHAT OR CAPTURE DESK CAM PHOTO</text>
        `;
        return;
    }

    const pValues = Object.values(blueprintState.parameters).map(p => Number(p.override !== undefined ? p.override : p.value) || 0);

    // Dynamic dimension resolver (no hardcoded case defaults)
    function resolveDim(...names) {
        for (const n of names) {
            for (const [k, p] of Object.entries(blueprintState.parameters)) {
                if (k.toLowerCase() === n.toLowerCase() || k.toLowerCase().includes(n.toLowerCase())) {
                    const v = Number(p.override !== undefined ? p.override : p.value);
                    if (!isNaN(v) && v > 0) return v;
                }
            }
        }
        return null;
    }

    const L = resolveDim('length', 'len', 'long', 'x') || pValues[0] || 50.0;
    const W = resolveDim('width', 'wide', 'dia', 'y') || pValues[1] || (L * 0.6);
    const T = resolveDim('thickness', 'thick', 'height', 'depth', 'z') || pValues[2] || 15.0;
    const R = resolveDim('radius', 'fillet', 'round') || 0.0;
    const D = resolveDim('hole', 'lanyard', 'cutout', 'bore');

    const mode = blueprintState.drawMode;
    let svgContent = '';

    const scale = Math.min(280 / Math.max(L, 100), 200 / Math.max(W + T + 20, 80));

    svgContent += `
        <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#00F0FF" />
            </marker>
            <marker id="arrow-green" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#00FF88" />
            </marker>
        </defs>
        <pattern id="eng-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(0, 240, 255, 0.05)" stroke-width="0.5"/>
        </pattern>
        <rect width="600" height="400" fill="url(#eng-grid)" />
    `;

    if (mode === 'all' || mode === 'top') {
        const cx = (mode === 'all') ? 220 : 300;
        const cy = (mode === 'all') ? 160 : 200;
        const sL = L * scale;
        const sW = W * scale;
        const sR = R * scale;
        const sD = D * scale;
        const x0 = cx - sL / 2;
        const y0 = cy - sW / 2;

        svgContent += `
            <line x1="${x0 - 15}" y1="${cy}" x2="${x0 + sL + 15}" y2="${cy}" stroke="rgba(0, 240, 255, 0.4)" stroke-dasharray="8,4,2,4" stroke-width="1" />
            <line x1="${cx}" y1="${y0 - 15}" x2="${cx}" y2="${y0 + sW + 15}" stroke="rgba(0, 240, 255, 0.4)" stroke-dasharray="8,4,2,4" stroke-width="1" />
            <rect x="${x0}" y="${y0}" width="${sL}" height="${sW}" rx="${sR}" ry="${sR}" 
                  fill="rgba(0, 240, 255, 0.12)" stroke="#00F0FF" stroke-width="2" />
            <text x="${cx}" y="${y0 - 20}" fill="#00F0FF" font-family="monospace" font-size="11" font-weight="700" text-anchor="middle">TOP VIEW (XY PLANE)</text>
        `;

        if (blueprintState.complexCutout && blueprintState.complexCutout.length >= 3) {
            const pts = blueprintState.complexCutout;
            let d = `M ${cx + pts[0][0]*scale} ${cy - pts[0][1]*scale} `;
            for (let i = 1; i < pts.length; i++) {
                d += `L ${cx + pts[i][0]*scale} ${cy - pts[i][1]*scale} `;
            }
            d += "Z";
            svgContent += `
                <path d="${d}" fill="rgba(255, 179, 0, 0.35)" stroke="#FFB300" stroke-width="1.8" />
                <text x="${cx + pts[0][0]*scale}" y="${cy - pts[0][1]*scale - 6}" fill="#FFB300" font-family="monospace" font-size="9" text-anchor="middle">VERIFIED NOTCH</text>
            `;
        } else if (D) {
            const sD = D * scale;
            const hx = x0 + sL - (10 * scale);
            const hy = y0 + (10 * scale);
            svgContent += `
                <circle cx="${hx}" cy="${hy}" r="${sD / 2}" fill="rgba(255, 179, 0, 0.25)" stroke="#FFB300" stroke-width="1.5" />
                <line x1="${hx - sD}" y1="${hy}" x2="${hx + sD}" y2="${hy}" stroke="#FFB300" stroke-dasharray="3,2" stroke-width="0.8"/>
                <line x1="${hx}" y1="${hy - sD}" x2="${hx}" y2="${hy + sD}" stroke="#FFB300" stroke-dasharray="3,2" stroke-width="0.8"/>
                <text x="${hx}" y="${hy - sD/2 - 6}" fill="#FFB300" font-family="monospace" font-size="9" text-anchor="middle">Ø${D.toFixed(1)}</text>
            `;
        }

        const dimY = y0 + sW + 20;
        svgContent += `
            <line x1="${x0}" y1="${dimY}" x2="${x0 + sL}" y2="${dimY}" stroke="#00FF88" stroke-width="1.2" marker-start="url(#arrow-green)" marker-end="url(#arrow-green)" />
            <line x1="${x0}" y1="${y0 + sW}" x2="${x0}" y2="${dimY + 6}" stroke="rgba(0,255,136,0.3)" stroke-width="0.8"/>
            <line x1="${x0 + sL}" y1="${y0 + sW}" x2="${x0 + sL}" y2="${dimY + 6}" stroke="rgba(0,255,136,0.3)" stroke-width="0.8"/>
            <text x="${cx}" y="${dimY - 5}" fill="#00FF88" font-family="monospace" font-size="11" font-weight="700" text-anchor="middle">${L.toFixed(1)} mm</text>
        `;

        const dimX = x0 - 25;
        svgContent += `
            <line x1="${dimX}" y1="${y0}" x2="${dimX}" y2="${y0 + sW}" stroke="#00FF88" stroke-width="1.2" marker-start="url(#arrow-green)" marker-end="url(#arrow-green)" />
            <line x1="${x0}" y1="${y0}" x2="${dimX - 6}" y2="${y0}" stroke="rgba(0,255,136,0.3)" stroke-width="0.8"/>
            <line x1="${x0}" y1="${y0 + sW}" x2="${dimX - 6}" y2="${y0 + sW}" stroke="rgba(0,255,136,0.3)" stroke-width="0.8"/>
            <text x="${dimX - 8}" y="${cy + 4}" fill="#00FF88" font-family="monospace" font-size="11" font-weight="700" text-anchor="end">${W.toFixed(1)} mm</text>
            <text x="${x0 + sR + 2}" y="${y0 + 14}" fill="#00F0FF" font-family="monospace" font-size="9">R${R.toFixed(1)}</text>
        `;
    }

    if (mode === 'all' || mode === 'front') {
        const fx = (mode === 'all') ? 220 : 300;
        const fy = (mode === 'all') ? 315 : 220;
        const sL = L * scale;
        const sT = Math.max(T * scale, 12);
        const x0 = fx - sL / 2;
        const y0 = fy - sT / 2;

        svgContent += `
            <rect x="${x0}" y="${y0}" width="${sL}" height="${sT}" rx="2" ry="2" 
                  fill="rgba(0, 240, 255, 0.15)" stroke="#00F0FF" stroke-width="1.5" />
            <text x="${fx}" y="${y0 - 8}" fill="#00F0FF" font-family="monospace" font-size="10" font-weight="700" text-anchor="middle">FRONT VIEW (XZ PLANE)</text>
            <line x1="${x0 + sL + 15}" y1="${y0}" x2="${x0 + sL + 15}" y2="${y0 + sT}" stroke="#00FF88" stroke-width="1" marker-start="url(#arrow-green)" marker-end="url(#arrow-green)"/>
            <text x="${x0 + sL + 22}" y="${fy + 4}" fill="#00FF88" font-family="monospace" font-size="9" font-weight="700">${T.toFixed(1)} mm</text>
        `;
    }

    if (mode === 'all' || mode === 'side') {
        const sx = (mode === 'all') ? 480 : 300;
        const sy = (mode === 'all') ? 160 : 200;
        const sW = W * scale;
        const sT = Math.max(T * scale, 12);
        const x0 = sx - sT / 2;
        const y0 = sy - sW / 2;

        svgContent += `
            <rect x="${x0}" y="${y0}" width="${sT}" height="${sW}" rx="2" ry="2" 
                  fill="rgba(0, 240, 255, 0.15)" stroke="#00F0FF" stroke-width="1.5" />
            <text x="${sx}" y="${y0 - 15}" fill="#00F0FF" font-family="monospace" font-size="10" font-weight="700" text-anchor="middle">RIGHT VIEW (YZ PLANE)</text>
        `;
    }

    svg.innerHTML = svgContent;
}

let bp3d = {
    canvas: null,
    ctx: null,
    rotX: 0.5,
    rotY: -0.6,
    zoom: 1.0,
    isDragging: false,
    lastX: 0,
    lastY: 0
};

function initBlueprint3D() {
    bp3d.canvas = document.getElementById('blueprint-3d-canvas');
    if (!bp3d.canvas) return;

    const wrap = document.getElementById('blueprint-3d-wrap');
    if (wrap) {
        bp3d.canvas.width = wrap.clientWidth || 300;
        bp3d.canvas.height = wrap.clientHeight || 180;
    }
    bp3d.ctx = bp3d.canvas.getContext('2d');

    bp3d.canvas.onmousedown = (e) => {
        bp3d.isDragging = true;
        bp3d.lastX = e.clientX;
        bp3d.lastY = e.clientY;
    };
    window.addEventListener('mousemove', (e) => {
        if (!bp3d.isDragging) return;
        const dx = e.clientX - bp3d.lastX;
        const dy = e.clientY - bp3d.lastY;
        bp3d.rotY += dx * 0.01;
        bp3d.rotX += dy * 0.01;
        bp3d.lastX = e.clientX;
        bp3d.lastY = e.clientY;
        updateBlueprint3D();
    });
    window.addEventListener('mouseup', () => { bp3d.isDragging = false; });

    bp3d.canvas.onwheel = (e) => {
        e.preventDefault();
        bp3d.zoom *= (e.deltaY > 0 ? 0.9 : 1.1);
        bp3d.zoom = Math.max(0.4, Math.min(bp3d.zoom, 2.5));
        updateBlueprint3D();
    };

    bp3d.canvas.ontouchstart = (e) => {
        if (e.touches.length === 1) {
            bp3d.isDragging = true;
            bp3d.lastX = e.touches[0].clientX;
            bp3d.lastY = e.touches[0].clientY;
        }
    };
    bp3d.canvas.ontouchmove = (e) => {
        if (!bp3d.isDragging || e.touches.length !== 1) return;
        const dx = e.touches[0].clientX - bp3d.lastX;
        const dy = e.touches[0].clientY - bp3d.lastY;
        bp3d.rotY += dx * 0.015;
        bp3d.rotX += dy * 0.015;
        bp3d.lastX = e.touches[0].clientX;
        bp3d.lastY = e.touches[0].clientY;
        updateBlueprint3D();
    };
    bp3d.canvas.ontouchend = () => { bp3d.isDragging = false; };

    updateBlueprint3D();
}

function updateBlueprint3D() {
    if (!bp3d.canvas || !bp3d.ctx) return;
    const ctx = bp3d.ctx;
    const W = bp3d.canvas.width;
    const H = bp3d.canvas.height;

    ctx.clearRect(0, 0, W, H);

    if (!blueprintState.parameters || Object.keys(blueprintState.parameters).length === 0) {
        ctx.save();
        ctx.font = 'bold 11px monospace';
        ctx.fillStyle = 'rgba(0, 240, 255, 0.4)';
        ctx.textAlign = 'center';
        ctx.fillText("READY FOR 3D SPECIFICATION", W / 2, H / 2);
        ctx.restore();
        return;
    }

    const pVals = Object.values(blueprintState.parameters).map(p => Number(p.override !== undefined ? p.override : p.value) || 0);
    function resDim(...names) {
        for (const n of names) {
            for (const [k, p] of Object.entries(blueprintState.parameters)) {
                if (k.toLowerCase() === n.toLowerCase() || k.toLowerCase().includes(n.toLowerCase())) {
                    const v = Number(p.override !== undefined ? p.override : p.value);
                    if (!isNaN(v) && v > 0) return v;
                }
            }
        }
        return null;
    }
    const L = resDim('length', 'len', 'long', 'x') || pVals[0] || 50.0;
    const Wd = resDim('width', 'wide', 'dia', 'y') || pVals[1] || (L * 0.6);
    const T = resDim('thickness', 'thick', 'height', 'depth', 'z') || pVals[2] || 15.0;

    const scale = (Math.min(W, H) / 180) * bp3d.zoom;
    const cx = W / 2;
    const cy = H / 2;

    const hl = (L / 2) * scale;
    const hw = (Wd / 2) * scale;
    const ht = (T / 2) * scale;

    const rawR = (blueprintState.parameters.corner_radius?.override || 0.0);
    const rad = Math.min(Math.max(0, rawR), Math.min(L, Wd) / 2.0 - 0.2) * scale;

    let base2D = [];
    if (rad > 0.5) {
        const segs = 4;
        const corners = [
            { cx: hl - rad, cy: hw - rad, startA: 0 },
            { cx: -hl + rad, cy: hw - rad, startA: Math.PI / 2 },
            { cx: -hl + rad, cy: -hw + rad, startA: Math.PI },
            { cx: hl - rad, cy: -hw + rad, startA: (3 * Math.PI) / 2 }
        ];
        for (let ci = 0; ci < corners.length; ci++) {
            const c = corners[ci];
            for (let s = 0; s < segs; s++) {
                const a = c.startA + (s / segs) * (Math.PI / 2);
                base2D.push([c.cx + rad * Math.cos(a), c.cy + rad * Math.sin(a)]);
            }
        }
    } else {
        base2D = [[hl, hw], [-hl, hw], [-hl, -hw], [hl, -hw]];
    }

    const N = base2D.length;
    const vertices = [];
    for (let i = 0; i < N; i++) {
        vertices.push([base2D[i][0], base2D[i][1], -ht]);
    }
    for (let i = 0; i < N; i++) {
        vertices.push([base2D[i][0], base2D[i][1], ht]);
    }

    const cosY = Math.cos(bp3d.rotY), sinY = Math.sin(bp3d.rotY);
    const cosX = Math.cos(bp3d.rotX), sinX = Math.sin(bp3d.rotX);

    const proj = vertices.map(([x, y, z]) => {
        const x1 = x * cosY + z * sinY;
        const z1 = -x * sinY + z * cosY;
        const y2 = y * cosX - z1 * sinX;
        const z2 = y * sinX + z1 * cosX;
        return [cx + x1, cy + y2, z2];
    });

    const faces = [];
    const bottomIdx = [];
    for (let i = 0; i < N; i++) bottomIdx.push(i);
    faces.push({ idx: bottomIdx, col: "rgba(0, 240, 255, 0.22)" });

    const topIdx = [];
    for (let i = 0; i < N; i++) topIdx.push(N + i);
    faces.push({ idx: topIdx, col: "rgba(0, 240, 255, 0.45)" });

    for (let i = 0; i < N; i++) {
        const next = (i + 1) % N;
        faces.push({
            idx: [i, next, N + next, N + i],
            col: (i % 2 === 0) ? "rgba(0, 210, 235, 0.32)" : "rgba(0, 190, 215, 0.28)"
        });
    }

    faces.forEach(f => {
        f.depth = f.idx.reduce((acc, i) => acc + proj[i][2], 0) / f.idx.length;
    });
    faces.sort((a, b) => a.depth - b.depth);

    faces.forEach(f => {
        ctx.beginPath();
        ctx.moveTo(proj[f.idx[0]][0], proj[f.idx[0]][1]);
        for (let i = 1; i < f.idx.length; i++) {
            ctx.lineTo(proj[f.idx[i]][0], proj[f.idx[i]][1]);
        }
        ctx.closePath();
        ctx.fillStyle = f.col;
        ctx.fill();
        ctx.strokeStyle = "#00F0FF";
        ctx.lineWidth = 1.0;
        ctx.stroke();
    });

    // Draw Verified Cutout on top face (Polygon or Circle)
    if (blueprintState.complexCutout && blueprintState.complexCutout.length >= 3) {
        ctx.save();
        ctx.beginPath();
        const pts = blueprintState.complexCutout;
        for (let i = 0; i < pts.length; i++) {
            const px = pts[i][0] * scale;
            const py = pts[i][1] * scale;
            const pz = ht;
            const x1 = px * cosY + pz * sinY;
            const z1 = -px * sinY + pz * cosY;
            const y2 = -py * cosX - z1 * sinX;
            const sx = cx + x1;
            const sy = cy + y2;
            if (i === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.fillStyle = "rgba(255, 179, 0, 0.85)";
        ctx.fill();
        ctx.strokeStyle = "#FFDE80";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
    } else {
        ctx.beginPath();
        ctx.arc(cx + (hl * 0.7 * cosY), cy - (hw * 0.7 * cosX), Math.max(3, 5 * scale), 0, Math.PI * 2);
        ctx.fillStyle = "#FFB300";
        ctx.fill();
    }
}

async function buildInFusionFromBlueprint() {
    showNotification("🚀 COMPILING PARAMETRIC CAD MODEL...");
    const statusEl = document.getElementById('blueprint-status-text');
    if (statusEl) statusEl.innerText = "COMPILING SKETCH CONSTRAINTS & EXECUTING IN FUSION 360...";

    const schema = {
        document_name: "BudE_Parametric_Part",
        parameters: {},
        features: blueprintState.features
    };

    for (const [k, p] of Object.entries(blueprintState.parameters)) {
        schema.parameters[k] = {
            value: p.override,
            unit: p.unit,
            comment: p.comment
        };
    }

    try {
        const res = await fetch(`${API_BASE}/cad/compile-parametric`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ schema: schema })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
            showNotification("✓ MODEL BUILT IN FUSION 360!");
            if (statusEl) statusEl.innerText = "✓ SUCCESS: Truly parametric model compiled in Fusion 360!";
        } else {
            showNotification("⚠️ NOTICE: " + (data.error || "Check Fusion 360 bridge"));
            if (statusEl) statusEl.innerText = "NOTICE: " + (data.error || "Check Fusion 360 bridge");
        }
    } catch(e) {
        console.error("[BLUEPRINT] Build error:", e);
        showNotification("BUILD TRIGGER ERROR (Check backend)");
    }
}

function copyBlueprintSpecJson() {
    const jsonStr = JSON.stringify(blueprintState, null, 2);
    if (navigator.clipboard) {
        navigator.clipboard.writeText(jsonStr);
        showNotification("COPIED SPEC JSON TO CLIPBOARD");
    }
}

function copyBlueprintPrompt() {
    if (!blueprintState.parameters || Object.keys(blueprintState.parameters).length === 0) {
        showNotification("NO PARAMETERS DEFINED TO COPY");
        return;
    }
    const lines = Object.entries(blueprintState.parameters).map(([k, p]) => {
        const val = p.override !== undefined ? p.override : p.value;
        return `- ${k}: ${val} ${p.unit || 'mm'} (${p.comment || ''})`;
    }).join('\n');
    const prompt = `BUD-E BLUEPRINT SPECIFICATION // PARAMETRIC CAD REQUEST\nVerified Dimensions:\n${lines}\n\nPlease create this model in Autodesk Fusion 360 using true parametric constraints.`;
    if (navigator.clipboard) {
        navigator.clipboard.writeText(prompt);
        showNotification("COPIED SPEC PROMPT FOR ANTIGRAVITY!");
    }
}


// ==========================================================================
// INTERACTIVE LINE-ART SKETCH & ANNOTATION REFINEMENT ENGINE (BUD-E v1.5.1)
// ==========================================================================
let sketchCanvas = null;
let sketchCtx = null;
let sketchLayerMode = 'both';
let currentSketchVector = {
    outer: [],
    cutouts: [],
    parameters: {},
    complexNotch: null
};

function initSketchCanvas(W, H) {
    sketchCanvas = document.getElementById('cam-sketch-canvas');
    if (!sketchCanvas) return;
    sketchCanvas.width = W;
    sketchCanvas.height = H;
    sketchCtx = sketchCanvas.getContext('2d');
    sketchCtx.clearRect(0, 0, W, H);
}

function setSketchLayerMode(mode) {
    sketchLayerMode = mode;
    document.querySelectorAll('.cam-layer-row .cyber-mini-btn').forEach(b => b.classList.remove('active'));
    document.getElementById(`btn-layer-${mode}`)?.classList.add('active');

    const rectCanvas = document.getElementById('cam-rectified-canvas');
    const skCanvas = document.getElementById('cam-sketch-canvas');
    const holder = document.getElementById('markup-canvas-holder');

    if (mode === 'both') {
        if (rectCanvas) { rectCanvas.style.display = 'block'; rectCanvas.style.opacity = '0.65'; }
        if (skCanvas) { skCanvas.style.display = 'block'; }
        if (holder) { holder.style.background = '#000000'; }
    } else if (mode === 'photo') {
        if (rectCanvas) { rectCanvas.style.display = 'block'; rectCanvas.style.opacity = '1.0'; }
        if (skCanvas) { skCanvas.style.display = 'none'; }
    } else if (mode === 'sketch') {
        if (rectCanvas) { rectCanvas.style.display = 'none'; }
        if (skCanvas) { skCanvas.style.display = 'block'; }
        if (holder) { holder.style.background = '#040810'; }
    }
    showNotification(`LAYER MODE: ${mode.toUpperCase()}`);
}

function drawCalloutBadge(ctx, x, y, text) {
    ctx.save();
    ctx.strokeStyle = '#FFB300';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#FFB300';
    ctx.fill();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 25, y - 25);
    ctx.lineTo(x + 130, y - 25);
    ctx.stroke();

    ctx.fillStyle = 'rgba(10, 18, 30, 0.9)';
    ctx.strokeStyle = '#FFB300';
    ctx.lineWidth = 1;
    ctx.fillRect(x + 25, y - 40, 120, 20);
    ctx.strokeRect(x + 25, y - 40, 120, 20);

    ctx.fillStyle = '#FFDE80';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(text.slice(0, 18), x + 30, y - 26);
    ctx.restore();
}

function simplifyPolygon(points, tolerance) {
    if (!points || points.length <= 4) return points || [];
    function getSqSegDist(p, p1, p2) {
        let x = p1[0], y = p1[1], dx = p2[0] - x, dy = p2[1] - y;
        if (dx !== 0 || dy !== 0) {
            const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
            if (t > 1) { x = p2[0]; y = p2[1]; }
            else if (t > 0) { x += dx * t; y += dy * t; }
        }
        dx = p[0] - x; dy = p[1] - y;
        return dx * dx + dy * dy;
    }
    function rdp(pts, sqTol) {
        let maxSqDist = sqTol, index = -1;
        for (let i = 1; i < pts.length - 1; i++) {
            const d = getSqSegDist(pts[i], pts[0], pts[pts.length - 1]);
            if (d > maxSqDist) { index = i; maxSqDist = d; }
        }
        if (index > 0) {
            const left = rdp(pts.slice(0, index + 1), sqTol);
            const right = rdp(pts.slice(index), sqTol);
            return left.slice(0, left.length - 1).concat(right);
        }
        return [pts[0], pts[pts.length - 1]];
    }
    return rdp(points, tolerance * tolerance);
}

let sketchThreshold = 32;
let isMaskPreviewActive = false;

function adjustSketchThreshold(val) {
    sketchThreshold = Math.max(10, Math.min(100, parseFloat(val) || 32));
    const lbl = document.getElementById('sketch-threshold-val');
    if (lbl) lbl.innerText = Math.round(sketchThreshold);
    const rectCanvas = document.getElementById('cam-rectified-canvas');
    if (rectCanvas) {
        extractLineArtSketchFromCanvas(rectCanvas);
    }
}

function toggleMaskPreview() {
    isMaskPreviewActive = !isMaskPreviewActive;
    const btn = document.getElementById('btn-layer-mask');
    if (btn) btn.classList.toggle('active', isMaskPreviewActive);
    const rectCanvas = document.getElementById('cam-rectified-canvas');
    if (rectCanvas) {
        extractLineArtSketchFromCanvas(rectCanvas);
    }
    showNotification(`SILHOUETTE MASK PREVIEW: ${isMaskPreviewActive ? 'ACTIVE (PURE BLACK & WHITE)' : 'OFF'}`);
}

function extractLineArtSketchFromCanvas(canvas) {
    if (!canvas || !sketchCanvas || !sketchCtx) return;
    const W = canvas.width;
    const H = canvas.height;
    const ppi = RECTIFIED_PPI;
    const mmPerPx = 25.4 / ppi;

    // Step 1: Adaptive Paper Background Recalibration from Border Margin
    // Samples the outer 5% border of the rectified paper to measure ambient paper white
    const ctx = canvas.getContext('2d');
    const cornerW = Math.max(12, Math.round(W * 0.08));
    const cornerH = Math.max(12, Math.round(H * 0.08));

    const samplePatches = [
        ctx.getImageData(Math.round(W * 0.02), Math.round(H * 0.02), cornerW, cornerH).data,
        ctx.getImageData(W - cornerW - Math.round(W * 0.02), Math.round(H * 0.02), cornerW, cornerH).data,
        ctx.getImageData(Math.round(W * 0.02), H - cornerH - Math.round(H * 0.02), cornerW, cornerH).data,
        ctx.getImageData(W - cornerW - Math.round(W * 0.02), H - cornerH - Math.round(H * 0.02), cornerW, cornerH).data
    ];

    let bgR = 0, bgG = 0, bgB = 0, bgCount = 0;
    samplePatches.forEach(pData => {
        for (let i = 0; i < pData.length; i += 16) {
            bgR += pData[i];
            bgG += pData[i + 1];
            bgB += pData[i + 2];
            bgCount++;
        }
    });

    bgR = bgCount > 0 ? bgR / bgCount : 210;
    bgG = bgCount > 0 ? bgG / bgCount : 210;
    bgB = bgCount > 0 ? bgB / bgCount : 210;

    const bgSum = Math.max(1, bgR + bgG + bgB);
    const bgCr = bgR / bgSum;
    const bgCg = bgG / bgSum;
    const bgCb = bgB / bgSum;
    const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;

    // Step 2: Downsample rectified canvas for fast contour extraction
    const gridW = 240;
    const gridH = Math.round(240 * (H / W));
    const gridCanvas = document.createElement('canvas');
    gridCanvas.width = gridW;
    gridCanvas.height = gridH;
    const gCtx = gridCanvas.getContext('2d');
    gCtx.drawImage(canvas, 0, 0, gridW, gridH);

    const gData = gCtx.getImageData(0, 0, gridW, gridH).data;
    const rawMask = new Uint8Array(gridW * gridH);

    // Margin: ignore outer 4% of canvas where desk bleed or camera vignette occurs
    const marginX = Math.round(gridW * 0.04);
    const marginY = Math.round(gridH * 0.04);

    for (let gy = marginY; gy < gridH - marginY; gy++) {
        for (let gx = marginX; gx < gridW - marginX; gx++) {
            const idx = (gy * gridW + gx) * 4;
            const r = gData[idx];
            const g = gData[idx + 1];
            const b = gData[idx + 2];

            const sumC = Math.max(1, r + g + b);
            const cr = r / sumC;
            const cg = g / sumC;
            const cb = b / sumC;

            // Chromaticity distance from paper (Invariant to shadows!)
            const chromDist = Math.hypot(cr - bgCr, cg - bgCg, cb - bgCb);

            const dR = r - bgR;
            const dG = g - bgG;
            const dB = b - bgB;
            const colorDist = Math.hypot(dR, dG, dB);

            const maxC = Math.max(r, g, b);
            const minC = Math.min(r, g, b);
            const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const lumRatio = bgLum > 0 ? lum / bgLum : 1.0;

            // Shadow Rejection:
            // Cast shadows on white paper have low chromaticity shift (chromDist < 0.045),
            // low saturation (sat < 0.14), and moderate brightness (lumRatio > 0.35).
            const isCastShadow = (chromDist < 0.045 && sat < 0.14 && lumRatio > 0.35);

            // True physical object criteria:
            const isColored = (chromDist > 0.045 && colorDist > (sketchThreshold * 0.7));
            const isSaturated = (sat > 0.18 && colorDist > (sketchThreshold * 0.6));
            const isOpaqueDark = (lumRatio < 0.35 && colorDist > sketchThreshold);

            if (!isCastShadow && (isColored || isSaturated || isOpaqueDark)) {
                rawMask[gy * gridW + gx] = 1;
            }
        }
    }

    // Step 3: Keep ONLY the single largest connected blob (the physical object)
    // Completely eliminates all stray shadow specks, dust specks, and edge artifacts!
    const { cleanMask: objectMask, area: objPixelCount } = isolateLargestConnectedComponent(rawMask, gridW, gridH);

    const scaleX = W / gridW;
    const scaleY = H / gridH;

    let minX = gridW, maxX = 0, minY = gridH, maxY = 0;
    let detectedLength_mm = 0;
    let detectedWidth_mm = 0;
    let detectedRadius_mm = 0;
    let outerPolygon = [];
    let detectedNotch = null;

    if (objPixelCount > 60) {
        let sumX = 0, sumY = 0;
        for (let gy = 0; gy < gridH; gy++) {
            for (let gx = 0; gx < gridW; gx++) {
                if (objectMask[gy * gridW + gx] === 1) {
                    sumX += gx;
                    sumY += gy;
                    if (gx < minX) minX = gx;
                    if (gx > maxX) maxX = gx;
                    if (gy < minY) minY = gy;
                    if (gy > maxY) maxY = gy;
                }
            }
        }

        const cx = sumX / objPixelCount;
        const cy = sumY / objPixelCount;

        // Radial Ray-Marching Perimeter Extraction (Guaranteed continuous closed loop)
        const rawBoundary = [];
        const numRays = 72; // every 5 degrees
        const maxR = Math.hypot(gridW, gridH);

        for (let i = 0; i < numRays; i++) {
            const theta = (i / numRays) * Math.PI * 2;
            const cosT = Math.cos(theta);
            const sinT = Math.sin(theta);
            let edgeX = cx, edgeY = cy;

            for (let r = 1; r < maxR; r++) {
                const px = Math.round(cx + r * cosT);
                const py = Math.round(cy + r * sinT);
                if (px < 0 || px >= gridW || py < 0 || py >= gridH || objectMask[py * gridW + px] === 0) {
                    break;
                }
                edgeX = px;
                edgeY = py;
            }
            rawBoundary.push([edgeX * scaleX, edgeY * scaleY]);
        }

        // Simplify boundary with RDP
        outerPolygon = simplifyPolygon(rawBoundary, 3.5);

        const realW_px = (maxX - minX) * scaleX;
        const realH_px = (maxY - minY) * scaleY;
        detectedLength_mm = Math.round((Math.max(realW_px, realH_px) * mmPerPx) * 10) / 10;
        detectedWidth_mm = Math.round((Math.min(realW_px, realH_px) * mmPerPx) * 10) / 10;
        detectedRadius_mm = Math.min(8.0, Math.round((detectedWidth_mm * 0.15) * 10) / 10);

        // Real Internal Hole / Cutout Loop Detection
        // Find 0s that are strictly enclosed inside the object
        const isOutside = new Uint8Array(gridW * gridH);
        const q = [];
        for (let x = 0; x < gridW; x++) {
            if (objectMask[x] === 0) { isOutside[x] = 1; q.push(x); }
            const bIdx = (gridH - 1) * gridW + x;
            if (objectMask[bIdx] === 0) { isOutside[bIdx] = 1; q.push(bIdx); }
        }
        for (let y = 0; y < gridH; y++) {
            const lIdx = y * gridW;
            if (objectMask[lIdx] === 0 && isOutside[lIdx] === 0) { isOutside[lIdx] = 1; q.push(lIdx); }
            const rIdx = y * gridW + (gridW - 1);
            if (objectMask[rIdx] === 0 && isOutside[rIdx] === 0) { isOutside[rIdx] = 1; q.push(rIdx); }
        }

        let qHead = 0;
        while (qHead < q.length) {
            const idx = q[qHead++];
            const x = idx % gridW;
            const y = Math.floor(idx / gridW);
            const nbrs = [
                x > 0 ? idx - 1 : -1,
                x < gridW - 1 ? idx + 1 : -1,
                y > 0 ? idx - gridW : -1,
                y < gridH - 1 ? idx + gridW : -1
            ];
            for (let n of nbrs) {
                if (n !== -1 && objectMask[n] === 0 && isOutside[n] === 0) {
                    isOutside[n] = 1;
                    q.push(n);
                }
            }
        }

        // Internal Hole / Cutout Loop Detection:
        // Check for enclosed background (0s enclosed by 1s) OR accent color (e.g. orange carabiner rim r - b > 25)
        let holeSumX = 0, holeSumY = 0, holeCount = 0;
        for (let gy = minY; gy <= maxY; gy++) {
            for (let gx = minX; gx <= maxX; gx++) {
                const idx = gy * gridW + gx;
                const pIdx = idx * 4;
                const r = gData[pIdx];
                const g = gData[pIdx + 1];
                const b = gData[pIdx + 2];

                const isEnclosedPaper = (objectMask[idx] === 0 && isOutside[idx] === 0);
                const isAccentCutout = (objectMask[idx] === 1 && (r - b > 25 && r > 115));

                if (isEnclosedPaper || isAccentCutout) {
                    holeSumX += gx;
                    holeSumY += gy;
                    holeCount++;
                }
            }
        }

        // If a real physical hole is detected (> 8 grid pixels, e.g. carabiner hole)
        if (holeCount > 8) {
            const hx = holeSumX / holeCount;
            const hy = holeSumY / holeCount;
            const rawHoleBoundary = [];
            for (let i = 0; i < 24; i++) {
                const theta = (i / 24) * Math.PI * 2;
                const cosT = Math.cos(theta);
                const sinT = Math.sin(theta);
                let edgeX = hx, edgeY = hy;
                for (let r = 1; r < 50; r++) {
                    const px = Math.round(hx + r * cosT);
                    const py = Math.round(hy + r * sinT);
                    if (px < 0 || px >= gridW || py < 0 || py >= gridH) break;
                    const pIdx = (py * gridW + px) * 4;
                    const pr = gData[pIdx];
                    const pg = gData[pIdx + 1];
                    const pb = gData[pIdx + 2];
                    // Exit when hitting normal blue body plastic
                    const isBody = (objectMask[py * gridW + px] === 1 && pb - pr > 10);
                    if (isBody) {
                        break;
                    }
                    edgeX = px;
                    edgeY = py;
                }
                rawHoleBoundary.push([edgeX * scaleX, edgeY * scaleY]);
            }
            detectedNotch = simplifyPolygon(rawHoleBoundary, 2.5);
            showNotification(`✓ ISOLATED OBJECT + INTERNAL CUTOUT (${detectedLength_mm}mm × ${detectedWidth_mm}mm)`);
        } else {
            detectedNotch = null;
            showNotification(`✓ SILHOUETTE TRACED: ${detectedLength_mm}mm × ${detectedWidth_mm}mm`);
        }
        currentSketchVector.parameters = {
            length: { value: detectedLength_mm, override: detectedLength_mm, unit: "mm", comment: "Optical length" },
            width: { value: detectedWidth_mm, override: detectedWidth_mm, unit: "mm", comment: "Optical width" },
            thickness: { value: 20.0, override: 20.0, unit: "mm", comment: "Estimated depth" },
            corner_radius: { value: detectedRadius_mm, override: detectedRadius_mm, unit: "mm", comment: "Corner radius" }
        };
        currentSketchVector.outer = outerPolygon;
        currentSketchVector.complexNotch = detectedNotch;
    } else {
        outerPolygon = [];
        detectedNotch = null;
        currentSketchVector.outer = [];
        currentSketchVector.complexNotch = null;
        currentSketchVector.parameters = {};
        showNotification("NO OBJECT DETECTED // ADJUST THRESHOLD SLIDER OR CHECK CONTRAST");
    }

    // If mask preview is active, render the binary mask directly
    if (isMaskPreviewActive) {
        renderBinaryMaskPreview(objectMask, gridW, gridH, W, H);
    } else {
        renderSketchOverlay();
    }
}

function renderBinaryMaskPreview(mask, gW, gH, outW, outH) {
    if (!sketchCanvas || !sketchCtx) return;
    const ctx = sketchCtx;
    ctx.clearRect(0, 0, outW, outH);

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = gW;
    maskCanvas.height = gH;
    const mCtx = maskCanvas.getContext('2d');
    const imgData = mCtx.createImageData(gW, gH);
    const d = imgData.data;

    for (let i = 0; i < mask.length; i++) {
        const p = i * 4;
        if (mask[i] === 1) {
            d[p] = 0;
            d[p + 1] = 240;
            d[p + 2] = 255;
            d[p + 3] = 220;
        } else {
            d[p] = 0;
            d[p + 1] = 0;
            d[p + 2] = 0;
            d[p + 3] = 160;
        }
    }
    mCtx.putImageData(imgData, 0, 0);

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(maskCanvas, 0, 0, outW, outH);

    ctx.strokeStyle = '#00FF88';
    ctx.lineWidth = 2.0;
    const out = currentSketchVector.outer;
    if (out && out.length >= 3) {
        ctx.beginPath();
        ctx.moveTo(out[0][0], out[0][1]);
        for (let i = 1; i < out.length; i++) ctx.lineTo(out[i][0], out[i][1]);
        ctx.closePath();
        ctx.stroke();
    }
    ctx.restore();
}

function renderSketchOverlay() {
    if (!sketchCanvas || !sketchCtx) return;
    const ctx = sketchCtx;
    const W = sketchCanvas.width;
    const H = sketchCanvas.height;
    ctx.clearRect(0, 0, W, H);

    // 1. Draw outer boundary with glowing neon cyan vector lines
    ctx.save();
    ctx.shadowColor = '#00F0FF';
    ctx.shadowBlur = 10;
    ctx.strokeStyle = '#00F0FF';
    ctx.lineWidth = 2.5;

    const out = currentSketchVector.outer;
    if (out && out.length >= 3) {
        ctx.beginPath();
        ctx.moveTo(out[0][0], out[0][1]);
        for (let i = 1; i < out.length; i++) {
            ctx.lineTo(out[i][0], out[i][1]);
        }
        ctx.closePath();
        ctx.stroke();
    }
    ctx.restore();

    // 2. Draw Complex Cutout Notch (Orange/Gold Glow)
    const notch = currentSketchVector.complexNotch;
    if (notch && notch.length >= 3) {
        ctx.save();
        ctx.shadowColor = '#FFB300';
        ctx.shadowBlur = 8;
        ctx.strokeStyle = '#FFB300';
        ctx.fillStyle = 'rgba(255, 179, 0, 0.25)';
        ctx.lineWidth = 2.0;

        ctx.beginPath();
        ctx.moveTo(notch[0][0], notch[0][1]);
        for (let i = 1; i < notch.length; i++) {
            ctx.lineTo(notch[i][0], notch[i][1]);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FFDE80';
        ctx.font = 'bold 10px monospace';
        ctx.shadowBlur = 0;
        ctx.fillText("CLIP NOTCH", notch[0][0] - 25, notch[0][1] - 8);
        ctx.restore();
    }

    // 3. Draw Dimension Indicator Overlays (Green)
    ctx.save();
    ctx.strokeStyle = '#00FF88';
    ctx.fillStyle = '#00FF88';
    ctx.lineWidth = 1.2;
    ctx.font = 'bold 11px monospace';

    const p = currentSketchVector.parameters;
    if (out && out.length >= 3) {
        let bMinX = Infinity, bMaxX = -Infinity, bMinY = Infinity, bMaxY = -Infinity;
        for (let pt of out) {
            if (pt[0] < bMinX) bMinX = pt[0];
            if (pt[0] > bMaxX) bMaxX = pt[0];
            if (pt[1] < bMinY) bMinY = pt[1];
            if (pt[1] > bMaxY) bMaxY = pt[1];
        }
        ctx.fillText(`L: ${p.case_length.toFixed(1)}mm`, (bMinX + bMaxX) / 2 - 30, Math.min(H - 8, bMaxY + 22));
        ctx.fillText(`W: ${p.case_width.toFixed(1)}mm`, Math.max(8, bMinX - 60), (bMinY + bMaxY) / 2);
    } else {
        ctx.fillText(`L: ${p.case_length.toFixed(1)}mm`, W / 2 - 30, H - 8);
        ctx.fillText(`W: ${p.case_width.toFixed(1)}mm`, 8, H / 2);
    }
    ctx.restore();
}

function refineSketchWithAnnotations() {
    showNotification("REFRESHING SKETCH WITH USER ANNOTATIONS...");

    if (markupCanvas && markupCtx) {
        const W = markupCanvas.width;
        const H = markupCanvas.height;
        const mData = markupCtx.getImageData(0, 0, W, H).data;

        let sumX = 0, sumY = 0, count = 0;
        let minX = W, maxX = 0, minY = H, maxY = 0;

        // Sample drawn pixels from user markup
        for (let y = 0; y < H; y += 2) {
            for (let x = 0; x < W; x += 2) {
                const idx = (y * W + x) * 4;
                if (mData[idx + 3] > 30) {
                    sumX += x;
                    sumY += y;
                    count++;
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
        }

        if (count > 15) {
            const cx = sumX / count;
            const cy = sumY / count;

            // Extract radial perimeter of user's annotation
            const numRays = 24;
            const maxR = Math.max(15, Math.hypot(maxX - minX, maxY - minY) * 0.7);
            const userNotch = [];

            for (let i = 0; i < numRays; i++) {
                const theta = (i / numRays) * Math.PI * 2;
                const cosT = Math.cos(theta);
                const sinT = Math.sin(theta);
                let edgeX = cx, edgeY = cy;

                for (let r = 2; r < maxR; r += 2) {
                    const px = Math.round(cx + r * cosT);
                    const py = Math.round(cy + r * sinT);
                    if (px < 0 || px >= W || py < 0 || py >= H) break;
                    const pIdx = (py * W + px) * 4;
                    if (mData[pIdx + 3] > 30) {
                        edgeX = px;
                        edgeY = py;
                    }
                }
                userNotch.push([edgeX, edgeY]);
            }

            currentSketchVector.complexNotch = simplifyPolygon(userNotch, 2.0);
            showNotification(`✓ INCORPORATED USER MARKUP AS CUTOUT AT (${Math.round(cx)}, ${Math.round(cy)})`);
        } else {
            showNotification("NO MARKUP DETECTED // TIP: Draw or circle the notch with the Pen or Highlight tool");
        }
    }
    renderSketchOverlay();
}

async function identifyObjectWithAI() {
    const rectCanvas = document.getElementById('cam-rectified-canvas');
    if (!rectCanvas) {
        showNotification("NO IMAGE CAPTURED // SNAP PHOTO FIRST");
        return;
    }

    const aiBtn = document.getElementById('btn-ai-spec-match');
    if (aiBtn) aiBtn.innerHTML = '<span class="action-icon">⏳</span><span>IDENTIFYING...</span>';
    showNotification("🤖 IDENTIFYING OBJECT MAKE & MODEL WITH VISION AI...");

    try {
        const p = currentSketchVector.parameters || {};
        const payload = {
            image: rectCanvas.toDataURL('image/jpeg', 0.8),
            detected_length: p.case_length,
            detected_width: p.case_width,
            has_notch: Boolean(currentSketchVector.complexNotch)
        };

        const res = await fetch(`${API_BASE}/vision/identify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();

        if (data && data.status === 'ok' && data.spec && data.spec.identified) {
            const spec = data.spec;
            const dims = spec.nominal_dimensions || {};
            const nomL = dims.length_mm || p.case_length;
            const nomW = dims.width_mm || p.case_width;
            const nomT = dims.thickness_mm || p.case_thickness || 8.8;
            const nomR = dims.corner_radius_mm || p.corner_radius || 9.5;

            const msg = `🤖 IDENTIFIED: ${spec.manufacturer} ${spec.model}\n\nOfficial Factory Nominal Specs:\n• Length: ${nomL} mm (Vision detected: ${p.case_length} mm)\n• Width: ${nomW} mm (Vision detected: ${p.case_width} mm)\n• Thickness: ${nomT} mm\n• Corner Radius: ${nomR} mm\n\nSnap blueprint and 3D solid to official manufacturer CAD specifications?`;
            
            if (confirm(msg)) {
                currentSketchVector.parameters.case_length = nomL;
                currentSketchVector.parameters.case_width = nomW;
                currentSketchVector.parameters.case_thickness = nomT;
                currentSketchVector.parameters.corner_radius = nomR;
                currentSketchVector.officialModel = `${spec.manufacturer} ${spec.model}`;

                // Sync directly into blueprint
                convertSketchToBlueprint();
                showNotification(`✓ SNAPPED TO OFFICIAL ${spec.manufacturer.toUpperCase()} NOMINAL SPECS!`);
            } else {
                showNotification("KEPT LIVE VISION MEASUREMENTS");
            }
        } else {
            showNotification("AI IDENTIFIER: Object brand not recognized. Using physical vision measurements.");
        }
    } catch(e) {
        console.warn("[AI SPEC] Identification error:", e);
        showNotification("AI SPEC MATCH: Unable to reach vision model. Using physical measurements.");
    } finally {
        if (aiBtn) aiBtn.innerHTML = '<span class="action-icon">🤖</span><span>AI SPEC MATCH</span>';
    }
}

function convertSketchToBlueprint() {
    showNotification("CONVERTING VERIFIED LINE-ART TO BLUEPRINT...");

    const ppi = RECTIFIED_PPI;
    const mmPerPx = 25.4 / ppi;

    let bMinX = Infinity, bMaxX = -Infinity, bMinY = Infinity, bMaxY = -Infinity;
    (currentSketchVector.outer || []).forEach(pt => {
        if (pt[0] < bMinX) bMinX = pt[0];
        if (pt[0] > bMaxX) bMaxX = pt[0];
        if (pt[1] < bMinY) bMinY = pt[1];
        if (pt[1] > bMaxY) bMaxY = pt[1];
    });
    const cx = isFinite(bMinX) ? (bMinX + bMaxX) / 2 : 0;
    const cy = isFinite(bMinY) ? (bMinY + bMaxY) / 2 : 0;

    const notchMm = (currentSketchVector.complexNotch && currentSketchVector.complexNotch.length >= 3)
        ? currentSketchVector.complexNotch.map(pt => [
            Math.round(((pt[0] - cx) * mmPerPx) * 10) / 10,
            Math.round(((cy - pt[1]) * mmPerPx) * 10) / 10
        ])
        : null;

    const p = currentSketchVector.parameters || {};
    blueprintState.parameters = {};
    if (Object.keys(p).length > 0) {
        Object.entries(p).forEach(([k, item]) => {
            if (typeof item === 'object' && item !== null && item.value !== undefined) {
                blueprintState.parameters[k] = { ...item };
            } else if (typeof item === 'number') {
                blueprintState.parameters[k] = { value: item, override: item, unit: "mm", comment: "Optical measurement" };
            }
        });
    } else {
        const measuredL = isFinite(bMaxX - bMinX) ? Math.round((bMaxX - bMinX) * mmPerPx * 10) / 10 : 50.0;
        const measuredW = isFinite(bMaxY - bMinY) ? Math.round((bMaxY - bMinY) * mmPerPx * 10) / 10 : 30.0;
        blueprintState.parameters = {
            length: { value: measuredL, override: measuredL, unit: "mm", comment: "Measured length" },
            width: { value: measuredW, override: measuredW, unit: "mm", comment: "Measured width" },
            thickness: { value: 20.0, override: 20.0, unit: "mm", comment: "Estimated depth" }
        };
    }

    blueprintState.complexCutout = notchMm;
    blueprintState.features = [
        {
            type: "base_extrude",
            profile: "rounded_rectangle",
            plane: "XY",
            params: { length: "case_length", width: "case_width", radius: "corner_radius" },
            depth: "case_thickness"
        }
    ];

    if (notchMm && notchMm.length >= 3) {
        blueprintState.features.push({
            type: "complex_cutout",
            plane: "XY",
            points: notchMm,
            depth: "case_thickness"
        });
    }

    activateWidgetStage('blueprint', 'BUILD');
    initBlueprintStage();
    showNotification("✓ BLUEPRINT & 3D SOLID READY FOR FINAL REVIEW");
}

async function exportDirectToBambu() {
    showNotification("🖨️ EXTRUDING 3D SOLID & SENDING TO BAMBU STUDIO...");
    const statusEl = document.getElementById('blueprint-status-text');
    if (statusEl) statusEl.innerText = "GENERATING 3D STL AND LAUNCHING BAMBU STUDIO...";

    const L = blueprintState.parameters.case_length?.override || 96.0;
    const W = blueprintState.parameters.case_width?.override || 52.0;
    const R = blueprintState.parameters.corner_radius?.override || 8.0;
    const T = blueprintState.parameters.case_thickness?.override || 8.8;

    const outerPoly = [
        [-L/2 + R, -W/2], [L/2 - R, -W/2],
        [L/2, -W/2 + R], [L/2, W/2 - R],
        [L/2 - R, W/2], [-L/2 + R, W/2],
        [-L/2, W/2 - R], [-L/2, -W/2 + R]
    ];

    const cutouts = blueprintState.complexCutout ? [blueprintState.complexCutout] : [];

    try {
        const res = await fetch(`${API_BASE}/fabrication/bambu-direct`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                outer_polygon: outerPoly,
                cutout_polygons: cutouts,
                thickness: T,
                parameters: blueprintState.parameters
            })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
            const msg = data.launched ? "✓ LAUNCHED BAMBU STUDIO WITH 3D MODEL!" : `✓ SAVED STL FILE: ${data.file}`;
            showNotification(msg);
            if (statusEl) statusEl.innerText = msg;
        } else {
            showNotification("⚠️ BAMBU EXPORT NOTICE: " + (data.error || "Check backend"));
        }
    } catch(e) {
        console.error("[FAB] Bambu direct error:", e);
        showNotification("BAMBU TRIGGER ERROR (Check backend)");
    }
}

async function sendDirectToXTool() {
    showNotification("⚡ EXPORTING 2D CUT PATH TO XTOOL LASER...");
    const statusEl = document.getElementById('blueprint-status-text');
    if (statusEl) statusEl.innerText = "DISPATCHING 2D CUT VECTORS TO XTOOL LASER...";

    const L = blueprintState.parameters.case_length?.override || 96.0;
    const W = blueprintState.parameters.case_width?.override || 52.0;
    const R = blueprintState.parameters.corner_radius?.override || 8.0;

    const outerPoly = [
        [-L/2 + R, -W/2], [L/2 - R, -W/2],
        [L/2, -W/2 + R], [L/2, W/2 - R],
        [L/2 - R, W/2], [-L/2 + R, W/2],
        [-L/2, W/2 - R], [-L/2, -W/2 + R]
    ];

    const cutouts = blueprintState.complexCutout ? [blueprintState.complexCutout] : [];

    try {
        const res = await fetch(`${API_BASE}/fabrication/xtool-direct`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                outer_polygon: outerPoly,
                cutout_polygons: cutouts
            })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
            const msg = data.launched ? "✓ OPENED IN XTOOL CREATIVE SPACE!" : `✓ SAVED LASER SVG: ${data.file}`;
            showNotification(msg);
            if (statusEl) statusEl.innerText = msg;
        } else {
            showNotification("⚠️ XTOOL NOTICE: " + (data.error || "Check backend"));
        }
    } catch(e) {
        console.error("[FAB] xTool direct error:", e);
        showNotification("XTOOL TRIGGER ERROR (Check backend)");
    }
}
