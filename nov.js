const SUPABASE_URL  = "https://bhljhguyqxniomayusix.supabase.co";
const SUPABASE_KEY  = "sb_publishable_VyzxAW9eeBcDR5YDO6FDUA_0t5PoJ6K";
const ADMIN_HASH    = "46cde98529630458a95bb5974210c1b1a0a76debaf8f4024301dd84782024db2"

// ================= ÉTAT GLOBAL =================
let supabaseClient = null;
let appData  = { levels: [], filieres: [], matieres: [], contents: [] };
let currentView      = "list";
let favoritesMode    = false;
let sessionInterval  = null;
let sessionRemaining = 30 * 60;
let pendingAction    = null;
let editTarget       = null;
let currentShare     = null;
let watermarkText    = "NOVA © " + new Date().getFullYear();

// ================= INIT SUPABASE =================
function initSupabase() {
    try {
        if (window.supabase && window.supabase.createClient) {
            supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
            console.log("✓ Supabase initialisé");
        } else {
            console.error("✗ SDK Supabase non disponible");
        }
    } catch (e) {
        console.error("✗ Erreur init Supabase:", e);
    }
}

// ================= HORLOGE =================
function startClock() {
    function tick() {
        const now  = new Date();
        const hh   = String(now.getHours()).padStart(2, "0");
        const mm   = String(now.getMinutes()).padStart(2, "0");
        const ss   = String(now.getSeconds()).padStart(2, "0");
        const jours = ["Dimanche","Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi"];
        const mois  = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];
        const dateStr = `${jours[now.getDay()]} ${now.getDate()} ${mois[now.getMonth()]} ${now.getFullYear()}`;
        const timeEl = document.getElementById("clockTime");
        const dateEl = document.getElementById("clockDate");
        if (timeEl) timeEl.textContent = `${hh}:${mm}:${ss}`;
        if (dateEl) dateEl.textContent = dateStr;
    }
    tick();
    setInterval(tick, 1000);
}

// ================= THÈME =================
function initTheme() {
    const saved = localStorage.getItem("nova_theme") || "light";
    document.documentElement.setAttribute("data-theme", saved);
    updateThemeIcon(saved);
    const btn = document.getElementById("themeToggle");
    if (btn) {
        btn.addEventListener("click", () => {
            const current = document.documentElement.getAttribute("data-theme");
            const next    = current === "dark" ? "light" : "dark";
            document.documentElement.setAttribute("data-theme", next);
            localStorage.setItem("nova_theme", next);
            updateThemeIcon(next);
        });
    }
}

function updateThemeIcon(theme) {
    const icon = document.querySelector("#themeToggle .theme-icon");
    if (icon) icon.textContent = theme === "dark" ? "☀️" : "🌙";
}

// ================= ADMIN — LOGIN =================
function sha256(str) {
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(str))
        .then(buf => Array.from(new Uint8Array(buf))
            .map(b => b.toString(16).padStart(2, "0")).join(""));
}

function openLoginModal() {
    const modal = document.getElementById("loginModal");
    if (modal) {
        modal.classList.remove("hidden");
        const input = document.getElementById("adminPassword");
        if (input) { input.value = ""; input.focus(); }
        const err = document.getElementById("loginError");
        if (err) err.classList.add("hidden");
    }
}

function closeLoginModal() {
    const modal = document.getElementById("loginModal");
    if (modal) modal.classList.add("hidden");
}

function handlePasswordEnter(e) {
    if (e.key === "Enter") attemptLogin();
}

async function attemptLogin() {
    const input = document.getElementById("adminPassword");
    const errEl = document.getElementById("loginError");
    if (!input || !input.value.trim()) {
        showToast("Mot de passe requis", "error");
        return;
    }
    const hash = await sha256(input.value.trim());
    if (hash === ADMIN_HASH) {
        closeLoginModal();
        showAdminPanel();
        startSession();
        showToast("Connexion réussie ✓", "success");
    } else {
        if (errEl) {
            errEl.textContent = "Mot de passe incorrect";
            errEl.classList.remove("hidden");
        }
        showToast("Mot de passe incorrect", "error");
    }
}

function showAdminPanel() {
    const admin   = document.getElementById("adminPanel");
    const student = document.getElementById("studentPanel");
    if (admin)   admin.classList.remove("hidden");
    if (student) student.classList.add("hidden");
    renderAll();
}

function hideAdminPanel() {
    const admin   = document.getElementById("adminPanel");
    const student = document.getElementById("studentPanel");
    if (admin)   admin.classList.add("hidden");
    if (student) student.classList.remove("hidden");
    if (sessionInterval) { clearInterval(sessionInterval); sessionInterval = null; }
}

// ================= SESSION TIMER =================
function startSession() {
    sessionRemaining = 30 * 60;
    if (sessionInterval) clearInterval(sessionInterval);
    sessionInterval = setInterval(() => {
        sessionRemaining--;
        const m = Math.floor(sessionRemaining / 60);
        const s = sessionRemaining % 60;
        const el = document.getElementById("sessionTimer");
        if (el) el.textContent = `${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`;
        if (sessionRemaining <= 0) {
            clearInterval(sessionInterval);
            showToast("Session expirée, déconnexion automatique", "error");
            hideAdminPanel();
        }
    }, 1000);
}

// ================= SUPABASE — SAVE =================
async function saveToSupabase() {
    if (!supabaseClient) return;
    try {
        const { error } = await supabaseClient
            .from("nova_data")
            .upsert({ id: "main", data: appData, updated_at: new Date().toISOString() });
        if (error) throw error;
        updateStats();
        showToast("Sauvegardé ✓", "success");
    } catch (err) {
        console.error("✗ Sauvegarde:", err.message);
        showToast("Erreur de sauvegarde", "error");
    }
}

// ================= SUPABASE — LOAD =================
async function loadFromSupabase() {
    if (!supabaseClient) return;
    try {
        showSkeleton(true);
        const { data, error } = await supabaseClient
            .from("nova_data")
            .select("*")
            .eq("id", "main")
            .single();
        if (error && error.code !== "PGRST116") throw error;
        if (data && data.data) appData = data.data;
        renderAll();
        updateStats();
    } catch (err) {
        console.error("✗ Chargement:", err.message);
        showToast("Erreur de chargement", "error");
    } finally {
        showSkeleton(false);
    }
}

function showSkeleton(visible) {
    const el = document.getElementById("skeletonLoader");
    if (el) el.classList.toggle("hidden", !visible);
}

// ================= UPLOAD FICHIER =================
async function uploadFileToSupabase(file) {
    if (!supabaseClient) { 
        console.error("✗ Supabase client non disponible");
        showToast("Supabase non connecté", "error"); 
        return null; 
    }
    try {
        console.log("📤 Début upload:", file.name, "Taille:", file.size);
        const fileName = `${Date.now()}_${file.name.replace(/\s+/g, "_")}`;
        console.log("📝 Nom fichier généré:", fileName);
        
        const { data, error } = await supabaseClient.storage.from("nova-files").upload(fileName, file);
        console.log("Upload response - Data:", data, "Error:", error);
        
        if (error) {
            console.error("✗ Erreur upload Supabase:", error);
            throw error;
        }
        
        console.log("✓ Fichier uploadé, récupération URL...");
        const { data: urlData } = supabaseClient.storage.from("nova-files").getPublicUrl(fileName);
        console.log("✓ URL obtenue:", urlData?.publicUrl);
        
        return urlData?.publicUrl;
    } catch (err) {
        console.error("✗ Upload complet:", err);
        showToast("Erreur upload fichier: " + (err.message || err), "error");
        return null;
    }
}

// ================= GESTION NIVEAUX =================
function addLevel() {
    const input = document.getElementById("newLevel");
    const name  = input ? input.value.trim() : "";
    if (!name) return showToast("Nom du niveau requis", "error");
    if (appData.levels.find(l => l.name.toLowerCase() === name.toLowerCase()))
        return showToast("Ce niveau existe déjà", "error");
    appData.levels.push({ id: Date.now(), name });
    if (input) input.value = "";
    saveToSupabase();
    renderAll();
}

