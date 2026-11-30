'use strict';

const vscode = acquireVsCodeApi();

function fitDailySummary(summary) {
  const row = summary.querySelector('.daily-number');
  if (!row) return;
  row.classList.remove('compact', 'hide-extra-label', 'wrap');
  if (row.scrollWidth > row.clientWidth) row.classList.add('compact');
  if (row.scrollWidth > row.clientWidth) row.classList.add('hide-extra-label');
  if (row.scrollWidth > row.clientWidth) row.classList.add('wrap');
}

const summaryObserver = new ResizeObserver((entries) => {
  for (const entry of entries) fitDailySummary(entry.target);
});
document.querySelectorAll('.daily-summary').forEach(summary => summaryObserver.observe(summary));

document.addEventListener('click', (event) => {
  if (event.target instanceof Element && event.target.closest('[data-action="refresh"]')) {
    vscode.postMessage({ type: 'refresh' });
  }
});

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
