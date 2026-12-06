const vscode = require('vscode');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const FILE = '00-vscode-inline-input.py';
const RENDERER_ID = 'inline-input-renderer';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let output;
const log = (text) => output && output.appendLine(`${new Date().toISOString()} ${text}`);

function startupFile() {
  const root = process.env.IPYTHONDIR || path.join(os.homedir(), '.ipython');
  return path.join(root, 'profile_default', 'startup', FILE);
}

function install(context) {
  const target = startupFile();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(context.extensionPath, 'python', 'inline_input.py'), target);
}

// Runs on every start unless the user chose Disable
function autoInstall(context, quiet) {
  if (context.globalState.get('disabled')) return;
  const fresh = !fs.existsSync(startupFile());
  try {
    install(context);
    if (fresh && !quiet) vscode.window.showInformationMessage('Inline Input is ready. Restart any running notebook kernel.');
  } catch (e) {
    log(`setup failed: ${e.message}`);
    vscode.window.showErrorMessage(`Inline Input setup failed: ${e.message}`);
  }
}

// One attempt. Rejects with .code and .wrote (true once the answer was written to the socket).
function sendOnce({ port, token, value }) {
  return new Promise((resolve, reject) => {
    let wrote = false, reply = '', finished = false;
    const finish = (code, text) => {
      if (finished) return;
      finished = true;
      socket.destroy();
      code ? reject(Object.assign(new Error(text || code), { code, wrote })) : resolve();
    };
    if (!Number.isInteger(port) || port < 1024 || port > 65535 || typeof value !== 'string') {
      return reject(Object.assign(new Error('bad message'), { code: 'BADMSG', wrote: false }));
    }
    const socket = net.connect({ port, host: '127.0.0.1' }, () =>
      socket.write(JSON.stringify({ token, value }) + '\n', () => (wrote = true)));
    socket.setTimeout(4000, () => finish('ETIMEDOUT'));
    socket.on('data', (d) => { reply += d; if (reply.startsWith('ok')) finish(); });
    socket.on('error', (e) => finish(e.code || 'ERROR', e.message));
    socket.on('close', () => finish(reply.startsWith('ok') ? null : 'REJECTED'));
  });
}

async function sendWithRetry(m) {
  let maybeDelivered = false, last;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await sendOnce(m);
      log(`delivered port=${m.port} attempt=${attempt}`);
      return;
    } catch (e) {
      last = e;
      maybeDelivered = maybeDelivered || e.wrote;
      log(`attempt ${attempt} failed port=${m.port} code=${e.code} wrote=${e.wrote}`);
      // Listener gone. If we already wrote our answer, the kernel took it and closed up.
      if (e.code === 'ECONNREFUSED') { if (maybeDelivered) return; break; }
      if (e.code === 'REJECTED' || e.code === 'BADMSG') break;
      await sleep(250 * attempt);
    }
  }
  throw last;
}

// The same answer can reach us twice (a double event, or two copies of the extension).
const sending = new Map();
const delivered = new Set();
function deliver(m) {
  if (delivered.has(m.token)) return Promise.resolve();
  if (sending.has(m.token)) return sending.get(m.token);
  const p = sendWithRetry(m)
    .then(() => {
      delivered.add(m.token);
      if (delivered.size > 200) delivered.delete(delivered.values().next().value);
    })
    .finally(() => sending.delete(m.token));
  sending.set(m.token, p);
  return p;
}

function describe(e) {
  if (e.code === 'ECONNREFUSED')
    return { fatal: true, error: 'The kernel is no longer waiting for this input (it was restarted, interrupted or has finished). Run the cell again.' };
  if (e.code === 'REJECTED' || e.code === 'BADMSG')
    return { fatal: true, error: 'This box belongs to an older run. Run the cell again.' };
  return { fatal: false, error: `Could not reach the kernel (${e.code}). Press Enter to retry. If it keeps failing, click Interrupt, then run the cell again.` };
}

function warnAboutDuplicates(context) {
  const self = context.extension && context.extension.id;
  const others = (vscode.extensions.all || []).filter((x) => x.id !== self &&
    ((x.packageJSON && x.packageJSON.contributes && x.packageJSON.contributes.notebookRenderer) || []).some((r) => r.id === RENDERER_ID));
  if (others.length) {
    log(`duplicate copies: ${others.map((x) => x.id).join(', ')}`);
    vscode.window.showWarningMessage(`Another copy of Inline Input is installed (${others.map((x) => x.id).join(', ')}). Uninstall it to avoid errors.`);
  }
}

function activate(context) {
  output = vscode.window.createOutputChannel('Inline Input');
  const messaging = vscode.notebooks.createRendererMessaging(RENDERER_ID);
  context.subscriptions.push(
    output,
    messaging.onDidReceiveMessage(async ({ editor, message }) => {
      try {
        await deliver(message);
      } catch (e) {
        log(`failed port=${message.port} code=${e.code} ${e.message}`);
        messaging.postMessage({ token: message.token, ...describe(e) }, editor);
      }
    }),
    vscode.commands.registerCommand('inlineInput.enable', async () => {
      await context.globalState.update('disabled', false);
      autoInstall(context, true);
      vscode.window.showInformationMessage('Inline Input enabled. Restart the notebook kernel.');
    }),
    vscode.commands.registerCommand('inlineInput.disable', async () => {
      await context.globalState.update('disabled', true);
      fs.rmSync(startupFile(), { force: true });
      vscode.window.showInformationMessage('Inline Input disabled. Restart the notebook kernel.');
    }),
    vscode.commands.registerCommand('inlineInput.showLog', () => output.show())
  );
  warnAboutDuplicates(context);
  autoInstall(context);
}

module.exports = { activate };
