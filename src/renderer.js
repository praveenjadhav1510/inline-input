export function activate(context) {
  const pending = new Map(); // token -> show error
  context.onDidReceiveMessage?.((m) => pending.get(m.token)?.(m));
  return {
    renderOutputItem(item, element) {
      const data = item.json();
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;' +
        'font-family:var(--vscode-editor-font-family,monospace);white-space:pre-wrap';
      const label = document.createElement('span');
      label.textContent = data.prompt;
      row.append(label);
      element.replaceChildren(row);
      if (data.done) {
        const value = document.createElement('span');
        value.textContent = data.value ?? '(cancelled)';
        row.append(value);
        return;
      }
      const field = document.createElement('input');
      field.setAttribute('aria-label', data.prompt || 'input');
      field.style.cssText = 'flex:1;min-width:150px;max-width:420px;padding:3px 6px;font:inherit;' +
        'background:var(--vscode-input-background,#fff);color:var(--vscode-input-foreground,#000);' +
        'border:1px solid var(--vscode-focusBorder,#007acc)';
      const error = document.createElement('span');
      error.style.color = 'var(--vscode-errorForeground,#c00)';
      row.append(field, error);
      pending.set(data.token, (m) => {
        error.textContent = m.error;
        if (m.fatal) { field.disabled = true; pending.delete(data.token); }
        else { field.disabled = false; field.focus(); }
      });
      field.addEventListener('keydown', (e) => {
        e.stopPropagation(); // keep notebook shortcuts from firing while typing
        if (e.key !== 'Enter' || e.isComposing) return;
        field.disabled = true;
        error.textContent = '';
        context.postMessage({ port: data.port, token: data.token, value: field.value });
      });
      setTimeout(() => field.focus(), 50);
    },
  };
}
