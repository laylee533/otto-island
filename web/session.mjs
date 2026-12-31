// CH's Web shell has its own read markers, including for non-Codex harnesses.
export function activate(api) {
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
  const plan = api.storage ? watchPlan(api) : undefined;
  if (api.storage) {
    function settings(values) {
      bind(values);
      plan.settings(values);
    }
    api.track(api.storage.onChange(settings));
    api.storage
      .get()
      .then((values) => {
        if (configured === undefined) settings(values);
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
  const current = () => api.session.getActive();
  const initial = current();
  let selected = initial?.id;
  let running = initial?.running;

  function opened(session) {
    if (
      !session?.id ||
      session.isRemote ||
      session.isBlank ||
      session.running ||
      document.hidden ||
      !document.hasFocus()
    )
      return;
    api.backend.invoke('opened', { threadId: session.id }).catch(() => {
      if (!api.signal.aborted) console.warn('Otto Island could not dismiss the completed session');
    });
  }
  api.track(
    api.session.onChange((session) => {
      // A title update or the end of a turn in the current view isn't a navigation.
      const switched = selected !== session?.id;
      if (switched || running !== session?.running) {
        plan?.bind();
        if (session?.id && !session.isRemote && (session.running || !switched)) {
          // Wake the activity reader. Only host snapshots decide whether to pop up.
          api.backend.invoke('refresh', {}).catch(() => {});
        }
      }
      running = session?.running;
      if (!switched) return;
      selected = session?.id;
      opened(session);
    }),
  );
  const resume = () => opened(current());
  window.addEventListener('focus', resume, { signal: api.signal });
  document.addEventListener('visibilitychange', resume, { signal: api.signal });
  opened(initial);
}

// Read only CH's task dock, never arbitrary progress bars in a message or another pane.
function watchPlan(api) {
  let frame,
    retry,
    last,
    sessionId,
    enabled = false;
  const observer = new MutationObserver(schedule);
  function schedule() {
    if (!frame && enabled) frame = requestAnimationFrame(() => sync());
  }
  function sync(canRetry = true) {
    frame = undefined;
    if (api.signal.aborted || !enabled) return;
    const session = api.session.getActive();
    if (!session || session.id !== sessionId || !session.running || session.isRemote) return;
    const roots = document.querySelectorAll('[data-cx-region="conversation"]');
    if (roots.length !== 1) return;
    const dock = roots[0].querySelector('[data-todo-dock]');
    const bar = dock?.querySelector('[role="progressbar"][aria-valuenow][aria-valuemax]');
    if (!bar) return;
    const done = Number(bar.getAttribute('aria-valuenow'));
    const total = Number(bar.getAttribute('aria-valuemax'));
    const current =
      dock.querySelector('li[data-status="in_progress"]') ||
      dock.querySelector('button [data-status="in_progress"]')?.nextElementSibling;
    const step = current?.textContent?.trim().slice(0, 100) || '';
    const key = JSON.stringify([sessionId, done, total, step]);
    if (last === key) return;
    last = key;
    clearTimeout(retry);
    api.backend
      .invoke('plan', { threadId: sessionId, done, total, step })
      .then((accepted) => {
        if (!accepted && canRetry && last === key && !api.signal.aborted) {
          // The first UI update can precede the backend's idle activity check.
          retry = setTimeout(() => {
            if (last === key) {
              last = undefined;
              sync(false);
            }
          }, 3200);
        }
      })
      .catch(() => {
        if (last === key) last = undefined;
      });
  }
  function stop() {
    observer.disconnect();
    cancelAnimationFrame(frame);
    clearTimeout(retry);
    frame = last = sessionId = undefined;
  }
  function bind() {
    stop();
    if (!enabled || api.signal.aborted) return;
    const session = api.session.getActive();
    if (!session?.running || session.isRemote || session.isBlank) return;
    sessionId = session.id;
    // Bind after CH has replaced the previous conversation's composer.
    frame = requestAnimationFrame(() => {
      frame = undefined;
      const regions = document.querySelectorAll('[data-cx-region="conversation"]');
      if (regions.length !== 1) return;
      const region = regions[0];
      const scope =
        region.querySelector('[data-slot="conversation.input.dock"]') ||
        region.querySelector('[data-composer-dock]')?.parentElement;
      if (!scope) return;
      observer.observe(scope, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['aria-valuenow', 'aria-valuemax', 'data-status'],
      });
      sync();
    });
  }
  function settings(values) {
    enabled = values.preview !== false;
    bind();
  }
  api.track(stop);
  return { bind, settings };
}
