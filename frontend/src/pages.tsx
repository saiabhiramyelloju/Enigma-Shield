import { FamilyReport } from "./FamilyReport";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  HistoryList,
  useSession,
  useTask,
  useData,
  download,
  State,
  Item,
  api,
  client,
  date,
} from "./lib";
import { forget } from "./analyzer";
import {
  Leaf,
  ScanLine,
  UsersRound,
  ShieldCheck,
  TriangleAlert,
  Clock3,
  AlertCircle,
  UserPlus,
  Mic,
  Image,
  MessageSquareText,
  Trash2,
} from "lucide-react";
export function Dashboard() {
  const { user } = useSession(),
    q = useData("/dashboard"),
    d = q.data;
  if (!d) return <State q={q} />;
  return (
    <div className="stack">
      <div className="spread">
        <div>
          <div className="kicker">Protection overview</div>
          <h2>Welcome, {user?.full_name.split(" ")[0]}</h2>
        </div>
        <Link className="btn" to="/analyze">
          <ScanLine />
          New Analysis
        </Link>
      </div>
      <div className="tri">
        {[
          [ScanLine, "Analyzed", d.screened, "/history"],
          [TriangleAlert, "High risk", d.risk.High || 0, "/history"],
          [Clock3, "Pending checks", d.pending, "/verify"],
          [ShieldCheck, "Confirmed claims", d.confirmed, "/verify"],
          [AlertCircle, "Denied claims", d.conflicts, "/verify"],
          [UsersRound, "Trusted contacts", d.trusted, "/family"],
        ].map(([I, name, value, to]: any) => (
          <Link className="tile stat" key={name} to={to}>
            <I />
            <span>{name}</span>
            <strong>{value}</strong>
          </Link>
        ))}
      </div>
      <div className="actions">
        {[
          [MessageSquareText, "Analyze text", "/analyze"],
          [Mic, "Upload voice", "/analyze?tab=audio"],
          [Image, "Upload screenshot", "/analyze?tab=image"],
          [ShieldCheck, "Verify emergency", "/verify"],
          [UserPlus, "Add contact", "/family"],
        ].map(([I, title, to]: any) => (
          <Link key={title} className="btn ghost compact" to={to}>
            <I />
            {title}
          </Link>
        ))}
      </div>
      <div className="cols">
        <article>
          <div className="spread">
            <h3>Recent activity</h3>
            <Link to="/history">All history →</Link>
          </div>
          <HistoryList rows={d.recent} />
        </article>
        <article>
          <h3>Risk distribution</h3>
          {["High", "Medium", "Low"].map((level) => (
            <div key={level}>
              <div className="spread">
                <small>{level}</small>
                {d.risk[level] || 0}
              </div>
              <div className="track">
                <div
                  className={level}
                  style={{
                    width:
                      ((d.risk[level] || 0) / (d.screened || 1)) * 100 + "%",
                  }}
                />
              </div>
            </div>
          ))}
          <Link to="/sustainability" className="row">
            <Leaf />
            {d.inferences} classifier calls · {d.cpu_ms.toFixed(1)} ms CPU
          </Link>
        </article>
      </div>
    </div>
  );
}
export function History() {
  const q = useData<Item[]>("/analyses");
  return (
    <article>
      <div className="spread">
        <h2>Saved assessments</h2>
        <Link to="/privacy">Manage history</Link>
      </div>
      {q.data ? <HistoryList rows={q.data} /> : <State q={q} />}
    </article>
  );
}
import { useCalls } from "./calls";
export function Family() {
  const call = useCalls();
  const q = useData<Item[]>("/contacts"),
    { refresh } = useSession(),
    { run, notice, busy } = useTask();
  function mutate(url: string, method = "POST", body?: unknown) {
    run(async () => {
      await api("/contacts/" + url, method, body);
      refresh();
    });
  }
  return (
    <div className="cols">
      <article className="stack">
        <h2>Your trusted people</h2>
        <p>
          Both people must agree before they can verify a claim. Check the
          account owner independently first.
        </p>
        {!q.data ? (
          <State q={q} />
        ) : q.data.length ? (
          q.data.map((c) => (
            <div key={c.id} className="member">
              <strong>{c.name}</strong>
              <small>
                {c.relationship} ·{" "}
                {c.status === "Accepted"
                  ? "Accepted"
                  : c.incoming
                    ? "Invitation received"
                    : "Invitation sent"}
              </small>
              <div className="actions">
                {c.status === "Accepted" && (
                  <button
                    className="btn compact"
                    disabled={!call.ready || !!call.info}
                    onClick={() => call.dial(c.id, c.name)}
                  >
                    Call {c.name}
                  </button>
                )}
                {c.status === "Pending" && c.incoming ? (
                  <>
                    <button
                      className="btn compact"
                      disabled={busy}
                      onClick={() => mutate(c.id + "/accept")}
                    >
                      Accept
                    </button>
                    <button onClick={() => mutate(c.id + "/decline")}>
                      Decline
                    </button>
                  </>
                ) : (
                  <button
                    className="danger"
                    onClick={() =>
                      confirm(
                        "Remove this connection and access to open requests?",
                      ) && mutate(c.id, "DELETE")
                    }
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          ))
        ) : (
          <p>No connections yet. Invite a registered family member.</p>
        )}
        <Link to="/verify" className="accent">
          Verification center →
        </Link>
      </article>
      <article className="stack">
        <UserPlus className="accent" />
        <h3>Invite a contact</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            mutate(
              "invite",
              "POST",
              Object.fromEntries(new FormData(e.currentTarget)),
            );
          }}
        >
          <label>
            Registered email
            <input name="email" type="email" required />
          </label>
          <label>
            Relationship
            <select name="relationship">
              {[
                "Father",
                "Mother",
                "Brother",
                "Sister",
                "Spouse",
                "Guardian",
                "Friend",
                "Other",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <button className="btn" disabled={busy}>
            Send invitation
          </button>
          {notice}
        </form>
        <small>In-app notification only. No email sent.</small>
      </article>
    </div>
  );
}
function FamilyRecording({ requestId }: { requestId: string }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let local = "";
    api("/emergencies/" + requestId + "/audio", "GET", undefined, true)
      .then((clip: Blob) => {
        if (!active) return;
        local = URL.createObjectURL(clip);
        setUrl(local);
      })
      .catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      if (local) URL.revokeObjectURL(local);
    };
  }, [requestId]);
  return (
    <section className="stack">
      <strong>Listen to the shared recording</strong>
      {failed ? (
        <p role="alert">Recording unavailable. Check the request with your family directly.</p>
      ) : url ? (
        <audio aria-label="Family recording" controls preload="metadata" style={{width:"100%"}} src={url} onError={() => setFailed(true)} />
      ) : <small>Loading recording…</small>}
      <small>Audio supplied by the sender. A familiar voice cannot prove identity.</small>
    </section>
  );
}

