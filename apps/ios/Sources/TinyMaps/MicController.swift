#if os(iOS)
import AVFoundation
import Foundation

/// The microphone for the page's voice search (site/voice-search.mjs) and "Hey Maps" wake-word listening.
/// A page on tinymaps://app is no secure context, so WebKit gives it no getUserMedia; the app records instead and
/// hands the page samples at 16 kHz, mono, Float32, about every 64 ms (bridge.js window.__tinymaps.mic).
@MainActor
final class MicController {
    static let shared = MicController()
    var toPage: (([String: Any]) -> Void)?
    /// the recording's blocks in the microphone's own format, for Apple's speech recognition (SpeechController)
    var onBuffer: ((AVAudioPCMBuffer) -> Void)?

    private var engine: AVAudioEngine?
    private static let rate = 16_000.0
    /// the latest start or stop: a start goes on only while it is still the latest
    private var turn = 0
    /// true while recording was requested by the page, even if temporarily paused for a spoken announcement
    private var active = false

    func fromPage(_ m: [String: Any]) {
        switch m["op"] as? String {
        case "mic.start": start()
        case "mic.stop": stop()
        default: break
        }
    }

    private func start() {
        stop()
        let mine = turn
        AVAudioApplication.requestRecordPermission { ok in
            Task { @MainActor in
                // (stopped, or started again, while iOS answered: this start is over)
                guard mine == self.turn else { return }
                guard ok else {
                    self.toPage?(["kind": "mic.error", "code": 1, "message": "microphone not allowed"])
                    return
                }
                self.active = true
                do { try self.record(notifyPage: true) } catch {
                    self.stop()
                    self.toPage?(["kind": "mic.error", "code": 2, "message": "\(error)"])
                }
            }
        }
    }

    /// Temporarily yields the hardware audio session while NavController/RideController speaks so speech never
    /// collides with .playAndRecord or routes through the earpiece.
    func pauseForVoice() {
        guard let engine else { return }
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        engine.reset()
        self.engine = nil
    }

    func resumeAfterVoice() {
        guard active, engine == nil else { return }
        do { try record(notifyPage: false) } catch {
            tmLog("tiny maps mic: resume after voice failed (%@)", "\(error)")
            stop()
        }
    }

    private func record(notifyPage: Bool) throws {
        if let old = engine {
            old.inputNode.removeTap(onBus: 0)
            old.stop()
            old.reset()
            engine = nil
        }
        try AudioSetup.beginMic()
        do {
            let engine = AVAudioEngine()
            let input = engine.inputNode
            let from = input.outputFormat(forBus: 0)
            // (no input at all, as for a moment while another app holds the microphone: a tap would stop the app)
            guard from.sampleRate > 0, from.channelCount > 0 else { throw CocoaError(.featureUnsupported) }
            guard let to = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: Self.rate, channels: 1, interleaved: false),
                  let converter = AVAudioConverter(from: from, to: to) else { throw CocoaError(.featureUnsupported) }
            let send: @Sendable (Data) -> Void = { [weak self] data in
                Task { @MainActor in self?.toPage?(["kind": "mic.data", "pcm": data.base64EncodedString()]) }
            }
            input.installTap(onBus: 0, bufferSize: AVAudioFrameCount(from.sampleRate * 0.064), format: from) { buffer, _ in
                // Deep-copy tap buffer synchronously before leaving the CoreAudio thread (CoreAudio reuses tap buffers).
                if let copy = Self.cloneBuffer(buffer) {
                    nonisolated(unsafe) let safeCopy = copy
                    Task { @MainActor in MicController.shared.onBuffer?(safeCopy) }
                }
                let frames = AVAudioFrameCount(Double(buffer.frameLength) * Self.rate / from.sampleRate) + 16
                guard let out = AVAudioPCMBuffer(pcmFormat: to, frameCapacity: frames) else { return }
                nonisolated(unsafe) var given = false
                var error: NSError?
                converter.convert(to: out, error: &error) { _, status in
                    if given { status.pointee = .noDataNow; return nil }
                    given = true
                    status.pointee = .haveData
                    return buffer
                }
                guard error == nil, out.frameLength > 0, let samples = out.floatChannelData?[0] else { return }
                send(Data(bytes: samples, count: Int(out.frameLength) * MemoryLayout<Float>.size))
            }
            engine.prepare()
            try engine.start()
            self.engine = engine
            if notifyPage { toPage?(["kind": "mic.started"]) }
        } catch {
            // Always restore the playback session even when AVAudioEngine fails before self.engine is assigned.
            AudioSetup.endMic()
            throw error
        }
    }

    private nonisolated static func cloneBuffer(_ buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
        guard buffer.frameLength > 0,
              let copy = AVAudioPCMBuffer(pcmFormat: buffer.format, frameCapacity: buffer.frameLength) else { return nil }
        copy.frameLength = buffer.frameLength
        let srcList = UnsafeMutableAudioBufferListPointer(buffer.mutableAudioBufferList)
        let dstList = UnsafeMutableAudioBufferListPointer(copy.mutableAudioBufferList)
        for i in 0..<min(srcList.count, dstList.count) {
            guard let src = srcList[i].mData, let dst = dstList[i].mData else { continue }
            let n = min(Int(srcList[i].mDataByteSize), Int(dstList[i].mDataByteSize))
            if n > 0 { memcpy(dst, src, n) }
            dstList[i].mDataByteSize = UInt32(n)
        }
        return copy
    }

    func stop() {
        turn += 1
        let wasActive = active || engine != nil
        active = false
        if let engine {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
            engine.reset()
            self.engine = nil
        }
        if wasActive { AudioSetup.endMic() }
    }
}
#endif
