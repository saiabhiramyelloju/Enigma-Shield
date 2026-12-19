import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  AudioLines,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Radio,
  ShieldCheck,
  Square,
  TriangleAlert,
  UsersRound,
} from "lucide-react";
import { api, Item, useData, useTask, Meter, useSession } from "./lib";
import { AcousticCard } from "./acoustic";
import { microphone, release, useCalls, wsURL } from "./calls";
import { liveResult } from "./analyzer";

function duration(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
function since(start?: number) {
  return start
    ? duration(Math.max(0, Math.floor((Date.now() - start) / 1000)))
    : "00:00";
}
// One request in flight and at most one waiting window, even on a cold start.
function microphoneWindows(
  csrf: string,
  report: (result: Item) => void,
  fail: (message: string) => void,
) {
  const size = 64600, hop = 32000;
  const buffer = new Int16Array(size);
  let used = 0, dropped = 0, stopped = false;
  let pending: Int16Array | undefined;
  let request: AbortController | undefined;
  let state: string | undefined;
  let failures = 0;
  async function processWindow(samples: Int16Array) {
    const controller = new AbortController();
    request = controller;
    const started = performance.now();
    const timeout = setTimeout(() => controller.abort(), 45000);
    try {
      const bytes = new Uint8Array(samples.buffer);
      const parts: string[] = [];
      for (let i = 0; i < bytes.length; i += 8192)
        parts.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
      const response = await fetch("/api/voice/window", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Shield": "1", "X-CSRF": csrf },
        body: JSON.stringify({ pcm: btoa(parts.join("")), context: state }),
        cache: "no-store",
        signal: controller.signal,
      });
      if (stopped) return;
      if (response.status === 401 || response.status === 403) {
        fail("Refresh the page and sign in again to use Live Protection.");
        return;
      }
      if (response.status === 409) {
        fail("End the call before starting the microphone.");
        return;
      }
      if (!response.ok) throw Error("Analysis unavailable");
      const result = await response.json();
      if (stopped) return;
      state = result.context;
      failures = 0;
      result.stats.dropped += dropped;
      result.stats.received += dropped;
      result.stats.latency_ms = performance.now() - started;
      report(result);
    } catch {
      if (stopped) return;
      dropped++;
      if (++failures >= 3)
        fail("Live analysis could not reach the server. Check your connection and restart.");
    } finally {
      clearTimeout(timeout);
      request = undefined;
      const next = pending;
      pending = undefined;
      if (!stopped && next) void processWindow(next);
    }
  }
  return {
    push(frame: Int16Array) {
      if (stopped) return;
      for (let at = 0; at < frame.length;) {
        const count = Math.min(size - used, frame.length - at);
        buffer.set(frame.subarray(at, at + count), used);
        used += count;
        at += count;
        if (used === size) {
          if (request) {
            if (pending) dropped++;
            pending = buffer.slice();
          } else void processWindow(buffer.slice());
          buffer.copyWithin(0, hop);
          used -= hop;
        }
      }
    },
    stop() {
      stopped = true;
      request?.abort();
      pending = undefined;
      state = undefined;
      buffer.fill(0);
    },
  };
}
function capture(csrf: string) {
  let context: AudioContext | undefined,
    source: MediaStreamAudioSourceNode | undefined,
    node: AudioWorkletNode | undefined,
    socket: WebSocket | undefined,
    windows: ReturnType<typeof microphoneWindows> | undefined,
    owned: MediaStream | undefined,
    closed = false;
  function stop() {
    closed = true;
    windows?.stop();
    release(owned);
    if (node) node.port.onmessage = null;
    source?.disconnect();
    node?.disconnect();
    if (socket) {
      socket.onclose = null;
      socket.onmessage = null;
      socket.close();
    }
    if (context && context.state !== "closed") void context.close();
  }
  async function start(
    device: string,
    remote: MediaStream | null,
    id: string | undefined,
    onFrame: (samples: Int16Array) => void,
    onReport: (r: Item) => void,
    onStop: (msg: string) => void,
    onOpen: () => void,
  ) {
    try {
      if (!window.isSecureContext || !window.AudioWorkletNode)
        throw Error("Use a browser with AudioWorklet on localhost or HTTPS.");
      context = new AudioContext({ sampleRate: 16000 });
      await context.resume();
      if (closed) return;
      const stream = remote || (await microphone(device));
      if (!remote) owned = stream;
      if (closed) {
        release(owned);
        return;
      }
      const track = stream.getAudioTracks()[0];
      if (!track || track.readyState !== "live")
        throw Error("Audio track unavailable.");
      track.addEventListener(
        "ended",
        () => {
          if (!closed) onStop("Audio input ended.");
        },
        { once: true },
      );
      await context.audioWorklet.addModule("/voice-worklet.js");
      if (closed) return;
      if (context.sampleRate !== 16000)
        throw Error("The browser could not provide 16 kHz audio.");
      if (!remote) {
        windows = microphoneWindows(csrf, onReport, onStop);
        source = context.createMediaStreamSource(stream);
        node = new AudioWorkletNode(context, "shield-capture", {
          numberOfOutputs: 1, outputChannelCount: [1],
        });
        node.port.onmessage = ({ data }) => {
          if (closed) return;
          const frame = new Int16Array(data);
          onFrame(frame);
          windows?.push(frame);
        };
        source.connect(node);
        node.connect(context.destination);
        onOpen();
        return;
      }
      const url = "protection?source=remote&call=" + encodeURIComponent(id || "");
      socket = new WebSocket(wsURL(url));
      socket.onclose = () => {
        if (!closed)
          onStop(
            "Analysis disconnected. The input was released. Restart when ready.",
          );
      };
      socket.onmessage = (e) => {
        if (!closed) onReport(JSON.parse(e.data));
      };
      socket.onopen = () => {
        if (closed || !context) return;
        try {
          source = context.createMediaStreamSource(stream);
          node = new AudioWorkletNode(context, "shield-capture", {
            numberOfOutputs: 1,
            outputChannelCount: [1],
          });
          node.port.onmessage = ({ data }) => {
            if (closed || !socket || socket.readyState !== 1) return;
            if (socket.bufferedAmount > 32000) {
              onStop(
                "Upload could not keep up. Restart on a stable connection.",
              );
              return;
            }
            onFrame(new Int16Array(data));
            socket.send(data);
          };
          source.connect(node);
          node.connect(context.destination);
          onOpen();
        } catch {
          onStop("Audio capture could not start.");
        }
      };
    } catch (e) {
      if (!closed)
        onStop(
          (e as Error).name === "NotAllowedError"
            ? "Microphone permission denied. Allow microphone access in site settings and try again."
            : (e as Error).message,
        );
    }
  }
  return { start, stop };
}
export default function Protection() {
  const call = useCalls(),
    info = call.info;
  const settings = useData("/voice/settings").data;
  const contacts =
    useData<Item[]>("/contacts").data?.filter((c) => c.status === "Accepted") ||
    [];
  const [devices, list] = useState<MediaDeviceInfo[]>([]),
    [report, set] = useState<Item | null>(null),
    [problem, error] = useState(""),
    [started, begin] = useState<number>(),
    [waiting, wait] = useState(false),
    [bars, draw] = useState<number[]>([]),
    [level, input] = useState(0),
    [dismissed, dismiss] = useState("");
  const [, tick] = useState(0);
  const driver = useRef<ReturnType<typeof capture> | null>(null),
    [origin, source] = useState("");
  const { run, notice, busy } = useTask(),
    { user } = useSession(),
    nav = useNavigate();
  async function devicesNow() {
    try {
      list(
        (await navigator.mediaDevices.enumerateDevices()).filter(
          (x) => x.kind === "audioinput",
        ),
      );
    } catch {
      list([]);
    }
  }
  const [summary, write] = useState("");
  function finish(message = "") {
    driver.current?.stop();
    driver.current = null;
    begin(undefined);
    wait(false);
    draw([]);
    input(0);
    error(message);
  }
  function stop() {
    finish();
    if (info?.receiving || info?.asking) call.command("release");
  }
  function listen(remote: MediaStream | null = null) {
    if (driver.current) return;
    const current = (driver.current = capture(user?.csrf || ""));
    error("");
    wait(true);
    write("");
    set(null);
    dismiss("");
    source(remote ? "Incoming caller" : "Microphone");
    current.start(
      call.device,
      remote,
      info?.id,
      (pcm) => {
        let energy = 0;
        const frame = [];
        for (let i = 0; i < pcm.length; i += 50) {
          let peak = 0;
          for (let j = i; j < i + 50; j++) {
            const value = pcm[j] / 32768;
            peak = Math.max(peak, Math.abs(value));
            energy += value * value;
          }
          frame.push(peak);
        }
        draw(frame);
        input(Math.sqrt(energy / pcm.length));
      },
      set,
      (msg) => {
        finish(msg);
        if (remote) call.command("release");
      },
      () => {
        wait(false);
        begin(Date.now());
        devicesNow();
      },
    );
  }
  useEffect(() => {
    devicesNow();
    const leave = () => finish();
    window.addEventListener("pagehide", leave);
    navigator.mediaDevices?.addEventListener("devicechange", devicesNow);
    return () => {
      leave();
      window.removeEventListener("pagehide", leave);
      navigator.mediaDevices?.removeEventListener("devicechange", devicesNow);
    };
  }, []);
  useEffect(() => {
    if (info?.receiving && call.remote) {
      finish();
      listen(call.remote);
      return () => finish();
    }
    if (info && driver.current) finish();
  }, [info?.receiving, call.remote, !!info]);
  useEffect(() => {
    if (!started && !info?.started) return;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [started, info?.started]);
  // Do not carry a previous participant's assessment into another call.
  useEffect(() => {
    if (info?.status === "Ready to call" || info?.status === "Connecting") {
      set(null);
      source("");
      write("");
    }
  }, [info?.status]);
  const monitoring = waiting || !!started;
  const both = report?.acoustic_warning && report?.language_warning;
  const warning = both
    ? "Combined warning"
    : report?.acoustic_warning
      ? "Voice warning"
      : report?.language_warning
        ? "Communication warning"
        : "";
  const risk = report?.risk,
    metrics = report?.stats;
  function verify() {
    const text = report?.transcript || summary;
    if (!text?.trim() || text.trim().length < 2) {
      document.getElementById("verify-text")?.focus();
      return;
    }
    stop();
    if (info) call.hang();
    run(async () => {
      const result = await api("/analyze/text", "POST", {
        text,
        input_type: "Audio",
        acoustic_receipt: report?.acoustic_receipt,
      });
      liveResult({ ...result, user: user?.id });
      nav("/results/" + (result.id || "private"));
    });
  }
  return (
    <div className="stack protection">
      <div className="spread">
        <div>
          <div className="kicker">Voice monitoring</div>
          <h2>Listen for warning signs</h2>
        </div>
        <div className="voice-status">
          <span
            className={
              settings?.acoustic &&
              report?.acoustic?.state !== "Model unavailable"
                ? "on"
                : ""
            }
          />{" "}
          {report?.acoustic?.state === "Model unavailable"
            ? "AASIST-L · Model unavailable"
            : settings?.deepfake || "Checking AASIST-L"}
          <span className={settings?.audio ? "on" : ""} /> Whisper{" "}
          {settings?.audio ? "Tiny" : "offline"}
        </div>
      </div>
      {info && info.status !== "Incoming" && (
        <article className="stack call-panel">
          <div className="spread">
            <div>
              <div className="kicker">Enigma voice call</div>
              <h3>{info.name}</h3>
              <small>
                {info.status} · {since(info.started)}
              </small>
            </div>
            <div className="actions">
              {info.status === "Ready to call" ? (
                <button className="btn" onClick={() => call.command("start")}>
                  <Phone />
                  Call with microphone
                </button>
              ) : (
                <button className="btn ghost" onClick={call.mute}>
                  {info.muted ? <MicOff /> : <Mic />}
                  {info.muted ? "Unmute" : "Mute"}
                </button>
              )}
              <button
                className="btn red"
                onClick={() => {
                  stop();
                  call.hang();
                }}
              >
                <PhoneOff />
                End call
              </button>
            </div>
          </div>
          {info.status === "Connected" && (
            <div className="stack">
              <p>
                WebRTC audio. Each person controls whether their voice can be
                sent to this server for analysis.
              </p>
              {info.consent && (
                <div role="alert" className="stack consent">
                  <strong>
                    {info.name} requests permission to analyze your voice.
                  </strong>
                  <p>
                    Enigma Shield will process your speech on its server and
                    display a transcript and risk assessment to {info.name}. No
                    live recording is saved. They can choose to save a risk
                    assessment.
                  </p>
                  <div className="actions">
                    <button
                      className="btn"
                      onClick={() => call.command("grant")}
                    >
                      Allow voice analysis
                    </button>
                    <button
                      className="btn ghost"
                      onClick={() => call.command("deny")}
                    >
                      Decline analysis
                    </button>
                  </div>
                </div>
              )}
              {info.sharing && (
                <div className="spread consent">
                  <strong>AI analysis of your voice is enabled</strong>
                  <button
                    className="btn ghost compact"
                    onClick={() => call.command("revoke")}
                  >
                    Withdraw consent
                  </button>
                </div>
              )}
              {!info.receiving && (
                <button
                  disabled={!call.remote || info.asking}
                  className="btn ghost"
                  onClick={() => call.command("ask")}
                >
                  {info.asking
                    ? "Waiting for consent…"
                    : "Request caller analysis"}
                </button>
              )}
            </div>
          )}
        </article>
      )}
      {call.error && <p role="status">{call.error}</p>}
      {warning && dismissed !== warning && (
        <div className="stack alarm" role="alert">
          <strong>
            <TriangleAlert />{" "}
            {both ? "High priority · Acoustic and language warnings" : warning}
          </strong>
          {report?.acoustic_warning && (
            <p>
              Possible AI-generated voice detected. Independently verify the
              caller before trusting the request.
            </p>
          )}
          {report?.language_warning && (
            <p>
              Potential emergency scam detected. Contact your family member
              through a trusted channel.
            </p>
          )}
          {report?.acoustic_warning && (
            <small>
              Experimental. Even a human voice can trigger this warning,
              especially after compression or playback.
            </small>
          )}
          <div className="actions">
            <a href="#review" className="btn ghost compact">
              View analysis details
            </a>
            <a href="#verify" className="btn compact">
              Verify with family
            </a>
            <button onClick={() => dismiss(warning)}>
              {monitoring ? "Continue listening" : "Dismiss warning"}
            </button>
          </div>
        </div>
      )}
      <div className="cols">
        <div className="stack">
          <article className="stack studio">
            <div className="spread">
              <div className="voice-label">
                <Radio />
                {started
                  ? origin + " · Listening"
                  : waiting
                    ? "Connecting…"
                    : info
                      ? "Caller analysis off"
                      : "Microphone off"}
              </div>
              <strong className="timer">{since(started)}</strong>
            </div>
            <div className="scope" role="img" aria-label="Live audio waveform">
              {Array.from({ length: 64 }, (_, i) => (
                <i
                  key={i}
                  style={{ height: 3 + Math.min(94, (bars[i] || 0) * 180) }}
                />
              ))}
            </div>
            <div>
              <div className="spread">
                <small>Input level</small>
                <small>
                  {level > 0
                    ? Math.round(20 * Math.log10(level)) + " dBFS"
                    : "—"}
                </small>
              </div>
              <div className="track">
                <div
                  className="accent"
                  style={{
                    width:
                      Math.max(
                        0,
                        100 + (20 * Math.log10(level || 0.00001) * 100) / 60,
                      ) + "%",
                  }}
                />
              </div>
            </div>
            <label>
              Microphone
              <select
                value={call.device}
                disabled={
                  monitoring || (!!info && info.status !== "Ready to call")
                }
                onChange={(e) => call.select(e.target.value)}
              >
                <option value="">System default</option>
                {devices
                  .filter((d) => !!d.deviceId)
                  .map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || "Input " + (i + 1)}
                    </option>
                  ))}
              </select>
            </label>
            {!info && (
              <small>
                Start only with everyone’s consent. Audio streams to your
                configured server for analysis. No recordings are saved. This
                mode does not access calls in other apps.
              </small>
            )}
            {monitoring ? (
              <button className="btn red" onClick={stop}>
                <Square />
                Stop Live Protection
              </button>
            ) : !info ? (
              <button className="btn" onClick={() => listen()}>
                <Mic />
                Start Live Protection
              </button>
            ) : null}
            {problem && (
              <p className="error" role="alert">
                {problem}
              </p>
            )}
            <small>
              {monitoring
                ? "Speak for at least five seconds. The first result may take longer while the models load."
                : "Audio processing is idle."}
            </small>
          </article>
          <article className="stack">
            <div className="spread">
              <h3>Live transcript</h3>
              <small>{origin}</small>
            </div>
            <p aria-live="polite">
              {report?.transcript ||
                (report && !report.language_available
                  ? "Whisper unavailable. Acoustic analysis operates independently."
                  : "Words will appear here after speech is detected.")}
            </p>
            <small>
              Automatic transcription can miss, repeat or mishear words. Check
              the claim before acting.
            </small>
          </article>
        </div>
        <div className="stack" id="review">
          <article className="stack">
            <div className="spread">
              <div>
                <div className="kicker">Communication risk</div>
                <h3>{risk ? risk.level + " risk" : "Awaiting language"}</h3>
                <small>Highest text score this session</small>
              </div>
              {risk ? (
                <Meter score={risk.score} />
              ) : (
                <AudioLines className="accent" />
              )}
            </div>
            {risk?.evidence?.map((e: Item) => (
              <div key={e.name}>
                <strong>{e.name}</strong>
                <p>“{e.phrase}”</p>
              </div>
            ))}
            <small>
              Language pressure cannot establish how the voice was made.
            </small>
          </article>
          <AcousticCard info={report?.acoustic} />
          <article className="stack">
            <div className="voice-label">
              <Activity /> Processing
            </div>
            <div className="voice-grid">
              {[
                ["Received", metrics?.received],
                ["Processed", metrics?.processed],
                ["Quiet / short", metrics?.skipped],
                ["Silent subset", metrics?.silent_skipped],
                ["Dropped", metrics?.dropped],
                ["Recent votes", report?.acoustic?.windows],
                ["Latency", metrics && Math.round(metrics.latency_ms) + " ms"],
                [
                  "Inference",
                  metrics && Math.round(metrics.inference_ms) + " ms",
                ],
                ["Process CPU", metrics && Math.round(metrics.cpu_ms) + " ms"],
                [
                  "Process RSS",
                  metrics && Math.round(metrics.memory_mb) + " MiB",
                ],
                ["Real-time factor", metrics?.real_time_factor?.toFixed(2)],
                [
                  "Model size",
                  settings?.model_bytes
                    ? Math.round(settings.model_bytes / 1024) + " KiB"
                    : null,
                ],
              ].map(([label, n]) => (
                <div key={label}>
                  <small>{label}</small>
                  <strong>{n ?? "—"}</strong>
                </div>
              ))}
            </div>
            <small>
              Times include shared server activity. Warnings stay visible for
              this session until dismissed.
            </small>
          </article>
        </div>
      </div>
      <div className="split" id="verify">
        <article className="stack">
          <div className="voice-label">
            <ShieldCheck /> Independent verification
          </div>
          <p>
            End monitoring and any call to review the language and approve a
            short summary for family. The transcript is never shared
            automatically.
          </p>
          {!report?.transcript && (
            <label>
              Claim to review
              <input
                id="verify-text"
                maxLength={5000}
                value={summary}
                onChange={(e) => write(e.target.value)}
                placeholder="Enter the reported emergency"
              />
            </label>
          )}
          {user?.history_enabled ? (
            <button
              className="btn"
              disabled={busy || !(report?.transcript || summary).trim()}
              onClick={verify}
            >
              Verify with family
            </button>
          ) : (
            <Link to="/privacy">Enable history to request verification</Link>
          )}
          {notice}
        </article>
        <article className="stack">
          <div className="voice-label">
            <UsersRound /> Contact saved family member
          </div>
          <small>
            Call a trusted person separately to check the story.{" "}
            {call.ready ? "Signaling connected" : "Connecting to signaling…"}
          </small>
          {contacts.map((c) => (
            <button
              key={c.id}
              className="btn ghost"
              disabled={!call.ready || !!info}
              onClick={() => {
                stop();
                call.dial(c.id, c.name);
                window.scrollTo(0, 0);
              }}
            >
              <Phone />
              Call {c.name}
            </button>
          ))}
          {!contacts.length && (
            <Link to="/family" className="accent">
              Invite a trusted member →
            </Link>
          )}
        </article>
      </div>
    </div>
  );
}
