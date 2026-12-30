// Tin nhắn Zalo chào lead: khung chuẩn + chỗ xưng hô đổi được theo giới tính người nhận.
// LLM viết bản mẫu có token xưng hô → lưu outreach.message_template; bản gửi đi (outreach.message) = mẫu đã thay token.

export const GENDERS = ['female', 'male', 'unknown'];

// token → [Nữ, Nam, Chưa rõ]
const TOKENS = {
  Chi_oi: ['Chị ơi', 'Anh ơi', 'Chào bên mình ạ'],
  Chi: ['Chị', 'Anh', 'Bên mình'],
  chi: ['chị', 'anh', 'bên mình'],
  ben_chi: ['bên chị', 'bên anh', 'bên mình'],
  ban: ['chị', 'anh', 'bạn'],
};
const TOKEN_RE = /\{(Chi_oi|Chi|chi|ben_chi|ban)\}/g;

export const hasTokens = (t) => /\{(Chi_oi|Chi|chi|ben_chi|ban)\}/.test(String(t || ''));
/** Token lạ LLM tự bịa (vd {anh_chi}) → báo lỗi để sửa trước khi gửi */
export const strayTokens = (t) => String(t || '').replace(TOKEN_RE, '').match(/\{[^{}\s]{1,20}\}/g) || [];

/** Chuẩn hoá chữ LLM hay viết sai luật: ★ (chép từ dữ liệu đánh giá) → "sao"; "form" → "biểu mẫu" */
export const cleanTemplate = (t) => String(t || '').replace(/\s*★/g, ' sao')
  .replace(/(?<![\p{L}])form(?![\p{L}])/gu, 'biểu mẫu') // LLM rất hay viết "form đăng ký" dù đã dặn
  .trim();

export function renderMessage(template, gender = 'unknown') {
  const i = Math.max(0, GENDERS.indexOf(gender));
  return String(template || '').replace(TOKEN_RE, (_, k) => TOKENS[k][i]);
}

/** Quy tắc viết tin nhắn — dùng chung cho bước lên kế hoạch demo và bước viết lại riêng tin nhắn */
export const MESSAGE_RULES = `Tin nhắn Zalo gửi một người LẠ (chủ hoặc người quản lý shop). Giọng người gửi: trẻ, lễ phép, gọn, tự nhiên như nhắn tay — "ạ", "nhé", "luôn" là đủ, KHÔNG dùng nè/nhen/hong/xịn. KHÔNG emoji.

XƯNG HÔ: CHƯA biết người nhận là nam hay nữ → KHÔNG viết thẳng "anh", "chị", "anh/chị" để gọi người nhận. Dùng đúng các token sau (hệ thống tự thay khi gửi):
  {Chi}     = người nhận, đứng ĐẦU câu (thành "Anh" / "Chị" / "Bên mình")
  {chi}     = người nhận, giữa câu (thành "anh" / "chị" / "bên mình")
  {ben_chi} = doanh nghiệp của người nhận (thành "bên anh" / "bên chị" / "bên mình")
  Không dùng token nào khác.

KHUNG BẮT BUỘC — đúng 2 đoạn, cách nhau 1 dòng trống, tổng 320–480 ký tự (đếm cả token). DEMO ĐI TRƯỚC, GIỚI THIỆU BẢN THÂN ĐI SAU:
1) Chào + demo, 1 câu: "Em chào {chi} ạ, em có dựng thử giao diện website cho <TÊN DOANH NGHIỆP GỌN> (như ảnh kèm theo) — ưu tiên phần <1–2 tính năng CHÍNH có trong bộ demo, theo nhu cầu khách của họ> cho khách xem rõ trên điện thoại luôn."
   (Có WEBSITE HIỆN TẠI → "…em có dựng thử bản làm mới giao diện website cho <TÊN DOANH NGHIỆP GỌN> (như ảnh kèm theo) — …")
   <TÊN DOANH NGHIỆP GỌN> = tên người ta hay gọi, giữ loại hình + tên riêng, viết hoa kiểu thường (không VIẾT HOA TOÀN BỘ), BỎ địa chỉ, chi nhánh, số điện thoại, từ khoá SEO, phần sau dấu "-", "|", "(" (vd "PHÒNG KHÁM MẮT BS HUẾ BV175" → "Phòng khám mắt BS Huế"; "Nha khoa ABC - Niềng răng Quận 7 uy tín" → "Nha khoa ABC").
2) Giới thiệu + lý do + câu hỏi, đúng 3 câu theo thứ tự:
   - Nguyên văn: "Em là <TÊN NGƯỜI GỬI>, kỹ sư phần mềm, em chuyên xây website và hệ thống cho doanh nghiệp ạ."
   - "Thấy <loại hình gọi gọn + "mình", vd phòng khám mình / trung tâm mình / xưởng mình / công ty mình> <1 điểm CÓ THẬT từ THÔNG TIN KHÁCH, khen nhẹ BẰNG LỜI, vd "trên Google được học viên khen nhiều quá" — chỉ khen về đánh giá khi điểm từ 4.5 và có từ 20 review; nếu không thì chọn điểm khác có thật (fanpage đông người theo dõi, đang chạy quảng cáo…)> nên em làm thử bản này."
   - Nguyên văn (thay token): "{Chi} xem qua thử thấy hợp không nhé, cần chỉnh gì thêm cứ nhắn em sửa cho ạ!"
   Không thêm câu nào khác. KHÔNG nói mình ở đâu, làm ở công ty nào, chuyên ngành nào (không "ở SG", không "mảng web", không "làm IT", không "chuyên làm web cho mấy <ngành>").

CẤM: emoji; link/URL/tên miền/số điện thoại (dễ bị report lừa đảo) — KỂ CẢ tên miền website hiện tại của chính họ; nói giá; MỌI con số về doanh nghiệp (số review, số sao, điểm đánh giá, số người theo dõi, số năm…) — nói bằng lời thay vì số; "em làm IT ở công ty…"/"làm thêm"; câu hỏi "có nhu cầu làm website không"; "xin phép làm phiền"; ký tên ở dòng cuối; cụm sáo rỗng ("giải pháp toàn diện", "nâng tầm", "bứt phá", "chuyển đổi số"); bịa số liệu.
CHỈ viết tiếng Việt có dấu, đúng chính tả (vd "hiện tại", không viết nhầm "hiện lại"): tuyệt đối không chèn chữ Hán/Trung, chữ Nhật, chữ Hàn, câu tiếng Anh hay từ tiếng Anh xen giữa câu (không "basic", "ok", "online", "form" → dùng "đơn giản", "ổn", "trực tuyến", "biểu mẫu đăng ký"; riêng "website", "web", "Google", "Zalo", "fanpage" thì được).

VÍ DỤ (phòng khám, chưa có website):
Em chào {chi} ạ, em có dựng thử giao diện website cho Nha khoa Minh Tâm (như ảnh kèm theo) — ưu tiên phần thông tin bác sĩ với đặt lịch khám cho khách xem rõ trên điện thoại luôn.

Em là Lợi, kỹ sư phần mềm, em chuyên xây website và hệ thống cho doanh nghiệp ạ. Thấy phòng khám mình trên Google được nhiều bệnh nhân khen quá, nên em làm thử bản này. {Chi} xem qua thử thấy hợp không nhé, cần chỉnh gì thêm cứ nhắn em sửa cho ạ!`;

