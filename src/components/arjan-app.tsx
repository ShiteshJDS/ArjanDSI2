import { useEffect, useId, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { MapPin, Mic, RotateCcw, Send, Square, UserRound, Volume2, VolumeX, X } from "lucide-react";
import { AccountDialog } from "@/components/account-dialog";
import { SportCityForum, SportCityLocations } from "@/components/sportcity-forum";
import { authEnabled } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { askArjan } from "@/lib/arjan.functions";
import { getMyForumProfile, type ForumLocation } from "@/lib/forum.functions";
import { hearArjan, speakArjan } from "@/lib/speak.functions";
import {
  moodForPose,
  POSE_IDS,
  POSE_LABEL,
  poseFromUserText,
  poseSrc,
  type ArjanMood,
  type PoseId,
} from "@/lib/poses";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  pose?: PoseId;
  boundary?: boolean;
  mood?: ArjanMood;
  statusText?: string;
};

const STORAGE_KEY = "arjan-session-v1";
const VOICE_KEY = "arjan-voice";
const GUEST_CHOICE_KEY = "arjan-forum-guest-v1";

const WELCOME: ChatMessage = {
  id: "welcome",
  role: "assistant",
  text: "Hoi! Wat goed dat je er bent, die eerste stap heb je al gezet. Ik ben Arjan, jouw digitale coach. Zonder haast of oordeel: waar zullen we vandaag samen rustig mee beginnen?",
  pose: "hopecore",
  mood: "uplifting",
  statusText: "Enthousiast!",
};

const STARTERS = [
  "Ik wil beginnen, maar ik weet niet waar.",
  "Ik voel me onzeker in de sportschool.",
  "Kun je een squat uitleggen?",
  "Mijn knie doet soms pijn.",
];

function loadSession(): {
  messages: ChatMessage[];
  pose: PoseId;
  mood: ArjanMood;
  statusText: string;
} | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as {
      messages?: ChatMessage[];
      pose?: PoseId;
      mood?: ArjanMood;
      statusText?: string;
    };
    if (
      !Array.isArray(data.messages) ||
      !data.messages.some((message) => message.role === "user")
    ) {
      return null;
    }
    const pose = data.pose && POSE_IDS.includes(data.pose) ? data.pose : "hopecore";
    const fallback = moodForPose(pose);
    return {
      messages: data.messages.slice(-24),
      pose,
      mood: data.mood ?? fallback.mood,
      statusText: data.statusText ?? fallback.statusText,
    };
  } catch {
    return null;
  }
}

type BrowserRecognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function recognitionCtor(): (new () => BrowserRecognition) | null {
  if (typeof window === "undefined") return null;
  const host = window as Window & {
    SpeechRecognition?: new () => BrowserRecognition;
    webkitSpeechRecognition?: new () => BrowserRecognition;
  };
  return host.SpeechRecognition ?? host.webkitSpeechRecognition ?? null;
}

function blobToBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? "").split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function browserVoice(text: string, mood: ArjanMood, onStart: () => void, onDone: () => void) {
  if (typeof window === "undefined" || !window.speechSynthesis) {
    onDone();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "nl-NL";
    const settings: Record<ArjanMood, { rate: number; pitch: number }> = {
      uplifting: { rate: 1.04, pitch: 1.12 },
      rustig: { rate: 0.92, pitch: 0.98 },
      grens: { rate: 0.94, pitch: 1 },
    };
    utter.rate = settings[mood].rate;
    utter.pitch = settings[mood].pitch;
    const dutch = window.speechSynthesis
      .getVoices()
      .find((voice) => voice.lang.toLowerCase().startsWith("nl"));
    if (dutch) utter.voice = dutch;
    utter.onstart = onStart;
    utter.onend = onDone;
    utter.onerror = onDone;
    window.speechSynthesis.speak(utter);
  } catch {
    onDone();
  }
}

