// Hangar.app — menu bar app that runs the Hangar server and keeps it running.
//
// Why an app and not a launchd agent: macOS blocks background agents from
// reading ~/Documents. A normal app gets a one-time "allow access" prompt, and
// everything it starts (the server, and the projects the server starts)
// inherits that permission.
//
// Built by scripts/build-app.sh, which also generates Config.swift.

import AppKit
import ServiceManagement

// MARK: - /api/state shape (only the fields the menu needs)

struct HangarState: Decodable {
    struct Counts: Decodable { let running: Int }
    struct Run: Decodable {
        let state: String
        let port: Int?
        let url: String?
    }
    struct Project: Decodable {
        let id: String
        let name: String
        let category: String
        let repoExists: Bool
        let run: Run
    }
    let counts: Counts
    let projects: [Project]
}

// MARK: - App

final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private var statusItem: NSStatusItem!
    private var server: Process?
    private var quitting = false
    private var restarting = false
    private var crashCount = 0
    private var missedPolls = 0
    private var lastStart = Date.distantPast
    private var state: HangarState?
    private var online = false
    private var pollTimer: Timer?
    private var sigterm: DispatchSourceSignal?

    private let base = "http://127.0.0.1:\(Config.port)"
    private let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = 2
        return URLSession(configuration: c)
    }()

    func applicationDidFinishLaunching(_ notification: Notification) {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        statusItem.button?.title = "✈︎"
        statusItem.button?.toolTip = "Hangar"
        let menu = NSMenu()
        menu.delegate = self
        statusItem.menu = menu

        // Quit cleanly on SIGTERM (logout, `pkill`), so projects it started get stopped too.
        signal(SIGTERM, SIG_IGN)
        let src = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
        src.setEventHandler { NSApp.terminate(nil) }
        src.resume()
        sigterm = src

        enableLoginItemOnFirstRun()
        startServer()
        pollTimer = Timer.scheduledTimer(withTimeInterval: 4, repeats: true) { [weak self] _ in self?.poll() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in self?.poll() }
    }

    func applicationWillTerminate(_ notification: Notification) {
        quitting = true
        guard let s = server, s.isRunning else { return }
        s.terminate() // SIGTERM: the server stops every project it started
        let deadline = Date().addingTimeInterval(3)
        while s.isRunning && Date() < deadline { usleep(50_000) }
    }

    // hangar://start (from the page's "Start Hangar" link) and hangar://open (from anywhere).
    // macOS launches Hangar.app first if it isn't running.
    func application(_ application: NSApplication, open urls: [URL]) {
        for url in urls where url.scheme == "hangar" {
            switch url.host ?? "open" {
            case "restart": restartServer()
            case "start": ensureServer(thenOpen: false)
            default: ensureServer(thenOpen: true)
            }
        }
    }

    private func ensureServer(thenOpen: Bool) {
        crashCount = 0
        ping { [weak self] up in
            guard let self else { return }
            if up {
                if thenOpen { self.openHangar() }
                return
            }
            if self.server == nil { self.spawnServer() }
            self.waitUp(tries: 30) { ok in if ok && thenOpen { self.openHangar() } }
        }
    }

    private func waitUp(tries: Int, _ done: @escaping (Bool) -> Void) {
        ping { [weak self] up in
            if up || tries <= 0 { return done(up) }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self?.waitUp(tries: tries - 1, done) }
        }
    }

    // MARK: Server lifecycle

    private func startServer() {
        // If a server is already answering (say, `pnpm dev` in a terminal), use it instead of starting a second one.
        ping { [weak self] up in
            guard let self, !up, self.server == nil else { return }
            self.spawnServer()
        }
    }

    private func spawnServer() {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: Config.node)
        // Watch mode: when Hangar's own code changes, the server restarts itself and the page reloads.
        p.arguments = [Config.tsxCli, "watch", "--clear-screen=false", "src/server.ts"]
        p.currentDirectoryURL = URL(fileURLWithPath: Config.repo)
        var env = ProcessInfo.processInfo.environment
        env["PATH"] = Config.path
        env["PORT"] = String(Config.port)
        p.environment = env

        if let log = openLog() {
            p.standardOutput = log
            p.standardError = log
        }
        p.terminationHandler = { [weak self] proc in
            let code = proc.terminationStatus
            DispatchQueue.main.async { self?.serverExited(code: code) }
        }
        do {
            try p.run()
            server = p
            lastStart = Date()
        } catch {
            appendLog("[hangar.app] couldn't start the server: \(error.localizedDescription)")
        }
    }

    private func serverExited(code: Int32) {
        server = nil
        if quitting { return }
        if restarting {
            restarting = false
            crashCount = 0
            spawnServer()
            return
        }
        // Crash: restart after a short pause, but stop retrying if it keeps dying right away.
        if Date().timeIntervalSince(lastStart) > 60 { crashCount = 0 }
        crashCount += 1
        appendLog("[hangar.app] server exited with code \(code) (attempt \(crashCount))")
        // Never give up: after 5 quick crashes, keep trying once a minute.
        let delay: Double = crashCount <= 5 ? 2 : 60
        if crashCount == 6 { appendLog("[hangar.app] 5 quick crashes — retrying every minute") }
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in self?.startServer() }
    }

    // MARK: Polling

    private func ping(_ done: @escaping (Bool) -> Void) {
        guard let url = URL(string: "\(base)/api/state") else { return done(false) }
        session.dataTask(with: url) { _, resp, _ in
            let ok = (resp as? HTTPURLResponse)?.statusCode == 200
            DispatchQueue.main.async { done(ok) }
        }.resume()
    }

    private func poll() {
        guard let url = URL(string: "\(base)/api/state") else { return }
        session.dataTask(with: url) { [weak self] data, _, _ in
            let decoded = data.flatMap { try? JSONDecoder().decode(HangarState.self, from: $0) }
            DispatchQueue.main.async {
                guard let self else { return }
                self.state = decoded
                self.online = decoded != nil
                self.checkHealth()
                let n = decoded?.counts.running ?? 0
                self.statusItem.button?.title = n > 0 ? "✈︎ \(n)" : "✈︎"
                self.statusItem.button?.appearsDisabled = !self.online
            }
        }.resume()
    }

    // The server process can be alive but not answering (hung, or crashed inside watch mode).
    // After ~12s of silence, restart it. If there's no server process at all, start one.
    private func checkHealth() {
        if online { missedPolls = 0; return }
        missedPolls += 1
        guard missedPolls >= 3, !restarting, !quitting else { return }
        missedPolls = 0
        if let s = server, s.isRunning {
            appendLog("[hangar.app] server not answering — restarting it")
            restarting = true
            s.terminate()
        } else if server == nil {
            startServer()
        }
    }

    private func post(_ path: String) {
        guard let url = URL(string: base + path) else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        session.dataTask(with: req) { [weak self] _, _, _ in
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { self?.poll() }
        }.resume()
    }

    // MARK: Menu

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()

        let header: String
        if let s = state {
            header = "Hangar · \(s.counts.running) running"
        } else if server != nil {
            header = "Hangar is starting…"
        } else {
            header = "Hangar is offline"
        }
        let h = NSMenuItem(title: header, action: nil, keyEquivalent: "")
        h.isEnabled = false
        menu.addItem(h)
        menu.addItem(item("Open Hangar", #selector(openHangar), key: "o"))

        let projects = state?.projects ?? []
        let runningNow = projects.filter { $0.run.state == "running" || $0.run.state == "starting" }
        let runningIDs = Set(runningNow.map { $0.id })

        if !runningNow.isEmpty {
            menu.addItem(.separator())
            for p in runningNow {
                var title = p.name
                if let port = p.run.port { title += " · :\(port)" }
                if p.run.state == "starting" { title += " (starting)" }
                let mi = NSMenuItem(title: title, action: nil, keyEquivalent: "")
                let sub = NSMenu()
                if let u = p.run.url { sub.addItem(item("Open", #selector(openLink(_:)), rep: u)) }
                sub.addItem(item("Stop", #selector(stopProject(_:)), rep: p.id))
                mi.submenu = sub
                menu.addItem(mi)
            }
        }

        let ready = projects.filter { $0.repoExists && !runningIDs.contains($0.id) }
        if !ready.isEmpty {
            menu.addItem(.separator())
            let launch = NSMenuItem(title: "Run", action: nil, keyEquivalent: "")
            let launchMenu = NSMenu()
            var order: [String] = []
            var byCat: [String: [HangarState.Project]] = [:]
            for p in ready {
                if byCat[p.category] == nil { order.append(p.category) }
                byCat[p.category, default: []].append(p)
            }
            for cat in order {
                let catItem = NSMenuItem(title: cat, action: nil, keyEquivalent: "")
                let catMenu = NSMenu()
                for p in byCat[cat] ?? [] {
                    catMenu.addItem(item(p.name, #selector(runProject(_:)), rep: p.id))
                }
                catItem.submenu = catMenu
                launchMenu.addItem(catItem)
            }
            launch.submenu = launchMenu
            menu.addItem(launch)
        }

        menu.addItem(.separator())
        menu.addItem(item("Restart Server", #selector(restartServer)))
        menu.addItem(item("Open Logs", #selector(openLogs)))
        let login = item("Open At Login", #selector(toggleLogin))
        login.state = SMAppService.mainApp.status == .enabled ? .on : .off
        menu.addItem(login)
        menu.addItem(.separator())
        menu.addItem(item("Quit Hangar (Reopens Within 30s)", #selector(quitApp), key: "q"))
    }

    private func item(_ title: String, _ action: Selector, key: String = "", rep: Any? = nil) -> NSMenuItem {
        let mi = NSMenuItem(title: title, action: action, keyEquivalent: key)
        mi.target = self
        mi.representedObject = rep
        return mi
    }

    // MARK: Actions

    @objc private func openHangar() {
        if let url = URL(string: "http://localhost:\(Config.port)") { NSWorkspace.shared.open(url) }
    }

    @objc private func openLink(_ sender: NSMenuItem) {
        if let s = sender.representedObject as? String, let url = URL(string: s) { NSWorkspace.shared.open(url) }
    }

    @objc private func runProject(_ sender: NSMenuItem) {
        if let id = sender.representedObject as? String { post("/api/launch/\(id)") }
    }

    @objc private func stopProject(_ sender: NSMenuItem) {
        if let id = sender.representedObject as? String { post("/api/stop/\(id)") }
    }

    @objc private func restartServer() {
        if let s = server, s.isRunning {
            restarting = true
            s.terminate() // serverExited() starts a fresh one
        } else {
            crashCount = 0
            startServer()
        }
    }

    @objc private func openLogs() {
        _ = openLog() // make sure the file exists
        NSWorkspace.shared.open(URL(fileURLWithPath: Config.logPath))
    }

    @objc private func toggleLogin() {
        do {
            if SMAppService.mainApp.status == .enabled {
                try SMAppService.mainApp.unregister()
            } else {
                try SMAppService.mainApp.register()
            }
        } catch {
            appendLog("[hangar.app] login item change failed: \(error.localizedDescription)")
        }
    }

    @objc private func quitApp() { NSApp.terminate(nil) }

    // MARK: Login item

    private func enableLoginItemOnFirstRun() {
        let key = "loginItemOffered"
        guard !UserDefaults.standard.bool(forKey: key) else { return }
        UserDefaults.standard.set(true, forKey: key)
        if SMAppService.mainApp.status != .enabled {
            do { try SMAppService.mainApp.register() }
            catch { appendLog("[hangar.app] couldn't add login item: \(error.localizedDescription)") }
        }
    }

    // MARK: Logging

    private func openLog() -> FileHandle? {
        let path = Config.logPath
        let dir = (path as NSString).deletingLastPathComponent
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        if !FileManager.default.fileExists(atPath: path) {
            FileManager.default.createFile(atPath: path, contents: nil)
        }
        guard let h = FileHandle(forWritingAtPath: path) else { return nil }
        h.seekToEndOfFile()
        return h
    }

    private func appendLog(_ line: String) {
        guard let h = openLog(), let d = (line + "\n").data(using: .utf8) else { return }
        h.write(d)
        try? h.close()
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
