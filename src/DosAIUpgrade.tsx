import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, Bot, Check, Copy, Download, Image as ImageIcon, LogIn, LogOut, Mic, MicOff, Moon, Plus, Settings2, Sparkles, Sun, Volume2, VolumeX, X } from 'lucide-react';
import './upgrade.css';

type Lang = 'kk' | 'ru' | 'en';
type Msg = { role: 'user' | 'assistant'; content: string };
type Session = { access_token: string; refresh_token?: string; user: { id: string; email?: string } };
type GeminiPart = { text?: string };
type GeminiStreamEvent = { candidates?: Array<{ content?: { parts?: GeminiPart[] } }> };
type ApiError = { error?: string; message?: string; error_description?: string; msg?: string };
type SupabaseSessionResponse = { access_token?: string; refresh_token?: string; user?: { id: string; email?: string }; error_description?: string; msg?: string };
type SpeechRecognitionResultLike = { 0: { transcript: string } };
type SpeechRecognitionEventLike = { results: ArrayLike<SpeechRecognitionResultLike> };
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
type SpeechRecognitionWindow = Window & { SpeechRecognition?: SpeechRecognitionConstructor; webkitSpeechRecognition?: SpeechRecognitionConstructor };

const phrases = {
  kk: { title: 'DOS AI 2.0', chat: 'Жаңа чат', image: 'Сурет жасау', settings: 'Баптаулар', account: 'Аккаунт', prompt: 'Хабарлама жазыңыз…', send: 'Жіберу', stop: 'Тоқтату', listen: 'Дауыстап оқу', mute: 'Дыбысты тоқтату', generate: 'Жасау', imagePrompt: 'Қандай сурет жасағыңыз келеді?', email: 'Электрондық пошта', password: 'Құпиясөз', login: 'Кіру', register: 'Тіркелу', logout: 'Шығу', theme: 'Тақырып', language: 'Тіл', voice: 'Дауыстап оқу', sync: 'Чаттарды бұлтқа синхрондау', copy: 'Көшіру', download: 'Жүктеу', ready: 'Дайынмын', authHint: 'Қауіпсіз аккаунт пен бұлттық сақтау Supabase конфигурациясын қажет етеді.' },
  ru: { title: 'DOS AI 2.0', chat: 'Новый чат', image: 'Создать изображение', settings: 'Настройки', account: 'Аккаунт', prompt: 'Напишите сообщение…', send: 'Отправить', stop: 'Остановить', listen: 'Озвучить', mute: 'Остановить звук', generate: 'Создать', imagePrompt: 'Опишите изображение', email: 'Электронная почта', password: 'Пароль', login: 'Войти', register: 'Регистрация', logout: 'Выйти', theme: 'Тема', language: 'Язык', voice: 'Озвучивание', sync: 'Синхронизировать чаты в облако', copy: 'Копировать', download: 'Скачать', ready: 'Готов помочь', authHint: 'Для безопасного аккаунта и облачного хранения настройте Supabase.' },
  en: { title: 'DOS AI 2.0', chat: 'New chat', image: 'Image generation', settings: 'Settings', account: 'Account', prompt: 'Message DOS AI…', send: 'Send', stop: 'Stop', listen: 'Read aloud', mute: 'Stop audio', generate: 'Generate', imagePrompt: 'Describe the image you want', email: 'Email', password: 'Password', login: 'Log in', register: 'Create account', logout: 'Log out', theme: 'Theme', language: 'Language', voice: 'Read responses aloud', sync: 'Sync chats to cloud', copy: 'Copy', download: 'Download', ready: 'Ready when you are', authHint: 'Configure Supabase for secure accounts and cloud chat storage.' }
} satisfies Record<Lang, Record<string, string>>;
const SESSION_KEY = 'dos-ai-upgrade-session-v1';
const CHAT_KEY = 'dos-ai-upgrade-chat-v1';
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

