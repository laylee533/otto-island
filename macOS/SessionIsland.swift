import AppKit
import Network
import SwiftUI

struct Session: Decodable, Identifiable, Equatable {
  let id: String
  let title: String?
  let state: String
  let progress: String
  let tool: String
  let started: Double
  let duration: Double?
  let alert: Int?

  var color: Color {
    switch state {
    case "waiting": return Color(red: 1, green: 0.75, blue: 0.4)
    case "failed": return .red
    case "completed": return Color(red: 0.56, green: 0.74, blue: 1)
    case "interrupted": return .gray
    default: return Color(red: 0.4, green: 0.89, blue: 0.76)
    }
  }
}

struct Snapshot: Decodable, Equatable {
  let sessions: [Session]
  let sound: Bool
  let language: String
  var chinese: Bool {
    language == "zh"
      || (language == "auto" && Locale.preferredLanguages.first?.hasPrefix("zh") == true)
  }
  func label(_ key: String) -> String {
    switch key {
    case "waiting": return chinese ? "待处理" : "waiting"
    case "completed": return chinese ? "已完成" : "Done"
    case "failed": return chinese ? "执行失败" : "Failed"
    case "interrupted": return chinese ? "已中断" : "Stopped"
    case "editing": return chinese ? "修改文件" : "Editing files"
    case "interface": return chinese ? "操作界面" : "Using the interface"
    case "tool": return chinese ? "调用工具" : "Using tools"
    case "open": return chinese ? "打开会话" : "Open session"
    default: return chinese ? "执行中" : "running"
    }
  }
}

struct IslandShape: Shape {
  func path(in rect: CGRect) -> Path {
    let w = rect.width
    let h = rect.height
    let r = min(16, h * 0.42)
    var p = Path()
    p.move(to: .zero)
    p.addQuadCurve(to: CGPoint(x: 8, y: 8), control: CGPoint(x: 8, y: 0))
    p.addLine(to: CGPoint(x: 8, y: h - r))
    p.addQuadCurve(to: CGPoint(x: 8 + r, y: h), control: CGPoint(x: 8, y: h))
    p.addLine(to: CGPoint(x: w - 8 - r, y: h))
    p.addQuadCurve(to: CGPoint(x: w - 8, y: h - r), control: CGPoint(x: w - 8, y: h))
    p.addLine(to: CGPoint(x: w - 8, y: 8))
    p.addQuadCurve(to: CGPoint(x: w, y: 0), control: CGPoint(x: w - 8, y: 0))
    p.closeSubpath()
    return p
  }
}

struct Island: View {
  let data: Snapshot
  let expanded: Bool
  let gap: CGFloat
  let bar: CGFloat
  let open: (String) -> Void
  let hover: (Bool) -> Void
  let focus: Session

  var summary: String {
    let waiting = data.sessions.filter { $0.state == "waiting" }.count
    let running = data.sessions.filter { $0.state == "running" }.count
    if waiting > 0 {
      let pending = "\(waiting) " + data.label("waiting")
      if running > 0 && gap == 0 { return pending + " · \(running) " + data.label("running") }
      return pending
    }
    if running > 0 && focus.state == "running" { return "\(running) " + data.label("running") }
    return data.label(focus.state)
  }

