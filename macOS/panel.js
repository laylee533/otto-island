// JavaScript for Automation, hosted by the system /usr/bin/osascript.
// Only AppKit UI and the parent process's JSON pipes are used.
ObjC.import('AppKit');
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
const count = label(root, 11, $.NSFontWeightSemibold, 0x68e3c3, true);
const bars = [9, 16, 12].map(() => rounded(root, 0x68e3c3, 1.5));
const scroll = $.NSScrollView.alloc.initWithFrame(rect(0, 0, 1, 1));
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
function card(index) {
  const view = rounded(list, 0x202329, 14);
  const name = label(view, 14, $.NSFontWeightSemibold, 0xffffff);
  const badge = label(view, 12, $.NSFontWeightMedium, 0x68e3c3, true);
  const text = label(view, 13, $.NSFontWeightRegular, 0xd2d5de);
  text.maximumNumberOfLines = 2;
  text.cell.wraps = true;
  const sub = label(view, 11, $.NSFontWeightRegular, 0xa8afba);
  const clock = label(view, 11, $.NSFontWeightRegular, 0xa8afba, true);
  const button = action(view, index);
  return { view, name, badge, text, sub, clock, button };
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
  const wasTop =
    Number(list.frame.size.height) -
    Number(scroll.contentView.bounds.origin.y) -
    Number(scroll.contentView.bounds.size.height);
  scroll.frame = rect(8, 8, w, height - 8);
  list.frame = rect(0, 0, w, contentHeight);
  while (cards.length > rows.length) cards.pop().view.removeFromSuperview;
  rows.forEach((row, index) => {
    if (!cards[index]) cards.push(card(index));
    const c = cards[index];
    c.view.frame = rect(0, contentHeight - index * 103 - 98, w, 98);
    c.name.frame = rect(14, 67, w - 124, 21);
    c.badge.frame = rect(w - 105, 68, 91, 19);
    c.text.frame = rect(14, 28, w - 28, 36);
    c.sub.frame = rect(14, 8, w - 120, 17);
    c.clock.frame = rect(w - 104, 8, 90, 17);
    c.button.frame = rect(0, 0, w, 98);
    c.name.stringValue = row.title || names.untitled;
    c.badge.stringValue = names[row.state];
    c.badge.textColor = color(colors[row.state]);
    c.text.stringValue = row.progress || '';
    c.button.toolTip = row.progress || row.title || '';
    c.sub.stringValue = row.state === 'waiting' ? names.answer : names[row.tool] || names.open;
  });
  scroll.contentView.scrollToPoint(
    $.NSMakePoint(0, Math.max(0, contentHeight - height + 8 - Math.max(0, wasTop))),
  );
  elapsed();
  if (!timer && rows.some((row) => row.started))
    timer = $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(
      1,
      handler,
      'tick:',
      null,
      true,
    );
}
function layout() {
  if (!rows.length) return;
  const screen = $.NSScreen.screens.firstObject;
  const frame = screen.frame,
    area = screen.visibleFrame;
  const top = frame.origin.y + frame.size.height;
  const bar = Math.max(26, Number(screen.safeAreaInsets.top), top - area.origin.y - area.size.height);
  const left = screen.auxiliaryTopLeftArea,
    right = screen.auxiliaryTopRightArea;
  const gap = Math.max(0, right.origin.x - left.origin.x - left.size.width);
  const width = expanded ? Math.max(432, gap + 214) : gap ? gap + 214 : 316;
  const extra = expanded ? Math.min(4, rows.length) * 103 + 3 : 0;
  const height = bar + extra;
  const waiting = rows.filter((row) => row.state === 'waiting').length;
  const running = rows.filter((row) => row.state === 'running').length;
  const summary = [];
  if (waiting) summary.push(waiting + ' ' + names.waiting);
  if (running && (!gap || !waiting)) summary.push(running + ' ' + names.running);
  const result = !['running', 'waiting'].includes(focus.state);
  const tint = color(colors[focus.state]);
  count.stringValue = result ? names[focus.state] : summary.join(' · ');
  count.textColor = tint;
  const countWidth = Math.ceil(count.intrinsicContentSize.width) + 12;
  count.frame = rect(width - countWidth - 17, extra + Math.round((bar - 16) / 2), countWidth, 16);
  title.hidden = gap > 0;
  title.stringValue = expanded ? names.name : focus.title || names.untitled;
  title.frame = rect(40, extra + Math.round((bar - 18) / 2), width - countWidth - 66, 18);
  bars.forEach((b, i) => {
    const h = [9, 16, 12][i];
    b.frame = rect(16 + i * 6, extra + Math.round((bar - h) / 2), 3, h);
    b.fillColor = tint;
  });
  body.frame = rect(0, 0, width, height);
  cap.frame = rect(0, height - 16, width, 16);
  header.frame = rect(0, extra, width, bar);
  scroll.hidden = !expanded;
  if (expanded) updateList(width, extra);
  else if (timer) {
    timer.invalidate;
    timer = null;
  }
  const target = rect(
    Math.round(frame.origin.x + (frame.size.width - width) / 2),
    top - height,
    width,
    height,
  );
  if (!$.NSEqualRects(panel.frame, target)) panel.setFrameDisplay(target, true);
  if (!panel.isVisible) panel.orderFrontRegardless;
}
function receive(snapshot) {
  data = snapshot;
  rows = data.sessions;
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
  focus =
    rows.find((r) => r.state === 'waiting') ||
    fresh[0] ||
    rows.find((r) => r.alert === lastAlert && r.state === 'completed') ||
    rows[0];
  layout();
}
const partial = $.NSMutableData.data;
function read() {
  const bytes = input.availableData;
  if (Number(bytes.length) === 0) {
    app.terminate(null);
    return;
  }
  partial.appendData(bytes);
  if (Number(partial.length) > 2097152) throw Error('Snapshot too large');
  const decoded = $.NSString.alloc.initWithDataEncoding(partial, $.NSUTF8StringEncoding);
  if (typeof decoded.js === 'string' && decoded.js.endsWith('\n')) {
    const lines = decoded.js.trimEnd().split('\n');
    partial.length = 0;
    receive(JSON.parse(lines[lines.length - 1]));
    send({ shown: true });
  }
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
        if (!expanded && rows.length) {
          expanded = true;
          layout();
        }
      }),
    },
    'mouseExited:': {
      types: ['void', ['id']],
      implementation: protect(() => {
        if (leave) leave.invalidate;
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
        expanded = false;
        layout();
      }),
    },
    'openRow:': {
      types: ['void', ['id']],
      implementation: protect((button) => {
        const index = Number(button.tag);
        const row = index === -1 ? focus : rows[index];
        if (row) send({ open: row.id });
        expanded = false;
        layout();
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
