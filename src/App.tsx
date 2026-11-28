
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent
} from 'react';

import {
  ArrowDown, ArrowUp, Check, ChevronDown, Clock3, Globe2,
  Menu, MessageSquare, MoreHorizontal, Plus, Sparkles,
  Trash2, X, Camera, Volume2, VolumeX
} from 'lucide-react';

type Language = 'en' | 'ru' | 'kk';

type Message = {
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
};

type Conversation = {
  id: string;
  title: string;
  updatedAt: number;
  messages: Message[];
};

const STORAGE_KEY = 'dos-ai-conversations-v1';
const LANGUAGE_KEY = 'dos-ai-language-v1';

const copy = {
  en: {
    newChat: 'New chat',
    history: 'Your conversations',
    today: 'Today',
    yesterday: 'Yesterday',
    older: 'Previous 7 days',
    placeholder: 'Message DOS AI…',
    welcome: 'A little help goes a long way.',
    welcomeSub: 'What would you like to explore today?',
    prompt1: 'Help me plan my week',
    prompt2: 'Explain something complex simply',
    prompt3: 'Write a thoughtful message',
    prompt4: 'Give me fresh ideas',
    greeting: 'Hello! I’m DOS AI. What can I help you with today?',
    thinking: 'Thinking',
    emptyHistory: 'Your chats will show up here.',
    clear: 'Delete conversation',
    language: 'Language',
    auto: 'Auto detect',
    error: 'I couldn’t get a response just now. Please try again.',
    unavailable: 'The AI service is not configured yet. Add GEMINI_API_KEY in Render environment variables.',
    inputHint: 'AI can make mistakes. Check important information.',
    creator: 'I was created by Жандос!',
    menu: 'Open menu',
    deleteTitle: 'Delete this conversation?',
    deleteText: 'This will permanently remove this chat from this device.',
    cancel: 'Cancel',
    delete: 'Delete',
    online: 'Ready when you are',
    footer: 'Your conversations are saved on this device.',
    photo: 'Add photo',
    removePhoto: 'Remove photo',
    listen: 'Listen',
    stop: 'Stop voice'
  },
  ru: {
    newChat: 'Новый чат',
    history: 'Ваши разговоры',
    today: 'Сегодня',
    yesterday: 'Вчера',
    older: 'Последние 7 дней',
    placeholder: 'Напишите DOS AI…',
    welcome: 'Небольшая помощь — большой шаг.',
    welcomeSub: 'Что хотите узнать сегодня?',
    prompt1: 'Помоги спланировать неделю',
    prompt2: 'Объясни сложное простыми словами',
    prompt3: 'Напиши душевное сообщение',
    prompt4: 'Предложи свежие идеи',
    greeting: 'Привет! Я DOS AI. Чем могу помочь сегодня?',
    thinking: 'Думаю',
    emptyHistory: 'Здесь появятся ваши чаты.',
    clear: 'Удалить разговор',
    language: 'Язык',
    auto: 'Автоопределение',
    error: 'Не удалось получить ответ. Попробуйте ещё раз.',
    unavailable: 'ИИ-сервис ещё не настроен. Добавьте GEMINI_API_KEY в переменные окружения Render.',
    inputHint: 'ИИ может ошибаться. Проверяйте важную информацию.',
    creator: 'Меня создал Жандос!',
    menu: 'Открыть меню',
    deleteTitle: 'Удалить этот разговор?',
    deleteText: 'Этот чат будет безвозвратно удалён с устройства.',
    cancel: 'Отмена',
    delete: 'Удалить',
    online: 'Готов помочь',
    footer: 'Разговоры хранятся на этом устройстве.',
    photo: 'Добавить фото',
    removePhoto: 'Убрать фото',
    listen: 'Слушать',
    stop: 'Остановить'
  },
  kk: {
    newChat: 'Жаңа чат',
    history: 'Сөйлесулеріңіз',
    today: 'Бүгін',
    yesterday: 'Кеше',
    older: 'Соңғы 7 күн',
    placeholder: 'DOS AI-ға жазыңыз…',
    welcome: 'Кішкентай көмек — үлкен қадам.',
    welcomeSub: 'Бүгін нені зерттегіңіз келеді?',
    prompt1: 'Аптамды жоспарлауға көмектес',
    prompt2: 'Күрделі нәрсені оңай түсіндір',
    prompt3: 'Жылы хабарлама жаз',
    prompt4: 'Жаңа идеялар ұсын',
    greeting: 'Сәлем! Мен DOS AI-мын. Бүгін сізге қалай көмектесе аламын?',
    thinking: 'Ойланып жатырмын',
    emptyHistory: 'Чаттарыңыз осында көрсетіледі.',
    clear: 'Сөйлесуді жою',
    language: 'Тіл',
    auto: 'Автоматты анықтау',
    error: 'Жауап алу мүмкін болмады. Қайталап көріңіз.',
    unavailable: 'AI қызметі әлі бапталмаған. Render ортасына GEMINI_API_KEY қосыңыз.',
    inputHint: 'AI қателесуі мүмкін. Маңызды ақпаратты тексеріңіз.',
    creator: 'Мені Жандос жасаған!',
    menu: 'Мәзірді ашу',
    deleteTitle: 'Осы сөйлесуді жоясыз ба?',
    deleteText: 'Бұл чат құрылғыдан біржола жойылады.',
    cancel: 'Болдырмау',
    delete: 'Жою',
    online: 'Көмек беруге дайынмын',
    footer: 'Сөйлесулер осы құрылғыда сақталады.',
    photo: 'Фото қосу',
    removePhoto: 'Фотосуретті алып тастау',
    listen: 'Дауыстап оқу',
    stop: 'Дыбысты тоқтату'
  }
} satisfies Record<Language, Record<string, string>>;

