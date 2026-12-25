import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom";
import "./InstallApp.css";
import { askToInstall, useInstallWay } from "../../utils/installApp";

// The steps, for browsers that do not let a button install the admin
const STEPS = {
  ios: [
    <>Tap the <strong>Share</strong> button <ShareIcon /> (on newer iPhones, tap <strong>•••</strong> first)</>,
    <>Scroll down and tap <strong>Add to Home Screen</strong></>,
    <>Tap <strong>Add</strong></>,
    <>Open <strong>Aura Admin</strong> from your home screen, sign in and tap <strong>Enable Notifications</strong></>
  ],
  "ios-other-app": [
    <>Tap the <strong>•••</strong> menu or the compass icon and choose <strong>Open in Safari</strong></>,
    <>In Safari, tap the <strong>Share</strong> button <ShareIcon /></>,
    <>Tap <strong>Add to Home Screen</strong>, then <strong>Add</strong></>,
    <>Open <strong>Aura Admin</strong> from your home screen, sign in and tap <strong>Enable Notifications</strong></>
  ],
  android: [
    <>Tap the browser's menu <strong>⋮</strong></>,
    <>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong></>,
    <>Tap <strong>Install</strong></>
  ],
  "android-other-app": [
    <>Tap the <strong>⋮</strong> menu at the top and choose <strong>Open in Chrome</strong></>,
    <>In Chrome, tap <strong>Install</strong> on this page</>
  ]
};

function ShareIcon() {
  return (
    <svg className="install-share-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M12 15V3M8 7l4-4 4 4" />
      <path d="M7 11H5v10h14V11h-2" />
    </svg>
  );
}

const HIDE_KEY = "aura_admin_install_hidden_until";
const HIDE_DAYS = 30;

const isHidden = () => {
  try {
    return Number(localStorage.getItem(HIDE_KEY)) > Date.now();
  } catch (e) {
    return false;
  }
};

// variant "bar": the strip on the sign-in page and above every page on phones. "button": the button in Settings.
const InstallApp = ({ variant }) => {
  const way = useInstallWay();
  const [hidden, setHidden] = useState(isHidden);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    if (!showSteps) return;
    const onKey = (e) => e.key === "Escape" && setShowSteps(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showSteps]);

  if (!way) return null;
  // Android without the browser's install event: often it is installed already, so only Settings offers it
  if (variant === "bar" && (hidden || way === "android")) return null;

  const handleInstall = () => (way === "prompt" ? askToInstall() : setShowSteps(true));

  const handleHide = () => {
    setHidden(true);
    try {
      localStorage.setItem(HIDE_KEY, String(Date.now() + HIDE_DAYS * 24 * 60 * 60 * 1000));
    } catch (e) {}
  };

  return (
    <>
      {variant === "bar" ? (
        <div className="install-bar">
          <img src="/icon-192.png" alt="" className="install-bar-icon" />
          <div className="install-bar-text">
            <strong>Get the Aura Admin app</strong>
            <span>Orders and alerts on your phone</span>
          </div>
          <button type="button" className="install-bar-btn" onClick={handleInstall}>Install</button>
          <button type="button" className="install-bar-close" onClick={handleHide} aria-label="Hide">✕</button>
        </div>
      ) : (
        <button type="button" className="install-settings-btn" onClick={handleInstall}>📱 Install the Aura Admin app</button>
      )}

      {showSteps &&
        way !== "prompt" &&
        ReactDOM.createPortal(
          <div className="install-steps-backdrop" onClick={() => setShowSteps(false)}>
            <div className="install-steps-card" role="dialog" aria-modal="true" aria-label="Install the Aura Admin app" onClick={(e) => e.stopPropagation()}>
              <img src="/icon-192.png" alt="" className="install-steps-icon" />
              <h2>Install the Aura Admin app</h2>
              <ol>
                {STEPS[way].map((step, idx) => (
                  <li key={idx}><span>{step}</span></li>
                ))}
              </ol>
              <button type="button" className="install-steps-ok" onClick={() => setShowSteps(false)}>Got it</button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export default InstallApp;
