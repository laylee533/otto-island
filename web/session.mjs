// CH's Web shell has its own read markers, including for non-Codex harnesses.
export function activate(api) {
  const current = () => api.session.getActive();
  let selected = current()?.id;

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
      if (!api.signal.aborted) console.warn('Session Island could not dismiss the completed session');
    });
  }
  api.track(
    api.session.onChange((session) => {
      // A title update or the end of a turn in the current view isn't a navigation.
      if (selected === session?.id) return;
      selected = session?.id;
      opened(session);
    }),
  );
  const resume = () => opened(current());
  window.addEventListener('focus', resume, { signal: api.signal });
  document.addEventListener('visibilitychange', resume, { signal: api.signal });
  opened(current());
}
