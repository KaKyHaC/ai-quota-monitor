'use strict';

const vscode = acquireVsCodeApi();

document.addEventListener('change', (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || input.type !== 'checkbox') return;
  vscode.postMessage({
    type: 'setStatusVisibility',
    provider: input.dataset.provider,
    groupId: input.dataset.group,
    visible: input.checked
  });
});
