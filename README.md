# KTX Connect

KTX Connect là hệ thống quản lý ký túc xá dành cho sinh viên, nhân viên quản lý và quản trị viên. Ứng dụng tập trung dữ liệu khu, phòng, chỗ ở, hồ sơ đăng kí, quá trình lưu trú và yêu cầu hỗ trợ trên cùng một nền tảng, với quyền truy cập theo vai trò và khu phụ trách.

Tài liệu này dành cho đơn vị tiếp nhận mã nguồn, người triển khai và người bảo trì hệ thống. Phiên bản ứng dụng được quản lý trong [package.json](package.json); danh sách phiên bản thư viện được cố định bằng [package-lock.json](package-lock.json).

## Phạm vi chức năng

| Phân hệ | Nội dung |
| --- | --- |
| Tài khoản và xác thực | Đăng kí, đăng nhập, đăng xuất, cập nhật hồ sơ, đổi mật khẩu và quản lý phiên. Đăng kí quản lý cần admin xét duyệt. |
| Quản lý tài khoản | Admin tạo, tra cứu, chỉnh sửa, khóa/mở khóa, đặt lại mật khẩu và xóa mềm tài khoản theo điều kiện nghiệp vụ. |
| Quản lý phòng ở | Quản lý khu, phòng, loại phòng, giới tính, sức chứa, trạng thái sử dụng và danh sách sinh viên đang ở phòng. |
| Đăng kí chỗ ở | Sinh viên tìm phòng, gửi hồ sơ, giữ chỗ khi còn trống, vào danh sách chờ khi phòng đầy và rút hồ sơ chưa duyệt. |
| Xét duyệt đăng kí | Duyệt, từ chối hoặc đưa vào danh sách chờ theo đúng phòng sinh viên đã đăng kí. |
| Lưu trú sinh viên | Xác nhận nhận phòng, theo dõi thời hạn và tình trạng lưu trú. |
| Yêu cầu lưu trú | Sinh viên gửi yêu cầu chuyển phòng, gia hạn, trả phòng hoặc hủy chỗ; nhân viên xét duyệt. |
| Lịch sử lưu trú | Tra cứu các đợt lưu trú và diễn biến nhận/chuyển/gia hạn/trả phòng, kể cả hồ sơ đã ẩn khỏi danh sách. |
| Yêu cầu hỗ trợ | Báo hỏng, yêu cầu sửa chữa, tiếp nhận, phản hồi tiến độ và xác nhận hoàn tất. |
| Báo cáo hệ thống | Admin xem thống kê phòng/chỗ, lưu trú, hồ sơ và yêu cầu; lọc theo khu và thời gian. |

### Vai trò và quyền truy cập

| Vai trò | Phạm vi |
| --- | --- |
| Sinh viên | Truy cập hồ sơ, đăng kí, lưu trú, lịch sử và yêu cầu của chính mình. |
| Quản lý ký túc xá | Quản lý phòng và xử lý nghiệp vụ, tra cứu lịch sử trong khu được phân công. |
| Admin | Quản lý nghiệp vụ toàn hệ thống, tài khoản, khu và báo cáo; duyệt yêu cầu đăng kí quản lý. |

Backend kiểm tra quyền cho từng yêu cầu API. Việc ẩn menu ở frontend chỉ phục vụ hiển thị. Trong phân hệ Quản lý tài khoản, các tài khoản admin được bảo vệ khỏi thao tác chỉnh sửa, khóa, đặt lại mật khẩu và xóa; admin cập nhật thông tin của mình qua Hồ sơ cá nhân và Đổi mật khẩu.

## Kiến trúc và công nghệ

- **Frontend:** HTML, CSS và JavaScript thuần, giao diện tiếng Việt, hỗ trợ nhiều kích thước màn hình.
- **Backend:** Node.js, Express và kiến trúc MVC.
- **CSDL:** MySQL/MariaDB, truy vấn tham số hóa qua `mysql2`, pool kết nối và giao dịch cho các nghiệp vụ thay đổi chỗ ở.
- **Xác thực:** mật khẩu băm bằng bcrypt; phiên lưu trong CSDL và nhận diện bằng cookie `ktx_session`.
- **Kiểm thử:** Node.js Test Runner, kiểm thử API/CSDL và kiểm thử hàm giao diện bằng `node:vm`.

