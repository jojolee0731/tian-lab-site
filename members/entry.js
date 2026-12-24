// A file: document cannot load the ES modules or fetch the workspace configuration.
// This small classic script also works when the checkout is opened directly.
(() => {
  const caption = document.getElementById('entry-status');
  const official = document.getElementById('entry-online');
  if (location.protocol === 'file:') {
    caption.textContent = '正在转到官网。若页面没有跳转，请点击右侧链接。';
    // Never forward a local path, a query string, or an untrusted fragment.
    location.replace(official.href);
    return;
  }

  caption.textContent = '正在连接工作台…';
  official.hidden = true;
  function offerRetry() {
    if (!caption.isConnected) return; // A normal startup replaces the notice.
    caption.textContent = '工作台还没有加载完成。请检查网络后重试。';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = '重新连接';
    retry.addEventListener('click', () => location.reload());
    caption.replaceWith(caption.textContent + ' ', retry);
  }
  const timer = setTimeout(offerRetry, 15000);
  import('./app.js?v=tools1').catch(() => {
    clearTimeout(timer);
    offerRetry();
  });
})();
