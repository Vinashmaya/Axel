/**
 * WeAuto HMLR Playground Application
 *
 * Firebase Modular SDK - connects to bronze-heron named database.
 * Implements authentication, real-time data sync, and RBAC visualization.
 *
 * Author: CANVAS (WeAuto Operations Team)
 * Date: 2026-01-14
 */

// =============================================================================
// FIREBASE MODULAR SDK IMPORTS
// =============================================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import {
    getAuth,
    signInWithEmailAndPassword,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
    getFirestore,
    collection,
    doc,
    getDoc,
    setDoc,
    getDocs,
    query,
    limit,
    orderBy,
    onSnapshot,
    deleteDoc,
    updateDoc,
    arrayUnion,
    arrayRemove,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import {
    getFunctions,
    httpsCallable
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-functions.js";

// =============================================================================
// FIREBASE CONFIGURATION
// =============================================================================

/**
 * Firebase project configuration for guess-63e3d (bronzeheron app).
 */
const firebaseConfig = {
    apiKey: "AIzaSyDnxNVvnsEg8GBsQtYqX5o3kFVRZM39MR4",
    authDomain: "guess-63e3d.firebaseapp.com",
    projectId: "guess-63e3d",
    storageBucket: "guess-63e3d.firebasestorage.app",
    messagingSenderId: "423189681412",
    appId: "1:423189681412:web:ae5cd3eab3848480b12c51",
    measurementId: "G-RHJGNFKFF4"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Firebase services
const auth = getAuth(app);

// Connect to bronze-heron named database
const db = getFirestore(app, "bronze-heron");

// Cloud Functions
const functions = getFunctions(app);
const onChatFunction = httpsCallable(functions, 'onChat');

console.log("🔥 Connected to bronze-heron database");

// =============================================================================
// APPLICATION STATE
// =============================================================================

const AppState = {
    user: null,
    userProfile: null,
    currentSection: 'overview',
    vehicles: [],
    catalogueTree: {},
    users: [],
    isLoading: true,
    // Chat state
    chatHistory: [],
    chatSessions: [], // [NEW] List of chat sessions
    chatSessionId: null,
    isGenerating: false
};

// Role level mapping
const ROLE_LEVELS = {
    'platform_admin': { level: 1, display: 'Platform Admin' },
    'group_admin': { level: 2, display: 'Group Admin' },
    'dealer_admin': { level: 3, display: 'Dealer Admin' },
    'ai_specialist': { level: 4, display: 'AI Specialist' },
    'sales_agent': { level: 5, display: 'Sales Agent' }
};

// =============================================================================
// DOM ELEMENTS
// =============================================================================

const elements = {
    // Screens
    loadingOverlay: document.getElementById('loading-overlay'),
    loginScreen: document.getElementById('login-screen'),
    dashboard: document.getElementById('dashboard'),

    // Login
    loginForm: document.getElementById('login-form'),
    emailInput: document.getElementById('email'),
    passwordInput: document.getElementById('password'),
    loginError: document.getElementById('login-error'),

    // Dashboard
    logoutBtn: document.getElementById('logout-btn'),
    userInitial: document.getElementById('user-initial'),
    userEmail: document.getElementById('user-email'),
    userRole: document.getElementById('user-role'),
    roleBadge: document.getElementById('role-badge'),
    sectionTitle: document.getElementById('section-title'),
    sectionSubtitle: document.getElementById('section-subtitle'),

    // Stats
    statVehicles: document.getElementById('stat-vehicles'),
    statUsers: document.getElementById('stat-users'),
    statChats: document.getElementById('stat-chats'),
    statMemories: document.getElementById('stat-memories'),

    // Navigation
    navItems: document.querySelectorAll('.nav-item'),
    sections: document.querySelectorAll('.content-section'),

    // Model Catalogue
    catalogueTree: document.getElementById('catalogue-tree'),
    catalogueSearch: document.getElementById('catalogue-search'),
    catalogueCount: document.getElementById('catalogue-count'),
    expandAllBtn: document.getElementById('expand-all-btn'),
    collapseAllBtn: document.getElementById('collapse-all-btn'),

    // Users
    usersTable: document.getElementById('users-table'),

    // Playground
    chatMessages: document.getElementById('chat-messages'),
    chatInput: document.getElementById('chat-input'),
    sendBtn: document.getElementById('send-btn'),
    aiModel: document.getElementById('ai-model'),
    aiTemp: document.getElementById('ai-temp'),
    tempValue: document.getElementById('temp-value'),
    aiTokens: document.getElementById('ai-tokens'),
    tokensValue: document.getElementById('tokens-value'),
    aiSystem: document.getElementById('ai-system'),
    clearChatBtn: document.getElementById('clear-chat-btn'),

    // Model-specific option containers
    textOptions: document.getElementById('text-options'),
    imageOptions: document.getElementById('image-options'),
    videoOptions: document.getElementById('video-options'),
    audioOptions: document.getElementById('audio-options'),

    // Image options
    imageAspect: document.getElementById('image-aspect'),
    imageCount: document.getElementById('image-count'),

    // Video options
    videoAspect: document.getElementById('video-aspect'),
    videoResolution: document.getElementById('video-resolution'),
    videoNegative: document.getElementById('video-negative'),

    // Audio options
    audioVoice: document.getElementById('audio-voice'),
    audioInstructions: document.getElementById('audio-instructions')
};

// =============================================================================
// AUTHENTICATION
// =============================================================================

/**
 * Initialize authentication state listener.
 */
function initAuth() {
    onAuthStateChanged(auth, async (user) => {
        if (user) {
            AppState.user = user;
            AppState.currentUser = user; // For gallery functions
            await loadUserProfile(user.uid);
            showDashboard();
            await loadDashboardData();
            initGallery(); // Initialize gallery with real-time updates
            initCollections(); // Initialize collections with real-time updates
            loadChatSessions(); // [NEW] Load chat history
            checkUrlParams(); // [NEW] Check for shared chat params
        } else {
            AppState.user = null;
            AppState.currentUser = null;
            AppState.userProfile = null;
            showLogin();
        }
        hideLoading();
    });
}

/**
 * Load user profile from Firestore.
 * @param {string} uid - User ID
 */
async function loadUserProfile(uid) {
    try {
        const docRef = doc(db, 'users', uid);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
            AppState.userProfile = docSnap.data();
        } else {
            // Create default profile for new users
            AppState.userProfile = {
                uid: uid,
                email: AppState.user.email,
                role: 'sales_agent',
                displayName: AppState.user.displayName || 'User',
                createdAt: serverTimestamp()
            };
            await setDoc(docRef, AppState.userProfile);
        }
    } catch (error) {
        console.error('Error loading user profile:', error);
        AppState.userProfile = {
            email: AppState.user.email,
            role: 'sales_agent',
            displayName: 'User'
        };
    }
}

/**
 * Handle login form submission.
 * @param {Event} e - Form submit event
 */
async function handleLogin(e) {
    e.preventDefault();

    const email = elements.emailInput.value.trim();
    const password = elements.passwordInput.value;

    try {
        elements.loginError.classList.add('hidden');
        await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
        console.error('Login error:', error);
        elements.loginError.textContent = getAuthErrorMessage(error.code);
        elements.loginError.classList.remove('hidden');
    }
}

/**
 * Handle logout.
 */
async function handleLogout() {
    try {
        await signOut(auth);
    } catch (error) {
        console.error('Logout error:', error);
    }
}

/**
 * Get user-friendly authentication error message.
 * @param {string} code - Firebase auth error code
 * @returns {string} User-friendly error message
 */
function getAuthErrorMessage(code) {
    const messages = {
        'auth/user-not-found': 'No account found with this email.',
        'auth/wrong-password': 'Incorrect password.',
        'auth/invalid-email': 'Invalid email address.',
        'auth/too-many-requests': 'Too many attempts. Please try again later.',
        'auth/invalid-credential': 'Invalid credentials. Please check your email and password.'
    };
    return messages[code] || 'Login failed. Please try again.';
}

// =============================================================================
// UI STATE MANAGEMENT
// =============================================================================

function showLoading() {
    elements.loadingOverlay.classList.remove('hidden');
}

function hideLoading() {
    elements.loadingOverlay.classList.add('hidden');
}

function showLogin() {
    elements.loginScreen.classList.remove('hidden');
    elements.dashboard.classList.add('hidden');
}

function showDashboard() {
    elements.loginScreen.classList.add('hidden');
    elements.dashboard.classList.remove('hidden');
    updateUserDisplay();
}

function updateUserDisplay() {
    const profile = AppState.userProfile;
    const roleInfo = ROLE_LEVELS[profile.role] || { level: 5, display: 'Unknown' };

    elements.userInitial.textContent = (profile.email || 'U').charAt(0).toUpperCase();
    elements.userEmail.textContent = profile.email || 'unknown@example.com';
    elements.userRole.textContent = roleInfo.display;

    elements.roleBadge.innerHTML = `
        <span class="role-level">L${roleInfo.level}</span>
        <span class="role-name">${roleInfo.display}</span>
    `;

    const navUsers = document.getElementById('nav-users');
    if (roleInfo.level <= 2) {
        navUsers.style.display = 'flex';
    } else {
        navUsers.style.display = 'none';
    }
}

// Expose to window for inline onclick handlers
window.navigateToSection = function navigateToSection(sectionId) {
    AppState.currentSection = sectionId;

    elements.navItems.forEach(item => {
        item.classList.toggle('active', item.dataset.section === sectionId);
    });

    elements.sections.forEach(section => {
        section.classList.toggle('active', section.id === `section-${sectionId}`);
    });

    const sectionTitles = {
        'overview': { title: 'Overview', subtitle: 'Welcome to the WeAuto HMLR Playground' },
        'catalogue': { title: 'Model Catalogue', subtitle: 'CDJR vehicles 2000-2026 • RAG-indexed for AI insights' },
        'playground': { title: 'AI Playground', subtitle: 'Test AI personas and configurations' },
        'memory': { title: 'Memory', subtitle: 'HMLR memory tier visualization' },
        'users': { title: 'Users', subtitle: 'User management and RBAC' }
    };

    const info = sectionTitles[sectionId] || { title: 'Section', subtitle: '' };
    elements.sectionTitle.textContent = info.title;
    elements.sectionSubtitle.textContent = info.subtitle;
}

// =============================================================================
// DATA LOADING
// =============================================================================

async function loadDashboardData() {
    await Promise.all([
        loadStats(),
        loadCatalogue(),
        loadUsers()
    ]);
}

async function loadStats() {
    try {
        elements.statVehicles.textContent = AppState.vehicles.length.toLocaleString() || '1,744';

        const usersRef = collection(db, 'users');
        const usersSnap = await getDocs(usersRef);
        elements.statUsers.textContent = usersSnap.size.toString();

        elements.statChats.textContent = '0';
        elements.statMemories.textContent = '0';
    } catch (error) {
        console.error('Error loading stats:', error);
    }
}

/**
 * Load Model Catalogue and build hierarchical structure.
 */
async function loadCatalogue() {
    try {
        const vehiclesRef = collection(db, 'vehicles');
        const snapshot = await getDocs(vehiclesRef);

        AppState.vehicles = [];
        snapshot.forEach(doc => {
            AppState.vehicles.push({ id: doc.id, ...doc.data() });
        });

        AppState.catalogueTree = buildCatalogueTree(AppState.vehicles);
        elements.catalogueCount.textContent = `${AppState.vehicles.length.toLocaleString()} vehicle models`;
        elements.statVehicles.textContent = AppState.vehicles.length.toLocaleString();

        renderCatalogueTree();
    } catch (error) {
        console.error('Error loading catalogue:', error);
        elements.catalogueTree.innerHTML = `<div class="loading-cell">Error loading catalogue: ${error.message}</div>`;
    }
}

/**
 * Build hierarchical tree structure from flat vehicle data.
 */
function buildCatalogueTree(vehicles) {
    const tree = {};

    vehicles.forEach(v => {
        const identity = v.identity || {};
        const year = identity.year || 'Unknown';
        const make = identity.make || 'Unknown';
        const model = identity.model || 'Unknown';
        const trim = identity.trim || 'Base';

        if (!tree[year]) tree[year] = {};
        if (!tree[year][make]) tree[year][make] = {};
        if (!tree[year][make][model]) tree[year][make][model] = [];

        if (!tree[year][make][model].includes(trim)) {
            tree[year][make][model].push(trim);
        }
    });

    return tree;
}

/**
 * Render the catalogue tree with collapsible nodes.
 */
function renderCatalogueTree() {
    const tree = AppState.catalogueTree;
    const searchTerm = (elements.catalogueSearch?.value || '').toLowerCase();

    const years = Object.keys(tree).sort((a, b) => parseInt(b) - parseInt(a));

    if (years.length === 0) {
        elements.catalogueTree.innerHTML = `
            <div class="catalogue-empty">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
                    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
                </svg>
                <p>No vehicles found</p>
            </div>
        `;
        return;
    }

    let html = '';
    let matchCount = 0;

    years.forEach(year => {
        const makes = tree[year];
        const makeKeys = Object.keys(makes).sort();
        let yearHtml = '';
        let yearMatches = 0;

        makeKeys.forEach(make => {
            const models = makes[make];
            const modelKeys = Object.keys(models).sort();
            let makeHtml = '';
            let makeMatches = 0;

            modelKeys.forEach(model => {
                const trims = models[model];

                const searchStr = `${year} ${make} ${model} ${trims.join(' ')}`.toLowerCase();
                if (searchTerm && !searchStr.includes(searchTerm)) return;

                makeMatches += trims.length;

                makeHtml += `
                    <div class="tree-node model" data-path="${year}/${make}/${model}">
                        <div class="tree-header" onclick="window.toggleTreeNode(this)">
                            <span class="tree-chevron">
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <polyline points="9 18 15 12 9 6"/>
                                </svg>
                            </span>
                            <span class="tree-label">${highlightMatch(model, searchTerm)}</span>
                            <span class="tree-count">${trims.length} trims</span>
                        </div>
                        <div class="tree-children">
                            <div class="trim-list">
                                ${trims.sort().map(trim => `
                                    <div class="trim-item">
                                        <span class="trim-badge"></span>
                                        <span>${highlightMatch(trim, searchTerm)}</span>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    </div>
                `;
            });

            if (makeMatches > 0) {
                yearMatches += makeMatches;
                yearHtml += `
                    <div class="tree-node make" data-path="${year}/${make}">
                        <div class="tree-header" onclick="window.toggleTreeNode(this)">
                            <span class="tree-chevron">
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <polyline points="9 18 15 12 9 6"/>
                                </svg>
                            </span>
                            <span class="tree-label">${highlightMatch(make, searchTerm)}</span>
                            <span class="tree-count">${makeMatches} models</span>
                        </div>
                        <div class="tree-children">${makeHtml}</div>
                    </div>
                `;
            }
        });

        if (yearMatches > 0) {
            matchCount += yearMatches;
            html += `
                <div class="tree-node year" data-path="${year}">
                    <div class="tree-header" onclick="window.toggleTreeNode(this)">
                        <span class="tree-chevron">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <polyline points="9 18 15 12 9 6"/>
                            </svg>
                        </span>
                        <span class="tree-label">${year}</span>
                        <span class="tree-count">${yearMatches} vehicles</span>
                    </div>
                    <div class="tree-children">${yearHtml}</div>
                </div>
            `;
        }
    });

    if (searchTerm) {
        elements.catalogueCount.textContent = `${matchCount.toLocaleString()} matches`;
    } else {
        elements.catalogueCount.textContent = `${AppState.vehicles.length.toLocaleString()} vehicle models`;
    }

    elements.catalogueTree.innerHTML = html || `
        <div class="catalogue-empty">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="11" cy="11" r="8"/>
                <path d="m21 21-4.3-4.3"/>
            </svg>
            <p>No vehicles match "${searchTerm}"</p>
        </div>
    `;
}

function highlightMatch(text, term) {
    if (!term) return text;
    const regex = new RegExp(`(${term})`, 'gi');
    return text.replace(regex, '<span class="highlight">$1</span>');
}

// Global function for onclick handlers
window.toggleTreeNode = function (header) {
    const chevron = header.querySelector('.tree-chevron');
    const children = header.nextElementSibling;
    chevron.classList.toggle('expanded');
    children.classList.toggle('expanded');
};

function toggleAllNodes(expand) {
    const chevrons = document.querySelectorAll('.tree-chevron');
    const children = document.querySelectorAll('.tree-children');
    chevrons.forEach(c => c.classList.toggle('expanded', expand));
    children.forEach(c => c.classList.toggle('expanded', expand));
}

async function loadUsers() {
    try {
        const usersRef = collection(db, 'users');
        const snapshot = await getDocs(usersRef);

        AppState.users = [];
        snapshot.forEach(doc => {
            AppState.users.push({ id: doc.id, ...doc.data() });
        });

        renderUsers();
    } catch (error) {
        console.error('Error loading users:', error);
        elements.usersTable.innerHTML = `<tr><td colspan="6" class="loading-cell">Error loading users: ${error.message}</td></tr>`;
    }
}

function renderUsers() {
    if (AppState.users.length === 0) {
        elements.usersTable.innerHTML = `<tr><td colspan="6" class="loading-cell">No users found</td></tr>`;
        return;
    }

    elements.usersTable.innerHTML = AppState.users.map(user => {
        const roleInfo = ROLE_LEVELS[user.role] || { level: 5, display: 'Unknown' };
        return `
            <tr>
                <td>${user.email || '--'}</td>
                <td>${roleInfo.display}</td>
                <td><span class="level-badge l${roleInfo.level}">L${roleInfo.level}</span></td>
                <td>${user.groupId || '--'}</td>
                <td>${user.storeId || '--'}</td>
                <td><button class="btn-small" onclick="window.editUser('${user.id}')">Edit</button></td>
            </tr>
        `;
    }).join('');
}

// =============================================================================
// CHAT PLAYGROUND
// =============================================================================

/**
 * Parse markdown to HTML for chat messages.
 * Supports: headers, bold, italic, lists, code blocks, line breaks
 */
function parseMarkdown(text) {
    if (!text) return '';

    let html = text
        // Escape HTML first
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        // Headers
        .replace(/^### (.+)$/gm, '<h4>$1</h4>')
        .replace(/^## (.+)$/gm, '<h3>$1</h3>')
        .replace(/^# (.+)$/gm, '<h2>$1</h2>')
        // Bold and italic
        .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        // Code blocks (multi-line)
        .replace(/```(\w*)\n([\s\S]*?)```/g, '<pre><code class="$1">$2</code></pre>')
        // Inline code
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        // Unordered lists
        .replace(/^\* (.+)$/gm, '<li>$1</li>')
        .replace(/^- (.+)$/gm, '<li>$1</li>')
        // Numbered lists
        .replace(/^\d+\. (.+)$/gm, '<li>$1</li>')
        // Wrap consecutive <li> in <ul>
        .replace(/(<li>.*<\/li>\n?)+/g, '<ul>$&</ul>')
        // Line breaks (double newline = paragraph, single = br)
        .replace(/\n\n/g, '</p><p>')
        .replace(/\n/g, '<br>');

    // Wrap in paragraph tags
    html = '<p>' + html + '</p>';

    // Clean up empty paragraphs
    html = html.replace(/<p><\/p>/g, '');
    html = html.replace(/<p>(<h[234]>)/g, '$1');
    html = html.replace(/(<\/h[234]>)<\/p>/g, '$1');
    html = html.replace(/<p>(<ul>)/g, '$1');
    html = html.replace(/(<\/ul>)<\/p>/g, '$1');
    html = html.replace(/<p>(<pre>)/g, '$1');
    html = html.replace(/(<\/pre>)<\/p>/g, '$1');

    return html;
}

function addChatMessage(content, type, isLoading = false) {
    const messageEl = document.createElement('div');
    messageEl.className = `chat-message ${type}`;
    if (isLoading) {
        messageEl.id = 'loading-message';
        messageEl.innerHTML = `<p><em>Thinking...</em></p>`;
    } else if (type === 'assistant') {
        // Parse markdown for assistant messages
        messageEl.innerHTML = parseMarkdown(content);
    } else {
        // User messages stay plain
        messageEl.innerHTML = `<p>${content}</p>`;
    }
    elements.chatMessages.appendChild(messageEl);
    elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
    return messageEl;
}

async function handleSendMessage() {
    const message = elements.chatInput.value.trim();
    if (!message || AppState.isGenerating) return;

    // Add user message
    addChatMessage(message, 'user');
    elements.chatInput.value = '';

    // Add to history
    AppState.chatHistory.push({ role: 'user', content: message });

    // Show loading
    AppState.isGenerating = true;
    elements.sendBtn.disabled = true;

    // Get selected model
    const selectedModel = elements.aiModel ? elements.aiModel.value : 'gemini-2.5-flash';
    const isImageModel = selectedModel.includes('imagen');

    const loadingEl = addChatMessage(
        isImageModel ? 'Generating image...' : '',
        'assistant',
        true
    );

    try {
        // Generate session ID if needed
        if (!AppState.chatSessionId) {
            AppState.chatSessionId = `session-${Date.now()}`;
        }

        // Build config from UI controls
        const config = {
            model: selectedModel,
            temperature: elements.aiTemp ? elements.aiTemp.value / 100 : 0.7,
            maxOutputTokens: elements.aiTokens ? parseInt(elements.aiTokens.value) : 2048,
            systemInstruction: elements.aiSystem ? elements.aiSystem.value : ''
        };

        // Add model-specific options
        if (selectedModel.includes('imagen')) {
            config.aspectRatio = elements.imageAspect?.value || '16:9';
            config.numResults = parseInt(elements.imageCount?.value) || 1;
        } else if (selectedModel.includes('veo')) {
            config.aspectRatio = elements.videoAspect?.value || '16:9';
            config.resolution = elements.videoResolution?.value || '720p';
            config.negativePrompt = elements.videoNegative?.value || '';
        } else if (selectedModel.includes('audio')) {
            config.voice = elements.audioVoice?.value || 'Puck';
            config.audioInstructions = elements.audioInstructions?.value || '';
        }

        // Call Cloud Function
        const result = await onChatFunction({
            message: message,
            sessionId: AppState.chatSessionId,
            history: AppState.chatHistory.slice(-10),
            config: config
        });

        // Remove loading message
        loadingEl.remove();

        if (result.data.success) {
            // Generate unique ID for download button
            const mediaId = `media-${Date.now()}`;

            // Handle image responses
            if (result.data.imageBase64) {
                const assetId = result.data.assetId || '';
                const imgHtml = `
                    <div class="media-container" data-media-id="${mediaId}" data-asset-id="${assetId}">
                        <img src="data:image/png;base64,${result.data.imageBase64}" alt="Generated image" class="generated-image">
                        <div class="media-overlay">
                            <button class="download-btn" onclick="downloadBase64('${result.data.imageBase64}', 'imagen-${Date.now()}.png', 'image/png')">
                                📥 Download
                            </button>
                            ${assetId ? `<button class="gallery-btn" onclick="navigateToSection('gallery'); setTimeout(() => openAssetPreview('${assetId}'), 500);">🖼️ View in Gallery</button>` : ''}
                        </div>
                        <p class="media-caption">✅ Auto-saved to Gallery</p>
                    </div>
                `;
                addChatMessage(imgHtml, 'assistant-image');
                AppState.chatHistory.push({ role: 'assistant', content: '[Generated Image]' });
            }
            // Handle video responses
            else if (result.data.videoUrl) {
                const assetId = result.data.assetId || '';
                const videoHtml = `
                    <div class="media-container" data-media-id="${mediaId}" data-asset-id="${assetId}">
                        <video controls class="generated-video" autoplay muted>
                            <source src="${result.data.videoUrl}" type="video/mp4">
                            Your browser does not support the video tag.
                        </video>
                        <div class="media-overlay">
                            <button class="download-btn" onclick="downloadUrl('${result.data.videoUrl}', 'veo-${Date.now()}.mp4')">
                                📥 Download
                            </button>
                            ${assetId ? `<button class="gallery-btn" onclick="navigateToSection('gallery'); setTimeout(() => openAssetPreview('${assetId}'), 500);">🖼️ View in Gallery</button>` : ''}
                        </div>
                        <p class="media-caption">✅ Auto-saved to Gallery</p>
                    </div>
                `;
                addChatMessage(videoHtml, 'assistant-video');
                AppState.chatHistory.push({ role: 'assistant', content: '[Generated Video]' });
            }
            // Handle audio responses
            else if (result.data.audioBase64) {
                const audioHtml = `
                    <div class="media-container audio-container" data-media-id="${mediaId}">
                        <div class="audio-player">
                            <audio controls class="generated-audio">
                                <source src="data:audio/mp3;base64,${result.data.audioBase64}" type="audio/mp3">
                                Your browser does not support the audio element.
                            </audio>
                            <button class="download-btn audio-download" onclick="downloadBase64('${result.data.audioBase64}', 'audio-${Date.now()}.mp3', 'audio/mp3')">
                                📥 Download
                            </button>
                        </div>
                        <p class="audio-caption">🎵 Audio generated by Native Audio</p>
                    </div>
                `;
                addChatMessage(audioHtml, 'assistant-audio');
                AppState.chatHistory.push({ role: 'assistant', content: '[Generated Audio]' });
            }
            // Handle text responses
            else {
                const response = result.data.response;
                addChatMessage(response, 'assistant');
                AppState.chatHistory.push({ role: 'assistant', content: response });
            }

            // Show indicator if vehicle data was used
            if (result.data.vehiclesFound) {
                console.log('🚗 Vehicle RAG context was used for this response');
            }
        } else {
            addChatMessage('Sorry, I encountered an error. Please try again.', 'system');
        }
    } catch (error) {
        console.error('Chat error:', error);
        loadingEl.remove();

        // Show user-friendly error
        let errorMsg = 'Sorry, I encountered an error. Please try again.';
        if (error.code === 'functions/failed-precondition') {
            errorMsg = 'AI service is not configured. Please contact the administrator.';
        } else if (error.code === 'functions/unauthenticated') {
            errorMsg = 'Please log in to use the AI assistant.';
        } else if (error.message) {
            errorMsg = error.message;
        }
        addChatMessage(errorMsg, 'system');
    } finally {
        AppState.isGenerating = false;
        elements.sendBtn.disabled = false;
    }
}

function updateTempDisplay() {
    const value = (elements.aiTemp.value / 100).toFixed(1);
    elements.tempValue.textContent = value;
}

/**
 * Show/hide model-specific options based on selected model
 */
function updateModelOptions() {
    const model = elements.aiModel?.value || '';

    // Hide all option groups
    if (elements.textOptions) elements.textOptions.style.display = 'none';
    if (elements.imageOptions) elements.imageOptions.style.display = 'none';
    if (elements.videoOptions) elements.videoOptions.style.display = 'none';
    if (elements.audioOptions) elements.audioOptions.style.display = 'none';

    // Show relevant options based on model type
    if (model.includes('imagen')) {
        if (elements.imageOptions) elements.imageOptions.style.display = 'block';
    } else if (model.includes('veo')) {
        if (elements.videoOptions) elements.videoOptions.style.display = 'block';
    } else if (model.includes('audio')) {
        if (elements.audioOptions) elements.audioOptions.style.display = 'block';
    } else {
        // Text models
        if (elements.textOptions) elements.textOptions.style.display = 'block';
    }
}

// =============================================================================
// MEDIA GALLERY
// =============================================================================

let galleryUnsubscribe = null;
let galleryAssets = [];

/**
 * Initialize gallery with real-time updates from Firestore
 */
function initGallery() {
    if (!AppState.currentUser) return;

    const userId = AppState.currentUser.uid;
    const assetsRef = collection(db, "media", userId, "assets");
    const q = query(assetsRef, orderBy("createdAt", "desc"), limit(100));

    // Unsubscribe from previous listener
    if (galleryUnsubscribe) {
        galleryUnsubscribe();
    }

    // Real-time listener
    galleryUnsubscribe = onSnapshot(q, (snapshot) => {
        galleryAssets = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        renderGalleryGrid();
        updateGalleryStats();
        renderCollectionsSidebar(); // Update collection counts
    }, (error) => {
        console.error("Gallery listen error:", error);
    });
}

/**
 * Upload a file to the gallery
 */
async function uploadFileToGallery(file) {
    if (!AppState.currentUser) {
        console.error("No user logged in");
        return;
    }

    const userId = AppState.currentUser.uid;

    // Determine file type based on MIME type
    let type = 'image';
    const mimeType = file.type.toLowerCase();
    const extension = file.name.split('.').pop()?.toLowerCase() || '';

    if (mimeType.startsWith('video/')) {
        type = 'video';
    } else if (mimeType.startsWith('audio/')) {
        type = 'audio';
    } else if (mimeType === 'application/pdf' || extension === 'pdf') {
        type = 'document';
    } else if (['doc', 'docx', 'rtf', 'txt'].includes(extension) ||
        mimeType.includes('word') || mimeType.includes('text')) {
        type = 'document';
    } else if (['xls', 'xlsx', 'csv'].includes(extension) ||
        mimeType.includes('spreadsheet') || mimeType.includes('excel')) {
        type = 'document';
    } else if (['ppt', 'pptx'].includes(extension) ||
        mimeType.includes('presentation') || mimeType.includes('powerpoint')) {
        type = 'document';
    } else if (!mimeType.startsWith('image/')) {
        // Unknown type, treat as document
        type = 'document';
    }

    // Convert file to base64
    const base64Data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const result = reader.result;
            // Remove data URL prefix
            const base64 = result.split(',')[1];
            resolve(base64);
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });

    // Create asset document
    const assetId = `${type}-${Date.now()}`;
    const assetRef = doc(db, "media", userId, "assets", assetId);

    try {
        await setDoc(assetRef, {
            id: assetId,
            type,
            source: "uploaded",
            name: file.name.substring(0, 50),
            prompt: null,
            model: null,
            createdAt: serverTimestamp(),
            // Store base64 for images and small documents (< 1MB), otherwise null
            base64Data: (type === 'image' || (type === 'document' && file.size < 1024 * 1024)) ? base64Data : null,
            url: null,
            tags: [],
            collectionIds: [],
            metadata: {
                uploadedAt: new Date().toISOString(),
                originalName: file.name,
                mimeType: file.type,
                extension: extension,
                size: file.size
            }
        });

        console.log(`✅ Uploaded ${type} to gallery: ${file.name}`);
    } catch (error) {
        console.error("Error uploading to gallery:", error);
        alert(`Failed to upload ${file.name}: ${error.message}`);
    }
}

/**
 * Render gallery grid with current assets
 */
function renderGalleryGrid() {
    const grid = document.getElementById('gallery-grid');
    if (!grid) return;

    // Apply search/filter
    const searchTerm = document.getElementById('gallery-search')?.value?.toLowerCase() || '';
    const typeFilter = document.getElementById('gallery-type-filter')?.value || 'all';
    const sourceFilter = document.getElementById('gallery-source-filter')?.value || 'all';
    const sortBy = document.getElementById('gallery-sort')?.value || 'newest';

    let filtered = galleryAssets.filter(asset => {
        const matchesSearch = !searchTerm ||
            asset.name?.toLowerCase().includes(searchTerm) ||
            asset.prompt?.toLowerCase().includes(searchTerm) ||
            (asset.tags || []).some(t => t.toLowerCase().includes(searchTerm));
        const matchesType = typeFilter === 'all' || asset.type === typeFilter;
        const matchesSource = sourceFilter === 'all' || asset.source === sourceFilter;

        // Collection filter
        const matchesCollection = activeCollectionFilter === 'all' ||
            (asset.collectionIds || []).includes(activeCollectionFilter);

        return matchesSearch && matchesType && matchesSource && matchesCollection;
    });

    // Sort
    if (sortBy === 'oldest') {
        filtered = filtered.reverse();
    } else if (sortBy === 'name') {
        filtered.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }

    if (filtered.length === 0) {
        grid.innerHTML = `
            <div class="gallery-empty">
                <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <polyline points="21 15 16 10 5 21" />
                </svg>
                <p>No media yet</p>
                <span>Generate images or videos in the AI Playground to build your library</span>
            </div>
        `;
        return;
    }

    grid.innerHTML = filtered.map(asset => {
        // Determine icon based on type
        let typeIcon = '🎨';
        if (asset.type === 'video') typeIcon = '🎬';
        else if (asset.type === 'audio') typeIcon = '🎵';
        else if (asset.type === 'document') typeIcon = '📄';

        // Get document icon based on extension
        const getDocumentIcon = (ext) => {
            const icons = {
                'pdf': '📕',
                'doc': '📘', 'docx': '📘', 'rtf': '📘',
                'xls': '📗', 'xlsx': '📗', 'csv': '📗',
                'ppt': '📙', 'pptx': '📙',
                'txt': '📝'
            };
            return icons[ext] || '📄';
        };

        // Generate thumbnail based on asset type
        let thumbnailSrc;
        if (asset.type === 'image') {
            // Prefer URL (from Storage) over base64Data
            thumbnailSrc = asset.url || (asset.base64Data ? `data:image/png;base64,${asset.base64Data}` : '/placeholder.png');
        } else if (asset.type === 'video') {
            const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="none" stroke="#888" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>';
            thumbnailSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        } else if (asset.type === 'audio') {
            const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="none" stroke="#888" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
            thumbnailSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        } else if (asset.type === 'document') {
            const ext = asset.metadata?.extension || '';
            typeIcon = getDocumentIcon(ext);

            let svg = '';
            // Generate document-specific thumbnail SVG
            if (ext === 'pdf') {
                svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="#ef4444" opacity="0.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8" stroke="#fff" stroke-width="1" fill="none"/><text x="12" y="16" font-size="5" fill="white" text-anchor="middle" font-weight="bold">PDF</text></svg>';
            } else if (['doc', 'docx', 'rtf'].includes(ext)) {
                svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="#2563eb" opacity="0.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8" stroke="#fff" stroke-width="1" fill="none"/><text x="12" y="16" font-size="4" fill="white" text-anchor="middle" font-weight="bold">DOC</text></svg>';
            } else if (['xls', 'xlsx', 'csv'].includes(ext)) {
                svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="#16a34a" opacity="0.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8" stroke="#fff" stroke-width="1" fill="none"/><text x="12" y="16" font-size="4" fill="white" text-anchor="middle" font-weight="bold">XLS</text></svg>';
            } else if (['ppt', 'pptx'].includes(ext)) {
                svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="#ea580c" opacity="0.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8" stroke="#fff" stroke-width="1" fill="none"/><text x="12" y="16" font-size="4" fill="white" text-anchor="middle" font-weight="bold">PPT</text></svg>';
            } else {
                svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="#6b7280" opacity="0.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8" stroke="#fff" stroke-width="1" fill="none"/><text x="12" y="16" font-size="4" fill="white" text-anchor="middle" font-weight="bold">FILE</text></svg>';
            }
            thumbnailSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        } else {
            const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="none" stroke="#888" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>';
            thumbnailSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        }

        return `
            <div class="gallery-card" onclick="openAssetPreview('${asset.id}')">
                <img src="${thumbnailSrc}" alt="${asset.name || 'Asset'}" class="gallery-card-thumb">
                <div class="gallery-card-info">
                    <div class="gallery-card-name">${asset.name || 'Untitled'}</div>
                    <div class="gallery-card-meta">
                        <span class="type-badge ${asset.type}">${typeIcon} ${asset.type}</span>
                        <span class="source-badge ${asset.source}">✨ ${asset.source}</span>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

/**
 * Update gallery stats display
 */
function updateGalleryStats() {
    const total = galleryAssets.length;
    const images = galleryAssets.filter(a => a.type === 'image').length;
    const videos = galleryAssets.filter(a => a.type === 'video').length;
    const audio = galleryAssets.filter(a => a.type === 'audio').length;
    const documents = galleryAssets.filter(a => a.type === 'document').length;

    const totalEl = document.getElementById('gallery-total');
    const imagesEl = document.getElementById('gallery-images');
    const videosEl = document.getElementById('gallery-videos');
    const audioEl = document.getElementById('gallery-audio');
    const documentsEl = document.getElementById('gallery-documents');

    if (totalEl) totalEl.textContent = total;
    if (imagesEl) imagesEl.textContent = images;
    if (videosEl) videosEl.textContent = videos;
    if (audioEl) audioEl.textContent = audio;
    if (documentsEl) documentsEl.textContent = documents;
}

/**
 * Open asset preview modal
 */
/**
 * Download content from base64 string
 */
window.downloadBase64 = function (base64, filename, mimeType) {
    const link = document.createElement('a');
    link.href = `data:${mimeType};base64,${base64}`;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

/**
 * Render document preview based on type
 */
function renderDocumentPreview(asset, container) {
    // Wrapper
    container.className = 'document-preview-container';
    container.innerHTML = '';

    // If no base64 data (large file), show download only
    if (!asset.base64Data) {
        renderDownloadCard(asset, container, 'File too large for preview');
        return;
    }

    const mimeType = asset.metadata?.mimeType || 'application/octet-stream';
    const ext = asset.metadata?.extension || '';

    // PDF
    if (ext === 'pdf' || mimeType === 'application/pdf') {
        container.innerHTML = `
            <iframe class="preview-iframe" src="data:application/pdf;base64,${asset.base64Data}"></iframe>
        `;
    }
    // CSV
    else if (ext === 'csv' || mimeType.includes('csv')) {
        try {
            const csvText = atob(asset.base64Data);
            const rows = csvText.split(/\r?\n/).filter(r => r.trim());

            if (rows.length === 0) {
                container.innerHTML = '<p>Empty CSV file</p>';
                return;
            }

            let html = '<div class="csv-table-container"><table class="csv-table"><thead><tr>';

            // Header
            const headers = rows[0].split(',');
            headers.forEach(h => html += `<th>${h.trim()}</th>`);
            html += '</tr></thead><tbody>';

            // Rows
            for (let i = 1; i < rows.length; i++) {
                html += '<tr>';
                const cols = rows[i].split(',');
                cols.forEach(c => html += `<td>${c.trim()}</td>`);
                html += '</tr>';
            }
            html += '</tbody></table></div>';
            container.innerHTML = html;
        } catch (e) {
            console.error('Error parsing CSV:', e);
            renderDownloadCard(asset, container, 'Error parsing CSV preview');
        }
    }
    // Text / Code
    else if (['txt', 'json', 'md', 'js', 'html', 'css', 'py'].includes(ext) || mimeType.startsWith('text/')) {
        try {
            const text = atob(asset.base64Data);
            // Escape HTML
            const safeText = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            container.innerHTML = `<pre class="text-preview"><code>${safeText}</code></pre>`;
        } catch (e) {
            renderDownloadCard(asset, container, 'Error decoding text');
        }
    }
    // Fallback (Word, Excel, etc)
    else {
        renderDownloadCard(asset, container);
    }
}

function renderDownloadCard(asset, container, message) {
    const ext = asset.metadata?.extension || 'file';
    container.innerHTML = `
        <div class="download-card">
            <div class="download-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="7 10 12 15 17 10"/>
                    <line x1="12" y1="15" x2="12" y2="3"/>
                </svg>
            </div>
            <h3>${message || 'Preview not available'}</h3>
            <div class="download-details">
                ${ext.toUpperCase()} • ${formatBytes(asset.metadata?.size || 0)}
            </div>
            ${asset.base64Data ?
            `<button class="download-btn" onclick="downloadBase64('${asset.base64Data}', '${asset.name}', '${asset.metadata?.mimeType || 'application/octet-stream'}')">
                    📥 Download File
                </button>` :
            '<p>Original file not stored available for download</p>'
        }
        </div>
    `;
}

function formatBytes(bytes, decimals = 2) {
    if (!+bytes) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

/**
 * Open asset preview modal
 */
window.openAssetPreview = function (assetId) {
    const asset = galleryAssets.find(a => a.id === assetId);
    if (!asset) return;

    const modal = document.getElementById('asset-preview-modal');
    const mediaContainer = document.getElementById('asset-preview-media');
    const nameInput = document.getElementById('asset-name');
    const typeBadge = document.getElementById('asset-type-badge');
    const sourceBadge = document.getElementById('asset-source-badge');
    const dateEl = document.getElementById('asset-date');
    const promptSection = document.getElementById('asset-prompt-section');
    const promptEl = document.getElementById('asset-prompt');
    const tagsInput = document.getElementById('asset-tags');

    // Set media preview
    if (asset.type === 'document') {
        renderDocumentPreview(asset, mediaContainer);
    } else if (asset.type === 'image') {
        mediaContainer.className = 'media-container';
        const imgSrc = asset.url || (asset.base64Data ? `data:image/png;base64,${asset.base64Data}` : '');
        mediaContainer.innerHTML = imgSrc ? `<img src="${imgSrc}" alt="${asset.name}">` : '<p>Image not available</p>';
    } else if (asset.type === 'video' && asset.url) {
        mediaContainer.className = 'media-container';
        mediaContainer.innerHTML = `<video controls autoplay muted src="${asset.url}"></video>`;
    } else {
        mediaContainer.className = 'media-container';
        mediaContainer.innerHTML = '<p>Preview not available</p>';
    }

    // Set metadata
    nameInput.value = asset.name || '';
    typeBadge.className = `type-badge ${asset.type}`;
    typeBadge.textContent = asset.type;
    sourceBadge.className = `source-badge ${asset.source}`;
    sourceBadge.textContent = asset.source;
    dateEl.textContent = asset.createdAt?.toDate?.().toLocaleDateString() || '';

    if (asset.prompt) {
        promptSection.style.display = 'block';
        promptEl.textContent = asset.prompt;
    } else {
        promptSection.style.display = 'none';
    }

    tagsInput.value = (asset.tags || []).join(', ');

    // Render collection tags for this asset
    renderAssetCollectionTags(assetId, asset.collectionIds || []);
    populateAddToCollectionDropdown(assetId);

    // Store current asset ID for actions
    modal.dataset.assetId = assetId;
    modal.style.display = 'flex';
};

// =============================================================================
// COLLECTIONS MANAGEMENT
// =============================================================================

let collectionsUnsubscribe = null;
let userCollections = [];
let activeCollectionFilter = 'all';

/**
 * Initialize collections with real-time updates from Firestore
 */
function initCollections() {
    if (!AppState.currentUser) return;

    const userId = AppState.currentUser.uid;
    const collectionsRef = collection(db, "media", userId, "collections");
    const q = query(collectionsRef, orderBy("createdAt", "desc"));

    // Unsubscribe from previous listener
    if (collectionsUnsubscribe) {
        collectionsUnsubscribe();
    }

    // Real-time listener
    collectionsUnsubscribe = onSnapshot(q, (snapshot) => {
        userCollections = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        renderCollectionsSidebar();
        updateCollectionCounts();
    }, (error) => {
        console.error("Collections listen error:", error);
    });
}

/**
 * Create a new collection
 */
async function createCollection(name, color) {
    if (!AppState.currentUser || !name.trim()) return;

    const userId = AppState.currentUser.uid;
    const collectionId = `col-${Date.now()}`;
    const collectionRef = doc(db, "media", userId, "collections", collectionId);

    await setDoc(collectionRef, {
        id: collectionId,
        name: name.trim(),
        color: color || '#6366f1',
        assetIds: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
    });

    console.log(`✅ Created collection: ${name}`);
}

/**
 * Delete a collection
 */
async function deleteCollection(collectionId) {
    if (!AppState.currentUser || !collectionId) return;

    const userId = AppState.currentUser.uid;
    const collectionRef = doc(db, "media", userId, "collections", collectionId);

    await deleteDoc(collectionRef);
    console.log(`🗑️ Deleted collection: ${collectionId}`);

    // Reset filter if we deleted the active one
    if (activeCollectionFilter === collectionId) {
        activeCollectionFilter = 'all';
        renderGalleryGrid();
    }
}

/**
 * Add an asset to a collection
 */
async function addAssetToCollection(assetId, collectionId) {
    if (!AppState.currentUser || !assetId || !collectionId) return;

    const userId = AppState.currentUser.uid;

    // Update collection's assetIds
    const collectionRef = doc(db, "media", userId, "collections", collectionId);
    await updateDoc(collectionRef, {
        assetIds: arrayUnion(assetId),
        updatedAt: serverTimestamp()
    });

    // Update asset's collectionIds
    const assetRef = doc(db, "media", userId, "assets", assetId);
    await updateDoc(assetRef, {
        collectionIds: arrayUnion(collectionId)
    });

    console.log(`✅ Added asset ${assetId} to collection ${collectionId}`);
}

/**
 * Remove an asset from a collection
 */
async function removeAssetFromCollection(assetId, collectionId) {
    if (!AppState.currentUser || !assetId || !collectionId) return;

    const userId = AppState.currentUser.uid;

    // Update collection's assetIds
    const collectionRef = doc(db, "media", userId, "collections", collectionId);
    await updateDoc(collectionRef, {
        assetIds: arrayRemove(assetId),
        updatedAt: serverTimestamp()
    });

    // Update asset's collectionIds
    const assetRef = doc(db, "media", userId, "assets", assetId);
    await updateDoc(assetRef, {
        collectionIds: arrayRemove(collectionId)
    });

    console.log(`🗑️ Removed asset ${assetId} from collection ${collectionId}`);
}

/**
 * Render the collections sidebar
 */
function renderCollectionsSidebar() {
    const list = document.getElementById('collections-list');
    if (!list) return;

    const totalCount = galleryAssets.length;

    let html = `
        <a href="#" class="collection-item ${activeCollectionFilter === 'all' ? 'active' : ''}" data-collection="all" onclick="setCollectionFilter('all'); return false;">
            <span class="collection-color" style="background: linear-gradient(135deg, #6366f1, #8b5cf6);"></span>
            <span class="collection-name">All Assets</span>
            <span class="collection-count">${totalCount}</span>
        </a>
    `;

    userCollections.forEach(col => {
        const count = col.assetIds?.length || 0;
        html += `
            <a href="#" class="collection-item ${activeCollectionFilter === col.id ? 'active' : ''}" data-collection="${col.id}" onclick="setCollectionFilter('${col.id}'); return false;">
                <span class="collection-color" style="background: ${col.color};"></span>
                <span class="collection-name">${col.name}</span>
                <span class="collection-count">${count}</span>
                <div class="collection-item-actions">
                    <button class="collection-action-btn delete" onclick="event.stopPropagation(); confirmDeleteCollection('${col.id}', '${col.name}')" title="Delete">×</button>
                </div>
            </a>
        `;
    });

    list.innerHTML = html;
}

/**
 * Set collection filter and refresh gallery
 */
window.setCollectionFilter = function (collectionId) {
    activeCollectionFilter = collectionId;
    renderCollectionsSidebar();
    renderGalleryGrid();
};

/**
 * Confirm and delete a collection
 */
window.confirmDeleteCollection = function (collectionId, collectionName) {
    if (confirm(`Delete collection "${collectionName}"?\n\nAssets will remain in your gallery.`)) {
        deleteCollection(collectionId);
    }
};

/**
 * Update collection counts (called when assets change)
 */
function updateCollectionCounts() {
    // Update the "All" count in sidebar
    const allCount = document.getElementById('collection-all-count');
    if (allCount) {
        allCount.textContent = galleryAssets.length;
    }
}

/**
 * Render collection tags for an asset in the preview modal
 */
function renderAssetCollectionTags(assetId, collectionIds) {
    const container = document.getElementById('asset-collection-tags');
    if (!container) return;

    if (!collectionIds || collectionIds.length === 0) {
        container.innerHTML = '<span class="collection-empty-hint">Not in any collection</span>';
        return;
    }

    const tags = collectionIds.map(colId => {
        const col = userCollections.find(c => c.id === colId);
        if (!col) return '';
        return `
            <span class="collection-tag">
                <span class="tag-color" style="background: ${col.color};"></span>
                ${col.name}
                <button class="remove-tag" onclick="removeFromCollectionAndRefresh('${assetId}', '${colId}')" title="Remove">×</button>
            </span>
        `;
    }).join('');

    container.innerHTML = tags || '<span class="collection-empty-hint">Not in any collection</span>';
}

/**
 * Remove asset from collection and refresh the modal
 */
window.removeFromCollectionAndRefresh = async function (assetId, collectionId) {
    await removeAssetFromCollection(assetId, collectionId);

    // Refresh the tags in modal
    const asset = galleryAssets.find(a => a.id === assetId);
    const updatedIds = (asset?.collectionIds || []).filter(id => id !== collectionId);
    renderAssetCollectionTags(assetId, updatedIds);
};

/**
 * Populate the "Add to collection" dropdown
 */
function populateAddToCollectionDropdown(assetId) {
    const select = document.getElementById('add-to-collection-select');
    if (!select) return;

    const asset = galleryAssets.find(a => a.id === assetId);
    const currentCollectionIds = asset?.collectionIds || [];

    // Filter out collections the asset is already in
    const availableCollections = userCollections.filter(col => !currentCollectionIds.includes(col.id));

    let options = '<option value="">+ Add to collection...</option>';
    if (availableCollections.length === 0 && userCollections.length > 0) {
        options += '<option value="" disabled>Already in all collections</option>';
    } else if (userCollections.length === 0) {
        options += '<option value="" disabled>No collections yet</option>';
    } else {
        availableCollections.forEach(col => {
            options += `<option value="${col.id}">${col.name}</option>`;
        });
    }

    select.innerHTML = options;
}

/**
 * Open create collection modal
 */
function openCreateCollectionModal() {
    const modal = document.getElementById('create-collection-modal');
    const nameInput = document.getElementById('collection-name');
    const title = document.getElementById('collection-modal-title');
    const saveBtn = document.getElementById('save-collection-btn');

    title.textContent = 'Create Collection';
    saveBtn.textContent = 'Create';
    nameInput.value = '';

    // Reset color picker
    document.querySelectorAll('.color-option').forEach((btn, i) => {
        btn.classList.toggle('active', i === 0);
    });

    modal.style.display = 'flex';
    nameInput.focus();
}

/**
 * Close create collection modal
 */
function closeCreateCollectionModal() {
    document.getElementById('create-collection-modal').style.display = 'none';
}

/**
 * Get selected color from color picker
 */
function getSelectedColor() {
    const activeColor = document.querySelector('.color-option.active');
    return activeColor ? activeColor.dataset.color : '#6366f1';
}

// =============================================================================
// EVENT LISTENERS
// =============================================================================

function initEventListeners() {
    elements.loginForm.addEventListener('submit', handleLogin);
    elements.logoutBtn.addEventListener('click', handleLogout);

    elements.navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            navigateToSection(item.dataset.section);
        });
    });

    if (elements.catalogueSearch) {
        elements.catalogueSearch.addEventListener('input', renderCatalogueTree);
    }
    if (elements.expandAllBtn) {
        elements.expandAllBtn.addEventListener('click', () => toggleAllNodes(true));
    }
    if (elements.collapseAllBtn) {
        elements.collapseAllBtn.addEventListener('click', () => toggleAllNodes(false));
    }

    elements.sendBtn.addEventListener('click', handleSendMessage);
    elements.chatInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleSendMessage();
    });

    elements.aiTemp.addEventListener('input', updateTempDisplay);

    // Tokens slider
    if (elements.aiTokens) {
        elements.aiTokens.addEventListener('input', () => {
            elements.tokensValue.textContent = elements.aiTokens.value;
        });
    }

    // Clear chat button
    if (elements.clearChatBtn) {
        elements.clearChatBtn.addEventListener('click', clearChat);
    }

    // Model change listener - show/hide model-specific options
    if (elements.aiModel) {
        elements.aiModel.addEventListener('change', updateModelOptions);
        // Initialize on page load
        updateModelOptions();
    }

    document.querySelectorAll('.toggle-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        });
    });

    // Gallery filters and search
    const gallerySearch = document.getElementById('gallery-search');
    const galleryTypeFilter = document.getElementById('gallery-type-filter');
    const gallerySourceFilter = document.getElementById('gallery-source-filter');
    const gallerySort = document.getElementById('gallery-sort');

    if (gallerySearch) gallerySearch.addEventListener('input', renderGalleryGrid);
    if (galleryTypeFilter) galleryTypeFilter.addEventListener('change', renderGalleryGrid);
    if (gallerySourceFilter) gallerySourceFilter.addEventListener('change', renderGalleryGrid);
    if (gallerySort) gallerySort.addEventListener('change', renderGalleryGrid);

    // Upload button - trigger file input
    const uploadBtn = document.getElementById('upload-media-btn');
    const fileInput = document.getElementById('gallery-file-input');

    if (uploadBtn && fileInput) {
        uploadBtn.addEventListener('click', () => fileInput.click());

        fileInput.addEventListener('change', async (e) => {
            const files = e.target.files;
            if (!files || files.length === 0) return;

            for (const file of files) {
                await uploadFileToGallery(file);
            }
            fileInput.value = ''; // Reset for next upload
        });
    }

    // Close asset preview modal
    const closeModalBtn = document.getElementById('close-asset-modal');
    const modalOverlay = document.querySelector('#asset-preview-modal .modal-overlay');
    const closeModal = () => {
        document.getElementById('asset-preview-modal').style.display = 'none';
    };
    if (closeModalBtn) closeModalBtn.addEventListener('click', closeModal);
    if (modalOverlay) modalOverlay.addEventListener('click', closeModal);

    // ===========================================
    // COLLECTION EVENT LISTENERS
    // ===========================================

    // Create collection button
    const createCollectionBtn = document.getElementById('create-collection-btn');
    if (createCollectionBtn) {
        createCollectionBtn.addEventListener('click', openCreateCollectionModal);
    }

    // Collection form submission
    const collectionForm = document.getElementById('collection-form');
    if (collectionForm) {
        collectionForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const name = document.getElementById('collection-name').value;
            const color = getSelectedColor();
            await createCollection(name, color);
            closeCreateCollectionModal();
        });
    }

    // Close collection modal
    const closeCollectionModalBtn = document.getElementById('close-collection-modal');
    const cancelCollectionBtn = document.getElementById('cancel-collection-btn');
    const collectionModalOverlay = document.querySelector('#create-collection-modal .modal-overlay');

    if (closeCollectionModalBtn) closeCollectionModalBtn.addEventListener('click', closeCreateCollectionModal);
    if (cancelCollectionBtn) cancelCollectionBtn.addEventListener('click', closeCreateCollectionModal);
    if (collectionModalOverlay) collectionModalOverlay.addEventListener('click', closeCreateCollectionModal);

    // Color picker
    const colorPicker = document.getElementById('collection-color-picker');
    if (colorPicker) {
        colorPicker.addEventListener('click', (e) => {
            if (e.target.classList.contains('color-option')) {
                colorPicker.querySelectorAll('.color-option').forEach(btn => btn.classList.remove('active'));
                e.target.classList.add('active');
            }
        });
    }

    // Add to collection dropdown
    const addToCollectionSelect = document.getElementById('add-to-collection-select');
    if (addToCollectionSelect) {
        addToCollectionSelect.addEventListener('change', async (e) => {
            const collectionId = e.target.value;
            const modal = document.getElementById('asset-preview-modal');
            const assetId = modal?.dataset?.assetId;

            if (collectionId && assetId) {
                await addAssetToCollection(assetId, collectionId);
                // Refresh the modal UI
                const asset = galleryAssets.find(a => a.id === assetId);
                const updatedIds = [...(asset?.collectionIds || []), collectionId];
                renderAssetCollectionTags(assetId, updatedIds);
                populateAddToCollectionDropdown(assetId);
            }
            e.target.value = ''; // Reset dropdown
        });
    }
}

/**
 * Clear chat history and messages
 */
function clearChat() {
    AppState.chatHistory = [];
    AppState.chatSessionId = null;
    elements.chatMessages.innerHTML = `
        <div class="chat-message system">
            <p>Chat cleared. Start a new conversation!</p>
        </div>
    `;
}

// =============================================================================
// INITIALIZATION
// =============================================================================

function init() {
    console.log('🚀 CANVAS: Initializing WeAuto HMLR Playground (bronze-heron DB)...');
    initEventListeners();
    initAuth();
}

// Start the application when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}

// Global functions for inline handlers
window.editUser = function (userId) {
    alert(`Edit user: ${userId}\n\nUser management UI coming soon!`);
};

/**
 * Download base64 encoded data (images, audio)
 * @param {string} base64Data - Base64 encoded data (without data URL prefix)
 * @param {string} filename - Desired filename for download
 * @param {string} mimeType - MIME type (e.g., 'image/png', 'audio/mp3')
 */
window.downloadBase64 = function (base64Data, filename, mimeType) {
    try {
        // Convert base64 to blob
        const byteCharacters = atob(base64Data);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
            byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], { type: mimeType });

        // Create download link
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);

        console.log(`📥 Downloaded: ${filename}`);
    } catch (error) {
        console.error('Download failed:', error);
        alert('Download failed. Please try again.');
    }
};