Luồng xử lý chính: **trình duyệt → routes/middleware → controller → model → CSDL**. Backend trả JSON cho giao diện trong `public/`. Ứng dụng không sử dụng template engine phía server.

XAMPP có thể cung cấp MySQL/MariaDB và phpMyAdmin trong môi trường cục bộ. Máy chủ ứng dụng chạy bằng Node.js; Apache chỉ cần khi sử dụng phpMyAdmin hoặc điểm truy cập PHP tùy chọn.

## Yêu cầu môi trường

| Thành phần | Yêu cầu |
| --- | --- |
| Node.js | Phiên bản 20 trở lên, kèm npm. |
| MySQL/MariaDB | Hỗ trợ InnoDB, giao dịch và cột sinh `STORED`. |
| Quyền CSDL khi thiết lập | Tạo database/bảng, thay đổi cấu trúc bảng và đọc/ghi dữ liệu. |
| Quyền CSDL khi kiểm thử | Thêm quyền tạo/xóa CSDL tạm để chạy kiểm thử thiết lập và khôi phục. |
| Trình duyệt | Trình duyệt hiện đại có hỗ trợ JavaScript và cookie. |

Các ví dụ lệnh bên dưới dùng PowerShell trên Windows. Trên nền tảng khác, thay `npm.cmd` bằng `npm`.

## Cài đặt lần đầu

Thực hiện tại thư mục gốc dự án, nơi có `package.json`.

### 1. Cài đặt thư viện

```powershell
npm.cmd ci
```

### 2. Thiết lập cấu hình

Sao chép [`.env.example`](.env.example) thành `.env` nếu chưa có, rồi cập nhật thông tin kết nối. Không ghi đè `.env` của môi trường đang vận hành.

| Biến | Giá trị trong cấu hình mẫu | Ý nghĩa |
| --- | --- | --- |
| `PORT` | `3000` | Cổng HTTP của Node.js. |
| `DB_HOST` | `127.0.0.1` | Địa chỉ máy chủ CSDL. |
| `DB_PORT` | `3306` | Cổng MySQL/MariaDB. |
| `DB_USER` | `root` | Tài khoản kết nối CSDL. |
| `DB_PASSWORD` | Trống | Mật khẩu kết nối CSDL. |
| `DB_NAME` | `ktx_connect` | Tên CSDL của ứng dụng. |

Cấu hình `root` không mật khẩu dành cho XAMPP cục bộ. Khi triển khai ở môi trường khác, dùng tài khoản CSDL riêng và quyền phù hợp. `.env` đã được loại khỏi Git.

### 3. Khởi tạo CSDL

Khởi động MySQL/MariaDB; nếu dùng XAMPP, bật dịch vụ **MySQL**. Sau đó chạy:

```powershell
npm.cmd run db:setup
```

**Trên CSDL trống**, một lần chạy tạo cấu trúc và toàn bộ bộ dữ liệu khởi tạo: 1 admin, 5 quản lý, 100 sinh viên, 50 phòng và 80 đợt đang lưu trú. Không cần chạy thêm lệnh tạo phòng.

**Trên CSDL đã có dữ liệu**, lệnh cập nhật cấu trúc còn thiếu, thực hiện chuyển đổi hồ sơ cũ sang cơ chế giữ chỗ khi cần và bổ sung tài khoản khởi tạo còn thiếu. Lệnh không xóa dữ liệu hiện có, không ghi đè mật khẩu và không tạo lại toàn bộ dữ liệu mẫu.

Lệnh thiết lập hiện tạo dữ liệu mẫu khi CSDL trống; chưa có tùy chọn khởi tạo chỉ cấu trúc cho môi trường vận hành chính thức. Cần chuẩn bị bộ dữ liệu và tài khoản vận hành trước khi tiếp nhận sử dụng thực tế.

### 4. Khởi động và kiểm tra

```powershell
npm.cmd start
```

Mở **http://localhost:3000**, hoặc cổng đã cấu hình. Kiểm tra đăng nhập và mở các chức năng tương ứng với từng vai trò.

Máy chủ hiện lắng nghe tại `127.0.0.1`. Truy cập qua mạng ngoài máy chủ cần cấu hình reverse proxy phù hợp.

