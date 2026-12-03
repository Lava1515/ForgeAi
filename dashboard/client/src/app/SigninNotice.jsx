// A channel signed in before 2026-11-26 has no read-only Analytics permission: say so, with the sign-in link
// (owner asked where to press). The "Dismiss" of a channel is remembered in localStorage `forgeai.signinNoticeOff`.
import React, { useState } from 'react';
import Banner from '../ui/Banner.jsx';
import * as api from '../services/api.js';

const STORE_KEY = 'forgeai.signinNoticeOff';
const NEEDED_SCOPES = ['https://www.googleapis.com/auth/yt-analytics.readonly', 'https://www.googleapis.com/auth/youtube.force-ssl'];

function readDismissed() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); } catch { return []; }
}

export default function SigninNotice({ channels }) {
  const [dismissed, setDismissed] = useState(readDismissed);
  const needAnalytics = channels.filter((c) => !dismissed.includes(c.id) && c.token?.scope && !c.token.expired_at
    && NEEDED_SCOPES.some((need) => !String(c.token.scope).split(' ').includes(need)));
  if (needAnalytics.length === 0) return null;

  const dismiss = () => {
    const off = [...new Set([...dismissed, ...needAnalytics.map((c) => c.id)])];
    setDismissed(off);
    try { localStorage.setItem(STORE_KEY, JSON.stringify(off)); } catch { /* private window */ }
  };

  return (
    <Banner tone="warn" title="Sign in again:" onDismiss={dismiss}>
      so ForgeAi can read how long viewers watch and post the first comment. Publishing keeps working either way.{' '}
      {needAnalytics.map((c) => (
        <a key={c.id} href={api.youtubeConnectUrlFor(c.id)} className="underline font-medium ml-2">Sign in for {c.name}</a>
      ))}
    </Banner>
  );
}
