import React from "react";

function GoogleLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

const ERROR_MESSAGES = {
  not_configured: "Google OAuth credentials are not set in .env yet. Follow the setup box below to connect your Google Cloud OAuth app.",
  invalid_state: "Security check failed (state mismatch). Please try signing in with Google again.",
  token_exchange_failed: "Google rejected the sign-in token exchange. Verify GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and redirect URI.",
  userinfo_failed: "Could not read your Google profile information. Please try again.",
  oauth_network_error: "Network error while contacting Google OAuth. Check your internet connection.",
  access_denied: "Google sign-in was cancelled.",
};

export default function LoginPage({ authConfig, authError, onGuestContinue }) {
  const configured = Boolean(authConfig?.googleConfigured);
  const redirectUri = authConfig?.redirectUri || "http://localhost:3000/auth/google/callback";
  const friendlyError = authError ? (ERROR_MESSAGES[authError] || `Sign-in failed: ${authError}`) : "";

  const handleGoogleLogin = () => {
    window.location.href = "/auth/google";
  };

  return (
    <div className="login-shell">
      <div className="login-grid-bg" />

      <div className="login-card">
        <div className="login-brand">
          <div className="login-logo-mark">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <circle cx="12" cy="11" r="3" />
            </svg>
          </div>
          <div>
            <h1 className="login-title">
              Civic<span>Eye</span> Maps
            </h1>
            <p className="login-tagline">Report It. Track It. Resolve It.</p>
          </div>
        </div>

        <div className="login-copy">
          <h2>Sign in to start navigating</h2>
          <p>
            Access live GPS navigation, alternate road routes, along-route petrol bunks &amp; hospitals, saved favorites, and traffic overlays.
          </p>
        </div>

        {friendlyError && (
          <div className="login-alert error">{friendlyError}</div>
        )}

        <button
          type="button"
          className="google-btn"
          onClick={handleGoogleLogin}
          disabled={!configured}
          title={configured ? "Sign in securely with Google OAuth 2.0" : "Add Google OAuth credentials in .env first"}
        >
          <GoogleLogo />
          <span>Continue with Google</span>
        </button>

        {!configured && (
          <div className="login-setup">
            <div className="login-setup-title">Google OAuth Setup Required</div>
            <p>
              To enable live Google Sign-In, create an OAuth 2.0 Client ID in{" "}
              <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">
                Google Cloud Console
              </a>
              , add this Authorized Redirect URI:
            </p>
            <code className="login-code">{redirectUri}</code>
            <p>Then paste into your local <code>.env</code> and restart the server:</p>
            <pre className="login-pre">{`GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_REDIRECT_URI=${redirectUri}
SESSION_SECRET=a-long-random-secret`}</pre>
          </div>
        )}

        <div className="login-divider">
          <span>or</span>
        </div>

        <button type="button" className="guest-btn" onClick={onGuestContinue}>
          Continue as Guest (Explore Map)
        </button>

        <div className="login-features">
          <span>✓ Live GPS &amp; Voice</span>
          <span>✓ Multi-Route Picker</span>
          <span>✓ Along-Route Bunks</span>
        </div>
      </div>
    </div>
  );
}