function ArjanEnergyOverlay({
  mood,
  speaking,
  listening,
}: {
  mood: ArjanMood;
  speaking: boolean;
  listening: boolean;
}) {
  if (speaking && mood === "uplifting") {
    return (
      <svg className="arjan-energy-svg" viewBox="0 0 400 400" fill="none" aria-hidden="true">
        {/* Krachtige SportCity goudgele & oranje superhelden-energiestrepen */}
        <line
          x1="112"
          y1="62"
          x2="74"
          y2="38"
          stroke="#FFD100"
          strokeWidth="6"
          className="hero-ray"
        />
        <line
          x1="98"
          y1="92"
          x2="54"
          y2="82"
          stroke="#FF6B00"
          strokeWidth="5"
          className="hero-ray hero-ray--alt"
        />
        <line
          x1="288"
          y1="62"
          x2="326"
          y2="38"
          stroke="#FFD100"
          strokeWidth="6"
          className="hero-ray"
        />
        <line
          x1="302"
          y1="92"
          x2="346"
          y2="82"
          stroke="#FF6B00"
          strokeWidth="5"
          className="hero-ray hero-ray--alt"
        />

        <line
          x1="88"
          y1="146"
          x2="38"
          y2="138"
          stroke="#FFD100"
          strokeWidth="6.5"
          className="hero-ray hero-ray--fast"
        />
        <line
          x1="84"
          y1="178"
          x2="46"
          y2="186"
          stroke="#FF6B00"
          strokeWidth="4.5"
          className="hero-ray hero-ray--alt"
        />
        <line
          x1="92"
          y1="214"
          x2="56"
          y2="230"
          stroke="#FFD100"
          strokeWidth="5"
          className="hero-ray"
        />

        <line
          x1="312"
          y1="146"
          x2="362"
          y2="138"
          stroke="#FFD100"
          strokeWidth="6.5"
          className="hero-ray hero-ray--fast"
        />
        <line
          x1="316"
          y1="178"
          x2="354"
          y2="186"
          stroke="#FF6B00"
          strokeWidth="4.5"
          className="hero-ray hero-ray--alt"
        />
        <line
          x1="308"
          y1="214"
          x2="344"
          y2="230"
          stroke="#FFD100"
          strokeWidth="5"
          className="hero-ray"
        />
      </svg>
    );
  }

  if (speaking && mood === "rustig") {
    return (
      <svg className="arjan-energy-svg" viewBox="0 0 400 400" fill="none" aria-hidden="true">
        {/* Kalme, vloeiende saliegroen & petrol geluidsgolven tijdens rustige uitleg */}
        <path
          d="M 94 128 Q 74 156 90 184 Q 104 210 88 236"
          stroke="#4A908A"
          strokeWidth="3.5"
          className="calm-wave"
        />
        <path
          d="M 74 114 Q 50 156 70 198 Q 84 226 68 252"
          stroke="#7FB3A8"
          strokeWidth="2.5"
          className="calm-wave calm-wave--outer"
        />
        <path
          d="M 306 128 Q 326 156 310 184 Q 296 210 312 236"
          stroke="#4A908A"
          strokeWidth="3.5"
          className="calm-wave"
        />
        <path
          d="M 326 114 Q 350 156 330 198 Q 316 226 332 252"
          stroke="#7FB3A8"
          strokeWidth="2.5"
          className="calm-wave calm-wave--outer"
        />
      </svg>
    );
  }

  if (speaking && mood === "grens") {
    return (
      <svg className="arjan-energy-svg" viewBox="0 0 400 400" fill="none" aria-hidden="true">
        {/* Zorgzame, rustige amber veiligheidsgolven */}
        <path
          d="M 88 124 A 118 118 0 0 0 88 242"
          stroke="#F59E0B"
          strokeWidth="3.5"
          className="grens-arc"
        />
        <path
          d="M 68 110 A 138 138 0 0 0 68 256"
          stroke="#F59E0B"
          strokeWidth="2.2"
          className="grens-arc grens-arc--outer"
        />
        <path
          d="M 312 124 A 118 118 0 0 1 312 242"
          stroke="#F59E0B"
          strokeWidth="3.5"
          className="grens-arc"
        />
        <path
          d="M 332 110 A 138 138 0 0 1 332 256"
          stroke="#F59E0B"
          strokeWidth="2.2"
          className="grens-arc grens-arc--outer"
        />
      </svg>
    );
  }

  if (listening) {
    return (
      <svg className="arjan-energy-svg" viewBox="0 0 400 400" fill="none" aria-hidden="true">
        <circle
          cx="200"
          cy="196"
          r="156"
          stroke="#7FB3A8"
          strokeWidth="2"
          strokeOpacity="0.45"
          className="listen-ring"
        />
      </svg>
    );
  }

  return null;
}

