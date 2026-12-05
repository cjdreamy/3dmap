import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Send, Sprout, X } from 'lucide-react';
import { formatActionBadge, type CopilotMessage } from '../types/farm.ts';

interface CopilotSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  messages: CopilotMessage[];
  loading: boolean;
  onSendMessage: (text: string) => void;
}

const SUGGESTED_PROMPTS = [
  'Simulate a 48-hour drought and tell me which zone needs water first.',
  'Irrigate Zone A for 10 seconds and calculate water saved vs. flood irrigation.',
  'What happens if I switch Zone B from tomatoes to maize?',
];

export const CopilotSidebar: React.FC<CopilotSidebarProps> = ({
  isOpen,
  onClose,
  messages,
  loading,
  onSendMessage,
}) => {
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, isOpen]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || loading) return;
    setInput('');
    onSendMessage(trimmed);
  };

  return (
    <aside
      className={`fixed top-14 right-0 bottom-0 z-30 w-full max-w-[390px] bg-[#0e1512]/96 border-l border-white/10 shadow-2xl flex flex-col transition-transform duration-200 ease-out ${
        isOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'
      }`}
      aria-label="AI Agronomist Copilot"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <Sprout className="w-4 h-4" />
          </div>
          <div>
            <h2
              className="text-sm font-semibold text-white leading-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              AI Agronomist Copilot
            </h2>
            <p className="text-[11px] text-slate-400">
              What-If simulator &amp; live 3D valve control
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/8 transition-colors"
          aria-label="Close AI Copilot"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Chat Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto shamba-scroll p-4 space-y-3.5">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-emerald-500/18 text-emerald-50 border border-emerald-500/30'
                  : msg.isError
                    ? 'bg-red-950/60 text-red-200 border border-red-500/30'
                    : 'bg-[#16201b] text-slate-100 border border-white/8'
              }`}
            >
              <p className="whitespace-pre-wrap">{msg.text}</p>

              {msg.actions && msg.actions.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-white/10 flex flex-wrap gap-1.5">
                  {msg.actions.map((act, idx) => (
                    <span
                      key={`${msg.id}-act-${idx}`}
                      className="text-[11px] font-mono tabular-nums text-emerald-300 bg-emerald-950/70 px-2 py-0.5 rounded border border-emerald-500/25"
                    >
                      {formatActionBadge(act)}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <span className="text-[10px] text-slate-500 mt-1 px-1 font-mono tabular-nums">
              {msg.timestamp}
            </span>
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-400 px-2 py-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
            <span>Running agronomy simulation...</span>
          </div>
        )}
      </div>

      {/* Quick Prompts */}
      <div className="px-4 py-2.5 border-t border-white/8 bg-[#0c120f] space-y-1.5">
        <p className="text-[11px] font-medium text-slate-400">Try a scenario</p>
        <div className="flex flex-col gap-1.5">
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={loading}
              onClick={() => onSendMessage(prompt)}
              className="text-left text-[11.5px] leading-snug text-slate-300 hover:text-white bg-[#15201a] hover:bg-[#1c2a22] border border-white/8 rounded-lg px-3 py-2 transition-colors disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {/* Input Form */}
      <form
        onSubmit={handleSubmit}
        className="p-3.5 border-t border-white/10 bg-[#0b100e] flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about drought, valves, or crops..."
          disabled={loading}
          className="flex-1 bg-[#15201a] text-sm text-white placeholder:text-slate-500 border border-white/12 rounded-lg px-3.5 py-2.5 focus:outline-none focus:border-emerald-400/70"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="p-2.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-[#07140d] transition-colors disabled:opacity-40"
          aria-label="Send message"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </aside>
  );
};
