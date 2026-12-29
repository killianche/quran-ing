import UIKit
import AVFoundation
import MediaPlayer
import Capacitor

/// The lock screen must be able to resume without a running WebKit event loop.
/// Only one source owns the audio session. JS still controls queues and ayahs.
@objc(LockAudioPlugin)
public final class LockAudioPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LockAudioPlugin"
    public let jsName = "LockAudio"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "control", returnType: CAPPluginReturnPromise)]

    private let player = AVPlayer()
    private var track = ""
    private var speed: Float = 1
    private var finished = false
    private var requested = false
    private var resumeAfterInterruption = false
    private var details = [String: Any]()
    private var observations = [NSKeyValueObservation]()
    private var notifications = [NSObjectProtocol]()
    private var commands = [(MPRemoteCommand, Any)]()
    private var clock: Any?
    private var seekNumber = 0

    // Limit local playback to audio files in the application's own stores.
    private func source(_ path: String) -> URL? {
        if path == "/recitations/isa-37.m4a" {
            return Bundle.main.url(forResource: "isa-37", withExtension: "m4a", subdirectory: "public/recitations")
        }
        guard let url = URL(string: path) else { return nil }
        if url.scheme == "https", url.host != nil { return url }
        let prefix = "/_capacitor_file_"
        let local: String
        if url.isFileURL { local = url.path }
        else if url.scheme == "capacitor", url.host == "localhost", url.path.hasPrefix(prefix) {
            local = String(url.path.dropFirst(prefix.count))
        } else { return nil }
        let file = URL(fileURLWithPath: local).standardizedFileURL.resolvingSymlinksInPath()
        let root = URL(fileURLWithPath: NSHomeDirectory()).resolvingSymlinksInPath().path
        guard file.path.hasPrefix(root + "/Library/"),
              file.path.contains("/audio/") || file.path.contains("/Caches/lock-audio/"),
              ["mp3", "m4a"].contains(file.pathExtension.lowercased()) else { return nil }
        return file
    }

    @objc func control(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), !id.isEmpty, let op = call.getString("action") else {
            call.reject("Missing playback command")
            return
        }
        DispatchQueue.main.async { [self] in
            let seconds = max(0, call.getDouble("time") ?? 0)
            let rate = Float(min(3, max(0.25, call.getDouble("speed") ?? 1)))
            if op == "start" {
                guard let url = source(call.getString("src") ?? "") else {
                    call.reject("Unsupported audio source")
                    return
                }
                stop()
                track = id
                speed = rate
                details = [
                    MPMediaItemPropertyTitle: call.getString("title") ?? "Quran Ing",
                    MPMediaItemPropertyArtist: call.getString("artist") ?? "",
                    MPMediaItemPropertyAlbumTitle: call.getString("album") ?? ""
                ]
                if let path = URL(string: call.getString("artworkUrl") ?? "")?.path,
                   !path.contains(".."), path.hasPrefix("/icons/") || path.hasPrefix("/podcasts/"),
                   let root = Bundle.main.resourceURL,
                   let image = UIImage(contentsOfFile: root.appendingPathComponent("public" + path).path) {
                    details[MPMediaItemPropertyArtwork] = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
                }
                let item = AVPlayerItem(url: url)
                player.replaceCurrentItem(with: item)
                bindRemote(timeline: call.getBool("timeline") ?? true)
                observe(item)
                if seconds > 0 { seek(seconds) }
                _ = play()
            } else if id == track {
                switch op {
                case "play": _ = play()
                case "pause": pause()
                case "seek": seek(seconds)
                case "speed":
                    speed = rate
                    if requested { player.rate = rate }
                    publish()
                case "stop": stop()
                default: break
                }
            }
            call.resolve()
        }
    }

    private func play() -> Bool {
        guard let item = player.currentItem else { return false }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .default)
            try session.setActive(true)
        } catch {
            pause()
            return false
        }
        requested = true
        resumeAfterInterruption = false
        if item.status == .failed { failed(); return false }
        if finished { seek(0) }
        player.rate = speed
        reportState()
        return true
    }

    private func pause() {
        requested = false
        resumeAfterInterruption = false
        player.pause()
        publish()
        send("paused")
    }

    private func failed() {
        requested = false
        player.pause()
        publish()
        send("error")
    }

    private var position: Double {
        let t = player.currentTime().seconds
        return t.isFinite ? max(0, t) : 0
    }

    private var duration: Double {
        let d = player.currentItem?.duration.seconds ?? 0
        return d.isFinite ? max(0, d) : 0
    }

    private func seek(_ seconds: Double) {
        finished = false
        let target = max(0, duration > 0 ? min(duration, seconds) : seconds)
        seekNumber += 1
        let ticket = seekNumber
        player.seek(to: CMTime(seconds: target, preferredTimescale: 1000),
                    toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] _ in
            DispatchQueue.main.async {
                guard let self = self, self.seekNumber == ticket else { return }
                self.publish()
                self.send("seeked")
            }
        }
    }

    private func send(_ kind: String) {
        guard !track.isEmpty else { return }
        notifyListeners("state", data: ["id": track, "kind": kind, "time": position, "duration": duration])
    }

    private func publish() {
        guard !track.isEmpty else { return }
        var info = details
        info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = position
        info[MPNowPlayingInfoPropertyPlaybackRate] = player.timeControlStatus == .playing ? player.rate : 0
        info[MPNowPlayingInfoPropertyDefaultPlaybackRate] = speed
        if duration > 0 { info[MPMediaItemPropertyPlaybackDuration] = duration }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    private func reportState() {
        publish()
        guard requested else { return }
        if player.timeControlStatus == .playing { send("playing") }
        else if player.timeControlStatus == .waitingToPlayAtSpecifiedRate { send("waiting") }
    }

    private func observe(_ item: AVPlayerItem) {
        observations = [
            item.observe(\.status, options: [.initial, .new]) { [weak self] item, _ in
                DispatchQueue.main.async {
                    guard let self = self, self.player.currentItem === item else { return }
                    if item.status == .failed { self.failed() }
                    else if item.status == .readyToPlay { self.send("ready"); self.publish() }
                }
            },
            player.observe(\.timeControlStatus, options: [.new]) { [weak self] _, _ in
                DispatchQueue.main.async {
                    guard let self = self, self.player.currentItem === item else { return }
                    self.reportState()
                }
            }
        ]
        clock = player.addPeriodicTimeObserver(forInterval: CMTime(value: 1, timescale: 5),
                                               queue: .main) { [weak self] _ in
            guard let self = self, self.player.currentItem === item, self.requested else { return }
            self.send("time")
        }
        let center = NotificationCenter.default
        let session = AVAudioSession.sharedInstance()
        notifications = [
            center.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main) { [weak self] _ in
                guard let self = self, self.player.currentItem === item else { return }
                self.requested = false
                self.publish()
                self.finished = true
                self.send("ended")
            },
            center.addObserver(forName: .AVPlayerItemFailedToPlayToEndTime, object: item, queue: .main) { [weak self] _ in
                guard let self = self, self.player.currentItem === item else { return }
                self.failed()
            },
            center.addObserver(forName: AVAudioSession.routeChangeNotification, object: session, queue: .main) { [weak self] note in
                if note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue {
                    self?.pause()
                }
            },
            center.addObserver(forName: AVAudioSession.interruptionNotification, object: session, queue: .main) { [weak self] note in
                guard let self = self, let type = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt else { return }
                if type == AVAudioSession.InterruptionType.began.rawValue {
                    // iOS delivers suspension notices late, when the app wakes for Play.
                    if note.userInfo?[AVAudioSessionInterruptionWasSuspendedKey] as? Bool == true { return }
                    if note.userInfo?[AVAudioSessionInterruptionReasonKey] as? UInt == AVAudioSession.InterruptionReason.appWasSuspended.rawValue { return }
                    let resume = self.requested
                    self.pause()
                    self.resumeAfterInterruption = resume
                } else {
                    let options = note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
                    if self.resumeAfterInterruption && AVAudioSession.InterruptionOptions(rawValue: options).contains(.shouldResume) {
                        _ = self.play()
                    }
                    self.resumeAfterInterruption = false
                }
            },
            center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
                guard let self = self else { return }
                if self.requested { self.reportState() } else if !self.finished { self.send("paused") }
            }
        ]
    }

    private func bindRemote(timeline: Bool) {
        let remote = MPRemoteCommandCenter.shared()
        func bind(_ command: MPRemoteCommand, _ handler: @escaping (LockAudioPlugin, MPRemoteCommandEvent) -> Bool) {
            command.isEnabled = true
            let token = command.addTarget { [weak self] event -> MPRemoteCommandHandlerStatus in
                let run = { () -> MPRemoteCommandHandlerStatus in
                    guard let audio = self, !audio.track.isEmpty else { return .noSuchContent }
                    return handler(audio, event) ? .success : .commandFailed
                }
                return Thread.isMainThread ? run() : DispatchQueue.main.sync(execute: run)
            }
            commands.append((command, token))
        }
        bind(remote.playCommand) { audio, _ in audio.play() }
        bind(remote.pauseCommand) { audio, _ in audio.pause(); return true }
        bind(remote.togglePlayPauseCommand) { audio, _ in
            if !audio.requested { return audio.play() }
            audio.pause()
            return true
        }
        if timeline {
            for (command, direction) in [(remote.skipBackwardCommand, -1.0), (remote.skipForwardCommand, 1.0)] {
                command.preferredIntervals = [10]
                bind(command) { audio, event in
                    let interval = (event as? MPSkipIntervalCommandEvent)?.interval ?? 10
                    audio.seek(audio.position + direction * interval)
                    return true
                }
            }
            bind(remote.changePlaybackPositionCommand) { audio, event in
                guard let target = (event as? MPChangePlaybackPositionCommandEvent)?.positionTime else { return false }
                audio.seek(target)
                return true
            }
        } else {
            bind(remote.previousTrackCommand) { audio, _ in audio.send("prev"); return true }
            bind(remote.nextTrackCommand) { audio, _ in audio.send("next"); return true }
        }
    }

    private func stop() {
        guard !track.isEmpty else { return }
        requested = false
        resumeAfterInterruption = false
        seekNumber += 1
        track = ""
        finished = false
        observations.removeAll()
        for token in notifications { NotificationCenter.default.removeObserver(token) }
        notifications.removeAll()
        for (command, token) in commands { command.removeTarget(token); command.isEnabled = false }
        commands.removeAll()
        if let clock = clock { player.removeTimeObserver(clock) }
        clock = nil
        player.pause()
        player.replaceCurrentItem(with: nil)
        details.removeAll()
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}
