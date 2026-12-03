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

    // Guard: Do not wipe or re-render if CAD Sequential Caliper Mode is active
    if (typeof caliperModeState !== 'undefined' && caliperModeState.cad && caliperModeState.cad.active) {
        return;
    }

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
    version: "2.2.0",
    activeModule: "build",
    lastActiveWidgets: {
        "build": "blueprint",
        "system": "assistant"
    },
    modules: [
        {
            id: "build",
            name: "BUILD",
            icon: "📐",
            widgets: ["blueprint", "cam", "cad", "calc"]
        },
        {
            id: "system",
            name: "SYSTEM",
            icon: "⚙️",
            widgets: ["assistant", "settings", "configure"]
        }
    ],
    widgetRegistry: {
        "blueprint": { name: "BLUEPRINT", icon: "📋", stageId: "stage-blueprint" },
        "cam": { name: "DESK CAM", icon: "📹", stageId: "stage-camera" },
        "cad": { name: "CAD", icon: "📐", stageId: "stage-cad" },
        "calc": { name: "CALC", icon: "🧮", stageId: "stage-calc" },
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
            if (parsed && parsed.version === "2.2.0" && parsed.modules && parsed.modules[0].widgets.includes("blueprint")) {
                workspaceConfig = parsed;
                workspaceConfig.widgetRegistry = { ...DEFAULT_WORKSPACE_CONFIG.widgetRegistry, ...(workspaceConfig.widgetRegistry || {}) };
                return;
            }
        }
    } catch (e) {
        console.warn("[WORKSPACE] Failed to parse stored workspace config:", e);
    }
    // Clean migration to v2.2.0 (Removed 3D View widget, Notepad, and Gemini API config)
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
    // Auto-disarm native Caliper Receiver when leaving an active Caliper Mode stage
    if (typeof syncCaliperReceiverForStage === 'function') {
        syncCaliperReceiverForStage(widgetId);
    }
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
    copyToWindowsClipboard(targetUrl, `LAN URL COPIED: ${targetUrl}`);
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
    const keyEl = document.getElementById('stage-cfg-gemini-key');
    const modelEl = document.getElementById('stage-cfg-model-select');
    const locEl = document.getElementById('stage-cfg-location');
    const key = keyEl ? keyEl.value.trim() : "";
    const model = modelEl ? modelEl.value : "";
    const loc = locEl ? locEl.value.trim() : "";
    const fHost = (document.getElementById('stage-cfg-fusion-host') || {}).value || "";
    const fPort = (document.getElementById('stage-cfg-fusion-port') || {}).value || "";

    const payload = { location: loc };
    if (model) payload.model = model;
    if (key) payload.gemini_api_key = key;
    if (fHost.trim()) payload.fusion_host = fHost.trim();
    if (fPort.trim()) payload.fusion_port = fPort.trim();

    try {
        const res = await fetch(`${API_BASE}/config`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        await res.json();
        showNotification("💾 WORKSHOP SETTINGS SAVED!");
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

async function copyToWindowsClipboard(text, successMsg = "📋 COPIED TO WINDOWS CLIPBOARD") {
    let copied = false;
    // 1. Primary: Native Windows Clipboard via Bud-E Backend (works inside iCUE iframes!)
    try {
        const res = await fetch(`${API_BASE}/clipboard/copy`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: text })
        });
        if (res.ok) {
            const data = await res.json();
            if (data.status === 'ok') copied = true;
        }
    } catch (e) {
        console.warn("[CLIPBOARD] Native backend copy failed, trying browser API:", e);
    }

    // 2. Fallback: Browser Clipboard API (when not blocked by iframe permissions policy)
    if (!copied) {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
                copied = true;
            }
        } catch (e) {
            console.warn("[CLIPBOARD] Browser clipboard blocked:", e);
        }
    }

    if (copied) {
        showNotification(successMsg);
    } else {
        showNotification("CLIPBOARD ERROR: Could not write to clipboard");
    }
    return copied;
}

async function enableEdgeTyping() {
    showNotification("⌨️ UNLOCKING KEYBOARD FOR XENEON EDGE...");
    try {
        const res = await fetch(`${API_BASE}/edge/focus-typing`, { method: 'POST' });
        const data = await res.json();
        if (data.status === 'ok') {
            showNotification("⌨️ KEYBOARD READY ON EDGE! Click Antigravity & type (auto-locks when you click main screen)");
        } else {
            showNotification(`EDGE TYPING ERROR: ${data.error || 'Unknown error'}`);
        }
    } catch (e) {
        console.error("[EDGE-TYPE] Failed to unlock typing:", e);
        showNotification(`EDGE TYPING ERROR: ${e.message}`);
    }
}

async function copyHandoffInstructions() {
    console.log("[BUD-E HUD] Copying Bud-E handoff instructions to clipboard...");
    await copyToWindowsClipboard(
        BUD_E_HANDOFF_INSTRUCTIONS,
        "📋 COPIED HANDOFF INSTRUCTIONS! Paste into Antigravity (Ctrl+V)"
    );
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
    // Length conversions
    if (fromUnit === 'mm' && toUnit === 'in') res = val / 25.4;
    else if (fromUnit === 'in' && toUnit === 'mm') res = val * 25.4;
    else if (fromUnit === 'cm' && toUnit === 'in') res = val / 2.54;
    else if (fromUnit === 'in' && toUnit === 'cm') res = val * 2.54;
    else if (fromUnit === 'mm' && toUnit === 'cm') res = val / 10.0;
    else if (fromUnit === 'cm' && toUnit === 'mm') res = val * 10.0;
    // Weight conversions
    else if (fromUnit === 'g' && toUnit === 'oz') res = val / 28.349523125;
    else if (fromUnit === 'oz' && toUnit === 'g') res = val * 28.349523125;
    else if (fromUnit === 'g' && toUnit === 'lb') res = val / 453.59237;
    else if (fromUnit === 'lb' && toUnit === 'g') res = val * 453.59237;
    else if (fromUnit === 'kg' && toUnit === 'lb') res = val * 2.2046226218;
    else if (fromUnit === 'lb' && toUnit === 'kg') res = val / 2.2046226218;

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
        const keyEl = document.getElementById('cfg-gemini-key');
        const modelEl = document.getElementById('cfg-model-select');
        const locEl = document.getElementById('cfg-location');
        if (keyEl && data.masked_key) keyEl.placeholder = `Current Key: ${data.masked_key}`;
        if (modelEl && data.model) modelEl.value = data.model;
        if (locEl && data.location) locEl.value = data.location;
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
    const keyEl = document.getElementById('cfg-gemini-key');
    const modelEl = document.getElementById('cfg-model-select');
    const locEl = document.getElementById('cfg-location');
    const key = keyEl ? keyEl.value.trim() : "";
    const model = modelEl ? modelEl.value : "";
    const loc = locEl ? locEl.value.trim() : "";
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
    const isVertical = window.innerHeight > window.innerWidth;
    if (isVertical || saved === 'portrait') {
        const container = document.querySelector('.deck-container');
        if (container) container.classList.add('portrait-mode');
        const btn = document.getElementById('orient-toggle-btn');
        if (btn) btn.innerText = "💻 WIDE";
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

    const stopDraw = () => {
        if (isDrawing) {
            isDrawing = false;
            syncBudeNotepadToServer(false);
        }
    };
    canvas.addEventListener('pointerup', stopDraw);
    canvas.addEventListener('pointercancel', stopDraw);
}

function resizeStylusCanvas() {
    const canvas = document.getElementById('stylus-canvas');
    if (!canvas || !canvas.parentElement) return;
    const newW = canvas.parentElement.clientWidth || 300;
    const newH = canvas.parentElement.clientHeight || 280;
    if (canvas.width === newW && canvas.height === newH) return;
    let snapshot = null;
    if (canvas.width > 0 && canvas.height > 0) {
        snapshot = document.createElement('canvas');
        snapshot.width = canvas.width;
        snapshot.height = canvas.height;
        snapshot.getContext('2d').drawImage(canvas, 0, 0);
    }
    canvas.width = newW;
    canvas.height = newH;
    if (snapshot && stylusCtx) {
        stylusCtx.drawImage(snapshot, 0, 0);
    }
}

function clearNotepad() {
    const canvas = document.getElementById('stylus-canvas');
    if (canvas && stylusCtx) {
        stylusCtx.clearRect(0, 0, canvas.width, canvas.height);
        showNotification("STYLUS DRAFTING PAD CLEARED");
    }
    fetch(`${API_BASE}/notepad/clear`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
}

async function syncBudeNotepadToServer(notify = true) {
    const canvas = document.getElementById('stylus-canvas');
    const textarea = document.getElementById('notepad-textarea');
    const payload = { source: 'bude_notepad' };
    if (canvas && canvas.width > 0 && canvas.height > 0) {
        const off = document.createElement('canvas');
        off.width = canvas.width;
        off.height = canvas.height;
        const octx = off.getContext('2d');
        octx.fillStyle = '#020612';
        octx.fillRect(0, 0, off.width, off.height);
        octx.drawImage(canvas, 0, 0);
        payload.image = off.toDataURL('image/png');
    }
    if (textarea) payload.text = textarea.value || '';
    try {
        const res = await fetch(`${API_BASE}/notepad/sync`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (notify) {
            showNotification(res.ok ? "NOTEPAD SYNCED TO ANTIGRAVITY" : "NOTEPAD SYNC FAILED");
        }
    } catch (e) {
        if (notify) showNotification("NOTEPAD SYNC ERROR");
    }
}

async function sendNotepadToAntigravity() {
    await syncBudeNotepadToServer(true);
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

// Native Backend Camera Bridge State (Bypasses iCUE iFrame getUserMedia permission block)
let useBackendCameraBridge = false;
let backendCamLoopActive = false;
let backendCamToken = 0;

function stopBackendCamLoop(releaseHardware = false) {
    backendCamLoopActive = false;
    backendCamToken++;
    if (releaseHardware && useBackendCameraBridge) {
        fetch(`${API_BASE}/camera/stop`).catch(() => {});
    }
}

function drawSourceFrameWithPTZ(sourceEl, vW, vH) {
    deskCamDisplayCanvas = document.getElementById('desk-cam-display-canvas');
    if (!deskCamDisplayCanvas || !vW || !vH) return;
    if (!deskCamDisplayCtx) deskCamDisplayCtx = deskCamDisplayCanvas.getContext('2d');

    const isSwapped = (deskCamRotation === 90 || deskCamRotation === 270);
    const targetW = isSwapped ? vH : vW;
    const targetH = isSwapped ? vW : vH;

    if (deskCamDisplayCanvas.width !== targetW || deskCamDisplayCanvas.height !== targetH) {
        deskCamDisplayCanvas.width = targetW;
        deskCamDisplayCanvas.height = targetH;
    }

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
    deskCamDisplayCtx.drawImage(sourceEl, srcX, srcY, cropW, cropH, -vW / 2, -vH / 2, vW, vH);
    deskCamDisplayCtx.restore();
}

async function startBackendCamLoop() {
    stopBackendCamLoop(false);
    backendCamLoopActive = true;
    const myToken = backendCamToken;
    const warningEl = document.getElementById('cam-black-warning');
    const statusPill = document.getElementById('cam-stream-status');
    if (statusPill) {
        statusPill.innerText = "CONNECTING TO OVERHEAD CAMERA...";
        statusPill.style.borderColor = "var(--border-cyan)";
        statusPill.style.color = "var(--border-cyan)";
    }

    while (backendCamLoopActive && myToken === backendCamToken) {
        const camStage = document.getElementById('stage-camera');
        const feedContainer = document.getElementById('cam-feed-container');
        if (!camStage || !camStage.classList.contains('active') || !feedContainer || feedContainer.style.display === 'none') {
            backendCamLoopActive = false;
            fetch(`${API_BASE}/camera/stop`).catch(() => {});
            break;
        }

        try {
            const devObj = availableVideoDevices[activeVideoDeviceIndex];
            const camIdx = devObj ? devObj.backendIndex : 0;
            const res = await fetch(`${API_BASE}/camera/frame?idx=${camIdx}&t=${Date.now()}`);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const blob = await res.blob();
            if (!backendCamLoopActive || myToken !== backendCamToken) break;

            const bitmap = await createImageBitmap(blob);
            drawSourceFrameWithPTZ(bitmap, bitmap.width, bitmap.height);
            bitmap.close();

            const now = performance.now();
            if (now - lastBlackFrameCheckTime > 900) {
                lastBlackFrameCheckTime = now;
                checkBlackFrameAndAlert(deskCamDisplayCtx, deskCamDisplayCanvas.width, deskCamDisplayCanvas.height, warningEl, statusPill);
            }
        } catch (err) {
            if (statusPill && backendCamLoopActive) {
                statusPill.innerText = `⚠️ CAMERA STANDBY (${err.message}) — TAP RESTART`;
                statusPill.style.borderColor = "#FF9900";
                statusPill.style.color = "#FFB300";
            }
            await new Promise(r => setTimeout(r, 800));
            continue;
        }
        await new Promise(r => setTimeout(r, 45));
    }
}

async function initBackendCameraDevices() {
    try {
        const res = await fetch(`${API_BASE}/camera/devices`);
        if (!res.ok) return false;
        const data = await res.json();
        if (data.status === 'ok' && Array.isArray(data.devices) && data.devices.length > 0) {
            useBackendCameraBridge = true;
            availableVideoDevices = data.devices.map(d => ({
                deviceId: String(d.index),
                backendIndex: d.index,
                label: d.name
            }));

            const select = document.getElementById('desk-cam-device-select');
            if (select) {
                select.innerHTML = '';
                availableVideoDevices.forEach((dev, idx) => {
                    const opt = document.createElement('option');
                    opt.value = dev.deviceId;
                    opt.innerText = `${idx + 1}: ${dev.label}`;
                    select.appendChild(opt);
                });
            }

            // Prefer NexiGo / HD Webcam / USB overhead camera
            const prefIdx = availableVideoDevices.findIndex(d => {
                const l = (d.label || "").toLowerCase();
                return l.includes('nexigo') || l.includes('hd webcam') || l.includes('usb') || l.includes('overhead');
            });
            activeVideoDeviceIndex = prefIdx !== -1 ? prefIdx : 0;
            if (select) select.selectedIndex = activeVideoDeviceIndex;
            console.log("[DESK CAM] Using Native Windows Camera Bridge:", availableVideoDevices);
            return true;
        }
    } catch (e) {
        console.warn("[DESK CAM] Native backend camera bridge unavailable, falling back to browser mediaDevices:", e);
    }
    useBackendCameraBridge = false;
    return false;
}

async function initDeskCam() {
    deskCamVideo = document.getElementById('desk-cam-video');
    deskCamDisplayCanvas = document.getElementById('desk-cam-display-canvas');
    deskCamCalibCanvas = document.getElementById('cam-calibration-canvas');
    if (!deskCamDisplayCanvas) return;

    deskCamDisplayCtx = deskCamDisplayCanvas.getContext('2d');
    if (deskCamCalibCanvas) {
        deskCamCalibCtx = deskCamCalibCanvas.getContext('2d');
    }

    const mirrorBtn = document.getElementById('btn-mirror-cam');
    if (mirrorBtn) mirrorBtn.classList.toggle('active', isDeskCamMirrored);
    updateRotateButtonLabel();

    setupCropInteraction();
    setupMarkupInteraction();

    // Primary: Native Windows Backend Camera Bridge (works inside Corsair iCUE iframe!)
    const bridgeReady = await initBackendCameraDevices();
    if (bridgeReady) {
        startBackendCamLoop();
        return;
    }

    // Fallback: Standard browser getUserMedia (for standalone Chrome/Edge outside iCUE)
    const feedContainer = document.getElementById('cam-feed-container');
    if (feedContainer) {
        feedContainer.onclick = () => {
            if (deskCamVideo && deskCamVideo.paused) {
                deskCamVideo.play().catch(e => console.warn(e));
            }
        };
    }

    await startDeskCamStream();
    await populateCameraDevices();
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
                statusPill.innerText = `LIVE // ${devName.toUpperCase()} // ${width}×${height}`;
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
    if (useBackendCameraBridge) {
        startBackendCamLoop();
    } else {
        await startDeskCamStream(nextDev.deviceId);
    }
}

function switchDeskCamera(deviceId) {
    if (availableVideoDevices && availableVideoDevices.length > 0) {
        const idx = availableVideoDevices.findIndex(d => d.deviceId === deviceId);
        if (idx !== -1) activeVideoDeviceIndex = idx;
    }
    if (useBackendCameraBridge) {
        startBackendCamLoop();
    } else {
        startDeskCamStream(deviceId);
    }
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
        rectCanvas.getContext('2d').drawImage(originalUncroppedCanvas, 0, 0);
        initMarkupCanvas(rectCanvas.width, rectCanvas.height);
        initCropBox(rectCanvas.width, rectCanvas.height);
        saveMultiViewFaceFromCanvas(multiViewSession.activeFace, rectCanvas);
        showNotification("MARKUP CLEARED // ORIGINAL PHOTO RESTORED");
        return;
    }
    showNotification("ANNOTATIONS CLEARED");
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
        dimTag.innerText = `${Math.round(cropBox.w)} × ${Math.round(cropBox.h)} px`;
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
    croppedCanvas.width = Math.max(1, Math.round(cropBox.w));
    croppedCanvas.height = Math.max(1, Math.round(cropBox.h));
    const cCtx = croppedCanvas.getContext('2d');
    cCtx.drawImage(rectCanvas, cropBox.x, cropBox.y, cropBox.w, cropBox.h, 0, 0, croppedCanvas.width, croppedCanvas.height);

    if (markupCanvas) {
        cCtx.drawImage(markupCanvas, cropBox.x, cropBox.y, cropBox.w, cropBox.h, 0, 0, croppedCanvas.width, croppedCanvas.height);
    }

    rectCanvas.width = croppedCanvas.width;
    rectCanvas.height = croppedCanvas.height;
    rectCanvas.getContext('2d').drawImage(croppedCanvas, 0, 0);

    initMarkupCanvas(rectCanvas.width, rectCanvas.height);
    if (isCropMode) toggleCropMode();
    initCropBox(rectCanvas.width, rectCanvas.height);
    saveMultiViewFaceFromCanvas(multiViewSession.activeFace, rectCanvas);
    showNotification(`CROPPED [${multiViewSession.activeFace.toUpperCase()}] VIEW`);
}

function showDeskCamReviewCanvas(imgOrCanvas) {
    const rectCanvas = document.getElementById('cam-rectified-canvas');
    if (!rectCanvas) return;

    const w = imgOrCanvas.naturalWidth || imgOrCanvas.videoWidth || imgOrCanvas.width;
    const h = imgOrCanvas.naturalHeight || imgOrCanvas.videoHeight || imgOrCanvas.height;
    if (!w || !h) return;

    rectCanvas.width = w;
    rectCanvas.height = h;
    const ctx = rectCanvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(imgOrCanvas, 0, 0, w, h);
    originalUncroppedCanvas = null;

    document.getElementById('cam-feed-container').style.display = 'none';
    document.getElementById('cam-markup-container').style.display = 'flex';
    document.getElementById('cam-live-controls').style.display = 'none';
    document.getElementById('cam-markup-controls').style.display = 'flex';
    const returnLiveHeaderBtn = document.getElementById('btn-cam-return-live');
    if (returnLiveHeaderBtn) returnLiveHeaderBtn.style.display = 'inline-flex';

    initMarkupCanvas(w, h);
    initCropBox(w, h);
    saveMultiViewFaceFromCanvas(multiViewSession.activeFace, rectCanvas);
}

function captureDeskCamRaw() {
    const sourceEl = (deskCamDisplayCanvas && deskCamDisplayCanvas.width > 0) ? deskCamDisplayCanvas : deskCamVideo;
    const srcW = sourceEl ? (sourceEl.videoWidth || sourceEl.width || 0) : 0;
    const srcH = sourceEl ? (sourceEl.videoHeight || sourceEl.height || 0) : 0;
    if (!sourceEl || srcW === 0 || srcH === 0) {
        showNotification("CAMERA NOT READY — TAP RESTART OR UPLOAD PHOTO");
        return;
    }

    stopBackendCamLoop(true);
    if (liveRenderAnimId) {
        cancelAnimationFrame(liveRenderAnimId);
        liveRenderAnimId = null;
    }

    showDeskCamReviewCanvas(sourceEl);
    showNotification(`📸 CAPTURED [${multiViewSession.activeFace.toUpperCase()}] VIEW — ANNOTATE OR SEND TO ANTIGRAVITY`);
}

function triggerDeskCamUpload() {
    const input = document.getElementById('desk-cam-upload-input');
    if (input) {
        input.value = '';
        input.click();
    }
}

function handleDeskCamPhotoUpload(event) {
    const file = event && event.target && event.target.files ? event.target.files[0] : null;
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
            if (liveRenderAnimId) {
                cancelAnimationFrame(liveRenderAnimId);
                liveRenderAnimId = null;
            }
            showDeskCamReviewCanvas(img);
            showNotification(`📂 LOADED PHOTO INTO [${multiViewSession.activeFace.toUpperCase()}] VIEW`);
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

async function sendDeskCamToAntigravity() {
    const rectCanvas = document.getElementById('cam-rectified-canvas');
    if (!rectCanvas || rectCanvas.width === 0) {
        showNotification("CAPTURE OR UPLOAD A PHOTO FIRST");
        return;
    }

    showNotification("🚀 SAVING PHOTO(S) & SYNCING TO ANTIGRAVITY...");

    // 1. Composite base photo + annotations for the currently visible face
    const compositeCanvas = document.createElement('canvas');
    compositeCanvas.width = rectCanvas.width;
    compositeCanvas.height = rectCanvas.height;
    const compCtx = compositeCanvas.getContext('2d');
    compCtx.drawImage(rectCanvas, 0, 0);
    if (markupCanvas && markupCanvas.width > 0) {
        compCtx.drawImage(markupCanvas, 0, 0, compositeCanvas.width, compositeCanvas.height);
    }

    // Update active face in multiViewSession with the annotated composite
    const activeFace = multiViewSession.activeFace || 'top';
    const dataUrl = compositeCanvas.toDataURL('image/png');
    multiViewSession.views[activeFace] = {
        dataUrl: dataUrl,
        width: compositeCanvas.width,
        height: compositeCanvas.height,
        timestamp: Date.now()
    };

    const badge = document.getElementById(`mview-badge-${activeFace}`);
    const tab = document.getElementById(`tab-mview-${activeFace}`);
    if (badge) badge.innerText = "✓ OK";
    if (tab) tab.classList.add('captured');
    updateMultiViewCountBadge();

    // 2. Sync all assigned multi-view photos + desk_vision_latest.png to backend (updates hud_state.json)
    await syncMultiViewSessionToBackend();
    try {
        await fetch(`${API_BASE}/vision/capture`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ image: dataUrl })
        });
    } catch (e) {
        console.warn("[VISION] Capture sync error:", e);
    }

    // 3. Copy clean, calibration-free prompt to Windows clipboard for main-screen Antigravity
    const capturedFaces = Object.entries(multiViewSession.views)
        .filter(([, v]) => v && v.dataUrl)
        .map(([k]) => k.toUpperCase());
    const faceList = capturedFaces.length ? capturedFaces.join(', ') : activeFace.toUpperCase();
    const promptText = `Check my Bud-E HUD Desk Cam capture(s) [${faceList}] saved in scratch/captures/multiview/ (see scratch/hud_state.json). Scale reference: `;

    await copyToWindowsClipboard(
        promptText,
        `🚀 SYNCED [${faceList}] TO HUD! Prompt copied — paste in Antigravity & add scale note`
    );

    // Confirm chirp
    try {
        const audio = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.connect(gain);
        gain.connect(audio.destination);
        osc.frequency.setValueAtTime(1050, audio.currentTime);
        gain.gain.setValueAtTime(0.1, audio.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.12);
        osc.start();
        osc.stop(audio.currentTime + 0.12);
    } catch (e) {}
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

    // Hide top-bar live feed button
    const returnLiveHeaderBtn = document.getElementById('btn-cam-return-live');
    if (returnLiveHeaderBtn) returnLiveHeaderBtn.style.display = 'none';

    // Ensure live render loop is actively cycling frames
    if (useBackendCameraBridge) {
        startBackendCamLoop();
    } else {
        if (deskCamVideo && deskCamVideo.paused) {
            deskCamVideo.play().catch(() => {});
        }
        startLiveRenderLoop();
    }
    showNotification("LIVE OVERHEAD CAMERA ACTIVE");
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

    // Auto-save any annotations drawn on the current view before switching!
    const prevFace = multiViewSession.activeFace;
    const markupWrap = document.getElementById('cam-markup-container');
    const rectCanvas = document.getElementById('cam-rectified-canvas');
    if (prevFace && markupWrap && markupWrap.style.display !== 'none' && rectCanvas && rectCanvas.width > 0 && markupCanvas && markupCanvas.width > 0) {
        const merged = document.createElement('canvas');
        merged.width = rectCanvas.width;
        merged.height = rectCanvas.height;
        const mCtx = merged.getContext('2d');
        mCtx.drawImage(rectCanvas, 0, 0);
        mCtx.drawImage(markupCanvas, 0, 0, merged.width, merged.height);
        multiViewSession.views[prevFace] = {
            dataUrl: merged.toDataURL('image/png'),
            width: merged.width,
            height: merged.height,
            timestamp: Date.now()
        };
    }

    multiViewSession.activeFace = face;

    // Update tab styling
    document.querySelectorAll('.mview-tab-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById(`tab-mview-${face}`)?.classList.add('active');

    const existing = multiViewSession.views[face];
    if (existing && existing.dataUrl) {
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
                const returnLiveHeaderBtn = document.getElementById('btn-cam-return-live');
                if (returnLiveHeaderBtn) returnLiveHeaderBtn.style.display = 'inline-flex';
                initMarkupCanvas(img.width, img.height);
                initCropBox(img.width, img.height);
            };
            img.src = existing.dataUrl;
        }
        showNotification(`VIEWING [${face.toUpperCase()}] PHOTO`);
    } else {
        returnToLiveCam();
        showNotification(`READY TO CAPTURE OR UPLOAD [${face.toUpperCase()}] VIEW`);
    }
}

