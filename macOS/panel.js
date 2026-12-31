// JavaScript for Automation, hosted by the system /usr/bin/osascript.
// Only AppKit UI and the parent process's JSON pipes are used.
ObjC.import('AppKit');
ObjC.import('QuartzCore');
const app = $.NSApplication.sharedApplication;
app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
const input = $.NSFileHandle.fileHandleWithStandardInput;
const output = $.NSFileHandle.fileHandleWithStandardOutput;
const center = $.NSNotificationCenter.defaultCenter;
const rect = $.NSMakeRect;
const panel = $.NSPanel.alloc.initWithContentRectStyleMaskBackingDefer(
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
let closing;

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
    const liveList = scroll.layer.presentationLayer;
    const opacity = liveList.isNil() || liveList.hidden ? 0 : liveList.opacity;
    scroll.alphaValue = expanded ? 1 : 0;
    transition(
      scroll.layer,
      'opacity',
      $(opacity),
      $(scroll.alphaValue),
      expanded ? 0.14 : fadeOut,
      expanded ? 0.06 : 0,
    );
  } else {
    reveal.removeAnimationForKey('bounds.size');
    for (const item of heading) item.layer.removeAnimationForKey('transform.translation.x');
    scroll.layer.removeAnimationForKey('opacity');
    scroll.alphaValue = expanded ? 1 : 0;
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
const scroll = $.NSScrollView.alloc.initWithFrame(rect(0, 0, 1, 1));
for (const view of [title, count, ...bars, scroll]) view.wantsLayer = true;
scroll.drawsBackground = false;
scroll.hasVerticalScroller = true;
scroll.autohidesScrollers = true;
scroll.scrollerStyle = $.NSScrollerStyleOverlay;
const list = $.NSView.alloc.initWithFrame(rect(0, 0, 1, 1));
scroll.documentView = list;
root.addSubview(scroll);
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
  return { view, icon, initial, name, badge, text, sub, clock, button, progress, step, ratio };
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
  scroll.frame = rect(8, 8, w, height - 8);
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
    c.sub.frame = rect(14, 8, w - 120, 17);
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
  const extra = expanded ? Math.min(4, rows.length) * 103 + 3 : 0;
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
  if (expanded) updateList(width, extra);
  else {
    for (const c of cards) {
      shine(c.badge, false);
      shine(c.text, false);
    }
    if (timer) timer.invalidate;
    timer = null;
  }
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
function receive(snapshot) {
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
  if (!rows.length) {
    panel.orderOut(null);
    return;
  }
  const fresh = rows.filter((r) => r.alert > lastAlert);
  if (fresh.length) {
    lastAlert = Math.max(...fresh.map((r) => r.alert));
    if (data.sound) $.NSSound.soundNamed('Glass').play;
  }
  const previousFocus = focus?.id;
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
      if (message.icon) {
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
        if (hovering || !sessions.length) return;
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
    'openRow:': {
      types: ['void', ['id']],
      implementation: protect((button) => {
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
app.run;
