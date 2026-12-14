import {
  CHILD_WORDS,
  KHOA_THEO_MA,
  NguCanhPhongKham,
  PHI_DANG_CAP_NHAT,
  RED_FLAG_RE,
  hasWord,
  moTaPhiTrucTiep,
  moTaPhiTrucTuyen,
  normalizeUnaccentedQuery,
  vnd,
} from './ai.helpers';

const SPECIALTY_RULES: Array<{ ma: string; re: RegExp; lyDo: string; canhBao: string }> = [
  {
    ma: 'MAT',
    re: /(đỏ mắt|đau mắt|ngứa mắt|cộm mắt|mờ mắt|nhìn mờ|chảy nước mắt|ghèn|rỉ mắt|viêm kết mạc|khô mắt|lẹo mắt|chắp mắt|dị vật mắt|nhức mỏi mắt|mắt.*(khô|đỏ|mờ|nhức|cộm|sưng))/,
    lyDo: 'Các triệu chứng liên quan trực tiếp đến vùng mắt và thị lực.',
    canhBao: 'Cần khám sớm tại chuyên khoa Mắt nếu nhìn mờ đột ngột, đau nhức mắt nhiều hoặc nhạy cảm ánh sáng.',
  },
  {
    ma: 'TH',
    re: /(dạ dày|bao tử|ợ chua|ợ nóng|trào ngược|thượng vị|đau rát bụng trên|tiêu chảy|đi ngoài|đau bụng|ngộ độc|nôn ói|buồn nôn|rối loạn tiêu hóa|táo bón)/,
    lyDo: 'Các triệu chứng thuộc hệ tiêu hóa (thực quản, dạ dày, ruột, gan mật).',
    canhBao: 'Cần đi khám ngay nếu đau bụng dữ dội vùng hố chậu phải, sốt cao, nôn liên tục hoặc đi ngoài phân nhầy máu/phân đen.',
  },
  {
    ma: 'HH_TMH',
    re: /(\bho\b|ho đờm|ho khan|bị ho|đau họng|rát họng|viêm họng|viêm amidan|sổ mũi|nghẹt mũi|ngạt mũi|viêm xoang|cảm cúm|cảm lạnh|sốt|ù tai|đau tai|tai.*(ù|đau|chảy mủ)|khàn tiếng)/,
    lyDo: 'Các triệu chứng thuộc đường hô hấp trên/dưới hoặc Tai – Mũi – Họng.',
    canhBao: 'Nên đi khám sớm nếu sốt cao kéo dài trên 48 giờ, khó thở, thở nhanh hoặc đau tức ngực.',
  },
  {
    ma: 'TK',
    re: /(đau đầu|nhức đầu|đau nửa đầu|migraine|chóng mặt|hoa mắt|tiền đình|mất ngủ|tê bì|khó ngủ)/,
    lyDo: 'Các triệu chứng liên quan đến hệ thần kinh, giấc ngủ hoặc rối loạn tiền đình.',
    canhBao: 'Cần đi khám ngay nếu đau đầu dữ dội đột ngột, nhìn đôi, tê yếu tay chân hoặc nói khó.',
  },
  {
    ma: 'TIM',
    re: /(tức ngực|đau ngực|hồi hộp|đánh trống ngực|tim đập nhanh|loạn nhịp|huyết áp|tăng huyết áp|cao huyết áp|hạ huyết áp)/,
    lyDo: 'Các triệu chứng liên quan đến tim mạch và huyết áp.',
    canhBao: 'Nếu có đau thắt ngực dữ dội, vã mồ hôi hoặc khó thở nhiều, cần gọi cấp cứu 115 ngay lập tức.',
  },
  {
    ma: 'CXK',
    re: /(đau lưng|đau thắt lưng|đau khớp|khớp gối|xương khớp|thoát vị|thoái hóa|đau vai gáy|cổ vai gáy|gout|gút|sưng khớp|viêm khớp|bong gân)/,
    lyDo: 'Các triệu chứng thuộc hệ cơ, xương và khớp.',
    canhBao: 'Nên khám chuyên khoa Cơ xương khớp khi khớp sưng nóng đỏ đau, cứng khớp buổi sáng hoặc đau lan dọc chân tay.',
  },
  {
    ma: 'DA',
    re: /(dị ứng|mề đay|nổi mề đay|mẩn ngứa|mẩn đỏ|ngứa da|ngứa ngáy|tróc vảy|mụn bọc|mụn mủ|phát ban|viêm da|nấm da|zona|mụn trứng cá)/,
    lyDo: 'Các biểu hiện tổn thương ngoài da hoặc phản ứng dị ứng da.',
    canhBao: 'Nếu nổi mề đay kèm sưng môi/mí mắt, khàn tiếng hoặc khó thở, cần đến cơ sở y tế/cấp cứu ngay.',
  },
];

