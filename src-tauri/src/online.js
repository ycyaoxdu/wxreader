(() => {
  if (location.origin !== 'https://weread.qq.com') return;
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
