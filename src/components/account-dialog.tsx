import { useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { authClient, authEnabled, clearBearerToken, signOut } from "@/lib/auth/client";
import type { AppUser } from "@/lib/auth/use-current-user";
import {
  deleteMyForumAccount,
  getMyForumProfile,
  saveMyForumProfile,
  type ForumLocation,
} from "@/lib/forum.functions";
import { SPORTCITY_LOCATIONS } from "@/lib/sportcity-locations";

type AccountProfile = {
  username: string;
  email: string;
  homeLocation: ForumLocation | null;
  consentGiven: boolean;
};

type AccountMode = "signup" | "login" | "profile" | "account" | "guest";

function messageFrom(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "Dat lukte niet. Probeer het nog een keer.";
}

export function AccountDialog({
  open,
  user,
  initialMode,
  onClose,
  onGuest,
  onProfileSaved,
  onDeleted,
}: {
  open: boolean;
  user: AppUser | null;
  initialMode: "signup" | "login" | null;
  onClose: () => void;
  onGuest: () => void;
  onProfileSaved: (profile: AccountProfile) => void;
  onDeleted: () => void;
}) {
  const readProfile = useServerFn(getMyForumProfile);
  const saveProfile = useServerFn(saveMyForumProfile);
  const deleteAccount = useServerFn(deleteMyForumAccount);
  const [mode, setMode] = useState<AccountMode>("signup");
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [homeLocation, setHomeLocation] = useState<ForumLocation | "">("");
  const [consentGiven, setConsentGiven] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    setPassword("");
    setConfirmDelete(false);
    if (!authEnabled) {
      setMode("guest");
      return;
    }
    if (!user || user.isDevFallback) {
      setProfile(null);
      setMode(initialMode ?? "signup");
      return;
    }
    let active = true;
    setLoadingProfile(true);
    setMode("profile");
    setUsername(user.displayName ?? "");
    setEmail(user.primaryEmail ?? "");
    void readProfile()
      .then((result) => {
        if (!active) return;
        if (result) {
          setProfile(result);
          setUsername(result.username);
          setEmail(result.email);
          setHomeLocation(result.homeLocation ?? "");
          setConsentGiven(result.consentGiven);
          setMode("account");
        } else {
          setProfile(null);
          setConsentGiven(false);
          setMode("profile");
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setMode("profile");
          setError(messageFrom(reason));
        }
      })
      .finally(() => {
        if (active) setLoadingProfile(false);
      });
    return () => {
      active = false;
    };
  }, [initialMode, open, readProfile, user]);

  if (!open) return null;

  async function persistProfile(): Promise<AccountProfile> {
    const saved = await saveProfile({
      data: {
        username: username.trim(),
        homeLocation: homeLocation || null,
        consentGiven: true,
      },
    });
    setProfile(saved);
    onProfileSaved(saved);
    return saved;
  }

  async function submitSignup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!consentGiven) {
      setError("Geef eerst toestemming om je account en forumberichten op te slaan.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const result = await authClient.signUp.email({
        name: username.trim(),
        email: email.trim(),
        password,
      });
      if (result.error) throw new Error(result.error.message ?? "Account aanmaken lukte niet.");
      await authClient.getSession();
      await persistProfile();
      onClose();
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSubmitting(false);
    }
  }

  async function submitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const result = await authClient.signIn.email({
        email: email.trim(),
        password,
      });
      if (result.error) throw new Error(result.error.message ?? "Inloggen lukte niet.");
      await authClient.getSession();
      const existing = await readProfile();
      if (existing) {
        setProfile(existing);
        onProfileSaved(existing);
        onClose();
      } else {
        setUsername(result.data?.user.name ?? "");
        setConsentGiven(false);
        setMode("profile");
      }
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSubmitting(false);
    }
  }

  async function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!consentGiven) {
      setError("Geef eerst toestemming om je account en forumberichten op te slaan.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await persistProfile();
      onClose();
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSubmitting(false);
    }
  }

  async function removeAccount() {
    setSubmitting(true);
    setError("");
    try {
      await deleteAccount();
      clearBearerToken();
      try {
        await authClient.getSession();
      } catch {
        // The account and its session were already removed server-side.
      }
      onDeleted();
      onClose();
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignOut() {
    setSubmitting(true);
    setError("");
    try {
      await signOut("/");
    } catch (reason) {
      setError(messageFrom(reason));
      setSubmitting(false);
    }
  }

  const consent = (
    <label className="account-consent">
      <input
        type="checkbox"
        checked={consentGiven}
        onChange={(event) => setConsentGiven(event.target.checked)}
        required
      />
      <span>
        Alleen met jouw toestemming slaan we je account en berichten op in de database. Je kunt je
        gegevens op elk moment weer verwijderen.
      </span>
    </label>
  );

  return (
    <div
      className="account-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && mode !== "account") onGuest();
      }}
    >
      <section
        className="account-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-dialog-title"
      >
        <button
          type="button"
          className="account-close"
          aria-label="Sluiten"
          onClick={mode === "account" ? onClose : onGuest}
        >
          ×
        </button>
        <p className="account-eyebrow">SPORTCITY · SAMEN BEGINNEN</p>
        <h2 id="account-dialog-title">
          {mode === "account"
            ? "Jouw account"
            : mode === "profile"
              ? "Rond je profiel af"
              : mode === "login"
                ? "Welkom terug"
                : mode === "guest"
                  ? "Welkom bij Arjan"
                  : "Begin samen"}
        </h2>
        <p className="account-intro">
          {mode === "account"
            ? "Beheer je gegevens en je privacy."
            : mode === "profile"
              ? "Geef toestemming voordat je posts en reacties kunt plaatsen."
              : mode === "login"
                ? "Log in om mee te praten met sporters bij jouw club."
                : mode === "guest"
                  ? "Je kunt Arjan chatten en het locatieforum lezen. Voor meedoen heb je een account nodig."
                  : "Maak een account aan om vragen te stellen en andere sporters te ontmoeten."}
        </p>

        {mode === "guest" && (
          <div className="account-disabled-note">
            Accountaanmelding is hier niet ingeschakeld. Je kunt wel verder als gast en alles lezen.
          </div>
        )}

        {(mode === "signup" || mode === "login" || mode === "profile") && (
          <form
            className="account-form"
            onSubmit={(event) => {
              if (mode === "signup") void submitSignup(event);
              else if (mode === "login") void submitLogin(event);
              else void submitProfile(event);
            }}
          >
            {mode !== "login" && (
              <label>
                Gebruikersnaam
                <input
                  autoComplete="nickname"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  minLength={2}
                  maxLength={40}
                  required
                  placeholder="Hoe mogen we je noemen?"
                />
              </label>
            )}
            {mode !== "profile" && (
              <label>
                E-mailadres
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  placeholder="jij@voorbeeld.nl"
                />
              </label>
            )}
            {mode !== "profile" && (
              <label>
                Wachtwoord
                <input
                  type="password"
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={8}
                  required
                  placeholder={mode === "login" ? "Je wachtwoord" : "Minimaal 8 tekens"}
                />
              </label>
            )}
            {mode !== "login" && (
              <label>
                Jouw SportCity-locatie <span className="account-optional">(optioneel)</span>
                <select
                  value={homeLocation}
                  onChange={(event) => setHomeLocation(event.target.value as ForumLocation | "")}
                >
                  <option value="">Nog geen vaste locatie</option>
                  {SPORTCITY_LOCATIONS.map((location) => (
                    <option key={location.slug} value={location.slug}>
                      {location.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {mode !== "login" && consent}
            {error && (
              <p className="account-error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="sportcity-button account-submit" disabled={submitting}>
              {submitting
                ? "Een moment…"
                : mode === "login"
                  ? "Inloggen"
                  : mode === "profile"
                    ? "Toestemming opslaan"
                    : "Account aanmaken"}
            </button>
          </form>
        )}

        {mode === "account" && (
          <div className="account-profile">
            {loadingProfile ? (
              <p>Je gegevens laden…</p>
            ) : profile ? (
              <>
                <div className="account-profile-row">
                  <span>Gebruikersnaam</span>
                  <strong>{profile.username}</strong>
                </div>
                <div className="account-profile-row">
                  <span>E-mailadres</span>
                  <strong>{profile.email}</strong>
                </div>
                <div className="account-profile-row">
                  <span>Thuislocatie</span>
                  <strong>
                    {SPORTCITY_LOCATIONS.find((item) => item.slug === profile.homeLocation)?.name ??
                      "Nog niet ingesteld"}
                  </strong>
                </div>
                <p className="account-consent-summary">
                  Je hebt toestemming gegeven voor het opslaan van je account en berichten.
                </p>
                {error && (
                  <p className="account-error" role="alert">
                    {error}
                  </p>
                )}
                {confirmDelete ? (
                  <div className="account-delete-confirm">
                    <p>We verwijderen je account, posts, likes en reacties definitief.</p>
                    <div className="account-delete-actions">
                      <button
                        type="button"
                        className="forum-secondary-button"
                        onClick={() => setConfirmDelete(false)}
                      >
                        Annuleren
                      </button>
                      <button
                        type="button"
                        className="account-delete-button"
                        onClick={() => void removeAccount()}
                        disabled={submitting}
                      >
                        {submitting ? "Verwijderen…" : "Definitief verwijderen"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="account-profile-actions">
                    <button
                      type="button"
                      className="forum-secondary-button"
                      onClick={() => void handleSignOut()}
                      disabled={submitting}
                    >
                      Uitloggen
                    </button>
                    <button
                      type="button"
                      className="account-delete-button"
                      onClick={() => setConfirmDelete(true)}
                      disabled={submitting}
                    >
                      Account verwijderen
                    </button>
                  </div>
                )}
              </>
            ) : (
              <p>Je profiel kon niet worden geladen.</p>
            )}
          </div>
        )}

        {mode === "guest" && error && (
          <p className="account-error" role="alert">
            {error}
          </p>
        )}

        {(mode === "signup" || mode === "login") && authEnabled && (
          <div className="account-switch">
            {mode === "signup" ? (
              <span>Heb je al een account?</span>
            ) : (
              <span>Nog geen account?</span>
            )}
            <button
              type="button"
              onClick={() => {
                setError("");
                setMode(mode === "signup" ? "login" : "signup");
              }}
            >
              {mode === "signup" ? "Inloggen" : "Account aanmaken"}
            </button>
          </div>
        )}

        {mode !== "account" && (
          <button type="button" className="account-guest-button" onClick={onGuest}>
            Doorgaan zonder account
          </button>
        )}
        {mode === "profile" && loadingProfile && (
          <p className="account-loading" role="status">
            Je accountgegevens laden…
          </p>
        )}
      </section>
    </div>
  );
}