## Dữ liệu khởi tạo và tài khoản kiểm tra

| Vai trò | Email | Mật khẩu ban đầu |
| --- | --- | --- |
| Admin | `admin@ktx.local` | `Ktx@2026!` |
| Quản lý Khu A | `quanly@ktx.local` | `Ktx@2026!` |
| Sinh viên | `sinhvien@ktx.local` | `Ktx@2026!` |

Các quản lý còn lại dùng `quanly02@ktx.local` đến `quanly05@ktx.local`; các sinh viên còn lại dùng `sinhvien002@ktx.local` đến `sinhvien100@ktx.local`. Bộ dữ liệu khởi tạo dùng chung mật khẩu ban đầu trong bảng; mật khẩu có thể đã được thay đổi sau khi sử dụng.

Mỗi khu A/B có 25 phòng, ít nhất 3 phòng đầy và 2 phòng gần đầy. Có 80 sinh viên đang lưu trú và 20 sinh viên chưa có phòng, phục vụ kiểm tra các luồng nghiệp vụ.

Mã đăng kí tài khoản hiện được cố định trong backend: **sinh viên `456`**, **quản lý `123`**. Không có chức năng đăng kí admin công khai. Các mã cố định và thông tin đăng nhập mẫu cần được thay thế hoặc kiểm soát trước khi mở sử dụng thực tế.

## Các lệnh quản trị dự án

| Lệnh | Chức năng |
| --- | --- |
| `npm.cmd start` | Chạy máy chủ ứng dụng. |
| `npm.cmd run db:setup` | Khởi tạo/cập nhật cấu trúc và xử lý dữ liệu khởi tạo. |
| `npm.cmd test` | Tự mở máy chủ kiểm thử, chạy các tệp trong `tests/`, rồi tắt máy chủ kiểm thử. |
| `npm.cmd run db:seed:rooms` | Bổ sung các mã phòng còn thiếu trong bộ 50 phòng mẫu; giữ nguyên phòng đã tồn tại. |
| `node scripts/reset-demo-data.js --confirm-reset` | Xóa dữ liệu hiện có và tạo lại bộ dữ liệu mẫu sau khi sao lưu. |

**Lệnh reset là thao tác xóa dữ liệu**, chỉ cho phép với CSDL `ktx_connect`. Script ghi bản sao SQL vào `backups/` trước khi xóa và tạo lại dữ liệu trong giao dịch. Chỉ dùng khi đã chủ động quyết định thay toàn bộ dữ liệu; không dùng để cài đặt hoặc nâng cấp thông thường.

`demo-data.js` và `backup-database.js` là thư viện dùng chung. `reserve-pending-applications.js` được thiết lập CSDL gọi tự động; không cần chạy riêng trong quy trình cài đặt chuẩn.

## Quy tắc nghiệp vụ chính

### Đăng kí và xét duyệt

- Mỗi sinh viên có tối đa một hồ sơ chờ duyệt, trong danh sách chờ hoặc đã duyệt còn hiệu lực.
- Gửi hồ sơ vào phòng còn trống sẽ giữ ngay một chỗ. Phòng đầy tiếp nhận hồ sơ vào danh sách chờ và chưa giữ chỗ.
- Nhân viên chỉ duyệt đúng phòng đã đăng kí. Duyệt hồ sơ đang giữ chỗ dùng lại chỗ đó; không tăng số chỗ lần thứ hai.
- Rút, từ chối hoặc chuyển hồ sơ đang giữ chỗ sang danh sách chờ sẽ giải phóng chỗ tạm giữ.

### Lưu trú và yêu cầu thay đổi

- Duyệt hồ sơ tạo trạng thái **Chờ nhận phòng**; xác nhận nhận phòng chuyển sang **Đang lưu trú**.
- Sinh viên gửi yêu cầu chuyển phòng, gia hạn hoặc trả/hủy chỗ. Nhân viên xử lý trong **Xét duyệt yêu cầu lưu trú**.
- Chuyển phòng yêu cầu cùng khu, đúng giới tính, phòng đang mở và còn chỗ. Gia hạn cho phép 1–12 tháng mỗi yêu cầu.
- Mỗi đợt lưu trú chỉ có một yêu cầu đang chờ. Chỗ ở và thời hạn chỉ thay đổi sau khi được duyệt.
- Trả/hủy chỗ được duyệt sẽ giải phóng chỗ, kết thúc lưu trú và hoàn tất hồ sơ đăng kí.
- Quá hạn được cảnh báo; hệ thống không tự trả phòng hoặc giải phóng chỗ khi hết hạn.