function saveMultiViewFaceFromCanvas(face, canvas) {
    if (!canvas || canvas.width === 0) return;
    const dataUrl = canvas.toDataURL('image/png');

    multiViewSession.views[face] = {
        dataUrl: dataUrl,
        width: canvas.width,
        height: canvas.height,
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
    syncMultiViewSessionToBackend(true);
    showNotification(`CLEARED [${face.toUpperCase()}] VIEW`);
}

function updateMultiViewCountBadge() {
    const count = Object.values(multiViewSession.views).filter(v => v !== null).length;
    const badge = document.getElementById('mview-count-badge');
    if (badge) badge.innerText = `(${count}/6 SAVED)`;
}

async function syncMultiViewSessionToBackend(syncDeletes = false) {
    try {
        const payload = { views: {}, sync_deletes: syncDeletes };
        for (const [face, v] of Object.entries(multiViewSession.views)) {
            if (v && v.dataUrl) {
                payload.views[face] = {
                    image: v.dataUrl,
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

function formatCaliperNumber(num) {
    const n = Number(num);
    if (isNaN(n)) return String(num ?? '');
    const r2 = Math.round(n * 100) / 100;
    if (Math.abs(r2 * 10 - Math.round(r2 * 10)) < 1e-6) {
        return r2.toFixed(1);
    }
    return r2.toFixed(2);
}

let _bpSyncTimer = null;
async function syncBlueprintOverridesToServer() {
    if (!blueprintState || !blueprintState.parameters) return;
    try {
        const res = await fetch(`${API_BASE}/blueprint/state`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                parameters: blueprintState.parameters,
                features: blueprintState.features || [],
                assembly: blueprintState.assembly || [],
                notes: blueprintState.notes || ''
            })
        });
        const data = await res.json();
        if (data && data.status === 'ok' && data.blueprint) {
            blueprintVersion = data.blueprint.version;
            blueprintState.version = data.blueprint.version;
        }
    } catch (e) {
        console.warn('[BLUEPRINT] Override sync failed:', e);
    }
}

function scheduleBlueprintOverrideSync() {
    if (_bpSyncTimer) clearTimeout(_bpSyncTimer);
    _bpSyncTimer = setTimeout(() => {
        syncBlueprintOverridesToServer();
    }, 180);
}

function renderBlueprintParamTable() {
    const tbody = document.getElementById('blueprint-param-tbody');
    if (!tbody) return;

    if (!blueprintState.parameters || Object.keys(blueprintState.parameters).length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:rgba(255,255,255,0.4); padding:24px; font-family:monospace;">TECHNICAL DRAFTING GRID READY // PROMPT ANTIGRAVITY IN CHAT</td></tr>`;
        if (typeof caliperModeState !== 'undefined' && caliperModeState.blueprint && caliperModeState.blueprint.active) {
            renderCaliperMode('blueprint');
        }
        return;
    }

    tbody.innerHTML = Object.entries(blueprintState.parameters).map(([key, p]) => {
        const val = typeof p.value === 'number' ? formatCaliperNumber(p.value) : p.value;
        const rawOvr = (p.override !== undefined && p.override !== null) ? p.override : p.value;
        const ovr = typeof rawOvr === 'number' ? formatCaliperNumber(rawOvr) : rawOvr;
        const unit = p.unit || 'mm';
        const cmt = p.comment || 'Specification';
        return `
            <tr>
                <td style="font-weight:700; color:#00F0FF;">${escapeHtml(key)}</td>
                <td style="color:rgba(255,255,255,0.7);">${val} ${escapeHtml(unit)}</td>
                <td>
                    <input type="number" step="0.01" class="blueprint-override-input" 
                           value="${ovr}" 
                           onchange="onBlueprintParamChange('${key}', this.value)" />
                    <span style="font-size:10px; color:rgba(255,255,255,0.5);">${escapeHtml(unit)}</span>
                </td>
                <td style="color:#FFB300; font-size:10px;">${escapeHtml(cmt)}</td>
            </tr>
        `;
    }).join('');

    if (typeof caliperModeState !== 'undefined' && caliperModeState.blueprint && caliperModeState.blueprint.active) {
        renderCaliperMode('blueprint');
    }
}

function onBlueprintParamChange(key, val) {
    const num = parseFloat(val);
    if (!isNaN(num) && blueprintState.parameters && blueprintState.parameters[key]) {
        const rounded = Math.round(num * 100) / 100;
        blueprintState.parameters[key].override = rounded;
        renderBlueprintSVG();
        updateBlueprint3D();
        const unit = blueprintState.parameters[key].unit || 'mm';
        const statusEl = document.getElementById('blueprint-status-text');
        if (statusEl) statusEl.innerText = `CALIPER OVERRIDE: ${key} = ${formatCaliperNumber(rounded)} ${unit}`;
        scheduleBlueprintOverrideSync();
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
    scheduleBlueprintOverrideSync();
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
    scheduleBlueprintOverrideSync();
    showNotification(`ADDED PARAMETER: ${cleanName} = ${val}mm`);
}

function isTwoLegStandBlueprint() {
    const p = blueprintState.parameters || {};
    const feats = blueprintState.features || [];
    const hasFeat = feats.some(f => f && (f.profile === 'two_leg_portrait_stand' || f.type === 'two_leg_stand'));
    return hasFeat || (p.leg_length !== undefined && p.tilt_angle_deg !== undefined);
}

function getTwoLegStandSpec() {
    const params = blueprintState.parameters || {};
    const gv = (key, fallback) => {
        const entry = params[key];
        if (entry === undefined || entry === null) return fallback;
        const raw = (typeof entry === 'object') ? (entry.override !== undefined ? entry.override : entry.value) : entry;
        const n = Number(raw);
        return isNaN(n) ? fallback : n;
    };

    const edgeLen = gv('edge_length', 372.0);
    const edgeW = gv('edge_width', 120.0);
    const edgeT = gv('edge_thickness', 22.0);
    const tvH = gv('tv_clearance_h', 76.2);
    const tiltDeg = Math.max(1.0, Math.min(45.0, gv('tilt_angle_deg', 7.5)));
    const frontLift = Math.max(0.0, gv('front_lift', 0.0));
    const legLen = Math.max(40.0, Math.min(edgeLen, gv('leg_length', 235.0)));
    const legW = Math.max(10.0, gv('leg_width', 20.0));
    const wallT = Math.max(2.0, gv('wall_thickness', 3.5));
    const lipH = Math.max(4.0, gv('lip_height', 10.0));
    const fitClr = Math.max(0.0, gv('fit_clearance', 0.4));
    const sideInset = Math.max(0.0, gv('side_inset', 0.0));
    const crossbarDepth = Math.max(0.0, gv('crossbar_depth', 0.0));
    const rearCrossbarDepth = Math.max(0.0, gv('rear_crossbar_depth', 0.0));
    const crossbarHeight = Math.max(0.0, gv('crossbar_height', 14.0));
    const feats = blueprintState.features || [];
    const standFeat = feats.find(f => f && (f.profile === 'two_leg_portrait_stand' || f.type === 'two_leg_stand')) || {};
    const hollowBallast = standFeat.hollow_ballast !== false;

    const rad = (tiltDeg * Math.PI) / 180.0;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const screenFootX = edgeLen * cosA;
    const rearUnderH = frontLift + edgeLen * sinA;
    const peakH = rearUnderH + edgeT * cosA;
    const tvGap = tvH - peakH;

    const legEndX = screenFootX + wallT;
    const legStartX = Math.max(0, screenFootX - legLen);
    const legFrontUnderH = frontLift + Math.max(0, legStartX) * Math.tan(rad);
    // When sideInset > 0, legs tuck underneath the screen's rear grip pad (no outer side cheeks)
    const hasSideCheeks = sideInset <= 0.01;
    const outerSpan = hasSideCheeks ? (edgeW + 2 * fitClr + 2 * wallT) : Math.max(2 * legW + 10, edgeW - 2 * sideInset);
    const innerSeatW = hasSideCheeks ? Math.max(4.0, legW - wallT) : legW;
    const centerBay = Math.max(0, outerSpan - 2 * legW);
    const rearOpenDepth = Math.max(0, (screenFootX - legStartX) - crossbarDepth - rearCrossbarDepth);

    return {
        edgeLen, edgeW, edgeT, tvH, tiltDeg, rad, cosA, sinA,
        frontLift, legLen, legW, wallT, lipH, fitClr, sideInset, hasSideCheeks,
        crossbarDepth, rearCrossbarDepth, crossbarHeight, hollowBallast, rearOpenDepth,
        screenFootX, rearUnderH, peakH, tvGap,
        legStartX, legEndX, legFrontUnderH, outerSpan, innerSeatW, centerBay
    };
}

function renderTwoLegStandSVG(svg, mode) {
    const s = getTwoLegStandSpec();
    const gapOk = s.tvGap >= 1.0;
    const gapColor = gapOk ? '#00FF88' : '#FF4D6D';

    let out = `
        <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#00F0FF" />
            </marker>
            <marker id="arrow-green" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#00FF88" />
            </marker>
            <marker id="arrow-orange" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#FF9900" />
            </marker>
        </defs>
        <pattern id="eng-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(0, 240, 255, 0.05)" stroke-width="0.5"/>
        </pattern>
        <rect width="600" height="400" fill="url(#eng-grid)" />
    `;

    // Helper: Side Profile (YZ Plane) inside box (bx, by, bw, bh)
    function drawSideView(bx, by, bw, bh, big) {
        const padL = 34, padR = 52, padT = 30, padB = 34;
        const maxX = s.screenFootX + 35;
        const maxZ = Math.max(s.tvH + 22, s.peakH + 18, 95);
        const sc = Math.min((bw - padL - padR) / maxX, (bh - padT - padB) / maxZ);
        const ox = bx + padL;
        const oz = by + bh - padB;
        const px = (x) => ox + x * sc;
        const pz = (z) => oz - z * sc;

        // Desk line
        out += `<line x1="${bx + 12}" y1="${oz}" x2="${bx + bw - 12}" y2="${oz}" stroke="#FAC800" stroke-width="2.5" />`;
        out += `<text x="${bx + 18}" y="${oz + 14}" fill="#FAC800" font-family="monospace" font-size="${big ? 11 : 9}" font-weight="700">DESK (Z = 0)</text>`;

        // TV clearance dashed line + TV silhouette at rear
        const tvY = pz(s.tvH);
        const tvX = px(s.screenFootX + 12);
        out += `<line x1="${bx + 16}" y1="${tvY}" x2="${bx + bw - 14}" y2="${tvY}" stroke="${gapColor}" stroke-dasharray="6,4" stroke-width="1.2" />`;
        out += `<rect x="${tvX}" y="${by + 16}" width="${Math.max(10, 14 * sc)}" height="${Math.max(8, tvY - (by + 16))}" fill="rgba(0,240,255,0.12)" stroke="#00F0FF" stroke-width="1.5" />`;
        out += `<text x="${tvX + 4}" y="${by + 28}" fill="#00F0FF" font-family="monospace" font-size="${big ? 10 : 8}" font-weight="700">TV</text>`;
        out += `<text x="${bx + 20}" y="${tvY - 4}" fill="${gapColor}" font-family="monospace" font-size="${big ? 10 : 8.5}" font-weight="700">TV BOTTOM: ${s.tvH.toFixed(1)}mm (${(s.tvH / 25.4).toFixed(2)}") // GAP: ${s.tvGap >= 0 ? '+' : ''}${s.tvGap.toFixed(1)}mm</text>`;

        // Leg side profile polygon (with rear stop lip + outer cheek silhouette)
        const x1 = s.legStartX;
        const x2 = s.screenFootX;
        const xBack = s.legEndX;
        const z1 = s.legFrontUnderH;
        const z2 = s.rearUnderH;
        const zRearTop = Math.min(s.peakH - 2, z2 + s.lipH + 4);
        const legPts = [
            [x1, 0], [xBack, 0], [xBack, zRearTop], [x2, zRearTop], [x2, z2], [x1, z1]
        ].map(([x, z]) => `${px(x).toFixed(1)},${pz(z).toFixed(1)}`).join(' ');
        out += `<polygon points="${legPts}" fill="rgba(255, 153, 0, 0.28)" stroke="#FF9900" stroke-width="2" />`;

        // Outer retention cheek silhouette along sloped top (only when legs wrap outer edges)
        if (s.hasSideCheeks) {
            const cheekPts = [
                [x1, z1], [x2, z2],
                [x2 - s.lipH * s.sinA, z2 + s.lipH * s.cosA],
                [x1 - s.lipH * s.sinA, z1 + s.lipH * s.cosA]
            ].map(([x, z]) => `${px(x).toFixed(1)},${pz(z).toFixed(1)}`).join(' ');
            out += `<polygon points="${cheekPts}" fill="rgba(255, 153, 0, 0.16)" stroke="#FF9900" stroke-width="1.2" stroke-dasharray="3,2" />`;
        }

        // Hollow sand ballast chamber inside rear of leg (only when hollowBallast enabled)
        if (s.hollowBallast) {
            const bx1 = x1 + (x2 - x1) * 0.42;
            const bx2 = x2 - 8;
            if (bx2 > bx1 + 12 && z2 > 18) {
                const bz1 = Math.max(6, (s.frontLift + bx1 * Math.tan(s.rad)) - 7);
                const bz2 = Math.max(8, (s.frontLift + bx2 * Math.tan(s.rad)) - 7);
                const cavPts = [
                    [bx1, 5], [bx2, 5], [bx2, bz2], [bx1, bz1]
                ].map(([x, z]) => `${px(x).toFixed(1)},${pz(z).toFixed(1)}`).join(' ');
                out += `<polygon points="${cavPts}" fill="rgba(255, 196, 0, 0.08)" stroke="#FFB300" stroke-dasharray="4,3" stroke-width="1" />`;
            }
        }

        // Front crossbar cross-section (if enabled)
        if (s.crossbarDepth > 0 && s.crossbarHeight > 0) {
            const cbH = Math.min(s.crossbarHeight, Math.max(6, z1 - 3));
            out += `<rect x="${px(x1).toFixed(1)}" y="${pz(cbH).toFixed(1)}" width="${(s.crossbarDepth * sc).toFixed(1)}" height="${(cbH * sc).toFixed(1)}" fill="rgba(0, 255, 136, 0.35)" stroke="#00FF88" stroke-width="1.6" />`;
        }
        // Rear crossbar cross-section (if enabled — assembled around TV leg)
        if (s.rearCrossbarDepth > 0 && s.crossbarHeight > 0) {
            const rcbH = Math.min(s.crossbarHeight, Math.max(6, z2 - 6));
            const rcbX = x2 - s.rearCrossbarDepth;
            out += `<rect x="${px(rcbX).toFixed(1)}" y="${pz(rcbH).toFixed(1)}" width="${(s.rearCrossbarDepth * sc).toFixed(1)}" height="${(rcbH * sc).toFixed(1)}" fill="rgba(0, 255, 136, 0.35)" stroke="#00FF88" stroke-width="1.6" />`;
        }

        // Corsair Xeneon Edge sloped slab (Cyan)
        const e0 = [0, s.frontLift];
        const e1 = [s.screenFootX, s.rearUnderH];
        const e2 = [s.screenFootX - s.edgeT * s.sinA, s.rearUnderH + s.edgeT * s.cosA];
        const e3 = [-s.edgeT * s.sinA, s.frontLift + s.edgeT * s.cosA];
        const edgePts = [e0, e1, e2, e3].map(([x, z]) => `${px(x).toFixed(1)},${pz(z).toFixed(1)}`).join(' ');
        out += `<polygon points="${edgePts}" fill="rgba(0, 240, 255, 0.18)" stroke="#00F0FF" stroke-width="2" />`;

        // Title & key dimensions
        out += `<text x="${bx + bw / 2}" y="${by + 15}" fill="#00F0FF" font-family="monospace" font-size="${big ? 12 : 10}" font-weight="700" text-anchor="middle">SIDE PROFILE (YZ) — 2x SEPARATE LEGS @ ${s.tiltDeg.toFixed(1)}°</text>`;

        // Leg length dimension under desk
        const dimY = oz + 24;
        out += `<line x1="${px(x1)}" y1="${dimY}" x2="${px(xBack)}" y2="${dimY}" stroke="#FF9900" stroke-width="1.2" marker-start="url(#arrow-orange)" marker-end="url(#arrow-orange)" />`;
        out += `<text x="${(px(x1) + px(xBack)) / 2}" y="${dimY - 4}" fill="#FF9900" font-family="monospace" font-size="${big ? 10 : 8.5}" font-weight="700" text-anchor="middle">LEG: ${(xBack - x1).toFixed(0)}mm</text>`;

        // Peak height dimension at right
        const peakX = px(x2) + 8;
        out += `<line x1="${peakX}" y1="${oz}" x2="${peakX}" y2="${pz(s.peakH)}" stroke="#00FF88" stroke-width="1.1" marker-start="url(#arrow-green)" marker-end="url(#arrow-green)" />`;
        out += `<text x="${peakX + 5}" y="${(oz + pz(s.peakH)) / 2 + 3}" fill="#00FF88" font-family="monospace" font-size="${big ? 10 : 8.5}" font-weight="700">${s.peakH.toFixed(1)}</text>`;
    }

    // Helper: Front View (XZ Plane) showing Left Leg + Right Leg + Open Center Cable Bay
    function drawFrontView(bx, by, bw, bh, big) {
        const padX = 36, padT = 28, padB = 30;
        const maxW = Math.max(s.outerSpan, s.edgeW) + 24;
        const maxZ = Math.max(s.tvH + 14, s.peakH + 12, 90);
        const sc = Math.min((bw - padX * 2) / maxW, (bh - padT - padB) / maxZ);
        const cx = bx + bw / 2;
        const oz = by + bh - padB;
        const py = (y) => cx + y * sc;
        const pz = (z) => oz - z * sc;

        out += `<line x1="${bx + 12}" y1="${oz}" x2="${bx + bw - 12}" y2="${oz}" stroke="#FAC800" stroke-width="2" />`;
        out += `<line x1="${bx + 14}" y1="${pz(s.tvH)}" x2="${bx + bw - 14}" y2="${pz(s.tvH)}" stroke="${gapColor}" stroke-dasharray="5,3" stroke-width="1.1" />`;

        const halfOut = s.outerSpan / 2;
        const halfEdge = s.edgeW / 2;
        const legH = s.rearUnderH + s.lipH;

        // Left Leg & Right Leg (Orange)
        [-1, 1].forEach(sign => {
            const outerY = sign * halfOut;
            const innerY = sign * (halfOut - s.legW);
            const cheekInnerY = sign * (halfOut - s.wallT);
            const xL = Math.min(py(outerY), py(innerY));
            const wBase = Math.abs(py(outerY) - py(innerY));
            const xC = Math.min(py(outerY), py(cheekInnerY));
            const wCheek = Math.abs(py(outerY) - py(cheekInnerY));
            // Main riser leg body
            out += `<rect x="${xL.toFixed(1)}" y="${pz(s.rearUnderH).toFixed(1)}" width="${wBase.toFixed(1)}" height="${(oz - pz(s.rearUnderH)).toFixed(1)}" fill="rgba(255,153,0,0.34)" stroke="#FF9900" stroke-width="1.8" />`;
            // Outer side cheek (only if not inset under grip pad)
            if (s.hasSideCheeks) {
                out += `<rect x="${xC.toFixed(1)}" y="${pz(legH).toFixed(1)}" width="${wCheek.toFixed(1)}" height="${(pz(s.rearUnderH) - pz(legH)).toFixed(1)}" fill="rgba(255,153,0,0.45)" stroke="#FF9900" stroke-width="1.5" />`;
            }
        });

        // Front crossbar (connects front of Left & Right legs; rear stays open for TV stand)
        if (s.crossbarDepth > 0 && s.crossbarHeight > 0) {
            const cbH = Math.min(s.crossbarHeight, Math.max(6, s.legFrontUnderH - 3));
            const innerHalf = halfOut - s.legW;
            out += `<rect x="${py(-innerHalf).toFixed(1)}" y="${pz(cbH).toFixed(1)}" width="${(innerHalf * 2 * sc).toFixed(1)}" height="${(cbH * sc).toFixed(1)}" fill="rgba(0, 255, 136, 0.3)" stroke="#00FF88" stroke-width="1.6" />`;
            out += `<text x="${cx}" y="${pz(cbH / 2) + 3}" fill="#00FF88" font-family="monospace" font-size="${big ? 9.5 : 7.5}" font-weight="700" text-anchor="middle">FRONT CROSSBAR (DOVETAIL)</text>`;
        }

        // Corsair Xeneon Edge front projection (Cyan)
        out += `<rect x="${py(-halfEdge).toFixed(1)}" y="${pz(s.peakH).toFixed(1)}" width="${(s.edgeW * sc).toFixed(1)}" height="${((s.peakH - s.frontLift) * sc).toFixed(1)}" rx="3" fill="rgba(0,240,255,0.12)" stroke="#00F0FF" stroke-width="1.8" />`;
        out += `<text x="${cx}" y="${pz(s.rearUnderH * 0.62)}" fill="rgba(255,255,255,0.65)" font-family="monospace" font-size="${big ? 10 : 8}" text-anchor="middle">REAR OPEN FOR TV STAND</text>`;
        out += `<text x="${cx}" y="${pz(s.rearUnderH * 0.62) + 11}" fill="#00FF88" font-family="monospace" font-size="${big ? 10 : 8}" font-weight="700" text-anchor="middle">${s.centerBay.toFixed(0)}mm × ${s.rearOpenDepth.toFixed(0)}mm CLEAR</text>`;

        out += `<text x="${cx}" y="${by + 15}" fill="#00F0FF" font-family="monospace" font-size="${big ? 12 : 9.5}" font-weight="700" text-anchor="middle">FRONT VIEW (LEFT + RIGHT LEGS)</text>`;
        out += `<line x1="${py(-halfOut)}" y1="${oz + 16}" x2="${py(halfOut)}" y2="${oz + 16}" stroke="#00FF88" stroke-width="1.1" marker-start="url(#arrow-green)" marker-end="url(#arrow-green)" />`;
        out += `<text x="${cx}" y="${oz + 27}" fill="#00FF88" font-family="monospace" font-size="${big ? 10 : 8.5}" font-weight="700" text-anchor="middle">TOTAL W: ${s.outerSpan.toFixed(1)}mm (2x ${s.legW.toFixed(0)}mm LEGS)</text>`;
    }

    // Helper: Top View (XY Plane) showing Portrait Xeneon Edge + Left & Right Leg Footprints
    function drawTopView(bx, by, bw, bh, big) {
        const padX = 32, padT = 26, padB = 26;
        const sc = Math.min((bw - padX * 2) / (s.screenFootX + 20), (bh - padT - padB) / (Math.max(s.outerSpan, s.edgeW) + 24));
        const ox = bx + (bw - s.screenFootX * sc) / 2;
        const cy = by + padT + (bh - padT - padB) / 2;
        const px = (x) => ox + x * sc;
        const py = (y) => cy + y * sc;

        const halfOut = s.outerSpan / 2;
        const halfEdge = s.edgeW / 2;

        // Left & Right Leg footprints (Orange)
        [-1, 1].forEach((sign, idx) => {
            const yTop = sign < 0 ? py(-halfOut) : py(halfOut - s.legW);
            out += `<rect x="${px(s.legStartX).toFixed(1)}" y="${yTop.toFixed(1)}" width="${((s.legEndX - s.legStartX) * sc).toFixed(1)}" height="${(s.legW * sc).toFixed(1)}" rx="2" fill="rgba(255,153,0,0.34)" stroke="#FF9900" stroke-width="1.8" />`;
            out += `<text x="${px((s.legStartX + s.legEndX) / 2)}" y="${yTop + (s.legW * sc) / 2 + 3}" fill="#FFE0A3" font-family="monospace" font-size="${big ? 9 : 7.5}" font-weight="700" text-anchor="middle">${idx === 0 ? 'LEFT LEG' : 'RIGHT LEG'}</text>`;
        });

        // Front & Rear Crossbar footprints (Green) — encloses TV stand leg in center bay
        const innerHalf = halfOut - s.legW;
        if (s.crossbarDepth > 0) {
            out += `<rect x="${px(s.legStartX).toFixed(1)}" y="${py(-innerHalf).toFixed(1)}" width="${(s.crossbarDepth * sc).toFixed(1)}" height="${(innerHalf * 2 * sc).toFixed(1)}" fill="rgba(0,255,136,0.3)" stroke="#00FF88" stroke-width="1.6" />`;
        }
        if (s.rearCrossbarDepth > 0) {
            const rcbX = s.screenFootX - s.rearCrossbarDepth;
            out += `<rect x="${px(rcbX).toFixed(1)}" y="${py(-innerHalf).toFixed(1)}" width="${(s.rearCrossbarDepth * sc).toFixed(1)}" height="${(innerHalf * 2 * sc).toFixed(1)}" fill="rgba(0,255,136,0.3)" stroke="#00FF88" stroke-width="1.6" />`;
        }
        if (s.crossbarDepth > 0 || s.rearCrossbarDepth > 0) {
            const bayCenterX = s.legStartX + s.crossbarDepth + s.rearOpenDepth * 0.5;
            out += `<text x="${px(bayCenterX)}" y="${cy + 3}" fill="#00FF88" font-family="monospace" font-size="${big ? 9 : 7.5}" font-weight="700" text-anchor="middle">TV LEG BAY (${s.centerBay.toFixed(0)}×${s.rearOpenDepth.toFixed(0)})</text>`;
        }

        // Xeneon Edge top outline (Cyan)
        out += `<rect x="${px(0).toFixed(1)}" y="${py(-halfEdge).toFixed(1)}" width="${(s.screenFootX * sc).toFixed(1)}" height="${(s.edgeW * sc).toFixed(1)}" rx="3" fill="rgba(0,240,255,0.12)" stroke="#00F0FF" stroke-width="1.8" />`;
        out += `<text x="${px(s.screenFootX * 0.45)}" y="${cy + 3}" fill="#00F0FF" font-family="monospace" font-size="${big ? 11 : 8.5}" font-weight="700" text-anchor="middle">XENEON EDGE (${s.edgeLen.toFixed(0)}×${s.edgeW.toFixed(0)})</text>`;

        out += `<text x="${bx + bw / 2}" y="${by + 15}" fill="#00F0FF" font-family="monospace" font-size="${big ? 12 : 9.5}" font-weight="700" text-anchor="middle">TOP VIEW (DESK FOOTPRINT)</text>`;
    }

    if (mode === 'side') {
        drawSideView(0, 0, 600, 400, true);
    } else if (mode === 'front') {
        drawFrontView(0, 0, 600, 400, true);
    } else if (mode === 'top') {
        drawTopView(0, 0, 600, 400, true);
    } else {
        // ALL VIEWS: Full-width Side Profile on top half, Front + Top on bottom half
        out += `<line x1="10" y1="204" x2="590" y2="204" stroke="rgba(0,240,255,0.15)" stroke-width="1" />`;
        out += `<line x1="290" y1="204" x2="290" y2="395" stroke="rgba(0,240,255,0.15)" stroke-width="1" />`;
        drawSideView(0, 0, 600, 202, false);
        drawFrontView(0, 206, 288, 194, false);
        drawTopView(292, 206, 308, 194, false);
    }

    svg.innerHTML = out;
    const scaleTag = document.getElementById('blueprint-scale-tag');
    if (scaleTag) {
        scaleTag.innerText = `2-LEG PORTRAIT STAND // TILT ${s.tiltDeg.toFixed(1)}° | PEAK ${s.peakH.toFixed(1)}mm | TV GAP ${s.tvGap >= 0 ? '+' : ''}${s.tvGap.toFixed(1)}mm`;
    }
}

function getContourMeshFeature() {
    const feats = blueprintState.features || [];
    return feats.find(f => f && f.type === 'contour_mesh' && Array.isArray(f.outline) && f.outline.length >= 3) || null;
}

function isContourMeshBlueprint() {
    return Boolean(getContourMeshFeature());
}

function getScaledContourMesh() {
    const feat = getContourMeshFeature();
    if (!feat) return null;
    const params = blueprintState.parameters || {};

    function gv(names, fallback) {
        for (const n of names) {
            for (const [k, p] of Object.entries(params)) {
                if (k.toLowerCase() === n.toLowerCase()) {
                    const raw = (p && typeof p === 'object') ? (p.override !== undefined ? p.override : p.value) : p;
                    const v = Number(raw);
                    if (!isNaN(v) && v > 0) return v;
                }
            }
        }
        return fallback;
    }

    const baseL = Number(feat.base_length) || 100;
    const baseW = Number(feat.base_width) || 40;
    const baseT = Number(feat.base_thickness) || 15;

    const L = gv(['length', 'overall_length', 'len'], baseL);
    const W = gv(['max_width', 'width', 'body_width'], baseW);
    const T = gv(['thickness', 'height', 'depth'], baseT);
    const sx = L / baseL;
    const sy = W / baseW;
    const sz = T / baseT;

    const scalePt2 = ([x, y]) => [x * sx, y * sy];
    const scalePt3 = ([x, y, z]) => [x * sx, y * sy, z * sz];

    const outline = feat.outline.map(scalePt2);
    const cutouts = (feat.cutouts || []).map(c => ({
        ...c,
        points: (c.points || []).map(scalePt2)
    }));
    const subparts = (feat.subparts || []).map(sp => ({
        ...sp,
        points: (sp.points || []).map(scalePt2),
        z0: (sp.z0 !== undefined ? sp.z0 : 0) * sz,
        z1: (sp.z1 !== undefined ? sp.z1 : baseT) * sz
    }));
    const sideProfile = Array.isArray(feat.side_profile)
        ? feat.side_profile.map(([x, z]) => [x * sx, z * sz])
        : null;

    const focusRegions = {};
    if (feat.focus_regions) {
        for (const [k, r] of Object.entries(feat.focus_regions)) {
            focusRegions[k.toLowerCase()] = {
                ...r,
                focusX: (r.focusX || 0) * sx,
                focusY: (r.focusY || 0) * sy,
                focusZ: (r.focusZ || 0) * sz,
                span: Array.isArray(r.span) ? r.span.map(scalePt3) : null,
                ext: Array.isArray(r.ext) ? r.ext.map(scalePt3) : null
            };
        }
    }

    const xs = outline.map(p => p[0]);
    const ys = outline.map(p => p[1]);
    return {
        label: feat.label || 'CONTOURED SOLID',
        L, W, T, sx, sy, sz,
        minX: Math.min(...xs), maxX: Math.max(...xs),
        minY: Math.min(...ys), maxY: Math.max(...ys),
        outline,
        cutouts,
        subparts,
        sideProfile,
        focusRegions,
        bodyColor: feat.body_color || 'rgba(0, 220, 240, 0.28)',
        bodyStroke: feat.body_stroke || '#00F0FF',
        hideRectEnvelope: Boolean(feat.hide_rect_envelope),
        clearance: gv(['clearance'], 0),
        wallThickness: gv(['wall_thickness'], 0)
    };
}

function renderContourMeshSVG(svg, mode) {
    const m = getScaledContourMesh();
    if (!m) return;
    const spanX = Math.max(10, m.maxX - m.minX);
    const spanY = Math.max(10, m.maxY - m.minY);
    const midX = (m.minX + m.maxX) / 2;
    const midY = (m.minY + m.maxY) / 2;

    let out = `
        <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#00F0FF" />
            </marker>
            <marker id="arrow-green" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#00FF88" />
            </marker>
            <linearGradient id="contour-shade" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stop-color="rgba(0, 240, 255, 0.30)" />
                <stop offset="50%" stop-color="rgba(0, 195, 225, 0.16)" />
                <stop offset="100%" stop-color="rgba(0, 130, 175, 0.28)" />
            </linearGradient>
        </defs>
        <pattern id="eng-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(0, 240, 255, 0.05)" stroke-width="0.5"/>
        </pattern>
        <rect width="600" height="400" fill="url(#eng-grid)" />
    `;

    function polyPath(pts, pxFn, pyFn) {
        if (!pts || pts.length < 2) return '';
        return 'M ' + pts.map(([x, y]) => `${pxFn(x).toFixed(1)} ${pyFn(y).toFixed(1)}`).join(' L ') + ' Z';
    }

    function drawTopView(cx, cy, maxW, maxH) {
        const sc = Math.min(maxW / spanX, maxH / spanY);
        const px = x => cx + (x - midX) * sc;
        const py = y => cy + (y - midY) * sc;

        // Centerline
        out += `<line x1="${(px(m.minX) - 14).toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(px(m.maxX) + 14).toFixed(1)}" y2="${cy.toFixed(1)}" stroke="rgba(0,240,255,0.35)" stroke-dasharray="8,4,2,4" stroke-width="1" />`;

        // Optional translucent case clearance envelope if wall_thickness is present
        if (m.wallThickness > 0 && !m.hideRectEnvelope) {
            const pad = (m.clearance + m.wallThickness) * sc;
            out += `<rect x="${(px(m.minX) - pad).toFixed(1)}" y="${(py(m.minY) - pad).toFixed(1)}" width="${(spanX * sc + pad * 2).toFixed(1)}" height="${(spanY * sc + pad * 2).toFixed(1)}" rx="6" fill="rgba(255, 153, 0, 0.07)" stroke="rgba(255, 153, 0, 0.55)" stroke-dasharray="5,3" stroke-width="1.2" />`;
        }

        // Main contoured outline
        out += `<path d="${polyPath(m.outline, px, py)}" fill="url(#contour-shade)" stroke="${m.bodyStroke}" stroke-width="2" />`;

        // Subparts (e.g. rear end-cap, thumb slider)
        m.subparts.forEach(sp => {
            if (sp.points && sp.points.length >= 3) {
                out += `<path d="${polyPath(sp.points, px, py)}" fill="${sp.fill || 'rgba(255,179,0,0.28)'}" stroke="${sp.stroke || '#FFB300'}" stroke-width="1.3" />`;
            }
        });

        // Cutouts (e.g. blade track, lanyard loop hole)
        m.cutouts.forEach(c => {
            if (c.points && c.points.length >= 3) {
                out += `<path d="${polyPath(c.points, px, py)}" fill="rgba(4, 10, 22, 0.85)" stroke="${c.stroke || 'rgba(0,240,255,0.65)'}" stroke-width="1.2" />`;
            }
        });

        // Title & green dimension lines
        out += `<text x="${cx.toFixed(1)}" y="${(py(m.minY) - 16).toFixed(1)}" fill="#00F0FF" font-family="monospace" font-size="11" font-weight="700" text-anchor="middle">TOP VIEW (XY — CONTOURED PROFILE)</text>`;
        const dimY = py(m.maxY) + 20;
        out += `<line x1="${px(m.minX).toFixed(1)}" y1="${dimY.toFixed(1)}" x2="${px(m.maxX).toFixed(1)}" y2="${dimY.toFixed(1)}" stroke="#00FF88" stroke-width="1.2" marker-start="url(#arrow-green)" marker-end="url(#arrow-green)" />`;
        out += `<text x="${cx.toFixed(1)}" y="${(dimY - 5).toFixed(1)}" fill="#00FF88" font-family="monospace" font-size="10.5" font-weight="700" text-anchor="middle">${formatCaliperNumber(m.L)} mm</text>`;

        const dimX = px(m.minX) - 18;
        out += `<line x1="${dimX.toFixed(1)}" y1="${py(m.minY).toFixed(1)}" x2="${dimX.toFixed(1)}" y2="${py(m.maxY).toFixed(1)}" stroke="#00FF88" stroke-width="1.2" marker-start="url(#arrow-green)" marker-end="url(#arrow-green)" />`;
        out += `<text x="${(dimX - 6).toFixed(1)}" y="${cy.toFixed(1)}" fill="#00FF88" font-family="monospace" font-size="10.5" font-weight="700" text-anchor="end">${formatCaliperNumber(m.W)}</text>`;
    }

    function drawFrontView(cx, cy, maxW, maxH) {
        const sc = Math.min(maxW / spanX, maxH / Math.max(m.T, 12));
        const px = x => cx + (x - midX) * sc;
        const baseY = cy + (m.T * sc) / 2;
        const pz = z => baseY - z * sc;

        // Baseline
        out += `<line x1="${(px(m.minX) - 14).toFixed(1)}" y1="${baseY.toFixed(1)}" x2="${(px(m.maxX) + 14).toFixed(1)}" y2="${baseY.toFixed(1)}" stroke="rgba(255,179,0,0.4)" stroke-dasharray="5,3" stroke-width="1" />`;

        if (m.sideProfile && m.sideProfile.length >= 3) {
            out += `<path d="${polyPath(m.sideProfile, px, pz)}" fill="url(#contour-shade)" stroke="${m.bodyStroke}" stroke-width="1.8" />`;
        } else {
            out += `<rect x="${px(m.minX).toFixed(1)}" y="${pz(m.T).toFixed(1)}" width="${(spanX * sc).toFixed(1)}" height="${(m.T * sc).toFixed(1)}" rx="3" fill="url(#contour-shade)" stroke="${m.bodyStroke}" stroke-width="1.8" />`;
        }

        // Raised subparts in side profile (e.g. thumb slider button)
        m.subparts.forEach(sp => {
            if (sp.points && sp.points.length >= 3 && sp.z1 > sp.z0) {
                const sxs = sp.points.map(p => p[0]);
                const xA = Math.min(...sxs), xB = Math.max(...sxs);
                out += `<rect x="${px(xA).toFixed(1)}" y="${pz(sp.z1).toFixed(1)}" width="${((xB - xA) * sc).toFixed(1)}" height="${((sp.z1 - sp.z0) * sc).toFixed(1)}" rx="2" fill="${sp.fill || 'rgba(255,179,0,0.32)'}" stroke="${sp.stroke || '#FFB300'}" stroke-width="1.3" />`;
            }
        });

        out += `<text x="${cx.toFixed(1)}" y="${(pz(m.T) - 12).toFixed(1)}" fill="#00F0FF" font-family="monospace" font-size="11" font-weight="700" text-anchor="middle">FRONT VIEW (XZ — SIDE PROFILE)</text>`;
        const dimX = px(m.maxX) + 16;
        out += `<line x1="${dimX.toFixed(1)}" y1="${pz(m.T).toFixed(1)}" x2="${dimX.toFixed(1)}" y2="${baseY.toFixed(1)}" stroke="#00FF88" stroke-width="1.2" marker-start="url(#arrow-green)" marker-end="url(#arrow-green)" />`;
        out += `<text x="${(dimX + 6).toFixed(1)}" y="${((pz(m.T) + baseY) / 2 + 4).toFixed(1)}" fill="#00FF88" font-family="monospace" font-size="10.5" font-weight="700">${formatCaliperNumber(m.T)}</text>`;
    }

    function drawSideSectionView(cx, cy, maxW, maxH) {
        const sc = Math.min(maxW / Math.max(m.T * 1.4, 18), maxH / Math.max(spanY * 1.2, 20));
        const py = y => cy + (y - midY) * sc;
        const baseX = cx - (m.T * sc) / 2;
        const pz = z => baseX + z * sc;

        // Main body block + upper hump step
        const mainT = m.T * 0.78;
        out += `<rect x="${pz(0).toFixed(1)}" y="${py(m.minY).toFixed(1)}" width="${(mainT * sc).toFixed(1)}" height="${(spanY * sc).toFixed(1)}" rx="4" fill="url(#contour-shade)" stroke="${m.bodyStroke}" stroke-width="1.8" />`;

        // Protruding subparts (e.g. thumb slider on right/top face)
        m.subparts.forEach(sp => {
            if (sp.points && sp.points.length >= 3 && sp.z1 > mainT) {
                const sys = sp.points.map(p => p[1]);
                const yA = Math.min(...sys), yB = Math.max(...sys);
                out += `<rect x="${pz(sp.z0).toFixed(1)}" y="${py(yA).toFixed(1)}" width="${((sp.z1 - sp.z0) * sc).toFixed(1)}" height="${((yB - yA) * sc).toFixed(1)}" rx="2" fill="${sp.fill || 'rgba(255,179,0,0.35)'}" stroke="${sp.stroke || '#FFB300'}" stroke-width="1.4" />`;
            }
        });

        out += `<text x="${cx.toFixed(1)}" y="${(py(m.minY) - 14).toFixed(1)}" fill="#00F0FF" font-family="monospace" font-size="10.5" font-weight="700" text-anchor="middle">END VIEW (YZ)</text>`;
        out += `<text x="${cx.toFixed(1)}" y="${(py(m.maxY) + 22).toFixed(1)}" fill="#00FF88" font-family="monospace" font-size="10.5" font-weight="700" text-anchor="middle">${formatCaliperNumber(m.T)} × ${formatCaliperNumber(m.W)} mm</text>`;
    }

    if (mode === 'top') {
        drawTopView(310, 200, 440, 220);
    } else if (mode === 'front') {
        drawFrontView(300, 210, 440, 180);
    } else if (mode === 'side') {
        drawSideSectionView(300, 200, 240, 240);
    } else {
        out += `<line x1="395" y1="14" x2="395" y2="386" stroke="rgba(0,240,255,0.16)" stroke-width="1" />`;
        out += `<line x1="14" y1="220" x2="388" y2="220" stroke="rgba(0,240,255,0.14)" stroke-width="1" />`;
        drawTopView(212, 112, 300, 120);
        drawFrontView(206, 312, 295, 90);
        drawSideSectionView(496, 200, 130, 180);
    }

    svg.innerHTML = out;
    const scaleTag = document.getElementById('blueprint-scale-tag');
    if (scaleTag) {
        scaleTag.innerText = `${m.label} // ${formatCaliperNumber(m.L)} × ${formatCaliperNumber(m.W)} × ${formatCaliperNumber(m.T)} mm`;
    }
}

function renderContourMesh3D(ctx, W, H) {
    const m = getScaledContourMesh();
    if (!m) return;
    const activeK = (bp3d.activeParam || '').toLowerCase();
    const spanX = Math.max(20, m.maxX - m.minX);
    const spanY = Math.max(15, m.maxY - m.minY);
    const scale = (Math.min(W, H) / Math.max(spanX * 0.9, spanY * 1.8, 85)) * bp3d.zoom;
    const cx = W / 2;
    const cy = H * 0.54;

    const cosY = Math.cos(bp3d.rotY), sinY = Math.sin(bp3d.rotY);
    const cosX = Math.cos(bp3d.rotX), sinX = Math.sin(bp3d.rotX);

    function project(wx, wy, wz) {
        const x = (wx - (bp3d.focusX || 0)) * scale;
        const y = -(wz - m.T * 0.45 - (bp3d.focusZ || 0)) * scale;
        const z = (wy - (bp3d.focusY || 0)) * scale;
        const x1 = x * cosY + z * sinY;
        const z1 = -x * sinY + z * cosY;
        const y2 = y * cosX - z1 * sinX;
        const z2 = y * sinX + z1 * cosX;
        return [cx + x1, cy + y2, z2];
    }

    const faces = [];

    function addExtrudedPoly(pts2D, z0, z1, fillTop, fillSide, strokeCol, lw = 1.0) {
        const n = pts2D.length;
        if (n < 3) return;
        const bot = pts2D.map(([x, y]) => project(x, y, z0));
        const top = pts2D.map(([x, y]) => project(x, y, z1));
        faces.push({ pts: bot, fill: fillSide, stroke: strokeCol, lw });
        faces.push({ pts: top, fill: fillTop, stroke: strokeCol, lw });
        for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            faces.push({
                pts: [bot[i], bot[j], top[j], top[i]],
                fill: fillSide,
                stroke: strokeCol,
                lw
            });
        }
    }

    // 1. Main contoured body solid
    const mainT = m.T * 0.78;
    addExtrudedPoly(m.outline, 0, mainT, 'rgba(0, 215, 235, 0.42)', 'rgba(0, 165, 205, 0.30)', '#00F0FF', 1.15);

    // 2. Subparts (e.g., black rear end cap, raised thumb slider button)
    m.subparts.forEach(sp => {
        if (sp.points && sp.points.length >= 3) {
            const hlSp = activeK && sp.highlight_key && activeK.includes(sp.highlight_key);
            addExtrudedPoly(
                sp.points, sp.z0, sp.z1,
                hlSp ? 'rgba(0, 255, 136, 0.65)' : (sp.fill3d || sp.fill || 'rgba(255, 179, 0, 0.50)'),
                hlSp ? 'rgba(0, 255, 136, 0.45)' : (sp.side3d || 'rgba(220, 140, 0, 0.38)'),
                hlSp ? '#00FF88' : (sp.stroke || '#FFB300'),
                hlSp ? 1.5 : 1.1
            );
        }
    });

    // 3. Top-face dark cutouts (lanyard hole, center blade track)
    m.cutouts.forEach(c => {
        if (c.points && c.points.length >= 3) {
            faces.push({
                pts: c.points.map(([x, y]) => project(x, y, mainT + 0.25)),
                fill: 'rgba(3, 8, 18, 0.88)',
                stroke: c.stroke || 'rgba(0, 240, 255, 0.75)',
                lw: 1.1
            });
        }
    });

    // Painter's depth sort
    faces.forEach(f => {
        f.depth = f.pts.reduce((acc, p) => acc + p[2], 0) / f.pts.length;
    });
    faces.sort((a, b) => a.depth - b.depth);

    faces.forEach(f => {
        ctx.beginPath();
        ctx.moveTo(f.pts[0][0], f.pts[0][1]);
        for (let i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i][0], f.pts[i][1]);
        ctx.closePath();
        ctx.fillStyle = f.fill;
        ctx.fill();
        ctx.strokeStyle = f.stroke;
        ctx.lineWidth = f.lw;
        ctx.stroke();
    });

    // Active Caliper Mode 3D Measurement Span
    if (activeK) {
        const paramObj = blueprintState.parameters && blueprintState.parameters[bp3d.activeParam];
        const curVal = paramObj ? formatCaliperNumber(paramObj.override !== undefined ? paramObj.override : paramObj.value) : '';
        const curUnit = (paramObj && paramObj.unit) ? paramObj.unit : 'mm';
        const reg = m.focusRegions[activeK];
        if (reg && reg.span && reg.span.length === 2) {
            draw3DMeasureSpan(
                ctx,
                project(...reg.span[0]),
                project(...reg.span[1]),
                `▶ ${(reg.label || bp3d.activeParam).toUpperCase()}: ${curVal} ${curUnit}`,
                reg.ext ? project(...reg.ext[0]) : null,
                reg.ext ? project(...reg.ext[1]) : null
            );
        } else if (/thick|height/.test(activeK)) {
            draw3DMeasureSpan(
                ctx,
                project(m.maxX + 10, 0, 0), project(m.maxX + 10, 0, m.T),
                `▶ ${bp3d.activeParam.toUpperCase()}: ${curVal} ${curUnit}`,
                project(m.maxX, 0, 0), project(m.maxX, 0, m.T)
            );
        } else if (/width/.test(activeK)) {
            draw3DMeasureSpan(
                ctx,
                project(0, m.minY, m.T + 10), project(0, m.maxY, m.T + 10),
                `▶ ${bp3d.activeParam.toUpperCase()}: ${curVal} ${curUnit}`,
                project(0, m.minY, mainT), project(0, m.maxY, mainT)
            );
        } else {
            draw3DMeasureSpan(
                ctx,
                project(m.minX, 0, m.T + 12), project(m.maxX, 0, m.T + 12),
                `▶ ${bp3d.activeParam.toUpperCase()}: ${curVal} ${curUnit}`,
                project(m.minX, 0, mainT), project(m.maxX, 0, mainT)
            );
        }
    }

    ctx.save();
    ctx.font = 'bold 11px monospace';
    ctx.fillStyle = '#00F0FF';
    ctx.fillText(`${m.label} // ${formatCaliperNumber(m.L)} × ${formatCaliperNumber(m.W)} × ${formatCaliperNumber(m.T)} mm`, 10, 18);
    if (activeK) {
        ctx.fillStyle = '#00FF88';
        ctx.fillText(`🎯 CALIPER FOCUS: ${bp3d.activeParam.toUpperCase()}`, 10, 33);
    }
    ctx.restore();
}

function isErgonomicMouseBlueprint() {
    const feats = blueprintState.features || [];
    const assembly = blueprintState.assembly || [];
    const params = blueprintState.parameters || {};
    if (feats.some(f => f && /mouse|thumb_wing|palm_arch/i.test(String(f.type || '') + ' ' + String(f.profile || '')))) return true;
    if (assembly.some(a => a && /mouse|triathlon|mx master/i.test(String(a.name || '')))) return true;
    return (params.thumb_wing_proj !== undefined || params.peak_from_rear !== undefined);
}

function getErgonomicMouseSpec() {
    const params = blueprintState.parameters || {};
    function gv(names, fallback) {
        for (const n of names) {
            for (const [k, p] of Object.entries(params)) {
                if (k.toLowerCase() === n.toLowerCase()) {
                    const raw = (p && typeof p === 'object') ? (p.override !== undefined ? p.override : p.value) : p;
                    const v = Number(raw);
                    if (!isNaN(v) && v > 0) return v;
                }
            }
        }
        return fallback;
    }
    const length = gv(['length', 'overall_length'], 115.5);
    const width = gv(['width', 'max_width'], 74.5);
    const height = gv(['height', 'thickness'], 45.2);
    const frontWidth = Math.min(width * 0.92, gv(['front_width', 'body_width'], width * 0.75));
    const thumbProj = Math.min(width * 0.4, gv(['thumb_wing_proj'], Math.max(0, width - frontWidth)));
    const peakFromRear = Math.min(length * 0.75, Math.max(length * 0.25, gv(['peak_from_rear'], length * 0.44)));
    const frontHeight = Math.min(height * 0.7, gv(['front_height', 'nose_height'], height * 0.41));
    const baseLength = Math.min(length, gv(['base_length'], length * 0.9));
    const baseWidth = Math.min(width, gv(['base_width'], width * 0.88));
    return { length, width, height, frontWidth, thumbProj, peakFromRear, frontHeight, baseLength, baseWidth };
}

function getMouseHalfSection(u, s) {
    // u in [0..1] from rear heel (0) to front nose (1)
    // Returns { yLeft (top/thumb side, negative Y), yRight (right side, positive Y), zTop, zTilt }
    const halfFront = s.frontWidth / 2;
    const peakU = s.peakFromRear / s.length;

    // Right side contour (smooth convex palm -> gentle inward waist -> rounded nose)
    let rFrac = 1.0;
    if (u < 0.16) rFrac = Math.sqrt(Math.max(0.05, u / 0.16));
    else if (u > 0.86) rFrac = Math.sqrt(Math.max(0.08, (1.0 - u) / 0.14)) * 0.95;
    else rFrac = 1.0 - 0.05 * Math.sin(((u - 0.16) / 0.7) * Math.PI);
    const yRight = halfFront * rFrac;

    // Left side contour (includes sculpted asymmetric thumb wing flaring out around u = 0.25..0.68)
    let lBase = halfFront * rFrac;
    let wing = 0;
    if (u > 0.12 && u < 0.76) {
        const wu = (u - 0.12) / 0.64;
        wing = s.thumbProj * Math.pow(Math.sin(wu * Math.PI), 1.35);
    }
    const yLeft = -(lBase + wing);

    // Ergonomic arch height zTop(u)
    let zTop;
    if (u <= peakU) {
        const t = u / Math.max(0.05, peakU);
        zTop = s.height * (0.28 + 0.72 * Math.sin(t * Math.PI * 0.5));
    } else {
        const t = (u - peakU) / Math.max(0.05, 1.0 - peakU);
        zTop = s.frontHeight + (s.height - s.frontHeight) * Math.pow(Math.cos(t * Math.PI * 0.5), 1.15);
    }
    if (u < 0.04) zTop *= (0.45 + 0.55 * (u / 0.04));
    if (u > 0.95) zTop *= (0.55 + 0.45 * ((1.0 - u) / 0.05));

    return { yLeft, yRight, zTop, wing };
}

function renderErgonomicMouseSVG(svg, mode) {
    const s = getErgonomicMouseSpec();
    const L = s.length, W = s.width, H = s.height;

    let out = `
        <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#00F0FF" />
            </marker>
            <marker id="arrow-green" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#00FF88" />
            </marker>
            <linearGradient id="mouse-shade" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stop-color="rgba(120, 245, 255, 0.28)" />
                <stop offset="50%" stop-color="rgba(0, 210, 245, 0.18)" />
                <stop offset="100%" stop-color="rgba(0, 120, 175, 0.26)" />
            </linearGradient>
        </defs>
        <pattern id="eng-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(0, 240, 255, 0.05)" stroke-width="0.5"/>
        </pattern>
        <rect width="600" height="400" fill="url(#eng-grid)" />
    `;

    function drawTopView(cx, cy, maxW, maxH) {
        const sc = Math.min(maxW / L, maxH / W);
        const x0 = cx - (L * sc) / 2;
        const yOff = (s.thumbProj * 0.35) * sc;
        const steps = 36;
        const topPts = [];
        const botPts = [];
        for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            const sec = getMouseHalfSection(u, s);
            const px = x0 + u * L * sc;
            topPts.push([px, cy + yOff + sec.yLeft * sc]);
            botPts.push([px, cy + yOff + sec.yRight * sc]);
        }
        let d = `M ${topPts[0][0].toFixed(1)} ${topPts[0][1].toFixed(1)} `;
        for (let i = 1; i < topPts.length; i++) d += `L ${topPts[i][0].toFixed(1)} ${topPts[i][1].toFixed(1)} `;
        for (let i = botPts.length - 1; i >= 0; i--) d += `L ${botPts[i][0].toFixed(1)} ${botPts[i][1].toFixed(1)} `;
        d += 'Z';

        const minY = Math.min(...topPts.map(p => p[1]));
        const maxY = Math.max(...botPts.map(p => p[1]));
        const xEnd = x0 + L * sc;

        // Centerline
        out += `<line x1="${(x0 - 14).toFixed(1)}" y1="${(cy + yOff).toFixed(1)}" x2="${(xEnd + 14).toFixed(1)}" y2="${(cy + yOff).toFixed(1)}" stroke="rgba(0,240,255,0.38)" stroke-dasharray="8,4,2,4" stroke-width="1" />`;
        // Sculpted outer silhouette
        out += `<path d="${d}" fill="url(#mouse-shade)" stroke="#00F0FF" stroke-width="2" />`;
        // Inner thumb-rest contour ridge
        const ridgePts = [];
        for (let i = 5; i <= 27; i++) {
            const u = i / steps;
            const sec = getMouseHalfSection(u, s);
            ridgePts.push(`${(x0 + u * L * sc).toFixed(1)},${(cy + yOff + (sec.yLeft + sec.wing * 0.65) * sc).toFixed(1)}`);
        }
        out += `<polyline points="${ridgePts.join(' ')}" fill="none" stroke="rgba(255,179,0,0.65)" stroke-width="1.2" stroke-dasharray="4,3" />`;

        // L/R button split seam + Scroll wheel + Mode-shift button
        const wheelX = xEnd - 23.5 * sc;
        const wheelY = cy + yOff;
        out += `<line x1="${(xEnd - 44 * sc).toFixed(1)}" y1="${wheelY.toFixed(1)}" x2="${xEnd.toFixed(1)}" y2="${wheelY.toFixed(1)}" stroke="rgba(0,240,255,0.55)" stroke-width="1" />`;
        out += `<rect x="${(wheelX - 8 * sc).toFixed(1)}" y="${(wheelY - 3.6 * sc).toFixed(1)}" width="${(16 * sc).toFixed(1)}" height="${(7.2 * sc).toFixed(1)}" rx="3" fill="rgba(220,250,255,0.35)" stroke="#FFFFFF" stroke-width="1.2" />`;
        out += `<rect x="${(wheelX - 18 * sc).toFixed(1)}" y="${(wheelY - 2.6 * sc).toFixed(1)}" width="${(6 * sc).toFixed(1)}" height="${(5.2 * sc).toFixed(1)}" rx="1.5" fill="rgba(0,240,255,0.28)" stroke="#00F0FF" stroke-width="1" />`;

        // Title & Dimensions
        out += `<text x="${cx.toFixed(1)}" y="${(minY - 12).toFixed(1)}" fill="#00F0FF" font-family="monospace" font-size="11" font-weight="700" text-anchor="middle">TOP VIEW (XY — ASYMMETRIC THUMB WING)</text>`;
        const dimY = maxY + 18;
        out += `<line x1="${x0.toFixed(1)}" y1="${dimY.toFixed(1)}" x2="${xEnd.toFixed(1)}" y2="${dimY.toFixed(1)}" stroke="#00FF88" stroke-width="1.2" marker-start="url(#arrow-green)" marker-end="url(#arrow-green)" />`;
        out += `<text x="${cx.toFixed(1)}" y="${(dimY - 4).toFixed(1)}" fill="#00FF88" font-family="monospace" font-size="10.5" font-weight="700" text-anchor="middle">${formatCaliperNumber(L)} mm</text>`;
        const dimX = x0 - 18;
        out += `<line x1="${dimX.toFixed(1)}" y1="${minY.toFixed(1)}" x2="${dimX.toFixed(1)}" y2="${maxY.toFixed(1)}" stroke="#00FF88" stroke-width="1.2" marker-start="url(#arrow-green)" marker-end="url(#arrow-green)" />`;
        out += `<text x="${(dimX - 6).toFixed(1)}" y="${((minY + maxY) / 2 + 4).toFixed(1)}" fill="#00FF88" font-family="monospace" font-size="10.5" font-weight="700" text-anchor="end">${formatCaliperNumber(W)}</text>`;
    }

    function drawSideElevation(cx, cy, maxW, maxH) {
        const sc = Math.min(maxW / L, maxH / H);
        const x0 = cx - (L * sc) / 2;
        const baseY = cy + (H * sc) / 2;
        const steps = 36;
        let d = `M ${(x0 + 4 * sc).toFixed(1)} ${baseY.toFixed(1)} `;
        for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            const sec = getMouseHalfSection(u, s);
            d += `L ${(x0 + u * L * sc).toFixed(1)} ${(baseY - sec.zTop * sc).toFixed(1)} `;
        }
        d += `L ${(x0 + (L - 3) * sc).toFixed(1)} ${baseY.toFixed(1)} Z`;

        // Desk baseline
        out += `<line x1="${(x0 - 14).toFixed(1)}" y1="${baseY.toFixed(1)}" x2="${(x0 + L * sc + 14).toFixed(1)}" y2="${baseY.toFixed(1)}" stroke="rgba(255,179,0,0.45)" stroke-dasharray="5,3" stroke-width="1" />`;
        out += `<path d="${d}" fill="url(#mouse-shade)" stroke="#00F0FF" stroke-width="2" />`;

        // Side thumb gesture button + scroll wheel peek
        const wx = x0 + (L - 23.5) * sc;
        const wy = baseY - getMouseHalfSection((L - 23.5) / L, s).zTop * sc;
        out += `<ellipse cx="${wx.toFixed(1)}" cy="${(wy - 1.5).toFixed(1)}" rx="${(7 * sc).toFixed(1)}" ry="${(3.5 * sc).toFixed(1)}" fill="rgba(230,250,255,0.45)" stroke="#FFFFFF" stroke-width="1.1" />`;
        const gx = x0 + (L * 0.56) * sc;
        const gy = baseY - (H * 0.34) * sc;
        out += `<circle cx="${gx.toFixed(1)}" cy="${gy.toFixed(1)}" r="${Math.max(4, 4.5 * sc).toFixed(1)}" fill="rgba(255,179,0,0.25)" stroke="#FFB300" stroke-width="1.2" />`;

        const peakX = x0 + s.peakFromRear * sc;
        const peakY = baseY - H * sc;
        out += `<line x1="${peakX.toFixed(1)}" y1="${baseY.toFixed(1)}" x2="${peakX.toFixed(1)}" y2="${peakY.toFixed(1)}" stroke="rgba(0,255,136,0.45)" stroke-dasharray="3,3" stroke-width="1" />`;

        out += `<text x="${cx.toFixed(1)}" y="${(peakY - 12).toFixed(1)}" fill="#00F0FF" font-family="monospace" font-size="11" font-weight="700" text-anchor="middle">LEFT/RIGHT PROFILE (XZ — PALM ARCH)</text>`;
        const dimX = x0 + L * sc + 18;
        out += `<line x1="${dimX.toFixed(1)}" y1="${peakY.toFixed(1)}" x2="${dimX.toFixed(1)}" y2="${baseY.toFixed(1)}" stroke="#00FF88" stroke-width="1.2" marker-start="url(#arrow-green)" marker-end="url(#arrow-green)" />`;
        out += `<text x="${(dimX + 6).toFixed(1)}" y="${((peakY + baseY) / 2 + 4).toFixed(1)}" fill="#00FF88" font-family="monospace" font-size="10.5" font-weight="700">${formatCaliperNumber(H)}</text>`;
    }

    function drawCrossSectionView(cx, cy, maxW, maxH) {
        const sc = Math.min(maxW / W, maxH / H);
        const baseY = cy + (H * sc) / 2;
        const peakU = s.peakFromRear / s.length;
        const sec = getMouseHalfSection(peakU, s);
        const xL = cx + sec.yLeft * sc;
        const xR = cx + sec.yRight * sc;
        const bodyL = cx - (s.frontWidth / 2) * sc;
        const topY = baseY - H * sc;

        // Asymmetric domed ergonomic cross-section with left flared thumb wing
        const d = `M ${xL.toFixed(1)} ${(baseY - 4 * sc).toFixed(1)} ` +
                  `Q ${(xL + s.thumbProj * 0.45 * sc).toFixed(1)} ${(baseY - 11 * sc).toFixed(1)} ${bodyL.toFixed(1)} ${(baseY - H * 0.62 * sc).toFixed(1)} ` +
                  `Q ${(cx - 4 * sc).toFixed(1)} ${(topY - 3 * sc).toFixed(1)} ${(cx + 12 * sc).toFixed(1)} ${(topY + 4 * sc).toFixed(1)} ` +
                  `Q ${(xR + 2 * sc).toFixed(1)} ${(baseY - H * 0.55 * sc).toFixed(1)} ${xR.toFixed(1)} ${(baseY - 5 * sc).toFixed(1)} ` +
                  `L ${(xR - 4 * sc).toFixed(1)} ${baseY.toFixed(1)} ` +
                  `L ${(xL + 4 * sc).toFixed(1)} ${baseY.toFixed(1)} Z`;

        out += `<line x1="${(xL - 12).toFixed(1)}" y1="${baseY.toFixed(1)}" x2="${(xR + 12).toFixed(1)}" y2="${baseY.toFixed(1)}" stroke="rgba(255,179,0,0.45)" stroke-dasharray="5,3" stroke-width="1" />`;
        out += `<path d="${d}" fill="url(#mouse-shade)" stroke="#00F0FF" stroke-width="2" />`;
        out += `<text x="${cx.toFixed(1)}" y="${(topY - 14).toFixed(1)}" fill="#00F0FF" font-family="monospace" font-size="10.5" font-weight="700" text-anchor="middle">REAR/FRONT SECTION (YZ)</text>`;
        out += `<line x1="${xL.toFixed(1)}" y1="${(baseY + 16).toFixed(1)}" x2="${xR.toFixed(1)}" y2="${(baseY + 16).toFixed(1)}" stroke="#00FF88" stroke-width="1.2" marker-start="url(#arrow-green)" marker-end="url(#arrow-green)" />`;
        out += `<text x="${cx.toFixed(1)}" y="${(baseY + 30).toFixed(1)}" fill="#00FF88" font-family="monospace" font-size="10.5" font-weight="700" text-anchor="middle">${formatCaliperNumber(W)} × ${formatCaliperNumber(H)} mm</text>`;
    }

    if (mode === 'top') {
        drawTopView(310, 200, 420, 260);
    } else if (mode === 'front') {
        drawSideElevation(300, 210, 430, 220);
    } else if (mode === 'side') {
        drawCrossSectionView(300, 210, 320, 220);
    } else {
        out += `<line x1="382" y1="14" x2="382" y2="386" stroke="rgba(0,240,255,0.16)" stroke-width="1" />`;
        out += `<line x1="14" y1="215" x2="376" y2="215" stroke="rgba(0,240,255,0.14)" stroke-width="1" />`;
        drawTopView(206, 108, 280, 140);
        drawSideElevation(202, 310, 275, 115);
        drawCrossSectionView(490, 205, 165, 140);
    }

    svg.innerHTML = out;
    const scaleTag = document.getElementById('blueprint-scale-tag');
    if (scaleTag) {
        scaleTag.innerText = `ERGONOMIC MOUSE SPEC // ${formatCaliperNumber(L)} × ${formatCaliperNumber(W)} × ${formatCaliperNumber(H)} mm`;
    }
}