/**
 * Download content from URL (videos)
 * @param {string} url - URL to download from
 * @param {string} filename - Desired filename for download
 */
window.downloadUrl = async function (url, filename) {
    try {
        // Show loading state
        const btn = event?.target;
        if (btn) {
            btn.textContent = '⏳ Downloading...';
            btn.disabled = true;
        }

        // Fetch the video
        const response = await fetch(url);
        const blob = await response.blob();

        // Create download link
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(blobUrl);

        // Reset button
        if (btn) {
            btn.textContent = '📥 Download';
            btn.disabled = false;
        }

        console.log(`📥 Downloaded: ${filename}`);
    } catch (error) {
        console.error('Download failed:', error);
        alert('Download failed. Please try again.');

        // Reset button on error
        if (event?.target) {
            event.target.textContent = '📥 Download';
            event.target.disabled = false;
        }
    }
};

// =============================================================================
// CHAT HISTORY MANAGEMENT
// =============================================================================

/**
 * Check URL parameters for shared chat session
 */
async function checkUrlParams() {
    const urlParams = new URLSearchParams(window.location.search);
    const sessionId = urlParams.get('session');
    const ownerId = urlParams.get('user');

    if (sessionId && ownerId) {
        console.log(`🔗 Detected shared session: ${sessionId} from ${ownerId}`);
        // Switch to playground section
        navigateToSection('playground');
        // Load the shared session
        loadSharedSession(sessionId, ownerId);
    }
}

