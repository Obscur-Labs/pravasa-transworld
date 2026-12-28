'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, FileText, Loader2, Paperclip, Phone, SendHorizontal, StickyNote } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import { useSocket } from '@/components/providers/SocketProvider';
import { getChat, getChatFileUrl, markChatAnswered, sendChatFile, sendChatText } from '@/lib/api';
import { CHAT_FILES, chatTime, fileProblem, openChatFile, useChat, type ChatMessage } from '@/lib/useChat';
import { usePermissions } from '@/lib/usePermissions';
import { useBadgesStore } from '@/store/badges.store';
import { cn } from '@/lib/utils';
import { STATUS_LABELS, type ChatCustomer } from '@/types';

const QUICK = ['It is clear now, thank you.', 'We are checking and will reply here soon.', 'Could you call us once? We will explain it quickly.'];
const LOOK: Record<ChatMessage['by'], string> = {
  customer: 'self-start bg-muted text-foreground',
  staff: 'self-end bg-primary text-primary-foreground',
  auto: 'self-end border border-border bg-card text-foreground',
  note: 'self-end border border-warning/40 bg-warning/10 text-foreground',
};

/** One customer's chat: everything said, team notes, and the box to answer. */
export function Thread({ userId, draft, setDraft, onBack, onChanged }: {
  userId: string; draft: string; setDraft: (text: string) => void; onBack: () => void; onChanged: () => void;
}) {
  const { chatVersion } = useSocket();
  const canManage = usePermissions().can('chat', 'manage');
  const [customer, setCustomer] = useState<ChatCustomer | null>(null);
  const [note, setNote] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const changed = () => { onChanged(); useBadgesStore.getState().refresh(); };
  const { messages, failed, pending, write, attach, retry, drop } = useChat(
    async (after) => {
      const { customer: c, messages: list } = (await getChat(userId, after)).data.data;
      setCustomer(c);
      return list;
    },
    async (m) => {
      const made = (m.file ? await sendChatFile(userId, m.file) : await sendChatText(userId, m.text, !!m.note)).data.data as ChatMessage;
      if (made.by === 'staff') setCustomer((c) => c && { ...c, ask: null });
      changed();
      return made;
    },
    chatVersion,
  );
  const last = messages?.[messages.length - 1]?._id;
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [last, pending.length]);

  const submit = () => {
    if (!draft.trim()) return;
    write(draft.trim(), note);
    setDraft('');
  };
  const pick = (files: FileList | null) => {
    for (const file of Array.from(files || [])) {
      const problem = fileProblem(file);
      if (problem) toast({ title: problem, variant: 'destructive' }); else attach(file);
    }
  };
  const open = async (id: string) => {
    if (!await openChatFile(async () => (await getChatFileUrl(userId, id)).data.data.url)) toast({ title: 'Could not open the file', variant: 'destructive' });
  };
  const answered = async () => {
    if (!customer?.ask) return;
    try {
      await markChatAnswered(userId, customer.ask.at);
      setCustomer({ ...customer, ask: null });
      changed();
    } catch { toast({ title: 'Could not save. Please try again.', variant: 'destructive' }); }
  };

  return (
    <section aria-label="Chat" className="flex min-w-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <Button variant="ghost" size="icon" aria-label="Back to all chats" className="lg:hidden" onClick={onBack}><ArrowLeft className="h-5 w-5" /></Button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-bold text-foreground">
            {customer ? <Link href={`/users/${customer._id}`} className="hover:underline">{customer.name}</Link> : 'Chat'}
          </h2>
          {customer && (
            <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
              {customer.phone && <a href={`tel:${customer.phone}`} className="inline-flex items-center gap-1 hover:text-foreground"><Phone className="h-3 w-3" />{customer.phone}</a>}
              <span className="truncate">{customer.email}</span>
            </p>
          )}
        </div>
        {customer?.ask && canManage && <Button size="sm" variant="outline" onClick={answered}><Check className="mr-1.5 h-4 w-4" />No reply needed</Button>}
      </header>
      {!!customer?.trips.length && (
        <ul aria-label="Trips" className="flex gap-2 overflow-x-auto border-b border-border px-4 py-2">
          {customer.trips.map((t) => (
            <li key={t._id} className="shrink-0">
              <Link href={`/applications/${t._id}`} className="flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-xs hover:bg-muted">
                <b className="text-foreground">{t.country}</b><span className="text-muted-foreground">{STATUS_LABELS[t.status]}</span><span className="font-mono text-muted-foreground">{t.referenceId}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div ref={box} tabIndex={0} role="log" aria-label="Messages" className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
        {messages === null && !failed && <Loader2 className="m-auto h-6 w-6 animate-spin text-primary" aria-label="Loading" />}
        {messages === null && failed && <p role="alert" className="m-auto text-sm text-muted-foreground">Could not load this chat. Trying again.</p>}
        {messages?.length === 0 && !pending.length && <p className="m-auto text-sm text-muted-foreground">No messages yet. Write the first one below.</p>}
        {messages?.map((m) => (
          <div key={m._id} className={cn('grid max-w-[85%] gap-1 rounded-2xl px-4 py-2.5 text-sm sm:max-w-[70%]', LOOK[m.by])}>
            <span className="flex flex-wrap items-center gap-x-2 text-xs opacity-80">
              <b>{m.by === 'auto' ? 'Automatic' : m.by === 'note' ? `Team note, ${m.name}` : m.name}</b>
              {m.applicationRef && (m.booking
                ? <Link href={`/bookings/${m.booking}`} className="font-mono underline">{m.applicationRef}</Link>
                : <span className="font-mono">{m.applicationRef}</span>)}
              <time dateTime={m.createdAt}>{chatTime(m.createdAt)}</time>
            </span>
            {m.fileName ? (
              <button type="button" onClick={() => open(m._id)} className="flex items-center gap-2 py-1 text-left font-semibold underline underline-offset-4">
                <FileText className="h-4 w-4 shrink-0" /><span className="min-w-0 break-all">{m.fileName}</span>
              </button>
            ) : <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.text}</span>}
          </div>
        ))}
        {pending.map((m) => (
          <div key={m.key} className={cn('grid max-w-[85%] gap-1 self-end rounded-2xl px-4 py-2.5 text-sm sm:max-w-[70%]', m.error ? 'border border-destructive bg-destructive/10 text-foreground' : 'bg-muted text-foreground opacity-70')}>
            <b className="text-xs">{m.error ? 'Not sent' : 'Sending'}</b>
            <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.file?.name || m.text}</span>
            {m.error && (
              <span className="flex flex-wrap items-center gap-3 text-xs">
                <span role="alert" className="text-destructive">{m.error}</span>
                <button type="button" className="font-semibold underline" onClick={() => retry(m)}>Send again</button>
                <button type="button" className="font-semibold underline" onClick={() => drop(m.key)}>Remove</button>
              </span>
            )}
          </div>
        ))}
      </div>

      {canManage && (
        <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="grid gap-2 border-t border-border p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Who sees it" className="flex rounded-lg border border-border p-0.5 text-xs font-semibold">
              {[false, true].map((n) => (
                <button key={String(n)} type="button" aria-pressed={note === n} onClick={() => setNote(n)}
                  className={cn('rounded-md px-3 py-1.5', note === n ? (n ? 'bg-warning/20 text-foreground' : 'bg-primary text-primary-foreground') : 'text-muted-foreground hover:text-foreground')}>
                  {n ? 'Team note' : 'To the customer'}
                </button>
              ))}
            </div>
            {!note && QUICK.map((q) => (
              <button key={q} type="button" onClick={() => setDraft(q)} className="hidden rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground xl:block">{q}</button>
            ))}
          </div>
          <div className="flex items-end gap-2">
            {!note && (
              <label title="Send a file" className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-lg border border-border text-muted-foreground hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
                <Paperclip className="h-4 w-4" aria-hidden />
                <input type="file" multiple accept={CHAT_FILES} aria-label="Send files" className="sr-only" onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
              </label>
            )}
            <Textarea aria-label={note ? 'Team note' : 'Message'} rows={2} maxLength={2000} value={draft} onChange={(e) => setDraft(e.target.value)}
              placeholder={note ? 'Only the team sees this' : 'Write to the customer'}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }}
              className={cn('min-h-[44px] flex-1 resize-none', note && 'border-warning/50 bg-warning/5')} />
            <Button type="submit" disabled={!draft.trim()} aria-label={note ? 'Save note' : 'Send'}>
              {note ? <StickyNote className="h-4 w-4" /> : <SendHorizontal className="h-4 w-4" />}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
