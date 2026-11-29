import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, Bot, Check, Copy, Download, Image as ImageIcon, LogIn, LogOut, Mic, MicOff, Moon, Plus, Settings2, Sparkles, Sun, Volume2, VolumeX, X, Pencil, Trash2 } from 'lucide-react';
import './upgrade.css';
import './contrast.css';

type Language = 'kk' | 'ru' | 'en';
type Tab = 'chat' | 'image' | 'settings' | 'account';
type Message = { role: 'user' | 'assistant'; content: string };
type Conversation = { id: string; title: string; updatedAt: number; messages: Message[] };
type UserSession = { access_token: string; refresh_token?: string; user: { id: string; email?: string } };
type ApiError = { error?: string; message?: string; error_description?: string; msg?: string };
type AuthResponse = ApiError & { access_token?: string; refresh_token?: string; user?: UserSession['user'] };
type GeminiPart = { text?: string };
type GeminiEvent = { candidates?: Array<{ content?: { parts?: GeminiPart[] } }> };
type RecognitionResult = { 0: { transcript: string } };
type RecognitionEvent = { results: ArrayLike<RecognitionResult> };
type Recognition = { lang: string; interimResults: boolean; onresult: ((event: RecognitionEvent) => void) | null; onend: (() => void) | null; onerror: (() => void) | null; start(): void };
type RecognitionConstructor = new () => Recognition;
type RecognitionWindow = Window & { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };

const CHAT_KEY = 'dos-ai-upgrade-chats-v2';
const SESSION_KEY = 'dos-ai-upgrade-session-v1';
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const labels = {
  kk: { chat: 'Жаңа чат', history: 'Сөйлесу тарихы', image: 'Сурет жасау', settings: 'Баптаулар', account: 'Аккаунт', prompt: 'DOS AI-ға жазыңыз…', ready: 'Бүгін не білгіңіз келеді?', send: 'Жіберу', stop: 'Тоқтату', listen: 'Дауыстап оқу', mute: 'Дыбысты тоқтату', generate: 'Сурет жасау', imagePrompt: 'Суретті сипаттаңыз', email: 'Электрондық пошта', password: 'Құпиясөз', login: 'Кіру', register: 'Тіркелу', logout: 'Шығу', theme: 'Тақырып', language: 'Тіл', voice: 'Дауыстап оқу', sync: 'Бұлтқа синхрондау', copy: 'Көшіру', download: 'Жүктеу', rename: 'Атауын өзгерту', delete: 'Жою', authHint: 'Supabase URL және anon key арқылы қауіпсіз аккаунт баптаңыз.' },
  ru: { chat: 'Новый чат', history: 'История чатов', image: 'Создать изображение', settings: 'Настройки', account: 'Аккаунт', prompt: 'Напишите DOS AI…', ready: 'Что хотите узнать сегодня?', send: 'Отправить', stop: 'Остановить', listen: 'Озвучить', mute: 'Остановить звук', generate: 'Создать изображение', imagePrompt: 'Опишите изображение', email: 'Электронная почта', password: 'Пароль', login: 'Войти', register: 'Регистрация', logout: 'Выйти', theme: 'Тема', language: 'Язык', voice: 'Озвучивание ответов', sync: 'Синхронизировать в облако', copy: 'Копировать', download: 'Скачать', rename: 'Переименовать', delete: 'Удалить', authHint: 'Настройте безопасный аккаунт через URL Supabase и anon key.' },
  en: { chat: 'New chat', history: 'Chat history', image: 'Image generation', settings: 'Settings', account: 'Account', prompt: 'Message DOS AI…', ready: 'What would you like to explore today?', send: 'Send', stop: 'Stop', listen: 'Read aloud', mute: 'Stop audio', generate: 'Generate image', imagePrompt: 'Describe the image you want', email: 'Email', password: 'Password', login: 'Log in', register: 'Create account', logout: 'Log out', theme: 'Theme', language: 'Language', voice: 'Read responses aloud', sync: 'Sync chats to cloud', copy: 'Copy', download: 'Download', rename: 'Rename', delete: 'Delete', authHint: 'Configure a secure account using your Supabase URL and anon key.' }
} satisfies Record<Language, Record<string, string>>;

