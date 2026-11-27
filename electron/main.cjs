const { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } = require('electron');
const fs = require('fs');
const http = require('http');
const https = require('https');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'atelion',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

const distDir = path.join(__dirname, '..', 'dist');
let mainWindow = null;

// Background Model Downloader State (continues when minimized to desktop)
let activeRequest = null;
let downloadState = {
  downloading: false,
  progress: 0,
  downloaded: 0,
  total: 0,
  error: null,
};

function getModelPaths() {
  const dir = path.join(app.getPath('userData'), 'models');
  return {
    dir,
    finalPath: path.join(dir, 'atelier-v3.bin'),
    partPath: path.join(dir, 'atelier-v3.bin.part'),
  };
}

function getModelStatus() {
  const { finalPath } = getModelPaths();
  const installed = fs.existsSync(finalPath) && fs.statSync(finalPath).size > 100000;
  return {
    installed,
    sizeBytes: installed ? fs.statSync(finalPath).size : 0,
    downloading: downloadState.downloading,
    progress: downloadState.progress,
    downloaded: downloadState.downloaded,
    total: downloadState.total,
    error: downloadState.error,
  };
}

function emitModelProgress(extra = {}) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('model:progress', { ...getModelStatus(), ...extra });
  }
}

function startBackgroundDownload(urlStr, hops = 0) {
  if (hops > 5) {
    downloadState = { downloading: false, progress: 0, downloaded: 0, total: 0, error: 'Too many redirects' };
    emitModelProgress({ state: 'error' });
    return;
  }

  const { dir, finalPath, partPath } = getModelPaths();
  fs.mkdirSync(dir, { recursive: true });

  if (hops === 0) {
    if (activeRequest) return;
    downloadState = { downloading: true, progress: 0, downloaded: 0, total: 0, error: null };
    emitModelProgress({ state: 'downloading' });
  }

  const client = urlStr.startsWith('https:') ? https : http;
  const req = client.get(urlStr, { headers: { 'User-Agent': 'Atelion-Desktop/2.0' } }, (res) => {
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      res.resume();
      activeRequest = null;
      startBackgroundDownload(res.headers.location, hops + 1);
      return;
    }
    if (res.statusCode < 200 || res.statusCode >= 300) {
      res.resume();
      activeRequest = null;
      downloadState = {
        downloading: false,
        progress: 0,
        downloaded: 0,
        total: 0,
        error: `HTTP ${res.statusCode}`,
      };
      emitModelProgress({ state: 'error' });
      return;
    }

    const total = Number(res.headers['content-length'] || 0);
    downloadState.total = total;
    const out = fs.createWriteStream(partPath);
    let lastEmit = 0;

    res.on('data', (chunk) => {
      out.write(chunk);
      downloadState.downloaded += chunk.length;
      downloadState.progress = total > 0 ? Math.min(99, Math.round((downloadState.downloaded * 100) / total)) : 0;
      const now = Date.now();
      if (now - lastEmit >= 120) {
        lastEmit = now;
        emitModelProgress({ state: 'downloading' });
      }
    });

    res.on('end', () => {
      out.end(() => {
        activeRequest = null;
        if (!downloadState.downloading) {
          try { fs.unlinkSync(partPath); } catch {}
          return;
        }
        try {
          if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
          fs.renameSync(partPath, finalPath);
          downloadState = {
            downloading: false,
            progress: 100,
            downloaded: fs.statSync(finalPath).size,
            total: fs.statSync(finalPath).size,
            error: null,
          };
          emitModelProgress({ state: 'ready' });
        } catch (err) {
          downloadState = { downloading: false, progress: 0, downloaded: 0, total: 0, error: err.message };
          emitModelProgress({ state: 'error' });
        }
      });
    });

    res.on('error', (err) => {
      out.destroy();
      try { fs.unlinkSync(partPath); } catch {}
      activeRequest = null;
      downloadState = { downloading: false, progress: 0, downloaded: 0, total: 0, error: err.message };
      emitModelProgress({ state: 'error' });
    });
  });

  req.on('error', (err) => {
    try { fs.unlinkSync(partPath); } catch {}
    activeRequest = null;
    if (downloadState.downloading) {
      downloadState = { downloading: false, progress: 0, downloaded: 0, total: 0, error: err.message };
      emitModelProgress({ state: 'error' });
    }
  });

  activeRequest = req;
}

function cancelBackgroundDownload() {
  downloadState = { downloading: false, progress: 0, downloaded: 0, total: 0, error: null };
  if (activeRequest) {
    try { activeRequest.destroy(); } catch {}
    activeRequest = null;
  }
  const { partPath } = getModelPaths();
  try { if (fs.existsSync(partPath)) fs.unlinkSync(partPath); } catch {}
  emitModelProgress({ state: 'cancelled' });
}

