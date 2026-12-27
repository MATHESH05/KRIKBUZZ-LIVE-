
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Trophy,
  MessageCircle,
  BrainCircuit,
  Send,
  Radio,
  Zap,
  Target,
  Menu,
  X,
  TrendingUp,
  LogOut,
  RefreshCw,
} from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
const WS_URL = API_URL.replace(/^http/, "ws");
const MATCH_ID = 2;

type Tab = "Live" | "Predictions" | "Leaderboard" | "Fan Chat" | "Ask AI";

type MatchData = {
  id: number;
  name: string;
  team1: string;
  team2: string;
  status: string;
  current_score: string;
  overs: number;
  innings?: number;
  wickets?: number;
  batting_team?: string;
  target?: number | null;
  winner?: string | null;
  innings_scores?: Record<string, { runs: number; wickets: number }>;
};

type BallData = {
  type?: string;
  seq: number;
  innings?: number;
  batting_team?: string;
  over_number: number;
  ball_number: number;
  runs: number;
  is_wicket?: boolean;
  commentary: string;
  current_score?: string;
  overs?: number;
  target?: number | null;
};

type CommentaryItem = {
  seq: number;
  innings?: number;
  over: string;
  text: string;
  runs: number;
  is_wicket: boolean;
};

type ChatMessage = {
  id?: number;
  name: string;
  text: string;
};

type PredictionItem = {
  id: number;
  user_id: number;
  username: string;
  predicted_runs: string;
  created_at: string;
};

type LeaderboardPlayer = {
  user_id: number;
  username: string;
  prediction_count: number;
  chat_count: number;
  prediction_points: number;
  chat_points: number;
  total_points: number;
  rank: number;
};

type LeaderboardResponse = {
  status: string;
  total_players: number;
  leaderboard: LeaderboardPlayer[];
};

function mergeCommentary(
  previous: CommentaryItem[],
  incoming: CommentaryItem[]
): CommentaryItem[] {
  const unique = new Map<number, CommentaryItem>();

  [...previous, ...incoming].forEach((ball) => {
    unique.set(ball.seq, ball);
  });

  return Array.from(unique.values()).sort((a, b) => b.seq - a.seq);
}

function toCommentary(ball: BallData): CommentaryItem {
  return {
    seq: ball.seq,
    innings: ball.innings,
    over: `${ball.over_number}.${ball.ball_number}`,
    text: ball.commentary,
    runs: ball.runs,
    is_wicket: Boolean(ball.is_wicket),
  };
}

