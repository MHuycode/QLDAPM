# KTX Connect

Ứng dụng web quản lý ký túc xá, kết nối sinh viên với ban quản lý trong quá trình đăng kí chỗ ở, xét duyệt, lưu trú và xử lý yêu cầu hỗ trợ. Hệ thống hỗ trợ nhiều khu ký túc xá, phân quyền theo vai trò và giới hạn phạm vi thao tác của quản lý theo khu phụ trách.

## Chức năng

| Phân hệ | Chức năng chính |
| --- | --- |
| Tài khoản và xác thực | Đăng kí, đăng nhập, quản lý phiên, cập nhật hồ sơ và đổi mật khẩu. Yêu cầu đăng kí quản lý công khai cần admin xét duyệt trước khi tạo tài khoản. |
| Quản lý tài khoản | Admin tìm kiếm, lọc, tạo và chỉnh sửa tài khoản; khóa/mở khóa, đặt lại mật khẩu và xóa tài khoản theo quy tắc nghiệp vụ. |
| Khu và phòng ở | Quản lý khu, phòng, sức chứa, giới tính phù hợp và trạng thái sử dụng; xem danh sách sinh viên đang ở từng phòng. |
| Đăng kí chỗ ở | Sinh viên tìm phòng, gửi hồ sơ, giữ chỗ khi còn trống, theo dõi trạng thái và rút hồ sơ chưa được duyệt. |
| Xét duyệt đăng kí | Duyệt, từ chối hoặc đưa vào danh sách chờ cho đúng phòng sinh viên đã chọn. |
| Quản lý lưu trú | Xác nhận nhận phòng, theo dõi thời hạn, phòng hiện tại và các hồ sơ đã kết thúc. |
| Yêu cầu lưu trú | Sinh viên gửi yêu cầu chuyển phòng, gia hạn hoặc trả/hủy chỗ; quản lý xét duyệt trong mục riêng. |
| Yêu cầu hỗ trợ | Báo hỏng, yêu cầu sửa chữa, phản hồi tiến độ và xác nhận hoàn tất. |
| Báo cáo hệ thống | Admin xem thống kê phòng/chỗ ở, lưu trú, đăng kí, yêu cầu lưu trú và hỗ trợ; lọc theo khu và khoảng ngày. |

Giao diện tiếng Việt, sử dụng màu xanh dương làm màu chủ đạo và bố cục thích ứng với các kích thước màn hình.

## Vai trò và phạm vi truy cập

| Vai trò | Phạm vi |
| --- | --- |
| Sinh viên | Quản lý hồ sơ cá nhân, đăng kí chỗ ở, xem phòng của mình, gửi yêu cầu lưu trú và hỗ trợ. Chỉ truy cập dữ liệu của bản thân. |
| Quản lý ký túc xá | Quản lý phòng, xét duyệt đăng kí, lưu trú và yêu cầu của sinh viên trong khu được phân công. |
| Admin | Quản lý khu/phòng và nghiệp vụ trên toàn hệ thống; duyệt đăng kí quản lý và quản trị tài khoản. |

Các kiểm tra quyền được thực hiện tại backend. Trong mục **Quản lý tài khoản**, không cho chỉnh sửa, khóa, đặt lại mật khẩu hoặc xóa tài khoản admin, kể cả tài khoản đang đăng nhập. Admin cập nhật thông tin và mật khẩu của mình qua **Hồ sơ cá nhân** và **Đổi mật khẩu**.

## Công nghệ

- **Frontend:** HTML, CSS và JavaScript thuần.
- **Backend:** Node.js và Express, tổ chức theo MVC: routes định tuyến, middleware xác thực/phân quyền, controllers xử lý đầu vào và phản hồi, models thực hiện truy vấn/giao dịch.
- **Cơ sở dữ liệu:** MySQL/MariaDB, sử dụng thư viện `mysql2` và pool kết nối.
- **Xác thực:** bcrypt cho mật khẩu; cookie HttpOnly, SameSite và phiên đăng nhập lưu trong CSDL.
- **Kiểm thử:** Node.js Test Runner, kiểm thử tích hợp với CSDL.