function renderErgonomicMouse3D(ctx, W, H) {
    const s = getErgonomicMouseSpec();
    const L = s.length, Wd = s.width, Ht = s.height;
    const activeK = (bp3d.activeParam || '').toLowerCase();

    const scale = (Math.min(W, H) / Math.max(L * 0.95, Wd * 1.4, 90)) * bp3d.zoom;
    const cx = W / 2;
    const cy = H * 0.56;

    const cosY = Math.cos(bp3d.rotY), sinY = Math.sin(bp3d.rotY);
    const cosX = Math.cos(bp3d.rotX), sinX = Math.sin(bp3d.rotX);

    function project(wx, wy, wz) {
        // World: X = rear(-L/2)..front(+L/2), Y = left(-)..right(+), Z = desk(0)..top(+Ht)
        const x = (wx - (bp3d.focusX || 0)) * scale;
        const y = -(wz - Ht * 0.42 - (bp3d.focusZ || 0)) * scale;
        const z = (wy - (bp3d.focusY || 0)) * scale;
        const x1 = x * cosY + z * sinY;
        const z1 = -x * sinY + z * cosY;
        const y2 = y * cosX - z1 * sinX;
        const z2 = y * sinX + z1 * cosX;
        return [cx + x1, cy + y2, z2];
    }

    // Build sculpted 3D lofted shell ribs along X
    const uCount = 12;
    const vCount = 9; // cross-section points from left edge -> arched crown -> right edge -> base
    const ribs = [];

    for (let i = 0; i <= uCount; i++) {
        const u = i / uCount;
        const wx = -L / 2 + u * L;
        const sec = getMouseHalfSection(u, s);
        const spanY = sec.yRight - sec.yLeft;
        const ring = [];
        // Upper dome points (left to right)
        for (let j = 0; j < vCount; j++) {
            const v = j / (vCount - 1); // 0 = left/thumb edge, 1 = right edge
            const wy = sec.yLeft + v * spanY;
            // Asymmetric crown shifted slightly right of thumb wing
            const wingFrac = sec.wing / Math.max(spanY, 1);
            let hProfile;
            if (v < wingFrac * 0.9) {
                // Low sculpted thumb shelf
                const vt = v / Math.max(0.05, wingFrac * 0.9);
                hProfile = 0.08 + 0.16 * vt;
            } else {
                const vt = (v - wingFrac * 0.9) / Math.max(0.05, 1.0 - wingFrac * 0.9);
                // Smooth arched palm dome tilting slightly downward toward right fingers
                hProfile = Math.pow(Math.sin(vt * Math.PI), 0.78) * (1.06 - 0.16 * vt);
                hProfile = Math.max(0.08, Math.min(1.0, hProfile));
            }
            const wz = sec.zTop * hProfile;
            ring.push({ pt: project(wx, wy, wz), u, v, isWing: v < wingFrac * 1.15 });
        }
        // Flat desk base return edge
        ring.push({ pt: project(wx, sec.yRight * 0.9, 0), u, v: 1.0, isBase: true });
        ring.push({ pt: project(wx, sec.yLeft * 0.9, 0), u, v: 0.0, isBase: true });
        ribs.push(ring);
    }

    const hlThumb = /thumb/.test(activeK);
    const hlFront = /front/.test(activeK);
    const hlBase = /base/.test(activeK);
    const hlHeight = /height|peak/.test(activeK);

    const faces = [];
    for (let i = 0; i < uCount; i++) {
        const rA = ribs[i];
        const rB = ribs[i + 1];
        const uMid = (i + 0.5) / uCount;
        const len = rA.length;
        for (let j = 0; j < len; j++) {
            const k = (j + 1) % len;
            const isBaseFace = (rA[j].isBase && rA[k].isBase);
            const isWingFace = (rA[j].isWing || rA[k].isWing) && !isBaseFace;
            const isFrontFace = uMid > 0.72 && !isBaseFace;
            const isPeakFace = Math.abs(uMid - (s.peakFromRear / L)) < 0.16 && !isBaseFace && !isWingFace;

            let hl = false;
            if (hlThumb && isWingFace) hl = true;
            else if (hlFront && isFrontFace) hl = true;
            else if (hlBase && isBaseFace) hl = true;
            else if (hlHeight && isPeakFace) hl = true;

            const shade = isBaseFace ? 0.16 : (0.18 + 0.22 * Math.sin(((j + 0.5) / vCount) * Math.PI));
            let fill = `rgba(0, 220, 255, ${shade.toFixed(2)})`;
            let stroke = 'rgba(0, 240, 255, 0.52)';
            let lw = 0.85;
            if (hl) {
                fill = 'rgba(0, 255, 136, 0.48)';
                stroke = '#00FF88';
                lw = 1.25;
            } else if (isWingFace) {
                fill = 'rgba(255, 179, 0, 0.24)';
                stroke = 'rgba(255, 179, 0, 0.65)';
            }

            faces.push({
                pts: [rA[j].pt, rA[k].pt, rB[k].pt, rB[j].pt],
                fill, stroke, lw
            });
        }
    }

    // Add 3D scroll wheel accent on front upper crown
    const wheelX = L / 2 - 23.5;
    const wheelZ = getMouseHalfSection((L - 23.5) / L, s).zTop;
    const wVerts = [
        project(wheelX - 7, -3.2, wheelZ - 2), project(wheelX + 7, -3.2, wheelZ - 2),
        project(wheelX + 7, 3.2, wheelZ - 2),  project(wheelX - 7, 3.2, wheelZ - 2),
        project(wheelX - 6, -3.2, wheelZ + 3), project(wheelX + 6, -3.2, wheelZ + 3),
        project(wheelX + 6, 3.2, wheelZ + 3),  project(wheelX - 6, 3.2, wheelZ + 3)
    ];
    [[4,5,6,7],[0,1,5,4],[2,3,7,6],[0,3,7,4],[1,2,6,5]].forEach(idx => {
        faces.push({
            pts: idx.map(n => wVerts[n]),
            fill: 'rgba(235, 250, 255, 0.65)',
            stroke: '#FFFFFF',
            lw: 1.0
        });
    });

    faces.forEach(f => {
        f.depth = f.pts.reduce((acc, p) => acc + p[2], 0) / f.pts.length;
    });
    faces.sort((a, b) => a.depth - b.depth);

    faces.forEach(f => {
        ctx.beginPath();
        ctx.moveTo(f.pts[0][0], f.pts[0][1]);
        for (let i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i][0], f.pts[i][1]);
        ctx.closePath();
        ctx.fillStyle = f.fill;
        ctx.fill();
        ctx.strokeStyle = f.stroke;
        ctx.lineWidth = f.lw;
        ctx.stroke();
    });

    // Active Caliper Mode 3D Measurement Bracket
    if (activeK) {
        const paramObj = blueprintState.parameters && blueprintState.parameters[bp3d.activeParam];
        const curVal = paramObj ? formatCaliperNumber(paramObj.override !== undefined ? paramObj.override : paramObj.value) : '';
        const curUnit = (paramObj && paramObj.unit) ? paramObj.unit : 'mm';
        const peakX = -L / 2 + s.peakFromRear;
        const peakSec = getMouseHalfSection(s.peakFromRear / L, s);

        if (/thumb/.test(activeK)) {
            const bodyL = -(s.frontWidth / 2);
            draw3DMeasureSpan(
                ctx,
                project(peakX, peakSec.yLeft, 18), project(peakX, bodyL, 18),
                `▶ THUMB WING: ${curVal} ${curUnit}`,
                project(peakX, peakSec.yLeft, 3), project(peakX, bodyL, 10)
            );
        } else if (/front_width/.test(activeK)) {
            const fx = L / 2 - 22;
            const fw = s.frontWidth / 2;
            draw3DMeasureSpan(
                ctx,
                project(fx, -fw, s.frontHeight + 16), project(fx, fw, s.frontHeight + 16),
                `▶ FRONT WIDTH: ${curVal} ${curUnit}`,
                project(fx, -fw, 8), project(fx, fw, 8)
            );
        } else if (/front_height/.test(activeK)) {
            const fx = L / 2 - 6;
            draw3DMeasureSpan(
                ctx,
                project(fx + 14, 0, 0), project(fx + 14, 0, s.frontHeight),
                `▶ FRONT HEIGHT: ${curVal} ${curUnit}`,
                project(fx, 0, 0), project(fx, 0, s.frontHeight)
            );
        } else if (/peak_from_rear/.test(activeK)) {
            draw3DMeasureSpan(
                ctx,
                project(-L / 2, 0, Ht + 12), project(peakX, 0, Ht + 12),
                `▶ PEAK FROM REAR: ${curVal} ${curUnit}`,
                project(-L / 2, 0, 10), project(peakX, 0, Ht)
            );
        } else if (/height/.test(activeK)) {
            draw3DMeasureSpan(
                ctx,
                project(peakX, peakSec.yRight + 14, 0), project(peakX, peakSec.yRight + 14, Ht),
                `▶ PEAK HEIGHT: ${curVal} ${curUnit}`,
                project(peakX, 0, 0), project(peakX, 0, Ht)
            );
        } else if (/base_width/.test(activeK)) {
            draw3DMeasureSpan(
                ctx,
                project(0, -s.baseWidth / 2, -10), project(0, s.baseWidth / 2, -10),
                `▶ BASE WIDTH: ${curVal} ${curUnit}`,
                project(0, -s.baseWidth / 2, 0), project(0, s.baseWidth / 2, 0)
            );
        } else if (/base_length/.test(activeK)) {
            draw3DMeasureSpan(
                ctx,
                project(-s.baseLength / 2, 0, -10), project(s.baseLength / 2, 0, -10),
                `▶ BASE LENGTH: ${curVal} ${curUnit}`,
                project(-s.baseLength / 2, 0, 0), project(s.baseLength / 2, 0, 0)
            );
        } else if (/width/.test(activeK)) {
            draw3DMeasureSpan(
                ctx,
                project(peakX, peakSec.yLeft, Ht + 12), project(peakX, peakSec.yRight, Ht + 12),
                `▶ MAX WIDTH: ${curVal} ${curUnit}`,
                project(peakX, peakSec.yLeft, 4), project(peakX, peakSec.yRight, 8)
            );
        } else {
            draw3DMeasureSpan(
                ctx,
                project(-L / 2, 0, Ht + 14), project(L / 2, 0, Ht + 14),
                `▶ LENGTH: ${curVal} ${curUnit}`,
                project(-L / 2, 0, 8), project(L / 2, 0, s.frontHeight)
            );
        }
    }

    ctx.save();
    ctx.font = 'bold 11px monospace';
    ctx.fillStyle = '#00F0FF';
    ctx.fillText(`ERGONOMIC MOUSE // ${formatCaliperNumber(L)} × ${formatCaliperNumber(Wd)} × ${formatCaliperNumber(Ht)} mm`, 10, 18);
    if (activeK) {
        ctx.fillStyle = '#00FF88';
        ctx.fillText(`🎯 CALIPER FOCUS: ${bp3d.activeParam.toUpperCase()}`, 10, 33);
    }
    ctx.restore();
}

