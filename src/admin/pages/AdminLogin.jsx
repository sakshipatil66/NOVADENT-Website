import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  HeartPulse,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { useAdminAuth } from "../context/AdminAuthContext";

export default function AdminLogin() {
  const { admin, checkingAuth, login, addToast } = useAdminAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const redirectTo = location.state?.from || "/admin";

  useEffect(() => {
    document.title = "Admin Login | NOVADENT Dental Care";
  }, []);

  useEffect(() => {
    if (!checkingAuth && admin) {
      navigate(redirectTo, { replace: true });
    }
  }, [admin, checkingAuth, navigate, redirectTo]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Please enter a valid administrator email address.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      await login(trimmedEmail, password);
      addToast("Welcome back to NOVADENT Admin.", "success");
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err.message || "Unable to verify your credentials.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="ndLoginPage">
      <div className="ndLoginSplit">
        <section className="ndLoginAside" aria-label="NOVADENT Clinic Portal">
          <div className="ndLoginBrand">
            <div className="ndBrandMark ndBrandMark--lg">
              <HeartPulse size={24} />
            </div>
            <div>
              <strong>NOVADENT</strong>
              <span>DENTAL CARE ADMINISTRATION</span>
            </div>
          </div>

          <div className="ndLoginHeadline">
            <span className="ndLoginEyebrow">CLINIC OPERATIONS PORTAL</span>
            <h1>
              Thoughtful clinic management for every patient visit.
            </h1>
            <p>
              Manage patient appointments, clinical schedules, dental team
              profiles, treatment catalogs, inquiries, and verified clinic
              reports in one secure workspace.
            </p>
          </div>

          <div className="ndLoginAssurances">
            <div>
              <ShieldCheck size={18} />
              <span>Protected administrator session &amp; encrypted password storage</span>
            </div>
            <div>
              <Lock size={18} />
              <span>Server-verified authorization across all clinic records</span>
            </div>
          </div>
        </section>

        <section className="ndLoginFormWrap">
          <div className="ndLoginCard">
            <Link to="/" className="ndBackToSite">
              <ArrowLeft size={15} />
              Return to NOVADENT website
            </Link>

            <div className="ndLoginCardHeader">
              <h2>Administrator Sign In</h2>
              <p>Enter your authorized NOVADENT clinic credentials.</p>
            </div>

            {error && (
              <div className="ndAlert ndAlert--error" role="alert">
                <AlertCircle size={17} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <form className="ndLoginForm" onSubmit={handleSubmit} noValidate>
              <div className="ndField">
                <label htmlFor="admin-login-email">Email Address</label>
                <div className="ndInputIconWrap">
                  <Mail size={16} aria-hidden="true" />
                  <input
                    id="admin-login-email"
                    type="email"
                    autoComplete="username"
                    placeholder="administrator@novadentcare.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>
              </div>

              <div className="ndField">
                <label htmlFor="admin-login-password">Password</label>
                <div className="ndInputIconWrap">
                  <Lock size={16} aria-hidden="true" />
                  <input
                    id="admin-login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={submitting}
                    required
                  />
                  <button
                    type="button"
                    className="ndPasswordToggle"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    tabIndex={0}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="ndBtn ndBtn--primary ndBtn--full ndLoginSubmit"
                disabled={submitting || checkingAuth}
              >
                {submitting ? "Signing in..." : "Sign In to Admin Panel"}
              </button>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
