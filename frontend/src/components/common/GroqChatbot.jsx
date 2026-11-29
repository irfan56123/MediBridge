import { useEffect, useRef, useState } from 'react';
import { Bot, MessageCircle, Plus, Send, ShieldCheck, Sparkles, X } from 'lucide-react';
import { chatApi } from '@/api/services';

const makeConversationId = () => globalThis.crypto?.randomUUID?.()
  || `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const greeting = {
  role: 'assistant',
  text: 'Hi! I can help with general health questions and explain common medical terms. What would you like to know?',
};

export default function GroqChatbot() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [conversationId, setConversationId] = useState(makeConversationId);
  const [messages, setMessages] = useState([greeting]);
  const bottomRef = useRef(null);

  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy, open]);

  const startNewChat = () => {
    setConversationId(makeConversationId());
    setMessages([greeting]);
    setDraft('');
  };

  const send = async (event) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || busy) return;

    setDraft('');
    setMessages((current) => [...current, { role: 'user', text: message }]);
    setBusy(true);
    try {
      const response = await chatApi.send({ message, conversationId });
      setMessages((current) => [...current, { role: 'assistant', text: response.data.data.reply }]);
    } catch (error) {
      const text = error.response?.data?.message || 'I could not connect right now. Please try again.';
      setMessages((current) => [...current, { role: 'error', text }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {open && (
        <section role="dialog" aria-label="MediBridge AI health assistant" className="fixed inset-x-3 bottom-3 top-14 z-40 flex flex-col overflow-hidden rounded-3xl border border-border bg-white shadow-2xl shadow-ink/20 sm:inset-auto sm:bottom-24 sm:right-6 sm:top-auto sm:h-[min(640px,calc(100vh-8rem))] sm:w-[390px]">
          <header className="flex items-center justify-between bg-[#142b3b] px-4 py-4 text-white">
            <div className="flex min-w-0 items-center gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-brand text-white"><Sparkles size={19} /></div>
              <div className="min-w-0"><h2 className="truncate text-sm font-bold tracking-normal">MediBridge Assistant</h2><p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-white/55"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Groq AI · general health info</p></div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button type="button" onClick={startNewChat} disabled={busy} aria-label="Start new chat" title="New chat" className="rounded-xl p-2 text-white/65 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40"><Plus size={17} /></button>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close chatbot" className="rounded-xl p-2 text-white/65 transition-colors hover:bg-white/10 hover:text-white"><X size={17} /></button>
            </div>
          </header>

          <div className="flex items-start gap-2 border-b border-brand/10 bg-brand-light/55 px-4 py-2.5 text-[10px] leading-4 text-ink/65">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-brand" />
            General information only. Don’t share personal or identifying medical details. For emergencies, contact local emergency services.
          </div>

          <div className="scrollbar-thin flex-1 space-y-4 overflow-y-auto bg-paper/55 px-4 py-4">
            {messages.map((message, index) => (
              <div key={`${index}-${message.role}`} className={`flex items-end gap-2 ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {message.role !== 'user' && <div className="grid h-7 w-7 shrink-0 place-items-center rounded-xl bg-brand-light text-brand-dark"><Bot size={15} /></div>}
                <div className={`max-w-[84%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[13px] leading-5 ${message.role === 'user' ? 'rounded-br-md bg-brand text-white shadow-sm' : message.role === 'error' ? 'rounded-bl-md border border-critical/15 bg-critical-light text-critical' : 'rounded-bl-md border border-border/80 bg-white text-ink shadow-sm'}`}>
                  {message.text}
                </div>
              </div>
            ))}
            {busy && <div className="flex items-end gap-2"><div className="grid h-7 w-7 place-items-center rounded-xl bg-brand-light text-brand-dark"><Bot size={15} /></div><div className="flex items-center gap-2 rounded-2xl rounded-bl-md border border-border/80 bg-white px-4 py-3 shadow-sm"><span className="flex gap-1"><span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand/60 [animation-delay:-0.2s]" /><span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand/60 [animation-delay:-0.1s]" /><span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand/60" /></span><span className="text-[11px] text-ink/45">Preparing a reply…</span></div></div>}
            <div ref={bottomRef} />
          </div>

          <form onSubmit={send} className="flex items-end gap-2 border-t border-border bg-white p-3">
            <textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send(event); } }} rows={1} maxLength={1500} placeholder="Ask a general health question..." aria-label="Message" className="max-h-28 min-h-11 flex-1 resize-y rounded-2xl border border-border bg-paper/70 px-3.5 py-3 text-sm text-ink outline-none transition focus:border-brand/50 focus:bg-white focus:ring-4 focus:ring-brand/10" />
            <button type="submit" disabled={busy || !draft.trim()} aria-label="Send message" className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand text-white shadow-sm transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-40"><Send size={17} /></button>
          </form>
        </section>
      )}

      <button type="button" onClick={() => setOpen((value) => !value)} aria-label={open ? 'Close health assistant' : 'Open health assistant'} aria-expanded={open} className="fixed bottom-5 right-5 z-40 flex h-14 items-center gap-2.5 rounded-full bg-brand px-4 text-white shadow-xl shadow-brand/25 transition-all hover:-translate-y-0.5 hover:bg-brand-dark sm:bottom-6 sm:right-6">
        {open ? <X size={20} /> : <MessageCircle size={20} />}
        <span className="text-sm font-semibold">{open ? 'Close' : 'Ask MediBridge'}</span>
      </button>
    </>
  );
}