// ---------------------------------------------------------------------------
// Live Markdown Vault + AI CLI Plugin Bridge (Claude Code / Antigravity / Codex / OpenCode)
// ---------------------------------------------------------------------------
let vaultDir = path.join(os.homedir(), 'AtelionVault');
let vaultWatcher = null;
let writingVault = false;

function getConfigStorePath() {
  return path.join(app.getPath('userData'), 'desktop-config.json');
}

function loadDesktopConfig() {
  try {
    const raw = fs.readFileSync(getConfigStorePath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed.vaultDir) vaultDir = parsed.vaultDir;
  } catch {}
}

function saveDesktopConfig() {
  try {
    fs.writeFileSync(getConfigStorePath(), JSON.stringify({ vaultDir }, null, 2), 'utf8');
  } catch {}
}

function noteSlug(note) {
  const safe = String(note.title || 'note')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${safe || 'note'}--${note.id}.md`;
}

function startVaultWatcher() {
  if (vaultWatcher) {
    try { vaultWatcher.close(); } catch {}
    vaultWatcher = null;
  }
  fs.mkdirSync(vaultDir, { recursive: true });
  try {
    vaultWatcher = fs.watch(vaultDir, (_, filename) => {
      if (writingVault || !filename || !filename.endsWith('.md') || filename === 'AGENTS.md') return;
      const full = path.join(vaultDir, filename);
      if (!fs.existsSync(full)) return;
      try {
        const content = fs.readFileSync(full, 'utf8');
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('vault:externalChange', { filename, content });
        }
      } catch {}
    });
  } catch {}
}

function syncNotesToVault(notes) {
  fs.mkdirSync(vaultDir, { recursive: true });
  writingVault = true;
  try {
    const keep = new Set(['AGENTS.md']);
    for (const n of notes) {
      const fname = noteSlug(n);
      keep.add(fname);
      const lines = [
        '---',
        `id: ${n.id}`,
        `title: ${n.title || 'Без названия'}`,
        `tags: [${(n.tags || []).join(', ')}]`,
        '---',
        '',
        `# ${n.icon || ''} ${n.title || 'Без названия'}`.trim(),
        '',
      ];
      for (const b of n.blocks || []) {
        if (b.type === 'h1') lines.push(`# ${b.content}`);
        else if (b.type === 'h2') lines.push(`## ${b.content}`);
        else if (b.type === 'h3') lines.push(`### ${b.content}`);
        else if (b.type === 'todo') lines.push(`- [${b.checked ? 'x' : ' '}] ${b.content}`);
        else if (b.type === 'bullet') lines.push(`- ${b.content}`);
        else if (b.type === 'quote') lines.push(`> ${b.content}`);
        else if (b.type === 'code') lines.push(`\`\`\`${b.lang || ''}\n${b.content}\n\`\`\``);
        else if (b.type === 'callout') lines.push(`> ${b.icon || '✨'} ${b.content}`);
        else if (b.type === 'divider') lines.push('---');
        else if (b.type === 'table' && Array.isArray(b.rows) && b.rows.length > 0) {
          const esc = (c) => String(c ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>').trim() || ' ';
          const width = Math.max(1, ...b.rows.map((r) => (Array.isArray(r) ? r.length : 0)));
          const row = (r) => `| ${Array.from({ length: width }, (_, i) => esc((r || [])[i])).join(' | ')} |`;
          lines.push(row(b.rows[0]), `| ${Array.from({ length: width }, () => '---').join(' | ')} |`, ...b.rows.slice(1).map(row));
        }
        else lines.push(b.content || '');
        lines.push('');
      }
      fs.writeFileSync(path.join(vaultDir, fname), lines.join('\n'), 'utf8');
    }

    const agentsDoc = [
      '# Atelion Knowledge Vault',
      '',
      'Эта папка синхронизируется с приложением **Ателион (Atelion)** в реальном времени.',
      'Любые изменения или новые `.md` файлы автоматически подхватываются приложением.',
      '',
      '## Заметки в хранилище',
      ...notes.map((n) => `- [[${n.title || 'Без названия'}]] -> \`${noteSlug(n)}\``),
      '',
    ].join('\n');
    fs.writeFileSync(path.join(vaultDir, 'AGENTS.md'), agentsDoc, 'utf8');

    for (const existing of fs.readdirSync(vaultDir)) {
      if (existing.endsWith('.md') && existing.includes('--') && !keep.has(existing)) {
        try { fs.unlinkSync(path.join(vaultDir, existing)); } catch {}
      }
    }
  } finally {
    setTimeout(() => { writingVault = false; }, 180);
  }
}