function RequestCard({ e }: { e: Item }) {
  const { run, busy, notice } = useTask(),
    { refresh } = useSession();
  const [checked, tick] = useState(false);
  const [remaining, time] = useState(
    () => Date.parse(e.expires_at) - Date.now(),
  );
  useEffect(() => {
    if (remaining <= 0 || !["Pending", "Confirmed"].includes(e.status)) return;
    const t = setInterval(() => {
      const left = Date.parse(e.expires_at) - Date.now();
      time(left);
      if (left <= 0) {
        clearInterval(t);
        refresh();
      }
    }, 1000);
    return () => clearInterval(t);
  }, [e.expires_at, e.status]);
  const active = remaining > 0 && ["Pending", "Confirmed"].includes(e.status);
  function send(response?: string) {
    run(async () => {
      await api(
        "/emergencies/" + e.id + (response ? "/respond" : "/cancel"),
        "POST",
        response ? { response, version: e.request_version } : undefined,
      );
      refresh();
    });
  }
  return (
    <article className="stack">
      <div className="spread">
        <small>
          {e.owner ? "Your request" : e.requester} · {date(e.created_at)}
        </small>
        <strong
          className={
            e.status === "Conflict"
              ? "High"
              : e.status === "Confirmed"
                ? "Low"
                : "Medium"
          }
        >
          {e.status === "Confirmed" ? "Independently confirmed" : e.status}
        </strong>
      </div>
      {e.status === "Conflict" && (
        <p className="error" role="alert">
          Possible impersonation. A member denied the claim. Do not act on it.
        </p>
      )}
      <h3>{e.approved_summary}</h3>
      {active && (e.report ? (
        <>
          {e.has_audio ? <FamilyRecording requestId={e.id} /> :
            e.report.input_type === "Audio" && <small>No recording was attached.</small>}
          <FamilyReport report={e.report} />
        </>
      ) : (
        <small>No report or audio attached. Ask the sender to start a new analysis and share the report.</small>
      ))}
      <p>
        {e.confirmations} of {e.required_confirmations} confirmations ·{" "}
        {e.eligible} eligible{" "}
        {active && " · " + Math.ceil(remaining / 1000) + "s left"}
      </p>
      {e.status === "Pending" && e.eligible < e.required_confirmations && (
        <p>
          Insufficient contacts. This request cannot be verified. Add trusted
          people before starting another check.
        </p>
      )}
      {e.votes.map((v: Item, i: number) => (
        <small key={i}>
          {v.name} · {v.response}
        </small>
      ))}
      {e.owner ? (
        <div className="actions">
          <Link to={"/results/" + e.analysis_id} className="accent">
            View analysis
          </Link>
          {e.status === "Pending" && active && (
            <button onClick={() => send()}>Cancel request</button>
          )}
        </div>
      ) : e.mine ? (
        <small>Your response · {e.mine}</small>
      ) : (
        active && (
          <>
            <label className="check">
              <input
                type="checkbox"
                checked={checked}
                onChange={(ev) => tick(ev.target.checked)}
              />
              I checked independently using a known contact or another trusted
              source.
            </label>
            <div className="actions">
              <button
                disabled={!checked || busy}
                className="btn"
                onClick={() => send("Confirm")}
              >
                Confirm
              </button>
              <button
                disabled={!checked || busy}
                className="btn red"
                onClick={() => send("Deny")}
              >
                Deny
              </button>
              <button
                className="btn ghost"
                disabled={busy}
                onClick={() => send("Unable")}
              >
                Unable to verify
              </button>
            </div>
          </>
        )
      )}
      {notice}
    </article>
  );
}
export function Verification() {
  const { online } = useSession(),
    q = useData<Item[]>("/emergencies", online);
  return (
    <div className="stack">
      <div className="spread">
        <h2>Independent checks</h2>
        <Link to="/analyze" className="btn">
          Verify emergency
        </Link>
      </div>
      <p>
        Establish what happened independently before responding. Call a number
        you already know. Never rely on the voice alone.
      </p>
      {!online ? (
        <p>Verification requires a connection.</p>
      ) : !q.data ? (
        <State q={q} />
      ) : q.data.length ? (
        q.data.map((e) => <RequestCard key={e.id} e={e} />)
      ) : (
        <article>
          No requests yet. Start with an analysis, then review the report and summary before sending.
        </article>
      )}
    </div>
  );
}
export function Alerts() {
  const q = useData<Item[]>("/notifications"),
    { refresh } = useSession(),
    nav = useNavigate(),
    { run, notice } = useTask();
  return (
    <article>
      <h2>Notifications</h2>
      {!q.data ? (
        <State q={q} />
      ) : q.data.length ? (
        q.data.map((n) => (
          <button
            key={n.id}
            className="row w-full text-left"
            onClick={() =>
              run(async () => {
                await api("/notifications/" + n.id + "/read", "PATCH");
                refresh();
                nav(
                  n.notification_type.includes("invitation")
                    ? "/family"
                    : "/verify",
                );
              })
            }
          >
            <span className={n.is_read ? "" : "accent"}>
              {n.notification_type}
            </span>
            <small>{date(n.created_at)}</small>
          </button>
        ))
      ) : (
        <p>No notifications yet.</p>
      )}
      {notice}
    </article>
  );
}
export function signout() {
  forget();
  client.clear();
  client.setQueryData(["/auth/me"], null);
  location.replace("/");
}
export function Preferences({ privacy = false }: { privacy?: boolean }) {
  const { user, setTheme, theme, refresh } = useSession();
  const data = useData("/privacy"),
    history = useData<Item[]>("/analyses", privacy),
    { run, busy, notice } = useTask(),
    [done, say] = useState("");
  if (!data.data) return <State q={data} />;
  const d = data.data;
  function save(path: string, method: string, body?: Item, out = false) {
    say("");
    run(async () => {
      await api(path, method, body);
      if (out) {
        signout();
      } else {
        refresh();
        say("Changes saved.");
      }
    });
  }
  return (
    <div className="stack">
      {notice}
      {done && (
        <span role="status" className="accent">
          {done}
        </span>
      )}
      {privacy ? (
        <div className="cols">
          <article className="stack">
            <h2>Your data</h2>
            <p>
              Preliminary screening stays in your browser. The configured server
              processes submitted messages and deletes temporary media after
              extraction. Sending a family request shares your summary and risk
              report. Voice uploads also share a temporary playback copy with
              your accepted circle for up to five minutes.
            </p>
            <details>
              <summary>Email preview</summary>
              <p>{d.mail_preview}</p>
              <small>
                Generic email alerts require operator configuration and an
                approved address. Demo accounts never send mail.
              </small>
            </details>
            <small>
              Classifier · {d.classifier ? "Available" : "Unavailable"}
              <br />
              Tesseract · {d.ocr ? "Available" : "Unavailable"}
              <br />
              Whisper · {d.audio ? "Available" : "Unavailable"}
              <br />
              {d.deepfake}
            </small>
            <label className="check">
              <input
                type="checkbox"
                checked={d.history_enabled}
                onChange={(e) =>
                  save("/privacy", "PATCH", {
                    history_enabled: e.target.checked,
                  })
                }
              />
              Save risk metadata until I delete it
            </label>
            <p>
              Raw text and media stay out of history. Removing an analysis also
              deletes linked verification summaries and replies. Disabling
              storage affects future analyses only.
            </p>
            <button
              className="btn ghost"
              onClick={() =>
                run(async () =>
                  download(
                    await api("/privacy/export", "GET", undefined, true),
                    "shield-history.json",
                  ),
                )
              }
            >
              Export my metadata
            </button>
            <Link to="/family" className="accent">
              Manage trusted contacts →
            </Link>
          </article>
          <article className="stack">
            <h3>Stored analyses</h3>
            {history.data?.length ? (
              history.data.map((a) => (
                <div className="spread" key={a.id}>
                  <Link to={"/results/" + a.id}>
                    {a.input_type} · {a.risk_level}
                    <small>{date(a.created_at)}</small>
                  </Link>
                  <button
                    className="icon danger"
                    aria-label="Delete analysis"
                    onClick={() =>
                      confirm("Delete this result and linked requests?") &&
                      save("/analyses/" + a.id, "DELETE")
                    }
                  >
                    <Trash2 />
                  </button>
                </div>
              ))
            ) : (
              <p>No saved analyses.</p>
            )}
            <button
              className="danger"
              onClick={() =>
                confirm(
                  "Permanently clear all analyses and linked requests?",
                ) && save("/privacy/history", "DELETE")
              }
            >
              Clear analysis history
            </button>
          </article>
        </div>
      ) : (
        <div className="split">
          <article className="stack">
            <h2>Profile</h2>
            <p>{user?.email}</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save(
                  "/auth/profile",
                  "PATCH",
                  Object.fromEntries(new FormData(e.currentTarget)),
                );
              }}
            >
              <label>
                Full name
                <input
                  required
                  name="full_name"
                  disabled={user?.demo}
                  defaultValue={user?.full_name}
                />
              </label>
              <label>
                Phone
                <input
                  name="phone"
                  disabled={user?.demo}
                  defaultValue={user?.phone}
                />
              </label>
              {!user?.demo && (
                <button disabled={busy} className="btn">
                  Save profile
                </button>
              )}
            </form>
            <label>
              Theme
              <select value={theme} onChange={(e) => setTheme(e.target.value)}>
                {["system", "dark", "light"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          </article>
          <article className="stack">
            <h3>Change password</h3>
            {user?.demo ? (
              <p>Demo profiles and passwords are fixed.</p>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  save(
                    "/auth/password",
                    "POST",
                    Object.fromEntries(new FormData(e.currentTarget)),
                    true,
                  );
                }}
              >
                <label>
                  Current password
                  <input required type="password" name="password" />
                </label>
                <label>
                  New password
                  <input
                    required
                    type="password"
                    name="new_password"
                    minLength={10}
                  />
                </label>
                <button className="btn">Change and sign out</button>
              </form>
            )}
            <Link to="/privacy" className="accent">
              Privacy controls →
            </Link>
          </article>
        </div>
      )}
      <article className="stack">
        <h3>Account access</h3>
        <div className="actions">
          <button
            className="btn ghost"
            onClick={() => save("/auth/logout", "POST", undefined, true)}
          >
            Sign out
          </button>
          <button
            className="btn ghost"
            onClick={() =>
              confirm("Sign out of every session?") &&
              save("/auth/sessions", "DELETE", undefined, true)
            }
          >
            Revoke all sessions
          </button>
        </div>
        {!user?.demo && (
          <details>
            <summary className="danger">Delete account</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (
                  confirm(
                    "Delete your account and private records permanently?",
                  )
                )
                  save(
                    "/auth/account",
                    "DELETE",
                    Object.fromEntries(new FormData(e.currentTarget)),
                    true,
                  );
              }}
            >
              <label>
                Confirm password
                <input required type="password" name="password" />
              </label>
              <button className="btn red">Delete permanently</button>
            </form>
          </details>
        )}
      </article>
    </div>
  );
}
