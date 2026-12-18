#if os(iOS)
import AVFoundation
import Foundation

/// Single coordinator for the app's AVAudioSession across page audio, spoken navigation/ride prompts, and the
/// microphone (voice search / "Hey Maps").
///
/// Key invariants:
/// - Navigation and ride announcements ALWAYS play on the loudspeaker (or connected Bluetooth/CarPlay/headphones),
///   never on the earpiece (`builtInReceiver`).
/// - While an announcement is active, `MicController` is paused so `.playAndRecord` never collides with `.playback`
///   and never traps speech on the earpiece.
/// - Voice usage is ref-counted between `NavController` and `RideController`, so one ending never cuts off the other.
/// - Interruptions (phone calls, Siri, alarms), route changes, and media service resets are observed so playback never
///   deadlocks permanently in `speaking = true` and the session always recovers to `.playback`.
@MainActor
enum AudioSetup {
    private static var observersInstalled = false
    private static var voiceCount = 0
    private static var micActive = false
    private static var micPausedForVoice = false

    static func base() {
        installObserversIfNeeded()
        applyBase(deactivateFirst: false)
    }

    static func beginVoice() {
        installObserversIfNeeded()
        voiceCount += 1
        if micActive && !micPausedForVoice {
            micPausedForVoice = true
            MicController.shared.pauseForVoice()
        }
        applyVoice()
    }

    /// Re-verifies the voice session before each queued utterance in case iOS or another component changed route/category.
    static func ensureVoiceSession() {
        let session = AVAudioSession.sharedInstance()
        let onEarpiece = session.currentRoute.outputs.contains { $0.portType == .builtInReceiver }
        if session.category != .playback || session.mode != .voicePrompt || onEarpiece {
            applyVoice()
        }
    }

    static func endVoice() {
        if voiceCount > 0 { voiceCount -= 1 }
        guard voiceCount == 0 else { return }
        if micPausedForVoice {
            micPausedForVoice = false
            MicController.shared.resumeAfterVoice()
            return
        }
        applyBase(deactivateFirst: true)
    }

    static func beginMic() throws {
        installObserversIfNeeded()
        micActive = true
        micPausedForVoice = false
        let session = AVAudioSession.sharedInstance()
        // Use .default mode (never .measurement, which suppresses speaker dynamics and can force builtInReceiver on iOS)
        try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothHFP, .mixWithOthers])
        try session.setActive(true)
        // If no external route (Bluetooth/CarPlay/headphones) is connected and iOS still picked the earpiece, force speaker.
        if session.currentRoute.outputs.contains(where: { $0.portType == .builtInReceiver }) {
            try? session.overrideOutputAudioPort(.speaker)
        }
        logRoute("mic")
    }

    static func endMic() {
        micActive = false
        micPausedForVoice = false
        let session = AVAudioSession.sharedInstance()
        try? session.overrideOutputAudioPort(.none)
        if voiceCount > 0 {
            applyVoice()
        } else {
            applyBase(deactivateFirst: true)
        }
    }

    /// Legacy alias kept for call sites that want to restore base playback after voice/mic.
    static func afterVoice() {
        if voiceCount > 0 {
            applyVoice()
        } else if micActive && !micPausedForVoice {
            try? beginMic()
        } else {
            applyBase(deactivateFirst: true)
        }
    }

    private static func applyVoice() {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.overrideOutputAudioPort(.none)
            try session.setCategory(.playback, mode: .voicePrompt, options: [.duckOthers, .interruptSpokenAudioAndMixWithOthers])
            try session.setActive(true)
            if session.currentRoute.outputs.contains(where: { $0.portType == .builtInReceiver }) {
                try? session.overrideOutputAudioPort(.speaker)
            }
            logRoute("voice")
        } catch {
            tmLog("tiny maps audio: voice session failed (%@)", "\(error)")
        }
    }

    private static func applyBase(deactivateFirst: Bool) {
        let session = AVAudioSession.sharedInstance()
        try? session.overrideOutputAudioPort(.none)
        if deactivateFirst {
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
        }
        do {
            try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
            try session.setActive(true)
        } catch {
            tmLog("tiny maps audio: base session not set (%@)", "\(error)")
        }
    }

    private static func logRoute(_ tag: String) {
        let ports = AVAudioSession.sharedInstance().currentRoute.outputs.map { $0.portType.rawValue }.joined(separator: ",")
        tmLog("tiny maps audio (%@): route=[%@]", tag, ports)
    }

    private static func installObserversIfNeeded() {
        guard !observersInstalled else { return }
        observersInstalled = true
        let nc = NotificationCenter.default
        nc.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { note in
            let typeRaw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
            let optsRaw = note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
            Task { @MainActor in
                guard let typeRaw, let type = AVAudioSession.InterruptionType(rawValue: typeRaw) else { return }
                switch type {
                case .began:
                    tmLog("tiny maps audio: interruption began")
                    NavController.shared.audioInterrupted()
                    RideController.shared.audioInterrupted()
                case .ended:
                    let opts = AVAudioSession.InterruptionOptions(rawValue: optsRaw)
                    tmLog("tiny maps audio: interruption ended (shouldResume=%@)", "\(opts.contains(.shouldResume))")
                    afterVoice()
                    NavController.shared.audioResume()
                    RideController.shared.audioResume()
                @unknown default:
                    break
                }
            }
        }
        nc.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { _ in
            Task { @MainActor in
                let session = AVAudioSession.sharedInstance()
                if session.currentRoute.outputs.contains(where: { $0.portType == .builtInReceiver }) {
                    tmLog("tiny maps audio: route fell back to receiver, restoring speaker")
                    if voiceCount > 0 { applyVoice() }
                    else if micActive && !micPausedForVoice { try? session.overrideOutputAudioPort(.speaker) }
                    else { applyBase(deactivateFirst: false) }
                }
            }
        }
        nc.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: .main) { _ in
            Task { @MainActor in
                tmLog("tiny maps audio: media services reset")
                voiceCount = 0
                micPausedForVoice = false
                NavController.shared.audioInterrupted()
                RideController.shared.audioInterrupted()
                applyBase(deactivateFirst: false)
            }
        }
    }
}
#endif
