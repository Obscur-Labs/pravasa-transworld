'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, FileText, Loader2, Paperclip, SendHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { useSocket } from '@/components/providers/SocketProvider';
import { getChat, getChatFileUrl, sendChatFile, sendChatText } from '@/lib/api';
import { compressImage } from '@/lib/compressImage';
import { CHAT_FILES, chatTime, fileProblem, openChatFile, useChat } from '@/lib/useChat';

const NAMES = { customer: 'You', staff: 'Pravasa team', auto: 'Pravasa', note: '' };
const BUBBLE = 'grid max-w-[85%] gap-1 rounded-[20px] px-4 py-2.5 sm:max-w-[70%]';

/** One chat with the team for everything, also before there is an application. */
export default function ChatPage() {
  const { chatVersion, markChatSeen } = useSocket();
  const { messages, failed, pending, write, attach, retry, drop } = useChat(
    async (after) => (await getChat(after)).data.data,
    async (m) => (m.file ? await sendChatFile(await compressImage(m.file)) : await sendChatText(m.text)).data.data,
    chatVersion,
  );
  const [draft, setDraft] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const last = messages?.[messages.length - 1]?._id;

  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [last, pending.length]);
  useEffect(() => { if (last && !document.hidden) markChatSeen(); }, [last, markChatSeen]);

  const submit = () => {
    if (!draft.trim()) return;
    write(draft.trim());
    setDraft('');
  };
  const pick = (files: FileList | null) => {
    for (const file of Array.from(files || [])) {
      const problem = fileProblem(file);
      if (problem) toast({ title: problem, variant: 'destructive' }); else attach(file);
    }
  };
  const open = async (id: string) => {
    if (!await openChatFile(async () => (await getChatFileUrl(id)).data.data.url)) toast({ title: 'Could not open the file', variant: 'destructive' });
  };

  return (
    <div className="mx-auto flex h-[calc(100dvh-168px)] min-h-[420px] w-full max-w-3xl flex-col px-4 pt-4 sm:px-6 lg:h-[calc(100dvh-112px)]">
      <header className="flex items-center gap-3 border-b border-slate-200 pb-4">
        <Link href="/dashboard" aria-label="Back to my trips" className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-slate-100"><ArrowLeft className="h-5 w-5" aria-hidden /></Link>
        <img src="/logo-mark.png" alt="" className="h-11 w-11 shrink-0 rounded-full border border-slate-200 object-contain p-1.5" />
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold leading-tight">Pravasa team</h1>
          <p className="truncate text-sm text-slate-500">Visa, flight, hotel: ask anything here</p>
        </div>
      </header>

      <div ref={box} tabIndex={0} role="log" aria-label="Messages" className="flex flex-1 flex-col gap-3 overflow-y-auto py-5">
        {messages === null && !failed && <Loader2 className="m-auto h-7 w-7 animate-spin text-brand-600" aria-label="Loading" />}
        {messages === null && failed && <p role="alert" className="m-auto text-slate-500">We could not load the chat. We are trying again.</p>}
        {messages?.length === 0 && !pending.length && (
          <div className={`${BUBBLE} self-start bg-slate-100`}>
            <span className="text-[13px] font-bold">Pravasa</span>
            <span>Hello! Write to us here about a visa, a flight, a hotel or insurance. Our team answers in this chat.</span>
          </div>
        )}
        {messages?.map((m) => {
          const mine = m.by === 'customer';
          return (
            <div key={m._id} className={`${BUBBLE} ${mine ? 'self-end bg-brand-600 text-white' : m.by === 'auto' ? 'self-start border border-slate-200 bg-white' : 'self-start bg-slate-100'}`}>
              <span className={`flex flex-wrap items-center gap-x-2 text-[13px] ${mine ? 'text-white/85' : 'text-slate-500'}`}>
                <b className={mine ? 'text-white' : 'text-slate-900'}>{NAMES[m.by]}</b>
                {m.applicationRef && <Link href={m.booking ? `/bookings/${m.booking}` : `/applications/${m.application}`} className="font-mono text-xs underline underline-offset-2">{m.applicationRef}</Link>}
                <time dateTime={m.createdAt}>{chatTime(m.createdAt)}</time>
              </span>
              {m.fileName ? (
                <button type="button" onClick={() => open(m._id)} className="flex min-h-[44px] items-center gap-2 text-left font-semibold underline underline-offset-4">
                  <FileText className="h-5 w-5 shrink-0" aria-hidden /><span className="min-w-0 break-all">{m.fileName}</span>
                </button>
              ) : <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.text}</span>}
            </div>
          );
        })}
        {pending.map((m) => (
          <div key={m.key} className={`${BUBBLE} self-end ${m.error ? 'border-2 border-red-700 bg-white' : 'bg-brand-600 text-white opacity-60'}`}>
            <span className="text-[13px] font-bold">{m.error ? 'Not sent' : 'Sending'}</span>
            <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.file?.name || m.text}</span>
            {m.error && (
              <>
                <span role="alert" className="text-sm text-red-700">{m.error}</span>
                <span className="flex gap-4 font-semibold underline underline-offset-4">
                  <button type="button" className="min-h-[44px]" onClick={() => retry(m)}>Send again</button>
                  <button type="button" className="min-h-[44px]" onClick={() => drop(m.key)}>Remove</button>
                </span>
              </>
            )}
          </div>
        ))}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="flex items-end gap-2 border-t border-slate-200 py-3">
        <label className="grid h-[52px] w-[52px] shrink-0 cursor-pointer place-items-center rounded-full border border-slate-300 hover:bg-slate-50 focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-brand-600">
          <Paperclip className="h-5 w-5" aria-hidden />
          <input type="file" multiple accept={CHAT_FILES} aria-label="Send photos or files" className="sr-only" onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
        </label>
        <textarea aria-label="Message" rows={1} maxLength={2000} placeholder="Type a message" value={draft} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }}
          className="max-h-40 min-h-[52px] flex-1 resize-none rounded-[26px] border border-slate-300 bg-white px-5 py-3 text-base [field-sizing:content]" />
        <Button type="submit" disabled={!draft.trim()} aria-label="Send" className="h-[52px] shrink-0"><SendHorizontal className="h-5 w-5" aria-hidden /><span className="hidden sm:inline">Send</span></Button>
      </form>
    </div>
  );
}
