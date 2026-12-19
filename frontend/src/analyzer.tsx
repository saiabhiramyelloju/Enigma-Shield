import { FamilyReport } from "./FamilyReport";
import { useEffect, useState } from "react";
import {
  Link,
  useNavigate,
  useSearchParams,
  useParams,
} from "react-router-dom";
import {
  Image,
  MessageSquareText,
  Mic,
  ScanLine,
  UploadCloud,
  ArrowRight,
  FileDown,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  Item,
  samples,
  useTask,
  local,
  Meter,
  api,
  useSession,
  useData,
  State,
  download,
  client,
} from "./lib";
import { Auth } from "./auth";
import * as Dialog from "@radix-ui/react-dialog";
import { motion } from "motion/react";
import { AcousticCard } from "./acoustic";
let latest: Item | null = null;
export function liveResult(value: Item) {
  latest = value;
}
export function forget() {
  latest = null;
}
function Evidence({ items }: { items: Item[] }) {
  return items.length ? (
    <>
      {items.map((x) => (
        <details key={x.name}>
          <summary>
            {x.name}
            <span className="accent float-right">+{x.points}</span>
          </summary>
          <p>{x.reason}</p>
        </details>
      ))}
    </>
  ) : (
    <p>No matching indicators. A low score does not guarantee safety.</p>
  );
}
function AudioPreview({ file, url }: { file: File; url: string }) {
  const [points, set] = useState<number[]>([]);
  useEffect(() => {
    let active = true;
    if (file.size <= 10485760)
      file
        .arrayBuffer()
        .then((data) =>
          new OfflineAudioContext(1, 1, 12000).decodeAudioData(data),
        )
        .then((buf) => {
          const signal = buf.getChannelData(0),
            len = Math.max(1, Math.floor(signal.length / 80));
          if (active)
            set(
              Array.from({ length: 80 }, (_, j) => {
                let max = 0;
                for (let k = j * len; k < (j + 1) * len; k += 4)
                  max = Math.max(max, Math.abs(signal[k] || 0));
                return max;
              }),
            );
        })
        .catch(() => set([]));
    return () => {
      active = false;
    };
  }, [file]);
  return (
    <>
      <div className="wave">
        {points.map((x, i) => (
          <i key={i} style={{ height: 3 + 42 * x, animation: "none" }} />
        ))}
      </div>
      <audio controls src={url} />
    </>
  );
}
function FilePanel({
  tab,
  select,
  file,
}: {
  tab: string;
  select: (x: File) => void;
  file: File | null;
}) {
  const [url, set] = useState("");
  useEffect(() => {
    if (file) {
      const u = URL.createObjectURL(file);
      set(u);
      return () => URL.revokeObjectURL(u);
    }
  }, [file]);
  const image = tab === "image";
  return (
    <>
      <label
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files[0]) select(e.dataTransfer.files[0]);
        }}
      >
        <UploadCloud />
        {file
          ? file.name
          : "Choose or drop a " + (image ? "screenshot" : "recording")}
        <small>
          {image
            ? "Paste image or use PNG, JPEG, WEBP · 5 MB"
            : "WAV, MP3, M4A, OGG, WEBM · 10 MB · 2 minutes"}
        </small>
        <input
          aria-label={"Upload " + tab}
          type="file"
          accept={image ? ".png,.jpg,.jpeg,.webp" : ".wav,.mp3,.ogg,.webm,.m4a"}
          onChange={(e) => {
            if (e.target.files?.[0]) select(e.target.files[0]);
          }}
        />
      </label>
      {file &&
        url &&
        (image ? (
          <img className="shot" alt="Selected screenshot" src={url} />
        ) : (
          <AudioPreview file={file} url={url} />
        ))}
    </>
  );
}
export function Analyzer() {
  const [params] = useSearchParams(),
    nav = useNavigate(),
    { user, online } = useSession();
  const [tab, setTab] = useState(params.get("tab") || "text"),
    [text, set] = useState(samples[Number(params.get("sample") ?? -1)] || ""),
    [file, attach] = useState<File | null>(null);
  const [shared, receive] = useState<{
    media: File | null;
    text: string;
  } | null>(null);
  const [inspection, inspect] = useState<Item | null>(null);
  const [msg, say] = useState(""),
    [screen, update] = useState(local("")),
    [show, login] = useState(false),
    [phase, stage] = useState("");
  const { run, busy, notice } = useTask();
  const media = useData("/privacy", !!user && online);
  function change(value: string) {
    if (busy) return;
    inspect(null);
    setTab(value);
    attach(null);
    set("");
    say("");
  }
  function choose(f: File) {
    if (busy) return;
    if (f.size > (f.type.startsWith("image/") ? 5 : 10) * 1048576) {
      say("File too large. Choose a smaller file.");
      return;
    }
    inspect(null);
    attach(f);
    set("");
    say("");
  }
  useEffect(() => {
    if (params.get("fixture"))
      fetch("/sample.png")
        .then((r) => r.blob())
        .then((b) => choose(new File([b], "sample.png", { type: "image/png" })))
        .catch(() => say("Select an image to continue."));
    const key = location.hash.split("#share=")[1];
    if (key && navigator.serviceWorker?.controller) {
      const channel = new MessageChannel();
      channel.port1.onmessage = ({ data }) => {
        if (data && (data.media || data.text)) receive(data);
        else
          say(
            "Share expired or unsupported. Paste or upload the file manually.",
          );
      };
      navigator.serviceWorker.controller.postMessage({ share: key }, [
        channel.port2,
      ]);
      window.history.replaceState(null, "", "/analyze");
    }
  }, []);
  useEffect(() => {
    if (!shared) return;
    const timer = setTimeout(() => receive(null), 90000);
    return () => clearTimeout(timer);
  }, [shared]);
  useEffect(() => {
    const t = setTimeout(() => update(local(text)), 220);
    return () => clearTimeout(t);
  }, [text]);
  useEffect(() => {
    function paste(e: ClipboardEvent) {
      const f = e.clipboardData?.files[0];
      if (tab === "image" && f?.type.startsWith("image/")) {
        e.preventDefault();
        choose(f);
      }
    }
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [tab, busy]);
  function submit(extract = false) {
    if (!user) {
      login(true);
      return;
    }
    run(async () => {
      stage("Validating input");
      if (extract && file) {
        const body = new FormData();
        body.set("file", file);
        stage("Extracting communication");
        const data = await api("/analyze/" + tab, "POST", body);
        inspect(data);
        set(data.text);
        say(data.warning || "Check the extracted text before analyzing.");
      } else {
        stage("Detecting manipulation indicators · Evaluating risk");
        const result = await api("/analyze/text", "POST", {
          text,
          input_type: tab[0].toUpperCase() + tab.slice(1),
          acoustic_receipt: inspection?.acoustic_receipt,
        });
        stage("Generating recommendations");
        latest = { ...result, user: user.id, recording: tab === "audio" ? file : null };
        await client.invalidateQueries({ queryKey: ["/dashboard"] });
        client.removeQueries({ queryKey: ["/analyses"], exact: true });
        nav("/results/" + (result.id || "private"));
      }
    });
  }
  return (
    <div className="cols">
      <article className="stack">
        <Dialog.Root
          open={!!shared}
          onOpenChange={(v) => {
            if (!v) receive(null);
          }}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="overlay" />
            <Dialog.Content className="modal">
              <article className="stack">
                <Dialog.Title>Review shared content?</Dialog.Title>
                <Dialog.Description>
                  {shared?.media?.name || "Shared text"} will open in this
                  browser. Only text will be screened locally. Extraction or
                  final analysis requires a separate submission.
                </Dialog.Description>
                <button
                  className="btn"
                  onClick={() => {
                    if (!shared) return;
                    if (shared.media) {
                      setTab(
                        shared.media.type.startsWith("audio")
                          ? "audio"
                          : "image",
                      );
                      choose(shared.media);
                    }
                    set(shared.text);
                    receive(null);
                  }}
                >
                  Open for review
                </button>
                <Dialog.Close className="btn ghost">Discard</Dialog.Close>
              </article>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <div className="tabs">
          {(
            [
              ["text", "Text", MessageSquareText],
              ["audio", "Voice", Mic],
              ["image", "Screenshot", Image],
            ] as const
          ).map(([id, name, I]) => (
            <button
              key={id}
              disabled={busy}
              aria-pressed={tab === id}
              onClick={() => change(id)}
            >
              <I />
              {name}
            </button>
          ))}
        </div>
        {tab === "text" ? (
          <select
            aria-label="Sample message"
            value=""
            onChange={(e) => set(samples[+e.target.value])}
          >
            <option value="" disabled>
              Load a sample message
            </option>
            {[
              "Normal conversation",
              "Family impersonation",
              "Medical emergency",
              "Fraud awareness",
            ].map((name, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </select>
        ) : (
          <>
            <FilePanel tab={tab} file={file} select={choose} />
            {tab === "audio" && (
              <small>
                Speech assessment ·{" "}
                {media.data?.deepfake || "Sign in to check availability"}
                {media.data && !media.data.audio
                  ? " · Whisper Tiny offline. Enter a transcript below."
                  : ""}
              </small>
            )}
            <button
              className="btn ghost"
              disabled={!file || busy || !online}
              onClick={() => submit(true)}
            >
              {tab === "image" ? "Extract text" : "Analyze recording"}
            </button>
          </>
        )}
        {inspection?.acoustic && <AcousticCard info={inspection.acoustic} />}
        {msg && <p role="status">{msg}</p>}
        <div>
          <label>
            {tab === "text" ? "Message to check" : "Editable transcript"}
            <textarea
              aria-label="Communication"
              maxLength={5000}
              placeholder="Paste or type a message here…"
              value={text}
              onChange={(e) => set(e.target.value)}
              rows={8}
            />
          </label>
          <div className="spread">
            <small>{text.length} / 5000</small>
            <button onClick={() => change(tab)}>Clear</button>
          </div>
        </div>
        <small>
          Only submitted content goes to the configured server. Check for
          private details first.
        </small>
        {busy && <small>{phase}</small>}
        {notice}
        <button
          className="btn"
          disabled={!online || busy || text.trim().length < 2}
          onClick={() => submit()}
        >
          <ScanLine />
          {user ? "Analyze message" : "Sign in to analyze"}
        </button>
        <Dialog.Root open={show && !user} onOpenChange={login}>
          <Dialog.Portal>
            <Dialog.Overlay className="overlay" />
            <Dialog.Content className="modal" aria-describedby={undefined}>
              <Dialog.Title className="sr-only">Sign in</Dialog.Title>
              <Auth embedded />
              <Dialog.Close className="icon close" aria-label="Close">
                <X />
              </Dialog.Close>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </article>
      <article className="stack">
        <div className="kicker">Preliminary screening</div>
        <div aria-live="polite" className="score">
          <Meter score={screen.score} />
          <h3>
            {!text
              ? "Waiting for text"
              : screen.score >= 60
                ? "High risk"
                : screen.score >= 30
                  ? "Medium risk"
                  : "Low risk"}
          </h3>
          <small>Browser rules only · Not a fraud probability</small>
        </div>
        <Evidence items={screen.indicators} />
      </article>
    </div>
  );
}
function Highlight({ a }: { a: Item }) {
  const chars = Array.from(a.text as string);
  const match = a.indicators.filter((x: Item) => x.start != null);
  return (
    <blockquote>
      {chars.map((c, i) =>
        match.some((x: Item) => i >= x.start && i < x.end) ? (
          <mark key={i}>{c}</mark>
        ) : (
          c
        ),
      )}
    </blockquote>
  );
}
function RecordingPreview({ file }: { file: File }) {
  const [url, updateUrl] = useState("");
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    updateUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  return (
    <section className="stack">
      <strong>Recording attached · {file.name}</strong>
      {url && <audio controls aria-label="Preview recording" src={url} style={{width:"100%"}} />}
      <small>Check the recording before sending. A temporary playback copy is shared with your accepted circle. Only share with permission.</small>
    </section>
  );
}

async function familyClip(file: File) {
  // Mono 12 kHz PCM keeps a two-minute JSON request below 4 MB.
  const rate = 12000;
  const input = await file.arrayBuffer();
  const decoded = await new OfflineAudioContext(1, 1, rate)
    .decodeAudioData(input)
    .catch(() => { throw Error("Cannot prepare this recording. Try a WAV or MP3 file."); });
  if (!decoded.length || decoded.length > rate * 120)
    throw Error("Choose a recording up to two minutes long.");
  const ctx = new OfflineAudioContext(1, decoded.length, rate);
  const src = ctx.createBufferSource();
  src.buffer = decoded;
  src.connect(ctx.destination);
  src.start();
  const samples = (await ctx.startRendering()).getChannelData(0);
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
  }
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 8192)
    parts.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  return btoa(parts.join(""));
}

export function Results() {
  const { id } = useParams(),
    { user, refresh } = useSession(),
    nav = useNavigate();
  const own =
    latest?.user === user?.id && (latest?.id || "private") === id
      ? latest
      : null;
  const q = useData("/analyses/" + id, id !== "private"),
    [include, set] = useState(false),
    [summary, write] = useState("");
  const recording: File | null = own?.recording ?? null;
  const { run, notice, busy } = useTask();
  useEffect(
    () => () => {
      latest = null;
    },
    [],
  );
  const a = own ? { ...own, status: q.data?.status || own.status } : q.data;
  if (!a)
    return id === "private" ? (
      <p>
        Private result cleared. <Link to="/analyze">Start again</Link>
      </p>
    ) : (
      <State q={q} />
    );
  const n = a.risk_score >= 60 ? 2 : 1;
  return (
    <motion.div
      initial={{ opacity: 0.3, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="cols"
    >
      <article className="stack">
        <div className="spread">
          <div>
            <div className="kicker">{a.input_type} assessment</div>
            <h2 className={a.risk_level}>{a.risk_level} risk</h2>
            <small>Risk indicator, not probability</small>
          </div>
          <Meter score={a.risk_score} />
        </div>
        {a.acoustic && <AcousticCard info={a.acoustic} />}
        {a.text && (
          <>
            <h3>
              {a.input_type === "Audio"
                ? "Reviewed transcript"
                : "Communication"}
            </h3>
            <Highlight a={a} />
          </>
        )}
        {a.amounts?.length > 0 && (
          <small>Amounts mentioned · {a.amounts.join(", ")}</small>
        )}
        <h3>Why this score?</h3>
        <Evidence items={a.indicators} />
        <small>
          Text model · {a.classifier_result} · {a.model_version || "Rules only"}{" "}
          · {a.processing_time.toFixed(1)} ms
        </small>
        <p>
          A score cannot prove fraud or safety. The classifier learned from
          synthetic English messages and can miss or misread context.
        </p>
      </article>
      <article className="stack">
        <ShieldCheck className="accent" />
        <h2>Verify independently</h2>
        <p>
          Pause before acting. Call a known number, then ask{" "}
          {n === 2 ? "two trusted people" : "a trusted person"} to check the
          claim through a separate channel.
        </p>
        {a.id ? (
          <>
            <strong className={a.status === "Conflict" ? "High" : ""}>
              {a.status === "Conflict"
                ? "Conflict · Possible impersonation. Do not act."
                : a.status}
            </strong>
            {["Not requested", "Cancelled", "Expired"].includes(a.status) &&
            a.input_type === "Audio" && !recording ? (
              <section className="stack">
                <strong>Recording required</strong>
                <p>
                  This result has no recording attached. Live mode and saved reports
                  do not retain audio. Upload the original file, analyze it and send
                  both from the new results page.
                </p>
                <Link className="btn" to="/analyze?tab=audio">Upload recording</Link>
              </section>
            ) : ["Not requested", "Cancelled", "Expired"].includes(a.status) ? (
              <>
                <label>
                  Summary to share
                  <textarea
                    rows={3}
                    maxLength={240}
                    value={summary}
                    onChange={(e) => write(e.target.value)}
                    placeholder="Can you independently check whether everyone is safe?"
                  />
                </label>
                <FamilyReport preview report={{ ...a, voice_state: a.acoustic?.state }} />
                <small>
                  Your accepted family circle will receive your name, summary and this
                  report for up to five minutes. They can keep copies.
                </small>
                {recording && <RecordingPreview file={recording} />}
                <button
                  className="btn"
                  disabled={busy || summary.trim().length < 5}
                  onClick={() =>
                    run(async () => {
                      const audio = recording ? await familyClip(recording) : undefined;
                      const sent = await api("/emergencies", "POST", {
                        analysis_id: a.id,
                        summary,
                        share_report: true,
                        audio_pcm: audio,
                      });
                      if (recording && !sent.has_audio)
                        throw Error("Recording unavailable. Cancel this request in Verification Center and analyze the file again.");
                      refresh();
                      nav("/verify");
                    })
                  }
                >
                  {busy ? "Working…" : recording ? "Send report and audio" : "Send report"}
                  <ArrowRight />
                </button>
              </>
            ) : (
              <Link className="btn" to="/verify">
                View verification
              </Link>
            )}
            {a.text && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={include}
                  onChange={(e) => set(e.target.checked)}
                />
                Include transcript in PDF
              </label>
            )}
            <button
              className="btn ghost"
              disabled={busy}
              onClick={() =>
                run(async () =>
                  download(
                    await api(
                      "/analyses/" + id + "/report",
                      include ? "POST" : "GET",
                      include ? { text: a.text } : undefined,
                      true,
                    ),
                    "Shield-" + id + ".pdf",
                  ),
                )
              }
            >
              <FileDown /> Download PDF
            </button>
          </>
        ) : (
          <p>
            History is disabled. For a saved report or verification,{" "}
            <Link to="/privacy">enable history</Link> and analyze again.
          </p>
        )}
        {notice}
        <Link className="accent" to="/analyze">
          New analysis →
        </Link>
      </article>
    </motion.div>
  );
}