function getMcpCommandSpec() {
  const mcpScript = path.join(__dirname, 'mcp-server.cjs');
  return {
    command: process.execPath,
    args: [mcpScript, '--vault', vaultDir],
    env: { ELECTRON_RUN_AS_NODE: '1' },
  };
}

function bindAgentMcp(target) {
  const home = os.homedir();
  const spec = getMcpCommandSpec();

  const patchJsonConfig = (filePath, rootKey) => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    let cfg = {};
    try {
      cfg = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {}
    if (!cfg[rootKey] || typeof cfg[rootKey] !== 'object') cfg[rootKey] = {};
    cfg[rootKey].atelion = spec;
    fs.writeFileSync(filePath, JSON.stringify(cfg, null, 2), 'utf8');
    return filePath;
  };

  if (target === 'antigravity') {
    const p = patchJsonConfig(path.join(home, '.gemini', 'antigravity', 'mcp_config.json'), 'mcpServers');
    return { ok: true, path: p, spec };
  }
  if (target === 'claude') {
    const p = patchJsonConfig(path.join(home, '.claude.json'), 'mcpServers');
    return { ok: true, path: p, spec };
  }
  if (target === 'opencode') {
    const p = patchJsonConfig(path.join(home, '.config', 'opencode', 'opencode.json'), 'mcp');
    return { ok: true, path: p, spec };
  }
  if (target === 'codex') {
    const codexPath = path.join(home, '.codex', 'config.toml');
    fs.mkdirSync(path.dirname(codexPath), { recursive: true });
    let raw = '';
    try { raw = fs.readFileSync(codexPath, 'utf8'); } catch {}
    const block = `\n[mcp_servers.atelion]\ncommand = "${spec.command.replace(/\\/g, '\\\\')}"\nargs = ${JSON.stringify(spec.args)}\nenv = { ELECTRON_RUN_AS_NODE = "1" }\n`;
    if (!raw.includes('[mcp_servers.atelion]')) {
      fs.writeFileSync(codexPath, raw + block, 'utf8');
    }
    return { ok: true, path: codexPath, spec };
  }
  return { ok: false, error: 'Unknown target' };
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 380,
    minHeight: 560,
    backgroundColor: '#F5EFE6',
    autoHideMenuBar: true,
    title: 'Ателион — Atelion',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });

  mainWindow.loadURL('atelion://app/index.html');

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  loadDesktopConfig();
  startVaultWatcher();

  protocol.handle('atelion', (request) => {
    const reqUrl = new URL(request.url);
    let relPath = decodeURIComponent(reqUrl.pathname || '/index.html');
    if (relPath === '/_local_model/atelier-v3.bin' || relPath === '/_local_model/atelier-v1.bin') {
      const { finalPath } = getModelPaths();
      if (fs.existsSync(finalPath)) {
        return net.fetch(pathToFileURL(finalPath).toString());
      }
      return new Response('Model not installed', { status: 404 });
    }
    if (relPath === '/' || relPath === '') {
      relPath = '/index.html';
    }
    const cleanRel = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
    let filePath = path.join(distDir, cleanRel);
    if (!filePath.startsWith(distDir)) {
      filePath = path.join(distDir, 'index.html');
    }
    return net.fetch(pathToFileURL(filePath).toString()).catch(() =>
      net.fetch(pathToFileURL(path.join(distDir, 'index.html')).toString())
    );
  });

  ipcMain.handle('model:status', () => getModelStatus());
  ipcMain.handle('model:startDownload', (_, url) => {
    startBackgroundDownload(url);
    return { ok: true };
  });
  ipcMain.handle('model:cancelDownload', () => {
    cancelBackgroundDownload();
    return { ok: true };
  });
  ipcMain.handle('model:delete', () => {
    cancelBackgroundDownload();
    const { finalPath } = getModelPaths();
    try { if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath); } catch {}
    return getModelStatus();
  });

  ipcMain.handle('vault:getInfo', () => ({
    vaultDir,
    mcpSpec: getMcpCommandSpec(),
  }));
  ipcMain.handle('vault:chooseFolder', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: vaultDir,
    });
    if (!res.canceled && res.filePaths[0]) {
      vaultDir = res.filePaths[0];
      saveDesktopConfig();
      startVaultWatcher();
    }
    return { vaultDir, mcpSpec: getMcpCommandSpec() };
  });
  ipcMain.handle('vault:openFolder', () => shell.openPath(vaultDir));
  ipcMain.handle('vault:syncNotes', (_, notes) => {
    syncNotesToVault(Array.isArray(notes) ? notes : []);
    return { ok: true, vaultDir };
  });
  ipcMain.handle('agent:bindMcp', (_, target) => bindAgentMcp(target));

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
