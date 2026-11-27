const vscode = require('vscode');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const FILE = '00-vscode-inline-input.py';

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
    vscode.window.showErrorMessage(`Inline Input setup failed: ${e.message}`);
  }
}

function send({ port, token, value }) {
  return new Promise((resolve, reject) => {
    if (!Number.isInteger(port) || port < 1024 || port > 65535) return reject(new Error('bad port'));
    const socket = net.connect(port, '127.0.0.1', () => socket.write(JSON.stringify({ token, value }) + '\n'));
    socket.setTimeout(3000, () => socket.destroy(new Error('timeout')));
    let reply = '';
    socket.on('data', (d) => (reply += d));
    socket.on('error', reject);
    socket.on('close', () => (reply === 'ok' ? resolve() : reject(new Error('no reply'))));
  });
}

function activate(context) {
  const messaging = vscode.notebooks.createRendererMessaging('inline-input-renderer');
  context.subscriptions.push(
    messaging.onDidReceiveMessage(async ({ editor, message }) => {
      try {
        await send(message);
      } catch {
        messaging.postMessage({ token: message.token, error: 'This input has expired. Run the cell again.' }, editor);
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
    })
  );
  autoInstall(context);
}

module.exports = { activate };
