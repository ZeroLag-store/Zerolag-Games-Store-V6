import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  MessageSquare,
  X,
  Send,
  Bot,
  User,
  Sparkles,
  Minus,
  Maximize2,
  Ticket,
  HelpCircle,
  PhoneCall,
  CheckCircle2,
  ArrowLeft,
  ChevronRight,
} from 'lucide-react';
import { db, auth } from '../firebase';
import { collection, addDoc, updateDoc, doc, onSnapshot, query, getDocs, where } from 'firebase/firestore';
import { useAuth } from '../App';
import { useLanguage } from '../contexts/LanguageContext';
import { apiService } from '../lib/apiService';

interface Message {
  id: string;
  role: 'user' | 'bot';
  content: string;
}

interface SupportTicket {
  id: string;
  category: string;
  priority: 'Low' | 'Medium' | 'High';
  email: string;
  description: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'SOLVED';
  replies?: any[];
  createdAt: string;
}

export default function AISupportHub() {
  const { storeSettings, compareList = [] } = useAuth();
  const { language, isRTL } = useLanguage();
  const isAr = language === 'ar';

  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [activeTab, setActiveTab] = useState<'ai' | 'ticket' | 'faq' | 'whatsapp'>('ai');

  // Listen to external toggle/open triggers
  useEffect(() => {
    const handleToggle = () => {
      setIsOpen(prev => !prev);
      setIsMinimized(false);
    };
    const handleOpen = () => {
      setIsOpen(true);
      setIsMinimized(false);
    };
    window.addEventListener('toggle-support-hub', handleToggle);
    window.addEventListener('open-support-hub', handleOpen);
    (window as any).openSupportHub = handleOpen;
    return () => {
      window.removeEventListener('toggle-support-hub', handleToggle);
      window.removeEventListener('open-support-hub', handleOpen);
      delete (window as any).openSupportHub;
    };
  }, []);

  // Tab AI Chat states
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      role: 'bot',
      content: isAr
        ? 'مرحباً بك في دعم ZeroLag! كيف يمكنني مساعدتك اليوم؟'
        : 'Welcome to ZeroLag Support! How can I assist your gaming experience today?',
    },
  ]);
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Tab Ticket States
  const [ticketCategory, setTicketCategory] = useState('Account Allocation');
  const [ticketPriority, setTicketPriority] = useState<'Low' | 'Medium' | 'High'>('Medium');
  const [ticketEmail, setTicketEmail] = useState(auth.currentUser?.email || '');
  const [ticketDesc, setTicketDesc] = useState('');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [ticketSubmitted, setTicketSubmitted] = useState(false);

  // Conversational view for individual tickets
  const [selectedTicket, setSelectedTicket] = useState<any | null>(null);
  const [ticketReplyText, setTicketReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  // Real-time synchronization of customer filed tickets direct from Firestore
  useEffect(() => {
    const uid = auth.currentUser?.uid;

    if (uid) {
      const qTickets = query(collection(db, 'support_tickets'), where('userId', '==', uid));
      const unsub = onSnapshot(
        qTickets,
        (snap) => {
          const list = snap.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() })) as any[];
          setTickets(list);

          if (selectedTicket) {
            const updatedDetail = list.find(t => t.id === selectedTicket.id);
            if (updatedDetail) setSelectedTicket(updatedDetail);
          }
        },
        (err) => {
          console.warn('Realtime support tickets snapshot load note: ', err);
        }
      );

      return () => unsub();
    } else {
      setTickets([]);
    }
  }, [ticketEmail, auth.currentUser?.uid, selectedTicket?.id]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (activeTab === 'ai') {
      scrollToBottom();
    }
  }, [messages, isLoading, activeTab]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMsg: Message = { id: Date.now().toString(), role: 'user', content: input };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
      const data = await apiService.sendSupportMessage(
        input.trim(),
        messages.map(m => ({ role: m.role, content: m.content }))
      );

      const botReply =
        data?.reply ||
        'I have received your inquiry. How else can I assist you with ZeroLag Games Store products or activation today?';
      const botMsg: Message = { id: (Date.now() + 1).toString(), role: 'bot', content: botReply };
      setMessages(prev => [...prev, botMsg]);
    } catch (err) {
      console.error('Support chat error:', err);
      setTimeout(() => {
        setMessages(prev => [
          ...prev,
          {
            id: (Date.now() + 1).toString(),
            role: 'bot',
            content:
              'Thank you for reaching out! For immediate priority support, you can also contact our team directly via WhatsApp at 01114763125.',
          },
        ]);
      }, 400);
    } finally {
      setIsLoading(false);
    }
  };

  const handleTicketSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketEmail.trim() || !ticketDesc.trim()) return;

    try {
      const ticketId = 'ZL-' + Math.floor(100000 + Math.random() * 900000);
      await addDoc(collection(db, 'support_tickets'), {
        id: ticketId,
        category: ticketCategory,
        priority: ticketPriority,
        email: ticketEmail.trim(),
        description: ticketDesc.trim(),
        status: 'PENDING',
        replies: [],
        createdAt: new Date().toISOString(),
        userId: auth.currentUser?.uid || null,
      });

      let cachedIDs: string[] = [];
      try {
        const saved = localStorage.getItem('zl_support_ticket_ids');
        if (saved) cachedIDs = JSON.parse(saved);
      } catch (_) {}
      cachedIDs.push(ticketId);
      localStorage.setItem('zl_support_ticket_ids', JSON.stringify(cachedIDs));

      setTicketSubmitted(true);
      setTicketDesc('');
      setTimeout(() => {
        setTicketSubmitted(false);
      }, 4000);
    } catch (err) {
      console.error('Failed to lodge support ticket: ', err);
    }
  };

  const handleSendTicketReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketReplyText.trim() || !selectedTicket) return;

    setSendingReply(true);
    try {
      const q = query(collection(db, 'support_tickets'), where('id', '==', selectedTicket.id));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const docRef = doc(db, 'support_tickets', snap.docs[0].id);
        const currentReplies = selectedTicket.replies || [];
        const newReply = {
          sender: 'customer',
          message: ticketReplyText.trim(),
          timestamp: new Date().toISOString(),
        };
        await updateDoc(docRef, {
          replies: [...currentReplies, newReply],
        });
        setTicketReplyText('');
      }
    } catch (err) {
      console.error('Failed to post candidate reply: ', err);
    } finally {
      setSendingReply(false);
    }
  };

  const handleWhatsAppRedirect = () => {
    const waVal = storeSettings?.whatsApp || '01114763125';
    const cleanWaVal = waVal.startsWith('0')
      ? '2' + waVal
      : waVal.startsWith('+')
      ? waVal.slice(1)
      : '2' + waVal;
    const textMsg = encodeURIComponent(
      'Hello Zerolag Egypt! I require assistance regarding digital slots on my account...'
    );
    window.open(`https://wa.me/${cleanWaVal}?text=${textMsg}`, '_blank');
  };

  const faqs = [
    {
      q: isAr ? 'كيف أفعل الحساب على جهاز PlayStation؟' : 'How do I activate the shared slot on my console?',
      a: isAr
        ? 'انتقل إلى الإعدادات > المستخدمون والحسابات > إضافة مستخدم، أدخل بيانات الحساب ثم فعّل ميزة مشاركة الجهاز واللعب بدون إنترنت.'
        : 'Go to Console Settings > User Accounts > Add User. Input the credentials provided in your receipts dashboard, then activate Console Sharing / Primary.',
    },
    {
      q: isAr ? 'هل يمكنني اللعب بحسابي الشخصي؟' : 'Can I play on my personal profile?',
      a: isAr
        ? 'نعم، مع باقة الأساسي (Primary) تلعب من حسابك الشخصي مع كامل التقدم والجوائز.'
        : 'Yes, if purchased as a Primary slot, you can play using your standard personal account. Do not share credentials or modify security settings.',
    },
    {
      q: isAr ? 'ماذا يشمل ضمان السنة الكاملة؟' : 'What does the 1-Year Warranty cover?',
      a: isAr
        ? 'يشمل استعادة التراخيص وتحديث البيانات واستبدال الحساب في حال وجود أي مشكلة تقنية.'
        : 'Covers complete lock recovery, license refreshes, and prompt slot replacements for technical issues.',
    },
    {
      q: isAr ? 'كم تستغرق مدة الحجز؟' : 'How long can I reserve a slot?',
      a: isAr
        ? 'تبقى الحجوزات نشطة لمدة 24 ساعة قبل الإلغاء التلقائي.'
        : 'Standard reservations remain active for 24 hours before automatically expiring.',
    },
  ];

  return (
    <div
      className={`fixed ${
        compareList.length > 0 ? 'bottom-[118px] sm:bottom-[104px]' : 'bottom-4 sm:bottom-6'
      } end-4 sm:end-6 z-[999]`}
    >
      <AnimatePresence>
        {!isOpen && (
          <motion.button
            type="button"
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            onClick={() => setIsOpen(true)}
            aria-label={isAr ? 'فتح مركز الدعم' : 'Open customer support'}
            className="relative w-13 h-13 sm:w-14 sm:h-14 bg-[#00F0FF] text-[#0B0B0F] rounded-full shadow-[0_8px_28px_rgba(0,240,255,0.35)] flex items-center justify-center hover:scale-105 transition-transform"
          >
            <MessageSquare size={22} />
            <span className="absolute -top-0.5 -end-0.5 px-1.5 py-0.5 bg-[#6C5CE7] rounded-full border-2 border-[#0B0B0F] text-[8px] font-black text-white leading-none">
              AI
            </span>
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.94 }}
            className={`bg-[#0d0e12] border border-white/10 rounded-2xl sm:rounded-3xl shadow-[0_20px_50px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col transition-all duration-300 ${
              isMinimized
                ? 'h-16 w-72'
                : 'h-[min(580px,calc(100dvh-5.5rem))] w-[min(390px,calc(100vw-2rem))]'
            }`}
          >
            {/* Header */}
            <div className="p-4 sm:p-5 bg-[#151619] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#00F0FF]/10 flex items-center justify-center text-[#00F0FF] shrink-0">
                  <Bot size={18} />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-black uppercase tracking-tight text-white truncate">
                    {isAr ? 'مركز دعم' : 'ZEROLAG'}{' '}
                    <span className="text-[#00F0FF]">{isAr ? 'ZeroLag' : 'SUPPORT'}</span>
                  </h4>
                  <div className="flex items-center gap-1.5">
                    <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full shrink-0" />
                    <span className="text-[10px] text-gray-400 font-semibold truncate">
                      {isAr ? 'متاح للمساعدة' : 'Support Online'}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsMinimized(!isMinimized)}
                  aria-label={isMinimized ? 'Expand support' : 'Minimize support'}
                  className="w-9 h-9 flex items-center justify-center hover:bg-white/5 rounded-lg text-gray-400 hover:text-white transition-colors"
                >
                  {isMinimized ? <Maximize2 size={15} /> : <Minus size={15} />}
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close support"
                  className="w-9 h-9 flex items-center justify-center hover:bg-white/5 rounded-lg text-gray-400 hover:text-white transition-colors"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {!isMinimized && (
              <>
                {/* Navigation Tabs */}
                <div className="flex items-center justify-between border-b border-white/10 bg-[#111216] px-3 sm:px-4 py-2 text-[11px] font-bold uppercase tracking-wider overflow-x-auto scrollbar-hide gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('ai')}
                    className={`pb-1 px-1.5 transition-colors flex items-center gap-1 whitespace-nowrap ${
                      activeTab === 'ai'
                        ? 'text-[#00F0FF] border-b-2 border-[#00F0FF]'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    <MessageSquare size={12} /> {isAr ? 'محادثة' : 'Chat'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('ticket')}
                    className={`pb-1 px-1.5 transition-colors flex items-center gap-1 whitespace-nowrap ${
                      activeTab === 'ticket'
                        ? 'text-[#00F0FF] border-b-2 border-[#00F0FF]'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    <Ticket size={12} /> {isAr ? 'التذاكر' : 'Tickets'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('whatsapp')}
                    className={`pb-1 px-1.5 transition-colors flex items-center gap-1 whitespace-nowrap ${
                      activeTab === 'whatsapp'
                        ? 'text-[#00F0FF] border-b-2 border-[#00F0FF]'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    <PhoneCall size={12} /> WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('faq')}
                    className={`pb-1 px-1.5 transition-colors flex items-center gap-1 whitespace-nowrap ${
                      activeTab === 'faq'
                        ? 'text-[#00F0FF] border-b-2 border-[#00F0FF]'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    <HelpCircle size={12} /> {isAr ? 'الأسئلة' : 'FAQ'}
                  </button>
                </div>

                {/* Tab content area */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-5 scrollbar-hide flex flex-col min-h-0">
                  {activeTab === 'ai' && (
                    <div className="space-y-4 flex-1 flex flex-col justify-between min-h-0">
                      <div className="space-y-4 flex-1 overflow-y-auto pe-1">
                        {messages.map((m) => (
                          <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                            <div
                              className={`max-w-[85%] flex gap-2.5 ${
                                m.role === 'user' ? 'flex-row-reverse' : ''
                              }`}
                            >
                              <div
                                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                  m.role === 'user'
                                    ? 'bg-[#6C5CE7] text-white'
                                    : 'bg-white/5 text-[#00F0FF]'
                                }`}
                              >
                                {m.role === 'user' ? <User size={14} /> : <Bot size={14} />}
                              </div>
                              <div
                                className={`p-3 rounded-2xl text-xs font-medium leading-relaxed ${
                                  m.role === 'user'
                                    ? 'bg-[#6C5CE7] text-white rounded-te-none'
                                    : 'bg-white/5 text-gray-200 border border-white/10 rounded-ts-none'
                                }`}
                              >
                                {m.content}
                              </div>
                            </div>
                          </div>
                        ))}
                        {isLoading && (
                          <div className="flex justify-start">
                            <div className="flex gap-2.5 items-center text-gray-400">
                              <div className="w-7 h-7 rounded-lg bg-white/5 flex items-center justify-center">
                                <Sparkles size={14} className="animate-spin text-[#00F0FF]" />
                              </div>
                              <span className="text-xs font-semibold">
                                {isAr ? 'جاري التحقق...' : 'Thinking...'}
                              </span>
                            </div>
                          </div>
                        )}
                        <div ref={messagesEndRef} />
                      </div>

                      <form onSubmit={handleSend} className="pt-3 border-t border-white/10 shrink-0">
                        <div className="relative">
                          <input
                            placeholder={isAr ? 'اكتب سؤالك هنا...' : 'Ask a question...'}
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            className="w-full bg-white/5 border border-white/10 rounded-xl py-3 ps-4 pe-12 text-white placeholder:text-gray-500 focus:outline-none focus:border-[#00F0FF]/60 transition-all text-xs font-medium text-start"
                          />
                          <button
                            type="submit"
                            disabled={!input.trim() || isLoading}
                            aria-label={isAr ? 'إرسال' : 'Send message'}
                            className="absolute end-2.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-[#00F0FF] disabled:text-gray-600 transition-colors"
                          >
                            <Send size={16} className={isRTL ? 'rotate-180' : ''} />
                          </button>
                        </div>
                      </form>
                    </div>
                  )}

                  {activeTab === 'ticket' &&
                    (selectedTicket ? (
                      <div className="space-y-4">
                        <button
                          type="button"
                          onClick={() => setSelectedTicket(null)}
                          className="flex items-center gap-2 text-xs font-bold text-gray-400 hover:text-white pb-1"
                        >
                          <ArrowLeft size={14} className={isRTL ? 'rotate-180' : ''} />
                          <span>{isAr ? 'العودة إلى التذاكر' : 'Back to Tickets'}</span>
                        </button>

                        <div className="p-4 bg-white/5 rounded-2xl border border-white/10 space-y-2">
                          <div className="flex justify-between items-center text-xs gap-2">
                            <span className="font-bold text-[#00F0FF]">{selectedTicket.category}</span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                selectedTicket.status === 'PENDING'
                                  ? 'bg-amber-500/15 text-amber-400'
                                  : selectedTicket.status === 'IN_PROGRESS'
                                  ? 'bg-blue-500/15 text-blue-400'
                                  : 'bg-emerald-500/15 text-emerald-400'
                              }`}
                            >
                              {selectedTicket.status}
                            </span>
                          </div>

                          <div className="text-[11px] text-gray-400 font-mono">
                            {selectedTicket.id} &bull; {selectedTicket.priority || 'Medium'}
                          </div>

                          <p className="text-xs text-white leading-relaxed bg-black/40 p-3 rounded-xl border border-white/5 whitespace-pre-wrap">
                            {selectedTicket.description}
                          </p>
                        </div>

                        <div className="space-y-2 max-h-[180px] overflow-y-auto pe-1">
                          <span className="text-[10px] text-gray-400 uppercase font-bold tracking-wider block">
                            {isAr ? 'الردود' : 'Replies'}
                          </span>
                          {!selectedTicket.replies || selectedTicket.replies.length === 0 ? (
                            <div className="text-center py-5 bg-black/20 rounded-xl border border-white/5 text-xs text-gray-500">
                              {isAr ? 'بانتظار رد فريق الدعم.' : 'Awaiting support response.'}
                            </div>
                          ) : (
                            selectedTicket.replies.map((rep: any, idx: number) => (
                              <div
                                key={idx}
                                className={`p-3 rounded-xl border max-w-[85%] text-xs leading-relaxed ${
                                  rep.sender === 'customer'
                                    ? 'bg-white/5 border-white/10 ms-auto text-end'
                                    : 'bg-[#00F0FF]/5 border-[#00F0FF]/15 me-auto text-start'
                                }`}
                              >
                                <span className="text-[10px] text-gray-400 font-bold block mb-1">
                                  {rep.sender === 'customer'
                                    ? isAr
                                      ? 'أنت'
                                      : 'You'
                                    : 'ZeroLag Support'}
                                </span>
                                <p className="text-white whitespace-pre-wrap">{rep.message}</p>
                              </div>
                            ))
                          )}
                        </div>

                        <form onSubmit={handleSendTicketReply} className="pt-2 border-t border-white/10 flex gap-2">
                          <input
                            placeholder={isAr ? 'اكتب رداً...' : 'Add a reply...'}
                            value={ticketReplyText}
                            onChange={(e) => setTicketReplyText(e.target.value)}
                            className="flex-1 bg-[#101114] border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white placeholder:text-gray-500 focus:outline-none focus:border-[#00F0FF]/40"
                          />
                          <button
                            type="submit"
                            disabled={!ticketReplyText.trim() || sendingReply}
                            className="px-4 bg-[#00F0FF] text-[#0B0B0F] text-xs font-bold rounded-xl disabled:bg-gray-700 disabled:text-gray-500"
                          >
                            {isAr ? 'إرسال' : 'Send'}
                          </button>
                        </form>
                      </div>
                    ) : (
                      <div className="space-y-5">
                        <div className="p-3.5 bg-white/5 rounded-xl border border-white/10">
                          <span className="text-xs font-bold text-[#00F0FF]">
                            {isAr ? 'فتح تذكرة دعم' : 'Support Ticket'}
                          </span>
                          <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                            {isAr
                              ? 'أرسل طلب دعم مباشر وسيتواصل معك فريقنا قريباً.'
                              : 'Submit an inquiry directly to our customer operations team.'}
                          </p>
                        </div>

                        <AnimatePresence>
                          {ticketSubmitted && (
                            <motion.div
                              initial={{ scale: 0.94, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              className="p-3.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl flex items-center gap-3"
                            >
                              <CheckCircle2 className="text-emerald-400 shrink-0" size={18} />
                              <div className="text-xs">
                                <span className="font-bold text-white block">
                                  {isAr ? 'تم تسجيل التذكرة' : 'Ticket Submitted'}
                                </span>
                                <p className="text-gray-400">
                                  {isAr
                                    ? 'سيتواصل معك فريق الدعم قريباً.'
                                    : 'Our support team will reach out shortly.'}
                                </p>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        <form onSubmit={handleTicketSubmit} className="space-y-3.5">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <label className="text-[11px] font-bold text-gray-400">
                                {isAr ? 'الفئة' : 'Category'}
                              </label>
                              <select
                                value={ticketCategory}
                                onChange={(e) => setTicketCategory(e.target.value)}
                                className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white font-semibold"
                              >
                                <option value="Account Allocation">Account Allocation</option>
                                <option value="Warranty Claim">Warranty Claim</option>
                                <option value="Payment verification">Payment Verification</option>
                                <option value="General Query">General Query</option>
                              </select>
                            </div>

                            <div className="space-y-1">
                              <label className="text-[11px] font-bold text-gray-400">
                                {isAr ? 'الأولوية' : 'Priority'}
                              </label>
                              <select
                                value={ticketPriority}
                                onChange={(e) => setTicketPriority(e.target.value as any)}
                                className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white font-semibold"
                              >
                                <option value="Low">Low</option>
                                <option value="Medium">Medium</option>
                                <option value="High">High</option>
                              </select>
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-gray-400">
                              {isAr ? 'البريد الإلكتروني' : 'Email Address'}
                            </label>
                            <input
                              type="email"
                              required
                              placeholder="name@example.com"
                              value={ticketEmail}
                              onChange={(e) => setTicketEmail(e.target.value)}
                              className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-gray-400">
                              {isAr ? 'تفاصيل المشكلة' : 'Issue Details'}
                            </label>
                            <textarea
                              required
                              rows={3}
                              placeholder={isAr ? 'اشرح المشكلة بالتفصيل...' : 'Describe your issue or order details...'}
                              value={ticketDesc}
                              onChange={(e) => setTicketDesc(e.target.value)}
                              className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white"
                            />
                          </div>

                          <button
                            type="submit"
                            className="w-full py-3 bg-[#00F0FF] text-[#0B0B0F] text-xs font-black uppercase tracking-wider rounded-xl hover:bg-[#33F3FF] transition-colors"
                          >
                            {isAr ? 'إرسال التذكرة' : 'Submit Ticket'}
                          </button>
                        </form>

                        {tickets.length > 0 && (
                          <div className="pt-4 border-t border-white/10 space-y-2.5">
                            <span className="text-[11px] font-bold uppercase text-gray-400">
                              {isAr ? `تذاكرك (${tickets.length})` : `Your Tickets (${tickets.length})`}
                            </span>
                            <div className="space-y-2 max-h-[150px] overflow-y-auto pe-1">
                              {tickets.map((t) => (
                                <button
                                  type="button"
                                  key={t.id}
                                  onClick={() => setSelectedTicket(t)}
                                  className="w-full text-start p-3 bg-[#111216] hover:bg-[#15161a] hover:border-[#00F0FF]/30 rounded-xl border border-white/5 flex justify-between items-center text-xs transition-all"
                                >
                                  <div className="min-w-0">
                                    <span className="font-bold text-white block truncate">{t.category}</span>
                                    <span className="font-mono text-gray-500 block text-[10px] mt-0.5">
                                      {t.id} &bull; {t.priority || 'Medium'}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                        t.status === 'PENDING'
                                          ? 'bg-amber-500/10 text-amber-400'
                                          : t.status === 'IN_PROGRESS'
                                          ? 'bg-blue-500/10 text-blue-400'
                                          : 'bg-emerald-500/10 text-emerald-400'
                                      }`}
                                    >
                                      {t.status}
                                    </span>
                                    <ChevronRight size={12} className={`text-gray-500 ${isRTL ? 'rotate-180' : ''}`} />
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}

                  {activeTab === 'whatsapp' && (
                    <div className="space-y-5 text-center py-6">
                      <div className="w-14 h-14 bg-emerald-500/10 text-emerald-400 rounded-full flex items-center justify-center mx-auto mb-3 border border-emerald-500/20">
                        <PhoneCall size={28} />
                      </div>
                      <h3 className="text-lg font-extrabold text-white">
                        {isAr ? 'دعم واتساب المباشر' : 'Direct WhatsApp Support'}
                      </h3>
                      <p className="text-xs text-gray-400 max-w-xs mx-auto leading-relaxed">
                        {isAr
                          ? 'تواصل مباشرة مع فريق المبيعات والدعم الفني في مصر لإرسال الإيصالات والاستفسارات.'
                          : 'Connect directly with our Egypt support team on WhatsApp for quick help or receipt verification.'}
                      </p>

                      <button
                        type="button"
                        onClick={handleWhatsAppRedirect}
                        className="px-6 py-3.5 bg-emerald-500 hover:bg-emerald-400 text-emerald-950 font-black uppercase text-xs tracking-wider rounded-xl transition-colors shadow-lg"
                      >
                        {isAr ? 'بدء محادثة واتساب' : 'Chat on WhatsApp'}
                      </button>

                      <p className="text-[11px] text-gray-500 font-medium pt-3">
                        {isAr ? 'ساعات العمل: 10:00 صباحاً - 02:00 صباحاً بتوقيت القاهرة' : 'Active daily: 10:00 AM - 02:00 AM Cairo Time'}
                      </p>
                    </div>
                  )}

                  {activeTab === 'faq' && (
                    <div className="space-y-3">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#00F0FF] block">
                        {isAr ? 'الأسئلة الشائعة' : 'Frequently Asked Questions'}
                      </span>
                      <div className="space-y-2.5">
                        {faqs.map((f, i) => (
                          <div key={i} className="p-3.5 bg-white/5 rounded-xl border border-white/10 space-y-1.5">
                            <span className="text-xs font-bold text-white block">{f.q}</span>
                            <p className="text-xs text-gray-400 leading-relaxed">{f.a}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