XAMPP cung cấp MySQL/MariaDB và phpMyAdmin cho môi trường phát triển. Backend được chạy bằng Node.js độc lập với Apache. `public/` là phần View chạy trên trình duyệt và gọi API JSON; dự án không dùng engine template phía server. `index.php` chỉ hỗ trợ mở ứng dụng qua Apache, không xử lý nghiệp vụ của hệ thống.

## Cài đặt và chạy

### Yêu cầu

- Node.js 20 trở lên và npm.
- MySQL/MariaDB đang hoạt động; có thể sử dụng dịch vụ MySQL trong XAMPP.
- Tài khoản CSDL có quyền tạo database/bảng, thay đổi cấu trúc bảng và đọc/ghi dữ liệu để chạy khởi tạo, cập nhật schema.

Các lệnh bên dưới dành cho PowerShell trên Windows. Trên môi trường khác, sử dụng `npm` thay cho `npm.cmd`.

### 1. Cài thư viện

Mở terminal tại thư mục dự án:

```powershell
cd C:\xampp\htdocs\QLDAPM
npm.cmd ci
```

### 2. Cấu hình môi trường

Sao chép `.env.example` thành `.env` nếu chưa có, sau đó điều chỉnh thông tin kết nối:

```dotenv
PORT=3000
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=ktx_connect
```

`.env` được loại khỏi Git. Cấu hình root với mật khẩu trống ở trên dành cho XAMPP cục bộ; sử dụng tài khoản CSDL và mật khẩu phù hợp khi vận hành ở môi trường khác.

### 3. Khởi tạo cơ sở dữ liệu

Bật **MySQL** trong XAMPP, sau đó chạy:

```powershell
npm.cmd run db:setup
```

Chỉ cần chạy lệnh này **một lần** trên máy mới. Nếu CSDL chưa có dữ liệu, lệnh tự tạo đầy đủ bảng, 1 admin, 5 quản lý, 100 sinh viên, 50 phòng và 80 hồ sơ đang lưu trú. Không cần chạy thêm lệnh tạo phòng hoặc reset dữ liệu.

Khi chạy lại trên CSDL đã có dữ liệu, lệnh bổ sung bảng/cột và tài khoản khởi tạo còn thiếu; không xóa dữ liệu, ghi đè mật khẩu hoặc tạo lại bộ dữ liệu mẫu. Những chuyển đổi dữ liệu cần thiết, như cập nhật hồ sơ chờ sang quy trình giữ chỗ, được thực hiện theo schema hiện tại.

### 4. Khởi động ứng dụng

```powershell
npm.cmd start
```

Truy cập **http://localhost:3000**. Giữ terminal chạy trong lúc sử dụng ứng dụng. Khi thay đổi backend, dừng bằng `Ctrl + C` rồi chạy lại; nếu Windows hỏi `Terminate batch job (Y/N)?`, chọn `Y` để dừng.

### Demo qua Internet (tùy chọn)

