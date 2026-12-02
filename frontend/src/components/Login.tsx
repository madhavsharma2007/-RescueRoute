import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
  type User,
} from "firebase/auth";
import {
  ArrowLeft,
  Building2,
  Clock3,
  Eye,
  EyeOff,
  Globe2,
  Mail,
  MapPin,
  Phone,
  Route,
  ShieldCheck,
  Store,
  Truck,
  Users,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { FirebaseError } from "firebase/app";
import { auth, firebaseConfigured } from "../lib/firebase";
import "../login.css";

type LoginProps = {
  onAuth: (user: User) => void;
};

type AuthMode = "login" | "signup";
type AccountRole = "ngo" | "donor" | "volunteer";
const copyrightYear = new Date().getFullYear();

const businessTypes = [
  "Restaurant",
  "Marriage Venue",
  "Hotel",
  "Bakery",
  "Grocery Store",
  "Canteen",
  "Event",
] as const;

const roles: Array<{
  id: AccountRole;
  title: string;
  description: string;
  Icon: LucideIcon;
}> = [
  {
    id: "ngo",
    title: "NGO Partner",
    description: "Find and coordinate food pickups",
    Icon: Building2,
  },
  {
    id: "donor",
    title: "Food Donor",
    description: "Share surplus food with your community",
    Icon: Store,
  },
  {
    id: "volunteer",
    title: "Delivery Volunteer",
    description: "Rescue food and deliver it safely",
    Icon: Truck,
  },
];

const authErrorMessages: Record<string, string> = {
  "auth/api-key-not-valid":
    "Firebase rejected the API key. Copy the Web API key from Firebase Console > Project settings > General > Your apps into VITE_FIREBASE_API_KEY in frontend/.env, then restart npm run dev.",
  "auth/email-already-in-use": "An account with this email already exists.",
  "auth/invalid-credential": "The email or password is incorrect.",
  "auth/invalid-email": "Enter a valid email address.",
  "auth/network-request-failed": "Network error. Check your connection and try again.",
  "auth/operation-not-allowed":
    "This sign-in method is not enabled for this Firebase project. Enable it in Firebase Authentication settings.",
  "auth/popup-blocked":
    "Your browser blocked the Google sign-in popup. Allow popups for this site and try again.",
  "auth/popup-closed-by-user": "Google sign-in was cancelled before it finished.",
  "auth/too-many-requests": "Too many attempts. Please wait a moment and try again.",
  "auth/weak-password": "Choose a stronger password with at least 6 characters.",
  "auth/user-disabled": "This account has been disabled. Contact your administrator.",
  "auth/user-not-found": "The email or password is incorrect.",
  "auth/wrong-password": "The email or password is incorrect.",
};

function getErrorMessage(error: unknown): string {
  if (error instanceof FirebaseError) {
    if (error.code === "auth/unauthorized-domain") {
      return `This domain (${window.location.hostname}) is not authorized for Firebase Authentication. Add it in Firebase Console > Authentication > Settings > Authorized domains.`;
    }
    return authErrorMessages[error.code] ?? error.message;
  }
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

async function resetPassword(email: string): Promise<void> {
  if (!auth) throw new Error("Firebase is not configured. Check your .env file.");
  await sendPasswordResetEmail(auth, email);
}

export default function Login({ onAuth }: LoginProps) {
  const [mode, setMode] = useState<AuthMode>("login");
  const [role, setRole] = useState<AccountRole>("ngo");
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [resetEmail, setResetEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [businessType, setBusinessType] =
    useState<(typeof businessTypes)[number]>("Restaurant");
  const [vehicle, setVehicle] = useState("Bike");
  const [capacity, setCapacity] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  function clearMessages() {
    setErrorMessage("");
    setSuccessMessage("");
  }

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setIsResettingPassword(false);
    clearMessages();
  }

  function openPasswordReset() {
    setResetEmail(email);
    setIsResettingPassword(true);
    clearMessages();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearMessages();

    if (!auth || !firebaseConfigured) {
      setErrorMessage("Firebase is not configured. Check your .env file and restart the app.");
      return;
    }

    if (mode === "signup" && password !== confirmPassword) {
      setErrorMessage("Your passwords do not match.");
      return;
    }

    if (mode === "signup" && password.length < 6) {
      setErrorMessage("Choose a password with at least 6 characters.");
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === "login") {
        const credential = await signInWithEmailAndPassword(
          auth,
          email.trim(),
          password,
        );
        onAuth(credential.user);
        return;
      }

      const credential = await createUserWithEmailAndPassword(
        auth,
        email.trim(),
        password,
      );
      await updateProfile(credential.user, { displayName: fullName.trim() });
      onAuth(credential.user);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    clearMessages();
    if (!auth || !firebaseConfigured) {
      setErrorMessage("Firebase is not configured. Check your .env file and restart the app.");
      return;
    }

    setIsSubmitting(true);
    setIsGoogleSubmitting(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      const credential = await signInWithPopup(auth, provider);
      onAuth(credential.user);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsGoogleSubmitting(false);
      setIsSubmitting(false);
    }
  }

  async function handlePasswordReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearMessages();
    if (!resetEmail.trim()) {
      setErrorMessage("Enter your email address to receive a reset link.");
      return;
    }

    setIsSubmitting(true);
    try {
      await resetPassword(resetEmail.trim());
      setSuccessMessage("Reset link sent to your email.");
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="rr-login">
      <section className="rr-login__story" aria-label="About RescueRoute">
        <div className="rr-login__story-inner">
          <a className="rr-login__brand" href="/" aria-label="RescueRoute home">
            <span className="rr-login__brand-mark">
              <Route aria-hidden="true" size={25} strokeWidth={2.2} />
            </span>
            <span>RescueRoute</span>
          </a>

          <div className="rr-login__story-copy">
            <p className="rr-login__eyebrow">Good food should find its way.</p>
            <h1>Good food, better routes, stronger communities.</h1>
            <p className="rr-login__intro">
              Connect surplus food with the people who need it, one thoughtful
              delivery at a time.
            </p>

            <ul className="rr-login__features">
              <li>
                <span className="rr-login__feature-icon">
                  <MapPin aria-hidden="true" size={18} />
                </span>
                <span>
                  <strong>Find food nearby</strong>
                  <small>Discover fresh, available donations around you.</small>
                </span>
              </li>
              <li>
                <span className="rr-login__feature-icon">
                  <Clock3 aria-hidden="true" size={18} />
                </span>
                <span>
                  <strong>Move it in time</strong>
                  <small>Coordinate pickups before good food goes to waste.</small>
                </span>
              </li>
              <li>
                <span className="rr-login__feature-icon">
                  <Users aria-hidden="true" size={18} />
                </span>
                <span>
                  <strong>Make every meal count</strong>
                  <small>Bring donors, volunteers, and NGOs together.</small>
                </span>
              </li>
            </ul>
          </div>

          <div className="rr-login__story-footer">
            <ShieldCheck aria-hidden="true" size={16} />
            <span>Local action. Lasting impact.</span>
          </div>
        </div>
        <span className="rr-login__decoration rr-login__decoration--one" />
        <span className="rr-login__decoration rr-login__decoration--two" />
      </section>

      <section className="rr-login__form-side" aria-label="Account access">
        <div className="rr-login__card">
          {isResettingPassword ? (
            <>
              <button
                className="rr-login__back"
                type="button"
                onClick={() => {
                  setIsResettingPassword(false);
                  clearMessages();
                }}
              >
                <ArrowLeft aria-hidden="true" size={17} />
                Back to login
              </button>
              <div className="rr-login__heading">
                <span className="rr-login__heading-icon">
                  <Mail aria-hidden="true" size={21} />
                </span>
                <p className="rr-login__eyebrow rr-login__eyebrow--light">
                  Password recovery
                </p>
                <h2>Reset your password</h2>
                <p>Enter the email linked to your account and we’ll send a reset link.</p>
              </div>

              <form className="rr-login__form" onSubmit={handlePasswordReset}>
                <div className="rr-login__field">
                  <label htmlFor="reset-email">Email address</label>
                  <div className="rr-login__input-wrap">
                    <Mail aria-hidden="true" size={18} />
                    <input
                      autoComplete="email"
                      id="reset-email"
                      name="email"
                      onChange={(event) => setResetEmail(event.target.value)}
                      placeholder="you@example.com"
                      required
                      type="email"
                      value={resetEmail}
                    />
                  </div>
                </div>

                {errorMessage && (
                  <p className="rr-login__message rr-login__message--error" role="alert">
                    {errorMessage}
                  </p>
                )}
                {successMessage && (
                  <p className="rr-login__message rr-login__message--success" role="status">
                    {successMessage}
                  </p>
                )}

                <button
                  className="rr-login__submit"
                  disabled={isSubmitting}
                  type="submit"
                >
                  {isSubmitting ? "Please wait..." : "Send reset link"}
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="rr-login__heading">
                <span className="rr-login__heading-icon">
                  <Route aria-hidden="true" size={21} />
                </span>
                <p className="rr-login__eyebrow rr-login__eyebrow--light">
                  Welcome to RescueRoute
                </p>
                <h2>{mode === "login" ? "Welcome back" : "Join the community"}</h2>
                <p>
                  {mode === "login"
                    ? "Sign in to continue your food rescue journey."
                    : "Create an account to start making a difference."}
                </p>
              </div>

              <div className="rr-login__tabs" role="tablist" aria-label="Account access">
                <button
                  aria-selected={mode === "login"}
                  className={mode === "login" ? "is-active" : ""}
                  onClick={() => switchMode("login")}
                  role="tab"
                  type="button"
                >
                  Login
                </button>
                <button
                  aria-selected={mode === "signup"}
                  className={mode === "signup" ? "is-active" : ""}
                  onClick={() => switchMode("signup")}
                  role="tab"
                  type="button"
                >
                  Sign Up
                </button>
              </div>

              <form className="rr-login__form" onSubmit={handleSubmit}>
                {mode === "signup" && (
                  <>
                    <fieldset className="rr-login__role-fieldset">
                      <legend>I’m joining as a</legend>
                      <div className="rr-login__roles">
                        {roles.map(({ id, title, description, Icon }) => (
                          <button
                            aria-pressed={role === id}
                            className={`rr-login__role-card${role === id ? " is-selected" : ""}`}
                            key={id}
                            onClick={() => setRole(id)}
                            type="button"
                          >
                            <Icon aria-hidden="true" size={20} />
                            <strong>{title}</strong>
                            <span>{description}</span>
                          </button>
                        ))}
                      </div>
                    </fieldset>

                    <div className="rr-login__field-grid">
                      <div className="rr-login__field">
                        <label htmlFor="signup-name">Full name</label>
                        <div className="rr-login__input-wrap">
                          <UserRound aria-hidden="true" size={18} />
                          <input
                            autoComplete="name"
                            id="signup-name"
                            onChange={(event) => setFullName(event.target.value)}
                            placeholder="Your full name"
                            required
                            value={fullName}
                          />
                        </div>
                      </div>
                      <div className="rr-login__field">
                        <label htmlFor="signup-phone">Phone</label>
                        <div className="rr-login__input-wrap">
                          <Phone aria-hidden="true" size={18} />
                          <input
                            autoComplete="tel"
                            id="signup-phone"
                            onChange={(event) => setPhone(event.target.value)}
                            placeholder="+91 98765 43210"
                            required
                            type="tel"
                            value={phone}
                          />
                        </div>
                      </div>
                    </div>

                    {role === "ngo" && (
                      <div className="rr-login__field">
                        <label htmlFor="organization-name">Organization name</label>
                        <div className="rr-login__input-wrap">
                          <Building2 aria-hidden="true" size={18} />
                          <input
                            autoComplete="organization"
                            id="organization-name"
                            onChange={(event) => setOrganizationName(event.target.value)}
                            placeholder="Your NGO or community group"
                            required
                            value={organizationName}
                          />
                        </div>
                      </div>
                    )}

                    {role === "donor" && (
                      <div className="rr-login__field-grid">
                        <div className="rr-login__field">
                          <label htmlFor="business-name">Business name</label>
                          <div className="rr-login__input-wrap">
                            <Store aria-hidden="true" size={18} />
                            <input
                              autoComplete="organization"
                              id="business-name"
                              onChange={(event) => setBusinessName(event.target.value)}
                              placeholder="Your business"
                              required
                              value={businessName}
                            />
                          </div>
                        </div>
                        <div className="rr-login__field">
                          <label htmlFor="business-type">Business type</label>
                          <select
                            id="business-type"
                            onChange={(event) =>
                              setBusinessType(
                                event.target.value as (typeof businessTypes)[number],
                              )
                            }
                            value={businessType}
                          >
                            {businessTypes.map((type) => (
                              <option key={type} value={type}>
                                {type}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}

                    {role === "volunteer" && (
                      <div className="rr-login__field-grid">
                        <div className="rr-login__field">
                          <label htmlFor="volunteer-vehicle">Vehicle</label>
                          <select
                            id="volunteer-vehicle"
                            onChange={(event) => setVehicle(event.target.value)}
                            value={vehicle}
                          >
                            <option>Bike</option>
                            <option>Scooter</option>
                            <option>Van</option>
                          </select>
                        </div>
                        <div className="rr-login__field">
                          <label htmlFor="volunteer-capacity">Capacity (kg)</label>
                          <input
                            id="volunteer-capacity"
                            min="1"
                            onChange={(event) => setCapacity(event.target.value)}
                            placeholder="e.g. 20"
                            required
                            type="number"
                            value={capacity}
                          />
                        </div>
                      </div>
                    )}
                  </>
                )}

                {mode === "login" && (
                  <div className="rr-login__field">
                    <label htmlFor="login-email">Email address</label>
                    <div className="rr-login__input-wrap">
                      <Mail aria-hidden="true" size={18} />
                      <input
                        autoComplete="email"
                        id="login-email"
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="you@example.com"
                        required
                        type="email"
                        value={email}
                      />
                    </div>
                  </div>
                )}

                {mode === "signup" && (
                  <div className="rr-login__field">
                    <label htmlFor="signup-email">Email address</label>
                    <div className="rr-login__input-wrap">
                      <Mail aria-hidden="true" size={18} />
                      <input
                        autoComplete="email"
                        id="signup-email"
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="you@example.com"
                        required
                        type="email"
                        value={email}
                      />
                    </div>
                  </div>
                )}

                <div className="rr-login__field">
                  <label htmlFor={mode === "login" ? "login-password" : "signup-password"}>
                    Password
                  </label>
                  <div className="rr-login__input-wrap">
                    <ShieldCheck aria-hidden="true" size={18} />
                    <input
                      autoComplete={mode === "login" ? "current-password" : "new-password"}
                      id={mode === "login" ? "login-password" : "signup-password"}
                      minLength={6}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="At least 6 characters"
                      required
                      type={showPassword ? "text" : "password"}
                      value={password}
                    />
                    <button
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="rr-login__password-toggle"
                      onClick={() => setShowPassword((visible) => !visible)}
                      type="button"
                    >
                      {showPassword ? (
                        <EyeOff aria-hidden="true" size={18} />
                      ) : (
                        <Eye aria-hidden="true" size={18} />
                      )}
                    </button>
                  </div>
                </div>

                {mode === "signup" && (
                  <div className="rr-login__field">
                    <label htmlFor="signup-confirm-password">Confirm password</label>
                    <div className="rr-login__input-wrap">
                      <ShieldCheck aria-hidden="true" size={18} />
                      <input
                        autoComplete="new-password"
                        id="signup-confirm-password"
                        minLength={6}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                        placeholder="Enter your password again"
                        required
                        type={showConfirmPassword ? "text" : "password"}
                        value={confirmPassword}
                      />
                      <button
                        aria-label={
                          showConfirmPassword ? "Hide confirm password" : "Show confirm password"
                        }
                        className="rr-login__password-toggle"
                        onClick={() => setShowConfirmPassword((visible) => !visible)}
                        type="button"
                      >
                        {showConfirmPassword ? (
                          <EyeOff aria-hidden="true" size={18} />
                        ) : (
                          <Eye aria-hidden="true" size={18} />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {mode === "login" && (
                  <div className="rr-login__form-options">
                    <span>Secure sign in</span>
                    <button type="button" onClick={openPasswordReset}>
                      Forgot password?
                    </button>
                  </div>
                )}

                {!firebaseConfigured && (
                  <p className="rr-login__message rr-login__message--error" role="status">
                    Firebase is not configured. Add your project values to .env and restart the app.
                  </p>
                )}
                {errorMessage && (
                  <p className="rr-login__message rr-login__message--error" role="alert">
                    {errorMessage}
                  </p>
                )}
                {successMessage && (
                  <p className="rr-login__message rr-login__message--success" role="status">
                    {successMessage}
                  </p>
                )}

                <button
                  className="rr-login__submit"
                  disabled={isSubmitting || !firebaseConfigured}
                  type="submit"
                >
                  {isSubmitting
                    ? "Please wait..."
                    : mode === "login"
                      ? "Login"
                      : "Create account"}
                </button>

                {mode === "login" && (
                  <>
                    <div className="rr-login__divider" aria-hidden="true">
                      <span>or continue with</span>
                    </div>
                    <button
                      className="rr-login__google"
                      disabled={isSubmitting || !firebaseConfigured}
                      onClick={() => {
                        void handleGoogleSignIn();
                      }}
                      type="button"
                    >
                      <Globe2 aria-hidden="true" size={18} />
                      {isGoogleSubmitting ? "Please wait..." : "Continue with Google"}
                    </button>
                  </>
                )}

                <p className="rr-login__switch">
                  {mode === "login" ? "New to RescueRoute?" : "Already have an account?"}{" "}
                  <button
                    onClick={() => switchMode(mode === "login" ? "signup" : "login")}
                    type="button"
                  >
                    {mode === "login" ? "Create an account" : "Login"}
                  </button>
                </p>
              </form>

              <div className="rr-login__secure-note">
                <ShieldCheck aria-hidden="true" size={15} />
                Your account details are protected and secure.
              </div>
            </>
          )}
        </div>
        <p className="rr-login__copyright">
          © {copyrightYear} RescueRoute · Good food, where it’s needed.
        </p>
      </section>
    </main>
  );
}