### Hỗ trợ, lịch sử và xóa dữ liệu

- Hỗ trợ đi theo luồng **Đã gửi → Đang xử lý → Kết thúc**; sinh viên chủ yêu cầu xác nhận hoàn tất. Có các nhánh từ chối hoặc rút theo trạng thái.
- Người tiếp nhận được cố định sau khi nhận phiếu. Sau chuyển/trả phòng, phiếu phòng cũ không còn trong phạm vi xử lý của nhân viên; sinh viên vẫn đọc được lịch sử theo quyền.
- **Xóa khỏi danh sách** chỉ ẩn bản ghi đối với tài khoản thực hiện. Lịch sử và dữ liệu nghiệp vụ được giữ lại.
- **Xóa tài khoản** là xóa mềm và thu hồi quyền đăng nhập. Tài khoản còn chỗ ở hoặc hồ sơ đang xử lý phải hoàn tất các nghiệp vụ liên quan trước khi xóa.
- **Xem lịch sử lưu trú** là mục riêng cho cả ba vai trò. Sinh viên xem của mình; quản lý tra cứu trong khu phụ trách; admin tra cứu toàn hệ thống.

### Báo cáo

Báo cáo hệ thống chỉ dành cho admin. Thống kê phòng/chỗ và lưu trú phản ánh tình hình hiện tại, lọc theo khu. Thống kê hồ sơ và yêu cầu lọc theo ngày gửi, tối đa 366 ngày; trạng thái hiển thị là trạng thái hiện tại của các hồ sơ gửi trong kỳ. Báo cáo tính cả hồ sơ đã ẩn để giữ đầy đủ lịch sử và chưa có xuất Excel/PDF.

## Kiểm thử và kiểm tra bàn giao

Bật MySQL/MariaDB, chuẩn bị CSDL kiểm thử và chạy:

```powershell
npm.cmd test
```

Runner tự mở máy chủ trên một cổng trống của `127.0.0.1`, truyền địa chỉ cho bộ test và tự tắt sau khi hoàn tất. Không cần chạy `npm.cmd start` trước hoặc đặt `PORT`/`TEST_ORIGIN`. Mỗi lượt có bộ đếm giới hạn xác thực mới, cho phép chạy lặp lại mà không dùng chung hạn mức với lượt trước.

Các tệp chạy tuần tự; các tình huống cạnh tranh trong từng tệp vẫn gửi yêu cầu đồng thời. Bộ test bao phủ xác thực, phân quyền, tài khoản, phòng/chỗ, đăng kí/giữ chỗ, xét duyệt, lưu trú, lịch sử, hỗ trợ, báo cáo, điều hướng và thiết lập dữ liệu.

**Máy chủ kiểm thử riêng vẫn dùng CSDL cấu hình trong `.env`.** Sử dụng CSDL dành cho phát triển/kiểm thử và các tài khoản mẫu còn hoạt động với mật khẩu ban đầu. Các bài test tạo và dọn dữ liệu nghiệp vụ tạm; riêng kiểm thử thiết lập tạo và xóa các CSDL tạm để kiểm tra khởi tạo, sao lưu và khôi phục.

Khi tiếp nhận một bản cập nhật, xác nhận lần lượt: cài đặt thư viện thành công, kết nối CSDL, cập nhật cấu trúc, bộ test thành công và đăng nhập/kiểm tra các màn hình theo từng vai trò. Kết quả chạy test cần được ghi nhận theo phiên bản mã nguồn và môi trường thực thi.

## Vận hành và bảo trì

### Khởi động và dừng

Bật dịch vụ CSDL trước khi chạy `npm.cmd start`. Trong cách chạy bằng terminal, giữ terminal hoạt động và nhấn **Ctrl + C** tại đúng terminal đã khởi động để dừng. Trên Windows, xác nhận `Y` nếu xuất hiện `Terminate batch job (Y/N)?`.

