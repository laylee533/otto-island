// JavaScript for Automation, hosted by the system /usr/bin/osascript.
// The editor loads the same per-activation loopback page as the standard window.
ObjC.import('AppKit');
ObjC.import('QuartzCore');
ObjC.import('Carbon');
let shortcut, registration, editor, editorUrl, webView;
const hotKeyPressed = 6;
ObjC.registerSubclass({
  name: 'OttoPanel',
  superclass: 'NSPanel',
  methods: {
    canBecomeKeyWindow: { types: ['bool', []], implementation: () => !!editor },
  },
});
const app = $.NSApplication.sharedApplication;
app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
// Supply the standard edit actions for the WebKit responder in this menu-less app.
const menu = $.NSMenu.alloc.initWithTitle('Otto Island');
const editMenu = $.NSMenu.alloc.initWithTitle('Edit');
const editItem = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent('Edit', $(), '');
for (const [key, command] of [
  ['a', 'selectAll:'],
  ['x', 'cut:'],
  ['c', 'copy:'],
  ['v', 'paste:'],
  ['z', 'undo:'],
  ['Z', 'redo:'],
]) {
  editMenu.addItem($.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(command, command, key));
}
editItem.submenu = editMenu;
menu.addItem(editItem);
app.mainMenu = menu;
const input = $.NSFileHandle.fileHandleWithStandardInput;
const output = $.NSFileHandle.fileHandleWithStandardOutput;
const center = $.NSNotificationCenter.defaultCenter;
const rect = $.NSMakeRect;
const panel = $.OttoPanel.alloc.initWithContentRectStyleMaskBackingDefer(
  rect(0, 0, 316, 30),
  $.NSWindowStyleMaskNonactivatingPanel,
  $.NSBackingStoreBuffered,
  false,
);
panel.floatingPanel = true;
panel.level = $.NSStatusWindowLevel;
panel.collectionBehavior =
  $.NSWindowCollectionBehaviorCanJoinAllSpaces |
  $.NSWindowCollectionBehaviorFullScreenAuxiliary |
  $.NSWindowCollectionBehaviorStationary |
  $.NSWindowCollectionBehaviorIgnoresCycle;
panel.hidesOnDeactivate = false;
panel.opaque = false;
panel.backgroundColor = $.NSColor.clearColor;
panel.hasShadow = false;
panel.acceptsMouseMovedEvents = true;
panel.movable = false;
panel.releasedWhenClosed = false;
const root = panel.contentView;
root.wantsLayer = true;
const reduceMotion = () => $.NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceMotion;
// Bridge CGColor as an object so JXA preserves it inside the layer's NSArray.
ObjC.bindFunction('CGColorCreateGenericRGB', ['id', ['double', 'double', 'double', 'double']]);
const black = $.CGColorCreateGenericRGB(0, 0, 0, 1);
const clear = $.CGColorCreateGenericRGB(0, 0, 0, 0);
const gradient = $.NSMutableArray.array;
gradient.addObject(clear);
gradient.addObject(black);
gradient.addObject(black);
gradient.addObject(clear);
const reveal = $.CALayer.layer;
reveal.setValueForKey(black, 'backgroundColor');
reveal.anchorPoint = $.CGPointMake(0.5, 1);
reveal.maskedCorners = $.kCALayerMinXMinYCorner | $.kCALayerMaxXMinYCorner;
reveal.cornerRadius = 15;
root.layer.mask = reveal;
let closing, editorResize;

