'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

export interface ChatMessage {
  _id: string;
  by: 'customer' | 'staff' | 'auto' | 'note';
  text: string;
  /** Staff screens only: who wrote it. */
  name?: string;
  application: string | null;
  booking?: string | null;
  applicationRef: string;
  fileName: string;
  createdAt: string;
}
/** Written here, not on the server yet. */
export interface PendingMessage { key: string; text: string; note?: boolean; file?: File; error: string }

const POLL_MS = 15000;
const merge = (old: ChatMessage[], fresh: ChatMessage[]) => {
  const known = new Set(old.map((m) => m._id));
  const added = fresh.filter((m) => !known.has(m._id));
  return added.length ? [...old, ...added].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a._id.localeCompare(b._id)) : old;
};

/**
 * One chat on screen: loads it, fetches what is new when `version` changes (a live signal) or every
 * few seconds, and sends one message after the other so their order stays.
 */
export function useChat(fetchMessages: (after?: string) => Promise<ChatMessage[]>, send: (m: PendingMessage) => Promise<ChatMessage>, version: number) {
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const queue = useRef(Promise.resolve());
  // Newest message fetched. Our own sent one does not count: something older may still be on its way.
  const newest = useRef<string>();
  const calls = useRef({ fetchMessages, send });
  calls.current = { fetchMessages, send };

  const load = useCallback(async () => {
    if (document.hidden && newest.current) return;
    try {
      const fresh = await calls.current.fetchMessages(newest.current);
      if (fresh.length) newest.current = fresh[fresh.length - 1].createdAt;
      setMessages((old) => merge(old ?? [], fresh));
      setFailed(false);
    } catch { setFailed(true); }
  }, []);

  useEffect(() => { load(); }, [load, version]);
  useEffect(() => {
    const timer = setInterval(load, POLL_MS);
    document.addEventListener('visibilitychange', load);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', load); };
  }, [load]);

  const deliver = (m: PendingMessage) => {
    setPending((old) => (old.some((x) => x.key === m.key) ? old.map((x) => (x.key === m.key ? { ...x, error: '' } : x)) : [...old, m]));
    queue.current = queue.current.then(async () => {
      try {
        const made = await calls.current.send(m);
        setMessages((old) => merge(old ?? [], [made]));
        setPending((old) => old.filter((x) => x.key !== m.key));
      } catch (err) {
        const error = (err as { response?: { data?: { message?: string } } }).response?.data?.message || 'No connection. Please try again.';
        setPending((old) => old.map((x) => (x.key === m.key ? { ...x, error } : x)));
      }
    });
  };
  const newKey = () => `${Date.now()}-${Math.random()}`;

  return {
    messages, failed, pending, retry: deliver,
    write: (text: string, note = false) => deliver({ key: newKey(), text, note, error: '' }),
    attach: (file: File) => deliver({ key: newKey(), text: '', file, error: '' }),
    drop: (key: string) => setPending((old) => old.filter((x) => x.key !== key)),
  };
}

export const CHAT_FILES = '.jpg,.jpeg,.png,.pdf,.doc,.docx';
/** Why a file cannot be sent, or an empty string. */
export const fileProblem = (file: File) =>
  !/\.(jpe?g|png|pdf|docx?)$/i.test(file.name) ? `${file.name}: only JPG, PNG, PDF and Word files can be sent`
    : file.size > 10 * 1024 * 1024 ? `${file.name} is larger than 10 MB` : '';

/** Opens a private file. The tab opens first, since browsers block tabs opened after a wait. */
export async function openChatFile(getUrl: () => Promise<string>): Promise<boolean> {
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  try {
    const url = await getUrl();
    if (tab) tab.location.href = url; else window.location.href = url;
    return true;
  } catch { tab?.close(); return false; }
}

export const chatTime = (at: string) =>
  new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(at));
