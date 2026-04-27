const { app, BrowserWindow, ipcMain } = require('electron');
const { autoUpdater } = require('electron-updater'); // <-- ADD THIS
const { Client, Authenticator } = require('minecraft-launcher-core');
const axios = require('axios');
const AdmZip = require('adm-zip');
const fs = require('fs');
const path = require('path');

const launcher = new Client();
const rootPath = path.join(app.getPath('userData'), '.stellar');
let mainWindow;

// --- 1. WINDOW INITIALIZATION ---
function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1100,
        height: 750,
        backgroundColor: '#050505',
        frame: false, // Frameless for that Neon Look
        show: false,  // Hide until ready to prevent white flicker
        icon: path.join(__dirname, 'assets', 'icon.ico'),
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false
        }
    });

    mainWindow.loadFile('index.html');

    // Smooth fade-in
    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
    });
}

app.whenReady().then(createWindow);

// --- 2. THE JAVA ENGINE (PORTABLE) ---
async function ensureJava() {
    const javaVer = 21;
    const jreFolder = path.join(rootPath, `java-${javaVer}`);

    function findJavaExe(dir) {
        if (!fs.existsSync(dir)) return null;
        let files = fs.readdirSync(dir);
        for (let file of files) {
            let fullPath = path.join(dir, file);
            if (fs.statSync(fullPath).isDirectory()) {
                let found = findJavaExe(fullPath);
                if (found) return found;
            } else if (file === 'java.exe') return fullPath;
        }
        return null;
    }

    let existingJava = findJavaExe(jreFolder);
    if (existingJava) return existingJava;

    console.log(`☕ Java 21 not found. Downloading Portable JRE...`);
    const downloadUrl = `https://api.adoptium.net/v3/binary/latest/${javaVer}/ga/windows/x64/jre/hotspot/normal/eclipse`;
    const zipPath = path.join(rootPath, `java-temp.zip`);

    if (!fs.existsSync(rootPath)) fs.mkdirSync(rootPath, { recursive: true });

    const response = await axios({ url: downloadUrl, method: 'GET', responseType: 'arraybuffer' });
    fs.writeFileSync(zipPath, response.data);

    const zip = new AdmZip(zipPath);
    zip.extractAllTo(jreFolder, true);
    fs.unlinkSync(zipPath);

    return findJavaExe(jreFolder);
}

// --- 3. VERSION & MOD SEARCH (FIXED) ---
ipcMain.on('get-fabric-versions', async (event) => {
    try {
        const gameRes = await axios.get('https://meta.fabricmc.net/v2/versions/game');
        const versions = gameRes.data
            .filter(v => v.stable)
            .map(v => v.version)
            .slice(0, 15);
        event.reply('fabric-versions-list', versions);
    } catch (e) { console.error("Fabric Meta Error"); }
});

// Uses dynamic facets to prevent "Stuck" search results
ipcMain.on('search-mods', async (event, data) => {
    try {
        const { query, version } = data;
        const res = await axios.get(`https://api.modrinth.com/v2/search`, {
            params: {
                query: query,
                limit: 12,
                index: 'relevance',
                facets: `[["categories:fabric"],["versions:${version}"]]`
            },
            headers: { 'User-Agent': 'StellarClient/1.0' }
        });
        event.reply('mod-results', res.data.hits);
    } catch (e) { console.error("Modrinth API Error:", e.message); }
});

// --- 4. MOD SYNC ENGINE (RECURSIVE) ---
async function syncMods(modsList, gameVersion) {
    const modsFolder = path.join(rootPath, 'mods');
    if (!fs.existsSync(modsFolder)) fs.mkdirSync(modsFolder, { recursive: true });

    // Wipe old mods safely to prevent version conflicts (handles files and accidental folders)
    const files = fs.readdirSync(modsFolder);
    for (const file of files) {
        fs.rmSync(path.join(modsFolder, file), { recursive: true, force: true });
    }

    const downloadedIds = new Set();

    async function downloadMod(id, isVersionId = false) {
        if (downloadedIds.has(id)) return;
        downloadedIds.add(id);

        try {
            const url = isVersionId
                ? `https://api.modrinth.com/v2/version/${id}`
                : `https://api.modrinth.com/v2/project/${id}/version`;

            const res = await axios.get(url, {
                params: isVersionId ? {} : { loaders: '["fabric"]', game_versions: `["${gameVersion}"]` },
                headers: { 'User-Agent': 'StellarClient/1.0' }
            });

            const targetData = isVersionId ? res.data : res.data[0];

            if (targetData) {
                // Dependency Recursion
                if (targetData.dependencies) {
                    for (const dep of targetData.dependencies) {
                        if (dep.dependency_type === 'required') {
                            if (dep.project_id) await downloadMod(dep.project_id, false);
                            else if (dep.version_id) await downloadMod(dep.version_id, true);
                        }
                    }
                }

                const file = targetData.files.find(f => f.primary) || targetData.files[0];
                const download = await axios({ url: file.url, method: 'GET', responseType: 'stream' });
                const dest = path.join(modsFolder, file.filename);
                const writer = fs.createWriteStream(dest);

                download.data.pipe(writer);
                await new Promise((resolve) => writer.on('finish', resolve));
                console.log(`✅ Loaded: ${file.filename}`);
            }
        } catch (e) { console.log(`⚠️ Skip: ${id}`); }
    }

    for (const modId in modsList) {
        await downloadMod(modId);
    }
}

