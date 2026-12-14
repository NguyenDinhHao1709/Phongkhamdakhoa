import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bot,
  Send,
  User,
  Sparkles,
  RefreshCw,
  FileText,
  Activity,
  FlaskConical,
  ClipboardList,
  HeartPulse,
  Calendar,
  Mic,
  MicOff,
  Volume2,
  ThumbsUp,
  ThumbsDown,
  VolumeX,
  ArrowRight,
} from 'lucide-react';
import { apiPost, apiGet } from '../../services/api';
import { formatDate } from '../../utils/formatDate';
import { postWithWakeRetry } from '../../utils/serviceWakeUp';

// Hàm render văn bản có format Markdown đơn giản (in đậm, bullet, xuống dòng)
function FormattedMessage({ text }) {
  if (!text) return null;

  const lines = text.split('\n');

  return (
    <div className="space-y-1.5 leading-relaxed text-xs sm:text-[13.5px]">
      {lines.map((line, lIdx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={lIdx} className="h-1.5" />;

        // Gạch đầu dòng
        const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('* ');
        const isNumbered = /^\d+\.\s/.test(trimmed);

        const content = isBullet ? trimmed.replace(/^[-*]\s+/, '') : trimmed;

        // Parse in đậm **text**
        const parts = content.split(/(\*\*.*?\*\*)/g);

        const renderedLine = parts.map((part, pIdx) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return (
              <strong key={pIdx} className="font-semibold text-gray-900">
                {part.slice(2, -2)}
              </strong>
            );
          }
          return part;
        });

        if (isBullet) {
          return (
            <div key={lIdx} className="flex items-start gap-2 pl-2">
              <span className="text-blue-500 font-bold mt-0.5">•</span>
              <span className="flex-1">{renderedLine}</span>
            </div>
          );
        }

        if (isNumbered) {
          return (
            <div key={lIdx} className="pl-1 font-medium text-gray-800">
              {renderedLine}
            </div>
          );
        }

        return <p key={lIdx}>{renderedLine}</p>;
      })}
    </div>
  );
}

