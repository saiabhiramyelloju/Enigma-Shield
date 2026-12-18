import { Link } from "react-router-dom";
import { useState } from "react";
import {
  ArrowRight,
  ShieldCheck,
  ScanLine,
  AudioLines,
  MessageSquareText,
  ScanText,
  UsersRound,
  Leaf,
  LockKeyhole,
  ChevronRight,
  PhoneIncoming,
  Sun,
  Moon,
  Menu,
  Shield,
  PlayCircle,
} from "lucide-react";
import { motion } from "motion/react";
import { Brand, useSession, samples, local, Meter } from "./lib";

export function Theme() {
  const { setTheme } = useSession();
  const dark = document.documentElement.dataset.theme !== "light";
  return (
    <button
      className="icon"
      aria-label="Switch theme"
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}
function Signal() {
  return (
    <svg
      className="signal"
      aria-hidden="true"
      viewBox="0 0 900 630"
      fill="none"
    >
      <defs>
        <linearGradient id="pulse">
          <stop stopColor="#00af79" stopOpacity="0" />
          <stop offset=".25" stopColor="#02ffa0" />
          <stop offset=".78" stopColor="#10e297" />
          <stop offset="1" stopColor="#02ba83" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[155, 213, 274, 335].map((r, i) => (
        <circle
          key={r}
          cx="455"
          cy="312"
          r={r}
          stroke="currentColor"
          strokeOpacity={0.13 - i * 0.023}
          strokeDasharray={i === 2 ? "3 6" : "none"}
        />
      ))}
      {Array.from({ length: 32 }, (_, i) => (
        <path
          key={i}
          d={
            "M0 340 Q90 " +
            (330 + i) +
            " 151 " +
            (255 + i * 4) +
            " T240 " +
            (325 - i * 3) +
            " T445 290 T663 " +
            (320 + i * 3) +
            " Q735 " +
            (80 + i * 8) +
            " 788 " +
            (236 + i * 3) +
            " T930 270"
          }
          stroke="url(#pulse)"
          strokeWidth=".9"
          opacity={0.13 + i * 0.009}
        />
      ))}
      {[
        [227, 163],
        [717, 399],
        [672, 141],
        [149, 452],
        [546, 51],
        [335, 559],
      ].map(([x, y], i) => (
        <g key={x}>
          <circle cx={x} cy={y} r={i % 2 ? 4 : 3} fill="currentColor" />
          <circle cx={x} cy={y} r="9" fill="currentColor" opacity=".12" />
        </g>
      ))}
    </svg>
  );
}
function Preview() {
  const [i, set] = useState(1),
    [open, show] = useState(false);
  const score = local(samples[i]).score;
  return (
    <div className="visual">
      <Signal />
      <motion.div
        className="preview"
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
      >
        <div className="voice">
          <div className="flex items-center gap-3">
            <div className="boxicon">
              <PhoneIncoming />
            </div>
            <div>
              <b>Incoming message</b>
              <small>Unknown number</small>
            </div>
            <span className="tag ml-auto">Sample</span>
          </div>
          <div className="wave">
            <AudioLines size={21} />
            {Array.from({ length: 70 }, (_, j) => (
              <i
                key={j}
                style={{
                  height:
                    5 + Math.abs(Math.sin(j * 23) * Math.cos(j * 0.128)) * 37,
                  animationDelay: -j * 0.16 + "s",
                }}
              />
            ))}
          </div>
          <p>
            {i === 1 ? (
              <>
                “Amma, I met with an accident. I{" "}
                <mark>urgently need ₹25,000.</mark> Please{" "}
                <mark>don't tell Dad</mark> and <mark>don't call anyone.</mark>{" "}
                I'm using my friend's phone.”
              </>
            ) : (
              <>“{samples[i]}”</>
            )}
          </p>
        </div>
        <div className="insight">
          <Meter small score={score} />
          <div>
            <strong
              className={score >= 60 ? "High" : score >= 30 ? "Medium" : "Low"}
            >
              {score >= 60
                ? "High risk detected"
                : score >= 30
                  ? "Verify independently"
                  : "Low risk"}
            </strong>
            <small>
              {local(samples[i]).indicators.length} indicators · Preliminary
              screening
            </small>
          </div>
          <button
            className="icon ml-auto"
            aria-label="Next sample"
            onClick={() => {
              set((i + 1) % 3);
              show(false);
            }}
          >
            <ChevronRight />
          </button>
        </div>
        <button
          className="verification"
          onClick={() => show(!open)}
          aria-expanded={open}
        >
          <ShieldCheck />
          <span>
            {open
              ? "Confirmation requires a trusted response"
              : "Verify with family"}
          </span>
          <ArrowRight className="ml-auto" />
        </button>
        {open && (
          <div className="hint">
            Ask {score >= 60 ? "two trusted people" : "a trusted person"} to
            check the claim independently. <Link to="/demo">Open demo →</Link>
          </div>
        )}
      </motion.div>
    </div>
  );
}
export function Landing() {
  const { user } = useSession(),
    [menu, toggle] = useState(false);
  return (
    <div className="landing">
      <header>
        <div className="wrap nav">
          <Brand />
          <nav className={menu ? "opened" : ""} onClick={() => toggle(false)}>
            <a href="#how">How it works</a>
            <a href="#family">Trust Circle</a>
            <a href="#impact">Sustainability</a>
            <a href="#privacy">Privacy</a>
            <Link className="mobileonly" to={user ? "/settings" : "/login"}>
              {user ? "Profile" : "Sign in"}
            </Link>
          </nav>
          <div className="flex gap-3 items-center">
            <Theme />
            {!user && (
              <Link className="login" to="/login">
                Sign in
              </Link>
            )}
            <Link
              className="btn compact"
              to={user ? "/dashboard" : "/register"}
            >
              {user ? "Dashboard" : "Get started"} <ArrowRight />
            </Link>
            <button
              aria-label="Menu"
              className="icon mobileonly"
              onClick={() => toggle(!menu)}
            >
              <Menu />
            </button>
          </div>
        </div>
      </header>
      <main>
        <section className="wrap hero">
          <div className="message">
            <div className="eyebrow">
              <ShieldCheck /> Family scam protection
            </div>
            <h1>
              A familiar voice
              <br />
              isn't always a<br />
              <span>familiar person.</span>
            </h1>
            <p>
              Analyze suspicious messages, uncover manipulation and
              independently verify family emergencies before acting.
            </p>
            <div className="actions">
              <Link className="btn" to="/analyze">
                <ScanLine />
                Analyze a Message
              </Link>
              <Link className="btn ghost" to="/demo">
                <PlayCircle /> Try Live Demo
              </Link>
            </div>
            <div className="note">
              <LockKeyhole /> Private by default <i /> No call access required
            </div>
          </div>
          <Preview />
        </section>
        <section className="section" id="how">
          <div className="wrap">
            <div className="kicker">How it works</div>
            <h2>Three steps before you act</h2>
            <p>
              Cloned voices can sound convincing. A request for secrecy or money
              under pressure deserves a second check.
            </p>
            <div className="tri">
              {[
                [
                  MessageSquareText,
                  "Share a message",
                  "Paste text, add a screenshot or upload a voice note. You decide what to share.",
                ],
                [
                  ScanText,
                  "Review the signs",
                  "See which words suggest urgency, secrecy or financial pressure and why they matter.",
                ],
                [
                  UsersRound,
                  "Check with family",
                  "Ask people you trust to check independently. A high-risk claim needs two confirmations.",
                ],
              ].map(([Icon, title, text]: any, i) => (
                <article key={title} id={i === 2 ? "family" : undefined}>
                  <div className="spread">
                    <div className="boxicon">
                      <Icon />
                    </div>
                    <small>0{i + 1}</small>
                  </div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section className="wrap split section">
          <div id="impact">
            <Leaf />
            <h2>Compute only what’s needed</h2>
            <p>
              Lightweight screening decides when to run the classifier. Compare
              CPU time, inference calls and detection quality on the same
              messages.
            </p>
            <Link to="/sustainability">See the benchmark →</Link>
          </div>
          <div id="privacy">
            <Shield />
            <h2>Keep the details private</h2>
            <p>
              Preliminary checks run in this browser. Only submitted content
              reaches the configured server. Recordings and screenshots stay out
              of history.
            </p>
            <Link to="/privacy">Manage privacy →</Link>
          </div>
        </section>
      </main>
      <footer className="wrap spread">
        <Brand />
        <small>Team Enigma · INNOVATEX ’26</small>
      </footer>
    </div>
  );
}