  var body: some View {
    VStack(spacing: 0) {
      HStack(spacing: 8) {
        HStack(spacing: 3) {
          ForEach([9, 16, 12], id: \.self) { height in
            Capsule().fill(focus.color).frame(width: 3, height: CGFloat(height))
          }
        }.rotationEffect(.degrees(12))
        if gap > 0 {
          Spacer(minLength: gap + 4)
        } else {
          Text(expanded ? (data.chinese ? "会话岛" : "Session Island") : focus.title ?? "CodexHost")
            .font(.system(size: 12, weight: .medium)).lineLimit(1)
          Spacer(minLength: 2)
        }
        Text(summary).foregroundStyle(focus.color).font(.system(size: 11, weight: .semibold))
          .fixedSize()
      }
      .padding(.horizontal, 23).frame(height: bar)
      .contentShape(Rectangle()).onTapGesture { open(focus.id) }
      if expanded {
        ScrollView {
          LazyVStack(spacing: 5) {
            ForEach(data.sessions) { row in
              Button {
                open(row.id)
              } label: {
                VStack(alignment: .leading, spacing: 6) {
                  HStack {
                    Circle().fill(row.color).frame(width: 7, height: 7)
                    Text(row.title ?? "CodexHost").font(.system(size: 14, weight: .semibold))
                      .lineLimit(1)
                    Spacer()
                    Text(data.label(row.state)).foregroundStyle(row.color).fixedSize()
                  }
                  if !row.progress.isEmpty {
                    Text(row.progress).foregroundStyle(.white.opacity(0.85)).lineLimit(2)
                      .multilineTextAlignment(.leading)
                  }
                  HStack {
                    Text(data.label(row.tool.isEmpty ? "open" : row.tool))
                    Spacer()
                    if row.started > 0 {
                      Text(Date(timeIntervalSince1970: row.started / 1000), style: .timer)
                        .monospacedDigit().fixedSize()
                    } else if let ms = row.duration {
                      Text(String(format: "%d:%02d", Int(ms) / 60000, Int(ms) / 1000 % 60))
                    }
                    Image(systemName: "arrow.up.right")
                  }.font(.system(size: 11)).foregroundStyle(.secondary)
                }
                .padding(.horizontal, 13).frame(height: 98)
                .background(Color(white: 0.13), in: RoundedRectangle(cornerRadius: 14))
                .contentShape(Rectangle())
              }.buttonStyle(.plain).help(row.progress)
            }
          }.padding(.horizontal, 16)
        }.padding(.bottom, 9)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    .foregroundStyle(.white).background(.black, in: IslandShape()).contentShape(IslandShape())
    .environment(\.colorScheme, .dark).onHover(perform: hover)
  }
}

@MainActor
final class IslandController: NSObject, NSApplicationDelegate {
  private let directory = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(
    "Library/Application Support/SessionIsland")
  private var listener: NWListener?
  private var connection: NWConnection?
  private var snapshot: Snapshot?
  private var header: Session?
  private var buffer = Data()
  private var lastAlert = 0
  private var expanded = false
  private var collapse: DispatchWorkItem?
  private let panel = EdgePanel(
    contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered,
    defer: false)
  private var view: NSHostingView<Island>?

  func applicationDidFinishLaunching(_ notification: Notification) {
    panel.isFloatingPanel = true
    panel.level = .statusBar
    panel.collectionBehavior = [
      .canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle,
    ]
    panel.hidesOnDeactivate = false
    panel.isOpaque = false
    panel.backgroundColor = .clear
    panel.hasShadow = false
    panel.acceptsMouseMovedEvents = true
    panel.isMovable = false
    panel.isReleasedWhenClosed = false
    do {
      try FileManager.default.createDirectory(
        at: directory, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
      let socket = directory.appendingPathComponent("panel.sock")
      if FileManager.default.fileExists(atPath: socket.path) {
        try FileManager.default.removeItem(at: socket)
      }
      let config = NWParameters.tcp
      config.requiredLocalEndpoint = .unix(path: socket.path)
      let server = try NWListener(using: config)
      listener = server
      server.stateUpdateHandler = { state in if case .failed = state { exit(1) } }
      server.newConnectionHandler = { [weak self] client in
        MainActor.assumeIsolated {
          guard let self else { return }
          self.connection?.cancel()
          self.connection = client
          self.buffer.removeAll()
          self.lastAlert = 0
          client.start(queue: .main)
          self.read(client)
        }
      }
      server.start(queue: .main)
    } catch { exit(1) }
  }

  private func read(_ client: NWConnection) {
    client.receive(minimumIncompleteLength: 1, maximumLength: 65536) {
      [weak self] chunk, _, done, error in
      MainActor.assumeIsolated {
        guard let self, client === self.connection else { return }
        if let chunk {
          self.buffer.append(chunk)
          while let end = self.buffer.firstIndex(of: 10) {
            let line = self.buffer[..<end]
            if let data = try? JSONDecoder().decode(Snapshot.self, from: line) {
              self.receive(data)
            }
            self.buffer.removeSubrange(...end)
          }
        }
        if done || error != nil || self.buffer.count > 1024 * 1024 {
          client.cancel()
          self.connection = nil
          self.hide()
        } else {
          self.read(client)
        }
      }
    }
  }

  private func hide() {
    collapse?.cancel()
    expanded = false
    snapshot = nil
    header = nil
    panel.orderOut(nil)
    panel.contentView = nil
    view = nil
  }

  private func receive(_ data: Snapshot) {
    if data.sessions.isEmpty {
      hide()
      return
    }
    let fresh = data.sessions.filter { ($0.alert ?? 0) > lastAlert }
    if let value = fresh.compactMap(\.alert).max() {
      lastAlert = value
      if data.sound { NSSound(named: "Glass")?.play() }
    }
    let first = data.sessions.first { $0.state == "waiting" } ?? fresh.first ?? data.sessions[0]
    let needsLayout =
      expanded || first.id != header?.id || first.state != header?.state
      || first.title != header?.title
      || snapshot?.sessions.map(\.state) != data.sessions.map(\.state)
      || snapshot?.language != data.language
    snapshot = data
    header = first
    if needsLayout { layout() }
  }

  func applicationDidChangeScreenParameters(_ notification: Notification) { layout() }

  private func layout() {
    guard let data = snapshot, let focus = header, let screen = NSScreen.screens.first else {
      return
    }
    let frame = screen.frame
    let bar = max(26, screen.safeAreaInsets.top, frame.maxY - screen.visibleFrame.maxY)
    let gap: CGFloat
    if let left = screen.auxiliaryTopLeftArea, let right = screen.auxiliaryTopRightArea {
      gap = max(0, right.minX - left.maxX)
    } else {
      gap = 0
    }
    let width: CGFloat = expanded ? max(432, gap + 214) : (gap > 0 ? gap + 214 : 316)
    let height = bar + (expanded ? CGFloat(min(4, data.sessions.count)) * 103 + 4 : 0)
    let rect = NSRect(
      x: round(frame.midX - width / 2), y: frame.maxY - height, width: width, height: height)
    let root = Island(
      data: data, expanded: expanded, gap: gap, bar: bar, open: open, hover: hover, focus: focus)
    if let view {
      view.rootView = root
    } else {
      let host = NSHostingView(rootView: root)
      host.sizingOptions = []
      panel.contentView = host
      view = host
    }
    if panel.frame != rect { panel.setFrame(rect, display: true) }
    if !panel.isVisible { panel.orderFrontRegardless() }
  }

  private func hover(_ inside: Bool) {
    collapse?.cancel()
    if inside {
      if !expanded {
        expanded = true
        layout()
      }
    } else {
      let work = DispatchWorkItem { [weak self] in
        self?.expanded = false
        self?.layout()
      }
      collapse = work
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.24, execute: work)
    }
  }

  private func open(_ id: String) {
    guard let encoded = try? JSONEncoder().encode(["open": id]) else { return }
    connection?.send(content: encoded + Data([10]), completion: .idempotent)
    expanded = false
    layout()
  }
}

final class EdgePanel: NSPanel {
  override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect {
    frameRect
  }
}

MainActor.assumeIsolated {
  let app = NSApplication.shared
  let controller = IslandController()
  app.setActivationPolicy(.accessory)
  app.delegate = controller
  withExtendedLifetime(controller) { app.run() }
}