// The header and clip share a timing curve, including when hover reverses mid-flight.
const fadeOut = 0.07;
function transition(layer, key, from, to, duration, delay = 0) {
  const animation = $.CABasicAnimation.animationWithKeyPath(key);
  animation.fromValue = from;
  animation.toValue = to;
  animation.duration = duration;
  animation.timingFunction = $.CAMediaTimingFunction.functionWithControlPoints(0.25, 0.72, 0.3, 1);
  if (delay) animation.beginTime = $.CACurrentMediaTime() + delay;
  animation.fillMode = $.kCAFillModeBoth;
  animation.removedOnCompletion = expanded || !delay;
  layer.addAnimationForKey(animation, key);
}
function resizeMask(width, height, duration) {
  const live = reveal.presentationLayer;
  const previous = live.isNil() ? reveal.bounds.size : live.bounds.size;
  $.CATransaction.begin;
  $.CATransaction.setDisableActions(true);
  const canvas = root.bounds.size;
  reveal.position = $.CGPointMake(canvas.width / 2, canvas.height);
  reveal.bounds = rect(0, 0, width, height);
  const heading = [title, ...bars, count];
  const light = highlights.get(count);
  if (light) heading.push(light);
  if (duration) {
    const delay = expanded ? 0 : fadeOut;
    transition(
      reveal,
      'bounds.size',
      $.NSValue.valueWithSize(previous),
      $.NSValue.valueWithSize(reveal.bounds.size),
      duration,
      delay,
    );
    for (const item of heading) {
      const side = item === count || item === light ? -1 : 1;
      const start = (side * (canvas.width - previous.width)) / 2;
      const end = (side * (canvas.width - width)) / 2;
      transition(item.layer, 'transform.translation.x', $(start), $(end), duration, delay);
    }
    const liveList = drawer.layer.presentationLayer;
    const opacity = liveList.isNil() || liveList.hidden ? 0 : liveList.opacity;
    drawer.alphaValue = expanded ? 1 : 0;
    transition(
      drawer.layer,
      'opacity',
      $(opacity),
      $(drawer.alphaValue),
      expanded ? 0.14 : fadeOut,
      expanded ? 0.06 : 0,
    );
  } else {
    reveal.removeAnimationForKey('bounds.size');
    for (const item of heading) item.layer.removeAnimationForKey('transform.translation.x');
    drawer.layer.removeAnimationForKey('opacity');
    drawer.alphaValue = expanded ? 1 : 0;
  }
  $.CATransaction.commit;
}

// Core Animation moves the highlight across the glyphs without a JS frame loop.
const highlights = new WeakMap();
function shine(label, running) {
  let light = highlights.get(label);
  if (!running || reduceMotion()) {
    if (light) {
      light.removeFromSuperview;
      highlights.delete(label);
    }
    return;
  }
  if (light) {
    light.stringValue = label.stringValue;
    if ($.NSEqualRects(light.frame, label.frame)) return;
  } else {
    light = $.NSTextField.labelWithString(label.stringValue);
    light.font = label.font;
    light.alignment = label.alignment;
    light.textColor = color(0xf4fffc).colorWithAlphaComponent(0.58);
    light.wantsLayer = true;
    label.superview.addSubviewPositionedRelativeTo(light, $.NSWindowAbove, label);
    highlights.set(label, light);
  }
  light.frame = label.frame;
  const mask = $.CAGradientLayer.layer;
  const width = 26;
  mask.frame = rect(-width, 0, width, label.bounds.size.height);
  mask.colors = gradient;
  mask.locations = $([0, 0.4, 0.6, 1]);
  mask.startPoint = $.CGPointMake(0, 0.35);
  mask.endPoint = $.CGPointMake(1, 0.65);
  const sweep = $.CABasicAnimation.animationWithKeyPath('transform.translation.x');
  const right = label.alignment === $.NSTextAlignmentRight;
  const textWidth = Math.min(label.bounds.size.width, label.intrinsicContentSize.width + 4);
  const start = right ? label.bounds.size.width - textWidth : 0;
  sweep.fromValue = $(start);
  sweep.toValue = $(start + textWidth + width + 12);
  sweep.duration = 2.4;
  sweep.repeatCount = 1e9;
  mask.addAnimationForKey(sweep, 'shine');
  light.layer.mask = mask;
}
const colors = {
  running: 0x68e3c3,
  waiting: 0xffbf68,
  completed: 0x91baff,
  failed: 0xff8380,
  interrupted: 0xa7aebb,
};
function color(rgb) {
  return $.NSColor.colorWithSRGBRedGreenBlueAlpha(
    (rgb >> 16) / 255,
    ((rgb >> 8) & 255) / 255,
    (rgb & 255) / 255,
    1,
  );
}
function rounded(parent, fill, radius) {
  const item = $.NSBox.alloc.initWithFrame(rect(0, 0, 1, 1));
  item.boxType = $.NSBoxCustom;
  item.titlePosition = $.NSNoTitle;
  item.borderWidth = 0;
  item.contentViewMargins = $.NSMakeSize(0, 0);
  item.fillColor = color(fill);
  item.cornerRadius = radius;
  parent.addSubview(item);
  return item;
}
function label(parent, size, weight, rgb, right) {
  const item = $.NSTextField.labelWithString('');
  item.font = $.NSFont.systemFontOfSizeWeight(size, weight);
  item.textColor = color(rgb);
  item.lineBreakMode = $.NSLineBreakByTruncatingTail;
  item.maximumNumberOfLines = 1;
  if (right) item.alignment = $.NSTextAlignmentRight;
  parent.addSubview(item);
  return item;
}
function send(value) {
  output.writeData($(JSON.stringify(value) + '\n').dataUsingEncoding($.NSUTF8StringEncoding));
}
function registerShortcut(value) {
  const ref = Ref();
  const modifiers =
    (value.altKey ? $.optionKey : 0) |
    (value.shiftKey ? $.shiftKey : 0) |
    (value.ctrlKey ? $.controlKey : 0) |
    (value.metaKey ? $.cmdKey : 0);
  const code = $.RegisterEventHotKey(
    value.keyCode,
    modifiers,
    { signature: 0x4f74746f, id: 1 },
    $.GetApplicationEventTarget(),
    $.kEventHotKeyExclusive,
    ref,
  );
  return code === 0 ? ref : undefined;
}
function setShortcut(value) {
  if (value?.name === shortcut) return;
  if (registration) $.UnregisterEventHotKey(registration[0]);
  shortcut = value?.name;
  registration = value && registerShortcut(value);
  send({ shortcutReady: !!registration, shortcutName: shortcut });
}
let data,
  expanded = false,
  hovering = false,
  mini = false,
  sessions = [],
  focus,
  timer,
  leave,
  lastAlert = 0;