Sau khi sửa backend hoặc thay đổi `.env`, khởi động lại Node.js. Khi thay đổi cổng trong PowerShell, lưu ý biến `$env:PORT` của phiên terminal được ưu tiên hơn giá trị trong `.env`.

### Cập nhật ứng dụng

1. Sao lưu CSDL và giữ lại cấu hình `.env` của môi trường.
2. Dừng tiến trình ứng dụng, tiếp nhận phiên bản mã nguồn mới.
3. Chạy `npm.cmd ci`, sau đó `npm.cmd run db:setup` khi cập nhật cấu trúc CSDL.
4. Chạy kiểm thử trên CSDL kiểm thử và kiểm tra các luồng theo vai trò.
5. Khởi động lại ứng dụng, xác nhận truy cập và theo dõi lỗi.

Nếu cần quay lại phiên bản trước, dùng mã nguồn và bản sao CSDL tương ứng; không giả định thay đổi schema luôn tương thích ngược.

### Sao lưu và khôi phục

Sao lưu định kỳ bằng công cụ đi kèm phiên bản MySQL/MariaDB đang dùng. Với `mysqldump` có trong PATH, ví dụ cục bộ dưới đây tạo bản sao nhất quán cho các bảng InnoDB:

```powershell
New-Item -ItemType Directory -Path backups -Force
mysqldump --host=127.0.0.1 --port=3306 --user=root --password --single-transaction --default-character-set=utf8mb4 --result-file=backups/ktx_connect.sql ktx_connect
```

Thay thông tin kết nối theo `.env`; nhập mật khẩu khi được hỏi. Dùng tên tệp riêng cho từng lần sao lưu. `--result-file` ghi trực tiếp tệp SQL, tránh phụ thuộc cách chuyển hướng văn bản của PowerShell. `backup-database.js` hiện là thư viện của quy trình reset, không phải lệnh sao lưu định kỳ độc lập.

Trước khi khôi phục, dừng ghi dữ liệu và xác định đúng CSDL đích. Ví dụ với CSDL `ktx_connect` đã tồn tại:

```powershell
mysql --host=127.0.0.1 --port=3306 --user=root --password --default-character-set=utf8mb4 ktx_connect --execute="SOURCE backups/ktx_connect.sql;"
```

Khôi phục có thể ghi đè dữ liệu đích. Kiểm tra bản sao trên môi trường riêng trước khi dùng cho hệ thống đang vận hành. Thư mục `backups/` không được đưa lên Git.

### Truy cập qua Apache trên Windows

Nếu dùng XAMPP và dự án nằm trong `C:\xampp\htdocs\QLDAPM`, có thể mở `http://localhost/QLDAPM/` khi Apache hoạt động ở cổng 80. `.htaccess` chuyển truy cập gốc tới `index.php` và chặn truy cập trực tiếp mã nguồn/cấu hình.

`index.php` đọc cổng trong `.env`, kiểm tra Node.js, thử khởi động `server.js` bằng lệnh Windows nếu cần rồi chuyển hướng trình duyệt sang localhost. Cách này yêu cầu `node` có trong PATH của Apache và PHP được phép tạo tiến trình. Đây là tiện ích truy cập cục bộ; cấu hình reverse proxy cho triển khai công khai cần được thiết lập riêng.

## Bảo mật và giới hạn hiện tại

Ứng dụng có kiểm tra quyền tại backend, truy vấn SQL tham số hóa, băm mật khẩu, cookie HttpOnly/SameSite, kiểm tra Origin cho API thay đổi dữ liệu, các header bảo mật qua Helmet và giới hạn kích thước JSON 20 KB. Cookie được bật Secure khi yêu cầu được nhận diện là HTTPS.

Đăng nhập, đăng kí và đổi mật khẩu dùng chung giới hạn 40 yêu cầu trong 15 phút theo IP. Phiên mặc định kéo dài 8 giờ hoặc 7 ngày khi ghi nhớ đăng nhập; thời hạn không tự gia hạn theo hoạt động. Các biện pháp hiện có chưa thay thế một lớp chống DoS/DDoS tại hạ tầng.

Trước khi triển khai công khai, cần cấu hình HTTPS/reverse proxy và thông tin proxy tin cậy phù hợp, quản lý tiến trình, tài khoản CSDL, sao lưu, giám sát và thay thế thông tin truy cập mẫu. Cấu hình chuẩn trong mã nguồn hiện ưu tiên chạy cục bộ; chưa có bộ cấu hình vận hành chính thức hoặc cơ chế theo dõi lỗi tập trung.

