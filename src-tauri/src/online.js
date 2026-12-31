(() => {
  if (location.origin !== 'https://weread.qq.com') return;
  const background = document.createElement('style');
  background.textContent = __BACKGROUND_CSS__;
  window.addEventListener('wx-background', ({ detail: [transparency, protection] }) => {
    const root = document.documentElement;
    if (transparency === 0) {
      background.remove();
      root.style.removeProperty('--wx-opacity');
      root.style.removeProperty('--wx-protection');
      return;
    }
    root.style.setProperty('--wx-opacity', 100 - transparency + '%');
    root.style.setProperty('--wx-protection', protection + '%');
    if (!background.isConnected) document.head.append(background);
  });

  const style = document.createElement('style');
  style.textContent = __COMPACT_CSS__;
  document.addEventListener('DOMContentLoaded', () => {
    if (sessionStorage.getItem('wx-layout') !== 'original') document.head.append(style);
  });
  window.addEventListener('wx-toggle-compact', () => {
    if (style.isConnected) style.remove();
    else document.head.append(style);
    sessionStorage.setItem('wx-layout', style.isConnected ? 'compact' : 'original');
  });
})();
