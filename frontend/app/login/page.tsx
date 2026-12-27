
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export default function LoginPage() {
  const router = useRouter();
  const [isSignup, setIsSignup] = useState(false);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (isSignup) {
        const signup = await fetch(`${API_URL}/api/auth/signup`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, email, password }),
        });

        const signupData = await signup.json();
        if (!signup.ok) {
          throw new Error(signupData.detail || "Signup failed");
        }
      }

      const login = await fetch(`${API_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const loginData = await login.json();

      if (!login.ok) {
        throw new Error(loginData.detail || "Login failed");
      }

      localStorage.setItem("krikbuzz_token", loginData.access_token);
      localStorage.setItem(
        "krikbuzz_user",
        JSON.stringify({
          user_id: loginData.user_id,
          username: loginData.username,
          role: loginData.role,
        })
      );

      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-[#080d18] px-4 text-white">
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#111a2b] p-8 shadow-xl">
        <h1 className="text-3xl font-bold text-center text-emerald-400">
          KRIKBUZZ LIVE
        </h1>
        <p className="mt-2 mb-8 text-center text-slate-400">
          Every Ball Matters
        </p>

        <h2 className="mb-6 text-2xl font-semibold">
          {isSignup ? "Create Account" : "Welcome Back"}
        </h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          {isSignup && (
            <input
              className="w-full rounded-lg border border-slate-600 bg-slate-900 p-3"
              placeholder="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          )}

          <input
            type="email"
            className="w-full rounded-lg border border-slate-600 bg-slate-900 p-3"
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <input
            type="password"
            className="w-full rounded-lg border border-slate-600 bg-slate-900 p-3"
            placeholder="Password (minimum 8 characters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            required
          />

          {error && <p className="text-sm text-red-400">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-emerald-500 p-3 font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {loading ? "Please wait..." : isSignup ? "Sign Up" : "Login"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-400">
          {isSignup ? "Already have an account?" : "New to Krikbuzz Live?"}
          <button
            type="button"
            className="ml-2 font-semibold text-emerald-400"
            onClick={() => {
              setIsSignup(!isSignup);
              setError("");
            }}
          >
            {isSignup ? "Login" : "Create Account"}
          </button>
        </p>
      </div>
    </main>
  );
}