function isCylindricalBlueprint() {
    const params = blueprintState.parameters || {};
    const feats = blueprintState.features || [];

    // 1. Explicit revolved / cylindrical feature hint
    const cylFeatRe = /(revolve|cylinder|cylindrical|tube|pipe|rod|shaft|barrel|pen|stylus|cone|ring|disc|circular)/i;
    if (feats.some(f => f && (cylFeatRe.test(String(f.type || '')) || cylFeatRe.test(String(f.profile || ''))))) {
        return true;
    }

    // 2. Assembly name hint
    const assembly = blueprintState.assembly || [];
    if (assembly.some(a => a && /(pen|stylus|cylinder|rod|tube|shaft|bottle|dowel|pipe|ring)/i.test(String(a.name || '')))) {
        return true;
    }

    // 3. Primary diameter parameter (excluding small secondary hole/bore keys)
    const keys = Object.keys(params);
    const hasPrimaryDia = keys.some(k => /^(diameter|outer_diameter|od|barrel_dia|barrel_diameter|body_diameter|cylinder_diameter)$/i.test(k));
    return hasPrimaryDia;
}

function getCylindricalBlueprintSpec() {
    const params = blueprintState.parameters || {};
    const feats = blueprintState.features || [];

    function gv(names, fallback = 0) {
        for (const n of names) {
            for (const [k, p] of Object.entries(params)) {
                if (k.toLowerCase() === n.toLowerCase()) {
                    const raw = (p && typeof p === 'object') ? (p.override !== undefined ? p.override : p.value) : p;
                    const v = Number(raw);
                    if (!isNaN(v) && v >= 0) return v;
                }
            }
        }
        for (const n of names) {
            for (const [k, p] of Object.entries(params)) {
                if (k.toLowerCase().includes(n.toLowerCase())) {
                    const raw = (p && typeof p === 'object') ? (p.override !== undefined ? p.override : p.value) : p;
                    const v = Number(raw);
                    if (!isNaN(v) && v >= 0) return v;
                }
            }
        }
        return fallback;
    }

    const diameter = Math.max(1.0, gv(['diameter', 'outer_diameter', 'od', 'barrel_dia', 'barrel_diameter', 'thickness'], 10.0));
    const length = Math.max(diameter * 0.5, gv(['length', 'overall_length', 'height', 'len'], 100.0));
    const innerDiameter = Math.min(diameter * 0.92, gv(['inner_diameter', 'id', 'bore_diameter', 'inner_dia'], 0));
    const coneLength = Math.min(length * 0.45, gv(['cone_length', 'nose_length', 'taper_length'], 0));
    const stylusCapLen = Math.min(length * 0.25, gv(['stylus_cap_len', 'cap_length', 'rear_cap_len'], 0));
    const gripLength = Math.min(length * 0.45, gv(['grip_length'], 0));
    const clipLength = Math.min(length * 0.65, gv(['clip_length'], 0));
    const rawClipProj = gv(['clip_projection', 'clip_protrusion'], 0);
    const maxWidth = gv(['width', 'max_width'], diameter + rawClipProj);
    const clipProjection = rawClipProj > 0 ? rawClipProj : Math.max(0, maxWidth - diameter);
    const hasAccentRings = feats.some(f => f && /accent_ring|collar/i.test(String(f.type || ''))) || gripLength > 0;
    const hasClip = clipLength > 0 && clipProjection > 0.2;

    return {
        length,
        diameter,
        innerDiameter,
        coneLength,
        stylusCapLen,
        gripLength,
        clipLength,
        clipProjection,
        maxWidth: Math.max(diameter, maxWidth),
        hasAccentRings,
        hasClip
    };
}

