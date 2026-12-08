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

export function renderMessage(template, gender = 'unknown') {
  const i = Math.max(0, GENDERS.indexOf(gender));
  return String(template || '').replace(TOKEN_RE, (_, k) => TOKENS[k][i]);
}

/** Quy tắc viết tin nhắn — dùng chung cho bước lên kế hoạch demo và bước viết lại riêng tin nhắn */
export const MESSAGE_RULES = `Tin nhắn Zalo gửi một người LẠ (có thể là chủ, cũng có thể là lễ tân cầm Zalo của shop). Viết đúng giọng người gửi: trẻ, thân thiện kiểu gen Z miền Nam, lễ phép, xưng "em".
Dùng tự nhiên các từ: nè, nhen, nha, á, hong, liền, luôn, xịn — nhưng không lạm dụng (mỗi câu tối đa 1 từ đệm).

XƯNG HÔ: CHƯA biết người nhận là nam hay nữ → KHÔNG viết thẳng "anh", "chị", "anh/chị" để gọi người nhận. Dùng đúng các token sau (hệ thống tự thay khi gửi):
  {Chi_oi}  = câu gọi ở đầu tin (thành "Chị ơi" / "Anh ơi" / "Chào bên mình ạ")
  {Chi}     = người nhận, đứng ĐẦU câu (thành "Chị" / "Anh" / "Bên mình")
  {chi}     = người nhận, giữa câu (thành "chị" / "anh" / "bên mình")
  {ben_chi} = doanh nghiệp của người nhận (thành "bên chị" / "bên anh" / "bên mình")
  {ban}     = người đang đọc Zalo, dùng trong câu nhờ chuyển lời và câu cảm ơn (thành "chị" / "anh" / "bạn")
  Ngoại lệ duy nhất được viết chữ thường "anh/chị": cụm "anh/chị quản lý" trong câu nhờ chuyển lời. Không dùng token nào khác.

KHUNG BẮT BUỘC — 3 đoạn, cách nhau 1 dòng trống, tổng 450–650 ký tự (đếm cả token):
1) Mở bằng "{Chi_oi}, " rồi NGAY câu đầu nói em có làm thử bản demo website cho <TÊN DOANH NGHIỆP, viết gọn tự nhiên như người ta hay gọi, bỏ đuôi địa chỉ/chi nhánh/từ khoá SEO> nè, {chi} xem qua mấy ảnh em gửi kèm nhen 👇
   (Có WEBSITE HIỆN TẠI → "em có làm thử bản làm mới giao diện website cho <TÊN DOANH NGHIỆP> nè" — vẫn phải có tên doanh nghiệp.)
2) "Em là <TÊN NGƯỜI GỬI>, em chuyên làm web cho <nhóm ngành của doanh nghiệp này, số nhiều, vd: mấy phòng khám nha khoa / mấy trung tâm du học với ngoại ngữ / mấy công ty cơ điện> á."
   + 1 điểm CỤ THỂ, CÓ THẬT lấy từ THÔNG TIN KHÁCH (vd đánh giá Google cao, fanpage đông người theo dõi, đang chạy quảng cáo, web cũ bị lỗi…) và khoảng trống: khách của họ chưa có chỗ để xem kỹ / đặt lịch / đăng ký. Khen nhẹ, có web cũ thì chỉ nhắc nhẹ 1 điểm yếu, không chê.
   + 1 LỢI ÍCH cụ thể gắn với tính năng có trong bộ demo, nói theo kết quả cho khách hàng của họ (vd "khách điền form đặt lịch xong là báo về {ben_chi} liền").
3) "{Chi} xem thử giao diện vậy ok hong, chỗ nào cần chỉnh cứ nhắn em sửa liền nha. Nếu {ban} không phụ trách phần này thì nhờ {ban} chuyển giúp anh/chị quản lý xem thử với nhen. Em cảm ơn {ban} nhiều nè!" (được đổi chữ chút cho tự nhiên, giữ đủ 3 ý: hỏi về demo, nhờ chuyển lời, cảm ơn)

CẤM: link/URL/tên miền/số điện thoại (dễ bị report lừa đảo) — KỂ CẢ tên miền website hiện tại của chính họ (gọi là "website hiện tại của {ben_chi}"); nói giá; "em làm IT ở công ty…"/"làm thêm"; câu hỏi "có nhu cầu làm website không"; "xin phép làm phiền"; ký tên ở dòng cuối; quá 1 emoji; cụm sáo rỗng ("giải pháp toàn diện", "nâng tầm", "bứt phá", "chuyển đổi số"); bịa số liệu.
CHỈ viết tiếng Việt có dấu: tuyệt đối không chèn chữ Hán/Trung, chữ Nhật, chữ Hàn hay câu tiếng Anh.

VÍ DỤ (trung tâm du học, chưa có website):
{Chi_oi}, em có làm thử bản demo website cho Trung tâm Du học Hàn Quốc ABC nè, {chi} xem qua mấy ảnh em gửi kèm nhen 👇

Em là Lợi, em chuyên làm web cho mấy trung tâm du học với ngoại ngữ á. Em thấy {ben_chi} làm TikTok với fanpage xịn lắm luôn, mà phụ huynh lên Google search thì chưa có trang riêng để coi khoá học hay đăng ký tư vấn. Nên bản demo này em làm sẵn trang khoá học, dịch vụ du học với form đăng ký, học viên điền xong là báo về trung tâm liền.

{Chi} xem thử giao diện vậy ok hong, chỗ nào cần chỉnh cứ nhắn em sửa liền nha. Nếu {ban} không phụ trách phần này thì nhờ {ban} chuyển giúp anh/chị quản lý xem thử với nhen. Em cảm ơn {ban} nhiều nè!`;