export function ArjanApp() {
  const ask = useServerFn(askArjan);
  const speak = useServerFn(speakArjan);
  const hear = useServerFn(hearArjan);
  const loadForumProfile = useServerFn(getMyForumProfile);
  const { user, isPending: authPending } = useCurrentUserState();
  const inputId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME]);
  const [pose, setPose] = useState<PoseId>("hopecore");
  const [prevPose, setPrevPose] = useState<PoseId | null>(null);
  const [poseSeq, setPoseSeq] = useState(0);
  const [currentMood, setCurrentMood] = useState<ArjanMood>("uplifting");
  const [currentStatusText, setCurrentStatusText] = useState<string>("Enthousiast!");
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voice, setVoice] = useState(true);
  const [hydrated, setHydrated] = useState(false);
  const [listening, setListening] = useState(false);
  const [hearing, setHearing] = useState(false);
  const [micNote, setMicNote] = useState("");
  const [activeView, setActiveView] = useState<"chat" | "locations" | "forum">("chat");
  const [selectedLocation, setSelectedLocation] = useState<ForumLocation>("maashaven");
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountMode, setAccountMode] = useState<"signup" | "login" | null>("signup");
  const [profileReady, setProfileReady] = useState(false);

  const poseRef = useRef<PoseId>("hopecore");
  const crossfadeTimerRef = useRef<number | null>(null);
  const speakTokenRef = useRef(0);
  const skipSpeak = useRef(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const clipCache = useRef<Map<string, string>>(new Map());
  const heardRef = useRef("");
  const discardRef = useRef(false);
  const manualStopRef = useRef(false);
  const recognitionFailedRef = useRef(false);
  const draftEditedRef = useRef(false);
  const hearTokenRef = useRef(0);
  const silenceRef = useRef<number | null>(null);
  const recogRef = useRef<BrowserRecognition | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const sendRef = useRef<(text: string) => void>(() => {});
  const speakRef = useRef<(text: string, mood: ArjanMood) => Promise<void>>(async () => {});

  function changePose(nextPose: PoseId) {
    if (nextPose === poseRef.current) return;
    if (crossfadeTimerRef.current != null) {
      window.clearTimeout(crossfadeTimerRef.current);
      crossfadeTimerRef.current = null;
    }
    setPrevPose(poseRef.current);
    poseRef.current = nextPose;
    setPose(nextPose);
    setPoseSeq((seq) => seq + 1);
    crossfadeTimerRef.current = window.setTimeout(() => {
      setPrevPose(null);
      crossfadeTimerRef.current = null;
    }, 360);
  }

  function restoreLastAssistantMood(list: ChatMessage[]) {
    const lastAssistant = [...list].reverse().find((msg) => msg.role === "assistant");
    if (!lastAssistant) return;
    const nextPose = lastAssistant.pose ?? "hopecore";
    const fallback = moodForPose(nextPose, lastAssistant.boundary);
    changePose(nextPose);
    setCurrentMood(lastAssistant.mood ?? fallback.mood);
    setCurrentStatusText(lastAssistant.statusText ?? fallback.statusText);
  }

  useEffect(() => {
    // Preload all 16 pose illustrations so crossfades never flicker
    POSE_IDS.forEach((id) => {
      const preload = new Image();
      preload.src = poseSrc(id);
    });

    const saved = loadSession();
    if (saved) {
      setMessages(saved.messages);
      poseRef.current = saved.pose;
      setPose(saved.pose);
      setCurrentMood(saved.mood);
      setCurrentStatusText(saved.statusText);
      setOpen(true);
    }
    const storedVoice = sessionStorage.getItem(VOICE_KEY);
    if (storedVoice === "off") setVoice(false);
    setHydrated(true);
  }, []);

  useEffect(() => {
    return () => {
      discardRef.current = true;
      if (crossfadeTimerRef.current != null) window.clearTimeout(crossfadeTimerRef.current);
      speakTokenRef.current += 1;
      window.speechSynthesis?.cancel();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = "";
        audioRef.current = null;
      }
      recogRef.current?.abort();
      if (recorderRef.current && recorderRef.current.state !== "inactive")
        recorderRef.current.stop();
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const hasUser = messages.some((message) => message.role === "user");
    if (!hasUser) {
      sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ messages, pose, mood: currentMood, statusText: currentStatusText }),
    );
  }, [hydrated, messages, pose, currentMood, currentStatusText]);

  useEffect(() => {
    if (!hydrated) return;
    sessionStorage.setItem(VOICE_KEY, voice ? "on" : "off");
  }, [hydrated, voice]);

  useEffect(() => {
    if (!hydrated || authPending) return;
    if (!authEnabled || !user || user.isDevFallback) {
      setProfileReady(false);
      if (authEnabled && !user && sessionStorage.getItem(GUEST_CHOICE_KEY) !== "guest") {
        setAccountMode("signup");
        setAccountOpen(true);
      }
      return;
    }

    let active = true;
    void loadForumProfile()
      .then((profile) => {
        if (active) setProfileReady(Boolean(profile?.consentGiven));
      })
      .catch(() => {
        if (active) {
          setProfileReady(false);
          setAccountMode(null);
          setAccountOpen(true);
        }
      });
    return () => {
      active = false;
    };
  }, [authPending, hydrated, loadForumProfile, user]);

  useEffect(() => {
    const node = listRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [messages, open, pending]);

  function stopSpeaking() {
    speakTokenRef.current += 1;
    window.speechSynthesis?.cancel();
    const playing = audioRef.current;
    if (playing) {
      playing.onplay = null;
      playing.onended = null;
      playing.onerror = null;
      playing.onpause = null;
      playing.pause();
      playing.src = "";
      audioRef.current = null;
    }
    setIsSpeaking(false);
  }

  async function speakDutch(text: string, mood: ArjanMood = "rustig") {
    stopSpeaking();
    const token = speakTokenRef.current;
    const cached = clipCache.current.get(text);
    const handleStart = () => {
      if (speakTokenRef.current === token) setIsSpeaking(true);
    };
    const handleDone = () => {
      if (speakTokenRef.current === token) setIsSpeaking(false);
    };

    try {
      let url = cached;
      if (!url) {
        const result = await speak({ data: { text } });
        if (speakTokenRef.current !== token) return;
        if (!result.ok) {
          browserVoice(text, mood, handleStart, handleDone);
          return;
        }
        const binary = atob(result.audioBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        url = URL.createObjectURL(new Blob([bytes], { type: result.mime }));
        clipCache.current.set(text, url);
      }
      if (speakTokenRef.current !== token) return;
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onplay = handleStart;
      audio.onended = handleDone;
      audio.onerror = handleDone;
      audio.onpause = handleDone;
      await audio.play();
    } catch {
      if (speakTokenRef.current === token) {
        browserVoice(text, mood, handleStart, handleDone);
      }
    }
  }

  speakRef.current = speakDutch;

  useEffect(() => {
    if (!voice || !hydrated) return;
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant") return;
    if (skipSpeak.current) {
      skipSpeak.current = false;
      return;
    }
    const mood = last.mood ?? moodForPose(last.pose ?? "uitleg", last.boundary).mood;
    void speakRef.current(last.text, mood);
  }, [messages, voice, hydrated]);

  function toggleVoice() {
    setVoice((current) => {
      if (current) stopSpeaking();
      return !current;
    });
  }

  async function send(text: string) {
    const content = text.trim();
    if (!content || pending) return;
    if (listening) stopMic(true);
    if (hearing) {
      hearTokenRef.current += 1;
      setHearing(false);
    }
    stopSpeaking();
    setOpen(true);
    setDraft("");
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      text: content,
    };
    const history = [...messages, userMessage];
    setMessages(history);
    changePose("nadenken");
    setCurrentMood("rustig");
    setCurrentStatusText("Even nadenken...");
    setPending(true);

    const startedAt = Date.now();
    const waitMinimumThinking = async () => {
      const elapsed = Date.now() - startedAt;
      if (elapsed < 450) {
        await new Promise((resolve) => window.setTimeout(resolve, 450 - elapsed));
      }
    };

    const turns = history.slice(-10).map((message) => ({
      role: message.role,
      content: message.text,
    }));
    const hint = poseFromUserText(content);
    try {
      const result = await ask({
        data: {
          messages: turns,
        },
      });
      if (!result.ok) {
        await waitMinimumThinking();
        setMessages((current) => [
          ...current,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            text: result.error,
            pose: "rustig",
            mood: "rustig",
            statusText: "Rustig & Uitleggend",
          },
        ]);
        changePose("rustig");
        setCurrentMood("rustig");
        setCurrentStatusText("Rustig & Uitleggend");
        return;
      }
      await waitMinimumThinking();
      const nextPose = hint?.boundary
        ? hint.pose
        : result.source === "local"
          ? result.pose
          : (hint?.pose ?? result.pose);
      const boundary = hint?.boundary || result.boundary;
      const fallback = moodForPose(nextPose, boundary);
      const nextMood = boundary ? "grens" : (result.mood ?? fallback.mood);
      const nextStatusText = result.statusText ?? fallback.statusText;
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: result.reply,
          pose: nextPose,
          boundary,
          mood: nextMood,
          statusText: nextStatusText,
        },
      ]);
      changePose(nextPose);
      setCurrentMood(nextMood);
      setCurrentStatusText(nextStatusText);
    } catch {
      await waitMinimumThinking();
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: "Er ging iets mis aan mijn kant. Je vraag is niet weg. Probeer het nog een keer.",
          pose: "rustig",
          mood: "rustig",
          statusText: "Rustig & Uitleggend",
        },
      ]);
      changePose("rustig");
      setCurrentMood("rustig");
      setCurrentStatusText("Rustig & Uitleggend");
    } finally {
      setPending(false);
      inputRef.current?.focus();
    }
  }

  sendRef.current = (text: string) => {
    void send(text);
  };

  function clearSilence() {
    if (silenceRef.current != null) window.clearTimeout(silenceRef.current);
    silenceRef.current = null;
  }

  function finishHeard() {
    clearSilence();
    recogRef.current = null;
    setListening(false);
    const discard = discardRef.current;
    discardRef.current = false;
    const manualStop = manualStopRef.current;
    manualStopRef.current = false;
    const failed = recognitionFailedRef.current;
    recognitionFailedRef.current = false;
    const text = heardRef.current.replace(/\s+/g, " ").trim();
    heardRef.current = "";
    if (discard || failed) {
      if (!draftEditedRef.current) setDraft("");
      restoreLastAssistantMood(messages);
    } else if (manualStop || draftEditedRef.current) {
      if (!draftEditedRef.current) setDraft(text);
      setMicNote("Luisteren gestopt. Pas je bericht aan en verstuur het wanneer je klaar bent.");
      restoreLastAssistantMood(messages);
    } else if (text) {
      setDraft("");
      draftEditedRef.current = Boolean(draft.trim());
      setMicNote("");
      sendRef.current(text);
    } else {
      setMicNote((note) => note || "Ik hoorde niks. Probeer het nog eens.");
      restoreLastAssistantMood(messages);
    }
  }

  function stopMic(discard = false) {
    if (discard) discardRef.current = true;
    clearSilence();
    const recognition = recogRef.current;
    if (recognition) {
      manualStopRef.current = !discard;
      try {
        recognition.stop();
      } catch {
        finishHeard();
      }
      setListening(false);
      return;
    }
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
      return;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setListening(false);
    if (discard) {
      discardRef.current = false;
      restoreLastAssistantMood(messages);
    }
  }

  function startBrowserListen() {
    const Ctor = recognitionCtor();
    if (!Ctor) return false;
    stopSpeaking();
    setMicNote("");
    setOpen(true);
    changePose("luisteren");
    setCurrentMood("rustig");
    setCurrentStatusText("Arjan luistert...");
    let recognition: BrowserRecognition;
    try {
      recognition = new Ctor();
    } catch {
      return false;
    }
    recognition.lang = "nl-NL";
    recognition.interimResults = true;
    recognition.continuous = true;
    heardRef.current = "";
    manualStopRef.current = false;
    recognitionFailedRef.current = false;
    draftEditedRef.current = false;
    recognition.onresult = (event) => {
      let text = "";
      for (let index = 0; index < event.results.length; index += 1) {
        const transcript = event.results[index]?.[0]?.transcript?.trim();
        if (transcript) text += `${transcript} `;
      }
      heardRef.current = text.trim();
      if (!draftEditedRef.current) setDraft(heardRef.current);
      clearSilence();
      silenceRef.current = window.setTimeout(() => {
        try {
          recognition.stop();
        } catch {
          finishHeard();
        }
      }, 1400);
    };
    recognition.onerror = (event) => {
      recognitionFailedRef.current = true;
      heardRef.current = "";
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setMicNote(
          "Geen toegang tot je microfoon. Geef toestemming in je browserinstellingen en probeer het opnieuw.",
        );
      } else if (event.error === "no-speech") {
        setMicNote("Ik hoorde niks. Probeer het nog eens.");
      } else if (event.error === "audio-capture") {
        setMicNote("Ik kan geen microfoon vinden. Controleer of hij is aangesloten.");
      } else if (event.error === "network") {
        setMicNote(
          "Spraakherkenning heeft geen verbinding. Controleer je internet en probeer het opnieuw.",
        );
      } else {
        setMicNote("Spraakherkenning lukte niet. Probeer het opnieuw of typ je bericht.");
      }
    };
    recognition.onend = () => finishHeard();
    recogRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
      setMicNote("Opname actief. Na een korte stilte verwerk ik je zin.");
      return true;
    } catch {
      recogRef.current = null;
      return false;
    }
  }

  async function uploadRecording(mime: string) {
    const discard = discardRef.current;
    discardRef.current = false;
    const blob = new Blob(chunksRef.current, { type: mime });
    chunksRef.current = [];
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
    setListening(false);
    if (discard || blob.size < 800) {
      if (!discard) setMicNote("Ik hoorde niks. Probeer het nog eens.");
      if (!discard) restoreLastAssistantMood(messages);
      return;
    }
    const token = ++hearTokenRef.current;
    setHearing(true);
    setMicNote("Ik schrijf mee…");
    try {
      const audioBase64 = await blobToBase64(blob);
      const result = await hear({ data: { audioBase64, mime } });
      if (token !== hearTokenRef.current) return;
      setMicNote("");
      if (!result.ok) {
        setMicNote(result.error);
        restoreLastAssistantMood(messages);
        return;
      }
      setDraft("");
      sendRef.current(result.text);
    } catch {
      if (token !== hearTokenRef.current) return;
      setMicNote("Ik kon je niet verstaan. Typ het anders even.");
      restoreLastAssistantMood(messages);
    } finally {
      if (token === hearTokenRef.current) setHearing(false);
    }
  }

  async function startRecorder() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setOpen(true);
      setMicNote(
        "Deze browser kan geen microfoon gebruiken. Typ je bericht of probeer een andere browser.",
      );
      restoreLastAssistantMood(messages);
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      setOpen(true);
      setMicNote(
        "Spraakherkenning is niet beschikbaar in deze browser. Typ je bericht of probeer Chrome of Edge.",
      );
      restoreLastAssistantMood(messages);
      return;
    }
    stopSpeaking();
    setMicNote("");
    setOpen(true);
    changePose("luisteren");
    setCurrentMood("rustig");
    setCurrentStatusText("Arjan luistert...");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;
      const preferred = "audio/webm;codecs=opus";
      const mime = MediaRecorder.isTypeSupported(preferred)
        ? preferred
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";
      const recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        void uploadRecording(recorder.mimeType || "audio/webm");
      };
      recorder.start();
      recorderRef.current = recorder;
      setListening(true);
      setMicNote("Opname actief. Tik op de microfoon als je klaar bent.");
    } catch (error) {
      const errorName = error instanceof DOMException ? error.name : "";
      if (errorName === "NotAllowedError" || errorName === "SecurityError") {
        setMicNote(
          "Geen toegang tot je microfoon. Geef toestemming in je browserinstellingen en probeer het opnieuw.",
        );
      } else if (errorName === "NotFoundError" || errorName === "DevicesNotFoundError") {
        setMicNote("Ik kan geen microfoon vinden. Controleer of hij is aangesloten.");
      } else if (errorName === "NotReadableError") {
        setMicNote("Je microfoon lijkt al door een andere app te worden gebruikt.");
      } else {
        setMicNote(
          "De microfoon is niet beschikbaar. Controleer je instellingen of typ je bericht.",
        );
      }
      restoreLastAssistantMood(messages);
    }
  }

  async function toggleMic() {
    if (pending || hearing) return;
    if (listening) {
      stopMic(false);
      return;
    }
    if (!startBrowserListen()) await startRecorder();
  }

  function resetChat() {
    stopMic(true);
    stopSpeaking();
    skipSpeak.current = true;
    setMessages([WELCOME]);
    changePose("hopecore");
    setCurrentMood("uplifting");
    setCurrentStatusText("Enthousiast!");
    setDraft("");
    sessionStorage.removeItem(STORAGE_KEY);
  }

  function openLocations() {
    if (listening) stopMic(true);
    setActiveView("locations");
  }

  function requestAccount() {
    setAccountMode(user && !user.isDevFallback ? null : "signup");
    setAccountOpen(true);
  }

  function continueAsGuest() {
    sessionStorage.setItem(GUEST_CHOICE_KEY, "guest");
    setAccountOpen(false);
  }

  function handleProfileSaved() {
    sessionStorage.removeItem(GUEST_CHOICE_KEY);
    setProfileReady(true);
    setAccountOpen(false);
  }

  function handleAccountDeleted() {
    setProfileReady(false);
    sessionStorage.setItem(GUEST_CHOICE_KEY, "guest");
  }

  const canWriteForum = Boolean(authEnabled && user && !user.isDevFallback && profileReady);

  const visualPhase =
    listening || hearing ? "listening" : pending ? "thinking" : isSpeaking ? "speaking" : "idle";
  const visualMood: ArjanMood =
    visualPhase === "listening" || visualPhase === "thinking" ? "rustig" : currentMood;

  let pillEmoji = "✨";
  let rawStatusLabel = currentStatusText || "Enthousiast!";
  if (listening) {
    pillEmoji = "🎙️";
    rawStatusLabel = "Arjan luistert...";
  } else if (hearing) {
    pillEmoji = "✍️";
    rawStatusLabel = "Arjan schrijft mee...";
  } else if (pending) {
    pillEmoji = "💭";
    rawStatusLabel = "Even nadenken...";
  } else if (visualMood === "rustig") {
    pillEmoji = "🌿";
    rawStatusLabel = currentStatusText || "Rustig & Uitleggend";
  } else if (visualMood === "grens") {
    pillEmoji = "🛡️";
    rawStatusLabel = currentStatusText || "Veiligheidsgrens";
  }

  const pillLabel = rawStatusLabel.replace(/^Status:\s*/i, "");
  const pillAnimKey = `${visualPhase}-${visualMood}-${pillLabel}`;

  return (
    <div className="arjan-app" data-mood={visualMood} data-chat-open={open} data-view={activeView}>
      <div className="arjan-aura arjan-aura--uplifting" aria-hidden="true" />
      <div className="arjan-aura arjan-aura--rustig" aria-hidden="true" />
      <div className="arjan-aura arjan-aura--grens" aria-hidden="true" />

      <header className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-[0.18em] text-muted uppercase">AI-coach</p>
          <h1 className="truncate text-lg font-extrabold tracking-tight text-ink">Arjan</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openLocations}
            aria-label="Vraag het een ander"
            className="sportcity-nav-button"
          >
            <MapPin className="size-4" />
            <span className="hidden sm:inline">Vraag het een ander</span>
          </button>
          <button
            type="button"
            onClick={requestAccount}
            aria-label={
              user && !user.isDevFallback
                ? `Account van ${user.displayName ?? "gebruiker"}`
                : "Account"
            }
            className="grid size-11 place-items-center rounded-full border border-line bg-cream text-ink"
          >
            <UserRound className="size-5" />
          </button>
          <button
            type="button"
            onClick={toggleVoice}
            aria-pressed={voice}
            aria-label={voice ? "Stem uit" : "Stem aan"}
            className="grid size-11 place-items-center rounded-full border border-line bg-cream text-ink"
          >
            {voice ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
          </button>
          <button
            type="button"
            onClick={resetChat}
            aria-label="Gesprek wissen"
            className="grid size-11 place-items-center rounded-full border border-line bg-cream text-ink"
          >
            <RotateCcw className="size-5" />
          </button>
        </div>
      </header>

      <main
        className={open && activeView === "chat" ? "arjan-stage is-open" : "arjan-stage"}
        data-location={activeView === "forum" ? selectedLocation : undefined}
      >
        <div className="arjan-frame">
          <div className="mood-pill-slot">
            <div
              key={pillAnimKey}
              className={`mood-pill mood-pill--${visualMood} ${listening ? "is-listening" : ""}`}
              role="status"
              aria-live="polite"
            >
              <span className="mood-pill-icon" aria-hidden="true">
                {pillEmoji}
              </span>
              <span className="mood-pill-text">Status: {pillLabel}</span>
              {isSpeaking && (
                <span className="mood-pill-bars" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
              )}
              {(listening || hearing) && <span className="mood-pill-dot" aria-hidden="true" />}
              {pending && (
                <span className="mood-pill-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
              )}
            </div>
          </div>

          <div className={`arjan-canvas ${isSpeaking ? "is-speaking" : ""}`}>
            <div className="arjan-halo" aria-hidden="true" />
            <div className={`arjan-character ${isSpeaking ? "is-speaking" : "is-breathing"}`}>
              {prevPose && (
                <img
                  src={poseSrc(prevPose)}
                  alt=""
                  aria-hidden="true"
                  className="arjan-photo-layer arjan-photo-prev"
                  width={880}
                  height={880}
                />
              )}
              <img
                key={`${pose}-${poseSeq}`}
                src={poseSrc(pose)}
                alt={`Arjan, pose: ${POSE_LABEL[pose]}`}
                className={`arjan-photo-layer arjan-photo-curr ${prevPose ? "arjan-photo-enter" : ""}`}
                width={880}
                height={880}
              />
              <ArjanEnergyOverlay
                mood={visualMood}
                speaking={isSpeaking}
                listening={listening || hearing}
              />
            </div>
          </div>
        </div>
      </main>

      <aside className="arjan-side-pane">
        {activeView === "locations" && (
          <SportCityLocations
            onSelect={(location) => {
              setSelectedLocation(location);
              setActiveView("forum");
            }}
          />
        )}
        {activeView === "forum" && (
          <SportCityForum
            key={`${selectedLocation}-${canWriteForum ? "member" : "guest"}`}
            location={selectedLocation}
            canWrite={canWriteForum}
            onAuthRequired={requestAccount}
            onBackToLocations={() => setActiveView("locations")}
            onOpenChat={() => {
              setActiveView("chat");
              setOpen(true);
              requestAnimationFrame(() => inputRef.current?.focus());
            }}
          />
        )}
        {activeView === "chat" && !open && (
          <div className="arjan-dock">
            <div className="max-w-md text-center">
              <p className="text-base font-semibold text-ink">
                Goed dat je er bent. We doen dit stap voor stap.
              </p>
              <p className="mt-1 text-sm text-muted">Ik ben een AI, geen mens.</p>
            </div>
            <div className="arjan-starters">
              {STARTERS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => void send(starter)}
                  className="shrink-0 rounded-full border border-line bg-cream px-3 py-2 text-sm font-semibold text-ink"
                >
                  {starter}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(true);
                  changePose("luisteren");
                  setCurrentMood("rustig");
                  setCurrentStatusText("Luistert mee...");
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
                className="h-12 rounded-full bg-sun px-6 text-base font-extrabold text-ink"
              >
                Start gesprek
              </button>
              <button type="button" onClick={openLocations} className="sportcity-nav-button">
                <MapPin className="size-4" />
                Vraag het een ander
              </button>
              <button
                type="button"
                onClick={() => void toggleMic()}
                aria-label="Inspreken"
                className="grid size-12 place-items-center rounded-full bg-ink text-cream"
              >
                <Mic className="size-5" />
              </button>
            </div>
          </div>
        )}

        {activeView === "chat" && (
          <section
            className={open ? "arjan-sheet is-open" : "arjan-sheet"}
            aria-hidden={!open}
            inert={hydrated && !open ? true : undefined}
            aria-label="Gesprek met Arjan"
          >
            <div className="flex items-center justify-between px-4 pt-3 pb-2">
              <p className="text-sm font-bold text-ink">Gesprek</p>
              <button
                type="button"
                onClick={() => {
                  stopMic(true);
                  setOpen(false);
                }}
                aria-label="Gesprek inklappen"
                className="grid size-11 place-items-center rounded-full text-ink"
              >
                <X className="size-5" />
              </button>
            </div>
            <div
              ref={listRef}
              className="flex-1 space-y-3 overflow-y-auto px-4 pb-2"
              aria-live="polite"
            >
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={message.role === "user" ? "flex justify-end" : "flex justify-start"}
                >
                  <div
                    className={
                      message.role === "user"
                        ? "max-w-[85%] rounded-2xl bg-navy px-3 py-2 text-sm text-cream"
                        : `max-w-[85%] rounded-2xl border border-line/70 bg-cream px-3 py-2 text-sm text-ink ${
                            message.boundary ? "boundary-bubble" : ""
                          }`
                    }
                  >
                    <p>{message.text}</p>
                    {message.role === "assistant" && (
                      <button
                        type="button"
                        onClick={() =>
                          void speakDutch(
                            message.text,
                            message.mood ??
                              moodForPose(message.pose ?? "uitleg", message.boundary).mood,
                          )
                        }
                        className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-muted"
                        aria-label="Luister opnieuw"
                      >
                        <Volume2 className="size-3.5" />
                        Luister opnieuw
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {pending && <p className="text-sm font-semibold text-muted">Arjan denkt mee…</p>}
            </div>
            <form
              className="flex items-end gap-2 border-t border-line px-3 py-3"
              onSubmit={(event) => {
                event.preventDefault();
                void send(draft);
              }}
            >
              <label className="sr-only" htmlFor={inputId}>
                Bericht aan Arjan
              </label>
              <textarea
                id={inputId}
                ref={inputRef}
                rows={1}
                value={draft}
                disabled={pending}
                placeholder={
                  listening
                    ? "Arjan luistert…"
                    : hearing
                      ? "Arjan schrijft mee…"
                      : "Typ of spreek je vraag…"
                }
                onChange={(event) => {
                  draftEditedRef.current = true;
                  setDraft(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void send(draft);
                  }
                }}
                className="max-h-24 min-h-11 flex-1 resize-none rounded-2xl border border-line bg-cream px-3 py-2 text-base text-ink outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  if (listening) stopMic(false);
                  else void toggleMic();
                }}
                disabled={pending || hearing}
                aria-pressed={listening}
                aria-label={listening ? "Stop met luisteren" : "Inspreken"}
                title={listening ? "Stop met luisteren" : "Inspreken"}
                className={`grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-40 ${
                  listening
                    ? "animate-pulse bg-ember text-white"
                    : "border border-line bg-cream text-ink"
                }`}
              >
                {listening ? (
                  <Square className="size-4" fill="currentColor" />
                ) : (
                  <Mic className="size-5" />
                )}
              </button>
              <button
                type="submit"
                disabled={pending || !draft.trim()}
                aria-label="Verstuur"
                className="grid size-11 shrink-0 place-items-center rounded-full bg-sun text-ink disabled:opacity-40"
              >
                <Send className="size-5" />
              </button>
            </form>
            {micNote && (
              <p className="px-4 text-xs font-semibold text-ink" aria-live="polite">
                {micNote}
              </p>
            )}
            <p className="px-4 pb-3 text-xs text-muted">
              Het gesprek blijft in deze tab. Bij pijn: huisarts of fysio. Geen dieetadvies.
            </p>
          </section>
        )}
      </aside>

      <AccountDialog
        open={accountOpen}
        user={authEnabled && user && !user.isDevFallback ? user : null}
        initialMode={accountMode}
        onClose={() => setAccountOpen(false)}
        onGuest={continueAsGuest}
        onProfileSaved={handleProfileSaved}
        onDeleted={handleAccountDeleted}
      />
    </div>
  );
}
