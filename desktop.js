// The Desktop renderer exposes local sidebar rows independently of the CH Web shell.
define({
  activate(api) {
    window.addEventListener(
      'keydown',
      (event) => {
        if (
          event.code !== 'Space' ||
          !event.ctrlKey ||
          !event.shiftKey ||
          event.metaKey ||
          event.altKey ||
          event.isComposing ||
          event.repeat ||
          event.defaultPrevented
        )
          return;
        event.preventDefault();
        api.backend.invoke('compose', {}).catch(() => {});
      },
      { signal: api.signal },
    );
    const attribute = 'data-app-action-sidebar-thread-active';
    const active = '[' + attribute + '="true"]';
    let localRows = [];
    let selected;
    function sync() {
      const row = localRows.find(
        ({ element }) => element.matches(active) || element.querySelector(active),
      );
      const id = document.hidden || !document.hasFocus() ? undefined : row?.threadId;
      if (selected === id) return;
      selected = id;
      if (id)
        api.backend.invoke('opened', { threadId: id }).catch(() => {
          if (!api.signal.aborted) console.warn('Otto Island could not dismiss the completed session');
        });
    }
    const observer = new MutationObserver(sync);
    api.sidebar.observeRows((rows) => {
      observer.disconnect();
      localRows = rows.filter((row) => row.isLocal && row.threadId);
      for (const { element } of localRows) {
        observer.observe(element, { subtree: true, attributes: true, attributeFilter: [attribute] });
      }
      sync();
    });
    api.track(() => observer.disconnect());
    window.addEventListener('focus', sync, { signal: api.signal });
    window.addEventListener(
      'blur',
      () => {
        selected = undefined;
      },
      { signal: api.signal },
    );
    document.addEventListener('visibilitychange', sync, { signal: api.signal });
  },
});
