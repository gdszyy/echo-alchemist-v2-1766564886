export function showAmmoErrorDialog({ diagnostic }) {
    document.getElementById('ammo-error-dialog')?.remove();
    const dialog = document.createElement('dialog');
    dialog.id = 'ammo-error-dialog';
    dialog.setAttribute('aria-labelledby', 'ammo-error-title');
    const title = document.createElement('h2');
    title.id = 'ammo-error-title';
    title.textContent = '弹仓无法继续';
    const status = document.createElement('p');
    status.setAttribute('aria-live', 'polite');
    status.textContent = '没有可用配方。请复制这份记录，以便定位出错的装填操作。';
    const report = document.createElement('textarea');
    report.readOnly = true;
    report.setAttribute('aria-label', '弹仓故障记录');
    report.value = diagnostic;
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.textContent = '复制记录';
    copy.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(diagnostic);
            status.textContent = '记录已复制。';
        } catch {
            report.focus();
            report.select();
            report.setSelectionRange(0, report.value.length);
            status.textContent = '已选中记录。请用系统复制菜单，或按 Ctrl+C / ⌘C。';
        }
    });
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '关闭';
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    dialog.append(title, status, report, copy, close);
    document.body.append(dialog);
    dialog.showModal();
}
