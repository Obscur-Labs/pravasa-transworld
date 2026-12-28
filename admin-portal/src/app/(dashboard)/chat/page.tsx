'use client';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { MessageCircle } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useSocket } from '@/components/providers/SocketProvider';
import { Thread } from '@/components/chat/thread';
import { getChats } from '@/lib/api';
import { cn, timeAgo } from '@/lib/utils';
import type { ChatCustomer } from '@/types';

export default function ChatPage() {
  return <Suspense><Chats /></Suspense>;
}

function Chats() {
  const router = useRouter();
  const userId = useSearchParams().get('user') || '';
  const { chatVersion } = useSocket();
  const [chats, setChats] = useState<ChatCustomer[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [waitingOnly, setWaitingOnly] = useState(false);
  // Unsent text stays with its customer while staff look at another chat.
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const load = useCallback(() => {
    getChats().then((r) => { setChats(r.data.data); setFailed(false); }).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load, chatVersion]);
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) load(); }, 30000);
    return () => clearInterval(timer);
  }, [load]);

  const q = search.trim().toLowerCase();
  const waiting = chats?.filter((c) => c.ask).length ?? 0;
  const shown = chats?.filter((c) => (!waitingOnly || c.ask)
    && (!q || [c.name, c.email, c.phone, ...c.trips.map((t) => `${t.referenceId} ${t.country}`)].some((x) => x?.toLowerCase().includes(q))));

  return (
    <div className="h-full p-4 sm:p-6">
      <div className="flex h-full min-h-0 overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <aside aria-label="Chats" className={cn('w-full flex-col border-border lg:flex lg:w-80 lg:shrink-0 lg:border-r', userId ? 'hidden' : 'flex')}>
          <div className="grid gap-3 border-b border-border p-4">
            <h1 className="text-xl font-bold tracking-tight text-foreground">Chat</h1>
            <Input type="search" aria-label="Search chats" placeholder="Name, phone or application" value={search} onChange={(e) => setSearch(e.target.value)} />
            <div role="group" aria-label="Show" className="flex gap-2">
              {[false, true].map((w) => (
                <button key={String(w)} type="button" aria-pressed={waitingOnly === w} onClick={() => setWaitingOnly(w)}
                  className={cn('rounded-full border px-3 py-1.5 text-xs font-semibold', waitingOnly === w ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:text-foreground')}>
                  {w ? `Waiting (${waiting})` : 'All'}
                </button>
              ))}
            </div>
          </div>
          <ul className="flex-1 divide-y divide-border overflow-y-auto">
            {!shown && !failed && [0, 1, 2, 3].map((i) => <li key={i} className="p-4"><Skeleton className="h-10" /></li>)}
            {!shown && failed && <li role="alert" className="p-6 text-center text-sm text-muted-foreground">Could not load the chats. Trying again.</li>}
            {shown?.length === 0 && <li className="p-6 text-center text-sm text-muted-foreground">{q ? 'Nobody found' : waitingOnly ? 'Nobody is waiting for an answer' : 'No chats yet'}</li>}
            {shown?.map((c) => (
              <li key={c._id}>
                <button type="button" aria-current={c._id === userId || undefined} onClick={() => router.push(`/chat?user=${c._id}`)}
                  className={cn('grid w-full gap-0.5 px-4 py-3 text-left hover:bg-muted', c._id === userId && 'bg-primary/10')}>
                  <span className="flex items-baseline justify-between gap-2">
                    <b className="truncate text-sm text-foreground">{c.name}</b>
                    {c.last && <span className="shrink-0 text-[11px] text-muted-foreground">{timeAgo(c.last.at)}</span>}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className={cn('min-w-0 flex-1 truncate text-xs', c.ask ? 'font-semibold text-foreground' : 'text-muted-foreground')}>{c.last?.by === 'staff' && 'You: '}{c.last?.text}</span>
                    {c.ask && <span className="shrink-0 rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning">Waiting</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
        {userId ? (
          <Thread key={userId} userId={userId} draft={drafts[userId] || ''} setDraft={(text) => setDrafts((d) => ({ ...d, [userId]: text }))} onBack={() => router.push('/chat')} onChanged={load} />
        ) : (
          <div className="hidden flex-1 place-content-center lg:grid"><EmptyState icon={MessageCircle} title="Pick a chat" description="To write first, open a customer and press Chat." /></div>
        )}
      </div>
    </div>
  );
}