function renderCylindricalBlueprintSVG(svg, mode) {
    const s = getCylindricalBlueprintSpec();
    const L = s.length;
    const D = s.diameter;
    const R = D / 2;

    let out = `
        <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#00F0FF" />
            </marker>
            <marker id="arrow-green" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#00FF88" />
            </marker>
            <linearGradient id="cyl-shade-v" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stop-color="rgba(0, 240, 255, 0.28)" />
                <stop offset="30%" stop-color="rgba(160, 250, 255, 0.36)" />
                <stop offset="65%" stop-color="rgba(0, 175, 220, 0.14)" />
                <stop offset="100%" stop-color="rgba(0, 110, 160, 0.26)" />
            </linearGradient>
            <radialGradient id="cyl-end-rad" cx="38%" cy="35%" r="65%">
                <stop offset="0%" stop-color="rgba(180, 252, 255, 0.34)" />
                <stop offset="65%" stop-color="rgba(0, 210, 245, 0.16)" />
                <stop offset="100%" stop-color="rgba(0, 120, 170, 0.26)" />
            </radialGradient>
        </defs>
        <pattern id="eng-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(0, 240, 255, 0.05)" stroke-width="0.5"/>
        </pattern>
        <rect width="600" height="400" fill="url(#eng-grid)" />
    `;

    function drawLongitudinalView(cx, cy, maxPxW, maxPxH, title, showClipSide) {
        const sc = Math.min(maxPxW / Math.max(L, 20), maxPxH / Math.max(s.maxWidth * 1.4, D * 1.6, 18));
        // Enforce a readable minimum barrel height on screen for slender shafts/pens
        const rawH = D * sc;
        const barrelH = Math.max(rawH, Math.min(maxPxH * 0.52, 26));
        const radY = barrelH / 2;
        const visualYRatio = barrelH / Math.max(rawH, 0.01);
        const sL = L * sc;
        const x0 = cx - sL / 2;
        const x1 = cx + sL / 2;

        const capW = s.stylusCapLen * sc;
        const coneW = s.coneLength * sc;
        const tipRad = coneW > 0 ? Math.max(1.5, radY * 0.14) : radY;

        // Axis centerline
        out += `<line x1="${(x0 - 18).toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(x1 + 18).toFixed(1)}" y2="${cy.toFixed(1)}" stroke="rgba(0, 240, 255, 0.45)" stroke-dasharray="10,4,2,4" stroke-width="1" />`;

        // Main silhouette path (left rounded stylus cap or flat end -> barrel -> tapered cone or flat right end)
        const leftBodyX = x0 + (capW > 0 ? Math.min(capW * 0.45, radY) : 0);
        const coneStartX = x1 - coneW;
        let bodyPath = '';
        if (capW > 0) {
            bodyPath = `M ${leftBodyX.toFixed(1)} ${(cy - radY).toFixed(1)} ` +
                       `L ${coneStartX.toFixed(1)} ${(cy - radY).toFixed(1)} ` +
                       (coneW > 0 ? `L ${x1.toFixed(1)} ${(cy - tipRad).toFixed(1)} L ${x1.toFixed(1)} ${(cy + tipRad).toFixed(1)} L ${coneStartX.toFixed(1)} ${(cy + radY).toFixed(1)} ` : `L ${x1.toFixed(1)} ${(cy + radY).toFixed(1)} `) +
                       `L ${leftBodyX.toFixed(1)} ${(cy + radY).toFixed(1)} ` +
                       `Q ${x0.toFixed(1)} ${(cy + radY).toFixed(1)} ${x0.toFixed(1)} ${cy.toFixed(1)} ` +
                       `Q ${x0.toFixed(1)} ${(cy - radY).toFixed(1)} ${leftBodyX.toFixed(1)} ${(cy - radY).toFixed(1)} Z`;
        } else {
            bodyPath = `M ${x0.toFixed(1)} ${(cy - radY).toFixed(1)} ` +
                       `L ${coneStartX.toFixed(1)} ${(cy - radY).toFixed(1)} ` +
                       (coneW > 0 ? `L ${x1.toFixed(1)} ${(cy - tipRad).toFixed(1)} L ${x1.toFixed(1)} ${(cy + tipRad).toFixed(1)} L ${coneStartX.toFixed(1)} ${(cy + radY).toFixed(1)} ` : `L ${x1.toFixed(1)} ${(cy + radY).toFixed(1)} `) +
                       `L ${x0.toFixed(1)} ${(cy + radY).toFixed(1)} Z`;
        }

        out += `<path d="${bodyPath}" fill="url(#cyl-shade-v)" stroke="#00F0FF" stroke-width="1.8" />`;

        // Cylindrical contour seam lines (cap seam, cone seam, dual accent rings)
        if (capW > 0) {
            const capX = x0 + capW;
            out += `<line x1="${capX.toFixed(1)}" y1="${(cy - radY).toFixed(1)}" x2="${capX.toFixed(1)}" y2="${(cy + radY).toFixed(1)}" stroke="rgba(0, 240, 255, 0.7)" stroke-width="1.1" />`;
        }
        if (coneW > 0) {
            out += `<line x1="${coneStartX.toFixed(1)}" y1="${(cy - radY).toFixed(1)}" x2="${coneStartX.toFixed(1)}" y2="${(cy + radY).toFixed(1)}" stroke="rgba(0, 240, 255, 0.85)" stroke-width="1.3" />`;
        }
        if (s.hasAccentRings) {
            const ringBaseX = coneStartX - (s.gripLength > 0 ? s.gripLength * sc : sL * 0.18);
            if (ringBaseX > x0 + capW + 4 && ringBaseX < coneStartX - 4) {
                out += `<line x1="${ringBaseX.toFixed(1)}" y1="${(cy - radY).toFixed(1)}" x2="${ringBaseX.toFixed(1)}" y2="${(cy + radY).toFixed(1)}" stroke="#E6F7FF" stroke-width="1.5" />`;
                out += `<line x1="${(ringBaseX - 4).toFixed(1)}" y1="${(cy - radY).toFixed(1)}" x2="${(ringBaseX - 4).toFixed(1)}" y2="${(cy + radY).toFixed(1)}" stroke="#E6F7FF" stroke-width="1.5" />`;
            }
        }

        // Optional inner bore dashed hidden lines
        if (s.innerDiameter > 0) {
            const ir = (s.innerDiameter / 2) * sc * visualYRatio;
            out += `<line x1="${x0.toFixed(1)}" y1="${(cy - ir).toFixed(1)}" x2="${x1.toFixed(1)}" y2="${(cy - ir).toFixed(1)}" stroke="rgba(255, 179, 0, 0.65)" stroke-dasharray="5,3" stroke-width="1" />`;
            out += `<line x1="${x0.toFixed(1)}" y1="${(cy + ir).toFixed(1)}" x2="${x1.toFixed(1)}" y2="${(cy + ir).toFixed(1)}" stroke="rgba(255, 179, 0, 0.65)" stroke-dasharray="5,3" stroke-width="1" />`;
        }

        // Optional pocket clip
        let bottomEdgeY = cy + radY;
        if (s.hasClip) {
            const clipStartX = x0 + Math.max(capW + 4, sL * 0.08);
            const clipW = Math.min(s.clipLength * sc, (coneStartX - clipStartX) * 0.92);
            if (showClipSide) {
                const clipH = Math.max(5, Math.min(18, s.clipProjection * sc * Math.min(visualYRatio, 1.8)));
                const cyClip = cy + radY;
                out += `<path d="M ${clipStartX.toFixed(1)} ${cyClip.toFixed(1)} L ${(clipStartX + 4).toFixed(1)} ${(cyClip + clipH).toFixed(1)} L ${(clipStartX + clipW - 3).toFixed(1)} ${(cyClip + clipH).toFixed(1)} Q ${(clipStartX + clipW).toFixed(1)} ${(cyClip + clipH).toFixed(1)} ${(clipStartX + clipW).toFixed(1)} ${(cyClip + clipH * 0.45).toFixed(1)} L ${(clipStartX + clipW - 6).toFixed(1)} ${(cyClip + clipH * 0.45).toFixed(1)}" fill="rgba(255, 179, 0, 0.25)" stroke="#FFB300" stroke-width="1.5" />`;
                bottomEdgeY = cyClip + clipH;
            } else {
                // Front view: clip strip centered on barrel
                const stripH = Math.max(3, radY * 0.34);
                out += `<rect x="${clipStartX.toFixed(1)}" y="${(cy - stripH / 2).toFixed(1)}" width="${clipW.toFixed(1)}" height="${stripH.toFixed(1)}" rx="2" fill="rgba(255, 179, 0, 0.28)" stroke="#FFB300" stroke-width="1.2" />`;
            }
        }

        // Title
        out += `<text x="${cx.toFixed(1)}" y="${(cy - radY - 16).toFixed(1)}" fill="#00F0FF" font-family="monospace" font-size="11" font-weight="700" text-anchor="middle">${title}</text>`;

        // Overall Length Dimension
        const dimY = bottomEdgeY + 20;
        out += `
            <line x1="${x0.toFixed(1)}" y1="${dimY.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${dimY.toFixed(1)}" stroke="#00FF88" stroke-width="1.2" marker-start="url(#arrow-green)" marker-end="url(#arrow-green)" />
            <line x1="${x0.toFixed(1)}" y1="${(cy + radY).toFixed(1)}" x2="${x0.toFixed(1)}" y2="${(dimY + 5).toFixed(1)}" stroke="rgba(0,255,136,0.3)" stroke-width="0.8"/>
            <line x1="${x1.toFixed(1)}" y1="${(cy + tipRad).toFixed(1)}" x2="${x1.toFixed(1)}" y2="${(dimY + 5).toFixed(1)}" stroke="rgba(0,255,136,0.3)" stroke-width="0.8"/>
            <text x="${cx.toFixed(1)}" y="${(dimY - 5).toFixed(1)}" fill="#00FF88" font-family="monospace" font-size="11" font-weight="700" text-anchor="middle">${formatCaliperNumber(L)} mm</text>
        `;

        // Barrel Diameter Dimension on left
        const dimX = x0 - 20;
        out += `
            <line x1="${dimX.toFixed(1)}" y1="${(cy - radY).toFixed(1)}" x2="${dimX.toFixed(1)}" y2="${(cy + radY).toFixed(1)}" stroke="#00FF88" stroke-width="1.1" marker-start="url(#arrow-green)" marker-end="url(#arrow-green)" />
            <line x1="${leftBodyX.toFixed(1)}" y1="${(cy - radY).toFixed(1)}" x2="${(dimX - 5).toFixed(1)}" y2="${(cy - radY).toFixed(1)}" stroke="rgba(0,255,136,0.3)" stroke-width="0.8"/>
            <line x1="${leftBodyX.toFixed(1)}" y1="${(cy + radY).toFixed(1)}" x2="${(dimX - 5).toFixed(1)}" y2="${(cy + radY).toFixed(1)}" stroke="rgba(0,255,136,0.3)" stroke-width="0.8"/>
            <text x="${(dimX - 6).toFixed(1)}" y="${(cy + 4).toFixed(1)}" fill="#00FF88" font-family="monospace" font-size="10.5" font-weight="700" text-anchor="end">Ø${formatCaliperNumber(D)}</text>
        `;
    }

    function drawCircularEndView(cx, cy, targetRadius, isFullView) {
        const r = targetRadius;
        const clipExtraPx = s.hasClip ? Math.max(10, (s.clipProjection / Math.max(D, 1)) * (r * 2)) : 0;

        // Crosshair centerlines
        const chExt = r + Math.max(18, clipExtraPx + 10);
        out += `<line x1="${(cx - chExt).toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(cx + chExt).toFixed(1)}" y2="${cy.toFixed(1)}" stroke="rgba(0, 240, 255, 0.45)" stroke-dasharray="8,4,2,4" stroke-width="1" />`;
        out += `<line x1="${cx.toFixed(1)}" y1="${(cy - r - 18).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${(cy + r + clipExtraPx + 18).toFixed(1)}" stroke="rgba(0, 240, 255, 0.45)" stroke-dasharray="8,4,2,4" stroke-width="1" />`;

        // Pocket clip radial projection on bottom of circle (matches top-view orientation)
        if (s.hasClip) {
            const clipW = Math.max(10, r * 0.34);
            const clipTop = cy + r - 3;
            out += `<rect x="${(cx - clipW / 2).toFixed(1)}" y="${clipTop.toFixed(1)}" width="${clipW.toFixed(1)}" height="${(clipExtraPx + 3).toFixed(1)}" rx="3" fill="rgba(255, 179, 0, 0.28)" stroke="#FFB300" stroke-width="1.6" />`;
        }

        // Main circular barrel cross-section
        out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="url(#cyl-end-rad)" stroke="#00F0FF" stroke-width="2.2" />`;

        // Concentric inner bore circle (for tubes/rings) or tapered nib circle (for pens/cones)
        if (s.innerDiameter > 0) {
            const ir = r * (s.innerDiameter / D);
            out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${ir.toFixed(1)}" fill="rgba(4, 10, 22, 0.8)" stroke="#FFB300" stroke-width="1.5" stroke-dasharray="4,3" />`;
        } else if (s.coneLength > 0) {
            const nibR = Math.max(3, r * 0.16);
            out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * 0.72).toFixed(1)}" fill="none" stroke="rgba(0, 240, 255, 0.28)" stroke-width="1" stroke-dasharray="3,3" />`;
            out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${nibR.toFixed(1)}" fill="rgba(230, 247, 255, 0.35)" stroke="#00F0FF" stroke-width="1.3" />`;
        }

        // Diagonal diameter arrow across the circle
        const ang = -Math.PI / 4;
        const ax1 = cx + r * Math.cos(ang), ay1 = cy + r * Math.sin(ang);
        const ax2 = cx - r * Math.cos(ang), ay2 = cy - r * Math.sin(ang);
        out += `<line x1="${ax2.toFixed(1)}" y1="${ay2.toFixed(1)}" x2="${ax1.toFixed(1)}" y2="${ay1.toFixed(1)}" stroke="#00FF88" stroke-width="1.3" marker-start="url(#arrow-green)" marker-end="url(#arrow-green)" />`;

        // Leader callout for Ø diameter
        const lx = ax1 + (isFullView ? 22 : 12);
        const ly = ay1 - (isFullView ? 18 : 12);
        out += `<polyline points="${ax1.toFixed(1)},${ay1.toFixed(1)} ${lx.toFixed(1)},${ly.toFixed(1)} ${(lx + (isFullView ? 58 : 42)).toFixed(1)},${ly.toFixed(1)}" fill="none" stroke="#00FF88" stroke-width="1.1" />`;
        out += `<text x="${(lx + 4).toFixed(1)}" y="${(ly - 4).toFixed(1)}" fill="#00FF88" font-family="monospace" font-size="${isFullView ? 13 : 11}" font-weight="700">Ø${formatCaliperNumber(D)} mm</text>`;

        // If pocket clip exists, show total width dimension across barrel + clip
        if (s.hasClip) {
            const dimX = cx + r + (isFullView ? 32 : 20);
            const yTop = cy - r;
            const yBot = cy + r + clipExtraPx;
            out += `
                <line x1="${dimX.toFixed(1)}" y1="${yTop.toFixed(1)}" x2="${dimX.toFixed(1)}" y2="${yBot.toFixed(1)}" stroke="#FFB300" stroke-width="1.1" marker-start="url(#arrow)" marker-end="url(#arrow)" />
                <line x1="${cx.toFixed(1)}" y1="${yTop.toFixed(1)}" x2="${(dimX + 4).toFixed(1)}" y2="${yTop.toFixed(1)}" stroke="rgba(255,179,0,0.35)" stroke-width="0.8" />
                <line x1="${cx.toFixed(1)}" y1="${yBot.toFixed(1)}" x2="${(dimX + 4).toFixed(1)}" y2="${yBot.toFixed(1)}" stroke="rgba(255,179,0,0.35)" stroke-width="0.8" />
                <text x="${(dimX + 6).toFixed(1)}" y="${((yTop + yBot) / 2 + 4).toFixed(1)}" fill="#FFB300" font-family="monospace" font-size="${isFullView ? 12 : 10}" font-weight="700">${formatCaliperNumber(s.maxWidth)}</text>
            `;
        }

        // Title & Profile Badge
        out += `<text x="${cx.toFixed(1)}" y="${(cy - r - (isFullView ? 34 : 26)).toFixed(1)}" fill="#00F0FF" font-family="monospace" font-size="${isFullView ? 13 : 10.5}" font-weight="700" text-anchor="middle">RIGHT VIEW (YZ CROSS-SECTION)</text>`;
        out += `<text x="${cx.toFixed(1)}" y="${(cy + r + clipExtraPx + (isFullView ? 34 : 28)).toFixed(1)}" fill="rgba(0, 240, 255, 0.7)" font-family="monospace" font-size="${isFullView ? 11 : 9.5}" text-anchor="middle">CIRCULAR PROFILE (REVOLVED)</text>`;
    }

    if (mode === 'top') {
        drawLongitudinalView(310, 200, 440, 140, 'TOP VIEW (XY PLANE — LONGITUDINAL)', true);
    } else if (mode === 'front') {
        drawLongitudinalView(310, 200, 440, 140, 'FRONT VIEW (XZ PLANE — ELEVATION)', false);
    } else if (mode === 'side') {
        drawCircularEndView(280, 205, 86, true);
    } else {
        // ALL VIEWS: Top & Front longitudinal on left, Enlarged Circular Side Cross-Section on right
        out += `<line x1="382" y1="14" x2="382" y2="386" stroke="rgba(0, 240, 255, 0.16)" stroke-width="1" />`;
        out += `<line x1="14" y1="205" x2="376" y2="205" stroke="rgba(0, 240, 255, 0.14)" stroke-width="1" />`;
        drawLongitudinalView(212, 108, 285, 76, 'TOP VIEW (XY PLANE)', true);
        drawLongitudinalView(212, 302, 285, 76, 'FRONT VIEW (XZ PLANE)', false);
        drawCircularEndView(486, 195, 44, false);
    }

    svg.innerHTML = out;
    const scaleTag = document.getElementById('blueprint-scale-tag');
    if (scaleTag) {
        scaleTag.innerText = `CYLINDRICAL SPEC // L ${formatCaliperNumber(L)}mm × Ø${formatCaliperNumber(D)}mm${s.hasClip ? ` (MAX W ${formatCaliperNumber(s.maxWidth)}mm)` : ''}`;
    }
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

    if (isTwoLegStandBlueprint()) {
        renderTwoLegStandSVG(svg, blueprintState.drawMode);
        return;
    }

    if (isContourMeshBlueprint()) {
        renderContourMeshSVG(svg, blueprintState.drawMode);
        return;
    }

    if (isErgonomicMouseBlueprint()) {
        renderErgonomicMouseSVG(svg, blueprintState.drawMode);
        return;
    }

    if (isCylindricalBlueprint()) {
        renderCylindricalBlueprintSVG(svg, blueprintState.drawMode);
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
    focusX: 0,
    focusY: 0,
    focusZ: 0,
    activeParam: null,
    animId: null,
    isDragging: false,
    lastX: 0,
    lastY: 0
};