function detectLanguage(): Language {
  const locale = navigator.language.toLowerCase();

  if (locale.startsWith('kk')) return 'kk';
  if (locale.startsWith('ru')) return 'ru';

  return 'en';
}

function readChats(): Conversation[] {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    return data ? JSON.parse(data) as Conversation[] : [];
  } catch {
    return [];
  }
}

function newConversation(): Conversation {
  return {
    id: crypto.randomUUID(),
    title: '',
    updatedAt: Date.now(),
    messages: []
  };
}

function dayGroup(timestamp: number, labels: Record<string, string>) {
  const now = new Date();
  const date = new Date(timestamp);

  if (date.toDateString() === now.toDateString()) return labels.today;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (date.toDateString() === yesterday.toDateString()) {
    return labels.yesterday;
  }

  const weekAgo = new Date(now);
  weekAgo.setDate(now.getDate() - 7);

  return date > weekAgo ? labels.older : 'older';
}

function cleanSpeechText(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[*_~#>|]/g, ' ')
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function Robot({ speaking = false }: { speaking?: boolean }) {
  return (
    <div className={`dos-robot ${speaking ? 'robot-speaking' : ''}`}>
      <div className="robot-aura" />

      <div className="robot-head">
        <div className="robot-antenna" />

        <div className="robot-face">
          <span className="robot-eye" />
          <span className="robot-eye" />
          <span className="robot-mouth" />
        </div>

        <div className="robot-ear robot-ear-left" />
        <div className="robot-ear robot-ear-right" />
      </div>

      <div className="robot-neck" />

      <div className="robot-body">
        <Sparkles size={20} />
      </div>

      <div className="robot-wave">
        <i /><i /><i /><i /><i />
      </div>
    </div>
  );
}

export default function App() {
  const [chats, setChats] = useState<Conversation[]>(readChats);

  const [activeId, setActiveId] = useState<string>(
    () => readChats()[0]?.id ?? ''
  );

  const [selectedLanguage, setSelectedLanguage] = useState<Language | 'auto'>(() => {
    try {
      return (localStorage.getItem(LANGUAGE_KEY) as Language | null) ?? 'auto';
    } catch {
      return 'auto';
    }
  });

  const language: Language =
    selectedLanguage === 'auto' ? detectLanguage() : selectedLanguage;

  const t = copy[language];

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [speaking, setSpeaking] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const activeChat = chats.find((chat) => chat.id === activeId);
  const messages = activeChat?.messages ?? [];

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(chats));
  }, [chats]);

  useEffect(() => {
    localStorage.setItem(LANGUAGE_KEY, selectedLanguage);
  }, [selectedLanguage]);

  useEffect(() => {
    if (messages.length) {
      endRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'end'
      });
    }
  }, [messages.length, loading]);

  useEffect(() => {
    return () => {
      window.speechSynthesis?.cancel();
    };
  }, []);

  function speakText(text: string) {
    if (!('speechSynthesis' in window)) {
      setError('Бұл браузер дауыстап оқуды қолдамайды.');
      return;
    }

    const cleanText = cleanSpeechText(text);

    if (!cleanText) return;

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(cleanText);

    utterance.lang =
      language === 'kk'
        ? 'kk-KZ'
        : language === 'ru'
          ? 'ru-RU'
          : 'en-US';

    utterance.rate = 0.95;
    utterance.pitch = 1.05;

    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);

    window.speechSynthesis.speak(utterance);
  }

  function stopSpeaking() {
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }

  function createChat() {
    stopSpeaking();

    const chat = newConversation();

    setChats((previous) => [chat, ...previous]);
    setActiveId(chat.id);
    setInput('');
    setPhoto(null);
    setPhotoPreview('');
    setError('');
    setSidebarOpen(false);

    textareaRef.current?.focus();
  }

  function selectChat(id: string) {
    stopSpeaking();
    setActiveId(id);
    setError('');
    setSidebarOpen(false);
  }

  function removeChat(id: string) {
    const remaining = chats.filter((chat) => chat.id !== id);

    setChats(remaining);

    if (activeId === id) {
      setActiveId(remaining[0]?.id ?? '');
    }

    setDeleteId(null);
  }

  function addMessage(id: string, message: Message) {
    setChats((previous) =>
      previous
        .map((chat) =>
          chat.id === id
            ? {
                ...chat,
                title:
                  chat.title ||
                  (message.role === 'user'
                    ? message.content.slice(0, 42)
                    : chat.title),
                updatedAt: Date.now(),
                messages: [...chat.messages, message]
              }
            : chat
        )
        .sort((a, b) => b.updatedAt - a.updatedAt)
    );
  }

  function fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = () => {
        const result = String(reader.result);
        resolve(result.split(',')[1] || '');
      };

      reader.onerror = () => reject(
        new Error('Фотоны оқу мүмкін болмады.')
      );

      reader.readAsDataURL(file);
    });
  }

  function choosePhoto(file?: File) {
    if (!file) return;

    const allowed = ['image/jpeg', 'image/png', 'image/webp'];

    if (!allowed.includes(file.type)) {
      setError('JPEG, PNG немесе WebP форматындағы фото таңдаңыз.');
      return;
    }

    if (file.size > 7 * 1024 * 1024) {
      setError('Фото көлемі 7 МБ-тан аспауы керек.');
      return;
    }

    if (photoPreview) {
      URL.revokeObjectURL(photoPreview);
    }

    setPhoto(file);
    setPhotoPreview(URL.createObjectURL(file));
    setError('');
  }

  function removePhoto() {
    if (photoPreview) {
      URL.revokeObjectURL(photoPreview);
    }

    setPhoto(null);
    setPhotoPreview('');

    if (fileRef.current) {
      fileRef.current.value = '';
    }
  }

  async function sendMessage(raw: string) {
    const text = raw.trim();

    if ((!text && !photo) || loading) return;

    const attachedPhoto = photo;

    const messageText =
      text ||
      (language === 'kk'
        ? 'Осы фотосуретті талдап бер.'
        : language === 'ru'
          ? 'Проанализируй это фото.'
          : 'Please analyze this photo.');

    let chat = activeChat;

    if (!chat) {
      chat = newConversation();

      setChats((previous) => [chat!, ...previous]);
      setActiveId(chat.id);
    }

    const targetId = chat.id;

    const userMessage: Message = {
      role: 'user',
      content: messageText,
      createdAt: Date.now()
    };

    const history = [...chat.messages, userMessage];

    addMessage(targetId, userMessage);

    setInput('');
    setError('');
    setLoading(true);
    removePhoto();

    try {
      let image:
        | { data: string; mimeType: string }
        | undefined;

      if (attachedPhoto) {
        image = {
          data: await fileToBase64(attachedPhoto),
          mimeType: attachedPhoto.type
        };
      }

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          message: messageText,
          history: history.slice(-24).map(({ role, content }) => ({
            role,
            content
          })),
          language,
          ...(image ? { image } : {})
        })
      });

      const result = await response.json() as {
        reply?: string;
        error?: string;
        code?: string;
      };

      if (!response.ok) {
        throw new Error(
          result.code === 'NOT_CONFIGURED'
            ? t.unavailable
            : result.error || t.error
        );
      }

      if (!result.reply) {
        throw new Error(t.error);
      }

      addMessage(targetId, {
        role: 'assistant',
        content: result.reply,
        createdAt: Date.now()
      });

      speakText(result.reply);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : t.error
      );
    } finally {
      setLoading(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void sendMessage(input);
  }

  function handleKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendMessage(input);
    }
  }

  const groupedChats = chats.reduce<Record<string, Conversation[]>>(
    (groups, chat) => {
      const key = dayGroup(chat.updatedAt, t);
      (groups[key] ??= []).push(chat);
      return groups;
    },
    {}
  );

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <button
          className="scrim"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-top">
          <a
            className="brand"
            href="#"
            aria-label="DOS AI home"
            onClick={(event) => {
              event.preventDefault();
              createChat();
            }}
          >
            <span className="brand-mark">
              <Sparkles size={18} strokeWidth={2.2} />
            </span>

            <span>
              DOS<span className="brand-light"> AI</span>
            </span>
          </a>

          <button
            className="icon-button sidebar-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <X size={19} />
          </button>
        </div>

        <button className="new-chat" onClick={createChat}>
          <Plus size={18} />
          <span>{t.newChat}</span>
          <span className="shortcut">⌘ K</span>
        </button>

        <div className="history-heading">
          <span>{t.history}</span>
          <Clock3 size={15} />
        </div>

        <nav className="chat-list" aria-label={t.history}>
          {Object.entries(groupedChats).map(([group, groupChats]) => (
            <section key={group} className="chat-group">
              <div className="group-label">
                {group === 'older' ? t.older : group}
              </div>

              {groupChats.map((chat) => (
                <div
                  key={chat.id}
                  className={`chat-row ${
                    chat.id === activeId ? 'chat-row-active' : ''
                  }`}
                >
                  <button
                    className="chat-select"
                    onClick={() => selectChat(chat.id)}
                    title={chat.title || t.newChat}
                  >
                    <MessageSquare size={15} />
                    <span>{chat.title || t.newChat}</span>
                  </button>

                  <button
                    className="chat-delete"
                    aria-label={t.clear}
                    onClick={() => setDeleteId(chat.id)}
                  >
                    <MoreHorizontal size={17} />
                  </button>
                </div>
              ))}
            </section>
          ))}

          {!chats.length && (
            <div className="history-empty">{t.emptyHistory}</div>
          )}
        </nav>

        <div className="sidebar-bottom">
          <div className="creator-note">
            <span className="creator-icon">
              <Sparkles size={14} />
            </span>

            <span>{t.creator}</span>
          </div>

          <div className="local-note">
            <span className="status-dot" />
            {t.footer}
          </div>

          <div className="language-wrap">
            <button
              className="language-button"
              onClick={() => setLanguageOpen((open) => !open)}
              aria-expanded={languageOpen}
            >
              <Globe2 size={16} />
              <span>{t.language}</span>

              <span className="language-value">
                {selectedLanguage === 'auto'
                  ? t.auto
                  : selectedLanguage.toUpperCase()}
              </span>

              <ChevronDown size={14} />
            </button>

            {languageOpen && (
              <div className="language-menu">
                {(['auto', 'en', 'ru', 'kk'] as const).map((value) => (
                  <button
                    key={value}
                    onClick={() => {
                      setSelectedLanguage(value);
                      setLanguageOpen(false);
                    }}
                  >
                    <span>
                      {value === 'auto'
                        ? t.auto
                        : {
                            en: 'English',
                            ru: 'Русский',
                            kk: 'Қазақша'
                          }[value]}
                    </span>

                    {value === selectedLanguage && (
                      <Check size={15} />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <button
            className="icon-button mobile-menu"
            onClick={() => setSidebarOpen(true)}
            aria-label={t.menu}
          >
            <Menu size={21} />
          </button>

          <div className="mobile-brand">
            <span className="brand-mark">
              <Sparkles size={16} />
            </span>
            DOS<span className="brand-light"> AI</span>
          </div>

          <div className="topbar-status">
            <span className="status-dot" />
            {t.online}
          </div>

          <button className="top-new-chat" onClick={createChat}>
            <Plus size={16} />
            <span>{t.newChat}</span>
          </button>
        </header>

        {!sidebarOpen && (
          <div className="floating-robot" aria-label="DOS AI robot">
            <div className="floating-robot-art">
              <Robot speaking={speaking} />
            </div>

            <span>{speaking ? t.stop : 'DOS AI'}</span>
          </div>
        )}

        <div
          className={`conversation-scroll ${
            messages.length ? 'has-messages' : ''
          }`}
          onScroll={(event) => {
            setScrolled(event.currentTarget.scrollTop > 80);
          }}
        >
          {!messages.length ? (
            <section className="welcome-area">
              <div className="eyebrow">
                <span /> DOS AI <span />
              </div>

              <h1>{t.welcome}</h1>
              <p className="welcome-subtitle">{t.welcomeSub}</p>

              <div className="suggestion-grid">
                {[t.prompt1, t.prompt2, t.prompt3, t.prompt4].map(
                  (prompt, index) => (
                    <button
                      key={prompt}
                      className="suggestion-card"
                      onClick={() => void sendMessage(prompt)}
                    >
                      <span className={`suggestion-icon suggestion-${index}`}>
                        <Sparkles size={16} />
                      </span>

                      <span>{prompt}</span>
                      <ArrowUp size={15} className="suggestion-arrow" />
                    </button>
                  )
                )}
              </div>
            </section>
          ) : (
            <section className="message-list" aria-live="polite">
              {messages.map((message, index) => (
                <article
                  key={`${message.createdAt}-${index}`}
                  className={`message message-${message.role}`}
                >
                  <div className="message-avatar">
                    {message.role === 'assistant' ? (
                      <span className="avatar-mark">
                        <Sparkles size={14} />
                      </span>
                    ) : (
                      <span className="user-avatar">
                        {language === 'kk' ? 'С' : 'Я'}
                      </span>
                    )}
                  </div>

                  <div className="message-body">
                    <div className="message-name">
                      {message.role === 'assistant'
                        ? 'DOS AI'
                        : language === 'ru'
                          ? 'Вы'
                          : language === 'kk'
                            ? 'Сіз'
                            : 'You'}
                    </div>

                    <div className="message-content">
                      {message.content}
                    </div>

                    {message.role === 'assistant' && (
                      <button
                        className="voice-button"
                        onClick={() => speakText(message.content)}
                        aria-label={t.listen}
                        title={t.listen}
                      >
                        <Volume2 size={16} />
                        {t.listen}
                      </button>
                    )}
                  </div>
                </article>
              ))}

              {loading && (
                <article className="message message-assistant">
                  <div className="message-avatar">
                    <span className="avatar-mark">
                      <Sparkles size={14} />
                    </span>
                  </div>

                  <div className="message-body">
                    <div className="message-name">DOS AI</div>

                    <div className="typing-indicator">
                      <span /><span /><span />
                      <em>{t.thinking}</em>
                    </div>
                  </div>
                </article>
              )}

              {error && (
                <div className="error-banner" role="alert">
                  <span>{error}</span>

                  <button
                    onClick={() => setError('')}
                    aria-label="Dismiss"
                  >
                    <X size={16} />
                  </button>
                </div>
              )}

              <div ref={endRef} />
            </section>
          )}
        </div>

        {scrolled && messages.length > 3 && (
          <button
            className="scroll-bottom"
            onClick={() =>
              endRef.current?.scrollIntoView({ behavior: 'smooth' })
            }
            aria-label="Scroll to latest"
          >
            <ArrowDown size={17} />
          </button>
        )}

        <footer className="composer-area">
          <form className="composer" onSubmit={submit}>
            {photoPreview && (
              <div className="photo-preview">
                <img src={photoPreview} alt="Selected photo preview" />

                <button
                  type="button"
                  onClick={removePhoto}
                  aria-label={t.removePhoto}
                  title={t.removePhoto}
                >
                  <X size={16} />
                </button>
              </div>
            )}

            <textarea
              ref={textareaRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleKey}
              placeholder={t.placeholder}
              rows={1}
              aria-label={t.placeholder}
              disabled={loading}
            />

            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              onChange={(event) =>
                choosePhoto(event.target.files?.[0])
              }
            />

            <div className="composer-bottom">
              <div className="composer-tools">
                <button
                  type="button"
                  className="photo-button"
                  onClick={() => fileRef.current?.click()}
                  disabled={loading}
                  aria-label={t.photo}
                  title={t.photo}
                >
                  <Camera size={18} />
                  <span>{t.photo}</span>
                </button>

                {speaking && (
                  <button
                    type="button"
                    className="voice-button"
                    onClick={stopSpeaking}
                    title={t.stop}
                  >
                    <VolumeX size={16} />
                    {t.stop}
                  </button>
                )}
              </div>

              <span className="composer-hint">{t.inputHint}</span>

              <button
                type="submit"
                className={`send-button ${
                  input.trim() || photo ? 'send-ready' : ''
                }`}
                disabled={(!input.trim() && !photo) || loading}
                aria-label="Send message"
              >
                {loading
                  ? <span className="send-spinner" />
                  : <ArrowUp size={19} strokeWidth={2.4} />}
              </button>
            </div>
          </form>

          <div className="powered-note">
            <span className="powered-dot" />
            DOS AI
            <span className="powered-divider">·</span>
            {t.creator}
          </div>
        </footer>
      </main>

      {deleteId && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => setDeleteId(null)}
        >
          <section
            className="delete-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="delete-icon">
              <Trash2 size={20} />
            </div>

            <h2 id="delete-title">{t.deleteTitle}</h2>
            <p>{t.deleteText}</p>

            <div className="modal-actions">
              <button onClick={() => setDeleteId(null)}>
                {t.cancel}
              </button>

              <button
                className="confirm-delete"
                onClick={() => removeChat(deleteId)}
              >
                {t.delete}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
