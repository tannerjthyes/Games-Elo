export const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function showToast(msg, type = 'info') {
  const c = document.getElementById('toast-container');
  const styles = {
    success: 'border-emeraldOk/50 bg-[#0e211b] text-emerald-200',
    error: 'border-redAgent/50 bg-[#241215] text-red-200',
    warning: 'border-goldIntel/50 bg-[#241c0e] text-amber-200',
    info: 'border-slate-600 bg-surface text-slate-200',
  };
  const el = document.createElement('div');
  el.className = `pointer-events-auto px-4 py-3 rounded-xl border shadow-xl text-xs font-medium transition-all ${styles[type] || styles.info}`;
  el.textContent = msg;
  c.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 300);
  }, 3200);
}

export function openConfirm(title, msg, onOk, extraHtml = '') {
  const modal = document.getElementById('confirm-modal');
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-message').innerHTML = esc(msg) + extraHtml;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  const close = () => {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  };
  document.getElementById('confirm-cancel').onclick = close;
  document.getElementById('confirm-ok').onclick = async () => {
    await onOk();
    close();
  };
}