function deleteLevel(id) {
    confirmAction(
        "Supprimer ce niveau supprimera aussi ses filières, matières et épreuves. Confirmer ?",
        () => {
            const fIds = appData.filieres.filter(f => f.levelId === id).map(f => f.id);
            const mIds = appData.matieres.filter(m => fIds.includes(m.filiereId)).map(m => m.id);
            appData.contents  = appData.contents.filter(c => !mIds.includes(c.matiereId));
            appData.matieres  = appData.matieres.filter(m => !fIds.includes(m.filiereId));
            appData.filieres  = appData.filieres.filter(f => f.levelId !== id);
            appData.levels    = appData.levels.filter(l => l.id !== id);
            saveToSupabase();
            renderAll();
        }
    );
}

function startEditLevel(id) {
    const level = appData.levels.find(l => l.id === id);
    if (!level) return;
    openEditModal(level.name, newName => {
        level.name = newName;
        saveToSupabase();
        renderAll();
    });
}

// ================= GESTION FILIÈRES =================
function addFiliere() {
    const levelSel = document.getElementById("levelSelect");
    const input    = document.getElementById("newFiliere");
    const levelId  = levelSel ? parseInt(levelSel.value) : 0;
    const name     = input ? input.value.trim() : "";
    if (!levelId) return showToast("Sélectionner un niveau", "error");
    if (!name)    return showToast("Nom de la filière requis", "error");
    appData.filieres.push({ id: Date.now(), name, levelId });
    if (input) input.value = "";
    saveToSupabase();
    renderAll();
}

function deleteFiliere(id) {
    confirmAction(
        "Supprimer cette filière supprimera aussi ses matières et épreuves. Confirmer ?",
        () => {
            const mIds = appData.matieres.filter(m => m.filiereId === id).map(m => m.id);
            appData.contents  = appData.contents.filter(c => !mIds.includes(c.matiereId));
            appData.matieres  = appData.matieres.filter(m => m.filiereId !== id);
            appData.filieres  = appData.filieres.filter(f => f.id !== id);
            saveToSupabase();
            renderAll();
        }
    );
}

function startEditFiliere(id) {
    const filiere = appData.filieres.find(f => f.id === id);
    if (!filiere) return;
    openEditModal(filiere.name, newName => {
        filiere.name = newName;
        saveToSupabase();
        renderAll();
    });
}

// ================= GESTION MATIÈRES =================
function addMatiere() {
    const filiereSel = document.getElementById("filiereSelect");
    const input      = document.getElementById("newMatiere");
    const filiereId  = filiereSel ? parseInt(filiereSel.value) : 0;
    const name       = input ? input.value.trim() : "";
    if (!filiereId) return showToast("Sélectionner une filière", "error");
    if (!name)      return showToast("Nom de la matière requis", "error");
    appData.matieres.push({ id: Date.now(), name, filiereId });
    if (input) input.value = "";
    saveToSupabase();
    renderAll();
}

function deleteMatiere(id) {
    confirmAction(
        "Supprimer cette matière supprimera aussi ses épreuves. Confirmer ?",
        () => {
            appData.contents = appData.contents.filter(c => c.matiereId !== id);
            appData.matieres = appData.matieres.filter(m => m.id !== id);
            saveToSupabase();
            renderAll();
        }
    );
}

function startEditMatiere(id) {
    const matiere = appData.matieres.find(m => m.id === id);
    if (!matiere) return;
    openEditModal(matiere.name, newName => {
        matiere.name = newName;
        saveToSupabase();
        renderAll();
    });
}

// ================= GESTION ÉPREUVES =================
function handleFileSelect(event) {
    const file    = event.target.files[0];
    const display = document.getElementById("selectedFileName");
    if (file && display) {
        display.textContent = `📄 ${file.name}`;
        display.classList.remove("hidden");
        // Auto-remplissage du titre depuis le nom du fichier
        const titleInput = document.getElementById("contentTitle");
        if (titleInput && !titleInput.value) {
            titleInput.value = file.name.replace(/\.pdf$/i, "").replace(/_/g, " ");
        }
    }
}

async function addContent() {
    const matiereEl  = document.getElementById("matiereSelect");
    const titleEl    = document.getElementById("contentTitle");
    const descEl     = document.getElementById("contentDescription");
    const sectionEl  = document.getElementById("sectionType");
    const customEl   = document.getElementById("customSectionName");
    const badgeEl    = document.getElementById("badgeType");
    const fileInput  = document.getElementById("fileInput");
    const linkedEl   = document.getElementById("linkedContent");
    const matiereId  = matiereEl  ? parseInt(matiereEl.value)  : 0;
    const title      = titleEl    ? titleEl.value.trim()        : "";
    const desc       = descEl     ? descEl.value.trim()         : "";
    const section    = sectionEl  ? sectionEl.value             : "cours";
    const badge      = badgeEl    ? badgeEl.value               : "";
    const linkedId   = linkedEl   ? parseInt(linkedEl.value)    : 0;
    const customName = (section === "custom" && customEl) ? customEl.value.trim() : "";
    
    if (!matiereId) return showToast("Sélectionner une matière", "error");
    if (!title)     return showToast("Titre requis", "error");
    if (!fileInput || !fileInput.files[0]) return showToast("Ajouter un fichier PDF", "error");
    if (section === "custom" && !customName) return showToast("Nom de section requis", "error");
    
    console.log("📋 Ajout contenu:", { title, matiereId, fileSize: fileInput.files[0].size });
    showToast("Upload en cours…", "info");
    
    const fileUrl = await uploadFileToSupabase(fileInput.files[0]);
    console.log("📋 Résultat upload:", fileUrl);
    
    if (!fileUrl) {
        console.error("❌ Upload échoué, arrêt");
        return;
    }
    
    console.log("💾 Sauvegarde dans appData...");
    appData.contents.push({
        id:        Date.now(),
        title,
        description: desc,
        section:   section === "custom" ? customName : section,
        badge,
        linkedId:  linkedId || null,
        matiereId,
        fileUrl,
        createdAt: new Date().toISOString()
    });
    
    // Reset formulaire
    if (titleEl)   titleEl.value   = "";
    if (descEl)    descEl.value    = "";
    if (badgeEl)   badgeEl.value   = "";
    if (fileInput) fileInput.value = "";
    const display = document.getElementById("selectedFileName");
    if (display)   display.classList.add("hidden");
    saveToSupabase();
    renderAll();
    showToast("Épreuve ajoutée ✓", "success");
}

function deleteContent(id) {
    confirmAction("Supprimer cette épreuve ?", () => {
        appData.contents = appData.contents.filter(c => c.id !== id);
        saveToSupabase();
        renderAll();
    });
}

// ================= SECTION TYPE TOGGLE =================
function onSectionTypeChange() {
    const sel     = document.getElementById("sectionType");
    const custom  = document.getElementById("customSectionName");
    const corrGrp = document.getElementById("correctionLinkGroup");
    const linked  = document.getElementById("linkedContent");
    if (sel && custom) {
        custom.classList.toggle("hidden", sel.value !== "custom");
    }
    if (sel && corrGrp && linked) {
        const isCorr = sel.value === "correction";
        corrGrp.classList.toggle("hidden", !isCorr);
        linked.classList.toggle("hidden", !isCorr);
    }
}

// ================= RENDER ADMIN =================
function renderAll() {
    renderLevels();
    renderFilieres();
    renderMatieres();
    renderAdminContents();
    renderStudentView();
    populateSelects();
    updateStats();
}

function renderLevels() {
    const container = document.getElementById("levelsList");
    if (!container) return;
    container.innerHTML = "";
    if (!appData.levels.length) {
        container.innerHTML = '<p class="empty-msg">Aucun niveau créé</p>';
        return;
    }
    appData.levels.forEach(l => {
        const fCount = appData.filieres.filter(f => f.levelId === l.id).length;
        const div = document.createElement("div");
        div.className = "item-card";
        div.innerHTML = `
            <div class="item-info">
                <span class="item-name">📊 ${escapeHtml(l.name)}</span>
                <span class="item-meta">${fCount} filière(s)</span>
            </div>
            <div class="item-actions">
                <button onclick="startEditLevel(${l.id})" class="icon-btn edit-btn" title="Modifier">✏️</button>
                <button onclick="deleteLevel(${l.id})" class="icon-btn delete-btn" title="Supprimer">🗑️</button>
            </div>`;
        container.appendChild(div);
    });
}