/**
 * Load a shared session (Read-only / Forkable)
 */
async function loadSharedSession(sessionId, ownerId) {
    try {
        showLoading();

        // Load session metadata
        const sessionRef = doc(db, 'chat_logs', ownerId, 'sessions', sessionId);
        const sessionSnap = await getDoc(sessionRef);

        if (!sessionSnap.exists()) {
            Toast.show('Shared chat not found or access denied', 'error');
            hideLoading();
            return;
        }

        const sessionData = sessionSnap.data();
        if (!sessionData.isShared && ownerId !== AppState.user.uid) {
            Toast.show('This chat is not shared publicly', 'error');
            hideLoading();
            return;
        }

        // Load messages
        const messages = sessionData.messages || [];

        // Update State
        AppState.chatHistory = messages;
        // Don't set chatSessionId so we don't overwrite the active session unless we fork

        // Render
        elements.chatMessages.innerHTML = '';

        // Add system welcome for shared chat
        const welcome = document.createElement('div');
        welcome.className = 'chat-message system';
        welcome.innerHTML = `
            <p><strong>Viewing Shared Chat: ${sessionData.customName || 'Untitled Chat'}</strong></p>
            <p>Type a message below to fork this conversation and start your own version.</p>
        `;
        elements.chatMessages.appendChild(welcome);

        messages.forEach(msg => {
            addChatMessage(msg.content, msg.role === 'user' ? 'user' : 'assistant');
        });

        Toast.show('Shared chat loaded', 'success');

        // Note: New messages will auto-generate a new session ID and "fork" the context

    } catch (error) {
        console.error('Error loading shared session:', error);
        Toast.show('Failed to load shared session', 'error');
    } finally {
        hideLoading();
    }
}