function detectSpecialty(text: string, isChild: boolean) {
  if (isChild) {
    return {
      ma: 'NHI',
      khoa: KHOA_THEO_MA.NHI,
      lyDo: 'Người bệnh thuộc nhóm trẻ em (< 15 tuổi), cần bác sĩ Nhi khoa thăm khám và đánh giá phù hợp độ tuổi.',
      canhBao: 'Đưa trẻ đi khám ngay nếu sốt cao ≥ 39°C, sốt trên 48 giờ, thở nhanh, rút lõm lồng ngực, nôn nhiều hoặc li bì.',
    };
  }
  const hit = SPECIALTY_RULES.find((r) => r.re.test(text));
  if (hit) {
    return {
      ma: hit.ma,
      khoa: KHOA_THEO_MA[hit.ma],
      lyDo: hit.lyDo,
      canhBao: hit.canhBao,
    };
  }
  return {
    ma: 'NOI',
    khoa: KHOA_THEO_MA.NOI,
    lyDo: 'Triệu chứng tổng quát hoặc cần thăm khám sàng lọc ban đầu tại chuyên khoa Nội tổng quát.',
    canhBao: 'Nếu có dấu hiệu nặng lên (sốt cao, khó thở, đau ngực, ngất xỉu), hãy đến cơ sở y tế gần nhất ngay.',
  };
}

/**
 * Bộ trả lời theo luật (không gọi AI): dùng khi có dấu hiệu cấp cứu,
 * hỏi thông tin phòng khám (giá, dịch vụ, giờ làm việc, BHYT, bác sĩ),
 * hoặc khi Gemini lỗi/hết hạn mức.
 */