function renderFilieres() {
    const container = document.getElementById("filieresList");
    if (!container) return;
    container.innerHTML = "";
    if (!appData.filieres.length) {
        container.innerHTML = '<p class="empty-msg">Aucune filière créée</p>';
        return;
    }
    appData.filieres.forEach(f => {
        const level  = appData.levels.find(l => l.id === f.levelId);
        const mCount = appData.matieres.filter(m => m.filiereId === f.id).length;
        const div = document.createElement("div");
        div.className = "item-card";
        div.innerHTML = `
            <div class="item-info">
                <span class="item-name">🎓 ${escapeHtml(f.name)}</span>
                <span class="item-meta">${level ? level.name : "?"} • ${mCount} matière(s)</span>
            </div>
            <div class="item-actions">
                <button onclick="startEditFiliere(${f.id})" class="icon-btn edit-btn" title="Modifier">✏️</button>
                <button onclick="deleteFiliere(${f.id})" class="icon-btn delete-btn" title="Supprimer">🗑️</button>
            </div>`;
        container.appendChild(div);
    });
}

function renderMatieres() {
    const container = document.getElementById("matieresList");
    if (!container) return;
    container.innerHTML = "";
    if (!appData.matieres.length) {
        container.innerHTML = '<p class="empty-msg">Aucune matière créée</p>';
        return;
    }
    appData.matieres.forEach(m => {
        const filiere = appData.filieres.find(f => f.id === m.filiereId);
        const cCount  = appData.contents.filter(c => c.matiereId === m.id).length;
        const div = document.createElement("div");
        div.className = "item-card";
        div.innerHTML = `
            <div class="item-info">
                <span class="item-name">📚 ${escapeHtml(m.name)}</span>
                <span class="item-meta">${filiere ? filiere.name : "?"} • ${cCount} épreuve(s)</span>
            </div>
            <div class="item-actions">
                <button onclick="startEditMatiere(${m.id})" class="icon-btn edit-btn" title="Modifier">✏️</button>
                <button onclick="deleteMatiere(${m.id})" class="icon-btn delete-btn" title="Supprimer">🗑️</button>
            </div>`;
        container.appendChild(div);
    });
}

function renderAdminContents() {
    const container = document.getElementById("contentsList");
    if (!container) return;
    container.innerHTML = "";
    if (!appData.contents.length) {
        container.innerHTML = '<div class="empty-state"><div class="empty-state-icon">📭</div><p>Aucune épreuve ajoutée</p><p class="empty-state-hint">Commencez par ajouter du contenu via le formulaire ci-dessus</p></div>';
        return;
    }
    
    // Grouper par matière pour meilleure organisation
    const groupedByMatiere = {};
    [...appData.contents].reverse().forEach(c => {
        const matiere = appData.matieres.find(m => m.id === c.matiereId);
        const matiereKey = matiere ? matiere.name : "Sans matière";
        if (!groupedByMatiere[matiereKey]) {
            groupedByMatiere[matiereKey] = [];
        }
        groupedByMatiere[matiereKey].push(c);
    });
    
    Object.entries(groupedByMatiere).forEach(([matiereName, contents]) => {
        // En-tête du groupe
        const groupHeader = document.createElement("div");
        groupHeader.className = "content-group-header";
        groupHeader.innerHTML = `<div class="group-title-icon">📚</div><div class="group-title">${escapeHtml(matiereName)}</div><div class="group-count">${contents.length} épreuve(s)</div>`;
        container.appendChild(groupHeader);
        
        // Cartes du groupe
        const groupContainer = document.createElement("div");
        groupContainer.className = "content-group-items";
        
        contents.forEach(c => {
            const matiere = appData.matieres.find(m => m.id === c.matiereId);
            const filiere = matiere ? appData.filieres.find(f => f.id === matiere.filiereId) : null;
            const level = filiere ? appData.levels.find(l => l.id === filiere.levelId) : null;
            
            const sectionEmoji = {
                'cours': '📖',
                'td': '📋',
                'controle-continu': '✏️',
                'session-normale': '🎯',
                'correction': '✅',
                'ressource': '📚'
            }[c.section] || '📄';
            
            const div = document.createElement("div");
            div.className = "content-item-admin";
            div.innerHTML = `
                <div class="content-admin-header">
                    <div class="content-admin-icon">${sectionEmoji}</div>
                    <div class="content-admin-title-block">
                        <div class="content-admin-title">${escapeHtml(c.title)}</div>
                        <div class="content-admin-breadcrumb">
                            ${level ? `<span>${escapeHtml(level.name)}</span> <span>›</span>` : ''}
                            ${filiere ? `<span>${escapeHtml(filiere.name)}</span> <span>›</span>` : ''}
                            <span>${sectionLabel(c.section)}</span>
                        </div>
                    </div>
                    ${c.badge ? `<span class="content-admin-badge badge-${c.badge}">${badgeLabel(c.badge)}</span>` : ''}
                </div>
                ${c.description ? `<div class="content-admin-description">${escapeHtml(c.description)}</div>` : ''}
                <div class="content-admin-actions">
                    <a href="${c.fileUrl}" target="_blank" class="admin-action-btn preview-btn" title="Prévisualiser">
                        <span>👁️</span> Voir
                    </a>
                    <button onclick="deleteContent(${c.id})" class="admin-action-btn delete-btn" title="Supprimer">
                        <span>🗑️</span> Supprimer
                    </button>
                </div>
            `;
            groupContainer.appendChild(div);
        });
        
        container.appendChild(groupContainer);
    });
}


// ================= POPULATE SELECTS =================
function populateSelects() {
    // Level select
    const levelSel = document.getElementById("levelSelect");
    if (levelSel) {
        const val = levelSel.value;
        levelSel.innerHTML = '<option value="">Sélectionner un niveau</option>';
        appData.levels.forEach(l => {
            levelSel.innerHTML += `<option value="${l.id}">${escapeHtml(l.name)}</option>`;
        });
        if (val) levelSel.value = val;
    }
    // Filiere select
    const filiereSel = document.getElementById("filiereSelect");
    if (filiereSel) {
        const val = filiereSel.value;
        filiereSel.innerHTML = '<option value="">Sélectionner une filière</option>';
        appData.filieres.forEach(f => {
            const level = appData.levels.find(l => l.id === f.levelId);
            filiereSel.innerHTML += `<option value="${f.id}">[${level ? level.name : "?"}] ${escapeHtml(f.name)}</option>`;
        });
        if (val) filiereSel.value = val;
    }
    // Matiere select
    const matiereSel = document.getElementById("matiereSelect");
    if (matiereSel) {
        const val = matiereSel.value;
        matiereSel.innerHTML = '<option value="">Sélectionner une matière</option>';
        appData.matieres.forEach(m => {
            const filiere = appData.filieres.find(f => f.id === m.filiereId);
            matiereSel.innerHTML += `<option value="${m.id}">[${filiere ? filiere.name : "?"}] ${escapeHtml(m.name)}</option>`;
        });
        if (val) matiereSel.value = val;
        // Remplir aussi le select des corrections liées
        const linkedSel = document.getElementById("linkedContent");
        if (linkedSel) {
            linkedSel.innerHTML = '<option value="">Lier à une épreuve (optionnel)</option>';
            appData.contents.forEach(c => {
                linkedSel.innerHTML += `<option value="${c.id}">${escapeHtml(c.title)}</option>`;
            });
        }
    }
    // Mettre à jour les suggestions de recherche
    updateSearchSuggestions();
}