function cancelBp3dAnim() {
    if (bp3d.animId) {
        cancelAnimationFrame(bp3d.animId);
        bp3d.animId = null;
    }
}

function animateBp3dCamera(target, durationMs = 420) {
    cancelBp3dAnim();
    const start = {
        rotX: bp3d.rotX,
        rotY: bp3d.rotY,
        zoom: bp3d.zoom,
        focusX: bp3d.focusX,
        focusY: bp3d.focusY,
        focusZ: bp3d.focusZ
    };
    const t0 = performance.now();

    function step(now) {
        const rawT = Math.min(1, (now - t0) / durationMs);
        // Cubic ease-out
        const e = 1 - Math.pow(1 - rawT, 3);
        bp3d.rotX = start.rotX + (target.rotX - start.rotX) * e;
        bp3d.rotY = start.rotY + (target.rotY - start.rotY) * e;
        bp3d.zoom = start.zoom + (target.zoom - start.zoom) * e;
        bp3d.focusX = start.focusX + (target.focusX - start.focusX) * e;
        bp3d.focusY = start.focusY + (target.focusY - start.focusY) * e;
        bp3d.focusZ = start.focusZ + (target.focusZ - start.focusZ) * e;
        updateBlueprint3D();
        if (rawT < 1) {
            bp3d.animId = requestAnimationFrame(step);
        } else {
            bp3d.animId = null;
        }
    }
    bp3d.animId = requestAnimationFrame(step);
}

function resetBlueprint3DCamera() {
    bp3d.activeParam = null;
    animateBp3dCamera({
        rotX: 0.5,
        rotY: -0.6,
        zoom: 1.0,
        focusX: 0,
        focusY: 0,
        focusZ: 0
    }, 380);
}

function focusBlueprint3DOnParam(paramKey, forceAnimate = false) {
    if (!paramKey) {
        resetBlueprint3DCamera();
        return;
    }
    if (!forceAnimate && bp3d.activeParam === paramKey) {
        updateBlueprint3D();
        return;
    }
    bp3d.activeParam = paramKey;
    const k = String(paramKey).toLowerCase();

    if (isContourMeshBlueprint()) {
        const m = getScaledContourMesh();
        const reg = m && m.focusRegions[k];
        if (reg) {
            animateBp3dCamera({
                rotX: reg.rotX !== undefined ? reg.rotX : 0.45,
                rotY: reg.rotY !== undefined ? reg.rotY : -0.35,
                zoom: reg.zoom !== undefined ? reg.zoom : 1.8,
                focusX: reg.focusX || 0,
                focusY: reg.focusY || 0,
                focusZ: reg.focusZ || 0
            });
        } else if (/thick|height/.test(k)) {
            animateBp3dCamera({ rotX: 0.14, rotY: -0.25, zoom: 1.75, focusX: 0, focusY: 0, focusZ: 0 });
        } else if (/width/.test(k)) {
            animateBp3dCamera({ rotX: 0.78, rotY: -1.15, zoom: 1.65, focusX: 0, focusY: 0, focusZ: 0 });
        } else {
            animateBp3dCamera({ rotX: 0.48, rotY: -0.32, zoom: 1.1, focusX: 0, focusY: 0, focusZ: 0 });
        }
        return;
    }

    if (isErgonomicMouseBlueprint()) {
        const s = getErgonomicMouseSpec();
        const peakX = -s.length / 2 + s.peakFromRear;
        if (/thumb/.test(k)) {
            animateBp3dCamera({ rotX: 0.65, rotY: 0.45, zoom: 1.9, focusX: peakX, focusY: -s.frontWidth * 0.55, focusZ: 0 });
        } else if (/front_width/.test(k)) {
            animateBp3dCamera({ rotX: 0.72, rotY: -1.15, zoom: 1.7, focusX: s.length * 0.3, focusY: 0, focusZ: 0 });
        } else if (/front_height/.test(k)) {
            animateBp3dCamera({ rotX: 0.16, rotY: -0.25, zoom: 2.0, focusX: s.length * 0.36, focusY: 0, focusZ: -6 });
        } else if (/peak_from_rear|height/.test(k)) {
            animateBp3dCamera({ rotX: 0.14, rotY: -0.18, zoom: 1.45, focusX: peakX * 0.5, focusY: 0, focusZ: 4 });
        } else if (/base/.test(k)) {
            animateBp3dCamera({ rotX: -0.55, rotY: -0.4, zoom: 1.3, focusX: 0, focusY: 0, focusZ: -12 });
        } else if (/width/.test(k)) {
            animateBp3dCamera({ rotX: 0.85, rotY: -1.35, zoom: 1.4, focusX: peakX * 0.4, focusY: 0, focusZ: 0 });
        } else {
            animateBp3dCamera({ rotX: 0.35, rotY: -0.35, zoom: 1.1, focusX: 0, focusY: 0, focusZ: 0 });
        }
        return;
    }

    if (isCylindricalBlueprint()) {
        const s = getCylindricalBlueprintSpec();
        const L = s.length;
        const R = s.diameter / 2;
        const xStart = -L / 2;
        const xEnd = L / 2;
        const coneStart = xEnd - s.coneLength;
        const clipStart = xStart + Math.max(s.stylusCapLen + 3, L * 0.08);
        const clipEnd = Math.min(coneStart - 2, clipStart + s.clipLength);
        const clipMidX = (clipStart + clipEnd) / 2;

        if (/stylus|rear_cap|cap_len/.test(k)) {
            animateBp3dCamera({
                rotX: 0.28,
                rotY: 0.42,
                zoom: 3.1,
                focusX: xStart + Math.max(s.stylusCapLen * 0.5, L * 0.05),
                focusY: 0,
                focusZ: 0
            });
            return;
        }
        if (/cone|nose|taper|nib/.test(k)) {
            animateBp3dCamera({
                rotX: 0.24,
                rotY: -0.38,
                zoom: 2.75,
                focusX: xEnd - Math.max(s.coneLength * 0.5, L * 0.08),
                focusY: 0,
                focusZ: 0
            });
            return;
        }
        if (/grip/.test(k)) {
            const gripMidX = coneStart - Math.max(s.gripLength * 0.5, L * 0.1);
            animateBp3dCamera({
                rotX: 0.25,
                rotY: -0.32,
                zoom: 2.4,
                focusX: gripMidX,
                focusY: 0,
                focusZ: 0
            });
            return;
        }
        if (/clip_proj|protrusion/.test(k)) {
            animateBp3dCamera({
                rotX: 0.16,
                rotY: 1.32,
                zoom: 3.2,
                focusX: clipMidX,
                focusY: R + s.clipProjection * 0.4,
                focusZ: 0
            });
            return;
        }
        if (/clip/.test(k)) {
            animateBp3dCamera({
                rotX: 0.34,
                rotY: -0.28,
                zoom: 2.15,
                focusX: clipMidX,
                focusY: R * 0.65,
                focusZ: 0
            });
            return;
        }
        if (/^width|max_width/.test(k)) {
            animateBp3dCamera({
                rotX: 0.18,
                rotY: 1.24,
                zoom: 2.65,
                focusX: clipMidX,
                focusY: s.clipProjection * 0.35,
                focusZ: 0
            });
            return;
        }
        if (/dia|thick|od|id|bore/.test(k)) {
            animateBp3dCamera({
                rotX: 0.2,
                rotY: 1.22,
                zoom: 2.8,
                focusX: 0,
                focusY: 0,
                focusZ: 0
            });
            return;
        }
        // Default cylindrical: full length overview
        animateBp3dCamera({
            rotX: 0.28,
            rotY: -0.26,
            zoom: 1.05,
            focusX: 0,
            focusY: 0,
            focusZ: 0
        });
        return;
    }

    // Generic rectangular / box blueprint focus presets
    if (/radius|fillet|corner/.test(k)) {
        animateBp3dCamera({ rotX: 0.65, rotY: -0.75, zoom: 2.0, focusX: 25, focusY: 15, focusZ: 0 });
    } else if (/thick|height|depth/.test(k)) {
        animateBp3dCamera({ rotX: 0.18, rotY: -0.35, zoom: 1.65, focusX: 0, focusY: 0, focusZ: 0 });
    } else if (/width/.test(k)) {
        animateBp3dCamera({ rotX: 0.45, rotY: -1.15, zoom: 1.45, focusX: 0, focusY: 0, focusZ: 0 });
    } else {
        animateBp3dCamera({ rotX: 0.42, rotY: -0.45, zoom: 1.15, focusX: 0, focusY: 0, focusZ: 0 });
    }
}

function draw3DMeasureSpan(ctx, pA, pB, label, extA = null, extB = null) {
    ctx.save();
    // Subtle extension guide lines from geometry to dimension line
    if (extA && extB) {
        ctx.strokeStyle = 'rgba(0, 255, 136, 0.45)';
        ctx.lineWidth = 1.0;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(extA[0], extA[1]); ctx.lineTo(pA[0], pA[1]);
        ctx.moveTo(extB[0], extB[1]); ctx.lineTo(pB[0], pB[1]);
        ctx.stroke();
        ctx.setLineDash([]);
    }

    // Main glowing caliper span line
    ctx.strokeStyle = '#00FF88';
    ctx.lineWidth = 2.4;
    ctx.shadowColor = '#00FF88';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(pA[0], pA[1]);
    ctx.lineTo(pB[0], pB[1]);
    ctx.stroke();

    // Crisp glowing endpoints
    [pA, pB].forEach(pt => {
        ctx.beginPath();
        ctx.arc(pt[0], pt[1], 4.2, 0, Math.PI * 2);
        ctx.fillStyle = '#00FF88';
        ctx.fill();
        ctx.strokeStyle = '#04121E';
        ctx.lineWidth = 1.2;
        ctx.stroke();
    });

    // Label pill at midpoint
    if (label) {
        const mx = (pA[0] + pB[0]) / 2;
        const my = (pA[1] + pB[1]) / 2 - 14;
        ctx.shadowBlur = 0;
        ctx.font = 'bold 12px monospace';
        const tw = ctx.measureText(label).width;
        const padX = 8, boxH = 20;
        const bx = Math.max(6, Math.min((ctx.canvas.width - tw - padX * 2 - 6), mx - tw / 2 - padX));
        const by = Math.max(40, Math.min(ctx.canvas.height - boxH - 6, my - boxH / 2));

        ctx.fillStyle = 'rgba(3, 18, 22, 0.92)';
        ctx.strokeStyle = '#00FF88';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.rect(bx, by, tw + padX * 2, boxH);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#00FF88';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, bx + padX, by + boxH / 2 + 0.5);
    }
    ctx.restore();
}

let bp3dResizeObs = null;

function resizeBlueprint3DCanvas() {
    if (!bp3d.canvas) return;
    const wrap = document.getElementById('blueprint-3d-wrap');
    if (!wrap) return;
    const w = Math.max(200, wrap.clientWidth || 300);
    const h = Math.max(160, wrap.clientHeight || 220);
    if (bp3d.canvas.width !== w || bp3d.canvas.height !== h) {
        bp3d.canvas.width = w;
        bp3d.canvas.height = h;
    }
    updateBlueprint3D();
}

