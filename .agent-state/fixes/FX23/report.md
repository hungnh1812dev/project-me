# FX23 Side menu of cms-admin is hard to tell apart by eye

Request (user, verbatim): "Bạn nhìn trên code thì rõ nhưng UI nhìn bằng mắt thường thì không"
(You judged from the code that it is clear, but by eye in the UI it is not.)

Follow-up (user, verbatim, earlier turn): "Hãy đánh giá về tính rõ ràng và phân biệt rõ từng khu vực trên side menu của cms-admin"

Urgency: normal

Repro brief (validator, verbatim):

    seen: Người dùng thấy các khu vực của side menu cms-admin không rõ và không phân biệt được bằng mắt, dù cấu trúc code hợp lý. Cụ thể chưa rõ khu nào, nên cần qc đo và chụp để chỉ ra.
    where: App cms-admin trên dev stack. Cần đăng nhập 2 vai trò: admin đầy đủ quyền (thấy cả 3 section) và một vai trò hạn chế (thấy ít section). Xem ở desktop (SideMenu trong AppShell) và mobile (MobileMenu), ở chế độ sáng và tối nếu app có.
    expected: Không có spec nào về độ rõ của nav, tôi chưa tìm thấy mục nào trong docs/apps/cms-admin. Cần qc đối chiếu với `docs/apps/cms-admin/SPEC.md` và `RULES.md` (grep "menu", "nav", "contrast"). Nếu spec không có yêu cầu thì đây là cải tiến thiết kế, không phải bug.
    suspects: apps/cms-admin/src/components/layouts/SideMenu.tsx:24,26,139-157,182-186; apps/cms-admin/src/components/layouts/MobileMenu.tsx; apps/cms-admin/src/config/NavSections.constants.ts:18-30; token màu `--border`, `--sidebar-hover`, `--gradient-nav-active`, `muted-foreground` (stylesheet của cms-admin).
    qc cần làm: (a) chụp toàn bộ sidebar ở trạng thái mặc định, với một item active, và với Content xổ và thu; (b) đo tương phản chữ section heading và item so với nền (mục tiêu WCAG 4.5:1 cho chữ nhỏ), và độ tương phản của đường `border-t`; (c) ghi kích thước chữ và độ đậm thực của heading section so với item và toggle; (d) trả về ảnh và số đo để tôi định tuyến tiếp (một thay đổi style nhỏ ở SideMenu.tsx và nhãn, hay một thay đổi thiết kế).

Type: Chore (UI review; any fix would change style and copy only, not behaviour; the user decides after the report)

User answers (FX23):
- Browser: close the running Chrome window that holds the chrome-devtools-mcp profile, then re-run REPRO FX23.
- Login: qc may read the admin and restricted-role login values from `.localEnv.agent` (the `local_env` path in AGENTS-SETUP.md). Nothing else.

Attempt 1 (qc): blocked. Browser profile already in use; no screenshots taken. Dev stack stopped after the attempt.

Attempt 2 (qc): reproduced as a design weakness, not a bug (no spec rule fails). Record: `fixes/FX23/repro.md`. Screenshots: `admin-default.png`, `admin-active-collapsed.png`, `reader-default.png`, `admin-mobile.png` in this folder. Dev stack stopped.

User request (next step, verbatim): "bạn có thể kết hợp beUI + boardUI để đề xuất một UI sidemenu mới không? nếu được thì làm một bảng nháp hoặc hình ảnh đề mô để tôi diệt trước khi làm"
User answer on the two sources: "đó là 2 thư biện design online" (they are two online design libraries; names as the user gave them: beUI, boardUI; links not given yet).
