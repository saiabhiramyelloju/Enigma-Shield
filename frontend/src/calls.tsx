import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { PhoneIncoming, PhoneOff, Phone } from "lucide-react";
import { api, Item, useSession } from "./lib";
type PeerInfo = {
  id: string;
  name: string;
  status: string;
  muted?: boolean;
  started?: number;
  receiving?: boolean;
  asking?: boolean;
  sharing?: boolean;
  consent?: boolean;
};
type Channel = {
  ready: boolean;
  info: PeerInfo | null;
  remote: MediaStream | null;
  error: string;
  dial: (id: string, name: string) => void;
  hang: () => void;
  mute: () => void;
  command: (type: string) => void;
  device: string;
  select: (id: string) => void;
};
const Calls = createContext<Channel>(null!);
export const useCalls = () => useContext(Calls);
export const wsURL = (path: string) =>
  (location.protocol === "https:" ? "wss://" : "ws://") +
  location.host +
  "/api/ws/" +
  path;
export function microphone(id: string) {
  if (!navigator.mediaDevices?.getUserMedia)
    throw Error("Microphone access requires localhost or HTTPS.");
  return navigator.mediaDevices.getUserMedia({
    video: false,
    audio: {
      deviceId: id ? { exact: id } : undefined,
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
}
export function release(stream?: MediaStream | null) {
  stream?.getTracks().forEach((t) => t.stop());
}
export function CallProvider({ children }: { children: ReactNode }) {
  const { user, online } = useSession(),
    nav = useNavigate(),
    loc = useLocation();
  const [ready, connect] = useState(false),
    [info, update] = useState<PeerInfo | null>(null),
    [remote, receive] = useState<MediaStream | null>(null),
    [error, say] = useState(""),
    [device, select] = useState("");
  const current = useRef<PeerInfo | null>(null),
    socket = useRef<WebSocket | null>(null),
    rtc = useRef<RTCPeerConnection | null>(null),
    local = useRef<MediaStream | null>(null),
    speaker = useRef<HTMLAudioElement>(null);
  const pending = useRef<RTCIceCandidateInit[]>([]),
    serial = useRef(0),
    outbound = useRef(false),
    lost = useRef(0),
    [blocked, block] = useState(false);
  function change(p: Partial<PeerInfo>) {
    if (current.current) {
      current.current = { ...current.current, ...p };
      update(current.current);
    }
  }
  function transmit(type: string, rest: Item = {}) {
    const s = socket.current;
    if (s?.readyState === 1)
      s.send(JSON.stringify({ type, id: current.current?.id, ...rest }));
  }
  function clear(reason = "") {
    serial.current++;
    outbound.current = false;
    clearTimeout(lost.current);
    current.current = null;
    update(null);
    pending.current = [];
    const pc = rtc.current;
    rtc.current = null;
    if (pc) {
      pc.ontrack = pc.onicecandidate = pc.onconnectionstatechange = null;
      pc.close();
    }
    release(local.current);
    local.current = null;
    receive(null);
    if (speaker.current) speaker.current.srcObject = null;
    block(false);
    say(reason);
  }
  function hang() {
    if (current.current) transmit("end");
    clear();
  }
  async function prepare(id: string) {
    const ticket = ++serial.current;
    let stream: MediaStream | null = null;
    try {
      stream = await microphone(id);
      if (ticket !== serial.current) {
        release(stream);
        return false;
      }
      local.current = stream;
      stream
        .getAudioTracks()
        .forEach((track) => (track.enabled = !current.current?.muted));
      const settings = await api("/voice/settings").catch(() => ({ ice: [] }));
      if (ticket !== serial.current) {
        release(stream);
        return false;
      }
      const pc = (rtc.current = new RTCPeerConnection({
        iceServers: settings.ice,
      }));
      pc.onicecandidate = (e) => {
        if (e.candidate) transmit("ice", { ice: e.candidate.toJSON() });
      };
      pc.ontrack = (e) => {
        if (e.track.kind !== "audio" || pc !== rtc.current) return;
        const input = new MediaStream([e.track]);
        receive(input);
        if (speaker.current) {
          speaker.current.srcObject = input;
          speaker.current.play().catch(() => block(true));
        }
      };
      pc.onconnectionstatechange = () => {
        if (pc !== rtc.current) return;
        const state = pc.connectionState;
        clearTimeout(lost.current);
        if (state === "connected")
          change({
            status: "Connected",
            started: current.current?.started || Date.now(),
          });
        if (state === "disconnected") {
          change({ status: "Reconnecting" });
          lost.current = window.setTimeout(() => {
            if (pc === rtc.current) hang();
          }, 10000);
        }
        if (state === "failed") {
          hang();
          say("Could not connect. Check network access or configure TURN.");
        }
      };
      stream.getAudioTracks().forEach((track) => {
        track.onended = hang;
        pc.addTrack(track, stream!);
      });
      return true;
    } catch (e) {
      release(stream);
      if (ticket === serial.current) {
        hang();
        say(
          (e as Error).name === "NotAllowedError"
            ? "Microphone permission denied."
            : "Could not start the call. Check microphone access and network settings.",
        );
      }
      return false;
    }
  }
  async function dial(link: string, name: string) {
    if (current.current || !ready || outbound.current) return;
    say("");
    outbound.current = true;
    nav("/live");
    // No capture until the explicit microphone confirmation on the live page.
    current.current = { id: "", name, status: "Ready to call" };
    update(current.current);
    outgoingLink.current = link;
  }
  const outgoingLink = useRef("");
  async function command(type: string) {
    if (!current.current) return;
    if (type === "start" || type === "accept") {
      change({ status: "Connecting" });
      if (!(await prepare(device))) return;
      if (type === "start") transmit("dial", { link: outgoingLink.current });
      else transmit("accept");
      return;
    }
    if (type === "reject") {
      transmit("reject");
      clear();
      return;
    }
    if (type === "mute") {
      const muted = !current.current.muted;
      local.current?.getAudioTracks().forEach((t) => (t.enabled = !muted));
      change({ muted });
      return;
    }
    if (type === "ask") {
      say("");
      change({ asking: true });
    }
    if (type === "grant" || type === "deny")
      change({ consent: false, sharing: type === "grant" });
    if (type === "release") change({ asking: false, receiving: false });
    if (type === "revoke") change({ sharing: false, consent: false });
    transmit(type);
  }
  async function handle(m: Item) {
    if (m.type === "ready") {
      connect(true);
      return;
    }
    if (m.type === "error") {
      clear(m.reason);
      return;
    }
    if (m.type === "incoming") {
      if (current.current) {
        transmit("reject", { id: m.id });
        return;
      }
      current.current = { id: m.id, name: m.name, status: "Incoming" };
      say("");
      update(current.current);
      return;
    }
    if (m.type === "ringing") {
      if (!current.current) {
        transmit("end", { id: m.id });
        return;
      }
      change({ id: m.id, status: "Ringing" });
      return;
    }
    if (!current.current || m.id !== current.current.id) return;
    if (m.type === "ended") {
      clear(m.reason);
      return;
    }
    if (m.type === "ask") {
      change({ consent: true });
      return;
    }
    if (m.type === "grant") {
      say("");
      change({ receiving: true, asking: false });
      return;
    }
    if (m.type === "deny" || m.type === "revoke") {
      change({ asking: false, receiving: false });
      say("Remote analysis permission declined or withdrawn.");
      return;
    }
    if (m.type === "release") {
      change({ sharing: false, consent: false });
      return;
    }
    const pc = rtc.current;
    if (!pc) return;
    if (m.type === "accepted") {
      change({ status: "Connecting" });
      if (m.offer) {
        await pc.setLocalDescription(await pc.createOffer());
        transmit("offer", { sdp: pc.localDescription?.sdp });
      }
    } else if (m.type === "offer" || m.type === "answer") {
      await pc.setRemoteDescription({ type: m.type, sdp: m.sdp });
      for (const ice of pending.current.splice(0))
        await pc.addIceCandidate(ice);
      if (m.type === "offer") {
        await pc.setLocalDescription(await pc.createAnswer());
        transmit("answer", { sdp: pc.localDescription?.sdp });
      }
    } else if (m.type === "ice") {
      if (pc.remoteDescription) await pc.addIceCandidate(m.ice);
      else if (pending.current.length < 64) pending.current.push(m.ice);
    }
  }
  useEffect(() => {
    if (!user || !online) return;
    let disposed = false,
      timer = 0,
      delay = 1000;
    function open() {
      const s = (socket.current = new WebSocket(wsURL("calls")));
      let chain = Promise.resolve();
      s.onmessage = (e) => {
        chain = chain
          .then(async () => {
            if (socket.current === s && !disposed)
              await handle(JSON.parse(e.data));
          })
          .catch(() => {
            if (socket.current === s) {
              hang();
              say("Call negotiation failed. Please retry.");
            }
          });
      };
      s.onopen = () => {
        delay = 1000;
      };
      s.onclose = () => {
        if (disposed) return;
        connect(false);
        clear("Signaling disconnected. Reconnecting…");
        timer = window.setTimeout(open, delay);
        delay = Math.min(30000, delay * 2);
      };
    }
    open();
    const leave = () => hang();
    window.addEventListener("pagehide", leave);
    return () => {
      disposed = true;
      clearTimeout(timer);
      window.removeEventListener("pagehide", leave);
      hang();
      socket.current?.close();
      socket.current = null;
      connect(false);
    };
  }, [user?.id, online]);
  useEffect(() => {
    if (
      loc.pathname !== "/live" &&
      current.current &&
      current.current.status !== "Incoming"
    )
      hang();
  }, [loc.pathname]);
  return (
    <Calls.Provider
      value={{
        ready,
        info,
        remote,
        error,
        dial,
        hang,
        mute: () => command("mute"),
        command,
        device,
        select,
      }}
    >
      {children}
      <audio autoPlay ref={speaker} />
      {blocked && info && (
        <button
          className="btn call-toast"
          onClick={() => speaker.current?.play().then(() => block(false))}
        >
          Play incoming audio
        </button>
      )}
      {info?.status === "Incoming" && (
        <aside
          role="alertdialog"
          aria-label="Incoming call"
          className="incoming stack"
        >
          <PhoneIncoming className="accent" />
          <strong>Incoming call · {info.name}</strong>
          <p>
            Accept to share your microphone. AI analysis requires separate
            consent.
          </p>
          <div className="actions">
            <button
              className="btn compact"
              onClick={() => {
                nav("/live");
                command("accept");
              }}
            >
              <Phone />
              Accept call
            </button>
            <button
              className="btn red compact"
              onClick={() => command("reject")}
            >
              <PhoneOff />
              Reject call
            </button>
          </div>
        </aside>
      )}
    </Calls.Provider>
  );
}