function initBlueprint3D() {
    bp3d.canvas = document.getElementById('blueprint-3d-canvas');
    if (!bp3d.canvas) return;

    const wrap = document.getElementById('blueprint-3d-wrap');
    if (wrap) {
        bp3d.canvas.width = Math.max(200, wrap.clientWidth || 300);
        bp3d.canvas.height = Math.max(160, wrap.clientHeight || 220);
        if (!bp3dResizeObs && typeof ResizeObserver !== 'undefined') {
            bp3dResizeObs = new ResizeObserver(() => resizeBlueprint3DCanvas());
            bp3dResizeObs.observe(wrap);
        }
    }
    bp3d.ctx = bp3d.canvas.getContext('2d');

    bp3d.canvas.onmousedown = (e) => {
        cancelBp3dAnim();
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
        cancelBp3dAnim();
        bp3d.zoom *= (e.deltaY > 0 ? 0.9 : 1.1);
        bp3d.zoom = Math.max(0.4, Math.min(bp3d.zoom, 4.5));
        updateBlueprint3D();
    };

    bp3d.canvas.ontouchstart = (e) => {
        if (e.touches.length === 1) {
            cancelBp3dAnim();
            bp3d.isDragging = true;
            bp3d.lastX = e.touches[0].clientX;
            bp3d.lastY = e.touches[0].clientY;
        }
    };
    bp3d.canvas.ontouchmove = (e) => {
        if (!bp3d.isDragging || e.touches.length !== 1) return;
        e.preventDefault();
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

function renderTwoLegStand3D(ctx, W, H) {
    const s = getTwoLegStandSpec();
    const scale = (Math.min(W, H) / Math.max(s.edgeLen * 0.95, 220)) * 0.95 * bp3d.zoom;
    const cx = W / 2;
    const cy = H * 0.56;

    // World coordinates centered around assembly centroid:
    // X = front(-edgeLen/2) -> back(+edgeLen/2)
    // Y = left(-outerSpan/2) -> right(+outerSpan/2)
    // Z = up from desk (0 -> peakH)
    const xOff = s.screenFootX / 2;
    const zOff = s.peakH * 0.42;

    const cosY = Math.cos(bp3d.rotY), sinY = Math.sin(bp3d.rotY);
    const cosX = Math.cos(bp3d.rotX), sinX = Math.sin(bp3d.rotX);

    function project(wx, wy, wz) {
        const x = (wx - xOff) * scale;
        const y = -(wz - zOff) * scale; // screen Y down = -world Z
        const z = wy * scale;           // depth = world Y
        const x1 = x * cosY + z * sinY;
        const z1 = -x * sinY + z * cosY;
        const y2 = y * cosX - z1 * sinX;
        const z2 = y * sinX + z1 * cosX;
        return [cx + x1, cy + y2, z2];
    }

    // Subtle Desk Grid (Z = 0)
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 200, 0, 0.14)';
    ctx.lineWidth = 1;
    const gMinX = -20, gMaxX = s.screenFootX + 30;
    const gHalfY = s.outerSpan * 0.95;
    for (let gx = gMinX; gx <= gMaxX; gx += 40) {
        const a = project(gx, -gHalfY, 0);
        const b = project(gx, gHalfY, 0);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    for (let gy = -gHalfY; gy <= gHalfY; gy += 35) {
        const a = project(gMinX, gy, 0);
        const b = project(gMaxX, gy, 0);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    ctx.restore();

    const allFaces = [];

    function addExtrudedXZPrism(polyXZ, y0, y1, fillSide, fillCap, strokeCol, lw = 1.1) {
        const m = polyXZ.length;
        const v0 = polyXZ.map(([x, z]) => project(x, y0, z));
        const v1 = polyXZ.map(([x, z]) => project(x, y1, z));
        allFaces.push({ pts: v0, fill: fillCap, stroke: strokeCol, lw });
        allFaces.push({ pts: v1, fill: fillCap, stroke: strokeCol, lw });
        for (let i = 0; i < m; i++) {
            const j = (i + 1) % m;
            allFaces.push({
                pts: [v0[i], v0[j], v1[j], v1[i]],
                fill: fillSide,
                stroke: strokeCol,
                lw
            });
        }
    }

    const halfOut = s.outerSpan / 2;
    const halfEdge = s.edgeW / 2;
    const x1 = s.legStartX;
    const x2 = s.screenFootX;
    const xBack = s.legEndX;
    const z1 = s.legFrontUnderH;
    const z2 = s.rearUnderH;
    const zRearTop = Math.min(s.peakH - 2, z2 + s.lipH + 4);

    // Build Left Leg (sign=-1) & Right Leg (sign=+1)
    const legBodyPoly = [
        [x1, 0], [xBack, 0], [xBack, zRearTop], [x2, zRearTop], [x2, z2], [x1, z1]
    ];
    const cheekPoly = [
        [x1, z1], [x2, z2],
        [x2 - s.lipH * s.sinA, z2 + s.lipH * s.cosA],
        [x1 - s.lipH * s.sinA, z1 + s.lipH * s.cosA]
    ];

    [-1, 1].forEach(sign => {
        const yOuter = sign * halfOut;
        const yInner = sign * (halfOut - s.legW);
        const yCheekIn = sign * (halfOut - s.wallT);
        addExtrudedXZPrism(
            legBodyPoly,
            Math.min(yOuter, yInner), Math.max(yOuter, yInner),
            'rgba(255, 145, 0, 0.42)', 'rgba(255, 170, 30, 0.56)', '#FF9900', 1.2
        );
        // Outer retention cheek (only when legs wrap outer edges instead of inset under grip pad)
        if (s.hasSideCheeks) {
            addExtrudedXZPrism(
                cheekPoly,
                Math.min(yOuter, yCheekIn), Math.max(yOuter, yCheekIn),
                'rgba(255, 180, 40, 0.55)', 'rgba(255, 195, 70, 0.68)', '#FFB74D', 1.1
            );
        }
    });

    // Build Front & Rear Dovetail Crossbars (Green) — 4-piece flat-print frame assembled around TV leg
    const innerHalf = halfOut - s.legW;
    if (s.crossbarDepth > 0 && s.crossbarHeight > 0) {
        const cbH = Math.min(s.crossbarHeight, Math.max(6, z1 - 3));
        const cbPoly = [
            [x1, 0], [x1 + s.crossbarDepth, 0], [x1 + s.crossbarDepth, cbH], [x1, cbH]
        ];
        addExtrudedXZPrism(
            cbPoly,
            -innerHalf, innerHalf,
            'rgba(0, 255, 136, 0.38)', 'rgba(0, 255, 136, 0.52)', '#00FF88', 1.2
        );
    }
    if (s.rearCrossbarDepth > 0 && s.crossbarHeight > 0) {
        const rcbH = Math.min(s.crossbarHeight, Math.max(6, z2 - 6));
        const rcbX = x2 - s.rearCrossbarDepth;
        const rcbPoly = [
            [rcbX, 0], [x2, 0], [x2, rcbH], [rcbX, rcbH]
        ];
        addExtrudedXZPrism(
            rcbPoly,
            -innerHalf, innerHalf,
            'rgba(0, 255, 136, 0.38)', 'rgba(0, 255, 136, 0.52)', '#00FF88', 1.2
        );
    }

    // Build Corsair Xeneon Edge 14.5" Reference Display (Portrait, translucent Cyan)
    const edgePoly = [
        [0, s.frontLift],
        [x2, z2],
        [x2 - s.edgeT * s.sinA, z2 + s.edgeT * s.cosA],
        [-s.edgeT * s.sinA, s.frontLift + s.edgeT * s.cosA]
    ];
    addExtrudedXZPrism(
        edgePoly,
        -halfEdge, halfEdge,
        'rgba(0, 240, 255, 0.16)', 'rgba(0, 240, 255, 0.24)', '#00F0FF', 1.2
    );

    // Painter's sort back-to-front
    allFaces.forEach(f => {
        f.depth = f.pts.reduce((acc, p) => acc + p[2], 0) / f.pts.length;
    });
    allFaces.sort((a, b) => a.depth - b.depth);

    allFaces.forEach(f => {
        ctx.beginPath();
        ctx.moveTo(f.pts[0][0], f.pts[0][1]);
        for (let i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i][0], f.pts[i][1]);
        ctx.closePath();
        ctx.fillStyle = f.fill;
        ctx.fill();
        ctx.strokeStyle = f.stroke;
        ctx.lineWidth = f.lw;
        ctx.stroke();
    });

    // Draw dashed TV Bottom Clearance Plane (Z = tvH) at the rear
    const tvA = project(x2 - 12, -halfOut - 18, s.tvH);
    const tvB = project(x2 + 24, -halfOut - 18, s.tvH);
    const tvC = project(x2 + 24, halfOut + 18, s.tvH);
    const tvD = project(x2 - 12, halfOut + 18, s.tvH);
    const gapColor = s.tvGap >= 1.0 ? '#00FF88' : '#FF4D6D';
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(tvA[0], tvA[1]); ctx.lineTo(tvB[0], tvB[1]); ctx.lineTo(tvC[0], tvC[1]); ctx.lineTo(tvD[0], tvD[1]);
    ctx.closePath();
    ctx.fillStyle = s.tvGap >= 1.0 ? 'rgba(0, 255, 136, 0.08)' : 'rgba(255, 77, 109, 0.14)';
    ctx.fill();
    ctx.strokeStyle = gapColor;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();

    // Crisp HUD overlay pill
    ctx.save();
    ctx.font = 'bold 11px monospace';
    ctx.fillStyle = '#FF9900';
    ctx.fillText(`2x LEGS (${s.legLen.toFixed(0)}×${s.legW.toFixed(0)}mm)`, 10, 18);
    ctx.fillStyle = '#00F0FF';
    ctx.fillText(`XENEON EDGE PORTRAIT @ ${s.tiltDeg.toFixed(1)}°`, 10, 33);
    ctx.fillStyle = gapColor;
    ctx.fillText(`PEAK ${s.peakH.toFixed(1)}mm | TV GAP ${s.tvGap >= 0 ? '+' : ''}${s.tvGap.toFixed(1)}mm`, 10, 48);
    ctx.restore();
}

function renderCylindricalBlueprint3D(ctx, W, H) {
    const s = getCylindricalBlueprintSpec();
    const L = s.length;
    const R = s.diameter / 2;
    const activeK = (bp3d.activeParam || '').toLowerCase();

    const scale = (Math.min(W, H) / Math.max(L * 0.85, s.diameter * 3.5, 80)) * bp3d.zoom;
    const cx = W / 2;
    const cy = H / 2;

    const cosY = Math.cos(bp3d.rotY), sinY = Math.sin(bp3d.rotY);
    const cosX = Math.cos(bp3d.rotX), sinX = Math.sin(bp3d.rotX);

    function project(wx, wy, wz) {
        const x = (wx - (bp3d.focusX || 0)) * scale;
        const y = (wy - (bp3d.focusY || 0)) * scale;
        const z = (wz - (bp3d.focusZ || 0)) * scale;
        const x1 = x * cosY + z * sinY;
        const z1 = -x * sinY + z * cosY;
        const y2 = y * cosX - z1 * sinX;
        const z2 = y * sinX + z1 * cosX;
        return [cx + x1, cy + y2, z2];
    }

    // Build revolved profile stations [x, radius, tag] along X from -L/2 to +L/2
    const xStart = -L / 2;
    const xEnd = L / 2;
    const capLen = s.stylusCapLen;
    const coneLen = s.coneLength;
    const coneStart = xEnd - coneLen;
    const gripStart = (s.gripLength > 0) ? Math.max(xStart + capLen + 2, coneStart - s.gripLength) : coneStart;

    const stations = [];
    if (capLen > 0) {
        stations.push([xStart, Math.max(0.8, R * 0.45), 'cap']);
        stations.push([xStart + capLen * 0.35, R * 0.92, 'cap']);
        stations.push([xStart + capLen, R, 'cap']);
    } else {
        stations.push([xStart, R, 'barrel']);
    }

    if (s.hasAccentRings && s.gripLength > 0 && gripStart > xStart + capLen + 4 && gripStart < coneStart - 4) {
        stations.push([gripStart - 2.5, R, 'barrel']);
        stations.push([gripStart - 0.5, R * 1.03, 'ring']);
        stations.push([gripStart + 1.5, R, 'ring']);
        stations.push([coneStart, R, 'grip']);
    } else {
        stations.push([coneStart, R, 'barrel']);
    }

    if (coneLen > 0) {
        stations.push([xEnd - coneLen * 0.25, R * 0.35, 'cone']);
        stations.push([xEnd, Math.max(0.6, R * 0.14), 'cone']);
    }

    const radialSegs = 16;
    const rings = stations.map(([sx, sr, tag]) => {
        const pts = [];
        for (let i = 0; i < radialSegs; i++) {
            const a = (i / radialSegs) * Math.PI * 2;
            pts.push(project(sx, sr * Math.cos(a), sr * Math.sin(a)));
        }
        return { pts, tag };
    });

    const hlCap = /stylus|rear_cap|cap_len/.test(activeK);
    const hlCone = /cone|nose|taper|nib/.test(activeK);
    const hlGrip = /grip/.test(activeK);
    const hlClip = /clip|^width|max_width/.test(activeK);
    const hlDia = /dia|thick|od|id|bore/.test(activeK);

    const faces = [];

    // Left and right end caps
    faces.push({
        pts: rings[0].pts,
        fill: hlCap ? 'rgba(0, 255, 136, 0.52)' : 'rgba(0, 240, 255, 0.36)',
        stroke: hlCap ? '#00FF88' : '#00F0FF',
        lw: hlCap ? 1.5 : 1.0
    });
    faces.push({
        pts: rings[rings.length - 1].pts,
        fill: hlCone ? 'rgba(0, 255, 136, 0.58)' : 'rgba(200, 248, 255, 0.45)',
        stroke: hlCone ? '#00FF88' : '#00F0FF',
        lw: hlCone ? 1.5 : 1.0
    });

    // Cylindrical / tapered quad strips
    for (let rIdx = 0; rIdx < rings.length - 1; rIdx++) {
        const rA = rings[rIdx];
        const rB = rings[rIdx + 1];
        const tag = rB.tag;
        const isHighlighted =
            (hlCap && tag === 'cap') ||
            (hlCone && tag === 'cone') ||
            (hlGrip && (tag === 'grip' || tag === 'ring')) ||
            (hlDia && (tag === 'barrel' || tag === 'grip'));

        for (let i = 0; i < radialSegs; i++) {
            const j = (i + 1) % radialSegs;
            const shade = 0.22 + 0.22 * (0.5 + 0.5 * Math.cos((i / radialSegs) * Math.PI * 2 - 0.8));
            let fill = `rgba(0, 225, 255, ${shade.toFixed(2)})`;
            let stroke = 'rgba(0, 240, 255, 0.55)';
            let lw = 0.75;

            if (isHighlighted) {
                fill = `rgba(0, 255, 136, ${(shade + 0.16).toFixed(2)})`;
                stroke = '#00FF88';
                lw = 1.15;
            } else if (tag === 'cone') {
                fill = `rgba(180, 245, 255, ${(shade + 0.14).toFixed(2)})`;
                stroke = 'rgba(210, 250, 255, 0.7)';
            } else if (tag === 'ring') {
                fill = 'rgba(255, 255, 255, 0.65)';
                stroke = '#FFFFFF';
            } else if (tag === 'cap') {
                fill = `rgba(0, 180, 230, ${(shade + 0.08).toFixed(2)})`;
            }
            faces.push({
                pts: [rA.pts[i], rA.pts[j], rB.pts[j], rB.pts[i]],
                fill,
                stroke,
                lw
            });
        }
    }

    // Optional 3D Pocket Clip bar along +Y side
    const clipStartX = xStart + Math.max(capLen + 3, L * 0.08);
    const clipEndX = Math.min(coneStart - 2, clipStartX + s.clipLength);
    if (s.hasClip) {
        const cy0 = R * 0.92;
        const cy1 = R + s.clipProjection;
        const cz = Math.max(1.2, R * 0.28);

        const cVerts = [
            project(clipStartX, cy0, -cz), project(clipEndX, cy0, -cz), project(clipEndX, cy1, -cz), project(clipStartX, cy1, -cz),
            project(clipStartX, cy0,  cz), project(clipEndX, cy0,  cz), project(clipEndX, cy1,  cz), project(clipStartX, cy1,  cz)
        ];
        const cFaces = [
            [0, 1, 2, 3], [4, 5, 6, 7],
            [0, 1, 5, 4], [2, 3, 7, 6],
            [0, 3, 7, 4], [1, 2, 6, 5]
        ];
        cFaces.forEach(idx => {
            faces.push({
                pts: idx.map(k => cVerts[k]),
                fill: hlClip ? 'rgba(0, 255, 136, 0.62)' : 'rgba(255, 179, 0, 0.45)',
                stroke: hlClip ? '#00FF88' : '#FFB300',
                lw: hlClip ? 1.5 : 1.0
            });
        });
    }

    // Painter's depth sort
    faces.forEach(f => {
        f.depth = f.pts.reduce((acc, p) => acc + p[2], 0) / f.pts.length;
    });
    faces.sort((a, b) => a.depth - b.depth);

    faces.forEach(f => {
        ctx.beginPath();
        ctx.moveTo(f.pts[0][0], f.pts[0][1]);
        for (let i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i][0], f.pts[i][1]);
        ctx.closePath();
        ctx.fillStyle = f.fill;
        ctx.fill();
        ctx.strokeStyle = f.stroke;
        ctx.lineWidth = f.lw;
        ctx.stroke();
    });

    // Active Caliper Mode 3D Measurement Bracket & Cross-Section Highlight
    if (activeK) {
        const paramObj = blueprintState.parameters && blueprintState.parameters[bp3d.activeParam];
        const curVal = paramObj ? formatCaliperNumber(paramObj.override !== undefined ? paramObj.override : paramObj.value) : '';
        const curUnit = (paramObj && paramObj.unit) ? paramObj.unit : 'mm';
        const dimOff = Math.max(R * 1.9, 9);
        const clipMidX = (clipStartX + clipEndX) / 2;

        if (hlCap && capLen > 0) {
            draw3DMeasureSpan(
                ctx,
                project(xStart, -dimOff, 0), project(xStart + capLen, -dimOff, 0),
                `▶ STYLUS CAP: ${curVal} ${curUnit}`,
                project(xStart, -R * 0.6, 0), project(xStart + capLen, -R, 0)
            );
        } else if (hlCone && coneLen > 0) {
            draw3DMeasureSpan(
                ctx,
                project(coneStart, -dimOff, 0), project(xEnd, -dimOff, 0),
                `▶ NOSE CONE: ${curVal} ${curUnit}`,
                project(coneStart, -R, 0), project(xEnd, -R * 0.2, 0)
            );
        } else if (hlGrip && s.gripLength > 0) {
            draw3DMeasureSpan(
                ctx,
                project(gripStart, -dimOff, 0), project(coneStart, -dimOff, 0),
                `▶ GRIP: ${curVal} ${curUnit}`,
                project(gripStart, -R, 0), project(coneStart, -R, 0)
            );
        } else if (/clip_proj|protrusion/.test(activeK) && s.hasClip) {
            draw3DMeasureSpan(
                ctx,
                project(clipMidX, R, R * 1.4), project(clipMidX, R + s.clipProjection, R * 1.4),
                `▶ CLIP PROJ: ${curVal} ${curUnit}`,
                project(clipMidX, R, 0), project(clipMidX, R + s.clipProjection, 0)
            );
        } else if (/clip/.test(activeK) && s.hasClip) {
            const clipDimY = R + s.clipProjection + Math.max(5, R * 0.9);
            draw3DMeasureSpan(
                ctx,
                project(clipStartX, clipDimY, 0), project(clipEndX, clipDimY, 0),
                `▶ CLIP LEN: ${curVal} ${curUnit}`,
                project(clipStartX, R + s.clipProjection, 0), project(clipEndX, R + s.clipProjection, 0)
            );
        } else if (/^width|max_width/.test(activeK)) {
            const wZ = R * 1.5;
            draw3DMeasureSpan(
                ctx,
                project(clipMidX, -R, wZ), project(clipMidX, R + s.clipProjection, wZ),
                `▶ MAX WIDTH: ${curVal} ${curUnit}`,
                project(clipMidX, -R, 0), project(clipMidX, R + s.clipProjection, 0)
            );
        } else if (hlDia) {
            // Draw glowing circular caliper ring at barrel center (x = 0)
            ctx.save();
            ctx.strokeStyle = '#00FF88';
            ctx.lineWidth = 2.4;
            ctx.shadowColor = '#00FF88';
            ctx.shadowBlur = 10;
            ctx.beginPath();
            for (let i = 0; i <= 24; i++) {
                const a = (i / 24) * Math.PI * 2;
                const pt = project(0, R * 1.04 * Math.cos(a), R * 1.04 * Math.sin(a));
                if (i === 0) ctx.moveTo(pt[0], pt[1]);
                else ctx.lineTo(pt[0], pt[1]);
            }
            ctx.closePath();
            ctx.stroke();
            ctx.restore();

            draw3DMeasureSpan(
                ctx,
                project(0, -R, R * 1.45), project(0, R, R * 1.45),
                `▶ Ø ${bp3d.activeParam.toUpperCase()}: ${curVal} ${curUnit}`,
                project(0, -R, 0), project(0, R, 0)
            );
        } else {
            // Overall length span
            draw3DMeasureSpan(
                ctx,
                project(xStart, -dimOff, 0), project(xEnd, -dimOff, 0),
                `▶ LENGTH: ${curVal} ${curUnit}`,
                project(xStart, 0, 0), project(xEnd, 0, 0)
            );
        }
    }

    // Crisp HUD overlay tag
    ctx.save();
    ctx.font = 'bold 11px monospace';
    ctx.fillStyle = '#00F0FF';
    ctx.fillText(`CYLINDRICAL SOLID // L ${formatCaliperNumber(L)}mm × Ø${formatCaliperNumber(s.diameter)}mm`, 10, 18);
    if (activeK) {
        ctx.fillStyle = '#00FF88';
        ctx.fillText(`🎯 CALIPER FOCUS: ${bp3d.activeParam.toUpperCase()}`, 10, 33);
    } else if (s.hasClip) {
        ctx.fillStyle = '#FFB300';
        ctx.fillText(`CLIP ${formatCaliperNumber(s.clipLength)}mm (+${formatCaliperNumber(s.clipProjection)}mm)`, 10, 33);
    }
    ctx.restore();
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

    if (isTwoLegStandBlueprint()) {
        renderTwoLegStand3D(ctx, W, H);
        return;
    }

    if (isContourMeshBlueprint()) {
        renderContourMesh3D(ctx, W, H);
        return;
    }

    if (isErgonomicMouseBlueprint()) {
        renderErgonomicMouse3D(ctx, W, H);
        return;
    }

    if (isCylindricalBlueprint()) {
        renderCylindricalBlueprint3D(ctx, W, H);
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
    copyToWindowsClipboard(jsonStr, "COPIED SPEC JSON TO CLIPBOARD");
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
    copyToWindowsClipboard(prompt, "COPIED SPEC PROMPT FOR ANTIGRAVITY!");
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

// ============================================================================
// BUD-E v2.3.1 // SEQUENTIAL CALIPER MODE + NATIVE HID RECEIVER (BLUEPRINT & CAD)
// ============================================================================

function getSavedCaliperUnit() {
    try {
        const u = localStorage.getItem('bude_caliper_input_unit');
        if (u === 'mm' || u === 'in') return u;
    } catch (e) {}
    return 'in'; // Default to inches (auto-converts to mm for metric Blueprint/CAD params)
}

function saveCaliperUnit(unit) {
    try { localStorage.setItem('bude_caliper_input_unit', unit); } catch (e) {}
}

const caliperModeState = {
    blueprint: {
        active: false,
        index: 0,
        completed: false,
        measuredKeys: {},
        inputUnit: getSavedCaliperUnit(),
        lastSavedBanner: ''
    },
    cad: {
        active: false,
        index: 0,
        completed: false,
        measuredKeys: {},
        inputUnit: getSavedCaliperUnit(),
        lastSavedBanner: ''
    }
};

// Native Windows Caliper Bridge polling state (works inside iCUE WS_EX_NOACTIVATE HUD!)
const caliperBridge = {
    armedMode: null, // 'blueprint' | 'cad' | null
    armed: false,
    desktop: '',
    lastId: 0,
    pollTimer: null,
    pollInFlight: false,
    liveBuffer: ''
};

async function armCaliperReceiver(mode) {
    disarmCaliperReceiver(false);
    caliperBridge.armedMode = mode;
    caliperBridge.liveBuffer = '';
    try {
        const res = await fetch(`${API_BASE}/caliper/arm`, { method: 'POST' });
        const data = await res.json();
        if (data && data.status === 'ok' && data.armed) {
            caliperBridge.armed = true;
            caliperBridge.desktop = data.desktop || '';
            caliperBridge.lastId = Number(data.latest_id || 0);
            startCaliperBridgePolling(mode);
            updateCaliperReceiverBadge(mode);
            return true;
        }
    } catch (e) {
        console.warn('[CALIPER] Bridge arm failed (browser input fallback active):', e);
    }
    caliperBridge.armed = false;
    updateCaliperReceiverBadge(mode);
    return false;
}

function disarmCaliperReceiver(sendRequest = true) {
    if (caliperBridge.pollTimer) {
        clearInterval(caliperBridge.pollTimer);
        caliperBridge.pollTimer = null;
    }
    const wasArmed = caliperBridge.armed || caliperBridge.armedMode !== null;
    caliperBridge.armedMode = null;
    caliperBridge.armed = false;
    caliperBridge.liveBuffer = '';
    caliperBridge.pollInFlight = false;

    if (sendRequest && wasArmed) {
        try {
            fetch(`${API_BASE}/caliper/disarm`, { method: 'POST' }).catch(() => {});
        } catch (e) {}
    }
}

function startCaliperBridgePolling(mode) {
    if (caliperBridge.pollTimer) clearInterval(caliperBridge.pollTimer);
    caliperBridge.pollTimer = setInterval(async () => {
        if (caliperBridge.pollInFlight) return;
        const st = caliperModeState[mode];
        if (!st || !st.active || st.completed || getActiveVisibleCaliperMode() !== mode) {
            disarmCaliperReceiver(true);
            return;
        }
        caliperBridge.pollInFlight = true;
        try {
            const res = await fetch(`${API_BASE}/caliper/poll?since=${caliperBridge.lastId}`);
            const data = await res.json();
            if (data && data.status === 'ok') {
                if (data.cancel_requested) {
                    caliperBridge.pollInFlight = false;
                    toggleCaliperMode(mode, false);
                    return;
                }
                if (!data.armed && st.active && !st.completed) {
                    // Re-arm if watchdog timed out during a pause
                    await fetch(`${API_BASE}/caliper/arm`, { method: 'POST' });
                }
                caliperBridge.armed = Boolean(data.armed);
                if (typeof data.buffer === 'string' && data.buffer !== caliperBridge.liveBuffer) {
                    caliperBridge.liveBuffer = data.buffer;
                    const inp = document.getElementById(`caliper-input-${mode}`);
                    if (inp && data.buffer.length > 0) {
                        inp.value = data.buffer;
                    }
                }
                if (Array.isArray(data.readings) && data.readings.length > 0) {
                    for (const r of data.readings) {
                        if (r.id > caliperBridge.lastId) {
                            caliperBridge.lastId = r.id;
                            caliperBridge.liveBuffer = '';
                            if (caliperModeState[mode].active && !caliperModeState[mode].completed) {
                                await commitCaliperReading(mode, r.raw);
                            }
                        }
                    }
                }
            }
        } catch (e) {
            // Silent retry
        } finally {
            caliperBridge.pollInFlight = false;
        }
    }, 160);
}

function updateCaliperReceiverBadge(mode) {
    const el = document.getElementById(`caliper-ready-text-${mode}`);
    if (!el) return;
    if (caliperBridge.armed && caliperBridge.armedMode === mode) {
        if (caliperBridge.desktop && caliperBridge.desktop.toLowerCase() !== 'default') {
            el.innerText = '⚠️ RESTART SERVER VIA Launch_BudE_Deck.bat ON DESKTOP';
        } else {
            el.innerText = 'CALIPER RECEIVER ARMED — CLICK CALIPER SEND BUTTON';
        }
    } else {
        el.innerText = 'READY — CLICK CALIPER SEND BUTTON OR TYPE VALUE';
    }
}

function syncCaliperReceiverForStage(targetWidgetId) {
    if (targetWidgetId !== 'blueprint' && caliperModeState.blueprint.active) {
        toggleCaliperMode('blueprint', false);
    }
    if (targetWidgetId !== 'cad' && caliperModeState.cad.active) {
        toggleCaliperMode('cad', false);
    }
}

window.addEventListener('beforeunload', () => {
    if (caliperBridge.armed || caliperBridge.armedMode) {
        try {
            navigator.sendBeacon(`${API_BASE}/caliper/disarm`);
        } catch (e) {}
    }
});

// HID Burst Detector (supports calipers that transmit digits without trailing Enter)
const caliperHidTracker = {
    lastKeyTime: 0,
    intervals: [],
    burstTimer: null
};

let _caliperAudioCtx = null;
function playCaliperTone(type = 'step') {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!_caliperAudioCtx) _caliperAudioCtx = new AudioCtx();
        if (_caliperAudioCtx.state === 'suspended') _caliperAudioCtx.resume();
        const now = _caliperAudioCtx.currentTime;
        const osc = _caliperAudioCtx.createOscillator();
        const gain = _caliperAudioCtx.createGain();
        osc.connect(gain);
        gain.connect(_caliperAudioCtx.destination);
        if (type === 'done') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(660, now);
            osc.frequency.setValueAtTime(990, now + 0.09);
            gain.gain.setValueAtTime(0.08, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
            osc.start(now);
            osc.stop(now + 0.29);
        } else {
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(880, now);
            gain.gain.setValueAtTime(0.07, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
            osc.start(now);
            osc.stop(now + 0.12);
        }
    } catch (e) {}
}

function getCaliperItems(mode) {
    if (mode === 'blueprint') {
        const params = blueprintState && blueprintState.parameters ? blueprintState.parameters : {};
        return Object.entries(params).map(([key, p]) => {
            const val = (p && typeof p === 'object') ? (p.override !== undefined ? p.override : p.value) : p;
            const detected = (p && typeof p === 'object') ? p.value : p;
            const unit = (p && typeof p === 'object' && p.unit) ? p.unit : 'mm';
            const comment = (p && typeof p === 'object' && p.comment) ? p.comment : 'Blueprint parameter';
            return {
                key,
                label: key.replace(/_/g, ' ').toUpperCase(),
                currentDisplay: `${formatCaliperNumber(val)} ${unit}`,
                detectedDisplay: detected !== undefined ? `${formatCaliperNumber(detected)} ${unit}` : '',
                unit,
                comment
            };
        });
    } else {
        const list = Array.isArray(activeParameters) ? activeParameters : [];
        return list.map(p => {
            const unit = p.unit || 'mm';
            return {
                key: p.name,
                label: String(p.name || '').replace(/_/g, ' ').toUpperCase(),
                currentDisplay: p.expression || `${p.value ?? ''} ${unit}`.trim(),
                detectedDisplay: '',
                unit,
                comment: p.comment || 'Fusion 360 user parameter'
            };
        });
    }
}

function getActiveVisibleCaliperMode() {
    const bpStage = document.getElementById('stage-blueprint');
    if (bpStage && bpStage.classList.contains('active') && caliperModeState.blueprint.active) {
        return 'blueprint';
    }
    const cadStage = document.getElementById('stage-cad');
    if (cadStage && cadStage.classList.contains('active') && caliperModeState.cad.active) {
        return 'cad';
    }
    return null;
}

function toggleCaliperMode(mode, forceState = null) {
    const st = caliperModeState[mode];
    if (!st) return;

    const nextActive = (forceState !== null) ? Boolean(forceState) : !st.active;
    const items = getCaliperItems(mode);

    if (nextActive && items.length === 0) {
        showNotification(mode === 'blueprint'
            ? "NO BLUEPRINT PARAMETERS TO MEASURE YET"
            : "NO CAD PARAMETERS LOADED — REFRESH FUSION FIRST");
        return;
    }

    st.active = nextActive;
    if (nextActive) {
        st.index = 0;
        st.completed = false;
        st.measuredKeys = {};
        st.lastSavedBanner = '';
        resetCaliperHidTracker();
    }

    updateCaliperLayoutVisibility(mode);

    if (nextActive) {
        renderCaliperMode(mode);
        armCaliperReceiver(mode);
        showNotification(`📏 CALIPER RECEIVER ARMED (${items.length} PARAMS) — CLICK CALIPER SEND`);
    } else {
        disarmCaliperReceiver(true);
        if (mode === 'blueprint') {
            resetBlueprint3DCamera();
            renderBlueprintParamTable();
        } else {
            renderParameters();
        }
        showNotification("CALIPER MODE EXITED — RECEIVER DISARMED");
    }
}

function updateCaliperLayoutVisibility(mode) {
    const st = caliperModeState[mode];
    if (mode === 'blueprint') {
        const panel = document.getElementById('bp-caliper-panel');
        const tableWrap = document.getElementById('blueprint-table-scroll');
        const btn = document.getElementById('btn-bp-caliper-mode');
        if (panel) panel.style.display = st.active ? 'flex' : 'none';
        if (tableWrap) tableWrap.style.display = st.active ? 'none' : '';
        if (btn) {
            btn.classList.toggle('active', st.active);
            btn.innerText = st.active ? '✕ EXIT CALIPER' : '📏 CALIPER MODE';
        }
    } else {
        const panel = document.getElementById('cad-caliper-panel');
        const deck = document.getElementById('parameters-container');
        const btn = document.getElementById('btn-cad-caliper-mode');
        if (panel) panel.style.display = st.active ? 'flex' : 'none';
        if (deck) deck.style.display = st.active ? 'none' : '';
        if (btn) {
            btn.classList.toggle('active', st.active);
            btn.innerText = st.active ? '✕ EXIT CALIPER' : '📏 CALIPER MODE';
        }
    }
}

function resetCaliperHidTracker() {
    caliperHidTracker.lastKeyTime = 0;
    caliperHidTracker.intervals = [];
    if (caliperHidTracker.burstTimer) {
        clearTimeout(caliperHidTracker.burstTimer);
        caliperHidTracker.burstTimer = null;
    }
}

function focusCaliperInput(mode) {
    setTimeout(() => {
        const inp = document.getElementById(`caliper-input-${mode}`);
        if (inp) {
            inp.focus();
            inp.select();
        }
    }, 30);
}

function renderCaliperMode(mode) {
    const st = caliperModeState[mode];
    const panel = document.getElementById(mode === 'blueprint' ? 'bp-caliper-panel' : 'cad-caliper-panel');
    if (!panel || !st.active) return;

    const items = getCaliperItems(mode);
    if (items.length === 0) {
        panel.innerHTML = `
            <div class="caliper-empty-state">
                <div>NO PARAMETERS AVAILABLE TO MEASURE</div>
                <button class="cyber-mini-btn" onclick="toggleCaliperMode('${mode}', false)">EXIT CALIPER MODE</button>
            </div>
        `;
        return;
    }

    if (st.index >= items.length) {
        st.index = items.length - 1;
    }

    const measuredCount = Object.keys(st.measuredKeys).length;
    const pct = st.completed ? 100 : Math.round(((st.index) / items.length) * 100);

    // Queue chips strip
    const chipsHtml = items.map((item, idx) => {
        const isDone = st.measuredKeys[item.key] !== undefined;
        const isCurrent = !st.completed && idx === st.index;
        const cls = isCurrent ? 'current' : (isDone ? 'done' : 'pending');
        const valTag = isDone ? `: ${st.measuredKeys[item.key]}` : '';
        return `
            <button type="button" class="caliper-chip ${cls}" onclick="jumpCaliperIndex('${mode}', ${idx})">
                <span class="chip-mark">${isCurrent ? '▶' : (isDone ? '✓' : (idx + 1))}</span>
                <span>${escapeHtml(item.key)}${escapeHtml(valTag)}</span>
            </button>
        `;
    }).join('');

    if (st.completed) {
        if (mode === 'blueprint') {
            resetBlueprint3DCamera();
        }
        const summaryRows = items.map(item => {
            const measured = st.measuredKeys[item.key];
            return `
                <div class="caliper-summary-row" onclick="jumpCaliperIndex('${mode}', ${items.indexOf(item)})" title="Tap to re-measure">
                    <span class="sum-key">${escapeHtml(item.key)}</span>
                    <span class="sum-val ${measured !== undefined ? 'measured' : ''}">
                        ${measured !== undefined ? `✓ ${escapeHtml(measured)}` : escapeHtml(item.currentDisplay)}
                    </span>
                </div>
            `;
        }).join('');

        panel.innerHTML = `
            <div class="caliper-topbar">
                <span class="caliper-step-badge done">✓ ALL ${items.length} PARAMETERS COMPLETE</span>
                <span class="caliper-measured-count">${measuredCount}/${items.length} CAPTURED</span>
            </div>
            <div class="caliper-progress-track">
                <div class="caliper-progress-fill done" style="width:100%;"></div>
            </div>
            <div class="caliper-complete-card">
                <div class="caliper-complete-title">✓ CALIPER SEQUENCE COMPLETE</div>
                <div class="caliper-complete-sub">Tap any parameter below to re-measure, or return to the full list.</div>
                <div class="caliper-summary-list">${summaryRows}</div>
                <div class="caliper-controls-row">
                    <button type="button" class="cyber-mini-btn" onclick="restartCaliperSequence('${mode}')">🔁 MEASURE AGAIN</button>
                    <button type="button" class="cyber-action-btn btn-bambu" onclick="toggleCaliperMode('${mode}', false)">✓ DONE — SHOW ALL</button>
                </div>
            </div>
        `;
        return;
    }

    const cur = items[st.index];
    if (mode === 'blueprint' && cur && cur.key) {
        focusBlueprint3DOnParam(cur.key);
    }
    const nextItem = (st.index + 1 < items.length) ? items[st.index + 1] : null;
    const unitMismatch = (cur.unit === 'mm' && st.inputUnit === 'in') || (cur.unit === 'in' && st.inputUnit === 'mm');
    const unitHint = unitMismatch
        ? `AUTO-CONVERT: ${st.inputUnit.toUpperCase()} → ${cur.unit.toUpperCase()}`
        : `CALIPER INPUT: ${st.inputUnit.toUpperCase()}`;

    panel.innerHTML = `
        <div class="caliper-topbar">
            <span class="caliper-step-badge">MEASUREMENT ${st.index + 1} OF ${items.length}</span>
            <button type="button" class="cyber-mini-btn caliper-unit-btn ${unitMismatch ? 'converting' : ''}"
                    onclick="toggleCaliperInputUnit('${mode}')"
                    title="Switch your physical calipers output unit between mm and inches">
                📐 ${unitHint}
            </button>
        </div>

        <div class="caliper-progress-track">
            <div class="caliper-progress-fill" style="width:${Math.max(4, pct)}%;"></div>
        </div>

        ${st.lastSavedBanner ? `<div class="caliper-saved-toast">${escapeHtml(st.lastSavedBanner)}</div>` : ''}

        <div class="caliper-spotlight" onclick="focusCaliperInput('${mode}')">
            <div class="caliper-param-label">${escapeHtml(cur.label)}</div>
            <div class="caliper-param-key">${escapeHtml(cur.key)}</div>
            <div class="caliper-param-comment">${escapeHtml(cur.comment)}</div>

            <div class="caliper-current-pill">
                <span>CURRENT VALUE:</span>
                <strong>${escapeHtml(cur.currentDisplay)}</strong>
            </div>

            <div class="caliper-capture-wrap">
                <div class="caliper-ready-indicator">
                    <span class="caliper-pulse-dot"></span>
                    <span id="caliper-ready-text-${mode}">${(caliperBridge.armed && caliperBridge.armedMode === mode) ? 'CALIPER RECEIVER ARMED — CLICK CALIPER SEND BUTTON' : 'READY — CLICK CALIPER SEND BUTTON'}</span>
                </div>
                <div class="caliper-input-row">
                    <input type="text"
                           inputmode="decimal"
                           autocomplete="off"
                           spellcheck="false"
                           id="caliper-input-${mode}"
                           class="caliper-capture-input"
                           placeholder="Waiting for calipers..."
                           onkeydown="onCaliperInputKeydown(event, '${mode}')"
                           oninput="onCaliperInputChanged(event, '${mode}')" />
                    <span class="caliper-input-unit">${escapeHtml(st.inputUnit)}</span>
                </div>
            </div>

            ${nextItem ? `<div class="caliper-up-next">UP NEXT → <strong>${escapeHtml(nextItem.key)}</strong> (${escapeHtml(nextItem.currentDisplay)})</div>` : `<div class="caliper-up-next final">FINAL MEASUREMENT IN SEQUENCE</div>`}
        </div>

        <div class="caliper-controls-row">
            <button type="button" class="cyber-mini-btn" onclick="stepCaliperIndex('${mode}', -1)" ${st.index === 0 ? 'disabled' : ''}>◀ PREV</button>
            <button type="button" class="cyber-mini-btn" onclick="stepCaliperIndex('${mode}', 1)">⏭ SKIP</button>
            <button type="button" class="cyber-action-btn btn-bambu caliper-commit-btn" onclick="commitCaliperFromInput('${mode}')">✓ SAVE &amp; NEXT</button>
        </div>

        <div class="caliper-queue-strip">${chipsHtml}</div>
    `;

    focusCaliperInput(mode);
}

function toggleCaliperInputUnit(mode) {
    const st = caliperModeState[mode];
    if (!st) return;
    const nextUnit = (st.inputUnit === 'mm') ? 'in' : 'mm';
    caliperModeState.blueprint.inputUnit = nextUnit;
    caliperModeState.cad.inputUnit = nextUnit;
    saveCaliperUnit(nextUnit);
    renderCaliperMode(mode);
    showNotification(`CALIPER INPUT UNIT SET TO ${nextUnit.toUpperCase()}`);
}

function stepCaliperIndex(mode, delta) {
    const st = caliperModeState[mode];
    const items = getCaliperItems(mode);
    if (!st || items.length === 0) return;

    resetCaliperHidTracker();
    st.lastSavedBanner = '';
    const nextIdx = st.index + delta;
    if (nextIdx < 0) {
        st.index = 0;
        st.completed = false;
    } else if (nextIdx >= items.length) {
        st.completed = true;
        disarmCaliperReceiver(true);
        playCaliperTone('done');
    } else {
        st.index = nextIdx;
        st.completed = false;
        if (!caliperBridge.armed) armCaliperReceiver(mode);
    }
    renderCaliperMode(mode);
}

function jumpCaliperIndex(mode, idx) {
    const st = caliperModeState[mode];
    const items = getCaliperItems(mode);
    if (!st || idx < 0 || idx >= items.length) return;
    resetCaliperHidTracker();
    st.index = idx;
    st.completed = false;
    st.lastSavedBanner = '';
    if (!caliperBridge.armed) armCaliperReceiver(mode);
    renderCaliperMode(mode);
}

function restartCaliperSequence(mode) {
    const st = caliperModeState[mode];
    if (!st) return;
    resetCaliperHidTracker();
    st.index = 0;
    st.completed = false;
    st.measuredKeys = {};
    st.lastSavedBanner = '';
    armCaliperReceiver(mode);
    renderCaliperMode(mode);
}

function parseCaliperRawValue(rawText) {
    if (rawText === null || rawText === undefined) return null;
    const cleaned = String(rawText).trim();
    if (!cleaned) return null;
    // Extract numeric portion (handles "+10.62 mm", "0.418in", "144.80\r\n", etc.)
    const match = cleaned.match(/-?\d+(?:\.\d+)?/);
    if (!match) return null;
    const num = parseFloat(match[0]);
    if (isNaN(num)) return null;

    // Detect explicit unit suffix if caliper transmits one
    let explicitUnit = null;
    if (/\bin\b|\"/i.test(cleaned)) explicitUnit = 'in';
    else if (/\bmm\b/i.test(cleaned)) explicitUnit = 'mm';

    return { num, explicitUnit };
}

function onCaliperInputKeydown(event, mode) {
    if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        resetCaliperHidTracker();
        commitCaliperFromInput(mode);
        return;
    }
    if (event.key === 'Escape') {
        event.preventDefault();
        toggleCaliperMode(mode, false);
        return;
    }
    // Track HID typing cadence for calipers that don't append Enter/Tab
    if (/^[0-9.\-+\s]$/.test(event.key)) {
        const now = performance.now();
        if (caliperHidTracker.lastKeyTime > 0) {
            const dt = now - caliperHidTracker.lastKeyTime;
            if (dt < 500) caliperHidTracker.intervals.push(dt);
            else caliperHidTracker.intervals = [];
        }
        caliperHidTracker.lastKeyTime = now;
    }
}

function onCaliperInputChanged(event, mode) {
    const val = (event.target && event.target.value) ? event.target.value : '';
    if (caliperHidTracker.burstTimer) {
        clearTimeout(caliperHidTracker.burstTimer);
        caliperHidTracker.burstTimer = null;
    }

    // If a newline snuck in via paste/HID, commit immediately
    if (/[\r\n]/.test(val)) {
        resetCaliperHidTracker();
        commitCaliperReading(mode, val);
        return;
    }

    // Smart HID burst auto-commit: if >= 3 chars arrived rapidly (< 85ms avg per keystroke,
    // typical of USB/BT HID calipers transmitting ~10-40ms per char) without Enter, auto-advance after 380ms idle.
    const intervals = caliperHidTracker.intervals;
    if (val.trim().length >= 3 && intervals.length >= 2) {
        const maxDt = Math.max(...intervals);
        const avgDt = intervals.reduce((a, b) => a + b, 0) / intervals.length;
        if (avgDt < 80 && maxDt < 140) {
            caliperHidTracker.burstTimer = setTimeout(() => {
                const inp = document.getElementById(`caliper-input-${mode}`);
                if (inp && inp.value.trim().length >= 2) {
                    resetCaliperHidTracker();
                    commitCaliperReading(mode, inp.value);
                }
            }, 380);
        }
    }
}

function commitCaliperFromInput(mode) {
    const inp = document.getElementById(`caliper-input-${mode}`);
    if (!inp) return;
    const raw = inp.value;
    if (!raw.trim()) {
        // Empty press on SAVE & NEXT acts as a nudge
        showNotification("PRESS CALIPER SEND BUTTON OR ENTER A NUMBER");
        focusCaliperInput(mode);
        return;
    }
    commitCaliperReading(mode, raw);
}

async function commitCaliperReading(mode, rawText) {
    const st = caliperModeState[mode];
    const items = getCaliperItems(mode);
    if (!st || !st.active || st.completed || items.length === 0) return;

    const parsed = parseCaliperRawValue(rawText);
    if (!parsed) {
        showNotification("⚠️ INVALID MEASUREMENT — TRY AGAIN");
        const inp = document.getElementById(`caliper-input-${mode}`);
        if (inp) { inp.value = ''; inp.focus(); }
        return;
    }

    const cur = items[st.index];
    const srcUnit = parsed.explicitUnit || st.inputUnit || 'mm';
    const targetUnit = (cur.unit || 'mm').toLowerCase();

    let finalVal = parsed.num;
    if (srcUnit === 'in' && targetUnit === 'mm') {
        finalVal = finalVal * 25.4;
    } else if (srcUnit === 'mm' && targetUnit === 'in') {
        finalVal = finalVal / 25.4;
    }
    finalVal = Math.round(finalVal * 100) / 100;
    const formatted = formatCaliperNumber(finalVal);
    const displayVal = `${formatted} ${cur.unit}`;

    // Save into Blueprint or CAD state
    if (mode === 'blueprint') {
        if (blueprintState.parameters && blueprintState.parameters[cur.key]) {
            blueprintState.parameters[cur.key].override = finalVal;
            renderBlueprintSVG();
            updateBlueprint3D();
            const statusEl = document.getElementById('blueprint-status-text');
            if (statusEl) statusEl.innerText = `CALIPER CAPTURED: ${cur.key} = ${displayVal}`;
            syncBlueprintOverridesToServer();
        }
    } else {
        const expr = `${formatted} ${cur.unit}`.trim();
        const param = activeParameters.find(p => p.name === cur.key);
        if (param) param.expression = expr;
        commitParamChange(cur.key, expr, cur.unit);
    }

    st.measuredKeys[cur.key] = displayVal;
    const convNote = (srcUnit !== targetUnit) ? ` (${parsed.num} ${srcUnit})` : '';
    st.lastSavedBanner = `✓ SAVED ${cur.key} = ${displayVal}${convNote}`;

    // Advance automatically to next measurement
    if (st.index + 1 < items.length) {
        st.index += 1;
        playCaliperTone('step');
        showNotification(`✓ ${cur.key} = ${displayVal} → NEXT: ${items[st.index].key}`);
    } else {
        st.completed = true;
        disarmCaliperReceiver(true);
        playCaliperTone('done');
        showNotification(`✓ ALL ${items.length} PARAMETERS MEASURED — RECEIVER DISARMED!`);
    }

    renderCaliperMode(mode);
}

// Global keydown safety net: if Caliper Mode is open on the active stage and focus slipped off the input,
// route caliper HID keystrokes directly back into the caliper input without losing the first digit!
window.addEventListener('keydown', (e) => {
    const activeMode = getActiveVisibleCaliperMode();
    if (!activeMode) return;
    const st = caliperModeState[activeMode];
    if (!st || st.completed) return;

    // Ignore shortcuts with Ctrl/Alt/Meta or when a modal is open
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (document.querySelector('.modal-overlay.open')) return;

    const inp = document.getElementById(`caliper-input-${activeMode}`);
    if (!inp) return;

    if (document.activeElement !== inp) {
        const tag = document.activeElement ? document.activeElement.tagName : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

        if (/^[0-9.\-+]$/.test(e.key)) {
            e.preventDefault();
            inp.focus();
            inp.value += e.key;
            onCaliperInputKeydown(e, activeMode);
            onCaliperInputChanged({ target: inp }, activeMode);
        } else if (e.key === 'Enter' && inp.value.trim().length > 0) {
            e.preventDefault();
            commitCaliperFromInput(activeMode);
        }
    }
});