Các chức năng chưa tích hợp: dữ liệu tài khoản nhà trường, email/SMS/OTP, ảnh đính kèm yêu cầu hỗ trợ và khôi phục mật khẩu admin khi quên mật khẩu. Admin đang đăng nhập có thể đổi mật khẩu của mình; admin có quyền đặt lại mật khẩu cho tài khoản không phải admin.

## Xử lý sự cố thường gặp

| Hiện tượng | Kiểm tra và xử lý |
| --- | --- |
| `EADDRINUSE` | Cổng đã có tiến trình sử dụng. Kiểm tra app có đang chạy; dừng đúng phiên cũ hoặc đổi `PORT`. |
| Máy chủ không phản hồi/CSDL không kết nối | Kiểm tra dịch vụ MySQL, cấu hình `.env`, quyền tài khoản và CSDL đã thiết lập. |
| API trả `401` | Phiên thiếu/hết hạn hoặc đã bị thu hồi; đăng nhập lại. |
| API trả `403` | Kiểm tra vai trò, khu phụ trách hoặc Origin của yêu cầu. |
| API trả `409` | Dữ liệu hoặc trạng thái nghiệp vụ đã thay đổi; tải lại hồ sơ và kiểm tra điều kiện. |
| Đăng nhập/đăng kí trả `429` | Đã chạm hạn mức; chờ hết khoảng giới hạn. Khi kiểm thử, dùng `npm.cmd test` để có máy chủ riêng cho mỗi lượt. |
| Test lỗi `ECONNREFUSED` tới cổng cố định | Dùng runner hiện tại qua `npm.cmd test`; không gọi trực tiếp Node Test Runner với địa chỉ máy chủ chưa chạy. |
| Giao diện chưa nhận thay đổi | Tải lại bằng Ctrl + F5; nếu đổi backend hoặc cấu hình, khởi động lại Node.js. |

Lỗi backend được ghi ra terminal/luồng stderr. Khi báo lỗi, lưu phiên bản mã nguồn, bước tái hiện, thời điểm, mã HTTP và log liên quan; không đưa mật khẩu hoặc cookie phiên vào nội dung báo lỗi.

## Cấu trúc mã nguồn

```text
QLDAPM/
├── server.js          # Điểm mở cổng HTTP
├── src/
│   ├── app.js         # Khởi tạo Express, bảo mật, static và xử lý lỗi
│   ├── config/        # Cấu hình kết nối CSDL
│   ├── middlewares/   # Xác thực phiên, phân quyền, giới hạn yêu cầu
│   ├── routes/        # Định tuyến API theo phân hệ
│   ├── controllers/   # Kiểm tra đầu vào và điều phối xử lý
│   └── models/        # Schema, truy vấn và giao dịch nghiệp vụ
├── public/            # HTML, CSS, JavaScript trình duyệt và hình ảnh
├── scripts/           # Thiết lập, dữ liệu mẫu, sao lưu/reset và kiểm thử
├── tests/             # Các tệp kiểm thử tự động
├── index.php          # Tiện ích mở ứng dụng qua Apache trên Windows
├── .htaccess          # Quy tắc truy cập tại Apache
├── .env.example       # Cấu hình môi trường mẫu
├── package.json       # Thư viện và các lệnh dự án
└── package-lock.json  # Khóa phiên bản thư viện
```

CSDL mặc định gồm 17 bảng: `users`, `sessions`, `manager_requests`, `areas`, `rooms`, `beds`, `housing_applications`, `application_events`, `residence_stays`, `residence_events`, `stay_requests`, `support_tickets`, `support_events`, `application_hidden`, `stay_hidden`, `stay_request_hidden` và `support_hidden`. Định nghĩa bảng và cập nhật cấu trúc nằm trong các model, được gọi qua `scripts/setup-db.js`.

Các phần trong `scripts/` là thành phần hỗ trợ cài đặt, kiểm thử và vận hành của dự án; cần giữ khi bàn giao mã nguồn. Hình ảnh giao diện được lưu trong `public/assets/`, thông tin nguồn ảnh nằm tại [credits.html](public/credits.html).