export default function Home() {
  const router = useRouter();

  // AUTHENTICATION
  const [authReady, setAuthReady] = useState(false);
  const [username, setUsername] = useState("Fan");

  const [tab, setTab] = useState<Tab>("Live");
  const [mobileMenu, setMobileMenu] = useState(false);

  // MATCH DATA
  const [match, setMatch] = useState<MatchData | null>(null);
  const [commentary, setCommentary] = useState<CommentaryItem[]>([]);
  const [allBalls, setAllBalls] = useState<CommentaryItem[]>([]);
  const [connectionStatus, setConnectionStatus] = useState("Connecting...");

  // PREDICTIONS
  const [prediction, setPrediction] = useState("");
  const [predictionMessage, setPredictionMessage] = useState("");
  const [predictionLoading, setPredictionLoading] = useState(false);
  const [predictionHistory, setPredictionHistory] = useState<PredictionItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");

  // LEADERBOARD
  const [leaderboard, setLeaderboard] = useState<LeaderboardPlayer[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState("");
  const [totalPlayers, setTotalPlayers] = useState(0);

  // CHAT
  const [chat, setChat] = useState("");
  const [chatError, setChatError] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  // ASK AI
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");

  // LOGOUT
  const logout = useCallback(() => {
    localStorage.removeItem("krikbuzz_token");
    localStorage.removeItem("krikbuzz_user");
    router.replace("/login");
  }, [router]);

  // CHECK LOGIN
  useEffect(() => {
    const token = localStorage.getItem("krikbuzz_token");
    const savedUser = localStorage.getItem("krikbuzz_user");

    if (!token) {
      router.replace("/login");
      return;
    }

    if (savedUser) {
      try {
        const user = JSON.parse(savedUser);

        // Browser localStorage is read after client hydration.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setUsername(user.username || "Fan");
      } catch {
        console.warn("Saved user information could not be parsed.");
      }
    }

    setAuthReady(true);
  }, [router]);

  // LOAD PREDICTION HISTORY
  const loadPredictionHistory = useCallback(async () => {
    const token = localStorage.getItem("krikbuzz_token");

    if (!token) {
      logout();
      return;
    }

    setHistoryLoading(true);
    setHistoryError("");

    try {
      const response = await fetch(
        `${API_URL}/api/predictions/${MATCH_ID}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          cache: "no-store",
        }
      );

      const result = await response.json().catch(() => ({}));

      if (response.status === 401) {
        logout();
        return;
      }

      if (!response.ok) {
        throw new Error(
          result.detail ||
            `Could not load predictions. Status: ${response.status}`
        );
      }

      const history: PredictionItem[] = Array.isArray(result.predictions)
        ? result.predictions
        : [];

      setPredictionHistory(history);
      console.log("Prediction history loaded:", history.length);
    } catch (error) {
      console.error("Prediction history error:", error);

      setHistoryError(
        error instanceof Error
          ? error.message
          : "Unable to load prediction history."
      );
    } finally {
      setHistoryLoading(false);
    }
  }, [logout]);

  // LOAD LEADERBOARD
  const loadLeaderboard = useCallback(async () => {
    setLeaderboardLoading(true);
    setLeaderboardError("");

    try {
      const response = await fetch(`${API_URL}/api/leaderboard`, {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        cache: "no-store",
      });

      const result: LeaderboardResponse = await response.json();

      if (!response.ok) {
        throw new Error(
          `Could not load leaderboard. Status: ${response.status}`
        );
      }

      setLeaderboard(
        Array.isArray(result.leaderboard) ? result.leaderboard : []
      );

      setTotalPlayers(result.total_players ?? 0);

      console.log("Leaderboard loaded:", result);
    } catch (error) {
      console.error("Leaderboard error:", error);

      setLeaderboardError(
        error instanceof Error
          ? error.message
          : "Unable to load leaderboard."
      );
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  // LOAD MATCH, BALL HISTORY AND WEBSOCKET
  useEffect(() => {
    if (!authReady) return;

    let mounted = true;
    let socket: WebSocket | null = null;

    async function loadMatch() {
      try {
        const response = await fetch(`${API_URL}/api/matches/${MATCH_ID}`);

        if (!response.ok) {
          throw new Error(`Match API returned ${response.status}`);
        }

        const data: MatchData = await response.json();

        if (mounted) {
          setMatch(data);
        }
      } catch (error) {
        console.error("Match API error:", error);

        if (mounted) {
          setConnectionStatus("Backend unavailable");
        }
      }
    }

    async function loadBallHistory() {
      try {
        const response = await fetch(
          `${API_URL}/api/matches/${MATCH_ID}/balls?since=0`
        );

        if (!response.ok) {
          throw new Error(`Ball history API returned ${response.status}`);
        }

        const result = await response.json();

        const balls: BallData[] = Array.isArray(result)
          ? result
          : Array.isArray(result.balls)
            ? result.balls
            : [];

        const history = balls.map(toCommentary);

        if (mounted) {
          setAllBalls((previous) => {
            const unique = new Map<number, CommentaryItem>();

            [...previous, ...history].forEach((ball) => {
              unique.set(ball.seq, ball);
            });

            return Array.from(unique.values()).sort(
              (a, b) => a.seq - b.seq
            );
          });

          setCommentary((previous) =>
            mergeCommentary(previous, history).slice(0, 20)
          );
        }

        console.log("Ball history loaded:", history.length);
      } catch (error) {
        console.error("Ball history error:", error);
      }
    }

    socket = new WebSocket(
      `${WS_URL}/ws?matchId=${MATCH_ID}&since=0`
    );

    socket.onopen = () => {
      if (mounted) {
        setConnectionStatus("Connected");
      }

      console.log("Krikbuzz WebSocket connected");
    };

    socket.onmessage = (event) => {
      try {
        const incoming = JSON.parse(event.data);

        if (!mounted) return;

        // ======================================
        // HANDLE AUTOMATIC MATCH RESET
        // ======================================

        if (incoming.type === "match_reset") {
          console.log("New demo match started!");

          // Clear previous match ball history
          setAllBalls([]);
          setCommentary([]);

          // Reset scoreboard
          setMatch((previous) => {
            if (!previous) return previous;

            return {
              ...previous,
              status: "live",
              current_score: "0/0",
              overs: 0,
              innings: 1,
              wickets: 0,
              batting_team: previous.team1,
              target: null,
              winner: null,
              innings_scores: {
                "1": {
                  runs: 0,
                  wickets: 0,
                },
                "2": {
                  runs: 0,
                  wickets: 0,
                },
              },
            };
          });

          // Get the latest committed match information
          void loadMatch();

          return;
        }

        // ======================================
        // HANDLE FAN CHAT
        // ======================================

        if (incoming.type === "chat") {
          const newMessage: ChatMessage = {
            id: incoming.id,
            name: incoming.username || "Fan",
            text: incoming.message || "",
          };

          if (!newMessage.text) return;

          setMessages((previous) => {
            if (
              newMessage.id !== undefined &&
              previous.some((item) => item.id === newMessage.id)
            ) {
              return previous;
            }

            return [...previous, newMessage];
          });

          return;
        }

        if (incoming.type !== "ball") return;

        // ======================================
        // HANDLE BALL UPDATE
        // ======================================

        const ball = incoming as BallData;
        const newBall = toCommentary(ball);

        if (ball.current_score !== undefined) {
          setMatch((previous) => {
            if (!previous) return previous;

            return {
              ...previous,
              current_score: ball.current_score!,
              overs: ball.overs ?? previous.overs,
              innings: ball.innings ?? previous.innings,
              batting_team: ball.batting_team ?? previous.batting_team,
              target:
                ball.target !== undefined ? ball.target : previous.target,
              wickets: Number(
                ball.current_score!.split("/")[1] ?? previous.wickets ?? 0
              ),
            };
          });
        }

        setAllBalls((previous) => {
          const unique = new Map<number, CommentaryItem>();

          [...previous, newBall].forEach((item) => {
            unique.set(item.seq, item);
          });

          return Array.from(unique.values()).sort(
            (a, b) => a.seq - b.seq
          );
        });

        setCommentary((previous) =>
          mergeCommentary(previous, [newBall]).slice(0, 20)
        );
      } catch (error) {
        console.error("WebSocket message error:", error);
      }
    };

    socket.onerror = (error) => {
      console.error("WebSocket error:", error);

      if (mounted) {
        setConnectionStatus("Connection error");
      }
    };

    socket.onclose = () => {
      if (mounted) {
        setConnectionStatus("Disconnected");
      }
    };

    void loadMatch();
    void loadBallHistory();

    return () => {
      mounted = false;
      socket?.close();
    };
  }, [authReady]);

  // LOAD SAVED CHAT HISTORY
  useEffect(() => {
    if (!authReady) return;

    let cancelled = false;

    async function loadChatHistory() {
      try {
        const response = await fetch(`${API_URL}/api/chat/${MATCH_ID}`);

        if (!response.ok) {
          throw new Error(`Chat history API returned ${response.status}`);
        }

        const result = await response.json();

        const history = Array.isArray(result)
          ? result
          : Array.isArray(result.messages)
            ? result.messages
            : [];

        if (cancelled) return;

        const formattedMessages: ChatMessage[] = history.map(
          (item: {
            id?: number;
            username?: string;
            message?: string;
          }) => ({
            id: item.id,
            name: item.username || "Fan",
            text: item.message || "",
          })
        );

        setMessages((previous) => {
          const unique = new Map<number | string, ChatMessage>();

          [...previous, ...formattedMessages].forEach((message, index) => {
            unique.set(
              message.id ?? `history-${index}-${message.name}-${message.text}`,
              message
            );
          });

          return Array.from(unique.values());
        });

        console.log("Chat history loaded:", formattedMessages.length);
      } catch (error) {
        console.error("Chat history error:", error);

        if (!cancelled) {
          setChatError(
            "Could not load chat history. You can still try sending a message."
          );
        }
      }
    }

    void loadChatHistory();

    return () => {
      cancelled = true;
    };
  }, [authReady]);

  // LOAD PREDICTIONS AND LEADERBOARD
  useEffect(() => {
    if (!authReady) return;

    let cancelled = false;

    async function loadInitialData() {
      // Defer initial API loading until after the effect's synchronous phase.
      await Promise.resolve();

      if (cancelled) return;

      await Promise.all([
        loadPredictionHistory(),
        loadLeaderboard(),
      ]);
    }

    void loadInitialData();

    return () => {
      cancelled = true;
    };
  }, [authReady, loadPredictionHistory, loadLeaderboard]);

  // SEND CHAT MESSAGE
  async function sendMessage() {
    const messageText = chat.trim();

    if (!messageText || chatSending) return;

    const token = localStorage.getItem("krikbuzz_token");

    if (!token) {
      logout();
      return;
    }

    setChatSending(true);
    setChatError("");

    try {
      const response = await fetch(`${API_URL}/api/chat/${MATCH_ID}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: messageText,
        }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 401) {
          logout();
          return;
        }

        throw new Error(
          result.detail || `Message failed with status ${response.status}`
        );
      }

      setChat("");
      await loadLeaderboard();

      console.log("Chat message sent successfully");
    } catch (error) {
      console.error("Send chat error:", error);

      setChatError(
        error instanceof Error
          ? error.message
          : "Unable to send message. Please try again."
      );
    } finally {
      setChatSending(false);
    }
  }

  // SUBMIT PREDICTION
  async function submitPrediction() {
    if (!prediction || predictionLoading) return;

    const token = localStorage.getItem("krikbuzz_token");

    if (!token) {
      logout();
      return;
    }

    setPredictionLoading(true);
    setPredictionMessage("");

    try {
      const response = await fetch(
        `${API_URL}/api/predictions/${MATCH_ID}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            predicted_runs: prediction,
          }),
        }
      );

      const result = await response.json().catch(() => ({}));

      if (response.status === 401) {
        logout();
        return;
      }

      if (!response.ok) {
        throw new Error(
          result.detail || `Prediction failed with status ${response.status}`
        );
      }

      setPredictionMessage("Prediction submitted successfully!");
      console.log("Prediction saved:", result);

      await loadPredictionHistory();
      await loadLeaderboard();
    } catch (error) {
      console.error("Prediction error:", error);

      setPredictionMessage(
        error instanceof Error
          ? error.message
          : "Unable to submit prediction. Please try again."
      );
    } finally {
      setPredictionLoading(false);
    }
  }

  // ASK AI - GEMINI
  async function askMatch() {
    const questionText = question.trim();

    if (!questionText || aiLoading) return;

    const token = localStorage.getItem("krikbuzz_token");

    if (!token) {
      logout();
      return;
    }

    setAiLoading(true);
    setAiError("");
    setAnswer("");

    try {
      const response = await fetch(
        `${API_URL}/api/ai/ask/${MATCH_ID}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            question: questionText,
          }),
        }
      );

      const result = await response.json().catch(() => ({}));

      if (response.status === 401) {
        logout();
        return;
      }

      if (!response.ok) {
        throw new Error(
          result.detail ||
            `AI request failed with status ${response.status}`
        );
      }

      if (!result.answer) {
        throw new Error("Gemini returned an empty answer.");
      }

      setAnswer(result.answer);
      console.log("Gemini AI response received successfully.");
    } catch (error) {
      console.error("Ask the Match error:", error);

      setAiError(
        error instanceof Error
          ? error.message
          : "Unable to connect to Gemini AI. Please try again."
      );
    } finally {
      setAiLoading(false);
    }
  }

  // WAIT FOR AUTHENTICATION
  if (!authReady) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#080d18] text-white">
        <p className="text-emerald-400">Checking login...</p>
      </main>
    );
  }

  // MATCH STATISTICS
  const boundaries = allBalls.filter((ball) => ball.runs === 4).length;
  const sixes = allBalls.filter((ball) => ball.runs === 6).length;
  const wickets = allBalls.filter((ball) => ball.is_wicket).length;

  const currentScore = match?.current_score ?? "Loading...";

  const totalRuns = match
    ? Number(match.current_score.split("/")[0]) || 0
    : 0;

  const overs = match?.overs ?? 0;

  const completedBalls =
    Math.floor(overs) * 6 +
    Math.round((overs - Math.floor(overs)) * 10);

  const runRate =
    completedBalls > 0
      ? ((totalRuns * 6) / completedBalls).toFixed(2)
      : "0.00";

  const battingTeam = match?.batting_team ?? match?.team1 ?? "Loading...";

  const opponent =
    battingTeam === match?.team1 ? match?.team2 : match?.team1;

  const inningsScore = match?.innings_scores ?? {};

  const navItems: { label: Tab; icon: typeof Activity }[] = [
    { label: "Live", icon: Activity },
    { label: "Predictions", icon: Target },
    { label: "Leaderboard", icon: Trophy },
    { label: "Fan Chat", icon: MessageCircle },
    { label: "Ask AI", icon: BrainCircuit },
  ];

  return (
    <main className="min-h-screen bg-[#080d18] text-white">
      {/* HEADER */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0b1220]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4">
          <a href="#" className="flex items-center gap-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500 text-xl font-black text-black">
              K
            </div>

            <div>
              <h1 className="text-xl font-black tracking-tight">
                KRIKBUZZ <span className="text-emerald-400">LIVE</span>
              </h1>

              <p className="text-[10px] tracking-[3px] text-slate-400">
                EVERY BALL MATTERS
              </p>
            </div>
          </a>

          <div className="hidden items-center gap-2 rounded-full border border-red-500/30 bg-red-500/10 px-4 py-2 md:flex">
            <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
            <span className="text-xs font-bold text-red-400">DEMO MATCH</span>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-3 md:flex">
              <span className="text-sm text-slate-400">
                Welcome, {username}!
              </span>

              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 font-bold text-black">
                {username.charAt(0).toUpperCase()}
              </div>

              <button
                onClick={logout}
                className="flex items-center gap-2 rounded-lg border border-red-500/30 px-3 py-2 text-sm text-red-400 hover:bg-red-500/10"
              >
                <LogOut size={16} />
                Logout
              </button>
            </div>

            <button
              onClick={() => setMobileMenu(!mobileMenu)}
              className="rounded-lg p-2 md:hidden"
              aria-label="Toggle navigation"
            >
              {mobileMenu ? <X /> : <Menu />}
            </button>
          </div>
        </div>

        <nav
          className={`${
            mobileMenu ? "flex" : "hidden"
          } flex-col gap-1 px-4 pb-3 md:mx-auto md:flex md:max-w-7xl md:flex-row md:gap-2 md:px-4`}
        >
          {navItems.map(({ label, icon: Icon }) => (
            <button
              key={label}
              onClick={() => {
                setTab(label);
                setMobileMenu(false);

                if (label === "Leaderboard") {
                  void loadLeaderboard();
                }
              }}
              className={`flex items-center gap-2 rounded-lg px-4 py-3 text-sm font-medium transition ${
                tab === label
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "text-slate-400 hover:bg-white/5 hover:text-white"
              }`}
            >
              <Icon size={17} />
              {label}
            </button>
          ))}

          <button
            onClick={logout}
            className="flex items-center gap-2 rounded-lg px-4 py-3 text-sm text-red-400 hover:bg-red-500/10 md:hidden"
          >
            <LogOut size={17} />
            Logout ({username})
          </button>
        </nav>
      </header>

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-7">
        {/* MATCH TITLE */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              Cricket Match Centre
            </p>

            <h2 className="mt-1 text-2xl font-black md:text-3xl">
              Match Centre
            </h2>

            <p className="mt-1 text-sm text-slate-400">
              Your home for every moment of cricket.
            </p>
          </div>

          <span className="rounded-full border border-emerald-500/30 px-3 py-2 text-xs text-emerald-400">
            Match ID: {MATCH_ID}
          </span>
        </div>

        {/* SCOREBOARD */}
        <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#142d35] via-[#10232e] to-[#101827] p-5 md:p-8">
          <div className="absolute right-0 top-0 h-56 w-56 rounded-full bg-emerald-500/10 blur-3xl" />

          <div className="relative">
            <div className="mb-7 flex flex-wrap items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-xs font-bold text-red-400">
                <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
                {match?.status?.toUpperCase() ?? "LOADING"}
              </span>

              <span
                className={`text-xs ${
                  connectionStatus === "Connected"
                    ? "text-emerald-400"
                    : "text-yellow-400"
                }`}
              >
                WebSocket: {connectionStatus}
              </span>
            </div>

            <div className="grid grid-cols-2 items-center gap-5 md:grid-cols-3">
              <div>
                <div className="mb-3 flex items-center gap-3">
                  <span className="text-4xl">ðŸ</span>
                  <span className="font-bold md:text-xl">{battingTeam}</span>
                </div>

                <div className="text-4xl font-black tracking-tight md:text-6xl">
                  {currentScore}
                </div>

                <p className="mt-2 text-sm text-slate-400">
                  {match ? `${overs.toFixed(1)} Overs` : "Loading overs..."}
                </p>
              </div>

              <div className="hidden text-center md:block">
                <p className="text-xs font-bold tracking-widest text-slate-500">
                  VS
                </p>

                <div className="my-3 text-4xl">ðŸ</div>

                <p className="text-xs text-emerald-400">
                  Innings {match?.innings ?? 1}
                </p>

                {match?.target != null && (
                  <p className="mt-2 text-xs text-slate-400">
                    Target: {match.target}
                  </p>
                )}
              </div>

              <div className="text-right">
                <div className="mb-3 flex items-center justify-end gap-3">
                  <span className="font-bold md:text-xl">
                    {opponent ?? "Loading..."}
                  </span>
                  <span className="text-4xl">ðŸ</span>
                </div>

                {(() => {
                  const opponentInnings = match?.innings === 2 ? "1" : "2";
                  const score = inningsScore[opponentInnings];

                  return (
                    <>
                      <div className="text-4xl font-black tracking-tight text-slate-300 md:text-6xl">
                        {score ? `${score.runs}/${score.wickets}` : "â€”"}
                      </div>

                      <p className="mt-2 text-sm text-slate-400">
                        {(match?.innings ?? 1) === 1
                          ? "Yet to bat"
                          : score
                            ? "Previous innings"
                            : "Score not available"}
                      </p>
                    </>
                  );
                })()}
              </div>
            </div>

            {/* STATISTICS */}
            <div className="mt-8 grid grid-cols-2 gap-4 border-t border-white/10 pt-5 md:grid-cols-4">
              <div>
                <p className="text-xs text-slate-400">Run Rate</p>
                <p className="mt-1 text-xl font-bold">{runRate}</p>
              </div>

              <div>
                <p className="text-xs text-slate-400">Current Overs</p>
                <p className="mt-1 text-xl font-bold">
                  {match ? overs.toFixed(1) : "â€”"}
                </p>
              </div>

              <div>
                <p className="text-xs text-slate-400">Total Runs</p>
                <p className="mt-1 text-xl font-bold">
                  {match ? totalRuns : "â€”"}
                </p>
              </div>

              <div>
                <p className="text-xs text-slate-400">Wickets</p>
                <p className="mt-1 text-xl font-bold">
                  {match ? match.wickets ?? wickets : "â€”"}
                </p>
              </div>
            </div>

            <p className="mt-5 rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-300">
              Live demo score updates automatically through WebSocket.
            </p>

            {match?.winner && (
              <p className="mt-3 rounded-lg bg-yellow-500/10 p-3 text-sm text-yellow-300">
                Match winner: {match.winner}
              </p>
            )}
          </div>
        </section>

        {/* STATISTICS CARDS */}
        <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            {
              label: "Current Over",
              value: match ? overs.toFixed(1) : "â€”",
              icon: Activity,
            },
            { label: "Boundaries", value: String(boundaries), icon: Zap },
            { label: "Sixes", value: String(sixes), icon: TrendingUp },
            { label: "Connection", value: connectionStatus, icon: Radio },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-white/10 bg-[#101827] p-4"
            >
              <item.icon className="mb-3 text-emerald-400" size={20} />
              <p className="text-xs text-slate-400">{item.label}</p>
              <p className="mt-1 text-xl font-bold">{item.value}</p>
            </div>
          ))}
        </section>

        {/* LIVE CONTENT */}
        {tab === "Live" && (
          <div className="grid gap-5 lg:grid-cols-3">
            <section className="rounded-xl border border-white/10 bg-[#101827] p-5 lg:col-span-2">
              <h3 className="mb-5 flex items-center gap-2 font-bold">
                <Activity className="text-emerald-400" size={19} />
                Match Information
              </h3>

              <div className="space-y-4">
                <div className="rounded-xl bg-white/5 p-4">
                  <p className="text-xs text-slate-400">Match Name</p>
                  <p className="mt-2 font-bold">
                    {match?.name ?? "Loading match..."}
                  </p>
                </div>

                <div className="rounded-xl bg-white/5 p-4">
                  <p className="text-xs text-slate-400">Match Status</p>
                  <p className="mt-2 font-bold text-emerald-400">
                    {match?.status?.toUpperCase() ?? "Loading..."}
                  </p>
                </div>

                <div className="rounded-xl bg-white/5 p-4">
                  <p className="text-xs text-slate-400">Current Score</p>
                  <p className="mt-2 text-2xl font-black">{currentScore}</p>
                </div>

                <div className="rounded-xl bg-white/5 p-4">
                  <p className="text-xs text-slate-400">Current Innings</p>
                  <p className="mt-2 font-bold">{match?.innings ?? "â€”"}</p>
                </div>

                {match?.target != null && (
                  <div className="rounded-xl bg-white/5 p-4">
                    <p className="text-xs text-slate-400">Target</p>
                    <p className="mt-2 text-xl font-bold">{match.target}</p>
                  </div>
                )}
              </div>
            </section>

            <section className="rounded-xl border border-white/10 bg-[#101827] p-5">
              <h3 className="mb-4 flex items-center gap-2 font-bold">
                <Radio className="text-emerald-400" size={19} />
                Ball Commentary
              </h3>

              <p className="mb-4 text-xs text-slate-500">
                Latest 20 balls Â· {allBalls.length} total balls loaded
              </p>

              <div className="max-h-[480px] space-y-4 overflow-y-auto">
                {commentary.length === 0 && (
                  <p className="text-sm text-slate-400">
                    Waiting for ball updates...
                  </p>
                )}

                {commentary.map((ball) => (
                  <div
                    key={`${ball.innings ?? 1}-${ball.seq}`}
                    className="flex gap-3 border-b border-white/5 pb-3"
                  >
                    <span className="h-fit rounded bg-white/5 px-2 py-1 text-xs font-bold">
                      {ball.over}
                    </span>

                    <div className="min-w-0">
                      <span
                        className={`text-xs font-bold ${
                          ball.is_wicket
                            ? "text-red-400"
                            : ball.runs === 6
                              ? "text-emerald-400"
                              : ball.runs === 4
                                ? "text-yellow-400"
                                : "text-slate-300"
                        }`}
                      >
                        {ball.is_wicket
                          ? "WICKET"
                          : ball.runs === 6
                            ? "SIX!"
                            : ball.runs === 4
                              ? "FOUR!"
                              : `${ball.runs} RUNS`}
                      </span>

                      <p className="mt-1 text-xs leading-5 text-slate-400">
                        {ball.text}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* PREDICTIONS */}
        {tab === "Predictions" && (
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-xl border border-white/10 bg-[#101827] p-6">
              <Target className="mb-3 text-emerald-400" size={30} />

              <h3 className="text-xl font-bold">Predict the next over</h3>

              <p className="mt-2 text-sm text-slate-400">
                Select the runs you think the batting team will score in the next over.
              </p>

              <div className="mt-6 grid grid-cols-3 gap-3">
                {["0-5", "6-10", "11+"].map((bucket) => (
                  <button
                    key={bucket}
                    onClick={() => {
                      setPrediction(bucket);
                      setPredictionMessage("");
                    }}
                    className={`rounded-xl border p-5 font-bold ${
                      prediction === bucket
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-400"
                        : "border-white/10 bg-white/5"
                    }`}
                  >
                    {bucket}
                  </button>
                ))}
              </div>

              <button
                disabled={!prediction || predictionLoading}
                className="mt-5 w-full rounded-xl bg-emerald-500 p-3 font-bold text-black disabled:cursor-not-allowed disabled:opacity-40"
                onClick={submitPrediction}
              >
                {predictionLoading ? "Submitting..." : "Submit Prediction"}
              </button>

              {predictionMessage && (
                <p
                  className={`mt-4 text-sm ${
                    predictionMessage.toLowerCase().includes("success")
                      ? "text-emerald-400"
                      : "text-red-400"
                  }`}
                >
                  {predictionMessage}
                </p>
              )}

              <p className="mt-3 text-xs text-slate-500">
                Predictions are submitted to the backend and saved in the database.
              </p>
            </section>

            <section className="rounded-xl border border-white/10 bg-[#101827] p-6">
              <div className="mb-5 flex items-center justify-between gap-3">
                <div>
                  <h3 className="flex items-center gap-2 text-xl font-bold">
                    <Activity className="text-emerald-400" size={22} />
                    Prediction History
                  </h3>

                  <p className="mt-1 text-xs text-slate-400">
                    Saved predictions from all fans
                  </p>
                </div>

                <button
                  onClick={() => void loadPredictionHistory()}
                  disabled={historyLoading}
                  aria-label="Refresh prediction history"
                  className="rounded-lg border border-white/10 p-3 text-emerald-400 hover:bg-white/5 disabled:opacity-50"
                >
                  <RefreshCw
                    size={18}
                    className={historyLoading ? "animate-spin" : ""}
                  />
                </button>
              </div>

              <div className="mb-5 rounded-xl bg-emerald-500/10 p-4">
                <p className="text-xs text-slate-400">
                  Total Predictions Submitted
                </p>

                <p className="mt-1 text-3xl font-black text-emerald-400">
                  {predictionHistory.length}
                </p>
              </div>

              {historyError && (
                <div className="mb-4 rounded-lg bg-red-500/10 p-3 text-sm text-red-400">
                  {historyError}
                </div>
              )}

              {historyLoading && predictionHistory.length === 0 && (
                <p className="py-5 text-center text-sm text-slate-400">
                  Loading prediction history...
                </p>
              )}

              {!historyLoading &&
                !historyError &&
                predictionHistory.length === 0 && (
                  <p className="py-8 text-center text-sm text-slate-400">
                    No predictions submitted yet. Be the first fan to predict!
                  </p>
                )}

              <div className="max-h-[400px] space-y-3 overflow-y-auto">
                {predictionHistory.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-white/5 bg-white/5 p-4"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-bold text-white">
                          {item.username || "Fan"}
                          {item.username === username && (
                            <span className="ml-2 text-xs font-normal text-emerald-400">
                              (You)
                            </span>
                          )}
                        </p>

                        <p className="mt-1 text-xs text-slate-500">
                          {item.created_at
                            ? new Date(item.created_at).toLocaleString()
                            : "Date unavailable"}
                        </p>
                      </div>

                      <span className="shrink-0 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm font-bold text-emerald-400">
                        {item.predicted_runs} runs
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <p className="mt-4 text-xs text-slate-500">
                Prediction history is retrieved from the backend database.
              </p>
            </section>
          </div>
        )}

        {/* LEADERBOARD */}
        {tab === "Leaderboard" && (
          <section className="rounded-xl border border-white/10 bg-[#101827] p-6">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <Trophy className="mb-3 text-yellow-400" size={30} />

                <h3 className="text-xl font-bold">Fan Leaderboard</h3>

                <p className="mt-1 text-sm text-slate-400">
                  Rankings based on predictions and fan chat activity.
                </p>
              </div>

              <button
                onClick={() => void loadLeaderboard()}
                disabled={leaderboardLoading}
                className="flex items-center gap-2 rounded-lg border border-white/10 px-4 py-2 text-sm text-emerald-400 hover:bg-white/5 disabled:opacity-50"
              >
                <RefreshCw
                  size={16}
                  className={leaderboardLoading ? "animate-spin" : ""}
                />
                Refresh
              </button>
            </div>

            {/* SCORING RULES */}
            <div className="mb-6 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-emerald-500/10 p-4">
                <p className="text-xs text-slate-400">Each prediction</p>
                <p className="mt-1 text-xl font-bold text-emerald-400">
                  +10 points
                </p>
              </div>

              <div className="rounded-xl bg-blue-500/10 p-4">
                <p className="text-xs text-slate-400">Each chat message</p>
                <p className="mt-1 text-xl font-bold text-blue-400">
                  +2 points
                </p>
              </div>
            </div>

            {/* TOTAL PLAYERS */}
            <div className="mb-5 rounded-xl bg-white/5 p-4">
              <p className="text-xs text-slate-400">Total Players</p>
              <p className="mt-1 text-3xl font-black text-white">
                {totalPlayers}
              </p>
            </div>

            {leaderboardError && (
              <div className="mb-4 rounded-lg bg-red-500/10 p-3 text-sm text-red-400">
                {leaderboardError}
              </div>
            )}

            {leaderboardLoading && leaderboard.length === 0 && (
              <p className="py-8 text-center text-sm text-slate-400">
                Loading leaderboard...
              </p>
            )}

            {!leaderboardLoading &&
              !leaderboardError &&
              leaderboard.length === 0 && (
                <p className="py-8 text-center text-sm text-slate-400">
                  No leaderboard players available yet.
                </p>
              )}

            {/* PLAYER RANKINGS */}
            <div className="space-y-3">
              {leaderboard.map((person) => {
                const isCurrentUser = person.username === username;

                return (
                  <div
                    key={person.user_id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${
                      isCurrentUser
                        ? "border-emerald-500/40 bg-emerald-500/10"
                        : "border-white/5 bg-white/5"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-black ${
                          person.rank === 1
                            ? "bg-yellow-400/20 text-yellow-400"
                            : person.rank === 2
                              ? "bg-slate-300/20 text-slate-300"
                              : person.rank === 3
                                ? "bg-orange-500/20 text-orange-400"
                                : "bg-white/10 text-emerald-400"
                        }`}
                      >
                        {person.rank <= 3 ? (
                          <Trophy size={18} />
                        ) : (
                          `#${person.rank}`
                        )}
                      </div>

                      <div className="min-w-0">
                        <p className="truncate font-bold">
                          {person.username}
                          {isCurrentUser && (
                            <span className="ml-2 text-xs font-normal text-emerald-400">
                              (You)
                            </span>
                          )}
                        </p>

                        <p className="mt-1 text-xs text-slate-400">
                          {person.prediction_count} predictions Â· {person.chat_count} messages
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <p className="text-lg font-black text-emerald-400">
                        {person.total_points} pts
                      </p>

                      <p className="text-xs text-slate-500">
                        +{person.prediction_points} prediction Â· +{person.chat_points} chat
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="mt-5 text-xs text-slate-500">
              Rankings are calculated from prediction and chat records stored
              in PostgreSQL. Use Refresh to retrieve the latest rankings.
            </p>
          </section>
        )}

        {/* FAN CHAT */}
        {tab === "Fan Chat" && (
          <section className="rounded-xl border border-white/10 bg-[#101827] p-5">
            <div className="mb-5 flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-bold">
                <MessageCircle className="text-emerald-400" />
                Fan Chat
              </h3>

              <span className="flex items-center gap-2 text-xs text-emerald-400">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                Live chat
              </span>
            </div>

            <div className="mb-5 max-h-80 space-y-3 overflow-y-auto">
              {messages.length === 0 && (
                <p className="py-5 text-center text-sm text-slate-400">
                  No messages yet. Start the conversation!
                </p>
              )}

              {messages.map((message, index) => (
                <div
                  key={message.id ?? index}
                  className="rounded-lg bg-white/5 p-3"
                >
                  <p className="text-xs font-bold text-emerald-400">
                    {message.name}
                    {message.name === username && (
                      <span className="ml-2 text-slate-500">(You)</span>
                    )}
                  </p>

                  <p className="mt-1 break-words text-sm">{message.text}</p>
                </div>
              ))}
            </div>

            {chatError && (
              <p className="mb-3 rounded-lg bg-red-500/10 p-3 text-sm text-red-400">
                {chatError}
              </p>
            )}

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void sendMessage();
              }}
              className="flex gap-2"
            >
              <input
                value={chat}
                onChange={(event) => {
                  setChat(event.target.value);
                  if (chatError) setChatError("");
                }}
                placeholder="Share your match thoughts..."
                aria-label="Chat message"
                maxLength={500}
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#080d18] p-3 text-sm outline-none focus:border-emerald-500"
              />

              <button
                type="submit"
                disabled={!chat.trim() || chatSending}
                aria-label="Send message"
                className="rounded-xl bg-emerald-500 p-3 text-black transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {chatSending ? (
                  <span className="text-xs font-bold">...</span>
                ) : (
                  <Send size={18} />
                )}
              </button>
            </form>

            <p className="mt-3 text-xs text-slate-500">
              Messages are saved by the backend and shared with connected fans in real time.
            </p>
          </section>
        )}

        {/* ASK AI - GEMINI */}
        {tab === "Ask AI" && (
          <section className="rounded-xl border border-white/10 bg-[#101827] p-6">
            <BrainCircuit className="mb-3 text-emerald-400" size={32} />

            <h3 className="text-xl font-bold">Ask the Match AI</h3>

            <p className="mt-2 text-sm text-slate-400">
              Ask questions about the live cricket match and get
              intelligent answers powered by Gemini AI.
            </p>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void askMatch();
              }}
              className="mt-6 flex flex-col gap-3 sm:flex-row"
            >
              <input
                value={question}
                onChange={(event) => {
                  setQuestion(event.target.value);
                  setAiError("");
                }}
                placeholder="Who is the top scorer?"
                aria-label="Ask a question about the match"
                maxLength={500}
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#080d18] p-4 text-sm outline-none focus:border-emerald-500"
              />

              <button
                type="submit"
                disabled={!question.trim() || aiLoading}
                className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 font-bold text-black transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {aiLoading ? (
                  <span className="animate-pulse">Thinking...</span>
                ) : (
                  <>
                    Ask AI
                    <Send size={16} />
                  </>
                )}
              </button>
            </form>

            {aiLoading && (
              <div className="mt-5 rounded-xl border border-white/10 bg-white/5 p-4">
                <p className="text-sm text-emerald-400">
                  <BrainCircuit className="mr-2 inline" size={17} />
                  Gemini is analysing the live match...
                </p>
              </div>
            )}

            {aiError && (
              <div className="mt-5 rounded-xl border border-red-500/30 bg-red-500/10 p-4">
                <p className="text-sm font-semibold text-red-400">
                  AI Error
                </p>

                <p className="mt-2 text-sm leading-6 text-red-300">
                  {aiError}
                </p>
              </div>
            )}

            {answer && (
              <div className="mt-5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
                <p className="mb-3 flex items-center gap-2 text-sm font-bold text-emerald-400">
                  <BrainCircuit size={18} />
                  Gemini AI Response
                </p>

                <p className="whitespace-pre-wrap text-sm leading-7 text-slate-300">
                  {answer}
                </p>
              </div>
            )}

            <p className="mt-4 text-xs text-slate-500">
              Powered by Gemini AI Â· Uses live match information and recent ball history.
            </p>
          </section>
        )}

        {/* FOOTER */}
        <footer className="border-t border-white/10 py-6 text-center">
          <p className="text-sm font-bold tracking-wider">
            KRIKBUZZ <span className="text-emerald-400">LIVE</span>
          </p>

          <p className="mt-2 text-xs text-slate-500">
            Built for cricket fans. Every ball matters.
          </p>

          <p className="mt-2 text-[10px] text-slate-600">
            Live demo prototype Â· Simulator-generated data
          </p>
        </footer>
      </div>
    </main>
  );
}