function errorMessage(value: unknown, fallback: string): string {
  if (value instanceof Error) return value.message;
  if (typeof value === 'string') return value;
  return fallback;
}

function Robot({ speaking }: { speaking: boolean }) {
  return <div className={`upgrade-robot ${speaking ? 'is-speaking' : ''}`} aria-label="DOS AI robot"><div className="robot-antenna"><i /></div><div className="robot-head"><span className="robot-ear left" /><span className="robot-ear right" /><div className="robot-face"><i /><i /><b /></div></div><div className="robot-neck"/><div className="robot-torso"><Sparkles size={19}/></div><div className="robot-wave"><i/><i/><i/><i/><i/></div></div>;
}

function renderMarkdown(text: string) {
  const parts = text.split(/(```[\s\S]*?```)/g);
  return parts.map((part, i) => {
    if (part.startsWith('```')) {
      const firstNewline = part.indexOf('\n');
      const language = firstNewline > 3 ? part.slice(3, firstNewline).trim() : '';
      const code = part.slice(firstNewline + 1, part.lastIndexOf('```')).trimEnd();
      return <pre key={i} className="dos-code"><span>{language || 'code'}</span><code>{code}</code></pre>;
    }
    return part.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g).map((inline, j) => {
      if (inline.startsWith('**')) return <strong key={`${i}-${j}`}>{inline.slice(2, -2)}</strong>;
      if (inline.startsWith('*')) return <em key={`${i}-${j}`}>{inline.slice(1, -1)}</em>;
      if (inline.startsWith('`')) return <code className="dos-inline-code" key={`${i}-${j}`}>{inline.slice(1, -1)}</code>;
      const lines = inline.split('\n');
      return lines.map((line, k) => <span key={`${i}-${j}-${k}`}>{line}{k < lines.length - 1 && <br/>}</span>);
    });
  });
}