// --- 5. THE LAUNCH COMMAND ---
// --- 5. THE LAUNCH COMMAND ---
ipcMain.on('launch', async (event, config) => {
    console.log(`🚀 Stellar Engine Starting for: ${config.username}`);
    try {
        const javaPath = await ensureJava();
        const targetVersion = config.version || "1.21.1";

        // --- NEW: DYNAMIC LOADER FETCHING ---
        let loaderVersion = "0.17.0"; // Fallback just in case
        try {
            console.log(`🔍 Checking for the latest Fabric Loader...`);
            const loaderRes = await axios.get(`https://meta.fabricmc.net/v2/versions/loader/${targetVersion}`);
            if (loaderRes.data && loaderRes.data.length > 0) {
                // Fabric API always puts the newest stable release at the very top of the list
                loaderVersion = loaderRes.data[0].loader.version;
                console.log(`✅ Using Latest Loader: ${loaderVersion}`);
            }
        } catch (apiError) {
            console.log(`⚠️ Fabric API unreachable, using fallback loader: ${loaderVersion}`);
        }
        // ------------------------------------

        const customVersionName = `fabric-loader-${loaderVersion}-${targetVersion}`;

        // Sync mods based on user selection
        await syncMods(config.mods, targetVersion);

        // Ensure Fabric JSON exists
        const versionPath = path.join(rootPath, 'versions', customVersionName);
        if (!fs.existsSync(versionPath)) fs.mkdirSync(versionPath, { recursive: true });

        const jsonPath = path.join(versionPath, `${customVersionName}.json`);
        if (!fs.existsSync(jsonPath)) {
            const fabricMetaUrl = `https://meta.fabricmc.net/v2/versions/loader/${targetVersion}/${loaderVersion}/profile/json`;
            const metaRes = await axios.get(fabricMetaUrl);
            fs.writeFileSync(jsonPath, JSON.stringify(metaRes.data, null, 2));
        }

        let opts = {
            root: rootPath,
            authorization: Authenticator.getAuth(config.username),
            version: {
                number: targetVersion,
                type: "release",
                custom: customVersionName
            },
            memory: { max: "4G", min: "2G" },
            javaPath: javaPath,
            overrides: { detached: false }
        };

        launcher.launch(opts);

        launcher.on('debug', (e) => console.log(`[DEBUG] ${e}`));
        launcher.on('data', (e) => {
            if (e.includes("Backend library: LWJGL")) {
                if (mainWindow) mainWindow.hide();
            }
        });

        launcher.on('close', () => {
            if (mainWindow) {
                mainWindow.show();
                mainWindow.webContents.send('reset-ui');
            }
        });

    } catch (err) {
        console.error("❌ Launch Failed:", err);
        event.reply('reset-ui');
    }
});

// --- 6. WINDOW CONTROLS ---
ipcMain.on('min-app', () => mainWindow.minimize());
ipcMain.on('close-app', () => app.quit());

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

// --- 7. AUTO UPDATER LOGIC ---
app.on('ready', () => {
    // Silently check for updates when the app opens
    autoUpdater.checkForUpdatesAndNotify();
});

autoUpdater.on('update-available', () => {
    if (mainWindow) mainWindow.webContents.send('update-status', 'NEW UPDATE FOUND...');
});

autoUpdater.on('download-progress', (progressObj) => {
    let percent = Math.round(progressObj.percent);
    if (mainWindow) mainWindow.webContents.send('update-status', `DOWNLOADING UPDATE: ${percent}%`);
});

autoUpdater.on('update-downloaded', () => {
    if (mainWindow) mainWindow.webContents.send('update-status', 'UPDATE READY. RESTARTING...');
    // Give the user 3 seconds to read the message, then force restart and install
    setTimeout(() => {
        autoUpdater.quitAndInstall();
    }, 3000);
});