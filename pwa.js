if ('serviceWorker' in navigator && location.protocol === 'https:') addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
// Tell the person if someone tried the wrong passphrase while GRO was locked.
if (window.GROVault && GROVault.missed > 0) setTimeout(() => toast(GROVault.missed + ' wrong passphrase attempt' + (GROVault.missed > 1 ? 's' : '') + ' since you last opened GRO. See Settings > Security.'), 600);