/** Kiểm tra tin nhắn theo khung chuẩn bằng luật đơn giản (chạy trên bản mẫu còn token) */
export function messageIssues(template, leadName = '') {
  const t = String(template || '');
  const low = t.toLowerCase();
  const issues = [];
  if (!hasTokens(t)) issues.push('Tin nhắn không có chỗ xưng hô đổi được → nút Nam/Nữ không có tác dụng, kiểm tra lại cách gọi');
  const stray = strayTokens(t);
  if (stray.length) issues.push(`Tin nhắn còn token lạ ${stray.join(' ')} — sửa trước khi gửi`);
  if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|vn|net|org|io)\b/i.test(t)) issues.push('Tin nhắn có link/tên miền (dễ bị report lừa đảo) — xoá trước khi gửi');
  if (/(\+84|\b0)\d{8,10}\b/.test(t.replace(/[ .]/g, ''))) issues.push('Tin nhắn có số điện thoại — xoá trước khi gửi');
  if (/làm it|công ty ở sg|làm thêm|xin phép làm phiền|có nhu cầu/.test(low)) issues.push('Tin nhắn còn câu đã bỏ khỏi khung chuẩn (làm IT / xin phép làm phiền / có nhu cầu…)');
  // \b của JS không hiểu chữ có dấu → tự kiểm biên chữ bằng \p{L}; bỏ qua "anh/chị quản lý" (được phép) và "tiếng Anh" (tên ngành)
  let plain = t.replace(/anh\/chị quản lý/giu, '').replace(/tiếng anh/giu, '');
  // tên riêng trong tên doanh nghiệp (vd "Nha khoa Minh Anh") không phải lời gọi người nhận
  for (const w of String(leadName).split(/\s+/)) if (/^(anh|chị)$/iu.test(w)) plain = plain.replace(new RegExp(`[\\p{L}]+ ${w}`, 'giu'), '');
  if (/(^|[^\p{L}])(anh|chị)(?![\p{L}])/iu.test(plain)) issues.push('Tin nhắn còn viết cứng "anh"/"chị" → khi đổi Nam/Nữ chỗ này không đổi theo');
  return issues;
}

/** Prompt viết lại RIÊNG tin nhắn cho bản demo đã có (không dựng lại demo) */
export function messageOnlyPrompt(factsText, sender, leadName, { screens = [], oldSiteUrl = null } = {}) {
  const demo = screens.length
    ? screens.map((s) => `- ${s.title}${s.brief ? `: ${s.brief}` : ''}`).join('\n')
    : '- Trang chủ';
  return [
    { role: 'system', content: `Bạn là freelancer người Việt làm website, đang viết tin nhắn Zalo chào khách kèm ảnh bộ demo đã làm sẵn. Chỉ trả lời bằng 1 object JSON hợp lệ: {"message": "..."}.\n\n${MESSAGE_RULES}` },
    { role: 'user', content: `THÔNG TIN KHÁCH:\n${factsText}\n\n${oldSiteUrl ? `WEBSITE HIỆN TẠI: ${oldSiteUrl} → bộ demo là bản LÀM MỚI giao diện website này.` : 'WEBSITE HIỆN TẠI: không có (demo thiết kế mới hoàn toàn).'}\n\nBỘ DEMO ĐÃ LÀM (các màn hình, dùng để nói đúng lợi ích):\n${demo}\n\nNGƯỜI GỬI: ${sender.name}. Tin nhắn gửi "${leadName}".` },
  ];
}