/**
 * Load chat sessions for the current user (Real-time)
 */
function loadChatSessions() {
    if (!AppState.user) return;

    const sessionsRef = collection(db, 'chat_logs', AppState.user.uid, 'sessions');
    const q = query(sessionsRef, orderBy('updatedAt', 'desc'));

    onSnapshot(q, (snapshot) => {
        AppState.chatSessions = [];
        snapshot.forEach((doc) => {
            AppState.chatSessions.push({ id: doc.id, ...doc.data() });
        });
        renderChatHistory();
    }, (error) => {
        console.error("Error loading chat sessions:", error);
    });
}

/**
 * Render the chat history sidebar list
 */
function renderChatHistory() {
    const list = document.getElementById('chat-history-list');
    if (!list) return;

    if (AppState.chatSessions.length === 0) {
        list.innerHTML = '<div class="loading-cell">No past chats</div>';
        return;
    }

    list.innerHTML = AppState.chatSessions.map(session => {
        // Format timestamp
        let dateStr = '';
        if (session.updatedAt) {
            const date = session.updatedAt.toDate ? session.updatedAt.toDate() : new Date(session.updatedAt);
            // If today, show time, else show date
            if (date.toDateString() === new Date().toDateString()) {
                dateStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            } else {
                dateStr = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
            }
        }

        // Determine title
        const title = session.customName || (session.messages && session.messages.length > 0 ? session.messages[0].content : 'Untitled Chat');
        const isActive = session.id === AppState.chatSessionId ? 'active' : '';

        // Escape title for HTML attribute
        const safeTitle = title.replace(/"/g, '&quot;');
        const safeId = session.id;

        return `
            <div class="history-item ${isActive}" onclick="loadSession('${safeId}')">
                <div class="history-item-top">
                    <span class="history-item-title">${safeTitle}</span>
                    <span class="history-item-date">${dateStr}</span>
                </div>
                <div class="history-actions" onclick="event.stopPropagation()">
                    <button class="action-btn" title="Rename" onclick="renameSession('${safeId}', '${title.replace(/'/g, "\\'")}')">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
                    </button>
                    <button class="action-btn share" title="Share" onclick="shareSession('${safeId}')">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>
                    </button>
                    <button class="action-btn branch" title="Fork/Branch" onclick="forkSession('${safeId}')">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="6" y1="3" x2="6" y2="15"></line><circle cx="18" cy="6" r="3"></circle><circle cx="6" cy="18" r="3"></circle><path d="M18 9a9 9 0 0 1-9 9"></path></svg>
                    </button>
                    <button class="action-btn delete" title="Delete" onclick="deleteSession('${safeId}')">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

/**
 * Start a new chat session
 * @param {Array} contextMessages - Optional messages to start with (Forking)
 */
window.createNewSession = function (contextMessages = []) {
    // Reset state
    AppState.chatSessionId = null; // Will generate new ID on first message
    AppState.chatHistory = [...contextMessages];
    AppState.isGenerating = false;

    // Clear UI
    elements.chatMessages.innerHTML = '';

    // Add welcome message
    const welcome = document.createElement('div');
    welcome.className = 'chat-message system';

    if (contextMessages.length > 0) {
        welcome.innerHTML = `<p><strong>Chat Forked!</strong> Starting new session with ${contextMessages.length} inherited messages.</p>`;
    } else {
        welcome.innerHTML = `
            <p>Welcome to the WeAuto HMLR Playground! This is where you can test AI personas and configurations.</p>
            <p>The HMLR system enables persistent memory across sessions, maintaining context about customer preferences and past interactions.</p>
        `;
    }
    elements.chatMessages.appendChild(welcome);

    // If context provided, render those messages
    if (contextMessages.length > 0) {
        contextMessages.forEach(msg => {
            addChatMessage(msg.content, msg.role === 'user' ? 'user' : 'assistant');
        });
        Toast.show('Branched to new session', 'success');
    }

    // Update Sidebar highlight (none active)
    const items = document.querySelectorAll('.history-item');
    items.forEach(el => el.classList.remove('active'));
}

/**
 * Load a specific session
 */
window.loadSession = async function (sessionId) {
    // Update active state in sidebar immediately
    AppState.chatSessionId = sessionId;
    renderChatHistory(); // Re-render to highlight active

    try {
        const sessionRef = doc(db, 'chat_logs', AppState.user.uid, 'sessions', sessionId);
        const sessionSnap = await getDoc(sessionRef);

        if (sessionSnap.exists()) {
            const data = sessionSnap.data();
            AppState.chatHistory = data.messages || [];

            // Render
            elements.chatMessages.innerHTML = '';
            // Add date header
            const dateHeader = document.createElement('div');
            dateHeader.className = 'chat-message system';
            const date = data.createdAt ? new Date(data.createdAt.seconds * 1000).toLocaleString() : 'Past Session';
            dateHeader.innerHTML = `<p>Loaded session from ${date}</p>`;
            elements.chatMessages.appendChild(dateHeader);

            // Render messages
            for (const msg of AppState.chatHistory) {
                if (msg.metadata && msg.metadata.assetId) {
                    await renderMessageWithMedia(msg);
                } else {
                    addChatMessage(msg.content, msg.role === 'user' ? 'user' : 'assistant');
                }
            }

            // Scroll to bottom
            elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
        }
    } catch (error) {
        console.error('Error loading session:', error);
        Toast.show('Failed to load session', 'error');
    }
}

/**
 * Render a message that contains media metadata
 */
async function renderMessageWithMedia(msg) {
    const { assetId, type } = msg.metadata;
    // Create placeholder
    const placeholder = addChatMessage(`Loading ${type}...`, `assistant-${type}`, true);

    try {
        const assetRef = doc(db, 'media', AppState.user.uid, 'assets', assetId);
        const assetSnap = await getDoc(assetRef);

        if (assetSnap.exists()) {
            const asset = assetSnap.data();
            placeholder.remove(); // Remove loading placeholder

            if (type === 'image') {
                // Use URL from Storage (preferred) or fallback to base64
                const src = asset.url || (asset.base64Data ? `data:image/png;base64,${asset.base64Data}` : '');

                const imgHtml = `
                    <div class="media-container" data-media-id="${assetId}" data-asset-id="${assetId}">
                        <img src="${src}" alt="${asset.prompt}" class="generated-image">
                        <div class="media-overlay">
                            ${asset.url ?
                        `<button class="download-btn" onclick="downloadUrl('${asset.url}', 'imagen-${assetId}.png')">📥 Download</button>` :
                        asset.base64Data ?
                            `<button class="download-btn" onclick="downloadBase64('${asset.base64Data}', 'imagen-${assetId}.png', 'image/png')">📥 Download</button>` :
                            ''
                    }
                            <button class="gallery-btn" onclick="navigateToSection('gallery'); setTimeout(() => openAssetPreview('${assetId}'), 500);">🖼️ View in Gallery</button>
                        </div>
                    </div>
                `;
                addChatMessage(imgHtml, 'assistant-image');
            } else if (type === 'video') {
                const videoHtml = `
                    <div class="media-container" data-media-id="${assetId}" data-asset-id="${assetId}">
                        <video controls class="generated-video" preload="metadata">
                            <source src="${asset.url}" type="video/mp4">
                            Your browser does not support the video tag.
                        </video>
                        <div class="media-overlay">
                            <button class="download-btn" onclick="downloadUrl('${asset.url}', 'veo-${assetId}.mp4')">
                                📥 Download
                            </button>
                            <button class="gallery-btn" onclick="navigateToSection('gallery'); setTimeout(() => openAssetPreview('${assetId}'), 500);">🖼️ View in Gallery</button>
                        </div>
                    </div>
                `;
                addChatMessage(videoHtml, 'assistant-video');
            }
        } else {
            // Asset not found
            placeholder.textContent = `[Media not found: ${assetId}]`;
        }
    } catch (e) {
        console.error("Error fetching media for history:", e);
        placeholder.textContent = `[Error loading media]`;
    }
}

/**
 * Rename a session
 */
window.renameSession = async function (sessionId, currentName) {
    const newName = prompt('Enter new name for this chat:', currentName);
    if (newName && newName.trim() !== '' && newName !== currentName) {
        try {
            const sessionRef = doc(db, 'chat_logs', AppState.user.uid, 'sessions', sessionId);
            await updateDoc(sessionRef, {
                customName: newName.trim(),
                updatedAt: serverTimestamp()
            });
            Toast.show('Chat renamed', 'success');
        } catch (error) {
            console.error('Error renaming:', error);
            Toast.show('Failed to rename', 'error');
        }
    }
}

/**
 * Delete a session
 */
window.deleteSession = async function (sessionId) {
    if (confirm('Are you sure you want to delete this chat?')) {
        try {
            const sessionRef = doc(db, 'chat_logs', AppState.user.uid, 'sessions', sessionId);
            await deleteDoc(sessionRef);

            if (AppState.chatSessionId === sessionId) {
                createNewSession();
            }
            Toast.show('Chat deleted', 'success');
        } catch (error) {
            console.error('Error deleting:', error);
            Toast.show('Failed to delete', 'error');
        }
    }
}

/**
 * Share a session
 */
window.shareSession = async function (sessionId) {
    try {
        // Enable sharing
        const sessionRef = doc(db, 'chat_logs', AppState.user.uid, 'sessions', sessionId);
        await updateDoc(sessionRef, {
            isShared: true
        });

        // Generate link
        const url = new URL(window.location.href);
        url.searchParams.set('session', sessionId);
        url.searchParams.set('user', AppState.user.uid);

        await navigator.clipboard.writeText(url.toString());
        Toast.show('Link copied to clipboard! Chat is now public.', 'success');

    } catch (error) {
        console.error('Error sharing:', error);
        Toast.show('Failed to share chat', 'error');
    }
}

/**
 * Fork/Branch a session
 */
window.forkSession = async function (sessionId) {
    try {
        const session = AppState.chatSessions.find(s => s.id === sessionId);
        if (session && session.messages) {
            createNewSession(session.messages);
        } else {
            // Fetch if not in memory (unlikely given list is loaded)
            const sessionRef = doc(db, 'chat_logs', AppState.user.uid, 'sessions', sessionId);
            const snap = await getDoc(sessionRef);
            if (snap.exists()) {
                createNewSession(snap.data().messages || []);
            }
        }
    } catch (error) {
        console.error('Error forking:', error);
        Toast.show('Failed to fork chat', 'error');
    }
}

// Toast Notification Helper
const Toast = {
    show: (message, type = 'info') => {
        const existing = document.querySelector('.toast');
        if (existing) existing.remove();

        const toast = document.createElement('div');
        toast.className = `toast ${type}`;

        const icon = type === 'success' ? '✅' : type === 'error' ? '❌' : 'ℹ️';
        toast.innerHTML = `<span>${icon}</span><span>${message}</span>`;

        document.body.appendChild(toast);

        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateY(100%)';
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    }
};

window.Toast = Toast;
