import { Link, useNavigate, useLocation } from "react-router-dom";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Brand, api, client, useTask, useSession, demos, samples } from "./lib";
import {
  ArrowRight,
  CheckCircle2,
  TriangleAlert,
  Hospital,
  ScanText,
  Mic,
  Leaf,
} from "lucide-react";
const schema = z
  .object({
    email: z.email(),
    password: z.string().min(10).max(128),
    full_name: z.string().min(2).optional(),
    phone: z.string().optional(),
    confirm: z.string().optional(),
  })
  .refine((x) => x.confirm === undefined || x.confirm === x.password, {
    path: ["confirm"],
    message: "Passwords must match",
  });
export function Auth({
  signup = false,
  embedded = false,
}: {
  signup?: boolean;
  embedded?: boolean;
}) {
  const nav = useNavigate(),
    location = useLocation();
  const { run, busy, notice } = useTask();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const submit = handleSubmit((body) =>
    run(async () => {
      const u = await api(
        signup ? "/auth/register" : "/auth/login",
        "POST",
        body,
      );
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== "/auth/me" });
      client.setQueryData(["/auth/me"], u);
      if (!embedded)
        nav(location.state?.from || "/dashboard", { replace: true });
    }),
  );
  const field = (
    id: keyof z.infer<typeof schema>,
    title: string,
    type = "text",
  ) => (
    <label>
      {title}
      <input
        type={type}
        {...register(id)}
        autoComplete={
          type === "password"
            ? signup
              ? "new-password"
              : "current-password"
            : id === "full_name"
              ? "name"
              : id
        }
      />
      {errors[id] && <em>{errors[id]?.message}</em>}
    </label>
  );
  const form = (
    <article className="auth">
      <h2>{signup ? "Create your account" : "Welcome back"}</h2>
      <p>
        {embedded
          ? "Sign in to analyze your message on the server."
          : "Your private family verification space."}
      </p>
      <form onSubmit={submit} noValidate>
        {signup && field("full_name", "Full name")}
        {field("email", "Email", "email")}
        {signup && field("phone", "Phone (optional)", "tel")}
        {field("password", "Password", "password")}
        {signup && field("confirm", "Confirm password", "password")}
        {notice}
        <button className="btn" disabled={busy}>
          {signup ? "Create account" : "Sign in"}
          <ArrowRight />
        </button>
      </form>
      <p>
        <Link
          className="accent"
          to={signup ? "/login" : "/register"}
          state={location.state}
        >
          {signup ? "Sign in instead" : "Create account"}
        </Link>{" "}
        · <Link to="/demo">Try Live Demo</Link>
      </p>
    </article>
  );
  return embedded ? (
    form
  ) : (
    <main className="center">
      <Brand />
      {form}
    </main>
  );
}
export function Demo() {
  const { user } = useSession(),
    nav = useNavigate(),
    { run, notice, busy } = useTask();
  function enter(name: string) {
    run(async () => {
      if (user) {
        await api("/auth/logout", "POST");
        client.setQueryData(["/auth/me"], null);
      }
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== "/auth/me" });
      const u = await api("/auth/login", "POST", {
        email: name.toLowerCase() + "@enigma.example",
        password: "CircleDemo!26",
      });
      client.setQueryData(["/auth/me"], u);
      nav(name === "Maya" ? "/demo" : "/verify");
    });
  }
  const cases = [
    [
      CheckCircle2,
      "Normal conversation",
      "A safe arrival at college.",
      "/analyze?sample=0",
    ],
    [
      TriangleAlert,
      "Possible impersonation",
      "Urgent request for ₹25,000.",
      "/analyze?sample=1",
    ],
    [
      Hospital,
      "Medical emergency",
      "Help with hospital expenses.",
      "/analyze?sample=2",
    ],
    [
      ScanText,
      "Chat screenshot",
      "Extract a fictional conversation.",
      "/analyze?tab=image&fixture=1",
    ],
    [
      Mic,
      "Voice message",
      "Record a fictional line in your own voice with your recorder, then upload it.",
      "/analyze?tab=audio",
    ],
    [Leaf, "Live benchmark", "Compare both pipelines.", "/sustainability"],
  ] as const;
  return (
    <div className="stack">
      <div>
        <div className="kicker">Team Enigma · Interactive demo</div>
        <h2>Put a claim to the test</h2>
        <p>
          Fictional accounts share demo history. Use synthetic messages only.
          Open a separate browser profile for each person.
        </p>
      </div>
      <div className="tri">
        {demos.map((name, i) => (
          <article key={name}>
            <small>{i ? "Trusted member " + i : "Primary user"}</small>
            <h3>{name} Rao</h3>
            <button
              className="btn ghost"
              disabled={
                busy ||
                user?.full_name === name + " Rao" ||
                (!!user && !user.demo)
              }
              onClick={() => enter(name)}
            >
              {user?.full_name === name + " Rao"
                ? "Signed in"
                : "Enter as " + name}
            </button>
          </article>
        ))}
      </div>
      {notice}
      {user && !user.demo && (
        <p>Sign out before entering a fictional account.</p>
      )}
      <p>
        {user?.demo
          ? "Choose a scenario. Submit the message, then request an independent check."
          : "Enter as Maya first to enable the six scenarios."}
      </p>
      <div className="tri">
        {cases.map(([Icon, title, desc, path]) => (
          <button
            className="tile"
            disabled={!user?.demo}
            key={title}
            onClick={() => nav(path)}
          >
            <Icon />
            <strong>{title}</strong>
            <span>{desc}</span>
          </button>
        ))}
      </div>
      <details>
        <summary>Suggested consented recording</summary>
        {samples[1]}
      </details>
    </div>
  );
}
