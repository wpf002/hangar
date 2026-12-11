// Hangar.app — menu bar app that runs the Hangar server and keeps it running.
//
// Why an app and not a launchd agent: macOS blocks background agents from
// reading ~/Documents. A normal app gets a one-time "allow access" prompt, and
// everything it starts (the server, and the projects the server launches)
// inherits that permission.
//
// Built by scripts/build-app.sh, which also generates Config.swift.

import AppKit
import ServiceManagement

// MARK: - /api/state shape (only the fields the menu needs)

struct FleetState: Decodable {
    struct Fleet: Decodable { let airborne: Int }
    struct Flight: Decodable {
        let state: String
        let port: Int?
        let url: String?
    }
    struct Project: Decodable {
        let id: String
        let name: String
        let category: String
        let repoExists: Bool
        let flight: Flight
    }
    let fleet: Fleet
    let projects: [Project]
}

// MARK: - App

final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private var statusItem: NSStatusItem!
    private var server: Process?
    private var quitting = false
    private var restarting = false
    private var crashCount = 0
    private var lastStart = Date.distantPast
    private var state: FleetState?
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

        // Quit cleanly on SIGTERM (logout, `pkill`), so launched projects get shut down too.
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
        s.terminate() // SIGTERM: the server shuts down every project it launched
        let deadline = Date().addingTimeInterval(3)
        while s.isRunning && Date() < deadline { usleep(50_000) }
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
        p.arguments = [Config.tsxCli, "src/server.ts"]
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
        guard crashCount <= 5 else {
            appendLog("[hangar.app] giving up after 5 quick crashes — use Restart Server once it's fixed")
            return
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in self?.startServer() }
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
            let decoded = data.flatMap { try? JSONDecoder().decode(FleetState.self, from: $0) }
            DispatchQueue.main.async {
                guard let self else { return }
                self.state = decoded
                self.online = decoded != nil
                let n = decoded?.fleet.airborne ?? 0
                self.statusItem.button?.title = n > 0 ? "✈︎ \(n)" : "✈︎"
                self.statusItem.button?.appearsDisabled = !self.online
            }
        }.resume()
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
            header = "Hangar · \(s.fleet.airborne) airborne"
        } else if server != nil {
            header = "Hangar is starting…"
        } else {
            header = "Hangar is offline"
        }
        let h = NSMenuItem(title: header, action: nil, keyEquivalent: "")
        h.isEnabled = false
        menu.addItem(h)
        menu.addItem(item("Open Flight Line", #selector(openFlightLine), key: "o"))

        let projects = state?.projects ?? []
        let air = projects.filter { $0.flight.state == "airborne" || $0.flight.state == "spinning-up" }
        let airIDs = Set(air.map { $0.id })

        if !air.isEmpty {
            menu.addItem(.separator())
            for p in air {
                var title = p.name
                if let port = p.flight.port { title += " · :\(port)" }
                if p.flight.state == "spinning-up" { title += " (spinning up)" }
                let mi = NSMenuItem(title: title, action: nil, keyEquivalent: "")
                let sub = NSMenu()
                if let u = p.flight.url { sub.addItem(item("Open", #selector(openLink(_:)), rep: u)) }
                sub.addItem(item("Shut Down", #selector(shutDown(_:)), rep: p.id))
                mi.submenu = sub
                menu.addItem(mi)
            }
        }

        let ready = projects.filter { $0.repoExists && !airIDs.contains($0.id) }
        if !ready.isEmpty {
            menu.addItem(.separator())
            let launch = NSMenuItem(title: "Launch", action: nil, keyEquivalent: "")
            let launchMenu = NSMenu()
            var order: [String] = []
            var byCat: [String: [FleetState.Project]] = [:]
            for p in ready {
                if byCat[p.category] == nil { order.append(p.category) }
                byCat[p.category, default: []].append(p)
            }
            for cat in order {
                let catItem = NSMenuItem(title: cat, action: nil, keyEquivalent: "")
                let catMenu = NSMenu()
                for p in byCat[cat] ?? [] {
                    catMenu.addItem(item(p.name, #selector(launchProject(_:)), rep: p.id))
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
        menu.addItem(item("Quit Hangar", #selector(quitApp), key: "q"))
    }

    private func item(_ title: String, _ action: Selector, key: String = "", rep: Any? = nil) -> NSMenuItem {
        let mi = NSMenuItem(title: title, action: action, keyEquivalent: key)
        mi.target = self
        mi.representedObject = rep
        return mi
    }

    // MARK: Actions

    @objc private func openFlightLine() {
        if let url = URL(string: "http://localhost:\(Config.port)") { NSWorkspace.shared.open(url) }
    }

    @objc private func openLink(_ sender: NSMenuItem) {
        if let s = sender.representedObject as? String, let url = URL(string: s) { NSWorkspace.shared.open(url) }
    }

    @objc private func launchProject(_ sender: NSMenuItem) {
        if let id = sender.representedObject as? String { post("/api/launch/\(id)") }
    }

    @objc private func shutDown(_ sender: NSMenuItem) {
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
