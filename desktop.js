// The Desktop renderer exposes local sidebar rows independently of the CH Web shell.
define({
  activate(api) {
    let binding, configured;
    function bind(values) {
      const value = values.localShortcut ?? 'Ctrl+Shift+Space';
      if (configured === value) return;
      configured = value;
      binding = undefined;
      if (value === 'Ctrl+Shift+Space') {
        binding = { code: 'Space', ctrlKey: true, shiftKey: true, metaKey: false, altKey: false };
        return;
      }
      api.backend
        .invoke('binding', { value })
        .then((result) => {
          if (configured === value) binding = result;
        })
        .catch(() => {
          if (configured === value) configured = undefined;
        });
    }
    if (api.storage) {
      api.track(api.storage.onChange(bind));
      api.storage
        .get()
        .then((values) => {
          if (configured === undefined) bind(values);
        })
        .catch(() => {});
    } else bind({});
    window.addEventListener(
      'keydown',
      (event) => {
        if (
          !binding ||
          event.code !== binding.code ||
          event.isComposing ||
          event.keyCode === 229 ||
          event.repeat ||
          event.defaultPrevented ||
          event.ctrlKey !== binding.ctrlKey ||
          event.altKey !== binding.altKey ||
          event.shiftKey !== binding.shiftKey ||
          event.metaKey !== binding.metaKey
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
