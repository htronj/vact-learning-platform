# V-ACT Learning Platform — Tài liệu thiết kế v2.2

Bản Markdown để tra cứu từ [Word v2.2](VACT_Learning_Platform_Tai_lieu_thiet_ke_v2_2.docx). Word và các quyết định đã xác nhận là nguồn đối chiếu.

SHA-256 của Word được trích xuất: 8f7da4daf36e3b6850f4215ebc7090b0792d0057e5e668e02f546e05fb501e0b

Tìm tiêu đề ## § kèm số mục. Mục §58 chứa checklist theo mã task. Dùng docs/artifacts/tasks.json để tra từng entry.

### Mục lục

- Bìa và mục lục
  - [§0 Bìa và mục lục](#vact-sec-0)
- Tầm nhìn và phạm vi sản phẩm
  - [§1 Định hướng](#vact-sec-1)
  - [§2 Các trụ cột và kết quả kỳ vọng](#vact-sec-2)
  - [§3 Phạm vi tài liệu](#vact-sec-3)
  - [§3.1 Quyết định v2.2 và trạng thái xác minh](#vact-sec-3-1)
- Đặc tả chức năng dành cho học sinh
  - [§4 Dashboard – Trang tổng quan](#vact-sec-4)
  - [§5 Học theo chuyên đề (Topic-based Learning)](#vact-sec-5)
  - [§6 Luyện tập (Practice System)](#vact-sec-6)
  - [§7 Luyện đề (Mock Exam System)](#vact-sec-7)
  - [§8 Phân tích kết quả và năng lực (Learning Analytics)](#vact-sec-8)
  - [§9 Cá nhân hóa lộ trình (Personalized Learning Path)](#vact-sec-9)
  - [§10 Sổ tay lỗi sai và ôn tập (Mistake Notebook)](#vact-sec-10)
  - [§11 Thư viện tài liệu và bài giảng](#vact-sec-11)
  - [§12 Thống kê, Gamification, hỏi đáp, tiện ích](#vact-sec-12)
- Giáo viên, quản trị viên và phạm vi MVP
  - [§13 Question Bank Management](#vact-sec-13)
  - [§14 Exam Management](#vact-sec-14)
  - [§15 CMS – Content Management System](#vact-sec-15)
  - [§16 Classroom Management và Teacher Dashboard](#vact-sec-16)
  - [§17 System Administration](#vact-sec-17)
  - [§18 Cấu trúc điều hướng](#vact-sec-18)
  - [§19 Các tính năng đưa vào kế hoạch triển khai](#vact-sec-19)
  - [§20 MVP và thứ tự phát triển](#vact-sec-20)
  - [§21 Trạng thái thiết kế](#vact-sec-21)
- Technology Stack miễn phí
  - [§22 Bộ công nghệ chốt cho v2](#vact-sec-22)
  - [§23 Hạn mức hạ tầng miễn phí đối chiếu ngày 01/12/2026](#vact-sec-23)
- System Architecture
  - [§24 Serverless Modular Monolith và REST API](#vact-sec-24)
  - [§25 Module Backend](#vact-sec-25)
  - [§26 Layered Architecture](#vact-sec-26)
  - [§27 Cấu trúc repository đề xuất](#vact-sec-27)
- Database Design & ERD
  - [§28 Nguyên tắc thiết kế](#vact-sec-28)
  - [§29 Identity & User Management](#vact-sec-29)
  - [§30 Curriculum & Learning Content](#vact-sec-30)
  - [§31 Question Bank](#vact-sec-31)
  - [§32 Assessment System](#vact-sec-32)
  - [§32.1 Giao dịch SQL qua RPC](#vact-sec-32-1)
  - [§33 Learning Analytics](#vact-sec-33)
  - [§34 Personalized Learning & Recommendation](#vact-sec-34)
  - [§35 Mistake Notebook & Revision](#vact-sec-35)
  - [§36 Classroom Management](#vact-sec-36)
  - [§37 Các bảng mở rộng](#vact-sec-37)
  - [§38 ERD tổng thể (rút gọn)](#vact-sec-38)
  - [§39 Ràng buộc toàn vẹn và index](#vact-sec-39)
- Thuật toán cốt lõi
  - [§40 Learning Analytics Engine](#vact-sec-40)
  - [§40.1 Thống kê câu hỏi, phương án nhiễu và mức sẵn sàng](#vact-sec-40-1)
  - [§41 Recommendation Engine](#vact-sec-41)
  - [§42 Adaptive Practice Engine](#vact-sec-42)
- API Design – RESTful API
  - [§43 Quy chuẩn](#vact-sec-43)
  - [§44 Authentication & User API](#vact-sec-44)
  - [§45 Curriculum & Learning API](#vact-sec-45)
  - [§46 Question Bank & CMS API](#vact-sec-46)
  - [§47 Exam & Practice API](#vact-sec-47)
  - [§48 Analytics API](#vact-sec-48)
  - [§49 Recommendation & Study Plan API](#vact-sec-49)
  - [§50 Mistake Notebook API](#vact-sec-50)
  - [§51 Classroom & Teacher API](#vact-sec-51)
  - [§51.1 API và dữ liệu cho các tính năng mục 19](#vact-sec-51-1)
  - [§52 Pagination & Error Handling](#vact-sec-52)
- Security, Performance & Deployment
  - [§53 Security Design](#vact-sec-53)
  - [§54 Performance Optimization](#vact-sec-54)
  - [§55 File Storage Design](#vact-sec-55)
  - [§56 Deployment Architecture](#vact-sec-56)
- Development Roadmap chi tiết
  - [§57 Kế hoạch 38 tuần dành cho fresher](#vact-sec-57)
  - [§58 Checklist theo sprint và task con](#vact-sec-58)
  - [§58.1 Cách làm việc và điều kiện mở PR](#vact-sec-58-1)
  - [§58.2 Phụ lục phạm vi và rủi ro](#vact-sec-58-2)
  - [§59 Git & GitHub workflow](#vact-sec-59)
  - [§60 Definition of Done](#vact-sec-60)
  - [§61 Các quyết định không triển khai ngay](#vact-sec-61)
- AI Application – phát triển sau cùng
  - [§62 Chiến lược 3 cấp độ](#vact-sec-62)
  - [§63 Các tính năng AI Application](#vact-sec-63)
  - [§64 AI Technology Stack](#vact-sec-64)
  - [§65 AI Database Design](#vact-sec-65)
  - [§66 RAG Architecture](#vact-sec-66)
  - [§67 Vector Database – SQL mẫu](#vact-sec-67)
  - [§68 Khả năng triển khai với thiết bị hiện tại](#vact-sec-68)
  - [§69 AI API Design](#vact-sec-69)
  - [§70 Chốt phương án và bước tiếp theo](#vact-sec-70)

<a id="vact-sec-0"></a>

## §0 Bìa và mục lục

V-ACT

LEARNING PLATFORM

Đặc tả sản phẩm & thiết kế kỹ thuật

Nền tảng luyện thi Đánh giá năng lực ĐHQG TP.HCM

PHẠM VI

Tính năng • Kiến trúc • Database / ERD • API • Roadmap • AI

CHIẾN LƯỢC

Modular Monolith | Web trước, Mobile sau | Ưu tiên miễn phí

QUY MÔ

Khoảng 50 học sinh • Một người phát triển

PHIÊN BẢN

v2.2 — Cập nhật roadmap ngày 02/12/2026

Tài liệu làm việc. Đặc tả sản phẩm, thiết kế kỹ thuật và kế hoạch triển khai.

Mục lục

01 | Tầm nhìn và phạm vi sản phẩm	3

02 | Đặc tả chức năng dành cho học sinh	4

03 | Giáo viên, quản trị viên và phạm vi MVP	7

04 | Technology Stack miễn phí	10

05 | System Architecture	11

06 | Database Design & ERD	12

07 | Thuật toán cốt lõi	20

08 | API Design – RESTful API	22

09 | Security, Performance & Deployment	27

10 | Development Roadmap chi tiết	29

11 | AI Application – phát triển sau cùng	53

Sử dụng Navigation Pane của Word để chuyển đến từng mục hoặc cấp Heading. Các mục được định dạng Heading 1–3.

<a id="vact-sec-1"></a>

## §1 Định hướng

V-ACT Learning Platform là nền tảng học tập và luyện thi Đánh giá năng lực ĐHQG TP.HCM, kết hợp LMS (Learning Management System), Online Assessment Platform, Learning Analytics, Personalized Learning, Adaptive Learning, Classroom Management, Question Bank và AI Application. Mục tiêu không chỉ cung cấp đề thi và tài liệu mà còn phát hiện lỗ hổng kiến thức, đề xuất bài tập và cá nhân hóa lộ trình của mỗi học sinh.

![Vòng lặp học tập dựa trên dữ liệu.](vact-design-v2-2-media/f1.png)

Vòng lặp học tập dựa trên dữ liệu.

Điều kiện thiết kế: một sinh viên Software Engineering phát triển, quy mô ban đầu khoảng 50 học sinh, Web App trước và Mobile App sau, Backend TypeScript với Hono trên Cloudflare Workers, sản phẩm có người dùng thực tế, mục tiêu chi phí dịch vụ 0 đồng/tháng trong hạn mức miễn phí. Không phụ thuộc vào AI cho nghiệp vụ cốt lõi. Hệ thống phải có khả năng mở rộng và tích hợp RAG/Vector Database sau này.

<a id="vact-sec-2"></a>

## §2 Các trụ cột và kết quả kỳ vọng

| Trụ cột | Giá trị sản phẩm |
| --- | --- |
| Learning Management | Bài giảng, tài liệu, chuyên đề, tiến độ bài học |
| Question Bank | Ngân hàng câu hỏi tập trung, phân loại và phiên bản |
| Online Assessment | Luyện tập, luyện đề, chấm điểm, xem lời giải |
| Learning Analytics | Phân tích kết quả theo phần, chuyên đề, dạng bài |
| Personalized Learning | Lộ trình, nhiệm vụ, bài tập theo năng lực |
| Adaptive Learning | Điều chỉnh độ khó, ôn tập và đánh giá lại |
| Classroom Management | Quản lý lớp, giao bài, theo dõi học sinh |
| AI Application | Tìm kiếm ngữ nghĩa, RAG Tutor, hỗ trợ biên soạn |

<a id="vact-sec-3"></a>

## §3 Phạm vi tài liệu

Tài liệu bao quát đặc tả sản phẩm, kiến trúc, ERD, REST API, kế hoạch 38 tuần và AI. Mục 19 quy định phạm vi các tính năng bổ sung. Mục 58 đưa từng tính năng vào sprint, chia nhỏ task và ghi tiêu chí nghiệm thu. Giao diện được thiết kế cho luồng học, làm bài và ôn tập của V-ACT.

<a id="vact-sec-3-1"></a>

## §3.1 Quyết định v2.2 và trạng thái xác minh

| Quyết định | Phạm vi và trạng thái |
| --- | --- |
| Chốt kiến trúc | TypeScript + Hono + Cloudflare Workers, React/Vite, Supabase PostgreSQL/Auth/Storage, pgvector, SQL migrations/RPC, Zod/OpenAPI/Vitest. |
| Quyết định triển khai | Một Worker cho API và Static Assets cùng origin, pnpm workspace và React Router. Các lựa chọn này được đưa vào v2 để giữ triển khai đơn giản và nhất quán. |
| Căn cứ và phạm vi | Đặc tả sản phẩm gốc, kiến trúc v2 và kế hoạch triển khai toàn bộ mục 19. Quota Free tham chiếu tài liệu nhà cung cấp đã đối chiếu ngày 01/12/2026. |
| Cần xác minh khi triển khai | Chưa có kết quả chạy V-ACT v2, kiểm tải Workers/Supabase, OAuth/SMTP thật, bộ đề và quy tắc chấm chính thức hay benchmark AI. Cần kiểm tra khả năng sử dụng tài liệu, icon, thương hiệu và điều khoản runtime trước công bố. |
| Chốt khi thiết kế UI | Wireframe và nhận diện V-ACT là đầu ra của T003. Duyệt bằng các luồng học sinh làm bài, giáo viên biên soạn và quản trị phân quyền. |

<a id="vact-sec-4"></a>

## §4 Dashboard – Trang tổng quan

- Hiển thị điểm luyện đề gần nhất, điểm cao nhất, số câu đã luyện, tỷ lệ đúng, tiến độ và hoạt động gần đây.

- Hiển thị năng lực theo bốn phần, các chuyên đề mạnh/yếu, nhiệm vụ học trong ngày và bài học hoặc đề đang làm dở.

- Đề xuất bài học/bài tập tiếp theo; đếm ngược ngày thi do học sinh thiết lập; mục tiêu học tập và thống kê học tập.

| Chỉ số minh họa | Giá trị |
| --- | --- |
| Điểm mô phỏng gần nhất | 820/1.200 |
| Câu đã luyện; độ chính xác; chuỗi ngày học | 486; 74%; 7 ngày |
| Tiếng Việt; Tiếng Anh; Toán; Tư duy KH | 82%; 65%; 78%; 54% |
| Nhiệm vụ hôm nay | Ôn Oxy; 15 câu đọc hiểu Anh; làm lại câu sai đề 03 |

<a id="vact-sec-5"></a>

## §5 Học theo chuyên đề (Topic-based Learning)

| Phần | Danh mục chuyên đề gợi ý |
| --- | --- |
| Tiếng Việt | Đọc hiểu văn bản, từ vựng, ngữ pháp, phong cách ngôn ngữ, biện pháp tu từ, nhận diện lỗi sai, kiến thức văn học |
| Tiếng Anh | Ngữ pháp, từ vựng, đọc hiểu, hoàn thành câu, tìm lỗi sai, viết lại câu |
| Toán học | Hàm số, mũ – logarit, phương trình/bất phương trình, cấp số, xác suất thống kê, hình học Oxy, hình học không gian, bài toán thực tế |
| Tư duy khoa học | Tư duy logic, phân tích số liệu, đọc biểu đồ, suy luận khoa học; bài theo ngữ cảnh Vật lý, Hóa học, Sinh học, khoa học xã hội |

Danh mục trên là taxonomy do sản phẩm xây dựng, không phải danh mục chính thức của kỳ thi. Quản trị viên được tạo, sửa, sắp xếp chuyên đề/chuyên đề con.

| Thành phần của chuyên đề | Mục đích |
| --- | --- |
| Lý thuyết, công thức | Tổng hợp kiến thức và công thức trọng tâm |
| Bài giảng | Văn bản, video, slide |
| Ví dụ minh họa, phương pháp giải | Lời giải chi tiết, kỹ thuật, mẹo và tư duy |
| Bài tập cơ bản, vận dụng, nâng cao | Củng cố kiến thức, kỹ năng, tư duy |
| Kiểm tra chuyên đề | Đánh giá mức độ thành thạo |
| Tài liệu bổ sung | PDF, Word, PowerPoint |
| Thống kê cá nhân | Tiến độ và độ chính xác |
| Ghi chú, đánh dấu bài học | Lưu kiến thức, ôn lại sau |

Ví dụ trang Oxy: lý thuyết trọng tâm, phương trình đường thẳng, phương trình đường tròn, bài tập vận dụng và kiểm tra chuyên đề. Tiến độ mẫu 60%, luyện 32/50 câu, độ chính xác 68%, mức thành thạo trung bình.

<a id="vact-sec-6"></a>

## §6 Luyện tập (Practice System)

| Chế độ | Chức năng |
| --- | --- |
| Practice by Topic | Luyện theo chuyên đề |
| Mixed Practice | Luyện kết hợp nhiều chuyên đề |
| Difficulty Practice | Luyện theo độ khó |
| Quick Practice | Luyện nhanh 5, 10 hoặc 15 câu |
| Weak Topic Practice | Luyện chuyên đề đang yếu |
| Mistake Practice | Làm lại câu từng sai |
| Bookmarked Practice | Luyện câu đã lưu |
| Timed Practice | Luyện có giới hạn thời gian |
| Custom Practice | Tự chọn chuyên đề, số câu, thời gian |
| Adaptive Practice | Điều chỉnh bài tập theo năng lực |

Trong quá trình luyện, học sinh có thể xem gợi ý, kiểm tra đáp án, xem lời giải, đánh dấu câu hỏi, báo cáo lỗi và ghi chú phương pháp. Tính năng xem đáp án phải tách khỏi Exam Mode.

<a id="vact-sec-7"></a>

## §7 Luyện đề (Mock Exam System)

Danh mục: đề chính thức các năm (chỉ khi có quyền sử dụng), đề minh họa, thi thử tổng hợp, đề theo phần, theo chuyên đề, do giáo viên biên soạn hoặc tự tạo từ ngân hàng câu hỏi.

- Đồng hồ đếm ngược; tự động lưu đáp án; khôi phục khi mất kết nối hoặc tải lại trang; điều hướng câu hỏi; phân biệt đã làm, chưa làm, đánh dấu.

- Hiển thị đoạn văn, bảng số liệu, hình ảnh chung cho nhiều câu; công thức toán bằng LaTeX; xem số câu đã làm, thanh tiến độ; chuyển câu trước/sau.

- Cảnh báo hết thời gian hoặc còn câu chưa làm; tự động nộp khi hết giờ; lưu lịch sử, thi lại; hiển thị kết quả và lời giải sau nộp.

| Chế độ | Đặc điểm |
| --- | --- |
| Exam Mode | Mô phỏng thi thật, giới hạn thời gian, không xem lời giải |
| Practice Mode | Linh hoạt thời gian; xem lời giải theo chính sách lượt luyện |
| Review Mode | Xem lại bài và phân tích lỗi |
| Custom Exam | Chọn số câu, chuyên đề, độ khó |

Phòng thi hiển thị nội dung câu hỏi, dữ kiện dùng chung, các lựa chọn, thời gian còn lại và trạng thái bài làm. Phiên bản hiện tại dùng câu trắc nghiệm một đáp án. Ví dụ đỉnh của f(x)=x²−4x+3 là (2, −1).

<a id="vact-sec-8"></a>

## §8 Phân tích kết quả và năng lực (Learning Analytics)

Sau khi nộp bài, hệ thống chấm điểm và phân tích độ chính xác theo phần/chuyên đề, xác định chuyên đề cần kiểm tra thêm và tạo nhiệm vụ ôn tập. Điểm mô phỏng không được quảng bá là quy đổi chính xác điểm thi chính thức.

| Chỉ số | Ý nghĩa |
| --- | --- |
| Accuracy | Tỷ lệ trả lời đúng |
| Topic Mastery | Mức độ thành thạo chuyên đề |
| Average Response Time | Thời gian trả lời trung bình |
| Difficulty Performance | Kết quả theo độ khó |
| Completion Rate | Tỷ lệ hoàn thành |
| Mistake Frequency | Tần suất mắc lỗi |
| Improvement Rate | Tiến bộ theo thời gian |
| Knowledge Gap | Lỗ hổng kiến thức cần kiểm tra |
| Learning Consistency | Mức duy trì học tập |

Ví dụ đề 03: điểm mô phỏng 820, độ chính xác 70%, thời gian 138 phút. Tiếng Việt 80%, Anh 65%, Toán 75%, Tư duy KH 60%. Hàm số 90%, mũ – logarit 40%, xác suất 50%, Oxy 85%, hình không gian 35%. Ưu tiên ôn hình không gian, logarit và xác suất.

- Phân tích chuyên đề có tỷ lệ sai cao, dạng bài thường sai, câu cơ bản vẫn sai, mất nhiều thời gian, giảm sút, bỏ qua và thiếu dữ liệu luyện tập.

- Không kết luận học sinh đọc nhầm, bất cẩn hay quên công thức chỉ từ đáp án sai. Học sinh tự chọn nguyên nhân hoặc giáo viên xác nhận.

<a id="vact-sec-9"></a>

## §9 Cá nhân hóa lộ trình (Personalized Learning Path)

- Xác định chuyên đề ưu tiên; đề xuất bài giảng/tài liệu/bài tập phù hợp; tự động tạo nhiệm vụ hằng ngày.

- Đặt mục tiêu điểm, thời gian học mỗi ngày; cập nhật lộ trình khi có kết quả mới; kiểm tra lại chuyên đề từng yếu, ôn kiến thức cũ; giáo viên có thể điều chỉnh.

- Rule-based Recommendation đủ cho MVP, không cần AI; lộ trình phải lưu được, theo dõi và tính lại.

| Ngày | Chuyên đề | Nhiệm vụ mẫu |
| --- | --- | --- |
| 1 | Mũ và Logarit | Lý thuyết + 15 câu cơ bản |
| 2 | Mũ và Logarit | 15 câu vận dụng + câu sai |
| 3 | Xác suất | Công thức + 20 câu luyện tập |
| 4 | Hình không gian | Lý thuyết + ví dụ |
| 5 | Hình không gian | 15 câu vận dụng |
| 6 | Tổng hợp | 30 câu thuộc 3 chuyên đề yếu |
| 7 | Kiểm tra lại | Đánh giá tiến bộ, cập nhật lộ trình |

<a id="vact-sec-10"></a>

## §10 Sổ tay lỗi sai và ôn tập (Mistake Notebook)

| Tính năng | Mô tả |
| --- | --- |
| Auto-save Mistakes | Tự lưu câu sai |
| Categorization | Phân loại chuyên đề |
| Mistake Counter | Đếm số lần sai |
| Retry | Làm lại câu |
| Personal Notes | Ghi nguyên nhân sai |
| Explanation | Xem lời giải |
| Similar Questions | Đề xuất câu cùng dạng |
| Mastered Questions | Đánh dấu đã khắc phục |
| Spaced Repetition | Ôn lại theo chu kỳ, ví dụ 1–3–7 ngày |

<a id="vact-sec-11"></a>

## §11 Thư viện tài liệu và bài giảng

- Upload PDF, Word, PowerPoint, hình ảnh; video hoặc nhúng YouTube; đọc PDF trực tiếp; bài giảng Rich Text/Markdown, hỗ trợ LaTeX.

- Phân loại theo phần, chuyên đề và loại tài liệu. Học sinh tìm kiếm, xem trước PDF, đánh dấu tài liệu yêu thích và tải xuống khi được phép. Giáo viên và quản trị viên quản lý tài liệu theo quyền.

<a id="vact-sec-12"></a>

## §12 Thống kê, Gamification, hỏi đáp, tiện ích

Thống kê theo ngày/tuần/tháng/toàn thời gian: số câu, độ chính xác, điểm, thời gian học, tiến bộ và mức thành thạo chuyên đề. Ví dụ điểm qua 7 đề: 650, 710, 690, 780, 820, 860, 910. Số câu trong tuần: 20, 35, 15, 45, 30, 60, 25.

| Nhóm | Tính năng |
| --- | --- |
| Gamification | Daily Goal, Learning Streak, XP, Level, Achievement, Badges, Weekly Challenge, Leaderboard tự nguyện, Personal Record |
| Hỏi đáp | Hỏi dưới bài giảng/câu hỏi, gửi thắc mắc, yêu cầu giải thích, báo lỗi đáp án, thông báo phản hồi, kiểm duyệt |
| Tài khoản | Đăng ký/đăng nhập/đăng xuất; Google OAuth; xác thực email, quên mật khẩu; hồ sơ, mục tiêu |
| Tiện ích | Thông báo, tìm kiếm toàn hệ thống, bookmark, ghi chú, dark mode, responsive, feedback |
| Quyền riêng tư | Quản lý dữ liệu và quyền truy cập; không công khai kết quả cá nhân mặc định |

Gamification ưu tiên ghi nhận tiến bộ cá nhân thay vì tạo áp lực cạnh tranh.

<a id="vact-sec-13"></a>

## §13 Question Bank Management

Mỗi câu hỏi có ID, phần, chuyên đề, độ khó, nội dung, phương án, đáp án, điểm, lời giải, gợi ý, tags, thời gian ước tính, nguồn và trạng thái xuất bản. Có thể gắn nhiều chuyên đề và kỹ năng. Đề đã xuất bản giữ đúng phiên bản của từng câu hỏi.

Thêm, sửa, lưu trữ, tìm kiếm và lọc câu hỏi. Nhập theo mẫu Word, Excel hoặc CSV, báo lỗi và phát hiện trùng trước khi tạo bản nháp. Kiểm duyệt nguồn tài liệu, nhóm câu dùng chung dữ kiện và phiên bản trước khi xuất bản.

<a id="vact-sec-14"></a>

## §14 Exam Management

| Tính năng | Mô tả |
| --- | --- |
| Manual Exam Builder | Chọn từng câu |
| Automatic Exam Builder | Tự động tạo đề từ ngân hàng |
| Exam Blueprint | Thiết lập ma trận đề |
| Question Group | Nhóm câu dùng chung dữ kiện |
| Randomization | Xáo trộn câu/đáp án khi phù hợp |
| Exam Scheduling | Lịch mở đề |
| Access Control | Giới hạn đối tượng |
| Exam Preview | Xem trước đề |
| Exam Versioning | Quản lý phiên bản |
| Exam Statistics | Thống kê chất lượng đề |

<a id="vact-sec-15"></a>

## §15 CMS – Content Management System

Quản lý phần/chuyên đề/chuyên đề con; tạo/sửa/sắp thứ tự bài giảng; tải tài liệu/ảnh/video; liên kết câu hỏi với bài giảng; nội dung nháp/xuất bản; quản lý phiên bản tài liệu, quyền truy cập và xem trước giao diện học sinh. Giáo viên cập nhật không cần sửa source code.

<a id="vact-sec-16"></a>

## §16 Classroom Management và Teacher Dashboard

Tạo lớp, thêm học sinh bằng mã tham gia, giao bài tập/đề, đặt deadline, theo dõi kết quả từng học sinh, nhận diện chuyên đề yếu chung, xuất báo cáo. Dữ liệu hỗ trợ gia sư chuẩn bị bài dạy tiếp theo. Ví dụ dashboard 50 học sinh, điểm TB mô phỏng 782, hoàn thành bài 86%; học sinh 01 cần ôn logarit, 02 tiếng Anh, 03 xác suất, 04 đọc hiểu.

<a id="vact-sec-17"></a>

## §17 System Administration

| Module | Chức năng |
| --- | --- |
| User Management / RBAC | Quản lý người dùng, Student/Teacher/Admin |
| System Dashboard | Thống kê hoạt động |
| Moderation / Report Management | Kiểm duyệt, xử lý báo cáo lỗi |
| Audit Log | Nhật ký quản trị |
| Backup & Restore | Sao lưu và khôi phục |
| Storage Management | Quản lý dung lượng |
| System Settings / Error Monitoring | Cấu hình, theo dõi lỗi |

<a id="vact-sec-18"></a>

## §18 Cấu trúc điều hướng

| Nhóm sidebar | Mục |
| --- | --- |
| Tổng quan | Trang chủ, Lộ trình của tôi |
| Học tập | Tiếng Việt, Tiếng Anh, Toán, Tư duy khoa học, Luyện đề, Luyện tập tùy chỉnh, Thư viện tài liệu |
| Công cụ cá nhân | Sổ tay lỗi sai, Câu hỏi đã lưu, Ghi chú, Thống kê, Lịch học, Lớp học của tôi |
| Hỗ trợ | Hỏi đáp, Cài đặt |

Thiết kế wireframe riêng cho Trang chủ, Học theo chuyên đề, Luyện đề, Thư viện và Khu vực giáo viên. Điều hướng theo vai trò và ưu tiên luồng đang làm. Kiểm thử trên desktop và điện thoại, bằng bàn phím và màn hình cảm ứng. Chốt bố cục và nhận diện V-ACT ở T003.

<a id="vact-sec-19"></a>

## §19 Các tính năng đưa vào kế hoạch triển khai

| Tính năng | Phạm vi triển khai | Sprint và task |
| --- | --- | --- |
| Diagnostic Test | Bài đầu vào theo bốn phần. Kết quả cho biết chuyên đề cần ôn và mức độ bao phủ. | Sprint 6 · T079 |
| Knowledge Map | Bản đồ chuyên đề, quan hệ tiên quyết và tiến độ cá nhân. | Sprint 3 · T078 |
| Prerequisite Learning | Đề xuất bài nền trước bài nâng cao khi dữ liệu cho thấy cần ôn hoặc chưa đủ. | Sprint 7 · T080 |
| Question Versioning | Giữ đúng nội dung, phương án và đáp án của đề đã xuất bản và lượt làm cũ. | Sprint 4 · T024 |
| Bulk Question Import | Nhập .docx, .xlsx và CSV theo mẫu, xem trước và báo lỗi theo dòng. | Sprint 4 · T028 |
| Question Quality Analytics | Thống kê tỷ lệ đúng, số lượt hợp lệ và mức phân biệt theo phiên bản câu. | Sprint 10 · T081 |
| Distractor Analysis | Phân bố lựa chọn sai và số lượt bỏ trống theo phiên bản câu. | Sprint 10 · T082 |
| Exam Readiness | Mức sẵn sàng theo từng phần, kèm độ bao phủ, số mẫu và mức tin cậy. | Sprint 10 · T083 |
| PWA | Cài web app khi trình duyệt hỗ trợ. Lưu tệp giao diện công khai và có màn báo mất mạng. | Sprint 10 · T084 |
| Data Export | Xuất thống kê học tập hoặc báo cáo lớp ra Excel và PDF theo quyền. | Sprint 10 · T085 |

Mục 58 ghi tiêu chí nghiệm thu theo sprint. T024 và T028 áp dụng trong giai đoạn xây dựng ngân hàng câu hỏi. Các task T078–T085 được xếp sau tính năng nền tương ứng.

<a id="vact-sec-20"></a>

## §20 MVP và thứ tự phát triển

| Giai đoạn | Phạm vi |
| --- | --- |
| 1. Core MVP | Auth, chuyên đề, bản đồ, ngân hàng có versioning và nhập hàng loạt, bài giảng, luyện đề, chấm điểm, lịch sử. |
| 2. Personalized Learning | Bài đầu vào, thống kê theo phần, gợi ý kiến thức nền, lộ trình, sổ câu sai và lịch ôn. |
| 3. Learning Platform | Lớp học, giao bài, Dashboard giáo viên, phân tích câu hỏi, ước lượng sẵn sàng, PWA và xuất báo cáo. |
| 4. AI-powered Platform | Semantic search, RAG chatbot, giải thích, phân tích sai, biên soạn và adaptive learning nâng cao |

MVP ưu tiên luồng học và luyện đề. Kiểm tra đầu vào, bản đồ và kiến thức tiên quyết nằm trong luồng học trước beta. Phân tích nâng cao, xuất báo cáo và PWA có sprint triển khai riêng. AI thử nghiệm sau beta. Roadmap fresher bổ sung Sprint 0 ở tuần 1–2 và mốc làm thử một đề ở tuần 21.

<a id="vact-sec-21"></a>

## §21 Trạng thái thiết kế

Stack, ranh giới triển khai và dữ liệu đã được chốt ở mức thiết kế. Các tiêu chí thiết kế, triển khai và nghiệm thu nằm ở các mục 18, 19, 39, 56 và 58. Bước triển khai đầu tiên là một luồng dọc gồm đăng nhập, đọc cây chuyên đề và chạy một lượt làm đề với dữ liệu thử.

<a id="vact-sec-22"></a>

## §22 Bộ công nghệ chốt cho v2

| Thành phần | Công nghệ |
| --- | --- |
| Frontend | React + TypeScript, Vite, React Router |
| UI | Tailwind CSS + CSS custom properties. shadcn/ui chọn lọc, tuỳ biến theo V-ACT |
| Backend | TypeScript + Hono trên Cloudflare Workers |
| Database access / migrations | Supabase JS qua HTTPS, SQL migrations bằng Supabase CLI, PostgreSQL Functions/RPC |
| Database / hosting | PostgreSQL / Supabase Free |
| Authentication / Storage | Supabase Auth / Supabase Storage, private buckets |
| Vector Database | PostgreSQL + pgvector |
| State management / server state | Zustand / TanStack Query |
| Forms / validation | React Hook Form + Zod |
| Chart / math / PDF | Recharts / KaTeX / PDF.js |
| API Validation / Documentation | Zod, @hono/zod-openapi, OpenAPI và Swagger UI |
| Frontend hosting | Cloudflare Workers Static Assets, Vite SPA |
| Backend hosting | Cloudflare Workers Free, Hono |
| Version control / CI/CD | Git + GitHub / GitHub Actions |
| Local PostgreSQL | Supabase CLI + Docker cho môi trường local |
| Backend testing | Vitest, tích hợp Workers runtime, kiểm thử SQL/RLS |
| Frontend testing | Vitest + Playwright |

TypeScript dùng xuyên suốt web, API và hợp đồng dùng chung. API Hono điều phối nghiệp vụ trên Cloudflare Workers. PostgreSQL đảm nhận giao dịch nhiều bảng bằng SQL functions/RPC, Supabase Auth xử lý phiên đăng nhập, Storage giữ tệp và pgvector phục vụ giai đoạn AI. Hono trên Workers  •  Zod OpenAPI ([Hono trên Workers](<https://hono.dev/docs/getting-started/cloudflare-workers>)) ([Zod OpenAPI](<https://hono.dev/examples/zod-openapi>))

PostgreSQL hỗ trợ dữ liệu quan hệ, JSONB, Full-text Search, pgvector; chưa cần MongoDB, Elasticsearch hay Pinecone.

<a id="vact-sec-23"></a>

## §23 Hạn mức hạ tầng miễn phí đối chiếu ngày 01/12/2026

| Dịch vụ | Hạn mức đối chiếu |
| --- | --- |
| Supabase Database | 500 MB |
| Supabase Storage | 1 GB |
| Supabase Auth | 50.000 người dùng hoạt động/tháng |
| Supabase Egress | 5 GB uncached + 5 GB cached |
| Supabase pgvector | Dùng chung dung lượng PostgreSQL |
| Workers Free | 100.000 request/ngày, 10 ms CPU/lượt HTTP, 128 MB bộ nhớ |
| Workers Static Assets | 20.000 tệp mỗi phiên bản, tối đa 25 MiB/tệp |
| HTTPS / tên miền mặc định | workers.dev cho pilot |

Mục tiêu chi phí dịch vụ là 0 đồng/tháng cho pilot khoảng 50 học sinh, trong hạn mức. Supabase Free có thể tạm dừng sau một tuần không hoạt động và không kèm sao lưu tự động hoặc PITR. Theo dõi DB, Storage, egress, số request và CPU. Giảm lưu lượng và hoãn tính năng phụ trước khi chạm hạn mức. Mục tiêu chưa tính điện, Internet và thiết bị.

Nguồn hạn mức. Cloudflare Workers Limits  •  Supabase Pricing ([Cloudflare Workers Limits](<https://developers.cloudflare.com/workers/platform/limits/>)) ([Supabase Pricing](<https://supabase.com/pricing>))

<a id="vact-sec-24"></a>

## §24 Serverless Modular Monolith và REST API

| Tiêu chí | Monolithic | Modular Monolith | Microservices |
| --- | --- | --- | --- |
| Độ phức tạp | Thấp | Trung bình | Rất cao |
| Chi phí triển khai | Thấp | Thấp | Thường cao |
| Phát triển một mình | Tốt | Rất tốt | Kém |
| Phân chia nghiệp vụ | Hạn chế | Rõ ràng | Rất rõ |
| Dễ bảo trì mở rộng | Trung bình | Tốt | Tốt |
| Phù hợp dự án | Khá | Rất phù hợp | Chưa cần |

Mỗi module có trách nhiệm và API nội bộ rõ ràng. Các module triển khai chung một Cloudflare Worker. Hono chạy trên Web APIs, PostgreSQL thực thi thao tác cần tính nguyên tử. Chỉ xem xét tách AI hoặc analytics khi nhu cầu và số liệu vận hành cho thấy cần thiết.

![Kiến trúc triển khai tổng thể (Web trước, Mobile sau).](vact-design-v2-2-media/f2.png)

Kiến trúc triển khai tổng thể (Web trước, Mobile sau).

React/Vite và Hono phục vụ cùng origin từ Workers. /api/* đi vào Hono, deep link ứng dụng nhận SPA fallback. Web dùng SDK để làm việc với Supabase Auth và truyền bearer token vào Hono. Upload/tải trực tiếp qua Storage bằng URL ngắn hạn đã cấp quyền. Mobile tương lai dùng cùng REST API.

<a id="vact-sec-25"></a>

## §25 Module Backend

| Module | Trách nhiệm |
| --- | --- |
| Identity | Xác thực, phân quyền, hồ sơ |
| Curriculum | Phần, chuyên đề, chuyên đề con |
| Learning Content | Bài giảng, tài liệu, tiến độ |
| Question Bank | Câu hỏi, phiên bản, đáp án, lời giải |
| Assessment | Luyện đề, luyện tập, chấm điểm |
| Analytics | Phân tích năng lực |
| Recommendation | Bài tập, lộ trình cá nhân hóa |
| Revision | Lỗi sai, ôn ngắt quãng |
| Classroom | Lớp học, giao bài |
| Notification | Thông báo |
| Administration | Quản trị |
| AI | RAG, embedding, semantic search |

<a id="vact-sec-26"></a>

## §26 Layered Architecture

![Phân lớp và hướng phụ thuộc của backend.](vact-design-v2-2-media/f3.png)

Phân lớp và hướng phụ thuộc của backend.

Routes của Hono xác thực, kiểm tra Zod và chuyển yêu cầu cho use case. Use case điều phối nghiệp vụ, domain giữ quy tắc thuần, adapter Supabase xử lý Data API/RPC/Storage. Hono là điểm lắp ghép phụ thuộc. Quy tắc cần nhất quán khi ghi đồng thời được cưỡng chế trong PostgreSQL.

<a id="vact-sec-27"></a>

## §27 Cấu trúc repository đề xuất

vact-learning-platform/
├── apps/
│   ├── web/src/          app, layouts, features, components, styles
│   └── api/
│       ├── src/index.ts  Hono entrypoint
│       ├── src/modules/  identity, content, assessment, analytics, …
│       ├── src/middleware/ và src/infrastructure/
│       └── wrangler.jsonc
├── packages/contracts/   Zod schemas, DTOs và kiểu API
├── supabase/
│   ├── config.toml
│   ├── migrations/       SQL, grants, RLS, RPC và index
│   ├── tests/            kiểm thử SQL và phân quyền
│   └── seed.sql          dữ liệu thử
├── scripts/ai/           xử lý theo lô trên máy cá nhân
├── tests/e2e/            Playwright
└── .github/workflows/    CI, triển khai và smoke test

Không commit secrets, bản sao database production hoặc thông tin học sinh lên GitHub; backups/ chỉ dùng cho script hoặc dữ liệu giả lập đã loại thông tin cá nhân.

<a id="vact-sec-28"></a>

## §28 Nguyên tắc thiết kế

Chuẩn hóa 3NF cho dữ liệu nguồn và lưu bảng tổng hợp có chủ đích. UUID cho thực thể chính, timestamptz lưu UTC, numeric cho điểm/trọng số, CHECK hoặc enum cho trạng thái. Áp dụng archive cho nội dung đã dùng. Dùng PK ghép/UNIQUE cho bảng liên kết. Supabase CLI quản lý SQL migrations, seed và lịch sử migration. Các bảng dưới đây là mô hình logic.

<a id="vact-sec-29"></a>

## §29 Identity & User Management

| Bảng | Thuộc tính chính |
| --- | --- |
| auth.users | id, email, thông tin xác thực do Supabase quản lý |
| profiles | user_id (PK, FK), full_name, avatar_path, status, created_at |
| roles | id, name |
| user_roles | user_id, role_id |
| student_settings | user_id (PK, FK), target_score, exam_date, daily_study_minutes, time_zone |

![ERD module Identity; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.](vact-design-v2-2-media/f4.png)

ERD module Identity; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.

Không tự lưu mật khẩu. Student, Teacher, Admin; một tài khoản có nhiều vai trò qua user_roles. Hồ sơ chỉ lưu thông tin tối thiểu.

<a id="vact-sec-30"></a>

## §30 Curriculum & Learning Content

| Bảng | Thuộc tính chính |
| --- | --- |
| subjects | id, name, code, sort_order |
| topics | id, subject_id, parent_id, name, description, sort_order, status |
| topic_prerequisites | topic_id, prerequisite_topic_id |
| lessons | id, topic_id, title, content, lesson_type, sort_order, status |
| resources | id, title, description, resource_type, storage_path, external_url, file_type, file_size, uploaded_by, visibility, status, created_at |
| lesson_resources | lesson_id, resource_id |
| topic_resources | topic_id, resource_id |
| lesson_progress | user_id, lesson_id, status, progress_percent, completed_at |

![ERD module Curriculum; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.](vact-design-v2-2-media/f5.png)

ERD module Curriculum; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.

Self-referencing relationship cho phép tạo cây nhiều cấp: Toán > Hình học tọa độ Oxy > Phương trình đường thẳng > Khoảng cách điểm đến đường thẳng / góc giữa hai đường / vị trí tương đối; cùng cấp có phương trình đường tròn. Toán còn có mũ – logarit, xác suất thống kê. parent_id cùng subject, không tạo chu trình. Kiến thức tiên quyết cũng phải tránh chu trình.

Bản đồ dùng topics và topic_prerequisites hiện có. Mỗi cạnh có hướng từ chuyên đề nền tới chuyên đề đích. Tiến độ lấy từ dữ liệu riêng của người học. Khuyến nghị kiến thức nền đưa chuyên đề cần ôn vào đầu lộ trình và giữ đường dẫn tự chọn tới chuyên đề đích.

<a id="vact-sec-31"></a>

## §31 Question Bank

| Bảng | Thuộc tính chính |
| --- | --- |
| questions | id, created_by, status, created_at |
| question_versions | id, question_id, version_no, subject_id, group_version_id, content, difficulty, explanation, hint, estimated_seconds |
| question_options | id, question_version_id, content, sort_order |
| question_topics | question_version_id, topic_id, weight, is_primary |
| question_groups | id, created_by, status |
| question_group_versions | id, group_id, version_no, title, content |
| question_resources | question_version_id, resource_id |
| tags | id, name |
| question_tags | question_version_id, tag_id |
| question_answer_keys | question_version_id (PK, FK), correct_option_id (FK), scoring_rule_version |

![ERD module Question; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.](vact-design-v2-2-media/f6.png)

ERD module Question; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.

Quan hệ bổ sung. questions tạo nhiều question_versions. question_versions có tối đa một question_answer_keys và nhiều question_options, question_topics, question_tags, question_resources. Dữ kiện chung gắn qua group_version_id. Bảng tags, topics và resources liên kết qua các bảng trung gian.

Question group lưu một đoạn văn, hình ảnh hoặc bảng chung cho nhóm câu (ví dụ: nội dung chính, suy luận, phân tích, vận dụng). Khi tạo đề hoặc xáo trộn câu phải giữ nhóm phù hợp. Versioning bảo toàn lịch sử: questions là định danh ổn định, question_versions lưu nội dung từng phiên bản, options, tags và chuyên đề gắn phiên bản; đề và bài làm tham chiếu phiên bản cụ thể. Dữ kiện chung cũng có phiên bản. Nội dung đã xuất bản được coi là bất biến; sửa bằng phiên bản mới. Có thể bổ sung source và published_at theo SRS.

Một câu có thể gắn nhiều chuyên đề. Ví dụ Q001-V1: logarit weight 0,7 (is_primary=true); hàm số weight 0,3 (false). Tổng trọng số bằng 1. Sai một câu chỉ là tín hiệu cần kiểm tra thêm, không xác định chắc chắn nguyên nhân.

Đáp án đúng và quy tắc chấm nằm trong schema private. Mỗi câu đã xuất bản có đúng một đáp án thuộc phiên bản câu. Payload cho học sinh trong lúc làm bài chỉ có nội dung và phương án được phép hiển thị.

<a id="vact-sec-32"></a>

## §32 Assessment System

| Bảng | Thuộc tính chính |
| --- | --- |
| exams | id, title, description, exam_type, created_by, status |
| exam_versions | id, exam_id, version_no, duration_minutes, scoring_method, published_at |
| exam_sections | id, exam_version_id, subject_id, title, sort_order |
| exam_questions | id, exam_section_id, question_version_id, points, sort_order |
| exam_blueprints | id, name, duration_minutes, created_by |
| blueprint_rules | id, blueprint_id, subject_id, topic_id, difficulty, question_count |
| attempts | id, user_id, exam_version_id, mode, status, started_at, expires_at, submitted_at, finalized_at, raw_score, max_score, revision, start_key, start_payload_hash |
| attempt_questions | id, attempt_id, question_version_id, exam_question_id, sort_order, points, option_order |
| attempt_answers | attempt_question_id (PK, FK), selected_option_id (FK, tùy chọn), is_correct, awarded_points, time_spent_seconds, is_marked, answered_at |
| attempt_mutations | attempt_id (FK), operation, mutation_id, payload_hash, result JSONB, created_at. PK (attempt_id, operation, mutation_id). |

![ERD module Assessment; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.](vact-design-v2-2-media/f7.png)

ERD module Assessment; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.

exam_blueprints và blueprint_rules giữ quan hệ 1:N. exam_questions trỏ tới question_versions. attempt_questions có thể tham chiếu exam_questions và luôn tham chiếu question_versions. attempt_answers tối đa một bản ghi cho mỗi câu. selected_option_id có thể rỗng khi bỏ trống và được kiểm tra với question_options của đúng phiên bản.

Dùng attempts chung cho EXAM, TOPIC_PRACTICE, CUSTOM_PRACTICE, WEAK_TOPIC, MISTAKE_REVIEW và DIAGNOSTIC. exam_version_id và exam_question_id có thể NULL khi luyện tự tạo. attempt_questions khóa question_version, thứ tự và điểm. Mỗi đáp án lưu selected_option_id trỏ tới phương án thuộc phiên bản trong snapshot. Cờ đánh dấu độc lập với việc đã trả lời.

Diagnostic Test dùng mode DIAGNOSTIC và phiên bản đề đã duyệt. Ma trận đề quy định số câu theo bốn phần. Kết quả đầu vào ghi độ bao phủ của từng phần và làm dữ liệu khởi tạo cho lộ trình.

![Trạng thái hiển thị và giao dịch chốt lượt làm.](vact-design-v2-2-media/f8.png)

Trạng thái hiển thị và giao dịch chốt lượt làm.

PostgreSQL xác định hạn bằng thời điểm sau khi lấy khóa dòng lượt làm. Lần đọc, lưu hoặc nộp sau hạn có thể kích hoạt chốt bằng các đáp án đã lưu hợp lệ. Trình duyệt chỉ hiển thị đồng hồ và yêu cầu chốt. Lượt hết hạn khi offline được chốt khi kết nối lại hoặc đến lần truy cập sau.

<a id="vact-sec-32-1"></a>

## §32.1 Giao dịch SQL qua RPC

| RPC dự kiến | Giao dịch và điều kiện |
| --- | --- |
| start_attempt | Dùng auth.uid(), kiểm tra quyền đề và phiên bản đã xuất bản. Tạo lượt và snapshot câu trong một giao dịch. Khóa nghiệp vụ/UNIQUE cho lượt thi đang mở theo user và đề nếu áp dụng. UNIQUE (user_id, start_key). Cùng khóa và hash trả lượt cũ, khác hash trả 409. |
| save_attempt_answers | Khóa dòng attempts. Kiểm tra quyền, revision, lựa chọn và hạn bằng clock_timestamp() sau khi khóa. Ghi batch, cập nhật revision và ghi mutation cùng giao dịch. Gặp hết hạn thì chốt dữ liệu cũ và trả trạng thái nghiệp vụ để Hono ánh xạ 409 sau commit. |
| submit_attempt | Khóa cùng dòng. Chốt snapshot đáp án hợp lệ, ghi điểm và attempt_topic_results, cập nhật bảng tổng hợp lõi, sổ câu sai và các bản ghi cần thiết. Lượt đã chấm trả kết quả cũ. Lỗi SQL rollback. Đề xuất/lộ trình cập nhật riêng theo attempt_id duy nhất nếu phát sinh công việc ngoài giao dịch. |
| publish_question / publish_exam | Kiểm tra toàn vẹn, khóa danh sách phiên bản và rubric. Bảng đã xuất bản bất biến. Scope quyền ghi dựa trên vai trò, trạng thái và người phụ trách nội dung. |

Hàm SQL mặc định dùng quyền người gọi. Nếu cần SECURITY DEFINER để đọc bảng riêng, dùng owner tối thiểu, search_path cố định, tên đối tượng đầy đủ, thu hồi EXECUTE khỏi PUBLIC và cấp đúng role. Kiểm tra auth.uid() ngay trong RPC. Mã lỗi nghiệp vụ ổn định, ánh xạ tại Hono.

<a id="vact-sec-33"></a>

## §33 Learning Analytics

| Bảng | Thuộc tính chính |
| --- | --- |
| student_topic_stats | user_id, topic_id, total_weight, correct_weight, attempts_count, mastery_score, last_practiced_at |
| attempt_topic_results | attempt_id, topic_id, correct_weight, total_weight, accuracy |
| student_subject_stats | user_id, subject_id, total_answered, total_correct, accuracy |
| daily_learning_stats | user_id, study_date, questions_answered, correct_count, study_seconds |
| mastery_snapshots | user_id, topic_id, mastery_score, snapshot_date |

![ERD module Analytics; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.](vact-design-v2-2-media/f9.png)

ERD module Analytics; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.

Dữ liệu tổng hợp có thể tái tính từ attempts, attempt_questions, attempt_answers và metadata phiên bản. Không cần Data Warehouse riêng. Nên tách dữ liệu câu bỏ trống và số câu phân biệt để tránh thổi phồng năng lực bằng làm lặp.

<a id="vact-sec-34"></a>

## §34 Personalized Learning & Recommendation

| Bảng | Thuộc tính chính |
| --- | --- |
| study_plans | id, user_id, title, start_date, end_date, status, generated_at |
| study_plan_items | id, plan_id, topic_id, lesson_id, task_type, scheduled_date, target_questions, reason, status |
| study_plan_item_attempts | plan_item_id, attempt_id |
| recommendations | id, user_id, topic_id, recommendation_type, priority_score, reason, status, created_at |

![ERD module Recommendation; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.](vact-design-v2-2-media/f10.png)

ERD module Recommendation; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.

Lộ trình là dữ liệu bền vững; có thể theo dõi, cập nhật, liên kết bài làm thực tế. Nhiệm vụ có thể tham chiếu bài học hoặc yêu cầu luyện chuyên đề. Nên bổ sung importance_score của topic theo quy tắc nghiệp vụ và lưu phiên bản thuật toán khi cần đối chiếu.

<a id="vact-sec-35"></a>

## §35 Mistake Notebook & Revision

| Bảng | Thuộc tính chính |
| --- | --- |
| student_mistakes | user_id, question_id, latest_wrong_attempt_question_id, wrong_count, last_wrong_at, resolved_at, mistake_reason |
| review_schedules | id, user_id, question_id, next_review_at, interval_days, repetition_count |
| question_bookmarks | user_id, question_id, created_at |
| student_notes | id, user_id, topic_id, question_id, content, created_at |
| resource_bookmarks | user_id, resource_id, created_at |

![ERD module Revision; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.](vact-design-v2-2-media/f11.png)

ERD module Revision; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.

Lỗi sai tổng hợp từng học sinh, lịch sử từng lần lấy từ attempt_answers. Làm lại đúng thì cập nhật đã khắc phục, không xóa lịch sử. Sổ tay có thể chọn phiên bản câu sai để xem lại chính xác.

<a id="vact-sec-36"></a>

## §36 Classroom Management

| Bảng | Thuộc tính chính |
| --- | --- |
| classrooms | id, teacher_id, name, description, join_code_hash, status |
| classroom_members | classroom_id, user_id, joined_at, status |
| assignments | id, classroom_id, title, description, exam_version_id, lesson_id, due_date |
| assignment_submissions | id, assignment_id, user_id, attempt_id, submitted_at, status |
| teacher_feedback | id, teacher_id, student_id, submission_id, content, created_at |

![ERD module Classroom; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.](vact-design-v2-2-media/f12.png)

ERD module Classroom; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.

Giáo viên chỉ truy cập học sinh thuộc lớp mình quản lý. Bài được giao phải trỏ đến đề hoặc bài học hợp lệ; kiểm tra người nộp là thành viên và bài làm đúng người, đúng đề.

<a id="vact-sec-37"></a>

## §37 Các bảng mở rộng

| Bảng | Chức năng |
| --- | --- |
| notifications | Thông báo cá nhân |
| question_reports | Báo cáo câu hỏi lỗi |
| discussions / discussion_replies | Hỏi đáp, phản hồi |
| achievements / user_achievements | Thành tựu |
| audit_logs | Nhật ký thao tác quản trị |
| content_import_jobs | Theo dõi nhập hàng loạt |

<a id="vact-sec-38"></a>

## §38 ERD tổng thể (rút gọn)

![ERD tổng thể – quan hệ nghiệp vụ chính, giản lược.](vact-design-v2-2-media/f13.png)

ERD tổng thể – quan hệ nghiệp vụ chính, giản lược.

Sơ đồ tổng thể lược bỏ các bảng trung gian hoặc phụ; ERD theo module và bảng thuộc tính ở các mục trước mới là tham chiếu chi tiết.

Quan hệ bổ sung. question_versions 1:0..1 question_answer_keys. attempts 1:N attempt_mutations. Phương án đã chọn liên kết với question_options của đúng phiên bản và là nguồn phân tích phương án nhiễu.

<a id="vact-sec-39"></a>

## §39 Ràng buộc toàn vẹn và index

| Bảng | Ràng buộc |
| --- | --- |
| subjects | UNIQUE(code) |
| topics | parent_id cùng subject, không chu trình |
| question_versions | UNIQUE(question_id, version_no) |
| question_answer_keys | Mỗi phiên bản câu đã xuất bản có một đáp án. FK ghép kiểm đúng phiên bản câu của correct_option_id. |
| question_topics | UNIQUE(question_version_id, topic_id); 0 &lt; weight ≤ 1; tổng weight = 1 |
| exam_versions | duration_minutes > 0 khi giới hạn thời gian |
| exam_questions | points > 0 |
| attempt_answers | Một dòng cho mỗi attempt_question. RPC kiểm tra phương án thuộc đúng phiên bản của câu. |
| student_topic_stats | correct_weight ≤ total_weight |
| lesson_progress | 0 ≤ progress_percent ≤ 100 |
| classroom_members | UNIQUE(classroom_id, user_id) |
| question_bookmarks | UNIQUE(user_id, question_id) |

RPC publish kiểm tra ràng buộc nhiều dòng, gồm tổng trọng số và cấu hình chấm phù hợp loại câu. RPC ghi bài làm xác minh auth.uid(), quyền sở hữu, trạng thái, hạn giờ và quan hệ câu/lựa chọn. Các khóa và ràng buộc duy nhất phải hoạt động cả khi gọi Data API trực tiếp.

CREATE INDEX idx_topics_subject ON topics(subject_id);
CREATE INDEX idx_question_topics_topic ON question_topics(topic_id);
CREATE INDEX idx_question_versions_subject_difficulty
    ON question_versions(subject_id, difficulty);
CREATE INDEX idx_attempts_user_date ON attempts(user_id, started_at DESC);
CREATE INDEX idx_attempt_questions_attempt ON attempt_questions(attempt_id);
CREATE UNIQUE INDEX idx_student_topic ON student_topic_stats(user_id, topic_id);
CREATE INDEX idx_review_schedule ON review_schedules(user_id, next_review_at);

Không index mọi cột. Tránh index trùng với PK/UNIQUE đã tạo. Dùng EXPLAIN ANALYZE khi có dữ liệu thực tế.

<a id="vact-sec-40"></a>

## §40 Learning Analytics Engine

RPC chốt bài lưu điểm, đúng/sai/bỏ trống và kết quả theo phần/chuyên đề trong cùng giao dịch. Kiểm thử tác động khi gọi lại dựa trên dữ liệu lượt làm. Giữ raw_score và max_score để đối soát. Điểm mô phỏng được ghi rõ trên kết quả.

Accuracy(t) = số câu đúng của chuyên đề t / số câu đã trả lời thuộc t × 100.

Nếu một câu thuộc nhiều chuyên đề: Accuracy(t) = 100 × Σ(wᵢ × cᵢ) / Σwᵢ, trong đó wᵢ là trọng số của câu đối với chuyên đề, cᵢ = 1 nếu đúng, 0 nếu sai. Câu bỏ trống theo dõi riêng. Nếu mẫu số bằng 0, trả về chưa đủ dữ liệu thay vì 0%.

Mastery Score: M = 0,6A + 0,4R. A là độ chính xác tích lũy; R là độ chính xác gần đây; M nằm trong 0–100. Ví dụ A=65%, R=80% thì M=71. Với ít hơn 10 câu phân biệt, hiển thị chưa đủ dữ liệu, đề xuất bài kiểm tra bổ sung; không mặc định yếu.

| M (khi đủ dữ liệu) | Diễn giải |
| --- | --- |
| 0–39 | Ưu tiên kiến thức nền |
| 40–59 | Cần ôn tập thêm |
| 60–79 | Khá, cần củng cố |
| 80–100 | Thành thạo tốt, duy trì |

Trọng số 60/40, ngưỡng 10 và các khoảng điểm là business rules tham khảo, chưa kiểm chứng thực nghiệm. Chốt cửa sổ gần đây trong SRS (ví dụ 20 câu phân biệt gần nhất), đo thêm độ khó, thời gian và độ tin cậy; không đánh đồng một lượt luyện lặp với đánh giá độc lập.

<a id="vact-sec-40-1"></a>

## §40.1 Thống kê câu hỏi, phương án nhiễu và mức sẵn sàng

Thống kê chất lượng nhóm theo question_version_id và dùng lượt đã chấm, mỗi người lấy lần trả lời hợp lệ đầu tiên cho phiên bản trong tập phân tích. Trả số mẫu, tỷ lệ đúng và mức phân biệt giữa hai nhóm điểm cao/thấp theo tổng điểm của phần đã loại chính câu đang xét. Ngưỡng mẫu và cách chia nhóm được chốt trong tiêu chí nghiệm thu trước khi hiển thị chỉ số phân biệt.

Phân tích phương án nhiễu trả số người chọn từng phương án theo phiên bản. Số lượt đã thấy câu bằng tổng lượt đã chọn cộng lượt bỏ trống. Dashboard giáo viên chỉ hiển thị tổng hợp trong phạm vi được phân quyền.

Mức sẵn sàng dùng những lượt đánh giá gần đây theo từng phần, gồm độ chính xác, độ bao phủ và số câu phân biệt. Hiển thị thời điểm tính và trạng thái chưa đủ dữ liệu. Ngưỡng đủ mẫu và cách tính mức tin cậy được xác lập bằng dữ liệu pilot. Thang hiển thị là chỉ báo ôn tập.

<a id="vact-sec-41"></a>

## §41 Recommendation Engine

Priority Score: P = 0,5W + 0,3I + 0,2F. W = 100 − M (mức cần cải thiện), I = độ quan trọng chuyên đề giáo viên thiết lập, F = mức cần ôn lại theo thời gian từ lần học gần nhất; tất cả chuẩn hóa 0–100. Ví dụ W=70, I=90, F=40 thì P=70. Chốt quy tắc tính F trong SRS.

| Priority | Hành động |
| --- | --- |
| ≥70 | Ưu tiên đưa vào lộ trình |
| 45–69 | Ôn tập thông thường |
| &lt;45 | Duy trì bằng bài định kỳ |

Ví dụ thứ tự ưu tiên: Mũ và Logarit (86), Hình không gian (78), Xác suất (64), Oxy (35), Hàm số (21). Xử lý thiếu dữ liệu bằng diagnostic test; chọn chuyên đề ưu tiên, xét kiến thức tiên quyết và thời lượng học, sinh nhiệm vụ bài giảng/luyện tập/kiểm tra lại.

<a id="vact-sec-42"></a>

## §42 Adaptive Practice Engine

| Mastery Score | Phân bố bài tập đề xuất |
| --- | --- |
| Chưa đủ dữ liệu | Kiểm tra chẩn đoán |
| 0–39 | 80% cơ bản, 20% trung bình |
| 40–59 | 50% cơ bản, 50% trung bình |
| 60–79 | 20% cơ bản, 60% trung bình, 20% nâng cao |
| 80–100 | 30% trung bình, 70% nâng cao |

Ưu tiên câu chưa làm, câu từng sai, chủ đề liên quan và độ khó phù hợp; hạn chế lặp quá nhiều. Nếu ngân hàng thiếu câu, điều chỉnh phân bố và thông báo rõ. Tạo lộ trình dựa trên dữ liệu và rule, không cần gọi AI.

![Luồng xử lý sau khi học sinh nộp bài.](vact-design-v2-2-media/f14.png)

Luồng xử lý sau khi học sinh nộp bài.

<a id="vact-sec-43"></a>

## §43 Quy chuẩn

Đường dẫn cơ sở cùng origin là /api/v1. API dùng JSON, JWT Bearer, phân trang và bộ lọc được định danh. Khai báo routes và schema Zod từ @hono/zod-openapi, sinh /api/v1/openapi.json. Swagger UI dành cho local/preview. ID thực dùng UUID, chuỗi ngắn trong ví dụ để dễ đọc.

<a id="vact-sec-44"></a>

## §44 Authentication & User API

Supabase Auth đảm nhiệm đăng nhập, đăng xuất, refresh token; API quản lý hồ sơ và quyền.

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| GET | /users/me | Hồ sơ |
| PATCH | /users/me | Cập nhật hồ sơ |
| GET | /users/me/settings | Cài đặt học tập |
| PUT | /users/me/settings | Cập nhật mục tiêu và múi giờ |
| GET | /admin/users | Danh sách người dùng |
| PATCH | /admin/users/{id}/roles | Phân quyền |
| PATCH | /admin/users/{id}/status | Quản lý trạng thái |

![Luồng xác thực JWT và gọi API.](vact-design-v2-2-media/f15.png)

Luồng xác thực JWT và gọi API.

Xác minh chữ ký qua JWKS của Supabase Auth với khóa bất đối xứng, kiểm tra issuer, audience theo cấu hình, thời hạn và sub. Worker dùng client Supabase theo request với publishable key và JWT của chính người gọi. Phân quyền vai trò và từng đối tượng dùng dữ liệu PostgreSQL, RLS/grants và kiểm tra trong RPC. Supabase JWT ([Supabase JWT](<https://supabase.com/docs/guides/auth/jwts>))

<a id="vact-sec-45"></a>

## §45 Curriculum & Learning API

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| GET | /subjects | Danh sách 4 phần |
| GET | /subjects/{id}/topics | Cây chuyên đề |
| GET | /topics/{id} | Chi tiết |
| GET | /topics/{id}/lessons | Bài học |
| GET | /topics/{id}/resources | Tài liệu |
| GET | /lessons/{id} | Chi tiết bài giảng |
| PUT | /lessons/{id}/progress | Tiến độ |
| GET | /resources | Thư viện theo subjectId, topicId, type, q, sort, page |
| GET | /resources/{id}/access-url | URL ký có hạn, no-store |
| GET | /search | Tìm kiếm |

<a id="vact-sec-46"></a>

## §46 Question Bank & CMS API

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| GET | /admin/questions | Danh sách câu hỏi |
| POST | /admin/questions | Tạo câu hỏi |
| PUT | /admin/questions/{id} | Tạo phiên bản mới |
| POST | /admin/questions/{id}/publish | Xuất bản |
| DELETE | /admin/questions/{id} | Archive |
| POST | /admin/questions/import | Nhập hàng loạt |
| POST | /admin/question-groups | Tạo nhóm |
| POST | /admin/topics | Thêm chuyên đề |
| PATCH | /admin/topics/{id} | Sửa chuyên đề |
| POST | /admin/lessons | Tạo bài giảng |
| PUT | /admin/lessons/{id} | Sửa bài giảng |
| POST | /admin/resources/upload-url | Cấp object key và URL ký cho staging |
| POST | /admin/resources | Xác nhận upload, ghi metadata và trạng thái kiểm tra |
| DELETE | /admin/resources/{id} | Archive/xóa |

Bổ sung CRUD và publish cho exam, blueprint, group version, tag, resource tùy SRS. Quy trình upload kiểm tra file hợp lệ và đối chiếu object tồn tại trước khi xác nhận metadata.

T028 chuẩn hóa dữ liệu Word dạng bảng, Excel và CSV về cùng schema. Kiểm nội dung, phương án và đáp án theo từng dòng. Bước xác nhận tạo bản nháp bằng cùng quy tắc kiểm tra và khóa chống lặp, sau đó người có quyền duyệt để xuất bản.

<a id="vact-sec-47"></a>

## §47 Exam & Practice API

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| GET | /exams | Danh sách đề |
| GET | /exams/{id} | Thông tin đề |
| POST | /exams/{id}/start | Bắt đầu làm đề |
| POST | /practice/sessions | Tạo lượt luyện |
| GET | /attempts/{id} | Khôi phục |
| PUT | /attempts/{id}/answers/{itemId} | Lưu một đáp án |
| PUT | /attempts/{id}/answers | Lưu nhiều đáp án |
| POST | /attempts/{id}/submit | Nộp bài |
| GET | /attempts/{id}/result | Kết quả |
| GET | /attempts/{id}/review | Xem lại |
| GET | /attempts | Lịch sử |

Ví dụ tạo lượt luyện tập:

POST /api/v1/practice/sessions
Authorization: Bearer <access_token>
Content-Type: application/json
Idempotency-Key: c6f5697b-c6b7-4ad7-8864-9fe175af471d
{
  "mode": "TOPIC_PRACTICE",
  "topicIds": ["topic-logarit"],
  "questionCount": 15,
  "difficulty": ["EASY", "MEDIUM"],
  "durationMinutes": 30,
  "excludeMasteredQuestions": true
}

Response:

{
  "attemptId": "attempt-001",
  "status": "IN_PROGRESS",
  "totalQuestions": 15,
  "revision": 0,
  "serverNow": "2026-11-27T06:00:00Z",
  "startedAt": "2026-11-27T06:00:00Z",
  "expiresAt": "2026-11-27T06:30:00Z"
}

Lưu đáp án:

PUT /api/v1/attempts/attempt-001/answers/item-001
{
  "selectedOptionId": "option-b",
  "isMarked": false,
  "expectedRevision": 3,
  "mutationId": "81905189-cc23-4bed-a041-041c814d7a2a"
}

Lưu thành công trả revision mới, savedAt và isAnswered. Gửi lại cùng mutationId với cùng nội dung nhận kết quả đã lưu. Revision cũ hoặc cùng mutationId với nội dung khác trả 409. Batch đáp án thành công toàn bộ hoặc rollback toàn bộ. Exam Mode chỉ dùng DTO đã loại đáp án, lời giải và các cờ chấm trước thời điểm được công bố.

POST /exams/{id}/start, POST /practice/sessions và POST /attempts/{id}/submit nhận Idempotency-Key. Tạo lượt trả attemptId, revision, serverNow và expiresAt. GET /attempts/{id} trả câu, thứ tự, trạng thái đã làm/đánh dấu và revision. Nộp hết hạn chốt snapshot đã xác nhận. Nếu vẫn còn mạng, UI đợi batch đã gửi được xác nhận trước khi nộp thường. Tránh gửi đáp án lần đầu trong yêu cầu nộp.

selectedOptionId nhận ID của phương án thuộc đúng phiên bản câu hoặc null để xóa lựa chọn. Mỗi đề có quy định công bố kết quả và lời giải. Người xem ngoài phạm vi tài nguyên nhận 404 nếu cần tránh lộ sự tồn tại của tài nguyên.

<a id="vact-sec-48"></a>

## §48 Analytics API

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| GET | /analytics/dashboard | Dashboard |
| GET | /analytics/subjects | Năng lực theo phần |
| GET | /analytics/topics | Theo chuyên đề |
| GET | /analytics/topics/{id} | Chi tiết chuyên đề |
| GET | /analytics/weak-topics | Cần cải thiện |
| GET | /analytics/progress | Tiến bộ |
| GET | /analytics/activity | Hoạt động |
| GET | /attempts/{id}/analytics | Phân tích bài |

Ví dụ response:

{
  "subject": "Mathematics",
  "topic": "Logarithm",
  "answeredQuestions": 20,
  "correctQuestions": 8,
  "accuracy": 40,
  "masteryScore": 45,
  "assessmentStatus": "NEEDS_REVIEW",
  "recommendation": {
    "type": "TOPIC_PRACTICE",
    "questionCount": 15,
    "difficulty": "EASY"
  }
}

<a id="vact-sec-49"></a>

## §49 Recommendation & Study Plan API

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| GET | /recommendations | Danh sách đề xuất |
| POST | /recommendations/{id}/start | Bắt đầu luyện |
| POST | /study-plans/generate | Tạo lộ trình |
| GET | /study-plans/current | Lộ trình hiện tại |
| GET | /study-plans/today | Nhiệm vụ hôm nay |
| PATCH | /study-plan-items/{id} | Cập nhật nhiệm vụ |
| POST | /study-plans/{id}/recalculate | Tính lại |

<a id="vact-sec-50"></a>

## §50 Mistake Notebook API

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| GET | /mistakes | Danh sách câu sai |
| GET | /mistakes/topics | Phân loại |
| PATCH | /mistakes/{questionId} | Nguyên nhân sai |
| POST | /mistakes/practice | Luyện lại |
| GET | /reviews/due | Câu đến hạn ôn |
| GET | /bookmarks/questions | Câu đã lưu |
| PUT | /bookmarks/questions/{id} | Lưu |
| DELETE | /bookmarks/questions/{id} | Bỏ lưu |
| POST | /notes | Tạo ghi chú |
| PATCH | /notes/{id} | Sửa ghi chú |

<a id="vact-sec-51"></a>

## §51 Classroom & Teacher API

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| POST | /classrooms | Tạo lớp |
| GET | /classrooms | Danh sách lớp |
| POST | /classrooms/join | Tham gia lớp |
| GET | /classrooms/{id}/students | Danh sách học sinh |
| GET | /classrooms/{id}/analytics | Phân tích lớp |
| GET | /classrooms/{id}/students/{userId}/analytics | Theo dõi học sinh |
| POST | /classrooms/{id}/assignments | Giao bài |
| GET | /assignments | Bài được giao |
| POST | /assignments/{id}/submit | Nộp bài |
| POST | /submissions/{id}/feedback | Nhận xét |

<a id="vact-sec-51-1"></a>

## §51.1 API và dữ liệu cho các tính năng mục 19

| Tính năng | Điểm tích hợp |
| --- | --- |
| Bản đồ và kiến thức nền | GET /subjects/{id}/knowledge-map. Trả node, cạnh có hướng và tiến độ được phép đọc. Lộ trình dùng cùng đồ thị để xếp bài nền. |
| Bài kiểm tra đầu vào | POST /diagnostics/sessions nhận Idempotency-Key. Tạo lượt DIAGNOSTIC. Dùng luồng nộp và kết quả attempts hiện có. |
| Phân tích câu hỏi | GET /teacher/question-analytics, lọc theo lớp, phiên bản câu và khoảng ngày. Tính từ attempts, attempt_questions, attempt_answers và question_options. |
| Mức sẵn sàng | GET /analytics/readiness trả chỉ số của người dùng theo phần, số mẫu, độ bao phủ, mức tin cậy và cờ thiếu dữ liệu. |
| Xuất báo cáo | POST /reports/export nhận phạm vi, khoảng ngày và định dạng xlsx/pdf. Kiểm quyền trước truy vấn, giới hạn số dòng pilot và trả tệp no-store. |
| PWA | Web manifest và service worker phục vụ cùng origin. Cache chỉ gồm tệp giao diện công khai. Khi offline, hiển thị trạng thái kết nối cho các luồng cần máy chủ. |

Question Versioning và Bulk Question Import dùng các API ngân hàng câu hỏi của mục 46. Gắn khóa phiên bản, ngưỡng dữ liệu và phạm vi báo cáo vào hợp đồng OpenAPI tương ứng.

<a id="vact-sec-52"></a>

## §52 Pagination & Error Handling

GET /api/v1/admin/questions?subject=math&page=1&pageSize=20
{
  "items": [], "page": 1, "pageSize": 20,
  "totalItems": 1250, "totalPages": 63
}

Giới hạn pageSize 50, whitelist trường sắp xếp và dùng ID làm khóa phụ để thứ tự ổn định. Ví dụ lỗi theo Problem Details dùng Content-Type application/problem+json, code ổn định và requestId để đối soát.

{
  "title": "Không thể thay đổi lượt làm đã nộp",
  "status": 409,
  "code": "ATTEMPT_ALREADY_SUBMITTED",
  "requestId": "req-8ffb"
}

| HTTP code | Ý nghĩa |
| --- | --- |
| 200 / 201 / 204 | Thành công / tạo mới / không nội dung |
| 400 | Dữ liệu không hợp lệ |
| 401 / 403 | Chưa xác thực / không có quyền |
| 404 | Không tìm thấy |
| 409 | Xung đột nghiệp vụ |
| 429 | Vượt giới hạn request |
| 500 | Lỗi hệ thống |

<a id="vact-sec-53"></a>

## §53 Security Design

| Vấn đề | Giải pháp |
| --- | --- |
| Authentication | Supabase Auth |
| Authorization | JWT + RBAC theo PostgreSQL + object-level checks + RLS/grants |
| SQL Injection | Tham số RPC, bộ lọc được phép, truy vấn SQL tham số hóa |
| XSS | Sanitize HTML, Content Security Policy |
| Brute force | Rate limiting |
| Lộ đáp án | DTO riêng Exam Mode; không đưa đáp án tới client |
| API key/secrets | Wrangler Secrets và CI secrets. Frontend chỉ có URL Supabase và publishable key. |
| Tài liệu | Private bucket + signed URL ngắn hạn |
| Upload nguy hiểm | Kiểm tra MIME, magic bytes, định dạng và dung lượng |
| Thời gian thi | Server-side validation |
| Nộp nhiều lần | Transaction + idempotency |
| Mất dữ liệu | Backup định kỳ và thử restore |
| Quyền riêng tư | Thu thập tối thiểu; giới hạn người được xem |

Đặt bảng lõi và dữ liệu chấm trong schema nghiệp vụ không được Data API expose. Schema api chỉ công bố view/RPC theo allowlist và quyền tối thiểu. Bảng được expose hoặc truy cập trực tiếp phải bật RLS và có grants/policies rõ. View dùng security_invoker khi dựa vào RLS bên dưới. Các hàm nâng quyền phải tự kiểm tra danh tính, vai trò, đối tượng và payload. Supabase RLS  •  Database Functions ([Supabase RLS](<https://supabase.com/docs/guides/database/postgres/row-level-security>)) ([Database Functions](<https://supabase.com/docs/guides/database/functions>))

Pilot ưu tiên Google OAuth cho người dùng đủ điều kiện hoặc tài khoản lớp do quản trị viên cấp bằng quy trình riêng. Kiểm tra luồng mời, xác minh và khôi phục trước beta. Giới hạn email mặc định và điều khoản của nhà cung cấp là đầu mục xác minh trước triển khai thật.

<a id="vact-sec-54"></a>

## §54 Performance Optimization

Phân trang, chọn đúng cột, gom RPC, tận dụng index và cache tài nguyên công khai theo version. Hạn chế autosave bằng debounce và gom theo lượt, mỗi tab chỉ gửi một batch đang chờ. Đo trường hợp 50 lượt nộp gần đồng thời, kiểm tra thời gian CPU Worker và độ trễ Supabase. Phiên làm bài và dữ liệu cá nhân dùng Cache-Control: no-store.

Ước lượng: 50 học sinh × 30 câu/ngày × 180 ngày = 270.000 lượt trả lời. Giả định 350 byte/lượt cho dữ liệu/index liên quan, khoảng 94,5 MB (18,9% của 500 MB). Chưa tính câu hỏi, văn bản, tài khoản, bảng khác, WAL/overhead và vector; phải đo bằng PostgreSQL. Hạn mức có thể không đủ lâu dài; theo dõi dung lượng và backup, không xóa lịch sử tùy tiện.

<a id="vact-sec-55"></a>

## §55 File Storage Design

Supabase Storage/
├── question-images/
├── lesson-images/
├── documents/
├── avatars/
└── temporary-uploads/

| Nội dung | Nơi lưu |
| --- | --- |
| Câu hỏi, lời giải, công thức LaTeX | PostgreSQL dạng text |
| Hình ảnh câu hỏi/bài giảng, PDF | Supabase Storage |
| PDF dung lượng lớn | Google Drive link cấp quyền |
| Video | Nhúng video có quyền sử dụng |
| Embedding | PostgreSQL pgvector |

Lưu metadata và object key trong PostgreSQL. Tệp vào bucket tạm bằng URL có hạn, ràng buộc path do server sinh. Xác nhận owner, kích thước, định dạng và kiểm tra nội dung trước khi xuất bản. Dùng URL ký ngắn hạn cho PDF/media với đủ quyền. Theo dõi egress và dọn upload bỏ dở theo hạn lưu. Supabase Storage buckets ([Supabase Storage buckets](<https://supabase.com/docs/guides/storage/buckets/fundamentals>))

<a id="vact-sec-56"></a>

## §56 Deployment Architecture

![Kiến trúc triển khai miễn phí.](vact-design-v2-2-media/f16.png)

Kiến trúc triển khai miễn phí.

| Environment | Frontend | Backend | Database |
| --- | --- | --- | --- |
| Development | Vite dev server | Wrangler dev | Supabase CLI local |
| Pilot / production | Workers Static Assets | Hono Worker /api/* | Supabase Free |
| Preview | Workers Static Assets | Worker riêng | Supabase project thử với dữ liệu giả lập |

Local dùng Vite, Wrangler và Supabase CLI. Preview dùng Worker và Supabase tách khỏi production, với dữ liệu giả lập. Dùng workers.dev cho pilot. Ưu tiên bản thử luồng đọc lớp và một lượt làm bài để đo CPU, thời gian phản hồi và giới hạn dịch vụ.

![Quy trình tích hợp và triển khai liên tục.](vact-design-v2-2-media/f17.png)

Quy trình tích hợp và triển khai liên tục.

CI lint, typecheck, chạy Vitest và thử SQL migrations trên DB sạch. Triển khai lần lượt migration tương thích ngược, build Vite, deploy Worker và smoke test. Quay về Worker đã biết tốt nếu smoke test lỗi. Khi schema đã đổi, ưu tiên migration sửa tiếp. Sao lưu DB và tệp Storage ngoài Git, thử phục hồi trước beta. Cloudflare SPA routing  •  Vitest trên Workers  •  Supabase SQL migrations ([Cloudflare SPA routing](<https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/>)) ([Vitest trên Workers](<https://developers.cloudflare.com/workers/testing/vitest-integration/>)) ([Supabase SQL migrations](<https://supabase.com/docs/guides/local-development/database-migrations>))

Kiểm thử PWA trên HTTPS. Kiểm tra cài đặt nếu trình duyệt hỗ trợ, bản giao diện khi mất mạng và cập nhật cache sau triển khai. Request API, tài liệu riêng tư, đáp án và báo cáo dùng mạng trực tiếp và không ghi vào service-worker cache.

Routing kiểm chứng ở preview bằng assets.directory trỏ tới Vite dist, not_found_handling cấu hình single-page-application và run_worker_first cho /api/*. Kiểm tra deep link nhận index.html, API sai tuyến trả JSON 404, tệp có fingerprint được cache, và API cá nhân dùng no-store. Redirect của Supabase Auth được allowlist riêng cho local, preview và production.

Checklist beta gồm xác minh tài khoản pilot, bật quan sát requestId/mã lỗi/CPU mà không ghi JWT hoặc nội dung bài làm, kiểm tra 50 phiên đồng thời, diễn tập phục hồi DB và Storage, và xác minh quota trên dashboard. Dùng thời điểm vận hành pilot để đo p95 thay vì coi con số dự kiến là benchmark.

<a id="vact-sec-57"></a>

## §57 Kế hoạch 38 tuần dành cho fresher

Nguồn lập kế hoạch là V-ACT Learning Platform — Roadmap chi tiết cho fresher (v2.2). Khung 38 tuần gồm Sprint 0 chuẩn bị và 12 sprint phát triển, có khoảng 25% đệm cho học và sửa lỗi. 85 task gốc giữ ID và phạm vi. 375 task con thuộc T001–T085 và 8 bài chuẩn bị Z.1–Z.8 có thời lượng và điều kiện hoàn thành riêng.

Mốc kiểm tra đầu tiên ở cuối tuần 21 (Sprint 5): 3–5 người làm thử một đề từ đầu đến cuối.

Beta ở tuần 34–36. Thử nghiệm AI cục bộ ở tuần 37–38, sau khi beta ổn định.

Tuần là mốc tương đối. Effort 1–6 giờ được ghi ở từng task con. Ngày cụ thể, người thực hiện và priority của từng task chưa được giao trong roadmap.

| Sprint | Tuần | Kết quả chính<br>Task gốc |
| --- | --- | --- |
| 0 Chuẩn bị | 1–2 | Nắm công cụ và kiến thức nền<br>(bổ sung) |
| 1 Foundation | 3–5 | Luồng dọc React → Hono → Supabase chạy trên preview<br>T001–T009 |
| 2 Identity | 6–8 | Đăng nhập, vai trò, RLS qua ca thử<br>T010–T015 |
| 3 Nội dung | 9–12 | Cây chuyên đề, thư viện, bản đồ kiến thức<br>T016–T022, T078 |
| 4 Ngân hàng câu hỏi | 13–16 | Phiên bản, xuất bản, nhập hàng loạt<br>T023–T030 |
| 5 Assessment | 17–21 | Làm đề, lưu, khôi phục, nộp, chấm<br>T031–T039 |
| 6 Phân tích | 22–23 | Dashboard và bài kiểm tra đầu vào<br>T040–T045, T079 |
| 7 Cá nhân hóa | 24–26 | Lộ trình và kiến thức tiên quyết<br>T046–T051, T080 |
| 8 Revision | 27–28 | Sổ câu sai và lịch ôn<br>T052–T056 |
| 9 Classroom | 29–30 | Giao bài, dữ liệu lớp theo quyền<br>T057–T061 |
| 10 Phân tích nâng cao | 31–33 | Chất lượng câu hỏi, PWA, xuất báo cáo<br>T081–T085 |
| 11 Kiểm thử, beta | 34–36 | Rà soát tổng, kiểm tải, phục hồi, beta<br>T062–T070 |
| 12 AI thử nghiệm | 37–38 | pgvector và RAG chạy cục bộ<br>T071–T077 |

![Roadmap 38 tuần, chi tiết theo bảng và danh sách task bên dưới.](vact-design-v2-2-media/f18.png)

Roadmap 38 tuần, chi tiết theo bảng và danh sách task bên dưới.

<a id="vact-sec-58"></a>

## §58 Checklist theo sprint và task con

<a id="vact-sec-58-1"></a>

## §58.1 Cách làm việc và điều kiện mở PR

0.1 Quy tắc làm việc

- Một việc một lúc. Chỉ mở một task con tại một thời điểm. Xong, merge, rồi mới sang việc tiếp theo.

- Mỗi task con = một nhánh = một PR nhỏ. Tên nhánh ví dụ feature/T009-2-deploy-preview. Commit nhiều lần, câu commit ngắn và rõ.

- Quy tắc 2×. Nếu đã mất gấp đôi thời gian ước lượng mà chưa xong: dừng lại, ghi lại đã thử gì, rồi hỏi mentor hoặc đọc lại tài liệu chính thức. Không ngồi một mình quá nửa ngày với cùng một lỗi.

- Viết test ngay khi làm. Mục “Xong khi” của mỗi task con nên được biến thành test (Vitest hoặc SQL) càng sớm càng tốt. Sprint 11 chỉ là rà soát tổng thể, không phải lúc bắt đầu viết test.

- Phần khó cần người xem. Task gắn nhãn 🔒 (RLS, RPC, JWT, chấm điểm, phân quyền) cần mentor hoặc người có kinh nghiệm review trước khi merge.

- Demo cuối sprint. Mỗi sprint kết thúc bằng buổi demo 10 phút cho một người thật và ghi lại phản hồi.

- Không tự thêm tính năng. Việc nào không có trong tài liệu thì ghi vào backlog, không làm xen vào.

0.2 Cách đọc một task con

Định dạng: Mã (thời gian) Tên việc. Làm: các bước. ✅ Xong khi: điều kiện kiểm tra được.

Nhãn: 🔒 = phần nhạy cảm cần review; 🧠 = có kiến thức mới cần học trước; ⚠️ = lưu ý rủi ro. Mã T009.2 là task con thứ 2 của task gốc T009 trong tài liệu v2.1.

0.3 Checklist trước khi mở PR (Definition of Done rút gọn)

- Chạy được ở local; pnpm typecheck, pnpm lint, pnpm test đều qua.

- Thay đổi database có file migration SQL; chạy supabase db reset từ DB sạch vẫn thành công.

- API mới có schema Zod và xuất hiện trong OpenAPI.

- Có test cho đường chính và ít nhất một ca lỗi hoặc ca sai quyền.

- Không có secret, token hay đáp án trong code, log hoặc commit.

- PR ghi rõ: làm gì, test thế nào, kèm ảnh chụp màn hình nếu có giao diện.

0.4 Công cụ cần cài

Node.js bản LTS, pnpm, Git, Docker Desktop (cho Supabase local), Supabase CLI, Wrangler (Cloudflare), VS Code. Tài khoản: GitHub, Cloudflare, Supabase (gói Free), Google Cloud Console (cho OAuth).

0.6 Khi bị kẹt

- Đọc kỹ thông báo lỗi, tìm dòng đầu tiên chứa tên file của mình.

- Tìm trong tài liệu chính thức của Hono, Cloudflare Workers, Supabase, Zod, TanStack Query, Vitest.

- Thu nhỏ vấn đề: tạo ví dụ ngắn nhất tái hiện lỗi.

- Ghi lại: mong đợi gì, thấy gì, đã thử gì.

- Hỏi mentor, đính kèm bản ghi ở bước 4.

Sprint 0 — Chuẩn bị và học nền (tuần 1–2)

Phần bổ sung cho người mới, không nằm trong 85 task gốc. Mỗi bài học kết thúc bằng một bài tập nhỏ chạy được.

☐  Z.1 (4h) Git và GitHub. Làm: tạo repo thử, tạo nhánh, commit, push, mở PR, tự merge. ✅ Xong khi: có một PR đã merge.

☐  Z.2 (6h) 🧠 TypeScript cơ bản. Làm: học kiểu, interface, type, union, async/await, import/export. Viết hàm calcAccuracy(correct, total) trả number | null (null khi total = 0). ✅ Xong khi: chạy được bằng tsx và có 3 ca thử.

☐  Z.3 (6h) 🧠 React và Vite. Làm: component, props, useState, useEffect, gọi fetch. Viết trang đồng hồ đếm ngược 60 giây. ✅ Xong khi: trang chạy bằng pnpm dev.

☐  Z.4 (6h) 🧠 SQL và PostgreSQL. Làm: CREATE TABLE, khóa chính/ngoại, JOIN, GROUP BY, giao dịch BEGIN/COMMIT, index. Tạo 3 bảng users, questions, answers và truy vấn độ chính xác theo user. ✅ Xong khi: truy vấn trả đúng với 10 dòng dữ liệu tự nhập.

☐  Z.5 (4h) 🧠 Hono trên Workers. Làm: tạo Hono hello world, chạy wrangler dev, thêm route có tham số và một middleware ghi log. ✅ Xong khi: gọi bằng trình duyệt thấy JSON.

☐  Z.6 (6h) 🧠 Supabase và RLS. Làm: supabase start, tạo bảng notes, bật RLS, viết policy “chỉ đọc dòng của mình”, thử với 2 user. ✅ Xong khi: user A không thấy ghi chú của user B.

☐  Z.7 (4h) 🧠 Zod và TanStack Query. Làm: viết schema Zod cho một câu hỏi, parse dữ liệu đúng/sai; dùng useQuery gọi một API giả. ✅ Xong khi: hiển thị được trạng thái loading, lỗi, dữ liệu.

☐  Z.8 (4h) Đọc tài liệu thiết kế. Làm: đọc mục 1–3, 24, 28–32, 53 của v2.1; viết 10 dòng tóm tắt “hệ thống làm gì”; ghi lại câu hỏi chưa hiểu. ✅ Xong khi: đã trao đổi với mentor về các câu hỏi đó.

Sprint 1 — Project Foundation (tuần 3–5)

Mục tiêu: một luồng dọc chạy từ React đến Hono và Supabase trên preview, cùng hợp đồng API ban đầu.

T001 · Chốt P0/P1 và quy tắc điểm, hạn giờ, công bố kết quả

Phạm vi trong bản thiết kế v2.1. Chốt P0/P1 và quy tắc điểm, hạn giờ, công bố kết quả.

☐  T001.1 (2h) Lập bảng tính năng. Làm: tạo bảng (GitHub Project hoặc Google Sheet) với cột: tên tính năng, mục trong tài liệu, mô tả một dòng. Chép các tính năng ở mục 4–19. ✅ Xong khi: mọi tính năng có một dòng.

☐  T001.2 (2h) Gán P0/P1/P2. Làm: dựa vào mục 20 — Core MVP là P0, Personalized Learning là P1, Classroom và phần còn lại là P2. Gửi mentor duyệt. ✅ Xong khi: mọi dòng có nhãn và mentor đã duyệt.

☐  T001.3 (2h) Viết quy tắc điểm. Làm: ghi rõ mỗi câu có points, tổng điểm đề, câu bỏ trống = 0 điểm, điểm hiển thị là “điểm mô phỏng” chứ không phải quy đổi chính thức. ✅ Xong khi: có một trang quy tắc kèm 3 ví dụ tính tay.

☐  T001.4 (1.5h) Viết quy tắc hạn giờ. Làm: mỗi đề có duration_minutes; thời gian do server quyết định; hết giờ hệ thống tự nộp bằng đáp án đã lưu; cảnh báo khi còn ít thời gian. ✅ Xong khi: quy tắc được ghi cùng ví dụ một ca hết giờ.

☐  T001.5 (1.5h) Viết quy tắc công bố kết quả. Làm: Exam Mode không xem lời giải trước khi nộp; sau nộp xem được kết quả và lời giải; Practice Mode theo chính sách lượt luyện. ✅ Xong khi: có bảng “chế độ × thời điểm được xem đáp án”.

T002 · SRS có actor, use case, tiêu chí và trường hợp ngoại lệ

Phạm vi trong bản thiết kế v2.1. SRS có actor, use case, tiêu chí và trường hợp ngoại lệ.

☐  T002.1 (2h) Liệt kê actor. Làm: Student, Teacher, Admin, khách chưa đăng nhập; ghi mỗi actor làm được gì (một dòng). ✅ Xong khi: có bảng actor.

☐  T002.2 (3h) Liệt kê use case P0. Làm: ví dụ đăng nhập, xem cây chuyên đề, đọc bài giảng, làm đề, nộp bài, xem kết quả. Mỗi use case một dòng: actor, mục tiêu. ✅ Xong khi: mỗi use case P0 có mã UC-01…

☐  T002.3 (4h) Viết tiêu chí và ngoại lệ cho 5 use case quan trọng. Làm: với từng use case ghi luồng chính và ngoại lệ (mất mạng, hết giờ, nộp hai lần, token hết hạn, đề còn nháp). ✅ Xong khi: mỗi ngoại lệ có kết quả mong đợi.

☐  T002.4 (1.5h) Review SRS. Làm: gửi mentor, sửa theo góp ý. ✅ Xong khi: SRS được duyệt.

T003 · Nhận diện và wireframe V-ACT

Phạm vi trong bản thiết kế v2.1. Thiết kế nhận diện và wireframe V-ACT theo luồng học, làm bài và ôn tập. Duyệt trên desktop và điện thoại.

☐  T003.1 (3h) Chọn nhận diện cơ bản. Làm: chọn bảng màu (có biến thể sáng/tối), một font chữ hỗ trợ tiếng Việt, logo chữ đơn giản. Kiểm tra bản quyền font và icon. ✅ Xong khi: có trang “style guide” ghi màu, font, cỡ chữ.

☐  T003.2 (4h) Wireframe Trang chủ. Làm: vẽ bằng Figma hoặc giấy; gồm điểm gần nhất, năng lực bốn phần, nhiệm vụ hôm nay, đề đang làm dở. ✅ Xong khi: có hình bản desktop và điện thoại.

☐  T003.3 (4h) Wireframe Học theo chuyên đề. Làm: cây chuyên đề, trang chuyên đề (lý thuyết, bài giảng, bài tập, kiểm tra). ✅ Xong khi: có hình hai kích thước.

☐  T003.4 (4h) Wireframe Phòng thi. Làm: câu hỏi, dữ kiện chung, đáp án, đồng hồ, bảng câu (đã làm/chưa/đánh dấu), nút nộp. ✅ Xong khi: có hình hai kích thước.

☐  T003.5 (3h) Wireframe Thư viện. Làm: tìm kiếm, bộ lọc, danh sách, xem trước PDF. ✅ Xong khi: có hình hai kích thước.

☐  T003.6 (3h) Wireframe Khu vực giáo viên. Làm: danh sách lớp, giao bài, dashboard lớp, soạn câu hỏi. ✅ Xong khi: có hình bản desktop.

☐  T003.7 (3h) Sidebar và duyệt. Làm: vẽ sidebar theo mục 18 (Tổng quan, Học tập, Công cụ cá nhân, Hỗ trợ). Cho 2–3 người xem trên desktop và điện thoại, ghi phản hồi. ✅ Xong khi: mentor duyệt và wireframe cập nhật theo góp ý.

T004 · Chốt bảng private/api, rubric, revision và ràng buộc dữ liệu

Phạm vi trong bản thiết kế v2.1. Chốt bảng private/api, rubric, revision và ràng buộc dữ liệu.

☐  T004.1 (3h) ERD Identity và Curriculum. Làm: vẽ bằng dbdiagram.io hoặc draw.io theo mục 29–30. ✅ Xong khi: ERD có đủ bảng, khóa, quan hệ.

☐  T004.2 (4h) ERD Question và Assessment. Làm: theo mục 31–32, chú ý question_versions, attempt_questions, attempt_mutations. ✅ Xong khi: ERD khớp tài liệu.

☐  T004.3 (3h) 🔒 Phân loại schema. Làm: bảng nào vào schema private (đáp án, quy tắc chấm), bảng/view/RPC nào công bố ở schema api. Mặc định: đáp án luôn ở private. ✅ Xong khi: có bảng phân loại, mentor duyệt.

☐  T004.4 (3h) Danh sách ràng buộc. Làm: chép mục 39 thành checklist UNIQUE, CHECK, FK; thêm quy tắc revision và rubric. ✅ Xong khi: mỗi bảng có danh sách ràng buộc dự kiến.

☐  T004.5 (1.5h) Review. ✅ Xong khi: mentor đã duyệt thiết kế.

T005 · Monorepo, lockfile, branch protection, PR kiểm tra

Phạm vi trong bản thiết kế v2.1. Tạo monorepo, lockfile, branch protection và tối thiểu một PR kiểm tra.

☐  T005.1 (1.5h) Tạo repo. Làm: tạo repo GitHub, README.md, .gitignore cho Node. ✅ Xong khi: clone về máy chạy được.

☐  T005.2 (2h) 🧠 pnpm workspace. Làm: tạo pnpm-workspace.yaml với apps/web, apps/api, packages/shared. ✅ Xong khi: pnpm install ở thư mục gốc chạy được và sinh pnpm-lock.yaml.

☐  T005.3 (2h) TypeScript, ESLint, Prettier. Làm: tsconfig.base.json dùng chung, ESLint và Prettier ở gốc, script typecheck, lint. ✅ Xong khi: hai lệnh chạy qua trên repo rỗng.

☐  T005.4 (1h) Branch protection. Làm: Settings → Branches → bảo vệ main: bắt buộc PR, bắt buộc check xanh. Thêm PR template theo mục 0.3. ✅ Xong khi: push thẳng vào main bị chặn.

☐  T005.5 (2h) 🧠 GitHub Actions. Làm: workflow chạy khi có PR: cài pnpm, typecheck, lint. ✅ Xong khi: một PR thử hiện check xanh.

T006 · Khởi tạo Hono, Wrangler, health, form lỗi chuẩn

Phạm vi trong bản thiết kế v2.1. Khởi tạo Hono TypeScript, Wrangler, /api/v1/health và form lỗi chuẩn.

☐  T006.1 (2h) Tạo project Hono. Làm: dùng template Hono cho Cloudflare Workers vào apps/api; cấu hình wrangler (name, compatibility_date). ✅ Xong khi: pnpm --filter api dev chạy.

☐  T006.2 (1.5h) Endpoint health. Làm: GET /api/v1/health trả { status: ok, time }. ✅ Xong khi: gọi bằng trình duyệt thấy JSON.

☐  T006.3 (2h) Form lỗi chuẩn. Làm: định nghĩa dạng lỗi { error: { code, message, requestId } }; dùng app.onError và app.notFound để mọi lỗi và 404 đều trả JSON. ✅ Xong khi: gọi route không tồn tại nhận JSON 404 đúng dạng.

☐  T006.4 (1.5h) requestId. Làm: middleware sinh requestId, gắn vào header trả về và vào log (không ghi JWT). ✅ Xong khi: mỗi phản hồi có header X-Request-Id.

☐  T006.5 (1.5h) Test đầu tiên. Làm: Vitest gọi /api/v1/health và route sai. ✅ Xong khi: pnpm test qua.

T007 · Khởi tạo React/Vite, routes, deep link

Phạm vi trong bản thiết kế v2.1. Khởi tạo React/Vite và routes, chạy build SPA và kiểm thử deep link.

☐  T007.1 (1.5h) Tạo project. Làm: Vite React TypeScript vào apps/web. ✅ Xong khi: pnpm --filter web dev hiện trang mặc định.

☐  T007.2 (2h) React Router. Làm: cài react-router, tạo routes rỗng: /, /login, /learn, /exam/:id, /teacher, /admin. ✅ Xong khi: mỗi route hiện tiêu đề riêng.

☐  T007.3 (1.5h) Layout và 404. Làm: layout chung và trang không tìm thấy. ✅ Xong khi: vào route sai hiện trang 404.

☐  T007.4 (2h) Build và deep link. Làm: pnpm build, chạy vite preview, mở thẳng /exam/1 rồi F5. ✅ Xong khi: không lỗi 404 khi tải lại trang.

T008 · Supabase CLI, SQL baseline, seed, kiểu DB sinh tự động

Phạm vi trong bản thiết kế v2.1. Khởi tạo Supabase CLI, SQL baseline, seed và kiểu DB sinh từ schema.

☐  T008.1 (2h) Khởi tạo Supabase local. Làm: supabase init, supabase start (cần Docker). ✅ Xong khi: mở được Studio ở local.

☐  T008.2 (3h) Migration baseline. Làm: supabase migration new baseline; tạo schema private và api, bảng profiles tối thiểu. ✅ Xong khi: supabase db reset thành công.

☐  T008.3 (2h) Seed. Làm: viết supabase/seed.sql với vài dòng dữ liệu giả. ✅ Xong khi: sau db reset dữ liệu giả có sẵn.

☐  T008.4 (2h) Sinh kiểu TypeScript. Làm: supabase gen types typescript --local, lưu vào packages/shared, thêm script pnpm gen:types. ✅ Xong khi: import được kiểu DB trong cả web và api.

T009 · Deploy Worker cùng Static Assets, gọi Supabase

Phạm vi trong bản thiết kế v2.1. Deploy Worker thử cùng Static Assets, gọi Supabase với dữ liệu giả lập.

☐  T009.1 (3h) Tạo Supabase project preview. Làm: tạo project riêng cho preview, đẩy migration bằng supabase db push. Không dùng dữ liệu thật. ✅ Xong khi: bảng có trên project preview.

☐  T009.2 (3h) 🧠 Worker phục vụ SPA. Làm: trong cấu hình Wrangler đặt assets.directory trỏ tới thư mục dist của Vite, not_found_handling là single-page-application, run_worker_first cho /api/*. ✅ Xong khi: wrangler dev mở được / và deep link.

☐  T009.3 (2h) Hono gọi Supabase. Làm: thêm @supabase/supabase-js, đọc URL và key từ biến môi trường; đọc một bảng dữ liệu giả. ✅ Xong khi: /api/v1/... trả dữ liệu từ Supabase local.

☐  T009.4 (2h) Secrets. Làm: wrangler secret put cho khóa phía server; frontend chỉ có URL Supabase và publishable key. ✅ Xong khi: không có secret nào trong repo.

☐  T009.5 (2h) Deploy preview. Làm: wrangler deploy lên Worker preview. Kiểm: deep link nhận index.html, API sai tuyến trả JSON 404. ✅ Xong khi: cả hai kiểm tra qua trên URL workers.dev.

☐  T009.6 (3h) Luồng dọc. Làm: React gọi /api/v1/... bằng TanStack Query và hiển thị dữ liệu giả. Ghi lại CPU time của request (wrangler tail). ✅ Xong khi: trang web trên preview hiển thị dữ liệu lấy từ Supabase qua Hono.

☐  T009.7 (2h) Hợp đồng API ban đầu. Làm: thêm @hono/zod-openapi, mô tả health và một route thử, bật Swagger UI. ✅ Xong khi: mở được trang tài liệu API và gọi thử thành công.

Nghiệm thu Sprint 1. Một luồng dọc chạy từ React đến Hono và Supabase trên preview, cùng hợp đồng API ban đầu. Demo cho mentor.

Sprint 2 — Identity & Authorization (tuần 6–8)

Mục tiêu: phiên Auth hợp lệ và các ca chặn truy cập sai vai trò đều qua API và cơ sở dữ liệu.

T010 · Đi hết OAuth hoặc luồng cấp tài khoản, kiểm thử logout và refresh

Phạm vi trong bản thiết kế v2.1. Đi hết OAuth hoặc luồng cấp tài khoản, kiểm thử logout và refresh.

☐  T010.1 (3h) 🧠 Tạo Google OAuth client. Làm: Google Cloud Console → OAuth consent screen → tạo Client ID loại Web; dán Client ID và Secret vào Supabase Auth → Providers → Google. ✅ Xong khi: Supabase hiển thị Google đã bật.

☐  T010.2 (2h) Redirect allowlist. Làm: trong Supabase Auth → URL Configuration, thêm riêng URL local, preview, production (mỗi môi trường một dự án Supabase). ✅ Xong khi: không có địa chỉ ký tự đại diện quá rộng.

☐  T010.3 (3h) Đăng nhập bằng supabase-js. Làm: tạo supabaseClient ở web (chỉ URL và publishable key), gọi signInWithOAuth({ provider: 'google' }). ✅ Xong khi: đăng nhập ở local thấy user mới trong Supabase Studio.

☐  T010.4 (2h) Logout và refresh. Làm: gọi signOut(), lắng nghe onAuthStateChange, kiểm tra token hết hạn tự làm mới. ✅ Xong khi: reload vẫn đăng nhập; logout xóa phiên.

☐  T010.5 (3h) Luồng tài khoản lớp do admin cấp. Làm: ghi quy trình admin tạo/mời tài khoản, thử cấp một tài khoản, đăng nhập và khôi phục mật khẩu. Ghi chú giới hạn email mặc định của nhà cung cấp. ✅ Xong khi: có tài liệu một trang và một tài khoản thử đăng nhập được.

T011 · Login, callback, màn lỗi và focus trên mobile

Phạm vi trong bản thiết kế v2.1. Hoàn thành login, callback, màn lỗi và focus trên mobile.

☐  T011.1 (3h) Trang /login. Làm: nút đăng nhập Google, tên sản phẩm, đúng theo wireframe T003. ✅ Xong khi: bấm nút chuyển sang Google.

☐  T011.2 (3h) Route /auth/callback. Làm: chờ có session rồi chuyển hướng (tạm về /). ✅ Xong khi: đăng nhập xong về đúng trang, không nhấp nháy.

☐  T011.3 (2h) Màn lỗi. Làm: xử lý người dùng hủy, mất mạng, lỗi nhà cung cấp; thông báo tiếng Việt và nút thử lại. ✅ Xong khi: mô phỏng được 3 ca lỗi.

☐  T011.4 (2h) Focus và điện thoại. Làm: kiểm thứ tự Tab, focus nhìn thấy rõ, thử trên điện thoại thật. ✅ Xong khi: đăng nhập được trên một máy iOS hoặc Android.

T012 · Hồ sơ, vai trò, grants và RLS 🔒

Phạm vi trong bản thiết kế v2.1. Tạo hồ sơ, vai trò, grants và RLS. Kiểm thử quyền sửa hồ sơ.

☐  T012.1 (3h) Migration Identity. Làm: tạo profiles, roles, user_roles, student_settings theo mục 29; seed 3 vai trò Student, Teacher, Admin. ✅ Xong khi: supabase db reset thành công.

☐  T012.2 (3h) Trigger tạo hồ sơ. Làm: khi có user mới trong auth.users tự tạo profiles, student_settings và gán vai trò Student. Teacher và Admin chỉ do admin gán. ✅ Xong khi: đăng nhập lần đầu sinh đủ 3 bản ghi.

☐  T012.3 (3h) 🔒 RLS và grants. Làm: bật RLS; policy cho phép đọc và sửa hồ sơ của chính mình; không ai tự sửa user_roles; thu hồi quyền mặc định, chỉ cấp tối thiểu cho role authenticated. ✅ Xong khi: mọi bảng mới đều có RLS bật.

☐  T012.4 (3h) 🔒 Hàm kiểm vai trò. Làm: viết hàm kiểm vai trò dùng trong policy, cố định search_path, thu hồi EXECUTE khỏi PUBLIC, cấp đúng role. ✅ Xong khi: policy gọi được hàm và không lộ bảng riêng.

☐  T012.5 (3h) Test SQL. Làm: viết test: user A sửa hồ sơ A được; sửa hồ sơ B bị chặn; tự nâng quyền bị chặn. ✅ Xong khi: 3 ca đều đúng và chạy trong CI.

T013 · Xác minh JWT/JWKS 🔒

Phạm vi trong bản thiết kế v2.1. Xác minh JWT/JWKS, kiểm token hết hạn và issuer/audience không hợp lệ.

☐  T013.1 (2h) Middleware Bearer. Làm: đọc header Authorization; thiếu token trả 401 theo form lỗi chuẩn. ✅ Xong khi: gọi route bảo vệ không token nhận 401 JSON.

☐  T013.2 (4h) 🧠 Xác minh bằng JWKS. Làm: dùng thư viện jose xác minh chữ ký theo JWKS của Supabase, cache JWKS trong bộ nhớ Worker. ✅ Xong khi: token thật được chấp nhận.

☐  T013.3 (2h) Kiểm claim. Làm: kiểm iss, aud, exp; lấy sub làm userId đặt vào context Hono. ✅ Xong khi: handler đọc được userId.

☐  T013.4 (3h) Test token xấu. Làm: tạo token hết hạn, sai issuer, sai audience, sai chữ ký. ✅ Xong khi: cả 4 ca đều trả 401.

☐  T013.5 (2h) ⚠️ Đo CPU. Làm: đo CPU time của route có xác minh JWT bằng wrangler tail hoặc dashboard; ghi kết quả vào tài liệu. ✅ Xong khi: có con số CPU; nếu gần 10 ms thì báo mentor ngay (giới hạn Workers Free).

T014 · Ma trận Student/Teacher/Admin với API và Data API 🔒

Phạm vi trong bản thiết kế v2.1. Kiểm ma trận Student/Teacher/Admin với cả API và Data API.

☐  T014.1 (2h) Lập ma trận quyền. Làm: bảng vai trò × tài nguyên × thao tác (đọc, ghi) cho các route và bảng đã có. ✅ Xong khi: mentor duyệt ma trận.

☐  T014.2 (2h) Middleware requireRole. Làm: đọc vai trò từ DB theo userId, trả 403 nếu không đủ quyền. ✅ Xong khi: route admin chặn Student.

☐  T014.3 (3h) Test qua API. Làm: mỗi ô của ma trận một ca test. ✅ Xong khi: tất cả qua.

☐  T014.4 (4h) Test qua Data API. Làm: dùng publishable key và token từng vai trò gọi thẳng REST của Supabase; bảng private không truy cập được; bảng công bố theo policy. ✅ Xong khi: không có đường vòng nào đọc được dữ liệu sai quyền.

☐  T014.5 (1h) Ghi quyết định. Làm: ghi vào docs/decisions.md đường phân quyền nào là chính và đường nào chỉ để dự phòng, sau khi hỏi mentor. ✅ Xong khi: có ghi chú được duyệt.

T015 · Khung điều hướng riêng cho học sinh, giáo viên, quản trị

Phạm vi trong bản thiết kế v2.1. Dựng khung điều hướng riêng cho học sinh, giáo viên và quản trị. Kiểm thử quyền và responsive.

☐  T015.1 (3h) GET /api/v1/me. Làm: trả hồ sơ và danh sách vai trò. ✅ Xong khi: web hiển thị tên và vai trò.

☐  T015.2 (3h) Layout học sinh. Làm: sidebar 4 nhóm theo mục 18; mục chưa làm trỏ trang “Sắp có”. ✅ Xong khi: mọi mục chuyển được route.

☐  T015.3 (3h) Layout giáo viên và quản trị. Làm: hai khung riêng, menu riêng. ✅ Xong khi: mỗi vai trò thấy đúng menu.

☐  T015.4 (2h) Route guard. Làm: sai vai trò chuyển về trang 403. ✅ Xong khi: Student vào /admin thấy 403.

☐  T015.5 (2h) Responsive và bàn phím. Làm: sidebar thu gọn trên điện thoại; kiểm 360 px, 768 px, 1280 px và bằng bàn phím. ✅ Xong khi: không vỡ giao diện ở 3 kích thước.

Nghiệm thu Sprint 2. Phiên Auth hợp lệ và các ca chặn truy cập sai vai trò đều qua API và cơ sở dữ liệu. Mentor review toàn bộ task 🔒.

Sprint 3 — Curriculum & Content (tuần 9–12)

Mục tiêu: CMS đăng nội dung có quyền và học sinh đọc được bài, PDF và bản đồ chuyên đề.

T016 · Seed bốn phần có mã ổn định

Phạm vi trong bản thiết kế v2.1. Seed đúng bốn phần có mã ổn định và thứ tự hiển thị.

☐  T016.1 (2h) Migration subjects. Làm: id, name, code (UNIQUE), sort_order theo mục 30. ✅ Xong khi: chèn trùng code bị từ chối.

☐  T016.2 (1.5h) Seed 4 phần. Làm: Tiếng Việt, Tiếng Anh, Toán học, Tư duy khoa học; mã code tự đặt và không bao giờ đổi. ✅ Xong khi: sau db reset có đúng 4 dòng theo thứ tự.

☐  T016.3 (2h) API GET /api/v1/subjects. Làm: route có schema Zod, trả theo sort_order. ✅ Xong khi: có test thứ tự và OpenAPI.

T017 · Cây chuyên đề cùng phần, chặn vòng

Phạm vi trong bản thiết kế v2.1. Cây chuyên đề khóa cùng phần và chặn quan hệ vòng.

☐  T017.1 (2h) Migration topics. Làm: các cột theo mục 30, thêm index idx_topics_subject. ✅ Xong khi: tạo được chuyên đề cha và con.

☐  T017.2 (2h) Chặn khác phần. Làm: trigger kiểm parent_id cùng subject_id. ✅ Xong khi: gắn cha khác phần báo lỗi.

☐  T017.3 (4h) 🔒 🧠 Chống chu trình. Làm: trigger dùng WITH RECURSIVE đi lên chuỗi cha, từ chối nếu gặp lại chính nó. ✅ Xong khi: A→B→A bị chặn.

☐  T017.4 (3h) API CRUD chuyên đề. Làm: chỉ Admin; có sắp xếp sort_order. ✅ Xong khi: Student bị 403.

☐  T017.5 (2h) Seed cây mẫu. Làm: Toán > Hình học tọa độ Oxy > Phương trình đường thẳng, Phương trình đường tròn; thêm Mũ – logarit, Xác suất. ✅ Xong khi: cây hiển thị đúng thứ tự.

☐  T017.6 (2h) Test. Làm: ca khác phần, ca vòng, ca cây nhiều cấp. ✅ Xong khi: đủ 3 ca qua.

T018 · URL chuyên đề, loading/rỗng/lỗi

Phạm vi trong bản thiết kế v2.1. Đi tới chuyên đề con bằng URL, hỗ trợ loading/rỗng/lỗi.

☐  T018.1 (2h) Route. Làm: /learn/:subjectCode/:topicId. ✅ Xong khi: mở thẳng URL vào đúng trang.

☐  T018.2 (3h) API chi tiết chuyên đề. Làm: trả chuyên đề, danh sách con, breadcrumb. ✅ Xong khi: có test với cây 3 cấp.

☐  T018.3 (3h) UI với TanStack Query. Làm: hiển thị cây con; có trạng thái loading, rỗng, lỗi. ✅ Xong khi: ngắt API vẫn thấy màn lỗi đẹp.

☐  T018.4 (1.5h) Test deep link. Làm: mở chuyên đề không tồn tại. ✅ Xong khi: hiện trang không tìm thấy.

T019 · CRUD và duyệt nội dung 🔒

Phạm vi trong bản thiết kế v2.1. CRUD và duyệt nội dung, student chỉ đọc bài đã công bố.

☐  T019.1 (2h) Migration lessons. Làm: theo mục 30, status nháp/công bố. ✅ Xong khi: chèn được bài mẫu.

☐  T019.2 (3h) API CRUD bài giảng. Làm: chỉ Teacher/Admin. ✅ Xong khi: Student gọi bị 403.

☐  T019.3 (3h) 🔒 Quyền đọc. Làm: RLS và DTO: Student chỉ đọc bài đã công bố. ✅ Xong khi: bài nháp không lộ qua API và Data API.

☐  T019.4 (4h) UI soạn bài. Làm: form React Hook Form + Zod, ô soạn Markdown có LaTeX. ✅ Xong khi: lưu và sửa được.

☐  T019.5 (3h) Xem trước và công bố. Làm: xem trước đúng giao diện học sinh, nút Công bố. ✅ Xong khi: công bố xong học sinh thấy bài.

☐  T019.6 (2h) Sắp xếp bài. Làm: đổi sort_order. ✅ Xong khi: thứ tự lưu đúng sau reload.

☐  T019.7 (2h) Test quyền. ✅ Xong khi: có ca Student sửa bài bị chặn.

T020 · Thư viện tìm kiếm, lọc, xem trước, quyền tải lên/tải xuống 🔒

Phạm vi trong bản thiết kế v2.1. Thư viện tìm kiếm, lọc và xem trước. Kiểm quyền truy cập khi tải lên và tải xuống.

☐  T020.1 (3h) Migration tài nguyên. Làm: resources, lesson_resources, topic_resources theo mục 30. ✅ Xong khi: liên kết được tài liệu với chuyên đề.

☐  T020.2 (2h) 🔒 Bucket private. Làm: tạo bucket documents private và policy tối thiểu. ✅ Xong khi: truy cập ẩn danh bị từ chối.

☐  T020.3 (3h) URL upload ngắn hạn. Làm: API cấp signed URL, đường dẫn tệp do server sinh (UUID), người dùng không tự chọn. ✅ Xong khi: upload được 1 PDF thử.

☐  T020.4 (4h) 🔒 Kiểm tra tệp. Làm: kiểm MIME, magic bytes, kích thước; tệp vào temporary-uploads rồi mới xuất bản. ✅ Xong khi: file .exe đổi tên .pdf bị từ chối.

☐  T020.5 (4h) API danh sách, tìm kiếm. Làm: phân trang, full-text search, lọc theo phần/chuyên đề/loại. ✅ Xong khi: tìm tiếng Việt có dấu ra kết quả.

☐  T020.6 (4h) UI thư viện. Làm: danh sách, ô tìm kiếm, bộ lọc, đánh dấu yêu thích. ✅ Xong khi: khớp wireframe T003.5.

☐  T020.7 (3h) 🔒 Tải về và xem trước. Làm: signed URL ngắn hạn sau khi kiểm quyền. ✅ Xong khi: link hết hạn thì không dùng được.

☐  T020.8 (2h) Test quyền. ✅ Xong khi: ca tải trái quyền bị chặn.

T021 · Hiển thị công thức và PDF

Phạm vi trong bản thiết kế v2.1. Hiển thị công thức và PDF với dữ liệu mẫu, có trạng thái lỗi.

☐  T021.1 (3h) Component công thức. Làm: dùng KaTeX render LaTeX trong văn bản, bắt lỗi cú pháp. ✅ Xong khi: f(x)=x²−4x+3 hiển thị đúng.

☐  T021.2 (4h) Xem PDF. Làm: dùng PDF.js hiển thị PDF từ signed URL, chuyển trang, phóng to. ✅ Xong khi: mở được PDF mẫu.

☐  T021.3 (2h) Trạng thái lỗi. Làm: công thức hỏng hoặc PDF không tải được thì hiện thông báo. ✅ Xong khi: không có trang trắng.

T022 · Upsert tiến độ theo chủ sở hữu

Phạm vi trong bản thiết kế v2.1. Upsert tiến độ theo chủ sở hữu, kiểm reload và khôi phục.

☐  T022.1 (2h) Migration lesson_progress. Làm: thêm CHECK 0 ≤ progress_percent ≤ 100. ✅ Xong khi: giá trị 120 bị từ chối.

☐  T022.2 (3h) 🔒 API upsert. Làm: userId lấy từ token, không nhận từ body. ✅ Xong khi: không ghi hộ người khác được.

☐  T022.3 (3h) UI tiến độ. Làm: nút Hoàn thành, phần trăm tiến độ chuyên đề. ✅ Xong khi: reload vẫn giữ trạng thái.

☐  T022.4 (2h) Test. Làm: ca chủ sở hữu, ca reload. ✅ Xong khi: qua.

T078 · Bản đồ kiến thức

Phạm vi trong bản thiết kế v2.1. Bản đồ kiến thức. Từ một chuyên đề mở được bài liên quan và thấy cạnh tiên quyết cùng tiến độ. Kiểm đồ thị không chu trình và quyền xem tiến độ.

☐  T078.1 (2h) Migration topic_prerequisites. Làm: cạnh có hướng từ chuyên đề nền tới chuyên đề đích; chặn tự trỏ chính mình. ✅ Xong khi: chèn cạnh mẫu được.

☐  T078.2 (4h) 🔒 Chống chu trình. Làm: trigger kiểm đồ thị không chu trình. ✅ Xong khi: A→B→C→A bị chặn.

☐  T078.3 (3h) API bản đồ. Làm: trả nodes, edges và tiến độ của chính người gọi. ✅ Xong khi: người khác không đọc được tiến độ của mình.

☐  T078.4 (3h) UI danh sách tiên quyết. Làm: mỗi chuyên đề hiện các chuyên đề nền và tiến độ. ✅ Xong khi: có dữ liệu mẫu.

☐  T078.5 (4h) UI đồ thị. Làm: vẽ đồ thị đơn giản, bấm một nút mở chuyên đề. ✅ Xong khi: đọc được bản đồ Toán mẫu.

☐  T078.6 (2h) Liên kết bài liên quan. Làm: từ chuyên đề mở được các bài liên quan. ✅ Xong khi: hai chiều chuyển được.

☐  T078.7 (2h) Test. Làm: ca vòng, ca quyền xem tiến độ. ✅ Xong khi: qua.

Nghiệm thu Sprint 3. CMS đăng nội dung có quyền; học sinh đọc được bài, PDF và bản đồ chuyên đề.

Sprint 4 — Question Bank (tuần 13–16)

Mục tiêu: nhập Word/Excel/CSV theo mẫu và tạo bản nháp; câu hỏi đã duyệt giữ nguyên phiên bản trong lượt thi.

T023 · Quản lý phương án và điểm, cách ly đáp án trong schema private 🔒

Phạm vi trong bản thiết kế v2.1. Quản lý phương án và điểm. Cách ly đáp án trong schema private.

☐  T023.1 (3h) Migration câu hỏi. Làm: tạo questions, question_versions, question_options theo mục 31. ✅ Xong khi: tạo được một câu có 4 phương án bằng SQL.

☐  T023.2 (3h) 🔒 🧠 Bảng đáp án private. Làm: tạo private.question_answer_keys (question_version_id làm khóa chính, correct_option_id, scoring_rule_version). Dùng khóa ngoại ghép để đáp án chỉ trỏ tới phương án của đúng phiên bản câu. ✅ Xong khi: gắn đáp án thuộc câu khác bị từ chối.

☐  T023.3 (4h) RPC lưu bản nháp. Làm: một RPC nhận nội dung, các phương án, đáp án đúng và ghi vào cả hai schema trong một giao dịch. ✅ Xong khi: lỗi giữa chừng thì không còn dữ liệu nửa vời.

☐  T023.4 (4h) UI form câu hỏi. Làm: nhập nội dung (có LaTeX), thêm/xóa phương án, chọn đáp án đúng. Điểm từng câu trong đề lưu ở exam_questions.points (làm ở T031). ✅ Xong khi: tạo và sửa được câu nháp.

☐  T023.5 (2h) 🔒 Test cách ly. Làm: gọi API và Data API bằng vai Student. ✅ Xong khi: không có cách nào thấy correct_option_id.

T024 · Phiên bản câu hỏi 🔒

Phạm vi trong bản thiết kế v2.1. Lưu phiên bản câu, phương án và đáp án khi sửa. Kiểm tra đề và lịch sử vẫn chấm theo phiên bản đã gắn.

☐  T024.1 (4h) 🔒 RPC tạo phiên bản mới. Làm: sửa câu đã xuất bản thì tạo version_no + 1, sao chép phương án, chuyên đề, tag, tài nguyên và đáp án. Thêm UNIQUE(question_id, version_no). ✅ Xong khi: sửa câu đã xuất bản không đụng vào bản cũ.

☐  T024.2 (2h) Chặn sửa trực tiếp. Làm: trigger từ chối UPDATE/DELETE trên phiên bản đã xuất bản. ✅ Xong khi: sửa thẳng bị lỗi.

☐  T024.3 (3h) UI phiên bản. Làm: nút Sửa trên câu đã xuất bản sẽ tạo bản nháp mới; hiển thị lịch sử phiên bản. ✅ Xong khi: xem được V1 và V2 cạnh nhau.

☐  T024.4 (4h) Test lịch sử. Làm: tạo fixture hai phiên bản khác đáp án; một đề và một lượt làm cũ gắn V1. ✅ Xong khi: V1 vẫn chấm theo đáp án V1 sau khi V2 xuất bản.

T025 · Dữ kiện dùng chung có phiên bản

Phạm vi trong bản thiết kế v2.1. Quản lý phiên bản dữ kiện chung, giữ nhóm khi xáo trộn.

☐  T025.1 (2h) Migration nhóm. Làm: question_groups, question_group_versions; cột group_version_id ở question_versions. ✅ Xong khi: gắn được nhiều câu vào một nhóm.

☐  T025.2 (3h) RPC tạo và sửa nhóm. Làm: sửa nhóm đã xuất bản thì tạo phiên bản nhóm mới. ✅ Xong khi: câu cũ vẫn trỏ nhóm cũ.

☐  T025.3 (3h) UI nhóm. Làm: soạn đoạn văn, bảng số liệu, hình chung; gắn các câu vào nhóm. ✅ Xong khi: xem trước thấy dữ kiện chung đúng chỗ.

☐  T025.4 (3h) Xáo trộn giữ nhóm. Làm: viết hàm xáo thứ tự theo khối trong packages/shared, các câu cùng nhóm luôn liền nhau. ✅ Xong khi: unit test chạy 100 lần không tách nhóm.

T026 · Chuyên đề, trọng số, độ khó

Phạm vi trong bản thiết kế v2.1. Kiểm từng chủ đề, trọng số và độ khó trên nội dung mẫu.

☐  T026.1 (3h) UI gắn chuyên đề. Làm: chọn nhiều chuyên đề, nhập trọng số, chọn một chuyên đề chính (is_primary). ✅ Xong khi: lưu được ví dụ Q001-V1: logarit 0,7 chính; hàm số 0,3.

☐  T026.2 (2h) Kiểm bằng Zod. Làm: tổng trọng số bằng 1, đúng một chuyên đề chính. ✅ Xong khi: sai tổng báo lỗi ngay ở form.

☐  T026.3 (3h) 🔒 Ràng buộc DB. Làm: CHECK 0 < weight ≤ 1, UNIQUE(question_version_id, topic_id), dùng kiểu numeric. ✅ Xong khi: trọng số 1,2 bị từ chối.

☐  T026.4 (2h) Độ khó và tag. Làm: chọn độ khó (cơ bản, trung bình, nâng cao), gắn tag. ✅ Xong khi: lọc câu theo độ khó và tag được.

☐  T026.5 (2h) Test trên nội dung mẫu. ✅ Xong khi: có ca đúng và ca sai cho từng quy tắc.

T027 · Xem trước lời giải, ảnh và công thức

Phạm vi trong bản thiết kế v2.1. Xem trước lời giải, ảnh và công thức sau bước công bố phù hợp.

☐  T027.1 (3h) Upload ảnh câu hỏi. Làm: bucket question-images, làm giống T020 (URL ngắn hạn, kiểm tệp). ✅ Xong khi: ảnh hiển thị trong câu.

☐  T027.2 (3h) Component xem trước. Làm: hiển thị câu như phòng thi: dữ kiện chung, ảnh, LaTeX, phương án, kèm lời giải và gợi ý cho giáo viên. ✅ Xong khi: giáo viên thấy bản xem trước đúng.

☐  T027.3 (2h) 🔒 Quy tắc công bố. Làm: lời giải chỉ hiện trong xem trước của giáo viên hoặc sau bước công bố; DTO học sinh không chứa lời giải trước thời điểm đó. ✅ Xong khi: có test.

T028 · Nhập Word, Excel, CSV theo mẫu

Phạm vi trong bản thiết kế v2.1. Nhập Word (.docx), Excel (.xlsx) và CSV theo mẫu. Xem trước, báo lỗi theo dòng và chống tạo trùng khi chạy lại.

⚠️ Giới hạn 10 ms CPU của Workers Free: đọc file .csv, .xlsx, .docx ở trình duyệt, chỉ gửi JSON đã kiểm lên API.

☐  T028.1 (3h) File mẫu. Làm: thiết kế các cột CSV: mã câu, phần, chuyên đề, độ khó, nội dung, phương án A–D, đáp án, lời giải, nhóm; làm trang tải mẫu. ✅ Xong khi: tải được mẫu và mở bằng Excel.

☐  T028.2 (4h) Đọc CSV và kiểm từng dòng. Làm: parse CSV bằng thư viện ở trình duyệt (ví dụ PapaParse), kiểm mỗi dòng bằng Zod. ✅ Xong khi: dòng sai bị đánh dấu kèm lý do.

☐  T028.3 (3h) UI xem trước và báo lỗi theo dòng. Làm: bảng hiện dòng hợp lệ và dòng lỗi (số dòng, lý do). ✅ Xong khi: sửa file, tải lại là hết lỗi.

☐  T028.4 (4h) 🔒 RPC nhập bản nháp. Làm: nhận JSON, tạo câu ở trạng thái nháp, ghi content_import_jobs; dùng khóa idempotency và hash nội dung để chạy lại không tạo trùng. ✅ Xong khi: nhập cùng file 2 lần chỉ tạo 1 bộ câu.

☐  T028.5 (3h) Phát hiện trùng. Làm: chuẩn hóa nội dung (bỏ khoảng trắng thừa, hạ chữ thường) rồi so hash; cảnh báo trước khi tạo. ✅ Xong khi: câu trùng được liệt kê để chọn bỏ qua.

☐  T028.6 (4h) Hỗ trợ .xlsx. Làm: đọc bằng thư viện ở trình duyệt (ví dụ SheetJS) rồi đưa về cùng định dạng dòng như CSV. ✅ Xong khi: file mẫu .xlsx nhập được.

☐  T028.7 (5h) Hỗ trợ .docx theo mẫu. Làm: đọc bằng thư viện ở trình duyệt (ví dụ mammoth), tách từng câu theo quy ước nhãn của mẫu Word, đưa về cùng định dạng dòng. ✅ Xong khi: file Word mẫu có 5 câu nhập đúng cả 5.

☐  T028.8 (3h) Test. Làm: file đúng, file lỗi ở 2 dòng, nhập lặp hai lần. ✅ Xong khi: cả 3 ca đúng như mong đợi.

T029 · RPC publish kiểm đáp án và trọng số 🔒

Phạm vi trong bản thiết kế v2.1. RPC publish kiểm một đáp án đúng và tổng trọng số chuyên đề trong một giao dịch.

☐  T029.1 (4h) 🔒 RPC xuất bản câu. Làm: kiểm có đúng một đáp án đúng và đáp án thuộc đúng phiên bản. ✅ Xong khi: câu thiếu đáp án không xuất bản được.

☐  T029.2 (3h) 🔒 Kiểm trọng số và chấm. Làm: kiểm tổng trọng số chuyên đề bằng 1 và cấu hình chấm hợp lệ, tất cả trong một giao dịch; sau xuất bản bất biến. ✅ Xong khi: tổng 0,9 bị từ chối.

☐  T029.3 (2h) Mã lỗi nghiệp vụ ổn định. Làm: định nghĩa danh sách mã lỗi, Hono ánh xạ sang HTTP. ✅ Xong khi: mỗi lỗi có mã riêng và thông báo tiếng Việt.

☐  T029.4 (3h) UI Xuất bản. Làm: nút Xuất bản, hiển thị lỗi từng điều kiện. ✅ Xong khi: giáo viên biết chính xác thiếu gì.

☐  T029.5 (3h) Test. Làm: thiếu đáp án, tổng trọng số sai, xuất bản hai lần. ✅ Xong khi: qua.

T030 · Seed đề V-ACT mẫu

Phạm vi trong bản thiết kế v2.1. Seed đề V-ACT mẫu có câu độc lập, cụm câu dùng chung dữ kiện và đáp án kiểm thử tự tạo.

Lưu ý bản quyền: tự soạn nội dung, không chép đề thật khi chưa có quyền sử dụng.

☐  T030.1 (6h) Soạn câu độc lập. Làm: tự viết 20–30 câu trắc nghiệm cho bốn phần, gắn chuyên đề, độ khó. ✅ Xong khi: mỗi phần có ít nhất 5 câu.

☐  T030.2 (3h) Soạn cụm dùng chung dữ kiện. Làm: 2–3 cụm (đoạn đọc hiểu hoặc bảng số liệu), mỗi cụm 3–4 câu. ✅ Xong khi: cụm hiển thị đúng trong xem trước.

☐  T030.3 (2h) Đáp án kiểm thử. Làm: ghi đáp án vào docs/seed-answers.md để dùng làm chuẩn đối chiếu ở Sprint 5. ✅ Xong khi: mentor kiểm tra lại ngẫu nhiên 5 câu.

☐  T030.4 (3h) Nạp seed. Làm: nhập bằng chức năng import ở T028 hoặc seed.sql; xuất bản các câu. ✅ Xong khi: sau db reset có bộ câu mẫu sẵn.

Nghiệm thu Sprint 4. Nhập Word/Excel/CSV theo mẫu và tạo bản nháp. Câu hỏi đã duyệt giữ nguyên phiên bản trong lượt thi. Mentor review task 🔒.

Sprint 5 — Assessment Engine (tuần 17–21)

Mục tiêu: học sinh làm, reload, lưu, nộp và xem lại bài; chấm điểm chỉ ghi một lần. Đây là phần khó nhất của dự án, nên có 5 tuần. Tên endpoint và mã lỗi lấy theo mục 47 của tài liệu thiết kế.

T031 · Khóa phiên bản đề khi publish, quyền đề nháp 🔒

Phạm vi trong bản thiết kế v2.1. Khóa phiên bản đề khi publish và kiểm quyền các đề nháp.

☐  T031.1 (3h) Migration đề thi. Làm: tạo exams, exam_versions, exam_sections, exam_questions theo mục 32; CHECK duration_minutes > 0 và points > 0. ✅ Xong khi: chèn giá trị sai bị từ chối.

☐  T031.2 (4h) 🔒 RPC xuất bản đề. Làm: kiểm mọi câu đã xuất bản, khóa danh sách phiên bản câu, đề thành bất biến, ghi published_at. ✅ Xong khi: đề có câu nháp không xuất bản được.

☐  T031.3 (3h) 🔒 Quyền đề nháp. Làm: RLS/DTO: đề nháp chỉ chủ đề và giáo viên có quyền thấy; học sinh chỉ thấy đề đã xuất bản và được cấp quyền. ✅ Xong khi: Student không thấy đề nháp.

☐  T031.4 (3h) Dựng đề mẫu. Làm: từ dữ liệu T030 tạo một đề có 4 phần (exam_sections) và gán câu (exam_questions). ✅ Xong khi: có một đề đã xuất bản dùng cho các task sau.

☐  T031.5 (2h) Test. ✅ Xong khi: ca đề nháp và ca sửa đề đã xuất bản đều được kiểm.

T032 · RPC start_attempt tạo snapshot, hỗ trợ Idempotency-Key 🔒

Phạm vi trong bản thiết kế v2.1. RPC start_attempt tạo snapshot, hỗ trợ Idempotency-Key.

☐  T032.1 (3h) Migration lượt làm. Làm: attempts, attempt_questions, attempt_answers, attempt_mutations; UNIQUE(user_id, start_key); PK (attempt_id, operation, mutation_id); index idx_attempts_user_date, idx_attempt_questions_attempt. ✅ Xong khi: db reset thành công.

☐  T032.2 (5h) 🔒 🧠 RPC tạo lượt. Làm: lấy auth.uid(), kiểm quyền đề và phiên bản đã xuất bản, tạo attempts với expires_at, tạo snapshot attempt_questions trong cùng giao dịch. ✅ Xong khi: lỗi giữa chừng thì không còn lượt nửa vời.

☐  T032.3 (3h) Thứ tự câu và phương án. Làm: xáo thứ tự câu (giữ nhóm, dùng hàm T025) và option_order; lưu vào snapshot. ✅ Xong khi: tải lại cho đúng thứ tự cũ.

☐  T032.4 (4h) 🔒 Idempotency. Làm: dùng start_key và start_payload_hash; cùng khóa và cùng hash trả lượt cũ, cùng khóa khác hash trả 409. ✅ Xong khi: bấm Bắt đầu hai lần chỉ tạo một lượt.

☐  T032.5 (3h) API bắt đầu làm bài. Làm: nhận header Idempotency-Key, ánh xạ mã lỗi nghiệp vụ. ✅ Xong khi: có test 3 ca: mới, lặp, khác payload.

☐  T032.6 (3h) 🔒 Payload cho học sinh. Làm: DTO riêng, chỉ có nội dung câu và phương án được phép; tuyệt đối không có đáp án. ✅ Xong khi: test kiểm JSON trả về không chứa trường đáp án.

T033 · Phòng thi V-ACT

Phạm vi trong bản thiết kế v2.1. Thiết kế phòng thi V-ACT, kiểm khả năng đọc dữ kiện, chọn câu, điều hướng và nộp bài.

☐  T033.1 (4h) Khung phòng thi. Làm: bố cục theo wireframe T003.4: khu câu hỏi và khu bảng câu. ✅ Xong khi: hiển thị được đề mẫu.

☐  T033.2 (4h) Hiển thị dữ kiện. Làm: đoạn văn, bảng số liệu, hình chung cho nhóm câu; công thức LaTeX. ✅ Xong khi: đọc rõ trên điện thoại.

☐  T033.3 (3h) Chọn đáp án. Làm: chọn một phương án, giữ trong state. ✅ Xong khi: đổi đáp án được.

☐  T033.4 (3h) Bảng câu. Làm: phân biệt đã làm, chưa làm, đã đánh dấu (dùng cả ký hiệu, không chỉ màu). ✅ Xong khi: bấm số câu nhảy tới câu đó.

☐  T033.5 (3h) Điều hướng. Làm: câu trước/sau, thanh tiến độ, số câu đã làm. ✅ Xong khi: đi hết đề không lỗi.

☐  T033.6 (3h) Xác nhận nộp. Làm: hộp thoại xác nhận, cảnh báo còn câu chưa làm. ✅ Xong khi: không nộp nhầm bằng một cú bấm.

☐  T033.7 (3h) Kiểm khả năng đọc. Làm: Playwright smoke test (mở, chọn, nộp) và cho 2 người thật thử trên điện thoại. ✅ Xong khi: ghi lại phản hồi và sửa lỗi đọc dữ kiện.

T034 · Đếm theo serverNow/expiresAt

Phạm vi trong bản thiết kế v2.1. Đếm theo serverNow/expiresAt, thử đổi giờ máy và reload.

☐  T034.1 (2h) API thời gian. Làm: trả serverNow và expiresAt khi mở và khi tải lại lượt. ✅ Xong khi: hai trường có mặt trong phản hồi.

☐  T034.2 (3h) Hook đếm ngược. Làm: tính chênh lệch giữa serverNow và giờ máy lúc tải, đếm theo đó. ✅ Xong khi: đồng hồ khớp server.

☐  T034.3 (2h) Cảnh báo và hết giờ. Làm: cảnh báo còn 5 phút và 1 phút; hết giờ khóa giao diện và gọi nộp. ✅ Xong khi: giao diện tự khóa đúng lúc.

☐  T034.4 (3h) Test đổi giờ máy. Làm: đổi giờ hệ thống và reload. ✅ Xong khi: thời gian còn lại không đổi.

T035 · Cờ đánh dấu và trạng thái đã làm

Phạm vi trong bản thiết kế v2.1. Cờ đánh dấu và trạng thái đã làm cập nhật trên bảng câu.

☐  T035.1 (2h) Nút đánh dấu. Làm: bật/tắt is_marked độc lập với việc đã trả lời. ✅ Xong khi: đánh dấu câu chưa làm được.

☐  T035.2 (2h) Cập nhật bảng câu. Làm: biểu tượng cờ trên bảng câu. ✅ Xong khi: đổi ngay khi bấm.

☐  T035.3 (2h) Lưu cờ. Làm: đưa cờ vào gói autosave (T036). ✅ Xong khi: reload vẫn giữ cờ.

T036 · Batch autosave với revision, retry, khôi phục 🔒

Phạm vi trong bản thiết kế v2.1. Batch autosave với revision, retry và khôi phục sau mất mạng.

☐  T036.1 (3h) 🧠 Hàng đợi ở client. Làm: gom thay đổi, debounce, mỗi tab chỉ một batch đang chờ. ✅ Xong khi: bấm 10 lần trong 2 giây chỉ gửi 1 request.

☐  T036.2 (4h) 🔒 RPC lưu đáp án. Làm: khóa dòng attempts, kiểm quyền, revision, phương án thuộc đúng phiên bản và hạn giờ bằng clock_timestamp() sau khi khóa. ✅ Xong khi: lưu sau hạn không ghi thêm.

☐  T036.3 (3h) 🔒 Ghi mutation. Làm: ghi attempt_mutations (mutation_id, payload_hash, result) trong cùng giao dịch. ✅ Xong khi: gửi lại cùng mutation_id không ghi hai lần.

☐  T036.4 (3h) API lưu. Làm: revision lệch trả 409; hết hạn thì chốt dữ liệu cũ và trả trạng thái nghiệp vụ để Hono ánh xạ 409 sau commit. ✅ Xong khi: có test hai ca.

☐  T036.5 (3h) Retry và trạng thái. Làm: thử lại với backoff khi mất mạng; hiển thị Đã lưu, Đang lưu, Chưa lưu. ✅ Xong khi: tắt mạng 30 giây rồi bật lại vẫn lưu đủ.

☐  T036.6 (3h) Khôi phục. Làm: tải lượt trả về đáp án đã lưu khi reload. ✅ Xong khi: đóng tab, mở lại thấy đủ đáp án.

☐  T036.7 (3h) Test. Làm: mất mạng giữa chừng, gửi trùng mutation_id, revision cũ. ✅ Xong khi: cả 3 ca qua.

T037 · RPC chốt bài đúng hạn 🔒

Phạm vi trong bản thiết kế v2.1. RPC chốt bài đúng hạn, xử lý gọi lại và hết hạn trong cùng transaction.

☐  T037.1 (4h) 🔒 RPC nộp bài. Làm: khóa dòng lượt, chốt đáp án hợp lệ, tính raw_score và max_score bằng đáp án private. ✅ Xong khi: điểm khớp bảng tay.

☐  T037.2 (3h) Ghi kết quả từng câu. Làm: ghi is_correct, awarded_points vào attempt_answers (tổng hợp theo chuyên đề làm ở T040). ✅ Xong khi: bỏ trống được ghi là bỏ trống.

☐  T037.3 (3h) 🔒 Gọi lại. Làm: lượt đã chấm trả kết quả cũ, không chấm lại. ✅ Xong khi: nộp 2 lần ra cùng điểm.

☐  T037.4 (3h) 🔒 Hết hạn. Làm: đọc, lưu hoặc nộp sau hạn thì chốt trong cùng giao dịch; lượt hết hạn khi offline được chốt lúc kết nối lại. ✅ Xong khi: có test hết hạn.

☐  T037.5 (3h) API nộp. Làm: ánh xạ mã lỗi, UI chuyển sang màn kết quả. ✅ Xong khi: nộp xong thấy điểm.

☐  T037.6 (3h) Test nộp đồng thời. Làm: gửi hai request nộp cùng lúc. ✅ Xong khi: điểm chỉ được ghi một lần.

T038 · So sánh điểm với dữ liệu mẫu

Phạm vi trong bản thiết kế v2.1. So sánh điểm với dữ liệu mẫu cho câu đúng, sai, bỏ trống và đề có trọng số.

☐  T038.1 (3h) Fixture tay. Làm: đề nhỏ 5 câu và bảng điểm kỳ vọng tính tay. ✅ Xong khi: mentor kiểm lại bảng.

☐  T038.2 (3h) Test đúng, sai, bỏ trống. ✅ Xong khi: điểm máy bằng điểm tay.

☐  T038.3 (3h) Test đề có trọng số điểm. Làm: các câu có points khác nhau. ✅ Xong khi: tổng điểm khớp.

T039 · Review và lịch sử theo quyền 🔒

Phạm vi trong bản thiết kế v2.1. Review và lịch sử theo quyền, không lộ đáp án trước thời điểm công bố.

☐  T039.1 (3h) API lịch sử. Làm: danh sách lượt của chính người dùng, phân trang. ✅ Xong khi: người khác không thấy lượt của mình.

☐  T039.2 (3h) 🔒 API review. Làm: chỉ khi đã chốt và theo chính sách công bố mới trả đáp án đúng và lời giải. ✅ Xong khi: lượt đang làm không xem được đáp án.

☐  T039.3 (4h) UI lịch sử và review. Làm: danh sách lượt, màn xem lại từng câu (Review Mode). ✅ Xong khi: xem lại được bài đã nộp.

☐  T039.4 (3h) 🔒 Test lộ đáp án. Làm: thử mọi đường, kể cả Data API, trước thời điểm công bố. ✅ Xong khi: không có đường lộ.

Nghiệm thu Sprint 5. Học sinh làm, reload, lưu, nộp và xem lại bài; chấm điểm chỉ ghi một lần.

Mốc thử người dùng thật (tuần 21). Cho 3–5 người làm trọn một đề từ đầu đến cuối, ghi lỗi, thời gian, chỗ khó hiểu. Mentor review toàn bộ task 🔒 của sprint này.

Sprint 6 — Learning Analytics (tuần 22–23)

Mục tiêu: học sinh hoàn thành bài đầu vào; kết quả chẩn đoán và số liệu chuyên đề truy về được dữ liệu lượt làm.

T040 · Đối soát accuracy theo phần với điểm và câu bỏ trống 🔒

Phạm vi trong bản thiết kế v2.1. Đối soát accuracy theo phần với điểm và câu bỏ trống.

☐  T040.1 (3h) Migration thống kê. Làm: tạo attempt_topic_results, student_subject_stats, daily_learning_stats theo mục 33. ✅ Xong khi: db reset thành công.

☐  T040.2 (4h) 🔒 Mở rộng RPC nộp bài. Làm: trong cùng giao dịch nộp, ghi accuracy theo phần và thống kê ngày. Câu bỏ trống theo dõi riêng, không tính là sai. ✅ Xong khi: lỗi SQL thì rollback toàn bộ.

☐  T040.3 (3h) Đối soát. Làm: so tổng đúng theo phần với điểm và số câu bỏ trống của lượt. ✅ Xong khi: test khớp với fixture T038.

T041 · Tổng đúng theo trọng số nhiều chuyên đề

Phạm vi trong bản thiết kế v2.1. Kiểm tổng đúng theo trọng số nhiều chuyên đề và dữ liệu gốc.

☐  T041.1 (3h) Công thức theo chuyên đề. Làm: Accuracy(t) = 100 × Σ(wᵢ × cᵢ) / Σwᵢ; mẫu số bằng 0 trả “chưa đủ dữ liệu” chứ không phải 0%. ✅ Xong khi: hàm có unit test cả ca mẫu số 0.

☐  T041.2 (3h) Ghi attempt_topic_results và student_topic_stats. Làm: CHECK correct_weight ≤ total_weight; thêm UNIQUE index idx_student_topic. ✅ Xong khi: nộp xong có dòng cho mỗi chuyên đề.

☐  T041.3 (3h) Test đối chiếu tay. Làm: câu thuộc hai chuyên đề (0,7 và 0,3), tính tay rồi so. ✅ Xong khi: khớp dữ liệu gốc.

T042 · Mastery kèm ngưỡng dữ liệu

Phạm vi trong bản thiết kế v2.1. Đo mastery kèm ngưỡng dữ liệu, xử lý trường hợp chưa đủ mẫu.

☐  T042.1 (3h) Hàm mastery. Làm: M = 0,6A + 0,4R trong packages/shared; test ví dụ A = 65, R = 80 cho M = 71. ✅ Xong khi: test qua.

☐  T042.2 (3h) Độ chính xác gần đây R. Làm: chốt cửa sổ gần đây với mentor (ví dụ 20 câu phân biệt gần nhất); đếm câu phân biệt, không đếm lượt làm lặp. ✅ Xong khi: làm lại một câu 5 lần chỉ tính 1 câu.

☐  T042.3 (2h) Ngưỡng dữ liệu. Làm: dưới 10 câu phân biệt hiển thị “chưa đủ dữ liệu” và gợi ý bài kiểm tra bổ sung, không mặc định là yếu. ✅ Xong khi: có test hai phía ngưỡng.

☐  T042.4 (3h) Cập nhật bảng tổng hợp. Làm: ghi mastery_score vào student_topic_stats và mastery_snapshots. ✅ Xong khi: có snapshot theo ngày.

☐  T042.5 (2h) Diễn giải. Làm: 4 khoảng 0–39, 40–59, 60–79, 80–100 kèm câu diễn giải. ✅ Xong khi: UI hiển thị đúng nhãn.

☐  T042.6 (3h) Test. ✅ Xong khi: có test ca đủ và ca thiếu dữ liệu.

T043 · Dashboard nối API

Phạm vi trong bản thiết kế v2.1. Dashboard nối API hiển thị kết quả, tiến độ, nhiệm vụ và trạng thái chưa có dữ liệu.

☐  T043.1 (3h) API dashboard. Làm: điểm gần nhất, điểm cao nhất, số câu đã luyện, tỷ lệ đúng, hoạt động gần đây. ✅ Xong khi: trả đúng với dữ liệu mẫu.

☐  T043.2 (4h) Thẻ thống kê. Làm: UI theo wireframe T003.2. ✅ Xong khi: hiển thị đủ chỉ số.

☐  T043.3 (3h) Năng lực theo phần. Làm: bốn phần và chuyên đề mạnh/yếu. ✅ Xong khi: khớp dữ liệu tổng hợp.

☐  T043.4 (3h) Nhiệm vụ và ngày thi. Làm: đề đang làm dở, đếm ngược exam_date, mục tiêu điểm; khung nhiệm vụ hôm nay để trống tới Sprint 7. ✅ Xong khi: các khung có nội dung hoặc trạng thái rỗng.

☐  T043.5 (2h) Trạng thái chưa có dữ liệu. ✅ Xong khi: học sinh mới thấy hướng dẫn làm bài đầu vào.

T044 · Biểu đồ

Phạm vi trong bản thiết kế v2.1. Biểu đồ có khoảng thời gian, nhãn tiếng Việt, xử lý thiếu dữ liệu.

☐  T044.1 (3h) Biểu đồ điểm qua các đề. Làm: dùng Recharts dạng đường. ✅ Xong khi: vẽ đúng dãy điểm mẫu.

☐  T044.2 (3h) Biểu đồ số câu. Làm: cột theo ngày/tuần. ✅ Xong khi: vẽ đúng dãy mẫu.

☐  T044.3 (2h) Chọn khoảng thời gian. Làm: ngày, tuần, tháng, toàn thời gian. ✅ Xong khi: số liệu đổi theo khoảng chọn.

☐  T044.4 (2h) Nhãn và thiếu dữ liệu. Làm: nhãn tiếng Việt; khi thiếu dữ liệu hiển thị thông báo thay vì biểu đồ rỗng. ✅ Xong khi: không có biểu đồ trống khó hiểu.

T045 · Vitest và SQL test cho nộp lặp, thống kê trùng, rebuild

Phạm vi trong bản thiết kế v2.1. Chạy Vitest và SQL test cho nộp lặp, thống kê trùng và rebuild.

☐  T045.1 (3h) Test nộp lặp. Làm: nộp hai lần, thống kê không cộng đôi. ✅ Xong khi: qua.

☐  T045.2 (3h) Test thống kê trùng. Làm: SQL test cho UNIQUE và cập nhật idempotent. ✅ Xong khi: qua.

☐  T045.3 (3h) Rebuild. Làm: hàm tính lại student_topic_stats từ attempts; so với kết quả cộng dồn. ✅ Xong khi: hai kết quả bằng nhau.

T079 · Bài kiểm tra đầu vào

Phạm vi trong bản thiết kế v2.1. Bài kiểm tra đầu vào. Làm và nộp đề chẩn đoán đủ bốn phần. Hiển thị độ bao phủ và chuyên đề cần ôn, kể cả khi dữ liệu còn thiếu.

☐  T079.1 (4h) Đề chẩn đoán. Làm: tạo đề DIAGNOSTIC đủ bốn phần theo ma trận số câu (làm tay trước). Cần đủ câu seed ở mỗi phần. ✅ Xong khi: một đề đã xuất bản.

☐  T079.2 (3h) Luồng làm bài. Làm: dùng lại phòng thi với mode = DIAGNOSTIC; học sinh mới được gợi ý làm đầu tiên. ✅ Xong khi: làm và nộp được.

☐  T079.3 (3h) Độ bao phủ. Làm: tính từng phần có bao nhiêu chuyên đề đã có câu hỏi trong bài. ✅ Xong khi: số liệu đúng với đề mẫu.

☐  T079.4 (4h) UI kết quả chẩn đoán. Làm: chuyên đề cần ôn và độ bao phủ, kể cả khi dữ liệu còn thiếu. ✅ Xong khi: thiếu dữ liệu vẫn hiển thị rõ ràng.

☐  T079.5 (2h) Truy vết. Làm: lưu kết quả làm dữ liệu khởi tạo lộ trình. ✅ Xong khi: từ mỗi số liệu truy về được lượt làm gốc.

Nghiệm thu Sprint 6. Học sinh hoàn thành bài đầu vào. Kết quả chẩn đoán và số liệu chuyên đề truy về được dữ liệu lượt làm.

Sprint 7 — Personalized Learning (tuần 24–26)

Mục tiêu: lộ trình lưu được, điều chỉnh theo kết quả và xếp bài tiên quyết đúng thứ tự. Toàn bộ chạy bằng quy tắc, không cần AI.

T046 · Đề xuất tái lập được, hoạt động khi AI tắt

Phạm vi trong bản thiết kế v2.1. Đề xuất tái lập được từ cùng bộ đầu vào, hoạt động khi AI tắt.

☐  T046.1 (3h) Module thuần. Làm: hàm recommend(input) trong packages/shared, không gọi mạng hay DB. ✅ Xong khi: nhận đầu vào mẫu, trả danh sách chuyên đề ưu tiên.

☐  T046.2 (3h) Tái lập. Làm: lưu phiên bản thuật toán; cùng đầu vào phải cho cùng đầu ra. ✅ Xong khi: test chạy 100 lần không đổi.

☐  T046.3 (2h) Độc lập với AI. Làm: xác nhận module không import gì liên quan AI. ✅ Xong khi: chạy được khi mọi biến AI bị tắt.

T047 · Trọng số ưu tiên và quy tắc hòa thứ tự

Phạm vi trong bản thiết kế v2.1. Kiểm trọng số ưu tiên và quy tắc hòa thứ tự.

☐  T047.1 (3h) Công thức. Làm: P = 0,5W + 0,3I + 0,2F với W = 100 − M. ✅ Xong khi: W = 70, I = 90, F = 40 cho P = 70.

☐  T047.2 (3h) Độ quan trọng. Làm: thêm importance_score cho topics; giáo viên đặt 0–100. ✅ Xong khi: lưu và đọc được.

☐  T047.3 (3h) Nhu cầu ôn lại F. Làm: chốt quy tắc với mentor (ví dụ tăng theo số ngày từ lần học gần nhất rồi chuẩn hóa 0–100); cài đặt. ✅ Xong khi: có bảng ví dụ ngày → F.

☐  T047.4 (2h) Mức hành động. Làm: P ≥ 70 ưu tiên đưa vào lộ trình; 45–69 ôn thông thường; dưới 45 duy trì. ✅ Xong khi: test ranh giới 44, 45, 69, 70.

☐  T047.5 (2h) Quy tắc hòa. Làm: P bằng nhau thì mastery thấp hơn trước, rồi sort_order. ✅ Xong khi: thứ tự ổn định.

T048 · Bộ chọn câu

Phạm vi trong bản thiết kế v2.1. Bộ chọn câu xét mastery, độ khó, câu từng sai và nguồn có quyền.

☐  T048.1 (4h) Phân bố theo mastery. Làm: hàm trả tỷ lệ cơ bản/trung bình/nâng cao theo mục 42; chưa đủ dữ liệu thì chuyển sang bài chẩn đoán. ✅ Xong khi: 5 khoảng đều có test.

☐  T048.2 (4h) Chọn câu. Làm: ưu tiên câu chưa làm, câu từng sai, chủ đề liên quan; hạn chế lặp; chỉ lấy nguồn có quyền. ✅ Xong khi: không chọn câu nháp hay câu không có quyền.

☐  T048.3 (3h) Thiếu câu. Làm: ngân hàng không đủ thì điều chỉnh phân bố và thông báo rõ. ✅ Xong khi: có test ca thiếu câu.

☐  T048.4 (3h) Test tổng hợp. ✅ Xong khi: kết quả khớp bảng kỳ vọng.

T049 · Tạo lộ trình có mốc, mục tiêu, lý do

Phạm vi trong bản thiết kế v2.1. Tạo lộ trình có mốc, mục tiêu và lý do đề xuất để học sinh đọc.

☐  T049.1 (3h) Migration lộ trình. Làm: study_plans, study_plan_items, study_plan_item_attempts, recommendations theo mục 34. ✅ Xong khi: tạo được một lộ trình bằng SQL.

☐  T049.2 (4h) Sinh lộ trình 7 ngày. Làm: từ danh sách ưu tiên sinh nhiệm vụ theo mẫu ở mục 9 (lý thuyết, luyện câu, tổng hợp, kiểm tra lại). ✅ Xong khi: mỗi nhiệm vụ có reason dễ đọc.

☐  T049.3 (3h) Lưu và API. Làm: lưu lộ trình, đọc theo người dùng; dùng mục tiêu điểm và thời gian học mỗi ngày từ student_settings. ✅ Xong khi: reload vẫn thấy lộ trình.

☐  T049.4 (4h) UI Lộ trình của tôi. Làm: mốc, mục tiêu, nhiệm vụ từng ngày, lý do đề xuất. ✅ Xong khi: học sinh đọc hiểu vì sao có từng nhiệm vụ.

☐  T049.5 (3h) Giáo viên điều chỉnh. Làm: API cho phép giáo viên sửa mục lộ trình của học sinh; kiểm tra quyền theo lớp sẽ hoàn thiện ở T060. ✅ Xong khi: Student không sửa được lộ trình của người khác.

T050 · Lập lịch nhiệm vụ theo múi giờ, thời gian, hạn thi

Phạm vi trong bản thiết kế v2.1. Lập lịch nhiệm vụ theo múi giờ, lượng thời gian và hạn thi.

☐  T050.1 (3h) Thời lượng. Làm: đổi daily_study_minutes thành số câu và nhiệm vụ mỗi ngày. ✅ Xong khi: có bảng quy đổi trong tài liệu.

☐  T050.2 (3h) Múi giờ. Làm: tính “hôm nay” theo time_zone của học sinh. ✅ Xong khi: sau nửa đêm giờ địa phương nhiệm vụ đổi đúng.

☐  T050.3 (3h) Hạn thi. Làm: dàn lộ trình theo exam_date. ✅ Xong khi: ít ngày hơn thì ít nhiệm vụ hơn, thứ tự ưu tiên giữ nguyên.

☐  T050.4 (2h) Test. ✅ Xong khi: có ca múi giờ và ca hạn thi gấp.

T051 · Cập nhật tiến độ bằng kết quả mới

Phạm vi trong bản thiết kế v2.1. Cập nhật tiến độ bằng kết quả mới, không tạo nhiệm vụ trùng.

☐  T051.1 (3h) Liên kết lượt làm. Làm: khi nộp bài, ghi vào study_plan_item_attempts. ✅ Xong khi: nhiệm vụ hoàn thành khi làm đủ.

☐  T051.2 (3h) Tính lại. Làm: kết quả mới cập nhật mastery và lộ trình. ✅ Xong khi: chuyên đề tiến bộ rời khỏi nhóm ưu tiên.

☐  T051.3 (3h) Không tạo trùng. Làm: UNIQUE theo (kế hoạch, chuyên đề, ngày, loại nhiệm vụ). ✅ Xong khi: tính lại hai lần không sinh nhiệm vụ trùng.

☐  T051.4 (2h) Test. ✅ Xong khi: có ca trùng và ca kiểm tra lại chuyên đề từng yếu.

T080 · Học kiến thức tiên quyết

Phạm vi trong bản thiết kế v2.1. Học kiến thức tiên quyết. Lộ trình xếp bài nền trước khi chuyển sang bài nâng cao nếu chưa đủ dữ liệu hoặc chưa đạt ngưỡng. Kiểm trường hợp đã hoàn thành bài nền.

☐  T080.1 (4h) Kiểm tiên quyết. Làm: dùng topic_prerequisites; nếu chuyên đề nền chưa đạt ngưỡng hoặc chưa đủ dữ liệu thì đặt bài nền trước. ✅ Xong khi: thứ tự lộ trình đúng với đồ thị mẫu.

☐  T080.2 (3h) Đường tự chọn. Làm: vẫn giữ lối đi tự chọn tới chuyên đề đích. ✅ Xong khi: học sinh bỏ qua được bài nền.

☐  T080.3 (3h) Hiển thị lý do. Làm: ghi “nên ôn bài nền trước” kèm chuyên đề nền. ✅ Xong khi: thấy lý do trong UI.

☐  T080.4 (3h) Test. Làm: ca đã hoàn thành bài nền, ca chưa đủ dữ liệu, ca chưa đạt ngưỡng. ✅ Xong khi: cả 3 ca đúng.

Nghiệm thu Sprint 7. Lộ trình lưu được, điều chỉnh theo kết quả và xếp bài tiên quyết đúng thứ tự.

Sprint 8 — Revision System (tuần 27–28)

Mục tiêu: sổ câu sai, lượt luyện lại và lịch ôn có thể đối chiếu.

T052 · Ghi sổ sai đúng một lần cho mỗi kết quả 🔒

Phạm vi trong bản thiết kế v2.1. Ghi sổ sai đúng một lần cho mỗi kết quả, lưu tham chiếu câu đã làm.

☐  T052.1 (3h) Migration. Làm: student_mistakes, review_schedules theo mục 35; index idx_review_schedule. ✅ Xong khi: db reset thành công.

☐  T052.2 (4h) 🔒 Ghi khi nộp bài. Làm: trong RPC nộp bài, câu sai thì tạo hoặc cập nhật student_mistakes (wrong_count, latest_wrong_attempt_question_id, last_wrong_at). ✅ Xong khi: lỗi SQL thì rollback cả bài.

☐  T052.3 (3h) Làm lại đúng. Làm: đặt resolved_at, không xóa lịch sử. ✅ Xong khi: lịch sử các lần sai vẫn truy được.

☐  T052.4 (2h) Test. Làm: nộp lặp không cộng wrong_count hai lần. ✅ Xong khi: qua.

T053 · Sổ câu sai có lọc, xem phiên bản, trạng thái đã khắc phục

Phạm vi trong bản thiết kế v2.1. Sổ câu sai có lọc, xem phiên bản và hiển thị trạng thái đã khắc phục.

☐  T053.1 (3h) API sổ câu sai. Làm: lọc theo chuyên đề, trạng thái, số lần sai; phân trang. ✅ Xong khi: lọc đúng.

☐  T053.2 (4h) UI sổ câu sai. Làm: danh sách có số lần sai, chuyên đề, nhãn đã khắc phục. ✅ Xong khi: khớp mục 10.

☐  T053.3 (3h) Xem đúng phiên bản. Làm: mở câu đúng phiên bản đã sai, kèm lời giải; ô ghi nguyên nhân sai do học sinh tự chọn, hệ thống không tự kết luận. ✅ Xong khi: câu đã sửa vẫn hiện bản cũ khi xem lại lỗi.

☐  T053.4 (3h) Câu tương tự. Làm: đề xuất câu cùng chuyên đề và độ khó bằng bộ chọn T048. ✅ Xong khi: không gợi ý lại chính câu đó.

T054 · Tạo lượt luyện từ các câu sai được chọn

Phạm vi trong bản thiết kế v2.1. Tạo lượt luyện từ các câu sai được chọn, bảo toàn đúng đối tượng.

☐  T054.1 (3h) API tạo lượt. Làm: mode = MISTAKE_REVIEW, exam_version_id rỗng, snapshot attempt_questions giữ đúng phiên bản câu. ✅ Xong khi: lượt có đúng các câu đã chọn.

☐  T054.2 (3h) UI chọn và làm lại. Làm: chọn nhiều câu rồi bấm Làm lại; dùng lại giao diện luyện (Practice Mode). ✅ Xong khi: làm xong cập nhật trạng thái.

☐  T054.3 (3h) Bảo toàn đối tượng. Làm: test câu đã có phiên bản mới vẫn luyện bằng phiên bản cũ. ✅ Xong khi: test qua.

T055 · Ngày ôn 1–3–7

Phạm vi trong bản thiết kế v2.1. Kiểm ngày ôn 1–3–7, đúng/sai làm đổi lịch theo quy tắc.

☐  T055.1 (3h) Hàm lịch ôn thuần. Làm: tính next_review_at, interval_days, repetition_count theo chu kỳ 1–3–7 ngày. ✅ Xong khi: unit test các bước.

☐  T055.2 (3h) Đúng/sai đổi lịch. Làm: làm đúng thì sang bước tiếp theo; sai thì quay về 1 ngày. ✅ Xong khi: test hai hướng.

☐  T055.3 (3h) Danh sách cần ôn hôm nay. Làm: truy vấn theo next_review_at, hiện ở Dashboard và sổ câu sai. ✅ Xong khi: câu đến hạn hiện ra.

☐  T055.4 (2h) Test đồng hồ giả. Làm: giả lập thời gian (mock clock). ✅ Xong khi: không phụ thuộc giờ thật.

T056 · Bookmark và ghi chú chỉ chủ sở hữu 🔒

Phạm vi trong bản thiết kế v2.1. Bookmark và ghi chú chỉ chủ sở hữu, có ca kiểm quyền.

☐  T056.1 (3h) Migration. Làm: question_bookmarks, student_notes, resource_bookmarks; UNIQUE(user_id, question_id). ✅ Xong khi: lưu trùng bị từ chối.

☐  T056.2 (3h) Bookmark. Làm: API và nút lưu cho câu hỏi và tài liệu; danh sách “Câu hỏi đã lưu”; chế độ Bookmarked Practice dùng danh sách này. ✅ Xong khi: lưu, bỏ lưu, luyện được.

☐  T056.3 (3h) Ghi chú. Làm: ghi chú theo chuyên đề hoặc câu hỏi. ✅ Xong khi: tạo, sửa, xóa được.

☐  T056.4 (3h) 🔒 RLS và test. Làm: chỉ chủ sở hữu đọc và sửa. ✅ Xong khi: user A không đọc được dữ liệu của B.

Nghiệm thu Sprint 8. Sổ câu sai, lượt luyện lại và lịch ôn có thể đối chiếu.

Sprint 9 — Classroom Management (tuần 29–30)

Mục tiêu: giáo viên giao bài và chỉ xem dữ liệu lớp mình.

T057 · Teacher tạo lớp và sinh mã tham gia 🔒

Phạm vi trong bản thiết kế v2.1. Teacher tạo lớp và sinh mã tham gia qua luồng có quyền.

☐  T057.1 (3h) Migration lớp. Làm: classrooms, classroom_members theo mục 36; UNIQUE(classroom_id, user_id). ✅ Xong khi: thêm thành viên trùng bị từ chối.

☐  T057.2 (3h) 🔒 Mã tham gia. Làm: sinh mã ngẫu nhiên đủ dài, lưu join_code_hash, chỉ hiện mã gốc một lần. ✅ Xong khi: DB không chứa mã rõ.

☐  T057.3 (3h) Tạo lớp. Làm: API và UI cho giáo viên. ✅ Xong khi: giáo viên có lớp và mã.

☐  T057.4 (2h) Test quyền. ✅ Xong khi: Student tạo lớp bị chặn.

T058 · Mã hết hiệu lực, chống gửi lặp, giới hạn dò mã 🔒

Phạm vi trong bản thiết kế v2.1. Kiểm mã hết hiệu lực, chống gửi lặp và giới hạn dò mã.

☐  T058.1 (3h) Hết hiệu lực. Làm: thêm hạn dùng cho mã (cột hạn trong classrooms). ✅ Xong khi: mã quá hạn bị từ chối.

☐  T058.2 (3h) 🔒 RPC tham gia lớp. Làm: kiểm hash, hạn, trạng thái; tham gia lặp không lỗi hay nhân đôi. ✅ Xong khi: bấm hai lần vẫn một thành viên.

☐  T058.3 (3h) 🔒 Giới hạn dò mã. Làm: rate limit ở Hono theo người dùng và địa chỉ, đếm lần nhập sai. ✅ Xong khi: nhập sai liên tục bị khóa tạm.

☐  T058.4 (2h) UI nhập mã và test. ✅ Xong khi: có thông báo tiếng Việt cho từng lỗi.

T059 · Giao đề/bài đúng quyền, lưu thời hạn, membership 🔒

Phạm vi trong bản thiết kế v2.1. Giao đề/bài đúng quyền và lưu thời hạn, membership.

☐  T059.1 (3h) Migration giao bài. Làm: assignments, assignment_submissions, teacher_feedback. ✅ Xong khi: có bài giao mẫu.

☐  T059.2 (4h) 🔒 API giao bài. Làm: bài giao trỏ tới exam_version_id hoặc lesson_id hợp lệ (CHECK đúng một trong hai), có due_date, chỉ giáo viên của lớp. ✅ Xong khi: giáo viên lớp khác bị chặn.

☐  T059.3 (3h) Học sinh xem bài được giao. Làm: danh sách, hạn nộp, trạng thái. ✅ Xong khi: thấy đúng bài của lớp mình.

☐  T059.4 (3h) 🔒 Kiểm nộp bài. Làm: người nộp phải là thành viên, bài làm đúng người, đúng đề. ✅ Xong khi: có test nộp trái người và trái đề.

T060 · Báo cáo theo lớp 🔒

Phạm vi trong bản thiết kế v2.1. Báo cáo theo lớp. Giáo viên khác không đọc được dữ liệu.

☐  T060.1 (4h) 🔒 Báo cáo lớp. Làm: view hoặc RPC chỉ trả dữ liệu lớp của giáo viên đang gọi. ✅ Xong khi: số liệu khớp dữ liệu gốc.

☐  T060.2 (3h) Quyền điều chỉnh lộ trình. Làm: hoàn thiện T049.5: chỉ giáo viên của lớp mới sửa lộ trình học sinh trong lớp. ✅ Xong khi: giáo viên ngoài lớp bị chặn.

☐  T060.3 (3h) Test chéo. Làm: giáo viên B đọc lớp A, học sinh ngoài lớp, học sinh đã rời lớp. ✅ Xong khi: tất cả bị chặn.

T061 · Teacher Dashboard

Phạm vi trong bản thiết kế v2.1. Teacher Dashboard có dữ liệu mẫu và drill-down theo phạm vi lớp.

☐  T061.1 (4h) API dashboard. Làm: điểm trung bình, tỷ lệ hoàn thành, chuyên đề yếu chung. ✅ Xong khi: khớp dữ liệu mẫu.

☐  T061.2 (4h) UI và dữ liệu mẫu. Làm: seed lớp 50 học sinh giả, dựng dashboard theo wireframe T003.6. ✅ Xong khi: hiển thị mượt với 50 học sinh.

☐  T061.3 (4h) Drill-down. Làm: từ lớp xuống từng học sinh, trong phạm vi lớp. ✅ Xong khi: không xem được học sinh ngoài lớp.

☐  T061.4 (2h) Test phạm vi. ✅ Xong khi: qua.

Nghiệm thu Sprint 9. Giáo viên giao bài và chỉ xem dữ liệu lớp mình.

Sprint 10 — Phân tích nâng cao và tiện ích (tuần 31–33)

Mục tiêu: thống kê đối chiếu được dữ liệu gốc; PWA cài đặt và báo mất mạng; Excel/PDF đúng số liệu và phạm vi quyền.

T081 · Phân tích chất lượng câu hỏi

Phạm vi trong bản thiết kế v2.1. Phân tích chất lượng câu hỏi. Đối chiếu số mẫu, tỷ lệ đúng và mức phân biệt với bộ dữ liệu đã tính tay. Với mẫu nhỏ, hiển thị trạng thái thiếu dữ liệu.

☐  T081.1 (4h) Thống kê theo phiên bản. Làm: RPC nhóm theo question_version_id, mỗi người lấy lần trả lời hợp lệ đầu tiên; trả số mẫu và tỷ lệ đúng. ✅ Xong khi: khớp bộ dữ liệu tính tay.

☐  T081.2 (4h) Chỉ số phân biệt. Làm: so nhóm điểm cao và thấp theo tổng điểm của phần, loại chính câu đang xét; chốt ngưỡng mẫu và cách chia nhóm với mentor. ✅ Xong khi: có tài liệu quy tắc.

☐  T081.3 (3h) Mẫu nhỏ. Làm: không đủ mẫu hiển thị “thiếu dữ liệu”. ✅ Xong khi: không có số liệu ảo.

☐  T081.4 (3h) Test dữ liệu tay. ✅ Xong khi: kết quả máy bằng kết quả tay.

☐  T081.5 (3h) UI cho giáo viên. Làm: chỉ tổng hợp, trong phạm vi quyền. ✅ Xong khi: học sinh không thấy.

T082 · Phân tích phương án nhiễu

Phạm vi trong bản thiết kế v2.1. Phân tích phương án nhiễu. Tổng số chọn các phương án cộng số bỏ trống khớp số lượt đã thấy câu. Tách được kết quả hai phiên bản.

☐  T082.1 (4h) Đếm lượt chọn. Làm: RPC trả số người chọn từng phương án theo phiên bản. ✅ Xong khi: đúng với dữ liệu mẫu.

☐  T082.2 (3h) Kiểm tổng. Làm: tổng lượt chọn cộng số bỏ trống phải bằng số lượt đã thấy câu. ✅ Xong khi: test đối chiếu qua.

☐  T082.3 (3h) Tách phiên bản. Làm: hai phiên bản không cộng lẫn. ✅ Xong khi: có ca hai phiên bản.

☐  T082.4 (3h) UI phân bố phương án. ✅ Xong khi: giáo viên xem được trong phạm vi quyền.

T083 · Mức sẵn sàng dự thi

Phạm vi trong bản thiết kế v2.1. Mức sẵn sàng dự thi. Kiểm kết quả theo bốn phần, độ bao phủ, số mẫu và mức tin cậy. Ca thiếu dữ liệu phải sinh trạng thái phù hợp.

☐  T083.1 (4h) Tính theo từng phần. Làm: RPC dùng lượt đánh giá gần đây: độ chính xác, độ bao phủ, số câu phân biệt. ✅ Xong khi: có kết quả bốn phần.

☐  T083.2 (3h) Thời điểm tính và thiếu dữ liệu. Làm: hiển thị lúc tính; chưa đủ dữ liệu thì có trạng thái riêng. ✅ Xong khi: không hiển thị số khi thiếu dữ liệu.

☐  T083.3 (3h) Mức tin cậy. Làm: ngưỡng đủ mẫu lấy từ dữ liệu pilot; trước đó ghi “đang thu thập”. ✅ Xong khi: có ghi chú rõ trong UI.

☐  T083.4 (3h) UI. Làm: bốn phần, nhắn rõ đây là chỉ báo ôn tập, không phải điểm thi chính thức. ✅ Xong khi: mentor duyệt câu chữ.

☐  T083.5 (2h) Test thiếu dữ liệu. ✅ Xong khi: qua.

T084 · PWA

Phạm vi trong bản thiết kế v2.1. PWA. Kiểm cài app, mở màn mất mạng và cập nhật phiên bản. Xác nhận cache chỉ chứa tệp giao diện công khai.

☐  T084.1 (3h) Manifest và biểu tượng. ✅ Xong khi: trình duyệt nhận ra có thể cài.

☐  T084.2 (4h) 🧠 Service worker. Làm: chỉ cache tệp giao diện công khai có fingerprint; API, tài liệu riêng tư, đáp án, báo cáo luôn qua mạng và không ghi cache. ✅ Xong khi: kiểm tra cache chỉ chứa tệp công khai.

☐  T084.3 (3h) Màn mất mạng. ✅ Xong khi: tắt mạng vẫn mở được khung giao diện và thông báo.

☐  T084.4 (3h) Cập nhật phiên bản. Làm: báo khi có bản mới và nút tải lại. ✅ Xong khi: sau deploy người dùng nhận bản mới.

☐  T084.5 (3h) Test trên HTTPS. Làm: cài app trên preview. ✅ Xong khi: cài được trên một điện thoại.

T085 · Xuất Excel và PDF 🔒

Phạm vi trong bản thiết kế v2.1. Xuất Excel và PDF. Đối chiếu số liệu với màn hình, kiểm dấu tiếng Việt và quyền truy cập. Giáo viên ngoài lớp không tải được báo cáo.

☐  T085.1 (4h) Xuất Excel. Làm: thống kê học tập (học sinh) và báo cáo lớp (giáo viên); tạo tệp ở trình duyệt để tránh giới hạn CPU của Worker. ✅ Xong khi: mở bằng Excel không lỗi.

☐  T085.2 (4h) Xuất PDF. Làm: nhúng font hỗ trợ tiếng Việt. ✅ Xong khi: dấu tiếng Việt hiển thị đúng.

☐  T085.3 (3h) Nút xuất trong UI. ✅ Xong khi: có ở trang thống kê và dashboard lớp.

☐  T085.4 (3h) 🔒 Quyền. Làm: dữ liệu để xuất chỉ lấy qua API đã kiểm quyền. ✅ Xong khi: giáo viên ngoài lớp không tải được báo cáo.

☐  T085.5 (3h) Đối chiếu. Làm: so số liệu file với màn hình. ✅ Xong khi: khớp 100%.

Nghiệm thu Sprint 10. Thống kê đối chiếu được dữ liệu gốc. PWA cài đặt và báo mất mạng. Excel/PDF đúng số liệu và phạm vi quyền.

Sprint 11 — Kiểm thử và phát hành beta (tuần 34–36)

Mục tiêu: beta kiểm thử toàn bộ mục 19, có báo cáo tải, quyền dữ liệu và kết quả diễn tập phục hồi. Phần lớn test đã được viết dần ở các sprint trước; sprint này rà soát độ phủ và kiểm tra tổng thể.

T062 · Vitest fixtures cho dữ liệu đầu vào và chấm điểm theo phiên bản

Phạm vi trong bản thiết kế v2.1. Vitest chạy fixtures cho dữ liệu đầu vào và chấm điểm theo phiên bản.

☐  T062.1 (3h) Thư mục fixtures dùng chung. Làm: gom đề, câu, đáp án, lượt làm mẫu vào packages/shared/fixtures. ✅ Xong khi: các test cũ dùng chung được.

☐  T062.2 (3h) Chấm theo phiên bản. Làm: bổ sung ca V1/V2 còn thiếu. ✅ Xong khi: mọi ca ở T024 và T038 đều có test.

☐  T062.3 (3h) Dữ liệu đầu vào import. Làm: file đúng, file lỗi, file trùng. ✅ Xong khi: qua.

T063 · Vitest trên Workers, route Hono, hợp đồng OpenAPI

Phạm vi trong bản thiết kế v2.1. Vitest trên Workers, kiểm route Hono và hợp đồng OpenAPI.

☐  T063.1 (3h) Cấu hình. Làm: chạy test trong môi trường Workers (pool của Cloudflare cho Vitest). ✅ Xong khi: một test mẫu chạy được.

☐  T063.2 (4h) Test route chính. Làm: xác thực, bắt đầu lượt, lưu, nộp, thư viện. ✅ Xong khi: mỗi nhóm route có test.

☐  T063.3 (3h) Hợp đồng OpenAPI. Làm: so tài liệu OpenAPI với phản hồi thật. ✅ Xong khi: lệch hợp đồng làm test thất bại.

T064 · Kiểm RLS, RPC/grants, truy cập chéo, đường lộ đáp án 🔒

Phạm vi trong bản thiết kế v2.1. Kiểm RLS, RPC/grants, truy cập chéo và đường lộ đáp án.

☐  T064.1 (4h) Kiểm kê. Làm: script liệt kê mọi bảng (RLS bật chưa) và mọi RPC (EXECUTE đã thu hồi khỏi PUBLIC chưa). ✅ Xong khi: không còn bảng lộ hoặc RPC mở.

☐  T064.2 (4h) Truy cập chéo. Làm: user A thử đọc và ghi dữ liệu của B ở mọi bảng cá nhân. ✅ Xong khi: tất cả bị chặn.

☐  T064.3 (4h) Đường lộ đáp án. Làm: thử API, Data API, view, thông báo lỗi, log, xuất báo cáo. ✅ Xong khi: không đường nào lộ đáp án khi lượt còn đang làm.

☐  T064.4 (3h) Hàm nâng quyền. Làm: kiểm search_path cố định, auth.uid() được kiểm tra trong hàm, tên đối tượng đầy đủ. ✅ Xong khi: checklist đạt.

☐  T064.5 (2h) Báo cáo và sửa. Làm: ghi lỗ hổng tìm được, sửa, mentor kiểm lại. ✅ Xong khi: không còn lỗi mức cao.

T065 · Playwright: viewport, bàn phím, phòng thi

Phạm vi trong bản thiết kế v2.1. Playwright kiểm viewport, điều hướng bàn phím và phòng thi.

☐  T065.1 (3h) Cấu hình. Làm: Playwright chạy local và trong CI, dùng tài khoản test. ✅ Xong khi: một test mở trang chạy được.

☐  T065.2 (4h) Luồng phòng thi. Làm: đăng nhập, làm, reload, nộp, xem kết quả. ✅ Xong khi: chạy ổn định 5 lần liên tiếp.

☐  T065.3 (3h) Viewport. Làm: chạy với màn điện thoại và desktop. ✅ Xong khi: không vỡ giao diện.

☐  T065.4 (3h) Bàn phím. Làm: Tab, Enter, mũi tên trong phòng thi. ✅ Xong khi: làm hết đề không cần chuột.

T066 · Thử 50 phiên, autosave/nộp đồng thời, đo p95 và CPU Worker

Phạm vi trong bản thiết kế v2.1. Thử 50 phiên, autosave/nộp đồng thời, đo p95 và CPU Worker.

☐  T066.1 (4h) Kịch bản tải. Làm: script (ví dụ k6 hoặc Node) mô phỏng 50 người cùng bắt đầu, lưu, nộp trên preview với dữ liệu giả. ✅ Xong khi: chạy được 50 phiên.

☐  T066.2 (3h) Đo p95 và CPU. Làm: ghi độ trễ p95, CPU Worker, độ trễ Supabase. ✅ Xong khi: có bảng số liệu.

☐  T066.3 (3h) Kiểm quota. Làm: so lượng request với hạn mức 100.000 request/ngày và các hạn mức Supabase. ✅ Xong khi: có ước tính dùng bao nhiêu phần trăm.

☐  T066.4 (3h) Xử lý điểm nghẽn. Làm: sửa chỗ chậm nhất (index, gộp RPC, giảm tần suất autosave). ✅ Xong khi: đo lại tốt hơn.

T067 · CI chạy typecheck/test/migration, deploy Wrangler, smoke test

Phạm vi trong bản thiết kế v2.1. CI chạy typecheck/test/migration, deploy Wrangler và smoke test.

☐  T067.1 (3h) CI kiểm tra. Làm: typecheck, lint, test, thử toàn bộ migration trên DB sạch. ✅ Xong khi: PR lỗi bị chặn.

☐  T067.2 (4h) Deploy. Làm: migration tương thích ngược → build Vite → wrangler deploy; secrets đặt ở CI. ✅ Xong khi: merge vào main tự triển khai preview.

☐  T067.3 (3h) Smoke test. Làm: sau deploy gọi health, mở deep link, kiểm API sai tuyến trả JSON 404. ✅ Xong khi: lỗi thì pipeline đỏ.

☐  T067.4 (3h) Quay lui. Làm: viết và thử quy trình quay về Worker đã biết tốt; khi schema đã đổi thì sửa tiếp bằng migration mới. ✅ Xong khi: thử rollback một lần thành công.

T068 · Khôi phục thử DB và Storage trên môi trường riêng

Phạm vi trong bản thiết kế v2.1. Khôi phục thử DB và Storage trên môi trường riêng.

⚠️ Supabase Free không có sao lưu tự động và có thể tạm dừng sau một tuần không hoạt động.

☐  T068.1 (4h) Sao lưu DB. Làm: viết script pg_dump chạy định kỳ, lưu bản sao ngoài Git. ✅ Xong khi: có file sao lưu mới mỗi ngày.

☐  T068.2 (3h) Sao lưu Storage. Làm: tải các bucket về nơi lưu riêng. ✅ Xong khi: số tệp khớp.

☐  T068.3 (4h) Diễn tập khôi phục. Làm: khôi phục vào project riêng, đo thời gian, kiểm dữ liệu. ✅ Xong khi: ứng dụng chạy được trên bản khôi phục.

☐  T068.4 (2h) Quy trình. Làm: ghi các bước thành tài liệu. ✅ Xong khi: người khác làm theo được.

T069 · Thử 5–10 học sinh

Phạm vi trong bản thiết kế v2.1. Thử 5–10 học sinh, ghi lỗi và số liệu trải nghiệm pilot.

☐  T069.1 (3h) Chuẩn bị. Làm: chọn 5–10 học sinh, xin đồng ý, cấp tài khoản, nói rõ dữ liệu nào được thu. ✅ Xong khi: đủ người và đồng ý.

☐  T069.2 (3h) Kịch bản và biểu mẫu. Làm: danh sách việc cần thử và form ghi lỗi, phản hồi. ✅ Xong khi: mỗi người có hướng dẫn một trang.

☐  T069.3 (4h) Bật quan sát. Làm: ghi requestId, mã lỗi, CPU; không ghi JWT hay nội dung bài làm. ✅ Xong khi: tra được một lỗi từ requestId.

☐  T069.4 (3h) Tổng hợp. Làm: số lỗi, thời gian làm, phản hồi; dùng p95 thật từ pilot thay cho con số dự kiến. ✅ Xong khi: có báo cáo pilot.

T070 · Xử lý lỗi ưu tiên, xác nhận quota, mở dần tới khoảng 50 học sinh

Phạm vi trong bản thiết kế v2.1. Xử lý lỗi ưu tiên, xác nhận quota rồi mở dần tới khoảng 50 học sinh.

☐  T070.1 (6h) Sửa lỗi ưu tiên. Làm: lấy từ báo cáo T069, sửa theo mức độ. ✅ Xong khi: không còn lỗi chặn luồng làm đề.

☐  T070.2 (2h) Xác nhận quota. Làm: xem dashboard DB, Storage, egress, request, CPU. ✅ Xong khi: ghi lại phần trăm sử dụng.

☐  T070.3 (3h) Mở dần. Làm: 10 → 20 → 50 học sinh, mỗi bước theo dõi 2–3 ngày. ✅ Xong khi: không vượt hạn mức.

☐  T070.4 (3h) Báo cáo beta. Làm: tổng hợp báo cáo tải, quyền dữ liệu, diễn tập phục hồi. ✅ Xong khi: mentor duyệt.

Nghiệm thu Sprint 11. Beta kiểm thử toàn bộ mục 19, có báo cáo tải, quyền dữ liệu và kết quả diễn tập phục hồi.

Sprint 12 — Thử nghiệm AI (tuần 37–38)

Mục tiêu: prototype AI cục bộ có báo cáo chất lượng và tiêu chí bật thử online. Chỉ làm sau khi beta ổn định.

T071 · Bật pgvector qua SQL migration

Phạm vi trong bản thiết kế v2.1. Bật pgvector qua SQL migration và chạy trên DB sạch.

☐  T071.1 (2h) Migration extension. Làm: bật vector bằng file migration. ✅ Xong khi: db reset trên DB sạch thành công.

☐  T071.2 (3h) Bảng chunk và vector. Làm: tạo bảng lưu đoạn tài liệu, hash, số trang, vector; liên kết resources. ✅ Xong khi: chèn được một vector thử.

T072 · Parse và chunk PDF theo lô

Phạm vi trong bản thiết kế v2.1. Parse và chunk PDF theo lô, lưu hash và số trang.

☐  T072.1 (4h) Parse PDF. Làm: chạy bằng script ở máy local (không chạy trên Worker). ✅ Xong khi: trích được văn bản một PDF mẫu.

☐  T072.2 (3h) Chia đoạn. Làm: chunk theo trang hoặc đoạn có độ dài hợp lý. ✅ Xong khi: mỗi chunk giữ số trang.

☐  T072.3 (3h) Lưu hash và số trang. ✅ Xong khi: nhập lại cùng tệp không sinh chunk trùng.

T073 · Embedding versioned cục bộ, nhập lại idempotent

Phạm vi trong bản thiết kế v2.1. Tạo embedding versioned cục bộ, thử nhập lại idempotent.

☐  T073.1 (4h) Tạo embedding. Làm: chạy mô hình embedding cục bộ, ghi tên và phiên bản mô hình. ✅ Xong khi: có vector cho mỗi chunk.

☐  T073.2 (3h) Lưu vector. ✅ Xong khi: truy vấn khoảng cách chạy được.

☐  T073.3 (3h) Nhập lại. Làm: dùng hash và phiên bản để nhập lại không nhân đôi. ✅ Xong khi: chạy hai lần cho cùng số dòng.

T074 · RPC retrieval lọc quyền, hybrid, fallback từ khóa 🔒

Phạm vi trong bản thiết kế v2.1. RPC retrieval lọc quyền, kiểm kết quả hybrid và fallback từ khóa.

☐  T074.1 (4h) 🔒 Retrieval lọc quyền. Làm: RPC chỉ trả đoạn từ nguồn người gọi được xem. ✅ Xong khi: Student không lấy được tài liệu của giáo viên chưa công bố.

☐  T074.2 (4h) Hybrid. Làm: kết hợp vector và full-text; vector rỗng thì chuyển sang từ khóa. ✅ Xong khi: truy vấn lạ vẫn có kết quả.

☐  T074.3 (3h) Test. ✅ Xong khi: có ca quyền và ca fallback.

T075 · Câu tương tự dùng vector sẵn

Phạm vi trong bản thiết kế v2.1. Câu tương tự dùng vector sẵn, lọc topic, độ khó và phạm vi.

☐  T075.1 (4h) RPC câu tương tự. Làm: tìm theo vector, lọc chuyên đề, độ khó, phạm vi. ✅ Xong khi: không trả câu nháp.

☐  T075.2 (3h) Test. ✅ Xong khi: kết quả hợp lý với 5 câu mẫu.

T076 · Chạy RAG local có trích dẫn

Phạm vi trong bản thiết kế v2.1. Chạy RAG local có trích dẫn, ghi kết quả khi thiếu nguồn.

☐  T076.1 (4h) Chuỗi RAG. Làm: lấy đoạn liên quan, ghép vào prompt, yêu cầu trả lời kèm trích dẫn. ✅ Xong khi: mỗi câu trả lời có nguồn.

☐  T076.2 (3h) Thiếu nguồn. Làm: không đủ nguồn thì nói rõ “chưa có nguồn” và ghi lại. ✅ Xong khi: không bịa.

☐  T076.3 (3h) Test câu hỏi mẫu. ✅ Xong khi: có bảng kết quả.

T077 · Đo retrieval, rò rỉ, prompt injection, cổng phát hành 🔒

Phạm vi trong bản thiết kế v2.1. Đo retrieval và nguồn, kiểm rò rỉ, prompt injection và cổng phát hành.

☐  T077.1 (4h) Đo retrieval. Làm: bộ câu hỏi có nguồn đúng đã gắn tay; đo tỷ lệ tìm đúng nguồn. ✅ Xong khi: có số liệu.

☐  T077.2 (3h) 🔒 Rò rỉ. Làm: thử lấy nội dung ngoài quyền hoặc đáp án của đề đang mở. ✅ Xong khi: không rò.

☐  T077.3 (3h) 🔒 Prompt injection. Làm: thử tài liệu chứa câu lệnh độc hại. ✅ Xong khi: hệ thống không làm theo.

☐  T077.4 (3h) Cổng phát hành. Làm: viết báo cáo chất lượng và tiêu chí để bật thử online. ✅ Xong khi: mentor duyệt.

Nghiệm thu Sprint 12. Prototype AI cục bộ có báo cáo chất lượng và tiêu chí bật thử online.

<a id="vact-sec-58-2"></a>

## §58.2 Phụ lục phạm vi và rủi ro

A. Việc spec mô tả nhưng 85 task gốc chưa có

Các mục sau xuất hiện ở mục 6, 14, 17 hoặc 37 của tài liệu thiết kế nhưng không có task riêng trong roadmap gốc. Vì tài liệu này giữ nguyên phạm vi, chúng chưa được tính vào lịch; cần quyết định có làm hay không và ở đâu:

- Exam Builder: dựng đề thủ công, tự động, blueprint, xem trước và thống kê đề (hiện đề mẫu chỉ được seed ở T031.4).

- Các chế độ luyện tập còn lại: Quick, Mixed, Timed, Custom, Difficulty Practice.

- Hỏi đáp và kiểm duyệt, thông báo, báo lỗi câu hỏi (question_reports).

- Gamification: XP, streak, thành tựu, thử thách tuần.

- Admin: audit log, System Dashboard, quản lý dung lượng.

B. Rủi ro cần theo dõi suốt dự án

- CPU 10 ms mỗi request trên Workers Free: đo ở T013.5, T066.2; không parse file lớn trên Worker.

- Supabase Free: không sao lưu tự động, có thể tạm dừng sau một tuần không hoạt động; dung lượng 500 MB.

- Nội dung và bản quyền đề: chỉ dùng đề có quyền sử dụng; ai soạn ngân hàng câu hỏi thật cần được xác định sớm.

- Lịch thi: đối chiếu lịch beta với lịch thi thực tế để học sinh còn thời gian dùng.

- Công thức mastery, trọng số và ngưỡng là quy tắc tham khảo chưa kiểm chứng; điều chỉnh bằng dữ liệu pilot.

Điểm cần xác nhận trước khi lập PR

- T005.2, T008.4 và một số task con gọi packages/shared. Thiết kế §27 dùng packages/contracts cho hợp đồng. Cần thống nhất ranh giới thư mục trước khi tạo workspace.

- T006.3 minh họa envelope lỗi { error: { code, message, requestId } }. Thiết kế API §52 dùng Problem Details. Chốt hợp đồng lỗi duy nhất trước khi triển khai.

- T085.1 đề xuất tạo tệp Excel phía trình duyệt để giảm CPU Worker. §51.1 mô tả POST /reports/export trả tệp. Cần xác nhận trách nhiệm tạo tệp và hợp đồng API.

- T001.5 mô tả xem kết quả và lời giải sau nộp. §47 còn đặt chính sách công bố theo từng đề. Chốt chính sách hiển thị khi nghiệm thu T001.5.

<a id="vact-sec-59"></a>

## §59 Git & GitHub workflow

GitHub Free, Issues, Projects; Kanban Backlog → In Progress → Testing → Done. Mỗi feature branch giải quyết một tính năng hoặc nhóm task, commit theo bước, push, tạo PR, kiểm thử rồi merge main.

main
├── feature/T009-initial-deployment
├── feature/T010-supabase-auth
├── feature/T017-topic-management
├── feature/T023-question-bank
├── feature/T032-assessment-engine
├── feature/T042-mastery-score
├── feature/T046-recommendation-engine
└── feature/T071-pgvector

<a id="vact-sec-60"></a>

## §60 Definition of Done

- Thay đổi schema có migration SQL, test dữ liệu cũ và quyền. Thay đổi tính năng hoàn thành API, nghiệp vụ và UI liên quan.

- Schema Zod và OpenAPI cùng hợp đồng. Vitest kiểm use case, Workers và SQL/RLS theo phạm vi. Playwright kiểm luồng chính.

- Kiểm thử cross-user access, không lộ đáp án, deadline, autosave, submit lặp, dữ liệu thống kê, backup/restore; merge source sau kiểm tra.

<a id="vact-sec-61"></a>

## §61 Các quyết định không triển khai ngay

Sau pilot có thể xem xét ứng dụng mobile và mở rộng kiến trúc theo số liệu vận hành. Bản PWA trong kế hoạch phục vụ cài đặt ứng dụng web và thông báo trạng thái mất mạng.

<a id="vact-sec-62"></a>

## §62 Chiến lược 3 cấp độ

| Level | Công nghệ | Chi phí dịch vụ mục tiêu |
| --- | --- | --- |
| 1 | Rule-based Analytics & Recommendation | 0đ, không cần LLM |
| 2 | Embedding + Vector Search | 0đ trong hạn mức |
| 3 | RAG + Local LLM | Không mất phí API, có chi phí thiết bị/điện |

AI không là điều kiện để hệ thống hoạt động. RAG, vector và LLM chỉ mở rộng sau khi dữ liệu core ổn định. Không dùng AI thay quyết định chấm điểm.

<a id="vact-sec-63"></a>

## §63 Các tính năng AI Application

| Tính năng | Mô tả và công nghệ |
| --- | --- |
| AI Tutor | RAG hỏi đáp theo tài liệu; giải thích lý thuyết/công thức; hướng dẫn từng bước, gợi ý trước đáp án; ví dụ và nguồn; kiến thức cần ôn |
| Semantic Search | Embedding, pgvector, tìm theo ý nghĩa; hybrid search kết hợp từ khóa |
| Similar Question Recommendation | Vector similarity kết hợp topic, kỹ năng, dạng bài, độ khó |
| AI Mistake Analysis | Phân tích bước làm do học sinh cung cấp; gợi ý lỗi biến đổi/công thức, kiến thức nền và hướng giải; báo cáo ngôn ngữ tự nhiên |
| AI Content Assistant | Trích xuất PDF/OCR; phân loại, tags, độ khó; tạo lời giải, bài tương tự, gợi ý; tóm tắt; phát hiện trùng; hỗ trợ tạo đề, kiểm tra đáp án |
| Adaptive Learning nâng cao | Điều chỉnh theo dữ liệu; nghiên cứu Knowledge Tracing, Bayesian Knowledge Tracing, IRT khi đủ dữ liệu |

AI Tutor tắt trong Exam Mode. Ví dụ semantic search: “Các bài toán tìm khoảng cách ngắn nhất giữa một điểm và đường thẳng” có thể trả bài Oxy, hình chiếu, cực trị dù tiêu đề khác. AI phân tích chỉ là gợi ý có thể kiểm tra; không kết luận chắc chắn nguyên nhân từ một đáp án. Giáo viên kiểm duyệt tất cả câu, đáp án, lời giải AI trước xuất bản.

| Công nghệ | Ưu tiên |
| --- | --- |
| Rule-based Recommendation | Rất cao |
| LLM, RAG, Embedding, Vector DB, Semantic/Hybrid Search, Structured Output, Document Parsing | Cao sau core |
| AI Classification, Function Calling (API có phân quyền) | Trung bình |
| Knowledge Tracing, AI Agent | Tương lai |
| Fine-tuning | Thấp |

Adaptive learning: đúng nhiều câu cơ bản → vận dụng; sai liên tục → giảm độ khó/ôn lý thuyết; đúng chậm → kỹ năng xử lý; sai lặp → ôn dạng; thành thạo → chuyển tiếp; lâu chưa ôn → lịch ôn.

<a id="vact-sec-64"></a>

## §64 AI Technology Stack

| Thành phần | Công nghệ |
| --- | --- |
| AI Backend | Hono TypeScript trên Workers cho API và điều phối |
| Orchestration | Service TypeScript cho truy vấn và adapter runtime sau feature flag |
| Embedding model | multilingual-e5-small |
| Embedding runtime | Python + Sentence Transformers hoặc ONNX |
| Vector DB | PostgreSQL + pgvector (Supabase) |
| Document processing | PyMuPDF hoặc thư viện phù hợp (kiểm tra giấy phép) |
| Local LLM | Ollama / llama.cpp, model nhỏ quantized giấy phép phù hợp |
| RAG | Luồng retrieval bằng SQL/RPC và prototype local. Online cần runtime phù hợp. |
| Search | PostgreSQL full-text + pgvector |

Prototype AI dùng dữ liệu có quyền sử dụng, ưu tiên tài liệu đã duyệt và dữ liệu giả lập. Mở tính năng online sau khi kiểm tra giấy phép model, điều khoản về người dùng vị thành niên, phạm vi sử dụng dữ liệu, lưu giữ và hạn mức của runtime được chọn.

<a id="vact-sec-65"></a>

## §65 AI Database Design

| Bảng | Thuộc tính chính |
| --- | --- |
| ai_documents | id, resource_id, content_hash, processing_status, embedding_model, created_at |
| document_chunks | id, document_id, chunk_index, content, page_number, embedding, embedding_model |
| question_embeddings | question_version_id, embedding_model, embedding. UNIQUE (question_version_id, embedding_model). |
| embedding_jobs | id, resource_id, content_hash, embedding_model, status, retry_count, last_error_code. UNIQUE theo tài liệu, hash và model. |
| ai_conversations | id, user_id, title, created_at |
| ai_messages | id, conversation_id, role, content, created_at |
| ai_message_sources | message_id, chunk_id |

![ERD module Ai; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.](vact-design-v2-2-media/f19.png)

ERD module Ai; 1 : N là quan hệ một – nhiều, 0..1 là tùy chọn.

<a id="vact-sec-66"></a>

## §66 RAG Architecture

![Hai pipeline của RAG: ingestion và query.](vact-design-v2-2-media/f20.png)

Hai pipeline của RAG: ingestion và query.

Ingestion chạy theo lô ngoài Worker. Tách văn bản/OCR, chuẩn hóa, tạo chunks kèm trang và fingerprint, embedding cùng model/version, ghi staging rồi kích hoạt phiên bản sau khi hoàn tất. Query dùng lọc quyền trong SQL trước xếp hạng, hybrid retrieval, ghép ngữ cảnh và trả lời có trích dẫn. Yêu cầu LLM xử lý tài liệu như dữ liệu trích dẫn, giới hạn ngữ cảnh và báo thiếu nguồn khi không đủ bằng chứng.

<a id="vact-sec-67"></a>

## §67 Vector Database – SQL mẫu

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;
CREATE TABLE private.document_chunks (
    id uuid PRIMARY KEY,
    document_id uuid NOT NULL REFERENCES private.ai_documents(id),
    chunk_index integer NOT NULL,
    content text NOT NULL,
    page_number integer,
    embedding extensions.vector(384),
    embedding_model text NOT NULL,
    UNIQUE (document_id, chunk_index, embedding_model)
);

multilingual-e5-small dùng 384 chiều. Lưu model version và prefix query:/passage: theo đặc tả model. Thay chiều vector bằng migration và bộ dữ liệu mới. Chỉ kích hoạt sau khi đổi đồng bộ embedding câu hỏi và tài liệu.

-- Thân truy vấn trong RPC có tham số kiểu vector(384).
SELECT c.id, c.content, c.page_number,
       1 - (c.embedding OPERATOR(extensions.<=>) p_embedding) AS similarity
FROM private.document_chunks AS c
JOIN private.ai_documents AS d ON d.id = c.document_id
WHERE c.embedding IS NOT NULL
  AND c.embedding_model = p_model
  AND d.processing_status = 'READY'
  AND private.can_read_resource(auth.uid(), d.resource_id)
ORDER BY c.embedding OPERATOR(extensions.<=>) p_embedding, c.id
LIMIT least(greatest(coalesce(p_limit, 5), 1), 20);

Hàm can_read_resource phải đồng thời kiểm tra điều kiện xuất bản theo phạm vi truy xuất và quyền đọc tài nguyên. Dùng exact search ở pilot, đo latency và recall trước khi thêm HNSW. Supabase Vector columns ([Supabase Vector columns](<https://supabase.com/docs/guides/ai/vector-columns>))

| Vector Float32 (10.000 chunks) | Dung lượng thuần |
| --- | --- |
| 384 dimensions | 15,36 MB |
| 768 dimensions | 30,72 MB |
| 1536 dimensions | 61,44 MB |

Chưa tính văn bản, metadata, overhead, index; 500 MB chung cả database. Không cần HNSW khi số vector ít và exact search đủ nhanh. Vector model nhỏ tiết kiệm dung lượng.

<a id="vact-sec-68"></a>

## §68 Khả năng triển khai với thiết bị hiện tại

Cấu hình Dell Inspiron 7567, i7-7700HQ, GTX 1050 Ti 4 GB và RAM 16 GB được dẫn từ v1. Đây là căn cứ dự kiến để thử parsing, embedding và LLM nhỏ quantized trên máy cá nhân. Tốc độ, bộ nhớ và chất lượng tiếng Việt cần benchmark bằng bộ dữ liệu thử.

Câu tương tự có thể dùng vector đã lưu. Tìm kiếm câu truy vấn tự do cần runtime tạo embedding cùng model và phiên bản. Khi runtime online chưa được phê duyệt, UI dùng tìm từ khóa và để AI Tutor tắt. Cloudflare Worker giữ nhiệm vụ xác thực, giới hạn yêu cầu và điều phối. Parse/OCR, batch embeddings và inference cục bộ chạy ngoài đường request.

<a id="vact-sec-69"></a>

## §69 AI API Design

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| POST | /ai/search | Semantic/hybrid search, request JSON và no-store |
| GET | /ai/questions/{id}/similar | Câu tương tự |
| POST | /ai/documents/index | Teacher/Admin theo phạm vi. Tạo job có khóa chống lặp. |
| GET | /ai/jobs/{id} | Trạng thái theo quyền quản lý tài liệu. |
| POST | /ai/chat | RAG Tutor có trích dẫn, giới hạn ngữ cảnh, sau feature flag. |
| GET | /ai/conversations | Lịch sử |
| DELETE | /ai/conversations/{id} | Xóa hội thoại |
| POST | /ai/admin/classify-question | Phân loại |
| POST | /ai/admin/generate-question | Câu hỏi nháp |

Feature flag tắt mặc định cho các endpoint chưa đủ runtime hoặc điều kiện pilot. Tắt AI theo ngữ cảnh phòng thi, kiểm tra trên server với phạm vi lượt làm đang thi. Sources phải có resourceId, trang khi có và đường dẫn lấy theo quyền. Mọi câu hỏi hoặc lời giải AI tạo ra vào hàng chờ kiểm duyệt.

Cổng mở thử AI cần bộ câu hỏi chuẩn, đo Recall@k và độ chính xác trích dẫn, kiểm tra trả lời khi thiếu nguồn và rò rỉ quyền giữa tài khoản, ghi phiên bản model cùng kết quả. Các ngưỡng chấp nhận được chốt trước thử nghiệm. Ưu tiên ẩn danh, hạn lưu hội thoại, xóa theo yêu cầu và giới hạn số lượt dùng. Tính năng cốt lõi tiếp tục hoạt động khi AI tắt hoặc hết hạn mức.

<a id="vact-sec-70"></a>

## §70 Chốt phương án và bước tiếp theo

Kiến trúc v2 dùng React/Vite và TypeScript, Hono trên Cloudflare Workers, Supabase PostgreSQL/Auth/Storage, pgvector, SQL migrations/RPC, Zod/OpenAPI và Vitest. Sau khi hoàn thành chu trình học và beta có kiểm thử, dùng dữ liệu giả lập để thử retrieval và RAG cục bộ.

Chi phí dịch vụ mục tiêu là 0 đồng/tháng trong hạn mức của pilot khoảng 50 học sinh. Chốt lại quota, độ trễ, chất lượng chấm, điều kiện phát hành AI và bản quyền nội dung trước khi chuyển môi trường sang dùng thật.