Cài [cloudflared từ nguồn chính thức](https://developers.cloudflare.com/tunnel/downloads/) vào PATH; trên Windows cũng có thể đặt tệp `cloudflared.exe` trong `.tools/` (thư mục này được Git bỏ qua). Bật MySQL và dừng ứng dụng đang chạy trên cùng cổng trước khi mở demo:

```powershell
npm.cmd run demo
```

Lệnh chạy ứng dụng và Cloudflare Quick Tunnel, in ra link HTTPS dạng `https://...trycloudflare.com`. Người có link có thể truy cập web; các API vẫn yêu cầu đăng nhập và phân quyền như khi chạy cục bộ. Chỉ chia sẻ tài khoản và dữ liệu dùng cho demo. Dữ liệu sử dụng là CSDL được cấu hình trong `.env`; lệnh không tạo lại dữ liệu.

Giữ máy, MySQL, Internet và terminal hoạt động trong buổi demo. Nhấn `Ctrl + C` để tắt cả ứng dụng lẫn kết nối. Link thay đổi sau mỗi lần chạy. Chế độ demo nhận thông tin HTTPS từ proxy trên máy cục bộ để đăng nhập và cookie hoạt động qua tunnel. Cách chạy thông thường vẫn là `npm.cmd start`.

### Mở ứng dụng qua Apache (tùy chọn)

Sau khi cài thư viện, cấu hình và khởi tạo CSDL, có thể bật **Apache** cùng **MySQL** trong XAMPP rồi mở **http://localhost/QLDAPM/** nếu dự án nằm tại `C:\xampp\htdocs\QLDAPM` và Apache dùng cổng 80.

`.htaccess` đưa truy cập thư mục gốc tới `index.php`. Tệp PHP đọc `PORT` trong `.env` (mặc định 3000), kiểm tra máy chủ Node.js, thử khởi động `server.js` nếu chưa chạy rồi chuyển trình duyệt sang cổng ứng dụng. Cách này cần lệnh `node` có trong PATH của Apache và PHP được phép chạy tiến trình. Nếu Node.js không tự khởi động, chạy `npm.cmd start` thủ công.

Apache không bắt buộc khi truy cập trực tiếp Node.js. Muốn mở [phpMyAdmin](http://localhost/phpmyadmin/index.php?route=/database/structure&db=ktx_connect), cần bật thêm Apache. Không mở trực tiếp `public/index.html` bằng đường dẫn file vì giao diện cần API của Node.js.

## Tài khoản và dữ liệu mẫu

Sau lần thiết lập đầu tiên trên CSDL trống, có thể đăng nhập bằng:

| Vai trò | Email | Mật khẩu ban đầu |
| --- | --- | --- |
| Admin | `admin@ktx.local` | `Ktx@2026!` |
| Quản lý Khu A | `quanly@ktx.local` | `Ktx@2026!` |
| Sinh viên | `sinhvien@ktx.local` | `Ktx@2026!` |

Bộ dữ liệu gồm 1 admin, 5 quản lý và 100 sinh viên. Các quản lý còn lại dùng email `quanly02@ktx.local` đến `quanly05@ktx.local`; các sinh viên còn lại dùng `sinhvien002@ktx.local` đến `sinhvien100@ktx.local`. Mật khẩu ban đầu của tất cả tài khoản mẫu là `Ktx@2026!`.

Mỗi khu A/B có 25 phòng, ít nhất 3 phòng đầy và 2 phòng gần đầy. Có sẵn 80 sinh viên đang lưu trú để thử các yêu cầu hỗ trợ, chuyển/gia hạn/trả phòng; 20 sinh viên còn lại chưa có phòng để thử đăng kí chỗ ở.

Các tài khoản trên phục vụ môi trường phát triển và kiểm thử. Mật khẩu có thể đã được thay đổi qua ứng dụng. Với CSDL đã có dữ liệu, `db:setup` chỉ bổ sung ba tài khoản trong bảng nếu còn thiếu, không tạo lại toàn bộ tài khoản mẫu.

Đăng kí công khai hiện sử dụng mã cố định: **sinh viên `456`**, **quản lý `123`**. Sinh viên nhập MSSV, trường và giới tính khi tạo tài khoản; quản lý chọn khu phụ trách và chờ admin duyệt. Không có đăng kí admin công khai.

### Bổ sung phòng mẫu (tùy chọn)

```powershell
npm.cmd run db:seed:rooms
```

Bổ sung các mã phòng còn thiếu trong bộ 50 phòng mẫu ở Khu A và Khu B. Mã phòng đã tồn tại được giữ nguyên; lệnh không ghi đè phòng hoặc chỗ ở đang có. Không cần chạy lệnh này khi cài đặt lần đầu vì `db:setup` đã tạo đủ dữ liệu.

### Tạo lại dữ liệu mẫu (tùy chọn)

Chỉ dùng khi muốn xóa dữ liệu hiện có và thay bằng bộ dữ liệu mẫu ban đầu:

```powershell
node scripts/reset-demo-data.js --confirm-reset
```

Lệnh chỉ cho phép chạy với CSDL `ktx_connect`, xuất bản sao SQL vào `backups/` trước khi xóa rồi tạo lại dữ liệu trong giao dịch. Thư mục sao lưu không được đưa lên Git. Không dùng lệnh reset để cài đặt lần đầu hoặc cập nhật schema.

Các tệp `demo-data.js` và `backup-database.js` là thư viện dùng chung của các script; không cần chạy riêng. Việc chuyển đổi hồ sơ chờ trong `reserve-pending-applications.js` được `db:setup` gọi tự động.

## Quy tắc nghiệp vụ

### Đăng kí và giữ chỗ

- Mỗi sinh viên có tối đa một hồ sơ đang chờ xét duyệt, trong danh sách chờ hoặc đã duyệt.
- Gửi đăng kí khi còn chỗ sẽ giữ ngay một chỗ, tăng số chỗ sử dụng/giữ và đưa hồ sơ vào **Chờ xét duyệt**. Phòng hết chỗ nhận hồ sơ vào **Danh sách chờ**, không phân vượt sức chứa.
- Sinh viên được rút hồ sơ chờ xét duyệt hoặc trong danh sách chờ. Từ chối, rút hoặc chuyển hồ sơ giữ chỗ sang danh sách chờ sẽ trả lại chỗ tạm giữ.
- Quản lý chỉ duyệt đúng phòng sinh viên đã chọn. Hồ sơ đã giữ chỗ dùng lại chính chỗ đó khi duyệt, không cộng thêm lần nữa. Hồ sơ danh sách chờ chỉ được giữ chỗ khi phòng có chỗ trống.
- Số chỗ sử dụng/giữ bao gồm hồ sơ đang giữ chỗ chờ duyệt, sinh viên chờ nhận phòng và sinh viên đang ở.

### Lưu trú và yêu cầu thay đổi

- Duyệt đăng kí tạo lưu trú **Chờ nhận phòng**. Quản lý xác nhận nhận phòng để chuyển sang **Đang lưu trú** và bắt đầu thời hạn thực tế.
- Sinh viên gửi yêu cầu chuyển phòng, gia hạn hoặc trả/hủy chỗ từ **Phòng của tôi**. Quản lý/admin xử lý trong **Xét duyệt yêu cầu lưu trú**.
- Chuyển phòng chỉ thực hiện trong cùng khu, đúng giới tính, phòng đang mở và còn chỗ; có thể chọn loại phòng khác. Gia hạn từ 1-12 tháng mỗi yêu cầu.
- Mỗi lưu trú chỉ có một yêu cầu đang chờ duyệt. Việc gửi yêu cầu chưa làm thay đổi phòng hay thời hạn.
- Duyệt trả/hủy chỗ sẽ giải phóng chỗ, kết thúc lưu trú và chuyển hồ sơ đăng kí sang **Đã hoàn tất lưu trú**.

### Hỗ trợ sinh viên

Luồng xử lý: **Đã gửi → Đang xử lý → Kết thúc**.

Sinh viên đang lưu trú có thể báo hỏng, yêu cầu sửa chữa và theo dõi phản hồi. Người tiếp nhận được ghi theo tài khoản quản lý/admin tiếp nhận và giữ cố định. Chỉ sinh viên chủ yêu cầu xác nhận vấn đề đã được xử lý mới kết thúc yêu cầu; có các nhánh từ chối hoặc rút khi còn ở trạng thái cho phép.

Sau khi chuyển hoặc trả phòng, yêu cầu hỗ trợ của phòng cũ không còn hiển thị cho admin/quản lý. Sinh viên vẫn xem được lịch sử ở chế độ chỉ đọc.

### Xóa khỏi danh sách và xóa tài khoản

**Xóa khỏi danh sách** chỉ ẩn hồ sơ/yêu cầu đối với tài khoản thực hiện, không xóa lịch sử hoặc giải phóng chỗ. Chỉ áp dụng ở những trạng thái được phép.

**Xóa tài khoản** thu hồi quyền đăng nhập và ẩn tài khoản khỏi danh sách, thống kê; lịch sử nghiệp vụ được giữ lại. Tài khoản còn giữ chỗ, lưu trú hoặc hồ sơ đang xử lý cần được giải quyết trước khi xóa. Khóa tài khoản và đặt lại mật khẩu cũng thu hồi các phiên đăng nhập hiện tại.

## Cấu trúc mã nguồn

```text
QLDAPM/
├── server.js                # Điểm khởi chạy máy chủ HTTP (Entry point)
├── src/                     # Mã nguồn Backend theo kiến trúc MVC
│   ├── app.js               # Khởi tạo Express, bảo mật, static files và xử lý lỗi
│   ├── config/
│   │   └── db.js            # Cấu hình và pool kết nối CSDL MySQL
│   ├── middlewares/
│   │   └── auth.middleware.js # Xác thực phiên đăng nhập, phân quyền và rate-limit
│   ├── models/              # Tầng Model: Schema, truy vấn SQL và giao dịch nghiệp vụ
│   │   ├── auth.model.js
│   │   ├── account.model.js
│   │   ├── housing.model.js
│   │   ├── application.model.js
│   │   ├── review.model.js
│   │   ├── residence.model.js
│   │   ├── stay-request.model.js
│   │   ├── support.model.js
│   │   └── request-visibility.model.js
│   ├── controllers/         # Tầng Controller: Xử lý request, kiểm tra đầu vào và trả kết quả
│   │   ├── auth.controller.js
│   │   ├── account.controller.js
│   │   ├── housing.controller.js
│   │   ├── application.controller.js
│   │   ├── review.controller.js
│   │   ├── residence.controller.js
│   │   ├── stay-request.controller.js
│   │   ├── support.controller.js
│   │   └── request-visibility.controller.js
│   └── routes/              # Tầng Route: Định tuyến các API endpoint theo từng phân hệ
│       ├── index.js
│       ├── auth.routes.js
│       ├── account.routes.js
│       ├── housing.routes.js
│       ├── application.routes.js
│       ├── review.routes.js
│       ├── residence.routes.js
│       ├── stay-request.routes.js
│       ├── support.routes.js
│       └── request-visibility.routes.js
├── public/                  # Tầng View (Frontend): HTML, CSS, JavaScript trình duyệt và ảnh
├── scripts/                 # Khởi tạo CSDL, chuyển đổi và tạo dữ liệu mẫu
├── tests/                   # Kiểm thử tích hợp và hành vi giao diện
├── index.php                # Kiểm tra/khởi chạy Node.js và chuyển hướng khi mở qua Apache
├── .htaccess                # Đưa truy cập gốc tới index.php, chặn truy cập trực tiếp file dự án
└── .env.example             # Mẫu cấu hình môi trường
```

Luồng API chính: **trình duyệt → routes/middleware → controller → model → MySQL/MariaDB**. Kết quả trả về trình duyệt dưới dạng JSON. `server.js` chỉ mở cổng HTTP; cấu hình Express và đăng kí routes nằm tại `src/app.js`.

## Cơ sở dữ liệu

CSDL `ktx_connect` gồm 17 bảng, tổ chức theo các nhóm:

| Nhóm | Bảng |
| --- | --- |
| Tài khoản | `users`, `sessions`, `manager_requests` |
| Không gian lưu trú | `areas`, `rooms`, `beds` |
| Đăng kí và xét duyệt | `housing_applications`, `application_events` |
| Lưu trú | `residence_stays`, `residence_events`, `stay_requests` |
| Hỗ trợ | `support_tickets`, `support_events` |
| Ẩn danh sách | `application_hidden`, `stay_hidden`, `stay_request_hidden`, `support_hidden` |

Các thao tác giữ chỗ, xét duyệt và thay đổi lưu trú sử dụng giao dịch, khóa bản ghi và ràng buộc duy nhất để tránh trùng hồ sơ hoặc phân vượt sức chứa. Thông tin đăng kí lưu bản chụp để bảo toàn lịch sử khi thông tin tài khoản hoặc phòng thay đổi.

## Kiểm thử

Bật MySQL và chạy `db:setup` trước khi kiểm thử. Khởi động một máy chủ riêng trong terminal thứ nhất:

```powershell
$env:PORT='3001'
npm.cmd start
```

Trong terminal thứ hai, chạy:

```powershell
$env:TEST_ORIGIN='http://localhost:3001'
npm.cmd test
```

Các tệp kiểm thử chạy tuần tự trên cùng CSDL; những ca kiểm tra cạnh tranh trong từng tệp vẫn gửi yêu cầu đồng thời. Bộ kiểm thử tạo và dọn dữ liệu tạm, đồng thời sử dụng các tài khoản khởi tạo để kiểm tra đăng nhập. Sử dụng CSDL phát triển/kiểm thử với các tài khoản khởi tạo còn khả dụng.

Phạm vi bao phủ gồm xác thực, quyền theo vai trò/khu, quản trị tài khoản, quản lý phòng, giữ chỗ ngay khi đăng kí, duyệt/rút hồ sơ, nhận/chuyển/gia hạn/trả phòng, hỗ trợ, điều hướng URL, báo cáo và các cập nhật đồng thời.

## Báo cáo hệ thống

Admin mở **Báo cáo hệ thống** trong menu hoặc truy cập `/#/reports`. Quản lý và sinh viên không có quyền truy cập trang hoặc API báo cáo.

- Phòng/chỗ ở và lưu trú là số liệu hiện tại, chỉ lọc theo khu: sức chứa, chỗ đang sử dụng/giữ, chỗ có thể phân, phòng đầy/bảo trì/ngừng sử dụng, sinh viên chờ nhận phòng/đang ở/quá hạn/sắp hết hạn trong 30 ngày.
- Hồ sơ đăng kí, yêu cầu lưu trú và hỗ trợ được lọc theo ngày gửi, tính cả ngày đầu và cuối, tối đa 366 ngày. Mặc định là từ đầu tháng đến hôm nay. Các bảng hiển thị trạng thái hiện tại của những hồ sơ gửi trong kỳ, không phải trạng thái tại một thời điểm trong quá khứ.
- Báo cáo tính cả hồ sơ đã ẩn khỏi danh sách và yêu cầu hỗ trợ của phòng cũ để giữ đầy đủ lịch sử thống kê. Không có chức năng xuất Excel/PDF.

Kiểm thử thiết lập sử dụng CSDL tạm riêng để kiểm tra khởi tạo đầy đủ trong một lần chạy, chạy lại không ghi đè, chạy đồng thời và sao lưu/khôi phục SQL; các CSDL tạm được dọn sau khi kiểm tra.

## Vận hành và phạm vi hiện tại

- Chạy `npm.cmd run db:setup` sau các cập nhật schema, rồi khởi động lại Node.js. Không dùng script reset dữ liệu để nâng cấp hệ thống.
- Cấu hình hiện tại lắng nghe tại `127.0.0.1`. Nếu thay đổi `PORT` trong `.env`, khởi động lại Node.js và truy cập cổng mới; `index.php` đọc cổng từ `.env`, không cần sửa `.htaccess`.
- Đăng nhập/đăng kí có giới hạn tần suất. Phiên thông thường hết hạn sau 8 giờ; tùy chọn ghi nhớ đăng nhập kéo dài 7 ngày.
- Chưa tích hợp dữ liệu nhà trường, email/SMS/OTP hoặc ảnh đính kèm yêu cầu hỗ trợ. Admin có thể đặt lại mật khẩu cho sinh viên/quản lý. Chưa có chức năng khôi phục mật khẩu admin khi quên mật khẩu; admin đang đăng nhập vẫn đổi mật khẩu qua mục riêng.
- Hình ảnh minh họa được lưu cục bộ. Thông tin nguồn nằm trong [credits.html](public/credits.html).