function getError(value: unknown, fallback: string): string {
  return value instanceof Error ? value.message : typeof value === 'string' ? value : fallback;
}
function newConversation(): Conversation {
  return { id: crypto.randomUUID(), title: '', updatedAt: Date.now(), messages: [] };
}
function loadConversations(): Conversation[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(CHAT_KEY) || '[]');
    return Array.isArray(parsed) ? parsed as Conversation[] : [];
  } catch { return []; }
}
function Robot({ speaking }: { speaking: boolean }) {
  return <div className={`upgrade-robot ${speaking ? 'is-speaking' : ''}`} aria-label="DOS AI blue and white robot"><div className="robot-antenna"><i /></div><div className="robot-head"><span className="robot-ear left"/><span className="robot-ear right"/><div className="robot-face"><i/><i/><b/></div></div><div className="robot-neck"/><div className="robot-torso"><Sparkles size={19}/></div><div className="robot-wave"><i/><i/><i/><i/><i/></div></div>;
}
function Markdown({ value }: { value: string }) {
  return <>{value.split(/(```[\s\S]*?```)/g).map((part, i) => {
    if (part.startsWith('```')) {
      const newline = part.indexOf('\n');
      return <pre key={i} className="dos-code"><span>{newline > 3 ? part.slice(3, newline).trim() : 'code'}</span><code>{part.slice(newline + 1, part.lastIndexOf('```')).trimEnd()}</code></pre>;
    }
    return part.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g).map((piece, j) => {
      if (piece.startsWith('**')) return <strong key={`${i}-${j}`}>{piece.slice(2, -2)}</strong>;
      if (piece.startsWith('*')) return <em key={`${i}-${j}`}>{piece.slice(1, -1)}</em>;
      if (piece.startsWith('`')) return <code className="dos-inline-code" key={`${i}-${j}`}>{piece.slice(1, -1)}</code>;
      const lines = piece.split('\n');
      return lines.map((line, k) => <span key={`${i}-${j}-${k}`}>{line}{k < lines.length - 1 && <br/>}</span>);
    });
  })}</>;
}

