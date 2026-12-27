// The Mac app: starts the same small local server as the start file, opens the game in Chrome,
// and stops the server when it quits. The game itself is in Resources/game, unchanged.
import AppKit

let port = 8777
let page = URL(string: "http://localhost:\(port)/")!
let test = ProcessInfo.processInfo.environment["SQUAT_DUEL_TEST"] != nil      // print instead of opening Chrome or a message

final class App: NSObject, NSApplicationDelegate {
  let server = Process(), hold = Pipe()                  // while hold is open, the server lives. It closes even if this app crashes
  var window: NSWindow!, quitting = false

  func applicationDidFinishLaunching(_ note: Notification) {
    NSApp.mainMenu = menu(); window = makeWindow()
    answers { on in on ? self.ready() : self.start() }                            // the start file may be running it already
  }

  func start() {
    let game = Bundle.main.resourceURL!.appendingPathComponent("game")
    server.executableURL = URL(fileURLWithPath: "/bin/sh")
    server.arguments = ["-c", "/usr/bin/perl \"$0\" \(port) </dev/null & s=$!; trap 'kill $s' EXIT; (while kill -0 $s 2>/dev/null; do sleep 1; done; kill $$) & read _; exit 0",
                        game.appendingPathComponent("tools/serve.pl").path]
    server.standardInput = hold; server.standardOutput = FileHandle.nullDevice; server.standardError = FileHandle.nullDevice
    server.terminationHandler = { _ in DispatchQueue.main.async { if !self.quitting { self.failed() } } }
    do { try server.run() } catch { return failed() }
    wait(40)
  }
  func wait(_ tries: Int) {
    answers { on in
      if on { self.ready() } else if tries > 0 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { self.wait(tries - 1) } } else { self.failed() }
    }
  }
  // Is it really the game that answers on this port?
  func answers(_ then: @escaping (Bool) -> Void) {
    var ask = URLRequest(url: page, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 2); ask.httpMethod = "GET"
    URLSession.shared.dataTask(with: ask) { data, _, _ in
      let on = data.flatMap { String(data: $0, encoding: .utf8) }?.contains("<title>Squat Duel</title>") ?? false
      DispatchQueue.main.async { then(on) }
    }.resume()
  }

  func ready() { window.makeKeyAndOrderFront(nil); openGame() }
  @objc func openGame() {
    guard let chrome = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.google.Chrome") else { return noChrome() }
    if test { return print("open \(page.absoluteString)") }
    NSWorkspace.shared.open([page], withApplicationAt: chrome, configuration: NSWorkspace.OpenConfiguration())
  }
  func noChrome() {
    if ask("Squat Duel needs Google Chrome", "Install Chrome, then click Play again.", ["Get Chrome", "Not now"]) { NSWorkspace.shared.open(URL(string: "https://www.google.com/chrome/")!) }
  }
  func failed() {
    if quitting { return }; quitting = true
    _ = ask("Squat Duel couldn't start", "Another program may be using port \(port). Restart your Mac and try again.", ["OK"])
    NSApp.terminate(nil)
  }
  func ask(_ title: String, _ text: String, _ buttons: [String]) -> Bool {
    if test { print("message \(title)"); return false }
    let alert = NSAlert(); alert.messageText = title; alert.informativeText = text; buttons.forEach { alert.addButton(withTitle: $0) }
    NSApp.activate(ignoringOtherApps: true); return alert.runModal() == .alertFirstButtonReturn
  }

  // Clicking the icon in the Dock again brings the game back
  func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool { window.makeKeyAndOrderFront(nil); openGame(); return false }
  func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { true }
  func applicationWillTerminate(_ note: Notification) {
    quitting = true
    if server.isRunning { try? hold.fileHandleForWriting.close(); server.waitUntilExit() }
  }

  func makeWindow() -> NSWindow {
    let icon = NSImageView(image: NSApp.applicationIconImage); icon.imageScaling = .scaleProportionallyUpOrDown
    let title = NSTextField(labelWithString: "Squat Duel is running"); title.font = .systemFont(ofSize: 20, weight: .bold)
    let text = NSTextField(wrappingLabelWithString: "The game is open in Chrome. Closing this window stops it."); text.alignment = .center; text.textColor = .secondaryLabelColor
    let play = NSButton(title: "Open the game", target: self, action: #selector(openGame)); play.keyEquivalent = "\r"; play.controlSize = .large
    let stack = NSStackView(views: [icon, title, text, play]); stack.orientation = .vertical; stack.spacing = 12; stack.setCustomSpacing(20, after: text)
    stack.edgeInsets = NSEdgeInsets(top: 24, left: 32, bottom: 28, right: 32)
    NSLayoutConstraint.activate([icon.widthAnchor.constraint(equalToConstant: 96), icon.heightAnchor.constraint(equalToConstant: 96), text.widthAnchor.constraint(equalToConstant: 260), stack.widthAnchor.constraint(equalToConstant: 340)])
    let w = NSWindow(contentRect: .zero, styleMask: [.titled, .closable, .miniaturizable], backing: .buffered, defer: false)
    w.title = "Squat Duel"; w.contentView = stack; w.setContentSize(stack.fittingSize); w.isReleasedWhenClosed = false; w.center(); return w
  }
  func menu() -> NSMenu {
    let bar = NSMenu(), app = NSMenuItem(), items = NSMenu()
    items.addItem(withTitle: "Open the game", action: #selector(openGame), keyEquivalent: "o").target = self
    items.addItem(.separator())
    items.addItem(withTitle: "Hide Squat Duel", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
    items.addItem(withTitle: "Quit Squat Duel", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    app.submenu = items; bar.addItem(app); return bar
  }
}

setvbuf(stdout, nil, _IONBF, 0)
let app = NSApplication.shared, delegate = App()
app.delegate = delegate; app.setActivationPolicy(.regular); app.run()