// Cố định nhóm theo doanh nghiệp, kể cả khi tạo lại demo.

export function chooseApproach(lead) {
  const flags = lead.signals || [];
  if (lead.approach === 'problem' && !flags.includes('issue')) return 'permission';
  if (lead.approach && lead.approach !== 'auto') return lead.approach;
  if (flags.includes('issue')) return 'problem';
  if (flags.includes('ads') || lead.recent_ads) return 'business';
  return ['demo','permission','business'][Number(BigInt(lead.id) % 3n)];
}

export function demoLimit(status, full, intro) {
  const cap = (value, fallback) => Math.max(1, Math.min(6, Math.floor(Number(value)) || fallback));
  const max = cap(full, 4);
  return status === 'interested' ? max : Math.min(max, cap(intro, 1));
}

export function messageRules(strategy) {
  const guide = {
    demo: 'Giới thiệu một lợi ích cụ thể trên ảnh demo gửi kèm. Kết bằng câu hỏi ngắn về tính năng đó.',
    problem: 'Chỉ nêu vấn đề đã xác minh trong ghi chú, đề xuất cải thiện và xin phép gửi ảnh. Không khẳng định thiệt hại.',
    business: 'Hỏi cách họ đang xử lý một việc cụ thể như đặt lịch hoặc nhận báo giá. Chưa gửi ảnh.',
    permission: 'Xin phép gửi bản minh họa cho một nhu cầu cụ thể. Chưa gửi ảnh.',
    decision: 'Hỏi có thể trao đổi với người phụ trách website qua kênh nào. Không yêu cầu số riêng. Chưa gửi ảnh.',
  };
  if (guide[strategy]) return MESSAGE_RULES.split('KHUNG BẮT BUỘC')[0] + guide[strategy] +
    ' Viết 2–3 câu, 120–230 ký tự, có {chi}, tên doanh nghiệp và tên người gửi. Không khen chung chung, không bịa, không giá, link hoặc số điện thoại. Chỉ tiếng Việt.';
  if (strategy !== 'short') return MESSAGE_RULES;
  return MESSAGE_RULES.split('KHUNG BẮT BUỘC')[0] + `
Viết 2–3 câu, 120–230 ký tự. Chào {chi}, giới thiệu tên và nhắc tên doanh nghiệp.
Nêu đúng một việc khách của họ có thể làm trên giao diện mẫu kèm theo.
Kết bằng một câu hỏi ngắn về cách họ đang xử lý việc đó. Không xin góp ý chỉnh giao diện.
Không suy đoán họ chưa có web hay web lỗi. Không khen chung chung, không bịa, không link, số điện thoại hoặc giá. Chỉ viết tiếng Việt.`;
}