export default function ChatAiPage() {
  const navigate = useNavigate();
  const [sessionId, setSessionId] = useState(() => 'session_' + Math.random().toString(36).substring(2, 10));
  const [patientSummary, setPatientSummary] = useState(null);
  const [mobileTab, setMobileTab] = useState('chat'); // 'chat' | 'health' trên mobile

  const [messages, setMessages] = useState([
    {
      sender: 'ai',
      text: 'Xin chào! Tôi là **Trợ lý Đọc Bệnh Án AI** của Phòng Khám Đa Khoa.\n\nTôi hỗ trợ đọc và giải thích dễ hiểu **thông tin bệnh án**, **chỉ số sinh hiệu** (huyết áp, nhịp tim, nhiệt độ, SpO2, BMI) và **kết quả xét nghiệm** có trong hồ sơ của bạn.\n\n*(Lưu ý: Trợ lý không tư vấn/kê thuốc hay thực đơn; nếu cần điều chỉnh điều trị vui lòng trao đổi trực tiếp với bác sĩ.)*',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const chatContainerRef = useRef(null);

  // Giọng nói: Speech Recognition (STT) & Dual-Engine Speech Synthesis (TTS)
  const [isListening, setIsListening] = useState(false);
  const [speakingIndex, setSpeakingIndex] = useState(null);
  const [voices, setVoices] = useState([]);
  const recognitionRef = useRef(null);
  const audioPlayerRef = useRef(null);
  const audioQueueRef = useRef([]);
  const currentChunkIndexRef = useRef(0);
  const isPlayingRef = useRef(false);

  // Tải hồ sơ y tế & tóm tắt lâm sàng (kết hợp EMR cốt lõi và AI summary)
  useEffect(() => {
    let isMounted = true;

    const loadClinicalData = async () => {
      // 1. Lấy dữ liệu EMR trực tiếp từ CSDL (/ho-so-benh-an/cua-toi)
      try {
        const emrRes = await apiGet('/ho-so-benh-an/cua-toi');
        const emrData = emrRes?.data?.data || emrRes?.data || emrRes;
        const bn = emrData?.benhNhan;
        const records = Array.isArray(emrData?.lichSuKham) ? emrData.lichSuKham : [];
        const latest = records[0];

        const ngayKhamStr = latest?.ngayKham ? formatDate(latest.ngayKham) : null;
        const taiKhamStr = latest?.taiKham ? formatDate(latest.taiKham) : null;

        const baseSummary = {
          hoTen: bn?.hoTen || 'Bệnh nhân',
          maBenhNhan: bn?.maBenhNhan || 'BN---',
          nhomMau: bn?.nhomMau || null,
          tienSuBenh: bn?.tienSuBenh || null,
          diUng: bn?.diUng || null,
          chanDoanGanNhat:
            latest?.chanDoanXacDinh ||
            latest?.chanDoanSoBo ||
            latest?.benhAn?.chanDoanXacDinh ||
            latest?.benhAn?.chanDoanSoBo ||
            'Chưa có chẩn đoán',
          trieuChungGanNhat: latest?.trieuChung || null,
          ketQuaKhamGanNhat: latest?.ketQuaKham || null,
          phuongPhapDieuTriGanNhat: latest?.phuongPhapDieuTri || null,
          ngayKham: ngayKhamStr,
          taiKham: taiKhamStr,
          ngayTaiKhamRaw: latest?.taiKham || null,
          sinhHieu: latest?.sinhHieu || null,
          soXetNghiem: Array.isArray(latest?.xetNghiem) ? latest.xetNghiem.length : 0,
          soLanKham: records.length,
          bacSiDieuTri: latest?.bacSi
            ? {
                id: latest.bacSi.id,
                hoTen: latest.bacSi.nhanVien?.hoTen || latest.bacSi.hoTen || 'Bác sĩ điều trị',
                chuyenKhoa: latest.bacSi.chuyenKhoa || 'Nội tổng quát',
              }
            : null,
        };

        if (isMounted) {
          setPatientSummary(baseSummary);
        }
      } catch (err) {
        console.warn('Lỗi đọc EMR hồ sơ:', err);
      }

      // 2. Gọi thêm /ai/patient-summary để đồng bộ thêm nếu AI Microservice đang chạy
      try {
        const aiRes = await apiGet('/ai/patient-summary');
        const aiData = aiRes?.data?.hoTen ? aiRes.data : aiRes?.data;
        if (isMounted && aiData && (aiData.hoTen || aiData.chanDoanGanNhat)) {
          setPatientSummary((prev) => ({
            ...(prev || {}),
            ...aiData,
            sinhHieu: aiData.sinhHieu || prev?.sinhHieu || null,
          }));
        }
      } catch {}
    };

    loadClinicalData();

    return () => {
      isMounted = false;
    };
  }, []);

  // Cuộn khung chat xuống cuối khi có tin nhắn mới
  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [messages, loading]);

  // Hiển thị lại cuộc trò chuyện đang dở (lưu ở server nên có trên mọi thiết bị)
  useEffect(() => {
    apiGet('/ai/patient-history')
      .then((res) => {
        const cu = (res?.data || []).map((m) => ({
          sender: m.sender,
          text: m.text,
          messageId: m.sender === 'ai' ? m.id : undefined,
          danhGia: m.danhGia,
        }));
        if (cu.length) setMessages((prev) => [prev[0], ...cu, ...prev.slice(1)]);
      })
      .catch(() => {});
  }, []);

  const handleDanhGia = (idx, messageId, danhGia) => {
    setMessages((prev) => prev.map((m, i) => (i === idx ? { ...m, danhGia } : m)));
    apiPost('/ai/patient-feedback', { messageId, danhGia }).catch(() => {});
  };

  // Nạp danh sách voices hỗ trợ tiếng Việt trên trình duyệt
  useEffect(() => {
    const updateVoices = () => {
      if ('speechSynthesis' in window) {
        const vList = window.speechSynthesis.getVoices();
        if (vList && vList.length > 0) {
          setVoices(vList);
        }
      }
    };

    updateVoices();
    if ('speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = updateVoices;
    }
  }, []);

  // Khởi tạo SpeechRecognition (Mic thu âm tiếng Việt)
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.lang = 'vi-VN';
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript;
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
        setIsListening(false);
      };

      recognition.onerror = () => {
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
    }

    return () => {
      stopSpeaking();
    };
  }, []);

  // Toggle thu âm giọng nói
  const toggleListening = () => {
    if (!recognitionRef.current) {
      alert('Trình duyệt của bạn không hỗ trợ tính năng nhận diện giọng nói. Vui lòng thử dùng Google Chrome hoặc Microsoft Edge.');
      return;
    }
    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      try {
        recognitionRef.current.start();
        setIsListening(true);
      } catch {
        setIsListening(false);
      }
    }
  };

  // Tách văn bản thành danh sách câu ngắn hoàn chỉnh (< 180 ký tự) để phát nối tiếp
  const splitIntoSentences = (text) => {
    const clean = (text || '')
      .replace(/[*#_`]/g, '')
      .replace(/[-•]\s+/g, ', ')
      .replace(/\r/g, '')
      .trim();

    // Tách theo dấu chấm, hỏi, than, hoặc xuống dòng
    const rawParts = clean.split(/(?<=[.?!;\n])\s+/);
    const chunks = [];
    let current = '';

    for (const part of rawParts) {
      const s = part.trim();
      if (!s) continue;

      if ((current + ' ' + s).length <= 180) {
        current = current ? current + ' ' + s : s;
      } else {
        if (current) chunks.push(current);
        if (s.length > 180) {
          // Nếu 1 câu quá dài (> 180 ký tự), ngắt theo dấu phẩy hoặc từ
          const subParts = s.match(/.{1,170}(?:\s|$)/g) || [s];
          subParts.forEach((sp) => {
            const trimmed = sp.trim();
            if (trimmed) chunks.push(trimmed);
          });
          current = '';
        } else {
          current = s;
        }
      }
    }
    if (current) chunks.push(current);
    return chunks;
  };

  // Dừng phát âm thanh ngay lập tức
  const stopSpeaking = () => {
    isPlayingRef.current = false;
    audioQueueRef.current = [];
    currentChunkIndexRef.current = 0;

    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingIndex(null);
  };

  // Phát câu tiếp theo trong danh sách câu nối tiếp
  const playNextSentence = () => {
    if (!isPlayingRef.current) return;

    if (currentChunkIndexRef.current >= audioQueueRef.current.length) {
      stopSpeaking();
      return;
    }

    const chunk = audioQueueRef.current[currentChunkIndexRef.current];
    currentChunkIndexRef.current += 1;

    try {
      const audioUrl = `/api/ai/tts?text=${encodeURIComponent(chunk)}`;
      const audio = new Audio(audioUrl);
      audioPlayerRef.current = audio;

      audio.onended = () => {
        if (isPlayingRef.current) {
          playNextSentence();
        }
      };

      audio.onerror = () => {
        // Tự động chuyển tiếp câu tiếp theo nếu có gián đoạn mạng
        if (isPlayingRef.current) {
          playNextSentence();
        }
      };

      audio.play().catch(() => {
        stopSpeaking();
      });
    } catch {
      stopSpeaking();
    }
  };

  // Đọc toàn bộ đoạn văn từ đầu đến cuối (hoặc dừng khi bấm nút)
  const toggleSpeak = (text, idx) => {
    if (speakingIndex === idx) {
      stopSpeaking();
      return;
    }

    stopSpeaking();

    // 1. Nếu trình duyệt có sẵn voice tiếng Việt cục bộ (vi-VN), ưu tiên phát trực tiếp
    const viVoice = voices.find(
      (v) =>
        v.lang === 'vi-VN' ||
        v.lang === 'vi_VN' ||
        v.lang?.toLowerCase().startsWith('vi') ||
        v.name?.toLowerCase().includes('vietnam') ||
        v.name?.toLowerCase().includes('tiếng việt') ||
        v.name?.toLowerCase().includes('hoaimy') ||
        v.name?.toLowerCase().includes('namminh')
    );

    if (viVoice && 'speechSynthesis' in window) {
      const cleanText = (text || '')
        .replace(/[*#_`]/g, '')
        .replace(/[-•]\s+/g, ', ')
        .replace(/\n+/g, '. ')
        .trim();
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.voice = viVoice;
      utterance.lang = 'vi-VN';
      utterance.rate = 1.0;

      utterance.onend = () => setSpeakingIndex(null);
      utterance.onerror = () => setSpeakingIndex(null);

      setSpeakingIndex(idx);
      window.speechSynthesis.speak(utterance);
      return;
    }

    // 2. Ngược lại: Dùng Server-Side Audio Stream phát nối tiếp toàn bộ câu từ đầu đến cuối
    const chunks = splitIntoSentences(text);
    if (chunks.length === 0) return;

    audioQueueRef.current = chunks;
    currentChunkIndexRef.current = 0;
    isPlayingRef.current = true;
    setSpeakingIndex(idx);

    playNextSentence();
  };

  // Gửi tin nhắn đến AI
  const sendMessageText = async (textToSend) => {
    if (!textToSend.trim() || loading) return;

    const userMsg = textToSend.trim();
    setMessages((prev) => [...prev, { sender: 'user', text: userMsg }]);
    setInput('');
    setLoading(true);

    // Tin nhắn chờ tạm thời khi AI đang thức dậy, được thay bằng câu trả lời/lỗi khi xong
    const showWaiting = () => setMessages((prev) => (prev.some((m) => m.waiting) ? prev : [
      ...prev,
      { sender: 'ai', waiting: true, text: '⏳ Trợ lý AI đang khởi động, vui lòng chờ trong giây lát — tôi sẽ tự gửi lại câu hỏi của bạn...' },
    ]));
    const replaceWaiting = (msgItem) => setMessages((prev) => [...prev.filter((m) => !m.waiting), msgItem]);

    try {
      const res = await postWithWakeRetry('/ai/patient-chat', {
        sessionId,
        message: userMsg,
      }, showWaiting);

      if (res.data?.summary && !patientSummary) {
        setPatientSummary(res.data.summary);
      }

      const aiReply =
        res.data?.reply ||
        'Tôi đã đối chiếu thông tin bệnh án của bạn.';
      replaceWaiting({ sender: 'ai', text: aiReply, messageId: res.data?.messageId });
    } catch (err) {
      replaceWaiting({
        sender: 'ai',
        text: err?.error?.code === 'TOO_MANY_REQUESTS'
          ? err.error.message
          : 'Xin lỗi, kết nối tới trợ lý AI gặp chút gián đoạn. Bạn thử bấm gửi lại hoặc tải lại trang nhé!',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSend = (e) => {
    e.preventDefault();
    sendMessageText(input);
  };

  const handleReset = async () => {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    setSpeakingIndex(null);
    const newSession = 'session_' + Math.random().toString(36).substring(2, 10);
    setSessionId(newSession);
    try {
      await apiPost('/ai/patient-reset-session', { sessionId });
    } catch {}

    setMessages([
      {
        sender: 'ai',
        text: 'Cuộc trò chuyện đã được làm mới. Bạn muốn tôi đọc hay giải thích thông tin bệnh án, chỉ số sinh hiệu hoặc kết quả xét nghiệm nào?',
      },
    ]);
  };

  // Đặt lịch tái khám nhanh với bác sĩ điều trị
  const handleBookFollowUp = () => {
    const bs = patientSummary?.bacSiDieuTri;
    apiPost('/ai/patient-chat-event').catch(() => {});
    navigate('/benh-nhan/dat-lich', {
      state: {
        bacSiId: bs?.id,
        chuyenKhoa: bs?.chuyenKhoa,
        hinhThuc: 'truc_tiep',
      },
    });
  };

  const sinhHieu = patientSummary?.sinhHieu;
  const bmi = useMemo(() => {
    const cc = Number(sinhHieu?.chieuCaoCm || 0);
    const cn = Number(sinhHieu?.canNangKg || 0);
    if (!cc || !cn) return null;
    return (cn / ((cc / 100) * (cc / 100))).toFixed(1);
  }, [sinhHieu]);

  const quickPrompts = [
    {
      label: 'Tóm tắt bệnh án gần nhất',
      icon: FileText,
      text: 'Hãy đọc và tóm tắt chi tiết bệnh án lần khám gần nhất của tôi',
    },
    {
      label: 'Giải thích chỉ số sinh hiệu',
      icon: Activity,
      text: 'Hãy đọc và giải thích các chỉ số sinh hiệu (huyết áp, nhịp tim, nhiệt độ, SpO2, BMI) trong bệnh án của tôi',
    },
    {
      label: 'Giải thích kết quả xét nghiệm',
      icon: FlaskConical,
      text: 'Hãy đọc và giải thích các chỉ số kết quả xét nghiệm / cận lâm sàng có trong bệnh án của tôi',
    },
    {
      label: 'Lịch sử các lần khám gần đây',
      icon: ClipboardList,
      text: 'Hãy tóm tắt các đợt khám gần đây có trong hồ sơ bệnh án của tôi',
    },
  ];

  return (
    <div className="max-w-7xl mx-auto h-[calc(100vh-135px)] sm:h-[86vh] flex flex-col space-y-3">
      {/* Mobile Tab Switcher */}
      <div className="lg:hidden flex items-center bg-gray-100 p-1 rounded-xl shrink-0">
        <button
          type="button"
          onClick={() => setMobileTab('chat')}
          className={`flex-1 py-1.5 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all ${
            mobileTab === 'chat' ? 'bg-white text-blue-700 shadow-xs' : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          <Bot className="h-4 w-4 text-blue-600" />
          Trợ lý Bệnh án AI
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('health')}
          className={`flex-1 py-1.5 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all ${
            mobileTab === 'health' ? 'bg-white text-blue-700 shadow-xs' : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          <Activity className="h-4 w-4 text-emerald-600" />
          Sinh hiệu &amp; Bệnh án
        </button>
      </div>

      {/* Main 2-Column Grid */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3.5 min-h-0 overflow-hidden">
        {/* ========================================================= */}
        {/* CỘT TRÁI (38%): CHỈ SỐ SINH HIỆU & TÓM TẮT BỆNH ÁN GẦN NHẤT */}
        {/* ========================================================= */}
        <div
          className={`lg:col-span-5 xl:col-span-4 flex flex-col gap-3 h-full overflow-y-auto no-scrollbar ${
            mobileTab === 'health' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {/* 1. Thẻ Bệnh nhân & Chẩn đoán */}
          <div className="bg-white rounded-2xl p-4 border border-gray-200/90 shadow-2xs shrink-0">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold tracking-wide text-blue-600 uppercase">
                  Hồ sơ bệnh án cá nhân
                </span>
                <h4 className="font-bold text-gray-900 text-sm sm:text-base">
                  {patientSummary?.hoTen || 'Bệnh nhân'}
                </h4>
              </div>
              <span className="px-2.5 py-1 bg-blue-50 text-blue-700 rounded-lg text-xs font-bold border border-blue-100">
                {patientSummary?.maBenhNhan || 'BN---'}
              </span>
            </div>

            <div className="mt-3 pt-3 border-t border-gray-100 space-y-1.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <span className="text-gray-500 shrink-0">Chẩn đoán gần nhất:</span>
                <span className="font-semibold text-gray-900 text-right line-clamp-2">
                  {patientSummary?.chanDoanGanNhat || 'Chưa có chẩn đoán'}
                </span>
              </div>
              {patientSummary?.ngayKham && (
                <div className="flex items-center justify-between text-gray-500">
                  <span>Khám ngày:</span>
                  <span className="font-medium text-gray-700">{patientSummary.ngayKham}</span>
                </div>
              )}
            </div>
          </div>

          {/* 2. Thẻ Chỉ số sinh hiệu & Tóm tắt bệnh án gần nhất */}
          <div className="bg-white rounded-2xl p-4 border border-gray-200/90 shadow-2xs flex-1 flex flex-col min-h-[320px] space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-gray-100 shrink-0">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                  <Activity className="h-4 w-4" />
                </div>
                <div>
                  <h4 className="font-bold text-gray-900 text-xs sm:text-sm">Chỉ số sinh hiệu &amp; Bệnh án</h4>
                  <p className="text-[11px] text-gray-500">Tóm tắt lần khám gần nhất</p>
                </div>
              </div>

              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                {patientSummary?.soLanKham || 0} lần khám
              </span>
            </div>

            {/* Chỉ số sinh hiệu */}
            {sinhHieu ? (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <p className="text-[11px] text-gray-500">Huyết áp</p>
                  <p className="font-bold text-gray-900 mt-0.5">
                    {sinhHieu.huyetApTamThu || '--'}/{sinhHieu.huyetApTamTruong || '--'} <span className="font-normal text-gray-500">mmHg</span>
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <p className="text-[11px] text-gray-500">Nhịp tim</p>
                  <p className="font-bold text-gray-900 mt-0.5">
                    {sinhHieu.nhipTim || '--'} <span className="font-normal text-gray-500">lần/phút</span>
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <p className="text-[11px] text-gray-500">Nhiệt độ</p>
                  <p className="font-bold text-gray-900 mt-0.5">
                    {sinhHieu.nhietDoC || '--'} <span className="font-normal text-gray-500">°C</span>
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <p className="text-[11px] text-gray-500">SpO₂</p>
                  <p className="font-bold text-gray-900 mt-0.5">
                    {sinhHieu.spo2 || '--'} <span className="font-normal text-gray-500">%</span>
                  </p>
                </div>
                {(sinhHieu.canNangKg || sinhHieu.chieuCaoCm) && (
                  <div className="col-span-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between">
                    <span className="text-[11px] text-gray-500">
                      Cao {sinhHieu.chieuCaoCm || '--'} cm • Nặng {sinhHieu.canNangKg || '--'} kg
                    </span>
                    {bmi && (
                      <span className="font-bold text-blue-700">BMI: {bmi}</span>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-center text-xs text-gray-500">
                Chưa có chỉ số sinh hiệu được ghi nhận ở lần khám gần nhất.
              </div>
            )}

            {/* Tóm tắt bệnh án gần nhất */}
            <div className="flex-1 overflow-y-auto space-y-2 text-xs pt-2 border-t border-gray-100">
              {patientSummary?.trieuChungGanNhat && (
                <div>
                  <span className="text-gray-500 font-medium">Triệu chứng lúc khám: </span>
                  <span className="text-gray-800">{patientSummary.trieuChungGanNhat}</span>
                </div>
              )}
              {patientSummary?.ketQuaKhamGanNhat && (
                <div>
                  <span className="text-gray-500 font-medium">Kết quả khám: </span>
                  <span className="text-gray-800">{patientSummary.ketQuaKhamGanNhat}</span>
                </div>
              )}
              {patientSummary?.phuongPhapDieuTriGanNhat && (
                <div>
                  <span className="text-gray-500 font-medium">Hướng điều trị ghi nhận: </span>
                  <span className="text-gray-800">{patientSummary.phuongPhapDieuTriGanNhat}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-gray-600 pt-1">
                <span>Số xét nghiệm / CLS trong hồ sơ:</span>
                <span className="font-bold text-gray-900">{patientSummary?.soXetNghiem ?? 0}</span>
              </div>
              {patientSummary?.nhomMau && (
                <div className="flex items-center justify-between text-gray-600">
                  <span>Nhóm máu:</span>
                  <span className="font-semibold text-gray-900">{patientSummary.nhomMau}</span>
                </div>
              )}
              {patientSummary?.diUng && (
                <div>
                  <span className="text-rose-600 font-medium">Dị ứng ghi nhận: </span>
                  <span className="text-gray-800">{patientSummary.diUng}</span>
                </div>
              )}
              {patientSummary?.tienSuBenh && (
                <div>
                  <span className="text-gray-500 font-medium">Tiền sử bệnh: </span>
                  <span className="text-gray-800">{patientSummary.tienSuBenh}</span>
                </div>
              )}
            </div>
          </div>

          {/* 3. Thẻ Nhắc Hẹn Tái Khám & Đặt Lịch Nhanh 1-Chạm */}
          <div className="bg-gradient-to-br from-blue-500 to-indigo-600 rounded-2xl p-4 text-white shadow-sm shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-blue-200" />
                <span className="text-xs font-semibold text-blue-100">Kế hoạch tái khám</span>
              </div>
              <span className="text-[11px] bg-white/20 px-2 py-0.5 rounded-full font-medium">
                {patientSummary?.taiKham ? 'Có chỉ định' : 'Theo dõi'}
              </span>
            </div>

            <div className="mt-2.5">
              <h5 className="font-bold text-sm">
                {patientSummary?.taiKham ? `Hẹn ngày: ${patientSummary.taiKham}` : 'Khám theo dõi định kỳ'}
              </h5>
              {patientSummary?.bacSiDieuTri?.hoTen && (
                <p className="text-xs text-blue-100 mt-0.5">
                  Bác sĩ điều trị: {patientSummary.bacSiDieuTri.hoTen} ({patientSummary.bacSiDieuTri.chuyenKhoa})
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={handleBookFollowUp}
              className="mt-3.5 w-full bg-white text-blue-700 hover:bg-blue-50 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors shadow-xs"
            >
              <span>Đặt lịch tái khám với Bác sĩ</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* ========================================================= */}
        {/* CỘT PHẢI (62%): KHUNG TRÒ CHUYỆN BÁC SĨ GIA ĐÌNH AI 24/7 */}
        {/* ========================================================= */}
        <div
          className={`lg:col-span-7 xl:col-span-8 flex flex-col h-full bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden ${
            mobileTab === 'chat' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {/* Header Chat */}
          <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3 bg-white shrink-0">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shrink-0 shadow-xs">
                <HeartPulse className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-gray-900 text-sm sm:text-base">Trợ lý Đọc Bệnh Án AI</h3>
                  <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" /> Trực tuyến
                  </span>
                </div>
                <p className="text-[11px] text-gray-500">
                  Đọc và giải thích thông tin bệnh án, chỉ số sinh hiệu &amp; kết quả xét nghiệm trong hồ sơ của bạn
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleReset}
              title="Làm mới cuộc trò chuyện"
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:text-blue-700 bg-white hover:bg-blue-50 border border-gray-200 rounded-xl transition-colors shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
          </div>

          {/* Messages Feed */}
          <div ref={chatContainerRef} className="flex-1 p-3.5 sm:p-5 overflow-y-auto space-y-4 bg-gray-50/80">
            {messages.map((msg, idx) => {
              const isUser = msg.sender === 'user';
              const isSpeaking = speakingIndex === idx;

              return (
                <div
                  key={idx}
                  className={`flex items-start gap-2.5 sm:gap-3 ${isUser ? 'flex-row-reverse' : ''}`}
                >
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-full shrink-0 text-white text-xs font-bold ${
                      isUser ? 'bg-gray-700 shadow-xs' : 'bg-blue-600 shadow-xs'
                    }`}
                  >
                    {isUser ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                  </div>

                  <div
                    className={`group relative max-w-[85%] sm:max-w-2xl rounded-2xl px-4 py-3 ${
                      isUser
                        ? 'bg-blue-600 text-white rounded-tr-none text-xs sm:text-[13.5px] leading-relaxed shadow-xs'
                        : 'bg-white text-gray-800 border border-gray-200/90 rounded-tl-none shadow-2xs'
                    }`}
                  >
                    {isUser ? (
                      <p className="whitespace-pre-wrap">{msg.text}</p>
                    ) : (
                      <>
                        <FormattedMessage text={msg.text} />

                        {/* Nút Nghe giọng đọc tiếng Việt cho câu trả lời của AI */}
                        <div className="mt-2 pt-2 border-t border-gray-100 flex items-center justify-between text-[11px] text-gray-400">
                          <span className="flex items-center gap-1">
                            <span className="italic">Trợ lý Đọc Bệnh Án AI</span>
                            {msg.messageId && (
                              <>
                                <button type="button" title="Hữu ích" onClick={() => handleDanhGia(idx, msg.messageId, 1)} className={`p-1 rounded-md hover:bg-gray-100 ${msg.danhGia === 1 ? 'text-emerald-600' : ''}`}>
                                  <ThumbsUp className="h-3.5 w-3.5" />
                                </button>
                                <button type="button" title="Chưa hữu ích" onClick={() => handleDanhGia(idx, msg.messageId, -1)} className={`p-1 rounded-md hover:bg-gray-100 ${msg.danhGia === -1 ? 'text-rose-600' : ''}`}>
                                  <ThumbsDown className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleSpeak(msg.text, idx)}
                            className={`flex items-center gap-1 px-2 py-0.5 rounded-md transition-colors ${
                              isSpeaking
                                ? 'bg-blue-100 text-blue-700 font-medium'
                                : 'hover:bg-gray-100 text-gray-500'
                            }`}
                            title={isSpeaking ? 'Dừng đọc' : 'Đọc câu trả lời'}
                          >
                            {isSpeaking ? (
                              <>
                                <VolumeX className="h-3.5 w-3.5 text-rose-600 animate-pulse" />
                                <span className="text-rose-700 font-semibold">Dừng đọc</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="h-3.5 w-3.5" />
                                <span>Đọc</span>
                              </>
                            )}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-blue-700 font-medium bg-blue-50 border border-blue-100 rounded-xl px-3.5 py-2.5 w-fit shadow-xs">
                <Bot className="h-4 w-4 animate-spin text-blue-600" />
                <span>Trợ lý AI đang đối chiếu dữ liệu bệnh án của bạn...</span>
              </div>
            )}
          </div>

            {/* Quick Prompts */}
          <div className="px-3 sm:px-4 py-2 bg-white border-t border-gray-100 flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar shrink-0">
            <span className="text-[10px] sm:text-[11px] font-semibold text-gray-400 uppercase tracking-wider shrink-0 flex items-center gap-1">
              <Sparkles className="h-3 w-3 text-blue-500" /> Gợi ý:
            </span>
            {quickPrompts.map((p, idx) => {
              const Icon = p.icon;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => sendMessageText(p.text)}
                  disabled={loading}
                  className="inline-flex items-center gap-1 sm:gap-1.5 px-3 py-1 text-[11px] sm:text-xs text-gray-600 bg-white hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 border border-gray-200 rounded-full shrink-0 transition-colors"
                >
                  <Icon className="h-3 w-3 text-blue-600" />
                  {p.label}
                </button>
              );
            })}
          </div>

          {/* Input Form with Voice Mic */}
          <form
            onSubmit={handleSend}
            className="p-3 border-t border-gray-200 bg-white flex items-center gap-2 shrink-0"
          >
            {/* Nút Micro thu âm tiếng Việt (Speech-to-Text) */}
            <button
              type="button"
              onClick={toggleListening}
              className={`flex h-10 w-10 items-center justify-center rounded-xl transition-all shrink-0 ${
                isListening
                  ? 'bg-rose-500 text-white animate-pulse shadow-md ring-2 ring-rose-300'
                  : 'bg-gray-100 hover:bg-gray-200 text-gray-600'
              }`}
              title={isListening ? 'Đang nghe... bấm để dừng' : 'Bấm để nói bằng giọng nói'}
            >
              {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={isListening ? 'Đang lắng nghe bạn nói...' : 'Hỏi về bệnh án, chỉ số sinh hiệu, kết quả xét nghiệm của bạn...'}
              className="flex-1 rounded-xl border border-gray-300 px-3.5 py-2.5 text-xs sm:text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white"
            />

            <button
              type="submit"
              disabled={!input.trim() || loading}
              className="flex h-10 px-4 items-center gap-1.5 justify-center rounded-xl bg-blue-600 text-white font-semibold text-xs sm:text-sm hover:bg-blue-700 disabled:opacity-50 transition-colors shrink-0 shadow-xs"
            >
              <span>Gửi</span>
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
