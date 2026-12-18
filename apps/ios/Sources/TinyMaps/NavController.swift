#if os(iOS)
import AppCore
import AudioToolbox
import AVFoundation
import CoreLocation
import UIKit

/// Turn by turn that goes on with the screen locked (docs/apps.md, "Navigation with the screen locked"; Bogen file
/// "tiny vienna", page "iOS App"). WebKit stops the page's scripts when the iPhone is locked, so once a navigation
/// starts the app says every announcement itself, also while the page is in front (NavEngine, the page's own rules
/// and words), each only once:
/// - the page hands over the route and its words (nav.start, nav.route after it planned again), and renders the
///   sentences the app asks for with its own voice (nav.need, answered by nav.clip); a sentence without its clip is
///   said by the phone's speech engine;
/// - the page's other words while navigating (a speed camera, "push the bike from here") come as nav.say;
/// - off the route while the page sleeps, the app asks the routing service itself and tells the page (nav.rerouted)
///   when it is back; at the destination or by "Navigation beenden" (the page's nav.stop, Siri) it ends.
/// Core Location runs in the background for it (the blue indicator, no automatic pause), the announcements duck the
/// music and give it back after each one.
@MainActor
final class NavController: NSObject, CLLocationManagerDelegate, AVAudioPlayerDelegate, AVSpeechSynthesizerDelegate {
    static let shared = NavController()

    /// messages to the page (the web view sets it)
    var toPage: (([String: Any]) -> Void)?
    /// the services' user agent (Web/phone/app.json), for the routing service
    var userAgent = "nenaj-maps-app/1.0 (+https://github.com/marselnenaj/tiny-maps)"

    private var engine: NavEngine?
    private var goal: [Double] = []
    private var lang = "de-AT"
    private var clips: [String: URL] = [:]
    private var rerouted: NavRoute?
    private var lastReroute = Date.distantPast
    private var routing = false
    /// the page's "Ansagen" switch: off, nothing is said (the navigation itself goes on)
    private(set) var muted = false
    /// why the navigation ended while the page was not in front (it could not hear nav.ended then)
    private var endedAsleep: String?