let rows = [],
  cards = [],
  names = {},
  tracking;
const body = rounded(root, 0x000000, 15);
const cap = rounded(root, 0x000000, 0);
const title = label(root, 12, $.NSFontWeightMedium, 0xffffff);
const count = label(root, 11, $.NSFontWeightSemibold, colors.running, true);
const bars = [9, 16, 12].map(() => rounded(root, colors.running, 1.5));
function meter(parent) {
  const track = rounded(parent, 0x41454d, 1.5);
  const fill = rounded(parent, colors.running, 1.5);
  return { track, fill };
}
function showPlan(bar, plan, tint, x, y, width) {
  bar.track.hidden = !plan;
  bar.fill.hidden = !plan || !plan.done;
  if (!plan) return;
  bar.track.frame = rect(x, y, width, 3);
  bar.fill.frame = rect(x, y, Math.max(1, Math.round((width * plan.done) / plan.total)), 3);
  bar.fill.fillColor = tint;
}
const summaryPlan = meter(root);
const drawer = $.NSView.alloc.initWithFrame(rect(0, 0, 1, 1));
root.addSubview(drawer);
const composeHeight = 30;
const footerHeight = composeHeight + 6;
const scroll = $.NSScrollView.alloc.initWithFrame(rect(0, 0, 1, 1));
for (const view of [title, count, ...bars, drawer]) view.wantsLayer = true;
scroll.drawsBackground = false;
scroll.hasVerticalScroller = true;
scroll.autohidesScrollers = true;
scroll.scrollerStyle = $.NSScrollerStyleOverlay;
const list = $.NSView.alloc.initWithFrame(rect(0, 0, 1, 1));
scroll.documentView = list;
drawer.addSubview(scroll);
function action(parent, index) {
  const button = $.NSButton.alloc.initWithFrame(rect(0, 0, 1, 1));
  button.bordered = false;
  button.transparent = true;
  button.tag = index;
  button.target = handler;
  button.action = 'openRow:';
  parent.addSubview(button);
  return button;
}
function writeButton(parent, index) {
  const button = action(parent, index);
  button.transparent = false;
  button.action = 'writeMessage:';
  button.font = $.NSFont.systemFontOfSizeWeight(12, $.NSFontWeightMedium);
  button.contentTintColor = color(0xd2d5de);
  return button;
}
const agentImages = new Map();
function card(index) {
  const view = rounded(list, 0x202329, 14);
  const icon = $.NSImageView.alloc.initWithFrame(rect(15, 69, 17, 17));
  icon.imageScaling = $.NSImageScaleProportionallyUpOrDown;
  view.addSubview(icon);
  const initial = label(view, 12, $.NSFontWeightSemibold, 0xd2d5de);
  initial.alignment = $.NSTextAlignmentCenter;
  initial.frame = rect(14, 68, 19, 18);
  const name = label(view, 14, $.NSFontWeightSemibold, 0xffffff);
  const badge = label(view, 12, $.NSFontWeightMedium, colors.running, true);
  const text = label(view, 13, $.NSFontWeightRegular, 0xd2d5de);
  text.maximumNumberOfLines = 2;
  text.cell.wraps = true;
  const sub = label(view, 11, $.NSFontWeightRegular, 0xa8afba);
  const clock = label(view, 11, $.NSFontWeightRegular, 0xa8afba, true);
  const progress = meter(view);
  const step = label(view, 11, $.NSFontWeightRegular, 0xd2d5de);
  const ratio = label(view, 11, $.NSFontWeightMedium, 0xd2d5de, true);
  const button = action(view, index);
  const reply = writeButton(view, index);
  return { view, icon, initial, name, badge, text, sub, clock, button, reply, progress, step, ratio };
}
function elapsed() {
  if (!expanded) return;
  rows.forEach((row, i) => {
    const ms = row.started ? Date.now() - row.started : row.duration;
    const seconds = Math.max(0, Math.round(ms / 1000));
    const value = Number.isFinite(ms)
      ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + '   ↗'
      : '↗';
    if (cards[i].clock.stringValue.js !== value) cards[i].clock.stringValue = value;
  });
}
function updateList(width, height) {
  const w = width - 16;
  const contentHeight = rows.length * 103 - 5;
  const wasTop = scroll.hidden
    ? 0
    : Number(list.frame.size.height) -
      Number(scroll.contentView.bounds.origin.y) -
      Number(scroll.contentView.bounds.size.height);
  drawer.frame = rect(0, 0, width, height + footerHeight);
  scroll.frame = rect(8, 8 + footerHeight, w, height - 8);
  composeButton.frame = rect(8, 8, w, composeHeight);
  composeButton.title = '+  ' + names.compose;
  composeButton.toolTip = names.compose;
  list.frame = rect(0, 0, w, contentHeight);
  while (cards.length > rows.length) cards.pop().view.removeFromSuperview;
  rows.forEach((row, index) => {
    if (!cards[index]) cards.push(card(index));
    const c = cards[index];
    c.view.frame = rect(0, contentHeight - index * 103 - 98, w, 98);
    const image = agentImages.get(row.icon);
    c.icon.hidden = !image;
    if (image) c.icon.image = image;
    c.initial.hidden = !!image || !row.initial;
    c.initial.stringValue = row.initial || '';
    const inset = image || row.initial ? 38 : 14;
    c.name.frame = rect(inset, 67, w - 110 - inset, 21);
    c.badge.frame = rect(w - 105, 68, 91, 19);
    c.text.maximumNumberOfLines = row.plan ? 1 : 2;
    c.text.frame = row.plan ? rect(14, 47, w - 28, 18) : rect(14, 28, w - 28, 36);
    const stepWidth = row.plan?.step ? Math.min(195, w / 2) : 0;
    c.step.frame = rect(14, 28, stepWidth, 16);
    c.step.stringValue = row.plan?.step || '';
    c.ratio.frame = rect(w - 79, 28, 65, 16);
    c.ratio.stringValue = row.plan ? row.plan.done + '/' + row.plan.total : '';
    showPlan(c.progress, row.plan, color(colors[row.state]), 16 + stepWidth, 34, w - 95 - stepWidth);
    const waiting = row.state === 'waiting';
    const label = waiting ? (row.tool === 'approval' ? names.review : names.answer) : names.reply;
    c.reply.title = waiting ? label : '↩';
    c.reply.toolTip = label;
    c.reply.font = $.NSFont.systemFontOfSizeWeight(waiting ? 12 : 16, $.NSFontWeightMedium);
    c.reply.contentTintColor = color(waiting ? colors.waiting : 0xd2d5de);
    const replyWidth = waiting ? Math.ceil(c.reply.intrinsicContentSize.width) + 10 : 30;
    c.reply.frame = rect(w - 102 - replyWidth, 4, replyWidth, 25);
    c.sub.frame = rect(14, 8, w - 120 - replyWidth, 17);
    c.clock.frame = rect(w - 104, 8, 90, 17);
    c.button.frame = rect(0, 0, w, 98);
    c.name.stringValue = row.title || (row.state === 'running' ? names.newChat : names.untitled);
    c.badge.stringValue = names[row.state];
    c.badge.textColor = color(colors[row.state]);
    shine(c.badge, row.state === 'running');
    const action = [names[row.tool], row.target].filter(Boolean).join(' · ');
    const context = [row.project, row.harness].filter(Boolean).join(' · ');
    const starting = row.state === 'running' && !row.progress && !action && !row.plan;
    const fallback = row.state === 'completed' ? names.finished : '';
    c.text.stringValue = row.progress || action || (starting ? names.starting : context || fallback);
    if (!row.plan && !row.progress) c.text.frame = rect(14, 38, w - 28, 20);
    shine(c.text, starting);
    c.button.toolTip = row.progress || row.title || '';
    c.sub.stringValue = row.progress ? action : action || starting ? context : '';
  });
  scroll.contentView.scrollToPoint(
    $.NSMakePoint(0, Math.max(0, contentHeight - height + 8 - Math.max(0, wasTop))),
  );
  elapsed();
  if (timer && !rows.some((row) => row.started)) {
    timer.invalidate;
    timer = null;
  }
  if (!timer && rows.some((row) => row.started))
    timer = $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(
      1,
      handler,
      'tick:',
      null,
      true,
    );
}
function layout(animate) {
  if (editor) {
    if (data.editorReady) layoutEditor();
    return;
  }
  if (!rows.length) return;
  if (closing && !expanded) return;
  if (closing) {
    closing.invalidate;
    closing = null;
  }
  const screen = $.NSScreen.screens.firstObject;
  const frame = screen.frame,
    area = screen.visibleFrame;
  const top = frame.origin.y + frame.size.height;
  const bar = Math.max(26, Number(screen.safeAreaInsets.top), top - area.origin.y - area.size.height);
  const left = screen.auxiliaryTopLeftArea,
    right = screen.auxiliaryTopRightArea;
  const gap = Math.max(0, right.origin.x - left.origin.x - left.size.width);
  const small = mini && !expanded;
  const width = expanded ? Math.max(432, gap + 214) : small ? gap + 84 : gap ? gap + 214 : 316;
  const extra = expanded ? Math.min(4, rows.length) * 103 + 3 + footerHeight : 0;
  const height = bar + extra;
  const motion = animate === true && !reduceMotion() && panel.frame.size.width >= 316;
  if (motion && !expanded) {
    const duration = 0.18;
    resizeMask(width, height, duration);
    closing = $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(
      duration + fadeOut,
      handler,
      'finishClose:',
      null,
      false,
    );
    return;
  }
  const waiting = sessions.filter((row) => row.state === 'waiting').length;
  const running = sessions.filter((row) => row.state === 'running').length;
  const summary = [];
  if (waiting) summary.push(waiting + ' ' + names.waiting);
  if (running && (!gap || !waiting)) summary.push(running + ' ' + names.running);
  const result = !['running', 'waiting'].includes(focus.state);
  const tint = color(colors[focus.state]);
  count.stringValue = small ? String(running) : result ? names[focus.state] : summary.join(' · ');
  count.textColor = tint;
  const countWidth = Math.ceil(count.intrinsicContentSize.width) + 12;
  count.frame = rect(width - countWidth - 17, extra + Math.round((bar - 16) / 2), countWidth, 16);
  shine(count, focus.state === 'running');
  title.hidden = gap > 0 || small;
  title.stringValue = expanded
    ? names.name
    : focus.title || (focus.state === 'running' ? names.newChat : names.untitled);
  const titleWidth = Math.max(1, width - countWidth - 66);
  const progress = !expanded && !title.hidden && focus.plan;
  title.frame = rect(40, extra + Math.round((bar - 18) / 2) + (progress ? 2 : 0), titleWidth, 18);
  showPlan(summaryPlan, progress, tint, 42, 4, Math.max(1, titleWidth - 4));
  bars.forEach((b, i) => {
    const h = [9, 16, 12][i];
    b.frame = rect(16 + i * 6, extra + Math.round((bar - h) / 2), 3, h);
    b.fillColor = tint;
  });
  body.frame = rect(0, 0, width, height);
  cap.frame = rect(0, height - 16, width, 16);
  header.frame = rect(0, extra, width, bar);
  if (expanded) updateList(width, extra - footerHeight);
  else {
    for (const c of cards) {
      shine(c.badge, false);
      shine(c.text, false);
    }
    if (timer) timer.invalidate;
    timer = null;
  }
  drawer.hidden = !expanded;
  scroll.hidden = !expanded;
  const target = rect(
    Math.round(frame.origin.x + (frame.size.width - width) / 2),
    top - height,
    width,
    height,
  );
  const resized = !$.NSEqualRects(panel.frame, target);
  if (resized) panel.setFrameDisplay(target, false);
  if (resized || motion || !panel.isVisible) resizeMask(width, height, motion ? 0.29 : 0);
  if (!panel.isVisible) panel.orderFrontRegardless;
}
function layoutEditor(animate = false) {
  if (editorResize) editorResize.invalidate;
  editorResize = null;
  const screen = $.NSScreen.screens.firstObject;
  const screenFrame = screen.frame;
  const extra = Number(screen.safeAreaInsets.top);
  const w = 432,
    editorHeight = data.editorHeight,
    h = editorHeight + extra;
  const previous = reveal.presentationLayer;
  const size = previous.isNil() ? reveal.bounds.size : previous.bounds.size;
  const motion = animate && panel.isVisible && !reduceMotion();
  const canvasHeight = motion ? Math.max(h, size.height) : h;
  panel.setFrameDisplay(
    rect(
      Math.round(screenFrame.origin.x + (screenFrame.size.width - w) / 2),
      screenFrame.origin.y + screenFrame.size.height - canvasHeight,
      w,
      canvasHeight,
    ),
    false,
  );
  body.frame = rect(0, 0, w, canvasHeight);
  cap.frame = rect(0, canvasHeight - 16, w, 16);
  editor.frame = rect(0, canvasHeight - h, w, editorHeight);
  resizeMask(w, h, 0);
  if (motion) {
    transition(
      reveal,
      'bounds.size',
      $.NSValue.valueWithSize(size),
      $.NSValue.valueWithSize(reveal.bounds.size),
      0.2,
    );
    transition(editor.layer, 'opacity', $(0.8), $(1), 0.15);
    if (canvasHeight > h)
      editorResize = $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(
        0.2,
        handler,
        'finishEditResize:',
        null,
        false,
      );
  }
}
function showEditor() {
  for (const item of [title, count, ...bars, header, drawer, summaryPlan.track, summaryPlan.fill])
    item.hidden = true;
  shine(count, false);
  layoutEditor(true);
  editor.alphaValue = 1;
  panel.makeKeyAndOrderFront(null);
  panel.makeFirstResponder(editor);
}
function edit(url, ready, returning) {
  if (editorUrl === url) {
    if (editor && ready && editor.alphaValue === 0) showEditor();
    return;
  }
  editorUrl = url;
  if (editorResize) editorResize.invalidate;
  editorResize = null;
  if (leave) leave.invalidate;
  if (closing) closing.invalidate;
  leave = closing = null;
  if (timer) timer.invalidate;
  timer = null;
  hovering = expanded = returning && sessions.length > 0;
  if (editor) {
    panel.makeFirstResponder($());
    panel.resignKeyWindow;
    editor.stopLoading;
    editor.removeFromSuperview;
    // Let WebKit clear the document on its own run loop. Releasing a WKWebView
    // during JXA garbage collection can crash while freeing its history items.
    editor.loadHTMLStringBaseURL('', $());
    editor = undefined;
  }
  if (!url) {
    for (const item of [count, ...bars, header]) item.hidden = false;
    return;
  }
  if (!webView) {
    ObjC.import('WebKit');
    const config = $.WKWebViewConfiguration.alloc.init;
    config.websiteDataStore = $.WKWebsiteDataStore.nonPersistentDataStore;
    webView = $.WKWebView.alloc.initWithFrameConfiguration(rect(0, 0, 432, data.editorHeight), config);
    webView.underPageBackgroundColor = color(0x111318);
  }
  editor = webView;
  editor.alphaValue = 0;
  editor.frame = rect(0, 0, 432, data.editorHeight);
  root.addSubview(editor);
  editor.loadRequest($.NSURLRequest.requestWithURL($.NSURL.URLWithString(url)));
}
function receive(snapshot) {
  const returning = !!data && snapshot.listRevision !== data.listRevision;
  data = snapshot;
  sessions = data.sessions;
  rows = sessions;
  names =
    data.strings[
      data.language === 'auto'
        ? $.NSLocale.preferredLanguages.firstObject.js.startsWith('zh')
          ? 'zh'
          : 'en'
        : data.language
    ];
  setShortcut(data.shortcut);
  edit(data.editor, data.editorReady, returning);
  if (!rows.length) {
    if (editor) return;
    if (timer) timer.invalidate;
    timer = null;
    if (hovering) send({ hovering: false });
    expanded = hovering = false;
    if (leave) leave.invalidate;
    if (closing) closing.invalidate;
    leave = closing = null;
    for (const c of cards) {
      shine(c.text, false);
      shine(c.badge, false);
      c.view.removeFromSuperview;
    }
    cards = [];
    shine(count, false);
    panel.orderOut(null);
    return;
  }
  const fresh = rows.filter((r) => r.alert > lastAlert);
  if (fresh.length) {
    lastAlert = Math.max(...fresh.map((r) => r.alert));
    if (data.sound) $.NSSound.soundNamed('Glass').play;
  }
  const previousFocus = focus?.id;
  if (editor) return;
  focus =
    rows.find((r) => r.id === data.focusId) ||
    rows.find((r) => r.state === 'waiting') ||
    fresh[0] ||
    rows.find((r) => r.alert === lastAlert && r.state === 'completed') ||
    rows[0];
  const popup = !hovering && sessions.find((row) => row.id === data.popupId);
  const wasExpanded = expanded;
  mini = !!data.mini && !hovering;
  if (popup) rows = [popup];
  if (popup && leave) leave.invalidate;
  if (!hovering) expanded = !!popup;
  const animate = wasExpanded !== expanded;
  if (
    !animate &&
    !expanded &&
    !mini &&
    previousFocus &&
    previousFocus !== focus.id &&
    !reduceMotion()
  ) {
    transition(title.layer, 'opacity', $(0.4), $(1), 0.17);
    transition(title.layer, 'transform.translation.y', $(-3), $(0), 0.17);
  }
  if (animate && !panel.isVisible && expanded) {
    expanded = false;
    layout();
    expanded = true;
  }
  layout(animate);
  if (returning && hovering && !$.NSPointInRect($.NSEvent.mouseLocation, panel.frame)) {
    leave = $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(
      2.5,
      handler,
      'mouseExited:',
      null,
      false,
    );
  }
}
const partial = $.NSMutableData.data;
function read() {
  const bytes = input.availableData;
  if (Number(bytes.length) === 0) {
    app.terminate(null);
    return;
  }
  partial.appendData(bytes);
  const decoded = $.NSString.alloc.initWithDataEncoding(partial, $.NSUTF8StringEncoding);
  const text = decoded.isNil() ? '' : decoded.js;
  const end = text.lastIndexOf('\n');
  if (end >= 0) {
    const lines = text.slice(0, end).split('\n');
    partial.setData($(text.slice(end + 1)).dataUsingEncoding($.NSUTF8StringEncoding));
    let snapshot;
    for (const line of lines) {
      const message = JSON.parse(line);
      if (message.checkShortcut) {
        const binding = message.checkShortcut;
        const test = registerShortcut(binding);
        if (test) $.UnregisterEventHotKey(test[0]);
        if (test && !registration && shortcut === binding.name) shortcut = undefined;
        send({ checked: binding.name, available: !!test });
      } else if (message.icon) {
        const bytes = $.NSData.alloc.initWithBase64EncodedStringOptions(message.image, 0);
        const image = $.NSImage.alloc.initWithData(bytes);
        if (!image.isNil()) agentImages.set(message.icon, image);
      } else snapshot = message;
    }
    if (snapshot) {
      receive(snapshot);
      send({ shown: true });
    }
  }
  if (Number(partial.length) > 2097152) throw Error('Snapshot too large');
  input.waitForDataInBackgroundAndNotify;
}
function protect(fn) {
  return function (arg) {
    try {
      fn(arg);
    } catch (error) {
      console.log('Panel error at ' + error.line + ': ' + error.message);
      app.terminate(null);
    }
  };
}
ObjC.registerSubclass({
  name: 'SessionIslandHandler',
  methods: {
    'receive:': { types: ['void', ['id']], implementation: protect(read) },
    'tick:': { types: ['void', ['id']], implementation: protect(elapsed) },
    'displayChanged:': { types: ['void', ['id']], implementation: protect(layout) },
    'mouseEntered:': {
      types: ['void', ['id']],
      implementation: protect(() => {
        if (leave) leave.invalidate;
        if (editor || hovering || !sessions.length) return;
        hovering = true;
        send({ hovering: true });
        if (!expanded) rows = sessions;
        const animate = !expanded;
        expanded = true;
        layout(animate);
      }),
    },
    'mouseExited:': {
      types: ['void', ['id']],
      implementation: protect(() => {
        if (editor) return;
        if (leave) leave.invalidate;
        if (hovering) {
          hovering = false;
          send({ hovering: false });
        }
        leave = $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(
          0.24,
          handler,
          'collapse:',
          null,
          false,
        );
      }),
    },
    'collapse:': {
      types: ['void', ['id']],
      implementation: protect(() => {
        if (!expanded) return;
        expanded = false;
        layout(true);
      }),
    },
    'finishClose:': {
      types: ['void', ['id']],
      implementation: protect(() => {
        closing = null;
        layout();
      }),
    },
    'finishEditResize:': {
      types: ['void', ['id']],
      implementation: protect(() => {
        editorResize = null;
        if (editor) layoutEditor();
      }),
    },
    'writeMessage:': {
      types: ['void', ['id']],
      implementation: protect((button) => {
        if (editor || !expanded) return;
        const index = Number(button.tag);
        if (index === -1) {
          send({ write: { fromList: true } });
          return;
        }
        const row = rows[index];
        if (!row) return;
        if (row.tool === 'approval') handler.openRow(button);
        else send({ write: { id: row.id } });
      }),
    },
    'openRow:': {
      types: ['void', ['id']],
      implementation: protect((button) => {
        if (editor) return;
        const index = Number(button.tag);
        const row = index === -1 ? focus : rows[index];
        if (row) send({ open: row.id });
        if (expanded) {
          expanded = false;
          layout(true);
        }
      }),
    },
  },
});
const handler = $.SessionIslandHandler.alloc.init;
const header = action(root, -1);
const composeButton = writeButton(drawer, -1);
composeButton.wantsLayer = true;
composeButton.layer.cornerRadius = 10;
composeButton.layer.setValueForKey($.CGColorCreateGenericRGB(0.09, 0.15, 0.14, 1), 'backgroundColor');
composeButton.contentTintColor = color(0x86e5ce);
composeButton.font = $.NSFont.systemFontOfSizeWeight(13, $.NSFontWeightMedium);
tracking = $.NSTrackingArea.alloc.initWithRectOptionsOwnerUserInfo(
  rect(0, 0, 0, 0),
  $.NSTrackingMouseEnteredAndExited | $.NSTrackingActiveAlways | $.NSTrackingInVisibleRect,
  handler,
  null,
);
root.addTrackingArea(tracking);
center.addObserverSelectorNameObject(
  handler,
  'receive:',
  $.NSFileHandleDataAvailableNotification,
  input,
);
center.addObserverSelectorNameObject(
  handler,
  'displayChanged:',
  $.NSApplicationDidChangeScreenParametersNotification,
  null,
);
input.waitForDataInBackgroundAndNotify;
// Block in AppKit until the next event. Only Carbon hot keys registered by this
// process are delivered here. Forward other events through the native responder chain.
app.finishLaunching;
while (true) {
  const event = app.nextEventMatchingMaskUntilDateInModeDequeue(
    $.NSAnyEventMask,
    $.NSDate.distantFuture,
    $.NSDefaultRunLoopMode,
    true,
  );
  if (event.isNil()) continue;
  if (
    registration &&
    Number(event.type) === Number($.NSSystemDefined) &&
    Number(event.subtype) === hotKeyPressed
  ) {
    if (!editor) send({ write: {} });
    else panel.makeKeyAndOrderFront(null);
  } else app.sendEvent(event);
}