export default function DosAIUpgrade() {
  const [tab, setTab] = useState<Tab>('chat');
  const [language, setLanguage] = useState<Language>(() => {
    const saved = localStorage.getItem('dos-ai-language-v1');
    return saved === 'kk' || saved === 'ru' || saved === 'en' ? saved : 'kk';
  });
  const [dark, setDark] = useState(() => localStorage.getItem('dos-ai-theme-v1') !== 'light');
  const [conversations, setConversations] = useState<Conversation[]>(loadConversations);
  const [activeId, setActiveId] = useState(() => loadConversations()[0]?.id || '');
  const [input, setInput] = useState('');
  const [imagePrompt, setImagePrompt] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [session, setSession] = useState<UserSession | null>(() => {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') as UserSession | null; } catch { return null; }
  });
  const [registerMode, setRegisterMode] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [autoVoice, setAutoVoice] = useState(false);
  const [voiceName, setVoiceName] = useState('');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const controllerRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const t = labels[language];
  const langTag = language === 'kk' ? 'kk-KZ' : language === 'ru' ? 'ru-RU' : 'en-US';
  const activeChat = conversations.find(chat => chat.id === activeId);
  const messages = activeChat?.messages || [];

  useEffect(() => { localStorage.setItem(CHAT_KEY, JSON.stringify(conversations)); bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [conversations]);
  useEffect(() => { localStorage.setItem('dos-ai-language-v1', language); }, [language]);
  useEffect(() => { localStorage.setItem('dos-ai-theme-v1', dark ? 'dark' : 'light'); }, [dark]);
  useEffect(() => {
    const refreshVoices = () => setVoices(window.speechSynthesis?.getVoices() || []);
    refreshVoices();
    window.speechSynthesis?.addEventListener('voiceschanged', refreshVoices);
    return () => { window.speechSynthesis?.removeEventListener('voiceschanged', refreshVoices); window.speechSynthesis?.cancel(); };
  }, []);

  function updateMessages(id: string, nextMessages: Message[]) {
    setConversations(previous => previous.map(chat => chat.id === id ? {
      ...chat,
      messages: nextMessages,
      updatedAt: Date.now(),
      title: chat.title || nextMessages.find(message => message.role === 'user')?.content.slice(0, 40) || ''
    } : chat).sort((a, b) => b.updatedAt - a.updatedAt));
  }
  function createChat() {
    const chat = newConversation();
    setConversations(previous => [chat, ...previous]);
    setActiveId(chat.id); setTab('chat'); setError(''); setInput('');
    window.speechSynthesis?.cancel();
  }
  function renameChat(chat: Conversation) {
    const title = window.prompt(t.rename, chat.title || t.chat);
    if (title?.trim()) setConversations(previous => previous.map(item => item.id === chat.id ? { ...item, title: title.trim() } : item));
  }
  function deleteChat(chat: Conversation) {
    if (!window.confirm(`${t.delete} “${chat.title || t.chat}”?`)) return;
    const remaining = conversations.filter(item => item.id !== chat.id);
    setConversations(remaining);
    if (activeId === chat.id) setActiveId(remaining[0]?.id || '');
  }
  function speak(value: string) {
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
  }
  function stopGeneration() {
    controllerRef.current?.abort(); controllerRef.current = null;
    window.speechSynthesis?.cancel(); setBusy(false); setSpeaking(false);
  }

  async function sendMessage(raw: string, regenerate = false) {
    const prompt = raw.trim();
    if ((!prompt && !regenerate) || busy) return;
    const chat = activeChat || newConversation();
    if (!activeChat) { setConversations(previous => [chat, ...previous]); setActiveId(chat.id); }
    const history = regenerate ? chat.messages.slice(0, -1) : [...chat.messages, { role: 'user' as const, content: prompt }];
    const previousMessage = history[history.length - 1];
    updateMessages(chat.id, regenerate ? history : [...history, { role: 'assistant', content: '' }]);
    setInput(''); setError(''); setBusy(true);
    const controller = new AbortController(); controllerRef.current = controller;
    try {
      const response = await fetch('/api/chat-stream', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: regenerate ? previousMessage?.content : prompt, history: regenerate ? history.slice(0, -1) : history, language }),
        signal: controller.signal
      });
      if (!response.ok || !response.body) {
        const result = await response.json().catch((): ApiError => ({})) as ApiError;
        throw new Error(result.error || 'AI service is unavailable.');
      }
      const reader = response.body.getReader(); const decoder = new TextDecoder();
      let buffer = ''; let answer = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n'); buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const event = JSON.parse(payload) as GeminiEvent;
            const parts = event.candidates?.[0]?.content?.parts;
            const chunk = parts?.map((part: GeminiPart) => part.text || '').join('') || '';
            answer += chunk;
            updateMessages(chat.id, [...history, { role: 'assistant', content: answer }]);
          } catch { /* Wait for the next complete server-sent event. */ }
        }
      }
      if (!answer) throw new Error('The AI returned an empty response.');
      if (autoVoice) speak(answer);
    } catch (reason) {
      if (!(reason instanceof Error) || reason.name !== 'AbortError') {
        setError(getError(reason, 'AI service is unavailable.'));
        setConversations(previous => previous.map(item => {
          const last = item.messages[item.messages.length - 1];
          return item.id === chat.id && last?.role === 'assistant' && !last.content ? { ...item, messages: item.messages.slice(0, -1) } : item;
        }));
      }
    } finally { controllerRef.current = null; setBusy(false); }
  }

  async function generateImage(event: FormEvent) {
    event.preventDefault();
    if (!imagePrompt.trim() || busy) return;
    setBusy(true); setError(''); setImageUrl('');
    try {
      const response = await fetch('/api/image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: imagePrompt.trim() }) });
      const result = await response.json() as { image?: string; error?: string };
      if (!response.ok || !result.image) throw new Error(result.error || 'Image generation failed.');
      setImageUrl(result.image);
    } catch (reason) { setError(getError(reason, 'Image generation failed.')); }
    finally { setBusy(false); }
  }
  async function authenticate(event: FormEvent) {
    event.preventDefault(); setError('');
    if (!supabaseUrl || !supabaseKey) { setError(`${t.authHint} Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.`); return; }
    try {
      const endpoint = registerMode ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password';
      const response = await fetch(`${supabaseUrl.replace(/\/$/, '')}${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: supabaseKey }, body: JSON.stringify({ email, password }) });
      const result = await response.json() as AuthResponse;
      if (!response.ok || !result.access_token || !result.user) throw new Error(result.error_description || result.msg || 'Authentication failed.');
      const nextSession: UserSession = { access_token: result.access_token, refresh_token: result.refresh_token, user: result.user };
      setSession(nextSession); localStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
    } catch (reason) { setError(getError(reason, 'Authentication failed.')); }
  }
  async function syncConversations() {
    if (!session || !supabaseUrl || !supabaseKey) return;
    setError('');
    try {
      const response = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/conversations?on_conflict=id`, {
        method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify(conversations.map(chat => ({ id: chat.id, user_id: session.user.id, messages: chat.messages, updated_at: new Date(chat.updatedAt).toISOString() })))
      });
      if (!response.ok) throw new Error('Cloud sync failed. Run supabase/schema.sql and check Supabase RLS.');
      setError('Cloud sync complete.');
    } catch (reason) { setError(getError(reason, 'Cloud sync failed.')); }
  }
  function startMicrophone() {
    const speechWindow = window as RecognitionWindow;
    const RecognitionAPI = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!RecognitionAPI) { setError('Speech recognition is not available in this browser.'); return; }
    const recognition = new RecognitionAPI(); recognition.lang = langTag; recognition.interimResults = false;
    recognition.onresult = (event: RecognitionEvent) => {
      const transcripts: string[] = [];
      for (let index = 0; index < event.results.length; index += 1) {
        const result = event.results[index]; if (result?.[0]?.transcript) transcripts.push(result[0].transcript);
      }
      const transcript = transcripts.join(' ');
      setInput(value => `${value}${value ? ' ' : ''}${transcript}`);
    };
    recognition.onend = () => setListening(false);
    recognition.onerror = () => { setListening(false); setError('Microphone input failed. Check browser permissions.'); };
    setListening(true); recognition.start();
  }

  return <main className={`dos-upgrade-page ${dark ? 'theme-dark' : 'theme-light'}`}>
    <header className="du-top"><button className="du-brand" onClick={() => setTab('chat')}><span><Bot size={20}/></span><b>DOS AI <i>2.0</i></b><small>● {language === 'kk' ? 'Дайын' : language === 'ru' ? 'Готов' : 'Online'}</small></button><div className="du-top-actions"><button title={dark ? 'Light theme' : 'Dark theme'} onClick={() => setDark(!dark)}>{dark ? <Sun size={18}/> : <Moon size={18}/>}</button><button onClick={createChat}><Plus size={17}/><span>{t.chat}</span></button></div></header>
    <div className="du-layout"><aside className="du-sidebar"><button className="du-new-chat" onClick={createChat}><Plus size={17}/>{t.chat}</button><div className="du-history-title">{t.history}</div><nav className="du-history">{conversations.map(chat => <div key={chat.id} className={`du-history-row ${chat.id === activeId ? 'active' : ''}`}><button className="du-history-select" onClick={() => { setActiveId(chat.id); setTab('chat'); }}>{chat.title || t.chat}</button><button title={t.rename} onClick={() => renameChat(chat)}><Pencil size={14}/></button><button title={t.delete} onClick={() => deleteChat(chat)}><Trash2 size={14}/></button></div>)}</nav><div className="du-sidebar-nav"><button className={tab === 'chat' ? 'selected' : ''} onClick={() => setTab('chat')}><Bot size={16}/>{t.chat}</button><button className={tab === 'image' ? 'selected' : ''} onClick={() => setTab('image')}><ImageIcon size={16}/>{t.image}</button><button className={tab === 'settings' ? 'selected' : ''} onClick={() => setTab('settings')}><Settings2 size={16}/>{t.settings}</button><button className={tab === 'account' ? 'selected' : ''} onClick={() => setTab('account')}><LogIn size={16}/>{t.account}</button></div><footer>Created by Жандос</footer></aside>
      <section className="du-main">
        {tab === 'chat' && <><div className="du-chat-scroll">{!messages.length && <div className="du-welcome"><Robot speaking={speaking}/><h1>{t.ready}</h1><p>DOS AI · {t.language}: {language.toUpperCase()}</p></div>}{messages.map((message, index) => <article className={`du-message ${message.role}`} key={`${activeId}-${index}`}><b>{message.role === 'assistant' ? 'DOS AI' : (session?.user.email || 'You')}</b><div><Markdown value={message.content}/></div>{message.role === 'assistant' && message.content && <div className="du-message-actions"><button onClick={() => void navigator.clipboard?.writeText(message.content)}><Copy size={14}/>{t.copy}</button><button onClick={() => speak(message.content)}><Volume2 size={14}/>{t.listen}</button>{index === messages.length - 1 && !busy && <button onClick={() => void sendMessage('', true)}><ArrowUp size={14}/>Regenerate</button>}</div>}</article>)}{busy && <div className="du-thinking"><span/><span/><span/> DOS AI</div>}<div ref={bottomRef}/></div><form className="du-composer" onSubmit={event => { event.preventDefault(); void sendMessage(input); }}><textarea value={input} onChange={event => setInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendMessage(input); } }} placeholder={t.prompt}/><div className="du-composer-bottom"><div><button type="button" title="Voice input" onClick={() => listening ? setListening(false) : startMicrophone()}>{listening ? <MicOff size={17}/> : <Mic size={17}/>}</button>{speaking && <button type="button" title={t.mute} onClick={() => { window.speechSynthesis.cancel(); setSpeaking(false); }}><VolumeX size={17}/></button>}</div>{busy ? <button type="button" className="du-stop" onClick={stopGeneration}>{t.stop}</button> : <button type="submit" className="du-send" disabled={!input.trim()} aria-label={t.send}><ArrowUp size={18}/></button>}</div></form></>}
        {tab === 'image' && <section className="du-content"><div className="du-section-title"><ImageIcon/><div><h2>{t.image}</h2><p>Gemini Imagen API · server-side key</p></div></div><form className="du-image-form" onSubmit={generateImage}><textarea value={imagePrompt} onChange={event => setImagePrompt(event.target.value)} placeholder={t.imagePrompt}/><button disabled={busy || !imagePrompt.trim()}>{busy ? 'Generating…' : <><Sparkles size={16}/>{t.generate}</>}</button></form>{imageUrl && <div className="du-generated"><img src={imageUrl} alt={imagePrompt}/><a href={imageUrl} download="dos-ai-image.png"><Download size={16}/>{t.download}</a></div>}</section>}
        {tab === 'settings' && <section className="du-content"><div className="du-section-title"><Settings2/><div><h2>{t.settings}</h2><p>DOS AI preferences</p></div></div><label className="du-setting">{t.language}<select value={language} onChange={event => setLanguage(event.target.value as Language)}><option value="kk">Қазақша</option><option value="ru">Русский</option><option value="en">English</option></select></label><label className="du-setting">{t.theme}<button type="button" onClick={() => setDark(!dark)}>{dark ? <Moon size={16}/> : <Sun size={16}/>}{dark ? 'Dark' : 'Light'}</button></label><label className="du-setting">{t.voice}<input type="checkbox" checked={autoVoice} onChange={event => setAutoVoice(event.target.checked)}/></label><label className="du-setting">Voice<select value={voiceName} onChange={event => setVoiceName(event.target.value)}><option value="">Default ({language.toUpperCase()})</option>{voices.filter(voice => voice.lang.toLowerCase().startsWith(language)).map(voice => <option key={voice.name} value={voice.name}>{voice.name}</option>)}</select></label></section>}
        {tab === 'account' && <section className="du-content"><div className="du-section-title"><LogIn/><div><h2>{t.account}</h2><p>{session?.user.email || t.authHint}</p></div></div>{session ? <><div className="du-profile"><div className="du-profile-avatar">{(session.user.email || 'D')[0].toUpperCase()}</div><div><b>{session.user.email}</b><small>Supabase Auth</small></div></div><button className="du-primary" onClick={() => void syncConversations()}><Check size={16}/>{t.sync}</button><button className="du-secondary" onClick={() => { setSession(null); localStorage.removeItem(SESSION_KEY); }}><LogOut size={16}/>{t.logout}</button></> : <form className="du-auth" onSubmit={authenticate}><label>{t.email}<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)}/></label><label>{t.password}<input type="password" autoComplete={registerMode ? 'new-password' : 'current-password'} minLength={8} required value={password} onChange={event => setPassword(event.target.value)}/></label><button className="du-primary">{registerMode ? t.register : t.login}</button><button type="button" className="du-text-button" onClick={() => setRegisterMode(!registerMode)}>{registerMode ? t.login : t.register}</button>{(!supabaseUrl || !supabaseKey) && <small>Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. Never use a service-role key here.</small>}</form>}</section>}
        {error && <div className="du-error" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss"><X size={15}/></button></div>}
      </section>
    </div>
  </main>;
}