    private let location = CLLocationManager()
    private var player: AVAudioPlayer?
    private let speech = AVSpeechSynthesizer()
    private var queue: [(text: String, url: URL?, cue: Bool, why: String, ephemeral: Bool)] = []
    /// sentences waiting for the page's clip (asked for when the move came up without one), until their deadline
    private var awaiting: [String: (cue: Bool, task: Task<Void, Never>)] = [:]
    /// every sentence goes once within a short dedupe window so a late clip doesn't repeat the same prompt
    private var started: [String: Date] = [:]
    private var speaking = false
    private var playingEphemeralURL: URL?
    private var afterTask: Task<Void, Never>?
    private var navGen = 0
    private let clipDir = FileManager.default.temporaryDirectory.appendingPathComponent("nav-clips", isDirectory: true)
    private lazy var session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.urlCache = nil
        c.httpShouldSetCookies = false
        return URLSession(configuration: c)
    }()

    var active: Bool { engine != nil }

    override init() {
        super.init()
        location.delegate = self
        location.desiredAccuracy = kCLLocationAccuracyBestForNavigation
        location.distanceFilter = kCLDistanceFilterNone
        speech.delegate = self
    }

    func fromPage(_ m: [String: Any]) {
        switch m["op"] as? String {
        case "nav.start": start(m)
        case "nav.route":
            // the page planned again (it was in front): update route, goal, name, and profile if changed
            guard let engine, let r = Self.decode(NavRoute.self, m["route"]) else { return }
            if let g = (m["goal"] as? [NSNumber])?.map(\.doubleValue), g.count == 2 { goal = g }
            else if let last = r.line.last, last.count == 2 { goal = last }
            if let name = m["name"] as? String { LiveController.shared.navGoal = name }
            if let profStr = m["profile"] as? String, let newProf = NavEngine.Profile(rawValue: profStr), newProf != engine.profile {
                self.engine = NavEngine(route: r, profile: newProf, phrases: engine.phrases)
                location.activityType = newProf == .car ? .automotiveNavigation : newProf == .bike ? .fitness : .otherNavigation
            } else {
                engine.load(r)
            }
            rerouted = nil
            askClips()
        case "nav.clip": clip(m)
        case "nav.say":
            // the page's words (all of them in the app, also outside a navigation: a ride's stops, a speed camera,
            // the bike pushed, voice preview), with the page's voice when it sent a clip, else the phone's speech
            guard let text = m["text"] as? String, !text.isEmpty else { return }
            if !active, let l = m["lang"] as? String { lang = l }
            let url = store(m["wav"] as? String, text: text)
            say(text, url: url, cue: (m["cue"] as? Bool) ?? false, why: url != nil ? "the page's sentence" : "the page had no voice", dedupe: false, ephemeral: url != nil)
        case "nav.stop":
            // (ended by the person: what is being said stops at once; at the destination the arrival is still said)
            let arrived = (m["arrived"] as? Bool) ?? false
            stop(nil)
            if !arrived { stopAudio() }
        case "nav.voice":
            muted = !((m["on"] as? Bool) ?? true)
            if muted { stopAudio() }
        case "nav.hello":
            // (ended while the page slept, by the island's button, Siri or the arrival: the page hears it now)
            if engine == nil, let why = endedAsleep { toPage?(["kind": "nav.ended", "reason": why]) }
            endedAsleep = nil
            // (and whether the island's button switched the announcements meanwhile)
            if engine != nil { toPage?(["kind": "nav.voice", "on": !muted]) }
            askClips()
            // the page is back in front: the route the app planned meanwhile, so the map shows what is said
            if let r = rerouted, let data = try? JSONEncoder().encode(r), let json = try? JSONSerialization.jsonObject(with: data) {
                toPage?(["kind": "nav.rerouted", "route": json])
                rerouted = nil
            }
        default: break
        }
    }

    private func start(_ m: [String: Any]) {
        guard let r = Self.decode(NavRoute.self, m["route"]), let phrases = Self.decode(NavPhrases.self, m["phrases"]),
              let profile = NavEngine.Profile(rawValue: m["profile"] as? String ?? "") else {
            // (the page then announces itself: it waits for nav.started)
            tmLog("tiny maps: nav.start not readable (route %@, phrases %@)", String(describing: Self.decode(NavRoute.self, m["route"]) != nil),
                  String(describing: Self.decode(NavPhrases.self, m["phrases"]) != nil))
            return
        }
        stopAudio()
        navGen += 1
        clips.removeAll()
        try? FileManager.default.removeItem(at: clipDir)
        try? FileManager.default.createDirectory(at: clipDir, withIntermediateDirectories: true)
        engine = NavEngine(route: r, profile: profile, phrases: phrases)
        goal = (m["goal"] as? [NSNumber])?.map(\.doubleValue) ?? (r.line.last ?? [])
        LiveController.shared.navGoal = m["name"] as? String ?? ""
        lang = m["lang"] as? String ?? "de-AT"
        rerouted = nil
        muted = false
        started.removeAll()
        location.activityType = profile == .car ? .automotiveNavigation : profile == .bike ? .fitness : .otherNavigation
        startLocation()
        toPage?(["kind": "nav.started"])
        askClips()
    }

    /// Ends the navigation. reason: nil when the page ended it, else what to tell the page ("arrived", "siri")
    func stop(_ reason: String?) {
        guard engine != nil else { return }
        engine = nil
        LiveController.shared.navEnded(arrived: reason == "arrived")
        endedAsleep = UIApplication.shared.applicationState == .active ? nil : reason
        location.stopUpdatingLocation()
        location.allowsBackgroundLocationUpdates = false
        rerouted = nil
        if let reason { toPage?(["kind": "nav.ended", "reason": reason]) }
        // what is being said may finish; nothing new is queued
        queue.removeAll()
    }

    /* ---------- the page's voice ---------- */

    private var lastAsk = Date.distantPast

    private func askClips() {
        guard let engine else { return }
        lastAsk = Date()
        let missing = engine.sentences().filter { clips[$0] == nil }
        if !missing.isEmpty { toPage?(["kind": "nav.need", "texts": missing]) }
    }

    private func clip(_ m: [String: Any]) {
        guard active, let text = m["text"] as? String else { return }
        if let url = store(m["wav"] as? String, text: text) {
            clips[text] = url
            // a move that is waiting for exactly this clip is said now, with the page's voice
            if let w = awaiting.removeValue(forKey: text) {
                w.task.cancel()
                say(text, url: url, cue: w.cue, why: "clip came after it was asked for")
            }
        }
    }

    /// A move: with the page's clip when there is one; else, while the page is awake, the page is asked for this very
    /// sentence and up to 6 s are waited for it; asleep (the screen locked), or after that, nothing is said, unless
    /// the person chose Apple's voice
    private func sayMove(_ text: String, cue: Bool) {
        if let url = clips[text] { say(text, url: url, cue: cue, why: "clip ready"); return }
        guard UIApplication.shared.applicationState == .active, awaiting[text] == nil else {
            say(text, url: nil, cue: cue, why: "no clip, the page sleeps")
            return
        }
        toPage?(["kind": "nav.need", "texts": [text], "first": true])
        let task = Task { @MainActor [weak self] in
            try? await Task.sleep(for: .seconds(6))
            guard !Task.isCancelled, let self, self.awaiting.removeValue(forKey: text) != nil else { return }
            self.say(text, url: self.clips[text], cue: cue, why: "no clip within 6 s")
        }
        awaiting[text] = (cue, task)
    }

    private func store(_ wav: String?, text: String) -> URL? {
        guard let wav, !wav.isEmpty, let data = Data(base64Encoded: wav) else { return nil }
        try? FileManager.default.createDirectory(at: clipDir, withIntermediateDirectories: true)
        let url = clipDir.appendingPathComponent(UUID().uuidString + ".wav")
        return (try? data.write(to: url)) != nil ? url : nil
    }

    /* ---------- the position ---------- */

    private func startLocation() {
        if location.authorizationStatus == .notDetermined { location.requestWhenInUseAuthorization() }
        // (in the background too: the app keeps running for it, with the blue indicator, without pausing)
        location.allowsBackgroundLocationUpdates = true
        location.pausesLocationUpdatesAutomatically = false
        location.showsBackgroundLocationIndicator = true
        location.startUpdatingLocation()
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        MainActor.assumeIsolated {
            guard let fix = locations.last(where: { $0.horizontalAccuracy >= 0 && $0.horizontalAccuracy <= 100 }), let engine else { return }
            // (while the page is awake, the sentences still missing are asked for now and then, so a locked screen
            // later finds them ready)
            if UIApplication.shared.applicationState == .active, Date().timeIntervalSince(lastAsk) > 15 { askClips() }
            // (a position older than half a minute, kept by Core Location, says nothing about where the person is now)
            guard -fix.timestamp.timeIntervalSinceNow < 30 else { return }
            for e in engine.update(lon: fix.coordinate.longitude, lat: fix.coordinate.latitude, accuracy: fix.horizontalAccuracy) {
                switch e {
                case let .say(text, cue): sayMove(text, cue: cue)
                case .offRoute: offRoute(from: fix)
                case let .arrived(text):
                    say(text, url: clips[text], cue: true, why: clips[text] != nil ? "clip ready" : "no clip for the arrival")
                    stop("arrived")
                }
            }
            // the Dynamic Island and the lock screen (LiveController)
            if self.engine === engine { LiveController.shared.nav(engine, muted: muted) }
        }
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        MainActor.assumeIsolated {
            if engine != nil, location.authorizationStatus == .authorizedWhenInUse || location.authorizationStatus == .authorizedAlways {
                startLocation()
            }
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: any Error) {}

    /* ---------- a new route while the page sleeps ---------- */

    private func offRoute(from fix: CLLocation) {
        // the page in front plans again itself (and sends nav.route); the app does it only while the page sleeps
        guard UIApplication.shared.applicationState != .active, !routing, Date().timeIntervalSince(lastReroute) > 20,
              let engine, goal.count == 2,
              let url = NavEngine.routeURL(profile: engine.profile, from: [fix.coordinate.longitude, fix.coordinate.latitude], to: goal) else { return }
        routing = true
        lastReroute = Date()
        say(engine.phrases.rerouting, url: clips[engine.phrases.rerouting], cue: false, why: "rerouting while the page sleeps")
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        req.setValue(NavEngine.apiOrigin, forHTTPHeaderField: "Origin")
        let gen = navGen
        Task { [weak self] in
            let data = try? await self?.session.data(for: req).0
            await MainActor.run {
                guard let self else { return }
                self.routing = false
                guard self.navGen == gen, let data, let r = NavEngine.route(fromAPI: data), let engine = self.engine else { return }
                engine.load(r)
                if UIApplication.shared.applicationState == .active,
                   let enc = try? JSONEncoder().encode(r), let json = try? JSONSerialization.jsonObject(with: enc) {
                    self.toPage?(["kind": "nav.rerouted", "route": json])
                    self.rerouted = nil
                    self.askClips()
                } else {
                    self.rerouted = r
                }
            }
        }
    }

    /* ---------- saying it over the music ---------- */

    private func say(_ text: String, url: URL?, cue: Bool, why: String, dedupe: Bool = true, ephemeral: Bool = false) {
        guard !muted else {
            if ephemeral, let url { try? FileManager.default.removeItem(at: url) }
            return
        }
        let now = Date()
        started = started.filter { now.timeIntervalSince($0.value) < 15 }
        if dedupe, started[text] != nil {
            tmLog("tiny maps voice: dropped (said already): %@", text)
            if ephemeral, let url { try? FileManager.default.removeItem(at: url) }
            return
        }
        // (a sentence waiting for its clip is not said twice either)
        awaiting.removeValue(forKey: text)?.task.cancel()
        queue.append((text, url, cue, why, ephemeral))
        if !speaking { playNext() }
    }

    private func playNext() {
        afterTask?.cancel()
        afterTask = nil
        if let u = playingEphemeralURL {
            try? FileManager.default.removeItem(at: u)
            playingEphemeralURL = nil
        }
        guard !queue.isEmpty else { quiet(); return }
        let item = queue.removeFirst()
        // (no clip and Apple's voice not chosen: nothing is said, and the music is not ducked for it)
        if item.url == nil && !VoiceChoice.system {
            tmLog("tiny maps voice: silent (%@, Apple's voice not chosen): %@", item.why, item.text)
            playNext()
            return
        }
        if !speaking {
            speaking = true
            AudioSetup.beginVoice()
        } else {
            AudioSetup.ensureVoiceSession()
        }
        if let url = item.url, let p = try? AVAudioPlayer(contentsOf: url) {
            p.delegate = self
            player = p
            playingEphemeralURL = item.ephemeral ? url : nil
            if p.play() {
                started[item.text] = Date()
                tmLog("tiny maps voice: page (%@): %@", item.why, item.text)
                return
            }
            if item.ephemeral { try? FileManager.default.removeItem(at: url); playingEphemeralURL = nil }
        }
        // (no clip: Apple's voice only when the person chose it in the settings; else this sentence is not said)
        guard VoiceChoice.system else {
            tmLog("tiny maps voice: silent (%@, Apple's voice not chosen): %@", item.why, item.text)
            after()
            return
        }
        started[item.text] = Date()
        tmLog("tiny maps voice: system (%@): %@", item.url != nil ? "the clip did not play" : item.why, item.text)
        let u = AVSpeechUtterance(string: item.text)
        u.voice = AVSpeechSynthesisVoice(language: lang) ?? AVSpeechSynthesisVoice(language: String(lang.prefix(2)))
        speech.usesApplicationAudioSession = true
        speech.speak(u)
    }

    private func quiet() {
        afterTask?.cancel()
        afterTask = nil
        if let u = playingEphemeralURL {
            try? FileManager.default.removeItem(at: u)
            playingEphemeralURL = nil
        }
        guard speaking else { return }
        speaking = false
        AudioSetup.endVoice()
    }

    private func stopAudio() {
        afterTask?.cancel()
        afterTask = nil
        for w in awaiting.values { w.task.cancel() }
        awaiting.removeAll()
        for item in queue where item.ephemeral {
            if let u = item.url { try? FileManager.default.removeItem(at: u) }
        }
        queue.removeAll()
        player?.stop()
        player = nil
        speech.stopSpeaking(at: .immediate)
        quiet()
    }

    func audioInterrupted() {
        afterTask?.cancel()
        afterTask = nil
        player?.stop()
        player = nil
        speech.stopSpeaking(at: .immediate)
        if speaking {
            speaking = false
            AudioSetup.endVoice()
        }
    }

    func audioResume() {
        if !speaking, !queue.isEmpty { playNext() }
    }

    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        MainActor.assumeIsolated { after() }
    }

    nonisolated func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: (any Error)?) {
        MainActor.assumeIsolated {
            tmLog("tiny maps voice: audio decode error (%@)", "\(error?.localizedDescription ?? "?")")
            after()
        }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        MainActor.assumeIsolated { after() }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        MainActor.assumeIsolated { after() }
    }

    private func after() {
        afterTask?.cancel()
        afterTask = Task { @MainActor [weak self] in
            try? await Task.sleep(for: .milliseconds(300))
            guard !Task.isCancelled else { return }
            self?.playNext()
        }
    }

    static func decode<T: Decodable>(_ type: T.Type, _ raw: Any?) -> T? {
        guard let raw, JSONSerialization.isValidJSONObject(raw), let data = try? JSONSerialization.data(withJSONObject: raw) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }
}
#endif