export function traLoiTheoLuat(
  trieuChung: string,
  clientHistory: Array<{ role: string; text?: string; content?: string }> | undefined,
  clinicContext: NguCanhPhongKham,
) {
  const rawMsg = (trieuChung || '').trim();
  const normalizedRaw = normalizeUnaccentedQuery(rawMsg);
  const text = normalizedRaw.toLowerCase();
  const userHistory = (clientHistory || []).filter((h) => h.role === 'user');
  const userHistoryText = userHistory
    .map((h) => normalizeUnaccentedQuery(h.text || h.content || '').toLowerCase())
    .join(' ');

  const dichVuList = clinicContext.dichVuList || [];
  const bacSiList = clinicContext.bacSiList || [];
  const { trucTiep, trucTuyen } = clinicContext.bieuPhi || {};
  const dongGioLamViec = (clinicContext.gioLamViec || []).length
    ? clinicContext.gioLamViec
        .map((dong) => {
          const [ten, gio] = dong.split(': ');
          return `• **${ten}:** ${gio}`;
        })
        .join('\n')
    : '• Vui lòng liên hệ Hotline để biết giờ khám.';

  const hasChildInCurrent = hasWord(text, CHILD_WORDS);
  const hasAdultSelfInCurrent = hasWord(text, 'tôi|mình|em|bản thân');
  const isChild = hasChildInCurrent || (!hasAdultSelfInCurrent && hasWord(userHistoryText, CHILD_WORDS));
  const hasFeverValue =
    /(3[8-9](\.\d+)?|4[0-2](\.\d+)?|sốt cao|sốt \d+)/.test(text) ||
    /(3[8-9](\.\d+)?|4[0-2](\.\d+)?|sốt cao|sốt \d+)/.test(userHistoryText);

  let loaiCauHoi = 'trieu_chung';
  let khoa = isChild ? 'Nhi khoa' : 'Nội tổng quát';
  let maKhoa = isChild ? 'NHI' : 'NOI';
  let khanCap = false;
  let mucDo = 'trung_binh';
  let cauTraLoi = '';
  let loiKhuyen =
    'Nếu triệu chứng không thuyên giảm hoặc có dấu hiệu nặng lên, bạn nên đặt lịch khám chuyên khoa để bác sĩ thăm khám trực tiếp.';

  // ══════════════════════════════════════════════════════════════════
  // ƯU TIÊN #1: CẤP CỨU Y KHOA (RED FLAGS - ĐE DỌA TÍNH MẠNG)
  // ══════════════════════════════════════════════════════════════════
  if (RED_FLAG_RE.test(text)) {
    khoa = 'Cấp cứu';
    maKhoa = 'CAP_CUU';
    khanCap = true;
    mucDo = 'khan_cap';
    cauTraLoi =
      `🚨 **CẢNH BÁO CẤP CỨU Y KHOA!**\n\n` +
      `Các triệu chứng bạn mô tả có thể là **dấu hiệu nguy kịch đe dọa tính mạng**. Không chờ đợi hoặc tự xử trí thuốc tại nhà!\n\n` +
      `**Việc cần làm ngay lập tức:**\n` +
      `• Gọi ngay **115** hoặc đưa người bệnh đến **Khoa Cấp Cứu** gần nhất.\n` +
      `• Đặt người bệnh nằm/nghỉ ở tư thế an toàn, thoáng khí; nếu có co giật hoặc nôn ói, đặt đầu nghiêng sang một bên để tránh sặc.`;
    loiKhuyen = 'Đưa người bệnh đến Khoa Cấp Cứu gần nhất hoặc gọi 115 NGAY LẬP TỨC!';
  } else if (/(bị bỏng|bỏng nước sôi|bỏng bô|bỏng lửa|vết bỏng|bỏng nặng|bỏng diện rộng)/.test(text)) {
    khoa = 'Cấp cứu';
    maKhoa = 'CAP_CUU';
    khanCap = /(bỏng nặng|bỏng diện rộng|bỏng nước sôi)/.test(text);
    mucDo = khanCap ? 'khan_cap' : 'cao';
    cauTraLoi =
      `🚨 **XỬ TRÍ KHẨN KHI BỊ BỎNG:**\n\n` +
      `• Làm mát vùng bỏng dưới **vòi nước sạch mát (15–20°C)** trong 15–20 phút, tháo bỏ nhẫn/vòng trước khi sưng, che nhẹ bằng gạc sạch.\n` +
      `• Không bôi kem đánh răng, nước mắm, dầu ăn hoặc chườm đá trực tiếp.\n` +
      `• Chuyên khoa phù hợp: **Cấp cứu** (đặc biệt nếu bỏng rộng, bỏng mặt/mắt/tay hoặc nạn nhân là trẻ nhỏ).`;
    loiKhuyen = 'Đưa người bệnh đến cơ sở y tế / Khoa Cấp cứu gần nhất để được bác sĩ đánh giá và xử trí.';
  }

  // ══════════════════════════════════════════════════════════════════
  // ƯU TIÊN #2: THÔNG TIN HỆ THỐNG, CHI PHÍ KHÁM, DỊCH VỤ, BHYT, BÁC SĨ
  // ══════════════════════════════════════════════════════════════════
  else if (/(bhyt|bảo hiểm y tế|bảo hiểm nhà nước|thẻ bảo hiểm)/.test(text)) {
    loaiCauHoi = 'thong_tin_phong_kham';
    cauTraLoi =
      `🏥 **CHÍNH SÁCH BẢO HIỂM Y TẾ (BHYT) TẠI PHÒNG KHÁM:**\n\n` +
      `• Phòng khám **CÓ áp dụng thanh toán BHYT** theo quy định hiện hành đối với khám trực tiếp (tiền khám, xét nghiệm CLS, chẩn đoán hình ảnh và danh mục BHYT chi trả).\n` +
      `• Khi đến khám, vui lòng mang **CCCD gắn chip** hoặc **thẻ BHYT / VssID / VNeID** (kèm giấy chuyển tuyến nếu có).\n` +
      `• *(Lưu ý: Khám Online từ xa hiện chưa thuộc phạm vi chi trả trực tiếp của BHYT.)*`;
    loiKhuyen = 'Bạn có thể đặt lịch khám trực tiếp và xuất trình CCCD/thẻ BHYT tại quầy tiếp đón.';
  } else if (/(hủy lịch|huỷ lịch|hoàn tiền|hoàn cọc|trả lại tiền|đổi lịch)/.test(text)) {
    loaiCauHoi = 'thong_tin_phong_kham';
    cauTraLoi =
      `🔄 **CHÍNH SÁCH HỦY LỊCH HẸN & HOÀN TIỀN:**\n\n` +
      `• **Khám trực tiếp:** ${moTaPhiTrucTiep(trucTiep)}.\n` +
      `• **Khám Online (Video Call):** ${moTaPhiTrucTuyen(trucTuyen)}.\n` +
      `• Bạn có thể thao tác trong mục **"Lịch hẹn của tôi"** hoặc liên hệ quầy tiếp đón/hotline để được hỗ trợ.`;
    loiKhuyen = 'Bạn có thể kiểm tra chi tiết điều kiện hủy/đổi lịch ngay tại màn hình Đặt lịch khám.';
  } else if (/(giờ làm việc|thời gian làm việc|mấy giờ mở cửa|mấy giờ đóng cửa|địa chỉ|ở đâu|hotline|số điện thoại phòng khám)/.test(text)) {
    loaiCauHoi = 'thong_tin_phong_kham';
    cauTraLoi =
      `⏰ **THỜI GIAN LÀM VIỆC & DỊCH VỤ PHÒNG KHÁM:**\n\n` +
      `${dongGioLamViec}\n` +
      `• Đầy đủ các chuyên khoa khám trực tiếp và tư vấn trực tuyến từ xa (Video Call).\n` +
      `• Tích hợp khu Xét nghiệm, Chẩn đoán hình ảnh (Siêu âm, X-Quang, ECG) và Nhà thuốc phòng khám.`;
    loiKhuyen = 'Bạn có thể bấm "Đặt lịch khám" bên dưới để chọn khung giờ phù hợp.';
  } else if (/(khám online|khám từ xa|tư vấn online|tư vấn trực tuyến|telemedicine|telehealth|gọi video|video call)/.test(text)) {
    loaiCauHoi = 'thong_tin_phong_kham';
    cauTraLoi =
      `🎥 **DỊCH VỤ KHÁM & TƯ VẤN TRỰC TUYẾN (KHÁM ONLINE):**\n\n` +
      `• **Chi phí:** ${moTaPhiTrucTuyen(trucTuyen)}.\n` +
      `• *(So với khám trực tiếp: ${moTaPhiTrucTiep(trucTiep)})*.\n` +
      `• **Quy trình:** Đặt lịch chọn hình thức "Tư vấn trực tuyến" → Thanh toán QR PayOS → Đến giờ hẹn vào phòng Video Call 1-1 cùng Bác sĩ chuyên khoa → Nhận kết luận bệnh án & đơn thuốc điện tử.`;
    loiKhuyen = 'Bạn có thể bấm "Đặt lịch khám" để chọn bác sĩ và khung giờ khám trực tuyến.';
  } else if (/(bảng giá|giá xét nghiệm|giá dịch vụ|dịch vụ xét nghiệm|giá siêu âm|giá chụp|chi phí xét nghiệm|giá khám|phí khám|bao nhiêu tiền)/.test(text) && !/(giá thuốc|bảng giá thuốc)/.test(text)) {
    loaiCauHoi = 'thong_tin_phong_kham';
    const xnList = dichVuList.filter((d) => d.loai === 'xet_nghiem' || !d.loai);
    const cdhaList = dichVuList.filter((d) => d.loai === 'cdha' || d.loai === 'khac');

    const xnLines = xnList.length > 0
      ? xnList.slice(0, 12).map((d) => `• **${d.tenDichVu}**: **${Number(d.gia || 0).toLocaleString('vi-VN')} VNĐ**`).join('\n')
      : `• Bảng giá xét nghiệm ${PHI_DANG_CAP_NHAT}.`;

    const cdhaLines = cdhaList.length > 0
      ? cdhaList.slice(0, 12).map((d) => `• **${d.tenDichVu}**: **${Number(d.gia || 0).toLocaleString('vi-VN')} VNĐ**`).join('\n')
      : `• Bảng giá chẩn đoán hình ảnh ${PHI_DANG_CAP_NHAT}.`;

    cauTraLoi =
      `📋 **BẢNG GIÁ NIÊM YẾT DỊCH VỤ KHÁM & CẬN LÂM SÀNG:**\n\n` +
      `**1. Chi phí Khám lâm sàng & Khám Online:**\n` +
      `• ${moTaPhiTrucTiep(trucTiep)}.\n` +
      `• ${moTaPhiTrucTuyen(trucTuyen)}.\n\n` +
      `**2. Dịch vụ Xét nghiệm:**\n${xnLines}\n\n` +
      `**3. Chẩn đoán Hình ảnh & Thăm dò chức năng:**\n${cdhaLines}`;
    loiKhuyen = 'Bạn có thể bấm "Đặt lịch khám" bên dưới để chọn Khám trực tiếp hoặc Khám Online.';
  } else if (/(danh sách bác sĩ|đội ngũ bác sĩ|có bác sĩ nào|bác sĩ giỏi)/.test(text)) {
    loaiCauHoi = 'thong_tin_phong_kham';
    const bsLines = bacSiList.length > 0
      ? bacSiList.map((bs) => `• **${bs.bangCap || 'BS.'} ${bs.nhanVien?.hoTen || 'Chuyên khoa'}** — Chuyên khoa: **${bs.chuyenKhoa}**`).join('\n')
      : '• Đội ngũ Bác sĩ chuyên khoa giàu kinh nghiệm thuộc các chuyên khoa của phòng khám.';
    cauTraLoi = `👨‍⚕️ **ĐỘI NGŨ BÁC SĨ CHUYÊN KHOA TẠI PHÒNG KHÁM:**\n\n${bsLines}\n\n**Thời gian làm việc:**\n${dongGioLamViec}`;
    loiKhuyen = 'Bạn có thể chọn chuyên khoa phù hợp để đặt lịch khám cùng bác sĩ.';
  }

  // ══════════════════════════════════════════════════════════════════
  // ƯU TIÊN #3: TỪ CHỐI CÂU HỎI VỀ THUỐC / XÉT NGHIỆM / DINH DƯỠNG
  // ══════════════════════════════════════════════════════════════════
  else if (
    /(uống thuốc gì|dùng thuốc gì|thuốc nào|mua thuốc gì|tự mua thuốc|uống gì cho đỡ|uống gì hết|uống hạ sốt|thuốc giảm đau|thuốc hạ áp|điều trị bằng thuốc|uống như thế nào|uống lúc nào|uống vào lúc nào|trước hay sau ăn|trước ăn hay sau ăn|liều lượng|liều dùng|bao nhiêu mg|mấy viên|cách mấy tiếng|quên uống|quên liều|uống bù|bảng giá thuốc|giá thuốc|danh mục thuốc|paracetamol|panadol|efferalgan|hapacol|ibuprofen|diclofenac|meloxicam|celecoxib|aspirin|kháng sinh|amoxicillin|augmentin|cefuroxime|azithromycin|omeprazole|esomeprazole|phosphalugel|gaviscon|oresol|smecta|loratadin|cetirizin|fexofenadin|nên ăn gì|kiêng gì|kiêng ăn|chế độ ăn|thực đơn|chỉ số đường huyết|chỉ số mỡ máu|men gan|bao nhiêu là bình thường)/.test(
      text,
    )
  ) {
    loaiCauHoi = 'ngoai_pham_vi';
    const spec = detectSpecialty(text, isChild);
    khoa = spec.khoa;
    maKhoa = spec.ma;
    cauTraLoi =
      `ℹ️ **Trợ lý AI trang chủ không tư vấn thuốc, liều dùng, đọc chỉ số xét nghiệm hay chế độ ăn uống.**\n\n` +
      `• Việc chỉ định thuốc hoặc tư vấn điều trị cần **Bác sĩ thăm khám trực tiếp** để đảm bảo an toàn.\n` +
      `• Trợ lý chỉ hỗ trợ **gợi ý chuyên khoa khám** và giải đáp **thông tin hệ thống, chi phí khám, dịch vụ** của phòng khám.\n` +
      `• Với nội dung bạn vừa nêu, chuyên khoa phù hợp để bạn đặt lịch khám là **${khoa}** (${spec.lyDo}).`;
    loiKhuyen = spec.canhBao;
  }

  // ══════════════════════════════════════════════════════════════════
  // ƯU TIÊN #4: PHÂN LUỒNG CHUYÊN KHOA THEO TRIỆU CHỨNG
  // ══════════════════════════════════════════════════════════════════
  else {
    const hasSymptomMatch = isChild || SPECIALTY_RULES.some((r) => r.re.test(text));
    if (hasSymptomMatch) {
      const spec = detectSpecialty(text, isChild);
      khoa = spec.khoa;
      maKhoa = spec.ma;
      mucDo = hasFeverValue ? 'cao' : maKhoa === 'TIM' ? 'cao' : 'trung_binh';
      cauTraLoi =
        `🩺 **Gợi ý chuyên khoa phù hợp: ${khoa}**\n\n` +
        `• **Lý do định hướng:** ${spec.lyDo}\n` +
        `• **Lưu ý an toàn:** ${spec.canhBao}`;
      loiKhuyen = 'Bạn có thể bấm nút "Đặt lịch khám" bên dưới để đăng ký khám đúng chuyên khoa.';
    } else {
      khoa = 'Nội tổng quát';
      maKhoa = 'NOI';
      mucDo = 'trung_binh';
      cauTraLoi =
        `⏳ **Trợ lý AI hiện chưa phân tích được chi tiết câu hỏi của bạn.**\n\n` +
        `• Bạn có thể mô tả rõ hơn **triệu chứng đang gặp** để tôi gợi ý đúng chuyên khoa khám, hoặc hỏi về **chi phí khám, dịch vụ xét nghiệm, giờ làm việc, BHYT**.\n` +
        `• Nếu cần khám tổng quát ban đầu, bạn có thể chọn chuyên khoa **Nội tổng quát**.\n\n` +
        `🚨 **Cần gọi 115 hoặc đến Cấp cứu ngay nếu có:** khó thở dữ dội, đau thắt ngực, ngất xỉu, co giật, yếu liệt nửa người hoặc chảy máu nhiều.`;
      loiKhuyen = 'Nếu triệu chứng bất thường hoặc nặng lên, hãy đến cơ sở y tế gần nhất ngay.';
    }
  }

  return {
    loai_cau_hoi: loaiCauHoi,
    chuyen_khoa: khoa,
    khoa,
    ma_khoa: maKhoa,
    khan_cap: khanCap,
    muc_do_uu_tien: mucDo,
    cau_tra_loi: cauTraLoi,
    luu_y_dung_thuoc: null,
    can_hoi_them: false,
    cau_hoi_tiep_theo: null,
    loi_khuyen_so_bo: loiKhuyen,
    hien_thi_dat_lich: true,
    do_tin_cay: 0.92,
    source: 'rule_based_triage',
  };
}