// ================= VUE ÉTUDIANT =================
function renderStudentView() {
    const container = document.getElementById("studentContent");
    const navEl     = document.getElementById("navDropdowns");
    if (!container) return;
    
    if (!appData.levels.length) {
        container.innerHTML = `
            <div class="no-content-premium">
                <div class="no-content-icon-large">📚</div>
                <h3>Aucune épreuve disponible</h3>
                <p>Les administrateurs ajouteront bientôt du contenu</p>
                <div class="loading-dots">
                    <span></span><span></span><span></span>
                </div>
            </div>`;
        if (navEl) navEl.innerHTML = "";
        return;
    }
    
    // Navigation dropdowns par niveau
    if (navEl) {
        navEl.innerHTML = "";
        appData.levels.forEach(level => {
            const filieres = appData.filieres.filter(f => f.levelId === level.id);
            if (!filieres.length) return;
            const dropdown = document.createElement("div");
            dropdown.className = "nav-dropdown premium";
            let filiereButtons = filieres.map(f => {
                const mCount = appData.matieres.filter(m => m.filiereId === f.id).length;
                return `<button class="nav-dropdown-item" onclick="scrollToFiliere(${f.id})">
                    🎓 ${escapeHtml(f.name)} <span class="badge-count">${mCount} matière${mCount > 1 ? 's' : ''}</span>
                </button>`;
            }).join("");
            dropdown.innerHTML = `
                <button class="nav-dropdown-trigger" onclick="toggleDropdown(this)">
                    <span class="nav-icon">📊</span>
                    <span class="nav-text">${escapeHtml(level.name)}</span>
                    <span class="dropdown-arrow">▼</span>
                </button>
                <div class="nav-dropdown-menu hidden">${filiereButtons}</div>`;
            navEl.appendChild(dropdown);
        });
    }
    
    // Contenu principal - Nouveau design
    container.innerHTML = "";
    container.setAttribute("data-view", currentView);
    const favorites = getFavorites();
    
    appData.levels.forEach((level, levelIdx) => {
        const filieres = appData.filieres.filter(f => f.levelId === level.id);
        if (!filieres.length) return;
        
        // Carte niveau sophistiquée
        const levelSection = document.createElement("div");
        levelSection.className = "level-section premium";
        levelSection.style.animationDelay = `${levelIdx * 0.1}s`;
        
        const levelHeader = document.createElement("div");
        levelHeader.className = "level-header premium";
        levelHeader.innerHTML = `
            <div class="level-badge">NIVEAU ${levelIdx + 1}</div>
            <h2 class="level-title premium">${escapeHtml(level.name)}</h2>
            <div class="level-count">${filieres.length} filière${filieres.length > 1 ? 's' : ''}</div>
        `;
        levelSection.appendChild(levelHeader);
        
        // Conteneur filières
        const filieresContainer = document.createElement("div");
        filieresContainer.className = "filieres-container";
        
        filieres.forEach((filiere, filiereIdx) => {
            const matieres = appData.matieres.filter(m => m.filiereId === filiere.id);
            if (!matieres.length) return;
            const hasContent = matieres.some(m => appData.contents.find(c => c.matiereId === m.id));
            if (!hasContent) return;
            
            // Carte filière
            const filiereCard = document.createElement("div");
            filiereCard.className = "filiere-card premium";
            filiereCard.id = `filiere-${filiere.id}`;
            filiereCard.style.animationDelay = `${(levelIdx * 0.1) + (filiereIdx * 0.05)}s`;
            
            const filiereHeader = document.createElement("div");
            filiereHeader.className = "filiere-card-header";
            filiereHeader.innerHTML = `
                <div class="filiere-icon">🎓</div>
                <div class="filiere-info">
                    <h3 class="filiere-name">${escapeHtml(filiere.name)}</h3>
                    <div class="filiere-meta">${matieres.length} matière${matieres.length > 1 ? 's' : ''}</div>
                </div>
            `;
            filiereCard.appendChild(filiereHeader);
            
            // Conteneur matières
            const matieresContainer = document.createElement("div");
            matieresContainer.className = "matieres-container";
            
            matieres.forEach((matiere, matiereIdx) => {
                const contents = appData.contents.filter(c => c.matiereId === matiere.id);
                if (!contents.length) return;
                
                // Carte matière
                const matiereCard = document.createElement("div");
                matiereCard.className = "matiere-card premium";
                
                const matiereHeader = document.createElement("div");
                matiereHeader.className = "matiere-card-header";
                matiereHeader.style.cursor = "pointer";
                matiereHeader.onclick = function() { toggleMatiere(this); };
                
                const totalCount = contents.length;
                const coursCount = contents.filter(c => c.section === 'cours').length;
                const examCount = contents.filter(c => c.section === 'session-normale').length;
                
                matiereHeader.innerHTML = `
                    <div class="matiere-left">
                        <span class="matiere-icon">📚</span>
                        <div class="matiere-details">
                            <h4 class="matiere-name">${escapeHtml(matiere.name)}</h4>
                            <div class="matiere-stats">
                                ${coursCount > 0 ? `<span class="stat-badge">📖 ${coursCount} Cours</span>` : ''}
                                ${examCount > 0 ? `<span class="stat-badge">🎯 ${examCount} Examen</span>` : ''}
                            </div>
                        </div>
                    </div>
                    <div class="matiere-right">
                        <span class="matiere-total">${totalCount} épreuve${totalCount > 1 ? 's' : ''}</span>
                        <span class="matiere-arrow">▼</span>
                    </div>
                `;
                matiereCard.appendChild(matiereHeader);
                
                // Grouper par section
                const sections = {};
                contents.forEach(c => {
                    const key = c.section || "autres";
                    if (!sections[key]) sections[key] = [];
                    sections[key].push(c);
                });
                
                let sectionsHtml = "";
                Object.entries(sections).forEach(([sKey, items]) => {
                    const isFav = favoritesMode;
                    const filteredItems = isFav ? items.filter(i => favorites.includes(i.id)) : items;
                    if (!filteredItems.length) return;
                    
                    const itemsHtml = filteredItems.map((item, itemIdx) => {
                        const isFavorite = favorites.includes(item.id);
                        const sectionEmoji = {
                            'cours': '📖',
                            'td': '📋',
                            'controle-continu': '✏️',
                            'session-normale': '🎯',
                            'correction': '✅',
                            'ressource': '📚'
                        }[item.section] || '📄';
                        
                        return `
                        <div class="content-item premium" onclick="openPdfViewer('${item.fileUrl}', '${escapeHtml(item.title)}')" style="animation-delay: ${itemIdx * 0.05}s">
                            <div class="content-icon">${sectionEmoji}</div>
                            <div class="content-body">
                                <div class="content-top">
                                    <h5 class="content-title">${escapeHtml(item.title)}</h5>
                                    ${item.badge ? `<span class="content-badge premium badge-${item.badge}">${badgeLabel(item.badge)}</span>` : ""}
                                </div>
                                ${item.description ? `<p class="content-description">${escapeHtml(item.description)}</p>` : ""}
                            </div>
                            <div class="content-actions-row">
                                <button onclick="event.stopPropagation(); toggleFavorite(${item.id}, this)" class="action-icon ${isFavorite ? "active" : ""}" title="Favori">❤️</button>
                                <button onclick="event.stopPropagation(); openShareModal(${item.id})" class="action-icon" title="Partager">📤</button>
                                <button onclick="event.stopPropagation(); downloadFile('${item.fileUrl}', '${escapeHtml(item.title)}')" class="action-icon" title="Télécharger">⬇️</button>
                                <div class="action-arrow">→</div>
                            </div>
                        </div>`;
                    }).join("");
                    
                    sectionsHtml += `
                        <div class="section-group premium">
                            <div class="section-header">
                                <span class="section-emoji">${{
                                    'cours': '📖',
                                    'td': '📋',
                                    'controle-continu': '✏️',
                                    'session-normale': '🎯',
                                    'correction': '✅',
                                    'ressource': '📚'
                                }[sKey] || '📄'}</span>
                                <span class="section-label">${sectionLabel(sKey)}</span>
                                <span class="section-count">${filteredItems.length}</span>
                            </div>
                            <div class="section-items">${itemsHtml}</div>
                        </div>`;
                });
                
                if (sectionsHtml) {
                    const matiereContent = document.createElement("div");
                    matiereContent.className = "matiere-content";
                    matiereContent.innerHTML = sectionsHtml;
                    matiereCard.appendChild(matiereContent);
                }
                
                matieresContainer.appendChild(matiereCard);
            });
            
            filiereCard.appendChild(matieresContainer);
            filieresContainer.appendChild(filiereCard);
        });
        
        levelSection.appendChild(filieresContainer);
        container.appendChild(levelSection);
    });
}

// ================= NAVIGATION =================
function toggleDropdown(btn) {
    const menu = btn.nextElementSibling;
    if (menu) {
        menu.classList.toggle("hidden");
        const arrow = btn.querySelector(".dropdown-arrow");
        if (arrow) arrow.textContent = menu.classList.contains("hidden") ? "▼" : "▲";
    }
}

