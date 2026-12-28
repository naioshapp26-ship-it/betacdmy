import { useEffect, useState } from 'react';

export type HubIdentity = { email: string; name: string; phone: string };
export type HubSsoState = { required: boolean; identity: HubIdentity | null };

export const HUB_MEMBERSHIP_NEXT = '/?membership=1';

/** Whether this site signs people up through NAIOSH Hub, and who just came back from it. */
export function useHubSso(): HubSsoState | null {
  const [state, setState] = useState<HubSsoState | null>(null);
  useEffect(() => {
    let active = true;
    fetch('/auth/hub/pending', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => active && setState(data))
      .catch((error) => {
        console.error('Hub login state failed:', error);
        if (active) setState({ required: false, identity: null });
      });
    return () => {
      active = false;
    };
  }, []);
  return state;
}

export function goToHub(mode: 'login' | 'register', next = '') {
  const query = new URLSearchParams({ mode, ...(next ? { next } : {}) });
  window.location.assign(`/auth/hub/start?${query}`);
}
