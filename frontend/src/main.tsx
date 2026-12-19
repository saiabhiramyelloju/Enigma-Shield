import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  Outlet,
} from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import {
  Bell,
  AudioLines,
  LayoutDashboard,
  ScanLine,
  PanelLeft,
  UsersRound,
  ShieldCheck,
  History as Clock,
  Leaf,
  LockKeyhole,
  Settings,
  PlayCircle,
  Menu,
  X,
  LogOut,
} from "lucide-react";
import {
  api,
  client,
  Session,
  Brand,
  useData,
  useSession,
  Item,
  useOnline,
} from "./lib";
import { Landing, Theme } from "./landing";
import { Auth, Demo } from "./auth";
import { Analyzer, Results } from "./analyzer";
import {
  Dashboard,
  History,
  Family,
  Verification,
  Alerts,
  Preferences,
  signout,
} from "./pages";
import "./styles.css";
import { CallProvider } from "./calls";
import "./protection.css";
const Protection = lazy(() => import("./protection"));
const Benchmark = lazy(() => import("./benchmark"));
const links = [
  ["/dashboard", "Dashboard", LayoutDashboard],
  ["/analyze", "Scam Analyzer", ScanLine],
  ["/live", "Live Protection", AudioLines],
  ["/family", "Family Trust Circle", UsersRound],
  ["/verify", "Verification Center", ShieldCheck],
  ["/history", "Analysis History", Clock],
  ["/sustainability", "Sustainability", Leaf],
  ["/privacy", "Privacy", LockKeyhole],
  ["/settings", "Settings", Settings],
  ["/demo", "Live Demo", PlayCircle],
] as const;
function Live({ uid }: { uid: string }) {
  useEffect(() => {
    let socket: WebSocket | undefined,
      delay = 1000,
      retry = 0,
      poll = 0,
      disposed = false;
    const sync = () => {
      for (const path of [
        "/notifications",
        "/emergencies",
        "/contacts",
        "/dashboard",
      ])
        client.invalidateQueries({ queryKey: [path] });
      client.invalidateQueries({
        predicate: (q) => String(q.queryKey[0]).startsWith("/analyses/"),
      });
    };
    function stop() {
      clearTimeout(retry);
      clearInterval(poll);
      if (socket) {
        socket.onclose = null;
        socket.close();
      }
    }
    function connect() {
      stop();
      if (disposed || document.hidden || !navigator.onLine) return;
      const ws = (socket = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/api/ws/notifications",
      ));
      ws.onmessage = (e) => {
        if (e.data === "refresh") sync();
      };
      ws.onopen = () => {
        delay = 1000;
        sync();
      };
      ws.onclose = () => {
        if (disposed) return;
        sync();
        poll = window.setInterval(sync, 12000);
        retry = window.setTimeout(connect, delay);
        delay = Math.min(30000, delay * 2);
      };
    }
    connect();
    document.addEventListener("visibilitychange", connect);
    return () => {
      disposed = true;
      stop();
      document.removeEventListener("visibilitychange", connect);
    };
  }, [uid]);
  return null;
}
function Frame() {
  const { user, online } = useSession(),
    [mini, collapse] = useState(false),
    [open, show] = useState(false);
  const { pathname } = useLocation(),
    alerts = useData<Item[]>("/notifications", !!user && online);
  useEffect(() => {
    show(false);
    window.scrollTo(0, 0);
  }, [pathname]);
  const count = alerts.data?.filter((n) => !n.is_read).length;
  const title =
    links.find((x) => x[0] === pathname)?.[1] ||
    (pathname === "/alerts" ? "Notifications" : "Analysis Results");
  return (
    <div
      className={"shell " + (mini ? "mini-nav " : "") + (open ? "open" : "")}
    >
      {open && (
        <button
          aria-label="Close navigation"
          className="shade"
          onClick={() => show(false)}
        />
      )}
      <aside
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) show(false);
        }}
      >
        <div className="spread">
          <Brand />
          <button
            className="icon"
            aria-label="Collapse navigation"
            onClick={() => {
              collapse(!mini);
              show(false);
            }}
          >
            <PanelLeft />
          </button>
        </div>
        <nav>
          {links.map(([p, label, Icon]) => (
            <NavLink key={p} to={p} title={label}>
              <Icon />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        {user && (
          <button
            className="exit"
            onClick={async () => {
              await api("/auth/logout", "POST");
              signout();
            }}
          >
            <LogOut />
            <span>Sign out</span>
          </button>
        )}
      </aside>
      <div className="body">
        <header className="spread">
          <div className="flex gap-2 items-center">
            <button
              className="icon mobileonly"
              onClick={() => show(true)}
              aria-label="Navigation"
            >
              <Menu />
            </button>
            <h1>{title}</h1>
          </div>
          <div className="actions">
            <Theme />
            {user ? (
              <>
                <Link
                  to="/alerts"
                  className="icon relative"
                  aria-label="Notifications"
                >
                  <Bell />
                  {!!count && <sup>{count}</sup>}
                </Link>
                <Link to="/settings" className="avatar" aria-label="Profile">
                  {user.full_name[0]}
                </Link>
              </>
            ) : (
              <Link
                className="btn compact"
                to="/login"
                state={{ from: pathname }}
              >
                Sign in
              </Link>
            )}
          </div>
        </header>
        <main className="workspace">
          {user?.demo && (
            <div className="demo">
              Demo account · {user.full_name} · Use fictional data only
            </div>
          )}
          {!online && (
            <p className="error">
              Offline · Browser screening only. Verification and reports
              unavailable.
            </p>
          )}
          <Suspense fallback={<div className="skeleton">Loading…</div>}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <nav className="bottom">
        {(
          [
            ["/dashboard", "Home", LayoutDashboard],
            ["/analyze", "Analyze", ScanLine],
            ["/family", "Family", UsersRound],
            ["/alerts", "Alerts", Bell],
          ] as const
        ).map(([p, l, I]) => (
          <NavLink to={p} key={p}>
            <I />
            {l}
          </NavLink>
        ))}
        <button onClick={() => show(!open)}>
          {open ? <X /> : <Menu />}More
        </button>
      </nav>
    </div>
  );
}
function Private() {
  const { user, online } = useSession(),
    loc = useLocation();
  if (!online) return <Navigate replace to="/analyze" />;
  return user ? (
    <Outlet />
  ) : (
    <Navigate replace to="/login" state={{ from: loc.pathname + loc.search }} />
  );
}
function App() {
  const online = useOnline(),
    q = useData("/auth/me", online),
    user = q.data || null;
  const [theme, update] = useState(localStorage.getItem("theme") || "system");
  const [, paint] = useState(0);
  useEffect(() => {
    if (user) update(user.preferred_theme);
  }, [user?.id]);
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    function render() {
      document.documentElement.dataset.theme =
        theme === "system" ? (media.matches ? "dark" : "light") : theme;
      paint((i) => i + 1);
    }
    render();
    media.addEventListener("change", render);
    return () => media.removeEventListener("change", render);
  }, [theme]);
  function setTheme(value: string) {
    localStorage.setItem("theme", value);
    update(value);
    if (user)
      api("/privacy", "PATCH", { preferred_theme: value })
        .then(() => client.invalidateQueries({ queryKey: ["/auth/me"] }))
        .catch(() => {});
  }
  if (online && q.isLoading)
    return (
      <div className="center">
        <Brand />
      </div>
    );
  return (
    <Session.Provider
      value={{
        user,
        online,
        theme,
        setTheme,
        refresh: () => {
          client.invalidateQueries();
        },
      }}
    >
      {user && online && <Live uid={user.id} />}
      <CallProvider>
        <Routes>
          <Route
            path="/"
            element={online ? <Landing /> : <Navigate to="/analyze" />}
          />
          <Route path="/login" element={<Auth />} />
          <Route path="/register" element={<Auth signup />} />
          <Route element={<Frame />}>
            <Route path="/demo" element={<Demo />} />
            <Route path="/analyze" element={<Analyzer />} />
            <Route element={<Private />}>
              {Object.entries({
                live: <Protection />,
                dashboard: <Dashboard />,
                family: <Family />,
                history: <History />,
                verify: <Verification />,
                alerts: <Alerts />,
                privacy: <Preferences privacy />,
                settings: <Preferences />,
                sustainability: <Benchmark />,
                "results/:id": <Results />,
              }).map(([p, el]) => (
                <Route path={"/" + p} key={p} element={el} />
              ))}
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </CallProvider>
    </Session.Provider>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </BrowserRouter>
  </QueryClientProvider>,
);