export default function DosAIUpgrade() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'chat'|'image'|'settings'|'account'>('chat');
  const [language, setLanguage] = useState<Lang>(() => (localStorage.getItem('dos-ai-language-v1') as Lang) || 'kk');
  const [dark, setDark] = useState(() => localStorage.getItem('dos-ai-theme-v1') !== 'light');
  const [autoVoice, setAutoVoice] = useState(false);
  const [messages, setMessages] = useState<Msg[]>(() => { try { return JSON.parse(localStorage.getItem(CHAT_KEY) || '[]') as Msg[]; } catch { return []; } });
  const [text, setText] = useState('');
  const [imagePrompt, setImagePrompt] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [session, setSession] = useState<Session | null>(() => { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') as Session | null; } catch { return null; } });
  const [registerMode, setRegisterMode] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceName, setVoiceName] = useState('');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const aborter = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const t = phrases[language];
  const langTag = language === 'kk' ? 'kk-KZ' : language === 'ru' ? 'ru-RU' : 'en-US';

  useEffect(() => { localStorage.setItem(CHAT_KEY, JSON.stringify(messages)); bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);
  useEffect(() => { localStorage.setItem('dos-ai-language-v1', language); }, [language]);
  useEffect(() => { localStorage.setItem('dos-ai-theme-v1', dark ? 'dark' : 'light'); }, [dark]);
  useEffect(() => { const update = () => setVoices(window.speechSynthesis?.getVoices() || []); update(); window.speechSynthesis?.addEventListener('voiceschanged', update); return () => { window.speechSynthesis?.removeEventListener('voiceschanged', update); window.speechSynthesis?.cancel(); }; }, []);

  const speak = (value: string) => {
    if (!window.speechSynthesis) { setError('Text-to-speech is not supported by this browser.'); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(value.replace(/```[\s\S]*?```|[#*_`>|]/g, ' '));
    utterance.lang = langTag;
    const selected = voices.find(voice => voice.name === voiceName);
    if (selected) utterance.voice = selected;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  };
  const stop = () => { aborter.current?.abort(); aborter.current = null; window.speechSynthesis?.cancel(); setBusy(false); setSpeaking(false); };

  async function send(raw: string, regenerate = false) {
    const prompt = raw.trim();
    if ((!prompt && !regenerate) || busy) return;
    setError('');
    const history = regenerate ? messages.slice(0, -1) : [...messages, { role: 'user' as const, content: prompt }];
    const previousMessage = history[history.length - 1];
    setMessages(regenerate ? history : [...history, { role: 'assistant', content: '' }]);
    setText(''); setBusy(true);
    const controller = new AbortController(); aborter.current = controller;
    try {
      const response = await fetch('/.netlify/functions/chat-stream', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: regenerate ? previousMessage?.content : prompt, history: regenerate ? history.slice(0, -1) : history, language }), signal: controller.signal });
      if (!response.ok || !response.body) {
        const result = await response.json().catch((): ApiError => ({})) as ApiError;
        throw new Error(result.error || 'AI service is unavailable.');
      }
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = ''; let answer = '';
      while (true) {
        const { value, done } = await reader.read(); if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n'); buffer = lines.pop() || '';
        for (const line of lines) if (line.startsWith('data:')) {
          const payload = line.slice(5).trim(); if (!payload || payload === '[DONE]') continue;
          try {
            const data = JSON.parse(payload) as GeminiStreamEvent;
            const parts = data.candidates && data.candidates.length > 0 ? data.candidates[0]?.content?.parts : undefined;
            const chunk = parts?.map((part: GeminiPart) => part.text || '').join('') || '';
            answer += chunk;
            setMessages([...history, { role: 'assistant', content: answer }]);
          } catch { /* Ignore incomplete SSE events and keep reading. */ }
        }
      }
      if (!answer) throw new Error('The AI returned an empty response.');
      if (autoVoice) speak(answer);
    } catch (reason) {
      if ((reason instanceof Error ? reason.name : '') !== 'AbortError') {
        setError(errorMessage(reason, 'AI service is unavailable.'));
        setMessages(previous => {
          const lastMessage = previous[previous.length - 1];
          return lastMessage?.role === 'assistant' && !lastMessage.content ? previous.slice(0, -1) : previous;
        });
      }
    } finally { aborter.current = null; setBusy(false); }
  }

  async function createImage(event: FormEvent) {
    event.preventDefault(); if (!imagePrompt.trim() || busy) return;
    setBusy(true); setError(''); setImageUrl('');
    try { const response = await fetch('/.netlify/functions/image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: imagePrompt.trim() }) }); const result = await response.json() as { image?: string; error?: string }; if (!response.ok || !result.image) throw new Error(result.error || 'Image generation failed.'); setImageUrl(result.image); }
    catch (reason) { setError(errorMessage(reason, 'Image generation failed.')); } finally { setBusy(false); }
  }

  async function auth(event: FormEvent) {
    event.preventDefault(); setError('');
    if (!supabaseUrl || !supabaseKey) { setError(`${t.authHint} Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.`); return; }
    try {
      const endpoint = registerMode ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password';
      const response = await fetch(`${supabaseUrl.replace(/\/$/, '')}${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: supabaseKey }, body: JSON.stringify({ email, password }) });
      const result = await response.json() as SupabaseSessionResponse;
      if (!response.ok || !result.access_token || !result.user) throw new Error(result.error_description || result.msg || 'Authentication failed.');
      const newSession: Session = { access_token: result.access_token, refresh_token: result.refresh_token, user: result.user };
      setSession(newSession); localStorage.setItem(SESSION_KEY, JSON.stringify(newSession));
    } catch (reason) { setError(errorMessage(reason, 'Authentication failed.')); }
  }

  async function syncChats() {
    if (!session || !supabaseUrl || !supabaseKey) return;
    setError('');
    try { const response = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/conversations?on_conflict=id`, { method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ id: session.user.id, user_id: session.user.id, messages, updated_at: new Date().toISOString() }) }); if (!response.ok) throw new Error('Cloud sync failed. Apply supabase/schema.sql and check Supabase RLS.'); setError('Cloud sync complete.'); }
    catch (reason) { setError(errorMessage(reason, 'Cloud sync failed.')); }
  }

  function startMic() {
    const speechWindow = window as SpeechRecognitionWindow;
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) { setError('Speech recognition is not available in this browser.'); return; }
    const recognition = new Recognition();
    recognition.lang = langTag;
    recognition.interimResults = false;
    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      const spoken: string[] = [];
      for (let index = 0; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result?.[0]?.transcript) spoken.push(result[0].transcript);
      }
      const transcript = spoken.join(' ');
      setText(value => `${value}${value ? ' ' : ''}${transcript}`);
    };
    recognition.onend = () => setListening(false);
    recognition.onerror = () => { setListening(false); setError('Microphone input failed. Check browser permissions.'); };
    setListening(true);
    recognition.start();
  }

  return <>
    <button className="dos-upgrade-launch" onClick={() => setOpen(true)} aria-label={t.title}><Sparkles size={17}/><span>{t.title}</span></button>
    {open && <div className={`dos-upgrade ${dark ? 'theme-dark' : 'theme-light'}`}>
      <header className="du-top"><div className="du-brand"><span><Bot size={19}/></span><b>{t.title}</b><i className="du-online"/></div><div className="du-top-actions"><button title={dark ? 'Light theme' : 'Dark theme'} onClick={() => setDark(!dark)}>{dark ? <Sun size={18}/> : <Moon size={18}/>}</button><button aria-label="Close" onClick={() => { stop(); setOpen(false); }}><X size={19}/></button></div></header>
      <aside className="du-nav"><button className={tab==='chat'?'selected':''} onClick={() => setTab('chat')}><Plus size={16}/>{t.chat}</button><button className={tab==='image'?'selected':''} onClick={() => setTab('image')}><ImageIcon size={16}/>{t.image}</button><button className={tab==='settings'?'selected':''} onClick={() => setTab('settings')}><Settings2 size={16}/>{t.settings}</button><button className={tab==='account'?'selected':''} onClick={() => setTab('account')}><LogIn size={16}/>{t.account}</button></aside>
      {tab === 'chat' && <><div className="du-chat-scroll">{!messages.length && <div className="du-welcome"><Robot speaking={speaking}/><h1>{t.ready}</h1><p>DOS AI · {t.title}</p></div>}{messages.map((m,i)=><article className={`du-message ${m.role}`} key={i}><b>{m.role==='assistant'?'DOS AI':(session?.user.email || 'You')}</b><div>{renderMarkdown(m.content)}</div>{m.role==='assistant'&&m.content&&<div className="du-message-actions"><button onClick={() => void navigator.clipboard?.writeText(m.content)}><Copy size={14}/>{t.copy}</button><button onClick={() => speak(m.content)}><Volume2 size={14}/>{t.listen}</button>{i===messages.length-1&&!busy&&<button onClick={() => void send('',true)}><ArrowUp size={14}/>Regenerate</button>}</div>}</article>)}{busy&&<div className="du-thinking"><span/><span/><span/>DOS AI</div>}<div ref={bottomRef}/></div><form className="du-composer" onSubmit={event=>{event.preventDefault();void send(text);}}><textarea value={text} onChange={event=>setText(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();void send(text);}}} placeholder={t.prompt} aria-label={t.prompt}/><div className="du-composer-bottom"><div><button type="button" title={listening?'Stop microphone':'Voice input'} onClick={()=>listening?setListening(false):startMic()}>{listening?<MicOff size={17}/>:<Mic size={17}/>}</button>{speaking?<button type="button" title={t.mute} onClick={()=>{window.speechSynthesis.cancel();setSpeaking(false);}}><VolumeX size={17}/></button>:null}</div>{busy?<button type="button" className="du-stop" onClick={stop}>{t.stop}</button>:<button type="submit" className="du-send" disabled={!text.trim()} aria-label={t.send}><ArrowUp size={18}/></button>}</div></form></>}
      {tab === 'image' && <section className="du-content"><div className="du-section-title"><ImageIcon/><div><h2>{t.image}</h2><p>Powered by Gemini Imagen API</p></div></div><form className="du-image-form" onSubmit={createImage}><textarea value={imagePrompt} onChange={event=>setImagePrompt(event.target.value)} placeholder={t.imagePrompt}/><button disabled={busy||!imagePrompt.trim()}>{busy?'Generating…':<><Sparkles size={16}/>{t.generate}</>}</button></form>{imageUrl&&<div className="du-generated"><img src={imageUrl} alt={imagePrompt}/><a href={imageUrl} download="dos-ai-image.png"><Download size={16}/>{t.download}</a></div>}</section>}
      {tab === 'settings' && <section className="du-content"><div className="du-section-title"><Settings2/><div><h2>{t.settings}</h2><p>Personalize your DOS AI experience</p></div></div><label className="du-setting">{t.language}<select value={language} onChange={event=>setLanguage(event.target.value as Lang)}><option value="kk">Қазақша</option><option value="ru">Русский</option><option value="en">English</option></select></label><label className="du-setting">{t.theme}<button onClick={()=>setDark(!dark)}>{dark?<Moon size={16}/>:<Sun size={16}/>} {dark?'Dark':'Light'}</button></label><label className="du-setting">{t.voice}<input type="checkbox" checked={autoVoice} onChange={event=>setAutoVoice(event.target.checked)}/></label><label className="du-setting">Voice<select value={voiceName} onChange={event=>setVoiceName(event.target.value)}><option value="">Default ({language.toUpperCase()})</option>{voices.filter(voice=>voice.lang.toLowerCase().startsWith(language)).map(voice=><option key={voice.name} value={voice.name}>{voice.name}</option>)}</select></label><button className="du-secondary" onClick={()=>{setMessages([]);localStorage.removeItem(CHAT_KEY);}}><X size={15}/> Clear local chat</button></section>}
      {tab === 'account' && <section className="du-content"><div className="du-section-title"><LogIn/><div><h2>{t.account}</h2><p>{session?.user.email || t.authHint}</p></div></div>{session?<><div className="du-profile"><div className="du-profile-avatar">{(session.user.email||'D')[0].toUpperCase()}</div><div><b>{session.user.email}</b><small>Supabase account</small></div></div><button className="du-primary" onClick={()=>void syncChats()}><Check size={16}/>{t.sync}</button><button className="du-secondary" onClick={()=>{setSession(null);localStorage.removeItem(SESSION_KEY);}}><LogOut size={16}/>{t.logout}</button></>:<form className="du-auth" onSubmit={auth}><label>{t.email}<input type="email" autoComplete="email" required value={email} onChange={event=>setEmail(event.target.value)}/></label><label>{t.password}<input type="password" autoComplete={registerMode?'new-password':'current-password'} minLength={8} required value={password} onChange={event=>setPassword(event.target.value)}/></label><button className="du-primary">{registerMode?t.register:t.login}</button><button type="button" className="du-text-button" onClick={()=>setRegisterMode(!registerMode)}>{registerMode?t.login:t.register}</button>{(!supabaseUrl||!supabaseKey)&&<small>Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable secure auth.</small>}</form>}</section>}
      {error&&<div className="du-error" role="alert">{error}<button onClick={()=>setError('')} aria-label="Dismiss"><X size={15}/></button></div>}
      <footer className="du-footer"><span>●</span> DOS AI · Created by Жандос</footer>
    </div>}
  </>;
}