/** Kiểm tra tin nhắn theo khung chuẩn bằng luật đơn giản (chạy trên bản mẫu còn token) */
export function messageIssues(template, leadName = '') {
  const t = String(template || '');
  const low = t.toLowerCase();
  const issues = [];
  if (!hasTokens(t)) issues.push('Tin nhắn không có chỗ xưng hô đổi được → nút Nam/Nữ không có tác dụng, kiểm tra lại cách gọi');
  if (/\p{Extended_Pictographic}/u.test(t)) issues.push('Tin nhắn có emoji — xoá trước khi gửi');
  // phải có tên doanh nghiệp (ít nhất 1 chữ riêng trong tên, bỏ các chữ chỉ loại hình)
  const GENERIC = new Set('phòng khám nha khoa trung tâm công ty tnhh cổ phần cty dịch vụ viện thẩm mỹ spa xưởng cửa hàng shop văn bằng lái xe đào tạo tiếng anh hàn nhật trung tư vấn du học quận thủ đức hồ chí minh hcm tp bác sĩ bs ths the and of'.split(' '));
  const own = String(leadName).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2 && !GENERIC.has(w));
  if (own.length && !own.some((w) => low.includes(w))) issues.push('Tin nhắn chưa nhắc tên doanh nghiệp');
  const stray = strayTokens(t);
  if (stray.length) issues.push(`Tin nhắn còn token lạ ${stray.join(' ')} — sửa trước khi gửi`);
  if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|vn|net|org|io)\b/i.test(t)) issues.push('Tin nhắn có link/tên miền (dễ bị report lừa đảo) — xoá trước khi gửi');
  if (/(\+84|\b0)\d{8,10}\b/.test(t.replace(/[ .]/g, ''))) issues.push('Tin nhắn có số điện thoại — xoá trước khi gửi');
  if (/\d+([.,]\d+)?\s*(sao|★|review|lượt|đánh giá|người theo dõi|follow|năm kinh nghiệm)/iu.test(t)) issues.push('Tin nhắn có con số về doanh nghiệp (review, sao, follower…) — nói bằng lời thay vì số');
  const en = t.match(/(?<![\p{L}])(basic|ok|okay|online|form|booking|update|landing|page|layout|ui|ux)(?![\p{L}])/giu);
  if (en) issues.push(`Tin nhắn có từ tiếng Anh: ${[...new Set(en)].join(', ')} — đổi sang tiếng Việt`);
  if (/làm it|ở sg|sài gòn|mảng web|làm thêm|xin phép làm phiền|có nhu cầu/.test(low)) issues.push('Tin nhắn còn câu đã bỏ khỏi khung chuẩn (làm IT / ở SG / mảng web / xin phép làm phiền / có nhu cầu…)');
  // \b của JS không hiểu chữ có dấu → tự kiểm biên chữ bằng \p{L}; bỏ qua "anh/chị quản lý" (được phép) và "tiếng Anh" (tên ngành)
  let plain = t.replace(/anh\/chị quản lý/giu, '').replace(/tiếng anh/giu, '');
  // tên riêng trong tên doanh nghiệp (vd "Nha khoa Minh Anh") không phải lời gọi người nhận
  for (const w of String(leadName).split(/\s+/)) if (/^(anh|chị)$/iu.test(w)) plain = plain.replace(new RegExp(`[\\p{L}]+ ${w}`, 'giu'), '');
  if (/(^|[^\p{L}])(anh|chị)(?![\p{L}])/iu.test(plain)) issues.push('Tin nhắn còn viết cứng "anh"/"chị" → khi đổi Nam/Nữ chỗ này không đổi theo');
  return issues;
}

/** Prompt viết lại RIÊNG tin nhắn cho bản demo đã có (không dựng lại demo) */
export function messageOnlyPrompt(factsText, sender, leadName, { screens = [], oldSiteUrl = null, strategy = 'legacy' } = {}) {
  const demo = screens.length
    ? screens.map((s) => `- ${s.title}${s.brief ? `: ${s.brief}` : ''}`).join('\n')
    : '- Trang chủ';
  return [
    { role: 'system', content: `Bạn là freelancer người Việt làm website, đang viết tin nhắn Zalo chào khách theo chiến lược đã chọn. Chỉ trả lời bằng 1 object JSON hợp lệ: {"message": "..."}.\n\n${messageRules(strategy)}` },
    { role: 'user', content: `THÔNG TIN KHÁCH:\n${factsText}\n\n${oldSiteUrl ? `WEBSITE HIỆN TẠI: ${oldSiteUrl} → bộ demo là bản LÀM MỚI giao diện website này.` : 'WEBSITE HIỆN TẠI: chưa xác minh, không khẳng định khách chưa có web.'}\n\nBỘ DEMO ĐÃ LÀM (các màn hình, dùng để nói đúng lợi ích):\n${demo}\n\nNGƯỜI GỬI: ${sender.name}. Tin nhắn gửi "${leadName}".` },
  ];
}