function scrollToFiliere(id) {
    const el = document.getElementById(`filiere-${id}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

function toggleMatiere(header) {
    const content = header.nextElementSibling;
    const arrow   = header.querySelector(".matiere-arrow");
    if (content) content.classList.toggle("hidden");
    if (arrow)   arrow.textContent = content && content.classList.contains("hidden") ? "▼" : "▲";
}

// ================= PDF VIEWER =================
function openPdfViewer(url, title) {
    const viewer = document.getElementById("pdfViewer");
    const frame  = document.getElementById("pdfFrame");
    const titleEl = document.getElementById("pdfViewerTitle");
    const timeEl  = document.getElementById("pdfOpenTime");
    const wm      = document.getElementById("pdfWatermark");
    const loading = document.getElementById("loadingPdf");
    if (!viewer || !frame) return;
    if (titleEl) titleEl.textContent = title || "Épreuve";
    if (timeEl)  timeEl.textContent  = new Date().toLocaleTimeString("fr-FR");
    if (wm)      wm.textContent      = watermarkText;
    if (loading) loading.classList.remove("hidden");
    frame.src = url;
    viewer.classList.remove("hidden");
    document.body.style.overflow = "hidden";
}

function closePdfViewer() {
    const viewer = document.getElementById("pdfViewer");
    const frame  = document.getElementById("pdfFrame");
    if (viewer) viewer.classList.add("hidden");
    if (frame)  frame.src = "";
    document.body.style.overflow = "";
}

function hidePdfLoading() {
    const loading = document.getElementById("loadingPdf");
    if (loading) loading.classList.add("hidden");
}

function toggleFullscreen() {
    const viewer = document.getElementById("pdfViewer");
    if (!viewer) return;
    if (!document.fullscreenElement) {
        viewer.requestFullscreen && viewer.requestFullscreen();
    } else {
        document.exitFullscreen && document.exitFullscreen();
    }
}

function toggleFocusMode() {
    const header = document.querySelector(".pdf-viewer-header");
    const body   = document.querySelector(".pdf-viewer-body");
    if (header) header.classList.toggle("hidden");
    if (body)   body.style.height = header && header.classList.contains("hidden") ? "100%" : "calc(100% - 60px)";
}

function downloadPdfWithWatermark() {
    const frame = document.getElementById("pdfFrame");
    if (!frame || !frame.src) return;
    const a = document.createElement("a");
    a.href = frame.src;
    a.download = (document.getElementById("pdfViewerTitle")?.textContent || "epreuve") + ".pdf";
    a.click();
}

// ================= TÉLÉCHARGEMENT =================
function downloadFile(url, title) {
    const a = document.createElement("a");
    a.href     = url;
    a.download = title + ".pdf";
    a.target   = "_blank";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
}

// ================= FAVORIS =================
function getFavorites() {
    try { return JSON.parse(localStorage.getItem("nova_favorites") || "[]"); }
    catch { return []; }
}

function saveFavorites(favs) {
    localStorage.setItem("nova_favorites", JSON.stringify(favs));
    updateFavCount();
}

function toggleFavorite(id, btn) {
    let favs = getFavorites();
    if (favs.includes(id)) {
        favs = favs.filter(f => f !== id);
        if (btn) btn.classList.remove("active");
        showToast("Retiré des favoris", "info");
    } else {
        favs.push(id);
        if (btn) btn.classList.add("active");
        showToast("Ajouté aux favoris ✓", "success");
    }
    saveFavorites(favs);
}

function toggleFavoritesView() {
    favoritesMode = !favoritesMode;
    const btn = document.getElementById("favoritesBtn");
    if (btn) btn.classList.toggle("active", favoritesMode);
    renderStudentView();
    showToast(favoritesMode ? "Affichage des favoris" : "Tous les contenus", "info");
}

function updateFavCount() {
    const el = document.getElementById("favCount");
    if (el) el.textContent = getFavorites().length;
}

// ================= PARTAGE =================
function openShareModal(id) {
    currentShare = appData.contents.find(c => c.id === id) || null;
    const modal  = document.getElementById("shareModal");
    if (modal) modal.classList.remove("hidden");
}

function closeShareModal() {
    const modal = document.getElementById("shareModal");
    if (modal) modal.classList.add("hidden");
    currentShare = null;
}

function shareViaWhatsApp() {
    if (!currentShare) return;
    const text = encodeURIComponent(`📄 ${currentShare.title} — NOVA Bibliothèque\n${currentShare.fileUrl}`);
    window.open(`https://wa.me/?text=${text}`, "_blank");
}

function copyShareLink() {
    if (!currentShare) return;
    navigator.clipboard.writeText(currentShare.fileUrl)
        .then(() => showToast("Lien copié ✓", "success"))
        .catch(() => showToast("Impossible de copier", "error"));
}

// ================= RECHERCHE =================
function updateSearchSuggestions() {
    const suggestionsList = new Set();
    
    // Ajouter les titres des épreuves
    appData.contents.forEach(c => {
        suggestionsList.add(c.title);
    });
    
    // Ajouter les noms de matières
    appData.matieres.forEach(m => {
        suggestionsList.add(m.name);
    });
    
    // Ajouter les noms de filières
    appData.filieres.forEach(f => {
        suggestionsList.add(f.name);
    });
    
    // Ajouter les noms de niveaux
    appData.levels.forEach(l => {
        suggestionsList.add(l.name);
    });
    
    // Mettre à jour le datalist
    const datalist = document.getElementById("searchSuggestions");
    if (datalist) {
        datalist.innerHTML = Array.from(suggestionsList)
            .map(item => `<option value="${escapeHtml(item)}"></option>`)
            .join("");
    }
}

function searchContent() {
    const query   = (document.getElementById("searchInput")?.value || "").toLowerCase().trim();
    const clearBtn = document.getElementById("searchClearBtn");
    const resultsEl = document.getElementById("searchResults");
    
    // Mettre à jour les suggestions
    updateSearchSuggestions();
    
    if (clearBtn) clearBtn.classList.toggle("hidden", !query);
    if (!query) {
        if (resultsEl) resultsEl.classList.add("hidden");
        return;
    }
    
    const results = appData.contents.filter(c => {
        const matiere = appData.matieres.find(m => m.id === c.matiereId);
        const filiere = matiere ? appData.filieres.find(f => f.id === matiere.filiereId) : null;
        const level   = filiere ? appData.levels.find(l => l.id === filiere.levelId) : null;
        const searchable = [
            c.title, c.description, c.section,
            matiere?.name, filiere?.name, level?.name
        ].filter(Boolean).join(" ").toLowerCase();
        return searchable.includes(query);
    });
    
    if (!resultsEl) return;
    resultsEl.classList.remove("hidden");
    
    if (!results.length) {
        resultsEl.innerHTML = '<p class="search-no-result">❌ Aucun résultat trouvé pour "<strong>' + escapeHtml(query) + '</strong>"</p>';
        return;
    }
    
    // Grouper les résultats par matière pour meilleure visibilité
    const groupedByMatiere = {};
    results.forEach(c => {
        const matiere = appData.matieres.find(m => m.id === c.matiereId);
        const matiereKey = matiere ? matiere.name : "Sans matière";
        if (!groupedByMatiere[matiereKey]) {
            groupedByMatiere[matiereKey] = [];
        }
        groupedByMatiere[matiereKey].push(c);
    });
    
    // Construire le HTML groupé avec meilleur design
    let resultHtml = `<div class="search-results-header">
        <span class="search-count">🔍 ${results.length} résultat${results.length > 1 ? 's' : ''}</span>
    </div>`;
    
    Object.entries(groupedByMatiere).forEach(([matiereName, items]) => {
        resultHtml += `<div class="search-group">
            <div class="search-group-title">📚 ${escapeHtml(matiereName)}</div>
            <div class="search-group-items">`;
        
        items.forEach(c => {
            const matiere = appData.matieres.find(m => m.id === c.matiereId);
            const filiere = matiere ? appData.filieres.find(f => f.id === matiere.filiereId) : null;
            const level = filiere ? appData.levels.find(l => l.id === filiere.levelId) : null;
            
            const sectionEmoji = {
                'cours': '📖',
                'td': '📋',
                'controle-continu': '✏️',
                'session-normale': '🎯',
                'correction': '✅',
                'ressource': '📚'
            }[c.section] || '📄';
            
            resultHtml += `
            <div class="search-item" onclick="openPdfViewer('${c.fileUrl}', '${escapeHtml(c.title)}'); clearSearch();">
                <div class="search-item-left">
                    <div class="search-item-type">${sectionEmoji}</div>
                </div>
                <div class="search-item-content">
                    <div class="search-item-title">${escapeHtml(c.title)}</div>
                    <div class="search-item-meta">
                        ${level ? `<span class="search-meta-badge level-badge">${escapeHtml(level.name)}</span>` : ''}
                        ${filiere ? `<span class="search-meta-badge">${escapeHtml(filiere.name)}</span>` : ''}
                        <span class="search-meta-badge section-badge">${sectionLabel(c.section)}</span>
                    </div>
                    ${c.description ? `<div class="search-item-description">${escapeHtml(c.description)}</div>` : ''}
                </div>
                <div class="search-item-action">→</div>
            </div>`;
        });
        
        resultHtml += `</div></div>`;
    });
    
    resultsEl.innerHTML = resultHtml;
}

function clearSearch() {
    const input    = document.getElementById("searchInput");
    const clearBtn = document.getElementById("searchClearBtn");
    const resultsEl = document.getElementById("searchResults");
    if (input)    input.value = "";
    if (clearBtn) clearBtn.classList.add("hidden");
    if (resultsEl) resultsEl.classList.add("hidden");
}

// ================= VUE LISTE / GRILLE =================
function switchViewMode(mode) {
    currentView = mode;
    const container = document.getElementById("studentContent");
    if (container) container.setAttribute("data-view", mode);
    document.getElementById("listViewBtn")?.classList.toggle("active", mode === "list");
    document.getElementById("gridViewBtn")?.classList.toggle("active", mode === "grid");
}

// ================= STATS =================
function updateStats() {
    const totalEpreuves  = appData.contents.length;
    const totalMatieres  = appData.matieres.length;
    const totalFilieres  = appData.filieres.length;
    const totalNiveaux   = appData.levels.length;
    const statCount = document.getElementById("statCount");
    if (statCount) statCount.textContent = totalEpreuves;
    const footerEpreuves = document.getElementById("footerTotalEpreuves");
    const footerMatieres = document.getElementById("footerTotalMatieres");
    if (footerEpreuves) footerEpreuves.textContent = totalEpreuves;
    if (footerMatieres) footerMatieres.textContent = totalMatieres;
    // Quick stats
    const quickStats = document.getElementById("quickStats");
    if (quickStats) {
        quickStats.innerHTML = `
            <div class="quick-stat"><span class="qs-value">${totalNiveaux}</span><span class="qs-label">Niveaux</span></div>
            <div class="quick-stat"><span class="qs-value">${totalFilieres}</span><span class="qs-label">Filières</span></div>
            <div class="quick-stat"><span class="qs-value">${totalMatieres}</span><span class="qs-label">Matières</span></div>
            <div class="quick-stat"><span class="qs-value">${totalEpreuves}</span><span class="qs-label">Épreuves</span></div>`;
    }
    updateFavCount();
}

// ================= EXPORT / IMPORT =================
function exportData() {
    const json = JSON.stringify(appData, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a");
    a.href     = url;
    a.download = `nova_backup_${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Export réussi ✓", "success");
}

function importData() {
    document.getElementById("importFileInput")?.click();
}

function handleImportFile(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const imported = JSON.parse(e.target.result);
            if (!imported.levels || !imported.filieres) throw new Error("Format invalide");
            confirmAction("Importer ces données ? Cela remplacera toutes les données actuelles.", () => {
                appData = imported;
                saveToSupabase();
                renderAll();
                showToast("Import réussi ✓", "success");
            });
        } catch {
            showToast("Fichier invalide", "error");
        }
    };
    reader.readAsText(file);
}

function exportAllData() { 
    exportData(); 
}

// ================= GUIDE =================
function toggleHelpModal() {
    const help = document.getElementById("helpSection");
    if (help) help.classList.toggle("hidden");
}

// ================= IMPORT AUTOMATIQUE DEPUIS DOSSIERS =================
function importFromFolderStructure() {
    const input = document.getElementById("folderImportInput");
    if (!input) {
        const newInput = document.createElement("input");
        newInput.id = "folderImportInput";
        newInput.type = "file";
        newInput.multiple = true;
        newInput.webkitdirectory = true;
        newInput.onchange = handleFolderImport;
        document.body.appendChild(newInput);
        newInput.click();
    } else {
        input.click();
    }
}

async function handleFolderImport(event) {
    const files = Array.from(event.target.files);
    if (!files.length) return;
    
    showToast("Analyse de la structure en cours...", "info");
    
    const structure = {};
    const corrections = []; // Stocker les corrections pour les lier après
    
    // Parser la structure des dossiers
    for (const file of files) {
        if (!file.name.toLowerCase().endsWith('.pdf')) continue;
        
        const path = file.webkitRelativePath || file.name;
        const parts = path.split('/').filter(p => p && !p.endsWith('.pdf'));
        
        if (parts.length < 3) continue;
        
        const [niveau, filiere, matiere, ...rest] = parts;
        const session = rest.length > 0 ? rest[0] : "autres";
        const fileName = file.name;
        
        // Déterminer le type d'épreuve
        let section = "autres";
        let isCorrection = false;
        
        if (fileName.toLowerCase().includes("correction") || fileName.toLowerCase().includes("corrige")) {
            isCorrection = true;
        } else if (fileName.toLowerCase().includes("examen") || fileName.toLowerCase().includes("exam")) {
            section = "session-normale";
        } else if (fileName.toLowerCase().includes("controle") || fileName.toLowerCase().includes("cc")) {
            section = "controle-continu";
        } else if (fileName.toLowerCase().includes("td") || fileName.toLowerCase().includes("tp")) {
            section = "td";
        } else if (fileName.toLowerCase().includes("cours")) {
            section = "cours";
        }
        
        // Créer la structure
        if (!structure[niveau]) structure[niveau] = {};
        if (!structure[niveau][filiere]) structure[niveau][filiere] = {};
        if (!structure[niveau][filiere][matiere]) structure[niveau][filiere][matiere] = [];
        
        structure[niveau][filiere][matiere].push({
            fileName,
            file,
            section,
            isCorrection,
            session
        });
    }
    
    // Ajouter à la base de données
    let count = 0;
    for (const niveauName in structure) {
        let level = appData.levels.find(l => l.name.toLowerCase() === niveauName.toLowerCase());
        if (!level) {
            level = { id: Date.now() + Math.random(), name: niveauName };
            appData.levels.push(level);
        }
        
        for (const filiereName in structure[niveauName]) {
            let filiere = appData.filieres.find(f => 
                f.name.toLowerCase() === filiereName.toLowerCase() && f.levelId === level.id
            );
            if (!filiere) {
                filiere = { id: Date.now() + Math.random(), name: filiereName, levelId: level.id };
                appData.filieres.push(filiere);
            }
            
            for (const matiereName in structure[niveauName][filiereName]) {
                let matiere = appData.matieres.find(m => 
                    m.name.toLowerCase() === matiereName.toLowerCase() && m.filiereId === filiere.id
                );
                if (!matiere) {
                    matiere = { id: Date.now() + Math.random(), name: matiereName, filiereId: filiere.id };
                    appData.matieres.push(matiere);
                }
                
                // Ajouter les épreuves (non corrections)
                const matiereEpreuves = structure[niveauName][filiereName][matiereName];
                for (const epreuve of matiereEpreuves) {
                    if (epreuve.isCorrection) continue; // Traiter les corrections après
                    
                    showToast(`Upload: ${epreuve.fileName}...`, "info");
                    
                    try {
                        const fileUrl = await uploadFileToSupabase(epreuve.file);
                        if (fileUrl) {
                            const title = epreuve.fileName.replace(/\.pdf$/i, "").replace(/_/g, " ");
                            const contentId = Date.now() + Math.random();
                            appData.contents.push({
                                id: contentId,
                                title,
                                description: `Session: ${epreuve.session}`,
                                section: epreuve.section,
                                badge: "",
                                linkedId: null,
                                matiereId: matiere.id,
                                fileUrl,
                                createdAt: new Date().toISOString()
                            });
                            count++;
                            
                            // Stocker les infos pour les corrections
                            corrections.push({
                                contentId,
                                matiereName,
                                section: epreuve.section,
                                session: epreuve.session,
                                matiereId: matiere.id
                            });
                        }
                    } catch (err) {
                        console.error("Erreur upload:", err);
                    }
                }
                
                // Maintenant ajouter les corrections et les lier
                for (const epreuve of matiereEpreuves) {
                    if (!epreuve.isCorrection) continue;
                    
                    showToast(`Upload correction: ${epreuve.fileName}...`, "info");
                    
                    try {
                        const fileUrl = await uploadFileToSupabase(epreuve.file);
                        if (fileUrl) {
                            const title = epreuve.fileName.replace(/\.pdf$/i, "").replace(/_/g, " ");
                            
                            // Trouver l'épreuve correspondante (même matière, section compatible)
                            const linkedEpreuve = appData.contents.find(c => 
                                c.matiereId === matiere.id &&
                                (c.section === "session-normale" || 
                                 c.section === "controle-continu" || 
                                 c.section === "td") &&
                                c.linkedId === null // Pas déjà liée
                            );
                            
                            const linkedId = linkedEpreuve ? linkedEpreuve.id : null;
                            
                            appData.contents.push({
                                id: Date.now() + Math.random(),
                                title,
                                description: `Correction - Session: ${epreuve.session}`,
                                section: "correction",
                                badge: "corrige",
                                linkedId: linkedId,
                                matiereId: matiere.id,
                                fileUrl,
                                createdAt: new Date().toISOString()
                            });
                            count++;
                        }
                    } catch (err) {
                        console.error("Erreur upload correction:", err);
                    }
                }
            }
        }
    }
    
    if (count > 0) {
        await saveToSupabase();
        renderAll();
        showToast(`✅ ${count} épreuves/corrections importées !`, "success");
    } else {
        showToast("❌ Aucun fichier PDF trouvé", "error");
    }
}

// ================= DONNÉES DE DÉMONSTRATION =================
function addSampleEpreuves() {
    confirmAction("Ajouter 5 niveaux avec données de démo ? (Cela ajoutera ~50 épreuves)", () => {
        // Données de démonstration
        const sampleData = {
            levels: [
                { id: Date.now() + 1, name: "Licence 1" },
                { id: Date.now() + 2, name: "Licence 2" },
                { id: Date.now() + 3, name: "Licence 3" },
                { id: Date.now() + 4, name: "Master 1" },
                { id: Date.now() + 5, name: "Master 2" }
            ],
            filieres: [
                { id: Date.now() + 101, name: "Informatique", levelId: Date.now() + 1 },
                { id: Date.now() + 102, name: "Mathématiques", levelId: Date.now() + 1 },
                { id: Date.now() + 103, name: "Physique", levelId: Date.now() + 1 },
                { id: Date.now() + 104, name: "Informatique", levelId: Date.now() + 2 },
                { id: Date.now() + 105, name: "Mathématiques", levelId: Date.now() + 2 },
                { id: Date.now() + 106, name: "Informatique", levelId: Date.now() + 3 },
                { id: Date.now() + 107, name: "Cybersécurité", levelId: Date.now() + 4 },
                { id: Date.now() + 108, name: "AI & Machine Learning", levelId: Date.now() + 4 }
            ],
            matieres: [
                { id: Date.now() + 201, name: "Algorithmique", filiereId: Date.now() + 101 },
                { id: Date.now() + 202, name: "Programmation C", filiereId: Date.now() + 101 },
                { id: Date.now() + 203, name: "Bases de données", filiereId: Date.now() + 101 },
                { id: Date.now() + 204, name: "Calcul Différentiel", filiereId: Date.now() + 102 },
                { id: Date.now() + 205, name: "Algèbre Linéaire", filiereId: Date.now() + 102 },
                { id: Date.now() + 206, name: "Mécanique", filiereId: Date.now() + 103 },
                { id: Date.now() + 207, name: "Thermodynamique", filiereId: Date.now() + 103 },
                { id: Date.now() + 208, name: "Programmation OOP", filiereId: Date.now() + 104 },
                { id: Date.now() + 209, name: "Graphique & Jeux", filiereId: Date.now() + 104 },
                { id: Date.now() + 210, name: "Probabilités", filiereId: Date.now() + 105 },
                { id: Date.now() + 211, name: "Développement Web", filiereId: Date.now() + 106 },
                { id: Date.now() + 212, name: "Sécurité Réseau", filiereId: Date.now() + 107 },
                { id: Date.now() + 213, name: "Deep Learning", filiereId: Date.now() + 108 }
            ],
            contents: [
                // L1 - Informatique - Algorithmique
                { id: Date.now() + 301, title: "Chapitre 1: Introduction aux Algorithmes", description: "Concepts fondamentaux", section: "cours", badge: "nouveau", matiereId: Date.now() + 201, fileUrl: "https://example.com/algo1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 302, title: "TD 1: Exercices sur les boucles", description: "", section: "td", badge: "", matiereId: Date.now() + 201, fileUrl: "https://example.com/algo_td1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 303, title: "Correction TD 1", description: "Solutions détaillées", section: "correction", badge: "corrige", matiereId: Date.now() + 201, fileUrl: "https://example.com/algo_corr1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 304, title: "Examen Session Normale 2023", description: "", section: "session-normale", badge: "populaire", matiereId: Date.now() + 201, fileUrl: "https://example.com/algo_exam.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 305, title: "Contrôle Continu - Tri et Recherche", description: "", section: "controle-continu", badge: "", matiereId: Date.now() + 201, fileUrl: "https://example.com/algo_cc.pdf", createdAt: new Date().toISOString() },
                // L1 - Informatique - Programmation C
                { id: Date.now() + 306, title: "Cours: Fondamentaux du C", description: "Variables et pointeurs", section: "cours", badge: "nouveau", matiereId: Date.now() + 202, fileUrl: "https://example.com/c1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 307, title: "TP 1: Hello World et Types", description: "", section: "td", badge: "", matiereId: Date.now() + 202, fileUrl: "https://example.com/c_tp1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 308, title: "Examen 2023", description: "", section: "session-normale", badge: "important", matiereId: Date.now() + 202, fileUrl: "https://example.com/c_exam.pdf", createdAt: new Date().toISOString() },
                // L1 - Informatique - Bases de Données
                { id: Date.now() + 309, title: "Chapitre: SQL et Requêtes", description: "", section: "cours", badge: "nouveau", matiereId: Date.now() + 203, fileUrl: "https://example.com/sql1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 310, title: "Mini Projet: Gestion Bibliothèque", description: "", section: "td", badge: "", matiereId: Date.now() + 203, fileUrl: "https://example.com/sql_proj.pdf", createdAt: new Date().toISOString() },
                // L1 - Mathématiques - Calcul Différentiel
                { id: Date.now() + 311, title: "Cours: Limites et Continuité", description: "", section: "cours", badge: "", matiereId: Date.now() + 204, fileUrl: "https://example.com/calc1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 312, title: "Fiche TD: Dérivation", description: "", section: "td", badge: "populaire", matiereId: Date.now() + 204, fileUrl: "https://example.com/calc_td1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 313, title: "Correction TD", description: "", section: "correction", badge: "corrige", matiereId: Date.now() + 204, fileUrl: "https://example.com/calc_corr.pdf", createdAt: new Date().toISOString() },
                // L1 - Mathématiques - Algèbre Linéaire
                { id: Date.now() + 314, title: "Matrices et Déterminants", description: "", section: "cours", badge: "nouveau", matiereId: Date.now() + 205, fileUrl: "https://example.com/alg1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 315, title: "Examen Session Normale", description: "", section: "session-normale", badge: "important", matiereId: Date.now() + 205, fileUrl: "https://example.com/alg_exam.pdf", createdAt: new Date().toISOString() },
                // L1 - Physique - Mécanique
                { id: Date.now() + 316, title: "Cours: Cinématique", description: "Mouvements et vitesses", section: "cours", badge: "", matiereId: Date.now() + 206, fileUrl: "https://example.com/meca1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 317, title: "Laboratoire: Mesures de Vitesse", description: "", section: "td", badge: "", matiereId: Date.now() + 206, fileUrl: "https://example.com/meca_lab.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 318, title: "Examen 2023", description: "", section: "session-normale", badge: "populaire", matiereId: Date.now() + 206, fileUrl: "https://example.com/meca_exam.pdf", createdAt: new Date().toISOString() },
                // L1 - Physique - Thermodynamique
                { id: Date.now() + 319, title: "Chapitre 1: Lois de Thermodynamique", description: "", section: "cours", badge: "nouveau", matiereId: Date.now() + 207, fileUrl: "https://example.com/thermo1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 320, title: "Exercices Thermodynamique", description: "", section: "td", badge: "", matiereId: Date.now() + 207, fileUrl: "https://example.com/thermo_ex.pdf", createdAt: new Date().toISOString() },
                // L2 - Informatique - OOP
                { id: Date.now() + 321, title: "Programmation Orientée Objet en Java", description: "", section: "cours", badge: "nouveau", matiereId: Date.now() + 208, fileUrl: "https://example.com/oop1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 322, title: "TP: Héritage et Polymorphisme", description: "", section: "td", badge: "", matiereId: Date.now() + 208, fileUrl: "https://example.com/oop_tp.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 323, title: "Correction TP", description: "", section: "correction", badge: "corrige", matiereId: Date.now() + 208, fileUrl: "https://example.com/oop_corr.pdf", createdAt: new Date().toISOString() },
                // L2 - Informatique - Graphique
                { id: Date.now() + 324, title: "Introduction aux Graphics 3D", description: "", section: "cours", badge: "", matiereId: Date.now() + 209, fileUrl: "https://example.com/graphics1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 325, title: "Projet: Petit Jeu 2D", description: "", section: "td", badge: "populaire", matiereId: Date.now() + 209, fileUrl: "https://example.com/game_proj.pdf", createdAt: new Date().toISOString() },
                // L2 - Mathématiques - Probabilités
                { id: Date.now() + 326, title: "Espaces Probabilisés", description: "", section: "cours", badge: "nouveau", matiereId: Date.now() + 210, fileUrl: "https://example.com/prob1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 327, title: "Fiche TD: Probabilités Conditionnelles", description: "", section: "td", badge: "", matiereId: Date.now() + 210, fileUrl: "https://example.com/prob_td.pdf", createdAt: new Date().toISOString() },
                // L3 - Informatique - Développement Web
                { id: Date.now() + 328, title: "HTML, CSS et JavaScript", description: "", section: "cours", badge: "nouveau", matiereId: Date.now() + 211, fileUrl: "https://example.com/web1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 329, title: "Framework React", description: "", section: "cours", badge: "nouveau", matiereId: Date.now() + 211, fileUrl: "https://example.com/react1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 330, title: "Projet Full Stack", description: "", section: "td", badge: "important", matiereId: Date.now() + 211, fileUrl: "https://example.com/web_proj.pdf", createdAt: new Date().toISOString() },
                // M1 - Cybersécurité
                { id: Date.now() + 331, title: "Sécurité des Réseaux: Cryptographie", description: "", section: "cours", badge: "nouveau", matiereId: Date.now() + 212, fileUrl: "https://example.com/crypto1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 332, title: "TP: Analyse de Malwares", description: "", section: "td", badge: "", matiereId: Date.now() + 212, fileUrl: "https://example.com/malware_tp.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 333, title: "Examen Session Normale", description: "", section: "session-normale", badge: "important", matiereId: Date.now() + 212, fileUrl: "https://example.com/cyber_exam.pdf", createdAt: new Date().toISOString() },
                // M1 - AI & ML
                { id: Date.now() + 334, title: "Introduction au Machine Learning", description: "", section: "cours", badge: "nouveau", matiereId: Date.now() + 213, fileUrl: "https://example.com/ml1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 335, title: "Réseaux de Neurones Profonds", description: "", section: "cours", badge: "nouveau", matiereId: Date.now() + 213, fileUrl: "https://example.com/deep1.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 336, title: "Projet: Classification d'Images", description: "", section: "td", badge: "populaire", matiereId: Date.now() + 213, fileUrl: "https://example.com/ml_proj.pdf", createdAt: new Date().toISOString() },
                { id: Date.now() + 337, title: "Correction Projet", description: "", section: "correction", badge: "corrige", matiereId: Date.now() + 213, fileUrl: "https://example.com/ml_corr.pdf", createdAt: new Date().toISOString() }
            ]
        };
        
        // Fusionner avec les données existantes
        appData.levels = [...appData.levels, ...sampleData.levels];
        appData.filieres = [...appData.filieres, ...sampleData.filieres];
        appData.matieres = [...appData.matieres, ...sampleData.matieres];
        appData.contents = [...appData.contents, ...sampleData.contents];
        
        saveToSupabase();
        renderAll();
        showToast(`✓ ${sampleData.contents.length} épreuves ajoutées automatiquement !`, "success");
    });
}

// ================= MODALS UTILITAIRES =================
function confirmAction(message, callback) {
    pendingAction = callback;
    const msgEl = document.getElementById("confirmMessage");
    const modal = document.getElementById("confirmModal");
    if (msgEl) msgEl.textContent = message;
    if (modal) modal.classList.remove("hidden");
}

function cancelAction() {
    pendingAction = null;
    const modal = document.getElementById("confirmModal");
    if (modal) modal.classList.add("hidden");
}

function confirmActionDo() {
    if (pendingAction) pendingAction();
    pendingAction = null;
    const modal = document.getElementById("confirmModal");
    if (modal) modal.classList.add("hidden");
}

function openEditModal(currentValue, callback) {
    editTarget = callback;
    const input = document.getElementById("editInput");
    const modal = document.getElementById("editModal");
    if (input) input.value = currentValue;
    if (modal) modal.classList.remove("hidden");
    if (input) setTimeout(() => input.focus(), 100);
}

function cancelEdit() {
    editTarget = null;
    const modal = document.getElementById("editModal");
    if (modal) modal.classList.add("hidden");
}

function confirmEdit() {
    const input = document.getElementById("editInput");
    const name  = input ? input.value.trim() : "";
    if (!name) return showToast("Nom requis", "error");
    if (editTarget) editTarget(name);
    editTarget = null;
    const modal = document.getElementById("editModal");
    if (modal) modal.classList.add("hidden");
}

// ================= FOOTER ACTIONS =================
function scrollToTop() {
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function showAbout() {
    showToast("NOVA v3.0 — Bibliothèque Universitaire d'Épreuves", "info");
}

function clearCache() {
    confirmAction("Vider le cache local (favoris, thème) ?", () => {
        const theme = localStorage.getItem("nova_theme");
        localStorage.clear();
        if (theme) localStorage.setItem("nova_theme", theme);
        showToast("Cache vidé ✓", "success");
    });
}

function showStatistics() {
    const msg = `📊 Statistiques NOVA\n\n` +
        `• Niveaux : ${appData.levels.length}\n` +
        `• Filières : ${appData.filieres.length}\n` +
        `• Matières : ${appData.matieres.length}\n` +
        `• Épreuves : ${appData.contents.length}\n` +
        `• Favoris : ${getFavorites().length}`;
    alert(msg);
}

function reportBug() {
    window.location.href = "mailto:support@nova.edu?subject=Bug NOVA";
}

function sendFeedback() {
    window.location.href = "mailto:support@nova.edu?subject=Feedback NOVA";
}

// ================= HELPERS =================
function escapeHtml(str) {
    if (!str) return "";
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function sectionLabel(key) {
    const labels = {
        "cours":            "📖 Cours",
        "td":               "📝 Fiches TD",
        "controle-continu": "✏️ Contrôle Continu",
        "session-normale":  "🎯 Session Normale",
        "correction":       "✅ Correction",
        "autres":           "📌 Autres"
    };
    return labels[key] || key || "📌 Autres";
}

function badgeLabel(key) {
    const labels = {
        "nouveau":   "🆕 Nouveau",
        "corrige":   "✅ Corrigé",
        "populaire": "⭐ Populaire",
        "important": "⚠️ Important"
    };
    return labels[key] || key;
}

// ================= TOAST =================
function showToast(message, type = "info") {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.className   = `toast toast-${type}`;
    toast.classList.remove("hidden");
    clearTimeout(toast._timeout);
    toast._timeout = setTimeout(() => {
        toast.classList.add("hidden");
    }, 3500);
}

// ================= INIT APP =================
window.addEventListener("DOMContentLoaded", async () => {
    // Horloge — démarrage immédiat
    startClock();
    // Thème
    initTheme();
    // Supabase
    initSupabase();
    // Bouton admin
    const adminBtn = document.getElementById("adminAccessBtn");
    if (adminBtn) adminBtn.addEventListener("click", openLoginModal);
    // Section type change
    const sectionSel = document.getElementById("sectionType");
    if (sectionSel) sectionSel.addEventListener("change", onSectionTypeChange);
    // Fermer la recherche au clic dehors
    document.addEventListener("click", (e) => {
        if (!e.target.closest(".search-container")) {
            const resultsEl = document.getElementById("searchResults");
            if (resultsEl) resultsEl.classList.add("hidden");
        }
    });
    // Keyboard: Escape ferme les modals
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            closePdfViewer();
            closeLoginModal();
            closeShareModal();
            cancelAction();
            cancelEdit();
        }
    });
    // Chargement des données
    await loadFromSupabase();
    // Indicateur en ligne
    const onlineEl = document.getElementById("onlineStatus");
    if (onlineEl) {
        onlineEl.innerHTML = navigator.onLine
            ? '<span class="status-dot"></span> En ligne'
            : '<span class="status-dot" style="background:#ef4444"></span> Hors ligne';
    }
});
